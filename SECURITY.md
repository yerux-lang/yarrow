# Security policy

## Reporting

Report suspected vulnerabilities privately using GitHub Security Advisories.
If private reporting is unavailable, contact a maintainer privately before publishing
details. Include the version, affected surface, expected security boundary, and
impact. Keep live credentials and user data out of the report.
[Report a vulnerability](https://github.com/yerux-lang/yarrow/security/advisories/new)

## Threat model

Remote clients can send arbitrary HTTP input and control their browser state.
Application code, deployment configuration and the TLS proxy are trusted. The
application owns its business authorization and any access to shared storage.

- Page templates escape text and quoted attributes. Component URLs use allowed schemes and
  inline JavaScript is protected by a per-response CSP nonce. Only let trusted app code supply CSS
  and component style strings. Treat `allow_images` as permission to send image requests to HTTPS hosts.
- Enable `App.require_secure_cookies()` in deployments served over TLS. Cookies are host-only,
  authenticated, HttpOnly and SameSite=Lax. HTTPS mode uses a `__Host-` cookie. Use independent random application secrets.
  Make identity changes through events and mark each of them with `State.renew`. Use `State.load`
  to refresh page data.
- Event POSTs require the session token. Event labels and form values are untrusted; validate them
  in the state handler. Do not share secrets in live-page announcements.
- Under `App.state_per_tab` a state is found by the signed session and a random tab identifier together, both
  made by the server; an identifier the browser invents is not taken. The identifier is not a credential: it shows
  up in the address of live streams (and so perhaps in proxy logs) and is useless without the cookie. Bound the
  memory with `limit_tabs`, `limit_tab_memory` and `limit_sessions`.
- WebSocket upgrades validate browser Origin and page authorization. Apply authentication to
  protected routes even if a peer omits Origin. Limits on HTTP body and WebSocket message size
  come from the server configuration. Bound concurrent streams and sessions at the edge.
  Disable proxy caching for server-sent events.
- `serve_at` and `serve PORT ADDRESS` can listen beyond the machine, without TLS: restrict who can connect.
- `dev` is for your own machine: it builds what is in the directory and answers which build is serving to anyone.
