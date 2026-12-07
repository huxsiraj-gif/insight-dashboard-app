import io
import os
import tempfile

os.environ["INSIGHT_DATA_DIR"] = tempfile.mkdtemp()

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import analytics as A  # noqa: E402
from app.main import app  # noqa: E402
from app.sample import sample_sales  # noqa: E402

client = TestClient(app)
CFG = {"date_col": "Date", "measure": "Revenue", "period": "month", "horizon": 6, "segment_col": "Region",
       "target": {"mode": "yoy", "growth": 0.2}}


def _xlsx(df: pd.DataFrame, sheet: str = "Sales") -> bytes:
    buf = io.BytesIO()
    df.to_excel(buf, index=False, sheet_name=sheet)
    return buf.getvalue()


_n = [0]


def _uniq() -> str:
    _n[0] += 1
    return f"t{_n[0]}"


def _preview(df, name="sales.xlsx", sheet="Sales"):
    r = client.post("/api/imports/preview", files={"file": (name, _xlsx(df, sheet))})
    assert r.status_code == 200, r.text
    return r.json()


def _upload(df, name="sales.xlsx", keys=None, remove=False, new_table=None):
    p = _preview(df, name)
    sh = p["sheets"][0]
    target = {"mode": "new", "table": new_table} if new_table else sh["target"]
    choice = {"index": 0, "target": target, "key_columns": sh["key_columns"] if keys is None else keys,
              "remove_missing": remove}
    r = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [choice]})
    assert r.status_code == 200, r.text
    rep = r.json()[0]
    assert "error" not in rep, rep
    meta = client.get(f"/api/datasets/{rep['table']}").json()
    return {**meta, "report": rep}


def test_upload_detects_types_and_suggests():
    ds = _upload(sample_sales(), new_table=_uniq())
    assert ds["types"]["Date"] == "date"
    assert ds["types"]["Revenue"] == "number"
    assert ds["types"]["Region"] == "category"
    info = client.get(f"/api/datasets/{ds['id']}").json()
    assert info["suggested"]["measure"] == "Revenue"
    assert info["suggested"]["cost_col"] == "Cost"


def test_messy_numbers_and_excel_dates():
    df = pd.DataFrame({"Order date": [45292, 45323, 45352, 45383], "Amount": ["$1,200", "(300)", "15%", "n/a"],
                       "Team": ["a", "b", "a", "b"]})
    ds = _upload(df, "messy.xlsx", new_table=_uniq())
    assert ds["types"] == {"Order date": "date", "Amount": "number", "Team": "category"}


def test_analyze_full_result():
    ds = _upload(sample_sales(), new_table=_uniq())
    r = client.post(f"/api/datasets/{ds['id']}/analyze", json=CFG)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["kpis"]["periods"] >= 29
    assert out["forecast"]["model"] in ("holt_winters", "holt", "linear")
    assert len(out["forecast"]["table"]) == 6
    assert out["targets"]["periods_with_target"] > 0
    assert out["breakdown"]["rows"][0]["name"] == "North"
    assert out["insights"]
    assert out["correlations"]["columns"]


def test_partial_last_period_dropped():
    days = pd.date_range("2024-01-01", "2024-07-03")
    df = pd.DataFrame({"Date": days, "Sales": np.full(len(days), 10.0)})
    s = A.build_series(df, "Date", "Sales", "sum", "month")
    assert s.dropped_partial and str(s.periods[-1]) == "2024-06"


def test_monthly_data_not_flagged_partial():
    df = pd.DataFrame({"Date": pd.date_range("2022-01-01", periods=24, freq="MS"), "Sales": range(24)})
    s = A.build_series(df, "Date", "Sales", "sum", "month")
    assert s.dropped_partial is None and len(s.periods) == 24


def test_forecast_picks_seasonal_model_for_seasonal_data():
    i = np.arange(48)
    y = 100 + i * 2 + 30 * np.sin(2 * np.pi * i / 12)
    fc = A.forecast(y, 12, "month")
    assert fc["model"] == "holt_winters"
    expected = 100 + np.arange(48, 60) * 2 + 30 * np.sin(2 * np.pi * np.arange(48, 60) / 12)
    assert A.wape(expected, fc["values"]) < 0.05


