"""Port operations KPIs: vessel calls, turnaround, berth occupancy, throughput, productivity, dwell, revenue.

Columns are matched to roles by their names (e.g. "ATA" -> arrival, "TEU" -> teu). The user can
override any role. The same code handles per-call sheets (one row per vessel call, with
arrival/berthing/departure times) and summary sheets (one row per month/port with totals).
"""
from __future__ import annotations

import re

import numpy as np
import pandas as pd

from . import analytics as A
from . import storage
from .parsing import clean, convert

# role -> (label, column type, name pattern)
ROLES: dict[str, tuple[str, str, str]] = {
    "arrival":     ("Arrival time (ATA)", "date", r"\bata\b|actual.*arriv|arriv|\beta\b|anchor"),
    "berthing":    ("Berthing time (ATB)", "date", r"\batb\b|berth(ing|ed)?.*(time|date)|alongside|all ?fast|\bberthed\b"),
    "departure":   ("Departure time (ATD)", "date", r"\batd\b|depart|sail|cast ?off|unberth"),
    "date":        ("Period / date", "date", r"date|month|period|year|day|week"),
    "port":        ("Port / harbour", "category", r"\bport\b|harbou?r|station|location|island"),
    "terminal":    ("Terminal", "category", r"terminal"),
    "berth":       ("Berth", "category", r"berth|wharf|jetty|quay"),
    "vessel":      ("Vessel name", "any", r"vessel.*name|ship.*name|^vessel$|^ship$|imo|call ?sign|voyage"),
    "vessel_type": ("Vessel type", "category", r"(vessel|ship).*(type|category|class)|^type$"),
    "agent":       ("Vessel agent", "category", r"agent"),
    "commodity":   ("Commodity / cargo type", "category", r"commodit|cargo.*(type|cat)|goods|product"),
    "direction":   ("Import / export", "category", r"import|export|direction|trade|movement|in ?/ ?out"),
    "flow":        ("Cargo flow (international / transit)", "category", r"cargo ?flow|^flow$|transit|trans-?ship|routing"),
    "calls":       ("Vessel calls (count column)", "number", r"calls|no\.? of vessels|number of vessels|vessels?$"),
    "teu":         ("TEU", "number", r"\bteus?\b"),
    "boxes":       ("Containers (boxes)", "number", r"box|containers?|cntr|no\.? of cont|\b(20|40|45)\b.*\bunits?\b"),
    "tonnes":      ("Cargo tonnes", "number", r"tonn|tons?\b|\bmt\b|weight|tonnage|freight|cargo ?(qty|vol|quantity)"),
    "moves":       ("Crane moves", "number", r"moves|lifts"),
    "crane_hours": ("Crane / gang hours", "number", r"crane.*h|gang.*h|working.*h|operat.*h|ops.*h|machine.*h"),
    "dwell":       ("Dwell days", "number", r"dwell|storage.*day|days.*(yard|storage)"),
    "revenue":     ("Revenue", "number", r"revenue|income|charges?|amount|tariff|billing|fees?|mvr|usd"),
    "grt":         ("Vessel size (GRT/GT)", "number", r"\bgrt\b|\bgt\b|gross.*ton|\bdwt\b|\bnrt\b|\bloa\b"),
}
# roles that may combine several columns (e.g. "TEU discharged" + "TEU loaded")
MULTI = {"teu", "tonnes", "boxes", "revenue"}
NOT_TONNES = re.compile(r"\bgrt\b|\bgt\b|gross|\bdwt\b|\bnrt\b|per\b|/", re.I)
IMPORT_NAME = re.compile(r"discharg|import|unload|\bin\b|landed", re.I)
EXPORT_NAME = re.compile(r"load(ed|ing)?\b(?<!unload)|export|\bout\b|shipped", re.I)


# a vessel with fewer TEU than this is a non-container vessel carrying a few boxes beside its freight tonnes
CONTAINER_MIN_TEU = 10

def _words(name: str) -> str:
    """Column names from other systems often use underscores ("Unload_TEUS"): read them as spaces."""
    return re.sub(r"_+", " ", str(name))


def detect(types: dict[str, str], df: pd.DataFrame) -> dict:
    """Best guess of which column plays which role."""
    used: set[str] = set()
    roles: dict = {}
    order = ["arrival", "berthing", "departure", "teu", "boxes", "moves", "crane_hours", "dwell", "grt",
             "tonnes", "calls", "revenue", "flow", "agent", "terminal", "berth", "vessel_type", "commodity", "direction",
             "port", "vessel", "date"]
    for role in order:
        _, kind, pat = ROLES[role]
        pool = [c for c, t in types.items() if c in df.columns and c not in used
                and (kind == "any" and t in ("category", "text") or t == kind)]
        hits = [c for c in pool if re.search(pat, _words(c), re.I)]
        if role == "tonnes":
            hits = [c for c in hits if not NOT_TONNES.search(c)]
        if role in ("teu", "boxes", "tonnes", "revenue", "calls"):
            hits = [c for c in hits if not re.search(r"\bper\b|/|avg|average|rate|%", c, re.I)]
        if role == "arrival":
            hits = sorted(hits, key=lambda c: 0 if re.search(r"\bata\b|actual", c, re.I) else 1)
        if not hits:
            continue
        if role in MULTI:
            total = [c for c in hits if re.search(r"total|all", c, re.I)]
            pick = total[:1] or hits
        else:
            pick = hits[:1]
        used.update(pick)
        roles[role] = pick if role in MULTI else pick[0]
    if "date" not in roles:
        dates = [c for c, t in types.items() if t == "date" and c in df.columns]
        if dates and not any(roles.get(r) for r in ("arrival", "berthing", "departure")):
            roles["date"] = max(dates, key=lambda c: df[c].notna().sum())
    return roles


def _clean_roles(roles: dict, df: pd.DataFrame) -> dict:
    out = {}
    for k, v in roles.items():
        if k not in ROLES or v in (None, "", []):
            continue
        if k in MULTI:
            cols = [c for c in (v if isinstance(v, list) else [v]) if c in df.columns]
            if cols:
                out[k] = cols
        elif isinstance(v, str) and v in df.columns:
            out[k] = v
    return out


def _sum(df: pd.DataFrame, cols: list[str] | None) -> pd.Series | None:
    if not cols:
        return None
    return df[cols].apply(pd.to_numeric, errors="coerce").sum(axis=1, min_count=1)


def _hours(a: pd.Series, b: pd.Series) -> pd.Series:
    h = (pd.to_datetime(b, errors="coerce") - pd.to_datetime(a, errors="coerce")).dt.total_seconds() / 3600
    return h.where((h >= 0) & (h < 24 * 60))  # drop negative or absurd (> 60 days) durations


# MPL's structure: one main port, two regional ports, a terminal, two local harbours (not ports), and Thilafushi
# (a port still being developed). A port or terminal name is matched to its kind.
PORT_TYPES: list[tuple[str, re.Pattern]] = [
    ("Main port", re.compile(r"\bmch\b|mal[eé]'?\s*commercial|commercial\s*harbou?r|mal[eé]\s*port", re.I)),
    ("Regional port", re.compile(r"\b(kpl|hpl)\b|kulhudhu+h?f+ushi|hithadhoo|\baddu\b", re.I)),
    ("Terminal", re.compile(r"\bhmt\b|hulhumal[eé]", re.I)),
    ("Local harbour", re.compile(r"\b(mnh|mswh)\b|north\s*harbou?r|\bt\s*-?\s*jetty|jetty\s*harbou?r|south\s*-?\s*west", re.I)),
    ("Port under development", re.compile(r"thilafushi|\btlf\b", re.I)),
]
PORT_TYPE_ORDER = [t for t, _ in PORT_TYPES] + ["Other"]
# cargo already landed at MCH and moved on: transit to the regional ports, or containers transferred
# to Hulhumalé Terminal to be cleared there
TRANSIT = re.compile(r"transit|transfer|trans-?ship|feeder|relay|via\s*(?:mch|mal[eé])|from\s*(?:mch|mal[eé])", re.I)
DIRECT = re.compile(r"direct|international|foreign|overseas", re.I)


