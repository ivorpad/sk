import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const terminal = "data:text/javascript," + encodeURIComponent(`
  Object.assign(process.stdin, { isTTY: true, setRawMode(raw) { this.isRaw = raw; return this; } });
  Object.assign(process.stdout, { isTTY: true, columns: 160, rows: 40 });
`);

function world(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "sk-task-commands-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), project = join(root, "project"), elsewhere = join(root, "elsewhere"), bin = join(root, "bin");
  const skHome = join(home, ".sk"), personal = join(skHome, "config.json"), manifest = join(project, ".sk.json");
  for (const dir of [home, project, elsewhere, bin, skHome]) mkdirSync(dir, { recursive: true });
  const config = join(root, "mcp.json");
  writeFileSync(config, '{"mcpServers":{}}');
  writeFileSync(join(bin, "quill"), '#!' + process.execPath + '\nconsole.log("fixture help");\n', { mode: 0o755 });
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, SK_HOME: skHome,
    SK_STATE: join(root, "state"), SK_MANIFEST: personal, SKILLS_HOME: join(root, "library"),
    PATH: bin, MCPORTER_CONFIG: config, SK_DISCOVERY_SYSTEM_PATHS: "0", NO_COLOR: "1" };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME"]) delete env[key];
  const run = (args: string[], status = 0, cwd = project) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8", timeout: 15_000 });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  async function tty(args: string[], answers: [string, string[]][]) {
    const child = spawn(process.execPath, ["--import", terminal, cli, ...args],
      { cwd: project, env: { ...env, TERM: "xterm-256color" }, timeout: 15_000 });
    const finished = once(child, "close");
    let pending = "", transcript = "";
    child.stderr.on("data", chunk => transcript += stripVTControlCharacters(String(chunk)));
    for await (const chunk of child.stdout) {
      const text = stripVTControlCharacters(String(chunk));
      pending += text;
      transcript += text;
      if (!answers.length && /Saved |Removed |Cancelled/.test(pending)) child.stdin.end();
      if (answers.length && pending.includes(answers[0][0])) {
        const [, keys] = answers.shift()!;
        pending = "";
        for (const key of keys) { child.stdin.write(key); await delay(25); }
      }
    }
    const [status] = await finished;
    assert.equal(status, 0, transcript);
    assert.deepEqual(answers, [], transcript);
    return transcript;
  }
  return { personal, manifest, elsewhere, skHome, run, tty };
}

const task = { steps: [{ cli: [process.execPath, "-e", 'console.log("task result")'] }] };

test("bare grouped add opens the editor, saves personally, runs elsewhere and removes by the same name", async t => {
  const w = world(t);
  writeFileSync(w.personal, JSON.stringify({ agents: [], keep: "setting" }));
  await w.tty(["add", "display:help"], [
    ["Choose a CLI or MCP tool", ["quill", "\r"]],
    ["Enter arguments for quill", ["help", "\r"]],
    ["Choose input for quill", ["Skip input", "\r"]],
    ["Ask before each run?", ["ask", "\r"]],
    ["Save /display:help", ["\x1b[B", "\r"]],
  ]);
  assert.ok(JSON.parse(readFileSync(w.personal, "utf8")).workflows["display:help"]);
  assert.equal(existsSync(w.manifest), false);
  assert.match(w.run(["run", "display:help", "--confirm", "display:help.step1"], 0, w.elsewhere), /fixture help/);
  w.run(["remove", "display:help"]);
  const saved = JSON.parse(readFileSync(w.personal, "utf8"));
  assert.equal(saved.keep, "setting");
  assert.equal(saved.workflows?.["display:help"], undefined);
  assert.match(w.run(["run", "display:help"], 2), /unknown task/);
});

test("remove resolves a project task and keeps sibling settings", t => {
  const w = world(t);
  writeFileSync(w.personal, '{"agents":[]}');
  writeFileSync(w.manifest, JSON.stringify({ keep: true, workflows: { report: task, sibling: task } }));
  w.run(["remove", "report"]);
  assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")), { keep: true, workflows: { sibling: task } });
});

for (const choice of ["task", "skill"] as const) test(`remove asks which matching ${choice} to remove and shows both paths`, async t => {
  const w = world(t);
  const original = JSON.stringify({ agents: [], skills: { report: "core" }, keep: "personal" });
  const project = JSON.stringify({ workflows: { report: task }, keep: "project" });
  writeFileSync(w.personal, original);
  writeFileSync(w.manifest, project);
  const denied = w.run(["remove", "report"], 2);
  assert.ok(denied.includes(w.personal), denied);
  assert.ok(denied.includes(w.manifest), denied);
  assert.equal(readFileSync(w.personal, "utf8"), original);
  assert.equal(readFileSync(w.manifest, "utf8"), project);
  await w.tty(["remove", "report"], [["Remove which report?", ["\x1b"]]]);
  assert.equal(readFileSync(w.personal, "utf8"), original);
  assert.equal(readFileSync(w.manifest, "utf8"), project);
  const transcript = await w.tty(["remove", "report"], [["Remove which report?", choice === "task" ? ["\r"] : ["\x1b[B", "\r"]]]);
  assert.ok(transcript.includes(w.personal), transcript);
  assert.ok(transcript.includes(w.manifest), transcript);
  if (choice === "task") {
    assert.equal(readFileSync(w.personal, "utf8"), original);
    assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")), { keep: "project" });
  } else {
    assert.equal(readFileSync(w.manifest, "utf8"), project);
    assert.deepEqual(JSON.parse(readFileSync(w.personal, "utf8")).skills, {});
  }
});

for (const edited of [false, true]) test(`grouped removal preserves ${edited ? "an edited menu" : "extra files beside its menu"}`, t => {
  const w = world(t);
  writeFileSync(w.personal, JSON.stringify({ agents: [], workflows: { "display:help": task } }));
  w.run(["sync"]);
  const dir = join(w.skHome, "task-skills", "display", "help"), menu = join(dir, "SKILL.md"), extra = join(dir, "notes.txt");
  assert.ok(existsSync(menu));
  writeFileSync(extra, "my notes");
  if (edited) writeFileSync(menu, "My own menu\n");
  w.run(["remove", "display:help"]);
  assert.equal(readFileSync(extra, "utf8"), "my notes");
  if (edited) assert.equal(readFileSync(menu, "utf8"), "My own menu\n");
  else assert.equal(existsSync(menu), false);
});
