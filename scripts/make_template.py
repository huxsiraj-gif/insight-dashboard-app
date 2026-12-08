"""Builds frontend/public/templates/mpl-port-data-template.xlsx (made-up example figures).

Run from backend/: .venv/bin/python ../scripts/make_template.py ../frontend/public/templates/mpl-port-data-template.xlsx
"""
import random, sys
from datetime import datetime, timedelta
import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

random.seed(7)
out = sys.argv[1]
# where the call happened: MPL's three ports and Hulhumalé Terminal (harbours can be added the same way)
PORTS = [("Malé Commercial Harbour", ["MCH Berth 1", "MCH Berth 2"], 0.55),
         ("Hulhumalé Terminal", ["HMT Berth 1"], 0.22),
         ("Kulhudhuffushi Port", ["KPL Berth 1"], 0.12),
         ("Hithadhoo Port", ["HPL Berth 1"], 0.11)]
VESSELS = [("MSS Galena", "Container"), ("Kota Lambai", "Container"), ("Maersk Kalmar", "Container"), ("Ocean Pearl", "General cargo"),
           ("Island Star", "General cargo"), ("Gulf Spirit", "Tanker"), ("Maldive Trader", "Container"), ("Bay Express", "Container"),
           ("Coral Carrier", "Bulk"), ("Asia Link", "Container")]
COMMOD = {"Container": "Containerised", "General cargo": "Construction material", "Tanker": "Fuel", "Bulk": "Aggregate"}

# --- sheet 1: one row per vessel call
calls, t = [], datetime(2026, 1, 2, 6, 0)
for i in range(60):
    port, berths, _ = random.choices(PORTS, weights=[p[2] for p in PORTS])[0]
    name, vt = random.choice(VESSELS)
    ata = t + timedelta(hours=random.randint(8, 40)); t = ata
    atb = ata + timedelta(hours=random.choice([1, 2, 3, 5, 8, 14, 20]))
    cont = vt == "Container"
    td, tl = (random.randint(120, 700), random.randint(20, 180)) if cont else (0, 0)
    moves = int((td + tl) / 1.6) if cont else random.randint(40, 200)
    ch = round(moves / random.uniform(9, 16), 1)
    atd = atb + timedelta(hours=max(6, ch / 2 + random.randint(2, 10)))
    tonnes = round((td + tl) * random.uniform(9, 13) if cont else random.uniform(800, 6000))
    calls.append({
        "Call ID": f"MPL-26-{i + 1:04d}", "Vessel name": name, "Vessel type": vt, "Port": port,
        "Cargo flow": (("Transfer from MCH" if port == "Hulhumalé Terminal" else "Transit from MCH") if random.random() < 0.85
                       else "Direct call") if port != "Malé Commercial Harbour" else "International",
        "Berth": random.choice(berths), "ATA": ata, "ATB": atb, "ATD": atd, "GRT": random.randint(4000, 28000),
        "TEU discharged": td, "TEU loaded": tl, "Containers discharged": int(td / 1.6), "Containers loaded": int(tl / 1.6),
        "Cargo tonnes": tonnes, "Commodity": COMMOD[vt], "Crane moves": moves, "Crane hours": ch,
        "Dwell days": round(random.uniform(2, 9), 1) if cont else None, "Revenue (MVR)": round(tonnes * random.uniform(95, 140)),
    })
calls = pd.DataFrame(calls)

# --- sheet 2: monthly totals per port
summary = []
for m in pd.date_range("2025-01-01", "2026-11-01", freq="MS"):
    for port, _, share in PORTS:
        base = 620 * share * (1 + 0.04 * (m.year - 2025)) * (1 + 0.12 * (m.month in (11, 12, 1)))
        teu = round(base * random.uniform(0.85, 1.15) * 10)
        summary.append({"Month": m.date(), "Port": port, "Vessel calls": max(2, round(teu / random.uniform(180, 260))),
                        "TEU": teu, "Containers": round(teu / 1.6), "Cargo tonnes": round(teu * random.uniform(10, 12.5)),
                        "Revenue (MVR)": round(teu * random.uniform(1150, 1400))})
summary = pd.DataFrame(summary)

# --- sheet 3: equipment and yard per month
equip = []
for m in pd.date_range("2026-01-01", "2026-11-01", freq="MS"):
    for port, *_ in PORTS:
        for eq in ("Mobile harbour crane", "Reach stacker"):
            mv = random.randint(1500, 6000) if "crane" in eq else random.randint(2500, 9000)
            equip.append({"Month": m.date(), "Port": port, "Equipment": eq, "Crane moves": mv,
                          "Crane hours": round(mv / random.uniform(10, 18)), "Dwell days": round(random.uniform(3, 8), 1)})
equip = pd.DataFrame(equip)

