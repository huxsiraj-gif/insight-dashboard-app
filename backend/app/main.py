"""FastAPI application: REST API, plus the built frontend when it exists."""
from __future__ import annotations

import hashlib
import mimetypes
import io
import json
import os
import queue
import sys
import threading
import time
from collections import OrderedDict
from pathlib import Path

import anthropic
import pandas as pd
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import ask as ask_mod
from . import auth, importer, port, service, storage
from .parsing import convert, records, suggest
from .report import xlsx_report
from .sample import sample_port
from .schemas import (AlertRule, AnalysisConfig, AskRequest, CombineRequest, CommitRequest, PortRequest, SavedItem,
                      SheetChoice, WhatIfRequest)

mimetypes.add_type("application/manifest+json", ".webmanifest")

DIST = Path(os.environ.get("FRONTEND_DIST", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
MAX_UPLOAD = int(os.environ.get("MAX_UPLOAD_MB", "50")) * 1024 * 1024

async def _scope(request: Request) -> None:
    """Which locations this request may read (viewers can be limited). Set here, in the same context as
    the endpoint, so that every load of port data is filtered."""
    user = getattr(request.state, "user", None)
    storage.SCOPE.set(auth.scope(user) if user else None)


app = FastAPI(title="Insight Dashboard API", version="1.0.0", dependencies=[Depends(_scope)])
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"], allow_headers=["*"], allow_credentials=True,
)

app.add_middleware(GZipMiddleware, minimum_size=1000)  # JSON and the JS bundle shrink 4-5x


def _warm_up():
    """Load the forecasting library and fit one model in the background at start-up, so the first
    analysis a person runs does not pay that cost (several seconds on a small instance)."""
    try:
        import numpy as np

        from . import analytics
        analytics.forecast(np.linspace(10, 30, 36) + np.sin(np.arange(36)), 6, "month", "auto")
        # Read the most recent tables from the database now, so the first page after a wake-up
        # does not wait for that round trip to Supabase.
        for d in storage.list_datasets()[:3]:
            storage._load(d["id"], d["updated"])
    except Exception:  # noqa: BLE001 - warm-up is best effort
        pass


@app.on_event("startup")
def _start_warm_up():
    threading.Thread(target=_warm_up, daemon=True).start()


# Results of the heavier endpoints, keyed by dataset version and request body. A dataset's
# "updated" stamp changes with every import, so stale results are never served.
_results: OrderedDict[str, object] = OrderedDict()
_results_lock = threading.Lock()
_inflight: dict[str, threading.Lock] = {}


def _memo(kind: str, ds_id: str, body, fn):
    meta = storage.get_meta(ds_id)
    if not meta:
        raise HTTPException(404, "Dataset not found")
    raw = body.model_dump_json() if hasattr(body, "model_dump_json") else json.dumps(body, sort_keys=True, default=str)
    scope = storage.SCOPE.get()   # results differ by the locations the user may see
    key = hashlib.sha1(f"{kind}|{ds_id}|{meta['updated']}|{scope}|{raw}".encode()).hexdigest()
    with _results_lock:
        if key in _results:
            _results.move_to_end(key)
            return _results[key]
        gate = _inflight.setdefault(key, threading.Lock())
    # The same figures are often asked for several times at once (home, welcome window, page):
    # work them out once and let the other requests wait for that answer.
    with gate:
        with _results_lock:
            if key in _results:
                _results.move_to_end(key)
                return _results[key]
        try:
            value = fn()
            with _results_lock:
                _results[key] = value
                while len(_results) > 64:
                    _results.popitem(last=False)
        finally:
            with _results_lock:
                _inflight.pop(key, None)
    return value


OPEN_PATHS = {"/api/health", "/api/auth/status", "/api/auth/login", "/api/auth/logout"}


@app.middleware("http")
async def require_login(request: Request, call_next):
    """Every /api route except health and login needs the session cookie when APP_PASSWORD is set."""
    path = request.url.path
    if path.startswith("/api/") and path not in OPEN_PATHS and request.method != "OPTIONS":
        if auth.must_be_configured():
            return JSONResponse({"detail": "This server has no APP_PASSWORD set, so it stays locked."}, 503)
        user = auth.current_user(request)
        if user is None:
            return JSONResponse({"detail": "Login required"}, 401)
        need = auth.needed_role(path, request.method)
        if not auth.allowed(user, need):
            return JSONResponse({"detail": f"Your role ({auth.ROLE_LABELS[user['role']]}) can't do this. "
                                           f"It needs {auth.ROLE_LABELS[need]} access; ask an administrator."}, 403)
        request.state.user = user
    return await call_next(request)


def _public_url() -> str | None:
    """The one address people use. On Render the app's screens come from the mpl-port-insights static site,
    so browser visits to this server's own address are sent there; /api keeps working for that site."""
    url = os.environ.get("PUBLIC_URL")
    if url is None and os.environ.get("RENDER"):
        url = "https://mpl-port-insights.onrender.com"
    return url.rstrip("/") if url else None


@app.middleware("http")
async def one_address(request: Request, call_next):
    url = _public_url()
    path = request.url.path
    if url and not path.startswith("/api/") and request.method in ("GET", "HEAD"):
        here = request.headers.get("host", "")
        if here and here not in url:
            query = f"?{request.url.query}" if request.url.query else ""
            return Response(status_code=301, headers={"Location": f"{url}{path}{query}"})
    return await call_next(request)


def _meta_or_404(ds_id: str) -> dict:
    meta = storage.get_meta(ds_id)
    if not meta:
        raise HTTPException(404, "Dataset not found")
    return meta


def _run(fn, *args):
    try:
        return fn(*args)
    except LookupError as e:
        raise HTTPException(404, str(e)) from e
    except service.BadRequest as e:
        raise HTTPException(400, str(e)) from e


def _describe(meta: dict) -> dict:
    df = storage.load_frame(meta["id"])
    types = meta["types"]
    conv = convert(df, types)
    cols = []
    for c in df.columns:
        info = {"name": c, "type": types.get(c, "text"), "missing": int(conv[c].isna().sum())}
        if info["type"] == "category":
            info["values"] = conv[c].dropna().astype(str).value_counts().head(200).index.tolist()
        if info["type"] == "date":
            info["min"], info["max"] = str(conv[c].min()), str(conv[c].max())
        cols.append(info)
    meta = {k: v for k, v in meta.items() if k != "columns_map"}
    return {**meta, "columns_info": cols, "suggested": suggest(conv, types),
            "preview": records(conv, 20), "duplicates": int(df.duplicated().sum())}


APP_VERSION = "2.45.0"
STARTED = time.time()


def _build() -> dict:
    """Version of the frontend files this server is serving (written by the frontend build)."""
    try:
        return json.loads((DIST / "version.json").read_text())
    except (OSError, ValueError):
        return {}


@app.get("/api/health")
def health():
    """Open (no login): used by the host's health check and by open browsers to spot a new version."""
    return {"ok": True, "version": APP_VERSION, "build": _build().get("build"),
            "commit": (os.environ.get("RENDER_GIT_COMMIT") or "")[:7] or None}


@app.get("/api/about")
def about():
    e = storage.engine()
    return {"version": APP_VERSION, "frontend": _build(), "commit": os.environ.get("RENDER_GIT_COMMIT") or None,
            "started": STARTED, "python": sys.version.split()[0],
            "database": {"dialect": e.dialect.name, "host": e.url.host, "schema": storage._schema()},
            "tables": len(storage.list_datasets()), "password_protection": auth.required(),
            "user_accounts": len(storage.all_users()),
            "ask_claude": bool(os.environ.get("ANTHROPIC_API_KEY"))}


@app.get("/api/auth/status")
def auth_status(request: Request):
    user = auth.current_user(request)
    return {"required": auth.required(), "authenticated": user is not None,
            "configured": not auth.must_be_configured(), "accounts": auth.has_users(),
            "user": auth.public(user) if user else None}


@app.post("/api/auth/login")
def auth_login(request: Request, response: Response, body: dict):
    user = auth.login(request, response, str(body.get("username", "")), str(body.get("password", "")))
    return {"ok": True, "user": user}


@app.post("/api/auth/password")
def change_own_password(request: Request, response: Response, body: dict):
    me = request.state.user
    if me.get("shared"):
        raise HTTPException(400, "The shared password is set on the server (APP_PASSWORD), not here.")
    if not auth.check_password(str(body.get("current", "")), me["password"]):
        raise HTTPException(400, "Your current password is wrong.")
    new = str(body.get("new", ""))
    auth.validate_password(new)
    storage.update_user(me["id"], password=auth.hash_password(new), session_version=me["session_version"] + 1)
    auth.reissue(request, response, me["id"])   # stay signed in here, signed out elsewhere
    return {"ok": True}


# users (administrators only) ---------------------------------------------------
def _active_admins(excluding: str | None = None) -> int:
    return sum(1 for u in storage.all_users() if u["role"] == "admin" and u["active"] and u["id"] != excluding)


@app.get("/api/users")
def list_users():
    return [auth.public(u) for u in storage.all_users()]


@app.post("/api/users")
def create_user(request: Request, body: dict):
    username = auth.clean_username(str(body.get("username", "")))
    name = str(body.get("name", "")).strip() or username
    role = str(body.get("role", "viewer"))
    if role not in auth.ROLES:
        raise HTTPException(400, "Role must be admin, editor or viewer.")
    if not storage.all_users() and role != "admin":
        raise HTTPException(400, "The first account must be an administrator.")
    if any(u["username"] == username for u in storage.all_users()):
        raise HTTPException(409, f"The username {username} is taken.")
    pw = str(body.get("password", ""))
    auth.validate_password(pw)
    locations = _locations(body.get("locations"))
    u = storage.add_user(username, name, role, auth.hash_password(pw))
    if locations:
        storage.set_user_locations(u["id"], locations)
    auth.forget_users()
    return auth.public({**u, "locations": locations})


def _locations(v) -> list[str]:
    """Locations a viewer may see; an empty list means all of them."""
    from .port import FACILITY_NAMES
    if v is None:
        return []
    if not isinstance(v, list) or any(x not in FACILITY_NAMES for x in v):
        raise HTTPException(400, "Locations must be MPL ports, terminals or harbours: " + ", ".join(FACILITY_NAMES))
    return [x for x in FACILITY_NAMES if x in v]


@app.patch("/api/users/{user_id}")
def update_user(request: Request, user_id: str, body: dict):
    me = request.state.user
    u = next((x for x in storage.all_users() if x["id"] == user_id), None)
    if not u:
        raise HTTPException(404, "No such user")
    changes: dict = {}
    if "name" in body:
        changes["name"] = str(body["name"]).strip() or u["username"]
    if "role" in body:
        if body["role"] not in auth.ROLES:
            raise HTTPException(400, "Role must be admin, editor or viewer.")
        changes["role"] = body["role"]
    if "active" in body:
        changes["active"] = 1 if body["active"] else 0
    if body.get("password"):
        auth.validate_password(str(body["password"]))
        changes["password"] = auth.hash_password(str(body["password"]))
    losing_admin = u["role"] == "admin" and u["active"] and (changes.get("role", "admin") != "admin" or changes.get("active", 1) == 0)
    if losing_admin and user_id == me["id"]:
        raise HTTPException(400, "You can't remove your own administrator access or disable yourself.")
    if losing_admin and _active_admins(excluding=user_id) == 0:
        raise HTTPException(400, "At least one active administrator must remain.")
    if "password" in changes or changes.get("active") == 0:
        changes["session_version"] = u["session_version"] + 1   # signs them out everywhere
    if changes:
        storage.update_user(user_id, **changes)
    if "locations" in body:
        changes["locations"] = _locations(body["locations"])
        storage.set_user_locations(user_id, changes["locations"])
    auth.forget_users()
    return auth.public({**u, **changes})


@app.delete("/api/users/{user_id}")
def delete_user(request: Request, user_id: str):
    me = request.state.user
    u = next((x for x in storage.all_users() if x["id"] == user_id), None)
    if not u:
        raise HTTPException(404, "No such user")
    if user_id == me["id"]:
        raise HTTPException(400, "You can't delete your own account.")
    if u["role"] == "admin" and u["active"] and _active_admins(excluding=user_id) == 0:
        raise HTTPException(400, "At least one active administrator must remain.")
    storage.delete_user(user_id)
    auth.forget_users()
    return {"ok": True}


@app.post("/api/auth/logout")
def auth_logout(response: Response):
    auth.logout(response)
    return {"ok": True}


# datasets -------------------------------------------------------------------
@app.get("/api/datasets")
def list_datasets():
    return storage.list_datasets()


@app.get("/api/database")
def database_info():
    e = storage.engine()
    return {"dialect": e.dialect.name, "database": e.url.database if e.dialect.name != "sqlite" else "local SQLite file",
            "host": e.url.host, "schema": storage._schema()}


@app.post("/api/imports/preview")
async def import_preview(file: UploadFile = File(...)):
    """Step 1: read the workbook and propose a table for each sheet (nothing is written yet)."""
    content = await file.read()
    if len(content) > MAX_UPLOAD:
        raise HTTPException(413, "File is too large")
    try:
        return importer.preview(file.filename or "upload.xlsx", content)
    except (ValueError, importer.ImportError_) as e:
        raise HTTPException(400, str(e)) from e
    except Exception as e:  # noqa: BLE001 - corrupt workbook etc.
        raise HTTPException(400, f"Could not read the file: {e}") from e


@app.post("/api/imports/{import_id}/plan")
def import_plan(import_id: str, choice: SheetChoice):
    """Dry run for one sheet: how many rows would be inserted, updated, unchanged or deleted."""
    try:
        return importer.plan(import_id, choice.model_dump())
    except importer.ImportError_ as e:
        raise HTTPException(400, str(e)) from e


@app.post("/api/imports/{import_id}/commit")
def import_commit(import_id: str, body: CommitRequest):
    """Step 2: write each sheet to its table."""
    try:
        return importer.commit(import_id, [c.model_dump() for c in body.sheets])
    except importer.ImportError_ as e:
        raise HTTPException(400, str(e)) from e


@app.post("/api/datasets/sample")
def create_sample():
    return importer.import_frame(sample_port(), "Sample port operations", "sample")


@app.post("/api/datasets/combine")
def combine(req: CombineRequest):
    a, b = _meta_or_404(req.left), _meta_or_404(req.right)
    da, db = storage.load_frame(a["id"]), storage.load_frame(b["id"])
    if req.mode == "append":
        df = pd.concat([da, db], ignore_index=True)
        types = {**b["types"], **a["types"]}
    else:
        if not req.key:
            raise HTTPException(400, "Choose a key column to join on")
        kb = next((c for c in db.columns if c.lower() == req.key.lower()), None)
        if req.key not in da.columns or not kb:
            raise HTTPException(400, f"Both datasets need a '{req.key}' column")
        left, right = da.copy(), db.rename(columns={kb: req.key})
        left["_k"] = left[req.key].astype("string").str.strip().str.lower()
        right["_k"] = right[req.key].astype("string").str.strip().str.lower()
        right = right.drop(columns=[req.key]).drop_duplicates("_k")
        df = left.merge(right, on="_k", how=req.how, suffixes=("", f" ({b['name']})")).drop(columns="_k")
        types = {**b["types"], **a["types"]}
        types = {c: types.get(c) for c in df.columns if types.get(c)}
    return importer.import_frame(df, req.name or f"{a['name']} + {b['name']}", "combined", types)


@app.get("/api/datasets/{ds_id}/uploads")
def uploads(ds_id: str):
    _meta_or_404(ds_id)
    return storage.list_uploads(ds_id)


@app.get("/api/datasets/{ds_id}")
def get_dataset(ds_id: str):
    return _describe(_meta_or_404(ds_id))


@app.patch("/api/datasets/{ds_id}")
def rename(ds_id: str, body: dict):
    _meta_or_404(ds_id)
    if not str(body.get("name", "")).strip():
        raise HTTPException(400, "Name is required")
    storage.rename_dataset(ds_id, str(body["name"]).strip())
    return storage.get_meta(ds_id)


@app.delete("/api/datasets/{ds_id}")
def delete(ds_id: str):
    _meta_or_404(ds_id)
    storage.delete_dataset(ds_id)
    return {"ok": True}


# analysis -------------------------------------------------------------------
@app.post("/api/datasets/{ds_id}/analyze")
def analyze(ds_id: str, cfg: AnalysisConfig):
    result = _memo("analyze", ds_id, cfg, lambda: _run(service.analyze, ds_id, cfg.model_copy(deep=True)))
    return {**result, "alerts": service.check_alerts(ds_id, result)}  # alerts can change without new data


def _port_result(ds_id: str, req: PortRequest):
    return _memo("port", ds_id, req, lambda: _run(port.analyze, ds_id, req.filters, req.period, req.roles, req.berths,
                                                  req.cleaning.model_dump()))


@app.post("/api/datasets/{ds_id}/port")
def port_kpis(ds_id: str, req: PortRequest):
    """Port operations KPIs: calls, turnaround, waiting, berth occupancy, throughput, productivity."""
    result = _port_result(ds_id, req)
    _prefetch_port(ds_id, req, result, storage.SCOPE.get(), 0)
    return result


# Working figures out ahead of time. On the free server a fresh set of port figures can take several
# seconds, and the next view people open is predictable: one port picked from Our ports, or the
# port filter cleared again. After each request those views are queued and worked out by one
# background thread, only while no request is waiting, so they are ready (or nearly) when asked for.
_active = 0
_active_lock = threading.Lock()
_ahead: "queue.Queue[tuple]" = queue.Queue()
_ahead_seen: OrderedDict[str, None] = OrderedDict()


@app.middleware("http")
async def _count_active(request: Request, call_next):
    global _active
    busy = request.url.path.startswith("/api/") and request.url.path != "/api/health"
    if busy:
        with _active_lock:
            _active += 1
    try:
        return await call_next(request)
    finally:
        if busy:
            with _active_lock:
                _active -= 1


def _prefetch_port(ds_id: str, req: PortRequest, result, scope, depth: int) -> None:
    if depth > 1 or not isinstance(result, dict):
        return
    stamp = f"{ds_id}|{scope}|{req.model_dump_json()}"
    with _results_lock:
        if stamp in _ahead_seen:
            return
        _ahead_seen[stamp] = None
        while len(_ahead_seen) > 200:
            _ahead_seen.popitem(last=False)
    bd = next((b for b in result.get("breakdowns") or [] if b.get("by") == "port"), None) \
        or next((b for b in result.get("breakdowns") or [] if b.get("by") == "terminal"), None)
    col = bd.get("column") if bd else None
    if not col:
        return
    if req.filters.get(col):      # a port is picked: the next view is usually all ports again
        rest = {k: v for k, v in req.filters.items() if k != col}
        jobs = [rest]
    else:                         # all ports: the next view is usually one of them
        jobs = [{**req.filters, col: [str(r["name"])]} for r in (bd.get("rows") or [])[:12] if r.get("name") is not None]
    if _ahead.qsize() > 60:
        return
    for f in jobs:
        _ahead.put((ds_id, req.model_copy(update={"filters": f}), scope, depth + 1))


def _work_ahead() -> None:
    while True:
        ds_id, req, scope, depth = _ahead.get()
        while _active > 0:          # people first: wait until no request is being served
            time.sleep(0.25)
        token = storage.SCOPE.set(scope)
        try:
            _prefetch_port(ds_id, req, _port_result(ds_id, req), scope, depth)
        except Exception:  # noqa: BLE001 - best effort; the real request will report any error
            pass
        finally:
            storage.SCOPE.reset(token)


@app.on_event("startup")
def _start_work_ahead():
    threading.Thread(target=_work_ahead, daemon=True).start()


@app.post("/api/datasets/{ds_id}/whatif")
def whatif(ds_id: str, req: WhatIfRequest):
    return _run(service.whatif, ds_id, req)


@app.post("/api/datasets/{ds_id}/scatter")
def scatter(ds_id: str, cfg: AnalysisConfig, x: str, y: str, color: str | None = None):
    return _run(service.scatter, ds_id, cfg, x, y, color)


@app.post("/api/datasets/{ds_id}/rows")
def rows(ds_id: str, cfg: AnalysisConfig, offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=500),
         sort: str | None = None, desc: bool = False, search: str | None = None):
    return _run(service.rows_page, ds_id, cfg, offset, limit, sort, desc, search)


