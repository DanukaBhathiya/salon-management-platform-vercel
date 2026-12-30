#!/bin/sh
# Proves that a backup works: restores it into an empty, temporary database and checks the result.
#   scripts/check-restore.sh backup.dump
# With DIRECT_URL set, also compares the number of rows with that database, which must not be in use.
set -eu
file=${1:?Give the backup file}
name=salon-restore-check-$$
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT
docker run -d --name "$name" -e POSTGRES_PASSWORD=temporary postgres:17-alpine >/dev/null
# The first start runs only on a local socket, so this waits for the real one.
tries=0
until docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "PostgreSQL did not start" >&2; exit 1; }
  sleep 1
done
run() { docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

# The dump makes the public schema itself, and extensions are not part of a schema.
run -c 'DROP SCHEMA public; CREATE SCHEMA public; CREATE EXTENSION btree_gist SCHEMA public;'
docker exec -i "$name" sh -c 'cat >/tmp/dump && pg_restore --list /tmp/dump | grep -v " SCHEMA - public" >/tmp/list &&
  pg_restore -U postgres -d postgres --exit-on-error --single-transaction --no-owner --no-privileges -L /tmp/list /tmp/dump' <"$file"

run <<'SQL'
DO $$
DECLARE missing text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM _prisma_migrations) OR EXISTS (SELECT 1 FROM _prisma_migrations WHERE finished_at IS NULL) THEN
    RAISE EXCEPTION 'The migrations are incomplete';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'x' AND conrelid = 'appointments'::regclass) THEN
    RAISE EXCEPTION 'The rule against double booking is missing';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname IN ('audit_logs_append_only', 'appointment_status_history_append_only')) <> 2 THEN
    RAISE EXCEPTION 'The append-only triggers are missing';
  END IF;
  SELECT string_agg(relname, ', ') INTO missing FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity AND relname <> '_prisma_migrations';
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Row Level Security is off for %', missing; END IF;
END $$;
SQL

counts="SELECT relname || ' ' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', relname), false, true, '')))[1]
  FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname"
restored=$(run -c "$counts")
echo "$restored"
if [ -n "${DIRECT_URL:-}" ]; then
  source=$(docker run --rm --network "${BACKUP_NETWORK:-bridge}" -e DIRECT_URL -e counts="$counts" postgres:17-alpine sh -c 'psql "$DIRECT_URL" -qAtc "$counts"')
  [ "$source" = "$restored" ] || { echo "The number of rows differs from the source" >&2; exit 1; }
  echo "Every table has as many rows as the source."
fi
echo "The backup can be restored."
