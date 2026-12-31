# Cookbook

Each recipe is a whole program with its test: copy it into `src/main.yx` of the project made in
[getting started](GETTING_STARTED.md) and run `yerux test src`. `check.sh` runs them all.

- [A page per thing: path parameters](#a-page-per-thing-path-parameters)
- [A component of your own](#a-component-of-your-own)
- [What visitors share, pushed live](#what-visitors-share-pushed-live)
- [Signing in and a guarded page](#signing-in-and-a-guarded-page)
- [Uploading a file](#uploading-a-file)
- [A table to sort and search](#a-table-to-sort-and-search)
- [Loading when a page opens, with your own styles](#loading-when-a-page-opens-with-your-own-styles)
- [Rooms: live pages with parameters and Markdown](#rooms-live-pages-with-parameters-and-markdown)

For WebSocket instead of server-sent events, see [WEBSOCKET.md](WEBSOCKET.md).

## A page per thing: path parameters

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { unused: Int }
derive Clone for State

fn initial() -> State { return State { unused: 0 } }

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  screen.append(ui.link("Item seven", "/items/7"))     // loaded in place, the back button works
  return move screen
}

fn item(state: view State, params: view yarrow.Params) -> ui.Node {
  return ui.heading("Item {params.get("id")}")
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> { return Err("nothing here") }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let first = routes.add("/", "Items", home)
  let second = routes.add_with("/items/:id", "Item", item)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "the path chooses the page" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let shown1 = testing.open(client, visitor, "/items/7")
  assert(shown1.body.find("Item 7") >= 0)
  assert(testing.open(client, visitor, "/items").status == 404)
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## A component of your own

It draws itself and handles the events of what it drew. `mount` and `deliver` keep two of them apart by key.

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct Switch { on: Bool }
derive Clone for Switch

impl yarrow.Component for Switch {
  fn render(view self) -> ui.Node { return ui.button(if self.on { "on" } else { "off" }, "flip", "") }
  fn handle(mut self, event: view yarrow.Event) -> Result<Bool, String> {
    self.on = !self.on
    return Ok(true)
  }
}

struct State { light: Switch, fan: Switch }
derive Clone for State

fn initial() -> State { return State { light: Switch { on: false }, fan: Switch { on: false } } }

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  screen.append(yarrow.mount("light", state.light))
  screen.append(yarrow.mount("fan", state.fan))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    match yarrow.deliver("light", self.light, event) { Some(done) => { return done } None => {} }
    match yarrow.deliver("fan", self.fan, event) { Some(done) => { return done } None => {} }
    return Err("unknown action")
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Switches", home)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "one switch flips alone" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  let after = testing.send(client, visitor, "/", "click", "light/flip", "")
  assert(after.body.find(">on</button>") >= 0)
  assert(after.body.find(">off</button>") >= 0)
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## What visitors share, pushed live

Shared data is a `Shared<Locked<..>>` in the state, given to every session by `app_from`. Read it while drawing,
write it in `committed` (never in `update`), and return a line from `announce` so that open pages are redrawn.

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { total: Shared<Locked<Int>> }
derive Clone for State

fn home(state: view State, lines: view List<String>) -> ui.Node {
  let total = state.total.get().with(|n| n)
  var screen = ui.stack()
  screen.append(ui.paragraph("Votes: {total}"))
  screen.append(ui.button("Vote", "vote", ""))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    if !event.action.eq("vote") { return Err("unknown action") }
    return Ok(true)
  }
  fn committed(view self, page: view String, event: view yarrow.Event) {
    self.total.get().with(|n| { n = n + 1 })
  }
  fn announce(view self, page: view String, event: view yarrow.Event) -> Option<String> {
    return Some(String.from("voted"))
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.live("/", "Votes", home)
  let seed = State { total: Shared.new(Locked.new(0)) }
  return yarrow.app_from(move routes, move seed, "a demo secret of at least thirty-two bytes").unwrap()
}

test "everyone sees the same count" {
  let client = server.test_client(application())
  var ada = testing.browser()
  var bob = testing.browser()
  let first = testing.open(client, ada, "/")
  let second = testing.open(client, bob, "/")
  let voted = testing.send(client, ada, "/", "click", "vote", "")
  assert(voted.status == 200)
  let shown2 = testing.open(client, bob, "/")
  assert(shown2.body.find("Votes: 1") >= 0)
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## Signing in and a guarded page

This one trusts the name typed, to show the moving parts. Check a password in `prepare` with
`crypto.verify_password`, as [examples/accounts](../examples/accounts/) does.

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { user: String }
derive Clone for State

fn initial() -> State { return State { user: String.new() } }

fn welcome(state: view State) -> ui.Node { return ui.button("Enter as Ana", "enter", "") }

fn private(state: view State) -> ui.Node { return ui.paragraph("Signed in as {state.user}") }

fn need_user(state: view State) -> Option<String> {
  if state.user.is_empty() { return Some(String.from("/")) }
  return None
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    if !event.action.eq("enter") { return Err("unknown action") }
    self.user = String.from("ana")
    return Ok(true)
  }
  fn redirect(view self, page: view String, event: view yarrow.Event) -> Option<String> {
    return Some(String.from("/account"))
  }
  // a new session identifier on sign-in: one planted before is worth nothing
  fn renew(view self, page: view String, event: view yarrow.Event) -> Bool { return event.action.eq("enter") }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let first = routes.add("/", "Welcome", welcome)
  let second = routes.add("/account", "Account", private)
  let guarded = routes.guard("/account", need_user)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "the account page needs a sign-in" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  assert(testing.open(client, visitor, "/account").status == 303)
  let page = testing.open(client, visitor, "/")
  let entered = testing.send(client, visitor, "/", "click", "enter", "")
  assert(testing.follow(visitor, entered).eq("/account"))
  let shown3 = testing.open(client, visitor, "/account")
  assert(shown3.body.find("Signed in as ana") >= 0)
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## Uploading a file

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import yarrow.widgets
import std.http.server
import std.text

struct State { note: String }
derive Clone for State

fn initial() -> State { return State { note: String.from("Nothing yet.") } }

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  var form = ui.form("send")
  form.append(widgets.file_input("file"))
  form.append(ui.button("Send", "send", ""))
  screen.append(move form)
  screen.append(ui.paragraph(state.note))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> { return Err("choose a file") }
  fn upload(mut self, page: view String, event: view yarrow.Event, files: view List<yarrow.Upload>) -> Result<Bool, String> {
    if files.len() != 1 { return Err("one file") }
    // the client chooses the name, the type and the bytes: check what matters to you
    self.note = String.from("{files.at(0).name}: {files.at(0).data.len()} bytes")
    return Ok(true)
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Upload", home)
  var site = yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
  site.max_upload(65536)
  return move site
}

test "the file is received" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  let sent = testing.upload(client, visitor, "/", "send", "file", "a.txt", "hello")
  assert(sent.body.find("a.txt: 5 bytes") >= 0)
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## A table to sort and search

```yerux
import yarrow
import yarrow.tables
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { listing: tables.Table }
derive Clone for State

fn initial() -> State { return State { listing: tables.table(10) } }

fn row(city: view String, people: view String) -> List<String> {
  var out = List<String>.new()
  out.push(city.clone())
  out.push(people.clone())
  return move out
}

fn home(state: view State) -> ui.Node {
  var headers = List<String>.new()
  headers.push(String.from("City"))
  headers.push(String.from("People"))
  var rows = List<List<String>>.new()
  rows.push(row("Quito", "2000000"))
  rows.push(row("Lima", "10000000"))
  var screen = ui.stack()
  screen.append(state.listing.render("cities", headers, rows))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    if self.listing.handle("cities", event) { return Ok(true) }
    return Err("unknown action")
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Cities", home)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "numbers sort as numbers" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  // the second column, ascending
  let sorted = testing.send(client, visitor, "/", "click", "cities/sort", "__rx_value=1")
  assert(text.find(sorted.body, "Quito") < text.find(sorted.body, "Lima"))
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## Loading when a page opens, with your own styles

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { stock: Shared<Locked<Int>>, shown: Int }
derive Clone for State

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  screen.append(ui.paragraph("In stock: {state.shown}"))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> { return Err("nothing here") }
  fn load(mut self, page: view String) -> Result<Bool, String> {
    self.shown = self.stock.get().with(|n| n)
    return Ok(true)
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Stock", home)
  let seed = State { stock: Shared.new(Locked.new(12)), shown: 0 }
  var site = yarrow.app_from(move routes, move seed, "a demo secret of at least thirty-two bytes").unwrap()
  let styled = site.use_styles("main p{{font-size:2rem}}")
  return move site
}

test "the page shows what was loaded" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  assert(text.contains(page.body, "In stock: 12"))
  assert(text.contains(page.body, "main p{{font-size:2rem}}"))
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## Rooms: live pages with parameters and Markdown

```yerux
import yarrow
import yarrow.forms
import yarrow.testing
import yarrow.ui
import yarrow.widgets
import std.http.server
import std.text

struct State { post: forms.Form }
derive Clone for State

fn initial() -> State {
  var post = forms.form("post")
  post.add(forms.textarea("words", "Say (Markdown) ").rule(forms.Rule.Required))
  return State { post: move post }
}

fn room(state: view State, params: view yarrow.Params, lines: view List<String>) -> ui.Node {
  var screen = ui.stack()
  screen.append(ui.heading("Room {params.get("name")}"))
  for i in 0..lines.len() { screen.append(widgets.markdown(lines.at(i))) }
  screen.append(state.post.render("Post"))
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    match self.post.handle(event) {
      forms.Outcome.Ignored => { return Err("unknown action") }
      _ => { return Ok(true) }
    }
  }
  fn announce(view self, page: view String, event: view yarrow.Event) -> Option<String> {
    let words = self.post.value("words")
    if event.kind.eq("submit") && !words.is_empty() { return Some(move words) }
    return None
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.live_with("/rooms/:name", "Room", room)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "each room has its own messages" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/rooms/yard")
  let sent = testing.send(client, visitor, "/rooms/yard", "submit", "post", "words=**hi**")
  assert(text.contains(sent.body, "<strong>hi</strong>"))
  let other = testing.open(client, visitor, "/rooms/attic")
  assert(!text.contains(other.body, "<strong>hi</strong>"))
}

fn main() { let _ = yarrow.serve(application(), 8000) }
```

## Keeping data: sessions and models on a database

`yarrow.store` and `yarrow.models` use `std.sql` (Experimental: its file is not SQLite's). A session store keeps named
text per session id with an expiry; a model names a table once and gives create, read, update and delete. Schema
changes are numbered migrations that run once each. Values always travel as parameters; only names that the program
fixes are written into SQL, and a name that is not a lower case identifier is refused.

```yerux
import yarrow.store
import yarrow.models
import std.fs

fn recipes() -> models.Model {
  var m = models.model("recipes")
  m.add(models.text("title").required())
  m.add(models.integer("minutes"))
  return move m
}

fn same(a: String, b: view String) -> Bool { return a.eq(b) }

test "a draft expires and a recipe is stored" {
  let path = "/var/tmp/yarrow_cookbook.db"
  let _ = fs.remove_file(path)
  let db = store.open(path).unwrap()
  var steps = List<models.Migration>.new()
  steps.push(models.create_table(1, recipes()))
  assert(models.migrate(db, steps).unwrap() == 1)
  let m = recipes()
  var row = m.row()
  row.set_text("title", "Soup")
  row.set_int("minutes", 30)
  let id = m.insert(db, row).unwrap()
  assert(same(m.get(db, id).unwrap().unwrap().text("title"), "Soup"))

  let sessions = store.sessions(db, 60).unwrap()
  var draft = store.bag()
  draft.set("title", "Sou")
  assert(sessions.save("visitor-1", draft).unwrap())
  assert(sessions.load("visitor-1").unwrap().is_some())
  db.advance_clock(61)
  assert(sessions.load("visitor-1").unwrap().is_none())
}

fn main() {}
```

Keep the session id of a visitor secret and unguessable (`std.crypto.random_hex`): whoever holds it can read the
session. Call `Sessions.sweep` now and then to delete the expired ones. Do database work in `State.prepare` or
`load`, which run outside the session lock, never in `update`.

## Events of the browser, the head of a page and your own script

A node asks for more than clicks: `hotkey("Ctrl+k", "search")` is a shortcut of the page, `on_mount` and
`on_unmount` say when an element comes and goes, `every(2000, "refresh")` asks again while the tab is visible,
`pointer()` adds where the click was, `loading()` disables a button while its event is on the way. The effects of
`State.effects` show a toast or an alert, write a field, or hand a value to your script.

`App.meta`, `meta_property`, `link_tag` and `stylesheet` fill the head of every page and `State.title` names the tab.
`App.script("/assets/app.js")` loads a script of yours; it hears `Effect.Call` as the window event `yarrow:call`.
`App.on_browser_error` receives what fails in a visitor's browser.

## Database commands

Call `models.command(db, list, "migrations", rest)` when the first argument of your program is `db`, `rest` being
what follows. `db init` writes `migrations/0001_initial.sql` from your models, `db migrate` runs what did not run,
`db makemigrations add_age` writes the next file with the tables and columns the database lacks, and `db status`
says where it is. Read a written migration before running it: a renamed column looks like a new one.