@app.post("/api/datasets/{ds_id}/export.xlsx")
def export_xlsx(ds_id: str, cfg: AnalysisConfig):
    meta = _meta_or_404(ds_id)
    result = _run(service.analyze, ds_id, cfg)
    _, rows_, _, _ = service.prepare(ds_id, cfg)
    try:
        port_kpis_ = port.analyze(ds_id, cfg.filters, cfg.period, {}, None, cfg.cleaning.model_dump())
    except Exception:  # noqa: BLE001 - the report still works without port KPIs
        port_kpis_ = None
    data = xlsx_report(result, meta["name"], rows_, port_kpis_)
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="mpl-port-report.xlsx"'})


@app.post("/api/datasets/{ds_id}/export.csv")
def export_csv(ds_id: str, cfg: AnalysisConfig):
    _meta_or_404(ds_id)
    _, rows_, _, _ = _run(service.prepare, ds_id, cfg)
    buf = io.StringIO()
    rows_.to_csv(buf, index=False)
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="port-data.csv"'})


@app.post("/api/datasets/{ds_id}/ask")
def ask(ds_id: str, req: AskRequest):
    _meta_or_404(ds_id)
    try:
        return _run(ask_mod.ask, ds_id, req.question, req.config, req.history)
    except anthropic.AuthenticationError as e:
        raise HTTPException(503, "Ask Claude could not sign in: the Anthropic API key on the server was rejected. An administrator needs to replace ANTHROPIC_API_KEY in Render.") from e
    except anthropic.RateLimitError as e:
        raise HTTPException(429, "Claude is rate limited right now. Try again shortly.") from e
    except anthropic.APIConnectionError as e:
        raise HTTPException(502, "Could not reach the Claude API.") from e
    except anthropic.APIStatusError as e:
        raise HTTPException(502, f"Claude API error: {e.message}") from e
    except TypeError as e:  # raised by the client when no credentials are configured
        if "api_key" in str(e) or "auth" in str(e).lower():
            raise HTTPException(503, "Ask Claude is not switched on yet: an administrator needs to add an Anthropic API key (ANTHROPIC_API_KEY) to the server in Render.") from e
        raise


