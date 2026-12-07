-- The role the running app connects as: rows only, no schema changes.
--
-- Migrations are run by the database owner. The app never needs to create,
-- alter or drop anything, so a leaked app connection string can read and
-- change rows but can not change the schema, create roles or reach other
-- databases.
--
-- Create the role once per database, with a password kept only in the
-- host's secret store:
--
--   create role peckless_app login password '...';
--
-- This file is safe to run again. It does nothing until the role exists.
do $$
begin
  if not exists (select from pg_roles where rolname = 'peckless_app') then
    raise notice 'role peckless_app does not exist yet; grants skipped';
    return;
  end if;

  revoke all on schema public from peckless_app;
  grant usage on schema public to peckless_app;

  grant select, insert, update, delete
    on "user", "session", "account", "verification", "passkey", "user_data", "run"
    to peckless_app;
  -- "run" numbers its rows from an identity sequence.
  grant usage on all sequences in schema public to peckless_app;

  -- Tables a later migration adds get no access until it grants some.
end
$$;
