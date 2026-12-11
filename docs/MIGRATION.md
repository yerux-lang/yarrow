# Migrating to 1.0

From 0.9.1 there is nothing to change. From an earlier 0.x, no public function, method or type has been removed or
had its signature changed since 0.1.0; what follows is behaviour that changed on the way.

## Before anything

Use Yerux 2.1.2 or newer. Older releases have problems a server notices: with 2.1.0 a handler that panics can end
the process and idle connections can hold every worker; 2.1.1 gives about a third of the throughput under load.

## Changes of behaviour

| Since | What changed | What to do |
|---|---|---|
| 0.2 | the page script merges an update into the page instead of replacing it | key the items of lists that move: `node.keyed(id)` |
| 0.4 | links between pages of the application load in place | nothing |
| 0.7 | when all sessions are taken, a new visitor replaces the one idle longest instead of getting 503 | `App.limit_sessions` sets how many |
| 0.9.1 | a page load or event that changed the state after a request checked its guard answers 409 | reload and try again; change who the visitor is in an event with `renew`, not in `load` |
| 0.9.1 | the page guard also runs before a WebSocket upgrade, and repeated `Origin` headers are refused | nothing |
| 0.9.1 | components refuse the attributes `srcset`, `ping`, `form`, `background` and `attributionsrc` | do without them in components |

## New names that could clash

- `ui.Kind` gained `Password`, `Select`, `Option` and `Element`: code that matches on every variant of it needs a
  `_` arm.
- `yarrow.State` gained methods with defaults: `upload`, `committed`, `prepare`, `redirect`, `renew` and `load`.
  A method of your own with one of those names in `impl yarrow.State` is now the hook.

## Worth adopting

- `App.require_secure_cookies()` behind a TLS proxy.
- `State.load` to read shared data when a page opens, instead of keeping a stale copy.
- `forms` for what you checked by hand: `textarea`, `checkbox`, `date`, `radio`, `slider`, `toggle`.
- `tables.table` instead of a hand-made table with sorting.
- `App.use_websocket()`.
