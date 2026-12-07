"""Excel report export."""
from __future__ import annotations

import io

import pandas as pd


def xlsx_report(result: dict, name: str, cleaned: pd.DataFrame) -> bytes:
    buf = io.BytesIO()
    k = result["kpis"]
    cfg = result["config"]
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        summary = [("Dataset", name), ("Measure", f"{cfg['agg']} of {cfg['measure']}"),
                   ("Period", cfg["period"]), ("Rows analysed", k.get("rows")),
                   ("Total", k.get("total")), ("Latest period", k.get("last_label")),
                   ("Latest value", k.get("last")), ("Change vs previous", k.get("change")),
                   ("Change vs last year", k.get("yoy")), ("Forecast total", k.get("forecast_total")),
                   ("Target attainment (year to date)", k.get("attainment"))]
        if result.get("forecast"):
            summary.append(("Forecast model", result["forecast"]["model_name"]))
        pd.DataFrame(summary, columns=["Item", "Value"]).to_excel(xw, sheet_name="Summary", index=False)
        pd.DataFrame(result["insights"]).rename(columns={"kind": "Type", "text": "Insight"}) \
            .to_excel(xw, sheet_name="Insights", index=False)
        if result["trend"]:
            pd.DataFrame(result["trend"]).drop(columns=["start"], errors="ignore").to_excel(xw, sheet_name="Trend & forecast", index=False)
        if result.get("targets"):
            pd.DataFrame(result["targets"]["rows"]).to_excel(xw, sheet_name="Targets vs actual", index=False)
        if result.get("breakdown"):
            pd.DataFrame(result["breakdown"]["rows"]).to_excel(xw, sheet_name="Breakdown", index=False)
        if result["stats"]:
            pd.DataFrame(result["stats"]).to_excel(xw, sheet_name="Statistics", index=False)
        cleaned.head(100_000).to_excel(xw, sheet_name="Data", index=False)
        for ws in xw.book.worksheets:
            for col in ws.columns:
                width = max(len(str(c.value or "")) for c in col[:200])
                ws.column_dimensions[col[0].column_letter].width = min(48, max(10, width + 2))
    return buf.getvalue()
