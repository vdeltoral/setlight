#!/bin/bash
# Build and deploy the website to the Worker "setlight".
set -euo pipefail
cd "$(dirname "$0")/.."
node build.mjs
set -a
. ~/.cloudflare/deltoral.env
set +a
CLOUDFLARE_API_TOKEN=$CLOUDFLARE_WORKERS_TOKEN WRANGLER_SEND_METRICS=false \
  node_modules/.bin/wrangler deploy "$@"
