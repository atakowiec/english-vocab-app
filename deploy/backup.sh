#!/bin/sh
# Dumps the database to backups/db-YYYY-MM-DD_HHMM.sql.gz and keeps the newest 14 dumps.
# Run nightly from cron (see DEPLOY.md). Copy them off the server now and then.
set -e
cd "$(dirname "$0")"
mkdir -p backups

file="backups/db-$(date -u +%Y-%m-%d_%H%M).sql.gz"
docker compose exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --databases "$MYSQL_DATABASE"' \
  | gzip > "$file"
echo "Saved $file ($(du -h "$file" | cut -f1))"

# Keep the 14 newest.
ls -1t backups/db-*.sql.gz | tail -n +15 | xargs -r rm --
