#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
export PGHOST="$PWD/.local-pg" PGPORT=55437 PGDATABASE=night
export DATABASE_URL="postgresql://localhost/night?host=$PGHOST&port=$PGPORT"
export PATH="$HOME/.cargo/bin:$PATH"
mkdir -p -m 700 "$PGHOST"
if [ ! -f "$PGHOST/data/PG_VERSION" ]; then
  initdb -D "$PGHOST/data" --auth-local=peer --auth-host=reject --locale=C.UTF-8 >/dev/null
fi
if ! pg_ctl -D "$PGHOST/data" status >/dev/null; then
  pg_ctl -D "$PGHOST/data" -l "$PGHOST/server.log" -o "-k '$PGHOST' -p $PGPORT -c listen_addresses=''" start
fi
if [ "$(psql -XAt -d postgres -c "SELECT 1 FROM pg_database WHERE datname='night'")" != 1 ]; then createdb night; fi
exec "$@"
