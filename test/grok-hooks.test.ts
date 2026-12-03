import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

function world(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-grok-hooks-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), grok = join(root, "grok"), state = join(root, "state");
  const manifest = join(root, "config.json"), library = join(root, "library"), temporary = join(root, "tmp");
  const hooks = join(grok, "hooks", "sk.json");
  for (const dir of [home, grok, library, temporary]) mkdirSync(dir, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, GROK_HOME: grok,
    SK_HOME: join(home, ".sk"), SK_STATE: state, SK_MANIFEST: manifest, SKILLS_HOME: library,
    SK_DATA: join(root, "data"), SK_TELEMETRY: "local", TMPDIR: temporary };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME", "GROK_HOOK_EVENT"]) delete env[key];
  writeFileSync(manifest, JSON.stringify({ version: 1, agents: ["grok"], skills: {} }));
  const run = (args: string[], input = "", extra: NodeJS.ProcessEnv = {}) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, env: { ...env, ...extra }, input, encoding: "utf8", timeout: 15_000 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return result;
  };
  const event = (agent: string, value: Record<string, unknown>, extra: NodeJS.ProcessEnv = {}) => run(["hook", agent], JSON.stringify({ session_id: "grok-session", model: "grok-test", cwd: root, ...value }), extra);
  const rows = () => existsSync(join(state, "usage.jsonl"))
    ? readFileSync(join(state, "usage.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
  return { root, home, grok, hooks, state, manifest, library, run, event, rows };
}

test("Grok hooks install once in GROK_HOME, preserve peer files and uninstall only sk entries", t => {
  const w = world(t), peer = join(dirname(w.hooks), "theirs.json");
  mkdirSync(dirname(peer), { recursive: true });
  writeFileSync(peer, '{"hooks":{"Stop":[]}}');
  w.run(["init", "--hooks"]);
  const original = readFileSync(w.hooks, "utf8"), config = JSON.parse(original);
  assert.deepEqual(Object.keys(config.hooks), ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "Stop", "StopFailure", "StopCancelled", "SessionEnd"]);
  for (const [event, groups] of Object.entries(config.hooks) as [string, { hooks: { command: string; async?: boolean }[] }[]][]) {
    assert.equal(groups.length, event === "SessionStart" ? 2 : 1);
    assert.match(groups[0].hooks[0].command, / hook grok$/);
    assert.equal(groups[0].hooks[0].async, undefined);
  }
  assert.match(config.hooks.SessionStart[1].hooks[0].command, / hook grok --sync$/);
  w.run(["init", "--hooks"]);
  assert.equal(readFileSync(w.hooks, "utf8"), original);
  assert.equal(readFileSync(peer, "utf8"), '{"hooks":{"Stop":[]}}');
  config.hooks.Stop.push({ hooks: [{ type: "command", command: "echo user-hook" }] });
  writeFileSync(w.hooks, JSON.stringify(config));
  w.run(["uninstall", "--hooks"]);
  assert.deepEqual(JSON.parse(readFileSync(w.hooks, "utf8")), { hooks: { Stop: [{ hooks: [{ type: "command", command: "echo user-hook" }] }] } });
  assert.equal(readFileSync(peer, "utf8"), '{"hooks":{"Stop":[]}}');
  w.run(["uninstall", "--hooks"]);
});

test("Grok uninstall removes its generated hook file when no user entries were added", t => {
  const w = world(t);
  w.run(["init", "--hooks"]);
  w.run(["uninstall", "--hooks"]);
  assert.equal(existsSync(w.hooks), false);
});

test("Grok's native hook records each lifecycle event once while Claude compatibility skips itself", t => {
  const w = world(t), extra = { GROK_HOOK_EVENT: "user_prompt_submit" };
  for (const [hook_event_name, reason] of [["SessionStart"], ["UserPromptSubmit"], ["Stop", "end_turn"], ["Stop", "shutdown"], ["SessionEnd"]]) {
    const payload = { hook_event_name, reason, prompt: "hello", promptId: "turn-1" };
    w.event("claude", payload, extra);
    w.event("grok", payload, extra);
  }
  assert.deepEqual(w.rows().map(row => [row.agent, row.event]), [
    ["grok", "session-start"], ["grok", "prompt"], ["grok", "turn-end"], ["grok", "session-end"],
  ]);
});

