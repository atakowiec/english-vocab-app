# Deploying the backend (Mikrus + Cloudflare Tunnel)

The backend runs on a small VPS (Mikrus 2.1: 1 GB RAM, 10 GB disk) as three containers: MySQL,
the API and `cloudflared`. Cloudflare Tunnel serves it over HTTPS on your domain without opening any
port, which also sidesteps Mikrus' shared IPv4. Measured memory: MySQL ~130 MB, API ~115 MB,
cloudflared ~30 MB.

```
phone ──HTTPS──► Cloudflare (api.example.com) ◄──tunnel── cloudflared ─► backend:3000 ─► mysql
```

New versions go live by themselves: a push to `master` runs the tests, builds the image and deploys
it to the server in GitHub Actions; app changes go out as an over-the-air update (see **CI/CD**).

## 1. Image on GitHub (once)

Push to `master` (or run the **Backend** workflow by hand in GitHub > Actions). When it is green,
the image is at `ghcr.io/atakowiec/english-vocab-backend:latest`.

If the repository is private, the image is too. Create a token for the server: GitHub > Settings >
Developer settings > Personal access tokens > Tokens (classic) > scope **read:packages** only.

## 2. Server (once)

1. Buy **Mikrus 2.1** (a 30-day trial exists) and log in over SSH with the details from the email.
   Check it is x86-64: `uname -m` should print `x86_64`.
2. Install Docker (the Mikrus wiki has a ready-made script; otherwise
   `curl -fsSL https://get.docker.com | sh`) and check: `docker compose version`.
3. Private repository only: `docker login ghcr.io -u atakowiec` and paste the token from step 1.

## 3. Cloudflare Tunnel (once)

Your domain must already be on Cloudflare. In the Cloudflare dashboard go to **Networking > Tunnels**
(direct link: <https://dash.cloudflare.com/?to=/:account/tunnels>; or press Ctrl+K and type
"Tunnels"), then:

1. **Create a tunnel**, choose **Cloudflared**, name it (e.g. `english-vocab`) and **Save tunnel**.
2. On the install page, copy the **token**: the long string after `--token` in any of the install
   commands. Don't run those commands; the `cloudflared` container uses the token.
3. Continue to the routes and add one (**Routes > Add route > Published application**):

   | Field | Value |
   |---|---|
   | Subdomain | `api` |
   | Domain | your domain |
   | Service URL | `http://backend:3000` |

The tunnel shows as healthy once the stack is running on the server (step 4).

## 4. Deploy (one command)

From the repository root on your PC (Git Bash on Windows, or any macOS / Linux terminal), with the
SSH user, host and port from the Mikrus email:

```sh
deploy/deploy.sh root@<host> <ssh-port>
```

It copies `deploy/` (compose file, `.env.example` and the scripts) to `~/english-vocab` on the
server and runs `install.sh` there, which:

1. creates `.env` with generated database passwords and JWT secrets and asks you to paste the
   Cloudflare Tunnel token from step 3 (an existing `.env` is kept, so re-running is safe);
2. pulls the images and starts MySQL, the API and `cloudflared`;
3. waits until the API is healthy: on the first start it creates the database, runs the migrations
   and loads the 14,000 words (a few minutes on Mikrus);
4. adds a cron job for a nightly database backup at 03:30 (`/etc/cron.d/english-vocab`).

Optional settings (SMTP for password reset emails, the scraper key) go into `~/english-vocab/.env`
on the server; apply them with `docker compose up -d`.

Check from anywhere:

```sh
curl -s https://api.example.com/graphql -H 'content-type: application/json' -d '{"query":"{ hello }"}'
# {"data":{"hello":"Hello from GraphQL!"}}
```

Once the CI/CD secrets are set (see **CI/CD**), you don't need this command any more: every push to
`master` that touches the backend or `deploy/` runs the same `install.sh` from GitHub Actions.

<details>
<summary>Without the script</summary>

Copy `docker-compose.yml`, `.env.example`, `install.sh`, `update.sh` and `backup.sh` to
`~/english-vocab` (scp, or paste them in an editor) and run `./install.sh` there. Or do it all by
hand: `cp .env.example .env`, fill in every password, secret and `TUNNEL_TOKEN`, `docker compose up -d`,
and add the cron lines from step 5.
</details>

## 5. Backups

`install.sh` schedules `backup.sh` every night at 03:30 (`/etc/cron.d/english-vocab`, guarded by
`flock`). It writes `backups/db-….sql.gz` and keeps the newest 14. Copy backups off the server now
and then:

