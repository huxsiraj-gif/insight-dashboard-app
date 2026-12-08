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


def test_voyage_file_with_underscored_columns():
    """Columns as in MPL's voyage-wise throughput export."""
    df = pd.DataFrame({
        "vessel_name": ["MSS Galena", "Niumath"], "arrival_at": pd.to_datetime(["2026-01-02 06:00", "2026-01-05 06:00"]),
        "vessel_type": ["Container Vessel", "General Cargo Vessel"], "sourceport_name": ["Colombo", "Tuticorin"],
        "agent_name": ["MSSC", "Lily Shipping"],
        "Non_cont_Unload_Freight_Ton": [0, 450], "20_unload_unit": [300, 0], "40_unload_unit": [100, 0],
        "Unload_TEUS": [500, 0], "20_load_unit": [280, 0], "40_load_unit": [90, 0], "Load_TEUS": [460, 0],
        "Throughput": [960, 0], "departed_at": pd.to_datetime(["2026-01-07 06:00", "2026-01-07 18:00"]),
    })
    p = client.post("/api/imports/preview", files={"file": ("voyage wise throughput.xlsx", _file(df))}).json()
    sh = p["sheets"][0]
    sh["port"] = "Malé Commercial Harbour"
    sh["target"] = {"mode": "new", "table": "voyages_mch"}
    client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]})
    r = client.post("/api/datasets/voyages_mch/port", json={"period": "month"}).json()
    k = {x["key"]: x["value"] for x in r["kpis"]}
    assert k["teu"] == 960 and k["tonnes"] == 450 and k["calls"] == 2
    assert r["split"] and r["split"][0]["import"] == 500 and r["split"][0]["export"] == 460
    cls = {x["name"]: x for x in next(b for b in r["breakdowns"] if b["by"] == "cargo_class")["rows"]}
    assert set(cls) == {"Containerised", "Non-containerised"}
    k = {x["key"]: x for x in r["kpis"]}
    assert k["teu_per_call"]["value"] == 960 and k["teu_per_call"]["label"] == "TEU per container call"
    assert k["tonnes_per_call"]["value"] == 450 and k["cont_calls"]["value"] == 1
    assert k["turn_cont_h"]["value"] == 120 and k["turn_noncont_h"]["value"] == 60
    text = " ".join(i["text"] for i in r["insights"])
    assert "Container vessels: 1 calls, 960 TEU" in text and "Non-container vessels: 1 calls, 450 freight tonnes" in text
    z = {x["size"]: x for x in r["sizes"]["rows"]}
    assert z["20ft"]["unload"] == 300 and z["20ft"]["load"] == 280 and z["40ft"]["unload"] == 100 and z["40ft"]["load"] == 90
    assert r["sizes"]["series"]["20ft"] == [580] and "Containers by size on container vessels: 20ft 75%, 40ft 25%" in text
    assert r["roles"]["agent"] == "agent_name"
    assert [x["name"] for x in next(b for b in r["breakdowns"] if b["by"] == "agent")["rows"]] == ["MSSC", "Lily Shipping"]


def test_non_container_vessel_with_a_few_boxes():
    """A non-container vessel carries freight tonnes and may carry under 10 TEU: it stays non-containerised."""
    df = pd.DataFrame({
        "vessel_name": ["MSS Galena", "Niumath", "Rasheed"],
        "arrival_at": pd.to_datetime(["2026-02-02 06:00", "2026-02-05 06:00", "2026-02-06 06:00"]),
        "agent_name": ["MSSC", "Midsea", "Midsea"],
        "Non_cont_Unload_Freight_Ton": [0, 450, 300], "Unload_TEUS": [500, 0, 4], "Load_TEUS": [460, 0, 2],
        "20_unload_unit": [300, 0, 4], "40_unload_unit": [100, 0, 0], "20_load_unit": [280, 0, 2], "40_load_unit": [90, 0, 0],
        "Throughput": [960, 0, 6],
        "departed_at": pd.to_datetime(["2026-02-07 06:00", "2026-02-07 18:00", "2026-02-08 06:00"]),
    })
    p = client.post("/api/imports/preview", files={"file": ("voyages feb.xlsx", _file(df))}).json()
    sh = p["sheets"][0]
    sh["port"] = "Malé Commercial Harbour"
    sh["target"] = {"mode": "new", "table": "voyages_feb"}
    client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]})
    r = client.post("/api/datasets/voyages_feb/port", json={"period": "month"}).json()
    k = {x["key"]: x["value"] for x in r["kpis"]}
    assert k["cont_calls"] == 1 and k["noncont_calls"] == 2
    z = {x["size"]: x for x in r["sizes"]["rows"]}
    assert z["20ft"]["unload"] == 300 and z["20ft"]["load"] == 280   # the 6 boxes on the non-container vessel are left out
    ag = r["sizes"]["by_agent"]
    assert [x["agent"] for x in ag] == ["MSSC"] and ag[0]["20ft"] == 580 and ag[0]["40ft"] == 190 and ag[0]["boxes"] == 770
    assert r["sizes"]["agent_series"]["MSSC"] == {"20ft": [580], "40ft": [190]}


