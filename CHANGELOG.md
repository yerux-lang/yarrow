# Changelog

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
