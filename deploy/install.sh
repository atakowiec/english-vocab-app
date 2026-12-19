#!/bin/sh
# Sets up or updates the stack on the server. Safe to run again.
#   1. creates .env from .env.example with generated passwords and JWT secrets (an existing .env
#      is kept; only empty secrets are filled in) and asks for the Cloudflare Tunnel token
#   2. pulls the images and starts MySQL, the API and cloudflared
#   3. waits until the API is healthy (migrations done, words loaded on the first start)
#   4. installs the nightly backup cron job (and, with AUTO_UPDATE=1, a 5-minute update check)
# Started by GitHub Actions on every backend deploy, or by deploy.sh from your PC, or by hand.
# Non-interactive: TUNNEL_TOKEN=… ./install.sh    Skip cron: SKIP_CRON=1 ./install.sh
set -eu
cd "$(dirname "$0")"
here=$(pwd)

fail() { echo "✗ $*" >&2; exit 1; }
step() { echo "→ $*"; }

command -v docker >/dev/null 2>&1 || fail "Docker is not installed (see DEPLOY.md, step 2)."
docker compose version >/dev/null 2>&1 || fail "The Docker Compose plugin is missing (docker compose version)."

# Random [A-Za-z0-9] string: safe in .env, URLs and shell, no escaping needed.
secret() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 48; }

# Sets KEY in .env, but only if it is still empty there (adds it if .env doesn't have it yet).
fill() {
  if grep -qE "^$1=" .env; then
    awk -v k="$1" -v v="$2" 'BEGIN { FS = OFS = "=" } $1 == k && $2 == "" { print k "=" v; next } { print }' .env >.env.tmp
    cat .env.tmp >.env && rm -f .env.tmp
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

# Sets KEY in .env to VALUE, replacing what is there.
set_value() {
  if grep -qE "^$1=" .env; then
    awk -v k="$1" -v v="$2" 'BEGIN { FS = OFS = "=" } $1 == k { print k "=" v; next } { print }' .env >.env.tmp
    cat .env.tmp >.env && rm -f .env.tmp
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

value_of() { grep -E "^$1=" .env | head -n 1 | cut -d= -f2-; }

# --- 1. .env -------------------------------------------------------------------------------------
if [ ! -f .env ]; then
  step "Creating .env with new passwords and secrets"
  cp .env.example .env
else
  step "Keeping the existing .env"
fi
chmod 600 .env
for key in MYSQL_ROOT_PASSWORD DB_PASSWORD JWT_ACCESS_SECRET JWT_REFRESH_SECRET MONITOR_DB_PASSWORD; do
  fill "$key" "$(secret)"
done

if [ -z "$(value_of TUNNEL_TOKEN)" ]; then
  token=${TUNNEL_TOKEN:-}
  if [ -z "$token" ] && [ -t 0 ]; then
    echo "Paste the Cloudflare Tunnel token (Zero Trust > Networks > Tunnels > your tunnel; the long"
    printf "string after --token in the install command): "
    read -r token
  fi
  [ -n "$token" ] || fail "TUNNEL_TOKEN is empty. Run again and paste it, or put it in $here/.env."
  fill TUNNEL_TOKEN "$token"
fi
# Monitoring (Grafana Cloud): a token given on the command line (CI) replaces the saved one, so
# rotating it is just updating the secret. With a token, the "monitoring" profile (Alloy) runs.
if [ -n "${GRAFANA_CLOUD_TOKEN:-}" ]; then
  set_value GRAFANA_CLOUD_TOKEN "$GRAFANA_CLOUD_TOKEN"
fi
if [ -n "$(value_of GRAFANA_CLOUD_TOKEN)" ]; then
  set_value COMPOSE_PROFILES monitoring
  step "Monitoring is on (Grafana Cloud)"
else
  set_value COMPOSE_PROFILES ""
fi
mkdir -p backups/metrics

# From here on .env is the only source: compose prefers shell variables over .env, so a token given
# on the command line (even an empty one) must not override the saved value.
unset TUNNEL_TOKEN GRAFANA_CLOUD_TOKEN COMPOSE_PROFILES

chmod +x update.sh backup.sh host-stats.sh

# --- 2. start ------------------------------------------------------------------------------------
step "Pulling images"
# A failed pull is only a warning: an image that is already on the server is used as it is.
docker compose pull --quiet --ignore-pull-failures ||
  echo "! Could not pull every image. If the repository is private, log in first: docker login ghcr.io -u <user>"
# cloudflared starts only once the API is healthy, so this waits for the first start: database setup
# and loading 14,000 words, up to a few minutes on a small server.
step "Starting MySQL, the API and cloudflared (the first start takes a few minutes)"
docker compose up -d --remove-orphans || {
  docker compose logs --tail 40 backend
  fail "The stack did not start (log above). Missing image? A private repository needs: docker login ghcr.io -u <user>"
}

# --- 3. make sure the API is healthy -------------------------------------------------------------
container=$(docker compose ps -q backend)
waited=0
while :; do
  status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container" 2>/dev/null || echo missing)
  case "$status" in
    healthy) break ;;
    unhealthy | exited | dead | missing)
      docker compose logs --tail 40 backend
      fail "The API did not start (status: $status). The log is above." ;;
  esac
  [ "$waited" -lt 600 ] || { docker compose logs --tail 40 backend; fail "The API is still not healthy after 10 minutes."; }
  sleep 5
  waited=$((waited + 5))
