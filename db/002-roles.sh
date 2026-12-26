#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d "${PGDATABASE:-postgres}" <<'SQL'
\getenv reader READER_PASSWORD
\getenv writer WRITER_PASSWORD
CREATE ROLE chronos_read LOGIN PASSWORD :'reader';
CREATE ROLE chronos_write LOGIN PASSWORD :'writer';
GRANT SELECT ON receipts,cursor_state,index_health TO chronos_read;
GRANT INSERT ON receipts TO chronos_write;
GRANT SELECT,INSERT,UPDATE ON cursor_state,index_health TO chronos_write;
SQL