def test_call_patterns():
    """Arrival day, hour and the gap between calls of the same vessel, container and conventional vessels apart."""
    df = pd.DataFrame({
        "vessel_name": ["Celestia", "Niumath", "Celestia", "Niumath", "Celestia"],
        "arrival_at": pd.to_datetime(["2026-03-02 06:00", "2026-03-03 06:00", "2026-03-16 06:00", "2026-03-13 14:00", "2026-03-30 09:00"]),
        "agent_name": ["Lily", "Midsea", "Lily", "Midsea", "Lily"],
        "Non_cont_Unload_Freight_Ton": [0, 400, 0, 300, 0], "Unload_TEUS": [300, 0, 250, 0, 200], "Load_TEUS": [280, 0, 240, 0, 190],
        "departed_at": pd.to_datetime(["2026-03-04 06:00", "2026-03-04 06:00", "2026-03-18 06:00", "2026-03-14 14:00", "2026-04-01 09:00"]),
    })
    p = client.post("/api/imports/preview", files={"file": ("voyages mar.xlsx", _file(df))}).json()
    sh = p["sheets"][0]
    sh["port"] = "Malé Commercial Harbour"
    sh["target"] = {"mode": "new", "table": "voyages_mar"}
    client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]})
    r = client.post("/api/datasets/voyages_mar/port", json={"period": "month"}).json()
    z = r["calls"]
    assert z["classes"] == ["Container", "Conventional"]
    s = {x["class"]: x for x in z["summary"]}
    assert s["Container"]["calls"] == 3 and s["Container"]["vessels"] == 1 and abs(s["Container"]["median_days_between_calls"] - 14.06) < 0.01
    assert abs(s["Conventional"]["median_days_between_calls"] - (10 + 8 / 24)) < 0.01
    wd = {x["name"]: x for x in z["weekday"]}
    assert wd["Mon"]["Container"] == 3 and wd["Tue"]["Conventional"] == 1 and wd["Fri"]["Conventional"] == 1
    assert {x["name"]: x["Container"] for x in z["gaps"]}["2–3 wks"] == 2
    tv = z["top_vessels"][0]
    assert (tv["vessel"], tv["class"], tv["calls"], tv["agent"]) == ("Celestia", "Container", 3, "Lily")
    assert z["in_port"]["Container"][0] > 0   # March: a container vessel in port on 6 of 31 days


def test_handling_and_turnaround():
    """Unload/load per call, TEU an hour, stay bands, longest stays and calls with no departure."""
    df = pd.DataFrame({
        "vessel_name": ["Celestia", "Niumath", "MSS Galena", "Bluha"],
        "arrival_at": pd.to_datetime(["2026-05-01 06:00", "2026-05-02 06:00", "2026-05-03 06:00", "2026-05-20 06:00"]),
        "agent_name": ["Lily", "Midsea", "MSSC", "Woodlane"],
        "Non_cont_Unload_Freight_Ton": [0, 400, 0, 250], "Unload_TEUS": [600, 0, 1200, 0], "Load_TEUS": [400, 0, 600, 0],
        "departed_at": pd.to_datetime(["2026-05-06 06:00", "2026-05-03 18:00", "2026-05-13 06:00", None]),
    })
    p = client.post("/api/imports/preview", files={"file": ("voyages may.xlsx", _file(df))}).json()
    sh = p["sheets"][0]
    sh["port"] = "Malé Commercial Harbour"
    sh["target"] = {"mode": "new", "table": "voyages_may"}
    client.post(f"/api/imports/{p['import_id']}/commit", json={"sheets": [sh]})
    h = client.post("/api/datasets/voyages_may/port", json={"period": "month"}).json()["handling"]
    t = h["teu"][0]
    assert (t["calls"], t["unload"], t["load"], t["unload_per_call"], t["unload_max"]) == (2, 1800, 1000, 900, 1200)
    assert abs(t["load_pct"] - 1000 / 1800) < 0.001
    assert h["monthly"] == [{"year": 2026, "month": 5, "calls": 2, "unload": 1800, "load": 1000, "ft_calls": 2, "ft": 650}]
    assert h["tonnes"][0]["tonnes"] == 650 and h["tonnes"][0]["calls"] == 2
    assert h["turn"][0]["Container"]["median"] == 180   # 120 h and 240 h
    assert abs(h["teu_per_hour"][0]["value"] - (1000 / 120 + 1800 / 240) / 2) < 0.01
    bands = {x["name"]: x for x in h["stay_bands"]}
    assert bands["1–2 days"]["Non-container"] == 1 and bands["4–7 days"]["Container"] == 1 and bands["2+ wks"]["Container"] == 0
    assert h["longest"][0]["vessel"] == "MSS Galena" and h["longest"][0]["days"] == 10
    assert h["open_count"] == 1 and h["open"][0]["vessel"] == "Bluha"
