# panel

A live dashboard. A thread publishes a reading of each service every second (`yarrow.Hub`); the page is pushed to
every browser. The cards are components with their own state in a keyed list that reorders itself, and "Pause"
freezes only your view.

```sh
yerux test src tests
yerux run                                            # prints the first page
YARROW_SESSION_KEY=... yerux run src/main.yx -- serve 8000   # at least 32 private bytes
```
