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
psql -X -v ON_ERROR_STOP=1 <db/001.sql
export DATABASE_URL="postgres://postgres@localhost/postgres?host=$dir"
LOCAL_GEAR_PORT=19945 bash scripts/gear-local.sh >"$dir/node.log" 2>&1 &
nodepid=$!
trap 'kill -TERM "$nodepid" 2>/dev/null || true; wait "$nodepid" || true; cleanup' EXIT
for step in {1..60};do
 kill -0 "$nodepid"
 if grep -Eq 'finalized #[1-9]' "$dir/node.log";then break;fi
 sleep 1
done
tail -2 "$dir/node.log"
timeout 110 node --experimental-strip-types tests/interruption.mjs
