// Copilot CLI: the library in its / menu, and the one hook that keeps it current.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-copilot-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const add = (path: string, text: string) => {
    mkdirSync(join(lib, path), { recursive: true });
    writeFileSync(join(lib, path, "SKILL.md"), text);
  };
  add("security/vault", "---\nname: vault\ndescription: Read secrets. Use when asked.\n---\n\n# Vault\n");
  add("cloud/deploy", "---\nname: deploy\ndescription: Ship it.\ndisable-model-invocation: false\n---\n# Deploy\n");
  mkdirSync(join(home, ".sk"), { recursive: true });
  mkdirSync(join(home, ".copilot"), { recursive: true });
  return {
    home,
    lib,
    menu: join(home, ".copilot", "skills", "sk-library"),
    write: (manifest: Record<string, unknown>) => writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib } }),
  };
}

test("Copilot CLI: each library skill is a <group>:<name> entry in its / menu that the model is not offered, and goes with the menu", () => {
  const w = world();
  w.write({ agents: ["copilot"], menu: true });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /did bring copilot's library menu up to date: 2 written, 0 removed, 2 skills/);
  assert.deepEqual(readdirSync(w.menu).filter((n) => !n.startsWith(".")).sort(), ["cloud-deploy", "security-vault"]);
  // Copilot takes ":" in a name, so the entry keeps the one name every menu uses.
  const vault = readFileSync(join(w.menu, "security-vault", "SKILL.md"), "utf8");
  assert.match(vault, /^---\nname: "security:vault"\ndescription: "Read secrets\. Use when asked\."\ndisable-model-invocation: true\n---\n/);
  assert.match(vault, new RegExp(`Its other files are in ${join(w.lib, "security", "vault").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  // The skill's own flag cannot undo sync's.
  const deploy = readFileSync(join(w.menu, "cloud-deploy", "SKILL.md"), "utf8");
  assert.equal(deploy.match(/disable-model-invocation/g)?.length, 1);
  // Nothing in ~/.agents/skills, which Codex, OpenCode and Cursor read too.
  assert.equal(existsSync(join(w.home, ".agents")), false);
  assert.doesNotMatch(w.sk("sync").stdout, /written/);

  // Copilot refuses a description over 1,024 characters: the entry's is cut to fit, in UTF-8 bytes.
  const long = "Ünïcode words. ".repeat(100);
  mkdirSync(join(w.lib, "notes", "long"), { recursive: true });
  writeFileSync(join(w.lib, "notes", "long", "SKILL.md"), `---\nname: long\ndescription: ${long}\n---\n# Long\n`);
  w.sk("sync");
  const cut = JSON.parse(/^description: (".*")$/m.exec(readFileSync(join(w.menu, "notes-long", "SKILL.md"), "utf8"))![1]);
  assert.ok(Buffer.byteLength(cut) <= 1024 && Buffer.byteLength(cut) > 1000, String(Buffer.byteLength(cut)));
  assert.ok(cut.endsWith("…") && long.startsWith(cut.slice(0, -1)));

  w.write({ agents: ["copilot"] });
  assert.match(w.sk("sync").stdout, /did remove copilot's library menu at .*sk-library/);
  assert.equal(existsSync(w.menu), false);
});

// copilot -p does not expand a menu entry, so a script goes through /sk use with the name the menu shows.
test("sk use takes the menus' <group>:<name> as well as the skill's own name", () => {
  const w = world();
  for (const name of ["security:vault", "vault"]) {
    const run = w.sk("use", name);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /# Vault/, name);
  }
  assert.match(w.sk("use", "cloud:vault").stderr, /no skill named cloud:vault/);
});

test("Copilot CLI: a manifest skill is linked into its skills folder", () => {
  const w = world();
  w.write({ agents: ["copilot"], skills: { vault: { tier: "core" } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(realpathSync(join(w.home, ".copilot", "skills", "vault")), join(w.lib, "security", "vault"));
  assert.match(run.stdout, /Reachable: copilot 1\. Every agent gets the same skills/);
});

test("Copilot CLI: init --hooks writes sk's own hooks/sk.json, which runs sync and the usage hook in the background, and uninstall --hooks takes it away", () => {
  const w = world();
  w.write({ agents: ["copilot"] });
  const file = join(w.home, ".copilot", "hooks", "sk.json");
  const theirs = join(w.home, ".copilot", "hooks", "theirs.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(theirs, '{"version":1,"hooks":{}}');
  const run = w.sk("init", "--hooks");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const config = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(config.version, 1);
  // Claude Code's event names, so Copilot hands the hook Claude Code's fields.
  assert.deepEqual(Object.keys(config.hooks), ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "Stop", "SessionEnd"]);
  const [usage, sync] = config.hooks.SessionStart;
  assert.equal(sync.type, "command");
  assert.match(sync.bash, /^\{ \S+ \S+sk\.js sync --hook <\/dev\/null >\/dev\/null 2>&1 & \}$/);
  assert.match(sync.powershell, /^Start-Process -WindowStyle Hidden -FilePath '[^']+' -ArgumentList '"[^"]+sk\.js" sync --hook'$/);
  // The usage hook reads its event on stdin, so the background process keeps it.
  assert.match(usage.bash, /^\{ \S+ \S+sk\.js hook copilot <&3 3<&- >\/dev\/null 2>&1 & \} 3<&0$/);
  assert.match(usage.powershell, /^& '[^']+' '[^']+sk\.js' hook copilot$/);
  assert.match(config.hooks.PostToolUse[0].bash, /sk\.js hook copilot <&3/);
  assert.match(w.sk("init", "--hooks").stdout, /sk's hooks are already in .*hooks\/sk\.json/);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).hooks.SessionStart.length, 2);

  assert.equal(w.sk("uninstall", "--hooks").status, 0);
  assert.equal(existsSync(file), false);
  assert.equal(readFileSync(theirs, "utf8"), '{"version":1,"hooks":{}}');
});

test("Cursor's beforeSubmitPrompt hook runs in the foreground so a typed command's output reaches Cursor, and its other hooks stay in the background", () => {
  const w = world();
  mkdirSync(join(w.home, ".cursor"), { recursive: true });
  w.write({ agents: ["cursor"] });
  assert.equal(w.sk("init", "--hooks").status, 0);
  const hooks = JSON.parse(readFileSync(join(w.home, ".cursor", "hooks.json"), "utf8")).hooks;
  assert.match(hooks.beforeSubmitPrompt[0].command, /sk\.js hook cursor$/);
  assert.equal(hooks.beforeSubmitPrompt[0].timeout, 10);
  assert.match(hooks.postToolUse[0].command, /^\{ .*hook cursor <&3 3<&- >\/dev\/null 2>&1 & \} 3<&0$/);
  // A second run recognises both forms as sk's and changes nothing.
  assert.match(w.sk("init", "--hooks").stdout, /sk's hooks are already in .*\.cursor\/hooks\.json/);
});

// Codex hands its hooks a non-blocking stdin. A read before the event arrived
// failed with EAGAIN, and the hook dropped the event (hook-errors.log: "unread EAGAIN").
test("a hook waits for its event on a non-blocking stdin instead of dropping it", t => {
  if (spawnSync("python3", ["-c", "1"]).status !== 0) return t.skip("needs python3 to make a non-blocking pipe");
  const w = world();
  const script = [
    "import os,subprocess,sys,time,json",
    "r,w=os.pipe(); os.set_blocking(r,False)",
    "p=subprocess.Popen([sys.argv[1],sys.argv[2],'hook','codex'],stdin=r,env=dict(os.environ,HOME=sys.argv[3]))",
    "os.close(r); time.sleep(0.3)",
    "os.write(w,json.dumps({'hook_event_name':'UserPromptSubmit','prompt':'hello','session_id':'t','cwd':'/tmp'}).encode()); os.close(w)",
    "sys.exit(p.wait())",
  ].join("\n");
  const run = spawnSync("python3", ["-I", "-c", script, process.execPath, SK, w.home], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(existsSync(join(w.home, ".sk", "hook-errors.log")), false, existsSync(join(w.home, ".sk", "hook-errors.log")) ? readFileSync(join(w.home, ".sk", "hook-errors.log"), "utf8") : "");
});
