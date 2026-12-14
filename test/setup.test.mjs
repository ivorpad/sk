import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync, rmSync, existsSync, symlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { serviceUnit } from "../src/service.ts";
const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
test("setup dry-run, adoption, update and uninstall restore config and the original skill", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-setup-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const name of ["claude", "codex", "cursor-agent", "opencode"])
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const env = {
    HOME: root,
    PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0",
    SK_STATE: join(root, "state"),
    SK_MANIFEST: join(root, "manifest.json"),
    SKILLS_HOME: join(root, "library"),
  };
  const original = {
    ".claude/skills/sample/SKILL.md": "---\nname: sample\ndescription: sample\n---\n",
    ".claude.json": '{ "mcpServers": {} }\n',
    ".codex/config.toml": "# initial bytes",
    ".codex/AGENTS.md": "original\n",
    ".config/opencode/opencode.jsonc": "{\n// retained comment\n}\n",
    ".cursor/hooks.json": '{"version":1, "hooks":{}}',
  };
  for (const [p, s] of Object.entries(original)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), s);
  }
  function run(...args) {
    const p = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr + p.stdout);
  }
  run("setup", "--adopt", "--dry-run");
  assert.equal(existsSync(env.SK_STATE), false);
  run("setup", "--adopt");
  assert.equal(existsSync(join(root, "library/sample/SKILL.md")), true);
  const first = readFileSync(join(root, ".claude.json"), "utf8");
  run("setup");
  run("update");
  assert.equal(readFileSync(join(root, ".claude.json"), "utf8"), first);
  run("uninstall");
  run("uninstall");
  for (const [p, s] of Object.entries(original)) assert.equal(readFileSync(join(root, p), "utf8"), s, p);
  for (const p of [
    "manifest.json",
    "manifest.lock.json",
    "library/sample",
    ".claude/skills/sk",
    ".codex/config.toml.bak-sk-menu",
    ".codex/hooks.json",
    ".config/opencode/plugins/sk-telemetry.js",
    ".cursor/skills/sk-library",
  ])
    assert.equal(existsSync(join(root, p)), false, p);
});
for (const scenario of ["missing backup", "edited backup", "edited harness", "harness linked to library", "a second harness copy"]) {
  test("uninstall keeps the original adopted skill with " + scenario, (t) => {
    const root = mkdtempSync(join(tmpdir(), "sk-adoption-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const bin = join(root, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const env = { HOME: root, PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0", SK_STATE: join(root, "state"),
      SK_MANIFEST: join(root, "manifest.json"), SKILLS_HOME: join(root, "library") };
    function run(...args) {
      const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    }
    const harness = join(root, ".claude", "skills", "sample");
    const libraryCopy = join(env.SKILLS_HOME, "sample");
    const shared = join(root, ".agents", "skills", "sample");
    mkdirSync(harness, { recursive: true });
    writeFileSync(join(harness, "SKILL.md"), "---\nname: sample\ndescription: sample\n---\n");
    writeFileSync(join(harness, "notes.txt"), "original");
    if (scenario === "a second harness copy") cpSync(harness, shared, { recursive: true });
    run("setup", "--adopt");
    const { moves } = JSON.parse(readFileSync(join(env.SK_STATE, "state.json"), "utf8")).setup;
    const move = moves.find((m) => m.src.endsWith(join(".claude", "skills", "sample")));
    if (scenario === "edited backup") writeFileSync(join(move.backup, "notes.txt"), "edited");
    else rmSync(move.backup, { recursive: true });
    if (scenario === "edited harness") {
      mkdirSync(harness);
      writeFileSync(join(harness, "notes.txt"), "edited");
    }
    if (scenario === "harness linked to library") {
      rmSync(dirname(harness), { recursive: true });
      symlinkSync(env.SKILLS_HOME, dirname(harness), "dir");
    }
    const message = run("uninstall");
    run("uninstall");
    if (scenario === "a second harness copy") {
      assert.equal(readFileSync(join(shared, "notes.txt"), "utf8"), "original");
      assert.equal(existsSync(libraryCopy), false);
      assert.ok(!message.includes("Kept adopted skill at " + libraryCopy));
      return;
    }
    assert.equal(readFileSync(join(libraryCopy, "notes.txt"), "utf8"), "original");
    assert.ok(message.includes("Kept adopted skill at " + libraryCopy));
    if (scenario.startsWith("edited")) assert.equal(readFileSync(join(harness, "notes.txt"), "utf8"), "edited");
  });
}

test("the shared service unit listens on loopback", () => {
  assert.match(serviceUnit("darwin", 7340).text, /127\.0\.0\.1:7340/);
});

test("setup run again sets up an agent added to \"agents\" since, such as Pi, and uninstall takes it out", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-setup-pi-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const name of ["cursor-agent", "pi"]) writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  mkdirSync(join(root, ".cursor"), { recursive: true });
  mkdirSync(join(root, ".pi", "agent"), { recursive: true });
  writeFileSync(join(root, ".pi", "agent", "settings.json"), "{}");
  mkdirSync(join(root, "lib", "a", "one"), { recursive: true });
  writeFileSync(join(root, "lib", "a", "one", "SKILL.md"), "---\nname: one\ndescription: One.\n---\nbody\n");
  const env = { HOME: root, PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0", SK_STATE: join(root, "state"), SK_MANIFEST: join(root, "manifest.json"), SKILLS_HOME: join(root, "library") };
  const run = (...args) => {
    const p = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr + p.stdout);
  };
  run("setup", "--dir", join(root, "lib"), "--yes");
  const manifest = JSON.parse(readFileSync(env.SK_MANIFEST, "utf8"));
  assert.deepEqual(manifest.agents, ["cursor"], "setup leaves Pi out by itself");
  writeFileSync(env.SK_MANIFEST, JSON.stringify({ ...manifest, agents: ["cursor", "pi"] }));
  run("setup");
  assert.equal(existsSync(join(root, ".pi", "agent", "skills", "sk", "SKILL.md")), true);
  assert.equal(existsSync(join(root, ".pi", "agent", "skills", "sk-library", "team-a-one", "SKILL.md")), true);
  assert.deepEqual(JSON.parse(readFileSync(env.SK_MANIFEST, "utf8")).agents, ["cursor", "pi"]);
  run("uninstall");
  assert.equal(existsSync(join(root, ".pi", "agent", "skills", "sk")), false);
  assert.equal(existsSync(join(root, ".pi", "agent", "skills", "sk-library", "team-a-one", "SKILL.md")), false);
});
