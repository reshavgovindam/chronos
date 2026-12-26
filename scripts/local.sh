#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
root="$HOME/.local/share/chronos"
export PGHOST="$root/native16" PGPORT=5432 PGUSER="$(id -un)" PGDATABASE=chronos_local
export PGDATA="$PGHOST/data"
if [[ -x "$root/pg16/usr/lib/postgresql/16/bin/postgres" ]]; then
  export PATH="$root/pg16/usr/lib/postgresql/16/bin:$PATH"
  export LD_LIBRARY_PATH="$root/pg16/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
else
  export PATH="/usr/lib/postgresql/16/bin:$PATH"
fi
postgres --version | grep -q 'PostgreSQL) 16\.'
mkdir -p "$PGHOST"
exec 9>"$PGHOST/lock"
flock -n 9
pidfile="$PGHOST/web.pid"
web_running() {
  [[ -s "$pidfile" ]] && read -r pid birth < "$pidfile" &&
    [[ "$pid" =~ ^[0-9]+$ && -r /proc/$pid/stat ]] &&
    [[ "$(awk '{sub(/^.*\) /, ""); print $20}' /proc/"$pid"/stat)" == "$birth" ]] &&
    [[ "$(readlink /proc/"$pid"/cwd)" == "$PWD" ]]
}
start_db() {
  if [[ ! -e "$PGDATA/PG_VERSION" ]]; then
    initdb --auth-local=peer --auth-host=scram-sha-256 --encoding=UTF8 --locale=C.UTF-8
    printf "listen_addresses = ''\nunix_socket_directories = '%s'\njit = off\n" "$PGHOST" >> "$PGDATA/postgresql.conf"
    printf 'local all %s peer\nlocal all all scram-sha-256\n' "$PGUSER" > "$PGDATA/pg_hba.conf"
  fi
  if ! pg_ctl status >/dev/null; then
    pg_ctl -l "$PGHOST/postgres.log" -w start 9>&-
  fi
  if [[ ! -f "$PGHOST/ready" ]]; then
    createdb "$PGDATABASE"
    openssl rand -hex 24 > "$PGHOST/reader"
    openssl rand -hex 24 > "$PGHOST/writer"
    READER_PASSWORD=$(<"$PGHOST/reader") WRITER_PASSWORD=$(<"$PGHOST/writer") \
      psql -X -1 -v ON_ERROR_STOP=1 -f db/001.sql -f - <<'SQL'
\getenv reader READER_PASSWORD
\getenv writer WRITER_PASSWORD
CREATE ROLE chronos_read LOGIN PASSWORD :'reader';
CREATE ROLE chronos_write LOGIN PASSWORD :'writer';
REVOKE ALL ON DATABASE chronos_local FROM PUBLIC;
REVOKE ALL ON DATABASE postgres,template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE chronos_local TO chronos_read,chronos_write;
GRANT SELECT ON receipts,cursor_state TO chronos_read;
GRANT INSERT ON receipts TO chronos_write;
GRANT SELECT,INSERT,UPDATE ON cursor_state TO chronos_write;
SQL
    touch "$PGHOST/ready"
  fi
}
health() {
  pg_ctl status >/dev/null || return 1
  PGPASSWORD=$(<"$PGHOST/reader") psql -X -U chronos_read -c \
    'select current_user,(select count(*) from receipts) receipts,(select count(*) from cursor_state) cursors' || return 1
  web_running && curl -fsS --max-time 10 -o /dev/null http://localhost:3000/ &&
    echo 'CHRONOS ready at http://localhost:3000'
}
case ${1:-start} in
  start|dev)
    test -x target/debug/examples/lab
    mode=${1:-start}
    [[ "$mode" == dev ]] || test -f .next/BUILD_ID
    start_db
    if ! web_running; then
      export DATABASE_URL="postgres://chronos_read:$(<"$PGHOST/reader")@localhost/chronos_local?host=$PGHOST"
      export CHRONOS_LAB=1 NEXT_TELEMETRY_DISABLED=1
      args=()
      if [[ "$mode" == dev ]]; then args+=(--webpack); fi
      nohup setsid node node_modules/next/dist/bin/next "$mode" "${args[@]}" -H 127.0.0.1 -p 3000 \
        9>&- </dev/null >>"$PGHOST/web.log" 2>&1 &
      pid=$!
      echo "$pid $(awk '{sub(/^.*\) /, ""); print $20}' /proc/"$pid"/stat)" > "$pidfile"
      for i in {1..60}; do
        web_running || { tail "$PGHOST/web.log"; exit 1; }
        curl -fs --max-time 5 http://localhost:3000/ >/dev/null && break
        sleep .5
      done
    fi
    health ;;
  health) health ;;
  index)
    pg_ctl status >/dev/null
    node scripts/preflight.mjs --network
    export DATABASE_URL="postgres://chronos_write:$(<"$PGHOST/writer")@localhost/chronos_local?host=$PGHOST"
    exec 9>&-
    exec node --experimental-strip-types scripts/index.ts ;;
  stop|stop-web)
    if web_running; then
      kill -TERM "$pid"
      for i in {1..100}; do web_running || break; sleep .1; done
      if web_running; then echo 'Web server still running' >&2; exit 1; fi
    fi
    if [[ "$1" == stop-web ]]; then exit 0; fi
    if pg_ctl status >/dev/null; then pg_ctl -m fast -w stop; fi ;;
  backup)
    archive=$(mktemp "$PGHOST/local-XXXXXXXX.dump")
    pg_dump -Fc -f "$archive"
    pg_restore -l "$archive" >/dev/null
    echo "$archive" ;;
  restore)
    archive=${2:?provide a trusted CHRONOS custom dump}
    pg_restore -l "$archive" >/dev/null
    recovery="chronos_recovery_$(openssl rand -hex 6)"
    createdb "$recovery"
    echo "Separate recovery database $recovery"
    pg_restore --single-transaction --no-owner --no-acl -d "$recovery" "$archive"
    psql -X -d "$recovery" -v ON_ERROR_STOP=1 -c       'select (select count(*) from receipts) receipts,count(*) cursors,max(height) height from cursor_state' ;;
  *) echo 'Usage: scripts/local.sh [start|dev|health|index|stop|stop-web|backup|restore FILE]' >&2; exit 2 ;;
esac
