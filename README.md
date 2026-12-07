# MPL Port Insights

Port operations statistics for Maldives Ports Limited. Upload port statistics workbooks (vessel calls,
cargo throughput, equipment and yard, revenue) and get port KPIs, traffic forecasts, performance
targets, capacity scenarios and plain-language answers about port operations.

**Port KPIs** (the *Port operations* tab), worked out from the column names and adjustable under
*Column roles*: vessel calls, TEU and container throughput, cargo tonnes, average turnaround, waiting
time at anchorage (ATA to ATB), time at berth (ATB to ATD), berth occupancy, crane productivity
(moves per crane hour), dwell days, revenue, revenue per TEU/tonne, TEU and tonnes per call, with
breakdowns by port, terminal, berth, vessel type, commodity and import/export. Works with one row per
vessel call or with monthly summary sheets.

**Live app:** https://mpl-port-insights.onrender.com (password protected). This is the only address to use. Its screens come from an always-on Render static site that opens instantly with the app's own start screen; `/api` calls are passed to the server `insight-dashboard-sg` (Singapore), which may take up to a minute to wake after a quiet period. Visiting the server's own address redirects to the app.

- **Frontend:** React 19 + TypeScript (Vite), charts with Recharts
- **Backend:** Python FastAPI, pandas, statsmodels
- **Database:** every uploaded sheet becomes a real table, in Supabase (PostgreSQL), any PostgreSQL, or a local SQLite file
- **Ask Claude:** the backend calls the Claude API (`claude-opus-5-5`) with two data tools, so answers use exact figures

## How uploads become tables

1. **Upload** an .xlsx/.xls/.csv file. Nothing is written yet: each sheet is shown with the table it will go to.
2. **New sheet:** a new table is proposed, named after the sheet (`Jan Orders` becomes `jan_orders`); you can rename it.
   The sheet's first row gives the column names (`Amount ($)` becomes `amount`), and column types
   (number, date, text) are detected from the data.
3. **Same sheet again:** it is matched to the table it went into before (same sheet name and mostly the same columns),
   or you pick a table yourself. Rows are matched on the table's **key columns** (for example `Order ID`; an ID-like column
   that is unique is suggested automatically):
   - keys not in the table are **inserted**
   - keys already there with different values are **updated**
   - identical rows are **left alone**
   - new columns in the sheet are **added** to the table; columns missing from the sheet are left as they are
   - optionally, rows that are no longer in the sheet are **deleted** ("Delete table rows that are not in this sheet")
4. With no key, whole rows are compared, and only rows not already in the table are added.
5. Before importing you see the counts (new, updated, unchanged, deleted). Each import is logged in the Data tab's upload history.

Each table also gets system columns: `_row_id`, `_created_at`, `_updated_at` and `_upload_id` (which upload last wrote the row).
The app keeps its own bookkeeping in `_insight_tables`, `_insight_uploads` and `_insight_items`.

## Choosing the database

Set `DATABASE_URL`; without it, a local SQLite file (`backend/data/insight.db`) is used.

### Supabase (free tier)

1. Create a project at supabase.com.
2. Click **Connect** at the top of the project and copy the **Session pooler** connection string
   (it looks like `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres`).
3. Put it, with your database password filled in, in `backend/.env` (see `backend/.env.example`) or export it:

```bash
export DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
```

The tables appear in Supabase's Table Editor. The app turns on row-level security for every table it creates,
so they are **not** readable through Supabase's public API with the anon key; the app itself connects as the database owner.
If you want to read them from another Supabase client, add RLS policies for that.

To share a Supabase project with other apps, set `DB_SCHEMA` (for example `insight`): all of the dashboard's tables then go in that schema and nothing is created in `public`. Connecting with a login that owns only that schema keeps the dashboard away from the other apps' tables.

Any other PostgreSQL (Neon, Render, your own server) works the same way with its connection string.

## Check the database connection

```bash
cd backend && .venv/bin/python check_db.py
```

It prints which database and schema are in use and the dashboard's tables, and changes no data.
See `supabase/README.md` for the current Supabase setup and how to move to a new project.

## Run it

### Option 1: development (hot reload)

Needs Python 3.11+ and Node 20+.

```bash
./dev.sh
```

Open http://localhost:5173. The API runs on http://localhost:8000 (interactive docs at `/docs`).

### Option 2: Docker (one container)

```bash
docker compose up --build
```

Open http://localhost:8000. With no `DATABASE_URL`, data is kept in a SQLite file in the `insight-data` volume;
put `DATABASE_URL=...` in a `.env` file next to `docker-compose.yml` to use Supabase.

### Option 3: production without Docker

