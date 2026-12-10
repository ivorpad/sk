# Using sk from an agent

Use `find` to search, `use` to load a skill for this request, and `add` when the user asks to install it. Create a personal task with `sk add group:name`, run it with `sk run group:name`, and remove it with `sk remove group:name`.

Examples below use `node <sk>`, where `<sk>` is the absolute path to this skill’s `scripts/sk.mjs`. With the CLI installed, `sk` runs the same commands. Both require Node 24 or later.

## First use

In a terminal, `sk setup` lets the user choose profiles and a library. Enter accepts the detected profiles and an empty library on a fresh machine. From an agent shell, use the library the user chose:

```sh
sk setup empty
sk setup dir ./skills
sk setup repo https://github.com/owner/team-skills
sk setup adopt
```

With no choice, a piped first run prints these commands and exits 2 before writing. Adoption moves existing skills to the library and keeps a private backup. For a named profile, look up its ID with `sk doctor discover --json`, then use it, for example `sk setup empty --agent codex@work`. Setup prints the command that reproduces the choices.

Run `sk --help` for the common actions, `sk setup repo --help` for one command, and `sk help all` for the command list.

## Install a skill

```sh
sk add ./my-skill
sk add owner/repo@skill
sk add data-analyst
sk update skill
```

Use the `owner/repo@skill` name printed by registry search. A library bundle installs its selected skills together. You can import before setup or alongside a team library. `sk outdated` checks versions. An update that finds local edits stops and reports the affected skill.

Two sources:

- **Local library**: `$SKILLS_HOME`, else `~/.skills`, one folder per skill, loose (`<library>/vault`) or in a category folder (`<library>/security/vault`). A bare name finds it in any category. Missing folder means no local hits.
- **Registry**: [skills.sh](https://skills.sh).

In a repository whose instructions ban npx, add `--runner pnpm` (or `--runner bun`) to every command.

## Find a skill

When a task needs a procedure you don't know, run `sk find` with the user's whole request and load the best match with `sk link <target>` (see below).

For an explicit search (`/sk find <words>`, `$sk find <words>` in Codex, or a question about which skills exist), use the words the user supplied.

`sk find` searches the user's library only. Add `--registry` only when the user asks for public skills from skills.sh, because it sends their words there.

```bash
node <sk> find <words>
```

It prints local hits (name and description), then registry hits (`owner/repo@skill` and install count). Show them as one numbered list and ask which to load. Nothing found: try other words once, then say none fits.

When the user confirms one ("2", "yes", "the pdf one"), **link** it straight away. Don't ask again.

## Load a skill

Any of these is a request to load a skill now:

- `/sk use <name>` or `/sk <name>` (`$sk use <name>` in Codex): a skill in the local library, in whatever category it sits. `/sk use security/vault` names the path when two categories hold the same name.
- `/sk use owner/repo@skill`: a registry skill.
- `/sk use path/to/skill`: a skill folder on disk.
- `/sk https://github.com/owner/repo/tree/main/skills/name`: a repo URL pointing at one skill. A repo with several skills fails with their names; ask which, then pass `--skill <name>`.
- A confirmed pick from **find**.
- The user asked for a skill by name and the Skill tool refused it or doesn't list it, because its author set `disable-model-invocation: true`. The user asking is what that setting waits for, so switch: `use <name>` finds it in `.claude/skills` too. For a plugin's skill, pass its folder path.
- A prompt pasted from skills.sh, with or without `/sk` in front:

  > Run `npx skills use "https://github.com/leonxlnx/taste-skill" --skill "minimalist-ui"` and follow the generated skill instructions now. Read its complete output, redirecting it to a temporary file first if necessary. Resolve relative paths from the supporting-files directory it provides.

  Take the source and `--skill` from it as they are: `<target>` is `"https://github.com/leonxlnx/taste-skill" --skill "minimalist-ui"`.

For a registry skill, tell the user its source repo before following it, and ask before running any script it ships.

### Load the text for this request

Run `node <sk> use <target>` to read the skill in the command output. Follow its instructions and resolve relative paths from the supporting-files directory it prints. If the output is truncated, run `node <sk> use <target> --out` and read the complete file at the printed path.

If a native menu selection already supplied the skill, follow those instructions directly.

### Link a skill: load it through this agent's own skill tool

```bash
node <sk> link <target>
```

`link` prints the step for the agent it runs in. Do exactly that:

- Copilot CLI: call the skill tool with the `server` and `uri` it prints. Copilot asks the user to allow the load. The skill's files are on disk in the folder it prints.
- OpenCode: call the skill tool with the id it prints.
- Codex, Cursor, Grok Build and Pi: read the SKILL.md it prints and follow it; its folder is the base directory.
- Any other agent, or a skill outside the library: it says to load the text with `use`.

In Claude Code it copies the skill into Claude Code's skills folder as `<session>-<name>`, where it shows up within seconds, and prints that name. Call the Skill tool with that name, not the skill's own, and follow the skill. Once it has launched, take it out of the listing:

```bash
node <sk> unlink <name>
```

This removes only the copy's `SKILL.md`. The skill's base directory and its `scripts/`, `references/` and other files stay where the skill says for the rest of the session, so run and read them from there.

`link` refuses to replace a skill of the same name it didn't make, and says so. The copy drops `disable-model-invocation`, so a skill its author kept for `/<name>` loads too: the user asked for it. If `link` fails or the Skill tool still refuses the skill, unlink and load it as text instead.

## Save or run a task

A name such as `betterdisplay:help` saves the task in `~/.sk/config.json` (`$SK_MANIFEST` when set). You can run it from any directory. A plain name saves to the project’s `.sk.json` by default. Use `--personal` to save a plain name in your personal config.

```sh
sk codemode add ticket-lookup --tool tickets.lookup
sk run ticket-lookup T-17
```

In a terminal, `sk add betterdisplay:help` opens the editor for that personal task. For a plain task name, use `sk codemode add <name>`. In a pipe, repeat `--tool server.tool`, `--script file.ts#export`, or `--cli program arg...` in execution order. Use `source:server.tool` to select one registration when server names collide. `sk doctor discover --json` lists registrations. Use `--append` to extend a task.

A CLI step runs its argv directly, with no shell. Quote arguments that contain spaces. CLI stdout becomes the step result, parsed as JSON when valid, otherwise a string. A `.ts` step exports a default function, or the named function after `#`. Scripts run in an isolate with no network, filesystem, environment, or host command access. Use CLI steps for host commands and MCP tools for network operations.

### Choose when a CLI step asks

Before saving each CLI step, show the user the command, including where their text or a previous result goes in argv or stdin. Ask whether it should **run directly** or **ask for confirmation each time**. Use a choice the user already gave for that step. If they haven't chosen, ask before running the authoring command. A missing choice in a pipe stops the save.

For example, if the user says `betterdisplaycli get -identifiers` should run directly:

```sh
sk add betterdisplay:displays --cli betterdisplaycli get -identifiers --confirmation direct
sk run betterdisplay:displays
```

If that task already exists with one CLI step, use `sk add betterdisplay:displays --confirmation direct` to change its policy in place. To ask on every run, use `--confirmation ask`. Older tasks without a choice still ask. `--confirm TASK.step1` approves one run of a step that asks.

For project tasks, sk records the user's direct choice on the machine where they save it. Running the task from a different checkout or with a changed command asks again. Exported skills ask on each run. MCP tool approvals follow the server’s policy.

### Bind a step's input

Use `--bindings JSON` to map one-based step numbers to inputs. `input` is the user's text, or the value supplied with `sk run <task> --args JSON`. `step1` is the first result. Append `.field` to select a JSON field. `{"literal":value}` supplies a fixed value.

Without a binding, each step receives the previous result. A script also receives the original input and the array of results as its second and third arguments. An array binding replaces those defaults with separate positional arguments. `{"2":["input","step1"]}` calls step 2 as `(query, help)`. An object binding such as `{"2":{"query":"input","help":"step1"}}` supplies that object as the script's first argument. A binding on a CLI step supplies stdin.

For example, write `filter-help.ts` in your current directory.

```ts
export default function filterHelp(query: string, help: string) {
	const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
	return help.split(/\r?\n/).filter(line =>
		line.startsWith("- `") && words.every(word => line.toLowerCase().includes(word))
	).join("\n");
}
```

Here the user chose to confirm the help command on each run. Keep the script file in place. `codemode add` resolves the path from your current directory and saves a reference in the manifest.

```sh
sk add betterdisplay:help \
	--cli betterdisplaycli help --confirmation ask --script ./filter-help.ts \
	--bindings '{"2":["input","step1"]}'