# MPL's facilities by their usual names, for files uploaded one port at a time
FACILITIES: list[tuple[str, re.Pattern]] = [
    ("Malé Commercial Harbour", re.compile(r"\bmch\b|commercial\s*harbou?r|mal[eé]'?\s*commercial", re.I)),
    ("Hulhumalé Terminal", re.compile(r"\bhmt\b|hulhumal[eé]", re.I)),
    ("Kulhudhuffushi Port", re.compile(r"\bkpl\b|kulhudhu+h?f+ushi", re.I)),
    ("Hithadhoo Port", re.compile(r"\bhpl\b|hithadhoo|\baddu\b", re.I)),
    ("North Harbour", re.compile(r"\bmnh\b|north\s*harbou?r", re.I)),
    ("T-Jetty Harbour", re.compile(r"\bmswh\b|\bt\s*-?\s*jetty|jetty\s*harbou?r|south\s*-?\s*west\s*harbou?r", re.I)),
    ("Thilafushi Port", re.compile(r"thilafushi|\btlf\b", re.I)),
]


def facility_from_name(*names: str) -> str | None:
    """The one MPL facility a file or sheet name refers to (e.g. 'KPL vessel calls 2026.xlsx')."""
    for n in names:
        text = re.sub(r"[_\-.]+", " ", n or "")
        hits = [name for name, rx in FACILITIES if rx.search(text)]
        if len(hits) == 1:
            return hits[0]
    return None


FACILITY_NAMES = [n for n, _ in FACILITIES]


def scope_rows(df: pd.DataFrame, allowed: list[str]) -> pd.DataFrame:
    """Only the rows for the given locations. A table with no port column shows nothing."""
    cols = [c for c in df.columns if has_port_column([str(c)])]
    if not cols:
        return df.iloc[0:0]
    col = sorted(cols, key=lambda c: 0 if re.fullmatch(r"\s*port\s*", str(c), re.I) else 1)[0]
    vals = df[col].astype("string")
    where = {v: facility_from_name(v) for v in vals.dropna().unique()}
    return df[vals.map(where).isin(allowed)]


def has_port_column(headers: list[str]) -> bool:
    return any(re.search(ROLES["port"][2] + "|" + ROLES["terminal"][2], h, re.I) for h in headers)


def port_type(name) -> str | None:
    if name is None or pd.isna(name):
        return None
    text = str(name)
    for kind, rx in PORT_TYPES:
        if rx.search(text):
            return kind
    return "Other"


def frame(df: pd.DataFrame, roles: dict) -> pd.DataFrame:
    """One standard table: a row per input row with derived port measures."""
    f = pd.DataFrame(index=df.index)
    when = roles.get("berthing") or roles.get("arrival") or roles.get("departure") or roles.get("date")
    f["when"] = pd.to_datetime(df[when], errors="coerce") if when else pd.NaT
    for k in ("port", "terminal", "berth", "vessel", "vessel_type", "agent", "commodity", "direction", "flow"):
        if roles.get(k):
            f[k] = df[roles[k]].astype("string").str.strip()
    for k in ("teu", "boxes", "tonnes", "revenue"):
        s = _sum(df, roles.get(k))
        if s is not None:
            f[k] = s
    for k in ("calls", "moves", "crane_hours", "dwell", "grt"):
        if roles.get(k):
            f[k] = pd.to_numeric(df[roles[k]], errors="coerce")
    per_call = bool(roles.get("arrival") or roles.get("berthing") or roles.get("departure") or roles.get("vessel"))
    if "calls" not in f and per_call:
        f["calls"] = 1.0
    # one row per voyage with both TEU and tonnes: container vessels are measured in TEU (unload + load),
    # non-container vessels in freight tonnes (FT), so the two are analysed apart. A non-container vessel
    # carries FT and may also carry a few boxes (under CONTAINER_MIN_TEU), so it is classed by its TEU.
    if per_call and "teu" in f and "tonnes" in f:
        teu = f["teu"].fillna(0)
        cont = teu >= CONTAINER_MIN_TEU
        other = (f["tonnes"].fillna(0) > 0) | (teu > 0)
        f["cargo_class"] = pd.Series(np.where(cont, "Containerised", np.where(other,
                                     "Non-containerised", "No cargo recorded")), index=f.index).astype("string")
    src = f["port"] if "port" in f else f["terminal"] if "terminal" in f else None
    if src is not None:
        kinds = src.map(port_type)
        if "port" in f and "terminal" in f:   # a terminal column can be more specific than the port column
            t = f["terminal"].map(port_type)
            kinds = kinds.where(kinds.notna() & (kinds != "Other"), t.fillna(kinds))
        if kinds.isin(PORT_TYPE_ORDER[:-1]).any():
            f["port_type"] = kinds.astype("string")
    if roles.get("arrival"):   # kept for call patterns: arrival day, hour and gaps between calls
        f["arr"] = pd.to_datetime(df[roles["arrival"]], errors="coerce")
        if roles.get("departure"):
            f["dep"] = pd.to_datetime(df[roles["departure"]], errors="coerce")
    if roles.get("arrival") and roles.get("berthing"):
        f["wait_h"] = _hours(df[roles["arrival"]], df[roles["berthing"]])
    if roles.get("berthing") and roles.get("departure"):
        f["berth_h"] = _hours(df[roles["berthing"]], df[roles["departure"]])
    if roles.get("arrival") and roles.get("departure"):
        f["turn_h"] = _hours(df[roles["arrival"]], df[roles["departure"]])
    elif "wait_h" in f and "berth_h" in f:
        f["turn_h"] = f["wait_h"] + f["berth_h"]
    return f


# metric key -> (label, unit, higher is better?)
METRICS: dict[str, tuple[str, str, bool | None]] = {
    "calls": ("Vessel calls", "", True),
    "cont_calls": ("Container vessel calls", "", True),
    "noncont_calls": ("Non-container vessel calls", "", True),
    "teu": ("TEU handled", "TEU", True),
    "boxes": ("Containers", "boxes", True),
    "tonnes": ("Cargo tonnes", "t", True),
    "turn_h": ("Avg turnaround", "h", False),
    "turn_cont_h": ("Port time, container vessels (median)", "h", False),
    "turn_noncont_h": ("Port time, non-container vessels (median)", "h", False),
    "wait_h": ("Avg waiting at anchorage", "h", False),
    "berth_h": ("Avg time at berth", "h", False),
    "occupancy": ("Berth occupancy", "%", None),
    "productivity": ("Crane productivity", "moves/h", True),
    "dwell": ("Avg dwell", "days", False),
    "revenue": ("Revenue", "", True),
    "rev_per_unit": ("Revenue per TEU / tonne", "", True),
    "teu_per_call": ("TEU per call", "TEU", True),
    "tonnes_per_call": ("Tonnes per call", "t", True),
}


