#!/usr/bin/env bash
# The session store against a real server, started here on a free-looking port; skipped when none is installed.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
server="$(command -v redis-server || command -v valkey-server || true)"
[[ -n "$server" ]] || { echo "no redis-server or valkey-server: session store test skipped"; exit 0; }
work="$(mktemp -d)"
running=""
trap '[[ -z "$running" ]] || kill "$running" 2>/dev/null || true; rm -rf "$work"' EXIT
# a port taken by something else ends the server at once: try another one
for _ in 1 2 3 4 5; do
  port=$((20000 + RANDOM % 12000))
  "$server" --port "$port" --bind 127.0.0.1 --requirepass secret-for-test --save '' --dir "$work" > "$work/log" &
  running=$!
  for _ in $(seq 100); do
    grep -q "Ready to accept" "$work/log" && break
    kill -0 "$running" 2>/dev/null || break
    sleep 0.1
  done
  grep -q "Ready to accept" "$work/log" && break
  kill "$running" 2>/dev/null || true
  running=""
done
[[ -n "$running" ]] || { cat "$work/log"; echo "the session store server did not start"; exit 1; }
mkdir "$work/src"
cp "$root"/src/*.yx "$work/src/"
cp "$root/tools/redis_test.yx" "$work/src/main.yx"
cp "$root/yerux.toml" "$work/"
(cd "$work" && yerux build src/main.yx -o check)
timeout 60 "$work/check" "$port" || { cat "$work/log"; exit 1; }
