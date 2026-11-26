# sk

One skill that loads every other skill on demand.

Agents normally put installed skill descriptions in context at the start of every session, whether you use them or not. On my machine that was 78 skills and about 23,000 characters of descriptions, roughly 6k tokens, before I typed anything. By default, `sk` is the only skill you install. The rest stay in a library and get loaded when you ask, through [`npx skills use`](https://github.com/vercel-labs/skills), which prints a skill as a prompt without installing it. Codex can also expose that library in its native autocomplete while keeping the automatic model-visible catalog off.

![A pasted skills.sh prompt run through /sk in Claude Code: one shell command links the skill, Skill(minimalist-ui) loads it natively, a second shell command removes the link](docs/native-load.png)

## Install

On Claude Code, as a plugin:

```
/plugin marketplace add ivorpad/sk
/plugin install sk@sk
```

The plugin adds two hooks: `SessionEnd` removes the skill folders `sk` copied in for that session, and `SessionStart` removes any a crashed session left. If you installed `sk` with `npx skills add` before, delete `~/.claude/skills/sk`, or both load (`/sk` and `/sk:sk`).

To also move your other skills into the library, or on any other agent, tell your agent:

```text
Follow https://raw.githubusercontent.com/ivorpad/sk/main/INSTALL.md
```

It installs `sk` only where it's missing, moves your other skills into one library folder after showing you the list and backing them up, and checks the result. It covers Claude Code's `/` autocomplete and Codex's optional `$` autocomplete. [INSTALL.md](INSTALL.md) has the steps.

By hand: `npx skills add ivorpad/sk -g`, then move your skills into `~/.skills/<name>/SKILL.md`, or `~/.skills/<category>/<name>/SKILL.md` to group them (or the folder `SKILLS_HOME` points at). With no library at all, `sk` searches the [skills.sh](https://skills.sh) registry only.

Needs Node 18 or later, which you already have if `npx` works. macOS, Linux and Windows.

## Use

```
/sk find pdf                     # local library first, then skills.sh
/sk use pdf                      # $SKILLS_HOME/pdf, or $SKILLS_HOME/<category>/pdf
/sk use anthropics/skills@pdf    # straight from the registry
/sk prune                        # remove what loaded skills left on disk (automatic with the plugin)
/sk index                        # write INDEX.md and INDEX.json from the library's frontmatter
/vau                             # Claude Code: pick /lib:vault (MCP) from the / menu (needs the MCP server below)
$vault                           # Codex: pick the native library skill (needs the Codex setup below)
```

The copy-paste prompts on skills.sh work too. Paste `Run npx skills use "https://github.com/owner/repo" --skill "name" and follow the generated skill instructions now.` and `sk` takes it: it saves the whole skill to a temp file, reads all of it, then follows it.

`find` shows a numbered list. Answer with a number and the skill loads without another prompt. Saying "use the X skill" or "is there a skill for X" works too. In Codex, use `$sk find pdf` or `$sk use pdf` to invoke sk explicitly.

Under the hood the agent runs `scripts/sk.mjs`, a dependency-free Node script, so the same commands work in bash, zsh, PowerShell and cmd:

| You ask for | `node sk.mjs ...` does |
| --- | --- |
| `find <words>` | scores each local skill's name and description against the words, then runs `npx skills find <words>` |
| `use <name>` | the prompt `npx skills use <folder>` would print, built by `sk` itself from `<library>/<name>` or `<library>/<category>/<name>`, or the skill in `.claude/skills` when the library has none. No runner or network involved. Two categories with the same name: pass `<category>/<name>` |
| `use owner/repo@skill` | `npx skills use owner/repo@skill` |
| `link <target>` | Claude Code only: the library folder, or the registry skill fetched with `skills add --copy`, copied into `~/.claude/skills/<session>-<name>` (the first 8 characters of the session id) without `disable-model-invocation`, so sessions loading the same skill don't share a folder. Refuses to replace a skill it didn't make |
| `unlink <name>` | deletes the copy's `SKILL.md`, so it leaves the listing. Its other files stay at the paths the Skill tool gave it until the session ends |
| `prune [--hours N] [--dry-run]` | deletes `sk-*` and `skills-use-*` temp folders older than N hours (default 1), and `link` copies whose Claude Code session (`CLAUDE_PID`) has ended. The plugin's hooks run it with `--hook` |
| `mcp [--resources]` | an MCP server on stdio listing each library skill as a prompt, for `/` autocomplete in Claude Code. `--resources` lists them for the `@` menu too, and `use` and `link` drop the `@lib:` prefix that inserts |
| `index [--check]` | writes `INDEX.md` (by category, with descriptions) and `INDEX.json` at the library root from each SKILL.md's frontmatter; `--check` exits 1 when they're stale |
| `use <url> --skill <name>` | `npx skills use <url> --skill <name>` |
| any `use` with `--out` | the same, saved whole to a temp file whose path it prints |

You can run it yourself too: `node <sk folder>/scripts/sk.mjs find pdf`, where the folder is `~/.claude/skills/sk` after `npx skills add`, or `skills/sk` in the plugin's install folder.

`skills use` copies the skill's `scripts/` and `references/` to a temp folder and says where, so relative paths in the skill still resolve.

### Autocomplete in Claude Code

Claude Code has no argument completion for skills: after `/sk use ` it shows the `argument-hint` and nothing else. It does list MCP prompts in the `/` menu, and it matches what you type anywhere in the name. So `sk mcp` serves each library skill as a prompt, and typing `/vau` offers `/lib:vault (MCP)` with the skill's description. Pick it and the agent loads the skill the way `/sk use vault` does.

```
claude mcp add -s user lib -- node /absolute/path/to/skills/sk/scripts/sk.mjs mcp
```

Your agent can do this for you. The install prompt above has the step, and it asks before it edits your Claude Code config.

Don't name the server `sk`. Every entry carries the server name, so typing `/sk` would list the whole library under the real `/sk`. A plugin install keeps a copy in `plugins/cache/sk/sk/<version>/` that moves on every update, so don't point at it. Point at the plugin's marketplace checkout, `plugins/marketplaces/sk/skills/sk/scripts/sk.mjs` inside your config folder (`~/.claude`, or `$CLAUDE_CONFIG_DIR` when set). It has no version in its path, and `/plugin marketplace update sk` updates it in place. An `npx skills add` copy or your own checkout works too.

Open a new Claude Code session after adding it. `claude mcp add` writes to `$CLAUDE_CONFIG_DIR/.claude.json` when that variable is set and `~/.claude.json` when it isn't, so for a second profile put `CLAUDE_CONFIG_DIR=<its folder>` in front. Until a session has the server, `/vau` answers `Unknown command`.

Text typed after the name is dropped. Claude Code only passes it to arguments a prompt declares, and these declare none, so `/vault fix this pdf` loses `fix this pdf`. Say what you want in the next message.

The server reads the library folders, not `INDEX.json`, and checks them every 5 seconds, so a skill added mid-session shows up without a restart. It leaves out the library's own copy of `sk`, since `/sk` is already there, and tells two skills with the same folder name apart by category (`security-vault`). That the `/` menu matches a bare `vau` against `lib:vault` is what Claude Code 2.1.301 does, not something it documents.

`mcp --resources` also lists the library in the `@` menu, where `/sk use @lib:vau` offers `@lib:vault`. You have to type the `lib:`. Claude Code ranks files by their position in the file list (the best file scores 0) and resources by a separate fuzzy score with 0.15 added, so with a bare `@vault` the files that fuzzy-match sort above the skills and Tab picks the first of them. File matching needs every typed character in the path, and paths have no `:`, so `@lib:vau` returns the library only. It's off by default. While a server that lists resources is connected, Claude Code adds three resource tools to every session (`ListMcpResourcesTool`, `ReadMcpResourceTool`, `ReadMcpResourceDirTool`), and the skill names start turning up in plain `@` searches too.

### Autocomplete in Codex

Codex's desktop app and terminal CLI complete native skills after `$`. Link the library into `<codex home>/skills/library`, then set this in `<codex home>/config.toml` (`<codex home>` is `$CODEX_HOME`, else `~/.codex`):

```toml
[skills]
include_instructions = false
```

The picker still lists the library, but the setting suppresses the automatic model-visible skills catalog. Type `$vault`, select Vault, and add your request in the same message. Codex loads the selected skill directly from the library; this path does not run `sk use` or need the MCP server. For search and registry skills, keep using sk.

Turning off the catalog also hides sk's description from the model. The [Codex install steps](INSTALL.md#codex-autocomplete) add a one-line pointer to sk in your global `AGENTS.md` so worded requests still work. They also cover preserving config, checking both pickers and verifying catalog suppression in a fresh conversation. Earlier catalog messages stay in existing conversation history.

The pickers were checked on macOS with CLI 0.163.0 and desktop backend 0.163.0-alpha.11.1. Codex scans deeper than sk's library search, so nested examples and duplicate names may also appear. Check the path when choosing between them.

## A few skills installed everywhere: `sk sync`

Loading on demand suits the long tail. For the handful you use every week, list them in one manifest and `sk sync` links them into each agent's own skill folder:

```json
{ "version": 1, "skills": { "vault": { "tier": "always-on" }, "finish-task": { "tier": "core" } } }
```

The manifest is `~/.config/sk/manifest.json`, or `$SK_MANIFEST`, or `--manifest <file>`. A tier is `always-on`, `core` or `domain`. It is a label for you; every listed skill gets installed.

```
node <sk folder>/scripts/sk.mjs sync --dry-run   # print what would change
node <sk folder>/scripts/sk.mjs sync             # do it
```

Each skill becomes a symlink to its library folder, written once and only where an agent can't already see it. Claude Code reads `~/.claude/skills`. OpenCode and Cursor read that folder too, so one link there serves all three, and their own folders stay empty. Codex needs nothing when `~/.codex/skills/library` already links the whole library. Without that link it gets its own under `~/.codex/skills`, and Cursor, which reads that folder as well as Claude's, then finds the skill in both.

sync also removes dangling symlinks from the four agent folders, printing where each pointed, and the links it made for skills you later take out of the manifest. It keeps those links and their targets in `~/.local/state/sk/sync.json`, and a link that no longer points where sync pointed it is yours. It never replaces a folder or a live link it didn't make: a name that is already taken is reported and skipped. To keep a dangling link, such as one whose target sits on a disk that isn't always mounted, name it in the manifest: `"keep": ["terminal-browser"]`. A second run with nothing changed writes nothing. Any flag it doesn't know stops it before it writes, so a mistyped `--dry-run` can't become a real run.

After a sync the manifest also records, per skill, its library `path`, `version` (the last commit that touched the skill), `dirty` (it has uncommitted changes, or no commit) and `digest` (a hash of the files git tracks or would track, read through links, so an ignored `__pycache__` changes nothing). A skill folder that links into another checkout gets that checkout's commit. The links point at the working tree, so `version` describes the skill at the last sync, and `digest` is what tells two uncommitted states apart. Each time a skill arrives at an agent or its version changes, a line goes to `~/.local/state/sk/receipts.jsonl` with the skill, version, digest and agent. `$SK_STATE` moves that folder.

Installed skills put their descriptions in every session again, which is the cost `sk` exists to avoid, so keep the list short. A skill with `disable-model-invocation: true` keeps it: the link is the library folder itself, so on Claude Code it shows up as a `/` command and stays out of the model's list.

## Which skills get used: `sk hook`

Off unless you add it. `sk hook` is what an agent's hook runs to log a skill load: one line in `~/.local/state/sk/usage.jsonl` (`$SK_STATE` moves it) with the skill, its version and whether you typed it or the agent chose it.

```json
{"ts":"2026-11-26T18:58:07.412Z","agent":"claude","skill":"uncomplect","path":"review/uncomplect","source":"library","version":"e4e6dcef…","dirty":false,"digest":"a75f58f08580d94d","trigger":"agent","via":"skill-tool","session":"…","prompt":"…"}
```

`trigger` is `user` or `agent`. `via` says how it arrived: `slash` (you typed `/name`), `lib` (you picked it from the `lib` menu), `sk` (`/sk use name` linked it), `skill-tool` (the model called the Skill tool) or `dollar` (`$name` in Codex). `version`, `dirty` and `digest` are read from the skill's folder at that moment, the same way `sync` stamps them. `source` is `library`, `user` (a skill folder outside the library, such as a project's `.claude/skills`, whose version is that project's commit), `plugin` or `unknown` (built into the agent). The last two are logged by name with no version. `session` and `prompt` are the agent's own ids, and a skill is logged once per prompt, unless two hooks for the same prompt run at the same instant.

The hook reads the prompt to find `$name` in Codex and reads the working folder to find a project skill. Neither is written anywhere, nor are the arguments you typed after the name. It prints nothing and always exits 0, so it can't block or change a session. A failure adds a line with the time, agent, event and error code to `hook-errors.log` beside the usage file.

Claude Code, in `~/.claude/settings.json` (merge into the `hooks` you have):

```json
{
  "hooks": {
    "PostToolUse": [{ "matcher": "Skill", "hooks": [{ "type": "command", "command": "node /absolute/path/to/skills/sk/scripts/sk.mjs hook claude" }] }],
    "UserPromptExpansion": [{ "hooks": [{ "type": "command", "command": "node /absolute/path/to/skills/sk/scripts/sk.mjs hook claude" }] }]
  }
}
```

Codex, in `~/.codex/hooks.json`, then open `/hooks` in Codex and trust it, since Codex skips a hook it hasn't seen you approve:

```json
{ "hooks": { "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /absolute/path/to/skills/sk/scripts/sk.mjs hook codex" }] }] } }
```

In Codex the prompt is all a hook gets, so every `$name` that is a skill's folder or frontmatter name counts as a load, including a `$commit` in pasted shell text when you have a skill called `commit`. What it can't see: a skill Codex's model picks without a `$name` (Codex has no event for it), a skill that arrives as text through `sk use --out`, a Skill call Claude Code refuses, and anything in Cursor or OpenCode. Checked with Claude Code 2.1.332 and Codex CLI 0.171.0.

## Why not just `npx skills use`

`sk` calls `npx skills@1.9.0 use` for a registry skill and builds the same prompt itself for a library one, so the skill still isn't installed. The release is pinned, and a runner that hasn't answered in 90 seconds (`$SK_RUNNER_TIMEOUT`, in milliseconds) is stopped with an error instead of hanging the agent. What it adds:

- Finding. `skills use` needs the exact `owner/repo@skill` or path. `/sk find` searches your library and skills.sh and you answer with a number, and "use the pdf skill" works because `sk` is the one description the agent always sees.
- Short names. `/sk use pdf` means `$SKILLS_HOME/pdf`.
- A native load on Claude Code. `skills use` gives the agent the skill as Bash output. `sk` links it, launches it through the Skill tool, then unlinks it.
- Whole skills. `--out` writes the output to a file the agent reads in full, so a long `SKILL.md` isn't cut off in tool output.
- Cleanup. `skills use` leaves `skills-use-*` folders in the temp directory. `sk prune` and the plugin's hooks delete them.
- Hand-offs. A skill that calls another uninstalled skill gets it loaded the same way.

If you already know the source and your agent has no Skill tool, plain `npx skills use` gets you most of the way. `sk` earns its place in finding skills, loading them natively on Claude Code and leaving nothing behind.

## What stays on disk, and when it goes

On Claude Code, `link` copies the skill to `~/.claude/skills/<session>-<name>`, where `<session>` is the first 8 characters of the session id. `unlink` runs right after the Skill tool launches it and deletes only that copy's `SKILL.md`. From then on no session lists the skill, but its `scripts/`, `references/` and other files stay at the paths the skill was given. They stay until a prune removes the folder:

- With the plugin, the `SessionEnd` hook prunes that session's folders when it ends, which covers exiting, `/clear` and switching away with `/resume`. The `SessionStart` hook catches folders from sessions that crashed.
- Installed with `npx skills add`, there are no hooks, so folders stay until you run `/sk prune`. It skips any folder whose session is still running.
- A skill that is only a `SKILL.md` leaves nothing behind: `unlink` removes its folder at once.

A session resumed after its `SessionEnd` hook ran has lost those files. Load the skill again.

The temp folder a registry skill is fetched into is deleted as soon as `link` has copied it. Temp folders from `use` and `--out` (`sk-*`, `skills-use-*`) are pruned once they're an hour old (`--hours N` to change), by the `SessionStart` hook or `/sk prune`.

## Things to know

- On Claude Code, `sk` loads skills natively. It copies the skill into `~/.claude/skills`, which Claude Code watches, calls the Skill tool, then deletes the copy's `SKILL.md`. You see the usual `Skill(name)` launch and nothing stays listed, while `scripts/` and `references/` stay reachable for the session. That the Skill tool accepts a skill added mid-session is observed behavior (Claude Code 2.1.299), not documented. If it stops working, `sk` falls back to the text load.
- As a plugin, the skill is `/sk:sk`, since Claude Code prefixes plugin skills with the plugin name. Asking in words ("use the pdf skill") works either way.
- When Codex or another agent loads through sk, the skill arrives as tool output. With Codex's optional native autocomplete, picking `$<name>` loads the library skill directly instead.
- A skill installed with `disable-model-invocation: true` is one the Skill tool refuses unless you type `/<name>`. Ask for it in words ("use the deploy skill") and `sk` loads it anyway, since you asked: a bare name resolves from the library, then `./.claude/skills`, then `~/.claude/skills`, and the linked copy drops the flag. A plugin's skill needs its folder path.
- A skill that hands off to another one ("call the Skill tool with X") can't reach X through the native loader, because X isn't installed. `sk` tells the agent to load X the same way.
- Registry skills are other people's instructions. `sk` names the source repo before following one and asks before running any script it ships.
- In a repo whose instructions ban `npx`, the agent passes `--runner pnpm` or `--runner bun`. `SK_RUNNER` sets a default.
- The description says to load skills only when you ask. Agents mostly respect that, but it's a description, not a lock.
- Tested on macOS with Claude Code 2.1.299 and 2.1.301 (the `/` menu autocomplete on 2.1.301 only), Codex CLI 0.163.0, Codex desktop backend 0.163.0-alpha.11.1 and skills CLI from npm. Windows support is written but untested; issues welcome.

## License

MIT