def _measures(g: pd.DataFrame, hours: float | None, berths: int | None) -> dict:
    """KPI values for one group of rows (a period, a port, or everything)."""
    out: dict = {}

    def total(c):
        return float(g[c].sum(min_count=1)) if c in g and g[c].notna().any() else None

    def mean(c):
        return float(g[c].mean()) if c in g and g[c].notna().any() else None

    for c in ("calls", "teu", "boxes", "tonnes", "revenue"):
        out[c] = total(c)
    for c in ("turn_h", "wait_h", "berth_h", "dwell"):
        out[c] = mean(c)
    if "moves" in g and "crane_hours" in g:
        mv, hr = total("moves"), total("crane_hours")
        out["productivity"] = mv / hr if mv is not None and hr else None
    if "berth_h" in g and hours and berths:
        bh = total("berth_h")
        out["occupancy"] = bh / (hours * berths) if bh is not None else None
    calls = out.get("calls")
    if "cargo_class" in g:
        cc, nc = g["cargo_class"] == "Containerised", g["cargo_class"] == "Non-containerised"
        cw = g["calls"] if "calls" in g else pd.Series(1.0, index=g.index)
        out["cont_calls"], out["noncont_calls"] = float(cw[cc].sum()), float(cw[nc].sum())
        if out["cont_calls"] and out.get("teu") is not None:
            out["teu_per_call"] = out["teu"] / out["cont_calls"]
        if out["noncont_calls"]:
            out["tonnes_per_call"] = float(g.loc[nc, "tonnes"].sum()) / out["noncont_calls"]
        if "turn_h" in g:   # medians: a few vessels lie in port for weeks
            for key, m in (("turn_cont_h", cc), ("turn_noncont_h", nc)):
                v = g.loc[m, "turn_h"].dropna()
                out[key] = float(v.median()) if len(v) else None
    elif calls:
        out["teu_per_call"] = out["teu"] / calls if out.get("teu") is not None else None
        out["tonnes_per_call"] = out["tonnes"] / calls if out.get("tonnes") is not None else None
    if out.get("revenue") is not None:
        base = out.get("teu") or out.get("tonnes")
        out["rev_per_unit"] = out["revenue"] / base if base else None
    return {k: A.fnum(v) for k, v in out.items() if v is not None}


def _period_hours(p: pd.Period) -> float:
    return (p.end_time - p.start_time).total_seconds() / 3600


def analyze(ds_id: str, filters: dict[str, list[str]], period: str, roles_in: dict | None,
            berths_in: int | None, cleaning: dict | None = None) -> dict:
    meta = storage.get_meta(ds_id)
    if not meta:
        raise LookupError("Dataset not found")
    cleaning = cleaning or {}
    types = {**meta["types"], **cleaning.get("types", {})}
    df = convert(storage.load_frame(ds_id), types)
    df, _ = clean(df, types, cleaning.get("drop_duplicates", False), cleaning.get("missing", "keep"))
    for col, allowed in (filters or {}).items():
        if col in df.columns and allowed:
            df = df[df[col].astype("string").isin(allowed)]

    detected = detect(types, df)
    roles = _clean_roles({**detected, **(roles_in or {})}, df)
    f = frame(df, roles)
    berths = berths_in or (int(f["berth"].nunique()) if "berth" in f and f["berth"].notna().any() else None)

    # overall
    dated = f[f["when"].notna()]
    span_h = None
    periods: list[pd.Period] = []
    if len(dated):
        pr = dated["when"].dt.to_period(A.FREQ[period])
        periods = sorted(pr.unique())
        span_h = sum(_period_hours(p) for p in periods)
    overall = _measures(f, span_h, berths)

    # time series
    series: dict[str, list] = {}
    labels: list[str] = []
    if periods:
        full = pd.period_range(periods[0], periods[-1], freq=periods[0].freq)
        labels = [A.label(p, period) for p in full]
        per = {p: _measures(g, _period_hours(p), berths) for p, g in dated.groupby(pr)}
        keys = sorted({k for v in per.values() for k in v})
        series = {k: [per.get(p, {}).get(k) for p in full] for k in keys}
        periods = list(full)

    kpis = []
    for key, (label, unit, up_good) in METRICS.items():
        if key not in overall:
            continue
        s = series.get(key, [])
        last = s[-1] if s else None
        prev = s[-2] if len(s) > 1 else None
        step = 12 if period == "month" else 4 if period == "quarter" else 52 if period == "week" else 1 if period == "year" else None
        yo = s[-1 - step] if step and len(s) > step else None
        if "cargo_class" in f:
            label = {"teu_per_call": "TEU per container call", "tonnes_per_call": "Tonnes per non-container call"}.get(key, label)
        kpis.append({"key": key, "label": label, "unit": unit, "up_good": up_good, "value": overall[key],
                     "last": last, "last_label": labels[-1] if labels else None,
                     "change": A.pct(last, prev), "yoy": A.pct(last, yo), "spark": s[-24:]})

    # breakdowns
    breakdowns = []
    for dim in ("port_type", "cargo_class", "port", "terminal", "berth", "vessel_type", "agent", "commodity", "direction", "flow"):
        if dim not in f or f[dim].nunique() < 1:
            continue
        rows = []
        for name, g in f.groupby(dim, dropna=True):
            m = _measures(g, span_h, 1 if dim == "berth" else None)
            rows.append({"name": str(name), **m})
        first = next((k for k in ("teu", "tonnes", "calls", "revenue") if any(r.get(k) for r in rows)), None)
        if first:
            tot = sum(r.get(first) or 0 for r in rows) or None
            for r in rows:
                r["share"] = A.fnum(r[first] / tot) if tot and r.get(first) is not None else None
            rows.sort(key=lambda r: -(r.get(first) or 0))
        if dim == "port_type":   # always in MPL order: main port first
            rows.sort(key=lambda r: PORT_TYPE_ORDER.index(r["name"]) if r["name"] in PORT_TYPE_ORDER else 99)
            for r in rows:
                r["ports"] = sorted(f.loc[f["port_type"] == r["name"], "port" if "port" in f else "terminal"].dropna().unique().tolist())
        label = {"port_type": "Port type", "cargo_class": "Cargo class"}.get(dim) or ROLES[dim][0]
        breakdowns.append({"by": dim, "label": label, "column": roles.get(dim) if dim != "port_type" else roles.get("port") or roles.get("terminal"), "sort": first,
                           "rows": rows[:50], "count": len(rows)})

    # import/export split from column names (e.g. "TEU discharged" vs "TEU loaded")
    split = []
    for k in ("teu", "tonnes", "boxes"):
        cols = roles.get(k) or []
        if len(cols) > 1:
            imp = [c for c in cols if IMPORT_NAME.search(_words(c))]
            exp = [c for c in cols if EXPORT_NAME.search(_words(c)) and c not in imp]
            if imp and exp:
                split.append({"measure": METRICS[k][0], "import": A.fnum(float(_sum(df, imp).sum())),
                              "export": A.fnum(float(_sum(df, exp).sum()))})

    result = {
        "sizes": _sizes(df, f, roles, period, periods),
        "calls": _call_patterns(f, period, periods),
        "handling": _handling(df, f, roles, periods, period),
        "structure": _structure_summary(f, breakdowns),
        "roles": {k: v for k, v in roles.items()}, "detected": detected, "berths": berths,
        "role_options": _role_options(types, df),
        "kpis": kpis, "labels": labels, "series": series, "breakdowns": breakdowns, "split": split,
        "rows": int(len(f)), "per_call": "turn_h" in f or "wait_h" in f or "berth_h" in f,
    }
    result["insights"] = insights(result, period)
    result["notes"] = _notes(roles, berths, berths_in) + _coverage(f)
    return result


