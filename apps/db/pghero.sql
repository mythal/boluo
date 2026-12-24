-- PgHero access, following https://github.com/ankane/pghero/blob/master/guides/Permissions.md
-- Run as the database owner after creating the pghero role. Safe to re-run;
-- re-run it after a major upgrade, because the views expand to the columns of
-- the current PostgreSQL version.

BEGIN;

CREATE SCHEMA IF NOT EXISTS pghero;

DROP VIEW IF EXISTS pghero.pg_stat_activity;
DROP VIEW IF EXISTS pghero.pg_stat_statements;
DROP VIEW IF EXISTS pghero.pg_stats;
DROP FUNCTION IF EXISTS pghero.pg_stat_activity();
DROP FUNCTION IF EXISTS pghero.pg_stat_statements();

CREATE FUNCTION pghero.pg_stat_activity() RETURNS SETOF pg_stat_activity AS
$$
  SELECT * FROM pg_catalog.pg_stat_activity;
$$ LANGUAGE sql VOLATILE SECURITY DEFINER;

CREATE VIEW pghero.pg_stat_activity AS SELECT * FROM pghero.pg_stat_activity();

CREATE OR REPLACE FUNCTION pghero.pg_terminate_backend(pid int) RETURNS boolean AS
$$
  SELECT * FROM pg_catalog.pg_terminate_backend(pid);
$$ LANGUAGE sql VOLATILE SECURITY DEFINER;

CREATE FUNCTION pghero.pg_stat_statements() RETURNS SETOF public.pg_stat_statements AS
$$
  SELECT * FROM public.pg_stat_statements;
$$ LANGUAGE sql VOLATILE SECURITY DEFINER;

CREATE VIEW pghero.pg_stat_statements AS SELECT * FROM pghero.pg_stat_statements();

CREATE OR REPLACE FUNCTION pghero.pg_stat_statements_reset(userid oid, dbid oid, queryid bigint) RETURNS void AS
$$
  SELECT public.pg_stat_statements_reset(userid, dbid, queryid);
$$ LANGUAGE sql VOLATILE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION pghero.pg_stats() RETURNS
TABLE(schemaname name, tablename name, attname name, null_frac real, avg_width integer, n_distinct real) AS
$$
  SELECT schemaname, tablename, attname, null_frac, avg_width, n_distinct FROM pg_catalog.pg_stats;
$$ LANGUAGE sql VOLATILE SECURITY DEFINER;

CREATE VIEW pghero.pg_stats AS SELECT * FROM pghero.pg_stats();

GRANT USAGE ON SCHEMA pghero TO pghero;
GRANT SELECT ON ALL TABLES IN SCHEMA pghero TO pghero;

COMMIT;
