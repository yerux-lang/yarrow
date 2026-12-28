# API stability

Yarrow follows [semantic versioning](https://semver.org/) from 1.0.0 on: a minor or patch release does not remove
or change anything listed below, and a major release says how to move ([migration guide](MIGRATION.md)).

## What the promise covers

- Every line of [API.txt](API.txt): public functions, types, methods, enum variants and trait methods. `check.sh`
  regenerates it from the sources (`tools/api.sh`) and fails when they differ, so a change of API cannot slip in.
- These fields, which programs read or set directly: `Event` `kind`, `action`, `value` and `fields`; `Upload` `field`, `name`, `content_type` and `data`.
- The behaviour the README and these docs describe.

## What it does not cover

- The module `sqlitestore`, which is experimental.
- Names listed in `tools/internal`: public only so that the modules of the library can call them.
- Any other field of a public type.
- The HTML the widgets produce and the class names of the built-in style sheet, beyond what the docs name.\n- The protocol between the page script and the server.\n
## What a minor release may do

Add functions, types, methods with a default, and enum variants: write a `_` arm if you `match` on an enum of the
library. A security fix may tighten behaviour (refuse a request that was accepted); the changelog says so.

## Yerux

Each release states the oldest Yerux it needs. Raising that minimum is a minor release, not a patch.
