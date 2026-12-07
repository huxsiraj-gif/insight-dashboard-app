"""Generate a realistic sample sales dataset."""
from __future__ import annotations

import numpy as np
import pandas as pd


def sample_sales(months: int = 30, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    start = pd.Timestamp.today().normalize().replace(day=1) - pd.DateOffset(months=months)
    regions = {"North": 1.25, "South": 0.9, "East": 1.05, "West": 0.75}
    cats = {"Hardware": (320, 0.62), "Software": (180, 0.28), "Services": (240, 0.48)}
    rows = []
    for i in range(months):
        month = start + pd.DateOffset(months=i)
        season = 1 + 0.18 * np.sin(2 * np.pi * (month.month - 3) / 12) + (0.22 if month.month == 12 else 0)
        growth = 1.012 ** i
        for r, rw in regions.items():
            for c, (price, cost_ratio) in cats.items():
                for _ in range(3):
                    day = month + pd.Timedelta(days=int(rng.integers(0, 27)))
                    mkt = float(rng.uniform(800, 2500) * rw)
                    units = max(1, int(rng.normal(40, 8) * rw * season * growth * (mkt / 1500) ** 0.25))
                    p = price * rng.uniform(0.92, 1.08)
                    rev = units * p
                    cost = rev * cost_ratio * rng.uniform(0.95, 1.05)
                    rows.append({"Date": day, "Region": r, "Category": c, "Units": units,
                                 "Revenue": round(rev, 2), "Cost": round(cost, 2),
                                 "Marketing spend": round(mkt, 2), "Profit": round(rev - cost - mkt, 2)})
    return pd.DataFrame(rows).sort_values("Date").reset_index(drop=True)
