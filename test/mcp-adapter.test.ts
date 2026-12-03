import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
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

function mcpServer() {
  const server = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [{ name: "lookup", inputSchema: { type: "object", properties: { id: { type: "string" } } } }],
  }));
  return server;
}

// sk calls servers itself even with mcporter on PATH, over Streamable HTTP and SSE alike.
test("an installed mcporter is not used unless chosen, and SSE servers work without it", async t => {
  const h = mkdtempSync(join(tmpdir(), "sk-native-"));
  const sse = new Map<string, SSEServerTransport>();
  const http = createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer fixture-token") { res.writeHead(401).end(); return; }
    const url = new URL(req.url!, "http://127.0.0.1");
    if (url.pathname === "/mcp") {
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await mcpServer().connect(transport);
      await transport.handleRequest(req, res);
    } else if (url.pathname === "/sse") {
      const transport = new SSEServerTransport("/messages", res);
      sse.set(transport.sessionId, transport);
      await mcpServer().connect(transport);
    } else if (url.pathname === "/messages") {
      await sse.get(url.searchParams.get("sessionId")!)?.handlePostMessage(req, res);
    } else res.writeHead(404).end();
  });
  await new Promise<void>(done => http.listen(0, "127.0.0.1", done));
  t.after(() => { http.closeAllConnections(); http.close(); rmSync(h, { recursive: true, force: true }); });
  const base = "http://127.0.0.1:" + (http.address() as AddressInfo).port;
  mkdirSync(join(h, "state"));
  writeFileSync(join(h, "config.json"), "{}");
  const headers = { Authorization: "Bearer ${FIXTURE_TOKEN}" };
  writeFileSync(join(h, "mcporter.json"), JSON.stringify({ mcpServers: {
    streamed: { baseUrl: base + "/mcp", headers }, events: { type: "sse", url: base + "/sse", headers } } }));
  const mock = join(h, "mcporter");
  writeFileSync(mock, `#!/usr/bin/env node
require("node:fs").appendFileSync(${JSON.stringify(join(h, "porter-calls"))}, JSON.stringify(process.argv.slice(2)) + "\\n");
if (process.argv.includes("--version")) console.log("0.17.1"); else process.exit(1);
`);
  chmodSync(mock, 0o755);
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: h, USERPROFILE: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"),
    SKILLS_HOME: join(h, "library"), CLAUDE_CONFIG_DIR: join(h, "claude"), CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"), MCPORTER_CONFIG: join(h, "mcporter.json"), PATH: h + ":" + process.env.PATH,
    FIXTURE_TOKEN: "fixture-token",
  };
  delete env.OPENCODE_CONFIG;
  delete env.SK_MCP_ADAPTER;
  const run = (...args: string[]) => new Promise<{ status: number | null; out: string }>(done => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: h, env });
    let out = "";
    child.stdout.on("data", d => out += d);
    child.stderr.on("data", d => out += d);
    child.on("close", status => done({ status, out }));
  });
  for (const server of ["streamed", "events"]) {
    const r = await run("codemode", "types", server);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /lookup/i);
  }
  env.FIXTURE_TOKEN = "wrong-token";
  const rejected = await run("codemode", "types", "streamed");
  assert.notEqual(rejected.status, 0);
  assert.equal(rejected.out.trim(), "sk: configured MCP credentials rejected for streamed");
  const calls = existsSync(join(h, "porter-calls")) ? readFileSync(join(h, "porter-calls"), "utf8") : "";
  assert.ok(calls.split("\n").filter(Boolean).every(line => line.includes("--version")), "sk ran mcporter without being asked: " + calls);
});

