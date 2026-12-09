# Library, manifest and sources

## A few skills installed everywhere

Loading on demand suits the long tail. For the handful you use every week, keep one manifest and let `sk` put the same skills in every agent, on every machine.

After installing the CLI, connect the repository that holds your team's skills.

```
sk setup repo https://github.com/you/skills.git
sk add vault finish-task        # installs in every agent's folder at once
sk claude                       # or: sk codex, sk opencode, sk cursor
```

`sk claude [args]` brings the skills up to date and starts Claude Code with your arguments passed through, and likewise for the others. It never holds a start up: the network gets five seconds, a problem is one line on stderr and the agent starts anyway, and when the manifest and lock file haven't changed since a start in the last ten minutes it skips the check. `"launch": {"cursor": "cursor-agent"}` in the manifest names the program when it isn't the usual one. If you start an agent directly, the `SessionStart` hook that setup installs does the same refresh.

`sk sync` is the same install by hand, with `--dry-run` to see what would change.

`sk setup` lets you pick agent profiles and prints the command that repeats your choices. Use `sk doctor discover --json` to see the executables, profiles and MCP registrations it found.

`sk add ./my-skill` imports a directory and `sk add owner/repo@pdf` imports a skill from a repository, as does a GitHub folder link (`https://github.com/owner/repo/tree/main/pdf`) or a GitLab one on any host, subgroups included (`https://gitlab.example/group/sub/repo/-/tree/main/skills`, or a `/-/blob/…/SKILL.md` link for one skill). sk fetches over HTTPS with your git credentials, and when the host asks for a login it has none for, tries again over SSH (`git@gitlab.example:group/sub/repo.git`) with your key. sk records the HTTPS URL and makes the same choice on each later fetch, so `sk update` works whichever transport answers that day. sk changes no git or ssh settings and, unless you set your own ssh command (`GIT_SSH_COMMAND`, `GIT_SSH` or `core.sshCommand`), runs ssh so it fails instead of prompting. Only `https://` links get the SSH try. An import goes into the library and its menus only; `--tier core` (or another tier) also installs it in every agent's folder, which puts its description in every session. Both work before setup and alongside a team library. `sk outdated` lists imported skills and their status. `sk update pdf` refreshes a clean copy. If you have edited it, sk asks for `--force` before replacing it.

`sk update <link>` brings every library copy of a repository's skills up to date, however they got into the library, for example `sk update https://github.com/cursor/plugins/tree/main/pstack/skills`. sk finds the library folder that holds most of those skills, at any depth, and sorts each skill into new, changed upstream, changed upstream and by you, differs (no record of where the copy came from), the same, or only in the library. It shows the diffs and asks before it writes. New skills, upstream-only changes and clean three-way merges are preselected. Anything else keeps your copy unless you choose upstream's, and copies that differ in the same files are asked about once. A skill only in the library is never touched, and files only your copy has stay. A copy namespaced as `<group>:<name>` is compared with the namespace taken off and written back with it. `--dry-run` shows the plan and the diffs. `--yes` applies only the preselected changes. The upstream commit each copy matches is kept in sk's `state.json`, and upstream's files at that commit in `~/.sk/bases`, not in the library. The next update merges against that snapshot, so it tells your edits from upstream's without fetching the old commit, even after upstream rewrote its history. `--patches` (with `--dry-run`) prints each copy's own changes against its snapshot, the way a patch series shows what a package adds to its upstream.

## A private team repo and personal skills

Give each developer Git read access to the team repository through SSH or an HTTPS credential helper. A folder such as `code-review/SKILL.md` makes the skill available on demand. To install a required skill for everyone, commit `{"skills":{"team-policy":{}}}` as `sk.json` at the repository root.

```sh
sk setup repo git@github.com:YOUR-ORG/skills.git --ref main
sk use code-review
```

Personal imports go into `~/.skills` by default. To use an existing personal folder alongside the team source, place a skill at `~/my-skills/debug-api/SKILL.md` and register the folder once.

```sh
sk init --name library --dir "$HOME/my-skills"
sk sync
sk find --local debug
sk add debug-api
```

