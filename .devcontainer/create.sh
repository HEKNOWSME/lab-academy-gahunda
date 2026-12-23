#!/usr/bin/env bash
# Runs once, when the container is made.
set -euo pipefail

export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable
pnpm install --frozen-lockfile
[ -f apps/api/.env ] || cp apps/api/.env.example apps/api/.env
[ -f apps/web/.env.local ] || cp apps/web/.env.example apps/web/.env.local
until (exec 3<>/dev/tcp/127.0.0.1/5441) 2>/dev/null; do sleep 1; done
pnpm db:migrate
pnpm db:seed
pnpm lab 0
# Chrome is for the end-to-end tests of lab 24. It does not exist for Linux on ARM; everything else works without it.
pnpm --filter @gahunda/web exec playwright install --with-deps chrome || echo "No Chrome here: run pnpm e2e on your own computer."
