#!/usr/bin/env bash
# The session store against a real server, started here on a free-looking port; skipped when none is installed.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
server="$(command -v redis-server || command -v valkey-server || true)"
[[ -n "$server" ]] || { echo "no redis-server or valkey-server: session store test skipped"; exit 0; }
work="$(mktemp -d)"
port=$((20000 + RANDOM % 20000))
"$server" --port "$port" --bind 127.0.0.1 --requirepass secret-for-test --save '' --dir "$work" > "$work/log" &
running=$!
trap 'kill "$running" 2>/dev/null || true; rm -rf "$work"' EXIT
mkdir "$work/src"
cp "$root"/src/*.yx "$work/src/"
cp "$root/tools/redis_test.yx" "$work/src/main.yx"
cp "$root/yerux.toml" "$work/"
(cd "$work" && yerux build src/main.yx -o check)
for _ in $(seq 50); do grep -q "Ready to accept" "$work/log" && break; sleep 0.1; done
timeout 60 "$work/check" "$port"
