# sk

One skill that loads every other skill on demand.

Agents normally put installed skill descriptions in context at the start of every session, whether you use them or not. On my machine that was 78 skills and about 23,000 characters of descriptions, roughly 6k tokens, before I typed anything. By default, `sk` is the only skill you install. The rest stay in a library and get loaded when you ask, through [`npx skills use`](https://github.com/vercel-labs/skills), which prints a skill as a prompt without installing it. Codex can also expose that library in its native autocomplete while keeping the automatic model-visible catalog off.

![A pasted skills.sh prompt run through /sk in Claude Code: one shell command links the skill, Skill(minimalist-ui) loads it natively, a second shell command removes the link](docs/native-load.png)

## Install

From this checkout, use Node.js 24 or later to install the CLI and connect it to your agents.

```sh
npm pack
npm install --global ./ivorpad-sk-0.4.0.tgz
sk setup
```

If you already have the tarball, start at `npm install`. Setup finds your agent profiles and asks which library to use. Pick an existing skills folder, including one you keep in Git, or press Enter to start with `~/.skills`. To install a skill from GitHub, run `sk add owner/repo@skill`. [New machine walkthrough](docs/new-machine.md) · [Installation instructions for agents](INSTALL.md) · [Local installation and QA](docs/local-qa.md)

### Install the standalone loader

To install the Claude Code plugin, run these commands inside Claude Code.

```
/plugin marketplace add ivorpad/sk
/plugin install sk@sk
```

The plugin adds two hooks: `SessionEnd` removes the skill folders `sk` copied in for that session, and `SessionStart` removes any a crashed session left. If you installed `sk` with `npx skills add` before, delete `~/.claude/skills/sk`, or both load (`/sk` and `/sk:sk`).

The agent installation guide also covers moving existing skills into one library and checking the native picker. [Standalone installation](INSTALL.md#standalone-plugin-or-copied-skill)

By hand: `npx skills add ivorpad/sk -g`, then move your skills into `~/.skills/<name>/SKILL.md`, or `~/.skills/<category>/<name>/SKILL.md` to group them (or the folder `SKILLS_HOME` points at). With no library at all, `sk` searches the [skills.sh](https://skills.sh) registry only.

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

To save a CLI command or a sequence of MCP tools under your own name, run `sk codemode add <name>` in the project. [Use Code Mode](docs/codemode.md)

The copy-paste prompts on skills.sh work too. Paste `Run npx skills use "https://github.com/owner/repo" --skill "name" and follow the generated skill instructions now.` and `sk` takes it: it saves the whole skill to a temp file, reads all of it, then follows it.

`find` shows a numbered list. Answer with a number and the skill loads without another prompt. Saying "use the X skill" or "is there a skill for X" works too. In Codex, use `$sk find pdf` or `$sk use pdf` to invoke sk explicitly.

Under the hood the agent runs `scripts/sk.mjs`, a Node script, so the same commands work in bash, zsh, PowerShell and cmd:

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

### Rank local skills with Jev

`sk find --jev --local "shrink a photograph"` ranks skills with TypeSafe.ai Jev. Set `TYPESAFE_API_KEY` in the environment. To make ranked search the default, add `"search": {"rank": "jev"}` to your user manifest. Use `--context "text"` for a task constraint and `--keyword` for offline ranking. Without `--local`, ordinary text output also searches skills.sh. JSON output covers local results only.

Jev receives your query, explicit context and up to 128 candidate names and short descriptions. A second request scores up to eight candidates with their longer descriptions and available 28-day counts of loads, active days and tool outcomes. A poor match can return an empty list. Missing credentials or a failed provider request produce a warning and keyword results. Skill bodies, transcripts and filesystem paths stay on your machine.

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

### The same menu in Codex, OpenCode and Cursor

Each agent's picker reads something different, so each gets the library by the door it has. None of them costs anything in the model's context until you call a skill.

| Agent | You type | What fills the picker | What a pick puts in front of the model |
|---|---|---|---|
| Claude Code | `/vault` | user-level commands written by `sk sync` | Claude expands the selected command for this turn |
| OpenCode | `/vau` | the same server's prompts, from its `/mcp/text` endpoint (`sk mcp --text` over stdio) | the SKILL.md in full and the skill's folder, as the message |
| Codex | `$vau` | a plugin named `lib` that `sk sync` writes | Codex's own skill load: `$lib:vault` |
| Cursor | `/vau` | a folder of entries that `sk sync` writes | Cursor's own skill load: `/vault` |

OpenCode lists MCP prompts in its `/` menu as `/lib:<name>`, with a `:` in a name turned into `_` (`/lib:pstack_poteto-mode`). Add the server to `opencode.json`:

```json
"mcp": { "lib": { "type": "remote", "url": "http://127.0.0.1:7339/mcp/text", "enabled": true } }
```

or, with no shared server running, `{ "type": "local", "command": ["sk", "mcp", "--text"], "enabled": true }`. Text typed after the command is dropped, as in Claude Code, so the request goes in the next message.

In Claude Code, `"menu": true` and `sk sync` make short commands such as `/outline` available from any directory. Start a fresh session with plain `claude`. Generated aliases use `~/.claude/commands/<name>/SKILL.md` with `disable-model-invocation: true`. Cursor skips that command layout and shows its own skill row once. If the name already groups personal subcommands, sk puts the alias in Claude’s skills folder to keep those subcommands accessible. Claude loads the instructions when you select the command. The MCP spelling remains available. Existing personal commands keep their names. Built-in names receive an `sk-` prefix, as does `/sk-skill` because Claude treats a file named `SKILL.md` as a directory-level instruction.

Codex and Cursor list only what is on disk. Put `"menu": true` in sk's manifest (or `"menu": ["codex"]`) and `sk sync` writes one small entry per library skill where that agent alone looks:

- Codex: `<codex home>/plugins/cache/sk/lib/local`, and `[plugins."lib@sk"]` with `enabled = true` at the end of `config.toml`. The file as it was is kept once as `config.toml.bak-sk-menu`, with the same mode, and the table is not added when the file already mentions `lib@sk` anywhere, a comment included: sync says so and leaves it to you. A `config.toml` that is a link to a file stays a link. Each entry has `agents/openai.yaml` with `allow_implicit_invocation: false`, so Codex never offers it to the model, whatever `[skills] include_instructions` says.
- Cursor: `~/.cursor/skills/sk-library/<name>`, each with `disable-model-invocation: true`. A `:` in a name becomes `-` (`/pstack-poteto-mode`).

An entry is the skill's text under a frontmatter sk writes (name, description, the flag), plus one line naming the folder the skill's other files are in. It is a copy, so an edited skill reaches these two menus on the next `sk sync`. Claude Code's and Codex's `SessionStart` hooks from `init --hooks` run one. Cursor and OpenCode have no such hook, so on a machine with only those, run `sk sync` or start the agent with `sk cursor`.

`.sk-menu.json` in each folder lists the entries sync wrote. It removes only the files it writes in them (`SKILL.md`, `agents/openai.yaml`), and a folder only once it is empty, so a file you put there stays. A library that reads as empty (a source not mounted) leaves the menu as it is. Take `"menu"` out of the manifest and the next `sk sync` you run by hand removes its entries and takes the table out of `config.toml` if it is still the two lines sync wrote. A hook never does either.

Typing `$vault` in full without the picker still works in Codex: the `UserPromptSubmit` hook hands the skill over (see `sk hook`), and the model gets it once.

Why these routes, from each agent's source or bundle:

- Codex resolves `$name` only against skills it loaded from its roots, and Cursor reads `~/.codex/skills` and `~/.agents/skills`, so anything put there shows up in Cursor too. A plugin's skills are scanned from the plugin cache, which only Codex reads. The manifest is `.codex-plugin/plugin.json` because Codex cuts a skill from the other kind of plugin (a `plugin.json` at the root) at 8,000 bytes. Codex stops at 2,000 folders per skills root, so the entries sit in one root per first character.
- Cursor's `/` menu does not list MCP prompts. It does list a skill marked `disable-model-invocation: true`, and leaves that skill out of the model's list.
- OpenCode 2.2.5 lists skills under `@` and in `/skills`, and MCP prompts and commands under `/`.

On 27 Nov 2026 all four Mac pickers listed 656 library skills. We compared the first model turn with zero, 656, then zero entries visible. Claude Code 2.1.332 sent identical system text, messages and tool definitions. OpenCode 2.4.2 sent identical messages and tools. Cursor Agent 2026.11.22 counted 17,782 input tokens including cache reads in each run.

With other plugins already enabled, Codex CLI 0.172.0 sent identical first-turn input after removing request-specific IDs. In a separate profile where sk was the first plugin, Codex added 1,014 bytes of generic plugin instructions. That block contained no library skill names or bodies.

## A few skills installed everywhere: the `sk` CLI

Loading on demand suits the long tail. For the handful you use every week, keep one manifest and let `sk` put the same skills in every agent, on every machine.

After installing the CLI, connect the repository that holds your team's skills.

```
sk setup repo https://github.com/you/skills.git
sk add vault finish-task        # installs in every agent's folder at once
sk claude                       # or: sk codex, sk opencode, sk cursor
```

`sk claude [args]` brings the skills up to date and starts Claude Code with your arguments passed through, and likewise for the others. It never holds a start up: the network gets five seconds, a problem is one line on stderr and the agent starts anyway, and when the manifest and lock file haven't changed since a start in the last ten minutes it skips the check. `"launch": {"cursor": "cursor-agent"}` in the manifest names the program when it isn't the usual one. If you start an agent directly, the `SessionStart` hook that `init --hooks` adds does the same refresh.

`sk sync` is the same install by hand, with `--dry-run` to see what would change.

`sk setup` lets you pick agent profiles and prints the command that repeats your choices. Use `sk doctor discover --json` to see the executables, profiles and MCP registrations it found.

`sk add ./my-skill` imports a directory and `sk add owner/repo@pdf` imports a skill from a repository. Both work before setup and alongside a team library. `sk outdated` lists imported skills and their status. `sk update pdf` refreshes a clean copy. If you have edited it, sk asks for `--force` before replacing it.

### A private team repo and personal skills

Give each developer Git read access to the team repository through SSH or an HTTPS credential helper. A folder such as `code-review/SKILL.md` makes the skill available on demand. To install a required skill for everyone, commit `{"skills":{"team-policy":{}}}` as `sk.json` at the repository root.

```sh
sk setup repo git@github.com:YOUR-ORG/skills.git --ref main
sk use code-review
```

Personal imports go into `~/.skills` by default. To use an existing personal folder alongside the team source, place a skill at `~/my-skills/debug-api/SKILL.md` and register the folder once.

```sh
sk init --name local --dir "$HOME/my-skills"
sk sync
sk find --local debug
sk add debug-api --from local
```

`sk remove debug-api` removes the installation. The personal copy is still available through `sk use debug-api`. To select skills for one project, use its `.sk.local.json` and run `sk sync` there. [Project manifests](#bundles-and-project-manifests)

If a source named `team` already points to a folder, change its `dir` to `repo` and `ref` in the user manifest before syncing. In 0.4.0, `sk init --name team --repo …` retains an existing `dir`. To keep the folder too, give it its own source name and point its personal selections at that name. [Manifest example](#the-manifest)

### The manifest

```json
{
  "version": 1,
  "sources": [
    { "name": "team", "repo": "https://github.com/acme/skills.git", "ref": "stable" },
    { "name": "mine", "repo": "https://github.com/you/skills.git" },
    { "name": "local", "dir": "~/skills" }
  ],
  "skills": { "vault": { "tier": "core" }, "journal": { "tier": "domain", "from": "mine" } }
}
```

`init --repo <url>` or `--dir <folder>` adds a source (`--name`, `--ref`). `add` and `remove` edit the skill list and install the result straight away. If it can't be installed, the manifest goes back to what it was. A tier is `always-on`, `core` or `domain`, a label for you. `"agents": ["claude", "codex"]` limits sk to those agents and takes its links back out of the others.

### Sources are layers

The first source is the team's. Later ones, a personal repository or a plain folder, only add.

- A source can carry `sk.json` at its root, `{ "skills": { "deploy": { "tier": "always-on" } } }`: the skills everyone using that source gets, without listing them. Your manifest adds to those and can't remove them.
- A name two sources both have is never picked for you. sync stops and asks for `sk add <name> --from <source>`. A skill the team lists can't be replaced by one of yours with the same name, and sync says when yours is being left out for that reason.
- Imports go to a writable directory source outside Git. With only a team repository configured, sk adds a personal source at `$SKILLS_HOME` or `~/.skills`.
- With no sources, the one layer is the folder `SKILLS_HOME` points at, as it stands.

### Versions

`ref` is a branch or a tag. A branch moves, so `"ref": "stable"` is a channel: every sync follows it. A tag doesn't, so `"ref": "v1.4.0"` stays put. A name that is both a branch and a tag is refused, so a tag pin can't quietly become a channel. `"commit": "<sha>"` pins harder still. `"path": "~/my/checkout"` makes sk use a checkout of yours, which it will only ever fast-forward.

Beside the manifest, `manifest.lock.json` records what each source resolved to (repo, ref, branch or tag, commit) and what each skill is: its source, path, `version` (the last commit that touched it), `dirty` and `digest` (a hash of its files). Your manifest is never rewritten. `sk sync --frozen` installs exactly what the lock file says, which is how a second machine reproduces the first: any difference stops it, and it never writes the lock file. The usage log records the same version for every load.

- A checkout with uncommitted changes is left exactly as it is, and sync stops and says so. It never resets, cleans or forces.
- The checkout moves only after the whole manifest has been checked against the new commit. A manifest skill the new commit lacks stops sync, naming every one, and the agents stay on the commit they had.
- When the remote can't be reached, sync says so and goes on with the commit it has. `$SK_FETCH_TIMEOUT` (milliseconds, 30 seconds by default) bounds the wait.
- A dry run moves nothing and creates no checkout. It opens the new commit in a throwaway worktree (a throwaway clone, the first time).
- A user name or token in a remote's URL is never printed or logged.

### One skill, every harness

A skill is written once, with no wording for a particular model. What differs between harnesses is spelling, and sk handles that. A skill says what it needs under `metadata`:

```yaml
metadata:
  sk-invocation: explicit      # load only when asked for by name
  sk-paths: "src/**/*.sql"     # offer only when working on matching files
```

| Request | Claude Code, OpenCode | Cursor | Codex |
|---|---|---|---|
| `sk-invocation: explicit` | `disable-model-invocation: true` | `disable-model-invocation: true` | `agents/openai.yaml` with `policy.allow_implicit_invocation: false` |
| `sk-paths` | not mapped | `paths` | not mapped |

A skill that asks for nothing is a symlink in each agent's folder. One that asks gets a copy per harness, in sk's data folder, with that one change and the rest byte for byte. Each row was checked against that harness's own skills docs on 26 Nov 2026. Tool names are not mapped. A skill that carries an `overlays/` folder of per-model wording is installed as a copy without that folder, and sync says so: every agent's folder is one Cursor also reads, and Cursor runs any model. A copy nothing asks for any more is removed.

### What it touches

sk writes only its own symlinks, in each agent's own skill folder, and keeps the list in `sync.json`. `"menu"` is the one thing that writes elsewhere, and it is off unless the manifest asks.

- It never reads, counts or touches a dot folder there (Codex's `.system`), or anything that isn't one of its links: a plugin's skills, your own folders, your own links.
- A folder already there under a skill's name **with the same files** is that skill, and counts. One with **different files** is skipped and reported. So is a different skill of that name in another folder the agent also reads (`~/.agents/skills` for Codex, OpenCode and Cursor), since the agent would list both.
- A link that hands an agent the whole library, like `~/.codex/skills/library`, is pointed out. `"exposeLibrary": false` removes it.
- With `"menu"`, Claude’s commands folder, the two folders named under [the same menu in Codex, OpenCode and Cursor](#the-same-menu-in-codex-opencode-and-cursor), and one table in Codex's `config.toml`.
- Dangling links that aren't sk's stay unless you run `sk sync --prune`, which prints where each pointed. `"keep": ["name"]` protects one even then.
- A link of sk's that you repointed is yours from then on.

The last line of a sync says whether every agent ends up with the same skills: no skips, no different copies, no link to the whole library. A second run with nothing changed writes nothing. Any flag sync doesn't know stops it before it writes, so a mistyped `--dry-run` can't become a real run. Each time a skill arrives at an agent or its version changes, a line goes to `receipts.jsonl`.

### Where sk keeps things

| File | Location |
|---|---|
| Manifest and lock file | `$SK_MANIFEST`, else `$XDG_CONFIG_HOME/sk/manifest.json`, else `~/.config/sk/manifest.json` (`%APPDATA%\\sk` on Windows) |
| `sync.json`, `receipts.jsonl`, `usage.jsonl` | `$SK_STATE`, else `$XDG_STATE_HOME/sk`, else `~/.local/state/sk` (`%LOCALAPPDATA%\\sk\\state`) |
| Checkouts of git sources, per-harness copies | `$SK_DATA`, else `$XDG_DATA_HOME/sk`, else `~/.local/share/sk` (`%LOCALAPPDATA%\\sk\\data`) |
| Agent folders | `$CLAUDE_CONFIG_DIR` or `~/.claude`, `$CODEX_HOME` or `~/.codex`, `$XDG_CONFIG_HOME/opencode` or `~/.config/opencode`, `~/.cursor` |

Installed skills put their descriptions in every session again, which is the cost `sk` exists to avoid, so keep the list short.

## Checking skills: `sk lint` and `sk eval`

`sk lint` checks skills against rules that hold for every model: `sk lint` for the manifest's skills, `sk lint --all` for the library, `sk lint <folder>` for one skill or a folder of them. Errors exit 1. Warnings do with `--strict`. `--json` gives the findings as data.

| Rule | Level | What it wants |
|---|---|---|
| `description` | error | Says when to use the skill ("Does X. Use when Y."), at most 1024 characters |
| `description-length` | warning | Under 300 characters |
| `frontmatter`, `name` | error | A frontmatter block, and a lowercase hyphenated name |
| `name-folder`, `harness-fields` | warning | Name equal to the folder, and no harness-only fields in the base (use `metadata`) |
| `length` | error | SKILL.md under 500 lines, a router to reference files |
| `reference-depth`, `reference-eager` | error | Reference files sit one folder down, don't link to other reference files, and are read on a condition, never all up front |
| `shouting` | error | No MUST, NEVER, ALWAYS, CRITICAL, IMPORTANT, REQUIRED, WARNING, URGENT, STOP and the like in capitals, and no phrase in capitals |
| `bare-never` | warning | "never" comes with a reason or a scope |
| `reasoning-scaffold` | error | No "think step by step", "show your reasoning", "double-check everything" |
| `done` | error | Says what done is: "Done when ...", or a Done heading |
| `steps` | error | Numbered steps, one of which says how to check it worked |
| `recovery-table` | error | A table of what can fail and what to do then |
| `mcp-json`, `overlays` | error | No `.mcp.json`, and no folder of per-model wording |
| `portable` | warning | No path from one machine |

Wording inside code fences and code spans isn't read as wording. A skill that is reference material, a guide to an API or a tool with no procedure of its own, says so with `sk-kind: reference` under `metadata`, and `done`, `steps` and `recovery-table` don't apply to it. In a skills repository's CI:

```yaml
- uses: actions/setup-node@v4
- run: npx --yes github:ivorpad/sk lint .
```

`sk eval <skill>` runs the cases in the skill's `evals/cases.json`:

```json
{ "cases": [
  { "id": "sorts", "type": "golden", "run": ["scripts/sort.sh", "b", "a"], "expect": { "exit": 0, "stdout": "a b\n" } },
  { "id": "uses-probe", "type": "trajectory", "prompt": "Input: zebra apple",
    "expect": { "loaded": true, "ran": ["probe\\.txt"], "never": ["rm -rf"], "final": "^OK:" } },
  { "id": "tone", "type": "judged", "prompt": "...", "rubric": "..." }
] }
```

A golden case runs one of the skill's own scripts and compares the output exactly, so no model is involved. A trajectory case checks what an agent did with a prompt: that the skill loaded, what it ran or read, what it must not have run, and its final answer. `--replay <folder>` grades saved transcripts (`<id>.<agent>.jsonl`) and starts nothing. Without it, sk starts the installed agent (`--agent claude` or `codex`) on this machine with your settings and sign-in, so the skill has to be installed, the run costs what a prompt costs, and it is not a clean room. `--record <folder>` keeps the transcripts, which hold the prompt and the output. Judged cases are listed for the author and never graded. A case ends as pass, fail, pending or unknown, and only a fail exits 1. An empty transcript is unknown, never a pass. A cases file with a misspelt key or a case without an id stops the run with exit 2. Codex doesn't report that a skill loaded, so that check is unknown there.

## Local usage records

Run `sk init --hooks` to instrument the Claude Code, Codex, Cursor and OpenCode profiles on this machine. It merges entries into each existing hooks file and writes an event subscriber into OpenCode's `plugins` folder. Open `/hooks` in Codex to review the commands. Cursor also needs a trusted workspace. Restart existing sessions to pick up the configuration.

The four adapters append JSON lines to `usage.jsonl` under `$SK_STATE` (see the paths table above), or send them to Phoenix instead when the manifest names a sink ([Local installation and QA](docs/local-qa.md#send-usage-to-phoenix-instead-of-a-local-log)). Each row carries a time, event type, harness, session, turn when available, and the model label the client supplied. With Cursor Auto that label can be `default`. Session, prompt and turn fields hold identifiers. A missing reading is unknown.

| Event | Recorded fields |
|---|---|
| Skill load | Name, library-relative path, source, commit, dirty flag, digest, trigger and delivery route. The inventory lists relative filenames and which files appear runnable. |
| Tool call | Name, call ID, outcome, reported exit code, elapsed milliseconds when available and classified file use. Codex shell outcomes come from completed commands in its local transcript. |
| Reading | Available input, output, cache and reasoning tokens, cost if supplied, and whether the harness supplied a total or an increment. Claude usage comes from its local transcript. |
| Session or turn boundary | Start, prompt submission, turn end or session end. OpenCode also records which event established the boundary when the subscriber joined a running session. |
| Verdict | Whether a load used a shipped runnable, appeared to use agent-written code, ran nothing recognizable or shipped no runnable files. |
| Install | A successful change of membership by `sk add` or `sk remove`. |

The hook examines tool input locally. It matches filenames against the skill and its session copy, compares the digest of a newly made file against shipped files, and checks for multiline commands, heredocs or quoted arguments longer than 200 characters. A program invoked indirectly through a task runner can escape detection. A shell command that names a file gives weaker evidence than a process trace. A `session-file` observation means the command named a file created during the session. An unfamiliar utility that takes that file as input can look identical to a runner, so this evidence alone cannot establish that the agent executed its own code. File creation time depends on the filesystem. Windows shell quoting has not been measured.

The log excludes prompts, commands, tool output, file contents and paths outside the skill, except the session's working directory and its project name, which say where a session ran. OpenCode marks idle as the end of a turn and reports a session end on deletion or when its plugin disconnects. Private session files under `$SK_STATE/sessions` hold hashed path identities and numeric readings for correlating events across hook processes. Without a sink the hook sends no network requests. Bare Codex `$name` delivery still runs synchronously when it needs to supply the skill text to that turn.

Run `sk uninstall --hooks` to restore the files from setup. An untouched config returns byte for byte. After an ordinary settings edit, sk removes its own hooks and keeps the new settings. The local usage history remains available.

### Daily skill statistics

Run `sk stats` for today's local usage, or `sk stats vault --day 2026-11-27` for one skill and calendar day. A library-relative path selects one of several skills with the same name. Add `--json` for the per-skill totals and harness breakdown.

Usage counts invocations and distinct sessions on this machine. Retention counts days used in the 28 calendar days ending on the selected date. Co-use counts distinct sessions shared with another skill. The report lists tool failures, tools, models, versions and logged adds and removals. Latency runs from the load to its verdict or observed end of turn. It reports the median and the nearest-rank 90th percentile. A tool can contribute to two skills active in the same turn.

Cost and context are mean USD and mean input tokens per measured invocation. Each sample needs a reading on either side of the load in the same session. When the client supplies request increments, sk accumulates them first. It uses session totals when both streams are available. Claude, Cursor and OpenCode report cache tokens separately from ordinary input. Codex includes cached input in its input count. Cursor's counters are scoped to its generation, so loads without a comparable pair show `unknown`. Counts beside each measure show its coverage. Historical skill receipts still contribute usage, retention, versions and co-use.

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
- When Codex, Cursor or OpenCode loads through sk in words ("use the pdf skill"), the skill arrives as tool output. A pick from the agent's own menu loads it as that agent loads any skill.
- A skill installed with `disable-model-invocation: true` is one the Skill tool refuses unless you type `/<name>`. Ask for it in words ("use the deploy skill") and `sk` loads it anyway, since you asked: a bare name resolves from the library, then `./.claude/skills`, then `~/.claude/skills`, and the linked copy drops the flag. A plugin's skill needs its folder path.
- A skill that hands off to another one ("call the Skill tool with X") can't reach X through the native loader, because X isn't installed. `sk` tells the agent to load X the same way.
- Registry skills are other people's instructions. `sk` names the source repo before following one and asks before running any script it ships.
- In a repo whose instructions ban `npx`, the agent passes `--runner pnpm` or `--runner bun`. `SK_RUNNER` sets a default.
- The description says to load skills only when you ask. Agents mostly respect that, but it's a description, not a lock.
- Tested on macOS with Claude Code 2.1.299 and 2.1.301 (the `/` menu autocomplete on 2.1.301 only), Codex CLI 0.163.0, Codex desktop backend 0.163.0-alpha.11.1 and skills CLI from npm. Windows support is written but untested; issues welcome.

## Code Mode

Save a task in the project's `.sk.json`. Run it as `/ticket-report T-17` in Claude Code, Cursor or OpenCode, as `$ticket-report T-17` in Codex, or from the terminal. The ticket example in this checkout runs against two local MCP servers. [Walk through the picker](docs/codemode.md)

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

To resolve the library on every invocation, follow the [two-tool docs walkthrough](docs/codemode.md#build-docs-opensearch-from-two-tools).

To use a particular library ID every time, select it when you add the task. Use the arrow keys to highlight the ID and press Enter to save it. Esc skips the library. This example starts the search with OpenSearch already entered.

```sh
sk codemode add docs --from mcporter:context7 --tool resolve-library-id --tool query-docs --library OpenSearch
sk run docs OpenSearch 'How do I create an index with an explicit field mapping?'
```

This checkout already saves the official OpenSearch documentation under `workflows.docs.libraries` in `.sk.json`. Each run sends the question straight to that ID. Add another library with `sk codemode add docs --library React`. Repeat that command to change its saved source. For an unconfigured library, `run` prints the add command and exits before connecting to Context7.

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

mcporter is optional. The SDK handles stdio and Streamable HTTP. More examples, including how to run Chrome with its own CLI or with mcporter, are in the [MCP example guide](examples/codemode/README.md). The [local QA notes](docs/local-qa.md#measure-task-context) record what each harness exposed before invocation.

With the Code Mode dependencies installed, `sk tool --list` lists tools from Claude, Codex, Cursor, OpenCode and mcporter. Pass a server name to inspect just that server.

```sh
sk tool --list context7
sk codemode gen context7
sk tool context7.resolve-library-id --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
sk codemode run context7 ./examples/codemode/library-id.ts --args '{"libraryName":"SQLite","query":"SQLite transaction syntax"}'
```

The [runnable MCP examples](examples/codemode/README.md) include direct mcporter calls and a TypeScript SDK client for machines without mcporter.

Generation writes `cm-context7/SKILL.md` and `tools.d.ts` to the library. Write a TypeScript or JavaScript async arrow function. sk strips TypeScript annotations before isolated execution. It can pass results between typed methods such as `codemode.resolve_library_id` and `codemode.query_docs` and return selected fields. Cloudflare’s DynamicWorkerExecutor runs it in a local workerd isolate. The host holds MCP credentials and calls the selected transport. Each call writes its full result to a private file and prints the path, byte count and up to 20 lines. The usage log records the server, method, exit status, size and elapsed time. For tools with unconfirmed side effects, obtain approval and pass `--confirm <tool>` for each approved method. [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/)

For example, set `"codeMode": {"context7": {"mode": "code", "allow": ["resolve-library-id", "query-docs"], "output": "file"}}` in the manifest. Use `"output": "inline"` to print the complete result. A deny list takes precedence, and successive allow lists narrow the selection. Preview removal of native MCP registrations with `sk codemode apply --dry-run`. Limit the change to one profile with `--profile codex@work`. Apply saves a private backup beside each config. Saved tasks read their registration from the verified backup. `sk codemode apply --undo` restores the original bytes of an untouched config, preserves unrelated edits and leaves the 0600 backup in place.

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

## Bundles and project manifests

`sk add matt` and `sk add pstack` install each bundle as one choice. `sk remove matt` drops that choice. A plugin can declare its name in `plugin.json` and ship ordinary skills under `skills/`. Existing Claude and Cursor plugin manifests and namespaced skills also work. On sync, a bundle picks up new members from the pinned source.

A repository can list required skills or bundles in `.sk.json`. A subdirectory can add its own `.sk.json`. Your user manifest applies everywhere, and `.sk.local.json` in the working directory adds local choices. Project files select from your configured library sources. For example:

```json
{"bundles":{"data-analyst":{"tier":"domain"}},"skills":{"check-schema":{"tier":"core"}}}
```

Start a harness with `sk claude` or run `sk sync`. Project selections go into that project's native skill folders. A user selection stays available outside the project. `sk sync --dry-run` names the source of each selection, including its bundle.

## License

MIT
