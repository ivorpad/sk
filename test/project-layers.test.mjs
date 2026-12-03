import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
test("a package is one choice; other layers add native project skills without installing them globally", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-layers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"),
    lib = join(root, "library"),
    repo = join(root, "project"),
    cwd = join(repo, "sub");
  const write = (file, text) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  for (const [path, name] of [
    ["data-analyst/skills/analyze", "analyze"],
    ["data-analyst/skills/run-query", "run-query"],
    ["ops/first", "first"],
    ["ops/second", "second"],
    ["ops/third", "third"],
    ["ops/mine", "mine"],
  ])
    write(join(lib, path, "SKILL.md"), `---\nname: ${name}\ndescription: Use when testing ${name}.\n---\n`);
  write(join(lib, "data-analyst/plugin.json"), JSON.stringify({ name: "data-analyst", version: "1.0" }));
  const manifest = join(home, "manifest.json");
  write(manifest, JSON.stringify({ source: { dir: lib }, agents: ["claude", "codex"], skills: { mine: { tier: "core" } } }));
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(cwd);
  const sk = (inDir, ...args) =>
    execFileSync(process.execPath, [cli, ...args], {
      cwd: inDir,
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_MANIFEST: manifest },
    });
  sk(root, "add", "data-analyst");
  const user = JSON.parse(readFileSync(manifest));
  assert.deepEqual(user.bundles, { "data-analyst": { tier: "core" } });
  assert.deepEqual(Object.keys(user.skills), ["mine"]);
  assert.ok(existsSync(join(home, ".claude/skills/data-analyst:analyze/SKILL.md")));
  for (const [file, id] of [
    [join(repo, ".sk.json"), "first"],
    [join(cwd, ".sk.json"), "second"],
    [join(cwd, ".sk.local.json"), "third"],
  ])
    write(file, JSON.stringify({ skills: { [id]: { tier: "core" } } }));
  const report = JSON.parse(sk(cwd, "sync", "--dry-run", "--json"));
  assert.deepEqual(report.provenance.map((x) => x.skill).sort(), ["data-analyst:analyze", "data-analyst:run-query", "ops:first", "ops:mine", "ops:second", "ops:third"]);
  assert.match(report.provenance.find((x) => x.skill === "ops:first").layer, /^repository /);
  assert.match(sk(cwd, "sync", "--dry-run"), /third from local/);
  sk(cwd, "sync");
  assert.ok(existsSync(join(repo, ".claude/skills/ops:first/SKILL.md")));
  assert.ok(existsSync(join(cwd, ".agents/skills/ops:second/SKILL.md")));
  assert.ok(!existsSync(join(home, ".claude/skills/ops:first")));
  assert.equal(
    JSON.parse(sk(root, "sync", "--dry-run", "--json")).provenance.some((x) => x.skill === "ops:first"),
    false,
  );
  rmSync(join(cwd, ".sk.local.json"));
  sk(cwd, "sync");
  assert.ok(!existsSync(join(cwd, ".agents/skills/ops:third")));
  sk(root, "remove", "data-analyst");
  assert.ok(!existsSync(join(home, ".claude/skills/data-analyst:analyze")));
  assert.ok(existsSync(join(home, ".claude/skills/ops:mine")));
});
