-- One-time database bootstrap, run as the superuser / RDS master user (K-006).
-- psql variables: db_name, migrator_pw, app_pw, readonly_pw
--
--   clinic_migrator  owns the "app" schema and every table; runs migrations only.
--   clinic_app       API + worker. NOBYPASSRLS, so row level security always applies.
--   clinic_readonly  reporting / support queries. NOBYPASSRLS.
--
-- Table owners bypass RLS unless FORCE ROW LEVEL SECURITY is set; migrations set
-- it on every tenant table, and the application never connects as the owner.

CREATE ROLE clinic_migrator LOGIN PASSWORD :'migrator_pw' NOBYPASSRLS;
CREATE ROLE clinic_app LOGIN PASSWORD :'app_pw' NOBYPASSRLS;
CREATE ROLE clinic_readonly LOGIN PASSWORD :'readonly_pw' NOBYPASSRLS;

-- On RDS the master user is not a superuser, and since PostgreSQL 16 creating a
-- role does not make the creator a member. Membership is needed for
-- "CREATE SCHEMA … AUTHORIZATION" and "ALTER DEFAULT PRIVILEGES FOR ROLE" below.
GRANT clinic_migrator TO CURRENT_USER;

GRANT CONNECT, CREATE ON DATABASE :"db_name" TO clinic_migrator;
GRANT CONNECT ON DATABASE :"db_name" TO clinic_app, clinic_readonly;

CREATE SCHEMA app AUTHORIZATION clinic_migrator;
ALTER DATABASE :"db_name" SET search_path = app, public;

-- Extensions need elevated rights, so they live here rather than in migrations.
CREATE EXTENSION IF NOT EXISTS citext SCHEMA public;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public;

-- Future objects created by the migrator are usable by the runtime roles.
ALTER DEFAULT PRIVILEGES FOR ROLE clinic_migrator IN SCHEMA app
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO clinic_app;
ALTER DEFAULT PRIVILEGES FOR ROLE clinic_migrator IN SCHEMA app
  GRANT USAGE, SELECT ON SEQUENCES TO clinic_app;
ALTER DEFAULT PRIVILEGES FOR ROLE clinic_migrator IN SCHEMA app
  GRANT SELECT ON TABLES TO clinic_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE clinic_migrator IN SCHEMA app
  GRANT EXECUTE ON FUNCTIONS TO clinic_app, clinic_readonly;
GRANT USAGE ON SCHEMA app TO clinic_app, clinic_readonly;
