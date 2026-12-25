#!/bin/bash
# Publish the website and offline download to Cloudflare Pages.
set -euo pipefail
cd "$(dirname "$0")/.."
fnm exec --using 24 pnpm build --site
set -a
. ~/.cloudflare/deltoral.env
set +a
WRANGLER_SEND_METRICS=false fnm exec --using 24 pnpm exec wrangler pages deploy dist \
  --project-name setlight --branch main "$@"
