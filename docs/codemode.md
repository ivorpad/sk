# Save and run a Code Mode task

In a terminal at your project root, run `sk codemode add <name>`. Pick what to run and where its input comes from. Saving writes the steps to `.sk.json` and adds the task to your agents' command pickers. [Install the sk CLI](../README.md#install)

`sk codemode --help` lists the task commands. `sk codemode add --help` gives examples for an agent shell. Add `--skill` to write a task to your library as a skill, or keep a script that worked with `sk codemode save <name> <server> <script.ts>`.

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
| Confirmation for the CLI step | Type `ask` to approve each run, or `direct` to run it directly. This example uses `ask`. |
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

Open a fresh agent session in the project to see the saved name. With `ask` selected, `sk run` asks before executing the host command in a terminal, then prints a result file path and a preview. When running noninteractively, approve the displayed command and pass its confirmation token for that run, for example `sk run orly "how aws sqs works" --confirm orly.step1`.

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

### Write a skill instead of a project task

Add `--skill` to `sk codemode add` and the task becomes a skill folder in your library (`$SKILLS_HOME/<name>/`) instead of an entry in `.sk.json`. The folder holds `SKILL.md` with the contract pointer, `references/sk.json`, copies of the scripts and `references/tools.d.ts` with the types of the tools it calls. The contract also records a digest of each used tool's input schema under `toolSchemas`. The project's `.sk.json` is left alone. sk refuses to overwrite an existing folder.

```sh
sk codemode add owner --tool directory.lookup --skill
sk run owner T-1
```

### Save a script that works

Once an ad-hoc script does what you want, `sk codemode save` runs it once more through the normal gateway and keeps it as a draft skill.

```sh
sk codemode save owner2 directory ./adhoc.ts --args '{"id":"T-1"}'
sk run owner2 T-1
```

The trial run must succeed. If it throws, sk shows the error and writes nothing. Otherwise `$SKILLS_HOME/owner2/` gets the script byte for byte as `scripts/owner2.ts`, `references/tools.d.ts`, and a `SKILL.md` whose description starts with `Draft:`. Edit that description before you share the skill. `references/sk.json` lists the tools the trial actually called under `requires`, with their schema digests:

```json
{ "schemaVersion": 1, "timeoutMs": 30000,
  "requires": { "mcp": { "directory": { "tools": ["lookup"] } } },
  "toolSchemas": { "directory.lookup": "<sha256 of the input schema>" },
  "task": { "code": "scripts/owner2.ts", "servers": ["directory"], "inputKey": "id", "inputType": "string" } }
```

`inputKey` is set when `--args` has exactly one string field, so `sk run owner2 T-1` works without JSON. Neither the folder nor the contract holds a credential or the trial's result. The binding stays on each machine: run the skill from a folder whose registrations include `directory`, as with any skill.

A `code` task runs the script's default export in workerd with the tools of the servers in `servers`, under the same deadline, policy and confirmations as step tasks. Write it as `export default async (input) => { ... }` and call tools as `codemode.<tool>(args)`.

### Notice a changed tool

For a skill that records `toolSchemas`, `sk check` and the preflight of `sk run` compare each used tool's current input schema with the recorded digest. A change fails with `SK_SCHEMA_DRIFT directory.lookup` before any step runs. A new tool on the server that the skill doesn't use is not drift. After checking the script still fits the new schema, save the skill again to record the new digest.

### Call another skill

A step can run another executable skill by name:

```json
{ "task": { "steps": [{ "skill": "owner" }, { "script": "scripts/fmt.ts#fmt" }], "inputKey": "id", "inputType": "string" } }
```

The child gets the previous step's result, or the task's input when it is the first step, and its result becomes the step's result. It runs inside the parent's deadline and under the caller's policy. A CLI step inside the child asks for confirmation under the child's name, for example `--confirm owner.step1`. A cycle (a skill that reaches itself through its children) is rejected before any step runs, with an error that says `cycle`.

Add an optional `requires` field to the skill contract to check tools and minimum CLI versions before the first step.

