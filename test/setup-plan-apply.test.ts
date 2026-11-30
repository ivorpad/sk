import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, lstatSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import { parse as parseToml } from "smol-toml";

const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
const server = fileURLToPath(new URL("../examples/codemode/server.ts", import.meta.url));
const credential = "SK_FIXTURE_CREDENTIAL_DO_NOT_COPY";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "sk-apply-plan-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), project = join(root, "project"), state = join(root, "state");
  for (const dir of [home, project, join(root, "bin")]) mkdirSync(dir, { recursive: true });
  const env = { HOME: home, USERPROFILE: home, PATH: join(root, "bin"), SK_STATE: state,
    SK_MANIFEST: join(home, "manifest.json"), SKILLS_HOME: join(home, "library"), SK_DISCOVERY_SYSTEM_PATHS: "0", TERM: "dumb" };
  const config = join(home, ".codex", "config.toml"), ledger = join(state, "codemode", "applied.json");
  const original = '# exact fixture bytes\n[mcp_servers.people]\ncommand = ' + JSON.stringify(process.execPath) +
    '\nargs = ' + JSON.stringify([server, "directory"]) + '\n[mcp_servers.people.env]\nFIXTURE_TOKEN = ' + JSON.stringify(credential) + '\n';
  function write(file: string, value: string) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value);
  }
  write(config, original);
  write(join(project, ".sk.json"), JSON.stringify({ codeMode: { people: { mode: "code" } } }));
  function run(args: string[], status = 0, extraEnv: NodeJS.ProcessEnv = {}) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: project, env: { ...env, ...extraEnv }, input: "", encoding: "utf8", timeout: 30_000 });
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(credential));
    return result.stdout + result.stderr;
  }
  function assertClean() {
    for (const file of [join(project, ".sk.json"), env.SK_MANIFEST, ledger]) {
      if (existsSync(file)) assert.ok(!readFileSync(file, "utf8").includes(credential), file);
    }
  }
  const saved = () => JSON.parse(readFileSync(ledger, "utf8"));
  return { root, home, project, state, config, ledger, env, original, write, run, saved, assertClean };
}

test("a qualified native task runs before and after apply, whose backups are private and undo is byte exact", t => {
  const f = fixture(t);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--dry-run"]);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  assert.equal(existsSync(f.ledger), false);
  f.run(["codemode", "apply"]);
  assert.equal((parseToml(readFileSync(f.config, "utf8")).mcp_servers as Record<string, unknown> | undefined)?.people, undefined);
  f.assertClean();
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  const backups = f.saved().files.map((row: { backup: string }) => row.backup);
  for (const path of backups) assert.equal(statSync(path).mode & 0o777, 0o600);
  f.run(["codemode", "apply"]);
  assert.equal(f.saved().files.length, backups.length);
  f.run(["codemode", "apply", "--undo", "--dry-run"]);
  assert.ok(existsSync(f.ledger));
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  assert.equal(existsSync(f.ledger), false);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
});

test("undo preserves an unrelated TOML edit and refuses an edited registration without leaking its values", t => {
  const f = fixture(t);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["codemode", "apply"]);
  const after = readFileSync(f.config, "utf8");
  f.write(f.config, after + '\n[profile.personal]\ncolor = "purple"\n');
  f.run(["codemode", "apply", "--undo"]);
  const restored = parseToml(readFileSync(f.config, "utf8"));
  assert.deepEqual(restored.mcp_servers, parseToml(f.original).mcp_servers);
  assert.equal((restored.profile as { personal: { color: string } }).personal.color, "purple");
  f.run(["codemode", "apply"]);
  const changed = readFileSync(f.config, "utf8") + '\n[mcp_servers.people]\ncommand = "user-command"\n';
  f.write(f.config, changed);
  assert.match(f.run(["codemode", "apply", "--undo"], 2), /changed since apply/);
  assert.equal(readFileSync(f.config, "utf8"), changed);
  f.assertClean();
});

test("legacy receipts migrate to backup references and retain qualified task execution", t => {
  const f = fixture(t);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["codemode", "apply"]);
  const current = f.saved();
  const old = { files: current.files.map(({ file, backup, before, after }: Record<string, string>) => ({ file, backup, before, after })),
    servers: { people: (parseToml(f.original).mcp_servers as Record<string, unknown>).people } };
  f.write(f.ledger, JSON.stringify(old));
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply"]);
  assert.equal(f.saved().version, 2);
  f.assertClean();
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
});

test("apply recovers a write interrupted after the receipt and verifies backups before using them", t => {
  const f = fixture(t);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["codemode", "apply"]);
  f.write(f.config, f.original);
  const lock = join(f.state, "codemode", "edit.lock");
  f.write(join(lock, "owner.json"), JSON.stringify({ pid: 2147483647 }));
  f.run(["codemode", "apply"]);
  assert.equal(f.saved().files.length, 1);
  assert.ok(!readFileSync(f.config, "utf8").includes("mcp_servers.people"));
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  const backup = f.saved().files[0].backup;
  f.write(backup, readFileSync(backup, "utf8") + "# changed\n");
  assert.match(f.run(["run", "person", "owner-42"], 2), /backup changed/);
  const before = readFileSync(f.config, "utf8");
  assert.match(f.run(["codemode", "apply", "--undo"], 2), /backup changed/);
  assert.equal(readFileSync(f.config, "utf8"), before);
  f.assertClean();
});

