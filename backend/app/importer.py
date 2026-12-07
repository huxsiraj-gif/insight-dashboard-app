"""Import Excel sheets into database tables and keep them in sync on re-upload.

Each sheet maps to one table. The sheet's first row gives the column names. On a later upload of
the same sheet, rows are matched on the table's key columns (or, with no key, on the whole row):
new rows are inserted, changed rows updated, identical rows left alone, and new columns added.
"""
from __future__ import annotations

import json
import re
import shutil
import time
import uuid
from collections import Counter
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sqlalchemy import Column, DateTime, Integer, MetaData, String, Table, bindparam, func, select, text

from . import storage as S
from .parsing import convert, detect_types, read_upload
from .port import facility_from_name, has_port_column

IMPORT_DIR = S.DATA_DIR / "imports"
KEY_NAME = re.compile(r"(^|_)(id|code|key|sku|no|number|ref|reference|uuid|email)$", re.I)
MAX_NAME = 60


class ImportError_(ValueError):
    pass


# ----------------------------------------------------------------- naming
def sql_name(raw: str, fallback: str = "col") -> str:
    s = re.sub(r"[^0-9a-zA-Z]+", "_", str(raw).strip()).strip("_").lower()
    if not s:
        s = fallback
    if s[0].isdigit():
        s = f"{fallback}_{s}"
    return s[:MAX_NAME].rstrip("_")


def column_map(headers: list[str], existing: list[dict] | None = None) -> list[dict]:
    """Map sheet headers to SQL column names, reusing existing table columns where they match."""
    existing = existing or []
    by_col = {c["column"]: c for c in existing}
    by_name = {c["name"].strip().lower(): c for c in existing}
    used = set(by_col) | set(S.SYS_COLS)
    out = []
    for h in headers:
        hit = by_name.get(str(h).strip().lower()) or by_col.get(sql_name(h))
        if hit and hit["column"] not in {o["column"] for o in out}:
            out.append({"name": str(h), "column": hit["column"], "existing": True, "type": hit["type"]})
            continue
        base = sql_name(h)
        col, n = base, 2
        while col in used or col in {o["column"] for o in out}:
            col = f"{base[:MAX_NAME - 4]}_{n}"
            n += 1
        out.append({"name": str(h), "column": col, "existing": False})
    return out


def free_table_name(raw: str) -> str:
    base = sql_name(raw, "sheet")
    if base.startswith("_"):
        base = "t" + base
    name, n = base, 2
    taken = {m["table_name"] for m in S.list_datasets()}
    while name in taken or S.table_exists(name):
        name = f"{base[:MAX_NAME - 4]}_{n}"
        n += 1
    return name


def _overlap(headers: list[str], meta: dict) -> float:
    have = {sql_name(c["name"]) for c in meta["columns_map"]}
    mine = {sql_name(h) for h in headers}
    return len(have & mine) / max(1, len(mine))


def match_table(sheet: str, filename: str, headers: list[str]) -> dict | None:
    """An existing table this sheet was imported into before: same sheet name and mostly the same columns."""
    sn, fn = sheet.strip().lower(), filename.strip().lower()
    cands = [m for m in S.list_datasets()
             if ((m["sheet"] or "").lower() == sn or m["table_name"] == sql_name(sheet, "sheet"))
             and _overlap(headers, m) >= 0.5]
    same_file = [m for m in cands if (m["source"] or "").lower() == fn]
    return (same_file or cands or [None])[0]


def match_port_table(headers: list[str]) -> dict | None:
    """A table of the same kind of port data (nearly the same columns, including Port)."""
    mine = {sql_name(h) for h in headers}

    def jaccard(m):
        have = {sql_name(c["name"]) for c in m["columns_map"]}
        return len(have & mine) / max(1, len(have | mine))

    cands = [(m, jaccard(m)) for m in S.list_datasets() if has_port_column([c["name"] for c in m["columns_map"]])]
    cands = [x for x in cands if x[1] >= 0.75]
    return max(cands, key=lambda x: x[1])[0] if cands else None


def suggest_keys(df: pd.DataFrame, cmap: list[dict]) -> list[str]:
    for c in cmap:
        s = df[c["name"]]
        if KEY_NAME.search(c["column"]) and s.notna().all() and s.astype("string").str.strip().is_unique:
            return [c["column"]]
    return []


# ----------------------------------------------------------------- value normalisation
def _norm(v, t: str) -> str:
    if v is None or v is pd.NA or v is pd.NaT or (isinstance(v, float) and np.isnan(v)):
        return ""
    if t == "number":
        try:
            return format(float(v), ".12g")
        except (TypeError, ValueError):
            return str(v)
    if t == "date":
        try:
            return pd.Timestamp(v).isoformat()
        except (TypeError, ValueError):
            return str(v)
    return str(v).strip()


