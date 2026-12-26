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
node --experimental-strip-types scripts/commission-index.mjs
