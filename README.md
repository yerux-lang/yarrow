# yarrow

**Documentation:** <https://yerux-lang.github.io/yarrow/>

Reactive web interfaces in [Yerux](https://github.com/yerux-lang/yerux), in the spirit of Reflex: a page is a
function from your state to a tree of components, rendered on the server. A small script in the page sends the
events and puts the answer in place; live pages are pushed over server-sent events. You write no JavaScript.

Current version: **1.11.0** ([changes](CHANGELOG.md)).

## Install

You need Yerux 3.11.0 or later:

```sh
curl -fsSL https://raw.githubusercontent.com/yerux-lang/yerux/main/install.sh | sh
```

Then depend on this repository from your `yerux.toml`:

```toml
[dependencies]
yarrow = { git = "https://github.com/yerux-lang/yarrow.git", tag = "v1.11.0" }
```

## Five minutes

State is a struct that derives `Clone`; each visitor has their own.

```yerux
import yarrow
import yarrow.ui

struct State { count: Int }
derive Clone for State

fn initial() -> State { return State { count: 0 } }

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  screen.append(ui.paragraph("Count: {state.count}"))
  screen.append(ui.button("+1", "add", ""))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    if !event.action.eq("add") { return Err("unknown action") }
    self.count = self.count + 1
    return Ok(true)
  }
}

fn main() {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Counter", home)
  match yarrow.app(move routes, initial, "a secret of at least thirty-two bytes") {
    Ok(site) => { let code = yarrow.serve(move site, 8000) }
    Err(problem) => { print(problem) }
  }
}
```

A component is any function that returns a `ui.Node`. To share something between visitors, make the page live and
say what to announce:

```
routes.live("/chat", "Chat", chat)      // fn chat(state: view State, lines: view List<String>) -> ui.Node

fn announce(view self, page: view String, event: view yarrow.Event) -> Option<String> { .. }   // in State
```

[Getting started](docs/GETTING_STARTED.md) goes on from here to a tested form; the [cookbook](docs/COOKBOOK.md) has
whole programs for the usual needs.

Measured figures are in [benchmarks](docs/BENCHMARKS.md). What may change between releases is said in [API stability](docs/STABILITY.md); coming from an older version, see
the [migration guide](docs/MIGRATION.md).

## Components with their own state

A component is a type that renders itself and handles the events of what it rendered. Keep it in your state, so
each visitor has their own; mount it under a key, and its actions cannot collide with anyone else's.

```
impl yarrow.Component for Card {
  fn render(view self) -> ui.Node { return ui.button("Details", "flip", "") }
  fn handle(mut self, event: view yarrow.Event) -> Result<Bool, String> { self.open = !self.open; return Ok(true) }
}

screen.append(yarrow.mount("api", state.card))                 // in the page
match yarrow.deliver("api", self.card, event) { Some(done) => { return done } None => {} }   // in update
```

## Reactive forms

Fields with rules, checked when the visitor leaves each one and again on submit.

```
var join = forms.form("join")
join.add(forms.text("nick", "Your name ").rule(forms.Rule.Required).rule(forms.Rule.Length(2, 20)))

screen.append(join.render("Join"))                             // labels, errors and the button
match self.join.handle(event) {                                // in update
  forms.Outcome.Valid => { self.nick = self.join.value("nick") }
  _ => {}
}
```

Fields: `forms.text`, `password`, `select`, `textarea` (10000 bytes), `checkbox` (its value is "on" or "") and
`date` (`2026-03-31`; days that do not exist are refused), `radio` (as `select`, with buttons),
`slider(name, label, least, most)` and `toggle` (a switch).
Rules: `Required`, `Length(least, most)`, `Email`, `Range(low, high)`, `SameAs(field)`. `forms.password` is never
sent back to the browser, `forms.select` accepts only its choices, `Form.refuse(name, problem)` adds your own
check, `Form.reset()` empties it. A form is a field of your state and derives `Clone`.

## Pages, shared state and live checks

A `ui.link` to another page of the application is loaded in place: the address and the back button work, and a
live page reopens its stream. Every page of a visitor shares that visitor's state.

For state shared by all visitors, put a `Shared<Locked<..>>` in the state and start the application with
`yarrow.app_from(routes, seed, secret)`: each session gets a clone of `seed`, with the same shared value in it.
Read it in the page functions; write it in `State.committed`, which runs after an accepted event and outside
yarrow's locks (writing it inside `update` does not compile). Return a line from `announce` so that live pages are
redrawn. The [kanban](examples/kanban/) does exactly this.

`form.live()` (or `node.live()` on an input) checks what is typed after a pause of 300 ms.

## Loading what a page shows

`State.load(path)` runs when a page is opened, on a copy of the visitor's state and outside yarrow's locks: read
shared storage or a file there, and answer `Ok(true)` to keep the copy.

```
fn load(mut self, page: view String) -> Result<Bool, String> {   // in `impl yarrow.State`
  self.orders = self.store.get().with(|s| s.recent())
  return Ok(true)
}
```

It does not run again for the pushes of a live page, whose display gets the announced lines.

## Your own styles

`site.use_styles("main{{max-width:60rem}} .rx-card{{border-width:2px}}")` adds your rules after the built-in ones
(a brace in a Yerux string is doubled). Give nodes classes with `node.styled(ui.props(class, style))`.

## Signing in

```
fn need_user(state: view State) -> Option<String> { .. }       // Some("/") while nobody is signed in
routes.guard("/account", need_user)                            // after routes.add("/account", ..)
```

A guarded page is neither shown, pushed nor sent events; the visitor is sent to the path the check gives. Three
optional methods of `State` do the rest:

| | |
| --- | --- |
| `prepare(page, event)` | runs before `update`, outside yarrow's locks: read shared storage, check a password |
| `redirect(page, event)` | the page to show after a committed event |
| `renew(page, event)` | true on sign-in and sign-out: the session gets a new identifier |

When `prepare` answers `Ok(true)`, `update` works on the copy it filled; if another event of the same session was
committed in between, the answer is 409. See [accounts](examples/accounts/).

## A state for each tab

By default every tab of a visitor shows and changes the same state. With `app.state_per_tab()` each tab has its
own, as `sessionStorage` gives the page its own entries (in the TOML of `App.configure`: `server.state_per_tab`).

- A tab is named by an identifier the server makes, and is only looked up together with the visitor's signed
  session cookie. The token of each event is tied to both.
- The identifier lives in `sessionStorage` between two pages: a reload keeps the state; a new or duplicated tab
  gets one of its own.
- A navigation from a visitor who already has a session gets an empty page, whose script asks again naming its tab.
  These pages need the script. A first visit, without a session, gets the whole page at once.
- One visitor keeps at most 16 tabs (`limit_tabs`, `limits.tabs`); the one idle longest makes room. Tabs expire
  like sessions, and each counts towards `limit_sessions`. To bound memory too, give `State.footprint` (about how
  many bytes a state holds) and `limit_tab_memory` (`limits.tab_memory`, 1 MiB unless said).
- A new tab starts from `init`, or from what `resume_session` brings back for the session, and after each event
  `save_session` is called with the state of the tab that sent it. That is the way to share a sign-in between
  tabs: without it, each tab signs in by itself.
- `renew` gives a new session identifier and keeps only the tab that asked: the others start again, so a sign-out
  reaches all of them.

In tests, `testing.another_tab(visitor)` is a second tab of the same browser.

## State that survives a restart

State lives in memory. Three more optional methods of `State` bind it to the session cookie in storage of your
own, and `yarrow.store.sessions` is made for that: keep it in the state, shared through `app_from`.

| | |
| --- | --- |
| `resume_session(sid)` | a valid cookie names a session not in memory: fill the new state and answer `Ok(true)` |
| `save_session(sid)` | after a committed event, with the latest state; saves run one at a time |
| `end_session(sid)` | `renew` gave the session a new identifier: delete the old one |

What is saved, and as what, is yours to choose; how long a session can be resumed is the time of your store.
[tests/resume.yx](tests/resume.yx) is a complete example.

`yarrow.sqlitestore` (experimental) is the same store in an SQLite file, through `std.sqlite`:
`sqlitestore.open(file)`, then `sqlitestore.sessions(db, ttl_seconds)` with the methods of `store.Sessions`. It also has
`db.execute`, `db.query` and `db.atomically` with bound values, and numbered migrations
(`sqlitestore.migrate(db, list)`) for tables of your own. Several processes may share the file. Only a program that
imports the module needs `libsqlite3.so.0`.

## WebSocket

`site.use_websocket()` pushes live pages over a WebSocket instead of server-sent events, to which the page falls
back when it cannot open one. Only pages of your own site, with a session, get a socket. It needs Yerux 2.1.0 or newer. Test it with `yarrow.serve_on` on port 0, `testing.fetch` and
`testing.connect`, as [examples/chat](examples/chat/) does. See [docs/WEBSOCKET.md](docs/WEBSOCKET.md).

## Parameters, overlays, themes, charts, uploads

```
routes.add_with("/files/:id", "File", file_page)      // fn file_page(state: view State, params: view yarrow.Params)
screen.append(widgets.modal("Confirm", "cancel", move content))    // its button and Escape send "cancel"
let ok = site.use_theme("auto", "#0b7285")            // "light", "dark" or "auto"
screen.append(widgets.bar_chart("Bytes", names, values))
```

For uploads, put `widgets.file_input("file")` in a `ui.form` and implement `State.upload(page, event, files)`.
Each `yarrow.Upload` has the field, the file name without folders, the content type and the bytes. Check them:
the client chooses all of them. `site.max_upload(bytes)` sets the largest event (1 MiB by default).

A computed value is just a method on your state, called while the page is drawn.

See [studio](examples/studio/).

## Keys, focus and page descriptions

`node.on_key("Enter", "go")` sends `go` as a click when that key is pressed in the element (Enter and the four
arrows; the value is the element's text), `node.on_blur(action)` does the same when the visitor leaves an input.
Keys are not sent while an input method is composing text. `routes.describe("/", "What this page is")` adds a
`meta` description to the head of the page. Every answer carries `Referrer-Policy: no-referrer`.

## Chained events, unknown paths, safe uploads

```
fn then(view self, page: view String, event: view yarrow.Event) -> Option<String> {   // in impl yarrow.State
  if event.action.eq("save") { return Some(String.from("reload")) }                      // then "reload" runs, as a click
  return None
}
routes.add_with("/docs/*path", "Docs", docs)       // the last segment takes the rest: params.get("path") is "a/b/c"
routes.missing("Not found", not_found)             // shown with status 404, without taking a session
if !file.accepts(kinds, 1000000) { return Err("not an accepted file") }   // kind(): by its bytes, not its name
let stored = file.safe_name()                       // letters, digits . - _ only, at most 64 bytes
```

`then` is asked after each committed update, at most 4 times, on the same copy of the state: if any step fails or
drops the change, the whole chain is dropped. `Upload.kind()` says "png", "jpeg", "gif", "webp", "pdf", "text" or
"unknown" from the first bytes. A `*` segment is never checked: do not turn it into a file name.
Events carry at most 128 fields and 8192 bytes of value, and a published line is cut to 4096 bytes.
`widgets.pie_chart(label, names, values)` and `area_chart(label, values)` complete the charts;
`widgets.icon(name, description)` draws one of about two hundred small icons (`widgets.icon_names()` lists them) and
`widgets.shaped_icon(path, description)` one of yours;
`widgets.theme_scope("dark", content)` shows part of a page in the other colours, for a switch that you keep in
your state.

## Widgets

`yarrow.widgets` has ready pieces: `row`, `grid(n)`, `card(title)`, `badge`, `callout(tone, text)`, `divider`,
`image(src, alt)` (call `app.allow_images()`), `code_block`, `quote`, `bullets`, `table(headers, rows)`,
`progress`, `disclosure(summary)`, `textarea`, `checkbox`, `radio_group`, `slider` and `tabs`. For layout,
`grid_auto(least)` (as many columns of at least that many rem as fit) and `spacer(rem)`; for overlays, `modal`,
`drawer` (both keep Tab inside), `menu(caption)` (closes with the next answer) and `tooltip(node, text)`.

```
screen.append(widgets.checkbox("news", "Send me news", state.news, "news"))   // value "on" or ""
screen.append(widgets.slider("volume", state.volume, 0, 10, "volume"))
```

For anything else, `ui.element(tag, text)` builds an element of a fixed list of tags; `node.set(name, value)` adds
attributes (no event handlers, `style` or unsafe addresses) and `node.on_change(action)` wires an input. Check in
`update` every value you receive. See the [gallery](examples/gallery/).

## Markdown

`widgets.markdown(text)` shows headings, paragraphs, `-` lists, fenced code, `code`, **bold**, *italic* and links
to this site or `https://`. HTML is never interpreted, so the text may be a visitor's.

## Live pages with parameters

```
routes.live_with("/rooms/:room", "Room", room)   // fn room(state: view State, params: view yarrow.Params, lines: view List<String>)
app.hub().publish("/rooms/yard", "hello")         // each path has its own lines
```

## Tables

A table the visitor sorts by pressing a header, searches and pages through. The rows come from you; what the
visitor chose is a field of the state.

```
struct State { people: tables.Table, .. }                       // tables.table(20): 20 rows a page

screen.append(state.people.render("people", headers, rows))     // in the page: List<String>, List<List<String>>
if self.people.handle("people", event) { return Ok(true) }      // in update
```

Columns of whole numbers sort as numbers, the rest as text without regard to case. The search keeps the rows with
a cell that holds the text. The whole table is built on the server at each event: for tables of many thousands of
rows, page them in your own queries. See [examples/directory](examples/directory/).

## Lists that change

Give each item a key (`row.keyed(id)`). The page script then moves, adds and removes elements instead of
replacing them: focus, selection and what is being typed stay where they are.

## Publishing from outside

`app.hub()` is a handle that a thread can keep: `hub.publish("/path", line)` redraws the live page at that path in
every browser. See [examples/panel](examples/panel/).

## Jobs that go on after the answer

Name a job in `State.task` after an event. A worker then calls `State.work` with a copy of the latest state, outside
every lock, so it may take long; what it reports goes to `State.progress`, which changes the state under the lock,
and a live page is pushed again. It goes on until `work` answers None.

```
fn task(view self, page: view String, event: view yarrow.Event) -> Option<String> {
  if event.action.eq("import") { return Some(String.from("import")) }
  return None
}

fn work(view self, page: view String, job: view String, step: Int) -> Option<yarrow.Event> {
  if step >= 100 { return None }
  return Some(yarrow.report("imported", load_row(step)))
}

fn progress(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
  self.rows.push(event.value.clone())
  return Ok(true)
}
```

Here `load_row` stands for your own slow work. Show the page with `.live` so the browser sees each step. No browser
can call `progress`. A job runs once per session at a time, at most 256 jobs wait, and each takes at most 10000
steps (`limit_task_steps`). It ends when its session does (signing out included) or when the page's guard would
turn the visitor away; it does not keep an idle session alive. `serve` runs 2 workers (`use_task_workers`); in a
test, `testing.run_tasks(client)` runs the waiting jobs.

## Routes of your own and middleware

```
let added = site.api("GET", "/api/items/:id", item)?   // fn item(req: view server.Request, found: view yarrow.Params) -> server.Response
site.before(gate)                                      // fn gate(req: view server.Request) -> Option<server.Response>
site.after(stamp)                                      // fn stamp(req: view server.Request, answer: mut server.Response)
```

API routes have no session and no event token. A request other than GET or HEAD that a browser sends from another
site is refused; authorize everything else yourself (`server.bearer_token`), do not trust a cookie alone, and
escape what you put in a page. `before` sees every request, live connections included, and may answer in its place;
`after` sees every answer that is not a stream or a socket. A refused event stream carries only the status and body.

## Running: start, stop, panics and the schema

```
site.on_start(warm)                    // fn warm(state: view State, hub: yarrow.Hub), before connections are taken
site.on_stop(flush)                    // the same, after `serve` was asked to stop and answered what it had
site.on_panic(report)                  // fn report(state: view State, what: view String)
let todo = models.pending(db, list)?   // the statements a database lacks, for a migration of your own
```

A panic ends only the request it happened in. Without `on_panic` its connection closes with no answer; with it, a
panic in an event answers 500 and is reported, at the cost of a thread per event. Panics in views, `load` and jobs
are not reported through it. The compiler in use still ends the whole process when the panic is inside your own
`let x = match ..` or `let x = if ..`: return from each arm instead.

## Query strings, the browser and files

`State.query(page, query)` gets `?page=2&q=lem` before `load`, also with nothing in it, so that the state can go back
to its first page. Anyone can write an address: check what it says.

After an event, `State.effects` may return `yarrow.Effect.Focus(name)`, `ScrollTo(name)`, `Copy(text)`,
`Download(path, name)`, `Title(text)`, or `Visit(url)` and `Open(url)` (this tab or a new one, `http(s)` only). The
path of a download is one of this site, as an `App.api` route. Browsers allow `Copy` shortly after a click or a key,
and may refuse otherwise, as they may refuse to open a tab.

On a node: `confirm("Delete?")` asks before sending, `once()` ignores a second click while the first is on its way
and `debounce(800)` sets the pause of a field checked while typed. None of them replaces a check on the server.

`app.assets("/assets", "assets")` serves that folder (not names starting with a dot, nor anything outside it) and lets
pages show its images and fonts; `app.favicon("/assets/icon.png")` and `app.language("es")` set the head of the pages.
`export` copies the folder.

`State.visited(page, request)` gets the request that opens a page (headers, cookies, `server.remote_addr`). While a
page cannot reach the server it says so in a banner, whose words are `app.connection_message("Sin conexión")`.
`app.every(60000, job)` runs `job(state, hub)` each minute while the site is served: with `app_from` the state is the
seed, with what it shares, and the `Hub` publishes to live pages. `widgets.spinner`, `widgets.avatar` and `widgets.skeleton` show that something is under way or whose it is.

## What the browser keeps

`State.cookie_vars` gives cookies to write and `restore_cookies` receives them back; `local_vars` and
`restore_local` do the same with `localStorage`. Both are taken in only by a new session: while it lasts, the state
is the truth. Names are letters, digits and `_`, 16 of each kind, values up to 2048 bytes once percent-encoded, and
an empty value removes the entry. The visitor can read and change them: check what comes back.

`session_vars` does the same with `sessionStorage`, which the browser forgets when the tab is closed; `restore_local`
receives both, so they take different names. The state on the server is one for all the tabs of a session unless
you ask for [a state for each tab](#a-state-for-each-tab).

## Sheets, shared values, steps and plugins

```
var sheet = widgets.sheet("items", headers)          // the first column of each row is its key
let typed = sheet.column(1, widgets.Cell.Integer)     // Text, Integer, Number, Toggle, Choice(list), Fixed
sheet.select(self.picked)                             // a box on each row and one for all
sheet.window(self.first, total, 400)                  // draw only the rows in sight; give `draw` those from `first`
screen.append(sheet.draw(rows))
// in update: widgets.sheet_event("items", event.action, event.value) is Edit, Pick, PickAll or Scroll
```

Check what arrives with `widgets.accepts(cell, value)` and that the key exists and may be changed.

A handler that wants to show what it has and go on returns `yarrow.Effect.Run("next")` from `effects`: the page
shows the answer and sends that action. Each step is an event of its own, and a page sends at most 100 in a row.

`common.common(value)` (`import yarrow.common`) is one value for all visitors: keep a clone in the state, started
with `app_from`, `read` it in views, `write` it in `committed` or in jobs, and `app.follow(total)` so that every live
page is drawn again when it is written.

A plugin implements `yarrow.Plugin`: a `name`, and `install`, which fills a `yarrow.Extension` with tags, styles,
scripts, folders, routes and checks of requests. `app.plug(it)` adds all of it or nothing.

`db makemigrations` also renames what says its earlier name (`models.text("label").was("title")`, or
`thing.was("old_table")`) and converts columns whose type changed, row by row; a value that does not fit stops the
whole migration with nothing changed. A `unique` column that changes type makes its table anew, without the indexes
you added by hand.

## Panel, settings, time and shared sessions

```
// in the state: panel: admin.Panel, made with admin.panel(db, models)
screen.append(yarrow.mount("admin", state.panel))           // on a page you guard
match yarrow.deliver("admin", self.panel, event) {          // in update
  Some(done) => { return done }
  None => {}
}
```

- `app.configure("yarrow.toml")` reads `[server]` (`host`, `port`, `secure_cookies`, `websocket`), `[limits]`
  (`sessions`, `streams`, `upload`, `live_ms`, `task_workers`, `task_steps`) and `[page]` (`language`, `favicon`,
  `theme`, `accent`, `images`, `media`).
- `app.sitemap("https://shop.example")` lists the pages with a plain path and no guard in `/sitemap.xml`.
- `zones.load("America/Bogota")?.format(seconds, "HH:mm")` gives the time of a place from the zone files of the
  system; `widgets.relative_time_in(then, now, "es")` says "hace 3 minutos".
- `redisstore.sessions("127.0.0.1", 6379, password, ttl)` has the `save`, `load`, `touch` and `delete` of
  `store.Sessions`: call them from `resume_session`, `save_session` and `end_session`.
- `card.on_click("open", id)` makes any element send an event, `stop_propagation` keeps a part of it quiet, and
  `field.on_any_key("key")` sends each key pressed.

## Static copy and command line

`yarrow.export(app, directory)` writes each page with a plain path, no guard and no live updates as `index.html`
under its path (and the missing page as `404.html`), without script and with forms that send nowhere: use it for pages that
are only read.
`yarrow.command(app, arguments)` starts a project (`new DIRECTORY [counter|form|database]`), serves (`serve PORT [ADDRESS]`), develops (`dev PORT [ADDRESS]`) or exports
(`export DIRECTORY`) or writes the files of a deployment (`deploy DIRECTORY DOMAIN [PORT]`, see Deploying).

## The command line and reloading

End `main` with the command line of the site (`std.env`):

```
var words = env.args()
let program = words.remove(0)          // the arguments without the name of the program
match yarrow.app(move routes, initial, secret) {
  Ok(site) => { env.exit(yarrow.command(move site, words)) }
  Err(problem) => { print(problem) }
}
```

```sh
yerux run -- dev 8000             # in the directory of yerux.toml
./my-site serve 8000              # the built program; 127.0.0.1
./my-site serve 8000 0.0.0.0      # every address, as a container needs; put a proxy with TLS in front
```

`dev` builds the project with `yerux` (or the program named in `YERUX`) and serves it. When something under `src`,
`yerux.toml` or `yerux.lock` changes, it builds again, restarts the server and the open pages reload. A change that
does not build is reported and the last build goes on serving. The state in memory starts again with each restart,
unless `resume_session` brings it back. Stopping `dev` stops its server. It runs on Linux, and the sources of
path dependencies are not watched.

## Deploying

A built site writes what a Linux server with systemd needs to run it:

```sh
yerux build --release src/main.yx -o my-site
./my-site deploy out example.org 8000     # out/: the program, my-site.service, Caddyfile, nginx.conf, install.sh, push.sh
./out/push.sh admin@example.org           # copies it there over ssh and runs install.sh with sudo
```

`install.sh` puts the program in `/opt/my-site`, runs it as a system service with a user of its own, on
127.0.0.1 only, and checks `GET /_yarrow/health`; if the new version does not answer, the program and the unit
before come back.
The first time, it makes `/etc/my-site/env` with `YARROW_SESSION_KEY` (read it with `env.get` and pass it to
`yarrow.app`) and `YARROW_SECURE_COOKIES=1`, which `yarrow.command` applies. What the site writes by relative
paths stays in `/var/lib/my-site`. You bring the proxy with TLS (`Caddyfile`, or `nginx.conf` and certbot) and the
DNS name. An update restarts the server: state in memory starts again, unless `resume_session` brings it back. The
program is copied as it is, so build it for the server's processor; one that uses `yarrow.sqlitestore` needs
`libsqlite3.so.0` there.

## Examples

| Directory | What it shows |
| --- | --- |
| [examples/hola](examples/hola/) | one page, one button |
| [examples/accounts](examples/accounts/) | sign up, sign in and out, a guarded page |
| [examples/gallery](examples/gallery/) | every widget, tabs and server-side checks |
| [examples/kanban](examples/kanban/) | shared live board, two pages, form checked while typing |
| [examples/studio](examples/studio/) | path parameters, modal, charts, theme, file upload |
| [examples/tareas](examples/tareas/) | reusable components, forms, two routes |
| [examples/sala](examples/sala/) | counter, to-dos, validation, live chat, environment configuration |
| [examples/panel](examples/panel/) | live dashboard: producer thread, stateful cards, keyed lists |
| [examples/chat](examples/chat/) | chat pushed over a WebSocket, with reactive forms |
| [examples/helpdesk](examples/helpdesk/) | a whole application: sign-in, tickets table, Markdown, live replies, dialog |
| [examples/directory](examples/directory/) | sortable, searchable, paged table; text area, date and checkbox fields |

## Reference

| | |
| --- | --- |
| `yarrow.pages<S>()` | the routes of an application |
| `.add(path, title, display)` | a page: `display(view S) -> ui.Node` |
| `.live(path, title, display)` | a pushed page: `display(view S, view List<String>) -> ui.Node` (the last 100 announced lines) |
| `yarrow.app(pages, initial, secret)` | the application, a `server.Handler`; the secret has 32 bytes or more |
| `App.limit_streams(n)` | open event streams allowed (32); each holds a worker |
| `App.live_for(ms)` | how long a stream lasts before the browser reconnects (60000); 0 sends once |
| `yarrow.serve(app, port)` | listens on 127.0.0.1 until stopped; `serve_at(app, host, port)` on another address |
| `State.update(page, event)` | `Ok(true)` keeps the change, `Ok(false)` drops it, `Err` answers 422 |
| `State.then(page, event)` | optional: the action to run next on the same copy (at most 4 in a chain) |
| `Pages.missing(title, display)` | the page for unknown paths, status 404 |
| `State.load(path)` | optional: fill the state when a page is opened |
| `State.task work progress`, `yarrow.report` | optional: jobs that report while they work |
| `State.cookie_vars restore_cookies local_vars restore_local` | optional: what the browser keeps |
| `App.api(method, path, handler)` | a route of your own |
| `App.before(guard)`, `App.after(finish)` | middleware |
| `App.use_task_workers(n)`, `App.limit_task_steps(n)` | limits of jobs (2, 10000) |
| `yarrow.run_tasks(app)`, `yarrow.export(app, dir)`, `yarrow.deploy.write(..)`, `yarrow.command(app, args)` | jobs without `serve`, static copy, command line |
| `State.announce(page, event)` | optional: a line for everyone on a live page |
| `App.use_styles(css)` | your style rules, after the built-in ones |
| `App.hub()`, `Hub.publish(path, line)` | announce from outside an event, from any thread |
| `yarrow.Component`, `mount(key, c)`, `deliver(key, c, event)` | parts with their own state |
| `yarrow.tables` | `table(size)`, `Table.render(key, headers, rows)`, `Table.handle(key, event)` |
| `yarrow.forms` | `form text password select textarea checkbox date radio slider toggle`, `Field.rule`, `Form.add handle render value error refuse reset` |
| `Event` | `kind` ("click", "change", "submit"), `action`, `value`, `fields`, `field(name)` |
| `yarrow.ui` | `stack div heading paragraph text button input password select field form items item label link`, `props`, `scoped`, `Node.append`, `Node.keyed`, `Node.styled`, `render` |
| `yarrow.store` | `open`, `Db.execute query atomically advance_clock`, `bag`, `Bag.set get remove encode`, `sessions(db, ttl)`, `Sessions.save load touch delete sweep count` |
| `yarrow.models` | `model`, `integer real text blob`, `Column.required unique default`, `Model.insert get all find update delete count`, `Row`, `migration`, `create_table`, `add_column`, `migrate`, `current_version` |
| `yarrow.testing` | `browser`, `open`, `send`, `post`, `listen`, `follow`, `header`, `fetch`, `connect`, `run_tasks`, `kept`, `cookies`, with `server.test_client(app)` |

Everything shown is HTML-escaped. Each event carries a token tied to the session (and to the tab, under `state_per_tab`), the session cookie is signed and
`HttpOnly`, and the page runs only its own script (a nonce in `Content-Security-Policy`). Authorize actions in
`update`: any client can send any action name.

## Coverage against Reflex

Inventory: the `reflex` package, its component packages, docs and examples.

| Area | Covered | Pending or not possible yet |
| --- | --- | --- |
| State | per-visitor state, per-tab state, component state, validated updates, shared live feed, state shared by all visitors, event chaining (`then`), cookies and `localStorage` | cached vars, substates, mixins |
| Events | click, change, submit, debounced input, Enter and arrow keys, blur, announce, publish from a thread, after-commit hook, on load, background jobs with updates step by step | updates from inside `update` itself |
| Pages | several routes, path parameters and wildcards (live pages too), a 404 page, titles, descriptions, live pages, navigation without reload, redirects from events, guarded pages | query strings |
| Layout and text | stack, row, grid, responsive grid, card, headings, quote, code, lists, divider, spacer | breakpoints |
| Forms | text, password, select, checkbox, switch, date, radio, slider, textarea, validation rules, uploads checked by their bytes | upload progress |
| Data | table (sorting, search, paging), badge, callout, progress, bar, line, area and pie charts, icons, keyed lists, markdown | editable data grid |
| Overlay | disclosure, tabs, modal, drawer, menu, tooltip, toast, focus trapping | popover anchored to any element |
| Styling | classes and inline style per node, built-in sheet, light/dark/auto themes with an accent, a theme per region, your own style rules | style sheets served as files, Tailwind |
| Backend | session cookie, event tokens, CSP, sign-in with session renewal and password hashing, session store in a `std.sql` table with expiry and sweep, declarative models with CRUD, versioned migrations, transactions (`yarrow.store`, `yarrow.models`), state bound to the cookie session through `resume_session`, `save_session` and `end_session`, routes of your own, middleware | relations and querysets, roles, OAuth |
| Tooling | in-process test browser, script tests, static copy, `serve`, `dev` (rebuild, restart and browser reload) and `export` command line, project scaffolding (`yerux new NAME --yarrow`), `deploy` to a server of your own (systemd, proxy files, rollback) | hot reload that keeps the state, hosting, wrapping JavaScript libraries |
| Examples | hola, tareas, sala, panel, chat, gallery, kanban, studio, accounts, directory, helpdesk, libreta (models, migrations and sessions on a database) | |

## Limits

`yarrow.store` and `yarrow.models` rest on `std.sql`, which is Experimental: its file is not SQLite's and one process holds it open. SQL text is made only of names the program fixes; every value is a bound parameter. State and announcements live in memory, one process, with at most 1024 sessions (`limit_sessions`): a new visitor
then takes the place of the one idle longest, preferring sessions that never sent an event. Live pages have exact paths (no parameters). A pushed page replaces its
whole region, which the script merges into the one shown. Each open live page holds a thread. There is no TLS:
serve behind a proxy that has it. Live pages can be pushed over a WebSocket ([docs/WEBSOCKET.md](docs/WEBSOCKET.md)).

## Working on it

`bash check.sh` runs every test. The page script is `src/client.js`; after editing it run
`python3 tools/gen_client.py`.

## License

MIT or Apache-2.0, at your choice.

See the [security policy](SECURITY.md) for deployment assumptions and private reporting.