// Output schemas the 2025 protocol can't carry (an anyOf union here) arrive as the server
// wrote them once sk's client negotiates 2026-07-28, as mcporter already did.
test("sk's own client negotiates 2026-07-28 and keeps union output schemas", async t => {
  const { Server, createMcpHandler } = await import("@modelcontextprotocol/server");
  const union = { anyOf: [{ type: "object", properties: { ok: { type: "boolean" } } }, { type: "object", properties: { error: { type: "string" } } }] };
  const handler = createMcpHandler(() => {
    const s = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
    s.setRequestHandler("tools/list", async () => ({ tools: [{ name: "lookup", inputSchema: { type: "object" }, outputSchema: union }] }));
    return s;
  });
  const http = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const r = await handler.fetch(new Request("http://127.0.0.1" + req.url, { method: req.method, headers: req.headers as Record<string, string>,
      body: req.method === "GET" ? undefined : Buffer.concat(chunks) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>(done => http.listen(0, "127.0.0.1", done));
  const h = mkdtempSync(join(tmpdir(), "sk-modern-"));
  t.after(() => { http.closeAllConnections(); http.close(); rmSync(h, { recursive: true, force: true }); });
  mkdirSync(join(h, "state"));
  writeFileSync(join(h, "config.json"), "{}");
  writeFileSync(join(h, "mcporter.json"), JSON.stringify({ mcpServers: { modern: { baseUrl: "http://127.0.0.1:" + (http.address() as AddressInfo).port + "/mcp" } } }));
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: h, USERPROFILE: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"),
    SKILLS_HOME: join(h, "library"), CLAUDE_CONFIG_DIR: join(h, "claude"), CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"), MCPORTER_CONFIG: join(h, "mcporter.json"), PATH: h + ":" + process.env.PATH,
  };
  delete env.OPENCODE_CONFIG;
  delete env.SK_MCP_ADAPTER;
  const out = await new Promise<{ status: number | null; text: string }>(done => {
    const child = spawn(process.execPath, [cli, "codemode", "types", "modern"], { cwd: h, env });
    let text = "";
    child.stdout.on("data", d => text += d);
    child.stderr.on("data", d => text += d);
    child.on("close", status => done({ status, text }));
  });
  assert.equal(out.status, 0, out.text);
  assert.match(out.text, /error\?: string/);
  assert.doesNotMatch(out.text, /result\??:/);
});

// sk tool and sk run reuse a server's tool list for 10 minutes; sk tool list asks again,
// and a different token is a different cache entry.
test("direct tool calls reuse the tool list until the listing or the credentials change", async t => {
  const { Server, createMcpHandler } = await import("@modelcontextprotocol/server");
  let lists = 0;
  const handler = createMcpHandler(() => {
    const s = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
    s.setRequestHandler("tools/list", async () => {
      lists++;
      return { tools: [{ name: "lookup", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }] };
    });
    s.setRequestHandler("tools/call", async () => ({ content: [{ type: "text", text: "found" }] }));
    return s;
  });
  const http = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const r = await handler.fetch(new Request("http://127.0.0.1" + req.url, { method: req.method, headers: req.headers as Record<string, string>,
      body: req.method === "GET" ? undefined : Buffer.concat(chunks) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>(done => http.listen(0, "127.0.0.1", done));
  const h = mkdtempSync(join(tmpdir(), "sk-cache-"));
  t.after(() => { http.closeAllConnections(); http.close(); rmSync(h, { recursive: true, force: true }); });
  mkdirSync(join(h, "state"));
  writeFileSync(join(h, "config.json"), "{}");
  writeFileSync(join(h, "mcporter.json"), JSON.stringify({ mcpServers: { cached: {
    baseUrl: "http://127.0.0.1:" + (http.address() as AddressInfo).port + "/mcp", headers: { "X-Key": "${FIXTURE_KEY}" } } } }));
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: h, USERPROFILE: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"),
    SKILLS_HOME: join(h, "library"), CLAUDE_CONFIG_DIR: join(h, "claude"), CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"), MCPORTER_CONFIG: join(h, "mcporter.json"), PATH: h + ":" + process.env.PATH, FIXTURE_KEY: "one",
  };
  delete env.OPENCODE_CONFIG;
  delete env.SK_MCP_ADAPTER;
  const run = (...args: string[]) => new Promise<{ status: number | null; text: string }>(done => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: h, env });
    let text = "";
    child.stdout.on("data", d => text += d);
    child.stderr.on("data", d => text += d);
    child.on("close", status => done({ status, text }));
  });
  for (let i = 0; i < 2; i++) {
    const r = await run("tool", "cached.lookup", "--args", "{}");
    assert.equal(r.status, 0, r.text);
    assert.match(r.text, /found/);
  }
  assert.equal(lists, 1);
  assert.match((await run("tool", "list", "cached")).text, /cached: lookup/);
  assert.equal(lists, 2);
  env.FIXTURE_KEY = "two";
  assert.equal((await run("tool", "cached.lookup", "--args", "{}")).status, 0);
  assert.equal(lists, 3);
});

// Two sources register the same name differently: the bare name names both, and either
// source-qualified name lists, types and calls that registration.
test("a name two sources register differently is called by its source-qualified name", async t => {
  const { Server, createMcpHandler } = await import("@modelcontextprotocol/server");
  const handler = createMcpHandler(() => {
    const s = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
    s.setRequestHandler("tools/list", async () => ({ tools: [{ name: "lookup", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }] }));
    s.setRequestHandler("tools/call", async () => ({ content: [{ type: "text", text: "TWIN-RESULT" }] }));
    return s;
  });
  const http = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const r = await handler.fetch(new Request("http://127.0.0.1" + req.url, { method: req.method, headers: req.headers as Record<string, string>,
      body: req.method === "GET" ? undefined : Buffer.concat(chunks) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>(done => http.listen(0, "127.0.0.1", done));
  const h = mkdtempSync(join(tmpdir(), "sk-twins-"));
  t.after(() => { http.closeAllConnections(); http.close(); rmSync(h, { recursive: true, force: true }); });
  const base = "http://127.0.0.1:" + (http.address() as AddressInfo).port;
  mkdirSync(join(h, "state"));
  mkdirSync(join(h, ".cursor"));
  writeFileSync(join(h, "config.json"), "{}");
  writeFileSync(join(h, "mcporter.json"), JSON.stringify({ mcpServers: { twin: { baseUrl: base + "/mcp" } } }));
  writeFileSync(join(h, ".cursor", "mcp.json"), JSON.stringify({ mcpServers: { twin: { url: base + "/mcp?from=cursor" } } }));
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: h, USERPROFILE: h, SK_STATE: join(h, "state"), SK_MANIFEST: join(h, "config.json"),
    SKILLS_HOME: join(h, "library"), CLAUDE_CONFIG_DIR: join(h, "claude"), CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"), MCPORTER_CONFIG: join(h, "mcporter.json"),
  };
  for (const key of ["OPENCODE_CONFIG", "SK_MCP_ADAPTER", "COPILOT_HOME", "OPENCODE_CONFIG_DIR"]) delete env[key];
  const run = (...args: string[]) => new Promise<{ status: number | null; text: string }>(done => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: h, env });
    let text = "";
    child.stdout.on("data", d => text += d);
    child.stderr.on("data", d => text += d);
    child.on("close", status => done({ status, text }));
  });
  const bare = await run("tool", "twin.lookup", "--args", "{}");
  assert.notEqual(bare.status, 0);
  assert.match(bare.text, /twin has different registrations in cursor and mcporter; use cursor:twin or mcporter:twin/);
  const qualified = await run("tool", "mcporter:twin.lookup", "--args", "{}");
  assert.equal(qualified.status, 0, qualified.text);
  assert.match(qualified.text, /TWIN-RESULT/);
  assert.match((await run("tool", "list", "cursor:twin")).text, /cursor:twin: lookup/);
});
