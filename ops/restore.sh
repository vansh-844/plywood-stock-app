#!/usr/bin/env bash
# Puts a backup into an EMPTY database. It refuses one that already has the app's tables.
#   DATABASE_ADMIN_URL=<the new database> ./ops/restore.sh gs://my-bucket/2026/12/27/....dump     (or a local file)
# Afterwards run `npm run db:migrate` (sets the app's password) and `npm run books` (adds everything up).
set -euo pipefail
: "${DATABASE_ADMIN_URL:?}"
from="${1:?Give the backup file}"
if [ -n "${DATABASE_CA:-}" ]; then printf '%b' "$DATABASE_CA" > /tmp/db-ca.crt; export PGSSLMODE=verify-full PGSSLROOTCERT=/tmp/db-ca.crt; fi
sql() { psql "$DATABASE_ADMIN_URL" -qtAv ON_ERROR_STOP=1 "$@"; }
if [ "$(sql -c "select to_regclass('public.businesses') is not null")" = t ]; then
  echo "This database already has a shop in it. Restore into a new, empty one." >&2
  exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
case "$from" in
  gs://*) gcloud storage cp --no-user-output-enabled "$from" "$tmp/shop.dump" ;;
  *) cp "$from" "$tmp/shop.dump" ;;
esac
sql -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'shop_app') then create role shop_app login; end if; end \$\$"
# The new database already has the schema itself
pg_restore --list "$tmp/shop.dump" | grep -vE " SCHEMA - public | COMMENT - SCHEMA public " > "$tmp/list"
pg_restore --dbname="$DATABASE_ADMIN_URL" --use-list="$tmp/list" --no-owner --single-transaction --exit-on-error "$tmp/shop.dump"
echo "restored. Now run: npm run db:migrate && npm run books"
