import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-telemetry-")));
const lib = join(root, "library");
const canary = "ORANGE-PRIVATE-P7";
const state = join(root, "state");
const skill = join(lib, "probe");
const config = join(root, "manifest.json");
mkdirSync(join(skill, "scripts"), { recursive: true });
writeFileSync(join(skill, "SKILL.md"), "---\nname: probe\ndescription: probe\n---\n" + canary);
writeFileSync(config, JSON.stringify({ sources: [{ name: "test", dir: lib }] }));

// No compiler or third-party runtime is required to replay a hook on a user's
// machine. The opaque bytes and runner spelling are different in each column.
const programs = [
  ["main.py", "python3", "print(1)"],
  ["main.js", "node", "console.log(2)"],
  ["entry", "sh", "echo 3"],
  ["main.rb", "ruby", "puts 4"],
  ["main.go", "go run", "package main\nfunc main(){println(5)}"],
  ["compiled", "", Buffer.from([0x7f, 0x45, 0x4c, 0x46, 6])],
  ["glyph", "made-up-runner", "show seven"],
];

const adapters = {
  claude: { start: "SessionStart", load: "UserPromptExpansion", shell: "Bash", post: "PostToolUse", end: "Stop" },
  codex: { start: "SessionStart", load: "PostToolUse", shell: "Bash", post: "PostToolUse", end: "Stop" },
  cursor: { start: "sessionStart", load: "beforeSubmitPrompt", shell: "Shell", post: "postToolUse", end: "stop" },
  opencode: {
    start: "session.created",
    load: "session.skill.activated",
    shell: "shell",
    post: "session.tool.success",
    end: "session.idle",
  },
};

const home = join(root, "home");
for (const [k, v] of Object.entries({
  HOME: home,
  SKILLS_HOME: lib,
  SK_TELEMETRY: "local",
  SK_MANIFEST: config,
  SK_STATE: state,
  CLAUDE_CONFIG_DIR: join(home, ".claude"),
}))
  process.env[k] = v;
after(() => rmSync(root, { recursive: true, force: true }));

test("seven script formats and six execution routes through all four hook adapters", async () => {
  const { hook } = await import("../src/hook.ts");
  // Subprocess isolation from the other test files lets this fixture use a
  // single library while changing which script it ships.
  const loadDir = join(home, ".claude", "skills");
  mkdirSync(loadDir, { recursive: true });
  symlinkSync(skill, join(loadDir, "probe"));
  let n = 0;
  for (const [filename, runner, body] of programs) {
    const shipped = join(skill, "scripts", filename);
    writeFileSync(shipped, body);
    chmodSync(shipped, 0o755);
    for (const [agent, a] of Object.entries(adapters))
      for (const route of ["direct", "runner", "copy", "write", "redirect", "inline"]) {
        const sid = "session-" + ++n;
        const created = join(root, canary + "-" + n);
        const base = { cwd: root, model: "test-model", session_id: sid, turn_id: "turn", generation_id: "turn", conversation_id: sid };
        const fire = (name, fields = {}) => hook(agent, JSON.stringify({ ...base, hook_event_name: name, ...fields }));
        fire(a.start, { timestamp: Date.now() - 2000 });
        fire(a.load, {
          command_name: "probe",
          expansion_type: "slash_command",
          skill_name: "probe",
          prompt: "/probe " + canary,
          tool_name: a.shell,
          tool_input: { command: "cat " + join(skill, "SKILL.md") },
        });
        let command;
        switch (route) {
          case "direct":
            command = shipped;
            break;
          case "runner":
            command = (runner || "fixture-runner") + " " + shipped;
            break;
          case "copy":
            copyFileSync(shipped, created);
            command = (runner + " " + created).trim();
            break;
          case "write":
            writeFileSync(created, canary);
            fire(a.post, { tool_name: "Write", tool_input: { file_path: created, content: canary } });
            command = created;
            break;
          case "redirect":
            writeFileSync(created, canary);
            fire(a.post, { tool_name: a.shell, tool_input: { command: "echo " + canary + " > " + created } });
            command = created;
            break;
          case "inline":
            command = runner + " '" + canary.repeat(19) + "'";
            break;
        }
        fire(a.post, { tool_name: a.shell, tool_input: { command }, tool_output: canary });
        fire(a.end);
        const rows = readFileSync(join(state, "usage.jsonl"), "utf8").trim().split("\n").slice(-8).map(JSON.parse);
        const v = rows.find((r) => r.session === sid && r.event === "verdict");
        assert.equal(
          v?.verdict,
          ["direct", "runner", "copy"].includes(route) ? "used-shipped" : "wrote-its-own",
          [agent, filename, route].join(" "),
        );
        if (route === "copy")
          assert.ok(
            rows.some((r) => r.observations?.some((o) => o.evidence.some((e) => e.class === "copy" && e.path === "scripts/" + filename))),
          );
      }
    rmSync(shipped);
  }
  assert.equal(n, 168);
  assert.equal(readFileSync(join(state, "usage.jsonl"), "utf8").includes(canary), false);
});

