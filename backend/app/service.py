"""Glue between stored datasets and the analytics functions."""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import analytics as A
from . import storage
from .parsing import clean, convert, records
from .schemas import AnalysisConfig, WhatIfRequest


class BadRequest(ValueError):
    pass


def prepare(ds_id: str, cfg: AnalysisConfig) -> tuple[pd.DataFrame, pd.DataFrame, dict, dict]:
    """Return (all cleaned rows, rows used for analysis, column types, cleaning report)."""
    meta = storage.get_meta(ds_id)
    if not meta:
        raise LookupError("Dataset not found")
    types = {**meta["types"], **cfg.cleaning.types}
    raw = storage.load_frame(ds_id)
    df = convert(raw, types)
    if cfg.measure not in df.columns or types.get(cfg.measure) != "number":
        raise BadRequest(f"Measure '{cfg.measure}' must be a number column")
    if cfg.date_col and (cfg.date_col not in df.columns or types.get(cfg.date_col) != "date"):
        raise BadRequest(f"'{cfg.date_col}' is not a date column")
    df_all, report = clean(df, types, cfg.cleaning.drop_duplicates, cfg.cleaning.missing,
                           required=[c for c in (cfg.date_col, cfg.measure) if c])
    cfg.category_cols = [c for c, t in types.items() if t == "category"]
    rows = A.filter_rows(df_all, cfg)
    report["outliers_excluded"] = 0
    if cfg.exclude_outliers:
        mask = A.outlier_mask(rows[cfg.measure].dropna()).reindex(rows.index, fill_value=False)
        report["outliers_excluded"] = int(mask.sum())
        rows = rows[~mask]
    return df_all, rows, types, report


def _future(periods: list[pd.Period], h: int) -> list[pd.Period]:
    return [periods[-1] + i for i in range(1, h + 1)] if periods else []


def core(ds_id: str, cfg: AnalysisConfig):
    df_all, rows, types, report = prepare(ds_id, cfg)
    series = A.build_series(rows, cfg.date_col, cfg.measure, cfg.agg, cfg.period) if cfg.date_col else None
    fc, future = None, []
    if series and len(series.values) >= 3:
        future = _future(series.periods, cfg.horizon)
        fc = A.forecast(series.values, cfg.horizon, cfg.period, cfg.model)
    return df_all, rows, types, report, series, fc, future


def analyze(ds_id: str, cfg: AnalysisConfig) -> dict:
    df_all, rows, types, report, series, fc, future = core(ds_id, cfg)
    nums = [c for c, t in types.items() if t == "number"]
    m = cfg.measure
    vals = rows[m].dropna()

    kpis: dict = {"rows": int(len(rows)), "total": A.fnum(A.agg_series(vals, cfg.agg)) if len(vals) else None,
                  "mean": A.fnum(vals.mean()), "median": A.fnum(vals.median())}
    trend = []
    fc_out = None
    tgt = None
    if series and len(series.values):
        p, v = series.periods, series.values
        kpis.update(last=A.fnum(v[-1]), last_label=A.label(p[-1], cfg.period),
                    prev=A.fnum(v[-2]) if len(v) > 1 else None,
                    change=A.pct(v[-1], v[-2]) if len(v) > 1 else None,
                    spark=[A.fnum(x) for x in v[-24:]],
                    first_label=A.label(p[0], cfg.period), periods=len(v))
        s = A.SEASON[cfg.period]
        if s and len(v) > s:
            kpis["yoy"] = A.pct(v[-1], v[-1 - s])
        targets = A.target_series(df_all, cfg, series, future)
        for i, (pp, vv) in enumerate(zip(p, v)):
            trend.append({"period": A.label(pp, cfg.period), "start": pp.start_time.date().isoformat(),
                          "actual": A.fnum(vv),
                          "fitted": A.fnum(fc["fitted"][i]) if fc else None,
                          "target": A.fnum(targets.get(pp)) if targets else None,
                          "anomaly": bool(fc and i in fc["anomalies"])})
        if fc:
            for i, pp in enumerate(future):
                trend.append({"period": A.label(pp, cfg.period), "start": pp.start_time.date().isoformat(),
                              "forecast": A.fnum(fc["values"][i]), "lower": A.fnum(fc["lower"][i]),
                              "upper": A.fnum(fc["upper"][i]),
                              "target": A.fnum(targets.get(pp)) if targets else None})
            if trend and len(p):
                # join the forecast line to the last actual point
                trend[len(p) - 1]["forecast"] = A.fnum(v[-1])
            fc_out = {
                "model": fc["model"], "model_name": fc["model_name"], "scores": fc["scores"],
                "accuracy": fc["accuracy"], "holdout": fc["holdout"],
                "total": A.fnum(np.sum(fc["values"])),
                "next": A.fnum(fc["values"][0]), "next_change": A.pct(fc["values"][0], v[-1]),
                "anomaly_labels": [A.label(p[i], cfg.period) for i in fc["anomalies"]],
                "table": [{"period": A.label(pp, cfg.period), "forecast": A.fnum(fc["values"][i]),
                           "lower": A.fnum(fc["lower"][i]), "upper": A.fnum(fc["upper"][i])}
                          for i, pp in enumerate(future)],
            }
            kpis["forecast_total"] = fc_out["total"]
        if targets:
            tgt = A.target_report(series, fc["values"] if fc else np.array([]), future if fc else [],
                                  targets, cfg.period)
            kpis["attainment"] = tgt["ytd"]["attainment"]

    breakdown = A.breakdown(rows, cfg, series.periods if series else [])
    corr = A.correlations(rows, nums)
    top_corr = None
    if corr["matrix"]:
        cols = corr["columns"]
        best = max(((cols[i], cols[j], corr["matrix"][i][j]) for i in range(len(cols)) for j in range(i + 1, len(cols))
                    if corr["matrix"][i][j] is not None), key=lambda t: abs(t[2]), default=None)
        top_corr = best
    outliers = int(A.outlier_mask(vals).sum()) if len(vals) > 4 else 0
    result = {
        "config": cfg.model_dump(),
        "types": types,
        "cleaning": report,
        "kpis": kpis,
        "trend": trend,
        "forecast": fc_out,
        "breakdown": breakdown,
        "targets": tgt,
        "stats": A.describe(rows, nums),
        "histograms": A.histograms(rows, nums),
        "correlations": corr,
        "dropped_partial": series.dropped_partial if series else None,
    }
    result["insights"] = A.insights({**result, "measure": m, "top_corr": top_corr, "outliers": outliers})
    result["alerts"] = check_alerts(ds_id, result)
    return result


