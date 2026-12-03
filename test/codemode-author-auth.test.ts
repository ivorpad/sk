import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

test("authoring HTTP tools uses the registration's tokenCommand to inspect schemas", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-author-auth-"));
  const home = join(root, "home"), skHome = join(home, ".sk"), manifest = join(skHome, "config.json");
  mkdirSync(skHome, { recursive: true });
  let authenticated = 0, rejected = 0;
  const http = createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer fixture-static-token") {
      rejected++;
      res.writeHead(401).end();
      return;
    }
    authenticated++;
    const server = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: "lookup", inputSchema: { type: "object" } }] }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>(done => http.listen(0, "127.0.0.1", done));
  t.after(() => { http.closeAllConnections(); http.close(); rmSync(root, { recursive: true, force: true }); });
  const helper = join(root, "token.cjs"), calls = join(root, "token-calls");
  writeFileSync(helper, `require("node:fs").appendFileSync(${JSON.stringify(calls)}, "called\\n"); process.stdout.write("fixture-static-token");`);
  const policy = { tokenCommand: [process.execPath, helper] };
  writeFileSync(manifest, JSON.stringify({ agents: [], codeMode: { "mcporter:fixture": policy } }));
  const config = join(root, "mcporter.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { fixture: { url: "http://127.0.0.1:" + (http.address() as AddressInfo).port + "/mcp" } } }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, SK_HOME: skHome,
    SK_STATE: join(root, "state"), SK_MANIFEST: manifest, SKILLS_HOME: join(root, "skills"), MCPORTER_CONFIG: config };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME", "SK_MCP_ADAPTER"])
    delete env[key];
  const run = (args: string[]) => new Promise<string>((done, fail) => {
    const child = spawn(process.execPath, [cli, "codemode", "add", ...args], { cwd: root, env });
    let output = "";
    child.stdout.on("data", data => output += data);
    child.stderr.on("data", data => output += data);
    child.on("error", fail);
    child.on("close", status => {
      try { assert.equal(status, 0, output); done(output); } catch (error) { fail(error); }
    });
  });
  for (const [name, flags] of [
    ["qualified", ["--tool", "mcporter:fixture.lookup"]],
    ["source", ["--from", "mcporter:fixture", "--tool", "lookup"]],
    ["search", ["--tool", "lookup"]],
  ] as const) {
    assert.doesNotMatch(await run([name, "--personal", ...flags]), /fixture-static-token/);
    assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")).workflows[name].steps, [{ tool: "mcporter:fixture.lookup" }]);
  }
  assert.ok(authenticated > 0);
  assert.equal(rejected, 0);
  assert.ok(readFileSync(calls, "utf8").split("\n").filter(Boolean).length >= 3);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")).codeMode["mcporter:fixture"], policy);
  assert.doesNotMatch(readFileSync(manifest, "utf8"), /fixture-static-token/);
});
