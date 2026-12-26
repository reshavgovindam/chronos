#!/usr/bin/env bash
set -euo pipefail
umask 077
case "${1:-}" in
 backup)
  : "${PGDATABASE:?choose source database}" "${BACKUP_DIR:?choose private directory}"
  mkdir -p "$BACKUP_DIR"
  exec 9>"$BACKUP_DIR/.lock"; flock -n 9
  file=$(mktemp "$BACKUP_DIR/chronos-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
  pg_dump --no-owner --no-privileges -Fc -f "$file"
  pg_restore --list "$file" >/dev/null
  mv -n "$file" "$file.dump"
  (cd "$BACKUP_DIR"; sha256sum "$(basename "$file.dump")" > "$(basename "$file.dump").sha256")
  echo "$file.dump";;
 restore)
  snapshot=$(realpath -e "$2")
  [[ "${3:-}" =~ ^chronos_restore_[a-z0-9_]+$ ]] || exit 2
  test -f "$snapshot.sha256"
  test "$(sha256sum "$snapshot"|cut -d' ' -f1)" = "$(cut -d' ' -f1 <"$snapshot.sha256")"
  createdb "$3"
  pg_restore --no-privileges --no-owner --single-transaction --exit-on-error -d "$3" "$snapshot"
  psql -X -v ON_ERROR_STOP=1 -d "$3" -c 'select network,height,hash from cursor_state';;
 *) echo "backup or restore FILE chronos_restore_NAME" >&2; exit 2;;
esac
