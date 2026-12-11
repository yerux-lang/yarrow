#!/usr/bin/env bash
# Test the library, the browser script and the examples without starting listeners.
set -euo pipefail
cd "$(dirname "$0")"
yerux test src tests
bash tools/check_docs.sh
python3 -I tools/gen_client.py --check
if command -v node >/dev/null; then node tests/morph.test.js; else echo "node not found: browser script tests skipped"; fi
for manifest in examples/*/yerux.toml; do
  (
    cd "${manifest%/yerux.toml}"
    yerux test src tests
    yerux build src/main.yx -o "$(mktemp -d)/example"
  )
done