```json
{"requires":{"mcp":{"directory":{"tools":["lookup"]}},"cli":{"node":{"version":">=24.0.0"}}}}
```

`sk check report` prints `ready` after verification. Both check and run resolve tools against the caller's registrations and policy. A missing tool, executable or credential produces `SK_REQUIREMENT_MISSING`. A failed connection or ambiguous registration produces `SK_REQUIREMENT_UNVERIFIED`. Version checks invoke the executable with `--version`.

## Call registered MCP servers

sk reads the MCP servers your agents and mcporter already have registered and calls them with its own client. Nothing is added to an agent's context.

```sh
sk tool list directory                          # the server's tools
sk codemode types directory                     # their input and output types
sk tool directory.lookup --args '{"id":"T-1"}'  # call one
```

A call writes its result to a file under sk's state folder and prints the path and a preview. A tool the server doesn't mark read-only stops with `confirm directory.lookup with the user, then pass --confirm lookup`. Run it again with `--confirm lookup` once you've checked the call. A server that routes many actions through one tool, such as a `call` tool that takes a path, gets one approval for all of them, so read the arguments before you confirm. sk keeps a server's tool list for 10 minutes for repeat `sk tool` and `sk run` calls; `sk tool list` and `sk check` always ask the server.

### Sign in to an HTTP server

A server that answers 401 with a `resource_metadata` link in `WWW-Authenticate` supports OAuth sign-in. Register it with any agent, or in mcporter's config, with its URL and no `Authorization` header:

```json
{ "mcpServers": { "directory": { "url": "https://mcp.example.com/mcp" } } }
```

Then sign in once:

```sh
BROWSER=open sk codemode login directory    # macOS; xdg-open on Linux
sk codemode types directory                 # lists the tools if the sign-in worked
```

sk registers itself with the server's authorization server, opens the sign-in page with `$BROWSER` (without it, sk prints the URL for you to open) and waits up to 3 minutes for the browser to come back to a listener on `127.0.0.1`. When the server sends `iss` with the code, sk checks it against the issuer (RFC 9207) before trading the code for tokens. The tokens go into `credentials.json` in sk's state folder, readable only by you, keyed by the registration name and URL. When the access token expires, the next connection refreshes it once. If that fails, sk says `authentication failed; run sk codemode login directory`. `sk codemode logout directory` removes the entry.

The registered URL must be the `resource` the server's metadata names. sk stops with `OAuth resource does not match the registration` when they differ. Some servers serve several URLs but sign in only one of them, so register that one. Before signing in, a call fails with `authentication required; run sk codemode login directory`.

### Get a token from a credential helper

When a server takes a static token, such as a personal access token, set `tokenCommand` in the manifest instead of signing in. It is the argv of whatever command prints the token, so you pick where the token lives. The key can be bare or source-qualified, like the other `codeMode` settings:

```json
{ "codeMode": { "directory": { "tokenCommand": ["<command>", "<arg>"] } } }
```

sk runs the command without a shell, from the folder you ran sk in, once for each connection to that HTTP server, and stops it after 10 seconds. The trimmed output is sent as `Authorization: Bearer <token>`. It replaces a stored OAuth credential and any `Authorization` header in the registration. The token stays in sk's memory and environment for that run and is never written to `credentials.json`, result files, receipts or logs. A helper that exits non-zero, prints nothing, isn't found or runs out of time fails `sk check` and the run preflight before any step, with an error naming `tokenCommand`.

A registration can also carry the token itself through a variable, as `"headers": { "Authorization": "Bearer ${DIRECTORY_TOKEN}" }`. sk expands `${NAME}` in the URL and headers from its own environment and fails with `missing environment variable NAME` when it is unset.

## Group your own tasks

A task in your own `~/.sk/config.json` can be named `group:name`. It then gets the same menu names as a library skill in that group: `/sk:betterdisplay:brightness` in Claude Code, `$betterdisplay:brightness` in Codex, `/betterdisplay:brightness` in OpenCode and `/betterdisplay-brightness` in Cursor, Grok, and Copilot. It works in every project.

