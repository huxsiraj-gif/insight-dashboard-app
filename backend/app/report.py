"""Excel report export: port KPIs, insights, trend and forecast, targets and the data."""
from __future__ import annotations

import io

import pandas as pd


def xlsx_report(result: dict, name: str, cleaned: pd.DataFrame, port: dict | None = None) -> bytes:
    buf = io.BytesIO()
    k = result["kpis"]
    cfg = result["config"]
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        if port and port.get("kpis"):
            pd.DataFrame([{"Port KPI": x["label"], "Unit": x["unit"], "Whole period": x["value"],
                           "Latest period": x["last_label"], "Latest value": x["last"],
                           "Change vs previous": x["change"], "Change vs last year": x["yoy"]} for x in port["kpis"]]) \
                .to_excel(xw, sheet_name="Port KPIs", index=False)
            pd.DataFrame(port["insights"]).rename(columns={"kind": "Type", "text": "Port insight"}) \
                .to_excel(xw, sheet_name="Port insights", index=False)
            for b in port["breakdowns"][:4]:
                pd.DataFrame(b["rows"]).rename(columns={"name": b["label"]}) \
                    .to_excel(xw, sheet_name=f"By {b['label']}"[:31].replace("/", "-"), index=False)
        summary = [("Port data table", name), ("Port KPI", f"{cfg['agg']} of {cfg['measure']}"),
                   ("Period", cfg["period"]), ("Records analysed", k.get("rows")),
                   ("Total", k.get("total")), ("Latest period", k.get("last_label")),
                   ("Latest value", k.get("last")), ("Change vs previous", k.get("change")),
                   ("Change vs last year", k.get("yoy")), ("Traffic forecast total", k.get("forecast_total")),
                   ("Performance target attainment (year to date)", k.get("attainment"))]
        if result.get("forecast"):
            summary.append(("Forecast model", result["forecast"]["model_name"]))
        pd.DataFrame(summary, columns=["Item", "Value"]).to_excel(xw, sheet_name="Summary", index=False)
        pd.DataFrame(result["insights"]).rename(columns={"kind": "Type", "text": "Operational insight"}) \
            .to_excel(xw, sheet_name="Insights", index=False)
        if result["trend"]:
            pd.DataFrame(result["trend"]).drop(columns=["start"], errors="ignore").to_excel(xw, sheet_name="Traffic trend & forecast", index=False)
        if result.get("targets"):
            pd.DataFrame(result["targets"]["rows"]).to_excel(xw, sheet_name="Targets vs actual", index=False)
        if result.get("breakdown"):
            pd.DataFrame(result["breakdown"]["rows"]).to_excel(xw, sheet_name="Breakdown", index=False)
        if result["stats"]:
            pd.DataFrame(result["stats"]).to_excel(xw, sheet_name="Statistics", index=False)
        cleaned.head(100_000).to_excel(xw, sheet_name="Port data", index=False)
        for ws in xw.book.worksheets:
            for col in ws.columns:
                width = max(len(str(c.value or "")) for c in col[:200])
                ws.column_dimensions[col[0].column_letter].width = min(48, max(10, width + 2))
    return buf.getvalue()
