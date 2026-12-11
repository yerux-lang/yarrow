# chat

A chat pushed over a WebSocket (server-sent events as the fallback): two reactive forms with rules (`yarrow.forms`) and a keyed list of messages, so a
new one does not disturb what you are typing.

```sh
yerux test src tests
yerux run                                            # prints the first page
YARROW_SESSION_KEY=... yerux run src/main.yx -- serve 8000   # at least 32 private bytes
```

Open it in a normal and a private window to talk to yourself.
