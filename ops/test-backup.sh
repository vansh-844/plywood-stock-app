#!/usr/bin/env bash
# Backs up a demo shop, restores it into an empty database and compares every row of every table.
#   npm run test:backup        TEST_ADMIN_URL: any local PostgreSQL
set -euo pipefail
cd "$(dirname "$0")/.."
base="${TEST_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
a="${base%/*}/shop_backup_a" b="${base%/*}/shop_backup_b"
app() { echo "$1" | sed -E 's#//[^@]+@#//shop_app:dev-only@#'; }
dir="$(mktemp -d)"
clean() { for d in shop_backup_a shop_backup_b; do psql "$base" -qc "drop database if exists $d with (force)" 2>/dev/null; done; rm -rf "$dir"; }
trap clean EXIT
for d in shop_backup_a shop_backup_b; do psql "$base" -qc "drop database if exists $d with (force)" -c "create database $d" 2>/dev/null; done

export DATABASE_ADMIN_URL="$a"; DATABASE_URL="$(app "$a")"; export DATABASE_URL
npm run -s db:migrate && npm run -s db:seed
BACKUP_TO="$dir" ./ops/backup.sh
file="$(find "$dir" -name '*.dump')"

export DATABASE_ADMIN_URL="$b"; DATABASE_URL="$(app "$b")"; export DATABASE_URL
./ops/restore.sh "$file"
if ./ops/restore.sh "$file" 2>/dev/null; then echo "a second restore should be refused" >&2; exit 1; fi
npm run -s db:migrate && npm run -s books

sums() {
  psql "$1" -qtAc "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1" | while read -r t; do
    echo "$t $(psql "$1" -qtAc "select count(*), md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from $t x")"
  done
}
# The time of the backup is written after the copy is made, so that one table differs
diff <(sums "$a" | grep -v '^system_status ') <(sums "$b" | grep -v '^system_status ')
psql "$a" -qtAc "select 'backup time noted: ' || at from system_status where key = 'backup'" | grep .
rls() { psql "$1" -qtAc "select count(*) from pg_policies"; }
[ "$(rls "$a")" = "$(rls "$b")" ] && [ "$(psql "$(app "$b")" -qtAc 'select count(*) from bills')" = 0 ] # no business chosen, so nothing shows
echo "The restored copy is the same, and still keeps businesses apart"
