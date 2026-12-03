import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

test("personal authoring saves grouped CLI and script tasks in the user manifest", t => {
  const root = mkdtempSync(join(tmpdir(), "sk-personal-author-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), project = join(root, "project"), elsewhere = join(root, "elsewhere");
  const skHome = join(home, ".sk"), manifest = join(skHome, "config.json");
  for (const dir of [skHome, project, elsewhere]) mkdirSync(dir, { recursive: true });
  const initial = { agents: [], custom: { keep: true } };
  writeFileSync(manifest, JSON.stringify(initial));
  writeFileSync(join(project, "filter.ts"), `export default (query: string, help: string) => help.trim().split("\\n").filter(line => line.includes(query)).join("\\n");`);
  const env = { ...process.env, HOME: home, USERPROFILE: home, SK_HOME: skHome,
    SK_STATE: join(root, "state"), SK_MANIFEST: manifest, SKILLS_HOME: join(root, "skills") };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME"])
    delete env[key as keyof typeof env];
  const run = (args: string[], cwd = project, status = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8", timeout: 30_000 });
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  assert.doesNotMatch(run(["add", "betterdisplay:help", "--cli", "printf", "brightness help\\nvolume help\\n",
    "--confirmation", "ask", "--script", "filter.ts", "--bindings", '{"2":["input","step1"]}', "--yes"]), /--personal/);
  const saved = () => JSON.parse(readFileSync(manifest, "utf8"));
  assert.deepEqual(saved().custom, initial.custom);
  assert.deepEqual(saved().agents, initial.agents);
  assert.equal(existsSync(join(project, ".sk.json")), false);
  assert.equal(realpathSync(resolve(skHome, saved().workflows["betterdisplay:help"].steps[1].script)), realpathSync(join(project, "filter.ts")));
  const output = run(["run", "betterdisplay:help", "brightness", "--confirm", "betterdisplay:help.step1"], elsewhere);
  assert.match(output, /brightness help/);
  assert.doesNotMatch(output, /volume help/);
  assert.match(run(["codemode", "add", "betterdisplay:help", "--personal"], project, 2), /sk add betterdisplay:help in a terminal/);
  assert.match(run(["codemode", "add", "--personal"], project, 2), /Usage/);
  const before = readFileSync(manifest, "utf8");
  run(["codemode", "add", "betterdisplay:help", "--personal", "--cli", "printf", "brightness help\\nvolume help\\n",
    "--confirmation", "ask", "--script", "filter.ts", "--bindings", '{"2":["input","step1"]}', "--yes"]);
  assert.equal(readFileSync(manifest, "utf8"), before);
  run(["codemode", "add", "another", "--cli", "echo", "hello", "--confirmation", "ask", "--personal"]);
  assert.deepEqual(saved().workflows.another.steps, [{ cli: ["echo", "hello"], confirmation: "ask" }]);
  assert.match(run(["codemode", "add", "group::invalid", "--cli", "echo"], project, 2), /Usage/);
  assert.match(run(["codemode", "add", "group:portable", "--skill", "--cli", "echo"], project, 2), /plain task name/);
  assert.match(run(["codemode", "add", "portable", "--skill", "--personal", "--cli", "echo"], project, 2), /cannot be combined/);
});
