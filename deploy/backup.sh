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

# For monitoring (Fluent Bit reads backups/metrics): when the last backup succeeded and how big it was.
# Written only after a successful dump, so a failing backup shows up as an old timestamp.
mkdir -p backups/metrics
{
  echo "# HELP ev_backup_last_success_timestamp_seconds When the last database backup succeeded."
  echo "# TYPE ev_backup_last_success_timestamp_seconds gauge"
  echo "ev_backup_last_success_timestamp_seconds $(date +%s)"
  echo "# HELP ev_backup_size_bytes Size of the last database backup (gzipped)."
  echo "# TYPE ev_backup_size_bytes gauge"
  echo "ev_backup_size_bytes $(wc -c <"$file" | tr -d ' ')"
} >backups/metrics/backup.prom.tmp
mv backups/metrics/backup.prom.tmp backups/metrics/backup.prom

# Keep the 14 newest.
ls -1t backups/db-*.sql.gz | tail -n +15 | xargs -r rm --