def test_whatif_and_goal_seek():
    ds = _upload(sample_sales(), new_table=_uniq())
    body = {"config": CFG, "driver_col": "Marketing spend", "cost_col": "Cost",
            "scenarios": [{"name": "Push", "volume_change": 0.05, "driver_change": 0.2}]}
    r = client.post(f"/api/datasets/{ds['id']}/whatif", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert 0 < out["elasticity"]["used"] < 1  # sample data is generated with elasticity 0.25
    sc = out["scenarios"][0]
    assert sc["total"] > out["baseline_total"]
    assert out["goal_seek"]["target_total"] > 0
    assert 0.4 < out["cost_ratio"] < 0.6


def test_bad_measure_is_400():
    ds = _upload(sample_sales(), new_table=_uniq())
    r = client.post(f"/api/datasets/{ds['id']}/analyze", json={**CFG, "measure": "Region"})
    assert r.status_code == 400


def test_filters_items_alerts_export():
    ds = _upload(sample_sales(), new_table=_uniq())
    cfg = {**CFG, "filters": {"Region": ["West"]}}
    out = client.post(f"/api/datasets/{ds['id']}/analyze", json=cfg).json()
    assert [r["name"] for r in out["breakdown"]["rows"]] == ["West"]
    client.post(f"/api/datasets/{ds['id']}/alerts",
                json={"name": "Big", "metric": "last_value", "op": ">", "threshold": 1})
    out = client.post(f"/api/datasets/{ds['id']}/analyze", json=cfg).json()
    assert out["alerts"][0]["fired"] is True
    client.post(f"/api/datasets/{ds['id']}/items/snapshots", json={"name": "s1", "payload": {"a": 1}})
    assert len(client.get(f"/api/datasets/{ds['id']}/items/snapshots").json()) == 1
    x = client.post(f"/api/datasets/{ds['id']}/export.xlsx", json=cfg)
    assert x.status_code == 200 and x.content[:2] == b"PK"
    rows = client.post(f"/api/datasets/{ds['id']}/rows?limit=5&sort=Revenue&desc=true", json=cfg).json()
    assert len(rows["rows"]) == 5


def test_combine_join_case_insensitive():
    a = _upload(pd.DataFrame({"Region": ["North", "South"], "Sales": [1, 2]}), "a.xlsx", new_table=_uniq())
    b = _upload(pd.DataFrame({"region": ["north", "south"], "Manager": ["Ann", "Bo"]}), "b.xlsx", new_table=_uniq())
    r = client.post("/api/datasets/combine", json={"left": a["id"], "right": b["id"], "mode": "join", "key": "Region"})
    assert r.status_code == 200, r.text
    assert r.json()["columns"] == 3


def test_ask_tool_aggregate():
    from app.ask import run_tool
    from app.schemas import AnalysisConfig
    df = sample_sales()
    cfg = AnalysisConfig(**CFG)
    types = {"Revenue": "number"}
    import json
    out = json.loads(run_tool("aggregate", {"measure": "Revenue", "agg": "sum", "group_by": ["Region"]}, df, cfg, types))
    assert out["result"][0]["Region"] == "North"


def test_ask_loop_with_fake_claude(monkeypatch):
    """The tool loop runs the requested query and returns Claude's final text."""
    from types import SimpleNamespace as NS

    from app import ask as ask_mod

    calls = []

    class FakeMessages:
        def create(self, **kw):
            calls.append(kw)
            if len(calls) == 1:
                return NS(stop_reason="tool_use", content=[NS(type="tool_use", id="t1", name="aggregate",
                          input={"measure": "Revenue", "agg": "sum", "group_by": ["Region"], "limit": 1})])
            return NS(stop_reason="end_turn", content=[NS(type="text", text="North leads.")])

    monkeypatch.setattr(ask_mod.anthropic, "Anthropic", lambda: NS(beta=NS(messages=FakeMessages())))
    ds = _upload(sample_sales(), new_table=_uniq())
    r = client.post(f"/api/datasets/{ds['id']}/ask", json={"question": "Top region?", "config": CFG})
    assert r.status_code == 200, r.text
    assert r.json()["answer"] == "North leads."
    assert r.json()["trace"][0]["tool"] == "aggregate"
    result = calls[1]["messages"][2]["content"][0]
    assert result["type"] == "tool_result" and '"North"' in result["content"] and not result["is_error"]
    assert calls[0]["model"] == "claude-opus-5-5" and calls[0]["fallbacks"] == "default"


# ---------------------------------------------------------------- database sync
ORDERS = pd.DataFrame({"Order ID": ["A1", "A2", "A3"], "Order Date": pd.to_datetime(["2024-01-05", "2024-01-06", "2024-01-07"]),
                       "Customer Name": ["Ann", "Bo", "Cy"], "Amount ($)": [100.0, 250.5, 80.0]})


def test_sheet_becomes_table_with_header_columns():
    p = _preview(ORDERS, "orders.xlsx", sheet="Orders")
    sh = p["sheets"][0]
    assert sh["target"] == {"mode": "new", "table": "orders"}
    assert [h["column"] for h in sh["headers"]] == ["order_id", "order_date", "customer_name", "amount"]
    assert sh["key_columns"] == ["order_id"]
    assert sh["plan"]["inserted"] == 3
    ds = _upload(ORDERS, "orders.xlsx", new_table="orders")
    assert ds["id"] == "orders" and ds["rows"] == 3
    assert ds["types"]["Order Date"] == "date" and ds["types"]["Amount ($)"] == "number"
    from sqlalchemy import inspect
    from app.storage import engine
    cols = [c["name"] for c in inspect(engine()).get_columns("orders")]
    assert {"order_id", "order_date", "customer_name", "amount", "_row_id"} <= set(cols)


def test_reupload_inserts_updates_and_skips():
    df = ORDERS.copy()
    _upload(df, "orders2.xlsx", new_table="orders_sync")
    df2 = pd.concat([df, pd.DataFrame({"Order ID": ["A4"], "Order Date": pd.to_datetime(["2024-01-08"]),
                                       "Customer Name": ["Di"], "Amount ($)": [10.0]})], ignore_index=True)
    df2.loc[1, "Amount ($)"] = 999.0
    df2["Region"] = ["N", "S", "E", "W"]  # a new column in the sheet
    p = _preview(df2, "orders2.xlsx")
    sh = p["sheets"][0]
    # the second upload of the same sheet goes to the same table, keyed on Order ID
    p2 = client.post(f"/api/imports/{p['import_id']}/plan",
                     json={"index": 0, "target": {"mode": "existing", "table": "orders_sync"}, "key_columns": ["order_id"]}).json()
    # A2's amount changed and every old row gains a Region value, so 3 updates and 1 new row
    assert (p2["inserted"], p2["updated"], p2["unchanged"]) == (1, 3, 0)
    assert sh["target"] == {"mode": "existing", "table": "orders_sync"}
    r = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [
        {"index": 0, "target": {"mode": "existing", "table": "orders_sync"}, "key_columns": ["order_id"]}]}).json()[0]
    assert r["inserted"] == 1 and r["added_columns"] == ["Region"] and r["row_count"] == 4
    rows = client.post("/api/datasets/orders_sync/rows?limit=10&sort=Order ID",
                       json={"measure": "Amount ($)", "date_col": "Order Date"}).json()["rows"]
    assert len(rows) == 4
    assert [x["Amount ($)"] for x in rows if x["Order ID"] == "A2"] == [999.0]
    # same file again: nothing changes
    r = _upload(df2, "orders2.xlsx", keys=["order_id"])["report"]
    assert r["table"] == "orders_sync"
    assert (r["inserted"], r["updated"], r["unchanged"]) == (0, 0, 4)
    hist = client.get("/api/datasets/orders_sync/uploads").json()
    assert len(hist) == 3