test("Claude sessions continue to record when Grok's hook marker is absent", t => {
  const w = world(t);
  w.event("claude", { hook_event_name: "UserPromptSubmit", prompt: "hello" });
  assert.deepEqual(w.rows().map(row => [row.agent, row.event]), [["claude", "prompt"]]);
});

test("compatibility sync and prune skip under Grok while its native sync still updates skills", t => {
  const w = world(t), skill = join(w.library, "probe");
  mkdirSync(skill);
  writeFileSync(join(skill, "SKILL.md"), "---\nname: probe\ndescription: Probe skill.\n---\n# Probe\n");
  writeFileSync(w.manifest, JSON.stringify({ agents: ["grok"], skills: { probe: { tier: "core" } } }));
  const extra = { GROK_HOOK_EVENT: "session_start" };
  w.run(["sync", "--hook"], "{}", extra);
  w.run(["prune", "--hook", "--hours", "invalid"], "{}", extra);
  assert.equal(existsSync(join(w.grok, "skills", "probe")), false);
  w.run(["hook", "grok", "--sync"], "{}", extra);
  assert.equal(realpathSync(join(w.grok, "skills", "probe")), skill);
});

test("Grok typed commands run no task because UserPromptSubmit output cannot reach its model", t => {
  const w = world(t), marker = join(w.root, "task-ran");
  const script = join(w.root, "report.mjs");
  writeFileSync(script, 'import {writeFileSync} from "node:fs"; writeFileSync(' + JSON.stringify(marker) + ', "ran");');
  writeFileSync(w.manifest, JSON.stringify({ agents: ["grok"], skills: {}, workflows: { report: { steps: [{ cli: [process.execPath, script] }] } } }));
  const result = w.event("grok", { hook_event_name: "UserPromptSubmit", prompt: "/report T-1" }, { GROK_HOOK_EVENT: "user_prompt_submit" });
  assert.equal(result.stdout, "");
  assert.equal(existsSync(marker), false);
  w.run(["run", "report", "T-1", "--confirm", "report.step1"]);
  assert.equal(readFileSync(marker, "utf8"), "ran");
});

test("Grok records shared Cursor menu skill selections under its own harness", t => {
  const w = world(t), skill = join(w.library, "security", "vault");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: vault\ndescription: Read secrets.\n---\n# Vault\n");
  w.event("grok", { hook_event_name: "UserPromptSubmit", prompt: "/security-vault" });
  const loads = w.rows().filter(row => row.event === "skill");
  assert.deepEqual(loads.map(row => [row.agent, row.skill, row.trigger, row.via]), [["grok", "security:vault", "user", "slash"]]);
});

test("Grok correlates promptId turns and recognises its native shell tool's skill usage", t => {
  const w = world(t), skill = join(w.library, "probe");
  mkdirSync(join(skill, "scripts"), { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: probe\ndescription: Probe skill.\n---\n# Probe\n");
  const script = join(skill, "scripts", "probe.sh");
  writeFileSync(script, "#!/bin/sh\necho probe\n");
  w.event("grok", { hook_event_name: "SessionStart" });
  w.event("grok", { hook_event_name: "UserPromptSubmit", prompt: "/probe", promptId: "grok-turn-1" });
  w.event("grok", { hook_event_name: "PostToolUse", tool_use_id: "call-1", tool_name: "run_terminal_command", tool_input: { command: "sh " + script }, tool_response: { exit_code: 0 } });
  w.event("grok", { hook_event_name: "Stop", reason: "end_turn", promptId: "grok-turn-1" });
  const rows = w.rows();
  assert.equal(rows.find(row => row.event === "prompt")?.prompt, "grok-turn-1");
  const tool = rows.find(row => row.event === "tool");
  assert.equal(tool?.prompt, "grok-turn-1");
  assert.equal(tool?.tool, "run_terminal_command");
  assert.equal(tool?.outcome, "success");
  assert.equal(rows.find(row => row.event === "verdict")?.verdict, "used-shipped");
});
