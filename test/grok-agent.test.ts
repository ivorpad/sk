import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
function world(t: { after: (fn: () => void) => void }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-grok-agent-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), lib = join(root, "library"), bin = join(root, "bin");
  const manifest = join(home, ".sk", "config.json");
  for (const dir of [home, lib, bin, dirname(manifest), join(lib, "security", "vault")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(lib, "security", "vault", "SKILL.md"), "---\nname: vault\ndescription: Read secrets.\n---\n# Vault\n");
  const env = { ...process.env, HOME: home, USERPROFILE: home, SK_HOME: join(home, ".sk"), SK_STATE: join(root, "state"), SK_MANIFEST: manifest, SKILLS_HOME: lib,
    GROK_HOME: join(home, ".grok"), PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0", XDG_CONFIG_HOME: join(home, ".config"), XDG_STATE_HOME: join(root, "xdg-state"), XDG_DATA_HOME: join(root, "xdg-data") } as NodeJS.ProcessEnv & { GROK_HOME: string };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "COPILOT_HOME"]) delete env[key];
  const write = (value: object) => writeFileSync(manifest, JSON.stringify(value));
  const sk = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: "utf8" });
  const run = (...args: string[]) => { const result = sk(...args); assert.equal(result.status, 0, result.stdout + result.stderr); return result.stdout; };
  const program = join(bin, "grok");
  const inspect = (skills: object[]) => writeFileSync(join(home, "inspect.json"), JSON.stringify({ skills }));
  writeFileSync(program, `#!${process.execPath}
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
if (args[0] === "--version") console.log("grok 2.0.9");
else if (args.join(" ") === "inspect --json") console.log(readFileSync(join(process.env.HOME, "inspect.json"), "utf8"));
else writeFileSync(join(process.env.HOME, "grok-args.json"), JSON.stringify(args));
`);
  chmodSync(program, 0o755);
  mkdirSync(env.GROK_HOME, { recursive: true });
  writeFileSync(join(env.GROK_HOME, "config.toml"), "");
  return { home, lib, env, manifest, write, sk, run, program, inspect, menu: join(home, ".cursor", "skills", "sk-library") };
}

test("Grok is discovered under its own profile and launches with arguments unchanged", t => {
  const w = world(t);
  w.write({ agents: ["grok"] });
  const report = JSON.parse(w.run("doctor", "discover", "--json"));
  const grok = report.agents.find((agent: { agent: string }) => agent.agent === "grok");
  assert.equal(grok.bin.path, w.program);
  assert.equal(grok.bin.version, "2.0.9");
  assert.ok(grok.profiles.some((profile: { dir: string }) => profile.dir === w.env.GROK_HOME));
  w.run("grok", "-p", "Reply with OK.");
  assert.deepEqual(JSON.parse(readFileSync(join(w.home, "grok-args.json"), "utf8")), ["-p", "Reply with OK."]);
});

test("Grok links manifest skills natively and shares one library and workflow menu with Cursor", t => {
  const w = world(t);
  const config = (agents: string[]) => ({ agents, menu: true, skills: { vault: { tier: "core" } }, codeMode: { tickets: { workflows: { report: "./report.ts" } } } });
  w.write(config(["grok"]));
  w.run("sync");
  assert.match(readFileSync(join(w.home, ".grok/skills/security:vault/SKILL.md"), "utf8"), /name: "security:vault"/);
  assert.deepEqual(readdirSync(w.menu).filter(name => !name.startsWith(".")), ["security-vault"]);
  assert.match(readFileSync(join(w.menu, "security-vault", "SKILL.md"), "utf8"), /disable-model-invocation: true/);
  assert.ok(existsSync(join(w.home, ".cursor", "skills", "report", "SKILL.md")));
  assert.equal(existsSync(join(w.home, ".grok", "skills", "sk-library")), false);
  assert.equal(existsSync(join(w.home, ".grok", "skills", "report")), false);
  assert.doesNotMatch(w.run("sync"), /written|workflow picker file/);
  w.write(config(["cursor", "grok"]));
  assert.doesNotMatch(w.run("sync"), /written|workflow picker file/);
  w.write(config(["grok"]));
  assert.doesNotMatch(w.run("sync"), /written|workflow picker file/);
  w.write({ agents: ["grok"] });
  w.run("sync");
  assert.equal(existsSync(w.menu), false);
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "report", "SKILL.md")), false);
});

