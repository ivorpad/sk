import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

// Grok drops a prompt hook's reply, so sk runs a typed task at the prompt and hands the result
// over at the first PreToolUse: as the deny reason for the model's own `sk run`, or as context.
test("Grok: a typed task runs at the prompt and its result reaches the model at the first tool call", t => {
  const h = mkdtempSync(join(tmpdir(), "sk-grok-dispatch-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  mkdirSync(join(h, "work"));
  const manifest = join(h, "config.json");
  writeFileSync(manifest, JSON.stringify({ workflows: { hello: { steps: [{ cli: ["echo", "HELLO-RESULT"], confirmation: "direct" }] } } }));
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: join(h, "home"), USERPROFILE: join(h, "home"), SK_HOME: join(h, "sk"), SK_STATE: join(h, "state"),
    SK_MANIFEST: manifest, SKILLS_HOME: join(h, "library"), XDG_CONFIG_HOME: join(h, "home", ".config"), SK_TELEMETRY: "off",
  };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "OPENCODE_CONFIG", "COPILOT_HOME", "SK_DISPATCH", "GROK_HOOK_EVENT"]) delete env[key];
  const hook = (event: object) => spawnSync(process.execPath, [cli, "hook", "grok"], { cwd: join(h, "work"), env, encoding: "utf8", input: JSON.stringify({ cwd: join(h, "work"), ...event }) });
  const reply = (r: ReturnType<typeof hook>) => r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : undefined;

  const prompt = hook({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "/hello" });
  assert.equal(prompt.status, 0, prompt.stderr);
  assert.equal(prompt.stdout, "", "Grok would drop it anyway");

  const rerun = reply(hook({ hook_event_name: "PreToolUse", session_id: "s1", tool_name: "run_terminal_command", tool_input: { command: "sk run hello" } }));
  assert.equal(rerun.permissionDecision, "deny");
  assert.match(rerun.permissionDecisionReason, /sk already ran hello[\s\S]*HELLO-RESULT[\s\S]*Do not run hello again/);
  assert.equal(reply(hook({ hook_event_name: "PreToolUse", session_id: "s1", tool_name: "run_terminal_command", tool_input: { command: "sk run hello" } })), undefined, "handed over once");

  hook({ hook_event_name: "UserPromptSubmit", session_id: "s2", prompt: "/hello" });
  const other = reply(hook({ hook_event_name: "PreToolUse", session_id: "s2", tool_name: "read_file", tool_input: { path: "README.md" } }));
  assert.equal(other.permissionDecision, undefined, "another tool keeps its permission flow");
  assert.match(other.additionalContext, /HELLO-RESULT/);

  for (const end of [{ hook_event_name: "Stop", reason: "end_turn" }, { hook_event_name: "StopCancelled", reason: "user_interrupt" }, { hook_event_name: "UserPromptSubmit", prompt: "thanks" }]) {
    hook({ hook_event_name: "UserPromptSubmit", session_id: "s5", prompt: "/hello" });
    hook({ session_id: "s5", ...end });
    assert.equal(reply(hook({ hook_event_name: "PreToolUse", session_id: "s5", tool_name: "run_terminal_command", tool_input: { command: "sk run hello" } })), undefined,
      "an unused result ends with its turn: " + end.hook_event_name);
  }
  assert.equal(reply(hook({ hook_event_name: "PreToolUse", session_id: "s3", tool_name: "run_terminal_command", tool_input: { command: "ls" } })), undefined, "nothing waiting, nothing said");
  hook({ hook_event_name: "UserPromptSubmit", session_id: "s4", prompt: "please /hello" });
  assert.equal(reply(hook({ hook_event_name: "PreToolUse", session_id: "s4", tool_name: "run_terminal_command", tool_input: { command: "sk run hello" } })), undefined, "only a prompt that is exactly the command runs it");
});

// TLC path (grok/Handover.tla, Parallel = TRUE): two PreToolUse hooks read the kept result
// before either deleted it, and both handed it over.
test("Grok: parallel tool calls hand a kept result over once", async t => {
  const state = mkdtempSync(join(tmpdir(), "sk-grok-parallel-"));
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const src = new URL("../src/grok-dispatch.ts", import.meta.url).href;
  const env = { ...process.env, SK_STATE: state };
  for (let round = 0; round < 10; round++) {
    const keep = spawnSync(process.execPath, ["--input-type=module", "-e", `const g = await import(${JSON.stringify(src)}); g.keepForGrok("s${round}", "/hello", "RESULT");`], { env, encoding: "utf8" });
    assert.equal(keep.status, 0, keep.stderr);
    const at = Date.now() + 400;
    const hooks = Array.from({ length: 6 }, () => new Promise<string>(done => {
      const child = spawn(process.execPath, ["--input-type=module", "-e",
        `const g = await import(${JSON.stringify(src)}); while (Date.now() < ${at}) {} process.stdout.write(g.handOverToGrok("s${round}", "read_file", {}) ? "got" : "-");`], { env });
      let out = "";
      child.stdout.on("data", d => (out += d));
      child.on("exit", () => done(out));
    }));
    assert.equal((await Promise.all(hooks)).filter(o => o === "got").length, 1);
  }
});
