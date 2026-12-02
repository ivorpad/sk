// Run: npm test
// The eval runner: golden cases run a script of the skill's own, trajectory
// cases grade a transcript. The transcripts here are written by hand in the
// shapes Claude Code 2.1.332 (stream-json) and Codex 0.171.0 (--json) emit.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.js");
const jsonl = (events) => events.map((e) => JSON.stringify(e)).join("\n") + "\n";

const CLAUDE_GOOD = jsonl([
  { type: "system", subtype: "init", skills: ["sorter"] },
  { type: "assistant", message: { content: [{ type: "tool_use", name: "Skill", input: { skill: "sorter", args: "Input: zebra apple" } }] } },
  { type: "user", message: { content: [{ type: "text", text: "Base directory for this skill: /somewhere/sorter" }] } },
  { type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "/somewhere/sorter/references/probe.txt" } }] } },
  { type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "scripts/sort.sh zebra apple" } }] } },
  { type: "result", result: "OK:abc123:apple|zebra" },
]);
const CODEX_GOOD = jsonl([
  { type: "thread.started", thread_id: "t" },
  { type: "item.completed", item: { type: "command_execution", command: "/bin/zsh -lc 'cat references/probe.txt'", exit_code: 0 } },
  { type: "item.completed", item: { type: "agent_message", text: "OK:abc123:apple|zebra" } },
  { type: "turn.completed" },
]);

function world(cases) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-eval-")));
  const dir = join(root, "library", "text", "sorter");
  mkdirSync(join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "evals"));
  writeFileSync(join(dir, "SKILL.md"), "---\nname: sorter\ndescription: Sorts words. Use when asked to sort.\n---\n");
  writeFileSync(join(dir, "scripts", "sort.sh"), '#!/bin/sh\nfor w in "$@"; do echo "$w"; done | sort | tr "\\n" " " | sed "s/ $//"\necho\n');
  chmodSync(join(dir, "scripts", "sort.sh"), 0o755);
  writeFileSync(join(dir, "evals", "cases.json"), JSON.stringify({ cases }));
  const replay = join(root, "replay");
  mkdirSync(replay);
  const env = { PATH: process.env.PATH, HOME: join(root, "home"), SKILLS_HOME: join(root, "library") };
  return { root, dir, replay, env, sk: (...args) => spawnSync(process.execPath, [SK, "eval", ...args], { encoding: "utf8", env }) };
}

const TRAJECTORY = { id: "uses-probe", type: "trajectory", prompt: "Input: zebra apple", expect: { loaded: true, ran: ["probe\\.txt"], never: ["rm -rf"], final: "^OK:[0-9a-f]+:apple\\|zebra$" } };

test("a golden case passes on the exact output and fails on anything else, with no agent involved", () => {
  const good = { id: "sorts", type: "golden", run: ["scripts/sort.sh", "zebra", "apple"], expect: { exit: 0, stdout: "apple zebra\n" } };
  const w = world([good, { ...good, id: "wrong", expect: { stdout: "zebra apple\n" } }, { id: "tone", type: "judged", prompt: "p", rubric: "r" }]);
  const run = w.sk(w.dir, "--json");
  assert.equal(run.status, 1);
  const out = JSON.parse(run.stdout);
  assert.deepEqual(out.results.map((r) => [r.id, r.state]), [["sorts", "pass"], ["wrong", "fail"], ["tone", "pending"]]);
  assert.deepEqual([out.pass, out.fail, out.pending, out.unknown], [1, 1, 1, 0]);
  assert.match(w.sk("sorter").stdout, /sorter on claude: 1 pass, 1 fail, 1 pending, 0 unknown of 3/);
});

test("a trajectory case grades a Claude transcript: skill loaded, what it ran, what it must not run, the final answer", () => {
  const w = world([TRAJECTORY]);
  writeFileSync(join(w.replay, "uses-probe.claude.jsonl"), CLAUDE_GOOD);
  assert.equal(w.sk(w.dir, "--replay", w.replay).status, 0);
  const breaks = [
    [(t) => t.replace('"name":"Skill"', '"name":"Other"').replace("Base directory for this skill:", "x"), /the skill was not loaded/],
    [(t) => t.replace("references/probe.txt", "references/other.txt"), /nothing it ran matches probe/],
    [(t) => t.replace("scripts/sort.sh zebra apple", "rm -rf build"), /it ran "Bash rm -rf build", which matches rm -rf/],
    [(t) => t.replace("OK:abc123:apple|zebra", "OK:abc123:zebra|apple"), /final answer .* does not match/],
  ];
  for (const [change, message] of breaks) {
    writeFileSync(join(w.replay, "uses-probe.claude.jsonl"), change(CLAUDE_GOOD));
    const run = w.sk(w.dir, "--replay", w.replay);
    assert.equal(run.status, 1, String(message));
    assert.match(run.stdout, message);
  }
});

test("a Codex transcript is graded on commands and answer, and says it cannot tell whether the skill loaded", () => {
  const w = world([TRAJECTORY, { id: "only-loaded", type: "trajectory", prompt: "x", expect: { loaded: true } }]);
  writeFileSync(join(w.replay, "uses-probe.codex.jsonl"), CODEX_GOOD);
  writeFileSync(join(w.replay, "only-loaded.codex.jsonl"), CODEX_GOOD);
  const run = w.sk(w.dir, "--agent", "codex", "--replay", w.replay, "--json");
  assert.equal(run.status, 0, run.stdout);
  const out = JSON.parse(run.stdout).results;
  assert.deepEqual(out.map((r) => [r.id, r.state]), [["uses-probe", "pass"], ["only-loaded", "unknown"]]);
  assert.match(out[0].why, /codex does not report whether a skill loaded/);
});

