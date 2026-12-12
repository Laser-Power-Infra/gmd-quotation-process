#!/bin/sh
# Usage: product-cost-sync.sh  -- POSTs to $GMD_APP_SERVER/api/scheduler/product-cost
# Nightly product cost DRY RUN: CONSOLIDATED_VALVES + Tina's rate list -> old cost -> new cost with flags,
# stored as a ProductCostRun, then applied automatically when settings AUTO_APPLY = 1 (default); result mailed.
#
# Env (set in the ofelia container, not committed):
#   GMD_APP_SERVER      base URL of this app, e.g. http://gmd-quotation-process:4570
#   GMD_SYNC_API_KEY    must match GMD_SYNC_API_KEY on the app
set -eu
: "${GMD_APP_SERVER:?GMD_APP_SERVER is not set in the ofelia container}"
: "${GMD_SYNC_API_KEY:?GMD_SYNC_API_KEY is not set in the ofelia container}"
url="${GMD_APP_SERVER}/api/scheduler/product-cost"

probe=$(wget -qO- -T 30 --header "x-api-key: ${GMD_SYNC_API_KEY}" "${url}" || true)
case "$probe" in
  *'"auth":"ok"'*) : ;;
  *) echo "ERROR: credential probe failed for $url"; echo "$probe"; exit 1 ;;
esac

body=$(wget -qO- -T 600 --header 'Content-Type: application/json' --header "x-api-key: ${GMD_SYNC_API_KEY}" --post-data '{}' "$url")
echo "$body"
if echo "$body" | grep -q '"success": *false'; then echo "ERROR: product cost dry run reported success=false"; exit 1; fi
echo "OK: product cost dry run completed"