guide = [
    ("MPL Port Insights: upload template", ""),
    ("", ""),
    ("Ports", "MPL runs three ports: the main port of the Maldives, Malé Commercial Harbour, and two regional ports, Kulhudhuffushi (north) and Hithadhoo (Addu). It also runs Hulhumalé Terminal and two local harbours, which are not ports: North Harbour and T-Jetty Harbour (Malé South West Harbour). Thilafushi is a port still being developed. Because MCH has limited space, containers are transferred from MCH to Hulhumalé Terminal (next to MCH) to be cleared there; the regional ports mostly receive transit cargo relayed from MCH. Both also get a few direct calls."),
    ("How to use", "Keep the column names in row 1 as they are. Replace the example rows with your own figures. Leave a cell empty when a value is not known."),
    ("", "Each sheet becomes its own table when you upload the file. Fill in the sheets you have; delete the ones you don't need."),
    ("Two kinds of vessel", "Container vessels are measured in TEU, unloaded and loaded. Non-container vessels (general cargo, bulk, tankers) are measured in total freight tonnes and may also carry a few containers (under 10 TEU); a vessel with 10 TEU or more counts as a container vessel. Fill in the one that applies on each row; the app analyses the two groups separately."),
    ("Partial data", "Use only the columns you have: delete the others or leave them empty. A port with no figure for a measure is left out of that measure, never counted as zero."),
    ("One port at a time", "You can send one file per port, terminal or local harbour, without the Port column. When you upload it, the app asks which location it is for (and suggests one if the file name says, e.g. 'KPL vessel calls Jan 2026.xlsx'). Files for different locations with the same columns go into the same table."),
    ("", "Upload in the app: Settings → Port data → Choose file, check the sheets, then Import to database. Upload the same file again later and only new or changed rows are written."),
    ("", "Other column names work too: if a measure is missing after upload, set it in Settings → Column roles."),
    ("", "The figures in this file are made up. Delete them before adding your own."),
    ("", ""),
    ("Sheet", "What it holds"),
    ("Vessel calls", "One row per vessel call. Gives turnaround, waiting time, time at berth, berth occupancy, crane productivity, TEU and tonnes per call."),
    ("Monthly summary", "One row per month and port. Use this if you only have monthly totals."),
    ("Equipment & yard", "One row per month, port and equipment type: crane moves, crane hours and yard dwell days."),
    ("", ""),
    ("Column", "Meaning (format)"),
    ("Call ID", "Your reference for the call; used to recognise the same call when the file is uploaded again (text)"),
    ("Vessel name / Vessel type", "Name of the ship; type such as Container, General cargo, Tanker, Bulk (text)"),
    ("Port", "Where it happened: Malé Commercial Harbour, Hithadhoo Port, Kulhudhuffushi Port, Hulhumalé Terminal, North Harbour or T-Jetty Harbour. Use the same spelling every time."),
    ("Cargo flow", "International (cargo arriving from abroad at Malé Commercial Harbour), Transfer from MCH (containers moved from MCH to Hulhumalé Terminal and cleared there), Transit from MCH (cargo relayed from MCH to a regional port) or Direct call (a ship from abroad calling at Hulhumalé Terminal or a regional port). Keeps cargo moved on from MCH from being counted twice (text)"),
    ("Berth", "Berth, wharf or quay used (text)"),
    ("ATA", "Actual time of arrival at anchorage or port limits (date and time, e.g. 2026-01-03 06:30)"),
    ("ATB", "Actual time of berthing, all fast alongside (date and time)"),
    ("ATD", "Actual time of departure from berth (date and time)"),
    ("GRT", "Vessel gross tonnage; describes the ship, never counted as cargo (number)"),
    ("TEU discharged / TEU loaded", "Twenty-foot equivalent units unloaded / loaded; added together for TEU handled (number)"),
    ("Containers discharged / loaded", "Number of boxes (number)"),
    ("Cargo tonnes", "Total cargo weight handled in tonnes (number)"),
    ("Commodity", "Cargo type, e.g. Containerised, Fuel, Construction material (text)"),
    ("Crane moves / Crane hours", "Lifts made and hours the cranes or gangs worked; gives moves per crane hour (number)"),
    ("Dwell days", "Average days cargo stays in the yard (number)"),
    ("Revenue (MVR)", "Charges billed for the call or month, in MVR (number)"),
    ("Month", "First day of the month (date, e.g. 2026-01-01)"),
    ("Vessel calls", "Number of vessel calls in the month (number)"),
]

with pd.ExcelWriter(out, engine="openpyxl", datetime_format="yyyy-mm-dd hh:mm", date_format="yyyy-mm-dd") as xw:
    pd.DataFrame(guide, columns=["A", "B"]).to_excel(xw, sheet_name="Read me", index=False, header=False)
    calls.to_excel(xw, sheet_name="Vessel calls", index=False)
    summary.to_excel(xw, sheet_name="Monthly summary", index=False)
    equip.to_excel(xw, sheet_name="Equipment & yard", index=False)
    head = PatternFill("solid", fgColor="1757AC")
    for ws in xw.book.worksheets:
        if ws.title == "Read me":
            ws.column_dimensions["A"].width = 30; ws.column_dimensions["B"].width = 120
            ws["A1"].font = Font(bold=True, size=14, color="1757AC")
            for r in (10, 15):
                for c in ("A", "B"):
                    ws[f"{c}{r}"].font = Font(bold=True, color="FFFFFF"); ws[f"{c}{r}"].fill = head
            ws["A3"].font = Font(bold=True); ws["A4"].font = Font(bold=True)
            for row in ws.iter_rows(min_row=3):
                for cell in row:
                    cell.alignment = Alignment(wrap_text=True, vertical="top")
            continue
        ws.freeze_panes = "A2"
        for i, cell in enumerate(ws[1], 1):
            cell.font = Font(bold=True, color="FFFFFF"); cell.fill = head
            ws.column_dimensions[get_column_letter(i)].width = max(12, len(str(cell.value)) + 4)
        for col in ("G", "H", "I") if ws.title == "Vessel calls" else ():
            ws.column_dimensions[col].width = 18
print("written", out)
