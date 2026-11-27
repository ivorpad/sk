# Run a two-server Code Mode workflow

Run this from the repository root with Node 24 or later, sk with Code Mode installed, and mcporter on PATH.

```sh
node examples/codemode/run.ts
```

The example starts two local MCP servers over stdio. The [workflow](owner.ts) asks `tickets.lookup` for a ticket's owner ID and passes that ID to `directory.lookup`. The runner checks the actual gateway calls and result before printing them.

```text
tickets.lookup -> directory.lookup
{"ticket":"T-17","owner":"Ada"}
```

Pass `T-18` to look up Sam instead. The example uses fixture data and stores its configuration and results in a temporary directory for the duration of the run.