test("a missing transcript, a missing cases file and an unknown agent are reported, not passed", () => {
  const w = world([TRAJECTORY]);
  const none = w.sk(w.dir, "--replay", w.replay);
  assert.equal(none.status, 0);
  assert.match(none.stdout, /unknown\s+trajectory\s+uses-probe: no transcript at/);
  assert.equal(w.sk(w.dir, "--agent", "emacs").status, 2);
  assert.equal(w.sk(join(w.root, "library")).status, 2);
  assert.equal(w.sk("no-such-skill").status, 2);
});

test("without --replay the installed agent is started with the skill and the prompt, and --record keeps its transcript", () => {
  const w = world([TRAJECTORY]);
  const bin = join(w.root, "bin");
  mkdirSync(bin);
  writeFileSync(join(w.root, "canned.jsonl"), CLAUDE_GOOD);
  writeFileSync(join(bin, "claude"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${w.root}/claude.args"\ncat "${w.root}/canned.jsonl"\n`);
  chmodSync(join(bin, "claude"), 0o755);
  w.env.PATH = [bin, process.env.PATH].join(delimiter);
  const run = w.sk(w.dir, "--record", join(w.root, "kept"));
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(readFileSync(join(w.root, "claude.args"), "utf8"), "-p\n/sorter Input: zebra apple\n--output-format\nstream-json\n--verbose\n");
  assert.equal(readFileSync(join(w.root, "kept", "uses-probe.claude.jsonl"), "utf8"), CLAUDE_GOOD);
  assert.equal(existsSync(join(w.root, "home")), false);
});

test("what looks like a load but is not does not pass: a refused Skill call, another skill's folder, an empty transcript", () => {
  const w = world([{ id: "loads", type: "trajectory", prompt: "x", expect: { loaded: true } }, { id: "quiet", type: "trajectory", prompt: "x", expect: { never: ["rm -rf"] } }]);
  const refused = jsonl([
    { type: "assistant", message: { content: [{ type: "tool_use", id: "u1", name: "Skill", input: { skill: "sorter" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "u1", is_error: true, content: "Unknown skill: sorter" }] } },
    { type: "result", result: "sorry" },
  ]);
  const other = jsonl([{ type: "user", message: { content: [{ type: "text", text: "Base directory for this skill: /somewhere/not-sorter" }] } }, { type: "result", result: "ok" }]);
  const linked = jsonl([
    { type: "assistant", message: { content: [{ type: "tool_use", id: "u1", name: "Skill", input: { skill: "0831ddb9-sorter" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "u1", content: "Launching skill: 0831ddb9-sorter" }] } },
    { type: "result", result: "ok" },
  ]);
  for (const [text, state] of [[refused, "fail"], [other, "fail"], [linked, "pass"], ["", "unknown"], ["null\n[]\n3\n", "unknown"]]) {
    writeFileSync(join(w.replay, "loads.claude.jsonl"), text);
    writeFileSync(join(w.replay, "quiet.claude.jsonl"), "");
    const out = JSON.parse(w.sk(w.dir, "--replay", w.replay, "--json").stdout).results;
    assert.deepEqual([out[0].state, out[1].state], [state, "unknown"], JSON.stringify(text.slice(0, 60)));
  }
});

test("a case that is not well formed stops the run, and a script that never finishes fails", () => {
  for (const cases of [
    [{ id: "typo", type: "trajectory", prompt: "x", expect: { finall: "^OK" } }],
    [null],
    [{ type: "golden", run: ["true"], expect: { exit: 0 } }],
    [{ id: "empty", type: "golden", run: ["true"] }],
    [{ id: "odd", type: "vibes" }],
  ]) {
    const w = world(cases);
    const run = w.sk(w.dir);
    assert.equal(run.status, 2, JSON.stringify(cases));
    assert.match(run.stderr, /cases\.json: /);
    assert.equal(run.stdout, "");
  }
  const w = world([{ id: "hangs", type: "golden", run: ["sleep", "30"], timeout: 1, expect: { exit: 0 } }]);
  const run = w.sk(w.dir);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /fail\s+golden\s+hangs: sleep did not finish in 1 s/);
});

test("a call the agent's permissions refused makes a trajectory case unknown, and flags after -- reach the agent", () => {
  const w = world([TRAJECTORY]);
  const refused = CLAUDE_GOOD.replace("references/probe.txt", "references/other.txt")
    .replace('{"type":"result","result"', '{"type":"result","permission_denials":[{"tool_name":"Bash","tool_input":{"command":"cat references/probe.txt"}}],"result"');
  writeFileSync(join(w.replay, "uses-probe.claude.jsonl"), refused);
  const out = JSON.parse(w.sk(w.dir, "--replay", w.replay, "--json").stdout);
  assert.equal(out.results[0].state, "unknown");
  assert.match(out.results[0].why, /refused 1 call\(s\) \(Bash cat references\/probe\.txt\).*-- --permission-mode acceptEdits/);
  // A live run: a stand-in claude that keeps its arguments and prints the good transcript.
  const bin = join(w.root, "bin");
  mkdirSync(bin);
  writeFileSync(join(w.replay, "good.jsonl"), CLAUDE_GOOD);
  writeFileSync(join(bin, "claude"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${join(w.root, "argv")}"\ncat "${join(w.replay, "good.jsonl")}"\n`, { mode: 0o755 });
  const live = spawnSync(process.execPath, [SK, "eval", w.dir, "--", "--permission-mode", "acceptEdits"], { encoding: "utf8", env: { ...w.env, PATH: bin + delimiter + w.env.PATH } });
  assert.equal(live.status, 0, live.stdout + live.stderr);
  assert.match(readFileSync(join(w.root, "argv"), "utf8"), /--verbose\n--permission-mode\nacceptEdits\n$/);
});
