#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$HOME/.local/share/chronos/pg16/usr"
if [[ -x "$root/lib/postgresql/16/bin/postgres" ]]; then
  export PATH="$root/lib/postgresql/16/bin:$PATH"
  export LD_LIBRARY_PATH="$root/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
else
  export PATH="/usr/lib/postgresql/16/bin:$PATH"
fi
unset PGSERVICE PGHOSTADDR PGOPTIONS
dir=$(mktemp -d /tmp/chronos-drill.XXXXXXXX)
export PGHOST="$dir" PGDATA="$dir/data" PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
cleanup() {
  if [[ -f "$PGDATA/postmaster.pid" ]]; then pg_ctl -m fast -w stop || return 1; fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
postgres --version
initdb -U postgres --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8 >/dev/null
pg_ctl -l "$dir/log" -o "-k $dir -c listen_addresses='' -c jit=off" -w start || { cat "$dir/log"; exit 1; }
createdb chronos_drill
REHEARSAL_DB="postgres://postgres@localhost/chronos_drill?host=$dir" node --experimental-strip-types tests/recovery.ts
pg_dump -Fc chronos_drill >"$dir/drill"
createdb restored
pg_restore --single-transaction -d restored "$dir/drill"
test "$(psql -X -d restored -Atc 'select count(*) from receipts')" = 2
test "$(psql -X -d restored -Atc 'select height from cursor_state')" = 101
echo 'PASS populated recovery with 2 receipts at height 101'
psql -X -v ON_ERROR_STOP=1 <db/001.sql
READER_PASSWORD="$(openssl rand -hex 24)" WRITER_PASSWORD="$(openssl rand -hex 24)" sh db/002-roles.sh
psql -X -v ON_ERROR_STOP=1 -U chronos_write -c "insert into cursor_state values(true,'demo',0,null)"
test "$(psql -X -U chronos_read -Atc "select height from cursor_state")" = 0
test "$(psql -X -U chronos_read -Atc "select has_table_privilege('receipts','INSERT')")" = f
echo 'PASS restricted read and write roles'
snapshot=$(BACKUP_DIR="$dir/backups" PGDATABASE=chronos_drill bash scripts/backup.sh backup)
bash scripts/backup.sh restore "$snapshot" chronos_restore_drill
test "$(psql -X -d chronos_restore_drill -Atc 'select count(*) from receipts')" = 2
if bash scripts/backup.sh restore "$snapshot" chronos_drill; then exit 1; fi
if bash scripts/backup.sh restore "$snapshot" chronos_restore_drill 2>/dev/null; then exit 1; fi
echo 'PASS scheduled backup format, isolated restore and overwrite rejection'
