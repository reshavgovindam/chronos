set -eu
umask 077
case "$1" in
backup) set -C; docker compose exec -T db pg_dump -U postgres -Fc postgres > "$2";;
restore) docker compose exec -T db createdb -U postgres chronos_recovery
docker compose exec -T db pg_restore --single-transaction -U postgres -d chronos_recovery < "$2";;
*) exit 2;;
esac
