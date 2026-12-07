# Supabase setup

The dashboard can share a Supabase project with other apps: it keeps its tables in its own `insight` schema
and connects with its own `insight_app` login, which has no access to the project's other tables.

**Setting up a project**

Run `setup.sql` in the project's SQL editor (with your own password), then set `DATABASE_URL` and
`DB_SCHEMA=insight` in `backend/.env` as described at the top of that file.

**Moving to a new project later**

1. Create the project and run `setup.sql` in its SQL editor (with your own password).
2. Change `DATABASE_URL` in `backend/.env` to the new project's Session pooler string (user `insight_app.<new-ref>`).
3. Run `cd backend && .venv/bin/python check_db.py` to confirm the connection.
4. Upload your Excel files again: each sheet is recreated as a table in the new project.

To remove the dashboard from the old project afterwards (only its own objects):

```sql
drop schema insight cascade;   -- the dashboard's tables only
revoke insight_app from postgres;
drop role insight_app;
```
