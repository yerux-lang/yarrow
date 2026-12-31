#!/usr/bin/env bash
# Test the library, the browser script and the examples without starting listeners.
set -euo pipefail
cd "$(dirname "$0")"
# what one process saved in SQLite is read by another (needs libsqlite3.so.0)
bash tools/restart_test.sh
# `dev` builds, restarts and stops a real server (needs curl)
bash tools/dev_test.sh
# `deploy` writes its files, installs under another root and goes back from a broken version (needs curl)
bash tools/deploy_test.sh
# the public API is what docs/API.txt says (regenerate with `bash tools/api.sh > docs/API.txt`)
diff -u docs/API.txt <(bash tools/api.sh)
yerux test src tests
# the session store against a real server (skipped without redis-server or valkey-server)
bash tools/redis_test.sh
bash tools/check_docs.sh
python3 -I tools/gen_client.py --check
if command -v node >/dev/null; then node tests/morph.test.js; node tests/page.test.js; else echo "node not found: browser script tests skipped"; fi
for manifest in examples/*/yerux.toml; do
  (
    cd "${manifest%/yerux.toml}"
    yerux test src tests
    yerux build src/main.yx -o "$(mktemp -d)/example"
  )
done
(cd bench && yerux build src/main.yx -o "$(mktemp -d)/bench")
