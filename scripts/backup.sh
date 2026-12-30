#!/bin/sh
# Saves the application's database schema and data to one file. Needs Docker.
#   DIRECT_URL=postgresql://... scripts/backup.sh backup.dump
# Uploaded images are not in the database. See docs/RUNBOOK.md.
set -eu
: "${DIRECT_URL:?Set DIRECT_URL to a direct or session connection}"
file=${1:?Give a file name for the backup}
# The file holds personal data.
umask 077
# Written under another name first, so that a failed backup never looks like a good one.
docker run --rm --network "${BACKUP_NETWORK:-bridge}" -e DIRECT_URL postgres:17-alpine \
  sh -c 'pg_dump "$DIRECT_URL" --format=custom --schema=public --no-owner --no-privileges' >"$file.partial"
mv "$file.partial" "$file"
echo "Saved $file ($(wc -c <"$file") bytes)"
