#!/usr/bin/env bash
set -euo pipefail

# Idempotent update for the single-host EC2 deployment: pull main, rebuild the
# workspace packages the console needs, restart, and prove the app is healthy.
cd "$(dirname "$0")/.."

git pull --ff-only origin main

# tsup's DTS worker exceeds the default heap on the 1 GB instance; the ESM build
# itself is small. 2 GB lets it finish on swap.
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2048}"

pnpm --filter fuse-agent build
pnpm --filter @fuse/console build

sudo systemctl restart fuse.service

for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "Fuse updated to $(git rev-parse --short HEAD) and healthy."
    exit 0
  fi
  sleep 1
done

echo "Fuse restarted but /api/health did not answer within 20s." >&2
exit 1
