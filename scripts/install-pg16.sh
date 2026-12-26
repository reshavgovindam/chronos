#!/usr/bin/env bash
# Ubuntu Noble amd64, using the system's authenticated apt package lists.
set -euo pipefail
umask 077
source /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 && "$(dpkg --print-architecture)" == amd64 ]]
dest="$HOME/.local/share/chronos/pg16"
for bin in "$dest/usr/lib/postgresql/16/bin" /usr/lib/postgresql/16/bin; do
  if [[ -x "$bin/postgres" && -x "$bin/psql" ]]; then exit 0; fi
done
mkdir -p "$(dirname "$dest")"
mkdir "$dest"
cd "$dest"
apt-get download postgresql-16 postgresql-client-16 libpq5
for package in ./*.deb; do
  dpkg-deb -x "$package" .
  unlink "$package"
done
export LD_LIBRARY_PATH="$dest/usr/lib/x86_64-linux-gnu"
usr/lib/postgresql/16/bin/postgres --version
usr/lib/postgresql/16/bin/psql --version
