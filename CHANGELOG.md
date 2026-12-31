# Changelog

## Unreleased

## 1.11.0

- `App.state_per_tab`: a state for each browser tab, with `limit_tabs`, `limit_tab_memory` and `State.footprint`
  (`server.state_per_tab`, `limits.tabs`, `limits.tab_memory` for `App.configure`). The default stays one state
  for each visitor.
- `testing.another_tab` and the field `tab` of `testing.Browser`.
- A hundred more icons of our own (`widgets.icon_names`).

## 1.10.0

- `widgets.sheet`: typed cells, picked rows and only the rows in sight drawn. `ui.element` takes `select` and
  `option`.
- More icons (`widgets.icon_names`) and `widgets.shaped_icon`.
- `Effect.Run` sends an event after the answer is shown. An exhaustive `match` on `Effect` needs the new arm.
- New module `yarrow.common`: a value for all visitors; `App.follow` draws live pages again when it is written.
- Plugins: the trait `yarrow.Plugin`, `App.plug` and `App.plugins`.
- Migrations rename tables and columns (`was`) and convert columns between whole numbers, reals and text, also
  `unique` ones.

## 1.9.0

- Fixed: the program `new` writes passed its own name to `yarrow.command`, so `serve`, `dev` and the other commands
  only printed the usage.
- `new DIRECTORY form` and `new DIRECTORY database`, besides the counter.
- New module `yarrow.admin`: a panel to list, create, change and delete the rows of your models.
- New module `yarrow.redisstore`: sessions in a Redis or Valkey server.
- New module `yarrow.zones`: the time of a place by its name; `widgets.relative_time_in` in six languages.
- `charts.bars` and `charts.areas`, with axes and a legend.
- `Node.on_click` on any element, `stop_propagation` and `on_any_key`.
- `State.session_vars`: entries of `sessionStorage`.
- `App.configure` reads settings from a TOML file; `App.sitemap` serves and exports `/sitemap.xml`.
- `db makemigrations` writes the change of a whole number column into a real one, and with `--drops` removes the
  columns the models no longer have (`models.dropped`).

## 1.8.0

- Browser events: `Node.hotkey`, `on_mount`, `on_unmount`, `every`, `on_paste`, `throttle`, `prevent_default`,
  `pointer`, `loading`, `context_area`, `color_toggle`, `drop_area`. Uploads show their progress and can be given up.
- Effects: `Toast`, `Alert`, `SetValue`, `Call`. An exhaustive `match` on `Effect` needs the four new arms.
- `State.title`; `App.meta`, `meta_property`, `link_tag`, `stylesheet`, `script`, `allow_media`, `on_browser_error`.
- Widgets for layout (container, section, columns by width, scroll area, aspect ratio), choices (segmented control,
  cards, drop zone), popover, hover card, context menu, accordion, data list, data editor, video, audio, colour
  switch and dates.
- New modules: `yarrow.charts` (series, composed, scatter, radar, radial bars, funnel, treemap), `yarrow.highlight`,
  `yarrow.i18n`.
- `models.from_folder`, `make_migration` and `command` (`db init | makemigrations | migrate | status`).
- `yarrow.command` takes `new DIRECTORY`, and `serve` alone listens on `YARROW_PORT`/`PORT` (and `YARROW_HOST`) when a port is set there.

## 1.7.0

- Fixed: a panic in `update` (or `upload`, `then`, `renew`, `announce`, `progress`, `restore_local`) left the session
  table locked for good, and every later request failed. These now run outside every lock.
- Fixed: a panic in a view, a state constructor or a job could end the whole process, through a compiler defect with
  panics inside `let x = match ..` and `let x = if ..`.
- Fixed: after a panic in `save_session`, `resume_session` or `end_session` the next save waited for ever.
- Fixed: a panic while drawing a live page kept one of the streams of `limit_streams` for good.
- While an event runs, another event of the same session answers 409 without running anything, and page loads and
  jobs do not write the session under it: `update` is not run for an answer that is then thrown away.
- After these, a panic ends only the request it happened in: its connection closes without an answer.
- `App.on_panic` answers 500 to an event that panics and reports what it said.
- `App.on_start` and `App.on_stop` run around `serve`.
- `models.pending` gives the statements that bring a database up to the models.

## 1.6.0

- Pages show a banner while they cannot reach the server; `App.connection_message`.
- `State.visited` receives the request that opens a page: headers, cookies, address.
- `Effect.Visit` and `Effect.Open` take the browser to an `http(s)` address, in the tab or a new one.
- `App.every` runs a job at intervals while the site is served; `run_timers` for tests.
- `widgets.spinner`, `widgets.avatar` and `widgets.skeleton`.
- `export` copies the folders of `App.assets`.
- Fixed: the favicon link was also added after a `<title>` further down the page.
- `State.query` receives the query string of a page before `load`; going back between two queries of one path now
  loads it again.
