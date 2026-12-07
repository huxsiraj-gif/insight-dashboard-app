"""Time series, forecasting, statistics, targets, what-if and insights."""
from __future__ import annotations

import math
import warnings
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .schemas import AnalysisConfig, Scenario

FREQ = {"day": "D", "week": "W", "month": "M", "quarter": "Q", "year": "Y"}
SEASON = {"day": 7, "week": 52, "month": 12, "quarter": 4, "year": 0}
PERIOD_DAYS = {"day": 1, "week": 7, "month": 30.4, "quarter": 91.3, "year": 365.25}


# ----------------------------------------------------------------- helpers
def label(p: pd.Period, period: str) -> str:
    ts = p.start_time
    if period == "month":
        return ts.strftime("%b %Y")
    if period == "quarter":
        return f"Q{p.quarter} {p.year}"
    if period == "year":
        return str(p.year)
    return ts.strftime("%Y-%m-%d")


def fnum(v) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def pct(a, b) -> float | None:
    a, b = fnum(a), fnum(b)
    if a is None or b is None or b == 0:
        return None
    return (a - b) / abs(b)


def agg_series(s: pd.Series, agg: str):
    return {"sum": s.sum, "mean": s.mean, "count": s.count, "min": s.min, "max": s.max,
            "median": s.median}[agg]()


def filter_rows(df: pd.DataFrame, cfg: AnalysisConfig) -> pd.DataFrame:
    for col, vals in (cfg.filters or {}).items():
        if col in df.columns and vals:
            df = df[df[col].astype("string").isin([str(v) for v in vals])]
    return df


def outlier_mask(s: pd.Series) -> pd.Series:
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    iqr = q3 - q1
    if not np.isfinite(iqr) or iqr == 0:
        return pd.Series(False, index=s.index)
    return (s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)


# ----------------------------------------------------------------- series
@dataclass
class Series:
    periods: list[pd.Period]
    values: np.ndarray
    dropped_partial: str | None = None


def build_series(df: pd.DataFrame, date_col: str, col: str, agg: str, period: str,
                 drop_partial: bool = True) -> Series:
    d = df[[date_col, col]].dropna(subset=[date_col])
    if agg != "count":
        d = d.dropna(subset=[col])
    if d.empty:
        return Series([], np.array([]))
    per = d[date_col].dt.to_period(FREQ[period])
    g = d.groupby(per)[col]
    s = getattr(g, agg)() if agg != "count" else g.count()
    full = pd.period_range(s.index.min(), s.index.max(), freq=FREQ[period])
    fill = 0.0 if agg in ("sum", "count") else np.nan
    s = s.reindex(full, fill_value=fill).astype(float)
    if agg not in ("sum", "count"):
        s = s.interpolate(limit_direction="both")

    dropped = None
    if drop_partial and period != "day" and len(s) > 3:
        dates = np.sort(d[date_col].dt.normalize().unique())
        step = float(np.median(np.diff(dates)) / np.timedelta64(1, "D")) if len(dates) > 1 else 0.0
        last_p = s.index[-1]
        last_day = pd.Timestamp(dates[-1])
        if step and step < 0.8 * PERIOD_DAYS[period]:
            if last_day < last_p.end_time.normalize() - pd.Timedelta(days=max(step, 1) * 1.5):
                covered = (last_day - last_p.start_time).days + 1
                total = (last_p.end_time.normalize() - last_p.start_time).days + 1
                dropped = f"{label(last_p, period)} has data for only {covered} of {total} days, so it was left out"
                s = s.iloc[:-1]
    return Series(list(s.index), s.to_numpy(), dropped)


# ----------------------------------------------------------------- forecasting
def wape(actual: np.ndarray, pred: np.ndarray) -> float:
    den = np.abs(actual).sum()
    return float(np.abs(actual - pred).sum() / den) if den else float("inf")


