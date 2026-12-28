#!/usr/bin/env bash
# What one process saved through `sqlitestore` is read by another, after the first is killed in the middle of a
# transaction.
set -euo pipefail
cd "$(dirname "$0")/restart"
work="$(mktemp -d)"
writer=""
cleanup() {
  if [[ -n $writer ]]; then kill -9 "$writer" 2>/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
yerux lock >/dev/null
yerux build src/main.yx -o "$work/restart"
"$work/restart" write "$work/state.db" >"$work/writer.out" &
writer=$!
for _ in $(seq 1 100); do
  if grep -q ready "$work/writer.out"; then break; fi
  sleep 0.1
done
grep -q ready "$work/writer.out"
kill -9 "$writer"
wait "$writer" 2>/dev/null || true
writer=""
[[ $("$work/restart" read "$work/state.db") == "found true" ]]
echo "restart: what was committed survived a killed process"
