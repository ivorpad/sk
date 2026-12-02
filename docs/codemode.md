# Save and run a Code Mode task

In a terminal at your project root, run `sk codemode add <name>`. Pick what to run and where its input comes from. Saving writes the steps to `.sk.json` and adds the task to your agents' command pickers. [Install the sk CLI](../README.md#install)

`sk help codemode` lists the task commands. `sk help codemode add` gives examples for an agent shell.

## Make `/orly` ask a question

`orly` here stands for any CLI you call with a question, as in `orly ask "how aws sqs works"`. Save `ask` once and supply a new question each time. Without such a CLI, use `wc` with the argument `-w`: it counts the words of whatever you pass. Run this in a fresh project.

```sh
sk codemode add orly
```

| Picker prompt | Choose or type |
| --- | --- |
| Choose a CLI or MCP tool for /orly | `orly` |
| Enter arguments for orly (optional) | `ask` |
| Choose input for orly ask | **Use the text after /orly** |
| Choose what to do | **Try /orly** |
| Type an example after /orly | `how aws sqs works` |
| Run orly ask 'how aws sqs works'? | **Yes** to run it and see the answer |
| Choose what to do | **Save /orly** |

The first prompt checks the executable on your PATH. If it says `Command not found`, correct the name or install the CLI. The next prompt takes any words or flags you use every time. Here `ask` is a subcommand, and the whole question becomes one argument.

| Where you run it | What you type |
| --- | --- |
| Terminal | `sk run orly "how aws sqs works"` |
| Claude Code, Cursor or OpenCode | `/orly how aws sqs works` |
| Codex | `$orly how aws sqs works` |

Open a fresh agent session in the project to see the saved name. In a terminal, `sk run` asks before executing the host command, then prints a result file path and a preview. When running noninteractively, approve the displayed command and pass its confirmation token for that run, for example `sk run orly "how aws sqs works" --confirm orly.step1`.

### Pick the input the CLI expects

| What you usually run | What to choose in the picker |
| --- | --- |
| `wc -w` reading text on stdin | Run `sk codemode add words`. Pick `wc`, enter `-w`, then **Connect standard input…** → **Command text**. Try `one two three` and the result is `3`. |
| `git status` with different flags or paths each run | Pick `git`, enter `status`, then **Pass remaining arguments separately**. If you save it as `status`, `sk run status -- --short "my file"` forwards `--short` and `my file` as two arguments. |
| The same command and arguments every time | Enter its fixed arguments and choose **Skip input**. |

To change the saved command to `/orly search <question>`, reopen `sk codemode add orly`. Choose **Edit a step** → **Set up this step again**. Pick `orly` and enter `ask -`. The `-` tells orly to read the question from stdin. Choose **Connect standard input…** → **Command text after a word…**, enter `search`, then save. Now `sk run orly search "how aws sqs works"` sends only `how aws sqs works` on stdin.

## Save a server's tools for individual use

The sk repository includes a local `tickets` MCP server (`git clone https://github.com/ivorpad/sk`). From the root of that clone, run `sk codemode add ticket-tools`. Choose **Add an MCP tool collection…**, then **mcporter:tickets**. Press Space on `lookup` and Enter to save. For a larger collection, toggle the tools you want or press Space on **Select All**. [Local server configuration](../config/mcporter.json)

```sh
sk run ticket-tools lookup T-17
```

The result contains `owner-42`. To start at the mcporter server picker when creating a collection, use `sk codemode add <name> --from mcporter`.

## Build `/docs opensearch` from two tools

Use a fresh project with `context7` registered in mcporter. Run `sk codemode add docs` once. You can pick any registered server for each step.

1. Pick **mcporter:context7** and **resolve-library-id**. Choose **Command text** for both `libraryName` and `query`.
2. Choose **Add another step**, pick **mcporter:context7** again and choose **query-docs**. If asked about optional arguments, choose **Use tool defaults**.
3. For `libraryId`, choose **First labeled value in resolve-library-id…**. Enter `opensearch` as the example. sk runs the resolver and shows the labels it found. Pick the ID label, **Context7-compatible library ID** in this example. For `query`, choose **Command text**.
4. Choose **Try /docs** and use `opensearch` to see the arguments and result of each step. Choose **Save /docs**.

```sh
sk run docs opensearch
```