def _fit_predict(y: np.ndarray, h: int, model: str, m: int) -> tuple[np.ndarray, np.ndarray]:
    """Return (fitted in-sample, forecast h ahead)."""
    n = len(y)
    if model == "linear" or n < 4:
        x = np.arange(n)
        b, a = np.polyfit(x, y, 1) if n > 1 else (0.0, float(y[0]) if n else 0.0)
        return a + b * x, a + b * np.arange(n, n + h)
    from statsmodels.tsa.holtwinters import ExponentialSmoothing

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        if model == "holt_winters":
            fit = ExponentialSmoothing(y, trend="add", seasonal="add", seasonal_periods=m,
                                       initialization_method="estimated").fit()
        else:
            fit = ExponentialSmoothing(y, trend="add", damped_trend=True,
                                       initialization_method="estimated").fit()
    return np.asarray(fit.fittedvalues), np.asarray(fit.forecast(h))


MODEL_NAMES = {"holt_winters": "Holt-Winters (seasonal)", "holt": "Holt (damped trend)",
               "linear": "Linear trend"}


def forecast(y: np.ndarray, h: int, period: str, model: str = "auto") -> dict:
    n = len(y)
    m = SEASON[period]
    candidates = ["linear"]
    if n >= 6:
        candidates.append("holt")
    if m and n >= 2 * m + 2:
        candidates.append("holt_winters")

    scores: dict[str, float] = {}
    k = max(1, min(h, int(n * 0.2)))
    if n - k >= 4:
        for c in candidates:
            try:
                _, p = _fit_predict(y[:-k], k, c, m)
                scores[c] = wape(y[-k:], p)
            except Exception:  # noqa: BLE001 - a model that fails to fit is skipped
                continue
    chosen = model if model in candidates else min(scores, key=scores.get) if scores else candidates[-1]
    fitted, fc = _fit_predict(y, h, chosen, m)
    resid = y - fitted
    sigma = float(np.nanstd(resid[1:])) if n > 2 else 0.0
    i = np.arange(1, h + 1)
    band = 1.96 * sigma * np.sqrt(1 + 0.5 * i)
    z = (resid - np.nanmean(resid)) / sigma if sigma else np.zeros(n)
    return {
        "model": chosen,
        "model_name": MODEL_NAMES[chosen],
        "scores": {MODEL_NAMES[c]: fnum(v) for c, v in scores.items()},
        "holdout": k,
        "accuracy": fnum(1 - scores[chosen]) if chosen in scores else None,
        "fitted": fitted,
        "values": fc,
        "lower": fc - band,
        "upper": fc + band,
        "anomalies": [int(j) for j in np.where(np.abs(z) > 2.6)[0]],
    }


# ----------------------------------------------------------------- statistics
def describe(df: pd.DataFrame, nums: list[str]) -> list[dict]:
    out = []
    for c in nums:
        s = df[c].dropna()
        if s.empty:
            continue
        out.append({
            "column": c, "count": int(s.count()), "missing": int(df[c].isna().sum()),
            "mean": fnum(s.mean()), "std": fnum(s.std()), "min": fnum(s.min()),
            "q1": fnum(s.quantile(.25)), "median": fnum(s.median()), "q3": fnum(s.quantile(.75)),
            "max": fnum(s.max()), "sum": fnum(s.sum()), "skew": fnum(s.skew()) if len(s) > 2 else None,
            "outliers": int(outlier_mask(s).sum()),
        })
    return out


def histograms(df: pd.DataFrame, nums: list[str], bins: int = 20) -> dict:
    out = {}
    for c in nums:
        s = df[c].dropna().to_numpy(dtype=float)
        if len(s) < 2 or s.min() == s.max():
            continue
        counts, edges = np.histogram(s, bins=min(bins, max(5, int(np.sqrt(len(s))))))
        out[c] = [{"x0": float(edges[i]), "x1": float(edges[i + 1]), "count": int(counts[i])}
                  for i in range(len(counts))]
    return out


def correlations(df: pd.DataFrame, nums: list[str]) -> dict:
    cols = [c for c in nums if df[c].notna().sum() > 2 and df[c].std() > 0][:15]
    if len(cols) < 2:
        return {"columns": cols, "matrix": []}
    m = df[cols].corr()
    return {"columns": cols, "matrix": [[fnum(v) for v in row] for row in m.to_numpy()]}


