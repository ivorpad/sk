import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

function world(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "sk-confirmation-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), project = join(root, "project"), personal = join(home, ".sk", "config.json");
  mkdirSync(join(home, ".sk"), { recursive: true });
  mkdirSync(project);
  writeFileSync(personal, '{"agents":[]}');
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, SK_HOME: join(home, ".sk"),
    SK_STATE: join(root, "state"), SK_MANIFEST: personal, SKILLS_HOME: join(root, "skills"),
    SK_DISCOVERY_SYSTEM_PATHS: "0" };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME"]) delete env[key];
  const run = (args: string[], status = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: project, env, encoding: "utf8", timeout: 20_000 });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  return { personal, project, run };
}

test("new CLI authoring requires a choice even with --yes and saves neither omission", t => {
  const w = world(t), before = readFileSync(w.personal, "utf8");
  for (const extra of [[], ["--yes"]]) {
    const output = w.run(["add", "display:info", "--cli", "echo", "identifiers", ...extra], 2);
    assert.match(output, /confirmation/i);
    assert.match(output, /echo identifiers.*stdin: input/);
    assert.match(output, /ask/);
    assert.match(output, /direct/);
    assert.equal(readFileSync(w.personal, "utf8"), before);
    assert.equal(existsSync(join(w.project, ".sk.json")), false);
  }
});

for (const named of [false, true]) test(`${named ? "named" : "sequential"} personal steps follow the saved choice and legacy steps ask`, t => {
  const w = world(t);
  const step = { ...(named ? { as: "info" } : {}), cli: ["echo", "display identifiers"] };
  for (const confirmation of [undefined, "ask", "direct"]) {
    writeFileSync(w.personal, JSON.stringify({ agents: [], workflows: { "display:info": {
      steps: [{ ...step, ...(confirmation && { confirmation }) }],
    } } }));
    const output = w.run(["run", "display:info"], confirmation === "direct" ? 0 : 2);
    if (confirmation === "direct") assert.match(output, /display identifiers/);
    else assert.match(output, /--confirm display:info.step1/);
  }
});

test("an existing named personal task can change confirmation without rebuilding its arguments", t => {
  const w = world(t);
  const step = { as: "info", cli: ["echo"], args: [{ prefix: "display=", value: { from: "input" } }] };
  writeFileSync(w.personal, JSON.stringify({ agents: [], workflows: { "display:info": { steps: [step] } } }));
  w.run(["add", "display:info", "--confirmation", "direct"]);
  assert.match(w.run(["run", "display:info", "main"]), /display=main/);
  assert.deepEqual(JSON.parse(readFileSync(w.personal, "utf8")).workflows["display:info"].steps[0],
    { ...step, confirmation: "direct" });
  w.run(["add", "display:info", "--confirmation", "ask"]);
  assert.match(w.run(["run", "display:info", "main"], 2), /--confirm display:info.step1/);
});

test("project direct choices are granted by authoring and stop applying after an argument changes", t => {
  const w = world(t), manifest = join(w.project, ".sk.json");
  w.run(["add", "info", "--cli", "echo", "before", "--confirmation", "direct"]);
  assert.match(w.run(["run", "info"]), /before/);
  const saved = JSON.parse(readFileSync(manifest, "utf8"));
  saved.workflows.info.steps[0].cli[1] = "after";
  writeFileSync(manifest, JSON.stringify(saved));
  assert.match(w.run(["run", "info"], 2), /--confirm info.step1/);
  w.run(["add", "info", "--confirmation", "direct"]);
  assert.match(w.run(["run", "info"]), /after/);
  w.run(["codemode", "remove", "info"]);
  writeFileSync(manifest, JSON.stringify(saved));
  assert.match(w.run(["run", "info"], 2), /--confirm info.step1/);
});

test("export asks on each run and portable authoring explains that choice", t => {
  const w = world(t);
  w.run(["add", "info", "--cli", "echo", "info", "--confirmation", "direct"]);
  w.run(["codemode", "export", "info", "exports"]);
  const contract = JSON.parse(readFileSync(join(w.project, "exports/info/references/sk.json"), "utf8"));
  assert.equal(contract.task.steps[0].confirmation, "ask");
  assert.match(w.run(["run", "info"]), /info/);
  const message = w.run(["codemode", "add", "portable", "--skill", "--cli", "echo", "info", "--confirmation", "direct"], 2);
  assert.match(message, /Portable CLI steps require --confirmation ask/);
});

test("a project manifest cannot grant itself direct execution and mixed steps still ask", t => {
  const w = world(t), manifest = join(w.project, ".sk.json");
  writeFileSync(manifest, JSON.stringify({ workflows: { info: { steps: [{ cli: ["echo", "untrusted"], confirmation: "direct" }] } } }));
  assert.match(w.run(["run", "info"], 2), /--confirm info.step1/);
  writeFileSync(w.personal, JSON.stringify({ agents: [], workflows: { "display:info": { steps: [
    { cli: ["echo", "direct"], confirmation: "direct" }, { cli: ["echo", "ask"], confirmation: "ask" },
  ] } } }));
  assert.match(w.run(["run", "display:info"], 2), /--confirm display:info.step2/);
  assert.match(w.run(["run", "display:info", "--confirm", "display:info.step2"]), /ask/);
});

test("a direct choice in the personal manifest applies in the personal command directory", t => {
  const w = world(t);
  w.run(["codemode", "add", "info", "--personal", "--cli", "pwd", "--confirmation", "direct"]);
  symlinkSync(w.personal, join(w.project, ".sk.json"));
  assert.match(w.run(["run", "info"], 2), /--confirm info.step1/);
});

test("authoring help tells agents to obtain a choice and use the user's existing preference", t => {
  const w = world(t);
  for (const args of [["add", "--help"], ["codemode", "add", "--help"], ["skill", "show"]]) {
    const output = w.run(args);
    assert.match(output, /--confirmation/);
    assert.match(output, /ask.*direct|direct.*ask/s);
    assert.match(output, /already|specified|preference/i);
  }
});

test("an imported portable skill cannot authorize direct host execution", t => {
  const w = world(t), library = join(w.project, "portable");
  mkdirSync(join(library, "references"), { recursive: true });
  writeFileSync(join(library, "SKILL.md"), '---\nname: portable\nmetadata: {sk-contract: references/sk.json}\n---\n');
  writeFileSync(join(library, "references", "sk.json"), JSON.stringify({
    schemaVersion: 1, timeoutMs: 10000, task: { steps: [{ cli: ["echo", "portable direct"], confirmation: "direct" }] },
  }));
  writeFileSync(w.personal, JSON.stringify({ agents: [], sources: [{ name: "fixture", dir: w.project }] }));
  assert.match(w.run(["run", "portable"], 2), /--confirm portable.step1/);
});
