# Save and run a Code Mode task

In a terminal at your project root, run `sk codemode add <name>`. Pick what to run and where its input comes from. Saving writes the steps to `.sk.json` and adds the task to your agents' command pickers. [Install the sk CLI](../README.md#a-few-skills-installed-everywhere-the-sk-cli)

`sk help codemode` lists the task commands. `sk help codemode add` gives examples for an agent shell.

## Make `/orly` ask a question

If you normally type `orly ask "how aws sqs works"`, save `ask` once and supply a new question each time. With `orly` installed, run this in a fresh project.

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

This repository includes a local `tickets` MCP server. From the repository root, run `sk codemode add ticket-tools`. Choose **Add an MCP tool collection…**, then **mcporter:tickets**. Press Space on `lookup` and Enter to save. For a larger collection, toggle the tools you want or press Space on **Select All**. [Local server configuration](../config/mcporter.json)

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

For an npm MCP package, the picker lets you choose a version and tools. To start a task with a local function, select **Script function…** and enter its path, such as `format.ts#summary`. You can edit its arguments or try it before saving. [npm MCP packages](../README.md#install-an-npm-mcp-server) · [Script steps](../README.md#compose-an-ordered-task)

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
