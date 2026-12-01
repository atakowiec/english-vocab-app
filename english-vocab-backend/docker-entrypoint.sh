#!/bin/sh
# Brings the database schema up to date, then starts the given command (the API by default).
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Running database migrations…"
  node node_modules/typeorm/cli.js -d dist/src/config/data-source.js migration:run
fi

exec "$@"
