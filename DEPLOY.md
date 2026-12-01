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

## 4. Start it (once)

On the server:

```sh
mkdir -p ~/english-vocab && cd ~/english-vocab
# Copy these files from the repository's deploy/ folder (scp, or paste them with an editor):
#   docker-compose.yml  .env.example  update.sh  backup.sh
cp .env.example .env
nano .env        # fill in the passwords, the two JWT secrets and TUNNEL_TOKEN
chmod 600 .env && chmod +x update.sh backup.sh

docker compose up -d
docker compose logs -f backend   # wait for "Nest application successfully started", then Ctrl+C

# Load the 14,000 words (once; safe to repeat):
docker compose exec backend node dist/src/seeds/seed-words.js
```

Check from anywhere:

```sh
curl -s https://api.example.com/graphql -H 'content-type: application/json' -d '{"query":"{ hello }"}'
# {"data":{"hello":"Hello from GraphQL!"}}
```

## 5. Automatic updates and backups (once)

`crontab -e` and add:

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
| Roll back the API | set `image: ghcr.io/atakowiec/english-vocab-backend:<commit sha>` in `docker-compose.yml`, `docker compose up -d backend` |
