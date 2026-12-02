import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = join(root, "dist/sk.js");

function fixture(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), "sk-targets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, "home"), library = join(dir, "library"), project = join(dir, "project");
  mkdirSync(join(library, "sample"), { recursive: true });
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(library, "sample", "SKILL.md"), "---\nname: sample\ndescription: A sample skill\n---\nSAMPLE_PROFILE\n");
  const manifest = join(home, "manifest.json");
  const env = { HOME: home, USERPROFILE: home, PATH: dirname(process.execPath), SK_DISCOVERY_SYSTEM_PATHS: "0", SK_MANIFEST: manifest,
    SK_STATE: join(dir, "state"), SKILLS_HOME: library, XDG_CONFIG_HOME: join(home, ".config") };
  const run = (args: string[]) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: project, env, input: "", encoding: "utf8", timeout: 20_000 });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout;
  };
  const source = (code: string) => {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: root, env, encoding: "utf8", timeout: 20_000 });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout;
  };
  return { dir, home, library, project, manifest, env, run, source };
}

// What sk recorded on this machine: state.json in the fixture's state folder, or nothing yet.
function stateOf(dir: string): { hooks?: Record<string, unknown>; sync?: { links: unknown[] } } {
  try { return JSON.parse(readFileSync(join(dir, "state", "state.json"), "utf8")); } catch { return {}; }
}

test("sync and hook lifecycle use every selected physical profile", t => {
  const f = fixture(t);
  const work = join(f.home, ".claude-work"), personal = join(f.home, ".claude-personal"), alt = join(f.home, ".codex-alt");
  for (const dir of [work, personal, alt]) mkdirSync(dir);
  writeFileSync(join(work, "settings.json"), '{"user":"work"}\n');
  writeFileSync(join(personal, "settings.json"), '{"user":"personal"}\n');
  writeFileSync(f.manifest, JSON.stringify({ version: 1, skills: { sample: {} }, menu: true,
    agents: { claude: { work, personal }, codex: { alt } }, workflows: { ask: { steps: [{ cli: ["cat"] }] } } }));
  f.run(["sync"]);
  f.run(["init", "--hooks"]);
  const firstHooks = [work, personal].map(dir => readFileSync(join(dir, "settings.json"), "utf8"));
  f.run(["init", "--hooks"]);
  for (const dir of [work, personal, alt]) assert.ok(existsSync(join(dir, "skills", "sample", "SKILL.md")));
  for (const dir of [work, personal]) {
    assert.equal(existsSync(join(dir, "commands", "sample", "SKILL.md")), false);
    assert.ok(existsSync(join(dir, "commands", "ask", "SKILL.md")));
    const hooks = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).hooks;
    assert.equal(hooks.SessionStart.length, 3);
    assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), firstHooks[[work, personal].indexOf(dir)]);
  }
  assert.ok(existsSync(join(alt, "skills", "ask", "SKILL.md")));
  assert.ok(existsSync(join(alt, "plugins", "cache", "sk", "skills", "local", "skills", "sample", "SKILL.md")));
  assert.equal(existsSync(join(f.home, ".claude")), false);
  assert.equal(existsSync(join(f.home, ".codex")), false);
  assert.equal(Object.keys(stateOf(f.dir).hooks ?? {}).length, 3);
  f.run(["uninstall", "--hooks"]);
  assert.equal(readFileSync(join(work, "settings.json"), "utf8"), '{"user":"work"}\n');
  assert.equal(readFileSync(join(personal, "settings.json"), "utf8"), '{"user":"personal"}\n');
  assert.equal(existsSync(join(alt, "hooks.json")), false);
});

test("removing one profile's menus keeps another profile and project task commands", t => {
  const f = fixture(t);
  const work = join(f.home, ".claude-work"), alt = join(f.home, ".codex-alt");
  mkdirSync(work);
  mkdirSync(alt);
  writeFileSync(f.manifest, JSON.stringify({ version: 1, skills: { sample: {} }, menu: true,
    agents: { claude: { work }, codex: { alt } }, workflows: { ask: { steps: [{ cli: ["cat"] }] } } }));
  writeFileSync(join(f.project, ".sk.json"), JSON.stringify({ workflows: { projectask: { steps: [{ cli: ["cat"] }] } } }));
  f.run(["sync"]);
  f.source(`import { planWorkflowMenus, applyWorkflowMenus } from './src/workflow-menus.ts';
    import { menus } from './src/menu.ts';
    const targets=[{agent:'claude',id:'work',dir:${JSON.stringify(work)}}];
    applyWorkflowMenus(planWorkflowMenus(${JSON.stringify(f.manifest)},targets,true),false);
    menus({menu:false},[],{dry:false,unattended:false,targets});`);
  assert.equal(existsSync(join(work, "commands", "ask", "SKILL.md")), false);
  assert.equal(existsSync(join(work, "commands", "sample", "SKILL.md")), false);
  assert.ok(existsSync(join(alt, "skills", "ask", "SKILL.md")));
  assert.ok(existsSync(join(f.project, ".agents", "skills", "projectask", "SKILL.md")));
  assert.match(f.run(["use", "sample"]), /SAMPLE_PROFILE/);
});

