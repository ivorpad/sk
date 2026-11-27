import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { serviceUnit } from "../src/service.mjs";
const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
test("setup dry-run, adoption, update and uninstall restore config and the original skill", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-setup-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const name of ["claude", "codex", "cursor-agent", "opencode"])
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const env = {
    HOME: root,
    PATH: bin,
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
test("the shared service unit listens on loopback", () => {
  assert.match(serviceUnit("darwin", 7340).text, /127\.0\.0\.1:7340/);
});
