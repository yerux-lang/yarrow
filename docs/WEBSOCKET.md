# WebSocket: design (not implemented)

yarrow pushes pages over server-sent events and takes events as POST requests. A WebSocket would put both on one
connection. This is the plan for when the language can support it; nothing here exists yet.

## Why it cannot be built in the package today

1. `std.http.server` owns the connection. A `Handler` returns a `Response`, or writes to a `Stream`
   (`start`, `send`, `event`, `open`). Neither lets it read from the client after the request, or answer
   `101 Switching Protocols` and take the socket.
2. The handshake needs SHA-1 (`Sec-WebSocket-Accept`, RFC 6455 §4.2.2). `std.hash` has no SHA-1; `std.base64`
   already covers the other half.

A package could open its own listener with `std.net` and speak HTTP and WebSocket itself, but that duplicates the
server (limits, timeouts, header parsing) and splits one site over two ports. Not worth it.

## What the language would need

```
trait Handler {
  // asked first; true hands the connection to `upgrade`
  fn upgrades(view self, req: view Request) -> Bool { return false }
  fn upgrade(view self, req: view Request, socket: mut Socket) {}
}
// Socket: receive(timeout_ms) -> Result<Option<Message>, String>, send(Message) -> Bool, close(code)
```

The server would do the handshake, framing, masking, ping/pong, fragmentation, UTF-8 checks and the size limit of
a message, so that no framework has to.

## What yarrow would do with it

- One socket per open page at the page's path. The client sends `{kind, action, value, fields}`; the server answers
  with the rendered fragment, which goes through the same keyed update as today.
- Authentication stays as it is: the signed cookie on the upgrade request and the event token in the first
  message. The `Origin` header must match `Host`, since a WebSocket is not covered by the same-origin policy.
- A published line wakes the sockets of its path (a channel per path) in place of the 100 ms poll of the stream.
- The same limits: `limit_streams` for open sockets, one thread each. Thousands of idle sockets would need an
  asynchronous server, which is a separate question.
- Fallback: a page whose socket fails keeps working over POST and server-sent events, so nothing in the
  application changes.
