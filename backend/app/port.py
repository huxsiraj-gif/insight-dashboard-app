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
    "commodity":   ("Commodity / cargo type", "category", r"commodit|cargo.*(type|cat)|goods|product"),
    "direction":   ("Import / export", "category", r"import|export|direction|trade|movement|in ?/ ?out"),
    "calls":       ("Vessel calls (count column)", "number", r"calls|no\.? of vessels|number of vessels|vessels?$"),
    "teu":         ("TEU", "number", r"\bteus?\b"),
    "boxes":       ("Containers (boxes)", "number", r"box|containers?|cntr|no\.? of cont"),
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


def detect(types: dict[str, str], df: pd.DataFrame) -> dict:
    """Best guess of which column plays which role."""
    used: set[str] = set()
    roles: dict = {}
    order = ["arrival", "berthing", "departure", "teu", "boxes", "moves", "crane_hours", "dwell", "grt",
             "tonnes", "calls", "revenue", "terminal", "berth", "vessel_type", "commodity", "direction",
             "port", "vessel", "date"]
    for role in order:
        _, kind, pat = ROLES[role]
        pool = [c for c, t in types.items() if c in df.columns and c not in used
                and (kind == "any" and t in ("category", "text") or t == kind)]
        hits = [c for c in pool if re.search(pat, c, re.I)]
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


def frame(df: pd.DataFrame, roles: dict) -> pd.DataFrame:
    """One standard table: a row per input row with derived port measures."""
    f = pd.DataFrame(index=df.index)
    when = roles.get("berthing") or roles.get("arrival") or roles.get("departure") or roles.get("date")
    f["when"] = pd.to_datetime(df[when], errors="coerce") if when else pd.NaT
    for k in ("port", "terminal", "berth", "vessel", "vessel_type", "commodity", "direction"):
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
    "teu": ("TEU handled", "TEU", True),
    "boxes": ("Containers", "boxes", True),
    "tonnes": ("Cargo tonnes", "t", True),
    "turn_h": ("Avg turnaround", "h", False),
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
    if calls:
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
        kpis.append({"key": key, "label": label, "unit": unit, "up_good": up_good, "value": overall[key],
                     "last": last, "last_label": labels[-1] if labels else None,
                     "change": A.pct(last, prev), "yoy": A.pct(last, yo), "spark": s[-24:]})

    # breakdowns
    breakdowns = []
    for dim in ("port", "terminal", "berth", "vessel_type", "commodity", "direction"):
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
                r["share"] = A.fnum((r.get(first) or 0) / tot) if tot else None
            rows.sort(key=lambda r: -(r.get(first) or 0))
        breakdowns.append({"by": dim, "label": ROLES[dim][0], "column": roles.get(dim), "sort": first,
                           "rows": rows[:50], "count": len(rows)})

    # import/export split from column names (e.g. "TEU discharged" vs "TEU loaded")
    split = []
    for k in ("teu", "tonnes", "boxes"):
        cols = roles.get(k) or []
        if len(cols) > 1:
            imp = [c for c in cols if IMPORT_NAME.search(c)]
            exp = [c for c in cols if EXPORT_NAME.search(c) and c not in imp]
            if imp and exp:
                split.append({"measure": METRICS[k][0], "import": A.fnum(float(_sum(df, imp).sum())),
                              "export": A.fnum(float(_sum(df, exp).sum()))})

    result = {
        "roles": {k: v for k, v in roles.items()}, "detected": detected, "berths": berths,
        "role_options": _role_options(types, df),
        "kpis": kpis, "labels": labels, "series": series, "breakdowns": breakdowns, "split": split,
        "rows": int(len(f)), "per_call": "turn_h" in f or "wait_h" in f or "berth_h" in f,
    }
    result["insights"] = insights(result, period)
    result["notes"] = _notes(roles, berths, berths_in)
    return result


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


def _h(v: float) -> str:
    return f"{v:,.1f} h" if v < 72 else f"{v / 24:,.1f} days"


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
    if "turn_h" in k:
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
    for b in r["breakdowns"]:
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
    for s in r["split"]:
        tot = (s["import"] or 0) + (s["export"] or 0)
        if tot:
            add("info", f"{s['measure']}: {s['import'] / tot:.0%} import / discharge, {s['export'] / tot:.0%} export / load.")
    if "rev_per_unit" in k:
        unit = "TEU" if "teu" in k else "tonne"
        add("info", f"Revenue per {unit}: {k['rev_per_unit']['value']:,.0f}.")
    return out
