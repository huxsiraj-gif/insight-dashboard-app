"""Reading uploaded files, detecting column types and applying cleaning rules."""
from __future__ import annotations

import io
import re
import warnings

import numpy as np
import pandas as pd

DATE_NAME = re.compile(r"date|month|period|time|day|week|year|quarter", re.I)
TARGET_NAME = re.compile(r"target|budget|plan|goal|quota|forecast", re.I)
NUM_STRIP = re.compile(r"[,\s$€£¥₹%]")


def read_upload(filename: str, content: bytes) -> dict[str, pd.DataFrame]:
    """Return {sheet_name: DataFrame}. CSV files give a single sheet."""
    name = filename.lower()
    if name.endswith((".csv", ".txt")):
        text = content.decode("utf-8-sig", errors="replace")
        return {"Sheet1": pd.read_csv(io.StringIO(text), sep=None, engine="python")}
    if name.endswith((".xlsx", ".xlsm", ".xls")):
        engine = None if name.endswith(".xls") else "openpyxl"
        sheets = pd.read_excel(io.BytesIO(content), sheet_name=None, engine=engine)
        return {k: _tidy(v) for k, v in sheets.items() if not v.dropna(how="all").empty}
    raise ValueError("Unsupported file type. Upload .xlsx, .xls, .csv or .txt")


def _tidy(df: pd.DataFrame) -> pd.DataFrame:
    df = df.dropna(how="all").dropna(axis=1, how="all")
    cols, seen = [], {}
    for i, c in enumerate(df.columns):
        c = str(c).strip()
        if not c or c.startswith("Unnamed:"):
            c = f"Column {i + 1}"
        if c in seen:
            seen[c] += 1
            c = f"{c} ({seen[c]})"
        else:
            seen[c] = 0
        cols.append(c)
    df.columns = cols
    return df.reset_index(drop=True)


def to_number(s: pd.Series) -> pd.Series:
    if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
        return s.astype(float)
    t = s.astype("string").str.strip()
    neg = t.str.match(r"^\(.*\)$", na=False)
    t = t.str.replace(r"[()]", "", regex=True).str.replace(NUM_STRIP, "", regex=True)
    out = pd.to_numeric(t, errors="coerce")
    out[neg] = -out[neg]
    return out.astype(float)


def to_date(s: pd.Series, name: str = "") -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(s):
        return pd.to_datetime(s).dt.tz_localize(None) if getattr(s.dt, "tz", None) else s
    if pd.api.types.is_numeric_dtype(s):
        v = s.astype(float)
        ok = v.between(20000, 80000)
        if DATE_NAME.search(name) and ok.mean() > 0.8:
            return pd.to_datetime(v.where(ok), unit="D", origin="1899-12-30")
        if DATE_NAME.search(name) and v.dropna().between(1900, 2100).all() and v.notna().any():
            return pd.to_datetime(v.astype("Int64").astype("string"), format="%Y", errors="coerce")
        return pd.Series(pd.NaT, index=s.index)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pd.to_datetime(s.astype("string"), errors="coerce", format="mixed")


def detect_types(df: pd.DataFrame) -> dict[str, str]:
    """Each column becomes one of: date, number, category, text."""
    types: dict[str, str] = {}
    n = len(df)
    for c in df.columns:
        s = df[c]
        nn = s.dropna()
        if nn.empty:
            types[c] = "text"
            continue
        if pd.api.types.is_datetime64_any_dtype(s):
            types[c] = "date"
            continue
        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            d = to_date(s, c)
            types[c] = "date" if DATE_NAME.search(c) and d.notna().sum() >= 0.8 * len(nn) else "number"
            continue
        num = to_number(nn)
        if num.notna().mean() >= 0.8:
            types[c] = "number"
            continue
        d = to_date(nn, c)
        if d.notna().mean() >= 0.8:
            types[c] = "date"
            continue
        uniq = nn.astype("string").nunique()
        types[c] = "category" if uniq <= max(50, 0.05 * n) else "text"
    return types


