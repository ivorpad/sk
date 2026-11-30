import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import type { AgentDiscovery, McporterState } from "../src/profiles.ts";

const module = new URL("../src/profiles.ts", import.meta.url).href;
const snapshot = (root: string) => readdirSync(root, {recursive:true}).sort().map(name => {
  const path = join(root, String(name));
  return [name, statSync(path).isFile() ? readFileSync(path).toString("base64") : null];
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "sk-profiles-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const env = { HOME: root, USERPROFILE: root, PATH: bin, SK_MANIFEST: join(root, "manifest.json"), XDG_CONFIG_HOME: join(root, ".config"), SK_DISCOVERY_SYSTEM_PATHS: "0" };
  function file(name: string, value: string) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value);
    return path;
  }
  function executable(name: string, body = 'console.log("1.2.3")') {
    const path = file(name, "#!" + process.execPath + "\n" + body + "\n");
    writeFileSync(path, "#!" + process.execPath + "\n" + body + "\n", { mode: 0o755 });
    chmodSync(path, 0o755);
    return path;
  }
  function read<T>(expression: string, extra: NodeJS.ProcessEnv = {}): T {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", `import * as p from ${JSON.stringify(module)}; console.log(JSON.stringify(${expression}));`], {
      cwd: root, env: { ...env, ...extra }, encoding: "utf8", timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { root, bin, file, executable, read };
}

test("discovery finds off-PATH installs, IDE-only Cursor, named profiles and config-only homes", t => {
  const f = fixture(t);
  const claude = f.executable(".local/bin/claude");
  f.executable(".opencode/bin/opencode");
  f.executable("bin/cursor");
  f.file(".claude.json", "{}");
  f.file(".claude/projects/record", "");
  f.file(".claude-work/.claude.json", "{}");
  f.file(".claude-work/history.jsonl", "");
  f.file(".claude-monitor/.claude.json", "{}");
  f.file(".claude-worktrees/note", "");
  f.file(".codex/config.toml", "");
  f.file(".codex-alt/auth.json", "{}");
  f.file(".cursor/mcp.json", "{}");
  f.file(".claude-work/skills/vault/SKILL.md", "vault");
  symlinkSync(join(f.root, ".claude-work"), join(f.root, ".claude-alias"), "dir");
  const rows = f.read<AgentDiscovery[]>("p.discoverAgents()");
  const c = rows.find(row => row.agent === "claude")!;
  assert.deepEqual(c.bin, { path: claude, onPath: false, version: "1.2.3" });
  assert.equal(c.profiles.filter(profile => profile.dir.endsWith(".claude-work") || profile.dir.endsWith(".claude-alias")).length, 1);
  assert.equal(c.profiles.find(profile => profile.id === "monitor")?.ticked, false);
  assert.equal(c.profiles.find(profile => profile.id === "monitor")?.tier, "stub");
  assert.equal(c.profiles.some(profile => profile.id === "worktrees"), false);
  assert.ok(c.profiles.some(profile => profile.skills.includes("vault")));
  const codex = rows.find(row => row.agent === "codex")!;
  assert.equal(codex.bin, null);
  assert.equal(codex.profiles.find(profile => profile.id === "alt")?.tier, "active");
  assert.ok(codex.profiles.every(profile => !profile.ticked));
  assert.equal(rows.find(row => row.agent === "cursor")?.bin?.onPath, true);
  assert.equal(rows.find(row => row.agent === "opencode")?.bin?.onPath, false);
});

test("launch overrides and arbitrary environment homes keep a stable profile ID", t => {
  const f = fixture(t);
  const launcher = f.executable("custom/agent", "process.exit(0)");
  f.file("manifest.json", JSON.stringify({ launch: { codex: launcher } }));
  const config = f.file("workspace-profile/config.toml", "");
  f.file(".codex-default-copy/config.toml", "");
  const env = { CODEX_HOME: dirname(config) };
  const rows = f.read<AgentDiscovery[]>("p.discoverAgents()", env);
  const codex = rows.find(row => row.agent === "codex")!;
  assert.equal(codex.bin?.path, launcher);
  assert.equal(codex.bin?.version, null);
  assert.equal(codex.profiles.find(profile => profile.id === "env")?.ticked, false);
  assert.equal(f.read<string>('p.activeProfileId("codex")', env), "env");
  const fast = f.read<AgentDiscovery[]>("p.discoverAgents({versions:false})", env);
  assert.equal(fast.find(row => row.agent === "codex")?.bin?.version, null);
  assert.ok(codex.profiles.some(profile => profile.id === "default"));
});

