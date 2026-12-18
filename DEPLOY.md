# Deploying the backend (Mikrus + Cloudflare Tunnel)

The backend runs on a small VPS (Mikrus 2.1: 1 GB RAM, 10 GB disk) as three containers: MySQL,
the API and `cloudflared`. Cloudflare Tunnel serves it over HTTPS on your domain without opening any
port, which also sidesteps Mikrus' shared IPv4. Measured memory: MySQL ~130 MB, API ~115 MB,
cloudflared ~30 MB.

```
phone ──HTTPS──► Cloudflare (api.example.com) ◄──tunnel── cloudflared ─► backend:3000 ─► mysql
```

New versions go live by themselves: a push to `master` runs the tests and builds the image in
GitHub Actions (`.github/workflows/backend.yml`), and the server pulls it every 5 minutes.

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

In the Cloudflare dashboard: **Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared**,
name it (e.g. `english-vocab`) and copy the **token** from the install command (the long string after
`--token`; you don't need to run that command).

Then **Public hostnames > Add a public hostname**:

| Field | Value |
|---|---|
| Subdomain | `api` |
| Domain | your domain |
| Service | `HTTP` · `backend:3000` |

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
4. adds two cron jobs: an update check every 5 minutes and a database backup at 03:30.

Optional settings (SMTP for password reset emails, the scraper key) go into `~/english-vocab/.env`
on the server; apply them with `docker compose up -d`.

Check from anywhere:

```sh
curl -s https://api.example.com/graphql -H 'content-type: application/json' -d '{"query":"{ hello }"}'
# {"data":{"hello":"Hello from GraphQL!"}}
```

Run `deploy/deploy.sh` again whenever something in `deploy/` changes. New backend versions don't need
it: they arrive by themselves (step 5).

<details>
<summary>Without the script</summary>

Copy `docker-compose.yml`, `.env.example`, `install.sh`, `update.sh` and `backup.sh` to
`~/english-vocab` (scp, or paste them in an editor) and run `./install.sh` there. Or do it all by
hand: `cp .env.example .env`, fill in every password, secret and `TUNNEL_TOKEN`, `docker compose up -d`,
and add the cron lines from step 5.
</details>

## 5. Automatic updates and backups

`install.sh` sets these up; for reference, the cron lines (`crontab -l`) are:

```
*/5 * * * * ~/english-vocab/update.sh >> ~/english-vocab/update.log 2>&1
30 3 * * *  ~/english-vocab/backup.sh >> ~/english-vocab/backup.log 2>&1
```

`update.sh` pulls a new image and restarts only the API, and only when the image changed;
migrations run when it starts. `backup.sh` writes `backups/db-….sql.gz` and keeps the newest 14.
Copy backups off the server now and then:

```sh
scp -P <ssh-port> root@<host>:~/english-vocab/backups/*.sql.gz .
```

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
| Update now | `./update.sh` |
| Restart everything | `docker compose restart` |
| Restore a backup | `gunzip -c backups/db-….sql.gz \| docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'` |
| Database shell | `docker compose exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot english_vocab_app'` |
| Roll back the API | set `BACKEND_IMAGE=ghcr.io/atakowiec/english-vocab-backend:<commit sha>` in `.env`, `docker compose up -d backend` (empty it again to follow `latest`) |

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