```sh
scp -P <ssh-port> root@<host>:~/english-vocab/backups/*.sql.gz .
```

New versions are deployed by GitHub Actions. Without CI, `AUTO_UPDATE=1 ./install.sh` adds a cron job
that runs `update.sh` every 5 minutes (pull a new image, restart the API only if it changed).

## 6. Point the app at the server (once)

In `english-vocab-app/`:

```sh
eas env:set --name EXPO_PUBLIC_API_URL --value https://api.example.com/graphql --environment preview --visibility plaintext --force
eas build -p android --profile preview
```

A new build is needed this one time: with an `https://` address the build blocks plain HTTP, which is
a native setting. Afterwards, app changes go out with `eas update` as before (see
`english-vocab-app/RELEASING.md`).

Your account on the PC's database doesn't exist on the server; register again, or move your data:

```sh
# On the PC (repository root):
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --databases english_vocab_app' | gzip > local.sql.gz
# Copy it to the server, then there:
gunzip -c local.sql.gz | docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'
docker compose restart backend
```

## Everyday commands (on the server, in `~/english-vocab`)

| What | Command |
|---|---|
| Status / memory | `docker compose ps` · `docker stats --no-stream` |
| API logs | `docker compose logs --tail 100 -f backend` |
| Update now | re-run the **Backend** workflow in GitHub > Actions, or `./update.sh` |
| Restart everything | `docker compose restart` |
| Restore a backup | `gunzip -c backups/db-….sql.gz \| docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'` |
| Database shell | `docker compose exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot english_vocab_app'` |
| Roll back the API | set `BACKEND_IMAGE=ghcr.io/atakowiec/english-vocab-backend:<commit sha>` in `.env`, `docker compose up -d backend` (empty it again to follow `latest`) |

## CI/CD (GitHub Actions)

| Workflow | Pull request | Push to `master` |
|---|---|---|
| **Backend** (`.github/workflows/backend.yml`), on changes in `english-vocab-backend/` or `deploy/` | type-check, tests | + build the image, push it to `ghcr.io`, deploy to the server (and Fluent Bit, with `GRAFANA_CLOUD_TOKEN`) |
| **App** (`.github/workflows/app.yml`), on changes in `english-vocab-app/` | type-check, tests | + `eas update` to the `preview` channel (the installed app updates itself) |

The backend **deploy** job connects to `zoe200.mikrus.xyz:10200` over SSH, copies `deploy/` to
`~/english-vocab` and runs `install.sh`: it pulls the new image, restarts the API (migrations run on
start) and fails the run if the API doesn't become healthy, with the API log in the job output. Deploys
never overlap. The server's SSH host key is pinned in the workflow.

A new APK build (needed after native changes, see `english-vocab-app/RELEASING.md`): GitHub > Actions >
**App** > Run workflow > tick **build**.

### One-time setup

1. **Deploy key on the server.** Add the public key (one line) to `/root/.ssh/authorized_keys` on the
   server. The `restrict` prefix limits it to commands and file copies:

   ```sh
   echo 'restrict ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDKxtzOqpXNZ7nF8M+8T8hub3LrFWwEnGo30JKWw1vlE github-actions-deploy english-vocab' >> /root/.ssh/authorized_keys
   ```

2. **Repository secrets**: GitHub > the repository > Settings > Secrets and variables > Actions >
   New repository secret:

   | Name | Value |
   |---|---|
   | `DEPLOY_SSH_KEY` | the private key matching the public key above (the whole file, including the `BEGIN`/`END` lines) |
   | `CLOUDFLARE_TUNNEL_TOKEN` | the tunnel token from step 3 |
   | `EXPO_TOKEN` | expo.dev > Account settings > Access tokens > Create |

3. Run **Backend** once by hand (Actions > Backend > Run workflow) for the first deploy; it takes a few
   minutes (database setup and loading the words). After that every push deploys by itself.

To use a different server, change `SSH_HOST`, `SSH_PORT` and `KNOWN_HOST` in the deploy job
(`ssh-keyscan -p <port> <host>` prints the host key line).

## Monitoring (Grafana Cloud)

Metrics and logs go to Grafana Cloud (free tier, stack `loyalshore3372`). Dashboards and alerts live
in the folder **English Vocab**: <https://loyalshore3372.grafana.net/dashboards/f/english-vocab/>