SIZE_NAME = re.compile(r"\b(20|40|45)\s*(?:ft|feet|')?(?:\b|(?=\s))", re.I)


def _sizes(df: pd.DataFrame, f: pd.DataFrame, roles: dict, period: str, periods: list) -> dict | None:
    """Container counts by size (20ft / 40ft / 45ft), unloaded and loaded, from box columns named by size."""
    cols: dict[tuple[str, str], list[str]] = {}
    for c in roles.get("boxes") or []:
        m = SIZE_NAME.search(_words(c))
        if not m:
            continue
        w = _words(c)
        d = "unload" if IMPORT_NAME.search(w) else "load" if EXPORT_NAME.search(w) else "total"
        cols.setdefault((m.group(1) + "ft", d), []).append(c)
    if len({size for size, _ in cols}) < 2:
        return None
    sizes = sorted({size for size, _ in cols})
    dirs = [d for d in ("unload", "load", "total") if any(k[1] == d for k in cols)]
    # with container and non-container vessels in one table, only container vessels' boxes are counted
    only = "cargo_class" in f
    keep = f["cargo_class"] == "Containerised" if only else pd.Series(True, index=f.index)
    vals = {k: _sum(df, v).where(keep.fillna(False)) for k, v in cols.items()}
    rows = []
    for size in sizes:
        row: dict = {"size": size}
        for d in dirs:
            v = vals.get((size, d))
            row[d] = A.fnum(float(v.sum())) if v is not None else None
        row["boxes"] = A.fnum(sum(row[d] or 0 for d in dirs))
        rows.append(row)
    total = sum(r["boxes"] or 0 for r in rows) or None
    for r in rows:
        r["share"] = A.fnum(r["boxes"] / total) if total else None
    series: dict[str, list] = {}
    if periods and f["when"].notna().any():
        dated = f["when"].notna()
        pr = f.loc[dated, "when"].dt.to_period(periods[0].freq)
        for size in sizes:
            per_size = sum((v.fillna(0) for (sz, _), v in vals.items() if sz == size), pd.Series(0.0, index=f.index))
            g = per_size[dated].groupby(pr).sum()
            series[size] = [A.fnum(float(g.get(p, 0.0))) if p in g.index else None for p in periods]
    by_agent = []
    agent_series: dict[str, dict[str, list]] = {}
    if "agent" in f:
        per = pd.DataFrame({size: sum((v.fillna(0) for (sz, _), v in vals.items() if sz == size), pd.Series(0.0, index=f.index))
                            for size in sizes})
        per["agent"] = f["agent"]
        g = per[keep.fillna(False)].dropna(subset=["agent"]).groupby("agent")[sizes].sum()
        g["boxes"] = g[sizes].sum(axis=1)
        g = g[g["boxes"] > 0].sort_values("boxes", ascending=False)
        if periods and f["when"].notna().any():   # the size mix by period for each of the largest agents
            dated = keep.fillna(False) & f["when"].notna() & f["agent"].notna()
            pr = f.loc[dated, "when"].dt.to_period(periods[0].freq)
            by = per[dated].assign(_p=pr).groupby(["agent", "_p"])[sizes].sum()
            for name in g.index[:10]:
                sub = by.loc[name] if name in by.index.get_level_values(0) else None
                agent_series[str(name)] = {sz: [A.fnum(float(sub.at[p, sz])) if sub is not None and p in sub.index else None
                                                for p in periods] for sz in sizes}
        for name, row in g.head(20).iterrows():
            by_agent.append({"agent": str(name), **{sz: A.fnum(float(row[sz])) for sz in sizes},
                             "boxes": A.fnum(float(row["boxes"])),
                             "share": A.fnum(float(row["boxes"]) / total) if total else None,
                             "share40": A.fnum(float(row["40ft"]) / float(row["boxes"])) if "40ft" in sizes else None})
    return {"rows": rows, "dirs": dirs, "series": series, "total": A.fnum(total) if total else None, "container_only": only,
            "by_agent": by_agent, "agents": int(len(g)) if "agent" in f else 0, "agent_series": agent_series}


STAY_BANDS = [(0, 24, "<1 day"), (24, 48, "1–2 days"), (48, 96, "2–4 days"), (96, 168, "4–7 days"), (168, 336, "1–2 wks"), (336, None, "2+ wks")]
CALL_SIZE_BANDS = [(0, 500, "<500 TEU"), (500, 1000, "500–999"), (1000, 1500, "1,000–1,499"), (1500, None, "1,500+")]
MAX_STAY_H = 720   # stays over 30 days are left out of turnaround figures: lay-ups, repairs or missing departures


def _q(s: pd.Series, q: float):
    # numpy directly: the same linear interpolation as Series.quantile, without its per-call overhead
    a = s.to_numpy(dtype=float, na_value=np.nan)
    a = a[~np.isnan(a)]
    return A.fnum(float(np.quantile(a, q))) if a.size else None


def _ords(pr: pd.Series) -> pd.Series:
    """Period labels as plain integers: comparing these is many times faster than comparing Periods."""
    return pd.Series(pr.array.asi8, index=pr.index)