test("shared skills directories receive one owned link and legacy arrays follow the active home", t => {
  const f = fixture(t);
  const work = join(f.home, ".claude-work"), personal = join(f.home, ".claude-personal");
  mkdirSync(join(work, "skills"), { recursive: true });
  mkdirSync(personal);
  symlinkSync(join(work, "skills"), join(personal, "skills"), "dir");
  writeFileSync(f.manifest, JSON.stringify({ version: 1, skills: { sample: {} }, agents: { claude: { work, personal } } }));
  f.run(["sync"]);
  f.run(["sync"]);
  assert.equal(stateOf(f.dir).sync?.links.length, 1);
  assert.ok(existsSync(join(personal, "skills", "sample", "SKILL.md")));
  const envHome = join(f.home, "custom-codex");
  writeFileSync(f.manifest, JSON.stringify({ version: 1, skills: { sample: {} }, agents: ["codex"] }));
  const result = spawnSync(process.execPath, [cli, "sync"], { cwd: f.project, env: { ...f.env, CODEX_HOME: envHome }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(join(envHome, "skills", "sample", "SKILL.md")));
  assert.equal(existsSync(join(f.home, ".codex")), false);
});

test("agent launch resolves an off-PATH executable and honors the explicit override", t => {
  const f = fixture(t);
  const bin = join(f.home, ".local", "bin", "claude");
  mkdirSync(dirname(bin), { recursive: true });
  writeFileSync(bin, '#!/bin/sh\nprintf "OFF_PATH:%s\\n" "$*"\n');
  chmodSync(bin, 0o700);
  assert.match(f.run(["claude", "owner-42"]), /OFF_PATH:owner-42/);
  const override = join(f.home, "custom-agent");
  writeFileSync(override, '#!/bin/sh\nprintf "OVERRIDE:%s\\n" "$*"\n');
  chmodSync(override, 0o700);
  writeFileSync(f.manifest, JSON.stringify({ launch: { claude: override } }));
  assert.match(f.run(["claude", "owner-43"]), /OVERRIDE:owner-43/);
});

for (const sequential of [false, true]) test(`hook config aliases retain one original baseline (${sequential ? "sequential" : "together"})`, t => {
  const f = fixture(t);
  const work = join(f.home, ".claude-work"), personal = join(f.home, ".claude-personal");
  mkdirSync(work);
  mkdirSync(personal);
  const original = '{"user":"original"}\n';
  const settings = join(f.home, "shared-settings.json");
  writeFileSync(settings, original);
  symlinkSync(settings, join(work, "settings.json"));
  symlinkSync(settings, join(personal, "settings.json"));
  const select = (agents: object) => writeFileSync(f.manifest, JSON.stringify({ agents }));
  select({ claude: sequential ? { work } : { work, personal } });
  f.run(["init", "--hooks"]);
  // Hook records are the hooks section of state.json, keyed by the hooks file's hash.
  const hookKeys = () => Object.keys(stateOf(f.dir).hooks ?? {});
  const editHooks = (change: (hooks: Record<string, Record<string, unknown>>) => void) => {
    const file = join(f.dir, "state", "state.json");
    const state = JSON.parse(readFileSync(file, "utf8"));
    change(state.hooks);
    writeFileSync(file, JSON.stringify(state));
  };
  if (sequential) {
    const legacy = createHash("sha256").update(join(work, "settings.json")).digest("hex");
    let value: Record<string, unknown> = {};
    editHooks((hooks) => {
      const key = Object.keys(hooks)[0];
      value = hooks[key];
      delete value.file;
      delete hooks[key];
      hooks[legacy] = value;
    });
    const installed = readFileSync(settings, "utf8");
    const aliasBackup = join(personal, "settings.json.bak-sk");
    writeFileSync(aliasBackup, installed);
    const aliasReceipt = createHash("sha256").update(join(personal, "settings.json")).digest("hex");
    editHooks((hooks) => { hooks[aliasReceipt] = { ...value, backup: aliasBackup, original: createHash("sha256").update(installed).digest("hex") }; });
    select({ claude: { personal } });
    f.run(["init", "--hooks"]);
  }
  assert.equal(hookKeys().length, 1);
  f.run(["init", "--hooks"]);
  assert.equal(JSON.parse(readFileSync(settings, "utf8")).hooks.SessionStart.length, 3);
  f.run(["uninstall", "--hooks"]);
  assert.equal(readFileSync(settings, "utf8"), original);
  assert.equal(hookKeys().length, 0);
});