test("four hook installations survive a second run and restore exact bytes, including absent files", () => {
  const home = join(root, "install home");
  const env = { HOME: home, PATH: process.env.PATH, SK_STATE: join(home, "state"), SK_TELEMETRY: "local" };
  const cliRun = (...args) => spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
  const originals = new Map([
    [".claude/settings.json", '{ "custom": 1 }\r\n'],
    [".codex/hooks.json", null],
    [".cursor/hooks.json", '{ "version": 1, "hooks": { "stop": [] } }'],
    [".config/opencode/plugins/sk-telemetry.js", null],
  ]);
  for (const [f, value] of originals) {
    mkdirSync(dirname(join(home, f)), { recursive: true });
    if (value !== null) writeFileSync(join(home, f), value);
  }
  const snapshot = () => [...originals.keys()].map((f) => (existsSync(join(home, f)) ? readFileSync(join(home, f), "utf8") : null));
  const first = cliRun("init", "--hooks");
  assert.equal(first.status, 0, first.stderr);
  const installed = snapshot();
  assert.ok(installed.every(Boolean));
  assert.equal(cliRun("init", "--hooks").status, 0);
  assert.deepEqual(snapshot(), installed);
  assert.equal(cliRun("uninstall", "--hooks").status, 0);
  assert.deepEqual(snapshot(), [...originals.values()]);
});

