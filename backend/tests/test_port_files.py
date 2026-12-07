import io

import pandas as pd

from app import port
from test_api import client


def test_facility_from_name():
    assert port.facility_from_name("Vessel calls", "KPL vessel calls 2026") == "Kulhudhuffushi Port"
    assert port.facility_from_name("Hithadhoo", "monthly") == "Hithadhoo Port"
    assert port.facility_from_name("Sheet1", "mch_jan_2026") == "Malé Commercial Harbour"
    assert port.facility_from_name("Sheet1", "all ports") is None
    assert port.facility_from_name("MCH and HMT", "x") is None   # two facilities: no guess


def _file(df):
    buf = io.BytesIO()
    df.to_excel(buf, index=False, sheet_name="Calls")
    return buf.getvalue()


def test_port_wise_uploads_share_one_table():
    a = pd.DataFrame({"Call ID": ["C1", "C2"], "ATA": pd.to_datetime(["2026-01-01", "2026-01-03"]),
                      "ATD": pd.to_datetime(["2026-01-02", "2026-01-04"]), "TEU": [100, 120]})
    p = client.post("/api/imports/preview", files={"file": ("MCH calls Jan 2026.xlsx", _file(a))}).json()
    sh = p["sheets"][0]
    assert sh["port"] == "Malé Commercial Harbour" and not sh["has_port_column"]
    sh["target"] = {"mode": "new", "table": "calls_portwise"}
    rep = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]}).json()[0]
    assert rep.get("inserted") == 2, rep

    b = a.assign(TEU=[30, 20])   # same Call IDs, other port: must not overwrite
    p = client.post("/api/imports/preview", files={"file": ("Kulhudhuffushi calls Jan 2026.xlsx", _file(b))}).json()
    sh = p["sheets"][0]
    assert sh["port"] == "Kulhudhuffushi Port"
    assert sh["target"] == {"mode": "existing", "table": "calls_portwise"}
    rep = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]}).json()[0]
    assert rep.get("inserted") == 2 and not rep.get("updated"), rep

    r = client.post("/api/datasets/calls_portwise/port", json={"period": "month"}).json()
    kinds = {x["name"]: x["teu"] for x in next(b for b in r["breakdowns"] if b["by"] == "port_type")["rows"]}
    assert kinds == {"Main port": 220, "Regional port": 50}


def test_missing_measure_is_not_zero():
    a = pd.DataFrame({"Call ID": ["X1", "X2"], "ATA": pd.to_datetime(["2026-02-01", "2026-02-03"]),
                      "ATD": pd.to_datetime(["2026-02-02", "2026-02-04"]), "Cargo tonnes": [900, 700]})
    p = client.post("/api/imports/preview", files={"file": ("Hithadhoo calls Feb 2026.xlsx", _file(a))}).json()
    sh = p["sheets"][0]
    sh["target"] = {"mode": "existing", "table": "calls_portwise"}
    client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]})
    r = client.post("/api/datasets/calls_portwise/port", json={"period": "month"}).json()
    assert any("No TEU in the data for Hithadhoo Port" in n for n in r["notes"])
    hpl = next(x for x in next(b for b in r["breakdowns"] if b["by"] == "port")["rows"] if x["name"] == "Hithadhoo Port")
    assert hpl.get("share") is None


def test_port_chosen_at_upload():
    a = pd.DataFrame({"Call ID": ["Z1"], "ATA": pd.to_datetime(["2026-03-01"]), "ATD": pd.to_datetime(["2026-03-02"]),
                      "TEU": [10]})
    p = client.post("/api/imports/preview", files={"file": ("march.xlsx", _file(a))}).json()
    sh = p["sheets"][0]
    assert sh["port"] is None   # nothing in the name: the user picks
    sh["port"] = "Hulhumalé Terminal"
    sh["key_columns"] = ["call_id"]
    sh["target"] = {"mode": "new", "table": "hmt_march"}
    rep = client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]}).json()[0]
    assert rep["key_columns"] == ["port", "call_id"], rep
    r = client.post("/api/datasets/hmt_march/port", json={"period": "month"}).json()
    assert [x["name"] for x in next(b for b in r["breakdowns"] if b["by"] == "port")["rows"]] == ["Hulhumalé Terminal"]