```json
{ "workflows": { "betterdisplay:brightness": { "description": "Main display brightness in percent.", "steps": [
  { "cli": ["betterdisplaycli", "get", "-displayWithMainStatus", "-brightness"], "confirmation": "ask" },
  { "script": "./workflows/percent.ts#percent" } ] } } }
```

```sh
sk run betterdisplay:brightness --confirm betterdisplay:brightness.step1
sk sync
```

`sk sync` writes a short `SKILL.md` for each grouped task to `~/.sk/task-skills/<group>/<name>/` and reads that folder as one more library. When you remove the task, sync removes the folder. Don't edit these files, because sync rewrites them. A project's `.sk.json` can't use `group:name`: its tasks only exist inside that project, and the menus are shared by all of them.

## Run a typed command before the model replies

With sk's hooks installed (`sk init --hooks`), a prompt that is exactly a typed command runs it at once, before the model answers: `/report T-1` in Claude Code and Cursor, `$report T-1` in Codex. The name must be an executable skill or a saved task. The words after it are split like a shell would split them, with `'…'` and `"…"` quoting, and are passed to `sk run` as arguments. Nothing goes through a shell, so `$(...)`, backticks and `;` arrive as text. A mention later in the prompt, inside quotes or in a code block runs nothing.

sk runs the command once, through the same preflight, policy and deadline as `sk run`. The model then gets context that starts `sk already ran report`, gives the status, the result file and a preview of at most 2048 characters, and tells it not to run the command again. A run that needs a `--confirm` token, fails a requirement or fails outright is reported in the same way, not retried. Set `SK_DISPATCH=0` in the agent's environment to turn this off. Hooks installed by an older sk ran the Claude and Cursor prompt hooks in the background, where their output can't reach the model, so run `sk init --hooks` again after updating. OpenCode isn't covered: its command templates go through a shell.

Grok CLI 2.0.9 discards whatever a `UserPromptSubmit` hook returns, so in Grok sk runs the typed command at the prompt and hands the result over at the turn's first tool call. When the model then runs `sk run report T-1` itself, sk's `PreToolUse` hook denies that call and gives the result as the reason, so the task runs once. Any other first tool call gets the result as added context and keeps its normal permission prompt. A model that answers without calling a tool does not see the result. A task that takes longer than the hook's 10 seconds is not kept, and the model runs it as usual.

For Pi, add `"pi"` to `"agents"` in the manifest and run `sk sync`. sync writes `~/.pi/agent/extensions/sk-dispatch/index.js` (under `$PI_CODING_AGENT_DIR` when set), which registers one command, such as `/report`, for each executable skill sync installed for Pi. The command runs `sk run` with the node and sk.js paths sync saw, and sends the same context into the session. Run `sk sync` again after moving node or sk. Taking `"pi"` out of `"agents"` removes the extension.

Pi's own MCP registrations work like the other agents'. `~/.pi/agent/mcp.json` is the source `pi`, so `directory.lookup` and `pi:directory.lookup` both resolve to it. A project's `.pi/mcp.json` is read only when Pi trusts the project: the closest saved decision for the folder or a parent in `~/.pi/agent/trust.json` is `true`, or `~/.pi/agent/settings.json` has `"defaultProjectTrust": "always"`.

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

With `sk codemode add <name>`, enter a CLI name or choose a registered MCP source. For a CLI, press Enter to check that the executable exists, then type the arguments to use on every run. For example, enter `wc`, type `-w`, and connect **Command text** to standard input. **Try /<name>** runs an example with your approval. **Save /<name>** records the command. When saving each CLI step, choose `ask` or `direct`. An agent authoring for someone else must show the command and its inputs and use that person’s choice.

```sh
sk codemode add ticket-lookup --tool tickets.lookup
sk codemode add ticket-report --tool tickets.lookup --tool directory.lookup \
  --script './examples/codemode/standup.ts#formatStandup'
```

