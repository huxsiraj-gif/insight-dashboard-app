import io
import os
import tempfile

os.environ.setdefault("INSIGHT_DATA_DIR", tempfile.mkdtemp())

import pandas as pd  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.sample import sample_port  # noqa: E402

client = TestClient(app)


def _import(df: pd.DataFrame, sheet: str, table: str) -> str:
    buf = io.BytesIO()
    df.to_excel(buf, index=False, sheet_name=sheet)
    r = client.post("/api/imports/preview", files={"file": (f"{table}.xlsx", buf.getvalue())})
    assert r.status_code == 200, r.text
    p = r.json()
    body = {"sheets": [{"index": 0, "target": {"mode": "new", "table": table}, "key_columns": [], "remove_missing": False}]}
    r = client.post(f"/api/imports/{p['import_id']}/commit", json=body)
    assert r.status_code == 200, r.text
    rep = r.json()[0]
    assert "error" not in rep, rep
    return rep["table"]


def _port(table, **body):
    r = client.post(f"/api/datasets/{table}/port", json={"period": "month", **body})
    assert r.status_code == 200, r.text
    return r.json()


def test_vessel_calls_kpis():
    df = pd.DataFrame({
        "Vessel name": ["A", "B", "C", "D"],
        "Port": ["Male", "Male", "Gan", "Gan"],
        "Berth": ["W1", "W2", "G1", "G1"],
        "ATA": pd.to_datetime(["2026-01-01 00:00", "2026-01-02 00:00", "2026-02-01 00:00", "2026-02-03 00:00"]),
        "ATB": pd.to_datetime(["2026-01-01 10:00", "2026-01-02 02:00", "2026-02-01 04:00", "2026-02-03 04:00"]),
        "ATD": pd.to_datetime(["2026-01-02 10:00", "2026-01-02 22:00", "2026-02-01 16:00", "2026-02-03 16:00"]),
        "TEU discharged": [100, 50, 10, 20], "TEU loaded": [40, 10, 0, 5],
        "Crane moves": [80, 30, 6, 15], "Crane hours": [4, 2, 1, 1],
    })
    t = _import(df, "Vessel calls", "calls_t1")
    r = _port(t)
    assert r["roles"]["arrival"] == "ATA" and r["roles"]["berthing"] == "ATB" and r["roles"]["departure"] == "ATD"
    assert r["roles"]["teu"] == ["TEU discharged", "TEU loaded"]
    k = {x["key"]: x for x in r["kpis"]}
    assert k["calls"]["value"] == 4
    assert k["teu"]["value"] == 235
    assert abs(k["wait_h"]["value"] - (10 + 2 + 4 + 4) / 4) < 1e-6
    assert abs(k["turn_h"]["value"] - (34 + 22 + 16 + 16) / 4) < 1e-6
    assert abs(k["productivity"]["value"] - 131 / 8) < 1e-6
    assert r["labels"] == ["Jan 2026", "Feb 2026"] and r["series"]["calls"] == [2, 2]
    assert r["berths"] == 3 and "occupancy" in k
    assert r["split"][0]["import"] == 180 and r["split"][0]["export"] == 55
    by = {b["by"]: b for b in r["breakdowns"]}
    assert by["port"]["rows"][0]["name"] == "Male"
    assert any("turnaround" in i["text"] for i in r["insights"])
    # filters and a manual berth count
    r2 = _port(t, filters={"Port": ["Gan"]}, berths=2)
    assert {x["key"]: x for x in r2["kpis"]}["calls"]["value"] == 2 and r2["berths"] == 2
    # a role can be switched off
    r3 = _port(t, roles={"departure": ""})
    assert "departure" not in r3["roles"] and "berth_h" not in {x["key"] for x in r3["kpis"]}

def test_monthly_summary_sheet():
    df = pd.DataFrame({"Month": pd.date_range("2025-01-01", periods=14, freq="MS"),
                       "Port": ["Male"] * 14, "No. of vessels": range(30, 44),
                       "Cargo tonnes": [1000 + 10 * i for i in range(14)], "Revenue (MVR)": [5e5] * 14})
    t = _import(df, "Monthly summary", "summary_t1")
    r = _port(t)
    k = {x["key"]: x for x in r["kpis"]}
    assert r["roles"]["date"] == "Month" and r["roles"]["calls"] == "No. of vessels"
    assert k["calls"]["value"] == sum(range(30, 44)) and k["tonnes"]["last"] == 1130
    assert k["tonnes"]["yoy"] is not None and "rev_per_unit" in k
    assert "turn_h" not in k and any("No arrival" in n for n in r["notes"])


def test_sample_is_port_data():
    r = client.post("/api/datasets/sample")
    assert r.status_code == 200
    d = client.get(f"/api/datasets/{r.json()['id']}").json()
    assert d["suggested"]["date_col"] == "ATA" and "TEU" in d["suggested"]["measure"]
    assert d["suggested"]["segment_col"] == "Port"
    p = _port(r.json()["id"])
    assert {"calls", "teu", "turn_h", "occupancy", "productivity", "dwell", "revenue"} <= {x["key"] for x in p["kpis"]}
    assert len(sample_port(months=3)) > 50