```bash
cd frontend && npm ci && npm run build && cd ..
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

The API serves the built frontend from `frontend/dist`.

`dev.sh` and the backend read `backend/.env` if it exists.

### Turning on "Ask Claude"

Everything else works without it. On your own machine, sign in once:

```bash
ant auth login   # or set ANTHROPIC_API_KEY
```

For Docker or a server, set `ANTHROPIC_API_KEY` in the environment. `CLAUDE_MODEL` overrides the model.

## Put it online (Render) with a password

The app protects itself with one password when `APP_PASSWORD` is set: every page and API call
needs a login first (health checks excepted), the session lasts 14 days in an HttpOnly cookie,
and ten wrong attempts lock that client out for 15 minutes. On a hosting platform (Render,
Railway, Fly) the app stays locked until `APP_PASSWORD` is set, so it can never go online open.

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint**, choose this repository. Render reads `render.yaml`.
3. Fill in the values it asks for:
   - `APP_PASSWORD`: the password you want (long and unique).
   - `DATABASE_URL`: the Supabase **Session pooler** connection string, the same as in `backend/.env`.
4. **Apply**. The first build takes a few minutes; the app is then at `https://<name>.onrender.com`.
   If the service starts locked, open it in Render -> **Environment** and fill in `APP_PASSWORD` and
   `DATABASE_URL` there, then **Save, rebuild, and deploy**.
5. Optional: add `ANTHROPIC_API_KEY` under **Environment** for the Ask Claude tab.

The Blueprint creates the service `insight-dashboard-sg` in Render's Singapore region, the closest
to the Supabase database in Sydney. This repository's own deployment runs at
https://insight-dashboard-sg.onrender.com.

A GitHub Actions workflow (`.github/workflows/keep-awake.yml`) pings `/api/health` every 10 minutes
to keep the app awake. Without it, the free plan sleeps after 15 minutes without visits, so the first visit after that takes
about a minute to wake. Data is not affected: it lives in the database.

## Features

| Tab | What it does |
|---|---|
| Overview | KPI tiles with sparkline, trend with forecast and target, auto insights, breakdown, Pareto (80/20), segment trends |
| Forecast | Holt-Winters, damped Holt and linear models compared on held-out periods; best one picked automatically; 95% range; anomaly detection |
| Targets | Target vs actual by period, variance, year-to-date attainment, forecast vs target outlook. Targets come from last year + growth, a fixed value, or a target column (future rows in that column extend the target) |
| What-if | Up to 5 scenarios (volume, driver %, cost %, extra spend); elasticity estimated from your data with entity and period effects removed; profit impact; goal seek |
| Statistics | Descriptive stats, outliers (1.5×IQR), histograms, correlation heatmap, scatter with trend line |
| Data | Sortable, searchable rows; cleaning summary; combine datasets (append, or join on a key, case-insensitive) |
| Ask Claude | Questions in plain language, answered with server-side queries |
| History & alerts | Snapshots to compare figures over time, saved views, alert rules checked on every refresh |

Sidebar: measure, aggregation, period, date column, breakdown, forecast horizon and model, target,
filters, outlier exclusion, and cleaning (missing values, duplicates, column type overrides).
Exports: Excel report (summary, insights, forecast, targets, breakdown, statistics, data) and CSV.

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/imports/preview` | Upload .xlsx/.xls/.csv; returns the proposed table, key and change counts per sheet |
| POST | `/api/imports/{import_id}/plan` | Dry run for one sheet with your choices |
| POST | `/api/imports/{import_id}/commit` | Write the sheets to their tables |
| GET | `/api/datasets/{id}/uploads` | Upload history of a table |
| GET | `/api/database` | Which database is in use |
| POST | `/api/datasets/sample` | Create the sample sales dataset |
| POST | `/api/datasets/combine` | Append or join two datasets |
| GET/PATCH/DELETE | `/api/datasets/{id}` | Columns, types, suggestions; rename; delete |
| POST | `/api/datasets/{id}/analyze` | Everything the dashboard shows, for a config |
| POST | `/api/datasets/{id}/whatif` | Scenario projections and goal seek |
| POST | `/api/datasets/{id}/scatter`, `/rows` | Scatter points; paged rows |
| POST | `/api/datasets/{id}/export.xlsx`, `/export.csv` | Downloads |
| POST | `/api/datasets/{id}/ask` | Ask Claude |
| GET/POST | `/api/datasets/{id}/items/{scenarios\|snapshots\|views}` | Saved items |
| POST | `/api/datasets/{id}/alerts` | Add an alert rule |

## Tests

```bash
cd backend && .venv/bin/python -m pytest -q
# the same tests against PostgreSQL:
DATABASE_URL=postgresql://user:pass@localhost:5432/testdb .venv/bin/python -m pytest -q
```

## Layout

```
backend/app/
  main.py        routes
  service.py     loads data, applies cleaning and filters, assembles results
  analytics.py   series, forecasting, statistics, targets, what-if, insights
  parsing.py     file reading, type detection, cleaning
  ask.py         Claude tool loop
  report.py      Excel export
  importer.py    sheet -> table import and re-upload sync
  storage.py     database connection, table registry, saved items
frontend/src/
  App.tsx, api.ts, format.ts, components/
```

## License

MIT, see [LICENSE](LICENSE).
