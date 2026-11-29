import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
const task = { steps: [{ as: "answer", cli: ["orly"], stdin: { from: "input" } }] };

function project(t: TestContext) {
  const temp = mkdtempSync(join(tmpdir(), "sk-remove-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "project"), home = join(temp, "home"), state = join(temp, "state");
  mkdirSync(root);
  mkdirSync(home);
  const env = { ...process.env, HOME: home, USERPROFILE: home, SK_STATE: state,
    SK_MANIFEST: join(home, "sk.json"), SKILLS_HOME: join(home, "library"),
    CODEX_HOME: join(home, ".codex"), CLAUDE_CONFIG_DIR: join(home, ".claude"), XDG_CONFIG_HOME: join(home, ".config") };
  const file = join(root, ".sk.json");
  function run(args: string[], status = 0, cwd = root) {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8" });
    assert.equal(r.status, status, r.stderr + r.stdout);
    return r.stdout + r.stderr;
  }
  const skill = (name: string) => join(root, ".agents/skills", name, "SKILL.md");
  const link = (name: string) => join(root, ".opencode/commands", name + ".md");
  const exists = (path: string) => !!lstatSync(path, { throwIfNoEntry: false });
  return { root, state, file, run, skill, link, exists };
}

test("remove deletes the last project task and its generated commands even if its receipt was lost", t => {
  const { root, state, file, run, link } = project(t);
  writeFileSync(file, JSON.stringify({ workflows: { orly: task } }));
  run(["sync"]);
  assert.ok(lstatSync(link("orly")).isSymbolicLink());
  rmSync(join(state, "workflow-menus"), { recursive: true });
  assert.match(run(["codemode", "remove", "orly"]), /Removed orly/);
  assert.deepEqual(readdirSync(root), []);
  assert.doesNotMatch(run(["codemode", "list"]), /orly/);
  assert.match(run(["run", "orly"], 2), /unknown task orly/);
  assert.match(run(["codemode", "remove", "orly"], 2), /no saved task/);
  assert.match(run(["codemode", "clean"]), /No stale/);
  assert.deepEqual(readdirSync(root), []);
});

test("remove respects picker aliases, sibling workflows, server registrations and user files", t => {
  const { root, file, run, skill, link, exists } = project(t);
  const script = join(root, "report.ts");
  writeFileSync(script, "export default 42");
  const sibling = { steps: [{ cli: ["cat"] }] };
  const keep = { allow: ["lookup"] };
  const codeMode = { tickets: { ...keep, workflows: { report: { picker: "brief", file: "./report.ts" } } } };
  const original = { note: "project setting", codeMode, workflows: { orly: { ...task, picker: "ask" }, sibling } };
  writeFileSync(file, JSON.stringify(original));
  run(["sync"]);
  const edit = "My own command\n";
  writeFileSync(skill("ask"), edit);
  run(["codemode", "remove", "orly"]);
  assert.equal(readFileSync(skill("ask"), "utf8"), edit);
  assert.ok(!exists(link("ask")));
  assert.ok(exists(link("sibling")) && exists(link("brief")));
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { ...original, workflows: { sibling } });
  run(["codemode", "remove", "tickets.report"]);
  assert.ok(!exists(skill("brief")) && !exists(link("brief")));
  assert.equal(readFileSync(script, "utf8"), "export default 42");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { ...original, workflows: { sibling }, codeMode: { tickets: keep } });
});

test("clean prunes stale entries after a manual manifest edit without rewriting the manifest or repairing active tasks", t => {
  const { file, root, run, skill, link, exists } = project(t);
  mkdirSync(join(root, ".git"));
  const nested = join(root, "nested");
  mkdirSync(nested);
  writeFileSync(file, JSON.stringify({ workflows: { keep: task, stale: task } }));
  run(["sync"]);
  const edited = '{"workflows": {"keep": ' + JSON.stringify(task) + '}}\n';
  writeFileSync(file, edited);
  rmSync(link("keep"));
  assert.match(run(["codemode", "clean"], 0, nested), /Cleaned/);
  assert.equal(readFileSync(file, "utf8"), edited);
  assert.ok(exists(skill("keep")) && !exists(link("keep")));
  assert.ok(!exists(skill("stale")) && !exists(link("stale")));
  rmSync(file);
  assert.match(run(["codemode", "clean"]), /Cleaned/);
  assert.ok(!exists(skill("keep")) && !exists(file));
  assert.match(run(["codemode", "clean"]), /No stale/);
});
