#!/usr/bin/env bash
# Copies the whole database to one file, checks the file can be read, and notes the time for the Today page.
#   DATABASE_ADMIN_URL=... BACKUP_TO=gs://my-bucket ./ops/backup.sh     (or a folder instead of gs://)
# Runs as a Cloud Run job with `ops/cloud.sh backup`, and at each release. See docs/DEPLOY.md. Any failure ends with an error.
set -euo pipefail
: "${DATABASE_ADMIN_URL:?}" "${BACKUP_TO:?}"
# pg_dump reads the certificate from a file
if [ -n "${DATABASE_CA:-}" ]; then printf '%b' "$DATABASE_CA" > /tmp/db-ca.crt; export PGSSLMODE=verify-full PGSSLROOTCERT=/tmp/db-ca.crt; fi
name="$(date -u +%Y/%m/%d/%Y%m%dT%H%M%SZ).dump"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pg_dump "$DATABASE_ADMIN_URL" --format=custom --schema=public --no-owner --file="$tmp/shop.dump"
# A cut-off file fails here. The bills table must be in it
contents="$(pg_restore --list "$tmp/shop.dump")"
grep -q "TABLE DATA public bills " <<< "$contents"

case "$BACKUP_TO" in
  gs://*) gcloud storage cp --no-user-output-enabled "$tmp/shop.dump" "$BACKUP_TO/$name" ;;
  *) mkdir -p "$BACKUP_TO/$(dirname "$name")" && cp "$tmp/shop.dump" "$BACKUP_TO/$name" ;;
esac
psql "$DATABASE_ADMIN_URL" -qv ON_ERROR_STOP=1 -c "insert into system_status (key, value) values ('backup', 'ok') on conflict (key) do update set at = now()"
echo "saved $BACKUP_TO/$name"