def _fingerprints(df: pd.DataFrame, cols: list[str], types: dict[str, str]) -> list[str]:
    parts = [df[c].map(lambda v, t=types[c]: _norm(v, t)) for c in cols]
    if not parts:
        return [""] * len(df)
    return list(pd.concat(parts, axis=1).astype(str).agg("\x1f".join, axis=1)) if len(df) else []


def _db_value(v, t: str):
    if v is None or v is pd.NA or v is pd.NaT:
        return None
    if t == "number":
        f = float(v)
        return None if not np.isfinite(f) else f
    if t == "date":
        return None if pd.isna(v) else pd.Timestamp(v).to_pydatetime()
    return None if (isinstance(v, float) and np.isnan(v)) else str(v)


# ----------------------------------------------------------------- core sync
def _prepare(df: pd.DataFrame, cmap: list[dict], detected: dict[str, str]) -> tuple[pd.DataFrame, dict, int]:
    """Typed frame with SQL column names; existing columns keep their type."""
    types = {c["column"]: (c["type"] if c["existing"] else detected[c["name"]]) for c in cmap}
    raw = df.rename(columns={c["name"]: c["column"] for c in cmap})[[c["column"] for c in cmap]]
    typed = convert(raw, types)
    lost = int(sum((typed[c].isna() & raw[c].notna()).sum() for c in typed.columns))
    return typed, types, lost


