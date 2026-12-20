# Getting started

From nothing to a tested page with a button and a form. You need Linux and Yerux 3.1.1 or newer. No C compiler is needed. No JavaScript.

## 1. Install Yerux and Yarrow

```sh
curl -fsSL https://raw.githubusercontent.com/yerux-lang/yerux/main/install.sh | sh
git clone https://github.com/yerux-lang/yarrow
mkdir -p tasks/src
```

Put this in `tasks/yerux.toml`, next to the clone:

```toml
[package]
name = "tasks"
version = "0.1.0"

[dependencies]
yarrow = { path = "../yarrow" }
```

## 2. A page with a button

The state is a struct each visitor has a copy of. A page is a function from the state to components, and
`update` handles what the visitor does. Put this in `tasks/src/main.yx`:

```yerux
import yarrow
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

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

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Counter", home)
  // the secret signs the session cookie: use your own, and keep it out of the source
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "the button counts" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  assert(page.body.find("Count: 0") >= 0)
  let after = testing.send(client, visitor, "/", "click", "add", "")
  assert(after.body.find("Count: 1") >= 0)
}

fn main() {
  let _ = yarrow.serve(application(), 8000)
}
```

```sh
cd tasks
yerux lock                  # once, and after changing dependencies
yerux test src              # a test browser, without a port
yerux run src/main.yx       # then open http://127.0.0.1:8000
```

## 3. A form with rules

A form is a field of the state. `handle` says what an event meant for it; `render` draws labels, errors and the
button. Text is always escaped: what a visitor types cannot become markup.

```yerux
import yarrow
import yarrow.forms
import yarrow.testing
import yarrow.ui
import std.http.server
import std.text

struct State { add: forms.Form, tasks: List<String> }
derive Clone for State

fn initial() -> State {
  var add = forms.form("add")
  add.add(forms.text("title", "New task ").rule(forms.Rule.Required).rule(forms.Rule.Length(3, 60)))
  return State { add: move add, tasks: List<String>.new() }
}

fn home(state: view State) -> ui.Node {
  var screen = ui.stack()
  screen.append(ui.heading("Tasks"))
  screen.append(state.add.render("Add"))
  for i in 0..state.tasks.len() { screen.append(ui.paragraph(state.tasks.at(i))) }
  return move screen
}

impl yarrow.State for State {
  fn update(mut self, page: view String, event: view yarrow.Event) -> Result<Bool, String> {
    match self.add.handle(event) {
      forms.Outcome.Valid => {
        self.tasks.push(self.add.value("title"))
        self.add.reset()
        return Ok(true)
      }
      forms.Outcome.Ignored => { return Err("unknown action") }
      _ => { return Ok(true) }          // keep the errors to show
    }
  }
}

fn application() -> yarrow.App<State> {
  var routes = yarrow.pages<State>()
  let added = routes.add("/", "Tasks", home)
  return yarrow.app(move routes, initial, "a demo secret of at least thirty-two bytes").unwrap()
}

test "a short title is refused and a good one is listed" {
  let client = server.test_client(application())
  var visitor = testing.browser()
  let page = testing.open(client, visitor, "/")
  let short = testing.send(client, visitor, "/", "submit", "add", "title=ab")
  assert(short.body.find("Use 3 to 60 characters.") >= 0)
  let good = testing.send(client, visitor, "/", "submit", "add", "title=Water+plants")
  assert(good.body.find("<p>Water plants</p>") >= 0)
}

fn main() {
  let _ = yarrow.serve(application(), 8000)
}
```

## 4. Before going public

- Yarrow listens on 127.0.0.1 and has no TLS: put a reverse proxy in front.
- State lives in memory, in one process.
- Anyone can send any action: authorize in `update`.

Next: the [cookbook](COOKBOOK.md).
