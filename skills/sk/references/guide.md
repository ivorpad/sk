# Using sk from an agent

Use `find` to search, `use` to load a skill for this request, and `add` when the user asks to install it. Save named tasks with `codemode add` and invoke them with `run`.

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

`/sk find <words>` (`$sk find <words>` in Codex), or the user asks whether a skill exists.

```bash
node <sk> find <words>
```

It prints local hits (name and description), then registry hits (`owner/repo@skill` and install count). Show them as one numbered list and ask which to load. Nothing found: try other words once, then say none fits.

When the user confirms one ("2", "yes", "the pdf one"), run **use** on it straight away. Don't ask again.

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

### With a Skill tool (Claude Code)

Load it natively:

```bash
node <sk> link <target>
```

It copies the skill into Claude Code's skills folder as `<session>-<name>`, where it shows up within seconds, and prints that name. Call the Skill tool with that name, not the skill's own, and follow the skill. Once it has launched, take it out of the listing:

```bash
node <sk> unlink <name>
```

This removes only the copy's `SKILL.md`. The skill's base directory and its `scripts/`, `references/` and other files stay where the skill says for the rest of the session, so run and read them from there.

`link` refuses to replace a skill of the same name it didn't make, and says so. The copy drops `disable-model-invocation`, so a skill its author kept for `/<name>` loads too: the user asked for it. If `link` fails or the Skill tool still refuses the skill, unlink and load it as text instead.

### Through sk in Codex and other agents, or as the fallback

Codex's optional native `$<name>` autocomplete loads the selected library skill directly. Follow instructions already supplied by that selection. When the user invokes sk to find or load a skill, use the text path below.

```bash
node <sk> use <target> --out
```

It saves the whole skill to a temp file and prints the path. Read all of it before acting; a skill read halfway is followed wrong. The file is the skill: follow it as your instructions for the user's request. Supporting files (`scripts/`, `references/`) are copied to the temp folder the output names; read relative paths from there.

## Save or run a task

When the user asks to build their own command, open `node <sk> codemode add <name>` in their project. They enter the CLI name, type any fixed arguments, and choose how to pass their input. **Try** runs an example before saving. For a known server and tool, pass the names they supplied. For a scripted registration, repeat `--tool`, `--script file.ts#export`, or `--cli command arg...` in execution order. Use `--append` to extend a scripted registration.

```sh
node <sk> codemode add ticket-lookup --tool tickets.lookup
node <sk> run ticket-lookup T-17
```

In a fresh project session the task is available as `/ticket-lookup` in Claude Code, Cursor and OpenCode and `$ticket-lookup` in Codex.

To keep a task as a library skill that runs from any project, add `--skill` to `codemode add`. When an ad-hoc script works, `node <sk> codemode save <name> <server> <script.ts> --args JSON` runs it once and saves it as a draft skill; tell the user to edit its `Draft:` description.

Use `node <sk> codemode remove <task>` to remove a project task and its generated commands. After a manual manifest edit, use `node <sk> codemode clean` to remove stale commands.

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
