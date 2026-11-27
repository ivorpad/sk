import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import metadata from "../package.json" with { type: "json" };

test("a standalone skill runs from either CLI filename under a CommonJS parent", (t) => {
  const home = mkdtempSync(join(tmpdir(), "sk-standalone-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "package.json"), '{"type":"commonjs"}');
  const skill = join(home, "skill");
  cpSync(new URL("../skills/sk/", import.meta.url), skill, { recursive: true });
  writeFileSync(join(home, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const run = (file: string, args: string[], input = "") =>
    execFileSync(process.execPath, [join(skill, "scripts", file), ...args], {
      cwd: home,
      env: { HOME: home, USERPROFILE: home, PATH: home, SKILLS_HOME: join(home, "library") },
      encoding: "utf8",
      input,
    });
  for (const file of ["sk.js", "sk.mjs"]) assert.equal(run(file, ["--version"]).trim(), metadata.version);
  const reply = run("sk.js", ["mcp"], '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n');
  assert.equal(JSON.parse(reply).result.serverInfo.version, metadata.version);
  assert.match(run("sk.js", ["setup", "--empty", "--dry-run"]), /[Cc]laude/);
});