| Dashboard | What it shows |
|---|---|
| **Product** | users, active users (1/7/30 days), sign-ups, answers and accuracy per mode, lifebuoys, sessions, words by stage, reviews due, hardest words, reports |
| **API** | requests per GraphQL operation, outcomes, server-error rate, latency (p50/p95/p99), rate limiting, Node.js memory, CPU, event-loop lag, running version |
| **Infrastructure** | server CPU, memory, disk, network; memory and CPU per container, restarts; MySQL status, queries, slow queries, table sizes; last backup |
| **Logs** | all container logs, filtered by service, level and text |

How it works:

- The API serves Prometheus metrics on port 9464 inside the Docker network (never through the
  tunnel). Product statistics are small SQL counts it runs once a minute (`src/metrics/`).
- The API logs one JSON line per request (operation, outcome, duration, user id; passwords, tokens
  and codes redacted); health checks are not logged.
- The API also reports MySQL (`mysql_up` and a few `SHOW GLOBAL STATUS` values), so no separate
  exporter or database user is needed.
- **Fluent Bit** (`deploy/fluent-bit/`, a few tens of MB RAM, capped at 128 MB) scrapes the API
  metrics, reads the server's CPU, memory and network, ships the logs of every container
  (`logs.lua` names them by compose service and sets the level) and pushes it all to Grafana Cloud.
  It only runs when `GRAFANA_CLOUD_TOKEN` is set.
- Container memory/CPU/restarts and disk space come from `deploy/host-stats.sh`, which cron runs every
  minute while monitoring is on. It reads the cgroup files and `df` and writes
  `backups/metrics/host.prom` for Fluent Bit.
- Why not Grafana Alloy and cAdvisor (used at first): on the 1 GB LXC server Alloy's 460 MB binary
  kept the server paging, and cAdvisor could not name containers and, given containerd's socket,
  hung the Docker daemon.

**Alerts** (email to the Grafana account): API down (2 min), server errors over 5% (10 min), p95 latency
over 2 s (10 min), MySQL down (3 min), disk over 85%, memory over 90% (15 min), no backup in 26 h,
a container restarting more than 3 times in 30 min, more than 10 error log lines in 10 min, and
"monitoring data missing" (15 min; paused until data first arrives).

### Turn it on (once)

1. Grafana Cloud portal (grafana.com > My Account > your stack) > **Access Policies** > **Create access
   policy**: name e.g. `english-vocab-push`, realm = the stack, scopes **metrics: Write** and **logs: Write**.
   Then **Add token** and copy it.
2. GitHub > the repository > Settings > Secrets and variables > Actions > new secret
   **`GRAFANA_CLOUD_TOKEN`** with that token.
3. Re-run the **Backend** workflow (or push). `install.sh` saves the token, sets
   `COMPOSE_PROFILES=monitoring` and starts Fluent Bit. Data shows up within a few minutes.

Rotating the token: update the secret and re-run the workflow. Turning monitoring off: delete the
secret, empty `GRAFANA_CLOUD_TOKEN` in `~/english-vocab/.env` and run `./install.sh` on the server.

The dashboards are generated by `deploy/grafana/build_dashboards.py` (JSON next to it). To change one,
edit the script, run it and re-import the JSON (Dashboards > New > Import), or ask Claude through the
Grafana MCP. The push hosts and user ids of the stack are defaults in `deploy/docker-compose.yml`
(`GRAFANA_PROM_HOST`, `GRAFANA_PROM_USER`, `GRAFANA_LOKI_HOST`, `GRAFANA_LOKI_USER`).

## The image

`english-vocab-backend/Dockerfile` builds the production image: Node 22, production dependencies
only, no Chromium for the scraper, running as a non-root user. On every start
(`docker-entrypoint.sh`) it:

1. runs pending migrations (`RUN_MIGRATIONS=false` turns this off);
2. loads `seeds/words.json.gz` if the database has no words yet (`SEED_WORDS=if-empty`, the
   default; `always` upserts it on every start, `false` never);
3. starts the API on port 3000.

The image's healthcheck asks the API a tiny GraphQL query, so `docker compose ps` shows
`healthy` once it really answers.

## Running the whole backend locally in Docker

Normally you run the API with `npm run start:dev`. To run it exactly as in production instead, from
the repository root:

```sh
docker compose --profile backend up -d --build
```

This builds the image from your checkout and starts it next to the local MySQL on
`http://localhost:3000/graphql` (the same address as `start:dev`, so stop that first). It reads
`english-vocab-backend/.env`, with the database host switched to the `mysql` container. It runs
in production mode, so GraphQL introspection is off and password reset codes are not printed to the
log. Stop it with `docker compose --profile backend stop backend`.