def convert(df: pd.DataFrame, types: dict[str, str]) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    for c in df.columns:
        t = types.get(c, "text")
        if t == "number":
            out[c] = to_number(df[c])
        elif t == "date":
            out[c] = to_date(df[c], c)
        else:
            out[c] = df[c].astype("string").str.strip()
    return out


def clean(df: pd.DataFrame, types: dict[str, str], drop_duplicates: bool = False,
          missing: str = "keep", required: list[str] | None = None) -> tuple[pd.DataFrame, dict]:
    """Apply cleaning rules; returns the frame and a report of what changed."""
    report = {"rows_in": int(len(df)), "duplicates_removed": 0, "missing_filled": 0, "rows_dropped": 0}
    if drop_duplicates:
        before = len(df)
        df = df.drop_duplicates()
        report["duplicates_removed"] = int(before - len(df))
    nums = [c for c, t in types.items() if t == "number" and c in df.columns]
    if missing in ("zero", "prev") and nums:
        miss = int(df[nums].isna().sum().sum())
        df = df.copy()
        df[nums] = df[nums].fillna(0) if missing == "zero" else df[nums].ffill()
        report["missing_filled"] = miss - int(df[nums].isna().sum().sum())
    elif missing == "drop":
        cols = [c for c in (required or nums) if c in df.columns]
        before = len(df)
        df = df.dropna(subset=cols)
        report["rows_dropped"] = int(before - len(df))
    report["rows_out"] = int(len(df))
    return df.reset_index(drop=True), report


def suggest(df: pd.DataFrame, types: dict[str, str]) -> dict:
    """Pick sensible default columns for a fresh dataset."""
    dates = [c for c, t in types.items() if t == "date"]
    nums = [c for c, t in types.items() if t == "number"]
    cats = [c for c, t in types.items() if t == "category"]
    plain = [c for c in nums if not TARGET_NAME.search(c)]

    def pick(pattern: str, pool: list[str]) -> str | None:
        return next((c for c in pool if re.search(pattern, c, re.I)), None)

    # port operations first: throughput, then calls, then money
    measure = (pick(r"total.*teu|teu.*total", plain) or pick(r"\bteus?\b", plain)
               or pick(r"throughput|tonn|tons?\b|cargo|\bmt\b", plain) or pick(r"calls|vessels", plain)
               or pick(r"moves|lifts", plain) or pick(r"revenue|income|charges|amount|total|value", plain)
               or (plain[0] if plain else None))
    best_date = (pick(r"\bata\b|arriv", dates) or pick(r"\batb\b|berth", dates)
                 or max(dates, key=lambda c: df[c].notna().sum(), default=None))
    segment = pick(r"\bport\b|harbou?r", cats) or pick(r"terminal", cats) or pick(r"(vessel|ship).*type", cats) \
        or pick(r"berth|commodit|cargo", cats) \
        or (min(cats, key=lambda c: abs(df[c].nunique() - 6), default=None) if cats else None)
    return {
        "date_col": best_date,
        "measure": measure,
        "segment_col": segment,
        "cost_col": pick(r"cost|expense|opex", [c for c in plain if c != measure]),
        "driver_col": pick(r"tariff|rate|price|calls|vessels|crane.*h", [c for c in plain if c != measure]),
        "target_col": next((c for c in nums if TARGET_NAME.search(c)), None),
    }


def json_safe(v):
    if v is None:
        return None
    if isinstance(v, (pd.Timestamp, np.datetime64)):
        return None if pd.isna(v) else pd.Timestamp(v).isoformat()
    if isinstance(v, (float, np.floating)):
        return None if not np.isfinite(v) else float(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    if v is pd.NA or v is pd.NaT:
        return None
    return v


def records(df: pd.DataFrame, limit: int | None = None) -> list[dict]:
    part = df if limit is None else df.head(limit)
    return [{k: json_safe(v) for k, v in row.items()} for row in part.to_dict(orient="records")]