def sync(df: pd.DataFrame, *, table: str, new: bool, key_columns: list[str], remove_missing: bool,
         display_name: str, sheet: str, source: str, dry_run: bool = False,
         types_override: dict[str, str] | None = None) -> dict:
    df = df.dropna(how="all").reset_index(drop=True)
    meta = None if new else S.get_meta(table)
    if not new and not meta:
        raise ImportError_(f"Table '{table}' was not created by this app")
    if new and (S.get_meta(table) or S.table_exists(table)):
        raise ImportError_(f"A table named '{table}' already exists")
    cmap = column_map(list(df.columns), meta["columns_map"] if meta else None)
    detected = {**detect_types(df), **(types_override or {})}
    typed, types, lost = _prepare(df, cmap, detected)
    cols = [c["column"] for c in cmap]
    keys = [k for k in key_columns if k in cols]
    if key_columns and len(keys) != len(key_columns):
        raise ImportError_("Key columns must be columns of the sheet")
    if keys:
        blank = typed[keys].isna().any(axis=1)
        if blank.any():
            raise ImportError_(f"{int(blank.sum())} rows have an empty key ({', '.join(keys)})")

    # existing rows
    existing = pd.DataFrame(columns=["_row_id", *cols])
    if meta:
        t = S.data_table(table)
        have = [c for c in cols if c in t.c]
        with S.engine().connect() as c:
            existing = pd.read_sql(select(t.c._row_id, *[t.c[x] for x in have]), c)
        for x in cols:
            if x not in existing.columns:
                existing[x] = None
        existing = pd.concat([existing[["_row_id"]], convert(existing[cols], types)], axis=1)

    inserts, updates, unchanged, dup_in_file, matched = [], [], 0, 0, set()
    if keys:
        inc_key = _fingerprints(typed, keys, types)
        inc_full = _fingerprints(typed, cols, types)
        last: dict[str, int] = {}
        for i, k in enumerate(inc_key):
            if k in last:
                dup_in_file += 1
            last[k] = i
        ex_key = _fingerprints(existing, keys, types)
        ex_full = _fingerprints(existing, cols, types)
        ex = {}
        for rid, k, f in zip(existing["_row_id"], ex_key, ex_full):
            ex.setdefault(k, (int(rid), f))
        for k, i in sorted(last.items(), key=lambda kv: kv[1]):
            if k in ex:
                rid, f = ex[k]
                matched.add(rid)
                if f == inc_full[i]:
                    unchanged += 1
                else:
                    updates.append((rid, i))
            else:
                inserts.append(i)
    else:
        # whole-row matching that keeps genuine duplicate rows: insert only the extra copies
        inc_full = _fingerprints(typed, cols, types)
        ex_rows: dict[str, list[int]] = {}
        for rid, f in zip(existing["_row_id"], _fingerprints(existing, cols, types)):
            ex_rows.setdefault(f, []).append(int(rid))
        seen: Counter = Counter()
        for i, f in enumerate(inc_full):
            seen[f] += 1
            pool = ex_rows.get(f, [])
            if seen[f] <= len(pool):
                matched.add(pool[seen[f] - 1])
                unchanged += 1
            else:
                inserts.append(i)
    deletes = [int(r) for r in existing["_row_id"] if int(r) not in matched] if remove_missing else []
    new_cols = [c for c in cmap if not c["existing"]]
    missing_cols = [c["name"] for c in (meta["columns_map"] if meta else []) if c["column"] not in cols]

    report = {
        "table": table, "new_table": new, "rows_in_file": int(len(df)), "inserted": len(inserts),
        "updated": len(updates), "unchanged": unchanged, "deleted": len(deletes),
        "duplicate_keys_in_file": dup_in_file, "values_not_converted": lost,
        "added_columns": [c["name"] for c in new_cols] if meta else [],
        "columns_not_in_file": missing_cols, "key_columns": keys,
        "columns": [{"name": c["name"], "column": c["column"], "type": types[c["column"]],
                     "new": not c["existing"]} for c in cmap],
    }
    if dry_run:
        return report

    upload_id = uuid.uuid4().hex[:12]
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    e = S.engine()
    with e.begin() as conn:
        if new:
            t = Table(table, MetaData(),
                      Column("_row_id", Integer, primary_key=True, autoincrement=True),
                      *[Column(c, S.SQL_TYPE[types[c]]) for c in cols],
                      Column("_created_at", DateTime), Column("_updated_at", DateTime),
                      Column("_upload_id", String(32)))
            t.create(conn)
            if S.is_postgres():  # keep the table private to the API (Supabase exposes public tables)
                conn.execute(text(f"alter table {e.dialect.identifier_preparer.quote(table)} enable row level security"))
        else:
            q = e.dialect.identifier_preparer.quote
            for c in new_cols:
                ddl = S.SQL_TYPE[types[c["column"]]]().compile(dialect=e.dialect)
                conn.execute(text(f"alter table {q(table)} add column {q(c['column'])} {ddl}"))
            t = Table(table, MetaData(), autoload_with=conn)

        def row(i: int) -> dict:
            return {c: _db_value(typed.at[i, c], types[c]) for c in cols}

        if inserts:
            conn.execute(t.insert(), [{**row(i), "_created_at": now, "_updated_at": now, "_upload_id": upload_id}
                                      for i in inserts])
        if updates:
            stmt = t.update().where(t.c._row_id == bindparam("b_rid")).values(
                {**{c: bindparam(f"b_{c}") for c in cols}, "_updated_at": now, "_upload_id": upload_id})
            conn.execute(stmt, [{"b_rid": rid, **{f"b_{k}": v for k, v in row(i).items()}} for rid, i in updates])
        if deletes:
            for start in range(0, len(deletes), 500):
                conn.execute(t.delete().where(t.c._row_id.in_(deletes[start:start + 500])))

        count = conn.execute(select(func.count()).select_from(t)).scalar_one()
        all_cols = (meta["columns_map"] if meta else []) + [{"name": c["name"], "column": c["column"],
                                                             "type": types[c["column"]]} for c in new_cols]
        stamp = time.time()
        if new:
            conn.execute(S.registry.insert().values(
                table_name=table, display_name=display_name, sheet_name=sheet, source_file=source,
                columns=json.dumps(all_cols), key_columns=json.dumps(keys), row_count=count,
                created=stamp, updated=stamp))
        else:
            conn.execute(S.registry.update().where(S.registry.c.table_name == table).values(
                columns=json.dumps(all_cols), key_columns=json.dumps(keys), row_count=count,
                source_file=source or meta["source"], updated=stamp))
        conn.execute(S.uploads.insert().values(id=upload_id, table_name=table, file=source, sheet=sheet,
                                               report=json.dumps(report), created=stamp))
    S.invalidate()
    report["upload_id"] = upload_id
    report["row_count"] = int(count)
    return report


def import_frame(df: pd.DataFrame, name: str, source: str, types: dict | None = None) -> dict:
    """Create a new table from a frame (sample data, combined datasets)."""
    table = free_table_name(name)
    sync(df, table=table, new=True, key_columns=[], remove_missing=False, display_name=name,
         sheet=name, source=source, types_override=types)
    return S.get_meta(table)


# ----------------------------------------------------------------- two-step upload
def _cleanup_old() -> None:
    if IMPORT_DIR.exists():
        for d in IMPORT_DIR.iterdir():
            if d.is_dir() and time.time() - d.stat().st_mtime > 86400:
                shutil.rmtree(d, ignore_errors=True)