test("mcporter state distinguishes missing, old capabilities, current and broken binaries", t => {
  const f = fixture(t);
  assert.equal(f.read<McporterState>("p.mcporterState()").state, "missing");
  for (const [version, state, canImport, noOAuth] of [
    ["0.3.6", "old", false, false], ["0.4.0", "old", true, false],
    ["0.11.0", "old", true, false], ["0.12.0", "ok", true, true], ["1.0.0", "ok", true, true],
  ] as const) {
    const path = f.executable(".bun/bin/mcporter", `console.log(${JSON.stringify(version)})`);
    const result = f.read<McporterState>("p.mcporterState()");
    assert.deepEqual([result.state, result.canImport, result.noOAuth, result.path], [state, canImport, noOAuth, path]);
  }
  f.executable(".bun/bin/mcporter", 'console.error("fixture crash"); process.exit(1)');
  const broken = f.read<McporterState>("p.mcporterState()");
  assert.equal(broken.state, "broken");
  assert.equal(broken.reason, "mcporter --version exited 1");
});

test("a disposable home excludes host agents and keeps an absent profile unticked", t => {
  const f = fixture(t);
  const rows = f.read<AgentDiscovery[]>("p.discoverAgents()");
  assert.ok(rows.every(row => row.bin === null));
  assert.ok(rows.every(row => row.profiles.length === 0));
  f.executable("bin/claude", "process.exit(0)");
  const fresh = f.read<AgentDiscovery[]>("p.discoverAgents()").find(row => row.agent === "claude")!;
  assert.equal(fresh.profiles[0].tier, "new");
  assert.equal(fresh.profiles[0].ticked, true);
});

test("recent active profiles are preselected while old named profiles remain available", t => {
  const f = fixture(t);
  f.executable("bin/codex");
  f.file(".codex/auth.json", "{}");
  f.file(".codex-recent/auth.json", "{}");
  const old = f.file(".codex-old/auth.json", "{}");
  const then = new Date(Date.now() - 91 * 86400000);
  utimesSync(old, then, then);
  const profiles = f.read<AgentDiscovery[]>("p.discoverAgents()").find(row => row.agent === "codex")!.profiles;
  assert.equal(profiles.find(profile => profile.id === "default")?.ticked, true);
  assert.equal(profiles.find(profile => profile.id === "recent")?.ticked, true);
  assert.equal(profiles.find(profile => profile.id === "old")?.ticked, false);
  assert.equal(profiles.find(profile => profile.id === "old")?.tier, "active");
  const explicit = f.read<AgentDiscovery[]>("p.discoverAgents({versions:false})", { CODEX_HOME: dirname(old) }).find(row => row.agent === "codex")!.profiles;
  assert.equal(explicit.find(profile => profile.id === "old")?.ticked, false);
});

test("OpenCode honors its explicit configuration directory alongside the XDG default", t => {
  const f = fixture(t);
  f.executable(".opencode/bin/opencode");
  f.file(".config/opencode/opencode.jsonc", "{}");
  const custom = dirname(f.file("custom-config/opencode.json", "{}"));
  const rows = f.read<AgentDiscovery[]>("p.discoverAgents()", { OPENCODE_CONFIG_DIR: custom });
  const profiles = rows.find(row => row.agent === "opencode")!.profiles;
  assert.equal(profiles.find(profile => profile.id === "env")?.dir, custom);
  assert.equal(profiles.find(profile => profile.id === "env")?.ticked, true);
  assert.ok(profiles.some(profile => profile.id === "default"));
});

test("colliding profile suffixes retain separate qualified identities and active aliases", t => {
  const f = fixture(t);
  f.executable("bin/claude");
  f.file(".claude-work/.claude.json", "{}");
  f.file(".claude_work/.claude.json", "{}");
  f.file(".claude-env/.claude.json", "{}");
  for (const suffix of ["default", "project", "work east"]) f.file(".claude-" + suffix + "/.claude.json", "{}");
  const custom = dirname(f.file("arbitrary-profile/.claude.json", "{}"));
  symlinkSync(join(f.root, "missing-profile"), join(f.root, ".claude-dangling"), "dir");
  const env = { CLAUDE_CONFIG_DIR: custom };
  const profiles = f.read<AgentDiscovery[]>("p.discoverAgents()", env).find(row => row.agent === "claude")!.profiles;
  assert.equal(new Set(profiles.map(profile => profile.id)).size, profiles.length);
  assert.equal(profiles.find(profile => profile.id === "default")?.dir, join(f.root, ".claude"));
  for (const id of ["profile-default", "profile-project", "work-east"]) assert.ok(profiles.some(profile => profile.id === id));
  assert.equal(profiles.find(profile => profile.dir.endsWith(".claude-work"))?.id, "work");
  assert.match(profiles.find(profile => profile.dir.endsWith(".claude_work"))!.id, /^work-[a-f0-9]{8}$/);
  const active = profiles.find(profile => profile.dir === custom)!;
  assert.match(active.id, /^env-[a-f0-9]{8}$/);
  assert.equal(f.read<string>('p.activeProfileId("claude")', env), active.id);
  assert.equal(profiles.some(profile => profile.dir.endsWith(".claude-dangling")), false);
});

