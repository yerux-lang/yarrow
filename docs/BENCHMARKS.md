# Benchmarks

Measured on 2026-12-11 with Yerux 2.1.2 (C backend) on a 12-thread AMD Ryzen 5 4600H laptop running Linux. Client
and server share the machine: use them to compare versions, not frameworks.

The page of `bench/` has a table of 100 rows shown 20 at a time, a form and a counter: 13 KB with the built-in
style sheet and script, 2 KB for the part an event sends back.

| Scenario | Per second | Each |
|---|---|---|
| open the page, in process | 6,100 | 164 us |
| handle an event, in process | 6,100 | 162 us |
| open the page over loopback, 16 visitors, a connection per request | 14,000 | 71 us of wall time |

Every event renders the page again on the server, so the cost grows with what the page shows: page long tables
(`yarrow.tables`) and long lists.

## Running it

```sh
cd bench && yerux lock && yerux build src/main.yx -o bench && ./bench
```