def preview(filename: str, content: bytes) -> dict:
    _cleanup_old()
    sheets = read_upload(filename, content)
    if not sheets:
        raise ImportError_("The file has no data")
    imp = uuid.uuid4().hex[:12]
    folder = IMPORT_DIR / imp
    folder.mkdir(parents=True)
    out = []
    for i, (sheet, df) in enumerate(sheets.items()):
        df = df.dropna(how="all")
        # files are often uploaded one port at a time with no Port column: ask which port or terminal it is
        # for, guessing from the sheet or file name
        has_col = has_port_column([str(c) for c in df.columns])
        guess = None if has_col else facility_from_name(sheet, filename.rsplit(".", 1)[0])
        safe = df.copy()
        for c in safe.columns:  # parquet needs one type per column
            if safe[c].dtype == object:
                safe[c] = safe[c].map(lambda v: None if pd.isna(v) else str(v)).astype("string")
        safe.to_parquet(folder / f"{i}.parquet", index=False)
        headers = [str(c) for c in df.columns] + ([] if has_col else ["Port"])
        hit = match_table(sheet, filename, headers)
        if not hit and not has_col:   # another port's file with the same columns: add to that table
            hit = match_port_table(headers)
        cmap = column_map(list(df.columns), hit["columns_map"] if hit else None)
        keys = [k for k in (hit["key_columns"] if hit else suggest_keys(df, cmap)) if k != "port"]
        entry = {
            "index": i, "sheet": sheet, "rows": int(len(df)),
            "target": {"mode": "existing", "table": hit["table_name"]} if hit
            else {"mode": "new", "table": free_table_name(sheet)},
            "key_columns": keys, "remove_missing": False, "port": guess, "has_port_column": has_col,
            "headers": [{"name": c["name"], "column": c["column"]} for c in cmap],
            "sample": json.loads(df.head(5).to_json(orient="records", date_format="iso")),
        }
        entry["plan"] = _plan(folder, filename, entry)
        out.append(entry)
    (folder / "meta.json").write_text(json.dumps({"filename": filename, "sheets": [s["sheet"] for s in out]}))
    return {"import_id": imp, "filename": filename, "sheets": out}


def _load_sheet(imp: str, index: int) -> tuple[pd.DataFrame, dict]:
    if not re.fullmatch(r"[0-9a-f]{12}", imp):
        raise ImportError_("Unknown import")
    folder = IMPORT_DIR / imp
    if not (folder / "meta.json").exists():
        raise ImportError_("This upload has expired; upload the file again")
    meta = json.loads((folder / "meta.json").read_text())
    if not 0 <= index < len(meta["sheets"]):
        raise ImportError_("Unknown sheet")
    return pd.read_parquet(folder / f"{index}.parquet"), meta


def with_port(df: pd.DataFrame, port: str | None, keys: list[str]) -> tuple[pd.DataFrame, list[str]]:
    """The port or terminal chosen at upload becomes a Port column (when the sheet has none), and part
    of the key: the same Call ID can occur at two ports."""
    keys = list(keys or [])
    if port and not has_port_column([str(c) for c in df.columns]):
        df = df.copy()
        df.insert(0, "Port", port)
        if keys and "port" not in keys:
            keys = ["port", *keys]
    elif "port" in keys and "Port" not in df.columns:
        keys.remove("port")
    return df, keys


def _plan(folder, filename: str, choice: dict) -> dict:
    df, keys = with_port(pd.read_parquet(folder / f"{choice['index']}.parquet"), choice.get("port"),
                         choice.get("key_columns", []))
    choice = {**choice, "key_columns": keys}
    tgt = choice["target"]
    try:
        return sync(df, table=tgt["table"] if tgt["mode"] == "existing" else sql_name(tgt["table"], "sheet"),
                    new=tgt["mode"] == "new", key_columns=choice.get("key_columns", []),
                    remove_missing=choice.get("remove_missing", False), display_name=choice["sheet"],
                    sheet=choice["sheet"], source=filename, dry_run=True)
    except ImportError_ as e:
        return {"error": str(e)}


def plan(imp: str, choice: dict) -> dict:
    _, meta = _load_sheet(imp, int(choice["index"]))
    return _plan(IMPORT_DIR / imp, meta["filename"], {**choice, "sheet": meta["sheets"][int(choice["index"])]})


def commit(imp: str, choices: list[dict]) -> list[dict]:
    results = []
    filename = None
    for ch in choices:
        if ch.get("skip"):
            continue
        df, meta = _load_sheet(imp, int(ch["index"]))
        df, keys = with_port(df, ch.get("port"), ch.get("key_columns", []))
        ch = {**ch, "key_columns": keys}
        filename = meta["filename"]
        sheet = meta["sheets"][int(ch["index"])]
        tgt = ch["target"]
        new = tgt["mode"] == "new"
        table = sql_name(tgt["table"], "sheet") if new else tgt["table"]
        if new and table.startswith("_"):
            table = "t" + table
        try:
            rep = sync(df, table=table, new=new, key_columns=ch.get("key_columns", []),
                       remove_missing=bool(ch.get("remove_missing")), display_name=tgt.get("display_name") or sheet,
                       sheet=sheet, source=filename)
            results.append({"sheet": sheet, **rep})
        except ImportError_ as e:
            results.append({"sheet": sheet, "table": table, "error": str(e)})
    if filename and all("error" not in r for r in results):
        shutil.rmtree(IMPORT_DIR / imp, ignore_errors=True)
    return results