`sk remove debug-api` removes the installation. The personal copy is still available through `sk use debug-api`. To select skills for one project, use its `.sk.local.json` and run `sk sync` there. [Project manifests](#bundles-and-project-manifests)

If a source named `team` already points to a folder, change its `dir` to `repo` and `ref` in the user manifest before syncing. In 0.4.0, `sk init --name team --repo …` retains an existing `dir`. To keep the folder too, give it its own source name and point its personal selections at that name. [Manifest example](#the-manifest)

## A second library, such as an employer's

Add each extra library as a source. Its skills appear in every agent as `<source>:<group>:<skill>`, served by the same sk server, so a second library starts no extra process.

```sh
sk source add work --repo git@github.com:YOUR-ORG/skills.git --ref main
sk source add notes --dir "$HOME/notes-skills"
sk source list
```

A running session picks up the change within five seconds. `sk source remove work` takes that library's skills out of every agent's menu, drops the skills you chose from it out of the manifest, and deletes the checkout sk made. Your folder or repository stays. Usage records about its skills carry `"source": "work"`, and spans sent to an OTLP collector carry it as `sk.source`, so a collector can route one owner's records. Run in a terminal, `sk source remove` asks whether to delete the source's records from sk's local log. Run unattended, it keeps them and says where they are. Copies already sent to a collector stay there, so delete those with the collector's own tools.

## The manifest

```json
{
  "version": 1,
  "sources": [
    { "name": "team", "repo": "https://github.com/acme/skills.git", "ref": "stable" },
    { "name": "mine", "repo": "https://github.com/you/skills.git" },
    { "name": "local", "dir": "~/skills" }
  ],
  "skills": { "vault": { "tier": "core" }, "mine:notes:journal": { "tier": "domain" } }
}
```

`sk source add <name> --repo <url>` or `--dir <folder>` adds a source (`--ref` for a branch or tag), and `init` still takes the same flags. `add` and `remove` edit the skill list and install the result straight away. If it can't be installed, the manifest goes back to what it was. A tier is `always-on`, `core` or `domain`, a label for you. `"agents": ["claude", "codex"]` limits sk to those agents and takes its links back out of the others. Without `"agents"`, sk serves Claude Code, Codex, OpenCode and Cursor. Pi is served only when named, as in `"agents": ["claude", "codex", "pi"]`: sk links skills into `$PI_CODING_AGENT_DIR/skills` or `~/.pi/agent/skills`, and writes Pi's [command extension](codemode.md#run-a-typed-command-before-the-model-replies).

## Sources are layers

The source named `library` and a source pointing at `$SKILLS_HOME` are personal. Every other source takes its alias from its manifest `name`. Source order does not affect ownership.

- A source can carry `sk.json` at its root, `{ "skills": { "deploy": { "tier": "always-on" } } }`: the skills everyone using that source gets, without listing them. Your manifest adds to those and can't remove them.
- A bare skill or bundle name selects your copy first. If only one source has it, sk selects that copy. For multiple matches, the terminal shows the full names and a pipe prints the commands.
- Use `sk add juniper:pstack` for a sourced bundle or `sk add juniper:qa:reframe` for one skill. The same names work with `sk remove`. Load one skill with `sk use juniper:qa:reframe`. An alias must be distinct from every personal group and bundle. An explicit prefix in sourced frontmatter cannot set its group.
- Imports go to a directory source, a folder of yours rather than one sk checks out from a repository. With only a team repository configured, sk adds a personal source at `$SKILLS_HOME` or `~/.skills`.
- With no sources, the one layer is the folder `SKILLS_HOME` points at, as it stands.

## Versions

`ref` is a branch or a tag. A branch moves, so `"ref": "stable"` is a channel: every sync follows it. A tag doesn't, so `"ref": "v1.4.0"` stays put. A name that is both a branch and a tag is refused, so a tag pin can't quietly become a channel. `"commit": "<sha>"` pins harder still. `"path": "~/my/checkout"` makes sk use a checkout of yours, which it will only ever fast-forward.

Beside the manifest, `manifest.lock.json` records what each source resolved to (repo, ref, branch or tag, commit) and what each skill is: its source, path, `version` (the last commit that touched it), `dirty` and `digest` (a hash of its files). Sync upgrades a legacy sourced selection to its full name and reports the change. Renaming a source also updates saved skill and bundle selections when the lock identifies one matching directory or repository and ref. `sk sync --frozen` installs exactly what the lock file says, which is how a second machine reproduces the first: any difference stops it, and it never writes the lock file. The usage log records the same version for every load.

- A checkout with uncommitted changes is left exactly as it is, and sync stops and says so. It never resets, cleans or forces.
- The checkout moves only after the whole manifest has been checked against the new commit. A manifest skill the new commit lacks stops sync, naming every one, and the agents stay on the commit they had.
- When the remote can't be reached, sync says so and goes on with the commit it has. `$SK_FETCH_TIMEOUT` (milliseconds, 30 seconds by default) bounds the wait.
- A dry run moves nothing and creates no checkout. It opens the new commit in a throwaway worktree (a throwaway clone, the first time).
- A user name or token in a remote's URL is never printed or logged.

## One skill, every harness

A skill is written once, with no wording for a particular model. What differs between harnesses is spelling, and sk handles that. A skill says what it needs under `metadata`:

```yaml
metadata:
  sk-invocation: explicit      # load only when asked for by name
  sk-paths: "src/**/*.sql"     # offer only when working on matching files
```

| Request | Claude Code, OpenCode, Pi | Cursor | Codex |
|---|---|---|---|
| `sk-invocation: explicit` | `disable-model-invocation: true` | `disable-model-invocation: true` | `agents/openai.yaml` with `policy.allow_implicit_invocation: false` |
| `sk-paths` | not mapped | `paths` | not mapped |

For Codex, sk reads `agents/openai.yaml` as YAML. An authored `policy.allow_implicit_invocation` that is `true` or `false` is kept. A file that doesn't parse, repeats a key, has a value that isn't a boolean, or puts `allow_implicit_invocation` anywhere but under `policy` is an error naming the file before sk installs the Codex copy, and the folder you wrote is never changed.

A skill that asks for nothing is a symlink in each agent's folder. One that asks gets a copy per harness, in sk's data folder, with that one change and the rest byte for byte. Each row was checked against that harness's own skills docs on 26 Nov 2026, and Pi's on 2 Dec 2026. In Pi an explicit skill still runs as `/skill:<name>`. Tool names are not mapped. A skill that carries an `overlays/` folder of per-model wording is installed as a copy without that folder, and sync says so: every agent's folder is one Cursor also reads, and Cursor runs any model. A copy nothing asks for any more is removed.

## What it touches

With a manifest you wrote by hand, sync writes only its own symlinks, in each agent's own skill folder, and keeps the list in `state.json`; `"menu"` is the one thing that writes elsewhere. `sk setup` turns `"menu"` on and installs hooks as well, listed in [What setup changes](https://github.com/ivorpad/sk/blob/main/README.md#what-setup-changes).

- It never reads, counts or touches a dot folder there (Codex's `.system`), or anything that isn't one of its links: a plugin's skills, your own folders, your own links.
- A folder already there under a skill's name **with the same files** is that skill, and counts. One with **different files** is skipped and reported. So is a different skill of that name in another folder the agent also reads (`~/.agents/skills` for Codex, OpenCode, Cursor and Pi), since the agent would list both.
- A link that hands an agent the whole library, like `~/.codex/skills/library`, is pointed out. `"exposeLibrary": false` removes it.
- With `"menu"`, the `sk` entry of each Claude profile's `mcpServers` (through `claude mcp`), OpenCode's commands folder, Codex's `plugins/cache/sk` and Cursor's `skills/sk-library` (all in [the library in every agent's own menu](menus.md)), and one table per group in Codex's `config.toml`.
- With Code Mode tasks, each task's command in Claude Code (`commands/<name>`), OpenCode, Codex and Cursor ([Code Mode](codemode.md)).
- Dangling links that aren't sk's stay unless you run `sk sync --prune`, which prints where each pointed. `"keep": ["name"]` protects one even then.
- A link of sk's that you repointed is yours from then on.

The last line of a sync says whether every agent ends up with the same skills: no skips, no different copies, no link to the whole library. A second run with nothing changed writes nothing. Any flag sync doesn't know stops it before it writes, so a mistyped `--dry-run` can't become a real run. Each time a skill arrives at an agent or its version changes, a line goes to `receipts.jsonl`.

## Where sk keeps things

| File | Location |
|---|---|
Everything sk keeps of its own is in one folder, `~/.sk` (`$SK_HOME` moves it). If you set an XDG variable, that kind of file follows it instead.

| File | Location |
|---|---|
| `config.json` (what you want) and `config.lock.json` (what sync resolved) | `$SK_MANIFEST`, else `$XDG_CONFIG_HOME/sk/config.json`, else `~/.sk/config.json` |
| `state.json` (setup's receipt, sync's links, hook records, the launcher's last refresh), `receipts.jsonl`, `usage.jsonl`, `sessions/` | `$SK_STATE`, else `$XDG_STATE_HOME/sk`, else `~/.sk` |
| Checkouts of git sources (`sources/`), per-agent copies, Code Mode packages | `$SK_DATA`, else `$XDG_DATA_HOME/sk`, else `~/.sk` |
| The library | `$SKILLS_HOME`, else `~/.skills`, unless the manifest names its sources |
| Agent folders | `$CLAUDE_CONFIG_DIR` or `~/.claude`, `$CODEX_HOME` or `~/.codex`, `$OPENCODE_CONFIG_DIR` or `$XDG_CONFIG_HOME/opencode` or `~/.config/opencode`, `~/.cursor`, `$COPILOT_HOME` or `~/.copilot`, `$GROK_HOME` or `~/.grok`, `$PI_CODING_AGENT_DIR` or `~/.pi/agent` |

Installed skills put their descriptions in every session again, which is the cost `sk` exists to avoid, so keep the list short.

## Bundles and project manifests

A bundle is a plugin folder in the library: a `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` or `.cursor-plugin/plugin.json`, or a root `plugin.json` beside `skills/`. `sk add acme` installs a bundle named `acme` as one choice, and `sk remove acme` drops it. A plugin can declare its name in `plugin.json` and ship ordinary skills under `skills/`. Existing Claude and Cursor plugin manifests and namespaced skills also work. On sync, a bundle picks up new members from the pinned source.

A repository can list required skills or bundles in `.sk.json`. A subdirectory can add its own `.sk.json`. Your user manifest applies everywhere, and `.sk.local.json` in the working directory adds local choices. Project files select from your configured library sources. For example:

```json
{"bundles":{"data-analyst":{"tier":"domain"}},"skills":{"check-schema":{"tier":"core"}}}
```

Start a harness with `sk claude` or run `sk sync`. Project selections go into that project's native skill folders. A user selection stays available outside the project. `sk sync --dry-run` names the source of each selection, including its bundle.
