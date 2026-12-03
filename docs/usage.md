# Usage records and statistics

`sk setup` installs the hooks in every profile it sets up. With a manifest you wrote by hand, `sk init --hooks` does the same for the configured agent profiles on this machine. It merges entries into each existing hooks file and writes an event subscriber into OpenCode's `plugins` folder. Open `/hooks` in Codex to review the commands. Cursor also needs a trusted workspace. Grok runs `sk hook grok` from `$GROK_HOME/hooks/sk.json` (default `~/.grok/hooks/sk.json`). When Grok imports Claude’s settings, its runner sets `GROK_HOOK_EVENT`. sk uses that marker to skip its Claude hooks, including sync and prune. Other Claude hooks still run. Restart existing sessions to pick up the configuration.

Nothing is recorded until you choose where records go. `sk setup` asks once, and its answer defaults to no. Setup run only with flags records nothing unless it gets `--telemetry local` or `--telemetry <endpoint>`. Change it any time:

```
sk telemetry                      # where records go now
sk telemetry off                  # record nothing (the hooks still sync and dispatch)
sk telemetry local                # usage.jsonl on this machine, read by sk stats
sk telemetry otlp <endpoint> [--credential env:NAME|keychain:SERVICE|op://…] [--auth bearer|basic|header:NAME] [--read phoenix] [--local]
```

`SK_TELEMETRY=off` or `SK_TELEMETRY=local` overrides the setting for one shell, a CI job for example. With a destination chosen, the adapters append JSON lines to `usage.jsonl` under `$SK_STATE` ([where sk keeps things](library.md#where-sk-keeps-things)), or send them to the OTLP endpoint ([below](#send-usage-to-an-otlp-backend)). Each row carries a time, event type, harness, session, turn when available, and the model label the client supplied. With Cursor Auto that label can be `default`. Session, prompt and turn fields hold identifiers. A missing reading is unknown.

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

The prompt hooks (`UserPromptSubmit` in Claude Code and Codex, `beforeSubmitPrompt` in Cursor) run in the foreground, because a prompt that is exactly `/name args` (`$name args` in Codex) for an executable skill or task runs it there before the model replies. `SK_DISPATCH=0` turns that off. [Run a typed command](codemode.md#run-a-typed-command-before-the-model-replies)

Run `sk uninstall --hooks` to restore the files from setup. An untouched config returns byte for byte. After an ordinary settings edit, sk removes its own hooks and keeps the new settings. The local usage history remains available.

## Daily skill statistics

Run `sk stats` for today's local usage, or `sk stats vault --day 2026-11-27` for one skill and calendar day. A library-relative path selects one of several skills with the same name. Add `--json` for the per-skill totals and harness breakdown.

Usage counts invocations and distinct sessions on this machine. Retention counts days used in the 28 calendar days ending on the selected date. Co-use counts distinct sessions shared with another skill. The report lists tool failures, tools, models, versions and logged adds and removals. Latency runs from the load to its verdict or observed end of turn. It reports the median and the nearest-rank 90th percentile. A tool can contribute to two skills active in the same turn.

Cost and context are mean USD and mean input tokens per measured invocation. Each sample needs a reading on either side of the load in the same session. When the client supplies request increments, sk accumulates them first. It uses session totals when both streams are available. Claude, Cursor and OpenCode report cache tokens separately from ordinary input. Codex includes cached input in its input count. Cursor's counters are scoped to its generation, so loads without a comparable pair show `unknown`. Counts beside each measure show its coverage. Historical skill receipts still contribute usage, retention, versions and co-use.

## Send usage to an OTLP backend

Any trace backend that takes OTLP over HTTP works: [Phoenix](https://github.com/Arize-ai/phoenix), Langfuse, Grafana Cloud, Honeycomb, or your own collector. `sk telemetry otlp` writes it to the **user manifest**, and every hook sends its records there as they happen. Nothing is written to `usage.jsonl` while it is set, unless you add `--local`.

| Backend | Command |
|---|---|
| Phoenix | `sk telemetry otlp https://phoenix.example/v1/traces --credential keychain:sk-phoenix --read phoenix` |
| Langfuse | `sk telemetry otlp https://cloud.langfuse.com/api/public/otel/v1/traces --credential env:LANGFUSE_KEYS --auth basic`, with `LANGFUSE_KEYS` holding `public-key:secret-key` |
| A header key | `sk telemetry otlp <endpoint> --credential env:KEY --auth header:x-honeycomb-team` |

`--auth` says how the key travels: `bearer` (the default) as `Authorization: Bearer`, `basic` as `Authorization: Basic` of `user:secret`, or `header:NAME` as it is in that header. The manifest holds where the key is, never the key:

```json
{
  "telemetry": {
    "otlp": {
      "endpoint": "https://phoenix.example/v1/traces",
      "credential": "keychain:sk-phoenix",
      "read": "phoenix"
    }
  }
}
```

`sk stats`, `sk doctor` and find's ranking can read records back only from Phoenix, through its REST API, and only with `"read": "phoenix"`. With another backend, read the records there, or add `--local` to keep a copy for `sk stats`.

On macOS, store the API key once with `printf %s "$PHOENIX_API_KEY" | sk telemetry login`. It goes into the login Keychain under `sk-phoenix`, passed to `security` on stdin rather than in argv, and each hook reads it in about 10 ms without a prompt. On Linux and Windows, use `env:NAME` (an environment variable) or an `op://` 1Password reference instead; but `op read` on every tool call can raise a 1Password prompt each time. Use a private HTTPS endpoint or a loopback address.

Each hook starts a detached `sk telemetry send` and returns, so a slow or unreachable backend never holds up the session. The cost is that an event is lost when the backend or the network is down. Spans carry the resource attributes `service.name: sk` and `openinference.project.name: sk` (Phoenix files them under the project `sk`), one trace per turn. A tool call in the same turn as a skill load is that load's child. Each span carries readable `sk.*` attributes and the whole record as `sk.row`, with the session, turn and call IDs replaced by pseudonyms. `sk stats`, `sk doctor` and Jev ranking read the records back through Phoenix's REST API (`/v1/projects/sk/spans`), so they need the same key.

A record holds timestamps, harness and model, the working directory and its project (the git repository's folder name), skill version and library-relative path, tool names, classified file activity, outcomes, durations and any available token and cost counters. Prompts, command arguments, tool results and file contents are never recorded.

Native Windows hook execution, PowerShell quoting, picker integration and uninstall restoration are unverified. Windows has no shared-service installer.