def _handling(df: pd.DataFrame, f: pd.DataFrame, roles: dict, periods: list, period: str) -> dict | None:
    """Unloading and loading per call, and turnaround from arrival to departure, container and non-container vessels apart."""
    if not periods:
        return None
    if "cargo_class" in f:
        cont, nonc = f["cargo_class"] == "Containerised", f["cargo_class"] == "Non-containerised"
    else:
        cont = f["teu"].fillna(0) > 0 if "teu" in f else pd.Series(False, index=f.index)
        nonc = (f["tonnes"].fillna(0) > 0) & ~cont if "tonnes" in f else pd.Series(False, index=f.index)
    cont, nonc = cont.fillna(False), nonc.fillna(False)
    freq = periods[0].freq
    pr = _ords(f["when"].dt.to_period(freq))
    labels = [A.label(p, period) for p in periods]
    out: dict = {"labels": labels}

    # unloaded and loaded TEU from columns named by direction
    cols = roles.get("teu") or []
    imp = [c for c in cols if IMPORT_NAME.search(_words(c))]
    exp = [c for c in cols if EXPORT_NAME.search(_words(c)) and c not in imp]
    rows = []
    if imp and exp and cont.any():
        u, l = _sum(df, imp).where(cont), _sum(df, exp).where(cont)
        for p, lab in zip(periods, labels):
            m = cont & (pr == p.ordinal)
            if not m.any():
                continue
            n = int(m.sum())
            uu, ll = u[m], l[m]
            rows.append({"period": lab, "calls": n, "unload": A.fnum(float(uu.sum())), "load": A.fnum(float(ll.sum())),
                         "load_pct": A.fnum(float(ll.sum() / uu.sum())) if uu.sum() else None,
                         "unload_per_call": A.fnum(float(uu.sum() / n)), "load_per_call": A.fnum(float(ll.sum() / n)),
                         "unload_median": _q(uu, 0.5), "load_median": _q(ll, 0.5),
                         "unload_max": A.fnum(float(uu.max())), "load_max": A.fnum(float(ll.max()))})
    out["teu"] = rows
    # calendar months, whatever period is chosen: for the year-by-year monthly charts
    monthly = []
    has_teu = bool(imp and exp and cont.any())
    has_ft = "tonnes" in f and nonc.any()
    if has_teu or has_ft:
        pm = f["when"].dt.to_period("M")
        pmo = _ords(pm)
        for p in sorted(pm[cont | nonc].dropna().unique()):
            row: dict = {"year": int(p.year), "month": int(p.month)}
            m = cont & (pmo == p.ordinal)
            if has_teu:
                row.update(calls=int(m.sum()), unload=A.fnum(float(u[m].sum())), load=A.fnum(float(l[m].sum())))
            if has_ft:
                n = nonc & (pmo == p.ordinal)
                row.update(ft_calls=int(n.sum()), ft=A.fnum(float(f.loc[n, "tonnes"].sum())))
            monthly.append(row)
    out["monthly"] = monthly
    rows = []
    if "tonnes" in f and nonc.any():
        for p, lab in zip(periods, labels):
            m = nonc & (pr == p.ordinal)
            if not m.any():
                continue
            t = f.loc[m, "tonnes"]
            rows.append({"period": lab, "calls": int(m.sum()), "tonnes": A.fnum(float(t.sum())),
                         "per_call": A.fnum(float(t.sum() / m.sum())), "median": _q(t, 0.5), "max": A.fnum(float(t.max()))})
    out["tonnes"] = rows

    classes = [(c, m) for c, m in (("Container", cont), ("Non-container", nonc)) if m.any()] or [("All vessels", pd.Series(True, index=f.index))]
    out["classes"] = [c for c, _ in classes]
    if "turn_h" in f:
        t = f["turn_h"].where(f["turn_h"] <= MAX_STAY_H)
        turn = []
        for p, lab in zip(periods, labels):
            row: dict = {"period": lab}
            for c, m in classes:
                v = t[m & (pr == p.ordinal)]
                row[c] = {"calls": int(v.notna().sum()), "p25": _q(v, 0.25), "median": _q(v, 0.5), "p75": _q(v, 0.75), "p90": _q(v, 0.9)}
            turn.append(row)
        out["turn"] = turn
        bands = []
        for lo, hi, lab in STAY_BANDS:
            row = {"name": lab}
            for c, m in classes:
                row[c] = int((m & (f["turn_h"] >= lo) & ((f["turn_h"] < hi) if hi else True)).sum())
            bands.append(row)
        out["stay_bands"] = bands
        if "teu" in f and cont.any():   # handling rate: TEU per hour in port, median call
            rate = (f["teu"] / f["turn_h"]).where(cont & (t > 0))
            out["teu_per_hour"] = [{"period": lab, "value": _q(rate[pr == p.ordinal], 0.5)} for p, lab in zip(periods, labels)]
            sizes = []
            for lo, hi, lab in CALL_SIZE_BANDS:
                m = cont & (f["teu"] >= lo) & ((f["teu"] < hi) if hi else True)
                if m.any():
                    sizes.append({"name": lab, "calls": int(m.sum()), "median": _q(t[m], 0.5), "p90": _q(t[m], 0.9),
                                  "teu_per_hour": _q(rate[m], 0.5)})
            out["call_size"] = sizes
        if "agent" in f:
            ag = []
            for c, m in classes:
                g = pd.DataFrame({"agent": f["agent"], "t": t})[m & t.notna()].dropna(subset=["agent"]).groupby("agent")["t"]
                st = g.agg(["count", "median", lambda x: x.quantile(0.9)])
                st.columns = ["calls", "median", "p90"]
                for name, x in st[st["calls"] >= 5].sort_values("calls", ascending=False).head(8).iterrows():
                    ag.append({"agent": str(name), "class": c, "calls": int(x["calls"]),
                               "median": A.fnum(float(x["median"])), "p90": A.fnum(float(x["p90"]))})
            out["agents"] = ag

    def cls(i):
        return "Container" if cont[i] else "Non-container" if nonc[i] else "–"

    def who(i, k):
        return str(f.at[i, k]) if k in f and pd.notna(f.at[i, k]) else None

    if "arr" in f and "dep" in f:
        stay = (f["dep"] - f["arr"]).dt.total_seconds() / 86400
        long = stay[stay > 0].sort_values(ascending=False).head(10)
        out["longest"] = [{"vessel": who(i, "vessel"), "class": cls(i), "agent": who(i, "agent"),
                           "arrived": f.at[i, "arr"].strftime("%Y-%m-%d"), "departed": f.at[i, "dep"].strftime("%Y-%m-%d"),
                           "days": A.fnum(float(v))} for i, v in long.items()]
        op = f[f["arr"].notna() & f["dep"].isna()].sort_values("arr")
        out["open"] = [{"vessel": who(i, "vessel"), "class": cls(i), "agent": who(i, "agent"),
                        "arrived": f.at[i, "arr"].strftime("%Y-%m-%d")} for i in op.index[:25]]
        out["open_count"] = int(len(op))
        out["backwards"] = int(((f["dep"] - f["arr"]).dt.total_seconds() < 0).sum())
        out["over_max"] = int((stay * 24 > MAX_STAY_H).sum())
    return out


def _handling_insight(r: dict, add) -> None:
    h = r.get("handling")
    if not h:
        return
    t = h.get("teu") or []
    if len(t) >= 2 and t[-1].get("load_pct") is not None:
        x = t[-1]
        add("info", f"In {x['period']} container vessels unloaded {x['unload']:,.0f} TEU ({x['unload_per_call']:,.0f} a call) "
            f"and loaded {x['load']:,.0f} ({x['load_per_call']:,.0f} a call): loading was {x['load_pct']:.0%} of unloading.")
    rate = [x for x in h.get("teu_per_hour") or [] if x["value"] is not None]
    if len(rate) >= 3:
        last, low = rate[-1], min(rate, key=lambda x: x["value"])
        add("warn" if last is low else "info", f"Median container handling rate in {last['period']}: {last['value']:.1f} TEU an hour in port"
            + (", the lowest of any period shown." if last is low else f" (range {low['value']:.1f}–{max(x['value'] for x in rate):.1f})."))
    cs = h.get("call_size") or []
    if len(cs) >= 2 and cs[0].get("median") and cs[-1].get("median") and cs[-1]["median"] > cs[0]["median"] * 1.3:
        add("info", f"Bigger calls stay longer: calls of {cs[-1]['name']} TEU stay a median {_h(cs[-1]['median'])}, "
            f"calls of {cs[0]['name']} {_h(cs[0]['median'])}.")
    if h.get("open_count"):
        add("warn", f"{h['open_count']} calls have an arrival but no departure time; they are left out of turnaround figures.")
    if h.get("backwards"):
        add("warn", f"{h['backwards']} calls depart before they arrive: check those dates.")