Each run looks up the library again. The first matching ID in that run's resolver output becomes `libraryId`, and the original `opensearch` goes to `query-docs` as `query`. If the resolver returns no matching label, sk stops before calling `query-docs`. The repository's own `docs` example accepts a saved library name and a separate question. [Run the checked-in examples](../examples/codemode/README.md#try-the-saved-tasks)

To use an orly answer as the docs query, run `sk codemode add check-answer`. Pick `orly`, enter `ask`, and choose **Use the text after /check-answer**. Add another step with **mcporter:context7** → **query-docs**. Set `libraryId` to **Fixed value…** and enter a known library ID. For `query`, choose **Whole result of orly** to pass its plain-text answer. Try and save the task.

## Find, edit or remove a task

| What you want to do | How |
| --- | --- |
| See what's saved | `sk codemode list` |
| Change a picker-built task | Run `sk codemode add <name>` again. Choose **Edit a step** or **Add another step**, then try and save it. |
| Delete a project task and its agent commands | `sk codemode remove <name>` |
| Clear stale agent commands after deleting a task from `.sk.json` by hand | `sk codemode clean` |

If you reopen an older task and see **Current /docs**, the picker shows the saved steps. Choose your new steps and select **Replace /docs** to save them. For an ordered sequence, **Edit existing step bindings…** keeps the steps and lets you change where an argument comes from. Choose a command argument, a fixed value, or a previous result or field. Press Esc to discard the edit.

For an npm MCP package, the picker lets you choose a version and tools. To start a task with a local function, select **Script function…** and enter its path, such as `format.ts#summary`. You can edit its arguments or try it before saving. [npm MCP packages](#install-an-npm-mcp-server) · [Script steps](#compose-an-ordered-task)

## Run a task from a skill folder

From a project with a workflow named `report` in `.sk.json`, run `sk codemode export report ./staging`. Copy the new `staging/report` folder into `$SKILLS_HOME` or a configured skill source. From another project, invoke `sk run report` with the same arguments and confirmation tokens. A project task and library skill with the same name make that invocation ambiguous. Use `sk codemode run report` to select the project task.

An executable skill declares its contract in the frontmatter of `SKILL.md`:

```yaml
metadata:
  sk-contract: "references/sk.json"
```

The JSON file contains `schemaVersion: 1`, a positive integer `timeoutMs` and a `task` object with the same fields as a manifest workflow. Export sets the deadline to 30000 ms and requires a new destination folder. Script paths are relative to the skill folder. Script imports must also resolve inside it. CLI steps receive argv directly and run in the directory where you invoked sk. Skills without the pointer still load with `sk use`.

The skill deadline covers worker startup, tool discovery and all steps together. At expiry sk cancels pending host calls. On POSIX it kills the worker's process group, including child commands and descendants that stay in the group. A descendant that creates its own session can outlive that group. On Windows sk requests process-tree termination with `taskkill /T /F`. A remote service may already have applied a request when cancellation arrives.

Add an optional `requires` field to the skill contract to check tools and minimum CLI versions before the first step.

```json
{"requires":{"mcp":{"directory":{"tools":["lookup"]}},"cli":{"node":{"version":">=24.0.0"}}}}
```

`sk check report` prints `ready` after verification. Both check and run resolve tools against the caller's registrations and policy. A missing tool, executable or credential produces `SK_REQUIREMENT_MISSING`. A failed connection or ambiguous registration produces `SK_REQUIREMENT_UNVERIFIED`. Version checks invoke the executable with `--version`.

For a Streamable HTTP registration with OAuth protected-resource metadata, use `sk codemode login directory`. The client registers with the issuer and opens its authorization URL with `$BROWSER`, or prints the URL when that variable is unset. The authorization code returns to a loopback listener. Tokens are stored under the registration name and URL in the private state file `credentials.json`. A 401 triggers one refresh attempt per connection. Use `sk codemode logout directory` to remove that entry. After a successful login sk remembers the native adapter for that server name, including after logout or a URL change. Set `SK_MCP_ADAPTER=native` or `SK_MCP_ADAPTER=mcporter` to select an adapter explicitly.

## Reference

Save a task in the project's `.sk.json`. Run it as `/ticket-report T-17` in Claude Code, Cursor or OpenCode, as `$ticket-report T-17` in Codex, or from the terminal. The ticket example in the sk repository runs against two local MCP servers. [Walk through the picker](#make-orly-ask-a-question)

```sh
sk run ticket-report T-17
# Ada owns this ticket (owner-42).
```

### Add a task

Run `sk codemode add docs` to build a command. Pick a CLI or a registered MCP server and tool, then choose the input for each argument. **Add another step** continues the sequence. **Try /docs** runs an example and **Save /docs** writes the task.

To save tools you can call individually, choose **Add an MCP tool collection…** on the first screen. You can pick a server, search across servers by tool name, or choose **npm package…** to select a package and version. If you know the source, any one of these commands opens or completes the same collection setup.

```sh
sk codemode add ticket-tools --from mcporter                        # choose a server
sk codemode add ticket-tools --from mcporter:tickets                # choose tools
sk codemode add ticket-tools --from mcporter:tickets --tool lookup  # save this tool
```

Each registered tool includes its source. `claude:server` and `codex:server` follow the active profile. Use `claude@work:server` or `codex@alt:server` to name a particular profile. sk saves the qualified tool reference and reads its transport and credentials from that registration when you run it.

The collection picker opens the server's live tool list with nothing checked. Type to filter and press Space to toggle a tool. Ctrl+A toggles all matches. Space on the Select All row toggles the whole list. Enter confirms the selection. Repeat `--tool` to skip this screen. To call a particular tool, use `sk run TASK TOOL --args '{"field":"value"}'`.

After saving a collection, sk prints the equivalent `add` command with flags. You can run it from the same directory in a script. Without a terminal, an incomplete collection command prints the available choices and the flag to supply, then exits with status 2.

### Look up documentation

To resolve the library on every invocation, follow the [two-tool docs walkthrough](#build-docs-opensearch-from-two-tools).

To use a particular library ID every time, select it when you add the task. Use the arrow keys to highlight the ID and press Enter to save it. Esc skips the library. This example starts the search with OpenSearch already entered.

```sh
sk codemode add docs --from mcporter:context7 --tool resolve-library-id --tool query-docs --library OpenSearch
sk run docs OpenSearch 'How do I create an index with an explicit field mapping?'
```

The sk repository already saves the official OpenSearch documentation under `workflows.docs.libraries` in `.sk.json`. Each run sends the question straight to that ID. Add another library with `sk codemode add docs --library React`. Repeat that command to change its saved source. For an unconfigured library, `run` prints the add command and exits before connecting to Context7.

The dedicated task saves the library ID once and makes only the query call. To create it in another project, run

```sh
sk codemode add opensearch-docs --from mcporter:context7 --tool query-docs \
  --set libraryId=/opensearch-project/documentation-website
```

### Compose an ordered task

With `sk codemode add <name>`, enter a CLI name or choose a registered MCP source. For a CLI, press Enter to check that the executable exists, then type the arguments to use on every run. For example, enter `wc`, type `-w`, and connect **Command text** to standard input. **Try /<name>** runs an example with your approval. **Save /<name>** records the command. In a terminal, `sk run` asks before starting a composed host command.

```sh
sk codemode add ticket-lookup --tool tickets.lookup
sk codemode add ticket-report --tool tickets.lookup --tool directory.lookup \
  --script './examples/codemode/standup.ts#formatStandup'
```

In the ticket example, `tickets.lookup` receives the input ID, `directory.lookup` receives `step1.ownerId` as its `id`, and the formatter receives the two results. The terminal shows the proposed bindings before saving. Choose **edit** to change an input or **try** to run a sample. For a scripted registration, `--bindings '{"2":{"id":"step1.ownerId"},"3":["step1","step2"]}'` sets them directly.

Add a step to an existing sequence with `sk codemode add TASK --append --script './format.ts#summarize'`. Append to a task's tool selection with `sk codemode add TASK --append --from mcporter:SERVER --tool TOOL`. TypeScript imports and installed module dependencies resolve from the script's directory. Scripts run in local workerd. For a host executable, use `--cli command arg...` as a step. It receives the bound input on stdin and returns stdout. sk asks for approval before running a host command.

Run `sk codemode remove <task>` to delete a project task and its generated harness commands. If you removed tasks by editing the manifest, run `sk codemode clean` to clear their stale commands.

### Install an npm MCP server

```sh
sk codemode add browser --from chrome-devtools-mcp
sk codemode add browser --from chrome-devtools-mcp@1.14.0 --tool list_pages
sk run browser --confirm list_pages
sk codemode update --check
sk codemode update browser
```

A bare package name opens a version picker with the exact `latest` release highlighted. An exact pin goes straight to the tools shipped by that version. sk saves the executable, launch arguments and selected names, installs the package under its data directory and reuses one stdio connection during the task. Setup or the first run restores a missing pin. An explicit update shows the available tools and detects removed methods or changed input schemas. Newly shipped tools require selection.

mcporter is optional. The SDK handles stdio and Streamable HTTP. More examples, including how to run Chrome with its own CLI or with mcporter, are in the [MCP example guide](../examples/codemode/README.md). Measured on macOS before a task was invoked: Claude Code's and OpenCode's first model requests were the same with and without it, Codex's skill inventory listed it, and Cursor's input token count did not change.

With the Code Mode dependencies installed, `sk tool list` lists tools from Claude, Codex, Cursor, OpenCode and mcporter. Pass a server name to inspect just that server.

```sh
sk tool list context7
sk codemode gen context7
sk tool context7.resolve-library-id --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
sk codemode run context7 ./examples/codemode/library-id.ts --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
```

The [runnable MCP examples](../examples/codemode/README.md) include direct mcporter calls and a TypeScript SDK client for machines without mcporter.

Generation writes `cm-context7/SKILL.md` and `tools.d.ts` to the library. Write a TypeScript or JavaScript async arrow function. sk strips TypeScript annotations before isolated execution. It can pass results between typed methods such as `codemode.resolve_library_id` and `codemode.query_docs` and return selected fields. Cloudflare’s DynamicWorkerExecutor runs it in a local workerd isolate. The host holds MCP credentials and calls the selected transport. Each call writes its full result to a private file and prints the path, byte count and up to 20 lines. The usage log records the server, method, exit status, size and elapsed time. For tools with unconfirmed side effects, obtain approval and pass `--confirm <tool>` for each approved method. [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/)

For example, set `"codeMode": {"context7": {"mode": "code", "allow": ["resolve-library-id", "query-docs"], "output": "file"}}` in the manifest. Use `"output": "inline"` to print the complete result. A deny list takes precedence, and successive allow lists narrow the selection. Preview removal of native MCP registrations with `sk codemode apply --dry-run`. Limit the change to one profile with `--profile codex@work`. Apply saves a private backup beside each config. Saved tasks read their registration from the verified backup. `sk codemode undo` restores the original bytes of an untouched config, preserves unrelated edits and leaves the 0600 backup in place.

### Register your own workflow

Add a workflow to `~/.config/sk/manifest.json` for personal use, or to a project's `.sk.json` to share it. Paths are relative to the file that declares them.

```json
{
  "codeMode": {
    "context7": {
      "mode": "code",
      "allow": ["resolve-library-id"],
      "workflows": { "library-id": "./workflows/library-id.ts" }
    }
  }
}
```

In `workflows/library-id.ts`, export an async function that accepts the JSON passed on the command line. The generated declaration file in `cm-context7/tools.d.ts` lists the available methods.

```ts
export default async ({ libraryName, query }: { libraryName: string; query: string }) => {
  const result = await codemode.resolve_library_id({ libraryName, query });
  return result.content[0].text.match(/library ID:\s*(\/[^\s]+)/i)?.[1] ?? null;
};
```

```sh
sk codemode list context7
sk codemode run context7 library-id --args '{"libraryName":"SQLite","query":"SQLite BEGIN syntax"}'
```

Run `sk sync` to add each declared workflow to the native Claude Code, Codex, Cursor and OpenCode pickers. The workflow key supplies the command name. A string such as `"library-id": "./workflows/library-id.ts"` is enough. Open a fresh session to pick it. On your next sync, removing or renaming the declaration removes the old generated entries. A project manifest installs them in that project and a user manifest installs them in your profiles. Sync also runs when you launch a harness with sk.

With all four clients enabled, a project workflow has one generated definition in `.agents/skills/<name>/SKILL.md`. Codex and Cursor discover it there. The Claude and OpenCode commands link to that same file. Codex reads a separate policy file to keep invocation explicit. Edit the manifest to change the picker description and the TypeScript file to change what runs. The next sync updates the definition and migrates copies from older versions.

Set `"picker": false` alongside `file` to keep a workflow entirely in the manifest and its script. The next sync removes any previous picker entries. You can still list it with `sk codemode list` and run it with `sk codemode run <server> <workflow>`.

For a different picker name, set `"picker": "sqlite-library"` alongside `file` in the workflow object. An optional `description` explains what inputs to supply. The underlying `sk codemode run` command still uses the workflow key. Existing personal commands are preserved and sync reports a naming conflict. `sk codemode gen context7` remains available for authors who want a separate server reference with tool signatures.

### Call several MCP servers in one workflow

Pass the server names to `run`. Each gets its own namespace in the same Cloudflare isolate. For example, if your configured `tickets` and `directory` servers both have a `lookup` tool, a workflow can pass the ticket's owner ID to the directory and return just the name.

```ts
export default async ({ id }: { id: string }) => {
  const ticket = await tickets.lookup({ id })
  const owner = await directory.lookup({ id: ticket.ownerId })
  return owner.name
}
```

```sh
sk codemode types tickets,directory > tools.d.ts
sk codemode run tickets,directory ./workflows/owner.ts --args '{"id":"T-17"}'
```

To share it by name, add this to the project’s `.sk.json`. The enclosing server is automatically included. Other skills can run `sk codemode run tickets owner --args '{"id":"T-17"}'`.

```json
{
  "codeMode": {
    "tickets": {
      "workflows": {
        "owner": { "file": "./workflows/owner.ts", "servers": ["directory"], "picker": "ticket-owner" }
      }
    }
  }
}
```

Each server keeps its own tool permissions. A tool that needs confirmation takes a qualified name such as `--confirm directory.update`. Multi-server runs print a bounded preview unless every selected server has `"output": "inline"`. Single-server scripts continue to use `codemode.tool_name`. In multi-server scripts a server named `team-tickets` becomes `team_tickets`. The `types` command shows the names and signatures for your servers.
