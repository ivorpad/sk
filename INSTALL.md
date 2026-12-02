# Install sk

Instructions for an agent. Set up [sk](https://github.com/ivorpad/sk) as the loader, with other skill bodies loaded on demand. Claude Code autocomplete uses MCP prompts. Codex autocomplete uses its native skill picker with the automatic model-visible catalog disabled.

## CLI setup

Install the CLI from this checkout or its tarball if needed. [Install the CLI](README.md#install)

For a private team repository, use the team's Git URL and register any existing personal folder as a second source. [Private team repo and personal skills](README.md#a-private-team-repo-and-personal-skills)

In a terminal, run `sk setup`. From an agent shell, pass the user's library choice in the same call. Use `sk setup empty` for a new library, `sk setup dir PATH` for an existing folder, or `sk setup repo URL` for a team repository. Use `sk setup adopt` when the user wants to move existing skills into the library. On a fresh machine, a pipe without a choice exits 2 and prints the choices to relay to the user.

If the user names a specific profile, `sk doctor discover --json` lists profile IDs. For example, `sk setup empty --agent codex@work` sets up only that profile. After setup, `sk find pdf` searches for a skill. Use `sk use <name>` for one request or `sk add <name>` when the user asks to install it.

For command syntax, run `sk help <command>` (for example `sk help setup repo`). Run `sk skill show` when you need the full agent guide.

## Standalone plugin or copied skill

Use the following steps when the user wants the standalone loader.

1. Check `node --version` is 24 or later. Stop and tell the user if not.
2. Install sk where it's missing. For Claude Code, skip this if `claude plugin list` shows `sk@sk`; otherwise install the plugin: `claude plugin marketplace add ivorpad/sk`, then `claude plugin install sk@sk`. With the plugin in place, a `~/.claude/skills/sk` from an earlier `npx skills add` loads a second copy: tell the user and remove it once they agree. For any other agent, skip this if its skills folder already has sk; otherwise `npx skills add ivorpad/sk -g -y`.
3. Use `~/.skills` as the skill library, unless SKILLS_HOME is already set; then use that. Create the folder if it's missing.
4. Find every skill installed outside the library: each folder holding a SKILL.md directly under ~/.claude/skills, ~/.agents/skills, ~/.codex/skills, ~/.cursor/skills and ~/.copilot/skills, following symlinks. Skip sk itself and any link resolving to the library root, such as Codex's autocomplete link. Skip anything managed elsewhere: plugin caches, ~/.codex/skills/.system, and ~/.claude/skills/synced (claude.ai sync). Skip skills committed inside project repositories.
5. Show the user the list: name, where it is, and whether the library already has a skill of that name. Ask before moving anything.
6. Back up every folder you will change into one dated tar.gz under the user's home directory, and tell them its path.
7. Copy each skill into the library as <library>/<name>/, following symlinks and skipping .git, node_modules, .venv and __pycache__. When the library already has that name with different content, keep the copy whose SKILL.md was modified most recently, and list what you dropped.
8. Only after every copy is verified, remove the originals from the agent folders, leaving sk.
9. If the library isn't ~/.skills, make SKILLS_HOME stick: add `export SKILLS_HOME="<library>"` to the user's shell profile (~/.zshenv for zsh, ~/.bashrc for bash, `setx SKILLS_HOME "<library>"` on Windows), and add it under "env" in ~/.claude/settings.json if they use Claude Code.
10. If ~/.claude/settings.json has "skillOverrides" entries for skills you moved, tell the user. They can stop sk loading those skills natively, and removing them is the user's call.
11. Verify: list each agent skill folder (it should hold only sk, or nothing besides plugin-managed folders when sk is the plugin; Cursor may also hold `sk-library`, described below), then run `node <sk folder>/scripts/sk.mjs find <a word from one moved skill>` and show the user the output.
12. Offer the library in each agent's own menu. It needs the `sk` CLI (`npm install -g --install-links github:ivorpad/sk` if `sk --version` fails, then `sk init --dir <library>` if `sk sync --dry-run` finds no manifest). Add `"menu": true` to the manifest, or a list of the agents the user has, such as `"menu": ["claude", "codex"]`, run `sk sync --dry-run` and show the user its output: it names every folder and config table it would write. Ask before the real `sk sync`. The names are `<group>:<name>`, the group being the skill's bundle or category folder: `/sk:security:vault (MCP)` in Claude Code (sk's MCP server, which sync registers), `/security:vault` in OpenCode, `$security:vault` in Codex, `/security-vault` in Cursor. [The library in every agent's own menu](README.md#the-library-in-every-agents-own-menu) has the details.
13. An older install may have registered `sk mcp` as a server named `lib`, which now lists every skill a second time as `/lib:<name>`. Read the state first: `claude mcp get lib` (it exits 1 with `No MCP server named …` when there is none), `mcp.lib` in `opencode.json`, and a `lib` server in Codex's `config.toml`. `sk sync` names each one it finds. If one runs `sk.mjs mcp` or `sk mcp`, or is a URL on sk's local service (`http://127.0.0.1:7339/mcp`, `/mcp/text` or `/mcp/resources`), ask once, then remove it with the agent's own command (`claude mcp remove lib -s user`) or by deleting that entry, for each profile the user names (`CLAUDE_CONFIG_DIR=<its folder>` in front for a second Claude profile). Leave a `lib` server that runs something else.
14. Verify in a fresh session of each agent: `/` (or `$` in Codex) plus part of a library skill's name offers it under its group, and picking it loads the skill. Then ask the model how many skills it was given in a list: the library's must not be among them. In Codex, if `config.toml` has `[features]` with `plugins = false`, tell the user: Codex loads no plugin until that is true. If the user keeps `[skills] include_instructions = false`, sk's own description is hidden from Codex's model too, so add one line to `<codex home>/AGENTS.md` with the absolute path to the installed sk skill, unless a pointer is already there, so worded requests ("use the pdf skill") still reach sk.
15. Report what moved, what you skipped and why, the backup path, which agents and profiles got the menu, any `lib` server you removed, and anything still loading that you couldn't move. Distinguish a working picker from verified catalog suppression.

To undo the menus: remove `"menu"` from the manifest and run `sk sync` by hand.
