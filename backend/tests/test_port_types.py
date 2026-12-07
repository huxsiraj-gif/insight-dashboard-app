import os
import tempfile

os.environ.setdefault("INSIGHT_DATA_DIR", tempfile.mkdtemp())

import pandas as pd  # noqa: E402

from app import port  # noqa: E402
from test_api import _uniq, _upload  # noqa: E402


def test_port_type_names():
    assert port.port_type("Malé Commercial Harbour") == "Main port"
    assert port.port_type("MCH") == "Main port"
    assert port.port_type("Kulhudhuffushi Port") == "Regional port"
    assert port.port_type("Hithadhoo Port") == "Regional port"
    assert port.port_type("Hulhumalé Terminal") == "Terminal"
    assert port.port_type("North Harbour") == "Local harbour"
    assert port.port_type("Jetty Harbour") == "Local harbour"
    assert port.port_type("Thilafushi Port") == "Port under development"
    assert port.port_type("Somewhere else") == "Other"
    assert port.port_type(None) is None


def test_structure_breakdown_and_insights():
    rows = []
    for name, n, teu in (("Malé Commercial Harbour", 10, 300), ("Hulhumalé Terminal", 4, 100),
                         ("Kulhudhuffushi Port", 3, 40), ("Hithadhoo Port", 2, 20)):
        for i in range(n):
            rows.append({"Port": name, "Vessel": f"V{i}", "Arrival": f"2026-0{1 + i % 3}-0{1 + i % 8} 06:00",
                         "Departure": f"2026-0{1 + i % 3}-0{2 + i % 8} 18:00", "TEU": teu})
    df = pd.DataFrame(rows)
    df["Cargo flow"] = ["Transit from MCH" if port.port_type(p) == "Regional port" else "Direct call" for p in df["Port"]]
    df.loc[df.index[-1], "Cargo flow"] = "Direct call"   # one direct call at Hithadhoo
    ds = _upload(df, "structure.xlsx", new_table="structure_" + _uniq())
    r = port.analyze(ds["id"], {}, "month", None, None)
    b = next(x for x in r["breakdowns"] if x["by"] == "port_type")
    assert [x["name"] for x in b["rows"]] == ["Main port", "Regional port", "Terminal"]
    assert b["rows"][1]["ports"] == ["Hithadhoo Port", "Kulhudhuffushi Port"]
    text = " ".join(i["text"] for i in r["insights"])
    assert "main port (Malé Commercial Harbour) handles" in text
    assert "regional ports" in text
    assert r["structure"]["transit_known"] and r["structure"]["transit_share"] == 140 / 160
    assert r["structure"]["direct_calls"] == 1 and r["structure"]["direct_by_port"] == {"Hithadhoo Port": 1}
    assert r["structure"]["gateway"] == 3400 and r["structure"]["regional"] == 160
    assert "transit cargo relayed from the main port" in text
    assert "1 direct call (Hithadhoo Port 1)" in text
