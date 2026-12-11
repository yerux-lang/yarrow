# accounts

Sign up, sign in, sign out and a private page: `State.prepare` looks up the shared accounts, `Pages.guard` protects
the page, `State.redirect` moves the visitor and `State.renew` gives the session a new identifier. Passwords are
stored with `std.crypto.hash_password`. The accounts live in memory.

```sh
yerux test src tests
yerux run                                            # prints the first page
YARROW_SESSION_KEY=... yerux run src/main.yx -- serve 8000   # at least 32 private bytes
```
