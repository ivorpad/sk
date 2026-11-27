// Run: npm test
// The library as an MCP server: over stdio and over HTTP, from a library in a temp folder.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.mjs");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-mcp-")));
  const add = (path, name) => {
    mkdirSync(join(root, "library", path), { recursive: true });
    writeFileSync(join(root, "library", path, "SKILL.md"), `---\nname: ${JSON.stringify(name)}\ndescription: ${name} skill. Use when asked.\n---\n`);
  };
  add("security/vault", "vault");
  add("agents/sk", "sk");
  mkdirSync(join(root, "library", "engineering", "pack", ".claude-plugin"), { recursive: true });
  writeFileSync(join(root, "library", "engineering", "pack", ".claude-plugin", "plugin.json"), "{}");
  add("engineering/pack/skills/mode", "pack:mode");
  return { root, env: { PATH: process.env.PATH, HOME: join(root, "home"), SKILLS_HOME: join(root, "library") } };
}

const rpc = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params });

test("over stdio: every library skill but sk is a prompt, a bundle skill under its prefixed name, and a pick says link", () => {
  const w = world();
  const run = spawnSync(process.execPath, [SK, "mcp"], { encoding: "utf8", env: w.env, input: `${rpc(1, "prompts/list")}\n${rpc(2, "prompts/get", { name: "pack:mode" })}\n${rpc(3, "resources/list")}\n` });
  const [list, get, resources] = run.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(list.result.prompts.map((p) => p.name).sort(), ["pack:mode", "vault"]);
  const text = get.result.messages[0].content.text;
  assert.match(text, /args "link pack:mode"/);
  assert.match(text, /call the Skill tool with the name that command prints, then run the unlink command it prints/);
  assert.doesNotMatch(text, /args "use /);
  assert.equal(resources.error.code, -32601);
});

test("over HTTP: /mcp serves prompts, /mcp/resources adds resources, and a foreign Origin is refused", async () => {
  const w = world();
  const server = spawn(process.execPath, [SK, "mcp", "--http", "0"], { env: w.env, stdio: ["ignore", "ignore", "pipe"] });
  try {
    const port = await new Promise((resolve, reject) => {
      let err = "";
      server.stderr.on("data", (d) => {
        err += d;
        const m = /127\.0\.0\.1:(\d+)\/mcp/.exec(err);
        if (m) resolve(m[1]);
      });
      server.on("exit", () => reject(new Error(`server ended: ${err}`)));
    });
    const post = (path, body, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
    const list = await (await post("/mcp", rpc(1, "prompts/list"))).json();
    assert.deepEqual(list.result.prompts.map((p) => p.name).sort(), ["pack:mode", "vault"]);
    assert.equal((await (await post("/mcp", rpc(2, "resources/list"))).json()).error.code, -32601);
    const resources = await (await post("/mcp/resources", rpc(3, "resources/list"))).json();
    assert.deepEqual(resources.result.resources.map((r) => r.uri).sort(), ["pack:mode", "vault"]);
    assert.equal((await post("/mcp", rpc(4, "ping"), { origin: "https://example.com" })).status, 403);
    assert.equal((await post("/elsewhere", rpc(5, "ping"))).status, 404);
    // Requests that must not end the server or reach something that is not a method.
    assert.equal((await post("//", "x")).status, 404);
    assert.equal((await post("/mcp", "5")).status, 400);
    assert.equal((await (await post("/mcp", rpc(6, "constructor"))).json()).error.code, -32601);
    assert.equal((await post("/mcp", "x".repeat((1 << 20) + 10)).catch(() => ({ status: 413 }))).status, 413);
    assert.equal((await (await post("/mcp", rpc(7, "ping"))).json()).id, 7);
  } finally {
    server.kill();
  }
});

test("a library reached under two names is listed once", () => {
  const w = world();
  mkdirSync(join(w.root, "home", ".config", "sk"), { recursive: true });
  symlinkSync(join(w.root, "library"), join(w.root, "home", ".skills"));
  writeFileSync(join(w.root, "home", ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, sources: [{ name: "l", dir: join(w.root, "library") }], skills: {} }));
  const run = spawnSync(process.execPath, [SK, "mcp"], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: join(w.root, "home") }, input: `${rpc(1, "prompts/list")}\n` });
  assert.deepEqual(JSON.parse(run.stdout.trim()).result.prompts.map((p) => p.name).sort(), ["pack:mode", "vault"]);
});

test("prune as a hook prints nothing, because an agent puts a SessionStart hook's output into the conversation", () => {
  const w = world();
  const run = (...args) => spawnSync(process.execPath, [SK, "prune", ...args], { encoding: "utf8", env: { ...w.env, TMPDIR: w.root }, input: JSON.stringify({ hook_event_name: "SessionStart", session_id: "s1" }) });
  assert.deepEqual([run("--hook").status, run("--hook").stdout], [0, ""]);
  assert.match(run("--dry-run").stdout, /would remove 0 temp folder/);
});
