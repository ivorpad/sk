# Code Mode and MCP examples

These examples use Node 24 or later.

## Build two commands in an empty project

Start in the project where you want the commands. This example repository already has a `docs` task with a saved library ID. If you build here, the picker shows its current calls first. Choose **Replace /docs** at the end to use your new calls, or press Esc to keep the saved task.

Run `sk codemode add docs`. Pick `mcporter:context7`, then `resolve-library-id`. Choose **Command text** for both `query` and `libraryName`.

Choose **Add another step**, then `mcporter:context7` and `query-docs`. Keep the optional arguments at their defaults. For `libraryId`, choose **First labeled value in resolve-library-id…**, enter `opensearch` as the sample, and pick **Context7-compatible library ID**. For `query`, choose **Command text**. Select **Try /docs** or **Save /docs**. Each `/docs opensearch` resolves the library again and queries the first match. An empty match list stops the command before the docs call.

Run `sk codemode add orly`. Enter `orly` as the CLI name. When prompted for arguments, type `ask`. Choose **Use the text after /orly** to pass the whole question as one argument. Choose **Try /orly**, enter a question, and approve the displayed command. Choose **Save /orly** to keep it. In Codex the same commands are `$docs` and `$orly`.

For the stdin form `/orly search <question>`, enter `ask - --json --reuse` at the arguments prompt and choose **Connect standard input…**. Pick **Command text after a word…** and enter `search`.

Try both saved jobs from the shell.

```sh
sk run docs opensearch
sk run orly 'how do aliases work?'
```

## Save a specific documentation source

With a Context7 server registered in mcporter, run the following once and select the OpenSearch documentation source.

```sh
sk codemode add docs --from mcporter:context7 --tool resolve-library-id --tool query-docs --library OpenSearch
```

## Try the saved tasks

Run these from the example repository's root.

```sh
sk run ticket-report T-17
sk run docs OpenSearch 'How do I create an index with an explicit field mapping?'
sk run opensearch-docs 'How do I create an index with an explicit field mapping?'
```

The ticket task uses local fixtures and returns `Ada owns this ticket (owner-42).` The docs examples use your registered `mcporter:context7` server. The general task remembers the official OpenSearch documentation selected for this project. For another library, choose its source once with `sk codemode add docs --library React`. The OpenSearch task has the official documentation ID saved. In a fresh session, use the same task name and arguments with `/` in Claude Code, Cursor or OpenCode and `$` in Codex.

## Run the ticket workflow through sk

Run `sk sync` at the repository root, then open a fresh session. Pick `/ticket-owner` in Claude Code, Cursor or OpenCode, or search the Codex `$` picker for `ticket-owner`. Supply `T-17` to look up Ada or `T-18` to look up Sam. If the gateway asks for confirmation, the two read-only fixture tools are `tickets.lookup` and `directory.lookup`.

The [project manifest](../../.sk.json) declares the workflow and its picker name. The [MCP configuration](../../config/mcporter.json) registers the two local fixture processes. The workflow has no hand-written skill file.

To check the same workflow directly, run this from the repository root with Node 24 or later, and sk with Code Mode installed.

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

To register a fixture tool, run `sk codemode add ticket-lookup --from mcporter:tickets --tool lookup`, then `sk run ticket-lookup T-17`. The checkout also includes `sk run ticket-report T-17`, which calls both fixture servers and formats their results with a named TypeScript export. The SDK reads the project's mcporter registrations even when the mcporter executable is absent.

## Chrome outside sk

Version 1.14.0 ships a CLI and a separate MCP server. The following starts a temporary headless browser, lists its tabs and stops the CLI server.

```sh
npx --yes --package=chrome-devtools-mcp@1.14.0 chrome-devtools start --headless --isolated --no-usage-statistics --no-performance-crux
npx --yes --package=chrome-devtools-mcp@1.14.0 chrome-devtools list_pages
npx --yes --package=chrome-devtools-mcp@1.14.0 chrome-devtools stop
```

For one call over MCP, mcporter can launch the pinned package directly.

```sh
mcporter call --stdio 'npx --yes chrome-devtools-mcp@1.14.0 --headless --isolated --no-usage-statistics --no-performance-crux' list_pages
```

Both routes returned `about:blank [selected]` in a fresh profile on macOS.
