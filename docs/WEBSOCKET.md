# WebSocket

`site.use_websocket()` pushes live pages over a WebSocket. It needs a Yerux release with `std.websocket` (after
2.0.0).

## What goes over it

Only the pushes. The server sends text messages: `r` followed by the page's fragment, which goes through the same
keyed update as always, or `g` followed by the path to go to (a guard that stopped admitting the visitor). Events are
still POSTed: an event may renew the session cookie (`State.renew`), which a socket cannot do.

## Rules

- A socket is opened only for a live page, with the cookie of an existing session and from a page of this site
  (`Origin` must name the `Host`): a WebSocket is not covered by the same-origin policy, and the page shows the
  visitor's state.
- It is closed after `live_for` (60 s), so the browser comes back and the cookie is checked again, and pinged every
  15 s.
- `limit_streams` counts sockets and event streams together. Each holds a worker; thousands of idle visitors would
  need an asynchronous server.
- Server-sent events stay served. The page script falls back to them when a socket never opens, as behind a proxy
  that does not pass upgrades, and reconnects a socket that closes with a growing pause.

## Not done

Events over the socket, and waking the sockets of a path when something is published instead of looking every
100 ms.