# ----------------------------------------------------------------- breakdown
def breakdown(df: pd.DataFrame, cfg: AnalysisConfig, periods: list[pd.Period]) -> dict | None:
    seg = cfg.segment_col
    if not seg or seg not in df.columns:
        return None
    d = df.dropna(subset=[seg])
    g = d.groupby(d[seg].astype("string"))[cfg.measure]
    tot = (getattr(g, cfg.agg)() if cfg.agg != "count" else g.count()).sort_values(ascending=False)
    total = float(tot.sum()) if cfg.agg in ("sum", "count") else None
    growth = {}
    if cfg.date_col and len(periods) >= 2:
        per = d[cfg.date_col].dt.to_period(FREQ[cfg.period])
        last, prev = periods[-1], periods[-2]
        for name, part in d.groupby(d[seg].astype("string")):
            pp = per.loc[part.index]
            a = agg_series(part.loc[pp == last, cfg.measure], cfg.agg)
            b = agg_series(part.loc[pp == prev, cfg.measure], cfg.agg)
            growth[name] = pct(a, b)
    rows, cum = [], 0.0
    for name, v in tot.head(25).items():
        share = float(v) / total if total else None
        cum += share or 0
        rows.append({"name": name, "value": fnum(v), "share": fnum(share),
                     "cumulative": fnum(cum) if total else None, "growth": growth.get(name)})
    # segment trend: top 6 segments over time
    trend = []
    if cfg.date_col and periods:
        top = list(tot.head(6).index)
        per = d[cfg.date_col].dt.to_period(FREQ[cfg.period])
        piv = d.assign(_p=per).loc[lambda x: x[seg].astype("string").isin(top)]
        pv = piv.pivot_table(index="_p", columns=seg, values=cfg.measure,
                             aggfunc=cfg.agg if cfg.agg != "median" else "median")
        pv = pv.reindex(periods)
        for p in periods:
            row = {"period": label(p, cfg.period)}
            for s_ in top:
                row[str(s_)] = fnum(pv.loc[p, s_]) if s_ in pv.columns else None
            trend.append(row)
        top_names = [str(t) for t in top]
    else:
        top_names = []
    return {"column": seg, "rows": rows, "count": int(len(tot)), "trend": trend, "trend_keys": top_names}


# ----------------------------------------------------------------- targets
def target_series(df_all: pd.DataFrame, cfg: AnalysisConfig, actual: Series,
                  future: list[pd.Period]) -> dict[pd.Period, float] | None:
    t = cfg.target
    if t.mode == "none":
        return None
    periods = actual.periods + future
    if t.mode == "flat":
        return {p: float(t.value or 0) for p in periods}
    if t.mode == "yoy":
        m = SEASON[cfg.period] or 1
        vals = dict(zip(actual.periods, actual.values))
        out = {}
        for p in periods:
            prior = vals.get(p - m)
            if prior is not None and np.isfinite(prior):
                out[p] = float(prior) * (1 + (t.growth or 0))
        return out
    if t.mode == "column" and t.column and t.column in df_all.columns:
        s = build_series(df_all, cfg.date_col, t.column, "sum" if cfg.agg == "count" else cfg.agg,
                         cfg.period, drop_partial=False)
        return {p: float(v) for p, v in zip(s.periods, s.values) if p in set(periods) and np.isfinite(v)}
    return None


def target_report(series: Series, fc_vals: np.ndarray, future: list[pd.Period],
                  targets: dict[pd.Period, float], period: str) -> dict:
    rows = []
    for p, v in zip(series.periods, series.values):
        tv = targets.get(p)
        rows.append({"period": label(p, period), "actual": fnum(v), "target": fnum(tv),
                     "variance": fnum(v - tv) if tv is not None else None,
                     "attainment": fnum(v / tv) if tv else None, "future": False})
    for p, v in zip(future, fc_vals):
        tv = targets.get(p)
        rows.append({"period": label(p, period), "forecast": fnum(v), "target": fnum(tv),
                     "variance": fnum(v - tv) if tv is not None else None,
                     "attainment": fnum(v / tv) if tv else None, "future": True})
    hit = [r for r in rows if not r["future"] and r["target"] is not None]
    # "to date": the current year of actuals
    year = series.periods[-1].year if series.periods else None
    ytd = [r for r, p in zip(rows, series.periods) if p.year == year and r["target"] is not None]
    ytd_a = sum(r["actual"] or 0 for r in ytd)
    ytd_t = sum(r["target"] or 0 for r in ytd)
    fut = [r for r in rows if r["future"] and r["target"] is not None]
    fut_f = sum(r["forecast"] or 0 for r in fut)
    fut_t = sum(r["target"] or 0 for r in fut)
    return {
        "rows": rows,
        "periods_hit": sum(1 for r in hit if (r["attainment"] or 0) >= 1),
        "periods_with_target": len(hit),
        "ytd": {"year": year, "actual": ytd_a, "target": ytd_t, "attainment": fnum(ytd_a / ytd_t) if ytd_t else None},
        "outlook": {"forecast": fut_f, "target": fut_t, "gap": fut_f - fut_t,
                    "attainment": fnum(fut_f / fut_t) if fut_t else None},
    }