test("Codex takes a missing failure and real exit status from its own completed call", async () => {
  const { hook } = await import("../src/hook.ts");
  const session = "codex-exit",
    transcript = join(root, "transcript");
  const rows = [
    { type: "session_meta", payload: { id: session } },
    {
      type: "event_msg",
      payload: {
        type: "item_completed",
        item: {
          type: "CommandExecution",
          id: "one",
          status: "failed",
          exit_code: 17,
          duration: { secs: 1, nanos: 500000 },
          aggregated_output: canary,
        },
      },
    },
  ];
  writeFileSync(transcript, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const fields = { session_id: session, turn_id: "turn", model: "m", transcript_path: transcript, cwd: root };
  for (const event of ["PreToolUse", "Stop", "SessionEnd"])
    hook("codex", { ...fields, hook_event_name: event, tool_name: "Bash", tool_use_id: "one", tool_input: { command: "false" } });
  const tools = readFileSync(join(state, "usage.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse)
    .filter((r) => r.session === session && r.event === "tool");
  assert.deepEqual(
    tools.map((r) => [r.call, r.outcome, r.exitCode, r.durationMs]),
    [["one", "failure", 17, 1000.5]],
  );
  assert.equal(JSON.stringify(tools).includes(canary), false);
});

test("a read, a copy operation and a reference printed by the shell do not mean the shipped program ran", async () => {
  const { inputs, inventory, classify, verdict } = await import("../src/classify.ts");
  const file = join(skill, "scripts", "with space");
  writeFileSync(file, "x");
  const files = inventory(skill);
  for (const command of ['cat "scripts/with space"', 'cp "scripts/with space" elsewhere', 'echo "scripts/with space"']) {
    const e = classify(inputs("Bash", { command }, skill), files, null, () => false);
    assert.equal(verdict(files, e), "none-run", command);
  }
  for (const command of ['cd scripts && "./with space"', '"scripts/with space" -n', 'fixture-runner "scripts/with space" -n 5']) {
    const e = classify(inputs("Shell", { command }, skill), files, null, () => false);
    assert.equal(verdict(files, e), "used-shipped", command);
  }
  const mine = join(root, "mine");
  writeFileSync(mine, "a new program");
  const e = classify(inputs("Shell", { command: "fixture-runner mine -n" }, root), files, null, () => true);
  assert.equal(verdict(files, e), "wrote-its-own");
});

test("a late tool completion after Stop supplies the verdict once", async () => {
  const { record } = await import("../src/telemetry.ts");
  const sid = "out-of-order";
  const emit = (name, extra = {}, loads = []) =>
    record("claude", { session_id: sid, prompt_id: "p", model: "example[1m]", hook_event_name: name, ...extra }, loads);
  const file = join(skill, "scripts", "order");
  writeFileSync(file, "x");
  const tool = { tool_use_id: "t", tool_name: "Bash", tool_input: { command: file } };
  emit("SessionStart");
  emit("UserPromptExpansion", {}, [{ skill: "probe", dir: skill, path: "probe" }]);
  emit("PreToolUse", tool);
  emit("Stop");
  emit("PostToolUse", tool);
  emit("PostToolUse", tool);
  emit("SessionEnd");
  const rows = readFileSync(join(state, "usage.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse)
    .filter((r) => r.session === sid);
  assert.deepEqual(
    rows.filter((r) => r.event === "tool").map((r) => r.outcome),
    ["success"],
  );
  assert.deepEqual(
    rows.filter((r) => r.event === "verdict").map((r) => r.verdict),
    ["used-shipped"],
  );
  assert.ok(rows.every((r) => r.model === "example[1m]"));
});
test("uninstall after a settings edit and a launcher relocation keeps unrelated changes", () => {
  const home = join(root, "relocated");
  const env = { HOME: home, PATH: process.env.PATH, SK_STATE: join(home, "state"), SK_TELEMETRY: "local" };
  const cf = join(home, ".claude/settings.json"),
    cursor = join(home, ".cursor/hooks.json");
  mkdirSync(dirname(cf), { recursive: true });
  mkdirSync(dirname(cursor), { recursive: true });
  const original = '{ "unrelated": true }\r\n';
  const legacy = {
    hooks: { PostToolUse: [{ matcher: "Skill", hooks: [{ type: "command", command: "/old/node /old/sk.mjs hook claude" }] }] },
    unrelated: true,
  };
  writeFileSync(cf, JSON.stringify(legacy));
  writeFileSync(cf + ".bak-sk", original);
  const run = (bin, ...args) => {
    const r = spawnSync(process.execPath, [bin, ...args], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  run(cli, "init", "--hooks");
  const current = JSON.parse(readFileSync(cf));
  current.permissions = { allow: ["Read"] };
  writeFileSync(cf, JSON.stringify(current));
  // The package installed at another prefix: its own dist/ and skill, the same dependencies.
  const moved = join(root, "relocated-sk");
  const pkg = join(dirname(cli), "..");
  for (const part of ["dist", "skills", "package.json"]) cpSync(join(pkg, part), join(moved, part), { recursive: true });
  symlinkSync(join(pkg, "node_modules"), join(moved, "node_modules"));
  const launcher = join(moved, "dist", "sk.js");
  run(launcher, "init", "--hooks");
  assert.equal(JSON.parse(readFileSync(cursor)).hooks.postToolUse.length, 1);
  run(launcher, "uninstall", "--hooks");
  assert.deepEqual(JSON.parse(readFileSync(cf)), { unrelated: true, permissions: { allow: ["Read"] } });
  assert.equal(existsSync(cursor), false);
});
test("native patch paths and ordinary data-file operands", async () => {
  const { inputs, classify, verdict, inventory } = await import("../src/classify.ts");
  const file = join(root, "notes");
  writeFileSync(file, canary);
  for (const tool of ["apply_patch", "patch"])
    assert.deepEqual(inputs(tool, { patchText: "*** Begin Patch\n*** Add File: notes\n+" + canary + "\n*** End Patch" }, root), {
      write: true,
      paths: [file],
    });
  const files = inventory(skill);
  for (const command of ["git add notes", "wc -l notes", "diff notes other", "prettier notes"]) {
    const evidence = classify(inputs("Bash", { command }, root), files, 1, () => true);
    assert.equal(
      evidence.some((e) => e.class === "session-file"),
      false,
      command,
    );
  }
});

test("a resumed Claude session continues its token totals instead of counting the transcript again", async () => {
  const { record } = await import("../src/telemetry.ts");
  const sid = "resumed-session";
  const transcript = join(root, "resumed.jsonl");
  const message = (id, input, output) =>
    JSON.stringify({ type: "assistant", sessionId: sid, message: { id, model: "m1", usage: { input_tokens: input, output_tokens: output } } }) + "\n";
  const hook = (name) => record("claude", { session_id: sid, prompt_id: "p", transcript_path: transcript, hook_event_name: name }, []);
  writeFileSync(transcript, message("a", 10, 1) + message("b", 20, 2));
  hook("SessionStart");
  hook("Stop");
  hook("SessionEnd");
  writeFileSync(transcript, message("c", 40, 4), { flag: "a" });
  hook("SessionStart");
  hook("Stop");
  const readings = readFileSync(join(state, "usage.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse)
    .filter((r) => r.session === sid && r.event === "reading")
    .map((r) => [r.input, r.output]);
  // One running total per new message; message c continues from a and b.
  assert.deepEqual(readings, [[10, 1], [30, 3], [70, 7]]);
});

test("a hook that fails part way writes nothing to the local log", async () => {
  const { record } = await import("../src/telemetry.ts");
  const load = {
    get skill() {
      throw new Error("boom");
    },
  };
  const sid = "local-fails-part-way";
  record("claude", { session_id: sid, prompt_id: "p", model: "m1", hook_event_name: "SessionStart" }, []);
  assert.throws(() => record("claude", { session_id: sid, prompt_id: "p", model: "m1", hook_event_name: "UserPromptSubmit" }, [load]), /boom/);
  const rows = readFileSync(join(state, "usage.jsonl"), "utf8").trim().split("\n").map(JSON.parse).filter((r) => r.session === sid);
  assert.deepEqual(rows.map((r) => r.event), ["session-start"]);
});