- `State.effects` asks the browser to move the focus, scroll, copy a text, download a file or change the title.
- `Node.confirm`, `Node.once` and `Node.debounce`.
- `App.assets` serves a folder of images, fonts and files; `App.favicon` and `App.language`.

## 1.5.0

- The `install.sh` of `deploy` no longer leaves the site down after several installs in a row (systemd refused the
  sixth start within ten seconds, and the way back with it), makes `/opt/NAME` readable by the service whatever the
  umask, puts the unit before back together with the program, and says when the version before does not answer either.

## 1.4.0

- `yarrow.command` has `deploy DIRECTORY DOMAIN [PORT]`: the program, a systemd unit, the configuration of Caddy
  and nginx, an installer that goes back to the version before when the new one does not answer, and `push.sh` to
  take it to a server over ssh. Linux with systemd.
- `GET /_yarrow/health` answers `ok`, before any guard.
- `serve` of `yarrow.command` requires secure cookies when `YARROW_SECURE_COOKIES=1`.
- `yarrow.command` has `dev PORT [ADDRESS]`: it serves the project of the current directory, builds it again and
  restarts it when `src`, `yerux.toml` or `yerux.lock` change, and open pages reload. A change that does not build
  leaves the last build serving. Linux only.
- `serve PORT [ADDRESS]` and `yarrow.serve_at(app, host, port)` listen on another address, as "0.0.0.0" in a
  container.

## 1.3.0

Needs Yerux 3.11.0 or newer.

- `sqlitestore` (new, experimental): sessions that survive a restart, and numbered migrations for your own tables,
  in an SQLite file through `std.sqlite`. Only programs that import it need `libsqlite3.so.0`.
- `store`, `models` and the rest do not change.

## 1.2.0

- Jobs that go on after the answer: `State.task` names one, `State.work` does a step of it outside every lock and
  `State.progress` takes in what it reported; live pages are pushed after each step. `App.use_task_workers`,
  `App.limit_task_steps`, `yarrow.run_tasks` and `testing.run_tasks`.
- Routes of your own: `App.api(method, path, handler)`.
- Middleware: `App.before` and `App.after`.
- What the browser keeps: cookies (`State.cookie_vars`, `restore_cookies`) and `localStorage`
  (`State.local_vars`, `restore_local`); `testing.kept` and `testing.cookies`.
- `yarrow.export` writes a static copy of the pages that need no server, and `yarrow.command` gives a site the
  `serve PORT` and `export DIRECTORY` command line.
- Tests for `widgets.toast`. No change of behavior.

### Check when updating

- An event of kind `restore` is new: it goes to `State.restore_local`, never to `update`.
- A `testing.Browser` has a third field, `jar`: make one with `testing.browser()`.

## 1.1.0

State that survives a restart, models on `std.sql`, more widgets and events. Needs Yerux 3.5.0 or newer.

- `State.resume_session`, `save_session` and `end_session`: the state bound to the session cookie in storage of your
  own (`yarrow.store.sessions`), so that it survives a restart. Optional; without them nothing changes.
- `yarrow.store`: a database file shared by threads, `Bag` values and `Sessions` (save, load, touch, delete, sweep) in a table with expiry.
- `yarrow.models`: declarative models with CRUD and versioned migrations on `std.sql`; example `libreta`.
- `State.then`: event chaining on the same copy of the state, at most 4 steps, all or nothing.
- `*name` as the last segment of a page path takes the rest of the path; `Pages.missing`: a 404 page that takes no session.
- `Upload.kind`, `accepts` and `safe_name`: judge a file by its bytes and store it under a safe name.
- `widgets.pie_chart`, `area_chart`, `icon` and `theme_scope`.
- Limits: 128 fields and 8192 bytes of value per event; published lines are cut to 4096 bytes.
- `Node.on_key` (Enter and arrows) and `Node.on_blur`; the script ignores keys while text is composed.
- `Pages.describe`: a `meta` description per page.
- `widgets.grid_auto`, `spacer`, `drawer`, `menu` and `tooltip`; Tab stays inside a modal or drawer.
- `Referrer-Policy: no-referrer` and `Cross-Origin-Opener-Policy: same-origin` on every answer.
- Fix: an `input` wrote its extra attributes twice; a disclosure the visitor opened closed on the next update.
- Documentation website built from `docs/`.

### Check when updating

- Every answer now carries `Referrer-Policy: no-referrer` and `Cross-Origin-Opener-Policy: same-origin`.

