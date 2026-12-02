# Checking skills: sk lint and sk eval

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
- run: npm install -g ./ivorpad-sk-*.tgz && sk lint .   # the tarball made with npm pack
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

A golden case runs one of the skill's own scripts and compares the output exactly, so no model is involved. A trajectory case checks what an agent did with a prompt: that the skill loaded, what it ran or read, what it must not have run, and its final answer. `--replay <folder>` grades saved transcripts (`<id>.<agent>.jsonl`) and starts nothing. Without it, sk starts the installed agent (`--agent claude` or `codex`) on this machine with your settings and sign-in. `claude -p` refuses tool calls it cannot ask about, so pass the agent's own permission flags after `--` (`sk eval sorter -- --permission-mode acceptEdits`); Codex's `exec` runs in a read-only sandbox unless given `--sandbox workspace-write`. A failed case whose transcript shows refused Claude calls is reported as unknown. A live run uses the installed skill, costs what a prompt costs and is not a clean room. `--record <folder>` keeps the transcripts, which hold the prompt and the output. Judged cases are listed for the author and never graded. A case ends as pass, fail, pending or unknown, and only a fail exits 1. An empty transcript is unknown, never a pass. A cases file with a misspelt key or a case without an id stops the run with exit 2. Codex doesn't report that a skill loaded, so that check is unknown there.