CLASS_LABEL = {"Containerised": "Container", "Non-containerised": "Conventional"}
GAP_BANDS = [(0, 7, "<1 wk"), (7, 14, "1–2 wks"), (14, 21, "2–3 wks"), (21, 35, "3–5 wks"), (35, 70, "5–10 wks"), (70, None, "10+ wks")]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _call_patterns(f: pd.DataFrame, period: str, periods: list) -> dict | None:
    """When vessels arrive and how regularly they return, container and conventional (non-container) vessels apart."""
    if "arr" not in f:
        return None
    g = f[f["arr"].notna()].copy()
    if len(g) < 3:
        return None
    if "cargo_class" in g:
        g = g[g["cargo_class"].isin(list(CLASS_LABEL))]
        g["cls"] = g["cargo_class"].map(CLASS_LABEL)
    else:
        g["cls"] = "All vessels"
    classes = [c for c in ("Container", "Conventional", "All vessels") if (g["cls"] == c).any()]
    if not classes:
        return None
    g = g.sort_values("arr")
    # days since the same vessel's previous call, and hours since the previous arrival of the same class
    if "vessel" in g:
        g["gap_d"] = g.groupby("vessel", dropna=True)["arr"].diff().dt.total_seconds() / 86400
    g["arr_gap_h"] = g.groupby("cls")["arr"].diff().dt.total_seconds() / 3600

    def counts(key, order):
        out = []
        for name in order:
            row: dict = {"name": name}
            for c in classes:
                row[c] = int(((key == name) & (g["cls"] == c)).sum())
            out.append(row)
        return out

    weekday = counts(g["arr"].dt.day_of_week.map(dict(enumerate(WEEKDAYS))), WEEKDAYS)
    hours = [f"{h:02d}:00" for h in range(24)]
    hour = counts(g["arr"].dt.hour.map(lambda h: f"{h:02d}:00"), hours)
    # average calls in each calendar month over the years that have that month
    ym = g["arr"].dt.to_period("M")
    season = []
    for m in range(1, 13):
        row = {"name": MONTHS[m - 1]}
        in_m = g["arr"].dt.month == m
        years = ym[in_m].nunique()
        for c in classes:
            row[c] = A.fnum(float((in_m & (g["cls"] == c)).sum()) / years) if years else None
        season.append(row)
    gaps = []
    if "gap_d" in g:
        for lo, hi, label in GAP_BANDS:
            row = {"name": label}
            m = (g["gap_d"] >= lo) & ((g["gap_d"] < hi) if hi else True)
            for c in classes:
                row[c] = int((m & (g["cls"] == c)).sum())
            gaps.append(row)
    summary = []
    for c in classes:
        s = g[g["cls"] == c]
        gd = s["gap_d"].dropna() if "gap_d" in s else pd.Series(dtype=float)
        ag = s["arr_gap_h"].dropna()
        summary.append({"class": c, "calls": int(len(s)), "vessels": int(s["vessel"].nunique()) if "vessel" in s else None,
                        "median_days_between_calls": A.fnum(float(gd.median())) if len(gd) else None,
                        "median_hours_between_arrivals": A.fnum(float(ag.median())) if len(ag) else None,
                        "within_24h": int((ag < 24).sum()), "arrivals": int(len(s))})
    # one arrival time far more common than the rest looks like a default entered when the time is not known
    clock = g["arr"].dt.strftime("%H:%M")
    top = clock.value_counts()
    default_time = None
    if len(top) > 3 and top.iloc[0] / len(g) >= 0.1 and top.iloc[0] >= 3 * top.iloc[1:].mean():
        default_time = {"time": str(top.index[0]), "share": A.fnum(float(top.iloc[0] / len(g))), "arrivals": int(top.iloc[0])}
    # average vessels in port on a day (counted at noon), by period
    in_port: dict[str, list] = {}
    if "dep" in g and periods and g["dep"].notna().any():
        stay = (g["dep"] - g["arr"]).dt.total_seconds() / 3600
        v = g[(stay >= 0) & (stay <= 720)]
        if len(v):
            days = pd.date_range(v["arr"].min().normalize(), v["dep"].max().normalize(), freq="D") + pd.Timedelta(hours=12)
            freq = periods[0].freq
            for c in classes:
                w = v[v["cls"] == c]
                a, d = np.sort(w["arr"].values), np.sort(w["dep"].values)
                n = np.searchsorted(a, days.values, side="right") - np.searchsorted(d, days.values, side="right")
                per = pd.Series(n, index=days).groupby(days.to_period(freq)).mean()
                in_port[c] = [A.fnum(float(per[p])) if p in per.index else None for p in periods]
    top_vessels = []
    if "vessel" in g:
        tv = g.dropna(subset=["vessel"]).groupby(["vessel", "cls"])
        for (name, c), s in sorted(tv, key=lambda x: -len(x[1]))[:15]:
            gd = s["gap_d"].dropna()
            top_vessels.append({"vessel": str(name), "class": c, "calls": int(len(s)),
                                "agent": str(s["agent"].mode().iloc[0]) if "agent" in s and s["agent"].notna().any() else None,
                                "median_days_between_calls": A.fnum(float(gd.median())) if len(gd) else None})
    return {"classes": classes, "weekday": weekday, "hour": hour, "season": season, "gaps": gaps, "summary": summary,
            "default_time": default_time, "in_port": in_port, "top_vessels": top_vessels}


def _call_insight(r: dict, add) -> None:
    z = r.get("calls")
    if not z:
        return
    for s in z["summary"]:
        noun = {"Container": "Container vessels", "Conventional": "Conventional (non-container) vessels"}.get(s["class"], "Vessels")
        if s.get("median_days_between_calls") is not None and s.get("vessels"):
            add("info", f"{noun}: {s['vessels']} vessels made {s['calls']:,} calls; the same vessel returns every "
                f"{s['median_days_between_calls']:.1f} days (median), and {s['within_24h']} of {s['arrivals']} arrivals "
                f"came within 24 hours of the one before.")
    sea = z["season"]
    for c in z["classes"]:
        vals = [(x["name"], x[c]) for x in sea if x.get(c) is not None]
        if len(vals) == 12:
            hi, lo = max(vals, key=lambda x: x[1]), min(vals, key=lambda x: x[1])
            if lo[1] and hi[1] / lo[1] >= 1.5:
                add("info", f"{c} calls are seasonal: about {hi[1]:.0f} a month in {hi[0]} against {lo[1]:.0f} in {lo[0]}.")
    d = z.get("default_time")
    if d:
        add("warn", f"{d['share']:.0%} of arrivals are recorded at exactly {d['time']}, which looks like a default time "
            "entered when the real one isn't known: arrival hours and turnaround times are approximate.")


def _role_options(types: dict, df: pd.DataFrame) -> dict:
    opts = {}
    for role, (label, kind, _) in ROLES.items():
        pool = [c for c, t in types.items() if c in df.columns and (t == kind or kind == "any" and t in ("category", "text"))]
        opts[role] = {"label": label, "kind": kind, "multi": role in MULTI, "columns": pool}
    return opts


def _notes(roles: dict, berths: int | None, berths_in: int | None) -> list[str]:
    n = []
    if not (roles.get("arrival") or roles.get("berthing") or roles.get("departure")):
        n.append("No arrival, berthing or departure times found, so turnaround, waiting time and berth "
                 "occupancy are not shown. Map them under Column roles if your sheet has them.")
    if roles.get("berthing") and roles.get("departure") and berths and not berths_in:
        n.append(f"Berth occupancy assumes {berths} berth{'s' if berths != 1 else ''} (the berths found in the data); "
                 "set the real number under Column roles if it differs.")
    if roles.get("teu") and len(roles["teu"]) > 1:
        n.append("TEU adds up: " + " + ".join(roles["teu"]) + ".")
    if roles.get("tonnes") and len(roles["tonnes"]) > 1:
        n.append("Tonnes add up: " + " + ".join(roles["tonnes"]) + ".")
    return n


def _coverage(f: pd.DataFrame) -> list[str]:
    """Port data arrives port by port and not every port reports every measure: say which are missing,
    so a port with no figures is not read as a port with zero."""
    if "port" not in f or f["port"].nunique() < 2:
        return []
    out = []
    names = {"teu": "TEU", "tonnes": "cargo tonnes", "turn_h": "turnaround times", "revenue": "revenue",
             "moves": "crane moves", "dwell": "dwell days"}
    for k, noun in names.items():
        if k not in f:
            continue
        has = f.groupby("port")[k].apply(lambda s: s.notna().any())
        missing = sorted(str(p) for p, v in has.items() if not v)
        if missing and len(missing) < len(has):
            out.append(f"No {noun} in the data for {', '.join(missing)}; "
                       f"{'it is' if len(missing) == 1 else 'they are'} left out of {noun} figures, not counted as zero.")
    return out


