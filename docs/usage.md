# Usage records and statistics

`sk setup` installs the hooks in every profile it sets up. With a manifest you wrote by hand, `sk init --hooks` does the same for the Claude Code, Codex, Cursor and OpenCode profiles on this machine. It merges entries into each existing hooks file and writes an event subscriber into OpenCode's `plugins` folder. Open `/hooks` in Codex to review the commands. Cursor also needs a trusted workspace. Restart existing sessions to pick up the configuration.

The four adapters append JSON lines to `usage.jsonl` under `$SK_STATE` ([where sk keeps things](library.md#where-sk-keeps-things)), or send them to an OTLP endpoint instead when the manifest names one ([below](#send-usage-to-phoenix-instead-of-a-local-log)). Each row carries a time, event type, harness, session, turn when available, and the model label the client supplied. With Cursor Auto that label can be `default`. Session, prompt and turn fields hold identifiers. A missing reading is unknown.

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

## Send usage to Phoenix instead of a local log

[Phoenix](https://github.com/Arize-ai/phoenix) is an open-source trace server. Sending works with any OTLP endpoint that takes a bearer key; `sk stats` and `sk doctor` read records back through Phoenix's own REST API, so reading back needs Phoenix.

With a default manifest, the usage log stays in `usage.jsonl` in `~/.sk` (or `$SK_STATE`, or `$XDG_STATE_HOME/sk`). Add an OTLP endpoint to the **user manifest** and every hook sends its records there as they happen. Nothing is written to `usage.jsonl` while the sink is set:

```json
{
  "telemetry": {
    "otlp": {
      "endpoint": "https://phoenix.example/v1/traces",
      "credential": "keychain:sk-phoenix"
    }
  }
}
```

On macOS, store the API key once with `printf %s "$PHOENIX_API_KEY" | sk telemetry login`. It goes into the login Keychain under `sk-phoenix`, passed to `security` on stdin rather than in argv, and each hook reads it in about 10 ms without a prompt. On Linux and Windows, use `env:NAME` (an environment variable) or an `op://` 1Password reference instead; but `op read` on every tool call can raise a 1Password prompt each time. Use a private HTTPS endpoint or a loopback address.

Each hook starts a detached `sk telemetry send` and returns, so a slow or unreachable Phoenix never holds up the session. The cost is that an event is lost when Phoenix or the network is down. Spans go to the Phoenix project `sk`, one trace per session. A tool call in the same turn as a skill load is that load's child. Each span carries readable `sk.*` attributes and the whole record as `sk.row`, with the session, turn and call IDs replaced by pseudonyms. `sk stats`, `sk doctor` and Jev ranking read the records back through Phoenix's REST API (`/v1/projects/sk/spans`), so they need the same key.

A record holds timestamps, harness and model, the working directory and its project (the git repository's folder name), skill version and library-relative path, tool names, classified file activity, outcomes, durations and any available token and cost counters. Prompts, command arguments, tool results and file contents are never recorded.

Native Windows hook execution, PowerShell quoting, picker integration and uninstall restoration are unverified. Windows has no shared-service installer.
