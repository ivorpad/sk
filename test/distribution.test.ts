import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import metadata from "../package.json" with { type: "json" };

test("a standalone copy of the skill runs the installed sk, or says how to install it, under a CommonJS parent", (t) => {
  const home = mkdtempSync(join(tmpdir(), "sk-standalone-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "package.json"), '{"type":"commonjs"}');
  const skill = join(home, "skill");
  cpSync(new URL("../skills/sk/", import.meta.url), skill, { recursive: true });
  writeFileSync(join(home, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const run = (args: string[], { input = "", bin }: { input?: string; bin?: string } = {}) =>
    spawnSync(process.execPath, [join(skill, "scripts", "sk.mjs"), ...args], {
      cwd: home,
      // SK_BIN names the sk the copy runs; the folder node is in may hold one already.
      env: { HOME: home, USERPROFILE: home, PATH: home, SKILLS_HOME: join(home, "library"), SK_BIN: bin ?? join(home, "sk") },
      encoding: "utf8",
      input,
    });
  const guide = readFileSync(join(skill, "references", "guide.md"), "utf8");
  assert.match(guide, /sk setup empty/);
  assert.match(guide, /## Hand-offs/);
  const loader = readFileSync(join(skill, "SKILL.md"), "utf8");
  assert.match(loader, /sk skill show/);
  assert.doesNotMatch(loader, /## Hand-offs/);
  // No sk installed: the copy says how to get one.
  const bare = run(["--version"], { bin: join(home, "no-sk") });
  assert.equal(bare.status, 127);
  assert.match(bare.stderr, /npm install -g \.\/ivorpad-sk-\*\.tgz/);
  // With the package's sk on PATH, the copy runs it.
  symlinkSync(fileURLToPath(new URL("../dist/sk.js", import.meta.url)), join(home, "sk"));
  assert.equal(run(["--version"]).stdout.trim(), metadata.version);
  assert.equal(run(["skill", "show"]).stdout, readFileSync(new URL("../skills/sk/references/guide.md", import.meta.url), "utf8"));
  const reply = run(["mcp"], { input: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n' }).stdout;
  assert.equal(JSON.parse(reply).result.serverInfo.version, metadata.version);
  assert.match(run(["setup", "--empty", "--dry-run"]).stdout, /[Cc]laude/);
});