def _h(v: float) -> str:
    return f"{v:,.1f} h" if v < 72 else f"{v / 24:,.1f} days"


FEEDER = ("Terminal", "Regional port")   # mostly cargo moved on from MCH, plus a few direct calls
MOVED = {"Terminal": "transferred from MCH (limited space there) to be cleared at Hulhumalé", "Regional port": "transit cargo relayed from MCH"}


def _structure_summary(f: pd.DataFrame, breakdowns: list[dict]) -> dict | None:
    """Volumes by MPL structure. Malé Commercial Harbour is the gateway for imports. Containers are
    transferred from MCH to Hulhumalé Terminal (next to it) and cleared there, and the regional ports
    mostly receive transit cargo relayed from MCH; both also get a few direct calls. Cargo moved on
    from MCH is not added again to the national total."""
    b = next((x for x in breakdowns if x["by"] == "port_type"), None)
    if not b or not b["sort"]:
        return None
    m = b["sort"]
    vol = {x["name"]: x.get(m) for x in b["rows"]}
    known = "flow" in f and "port_type" in f and (m in f or m == "calls")

    def group(kind):
        g = {"kind": kind, "value": A.fnum(vol.get(kind) or 0), "ports": next((x.get("ports") for x in b["rows"] if x["name"] == kind), []),
             "transit": None, "direct": None, "direct_calls": None}
        if known and kind in FEEDER:
            rows = f[f["port_type"] == kind]
            flow = rows["flow"].fillna("")
            meas = rows[m] if m in rows else pd.Series(1.0, index=rows.index)
            tr = flow.str.contains(TRANSIT)
            dr = flow.str.contains(DIRECT) & ~tr
            g["transit"] = A.fnum(float(meas[tr].sum()))
            g["direct"] = A.fnum(float(meas[dr].sum()))
            calls = rows["calls"] if "calls" in rows else pd.Series(1.0, index=rows.index)
            g["direct_calls"] = int(calls[dr].sum())
            if "port" in rows:
                g["direct_by_port"] = {str(k): int(v) for k, v in calls[dr].groupby(rows.loc[dr, "port"]).sum().items() if v}
        return g

    groups = [group(k) for k in PORT_TYPE_ORDER if k in vol]
    main = vol.get("Main port") or 0
    feeder = sum(vol.get(k) or 0 for k in FEEDER)
    out = {"measure": m, "groups": groups, "gateway": A.fnum(main), "feeder": A.fnum(feeder),
           "relay_ratio": A.fnum(feeder / main) if main else None, "transit_known": bool(known)}
    if known:
        fg = [g for g in groups if g["kind"] in FEEDER]
        tot = sum(g["value"] or 0 for g in fg)
        out["transit_share"] = A.fnum(sum(g["transit"] or 0 for g in fg) / tot) if tot else None
        out["direct_calls"] = sum(g["direct_calls"] or 0 for g in fg)
        out["direct_by_port"] = {k: v for g in fg for k, v in (g.get("direct_by_port") or {}).items()}
    return out


def _structure(r: dict, add) -> None:
    """Main port vs Hulhumalé Terminal and the regional ports, the way MPL is organised."""
    b = next((x for x in r["breakdowns"] if x["by"] == "port_type"), None)
    if not b or not b["rows"]:
        return
    rows = {x["name"]: x for x in b["rows"]}
    unit = {"teu": "TEU", "tonnes": "tonnes", "calls": "vessel calls", "revenue": "revenue"}.get(b["sort"], "")
    main, reg, term = rows.get("Main port"), rows.get("Regional port"), rows.get("Terminal")
    if main and main.get("share") is not None:
        parts = []
        if term and term.get("share") is not None:
            parts.append(f"Hulhumalé Terminal {term['share']:.0%}")
        if reg and reg.get("share") is not None:
            parts.append(f"the two regional ports {reg['share']:.0%}")
        add("info", f"The main port (Malé Commercial Harbour) handles {main['share']:.0%} of the {unit} handled across MPL"
            + (f"; {' and '.join(parts)}." if parts else "."))
    st = r.get("structure") or {}
    for g in st.get("groups") or []:
        if g["kind"] not in FEEDER or not g.get("value"):
            continue
        who = "Hulhumalé Terminal" if g["kind"] == "Terminal" else "the regional ports"
        if g.get("transit") is not None:
            dc = g.get("direct_calls") or 0
            by = g.get("direct_by_port") or {}
            add("info", f"{g['transit'] / g['value']:.0%} of the {unit} at {who} was {MOVED[g['kind']]}; it was already "
                f"handled at Malé, so it is not added again to the national total."
                + (f" The rest came on {dc} direct call{'s' if dc != 1 else ''}"
                   + (" (" + ", ".join(f"{k} {v}" for k, v in by.items()) + ")" if len(by) > 1 else "") + "." if dc else ""))
        elif main and main.get(b["sort"]):
            what = ("containers transferred from MCH to be cleared there" if g["kind"] == "Terminal"
                    else "transit cargo relayed from MCH")
            add("info", f"{who[0].upper() + who[1:]} mostly handle{'s' if g['kind'] == 'Terminal' else ''} {what}, with a few "
                f"direct calls: {g['value'] / main[b['sort']]:.0%} of the main port's {unit}. Add a “Cargo flow” column "
                f"({'Transfer from MCH' if g['kind'] == 'Terminal' else 'Transit from MCH'} / Direct call) to separate them.")
    if rows.get("Local harbour") and rows["Local harbour"].get("share"):
        add("info", f"The local harbours (not ports) account for {rows['Local harbour']['share']:.0%} of {unit}.")
    if reg and len(reg.get("ports") or []) > 1 and b["sort"]:
        regional = next((x for x in r["breakdowns"] if x["by"] == "port"), None)
        if regional:
            rr = [x for x in regional["rows"] if port_type(x["name"]) == "Regional port" and x.get(b["sort"])]
            if len(rr) == 2 and max(x[b["sort"]] for x in rr) >= 1.2 * min(x[b["sort"]] for x in rr):
                a, c = sorted(rr, key=lambda x: -x[b["sort"]])
                add("info", f"Between the regional ports, {a['name']} handles {a[b['sort']] / c[b['sort']]:,.1f}× "
                    f"the {unit} of {c['name']}.")
    for key, noun in (("turn_h", "turnaround"), ("wait_h", "waiting time")):
        if main and reg and main.get(key) and reg.get(key) and abs(reg[key] - main[key]) >= 1:
            add("info", f"Average {noun} at the regional ports is {_h(reg[key])} vs {_h(main[key])} at the main port.")
    if rows.get("Port under development"):
        add("info", "Thilafushi is a port still being developed; its figures are shown separately and are not "
            "compared with the operating ports.")
    if rows.get("Other"):
        n = len(rows["Other"].get("ports") or [])
        add("warn", f"{n} name{'s' if n != 1 else ''} in the port column could not be matched to an MPL port, "
            f"terminal or local harbour: {', '.join((rows['Other'].get('ports') or [])[:4])}.")