# ----------------------------------------------------------------- what-if
def elasticity(df: pd.DataFrame, cfg: AnalysisConfig, driver: str) -> dict:
    """Log-log slope of measure on driver, with entity and period effects removed."""
    if not cfg.date_col or driver not in df.columns:
        return {"value": 0.0, "method": "none", "n": 0}
    cats = [c for c in df.columns if c in (cfg.category_cols or [])]
    d = df[[cfg.date_col, cfg.measure, driver, *cats]].dropna()
    d = d[(d[cfg.measure] > 0) & (d[driver] > 0)]
    if len(d) < 8:
        return {"value": 0.0, "method": "insufficient data", "n": int(len(d))}
    d = d.assign(_p=d[cfg.date_col].dt.to_period(FREQ[cfg.period]).astype(str),
                 _e=d[cats].astype(str).agg("|".join, axis=1) if cats else "all")
    g = d.groupby(["_e", "_p"]).agg(y=(cfg.measure, "sum"), x=(driver, "sum")).reset_index()
    g["y"], g["x"] = np.log(g["y"]), np.log(g["x"])

    def demean(frame: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
        f = frame.copy()
        for _ in range(20):
            for k in keys:
                f[["x", "y"]] -= f.groupby(k)[["x", "y"]].transform("mean")
        return f

    for method, keys in (("entity + period effects", ["_e", "_p"]), ("period effects", ["_p"]),
                         ("pooled", [])):
        if "_e" in keys and g["_e"].nunique() < 2:
            continue
        f = demean(g, keys) if keys else g.assign(x=g.x - g.x.mean(), y=g.y - g.y.mean())
        sxx = float((f.x ** 2).sum())
        if sxx > 1e-9 and len(f) >= 8:
            slope = float((f.x * f.y).sum() / sxx)
            resid = f.y - slope * f.x
            se = math.sqrt(float((resid ** 2).sum()) / max(1, len(f) - 2) / sxx)
            return {"value": float(np.clip(slope, -3, 3)), "raw": slope, "se": se,
                    "method": method, "n": int(len(f))}
    return {"value": 0.0, "method": "no variation in driver", "n": int(len(g))}


def whatif(df: pd.DataFrame, cfg: AnalysisConfig, base_periods: list[pd.Period], base_values: np.ndarray,
           future: list[pd.Period], fc_vals: np.ndarray, targets: dict | None,
           scenarios: list[Scenario], driver: str | None, cost_col: str | None,
           elasticity_override: float | None) -> dict:
    el = elasticity(df, cfg, driver) if driver else {"value": 0.0, "method": "none", "n": 0}
    e = elasticity_override if elasticity_override is not None else el["value"]

    cost_ratio = None
    if cost_col and cost_col in df.columns and cfg.date_col:
        rev = build_series(df, cfg.date_col, cfg.measure, "sum", cfg.period, drop_partial=False)
        cst = build_series(df, cfg.date_col, cost_col, "sum", cfg.period, drop_partial=False)
        r, c = rev.values[-12:].sum(), cst.values[-12:].sum()
        cost_ratio = float(c / r) if r else None

    base_total = float(np.sum(fc_vals))
    tgt_total = sum(targets.get(p, 0.0) for p in future) if targets else None
    results = []
    for sc in scenarios:
        f = (1 + sc.volume_change) * (1 + sc.driver_change) ** e
        vals = fc_vals * f
        total = float(vals.sum())
        profit = None
        if cost_ratio is not None:
            profit = total * (1 - cost_ratio * (1 + sc.cost_change)) - sc.extra_spend
        results.append({
            "name": sc.name, "factor": f, "values": [fnum(v) for v in vals], "total": total,
            "change": pct(total, base_total), "profit": fnum(profit),
            "vs_target": fnum(total - tgt_total) if tgt_total else None,
            "attainment": fnum(total / tgt_total) if tgt_total else None,
        })
    base_profit = base_total * (1 - cost_ratio) if cost_ratio is not None else None

    goal = None
    if tgt_total and base_total > 0:
        need = tgt_total / base_total - 1
        g = {"target_total": tgt_total, "baseline_total": base_total, "volume_needed": need}
        if e and abs(e) > 0.02 and (1 + need) > 0:
            g["driver_change_needed"] = (1 + need) ** (1 / e) - 1
        goal = g

    return {
        "periods": [label(p, cfg.period) for p in future],
        "history": [{"period": label(p, cfg.period), "value": fnum(v)} for p, v in
                    zip(base_periods[-24:], base_values[-24:])],
        "baseline": [fnum(v) for v in fc_vals],
        "baseline_total": base_total, "baseline_profit": fnum(base_profit),
        "targets": [fnum(targets.get(p)) if targets else None for p in future],
        "target_total": fnum(tgt_total),
        "elasticity": {**el, "used": e, "driver": driver},
        "cost_ratio": fnum(cost_ratio),
        "scenarios": results,
        "goal_seek": goal,
    }


# ----------------------------------------------------------------- insights
def insights(ctx: dict) -> list[dict]:
    out: list[dict] = []
    k = ctx["kpis"]
    m = ctx["measure"]

    def add(kind: str, text: str):
        out.append({"kind": kind, "text": text})

    if ctx.get("dropped_partial"):
        add("info", ctx["dropped_partial"] + " to avoid a misleading drop.")
    if k.get("change") is not None:
        ch = k["change"]
        add("good" if ch >= 0 else "bad",
            f"{m} {'rose' if ch >= 0 else 'fell'} {abs(ch):.1%} in {k['last_label']} vs the previous period.")
    if k.get("yoy") is not None:
        add("good" if k["yoy"] >= 0 else "bad", f"Compared with the same period last year: {k['yoy']:+.1%}.")
    fc = ctx.get("forecast")
    if fc and fc.get("next_change") is not None:
        add("info", f"{fc['model_name']} projects {fc['next_change']:+.1%} next period"
            + (f" (holdout accuracy {fc['accuracy']:.0%})." if fc.get("accuracy") is not None else "."))
    if fc and fc.get("anomaly_labels"):
        add("warn", "Unusual periods (|z| > 2.6): " + ", ".join(fc["anomaly_labels"][:5]) + ".")
    b = ctx.get("breakdown")
    if b and b["rows"] and b["rows"][0].get("share") is not None:
        top = b["rows"][0]
        add("info", f"{top['name']} is the largest {b['column']} with {top['share']:.0%} of the total.")
        n80 = next((i + 1 for i, r in enumerate(b["rows"]) if (r["cumulative"] or 0) >= 0.8), None)
        if n80 and b["count"] > 3:
            add("info", f"{n80} of {b['count']} {b['column']} values make up 80% of {m}.")
        mover = max((r for r in b["rows"] if r.get("growth") is not None), key=lambda r: abs(r["growth"]), default=None)
        if mover:
            add("good" if mover["growth"] >= 0 else "bad",
                f"Biggest mover last period: {mover['name']} ({mover['growth']:+.1%}).")
    t = ctx.get("targets")
    if t and t["ytd"]["attainment"] is not None:
        a = t["ytd"]["attainment"]
        add("good" if a >= 1 else "bad",
            f"{t['ytd']['year']} to date is at {a:.0%} of target; {t['periods_hit']} of {t['periods_with_target']} periods hit target.")
        if t["outlook"]["attainment"] is not None:
            o = t["outlook"]
            add("good" if o["gap"] >= 0 else "warn",
                f"Forecast {'beats' if o['gap'] >= 0 else 'misses'} the target for the forecast horizon by {abs(o['gap']):,.0f} ({o['attainment']:.0%}).")
    c = ctx.get("top_corr")
    if c:
        add("info", f"Strongest relationship between port measures: {c[0]} and {c[1]} (r = {c[2]:+.2f}).")
    if ctx.get("outliers"):
        add("warn", f"{ctx['outliers']} records have outlier {m} values (outside 1.5×IQR).")
    return out
