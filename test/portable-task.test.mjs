import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));

function project(t) {
  const root = mkdtempSync(join(tmpdir(), "sk-portable-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const project = join(root, "project"), source = join(root, "source");
  mkdirSync(project);
  const manifest = join(root, "manifest.json");
  writeFileSync(manifest, JSON.stringify({ sources: [{ name: "team", dir: source }] }));
  const env = { HOME: root, SK_STATE: join(root, "state"), SK_MANIFEST: manifest,
    SKILLS_HOME: join(root, "library"), PATH: process.env.PATH };
  const run = (cwd, ...args) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8", timeout: 15000 });
    assert.ifError(r.error);
    return r;
  };
  return { root, project, source, run };
}

test("exported task in a configured source preserves error output and local imports", t => {
  const w = project(t);
  writeFileSync(join(w.project, "format.ts"), 'export { format } from "./value.ts";');
  writeFileSync(join(w.project, "value.ts"), 'export const format = () => "portable";');
  writeFileSync(join(w.project, "suffix.cjs"), 'exports.suffix = "-cjs";');
  writeFileSync(join(w.project, "append.cjs"), 'const s = require("./suffix.cjs"); exports.format = input => input + s.suffix;');
  const task = { steps: [{ script: "format.ts#format" }, { script: "append.cjs#format" }, { cli: [process.execPath, "-e", "process.stdin.pipe(process.stdout)"] }] };
  writeFileSync(join(w.project, ".sk.json"), JSON.stringify({ workflows: { report: task } }));
  const denied = w.run(w.project, "run", "report");
  assert.match(denied.stderr, /--confirm report.step3/);
  const exported = w.run(w.project, "codemode", "export", "report", w.source);
  assert.equal(exported.status, 0, exported.stderr);
  rmSync(w.project, { recursive: true });
  const deniedSkill = w.run(w.root, "run", "report");
  assert.equal(deniedSkill.status, denied.status);
  assert.equal(deniedSkill.stderr, denied.stderr);
  const r = w.run(w.root, "run", "report", "--confirm", "report.step3");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /"portable-cjs"/);
});

test("skill deadline stops the CLI and its ordinary descendant", t => {
  const w = project(t);
  const pidFile = join(w.root, "pid");
  const child = "require('node:fs').writeFileSync(process.argv[1],String(process.pid));setTimeout(()=>{},12000)";
  const parent = "require('node:child_process').spawn(process.execPath,['-e',process.argv[1],process.argv[2]],{stdio:'ignore'});setTimeout(()=>{},12000)";
  const dir = join(w.source, "slow");
  mkdirSync(join(dir, "references"), { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), '---\nname: slow\nmetadata: {sk-contract: references/sk.json}\n---\n');
  writeFileSync(join(dir, "references/sk.json"), JSON.stringify({ schemaVersion: 1, timeoutMs: 3000,
    task: { steps: [{ cli: [process.execPath, "-e", parent, child, pidFile] }] } }));
  const r = w.run(w.root, "run", "slow", "--confirm", "slow.step1");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /deadline/);
  assert.ok(existsSync(pidFile), "grandchild started");
  const pid = Number(readFileSync(pidFile, "utf8"));
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
});
