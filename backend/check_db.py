"""Check the database connection from backend/.env (or the environment) without changing any data.

Run:  cd backend && .venv/bin/python check_db.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def load_env() -> None:
    env = Path(__file__).with_name(".env")
    if env.exists():
        for line in env.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


def main() -> int:
    load_env()
    from sqlalchemy import text

    from app import storage

    url = storage._url()
    safe = url.split("@")[-1] if "@" in url else url
    print(f"Database: {safe}")
    try:
        e = storage.engine()  # also creates the app's own _insight_* tables on first run
        with e.connect() as c:
            who = c.execute(text("select current_user")).scalar() if e.dialect.name == "postgresql" else "sqlite"
            schema = c.execute(text("select current_schema()")).scalar() if e.dialect.name == "postgresql" else "-"
    except Exception as ex:  # noqa: BLE001 - report any connection problem plainly
        print(f"FAILED to connect: {ex}")
        print("Check the host (Supabase -> Connect -> Session pooler), user, password and that port 5432 is reachable.")
        return 1
    print(f"Connected as {who}; tables go in schema: {schema}")
    tables = storage.list_datasets()
    print(f"Dashboard tables: {len(tables)}")
    for t in tables:
        print(f"  {t['table_name']}: {t['rows']} rows, key {t['key_columns'] or 'none'}")
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
