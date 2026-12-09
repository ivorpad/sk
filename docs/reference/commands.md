# Command reference

Every sk command, grouped as `sk help all` groups them. This page is generated from the help text in `src/cli-help.ts` by `npm run docs`, so it matches `sk <command> --help` for the installed version. `sk help all` prints the same list in a terminal.

- [Library](#library)
- [Installation](#installation)
- [Saved tasks](#saved-tasks)
- [Agent launch](#agent-launch)
- [Usage](#usage)
- [Development](#development)
- [Integration](#integration)

## Library

### `sk find`

Search for a skill.

```sh
sk find <words...>
```

Searches your library. Add --registry to search skills.sh too, which sends your words there. Use --json for local results as JSON. Local results are ranked by keyword, or with TypeSafe Jev once sk ranking jev turns it on. --jev uses Jev for one search, --keyword skips it, and --context TEXT adds a task constraint for Jev.

### `sk ranking`

Show or choose how sk find ranks local skills.

```sh
sk ranking [jev [--credential env:NAME|keychain:SERVICE|op://…] | keyword]
```

Keyword is the default. jev sends each search's query and your skills' names and descriptions to TypeSafe, and reads the key from env:TYPESAFE_API_KEY. --credential reads it from another variable, the macOS Keychain or 1Password instead. Without a key, sk find warns and ranks by keyword. sk setup asks about this too.

### `sk use`

Load a skill for this request.

```sh
sk use <skill>
```

Pass a name, category/name, folder or owner/repo@skill. Use --out to save the complete prompt and get its path. Read supporting files from the directory in the prompt.

### `sk add`

Install a skill or save a task.

```sh
sk add <name>...
```

Pass a library skill, bundle, ./folder or owner/repo@skill. A repository alone opens a picker in a terminal and lists choices in a pipe. A bare name prefers your library. Use a full name such as juniper:qa:reframe for a configured source. Use --skill NAME for multiple repository entries, or --all for every one and --tier TIER for placement. Refresh an import with sk update NAME.

In a terminal, an unused group:name opens the personal task editor. To supply steps directly, use sk add <task> with --tool, --cli, or --script. Before saving a CLI step, show the user the command and where their input goes (arguments or stdin). Ask whether to run it directly or ask for confirmation each time. Use their answer, including a preference they already gave for this step. In a script, put --confirmation direct or --confirmation ask after each --cli command.

To run the single CLI step in an existing task directly, use sk add betterdisplay:displays --confirmation direct. Use --confirmation ask to ask on each run. See sk codemode add --help for bindings and examples.

### `sk remove`

Remove a saved task, skill, or bundle.

```sh
sk remove <name>...
```

Use sk remove group:name for a personal task. If a plain name identifies both a selected skill and a saved task, choose which to remove in a terminal.

### `sk sync`

Install the skills selected in the manifest.

```sh
sk sync
```

Use --dry-run for a preview, --json for a report, --frozen to require the locked revisions or --prune to also remove dangling links sync did not make.

### `sk outdated`

Check imported skills for newer revisions.

```sh
sk outdated [name...]
```

Use --json for machine-readable results.

### `sk index`

Write the library indexes.

```sh
sk index
```

Use --check to report whether the indexes are current.

### `sk init`

Configure a library source.

```sh
sk init
```

Use --dir PATH or --repo URL (--ref REF for a branch or tag), with --name NAME for another source, and --hooks to install the usage hooks. sk setup does all of this for you.

### `sk source`

List, add or remove skill sources.

```sh
sk source list | add <name> --repo <url> [--ref <ref>] | add <name> --dir <folder> | remove <name>
```

Each source's skills are listed as <name>:<group>:<skill> in every agent, served by the same sk server. Removing a source takes its skills out of every agent's menu and deletes the checkout sk made for it. Your own folder or repository stays. In a terminal it asks whether to delete the source's usage records from the local log too.

## Installation

### `sk setup`

Connect a library to your agents.

```sh
sk setup
```

In a terminal, run sk setup and press Enter to use the detected profiles and an empty library. In a pipe, choose a library above. Use --agent PROFILE[,PROFILE] to select profiles. Use --telemetry off|local|<endpoint> to choose where usage records go; it asks in a terminal and records nothing by default. In a terminal it also asks whether sk find should rank with TypeSafe Jev (sk ranking), which is off by default. Setup writes the manifest, links sk into each agent, installs its hooks, registers sk's MCP server in Claude Code and lists the library in each agent's menu. sk uninstall undoes it.

### `sk setup empty`

Start with an empty library.

```sh
sk setup empty
```

Uses ~/.skills, or SKILLS_HOME. Existing agent skills stay in place.

### `sk setup adopt`

Move existing agent skills into the library.

```sh
sk setup adopt
```

Originals get private backups. For conflicting copies, choose in a terminal or pass --resolve NAME=both|newest|skip.

### `sk setup dir`

Use a local skills folder.

```sh
sk setup dir <path>
```

### `sk setup repo`

Use a Git repository as the library.

```sh
sk setup repo <url>
```

Git is required for a repository library. Use --ref REF to select a branch or tag.

### `sk doctor`

Check agent integration.

```sh
sk doctor [command]
```

With no subcommand, check native picker and hook status. Add --json for machine-readable results.

### `sk doctor discover`

List binaries, profiles and MCP registrations.

```sh
sk doctor discover
```

Use --json for the inventory. Discovery reads configurations without launching their MCP servers.

### `sk doctor skill`

Check native picker and hook evidence for a skill.

```sh
sk doctor skill <name>
```

Use --json for machine-readable results.

### `sk update`

Refresh setup or an imported skill.

```sh
sk update [skill]
```

With no name, refresh setup. With a name, refresh that import. Use --force to replace local edits to the skill.

### `sk uninstall`

Restore files managed by setup.

```sh
sk uninstall
```

Use --profile NAME to remove one profile or --dry-run for a preview. sk uninstall --hooks, on its own, removes only the usage hooks.

### `sk skill`

Read or install the guide for coding agents.

```sh
sk skill [command]
```

### `sk skill show`

Print the agent guide from this installation.

```sh
sk skill show
```

### `sk skill write`

Write the loader skill into a folder.

```sh
sk skill write <folder>
```

An edited or foreign entry requires --force to replace.

### `sk service`

Manage the shared local MCP service.

```sh
sk service <command>
```

### `sk service install`

Install the local MCP service.

```sh
sk service install
```

Use --port PORT, --start to start it, or --dry-run for a preview.

### `sk service remove`

Remove the local MCP service.

```sh
sk service remove
```

Use --dry-run for a preview.

## Saved tasks

### `sk codemode`

Manage saved tasks and MCP tools.

```sh
sk codemode <command>
```

### `sk codemode add`

Create or edit a saved task.

```sh
sk codemode add <task>
```

Open the task editor in a terminal. In a pipe, specify the steps.

```sh
sk codemode add person --tool codex:people.lookup
sk codemode add <task> --from <source> --tool <name>
sk codemode add <task> --from <package@version> --tool <name>
```

A group:name task goes in ~/.sk/config.json (or SK_MANIFEST) and runs anywhere. Plain names go in the project's .sk.json by default. Use --personal for a personal task with a plain name, or --skill to write an executable skill to your library.

Repeat --tool SERVER.TOOL, --script FILE.ts#export, or --cli PROGRAM ARG... in execution order. CLI steps run argv directly. A script exports a default function or the named export after #. Scripts run without network, filesystem, environment, or host command access.

Before saving a CLI step, show the user the command and where their input goes (arguments or stdin). Ask whether to run it directly or ask for confirmation each time. Use their answer, including a preference they already gave for this step. In a script, put --confirmation direct or --confirmation ask after each --cli command.

Use --bindings JSON to map one-based step numbers to inputs. Paths are input, step1, step2, and optional .field selectors. An array supplies separate script arguments. For example:

```sh
sk add betterdisplay:help --cli betterdisplaycli help --confirmation ask --script ./filter.ts --bindings '{"2":["input","step1"]}'
```

This calls filter.ts's default export as (query, help). A CLI binding supplies stdin. Without a binding, a step receives the previous result. CLI stdout is parsed as JSON when valid, otherwise a string.

--cli arguments are fixed argv. For dynamic arguments, use named calls in the manifest, for example:

```sh
{"as":"set","cli":["echo","set"],"confirmation":"ask","args":[{"prefix":"-brightness=","value":{"from":"input"}}]}
```

A project’s direct choice applies in this checkout on this machine. A portable skill asks on each run. See sk skill show for personal task and HTTP tokenCommand recipes.

Use --set FIELD=VALUE for fixed tool input or --append to extend a task. A docs task can use --library NAME and --choice /owner/library. The sk add <task> --tool shortcut also saves a task.

### `sk codemode list`

List saved tasks and workflows.

```sh
sk codemode list [server]
```

### `sk codemode login`

Sign in to a registered HTTP MCP server.

```sh
sk codemode login <server>
```

For OAuth, opens the sign-in page with $BROWSER, or prints its URL, and waits up to 3 minutes for the browser to return. The registered URL must match the resource in the server's OAuth metadata. Tokens go into credentials.json in sk's state folder and refresh on their own. Check with sk codemode types <server>.

For a static bearer token, set codeMode.SERVER.tokenCommand in the personal manifest to an argv array such as ["/path/to/helper"]. The helper prints one token line. See sk skill show for a working registration.

### `sk codemode logout`

Remove the credential for this registration and URL.

```sh
sk codemode logout <server>
```

### `sk codemode export`

Export a saved task as a portable skill.

```sh
sk codemode export <task> <dir>
```

Use a plain task name. Creates <dir>/<task> with SKILL.md, its execution contract and any script steps.

### `sk codemode remove`

Remove a saved task and its native entries.

```sh
sk codemode remove <task>
```

### `sk codemode clean`

Remove stale native task entries.

```sh
sk codemode clean
```

### `sk codemode update`

Update a saved npm tool version.

```sh
sk codemode update [package|workflow]
```

Use --check to compare saved versions with the registry.

### `sk codemode apply`

Remove native registrations managed by Code Mode.

```sh
sk codemode apply
```

Use --profile NAME to select a profile or --dry-run to preview changes. Restore registrations with sk codemode undo.

### `sk codemode undo`

Restore registrations removed by apply.

```sh
sk codemode undo
```

Use --profile NAME for a partial restore or --dry-run to preview.

### `sk codemode types`

Print types for tools on the selected servers.

```sh
sk codemode types <server[,server...]>
```

Reads registered MCP servers, connects, and prints their tool input schemas. HTTP authentication uses native headers, OAuth via sk codemode login, or codeMode.SERVER.tokenCommand. See sk skill show for a standalone MCPORTER_CONFIG registration example.

### `sk codemode gen`

Generate tool bindings for a server.

```sh
sk codemode gen <server> [folder]
```

### `sk codemode save`

Run a script once and save it as a draft skill.

```sh
sk codemode save <name> <server> <script.ts> [--args JSON]
```

Records the tools the script calls. Run the saved skill with sk run <name>.

### `sk codemode run`

Run a saved workflow or a script against selected servers.

```sh
sk codemode run <workflow> | <servers> <script|workflow>
```

Use --args JSON for input and --confirm TOKEN for an approval requested by the workflow.

### `sk check`

Verify an executable skill's MCP tools and command requirements.

```sh
sk check <skill>
```

Prints ready only when every requirement holds. Otherwise it names the requirement with SK_REQUIREMENT_MISSING or SK_REQUIREMENT_UNVERIFIED, or SK_SCHEMA_DRIFT server.tool when a used tool's input schema changed.

### `sk run`

Run a saved task or executable library skill.

```sh
sk run <task> [args...]
```

Project tasks run in their project. Personal tasks from ~/.sk/config.json run anywhere, including group:name tasks. Positional words become input text. Use -- before literal arguments or --args JSON for structured input. A CLI step saved as direct runs without --confirm. For a step that asks, review the command and pass --confirm TOKEN for that run. CLI tokens are task.step1, task.step2, and so on. MCP tokens are server.tool or source:server.tool. Use the exact token printed by the error.

### `sk tool`

Inspect or invoke an MCP tool.

```sh
sk tool <server.tool> [--args JSON]
```

Use sk codemode types SERVER for tool names and argument schemas. Pass --confirm server.tool when requested. A source:server.tool reference selects one registration. HTTP bearer tokens can come from codeMode.SERVER.tokenCommand in ~/.sk/config.json. See sk skill show for the config shape.

### `sk tool list`

List available MCP tools.

```sh
sk tool list [server]
```

## Agent launch

### `sk claude`

Refresh skills and start Claude Code.

```sh
sk claude [agent arguments...]
```

### `sk codex`

Refresh skills and start Codex.

```sh
sk codex [agent arguments...]
```

### `sk opencode`

Refresh skills and start OpenCode.

```sh
sk opencode [agent arguments...]
```

### `sk cursor`

Refresh skills and start Cursor Agent.

```sh
sk cursor [agent arguments...]
```

### `sk copilot`

Refresh skills and start Copilot CLI.

```sh
sk copilot [agent arguments...]
```

### `sk grok`

Refresh skills and start Grok.

```sh
sk grok [agent arguments...]
```

## Usage

### `sk stats`

Read skill usage.

```sh
sk stats [skill]
```

Use --day YYYY-MM-DD or --json.

### `sk telemetry`

Show or choose where usage records go.

```sh
sk telemetry [off | local | otlp <endpoint>]
```

Recording is off until you choose. otlp takes --credential env:NAME|keychain:SERVICE|op://…, --auth bearer|basic|header:NAME, --read phoenix (sk stats reads Phoenix back) and --local (keep a copy for sk stats).

### `sk telemetry login`

Store the export credential.

```sh
sk telemetry login [keychain service]
```

### `sk telemetry send`

Send usage spans supplied by the hook.

```sh
sk telemetry send
```

## Development

### `sk lint`

Check skills against the authoring rules.

```sh
sk lint [folder|name]...
```

Use --all to check the library, --strict for stricter checks or --json for a report.

### `sk eval`

Run a skill's evaluation cases.

```sh
sk eval <skill>
```

Choose an agent with --agent, a recording with --replay or an output folder with --record. Flags after -- go to the agent, such as -- --permission-mode acceptEdits.

## Integration

### `sk hook`

Handle a native agent hook event on stdin.

```sh
sk hook <claude|codex|cursor|opencode|grok>
```

A prompt that is exactly /name args ($name in Codex) for an executable skill or task runs it once and returns the result as context. Grok gets it at the turn's first tool call, because it drops a prompt hook's reply. SK_DISPATCH=0 turns that off.

### `sk mcp`

Serve the library over stdio.

```sh
sk mcp
```

Use --resources to expose resources or --text for prompts with the full skill text.

### `sk link`

Load a skill through Claude Code's native Skill tool.

```sh
sk link <skill>
```

### `sk unlink`

Remove a session skill from the picker.

```sh
sk unlink <name>
```

### `sk prune`

Clean expired session copies and temporary skill files.

```sh
sk prune
```

Use --hours N to change their maximum age or --dry-run for a preview.
