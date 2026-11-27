# Code Mode and MCP examples

Run the commands below from the repository root with Node 24 or later.

## Run the ticket workflow through sk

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

## Call tools with mcporter

The checked-in mcporter config registers both local fixture servers. Inspect the ticket tool, then follow its owner ID to the directory.

```sh
mcporter --config config/mcporter.json list tickets --schema
mcporter --config config/mcporter.json call tickets.lookup id=T-17 --output json
mcporter --config config/mcporter.json call directory.lookup id=owner-42 --output json
```

The first call returns `{"ownerId":"owner-42"}` and the second returns `{"name":"Ada"}`. The workflow above passes the ID automatically.

For a configured Context7 server, try a live library lookup. The first command calls the MCP tool directly. The TypeScript workflow extracts the library IDs from its response. The SQLite lookup returned `/sqlite/sqlite` among the matches. Ranking can change. [Workflow source](library-id.ts)

```sh
mcporter call context7.resolve-library-id --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}' --output json
sk codemode run context7 ./examples/codemode/library-id.ts --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
```

## Use MCP without mcporter

Install the TypeScript MCP SDK for this example. The direct client connects to the two local fixture processes over stdio or to the public OpenAI Docs server over HTTP. Both commands work with just Node on PATH. [Client source](direct-mcp.ts)

```sh
npm ci --prefix examples/codemode
node examples/codemode/direct-mcp.ts ticket T-17
node examples/codemode/direct-mcp.ts docs "Responses API"
```

The ticket command prints `{"ticket":"T-17","owner":"Ada"}`. The docs command calls `search_openai_docs` and prints the first result URL.

With sk on PATH, the same client can retrieve a prompt from your existing local skill library. Use a name your library contains.

```sh
node examples/codemode/direct-mcp.ts prompt outline
```

**Dependency check on macOS.** With mcporter 0.17.1 available, `sk codemode run tickets owner` called both servers. Hiding mcporter from PATH made the same invocation exit 2 with `Code Mode requires mcporter on PATH`. Restoring it returned Ada again. The direct SDK client ran the ticket lookup, searched OpenAI Docs and fetched the local outline prompt while mcporter was hidden. It calls the servers itself, outside the sk gateway and its confirmation policy.
