#!/usr/bin/env bash
# `deploy` end to end: what it writes, and its installer under another root with a systemctl of its own, including
# going back to the version before when the new one does not answer. Needs curl.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
port="${YARROW_DEPLOY_PORT:-$((20000 + RANDOM % 20000))}"
export YARROW_TEST_WORK="$work" DESTDIR="$work/server"
stop() {
  if [[ -f $work/pid ]]; then kill "$(cat "$work/pid")" 2>/dev/null || true; rm -f "$work/pid"; sleep 0.2; fi
}
trap 'stop; rm -rf -- "$work"' EXIT
fail() { echo "deploy: $1"; cat "$work/log" 2>/dev/null || true; exit 1; }

mkdir -p "$work/app/src" "$work/bin"
printf '[package]\nname = "shop"\nversion = "0.1.0"\n\n[dependencies]\nyarrow = { path = "%s" }\n' "$root" > "$work/app/yerux.toml"
cat > "$work/app/src/main.yx" <<'APP'
import yarrow
import yarrow.ui
import std.env

struct State {}
derive Clone for State

fn initial() -> State { return State {} }

fn home(state: view State) -> ui.Node { return ui.paragraph("open") }

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> { return Ok(false) }
}

fn main() {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Shop", home)
  var words = env.args()
  let program = words.remove(0)
  let secret = env.get_or("YARROW_SESSION_KEY", "a secret of at least thirty-two bytes")
  match yarrow.app(move routes, initial, secret) {
    Ok(site) => { env.exit(yarrow.command(move site, words)) }
    Err(problem) => { print(problem) }
  }
}
APP
# the service is the installed program with the environment file, as the unit says
cat > "$work/bin/systemctl" <<'FAKE'
#!/usr/bin/env bash
work="$YARROW_TEST_WORK"
# like systemd, it refuses a sixth start until `reset-failed` forgets the ones before
if [[ $1 == reset-failed ]]; then rm -f "$work/starts"; fi
[[ $1 == restart ]] || exit 0
echo >> "$work/starts"
if [[ -f $work/pid ]]; then kill "$(cat "$work/pid")" 2>/dev/null; rm -f "$work/pid"; sleep 0.2; fi
if (( $(wc -l < "$work/starts") > 5 )); then exit 1; fi
exec_line="$(sed -n 's/^ExecStart=//p' "$DESTDIR/etc/systemd/system/$2.service")"
(
  set -a
  . "$DESTDIR/etc/$2/env"
  set +a
  # shellcheck disable=SC2086
  exec $DESTDIR$exec_line >>"$work/log" 2>&1
) &
echo $! > "$work/pid"
FAKE
chmod +x "$work/bin/systemctl"
export PATH="$work/bin:$PATH"

(cd "$work/app" && yerux lock >/dev/null && yerux build src/main.yx -o "$work/shop" >/dev/null)
"$work/shop" deploy "$work/out" shop.example.org "$port" >/dev/null || fail "deploy fails"
for file in shop shop.service Caddyfile nginx.conf install.sh push.sh; do
  [[ -s $work/out/$file ]] || fail "$file is missing"
done
bash -n "$work/out/install.sh"
bash -n "$work/out/push.sh"
grep -q "reverse_proxy 127.0.0.1:$port" "$work/out/Caddyfile" || fail "the proxy is not told the port"
grep -q 'client_max_body_size 1048576;' "$work/out/nginx.conf" || fail "the proxy is not told the body limit"
if "$work/shop" deploy "$work/out" shop.example.org >/dev/null; then fail "a directory with files is overwritten"; fi
if "$work/shop" deploy "$work/bad" 'x.org; rm' >/dev/null; then fail "a domain with spaces is taken"; fi

(umask 077 && bash "$work/out/install.sh" >/dev/null) || fail "the install fails"
[[ $(stat -c %a "$DESTDIR/opt/shop") == 755 ]] || fail "the service cannot reach its program under umask 077"
[[ $(curl --silent --max-time 2 "http://127.0.0.1:$port/_yarrow/health") == ok ]] || fail "no health answer"
curl --silent --max-time 2 --dump-header - --output /dev/null "http://127.0.0.1:$port/" | grep -q '__Host-yarrow_sid=.*Secure' ||
  fail "the session cookie of a deployed site is not Secure"
[[ $(stat -c %a "$DESTDIR/etc/shop/env") == 600 ]] || fail "others can read the secret"
key="$(cat "$DESTDIR/etc/shop/env")"

for round in 1 2 3 4 5 6 7; do
  bash "$work/out/install.sh" >/dev/null 2>&1 || fail "update $round in a row is refused"
done

# a version that does not start: the one before comes back, with the same secret
printf '#!/bin/sh\nexit 1\n' > "$work/out/shop"
# it also asks for another port: the unit before has to come back with the program
cp "$work/out/shop.service" "$work/unit"
sed -i "s/ serve $port\$/ serve $((port + 1))/" "$work/out/shop.service"
sed -i "s/^port=$port\$/port=$((port + 1))/" "$work/out/install.sh"
if bash "$work/out/install.sh" >"$work/said" 2>&1; then fail "a broken version is taken as installed"; fi
grep -q "the version before is back, on 127.0.0.1:$port" "$work/said" || { cat "$work/said"; fail "the way back is not said"; }
cmp -s "$DESTDIR/etc/systemd/system/shop.service" "$work/unit" || fail "the unit left is not the one before"
[[ $(curl --silent --max-time 5 --retry 20 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$port/_yarrow/health") == ok ]] ||
  fail "the version before did not come back"
cmp -s "$DESTDIR/opt/shop/shop" "$work/shop" || fail "the program left is not the one before"
[[ $(cat "$DESTDIR/etc/shop/env") == "$key" ]] || fail "an update changed the secret"
echo "deploy: wrote the files, installed, and went back from a version that did not answer"
