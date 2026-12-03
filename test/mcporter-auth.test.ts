import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

test("a 401 through mcporter reads as an authentication failure, not a config error", t => {
  const h = mkdtempSync(join(tmpdir(), "sk-porter-auth-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  mkdirSync(join(h, "state"));
  writeFileSync(join(h, "config.json"), "{}");
  writeFileSync(join(h, "mcporter.json"), JSON.stringify({ mcpServers: { own: { baseUrl: "https://mcp.example.invalid/mcp" } } }));
  // mcporter 0.17.1 exits 1 and still prints this JSON when the server answers 401.
  const mock = join(h, "mcporter");
  writeFileSync(mock, `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a.includes("--version")) { console.log("0.17.1"); process.exit(0); }
if (a.includes("import")) { console.log(JSON.stringify({ entries: [] })); process.exit(0); }
if (a.includes("config")) { console.log(JSON.stringify({ servers: [{ name: "own", baseUrl: "https://mcp.example.invalid/mcp" }] })); process.exit(0); }
console.log(JSON.stringify({ name: "own", status: "auth", issue: { kind: "auth", rawMessage: "SSE error: Non-200 status code (401)", statusCode: 401 } }));
process.exit(1);
`);
  chmodSync(mock, 0o755);
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: h, USERPROFILE: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"),
    SKILLS_HOME: join(h, "library"), CLAUDE_CONFIG_DIR: join(h, "claude"), CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"), MCPORTER_CONFIG: join(h, "mcporter.json"), PATH: h + ":" + process.env.PATH,
    SK_MCP_ADAPTER: "mcporter",
  };
  delete env.OPENCODE_CONFIG;
  const r = spawnSync(process.execPath, [cli, "codemode", "types", "own"], { cwd: h, env, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /authentication failed for own \(HTTP 401\)/);
});