test("agent and mcporter discovery share one npm prefix probe", t => {
  const f = fixture(t);
  const prefix = join(f.root, "global");
  const calls = join(f.root, "npm-calls");
  f.executable("bin/npm", `require("node:fs").appendFileSync(${JSON.stringify(calls)}, "probe\\n"); console.log(${JSON.stringify(prefix)});`);
  f.executable("global/bin/codex");
  const result = f.read<{ agents: AgentDiscovery[]; porter: McporterState }>("({agents:p.discoverAgents(), porter:p.mcporterState()})");
  assert.equal(result.agents.find(agent => agent.agent === "codex")?.bin?.path, join(prefix, "bin", "codex"));
  assert.equal(result.porter.state, "missing");
  assert.equal(readFileSync(calls, "utf8"), "probe\n");
});


test("version probes isolate and remove per-user state while preserving invocation logs", t => {
  const f = fixture(t);
  const outside = mkdtempSync(join(tmpdir(), "sk-probe-log-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const log = join(outside, "calls.jsonl");
  f.executable("bin/codex", `const fs=require('node:fs'),path=require('node:path');
    const dirs=['HOME','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_STATE_HOME','XDG_CACHE_HOME','CODEX_HOME','CURSOR_CONFIG_DIR','CLAUDE_CONFIG_DIR','OPENCODE_CONFIG_DIR','APPDATA','LOCALAPPDATA'];
    for (const key of dirs) { fs.mkdirSync(process.env[key],{recursive:true}); fs.writeFileSync(path.join(process.env[key],'version-cache'),'cache'); }
    fs.appendFileSync(process.env.PROBE_LOG, JSON.stringify({args:process.argv.slice(2),home:process.env.HOME})+'\\n');
    console.log('1.2.3');`);
  const before = snapshot(f.root);
  const result = f.read<AgentDiscovery[]>("p.discoverAgents()", { PROBE_LOG: log, CODEX_HOME: join(f.root, "custom-codex") });
  assert.equal(result.find(row => row.agent === "codex")?.bin?.version, "1.2.3");
  assert.deepEqual(snapshot(f.root), before);
  const call = JSON.parse(readFileSync(log, "utf8").trim());
  assert.deepEqual(call.args, ['--version']);
  assert.notEqual(call.home, f.root);
  assert.equal(existsSync(call.home), false);
});

test("real npm prefix honors home configuration without creating home logs or cache", t => {
  const f = fixture(t);
  const npm = process.env.npm_execpath || join(dirname(process.execPath), "npm");
  if (!existsSync(npm)) return t.skip("npm executable is unavailable");
  symlinkSync(realpathSync(npm), join(f.bin, "npm"));
  symlinkSync(process.execPath, join(f.bin, "node"));
  const prefix = join(f.root, "configured-global");
  f.file(".npmrc", "prefix=" + prefix + "\n");
  f.executable("configured-global/bin/codex");
  const before = snapshot(f.root);
  const rows = f.read<AgentDiscovery[]>("p.discoverAgents({versions:false})");
  assert.equal(rows.find(row => row.agent === "codex")?.bin?.path, join(prefix, "bin", "codex"));
  assert.deepEqual(snapshot(f.root), before);
});

test("machine search remains available with an alternate HOME unless explicitly disabled", t => {
  const f = fixture(t);
  const normal = f.read<AgentDiscovery[]>("p.discoverAgents({versions:false})", { SK_DISCOVERY_SYSTEM_PATHS: "1" });
  assert.ok(normal.find(row => row.agent === "codex")!.searched.includes(join(dirname(process.execPath), "codex")));
  const isolated = f.read<AgentDiscovery[]>("p.discoverAgents({versions:false})");
  assert.ok(!isolated.find(row => row.agent === "codex")!.searched.includes(join(dirname(process.execPath), "codex")));
});
