#!/usr/bin/env bash
# `dev` end to end: it builds a project and serves it, restarts it after a change, keeps the last build serving when
# a change does not build, and takes the server with it when it is stopped. Needs curl.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
port="${YARROW_DEV_PORT:-$((20000 + RANDOM % 20000))}"
watcher=""
cleanup() {
  if [[ -n $watcher ]]; then kill "$watcher" 2>/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
fail() { echo "dev: $1"; cat "$work/log"; exit 1; }
# waits for the command to succeed, up to a few minutes: each change is a build
until_ok() {
  for _ in $(seq 1 900); do
    if "$@"; then return 0; fi
    sleep 0.2
  done
  return 1
}
page() { curl --silent --max-time 2 "http://127.0.0.1:$port/"; }
shows() { page | grep -q "$1"; }
silent() { ! curl --silent --max-time 2 "http://127.0.0.1:$port/" >/dev/null; }
build() { curl --silent --max-time 2 "http://127.0.0.1:$port/_yarrow/dev"; }
logged() { grep -q "$1" "$work/log"; }

mkdir -p "$work/app/src"
printf '[package]\nname = "watched"\nversion = "0.1.0"\n\n[dependencies]\nyarrow = { path = "%s" }\n' "$root" > "$work/app/yerux.toml"
cat > "$work/app/src/main.yx" <<'APP'
import yarrow
import yarrow.ui
import std.env

struct State {}
derive Clone for State

fn initial() -> State { return State {} }

fn home(state: view State) -> ui.Node { return ui.paragraph("first text") }

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> { return Ok(false) }
}

fn main() {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Watched", home)
  var words = env.args()
  let program = words.remove(0)
  match yarrow.app(move routes, initial, "a secret of at least thirty-two bytes") {
    Ok(site) => { env.exit(yarrow.command(move site, words)) }
    Err(problem) => { print(problem) }
  }
}
APP
cd "$work/app"
yerux lock >/dev/null
yerux build -o "$work/first" >/dev/null
"$work/first" dev "$port" >"$work/log" 2>&1 &
watcher=$!

until_ok shows "first text" || fail "the project is not served"
first="$(build)"
[[ -n $first ]] || fail "no build is named"
page | grep -q "data-rx-dev=\"$first\"" || fail "the page does not watch its build"

sed -i 's/first text/second text/' src/main.yx
until_ok shows "second text" || fail "a change is not served"
second="$(build)"
[[ $second != "$first" ]] || fail "the new build has the old name, so no browser would reload"

sed -i 's/ui.paragraph("second text")/ui.nothing("third text")/' src/main.yx
until_ok logged "the last build is still serving" || fail "a failed build is not reported"
shows "second text" || fail "a failed build stopped the server"
[[ $(build) == "$second" ]] || fail "a failed build restarted the server"

sed -i 's/ui.nothing("third text")/ui.paragraph("third text")/' src/main.yx
until_ok shows "third text" || fail "the mended source is not served"

kill "$watcher"
wait "$watcher" 2>/dev/null || true
watcher=""
until_ok silent || fail "the server outlived dev"

# without `dev` the page asks for nothing and there is no such route
"$work/first" serve "$port" >"$work/log" 2>&1 &
watcher=$!
until_ok shows "first text" || fail "serve does not serve"
if page | grep -q 'data-rx-dev="'; then fail "serve marks the page as watched"; fi
[[ $(curl --silent --output /dev/null --write-out '%{http_code}' "http://127.0.0.1:$port/_yarrow/dev") == 404 ]] ||
  fail "serve answers the route of dev"
echo "dev: built, restarted on change, kept the last good build and stopped with its server"
