#!/bin/sh
# Deploys (or updates) the server setup from your PC in one step:
# copies this folder's files to ~/english-vocab on the server, then runs install.sh there.
# The server's .env is never overwritten.
#
#   deploy/deploy.sh root@your-server.mikr.us 10123     (user@host and the SSH port)
#
# Works in Git Bash on Windows, and on macOS / Linux. You'll be asked for the SSH password (or
# set up a key with ssh-copy-id). New app versions don't need this: the server updates itself.
set -eu

[ $# -ge 1 ] || { echo "Usage: $0 user@host [ssh-port]" >&2; exit 1; }
target=$1
port=${2:-22}
dir=english-vocab

cd "$(dirname "$0")"
echo "→ Copying the deploy files to $target:~/$dir"
ssh -p "$port" "$target" "mkdir -p ~/$dir/fluent-bit"
scp -P "$port" docker-compose.yml .env.example install.sh update.sh backup.sh host-stats.sh "$target:$dir/"
scp -P "$port" fluent-bit/fluent-bit.yaml fluent-bit/logs.lua "$target:$dir/fluent-bit/"

echo "→ Running install.sh on the server"
ssh -t -p "$port" "$target" "cd ~/$dir && chmod +x install.sh update.sh backup.sh host-stats.sh && ./install.sh"
