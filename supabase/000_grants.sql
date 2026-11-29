-- Run this FIRST, before schema.sql, on every new Supabase project.
-- Tables created directly in the SQL Editor (as all of this project's tables are) don't
-- automatically get Supabase's usual grants the way tables made through the dashboard's
-- Table Editor do. Without this, even the service_role key gets "permission denied for
-- table ..." errors, because Postgres checks GRANTs separately from Row Level Security
-- (service_role bypasses RLS policies, but still needs the underlying table privilege).
grant usage on schema public to service_role, anon, authenticated;
grant all on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to service_role, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to service_role, authenticated;