### Experimental and limits

- Experimental underneath: `yarrow.store` and `yarrow.models` (`std.sql`): one process holds the file, and the models have no relations.
- State and announcements live in memory, in one process; sessions are bounded (1024 unless changed).
- No TLS: put a proxy in front. No project command line or hot reload.

## 1.0.0

- Validate UTF-8 in multipart event fields and match the multipart media type exactly.
- Add seeded properties for event actions and the keyed DOM diff.

- `forms.radio`, `forms.slider` and `forms.toggle`.
- `Pages.live_with`: live pages with parameters, each path with its own lines.
- `widgets.markdown`: a safe subset of Markdown.
- API stability policy ([docs/STABILITY.md](docs/STABILITY.md)), with the surface in `docs/API.txt` checked by
  `check.sh`, and a [migration guide](docs/MIGRATION.md).
- Example `helpdesk`: a whole application. Published benchmarks ([docs/BENCHMARKS.md](docs/BENCHMARKS.md)).

## 0.9.1

- Rotate the session ID in the same critical section that commits an identity-changing event. Return
  HTTP 409 when an event or page load changed the state after a request checked its page guard.
- Add `App.require_secure_cookies` for TLS deployments.
- Check page guards before WebSocket upgrades and reject repeated Origin headers.
- Reject component attributes containing unchecked URL lists or external form associations.

## 0.9.0

- `State.load(path)`: fill the state when a page is opened.
- `App.use_styles(css)`: your own style rules.

## 0.8.0

- `yarrow.tables`: a table the visitor sorts by its headers, searches and pages through.
- `yarrow.forms`: `textarea`, `checkbox` and `date` fields, with their checks.
- Example `directory`.

## 0.7.0

Needs Yerux 2.1.0 or newer (`std.websocket`).

- `App.use_websocket()`: live pages pushed over a WebSocket, with server-sent events as the fallback.
- `yarrow.serve_on` serves on a listener the caller opened; `testing.fetch` and `testing.connect`.
- The `chat` example uses it.
- Docs: [getting started](docs/GETTING_STARTED.md) and a [cookbook](docs/COOKBOOK.md), built and tested by
  `check.sh`.
- Fixed: once 1024 sessions existed (a crawler is enough), every new visitor got 503 for 30 minutes. The one idle
  longest now makes room, preferring sessions without events. `App.limit_sessions` sets the number.

## 0.6.0

- Guarded pages: `Pages.guard(path, check)`.
- `State.redirect` moves the visitor after an event; `State.renew` gives the session a new identifier on sign-in
  and sign-out.
- `State.prepare` runs outside yarrow's locks, for lookups in shared storage.
- `testing.follow`. New example `accounts`.

## 0.5.0

- Route parameters: `Pages.add_with("/items/:id", ..)` and `yarrow.params`. `update` now receives the path the
  visitor is on.
- Overlays: `widgets.modal`, `widgets.toast`, `Node.on_escape`.
- Themes: `App.use_theme("light" | "dark" | "auto", "#rrggbb")`.
- Charts in SVG: `widgets.bar_chart`, `widgets.line_chart`.
- File upload: `widgets.file_input`, `State.upload`, `App.max_upload`, `testing.upload`.
- New example `studio` with tests.

## 0.4.0

- Links between pages load in place (history, back button, live streams reopened).
- Live validation: `Form.live()` and `Node.live()` check what is being typed.
- Shared state between visitors: `yarrow.app_from(routes, seed, secret)` and `State.committed`.
- New example `kanban` (shared live board, two pages) with tests.

## 0.3.0

- `ui.element(tag, text)` with `Node.set` and `Node.on_change`, limited to safe tags, attributes and addresses.
- New module `yarrow.widgets`: row, grid, card, badge, callout, divider, image, code block, quote, bullets,
  table, progress, disclosure, textarea, checkbox, radio group, slider, tabs.
- The page script handles checkboxes, radios and textareas.
- `App.allow_images()`.
- New example `gallery` with tests; README coverage table against Reflex.

## 0.2.0

- Components with their own state: `Component`, `mount`, `deliver`, `ui.scoped`.
- Reactive forms with rules: `yarrow.forms`; `ui.password` and `ui.select`.
- Keyed lists: `Node.keyed`. The page script now merges an update into the page instead of replacing it, so
  focus and typed text survive.
- `App.hub()` publishes to live pages from any thread.
- Examples `panel` (live dashboard) and `chat`; design notes for WebSocket.

## 0.1.0

- Live pages pushed over server-sent events, `State.announce`, `ui.field`, `yarrow.testing`.
- Examples `hola`, `tareas` and `sala`.