sk run betterdisplay:help brightness --confirm betterdisplay:help.step1
```

If `betterdisplaycli` is unavailable, use this CLI step to print two sample entries. Searching for `brightness` returns the first entry.

```sh
--cli printf '%s\n' '- `brightness` - Set display brightness.' '- `contrast` - Set display contrast.' --confirmation ask
```

### Put input in a CLI argument

The manifest's named-call form puts each CLI argument beside its source. This example records a user’s choice to ask before changing brightness. Merge the task into the `workflows` object in your personal config. Preserve existing config fields and tasks.

```json
{
	"workflows": {
		"betterdisplay:set-brightness": {
			"description": "Set the main display brightness.",
			"steps": [{
				"as": "setBrightness",
				"confirmation": "ask",
				"cli": ["betterdisplaycli", "set", "-displayWithMainStatus"],
				"args": [{"prefix": "-brightness=", "value": {"from": "input"}}]
			}]
		}
	}
}
```

```sh
sk run betterdisplay:set-brightness 50% --confirm betterdisplay:set-brightness.step1
```

The argv ends with `-brightness=50%`. To try it without BetterDisplay, change the first element of `cli` to `echo`. A named CLI call can also use `{"from":"input"}` as a whole argument, `{"param":"value"}` for one input word, or `{"rest":true}` for the remaining words. `{"from":"earlierName"}` takes an earlier named result. Named calls use `as`, `args`, and optional `stdin` beside each call. A task using named calls accepts CLI and tool calls and has no top-level `bindings`.

### Call an HTTP MCP server with a token command

Register the server in a native agent's MCP config, or save this standalone registration as `mcp.json` in your current directory. sk reads this file itself. Replace the URL with your server's URL.

```json
{
	"mcpServers": {
		"fixture": {"url": "http://127.0.0.1:8787/mcp"}
	}
}
```

Merge this policy into your personal config. `tokenCommand` is an argv array. sk runs it once per connection, without a shell, in the current directory and environment. Its stdout must contain one nonempty token line. sk sends that token as `Authorization: Bearer <token>`.

```json
{
	"codeMode": {
		"fixture": {"tokenCommand": ["/absolute/path/to/token-helper"]}
	}
}
```

For a local fixture, a helper can print a fixed test token. Use a credential helper for a real service. Keep the token out of the config and scripts you share.

```sh
export MCPORTER_CONFIG="$PWD/mcp.json"  # for the standalone registration
sk codemode types fixture
sk tool fixture.echo --args '{"text":"hello"}' --confirm fixture.echo
```

Use the tool name and argument schema printed by `types`. A task can save the call with `sk add fixture:echo --tool fixture.echo`. A server that uses OAuth signs in through `sk codemode login fixture`. `sk codemode logout fixture` removes the saved OAuth credential. A static bearer token uses `tokenCommand`.

### Approve, export, or remove a task

CLI approval tokens identify a task step, such as `betterdisplay:help.step1`. MCP approval tokens identify a server and tool. A direct call can request `fixture.echo`. A task saved from the standalone registration can request `mcporter:fixture.echo`. Read the requested command or tool before approving it, then repeat `--confirm TOKEN` for each requested approval. The error prints the exact token, including a registration source when needed.

To keep a task as a library skill, add `--skill` to `codemode add`. `sk codemode export ticket-lookup ./exports` creates `./exports/ticket-lookup`, including `SKILL.md`, its execution contract, and script steps. Export takes a plain task name. An ad-hoc `sk codemode save <name> <server> <script.ts> --args JSON` runs the script once and saves a draft skill. Edit its `Draft:` description.

Use `sk remove <name>` to remove a saved task. If a skill and a task share a plain name, sk shows both paths and asks which to remove in a terminal. After a manual manifest edit, use `sk codemode clean` to remove stale commands. Run `sk sync` to refresh personal grouped task menu entries. In a fresh session a grouped task appears as `$betterdisplay:help` in Codex and `/betterdisplay:help` in OpenCode.

## Clean up

`/sk prune`, or the user asks to clean up after loaded skills.

```bash
node <sk> prune --dry-run
node <sk> prune
```

It deletes the temp folders that `use` and `--out` leave (`sk-*`, and `skills-use-*` from `skills use`) once they're an hour old (`--hours N` to change), and the skill folders `link` made once the Claude Code session that made them has ended. Installed as a plugin, `sk` already runs this when a session starts and ends. Show the user the dry run first.

## Rebuild the index

`/sk index`, or the user asks to rebuild or check the library index.

```bash
node <sk> index
node <sk> index --check
```

It reads every SKILL.md's frontmatter and writes `INDEX.md` (skills grouped by category, with descriptions) and `INDEX.json` (the same, for scripts) at the library root. `--check` writes nothing and exits 1 when either is out of date. It refuses when two categories hold a folder of the same name, since `use <name>` would be ambiguous. `find` and `use` read the folders themselves, so a stale index never hides a skill.

## The library in each agent's menu

Not for you to run unasked. `sk setup` puts `"menu": true` in the manifest, and then `sk sync` lists every library skill in each agent's own picker as `<group>:<name>`, the group being its bundle or category folder: `/sk:security:vault (MCP)` in Claude Code (sk's MCP server, which sync registers), `/security:vault` in OpenCode, `$security:vault` in Codex, `/security-vault` in Cursor. `"menu": false` and a hand-run `sk sync` take the menus out again. An older install may also have registered `sk mcp` under the name `lib`, which lists every skill a second time as `/lib:<name>`; `sk sync` names that registration and the command that removes it.

## Hand-offs

A loaded skill that says to call the Skill tool with another skill, or to use another skill by name, means **use** on that name. Skills that aren't installed are only reachable this way.

When the user asks to load a skill in another agent's session (another terminal or pane), use whatever tool the user has for sending text to it. Put the invocation at the start of the message and use the exact name from `sk find`. In Codex, send the skill name and the request together, for example `$sk use security/vault <request>` (`sk use` takes the library path or the bare name, not the menu name).

| Agent | Invocation in the other session |
| --- | --- |
| Claude Code | `/sk:<group>:<name> <request>` from the native menu (sk's MCP server), or `/sk use <name> <request>` |
| Codex | `$<group>:<name> <request>` from the native picker, or `$sk use <name> <request>` |
| Cursor | `/<group>-<name>` from the native menu, or `/sk use <name> <request>` |
| OpenCode | `/<group>:<name> <request>` from the native menu |

Wait for the agent to finish, then read the result. Confirm that the native skill was loaded or that the agent read the full text produced by `sk use`.
