#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
origin="$1"
for attempt in {1..50}; do
  if curl --fail --silent "$origin/archistudio/template.svg" >/dev/null; then break; fi
  sleep 2
done
node "$root/scripts/smoke.mjs" "$origin" "$root/examples/order.xml"
node "$root/scripts/workbench-smoke.mjs" "$origin" "$root/examples/order.xml"
node "$root/scripts/vault-smoke.mjs" "$origin"
