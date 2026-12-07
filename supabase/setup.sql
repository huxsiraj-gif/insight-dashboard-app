-- Run once in a Supabase project's SQL editor to give the Insight Dashboard its own schema and login.
-- It creates nothing in "public" and the login cannot read or change any other table.
-- Replace CHANGE_ME with a strong password, then put it in backend/.env:
--   DATABASE_URL=postgresql://insight_app.<project-ref>:<password>@<session-pooler-host>:5432/postgres
--   DB_SCHEMA=insight

create role insight_app login password 'CHANGE_ME' noinherit;
grant insight_app to postgres;            -- lets the dashboard owner role hand over the schema
create schema if not exists insight authorization insight_app;
alter role insight_app set search_path = insight;
comment on schema insight is 'Insight Dashboard: one table per uploaded Excel sheet';
