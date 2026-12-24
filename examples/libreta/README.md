# libreta

Shared notes kept in a `std.sql` database through a model with versioned migrations, and a draft per visitor kept in
the session table with an expiry. The visitor gets a resume code; typing it in a new browser brings the draft back,
and no code gives access to another visitor's draft.

```sh
yerux test
yerux run   # http://127.0.0.1:8000, data in libreta.db
```
