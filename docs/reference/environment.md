# Environment variables

sk reads these variables. Each one overrides a default for one shell, a CI job or a test run. `sk init --hooks` writes the `SK_STATE`, `SK_MANIFEST`, `SKILLS_HOME`, `SK_DATA` and `CODEX_HOME` you had at that moment into the hook commands, so a hook sees the same folders as the shell that installed it.

## Where sk keeps things

| Variable | Default | What it sets |
|---|---|---|
| `SK_HOME` | `~/.sk` | sk's own folder. `config.json`, the lock file, `state.json`, usage records and checkouts live here unless a variable below moves one kind. |
| `SK_MANIFEST` | `$SK_HOME/config.json` | Your manifest: library sources, agents, `"menu"`, personal tasks (`workflows`) and `codeMode` settings. |
| `SK_STATE` | `$SK_HOME` | What sk did on this machine: `state.json` (read by `sk uninstall`), `usage.jsonl`, session copies, `credentials.json` from `sk codemode login`, tool results and caches. |
| `SK_DATA` | `$SK_HOME` | Checkouts of Git library sources and Code Mode npm packages. |
| `XDG_CONFIG_HOME`, `XDG_STATE_HOME`, `XDG_DATA_HOME` | unset | When set, that kind of file goes under `$XDG_…_HOME/sk` instead of `$SK_HOME`. The `SK_` variable above still wins. |
| `SKILLS_HOME` | `~/.skills` | The default library folder: `sk setup empty` creates it, and sk always reads it beside the sources the manifest names. |

## Agents' folders

sk finds each agent's profile the same way the agent does, so these are the agents' own variables.

| Variable | Agent |
|---|---|
| `CLAUDE_CONFIG_DIR` | Claude Code (default `~/.claude`, with `~/.claude.json` beside it) |
| `CODEX_HOME` | Codex (default `~/.codex`) |
| `OPENCODE_CONFIG_DIR`, `OPENCODE_CONFIG` | OpenCode (default `~/.config/opencode`) |
| `COPILOT_HOME` | GitHub Copilot CLI (default `~/.copilot`) |
| `GROK_HOME` | Grok CLI (default `~/.grok`) |
| `PI_CODING_AGENT_DIR` | Pi (default `~/.pi/agent`) |
| `MCPORTER_CONFIG` | mcporter's config, read as one more source of MCP registrations |

## Behavior

| Variable | Values | Effect |
|---|---|---|
| `SK_TELEMETRY` | `off`, `local` | Overrides the usage-record setting from `sk telemetry` for this shell. |
| `SK_DISPATCH` | `0` | Turns off running a typed `/task args` from the prompt hook. |
| `SK_MCP_ADAPTER` | `native`, `mcporter` | Picks the MCP client. sk uses its own client unless this says `mcporter`. |
| `BROWSER` | a command | Opens the sign-in page for `sk codemode login`. Without it, sk prints the URL. |
| `SK_BIN` | a path | The `sk` the generated loader skill runs, for a machine with more than one. |
| `SK_CLAUDE_BIN` | a path | The `claude` binary sync uses to register sk's MCP server. |
| `SK_RUNNER` | `npx`, `pnpm`, `bun` | The runner for `npx skills` commands (also `--runner`). |
| `SK_RUNNER_TIMEOUT` | milliseconds | Stops that runner after this long. Default 90000. |
| `SK_FETCH_TIMEOUT` | milliseconds | Limit for updating a Git source during sync. Default 30000, or 5000 from a hook. |
| `SKILLS_API_URL` | a URL | The registry `sk find` searches after your library. Default `https://skills.sh`. |
| `TYPESAFE_API_KEY` | a key | The TypeSafe key `sk find` uses once `sk ranking jev` turns Jev ranking on, unless `--credential` names another place. |
