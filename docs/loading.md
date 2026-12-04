# How sk loads a skill

![A pasted skills.sh prompt run through /sk in Claude Code: one shell command links the skill, Skill(minimalist-ui) loads it natively, a second shell command removes the link](native-load.png)

The copy-paste prompts on skills.sh work too. Paste `Run npx skills use "https://github.com/owner/repo" --skill "name" and follow the generated skill instructions now.` and `sk` takes it: it saves the whole skill to a temp file, reads all of it, then follows it.

`find` shows a numbered list. Answer with a number and the skill loads without another prompt. Saying "use the X skill" or "is there a skill for X" works too. In Codex, use `$sk find pdf` or `$sk use pdf` to invoke sk explicitly.

Under the hood the agent runs `scripts/sk.mjs`, a Node script, so the same commands work in bash, zsh, PowerShell and cmd:

| You ask for | `sk ...` does |
| --- | --- |
| `find <words>` | scores each local skill's name and description against the words, then runs `npx skills find <words>` |
| `use <name>` | the prompt `npx skills use <folder>` would print, built by `sk` itself from `<library>/<name>` or `<library>/<category>/<name>`, or the skill in `.claude/skills` when the library has none. No runner or network involved. Two categories with the same name: pass `<category>/<name>` |
| `use owner/repo@skill` | `npx skills use owner/repo@skill` |
| `link <target>` | Claude Code only: the library folder, or the registry skill fetched with `skills add --copy`, copied into `~/.claude/skills/<session>-<name>` (the first 8 characters of the session id) without `disable-model-invocation`, so sessions loading the same skill don't share a folder. Refuses to replace a skill it didn't make |
| `unlink <name>` | deletes the copy's `SKILL.md`, so it leaves the listing. Its other files stay at the paths the Skill tool gave it until the session ends |
| `prune [--hours N] [--dry-run]` | deletes `sk-*` and `skills-use-*` temp folders older than N hours (default 1), and `link` copies whose Claude Code session (`CLAUDE_PID`) has ended. The plugin's hooks run it with `--hook` |
| `mcp [--resources]` | the stdio server sync registers in Claude Code as `sk`: one prompt per library skill, named `<group>:<name>` (`/sk:security:vault`). `--resources` lists them for the `@` menu too |
| `index [--check]` | writes `INDEX.md` (by category, with descriptions) and `INDEX.json` at the library root from each SKILL.md's frontmatter; `--check` exits 1 when they're stale |
| `use <url> --skill <name>` | `npx skills use <url> --skill <name>` |
| any `use` with `--out` | the same, saved whole to a temp file whose path it prints |

You can run it yourself too: `node <sk folder>/scripts/sk.mjs find pdf`, where the folder is `~/.claude/skills/sk` after `npx skills add`, or `skills/sk` in the plugin's install folder.

`skills use` copies the skill's `scripts/` and `references/` to a temp folder and says where, so relative paths in the skill still resolve.

## Rank local skills with Jev

`sk find` ranks local skills by keyword. TypeSafe Jev ranks them by what each skill is for, but it sends your query and your skills' names and descriptions to TypeSafe, so it stays off until you turn it on. `sk setup` asks, or run `sk ranking`. The key is read from `TYPESAFE_API_KEY` unless you point sk elsewhere:

```sh
sk ranking jev                                      # turn Jev on, key from TYPESAFE_API_KEY
sk ranking                                          # what sk find uses now, and whether the key is there
sk ranking jev --credential keychain:typesafe       # read the key from the macOS Keychain
sk ranking jev --credential op://API\ Keys/TypeSafe/credential
sk ranking keyword                                  # back to keyword only
```

`--credential` takes `env:NAME`, `keychain:SERVICE` or an `op://` reference, never the key itself. The choice is saved as `"search"` in your user manifest. For one search, `--jev` uses Jev and `--keyword` skips it. `--context "text"` adds a task constraint. `sk find` searches your library only. `--registry` also searches skills.sh, which sends your words there. JSON output covers local results only.

Jev receives your query, any `--context` text, and every skill's name with the first 160 characters of its description, in groups of 150 sent in parallel (up to 1,200 skills, best keyword matches first). For each group it answers whether any skill fits and which fits best. Each group that has a fit offers up to three picks, and a second request asks, for up to eight of them, whether the longer description covers the request. sk shows the skills that clearly fit (above 0.7), or the unsettled ones (0.3 to 0.7) when none clearly does, so a poor match returns an empty list. With 724 skills a search took under a second and about 70,000 input tokens, roughly $0.003 at TypeSafe's December 2026 price. A missing key or a failed request prints a warning and shows the keyword results. Skill bodies, transcripts, usage records and filesystem paths stay on your machine.

## Why not just `npx skills use`

`sk` calls `npx skills@1.9.0 use` for a registry skill and builds the same prompt itself for a library one, so the skill still isn't installed. The release is pinned, and a runner that hasn't answered in 90 seconds (`$SK_RUNNER_TIMEOUT`, in milliseconds) is stopped with an error instead of hanging the agent. What it adds:

- Finding. `skills use` needs the exact `owner/repo@skill` or path. `/sk find` searches your library (add `--registry` for skills.sh) and you answer with a number, and "use the pdf skill" works because `sk` is the one description the agent always sees.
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
- Tested on macOS and Ubuntu with Claude Code 2.1.334, Codex CLI 0.173.0, OpenCode 2.4.3 and Cursor Agent 2026.12.02. Windows support is written but untested; issues welcome.