done
echo "✓ API is up"

# Read-only MySQL user for the monitoring collector (server status and table sizes, no data).
step "Updating the read-only monitoring user in MySQL"
# The SQL goes over stdin, so the password never shows up in a process list. Generated passwords
# are [A-Za-z0-9] only, so they need no escaping inside the quotes.
monitor_pw=$(value_of MONITOR_DB_PASSWORD)
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot' <<SQL ||
CREATE USER IF NOT EXISTS 'monitor'@'%' IDENTIFIED BY '$monitor_pw' WITH MAX_USER_CONNECTIONS 2;
ALTER USER 'monitor'@'%' IDENTIFIED BY '$monitor_pw' WITH MAX_USER_CONNECTIONS 2;
GRANT PROCESS, REPLICATION CLIENT ON *.* TO 'monitor'@'%';
GRANT SELECT ON performance_schema.* TO 'monitor'@'%';
SQL
  echo "! Could not update the monitoring user (MySQL metrics will be missing)."

# --- 4. cron -------------------------------------------------------------------------------------
# Nightly database backup. New versions are deployed by GitHub Actions (see DEPLOY.md); without CI,
# AUTO_UPDATE=1 also checks for a new image every 5 minutes (update.sh). With monitoring on,
# host-stats.sh writes container and disk metrics for Alloy every minute.
# As root: one file in /etc/cron.d, each job wrapped in flock so runs never overlap. Otherwise the
# user's crontab.
backup_job="30 3 * * *"
update_job="*/5 * * * *"
stats_job="* * * * *"
monitoring=$(value_of COMPOSE_PROFILES)
if [ "${SKIP_CRON:-}" = "1" ]; then
  step "Skipping cron (SKIP_CRON=1)"
elif [ "$(id -u)" = "0" ] && [ -d /etc/cron.d ]; then
  cronfile=/etc/cron.d/english-vocab
  {
    echo "# english-vocab: written by $here/install.sh, rewritten on every run"
    echo "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    echo "$backup_job root /usr/bin/flock -n /run/english-vocab-backup.lock $here/backup.sh >> $here/backup.log 2>&1"
    if [ "${AUTO_UPDATE:-}" = "1" ]; then
      echo "$update_job root /usr/bin/flock -n /run/english-vocab-update.lock $here/update.sh >> $here/update.log 2>&1"
    fi
    if [ -n "$monitoring" ]; then
      echo "$stats_job root /usr/bin/flock -n /run/english-vocab-stats.lock $here/host-stats.sh > /dev/null 2>> $here/host-stats.log"
    fi
  } >"$cronfile.tmp"
  chmod 644 "$cronfile.tmp" && mv "$cronfile.tmp" "$cronfile"
  echo "✓ Cron: backup at 03:30$([ "${AUTO_UPDATE:-}" = "1" ] && echo ", update check every 5 minutes")$([ -n "$monitoring" ] && echo ", host stats every minute") ($cronfile)"
elif command -v crontab >/dev/null 2>&1; then
  current=$(crontab -l 2>/dev/null || true)
  updated=$current
  add_job() { printf '%s\n' "$current" | grep -Fq "$2" || updated=$(printf '%s\n%s' "$updated" "$1"); }
  add_job "$backup_job $here/backup.sh >> $here/backup.log 2>&1" "$here/backup.sh"
  [ "${AUTO_UPDATE:-}" = "1" ] && add_job "$update_job $here/update.sh >> $here/update.log 2>&1" "$here/update.sh"
  [ -n "$monitoring" ] && add_job "$stats_job $here/host-stats.sh > /dev/null 2>> $here/host-stats.log" "$here/host-stats.sh"
  if [ "$updated" != "$current" ]; then
    printf '%s\n' "$updated" | sed '/^$/d' | crontab -
    echo "✓ Cron jobs added to your crontab"
  else
    echo "✓ Cron jobs already there"
  fi
else
  echo "! cron not found: nightly backups are not scheduled (see DEPLOY.md)."
fi

echo
docker compose ps
echo
echo "Done. Check it from anywhere (your public hostname from Cloudflare):"
echo "  curl -s https://api.<your-domain>/graphql -H 'content-type: application/json' -d '{\"query\":\"{ hello }\"}'"
