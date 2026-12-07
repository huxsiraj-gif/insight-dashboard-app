"""Sample data: synthetic port operations (one row per vessel call). Not real figures."""
from __future__ import annotations

import numpy as np
import pandas as pd

# port -> (berths, calls per month, share of container vessels)
PORTS = {
    "Malé Commercial Harbour": (["North Wharf 1", "North Wharf 2", "South Wharf"], 34, 0.65),
    "Thilafushi": (["Thilafushi Berth 1", "Thilafushi Berth 2"], 16, 0.35),
    "Kulhudhuffushi": (["Kulhudhuffushi Berth"], 7, 0.3),
    "Hithadhoo": (["Hithadhoo Berth"], 6, 0.3),
}
TYPES = {  # vessel type -> (TEU per call, tonnes per call, port hours at berth)
    "Container": (420, 5200, 30),
    "General cargo": (25, 1800, 26),
    "Bulk / aggregate": (0, 6500, 40),
    "Tanker": (0, 3800, 20),
    "Landing craft / dhoni": (6, 220, 8),
}


def sample_port(months: int = 30, seed: int = 11) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    start = pd.Timestamp.today().normalize().replace(day=1) - pd.DateOffset(months=months)
    rows, n = [], 0
    for i in range(months):
        month = start + pd.DateOffset(months=i)
        season = 1 + 0.12 * np.sin(2 * np.pi * (month.month - 10) / 12)  # busier before the tourist high season
        growth = 1.008 ** i
        for port, (berths, calls, cont) in PORTS.items():
            for _ in range(rng.poisson(calls * season * growth)):
                n += 1
                if rng.random() < cont:
                    vtype = "Container"
                else:
                    vtype = rng.choice(["General cargo", "Bulk / aggregate", "Tanker", "Landing craft / dhoni"],
                                       p=[0.35, 0.2, 0.15, 0.3])
                teu, tons, hours = TYPES[vtype]
                ata = month + pd.Timedelta(hours=float(rng.uniform(0, 27 * 24)))
                busy = len(berths) == 1 or port.startswith("Malé")
                wait = float(rng.gamma(1.6, 7 if busy else 3)) * (1 + 0.6 * (season - 1) * 5)
                atb = ata + pd.Timedelta(hours=max(0.5, wait))
                at_berth = max(2.0, rng.normal(hours, hours * 0.25)) * (1.1 if port != "Malé Commercial Harbour" else 1)
                atd = atb + pd.Timedelta(hours=at_berth)
                teu_d = max(0, int(rng.normal(teu * 0.7, teu * 0.15))) if teu else 0
                teu_l = max(0, int(rng.normal(teu * 0.3, teu * 0.1))) if teu else 0
                moves = int((teu_d + teu_l) / 1.6) if teu else 0
                crane_h = round(moves / max(8, rng.normal(19 if port.startswith("Malé") else 13, 2)), 1) if moves else 0
                tonnes = round(max(50, rng.normal(tons, tons * 0.2)), 1)
                revenue = round(tonnes * rng.uniform(70, 90) + (teu_d + teu_l) * rng.uniform(1400, 1600)
                                + at_berth * 350, 0)
                rows.append({
                    "Call ID": f"C{n:05d}", "Vessel name": f"MV Sample {rng.integers(1, 140):03d}",
                    "Vessel type": vtype, "Port": port, "Berth": rng.choice(berths),
                    "ATA": ata.round("min"), "ATB": atb.round("min"), "ATD": atd.round("min"),
                    "TEU discharged": teu_d, "TEU loaded": teu_l, "Cargo tonnes": tonnes,
                    "Crane moves": moves, "Crane hours": crane_h,
                    "Dwell days": round(float(rng.gamma(2.2, 2.4)), 1) if teu else None,
                    "Revenue (MVR)": revenue,
                })
    return pd.DataFrame(rows).sort_values("ATA").reset_index(drop=True)
