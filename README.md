# yarrow

Reactive web interfaces in [Yerux](https://github.com/yerux-lang/yerux), in the spirit of Reflex: a page is a
function from your state to a tree of components, rendered on the server. A small script in the page sends the
events and puts the answer in place; live pages are pushed over server-sent events. You write no JavaScript.

## Install

You need Yerux 2.0.0 or later:

```sh
curl -fsSL https://raw.githubusercontent.com/yerux-lang/yerux/main/install.sh | sh
```

Then depend on this repository from your `yerux.toml`:

```toml
[dependencies]
yarrow = { path = "../yarrow" }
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

Rules: `Required`, `Length(least, most)`, `Email`, `Range(low, high)`, `SameAs(field)`. `forms.password` is never
sent back to the browser, `forms.select` accepts only its choices, `Form.refuse(name, problem)` adds your own
check, `Form.reset()` empties it. A form is a field of your state and derives `Clone`.

## Lists that change

Give each item a key (`row.keyed(id)`). The page script then moves, adds and removes elements instead of
replacing them: focus, selection and what is being typed stay where they are.

## Publishing from outside

`app.hub()` is a handle that a thread can keep: `hub.publish("/path", line)` redraws the live page at that path in
every browser. See [examples/panel](examples/panel/).

## Examples

| Directory | What it shows |
| --- | --- |
| [examples/hola](examples/hola/) | one page, one button |
| [examples/tareas](examples/tareas/) | reusable components, forms, two routes |
| [examples/sala](examples/sala/) | counter, to-dos, validation, live chat, environment configuration |
| [examples/panel](examples/panel/) | live dashboard: producer thread, stateful cards, keyed lists |
| [examples/chat](examples/chat/) | chat over server-sent events with reactive forms |

## Reference

| | |
| --- | --- |
| `yarrow.pages<S>()` | the routes of an application |
| `.add(path, title, display)` | a page: `display(view S) -> ui.Node` |
| `.live(path, title, display)` | a pushed page: `display(view S, view List<String>) -> ui.Node` (the last 100 announced lines) |
| `yarrow.app(pages, initial, secret)` | the application, a `server.Handler`; the secret has 32 bytes or more |
| `App.limit_streams(n)` | open event streams allowed (32); each holds a worker |
| `App.live_for(ms)` | how long a stream lasts before the browser reconnects (60000); 0 sends once |
| `yarrow.serve(app, port)` | listens on 127.0.0.1 until stopped |
| `State.update(page, event)` | `Ok(true)` keeps the change, `Ok(false)` drops it, `Err` answers 422 |
| `State.announce(page, event)` | optional: a line for everyone on a live page |
| `App.hub()`, `Hub.publish(path, line)` | announce from outside an event, from any thread |
| `yarrow.Component`, `mount(key, c)`, `deliver(key, c, event)` | parts with their own state |
| `yarrow.forms` | `form text password select`, `Field.rule`, `Form.add handle render value error refuse reset` |
| `Event` | `kind` ("click", "change", "submit"), `action`, `value`, `fields`, `field(name)` |
| `yarrow.ui` | `stack div heading paragraph text button input password select field form items item label link`, `props`, `scoped`, `Node.append`, `Node.keyed`, `Node.styled`, `render` |
| `yarrow.testing` | `browser`, `open`, `send`, `post`, `listen`, `header`, with `server.test_client(app)` |

Everything shown is HTML-escaped. Each event carries a token tied to the session, the session cookie is signed and
`HttpOnly`, and the page runs only its own script (a nonce in `Content-Security-Policy`). Authorize actions in
`update`: any client can send any action name.

## Limits

State and announcements live in memory, one process. Paths are exact (no parameters). A pushed page replaces its
whole region, which the script merges into the one shown. Each open live page holds a thread. There is no TLS:
serve behind a proxy that has it. With Yerux 2.0.0 the idle workers of `std.http.server` poll their queues, so a
listening server keeps the processor busy even with no visitors: a lower `limit_streams` means fewer of them. There is no WebSocket; [docs/WEBSOCKET.md](docs/WEBSOCKET.md) says why and how
it would be added.

## Working on it

`bash check.sh` runs every test. The page script is `src/client.js`; after editing it run
`python3 tools/gen_client.py`.

## License

MIT or Apache-2.0, at your choice.