test("Grok doctor queries its native discovery and rejects a disabled shared menu", t => {
  const w = world(t);
  w.write({ agents: ["grok"], menu: true });
  w.run("sync");
  const row = { name: "security-vault", source: { path: join(w.menu, "security-vault", "SKILL.md") }, userInvocable: true, compatibilityStatus: "enabled" };
  w.inspect([row]);
  const report = JSON.parse(w.run("doctor", "skill", "vault", "--json"));
  const grok = report.find((agent: { agent: string }) => agent.agent === "grok");
  assert.equal(grok.menu.ok, true);
  assert.match(grok.menu.detail, /Grok inspect \/security-vault/);
  for (const flags of [{ disabled: true }, { compatibilityStatus: "disabled" }, { userInvocable: false }]) {
    w.inspect([{ ...row, ...flags }]);
    const disabled = w.sk("doctor", "skill", "vault", "--json");
    assert.equal(disabled.status, 1, disabled.stderr);
    assert.equal(JSON.parse(disabled.stdout).find((agent: { agent: string }) => agent.agent === "grok").menu.ok, false);
  }
});

test("only Grok's requested shared menu is written when Cursor has another profile", t => {
  const w = world(t);
  const cursor = join(w.home, ".cursor-work");
  mkdirSync(cursor);
  w.write({ agents: { grok: { default: w.env.GROK_HOME }, cursor: { work: cursor } }, menu: ["grok"] });
  w.run("sync");
  assert.ok(existsSync(join(w.menu, "security-vault", "SKILL.md")));
  assert.equal(existsSync(join(cursor, "skills", "sk-library")), false);
});

test("Grok doctor accepts a native manifest skill when its library menu is off", t => {
  const w = world(t);
  w.write({ agents: ["grok"], skills: { vault: { tier: "core" } } });
  w.run("sync");
  w.inspect([{ name: "security:vault", userInvocable: true, source: { path: join(w.env.GROK_HOME, "skills", "security:vault", "SKILL.md") } }]);
  const grok = JSON.parse(w.run("doctor", "skill", "vault", "--json")).find((agent: { agent: string }) => agent.agent === "grok");
  assert.equal(grok.menu.ok, true);
  assert.match(grok.menu.detail, /Grok inspect \/security:vault available/);
});

test("personal Codex and Grok workflows share a body through Cursor's visible entry", t => {
  const w = world(t);
  const workflow = { tickets: { workflows: { report: "./report.ts" } } };
  w.write({ agents: ["codex", "grok"], codeMode: workflow });
  w.run("sync");
  const cursor = join(w.home, ".cursor", "skills", "report", "SKILL.md");
  const codex = join(w.home, ".codex", "skills", "report", "SKILL.md");
  assert.ok(lstatSync(cursor).isSymbolicLink());
  assert.equal(realpathSync(cursor), realpathSync(codex));
  assert.doesNotMatch(w.run("sync"), /workflow picker file/);
  w.write({ codeMode: workflow });
  w.run("sync");
  assert.equal(realpathSync(cursor), realpathSync(codex));
  w.write({ agents: ["codex", "cursor"], codeMode: workflow });
  w.run("sync");
  assert.equal(lstatSync(cursor, { throwIfNoEntry: false }), undefined);
  assert.ok(existsSync(codex));
});

test("disabled Grok cannot enable default Cursor workflows through another Cursor profile", t => {
  const w = world(t);
  const cursor = join(w.home, ".cursor-work");
  mkdirSync(cursor);
  writeFileSync(join(w.env.GROK_HOME, "config.toml"), "[compat.cursor]\nskills = false\n");
  w.write({ agents: { grok: { default: w.env.GROK_HOME }, cursor: { work: cursor } }, codeMode: { tickets: { workflows: { report: "./report.ts" } } } });
  w.run("sync");
  assert.ok(existsSync(join(cursor, "skills", "report", "SKILL.md")));
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "report", "SKILL.md")), false);
  assert.doesNotMatch(w.run("sync"), /workflow picker file/);
});

test("uninstalling Grok keeps the shared menu while Cursor uses it", t => {
  const w = world(t);
  const cursor = join(w.home, ".cursor");
  mkdirSync(cursor);
  writeFileSync(join(cursor, "cli-config.json"), "{}");
  w.write({ skills: {} });
  w.run("setup", "dir", w.lib, "--agent", "grok,cursor", "--yes");
  const entry = join(w.menu, "security-vault", "SKILL.md");
  assert.ok(existsSync(entry));
  assert.doesNotMatch(w.run("uninstall", "--profile", "grok@default", "--dry-run"), /remove cursor's library menu/);
  assert.doesNotMatch(w.run("uninstall", "--profile", "grok@default"), /remove cursor's library menu/);
  assert.ok(existsSync(entry));
  assert.equal(existsSync(join(w.env.GROK_HOME, "hooks", "sk.json")), false);
});