def test_no_key_matches_whole_rows_and_keeps_real_duplicates():
    df = pd.DataFrame({"Item": ["pen", "pen", "cup"], "Qty": [1, 1, 2]})
    first = _upload(df, "items.xlsx", keys=[], new_table="items_nokey")
    assert first["rows"] == 3  # the two identical lines both stay
    more = pd.concat([df, pd.DataFrame({"Item": ["bag"], "Qty": [5]})], ignore_index=True)
    p = _preview(more, "items.xlsx")
    ch = {"index": 0, "target": {"mode": "existing", "table": "items_nokey"}, "key_columns": []}
    r = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [ch]}).json()[0]
    assert (r["inserted"], r["unchanged"], r["row_count"]) == (1, 3, 4)


def test_remove_missing_mirrors_the_sheet():
    _upload(ORDERS, "mirror.xlsx", new_table="orders_mirror")
    p = _preview(ORDERS.iloc[:2], "mirror.xlsx")
    ch = {"index": 0, "target": {"mode": "existing", "table": "orders_mirror"}, "key_columns": ["order_id"], "remove_missing": True}
    r = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [ch]}).json()[0]
    assert r["deleted"] == 1 and r["row_count"] == 2


def test_new_table_name_clash_and_empty_key_are_rejected():
    _upload(ORDERS, "clash.xlsx", new_table="clash")
    p = _preview(ORDERS, "clash.xlsx")
    r = client.post(f"/api/imports/{p['import_id']}/plan",
                    json={"index": 0, "target": {"mode": "new", "table": "clash"}}).json()
    assert "already exists" in r["error"]
    bad = ORDERS.copy()
    bad.loc[0, "Order ID"] = None
    p = _preview(bad, "clash.xlsx")
    r = client.post(f"/api/imports/{p['import_id']}/plan",
                    json={"index": 0, "target": {"mode": "new", "table": "clash_2"}, "key_columns": ["order_id"]}).json()
    assert "empty key" in r["error"]


def test_multi_sheet_workbook():
    buf = io.BytesIO()
    with pd.ExcelWriter(buf) as xw:
        ORDERS.to_excel(xw, sheet_name="Jan Orders", index=False)
        pd.DataFrame({"SKU": ["x1"], "Stock": [5]}).to_excel(xw, sheet_name="Inventory", index=False)
    p = client.post("/api/imports/preview", files={"file": ("book.xlsx", buf.getvalue())}).json()
    assert [s["target"]["table"] for s in p["sheets"]] == ["jan_orders", "inventory"]
    assert p["sheets"][1]["key_columns"] == ["sku"]
