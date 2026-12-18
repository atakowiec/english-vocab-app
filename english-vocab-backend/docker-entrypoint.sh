#!/bin/sh
# Brings the database up to date, then starts the given command (the API by default).
#   RUN_MIGRATIONS=true|false   apply pending migrations (default true)
#   SEED_WORDS=if-empty|always|false
#                               load the word list: only into an empty database (default),
#                               upsert it on every start, or never
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Running database migrations…"
  node node_modules/typeorm/cli.js -d dist/src/config/data-source.js migration:run
fi

case "${SEED_WORDS:-if-empty}" in
  if-empty) node dist/src/seeds/seed-words.js --if-empty ;;
  always) node dist/src/seeds/seed-words.js ;;
  false) ;;
  *) echo "Unknown SEED_WORDS value: ${SEED_WORDS} (use if-empty, always or false)" >&2; exit 1 ;;
esac

exec "$@"
