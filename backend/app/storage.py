"""Database storage: every imported sheet is a real table.

DATABASE_URL picks the database. Unset, a local SQLite file is used. For Supabase use the
Postgres connection string from Project settings -> Database, e.g.
postgresql+psycopg://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
"""
from __future__ import annotations

import json
import os
import re
import time
import uuid
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path

import pandas as pd
from sqlalchemy import (Column, DateTime, Float, Integer, MetaData, String, Table, Text, create_engine, event,
                        inspect, select, text)
from sqlalchemy.engine import Engine

DATA_DIR = Path(os.environ.get("INSIGHT_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

# system tables and system columns in data tables start with these
META_PREFIX = "_insight_"
SYS_COLS = ("_row_id", "_created_at", "_updated_at", "_upload_id")


def _url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{DATA_DIR / 'insight.db'}"
    if url.startswith("postgres://"):  # the form Supabase and Heroku show
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _schema() -> str | None:
    """DB_SCHEMA puts all tables in that PostgreSQL schema instead of public."""
    s = os.environ.get("DB_SCHEMA", "").strip()
    if s and not re.fullmatch(r"[a-z_][a-z0-9_]{0,62}", s):
        raise ValueError("DB_SCHEMA must be lower-case letters, digits and underscores")
    return s or None


@lru_cache(maxsize=1)
def engine() -> Engine:
    e = create_engine(_url(), pool_pre_ping=True)
    schema = _schema()
    if schema and e.dialect.name == "postgresql":
        @event.listens_for(e, "connect")
        def _search_path(dbapi_conn, _rec):  # every connection works inside the schema
            with dbapi_conn.cursor() as cur:
                cur.execute(f'set search_path to "{schema}"')
            dbapi_conn.commit()

    META.create_all(e)
    if e.dialect.name == "postgresql":  # keep app tables out of Supabase's public API
        with e.begin() as c:
            for t in META.sorted_tables:
                c.execute(text(f"alter table {e.dialect.identifier_preparer.quote(t.name)} enable row level security"))
    return e


def is_postgres() -> bool:
    return engine().dialect.name == "postgresql"


META = MetaData()
registry = Table(
    f"{META_PREFIX}tables", META,
    Column("table_name", String(63), primary_key=True),
    Column("display_name", Text, nullable=False),
    Column("sheet_name", Text),
    Column("source_file", Text),
    Column("columns", Text, nullable=False),      # json: [{name, column, type}]
    Column("key_columns", Text, nullable=False),  # json: [db column names]
    Column("row_count", Integer, nullable=False, default=0),
    Column("created", Float, nullable=False),
    Column("updated", Float, nullable=False),
)
uploads = Table(
    f"{META_PREFIX}uploads", META,
    Column("id", String(32), primary_key=True),
    Column("table_name", String(63), nullable=False, index=True),
    Column("file", Text), Column("sheet", Text),
    Column("report", Text, nullable=False),  # json
    Column("created", Float, nullable=False),
)
items = Table(
    f"{META_PREFIX}items", META,
    Column("id", String(32), primary_key=True),
    Column("dataset_id", String(63), nullable=False, index=True),
    Column("kind", String(32), nullable=False),
    Column("name", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("created", Float, nullable=False),
)

users = Table(
    f"{META_PREFIX}users", META,
    Column("id", String(32), primary_key=True),
    Column("username", String(64), nullable=False, unique=True),
    Column("name", Text, nullable=False),
    Column("role", String(16), nullable=False),          # admin | editor | viewer
    Column("password", Text, nullable=False),            # pbkdf2_sha256$iterations$salt$hash
    Column("active", Integer, nullable=False, default=1),
    Column("session_version", Integer, nullable=False, default=1),  # bump to sign the user out everywhere
    Column("created", Float, nullable=False),
    Column("last_login", Float),
)

SQL_TYPE = {"number": Float, "date": DateTime, "category": Text, "text": Text}


# ----------------------------------------------------------------- registry
def _meta(r) -> dict:
    d = dict(r._mapping)
    cols = json.loads(d["columns"])
    return {
        "id": d["table_name"], "table_name": d["table_name"], "name": d["display_name"],
        "sheet": d["sheet_name"], "source": d["source_file"], "rows": d["row_count"],
        "columns": len(cols), "columns_map": cols, "key_columns": json.loads(d["key_columns"]),
        "types": {c["name"]: c["type"] for c in cols}, "created": d["created"], "updated": d["updated"],
    }


# The registry is read on almost every request; each read is a round trip to the database, which
# is slow when the database is far away (Supabase). This process is the only writer, so the
# registry and table definitions are cached here and dropped whenever this process writes.
_CACHE_TTL = 300.0
_cache: dict[str, tuple[float, object]] = {}


def _cached(key: str, load):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _CACHE_TTL:
        return hit[1]
    value = load()
    _cache[key] = (time.time(), value)
    return value


def invalidate() -> None:
    """Forget cached registry rows and table definitions (call after any write)."""
    _cache.clear()


def _registry() -> dict[str, dict]:
    def load():
        with engine().connect() as c:
            rows = c.execute(select(registry).order_by(registry.c.updated.desc())).fetchall()
        return {r.table_name: _meta(r) for r in rows}
    return _cached("registry", load)


def list_datasets() -> list[dict]:
    return [dict(m) for m in _registry().values()]


def get_meta(ds_id: str) -> dict | None:
    m = _registry().get(ds_id)
    return dict(m) if m else None


def table_exists(name: str) -> bool:
    return inspect(engine()).has_table(name)


def data_table(name: str) -> Table:
    return _cached(f"table:{name}", lambda: Table(name, MetaData(), autoload_with=engine()))


# The locations the signed-in user may see (None: everything). Set per request by the sign-in check;
# every read of port data goes through load_frame, so the rows are limited here.
SCOPE: ContextVar[list[str] | None] = ContextVar("scope", default=None)


def load_frame(ds_id: str) -> pd.DataFrame:
    meta = get_meta(ds_id)
    if not meta:
        raise LookupError("Dataset not found")
    df = _load(ds_id, meta["updated"]).copy()
    scope = SCOPE.get()
    if scope is not None:
        from .port import scope_rows
        df = scope_rows(df, scope).reset_index(drop=True)
    return df


@lru_cache(maxsize=8)
def _load(ds_id: str, updated: float) -> pd.DataFrame:
    meta = get_meta(ds_id)
    t = data_table(ds_id)
    cols = [c for c in meta["columns_map"] if c["column"] in t.c]
    with engine().connect() as c:
        df = pd.read_sql(select(*[t.c[x["column"]] for x in cols]).order_by(t.c._row_id), c)
    return df.rename(columns={x["column"]: x["name"] for x in cols})


def delete_dataset(ds_id: str) -> None:
    e = engine()
    with e.begin() as c:
        c.execute(registry.delete().where(registry.c.table_name == ds_id))
        c.execute(uploads.delete().where(uploads.c.table_name == ds_id))
        c.execute(items.delete().where(items.c.dataset_id == ds_id))
        q = e.dialect.identifier_preparer.quote(ds_id)
        c.execute(text(f"drop table if exists {q}"))
    invalidate()


def rename_dataset(ds_id: str, name: str) -> None:
    with engine().begin() as c:
        c.execute(registry.update().where(registry.c.table_name == ds_id).values(display_name=name))
    invalidate()


def list_uploads(ds_id: str) -> list[dict]:
    with engine().connect() as c:
        rows = c.execute(select(uploads).where(uploads.c.table_name == ds_id)
                         .order_by(uploads.c.created.desc())).fetchall()
    return [{**dict(r._mapping), "report": json.loads(r.report)} for r in rows]


# ----------------------------------------------------------------- saved items
def add_item(ds_id: str, kind: str, name: str, payload: dict) -> dict:
    it = {"id": uuid.uuid4().hex[:12], "dataset_id": ds_id, "kind": kind, "name": name,
          "payload": payload, "created": time.time()}
    with engine().begin() as c:
        c.execute(items.insert().values(**{**it, "payload": json.dumps(payload)}))
    return it


def list_items(ds_id: str, kind: str) -> list[dict]:
    with engine().connect() as c:
        rows = c.execute(select(items).where(items.c.dataset_id == ds_id, items.c.kind == kind)
                         .order_by(items.c.created)).fetchall()
    return [{**dict(r._mapping), "payload": json.loads(r.payload)} for r in rows]


def delete_item(item_id: str) -> None:
    with engine().begin() as c:
        c.execute(items.delete().where(items.c.id == item_id))


# ----------------------------------------------------------------- users
USER_ITEMS = "_users"   # user settings kept in the items table: no change to the users table


def user_locations() -> dict[str, list[str]]:
    return {it["name"]: it["payload"].get("locations", []) for it in list_items(USER_ITEMS, "locations")}


def set_user_locations(user_id: str, locations: list[str]) -> None:
    with engine().begin() as c:
        c.execute(items.delete().where(items.c.dataset_id == USER_ITEMS, items.c.kind == "locations",
                                       items.c.name == user_id))
    if locations:
        add_item(USER_ITEMS, "locations", user_id, {"locations": locations})


def all_users() -> list[dict]:
    with engine().connect() as c:
        rows = [dict(r._mapping) for r in c.execute(select(users).order_by(users.c.created)).fetchall()]
    locs = user_locations() if rows else {}
    return [{**u, "locations": locs.get(u["id"], [])} for u in rows]


def add_user(username: str, name: str, role: str, password_hash: str) -> dict:
    u = {"id": uuid.uuid4().hex[:16], "username": username, "name": name, "role": role, "password": password_hash,
         "active": 1, "session_version": 1, "created": time.time(), "last_login": None}
    with engine().begin() as c:
        c.execute(users.insert().values(**u))
    return {**u, "locations": []}


def update_user(user_id: str, **fields) -> None:
    with engine().begin() as c:
        c.execute(users.update().where(users.c.id == user_id).values(**fields))


def delete_user(user_id: str) -> None:
    with engine().begin() as c:
        c.execute(users.delete().where(users.c.id == user_id))
    set_user_locations(user_id, [])
