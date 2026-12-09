# Install sk

Instructions for an agent setting up [sk](https://github.com/ivorpad/sk) for its user. sk keeps skills in one library, loads them on demand, and lists them in each agent's own `/` or `$` menu without adding them to the model's context.

## Set it up

1. Check `node --version` is 24 or later and `git --version` works. Stop and tell the user if not.
2. If `sk --version` fails, run `npx -y @ivorpad/sk setup`. It installs the CLI without sudo (in `~/.local` when npm's global folder needs root), then, with no terminal attached, prints the library choices and exits 2. That exit is expected. If it says its bin folder is not on PATH, run sk by the full path it printed for the rest of this task and tell the user the line it gave.
3. Run `sk doctor discover --json` and show the user the agents and profiles it found. A second profile is a folder beside the first named for its id, one the agent has used (it holds `.claude.json` for Claude, `config.toml` for Codex): `~/.claude-work` is `claude@work`. Setting `CLAUDE_CONFIG_DIR` or `CODEX_HOME` to a folder before `sk setup` sets up that folder too.
4. Ask the user which library to use, and show them what setup changes ([What setup changes](https://github.com/ivorpad/sk/blob/main/README.md#what-setup-changes)):
   - `sk setup empty`: a new library at `~/.skills` (or `$SKILLS_HOME`).
   - `sk setup dir PATH`: a folder they already have.
   - `sk setup repo URL`: a team repository, `--ref REF` for a branch or tag. A private one needs Git credentials on this machine; setup checks the repository can be read before it writes anything.
   - `sk setup adopt`: move the skills already in their agents into the library. Each original gets a backup, and `sk uninstall` puts them back.
5. Run the chosen command. Add `--agent claude@default,codex@work` when the user named profiles; without it setup takes every profile it ticked in step 3. A pipe without a choice exits 2 and prints the choices.
6. Verify in a fresh session of each agent: `/` (or `$` in Codex) plus part of a library skill's name offers it under its group, and picking it loads the skill. The names are `/sk:security:vault (MCP)` in Claude Code, `$security:vault` in Codex, `/security:vault` in OpenCode and Copilot CLI, and `/security-vault` in Cursor and Grok CLI. Then ask the model how many skills it was given in a list: the library's must not be among them. `sk doctor skill <name>` checks the menus from the terminal and exits 1 only for a failure.
7. Tell the user what to trust: Codex's `/hooks` entries for sk, and the workspace in Cursor and Grok. Tell them that the first pick in Claude Code may ask to run `sk` commands, and in OpenCode to read the library folder, depending on their permission settings.
8. Report: the library, the agents and profiles set up, anything `sk setup` or `sk sync` said it left out, and which pickers you verified. Distinguish a working picker from verified catalog suppression.

To undo everything: `sk uninstall --dry-run`, then `sk uninstall`, then the `npm uninstall` command that `sk uninstall` prints.

## From GitHub instead of npm

For main before it is released: `npx -y github:ivorpad/sk setup`. npx builds sk from the repository and setup installs that copy. npm 12 refuses git packages unless you add `--allow-git=all` after `-y`. `npm install -g github:ivorpad/sk` doesn't work on npm 11: npm prepares the clone with a second global install into the folder it is filling, and fails with ENOTEMPTY.

## If an earlier install registered a `lib` server

Older versions registered `sk mcp` as a server named `lib`, which lists every skill a second time as `/lib:<name>`. `sk sync` names each one it finds: `claude mcp get lib`, `mcp.lib` in `opencode.json`, a `lib` server in Codex's `config.toml`. If one runs `sk.mjs mcp` or `sk mcp`, or is a URL on sk's local service (`http://127.0.0.1:7339/mcp`, `/mcp/text` or `/mcp/resources`), ask once, then remove it with the agent's own command (`claude mcp remove lib -s user`, with `CLAUDE_CONFIG_DIR=<its folder>` in front for a second Claude profile) or by deleting that entry. Leave a `lib` server that runs something else.

## Without the CLI

For Claude Code only, the plugin gives the on-demand loader (`/sk find`, `/sk use`) with no menus, no other agents and no sync: `claude plugin marketplace add ivorpad/sk`, then `claude plugin install sk@sk`. For another agent, `npx skills add ivorpad/sk --skill sk -g -y` copies the loader skill into its folder; `--skill sk` keeps out the repository's internal test skill. Either way the loader reads skills from `~/.skills` (or `$SKILLS_HOME`): `~/.skills/<name>/SKILL.md`, or `~/.skills/<category>/<name>/SKILL.md`.

To move the user's existing skills into that folder by hand:

1. Find every skill installed outside the library: each folder holding a SKILL.md directly under ~/.claude/skills, ~/.agents/skills, ~/.codex/skills, ~/.cursor/skills, ~/.copilot/skills and ~/.grok/skills, following symlinks. Skip sk itself, any link resolving to the library root, and anything managed elsewhere: plugin caches, ~/.codex/skills/.system, and ~/.claude/skills/synced (claude.ai sync).
2. Show the user the list, with whether the library already has a skill of that name. Ask before moving anything.
3. Back up every folder you will change into one dated tar.gz in their home directory, and tell them its path.
4. Copy each skill into the library, following symlinks and skipping .git, node_modules, .venv and __pycache__. When the library already has that name with different content, keep the copy whose SKILL.md changed most recently, and list what you dropped.
5. Only after every copy is verified, remove the originals from the agent folders, leaving sk.
6. If the library isn't ~/.skills, add `export SKILLS_HOME="<library>"` to the user's shell profile, and under "env" in ~/.claude/settings.json for Claude Code.
7. Verify with `node <sk folder>/scripts/sk.mjs find <a word from one moved skill>` and show the user the output.

`sk setup adopt` does steps 1 to 7 with the CLI, and `sk uninstall` reverses it.

To remove the loader: `claude plugin uninstall sk@sk` for the plugin (and `claude plugin marketplace remove sk` for its marketplace), or delete the `sk` folder `npx skills add` made (`~/.claude/skills/sk`, `~/.agents/skills/sk`, or that agent's own skills folder). The library folder stays either way.