def whatif(ds_id: str, req: WhatIfRequest) -> dict:
    cfg = req.config
    if not cfg.date_col:
        raise BadRequest("What-if needs a date column")
    df_all, rows, types, _, series, fc, future = core(ds_id, cfg)
    if not fc:
        raise BadRequest("Not enough periods to forecast (need at least 3)")
    for col in (req.driver_col, req.cost_col):
        if col and types.get(col) != "number":
            raise BadRequest(f"'{col}' is not a number column")
    targets = A.target_series(df_all, cfg, series, future)
    return A.whatif(rows, cfg, series.periods, series.values, future, fc["values"], targets,
                    req.scenarios, req.driver_col, req.cost_col, req.elasticity)


def scatter(ds_id: str, cfg: AnalysisConfig, x: str, y: str, color: str | None, limit: int = 2000) -> dict:
    _, rows, types, _ = prepare(ds_id, cfg)
    for c in (x, y):
        if types.get(c) != "number":
            raise BadRequest(f"'{c}' is not a number column")
    cols = [x, y] + ([color] if color else [])
    d = rows[cols].dropna(subset=[x, y])
    if len(d) > limit:
        d = d.sample(limit, random_state=1)
    r = d[x].corr(d[y]) if len(d) > 2 else None
    slope = intercept = None
    if len(d) > 2 and d[x].std() > 0:
        slope, intercept = np.polyfit(d[x], d[y], 1)
    return {"points": records(d), "r": A.fnum(r), "slope": A.fnum(slope), "intercept": A.fnum(intercept)}


def rows_page(ds_id: str, cfg: AnalysisConfig, offset: int, limit: int, sort: str | None,
              desc: bool, search: str | None) -> dict:
    _, rows, _, _ = prepare(ds_id, cfg)
    if search:
        hay = rows.astype("string").fillna("").agg(" ".join, axis=1).str.lower()
        rows = rows[hay.str.contains(search.lower(), regex=False)]
    if sort and sort in rows.columns:
        rows = rows.sort_values(sort, ascending=not desc, na_position="last")
    return {"total": int(len(rows)), "rows": records(rows.iloc[offset:offset + limit])}


# alerts ---------------------------------------------------------------------
def check_alerts(ds_id: str, result: dict) -> list[dict]:
    k = result["kpis"]
    fc = result.get("forecast") or {}
    values = {"last_value": k.get("last"), "change": k.get("change"), "yoy": k.get("yoy"),
              "attainment": k.get("attainment"), "forecast_change": fc.get("next_change")}
    out = []
    for it in storage.list_items(ds_id, "alert"):
        r = it["payload"]
        v = values.get(r["metric"])
        fired = v is not None and ((r["op"] == "<" and v < r["threshold"]) or (r["op"] == ">" and v > r["threshold"]))
        out.append({"id": it["id"], **r, "value": v, "fired": fired})
    return out
