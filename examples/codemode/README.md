# Run a two-server Code Mode workflow

Run `sk sync` at the repository root, then open a fresh session. Pick `/ticket-owner` in Claude Code, Cursor or OpenCode, or search the Codex `$` picker for `ticket-owner`. Supply `T-17` to look up Ada or `T-18` to look up Sam. If the gateway asks for confirmation, the two read-only fixture tools are `tickets.lookup` and `directory.lookup`.

The [project manifest](../../.sk.json) declares the workflow and its picker name. The [MCP configuration](../../config/mcporter.json) registers the two local fixture processes. The workflow has no hand-written skill file.

To check the same workflow directly, run this from the repository root with Node 24 or later, sk with Code Mode installed, and mcporter on PATH.

```sh
node examples/codemode/run.ts
```

The example starts two local MCP servers over stdio. The [workflow](owner.ts) asks `tickets.lookup` for a ticket's owner ID and passes that ID to `directory.lookup`. The runner checks the actual gateway calls and result before printing them.

```text
tickets.lookup -> directory.lookup
{"ticket":"T-17","owner":"Ada"}
```

Pass `T-18` to look up Sam instead. The example uses fixture data and stores its configuration and results in a temporary directory for the duration of the run.
