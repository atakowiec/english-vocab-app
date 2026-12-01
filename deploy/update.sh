#!/bin/sh
# Pulls the newest backend image and restarts the backend only if it changed. Run from cron every
# few minutes (see DEPLOY.md), so a push to master that passes CI goes live by itself.
set -e
cd "$(dirname "$0")"

docker compose pull --quiet backend
# Recreates the container only when the image is new; otherwise this does nothing.
docker compose up -d backend
# Keep the disk tidy: remove the old, now unused image layers.
docker image prune -f >/dev/null