# saved items: scenarios, snapshots, views, alerts ---------------------------
KINDS = {"scenarios", "snapshots", "views"}


@app.get("/api/datasets/{ds_id}/items/{kind}")
def list_items(ds_id: str, kind: str):
    if kind not in KINDS | {"alerts"}:
        raise HTTPException(404, "Unknown item type")
    if kind == "snapshots" and storage.SCOPE.get() is not None:
        return []   # snapshots hold figures for every location
    return storage.list_items(ds_id, kind.rstrip("s") if kind == "alerts" else kind)


@app.post("/api/datasets/{ds_id}/items/{kind}")
def add_item(ds_id: str, kind: str, item: SavedItem):
    _meta_or_404(ds_id)
    if kind not in KINDS:
        raise HTTPException(404, "Unknown item type")
    return storage.add_item(ds_id, kind, item.name, item.payload)


@app.post("/api/datasets/{ds_id}/alerts")
def add_alert(ds_id: str, rule: AlertRule):
    _meta_or_404(ds_id)
    return storage.add_item(ds_id, "alert", rule.name, rule.model_dump())


@app.delete("/api/items/{item_id}")
def delete_item(item_id: str):
    storage.delete_item(item_id)
    return {"ok": True}


# frontend -------------------------------------------------------------------
if DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.middleware("http")
    async def cache_assets(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/assets/") and response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"  # file names change per build
        elif response.headers.get("content-type", "").startswith("text/html"):
            response.headers["Cache-Control"] = "no-cache"
        return response

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = (DIST / path).resolve()
        inside = f.is_relative_to(DIST.resolve())
        return FileResponse(f if path and inside and f.is_file() else DIST / "index.html")