In the ticket example, `tickets.lookup` receives the input ID, `directory.lookup` receives `step1.ownerId` as its `id`, and the formatter receives the two results. The terminal shows the proposed bindings before saving. Choose **edit** to change an input or **try** to run a sample. For a scripted registration, `--bindings '{"2":{"id":"step1.ownerId"},"3":["step1","step2"]}'` sets them directly.

Add a step to an existing sequence with `sk codemode add TASK --append --script './format.ts#summarize'`. Append to a task's tool selection with `sk codemode add TASK --append --from mcporter:SERVER --tool TOOL`. TypeScript imports and installed module dependencies resolve from the script's directory. Scripts run in local workerd. For a host executable, use `--cli command arg... --confirmation ask` or `--cli command arg... --confirmation direct` according to the user’s choice. It receives the bound input on stdin and returns stdout. The `ask` policy requires approval on each run. Both policies stop a command that runs longer than 25 seconds. In an executable skill the skill's whole-run deadline (`timeoutMs`, 30 seconds by default) bounds it instead.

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

sk calls MCP servers with its own client over stdio, Streamable HTTP and SSE, whether or not mcporter is installed. If you use mcporter, servers registered in its config are read like any agent's, and `SK_MCP_ADAPTER=mcporter` sends tool calls through it as well. More examples, including how to run Chrome with its own CLI or with mcporter, are in the [MCP example guide](../examples/codemode/README.md). Measured on macOS before a task was invoked: Claude Code's and OpenCode's first model requests were the same with and without it, Codex's skill inventory listed it, and Cursor's input token count did not change.

With the Code Mode dependencies installed, `sk tool list` lists tools from Claude, Codex, Cursor, OpenCode and mcporter. Pass a server name to inspect just that server.

```sh
sk tool list context7
sk codemode gen context7
sk tool context7.resolve-library-id --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
sk codemode run context7 ./examples/codemode/library-id.ts --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
```

The [runnable MCP examples](../examples/codemode/README.md) include direct mcporter calls and a TypeScript SDK client for machines without mcporter.

Generation writes `cm-context7/SKILL.md` and `tools.d.ts` to the library. Write a TypeScript or JavaScript async arrow function. sk strips TypeScript annotations before isolated execution. It can pass results between typed methods such as `codemode.resolve_library_id` and `codemode.query_docs` and return selected fields. Cloudflare’s DynamicWorkerExecutor runs it in a local workerd isolate. The host holds MCP credentials and calls the selected transport. Each call writes its full result to a private file and prints the path, byte count and up to 20 lines. The usage log records the server, method, exit status, size and elapsed time. For tools with unconfirmed side effects, obtain approval and pass `--confirm <tool>` for each approved method. [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/)

For example, set `"codeMode": {"context7": {"mode": "code", "allow": ["resolve-library-id", "query-docs"], "output": "file"}}` in the manifest. Use `"output": "inline"` to print the complete result. A deny list takes precedence, and successive allow lists narrow the selection. A key can name one registration, such as `"mcporter:context7"` or `"claude@work:context7"`. Its rules apply to calls that resolve to that registration, whether the task wrote `context7.query-docs` or `mcporter:context7.query-docs`, and never to another source's registration of the same name. Denies from the bare and the qualified key add up, allow lists intersect, and a qualified allow can't lift a bare deny. `"tokenCommand": ["op", "read", "op://…"]` gets an HTTP server's bearer token from a command each time sk connects. [Credential helper](#get-a-token-from-a-credential-helper) Preview removal of native MCP registrations with `sk codemode apply --dry-run`. Limit the change to one profile with `--profile codex@work`. Apply saves a private backup beside each config. Saved tasks read their registration from the verified backup. `sk codemode undo` restores the original bytes of an untouched config, preserves unrelated edits and leaves the 0600 backup in place.

### Register your own workflow

Add a workflow to `~/.sk/config.json` for personal use, or to a project's `.sk.json` to share it. Paths are relative to the file that declares them.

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
