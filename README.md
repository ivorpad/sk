# sk

One skill that loads every other skill on demand.

Agents put the description of every installed skill in context at the start of every session, used or not. On my machine that was 78 skills and about 23,000 characters, roughly 6k tokens, before I typed anything. With sk, `sk` is the only skill an agent has installed. The rest stay in a library folder. You load one by asking for it, or by picking it from the agent's own `/` or `$` menu (`@` in OpenCode), where `sk setup` lists every library skill without adding anything to the model's context.

It works with Claude Code, Codex, OpenCode, Cursor, GitHub Copilot CLI and xAI’s Grok CLI on macOS and Linux, and with Pi when you add `"pi"` to the manifest's agents and run `sk setup` again.

## Install

You need Node.js 24 or later and Git (sk fetches skills and Git libraries with it).

```sh
npx -y @ivorpad/sk setup
```

That installs the `sk` command and runs setup with it. No sudo needed: when npm's global folder isn't yours to write (a system Node on Linux puts it under `/usr`), sk goes in `~/.local` instead, and setup says if `~/.local/bin` still needs adding to PATH. `npm install -g @ivorpad/sk` then `sk setup` does the same where `npm install -g` works.

`sk setup` finds the agents on the machine and asks which library to use: press Enter for a new one at `~/.skills`, or choose a folder you already have, including one you keep in Git. In a script, give the choice directly: `sk setup empty`, `sk setup dir ~/my-skills`, `sk setup repo <git-url>`, or `sk setup adopt` to move the skills already in your agents into the library. [Set up sk on a new machine](https://github.com/ivorpad/sk/blob/main/docs/new-machine.md)

## What setup changes

| Where | What |
|---|---|
| `~/.sk/` | sk's own folder: `config.json` (your library, your agents, `"menu": true`), its lock file, and `state.json`, the record of everything below that uninstall reads. With `XDG_CONFIG_HOME`, `XDG_STATE_HOME` or `XDG_DATA_HOME` set, that kind of file goes under `$XDG_…/sk` instead |
| Each agent's skills folder | a link named `sk` (`~/.claude/skills/sk`, `~/.codex/skills/sk`, `~/.config/opencode/skills/sk`, `~/.cursor/skills/sk`, `~/.copilot/skills/sk`, `~/.grok/skills/sk`) |
| Claude Code | hooks in `settings.json`, and sk's MCP server, registered as `sk` with `claude mcp add-json` |
| Codex | hooks in `hooks.json`, one line in `AGENTS.md`, one plugin per skill group in `plugins/cache/sk` and a table for each in `config.toml` |
| OpenCode | `plugins/sk-telemetry.js`, and one hidden skill per library skill in `skills/sk-library/` |
| Cursor | hooks in `hooks.json`, and one entry per library skill in `skills/sk-library` |
| Copilot CLI | `hooks/sk.json` (only `sk sync --hook` at session start), one entry per library skill in `skills/sk-library`, and sk's MCP server in `mcp-config.json` (`sk mcp --skills`, which lists nothing) |
| Your shell's startup file | for Copilot CLI, a marked block in `~/.zshenv` or `~/.bashrc` that adds `MCP_SKILLS` to `COPILOT_CLI_ENABLED_FEATURE_FLAGS` |
| Grok CLI | `~/.grok/hooks/sk.json` for session sync and usage records. The library menu comes from Cursor’s `skills/sk-library`. |
| `setup adopt` only | each skill already in an agent's folder moved into the library, with a backup |
| Beside edited files | backups named `*.sk-setup-*.bak`, `<hooks file>.bak-sk` and `config.toml.bak-sk-menu`, removed by uninstall |

The hooks keep the menus current (each session start runs `sk sync --hook`), clean up skill copies sk made for a session, and run a typed `/name args` for an executable skill. They record nothing unless you choose where records go: setup asks (the answer defaults to no), and `sk telemetry local` or `sk telemetry otlp <endpoint>` turns it on later ([usage records](https://github.com/ivorpad/sk/blob/main/docs/usage.md)). Setup records each file's previous content in `~/.sk/state.json`, so uninstall can put it back. In Codex, open `/hooks` once and trust sk's entries. In Cursor, trust the workspace.

## Your first pick

Put a skill in the library, then sync:

```sh
mkdir -p ~/.skills/security/vault     # or copy in a skill folder you already have
cat > ~/.skills/security/vault/SKILL.md <<'EOF'
---
name: vault
description: Reads and rotates secrets. Use when the user asks for an API key or to rotate one.
---

Steps for the agent go here.
EOF
sk sync
```

A skill is a folder with a `SKILL.md`, anywhere in the library: `<library>/<name>`, `<library>/<category>/<name>` or deeper. The top folder is its category, and sk does not look inside a skill's own folder for more. In a new session of each agent:

| Agent | Type | It shows as |
|---|---|---|
| Claude Code | `/vau` | `/sk:security:vault (MCP)` |
| Codex | `$vau` | `$security:vault` |
| OpenCode | `@vau` | `@security:vault` |
| Cursor and Grok CLI | `/vau` | `/security-vault` |
| Copilot CLI | `/vau` | `/security:vault` |

A skill at the library's top, with no category, is `/sk:vault (MCP)` in Claude Code, `$skills:vault` in Codex, `@vault` in OpenCode and `/vault` in Cursor, Copilot CLI, and Grok CLI. Add a request after the name: `/security:vault rotate the staging key`. How each agent lists and loads these: [the library in every agent's own menu](https://github.com/ivorpad/sk/blob/main/docs/menus.md).

## Ask by name

For anything not in your menus, ask sk:

```
/sk find pdf                     # your library first, then the skills.sh registry
/sk use pdf                      # load it for this request
/sk use anthropics/skills@pdf    # straight from the registry, nothing installed
```

In Codex, `$sk find pdf`. Saying "use the pdf skill" or "is there a skill for X" works too. A pasted skills.sh prompt (`Run npx skills use ...`) also goes through sk. [How sk loads a skill](https://github.com/ivorpad/sk/blob/main/docs/loading.md)

`sk use` and a menu pick load a skill for one request. `sk add pdf` installs it in every agent instead, so its description is back in every session: keep that for the few you use every day. `sk add owner/repo@pdf`, a GitHub folder link or a local folder only copies the skill into your library, where it is in every menu and in no session's context; add `--tier core` to install it in every agent too. `sk remove pdf` takes it out of the agents again while the library copy stays.

## Tasks and tools

Save a command you run often as a task, and call it from any agent's menu:

```sh
sk codemode add orly                        # in a terminal: pick a CLI and where its input goes
sk run orly "how does aws sqs work"         # run it from a shell
sk tool list context7                       # tools of an MCP server your agents already have
sk tool context7.resolve-library-id --args '{"libraryName":"react","query":"hooks"}'
sk codemode login linear                    # sign in to an OAuth MCP server once
```

A task lives in the project's `.sk.json`, or in your own `~/.sk/config.json` when you name it `group:name`, which also shows it as `/sk:group:name` in Claude Code and `$group:name` in Codex. A prompt that is exactly `/orly <text>` runs the task before the model answers. [Code Mode](https://github.com/ivorpad/sk/blob/main/docs/codemode.md) covers tasks, MCP tools, sign-in and scripts.

## When something doesn't work

Run `sk doctor skill <name>` first. It starts each agent briefly to read its menu (`claude -p`, `codex app-server`, `opencode serve`, `grok inspect --json`), checks that skill is there, says when a hook last saw a session, and exits 1 only for a failure.

- **The skill isn't in the menu.** Start a new session: the menus are read at start. Run `sk sync` by hand. It names every skill it left out and why.
- **Claude Code asks to run `sk` commands on the first pick.** A pick loads the skill through `sk skill show`, `sk link` and `sk unlink`, which your permission mode may ask about. Allow them, or allow `Bash(sk:*)`.
- **OpenCode asks for access to a folder outside the project.** The command reads the skill from your library. Allow it once with "always", or add `"permission": {"external_directory": {"<library>/**": "allow"}}` to `opencode.json`.
- **Copilot CLI's model doesn't load a library skill.** Copilot loads one only with `MCP_SKILLS` in `COPILOT_CLI_ENABLED_FEATURE_FLAGS`. A `sk sync` you run yourself adds it in `~/.zshenv` (zsh) or `~/.bashrc` (bash); for another shell, or one started without `SHELL`, it prints the line to add instead. Check with `echo $COPILOT_CLI_ENABLED_FEATURE_FLAGS` in the terminal that starts Copilot, and open a new terminal after a sync. `COPILOT_CLI=1 sk link <name>` prints what Copilot's model would be told. Copilot asks you to allow each load (Allow once), so `copilot -p` can't load one.
- **Codex shows no library.** If `config.toml` has `plugins = false` under `[features]`, Codex loads no plugin; `sk sync` says so. Trust sk's hooks in `/hooks`.
- **`sk doctor` cannot query OpenCode.** It needs OpenCode 2 (`curl -fsSL https://opencode.ai/v2/install | bash`). npm's `opencode-ai` package is OpenCode 1.
- **Everything stopped after a Node upgrade or a reinstall at another npm prefix.** Hooks and Claude's server name the `node` and `sk.js` paths they were set up with; `sk doctor` names any that are gone. Run `sk update`.
- **`sk setup repo` cannot read the repository.** A private one needs Git credentials on this machine: an SSH key, or a credential helper for HTTPS.

## Remove sk

```sh
sk uninstall --dry-run     # what it would restore
sk uninstall               # prints the npm uninstall line for where sk is installed
```

For the Claude Code plugin or an `npx skills add` copy, see [removing the loader](https://github.com/ivorpad/sk/blob/main/INSTALL.md#without-the-cli). Uninstall restores every file setup edited (byte for byte when you have not edited it since), removes sk's MCP server, links, hooks and menus, and moves adopted skills back. It keeps your library and the usage log, and says so. Run it before that `npm uninstall`: the hooks call the installed `sk.js`. `sk uninstall --profile claude@work` removes one profile.

## More

- [All documentation](https://github.com/ivorpad/sk/blob/main/docs/README.md), with the [command reference](https://github.com/ivorpad/sk/blob/main/docs/reference/commands.md) and [environment variables](https://github.com/ivorpad/sk/blob/main/docs/reference/environment.md).
- [Library, manifest and sources](https://github.com/ivorpad/sk/blob/main/docs/library.md): team repositories, personal folders, versions, the lock file, bundles and project manifests, and every file sk keeps.
- [The library in every agent's own menu](https://github.com/ivorpad/sk/blob/main/docs/menus.md)
- [How sk loads a skill](https://github.com/ivorpad/sk/blob/main/docs/loading.md), and why not just `npx skills use`
- [Checking skills with `sk lint` and `sk eval`](https://github.com/ivorpad/sk/blob/main/docs/authoring.md)
- [Usage records and statistics](https://github.com/ivorpad/sk/blob/main/docs/usage.md)
- [Code Mode](https://github.com/ivorpad/sk/blob/main/docs/codemode.md): save a CLI command or a sequence of MCP tools as your own `/task`
- [Installation instructions for agents](https://github.com/ivorpad/sk/blob/main/INSTALL.md)
- `sk help` lists every command, and `sk <command> --help` explains one.

## License

MIT
