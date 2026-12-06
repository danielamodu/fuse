#!/usr/bin/env bash
set -euo pipefail

# Idempotent Ubuntu 24.04 EC2 bootstrap script for Fuse single-host Node + Postgres + Caddy
if ! command -v docker >/dev/null 2>&1; then
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl gnupg git
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

if [ ! -d "$HOME/fuse" ]; then
  git clone https://github.com/danielamodu/fuse.git "$HOME/fuse"
fi

cd "$HOME/fuse"
git pull origin main

if [ ! -f .env ]; then
  echo "ERROR: Create $HOME/fuse/.env with Concordium Testnet & FUSE_MASTER_KEY secrets before starting."
  exit 1
fi

docker compose up -d --build
echo "Fuse stack running. Verify health via: curl -fsS http://127.0.0.1/api/health"