def _classes(r: dict, k: dict, add, trend) -> None:
    """Container vessels (TEU) and non-container vessels (freight tonnes), each on its own terms."""
    def v(key):
        return k[key]["value"] if key in k else None
    cc, nc = v("cont_calls") or 0, v("noncont_calls") or 0
    if cc:
        add("info", f"Container vessels: {cc:,.0f} calls, {v('teu') or 0:,.0f} TEU (unload + load)"
            + (f", {v('teu_per_call'):,.0f} TEU per call" if v("teu_per_call") else "")
            + (f", median port time {_h(v('turn_cont_h'))}" if v("turn_cont_h") else "") + ".")
    if nc:
        add("info", f"Non-container vessels: {nc:,.0f} calls"
            + (f", {v('tonnes_per_call'):,.0f} freight tonnes per call" if v("tonnes_per_call") else "")
            + (f", median port time {_h(v('turn_noncont_h'))}" if v("turn_noncont_h") else "") + ".")
    for key, noun in (("turn_cont_h", "Median port time of container vessels"),
                      ("turn_noncont_h", "Median port time of non-container vessels")):
        x = k.get(key)
        if x and x["last"] is not None and x["value"] and x["last"] > 1.5 * x["value"]:
            add("warn", f"{noun} was {_h(x['last'])} in {x['last_label']}, against {_h(x['value'])} over the whole "
                f"period: vessels are staying much longer in port.")
        trend(key, noun)
    trend("teu_per_call", "TEU per container call")


def _size_insight(r: dict, period: str, add) -> None:
    z = r.get("sizes")
    if not z or not z.get("total"):
        return
    add("info", ("Containers by size on container vessels: " if z.get("container_only") else "Containers by size: ") + ", ".join(f"{x['size']} " + ("under 1%" if 0 < x["share"] < 0.005 else f"{x['share']:.0%}")
                                       for x in z["rows"] if x.get("share") is not None)
        + f" of {z['total']:,.0f} boxes.")
    big = [x for x in z.get("by_agent", [])[:5] if x.get("share40") is not None]
    if len(big) >= 2:
        hi, lo = max(big, key=lambda x: x["share40"]), min(big, key=lambda x: x["share40"])
        if hi["share40"] - lo["share40"] >= 0.1:
            add("info", f"Among the largest agents, {hi['agent']} brings the most 40ft boxes ({hi['share40']:.0%} of its boxes) "
                f"and {lo['agent']} the fewest ({lo['share40']:.0%}).")
    s40 = z["series"].get("40ft")
    if not s40:
        return
    tot = [sum(z["series"][k][i] or 0 for k in z["series"]) for i in range(len(s40))]
    share = [(s40[i] or 0) / tot[i] if tot[i] else None for i in range(len(s40))]
    step = 12 if period == "month" else 4 if period == "quarter" else 52 if period == "week" else 1 if period == "year" else None
    if step and len(share) > step and share[-1] is not None and share[-1 - step] is not None:
        a, b = share[-1 - step], share[-1]
        if abs(b - a) >= 0.03:
            add("info", f"40ft boxes were {b:.0%} of containers in {r['labels'][-1]}, against {a:.0%} a year earlier: "
                + ("more cargo is moving in 40ft boxes." if b > a else "more cargo is moving in 20ft boxes."))


def insights(r: dict, period: str) -> list[dict]:
    out: list[dict] = []
    k = {x["key"]: x for x in r["kpis"]}

    def add(kind, text):
        out.append({"kind": kind, "text": text})

    def trend(key, noun):
        x = k.get(key)
        if not x or x["change"] is None:
            return
        good = x["change"] >= 0 if x["up_good"] else x["change"] <= 0
        if x["up_good"] is None:
            good = True
        add("good" if good else "bad", f"{noun} {'rose' if x['change'] >= 0 else 'fell'} {abs(x['change']):.1%} "
            f"in {x['last_label']} vs the previous {period}"
            + (f"; {x['yoy']:+.1%} on the same {period} last year." if x["yoy"] is not None else "."))

    trend("teu", "TEU throughput")
    if "teu" not in k:
        trend("tonnes", "Cargo tonnage")
    trend("calls", "Vessel calls")
    if "cont_calls" in k:
        _classes(r, k, add, trend)
    elif "turn_h" in k:
        x = k["turn_h"]
        add("info", f"Average vessel turnaround is {_h(x['value'])}"
            + (f"; in {x['last_label']} it was {_h(x['last'])}" if x["last"] is not None else "") + ".")
        trend("turn_h", "Average turnaround")
    if "wait_h" in k and "turn_h" in k and k["turn_h"]["value"]:
        share = k["wait_h"]["value"] / k["turn_h"]["value"]
        if share >= 0.25:
            add("warn", f"Vessels spend {share:.0%} of their port time waiting for a berth "
                f"(avg {_h(k['wait_h']['value'])}): berth capacity or scheduling is the bottleneck.")
    if "occupancy" in k:
        occ = k["occupancy"]["value"]
        add("warn" if occ >= 0.7 else "info",
            f"Berth occupancy is {occ:.0%}" + (", above the ~70% level where waiting times usually climb sharply."
                                                if occ >= 0.7 else "."))
    bb = next((b for b in r["breakdowns"] if b["by"] == "berth"), None)
    if bb:
        busy = [x for x in bb["rows"] if (x.get("occupancy") or 0) >= 0.7]
        if busy:
            add("warn", "Busiest berths: " + ", ".join(f"{x['name']} ({x['occupancy']:.0%})" for x in busy[:4]) + ".")
    if "productivity" in k:
        add("info", f"Crane productivity: {k['productivity']['value']:,.1f} moves per crane hour.")
        trend("productivity", "Crane productivity")
    if "dwell" in k:
        d = k["dwell"]["value"]
        add("warn" if d > 7 else "info", f"Average dwell is {d:,.1f} days"
            + (": long dwell ties up yard space." if d > 7 else "."))
    _structure(r, add)
    for b in r["breakdowns"]:
        if b["by"] == "port" and any(x["by"] == "port_type" for x in r["breakdowns"]):
            continue   # already said, in MPL's own terms
        if b["by"] == "agent" and len(b["rows"]) >= 5 and b["rows"][0].get("share"):
            top5 = sum(x.get("share") or 0 for x in b["rows"][:5])
            unit = {"teu": "TEU", "tonnes": "tonnes", "calls": "vessel calls", "revenue": "revenue"}.get(b["sort"], "")
            add("info", f"Vessel agents: {b['rows'][0]['name']} handles {b['rows'][0]['share']:.0%} of {unit}; the top five "
                f"agents together {top5:.0%} (of {b['count']} agents).")
            continue
        if b["by"] in ("port", "terminal", "commodity", "vessel_type") and b["rows"] and b["rows"][0].get("share"):
            top = b["rows"][0]
            unit = {"teu": "TEU", "tonnes": "tonnes", "calls": "vessel calls", "revenue": "revenue"}.get(b["sort"], "")
            add("info", f"{top['name']} accounts for {top['share']:.0%} of {unit} ({b['label'].lower()}).")
    if "turn_h" in k:
        pb = next((b for b in r["breakdowns"] if b["by"] in ("port", "vessel_type") and len(b["rows"]) > 1), None)
        if pb:
            slow = max((x for x in pb["rows"] if x.get("turn_h") is not None), key=lambda x: x["turn_h"], default=None)
            if slow:
                add("info", f"Longest average turnaround by {pb['label'].lower()}: {slow['name']} ({_h(slow['turn_h'])}).")
    _size_insight(r, period, add)
    _handling_insight(r, add)
    _call_insight(r, add)
    for s in r["split"]:
        tot = (s["import"] or 0) + (s["export"] or 0)
        if tot:
            add("info", f"{s['measure']}: {s['import'] / tot:.0%} import / discharge, {s['export'] / tot:.0%} export / load.")
    if "rev_per_unit" in k:
        unit = "TEU" if "teu" in k else "tonne"
        add("info", f"Revenue per {unit}: {k['rev_per_unit']['value']:,.0f}.")
    return out
