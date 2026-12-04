#!/bin/bash
# Run the database security tests against a local Postgres 16 that imitates Supabase.
# Usage: PGHOST=/path/to/socket PGPORT=5499 supabase/tests/run.sh
# Prints one "ok:" line per check; exits non-zero on the first failure.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
P="psql -U ${PGUSER:-postgres} -q -v ON_ERROR_STOP=1"
$P -c "drop database if exists z2h_test" >/dev/null
$P -c "create database z2h_test" >/dev/null
$P -d z2h_test -f "$DIR/supabase_shim.sql" >/dev/null
$P -d z2h_test -f "$DIR/../schema.sql" >/dev/null 2>&1
$P -d z2h_test -f "$DIR/security_test.sql" 2>&1 | grep -E "ok:|FAIL|ERROR" | sed -E 's/^.*NOTICE:  //'
