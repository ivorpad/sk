// Run: npm test
// Copilot's route to library skills: `sk mcp --skills` lists none and serves any by URI,
// sync registers it and the MCP_SKILLS flag, and `sk link` names each agent's own skill tool call.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-mcps-")));
  const lib = join(root, "library");
  mkdirSync(join(lib, "security", "vault", "scripts"), { recursive: true });
  writeFileSync(join(lib, "security", "vault", "SKILL.md"), "---\nname: Vault Reader\ndescription: Read secrets.\ndisable-model-invocation: true\n---\n\nRun scripts/get.sh.\n");
  writeFileSync(join(lib, "security", "vault", "scripts", "get.sh"), "#!/bin/sh\necho ok\n");
  writeFileSync(join(lib, "security", "vault", "scripts", "blob.bin"), Buffer.from([0xff, 0x00, 0xfe]));
  const home = join(root, "home");
  for (const d of [".copilot", ".config/opencode", ".codex", ".cursor"]) mkdirSync(join(home, d), { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, SHELL: "/bin/zsh", SKILLS_HOME: lib, SK_STATE: join(root, "state"), SK_MANIFEST: join(home, ".sk", "config.json") };
  return { root, home, lib, env };
}
const rpc = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params });
const sk = (w, args, extra = {}, input) => spawnSync(process.execPath, [SK, ...args], { encoding: "utf8", env: { ...w.env, ...extra }, cwd: w.root, input });

test("--skills lists no skill and no tool, and serves a library skill by its URI with every file", () => {
  const w = world();
  const uri = "skill://security/vault/SKILL.md";
  const input = [rpc(1, "server/discover", {}), rpc(2, "skills/list", {}), rpc(3, "tools/list", {}), rpc(4, "skills/get", { uri }), rpc(5, "resources/read", { uri }), rpc(6, "resources/read", { uri: "skill://security/vault/scripts/blob.bin" }), rpc(7, "skills/get", { uri: "skill://nope/SKILL.md" })].join("\n") + "\n";
  const [discover, list, tools, get, read, blob, missing] = sk(w, ["mcp", "--skills"], {}, input).stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(discover.result.capabilities.extensions, { "io.modelcontextprotocol/skills": {} });
  assert.deepEqual(list.result.skills, []);
  assert.deepEqual(tools.result.tools, []);
  const skill = get.result.skill;
  assert.equal(skill.uri, uri);
  assert.equal(skill.frontmatter.name, "vault");
  assert.equal(skill.frontmatter["disable-model-invocation"], undefined);
  const text = read.result.contents[0].text;
  assert.match(text, /^---\nname: "vault"\ndescription: Read secrets\.\n---\n\nRun scripts\/get\.sh\.\n$/);
  const byUri = Object.fromEntries(skill.resources.map((r) => [r.uri, r]));
  assert.deepEqual(Object.keys(byUri).sort(), ["skill://security/vault/SKILL.md", "skill://security/vault/scripts/blob.bin", "skill://security/vault/scripts/get.sh"]);
  assert.equal(byUri[uri].digest, "sha256:" + createHash("sha256").update(text).digest("hex"));
  assert.equal(byUri[uri].size, Buffer.byteLength(text));
  assert.equal(blob.result.contents[0].blob, Buffer.from([0xff, 0x00, 0xfe]).toString("base64"));
  assert.equal(missing.error.code, -32602);
});

test("sync registers sk's skills server and the MCP_SKILLS block for Copilot, and the menu's removal takes both out", () => {
  const w = world();
  writeFileSync(join(w.home, ".zshenv"), "export EDITOR=vi\n");
  writeFileSync(join(w.home, ".copilot", "mcp-config.json"), JSON.stringify({ mcpServers: { other: { type: "local", command: "x" } } }));
  mkdirSync(dirname(w.env.SK_MANIFEST), { recursive: true });
  writeFileSync(w.env.SK_MANIFEST, JSON.stringify({ version: 1, menu: true, agents: { copilot: { default: join(w.home, ".copilot") } } }));
  const on = sk(w, ["sync"]);
  assert.equal(on.status, 0, on.stderr + on.stdout);
  const config = JSON.parse(readFileSync(join(w.home, ".copilot", "mcp-config.json"), "utf8"));
  assert.deepEqual(Object.keys(config.mcpServers).sort(), ["other", "sk"]);
  assert.deepEqual(config.mcpServers.sk.args.slice(-2), ["mcp", "--skills"]);
  const zshenv = readFileSync(join(w.home, ".zshenv"), "utf8");
  assert.match(zshenv, /^export EDITOR=vi\n# >>> sk: Copilot CLI/);
  const shell = spawnSync("/bin/sh", ["-c", `COPILOT_CLI_ENABLED_FEATURE_FLAGS=FOO; ${zshenv}\n. /dev/null; echo "$COPILOT_CLI_ENABLED_FEATURE_FLAGS"`], { encoding: "utf8" });
  assert.equal(shell.stdout.trim(), "FOO,MCP_SKILLS");
  assert.equal(sk(w, ["sync"]).stdout.includes("MCP_SKILLS"), false, "a second sync changes nothing");
  writeFileSync(w.env.SK_MANIFEST, JSON.stringify({ version: 1, menu: false, agents: { copilot: { default: join(w.home, ".copilot") } } }));
  assert.equal(sk(w, ["sync"]).status, 0);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(w.home, ".copilot", "mcp-config.json"), "utf8")).mcpServers), ["other"]);
  assert.equal(readFileSync(join(w.home, ".zshenv"), "utf8"), "export EDITOR=vi\n");
});

test("sk link names the calling agent's own skill tool call, and copies nothing for it", () => {
  const w = world();
  mkdirSync(dirname(w.env.SK_MANIFEST), { recursive: true });
  writeFileSync(w.env.SK_MANIFEST, JSON.stringify({ version: 1, menu: true, agents: { copilot: { default: join(w.home, ".copilot") }, opencode: { default: join(w.home, ".config", "opencode") }, codex: { default: join(w.home, ".codex") }, cursor: { default: join(w.home, ".cursor") } } }));
  assert.equal(sk(w, ["sync"]).status, 0);
  const link = (extra) => sk(w, ["link", "vault"], { CLAUDECODE: "", ...extra }).stdout;
  assert.match(link({ COPILOT_CLI: "1", COPILOT_CLI_ENABLED_FEATURE_FLAGS: "MCP_SKILLS" }), /Call the skill tool with server "sk" and uri "skill:\/\/security\/vault\/SKILL\.md"/);
  assert.match(link({ COPILOT_CLI: "1" }), /started without MCP_SKILLS[\s\S]*use vault/);
  assert.match(link({ OPENCODE: "1" }), /Call the skill tool with id "security:vault"\./);
  assert.match(link({ CODEX_THREAD_ID: "t" }), /Read .*SKILL\.md and follow it as the skill security:vault/);
  assert.match(link({ CURSOR_AGENT: "1" }), /Read .*\.cursor\/skills\/sk-library\/security-vault\/SKILL\.md and follow it as the skill security:vault/);
  assert.match(link({ GROK_AGENT: "1" }), /Read .*\.cursor\/skills\/sk-library\/security-vault\/SKILL\.md/);
  assert.match(link({ PI_CODING_AGENT: "true" }), /Read .*\/security\/vault\/SKILL\.md and follow it as the skill security:vault\. Its base directory is .*\/security\/vault:/);
  assert.equal(existsSync(join(w.home, ".claude", "skills")), false);
});