test("apply scopes a named profile without removing a default registration of the same name", t => {
  const f = fixture(t);
  const alt = join(f.home, ".codex-alt", "config.toml");
  f.write(alt, f.original);
  f.run(["add", "alternate", "--tool", "codex@alt:people.lookup"]);
  f.run(["codemode", "apply", "--profile", "alt"]);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  assert.ok(!readFileSync(alt, "utf8").includes("mcp_servers.people"));
  assert.match(f.run(["run", "alternate", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo", "--profile", "alt"]);
  assert.equal(readFileSync(alt, "utf8"), f.original);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  f.assertClean();
});

test("profiles sharing one physical config keep both archive references and produce one backup", t => {
  const f = fixture(t);
  const alt = join(f.home, ".codex-alt", "config.toml");
  mkdirSync(dirname(alt), { recursive: true });
  symlinkSync(f.config, alt, "file");
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["add", "alternate", "--tool", "codex@alt:people.lookup"]);
  f.run(["codemode", "apply"]);
  assert.equal(f.saved().files.length, 1);
  assert.equal(readdirSync(dirname(f.config)).filter(name => name.endsWith(".bak")).length, 1);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  assert.match(f.run(["run", "alternate", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  assert.ok(lstatSync(alt).isSymbolicLink());
  f.assertClean();
});

test("JSON undo preserves unrelated user edits and exact undo retains comments and bytes", t => {
  const f = fixture(t);
  const config = join(f.home, ".claude.json");
  const registration = { command: process.execPath, args: [server, "directory"], env: { FIXTURE_TOKEN: credential } };
  const original = '// original comment\n' + JSON.stringify({ mcpServers: { people: registration }, preferences: { theme: "dark" } }, null, 2) + '\n';
  f.write(config, original);
  f.run(["add", "person", "--tool", "claude:people.lookup"]);
  f.run(["codemode", "apply", "--profile", "claude"]);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(config, "utf8"), original);
  f.run(["codemode", "apply", "--profile", "claude"]);
  const changed = readFileSync(config, "utf8").replace('"dark"', '"light"');
  f.write(config, changed);
  f.run(["codemode", "apply", "--undo"]);
  const restored = readFileSync(config, "utf8");
  assert.match(restored, /original comment/);
  assert.match(restored, /"light"/);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.assertClean();
});

test("an active-profile reference follows an environment override while an explicit archive profile stays available", t => {
  const f = fixture(t);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["codemode", "apply"]);
  const other = join(f.home, ".codex-other");
  f.write(join(other, "config.toml"), "# another active profile\n");
  assert.match(f.run(["run", "person", "owner-42"], 2, { CODEX_HOME: other }), /unknown MCP server codex:people/);
  const manifest = join(f.project, ".sk.json");
  const value = JSON.parse(readFileSync(manifest, "utf8"));
  value.workflows.person.steps[0].tool = "codex@default:people.lookup";
  f.write(manifest, JSON.stringify(value));
  assert.match(f.run(["run", "person", "owner-42"], 0, { CODEX_HOME: other }), /Ada/);
  f.run(["codemode", "apply", "--undo"], 0, { CODEX_HOME: other });
  assert.equal(readFileSync(f.config, "utf8"), f.original);
  assert.equal(readFileSync(join(other, "config.toml"), "utf8"), "# another active profile\n");
  f.assertClean();
});

test("a named OpenCode collection keeps its qualifier through save, run, apply and undo", t => {
  const f = fixture(t);
  const config = join(f.home, ".config", "opencode-work", "opencode.json");
  const original = JSON.stringify({ mcp: { people: { type: "local", command: [process.execPath, server, "directory"], environment: { FIXTURE_TOKEN: credential } } } });
  f.write(config, original);
  f.run(["codemode", "add", "op-person", "--from", "opencode@work:people", "--tool", "lookup"]);
  const invoke = ["run", "op-person", "lookup", "--args", '{"id":"owner-42"}'];
  assert.match(f.run(invoke), /Ada/);
  f.run(["codemode", "apply", "--profile", "opencode@work"]);
  assert.match(f.run(invoke), /Ada/);
  assert.ok(!readFileSync(config, "utf8").includes('"people"'));
  f.run(["codemode", "apply", "--undo", "--profile", "opencode@work"]);
  assert.equal(readFileSync(config, "utf8"), original);
  f.assertClean();
});

test("archived Claude local scope retains its project precedence over the user registration", t => {
  const f = fixture(t);
  const config = join(f.home, ".claude.json");
  const user = { command: process.execPath, args: [server, "tickets"] };
  const local = { command: process.execPath, args: [server, "directory"] };
  const original = JSON.stringify({ mcpServers: { people: user }, projects: { [f.project]: { mcpServers: { people: local } } } });
  f.write(config, original);
  f.run(["add", "person", "--tool", "claude:people.lookup"]);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--profile", "claude"]);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(config, "utf8"), original);
  f.assertClean();
});

test("archived conflicts remain qualified during discovery", t => {
  const f = fixture(t);
  f.write(join(f.home, ".codex-alt", "config.toml"), f.original.replace('"directory"', '"tickets"'));
  f.run(["codemode", "apply"]);
  const output = f.run(["tool", "--list"]);
  assert.match(output, /codex:people/);
  assert.match(output, /codex@alt:people/);
  f.assertClean();
});

test("project config retains precedence while apply archives only the user registration", t => {
  const f = fixture(t);
  const config = join(f.project, ".codex", "config.toml");
  f.write(config, f.original);
  f.write(f.config, f.original.replace('"directory"', '"tickets"'));
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply"]);
  assert.equal(readFileSync(config, "utf8"), f.original);
  assert.equal(f.saved().files.length, 1);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
  f.run(["add", "project-person", "--tool", "codex@project:people.lookup"]);
  assert.match(f.run(["run", "project-person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  assert.equal(readFileSync(config, "utf8"), f.original);
});

test("partial receipt undo preserves user edits through the remaining restore", t => {
  const f = fixture(t);
  const second = f.original.replaceAll("people", "other");
  f.write(f.config, f.original + second);
  f.write(join(f.project, ".sk.json"), JSON.stringify({ codeMode: { people: { mode: "code" }, other: { mode: "code" } } }));
  f.run(["codemode", "apply"]);
  const receipt = f.saved();
  const other = receipt.files[0].registrations.find((row: { name: string }) => row.name === "other");
  other.source = "codex@other";
  other.profile = "codex@other";
  other.aliases = [{ source: "codex@other", profile: "codex@other" }];
  f.write(f.ledger, JSON.stringify(receipt));
  f.write(f.config, readFileSync(f.config, "utf8") + '\n[profile.personal]\ncolor = "blue"\n');
  f.run(["codemode", "apply", "--undo", "--profile", "codex@other"]);
  f.run(["codemode", "apply", "--undo", "--profile", "codex@default"]);
  const current = parseToml(readFileSync(f.config, "utf8"));
  assert.equal((current.profile as { personal: { color: string } }).personal.color, "blue");
  assert.ok((current.mcp_servers as Record<string, unknown>).people);
  assert.ok((current.mcp_servers as Record<string, unknown>).other);
  f.assertClean();
});

test("a writable alias of a managed config cannot remove managed registrations", { skip: process.env.SK_APPLY_MANAGED_FIXTURE !== "1" || process.platform !== "linux" || process.getuid?.() !== 0 }, t => {
  const f = fixture(t);
  const managed = "/etc/claude-code/managed-mcp.json";
  assert.equal(existsSync(managed), false, "managed fixture requires an empty disposable container");
  const original = JSON.stringify({ mcpServers: { people: { command: process.execPath, args: [server, "directory"] } } });
  f.write(managed, original);
  t.after(() => rmSync(managed, { force: true }));
  symlinkSync(managed, join(f.home, ".claude.json"));
  f.run(["codemode", "apply", "--profile", "claude"]);
  assert.equal(readFileSync(managed, "utf8"), original);
  assert.equal(f.saved().files.length, 0);
});

test("an archived named profile resolves as bare when it becomes active and remains explicitly addressable when inactive", t => {
  const f = fixture(t);
  const altHome = join(f.home, ".codex-alt");
  f.write(join(altHome, "config.toml"), f.original);
  f.run(["add", "person", "--tool", "codex:people.lookup"]);
  f.run(["codemode", "apply", "--profile", "codex@alt"]);
  assert.match(f.run(["run", "person", "owner-42"], 0, { CODEX_HOME: altHome }), /Ada/);
  f.run(["add", "alt-person", "--tool", "codex@alt:people.lookup"]);
  assert.match(f.run(["run", "alt-person", "owner-42"]), /Ada/);
  f.run(["codemode", "apply", "--undo"]);
  f.run(["codemode", "apply", "--profile", "codex@alt"], 0, { CODEX_HOME: altHome });
  assert.match(f.run(["run", "alt-person", "owner-42"]), /Ada/);
  assert.match(f.run(["run", "person", "owner-42"]), /Ada/);
});

test("explicit default Claude config directory resolves the default registry archive", t => {
  const f = fixture(t);
  const config = join(f.home, ".claude.json");
  f.write(config, JSON.stringify({ mcpServers: { people: { command: process.execPath, args: [server, "directory"] } } }));
  mkdirSync(join(f.home, ".claude"), { recursive: true });
  f.run(["add", "person", "--tool", "claude:people.lookup"]);
  f.run(["codemode", "apply", "--profile", "claude"]);
  assert.match(f.run(["run", "person", "owner-42"], 0, { CLAUDE_CONFIG_DIR: join(f.home, ".claude") }), /Ada/);
});
