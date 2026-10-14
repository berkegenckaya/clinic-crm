#!/bin/sh
# Local development only: creates the three database roles (K-006) with dev
# passwords. Production runs the same packages/db/bootstrap/bootstrap.sql once as
# the RDS master user, with passwords from SSM Parameter Store.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db_name="$POSTGRES_DB" \
  -v migrator_pw=migrator -v app_pw=app -v readonly_pw=readonly \
  -f /docker-entrypoint-initdb.d/bootstrap.sql.in
