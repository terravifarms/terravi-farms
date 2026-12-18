#!/usr/bin/env bash
# Runs the 46 database checks on plain PostgreSQL. No Supabase account needed.
# Uses the usual PG* settings, for example:  PGHOST=localhost PGUSER=postgres npm run test:db
# Creates a throwaway database, runs everything, then removes it.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-terravi_test}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
trap '"${PSQL[@]}" -d postgres -c "drop database if exists $DB" >/dev/null' EXIT

for f in supabase/tests/local_stub.sql supabase/migrations/*.sql supabase/seed.sql supabase/sample_day.sql; do
  "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null
done
"${PSQL[@]}" -d "$DB" -f supabase/tests/books_test.sql 2>&1 | sed -n 's/.*NOTICE: *//p'
