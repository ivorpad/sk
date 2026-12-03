import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

test("--help, -h and a missing required argument all show the command's help page", t => {
  const h = mkdtempSync(join(tmpdir(), "sk-help-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"), SKILLS_HOME: join(h, "library") };
  const sk = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: h, env, encoding: "utf8" });
  const page = sk("codemode", "login", "--help");
  assert.equal(page.status, 0);
  assert.match(page.stdout, /^Sign in to a registered HTTP MCP server\n\nUsage: sk codemode login <server>/);
  assert.equal(sk("codemode", "login", "-h").stdout, page.stdout);
  const bare = sk("codemode", "login");
  assert.equal(bare.status, 2);
  assert.equal(bare.stderr, page.stdout);
  assert.match(sk("codemode", "--help").stdout, /Use sk codemode <command> --help for details\./);
  assert.doesNotMatch(sk("--help").stdout + sk("help", "all").stdout, /sk help <command>/);
});
