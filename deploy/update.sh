#!/bin/sh
# Pulls the newest backend image and restarts the backend only if it changed. GitHub Actions deploys
# new versions by itself; run this to update by hand, or let cron run it every 5 minutes on a setup
# without CI (AUTO_UPDATE=1 ./install.sh).
set -e
cd "$(dirname "$0")"

docker compose pull --quiet backend
# Recreates the container only when the image is new; otherwise this does nothing.
docker compose up -d backend
# Keep the disk tidy: remove the old, now unused image layers.
docker image prune -f >/dev/null
