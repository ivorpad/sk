// Run: npm test
// "menu": the whole library in every agent's own picker, as <group>:<name> entries the model is never shown.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.js");

// claude mcp add-json and claude mcp remove, as Claude's CLI does them, without the real CLI.
const CLAUDE_STUB = `const fs=require("node:fs"),p=require("node:path");const a=process.argv.slice(2);const f=process.env.CLAUDE_CONFIG_DIR?p.join(process.env.CLAUDE_CONFIG_DIR,".claude.json"):p.join(process.env.HOME,".claude.json");const c=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,"utf8")):{};c.mcpServers??={};if(a[1]==="add-json"){if(c.mcpServers[a[4]])process.exit(1);c.mcpServers[a[4]]=JSON.parse(a[5]);}else if(a[1]==="remove"){if(!c.mcpServers[a[2]])process.exit(1);delete c.mcpServers[a[2]];}fs.writeFileSync(f,JSON.stringify(c,null,2)+"\\n");`;

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-menu-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const add = (path: string, text: string) => {
    mkdirSync(join(lib, path), { recursive: true });
    writeFileSync(join(lib, path, "SKILL.md"), text);
  };
  add("security/vault", "---\nname: vault\ndescription: Read secrets. Use when asked.\n---\n\n# Vault\n\nRun scripts/vault.sh.\n");
  mkdirSync(join(lib, "security", "vault", "scripts"));
  writeFileSync(join(lib, "security", "vault", "scripts", "vault.sh"), "echo hi\n");
  // An example skill inside a skill is not a skill of the library.
  mkdirSync(join(lib, "security", "vault", "examples", "inner"), { recursive: true });
  writeFileSync(join(lib, "security", "vault", "examples", "inner", "SKILL.md"), "---\nname: inner\ndescription: x\n---\n");
  add("cloud/deploy", "---\nname: Deploy Things\ndescription: >\n  Ship it.\n  Use when asked.\ndisable-model-invocation: false\n---\n# Deploy\n");
  add("agents/sk", "---\nname: sk\ndescription: x\n---\n");
  add("cloud/odd", '---\nname: odd\ndescription: Shows it. Usage: odd "now".\nicon: crown\n---\n# Odd\n');
  add("notes/plain", "# No frontmatter here\n");
  mkdirSync(join(lib, "eng", "pack", ".claude-plugin"), { recursive: true });
  writeFileSync(join(lib, "eng", "pack", ".claude-plugin", "plugin.json"), "{}");
  add("eng/pack/skills/mode", '---\nname: "pack:mode"\ndescription: A mode. Use when asked.\n---\n# Mode\n');
  mkdirSync(join(home, ".config", "sk"), { recursive: true });
  // The four agents are installed: "menu": true writes only for the agents a machine has.
  for (const dir of [".claude", ".codex", ".cursor", ".config/opencode"]) mkdirSync(join(home, dir), { recursive: true });
  const claude = join(root, "claude");
  writeFileSync(claude, `#!${process.execPath}\n${CLAUDE_STUB}\n`, { mode: 0o755 });
  const w = {
    root,
    home,
    lib,
    codex: join(home, ".codex", "plugins", "cache", "sk"),
    commands: join(home, ".claude", "commands"),
    opencode: join(home, ".config", "opencode", "commands"),
    cursor: join(home, ".cursor", "skills", "sk-library"),
    write: (manifest: Record<string, unknown>) => writeFileSync(join(home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_CLAUDE_BIN: claude } }),
  };
  return w;
}

// A command file as earlier versions of sync wrote it: a checksum of itself first.
const signed = (body: string) => body.replace(/^---\n/, "---\nsk-menu-sha256: " + createHash("sha256").update(body).digest("hex") + "\n");

const NAMES = ["cloud-deploy", "cloud-odd", "notes-plain", "pack-mode", "security-vault"];

test("menu writes one <group>:<name> entry per library skill in each agent's own picker, and each is one the model is not shown", () => {
  const w = world();
  w.write({ menu: true });
  const dry = w.sk("sync", "--dry-run");
  assert.match(dry.stdout, /would bring codex security@sk's library menu up to date: 2 written, 0 removed, 1 skills/);
  assert.match(dry.stdout, /would bring codex cloud@sk's library menu up to date: 3 written, 0 removed, 2 skills/);
  assert.match(dry.stdout, /would add \[plugins\."security@sk"\] to .*config\.toml\n/);
  assert.match(dry.stdout, /would add sk's MCP server in .*\.claude\.json \(claude mcp add-json\)/);
  assert.match(dry.stdout, /would update OpenCode library commands: 5 written, 0 removed/);
  assert.equal(existsSync(w.codex), false);
  assert.equal(existsSync(join(w.home, ".cursor", "skills")), false);
  assert.equal(existsSync(w.commands), false);
  assert.equal(existsSync(w.opencode), false);

  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  // Codex: one plugin per group, each entry real files with its policy.
  // Not a root plugin.json: Codex cuts a skill of that kind of plugin at 8,000 bytes.
  assert.deepEqual(readdirSync(w.codex).sort(), ["cloud", "notes", "pack", "security"]);
  const plugin = JSON.parse(readFileSync(join(w.codex, "security", "local", ".codex-plugin", "plugin.json"), "utf8"));
  assert.deepEqual([plugin.name, plugin.skills], ["security", ["./skills"]]);
  assert.equal(existsSync(join(w.codex, "security", "local", "plugin.json")), false);
  assert.deepEqual(readdirSync(join(w.codex, "cloud", "local", "skills")).sort(), ["deploy", "odd"]);
  assert.deepEqual(readdirSync(join(w.codex, "pack", "local", "skills")), ["mode"]);
  const vaultDir = join(w.codex, "security", "local", "skills", "vault");
  assert.equal(readFileSync(join(vaultDir, "agents", "openai.yaml"), "utf8"), "policy:\n  allow_implicit_invocation: false\n");
  assert.equal(readFileSync(join(vaultDir, "SKILL.md"), "utf8"), `---\nname: "vault"\ndescription: "Read secrets. Use when asked."\n---\n\nThis is "security:vault" from the sk skill library, loaded because the user called it. Its other files are in ${join(w.lib, "security", "vault")}: read relative paths from that folder.\n\n# Vault\n\nRun scripts/vault.sh.\n`);
  // The name is the one sk knows the skill by, whatever its frontmatter says, and a bundle skill keeps its prefix as its group.
  assert.match(readFileSync(join(w.codex, "cloud", "local", "skills", "deploy", "SKILL.md"), "utf8"), /^---\nname: "deploy"\ndescription: "Ship it\. Use when asked\."\n---\n/);
  assert.match(readFileSync(join(w.codex, "pack", "local", "skills", "mode", "SKILL.md"), "utf8"), /^---\nname: "mode"\ndescription: "A mode\. Use when asked\."\n---\n\nThis is "pack:mode"/);
  assert.match(readFileSync(join(w.codex, "notes", "local", "skills", "plain", "SKILL.md"), "utf8"), /^---\nname: "plain"\ndescription: "Library skill plain"\n---\n\nThis is "notes:plain".*\n\n# No frontmatter here\n$/);
  const config = readFileSync(join(w.home, ".codex", "config.toml"), "utf8");
  for (const group of ["cloud", "notes", "pack", "security"]) assert.match(config, new RegExp(`\\n\\[plugins\\."${group}@sk"\\]\\nenabled = true\\n`));
  // Nothing in a folder another agent reads.
  assert.equal(existsSync(join(w.home, ".codex", "skills")), false);
  assert.equal(existsSync(join(w.home, ".agents")), false);
  assert.equal(existsSync(join(w.home, ".claude", "skills")), false);

  // Claude: no files at all. Its / menu is sk's MCP server (/sk:security:vault), and Cursor imports every file under commands.
  assert.equal(existsSync(w.commands), false);

  // OpenCode: commands/<group>:<name>.md, a pointer to the skill with no text OpenCode would run or fill in.
  assert.deepEqual(readdirSync(w.opencode).sort(), ["cloud:deploy.md", "cloud:odd.md", "notes:plain.md", "pack:mode.md", "security:vault.md"]);
  const open = readFileSync(join(w.opencode, "security:vault.md"), "utf8");
  assert.equal(open.replace(/^---\nsk-menu-sha256: [a-f0-9]{64}\n/, "---\n"), `---\ndescription: "Read secrets. Use when asked."\nsk-library-id: "vault"\n---\nThe user called the skill "security:vault" from the sk library. Read ${join(w.lib, "security", "vault", "SKILL.md")} now and follow it as your instructions for this request. Its other files are in ${join(w.lib, "security", "vault")}: read relative paths from that folder.\n\nThe user's request, if any: $ARGUMENTS\n`);
  assert.doesNotMatch(open, /Run scripts/);

  // Cursor: its own folder, the entry's name is its folder's, and the model is not offered it.
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.startsWith(".")).sort(), NAMES);
  assert.match(readFileSync(join(w.cursor, "pack-mode", "SKILL.md"), "utf8"), /^---\nname: "pack-mode"\ndescription: "A mode\. Use when asked\."\ndisable-model-invocation: true\n---\n/);
  // The skill's own frontmatter is not copied: what it set itself, and a description no YAML reader takes, cannot undo the flag.
  const deploy = readFileSync(join(w.cursor, "cloud-deploy", "SKILL.md"), "utf8");
  assert.equal(deploy.match(/disable-model-invocation/g)?.length, 1);
  assert.match(deploy, /disable-model-invocation: true\n---\n/);
  assert.match(readFileSync(join(w.cursor, "cloud-odd", "SKILL.md"), "utf8"), /^---\nname: "cloud-odd"\ndescription: "Shows it\. Usage: odd \\"now\\"\."\ndisable-model-invocation: true\n---\n/);

  // A second run changes nothing.
  const again = w.sk("sync");
  assert.match(again.stdout, /0 skills .*: 0 change\(s\)/);
  assert.doesNotMatch(again.stdout, /written/);
});

test("the lib menus of earlier versions go: the Codex plugin and its table, and the flat Claude commands", () => {
  const w = world();
  // Claude commands earlier syncs wrote: a flat /vault and a nested /security:vault.
  for (const path of ["vault", join("security", "vault")]) {
    mkdirSync(join(w.commands, path), { recursive: true });
    writeFileSync(join(w.commands, path, "SKILL.md"), signed('---\nname: "vault"\ndisable-model-invocation: true\nsk-library-id: "vault"\n---\n\nold\n'));
  }
  // What an earlier sync left: the lib plugin with its mark and table.
  const lib = join(w.codex, "lib", "local");
  mkdirSync(join(lib, "skills", "v", "vault", "agents"), { recursive: true });
  mkdirSync(join(lib, ".codex-plugin"), { recursive: true });
  writeFileSync(join(lib, "skills", "v", "vault", "SKILL.md"), "x");
  writeFileSync(join(lib, "skills", "v", "vault", "agents", "openai.yaml"), "x");
  writeFileSync(join(lib, ".codex-plugin", "plugin.json"), "{}");
  writeFileSync(join(lib, ".sk-menu.json"), JSON.stringify({ entries: ["skills/v/vault"] }));
  const config = join(w.home, ".codex", "config.toml");
  writeFileSync(config, 'model = "x"\n\n# The sk skill library in the $ picker, written by `sk sync` ("menu" in sk\'s manifest).\n[plugins."lib@sk"]\nenabled = true\n');

  // A hook leaves the old plugin alone; a run someone watches takes it out.
  w.write({ menu: ["claude", "codex"] });
  const hooked = w.sk("sync", "--hook");
  assert.equal(hooked.status, 0);
  assert.ok(existsSync(join(lib, ".sk-menu.json")));
  const run = w.sk("sync");
  assert.match(run.stdout, /did remove codex lib@sk's library menu at .*lib\/local \(each group of skills has its own plugin now\)/);
  assert.match(run.stdout, /did take \[plugins\."lib@sk"\] out of .*config\.toml/);
  assert.equal(existsSync(join(w.codex, "lib")), false);
  assert.doesNotMatch(readFileSync(config, "utf8"), /lib@sk/);
  assert.match(readFileSync(config, "utf8"), /\[plugins\."security@sk"\]/);
  // Both old Claude commands go, already from the hook run, and nothing takes their place.
  assert.deepEqual(readdirSync(w.commands), []);
});

test("a changed, a new and a removed skill reach the menu on the next sync, and sync removes only its own entries", () => {
  const w = world();
  w.write({ menu: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(w.codex), false);
  // Someone else's skill beside the menu's folder, and a file of theirs inside it.
  mkdirSync(join(w.home, ".cursor", "skills", "mine"), { recursive: true });
  mkdirSync(join(w.cursor, "theirs"));
  writeFileSync(join(w.cursor, "theirs", "SKILL.md"), "x");

  writeFileSync(join(w.lib, "security", "vault", "SKILL.md"), "---\nname: vault\ndescription: New words.\n---\n# Vault 2\n");
  mkdirSync(join(w.lib, "cloud", "fresh"));
  writeFileSync(join(w.lib, "cloud", "fresh", "SKILL.md"), "---\nname: fresh\ndescription: x\n---\n");
  rmSync(join(w.lib, "notes", "plain"), { recursive: true });
  const run = w.sk("sync");
  assert.match(run.stdout, /did bring cursor's library menu up to date: 2 written, 1 removed, 5 skills/);
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.startsWith(".")).sort(), ["cloud-deploy", "cloud-fresh", "cloud-odd", "pack-mode", "security-vault", "theirs"]);
  assert.match(readFileSync(join(w.cursor, "security-vault", "SKILL.md"), "utf8"), /description: "New words\."\n[\s\S]*# Vault 2/);
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "mine")), true);

  // As an agent's SessionStart hook it does the same and says nothing.
  writeFileSync(join(w.lib, "cloud", "fresh", "SKILL.md"), "---\nname: fresh\ndescription: y\n---\n");
  const hook = w.sk("sync", "--hook");
  assert.deepEqual([hook.status, hook.stdout, hook.stderr], [0, "", ""]);
  assert.match(readFileSync(join(w.cursor, "cloud-fresh", "SKILL.md"), "utf8"), /description: "y"\n/);

  // A file someone put inside one of sync's entries outlives the entry.
  writeFileSync(join(w.cursor, "cloud-fresh", "NOTES.txt"), "mine");
  rmSync(join(w.lib, "cloud", "fresh"), { recursive: true });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(join(w.cursor, "cloud-fresh")), ["NOTES.txt"]);

  // Taken out of the manifest: a hook leaves the menu alone, a run by hand removes what sync wrote and nothing else.
  w.write({});
  writeFileSync(join(w.cursor, "MY-NOTES.txt"), "mine");
  assert.deepEqual([w.sk("sync", "--hook").stdout, existsSync(join(w.cursor, "security-vault", "SKILL.md"))], ["", true]);
  const gone = w.sk("sync");
  assert.match(gone.stdout, /did remove cursor's library menu at .*\n.*sk-library still holds files sync did not write; they are left there/);
  assert.deepEqual(readdirSync(w.cursor).sort(), ["MY-NOTES.txt", "cloud-fresh", "theirs"]);
  assert.equal(readFileSync(join(w.cursor, "theirs", "SKILL.md"), "utf8"), "x");
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "mine")), true);

  // With nothing of anyone else's in it, the folder goes too.
  const clean = world();
  clean.write({ menu: ["cursor"] });
  assert.equal(clean.sk("sync").status, 0);
  clean.write({});
  assert.equal(clean.sk("sync").status, 0);
  assert.equal(existsSync(clean.cursor), false);
});

test("a library that reads as empty leaves the menu as it is, and a damaged mark removes nothing", () => {
  const w = world();
  w.write({ menu: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  const before = readdirSync(w.cursor).sort();
  const empty = spawnSync(process.execPath, [SK, "sync"], { cwd: w.home, encoding: "utf8", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: join(w.root, "unmounted") } });
  assert.match(empty.stdout, /the library reads as empty, so cursor's menu of 5 entries is left as it is/);
  assert.deepEqual(readdirSync(w.cursor).sort(), before);

  // Entries a mark must never be trusted with: the folder itself, a way out of it, something that is not a path.
  writeFileSync(join(w.root, "outside.txt"), "keep");
  writeFileSync(join(w.cursor, "handmade.txt"), "keep");
  writeFileSync(join(w.cursor, ".sk-menu.json"), JSON.stringify({ entries: ["", ".", "/", "../../../outside.txt", "..\\..\\x", 7, null, "vault/../..", "handmade.txt/.."] }));
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(join(w.root, "outside.txt"), "utf8"), "keep");
  assert.equal(readFileSync(join(w.cursor, "handmade.txt"), "utf8"), "keep");
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.includes(".")).sort(), NAMES);
  assert.equal(JSON.parse(readFileSync(join(w.cursor, ".sk-menu.json"), "utf8")).entries.length, 5);
});

test("two skills whose names differ only in case share one entry, and a description with odd characters stays one quoted line", () => {
  const w = world();
  mkdirSync(join(w.lib, "a", "Foo"), { recursive: true });
  writeFileSync(join(w.lib, "a", "Foo", "SKILL.md"), "---\nname: Foo\ndescription: upper\n---\n");
  // A bundle skill named a:foo has the label a category skill a/Foo has, but for its case.
  mkdirSync(join(w.lib, "eng", "pack", "skills", "foo"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", "skills", "foo", "SKILL.md"), '---\nname: "a:foo"\ndescription: lower\n---\n');
  mkdirSync(join(w.lib, "b", "ctl"), { recursive: true });
  writeFileSync(join(w.lib, "b", "ctl", "SKILL.md"), '---\nname: ctl\ndescription: "a\x7fb\u0085c\u2028d # e: f"\n---\n');
  w.write({ menu: ["cursor"] });
  const run = w.sk("sync");
  assert.match(run.stdout, /a:foo and Foo would share the menu entry a-foo; a:foo is left out of cursor's menu/);
  assert.match(readFileSync(join(w.cursor, "a-Foo", "SKILL.md"), "utf8"), /description: "upper"/);
  // It settles: the second run writes nothing.
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
  const line = readFileSync(join(w.cursor, "b-ctl", "SKILL.md"), "utf8").split("\n")[2];
  assert.equal(line, 'description: "a\\u007fb\\u0085c\\u2028d # e: f"');
});

test("Codex: the config line is added once, kept when the user switches the plugin off, and taken back with the menu", () => {
  const w = world();
  // One group, so one plugin: security@sk.
  for (const dir of ["cloud", "notes", "eng"]) rmSync(join(w.lib, dir), { recursive: true });
  mkdirSync(join(w.lib, "security", "keys"));
  writeFileSync(join(w.lib, "security", "keys", "SKILL.md"), "---\nname: keys\ndescription: x\n---\n");
  const plugin = join(w.codex, "security", "local");
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  const config = join(w.home, ".codex", "config.toml");
  writeFileSync(config, 'model = "x"\n\n[features]\nplugins = true', { mode: 0o600 });
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(`${config}.bak-sk-menu`, "utf8"), 'model = "x"\n\n[features]\nplugins = true');
  // The config holds keys and tokens: the copy and the rewritten file keep its mode.
  if (process.platform !== "win32") assert.deepEqual([statSync(config).mode & 0o777, statSync(`${config}.bak-sk-menu`).mode & 0o777], [0o600, 0o600]);
  const text = readFileSync(config, "utf8");
  assert.match(text, /^model = "x"\n\n\[features\]\nplugins = true\n\n# Library skills in the \$ picker.*\n\[plugins\."security@sk"\]\nenabled = true\n$/);
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8"), text);

  // Switched off by the user: sync says so and leaves the file alone.
  writeFileSync(config, text.replace("enabled = true", "enabled = false"));
  assert.match(w.sk("sync").stdout, /\[plugins\."security@sk"\] is switched off in .*config\.toml, so codex security@sk does not list these skills/);
  assert.match(readFileSync(config, "utf8"), /enabled = false/);

  // A skill that leaves takes its entry, and the root that is empty after it, out of the plugin.
  writeFileSync(config, text);
  rmSync(join(w.lib, "security", "keys"), { recursive: true });
  assert.match(w.sk("sync").stdout, /did bring codex security@sk's library menu up to date: 0 written, 1 removed, 1 skills/);
  assert.deepEqual(readdirSync(join(plugin, "skills")), ["vault"]);
  assert.deepEqual(JSON.parse(readFileSync(join(plugin, ".codex-plugin", "plugin.json"), "utf8")).skills, ["./skills"]);

  w.write({});
  assert.match(w.sk("sync").stdout, /did take \[plugins\."security@sk"\] out of .*config\.toml/);
  assert.equal(readFileSync(config, "utf8"), 'model = "x"\n\n[features]\nplugins = true\n');
  assert.equal(existsSync(join(w.home, ".codex", "plugins", "cache", "sk")), false);
  assert.equal(existsSync(join(w.home, ".codex", "plugins", "cache")), true);

  // The plugin named in another spelling TOML allows, or switched off that way: never a second definition.
  for (const own of ["[plugins.'security@sk']\nenabled = false\n", '[plugins]\n"security@sk" = { enabled = false }\n', 'plugins."security@sk".enabled = false\n', '["plugins"."security@sk"]\nenabled = false\n', 'plugins = { "security@sk" = { enabled = false } }\n']) {
    writeFileSync(config, own);
    w.write({ menu: ["codex"] });
    assert.match(w.sk("sync").stdout, /config\.toml names security@sk in its own way, so sync adds nothing there|is switched off in/);
    assert.equal(readFileSync(config, "utf8"), own);
  }
  writeFileSync(config, '[ plugins."security@sk" ]\nenabled = false\n');
  assert.match(w.sk("sync").stdout, /is switched off in/);
  assert.equal(readFileSync(config, "utf8"), '[ plugins."security@sk" ]\nenabled = false\n');

  // A config that is a link to a file kept elsewhere stays a link, and the file it leads to gets the table.
  if (process.platform !== "win32") {
    const kept = join(w.root, "dotfiles-config.toml");
    writeFileSync(kept, 'model = "y"\n', { mode: 0o600 });
    rmSync(config);
    rmSync(`${config}.bak-sk-menu`);
    symlinkSync(kept, config);
    assert.equal(w.sk("sync").status, 0);
    assert.equal(lstatSync(config).isSymbolicLink(), true);
    assert.match(readFileSync(kept, "utf8"), /^model = "y"\n\n# Library skills in the \$ picker.*\n\[plugins\."security@sk"\]\nenabled = true\n$/);
    assert.equal(statSync(kept).mode & 0o777, 0o600);
    rmSync(config);
  }
  // Any mention counts, a comment or a line with a # inside a string included: better no table than two.
  for (const own of ['# [plugins."security@sk"]\n', 'plugins = { "a#b" = { enabled = true }, "security@sk" = { enabled = false } }\n']) {
    writeFileSync(config, own);
    assert.match(w.sk("sync").stdout, /names security@sk in its own way, so sync adds nothing there/);
    assert.equal(readFileSync(config, "utf8"), own);
  }
  // Changed since sync wrote it (the comment gone, a key added): taken out only when it is still sync's own two lines.
  writeFileSync(config, 'a = 1\n\n[plugins."security@sk"]\nenabled = true\n\n[other]\nb = 2\n');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  w.write({});
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8"), "a = 1\n\n[other]\nb = 2\n");
  writeFileSync(config, '[plugins."security@sk"]\nenabled = true\nextra = 1\n');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  w.write({});
  assert.match(w.sk("sync").stdout, /\[plugins\."security@sk"\] in .*config\.toml is not as sync wrote it, so it is left there; remove it by hand/);
  assert.equal(readFileSync(config, "utf8"), '[plugins."security@sk"]\nenabled = true\nextra = 1\n');
});

test("what menu asks for is checked before anything is written, and a folder sync did not make is left alone", () => {
  const w = world();
  for (const [bad, said] of ([[["emacs"], /"menu" names emacs; sync writes a menu for codex, cursor, claude, opencode/], ["codex", /"menu" is true, false, or a list of agents/], [{ codex: true }, /"menu" is true, false, or a list/]] as const)) {
    w.write({ menu: bad });
    const run = w.sk("sync");
    assert.equal(run.status, 2);
    assert.match(run.stderr, said);
    assert.equal(existsSync(join(w.home, ".cursor", "skills")), false);
  }
  // "agents" narrows what true means.
  w.write({ menu: true, agents: ["claude", "cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(w.codex), false);
  assert.equal(existsSync(join(w.cursor, "security-vault", "SKILL.md")), true);
  assert.equal(existsSync(w.opencode), false);

  // A folder already there that sync did not make.
  const other = world();
  mkdirSync(join(other.cursor, "handmade"), { recursive: true });
  other.write({ menu: ["cursor"] });
  const run = other.sk("sync");
  assert.equal(run.status, 0);
  assert.match(run.stdout, /sk-library holds files sync did not put there, so cursor gets no library menu; move it away/);
  assert.deepEqual(readdirSync(other.cursor), ["handmade"]);
});

test("two skills that would share an entry: the first keeps it and the other is named", () => {
  const w = world();
  mkdirSync(join(w.lib, "eng", "pack", "skills", "x"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", "skills", "x", "SKILL.md"), '---\nname: "a:b"\ndescription: bundle\n---\n');
  // The category skill a/b goes by the same a:b.
  mkdirSync(join(w.lib, "a", "b"), { recursive: true });
  writeFileSync(join(w.lib, "a", "b", "SKILL.md"), "---\nname: b\ndescription: category\n---\n");
  w.write({ menu: ["cursor", "opencode"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0);
  assert.match(run.stdout, /a:b and b would share the menu entry a-b; a:b is left out of cursor's menu/);
  assert.match(run.stdout, /OpenCode command \/a:b already represents another library skill; a:b has no OpenCode command/);
  assert.match(readFileSync(join(w.cursor, "a-b", "SKILL.md"), "utf8"), /description: "category"/);
  assert.match(readFileSync(join(w.opencode, "a:b.md"), "utf8"), /description: "category"/);
});

test("a description the skill wrote as a quoted YAML string is read as the text it stands for, so a menu does not show its escapes", () => {
  const w = world();
  mkdirSync(join(w.lib, "cloud", "quoted"), { recursive: true });
  writeFileSync(join(w.lib, "cloud", "quoted", "SKILL.md"), '---\nname: quoted\ndescription: "Use for \\"how\\", and it\'s C:\\\\x."\n---\n# Q\n');
  mkdirSync(join(w.lib, "cloud", "single"), { recursive: true });
  writeFileSync(join(w.lib, "cloud", "single", "SKILL.md"), "---\nname: single\ndescription: 'It''s \"fine\": yes'\n---\n# S\n");
  w.write({ menu: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(join(w.cursor, "cloud-quoted", "SKILL.md"), "utf8").split("\n")[2], 'description: "Use for \\"how\\", and it\'s C:\\\\x."');
  assert.equal(readFileSync(join(w.cursor, "cloud-single", "SKILL.md"), "utf8").split("\n")[2], 'description: "It\'s \\"fine\\": yes"');
  // In a | or > block the quotes and backslashes are the text; other YAML escapes are read, an unknown one is kept; half a surrogate pair is replaced.
  const cases = [["block", 'description: |\n  "a \\"b\\" c"', '"\\"a \\\\\\"b\\\\\\" c\\""'], ["mixed", 'description: "a\\x41\\tb\\qc"', '"aA\\tb\\\\qc"'], ["lone", 'description: "a\\ud83d b"', '"a\ufffd b"'], ["nextline", 'description:\n  "a \\"b\\" c"', '"a \\"b\\" c"']];
  for (const [name, line] of cases) {
    mkdirSync(join(w.lib, "cloud", name), { recursive: true });
    writeFileSync(join(w.lib, "cloud", name, "SKILL.md"), `---\nname: ${name}\n${line}\n---\n# X\n`);
  }
  assert.equal(w.sk("sync").status, 0);
  for (const [name, , want] of cases) assert.equal(readFileSync(join(w.cursor, `cloud-${name}`, "SKILL.md"), "utf8").split("\n")[2], `description: ${want}`, name);
  // The same text in sk's own search output.
  assert.match(w.sk("find", "quoted", "--runner", "none").stdout + "", /Use for "how", and it's C:\\x\./);
});

test("OpenCode library commands leave the user's commands alone and skip a folder OpenCode would read as syntax", () => {
  const w = world();
  mkdirSync(w.opencode, { recursive: true });
  writeFileSync(join(w.opencode, "security:vault.md"), "my own");
  writeFileSync(join(w.opencode, "review.md"), "my review");
  mkdirSync(join(w.lib, "cloud", "cost$1"));
  writeFileSync(join(w.lib, "cloud", "cost$1", "SKILL.md"), "---\nname: cost\ndescription: x\n---\n");
  w.write({ menu: ["opencode"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Kept existing OpenCode command \/security:vault; vault has no OpenCode command/);
  assert.match(run.stdout, /OpenCode would read part of .*cost\$1 as command syntax, so cost\$1 has no OpenCode command/);
  assert.equal(readFileSync(join(w.opencode, "security:vault.md"), "utf8"), "my own");
  assert.ok(existsSync(join(w.opencode, "pack:mode.md")));
  w.write({});
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(w.opencode).sort(), ["review.md", "security:vault.md"]);
});

test("Codex: every group's table comes out of config.toml when the menu goes, and a renamed group's table with it", () => {
  const w = world();
  const config = join(w.home, ".codex", "config.toml");
  mkdirSync(dirname(config), { recursive: true });
  writeFileSync(config, 'model = "x"\n');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8").match(/@sk"\]/g)?.length, 4);
  // cloud becomes clouds: the cloud plugin and its table go, clouds comes in.
  renameSync(join(w.lib, "cloud"), join(w.lib, "clouds"));
  const moved = w.sk("sync");
  assert.match(moved.stdout, /did take \[plugins\."cloud@sk"\] out of/);
  // A key the user put under one of sync's tables, after a comment, keeps that table where it is.
  writeFileSync(config, readFileSync(config, "utf8").replace('[plugins."notes@sk"]\nenabled = true\n', '[plugins."notes@sk"]\nenabled = true\n# my note\nextra = 1\n'));
  assert.doesNotMatch(readFileSync(config, "utf8"), /"cloud@sk"/);
  assert.match(readFileSync(config, "utf8"), /"clouds@sk"/);
  w.write({});
  const off = w.sk("sync");
  assert.match(off.stdout, /\[plugins\."notes@sk"\] in .* is not as sync wrote it/);
  assert.equal(readFileSync(config, "utf8"), 'model = "x"\n\n# Library skills in the $ picker, written by `sk sync` ("menu" in sk\'s manifest).\n[plugins."notes@sk"]\nenabled = true\n# my note\nextra = 1\n');
});

test("a lib MCP server an older sk registered is named, and left for the user to remove", () => {
  const w = world();
  writeFileSync(join(w.home, ".claude.json"), JSON.stringify({ mcpServers: { lib: { type: "http", url: "http://127.0.0.1:7339/mcp" } } }));
  mkdirSync(join(w.home, ".config", "opencode"), { recursive: true });
  writeFileSync(join(w.home, ".config", "opencode", "opencode.json"), JSON.stringify({ mcp: { lib: { type: "remote", url: "http://127.0.0.1:7339/mcp/text" } } }));
  w.write({ menu: ["claude", "opencode"] });
  const run = w.sk("sync");
  assert.match(run.stdout, /\.claude\.json registers sk's MCP server as lib, which lists every library skill a second time as \/lib:<name>; remove it with claude mcp remove lib -s user/);
  assert.match(run.stdout, /opencode\.json registers sk's MCP server as lib/);
  assert.match(readFileSync(join(w.home, ".claude.json"), "utf8"), /7339/);
  // A hook says nothing about it.
  assert.equal(w.sk("sync", "--hook").stdout, "");
  // Codex: sk's script as the command, in TOML.
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  writeFileSync(join(w.home, ".codex", "config.toml"), '[mcp_servers.lib]\ncommand = "node"\nargs = ["/x/skills/sk/scripts/sk.js", "mcp"]\n');
  w.write({ menu: ["codex"] });
  assert.match(w.sk("sync").stdout, /config\.toml registers sk's MCP server as lib/);
});

test("the lib line, and the sk server Claude's menu needs, are named for each Claude profile", () => {
  // Another profile's config dir gets the command with that dir in front; a server that is not sk's is not named.
  const other = world();
  const dir = join(other.home, "work-profile");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { type: "stdio", command: "node", args: ["/x/sk.mjs", "mcp"] } } }));
  writeFileSync(join(other.home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, menu: true, agents: { claude: { work: dir } } }));
  const first = other.sk("sync").stdout;
  const quoted = dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(first, new RegExp(`with CLAUDE_CONFIG_DIR=${quoted} claude mcp remove lib -s user`));
  assert.match(first, /did add sk's MCP server in .*work-profile\/\.claude\.json/);
  // Without the claude command, sync prints it for that profile.
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { command: "sk", args: ["mcp"] } } }));
  const noClaude = spawnSync(process.execPath, [SK, "sync"], { cwd: other.root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: other.home, SKILLS_HOME: other.lib, SK_CLAUDE_BIN: join(other.root, "no-claude") } });
  assert.match(noClaude.stdout, new RegExp(`Claude lists the library once .* has sk's MCP server: CLAUDE_CONFIG_DIR=${quoted} claude mcp add-json -s user sk`));
  // An sk server that is not sk's is named; sk's is enough.
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { sk: { command: "other-tool" } } }));
  assert.match(other.sk("sync").stdout, /has an MCP server named sk that is not sk's/);
  // One registered by hand (sk mcp) is sk's: sync brings it to its own form, then has nothing to do.
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { sk: { command: "sk", args: ["mcp"] } } }));
  assert.match(other.sk("sync").stdout, /did update sk's MCP server/);
  assert.doesNotMatch(other.sk("sync").stdout, /MCP server/);
  // sk's global bin, and the service on another port, are sk's too.
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { command: "sk", args: ["mcp"] } } }));
  assert.match(other.sk("sync").stdout, /registers sk's MCP server as lib/);
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { type: "http", url: "http://localhost:7400/mcp/text" } } }));
  assert.match(other.sk("sync").stdout, /registers sk's MCP server as lib/);
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { command: "node", args: ["C:\\Users\\x\\sk\\scripts\\sk.js", "mcp"] } } }));
  assert.match(other.sk("sync").stdout, /registers sk's MCP server as lib/);
  // Someone else's local server at /mcp is not sk's.
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { type: "http", url: "http://localhost:3000/mcp" } } }));
  assert.doesNotMatch(other.sk("sync").stdout, /registers sk's MCP server as lib/);
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ mcpServers: { lib: { type: "stdio", command: "my-lib-server" } } }));
  assert.doesNotMatch(other.sk("sync").stdout, /registers sk's MCP server as lib/);
});

test("OpenCode brings the library's commands up to date as it starts and as each session begins, through sk's plugin", () => {
  const w = world();
  w.write({ menu: ["opencode"] });
  mkdirSync(join(w.home, ".config", "opencode"), { recursive: true });
  const init = w.sk("init", "--hooks");
  assert.equal(init.status, 0, init.stdout + init.stderr);
  const plugin = join(w.home, ".config", "opencode", "plugins", "sk-telemetry.js");
  assert.ok(existsSync(plugin));
  rmSync(w.opencode, { recursive: true, force: true });
  // OpenCode's service loads the plugin once; a session begins later. Run that in its own
  // process: the plugin's workers would keep this one alive.
  const script = `
    import { existsSync, mkdirSync, writeFileSync } from "node:fs";
    const { default: hooks } = await import(${JSON.stringify(plugin)});
    let begin;
    const events = [new Promise((r) => (begin = r)).then(() => ({ type: "session.created", data: { sessionID: "s1" }, created: 1 }))];
    const stream = { [Symbol.asyncIterator]: () => ({ next: () => (events.length ? events.shift().then((value) => ({ value, done: false })) : new Promise(() => {})) }) };
    hooks.setup({ event: { subscribe: () => stream }, location: { directory: ${JSON.stringify(w.root)} } });
    const wait = async (file) => { for (let i = 0; i < 100 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100)); return existsSync(file); };
    const at = ${JSON.stringify(w.opencode)};
    if (!(await wait(at + "/security:vault.md"))) { console.log("load: no sync"); process.exit(1); }
    mkdirSync(${JSON.stringify(join(w.lib, "cloud", "fresh"))});
    writeFileSync(${JSON.stringify(join(w.lib, "cloud", "fresh", "SKILL.md"))}, "---\\nname: fresh\\ndescription: x\\n---\\n");
    const now = Date.now; Date.now = () => now() + 120000;
    begin();
    if (!(await wait(at + "/cloud:fresh.md"))) { console.log("session: no sync"); process.exit(1); }
    console.log("ok"); process.exit(0);`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60000, env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib } });
  assert.equal(run.stdout.trim(), "ok", run.stdout + run.stderr);
});

test("a skill the manifest names and the library lost does not freeze the menus", () => {
  const w = world();
  w.write({ menu: ["opencode"], skills: { gone: {} } });
  const run = w.sk("sync");
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /gone/);
  // The menus still follow the library, by hand and from a hook.
  assert.ok(existsSync(join(w.opencode, "security:vault.md")));
  mkdirSync(join(w.lib, "cloud", "fresh"));
  writeFileSync(join(w.lib, "cloud", "fresh", "SKILL.md"), "---\nname: fresh\ndescription: x\n---\n");
  rmSync(join(w.lib, "security", "vault"), { recursive: true });
  w.sk("sync", "--hook");
  assert.ok(existsSync(join(w.opencode, "cloud:fresh.md")));
  assert.equal(existsSync(join(w.opencode, "security:vault.md")), false);
});
test("Claude: sync writes no command files, removes the ones earlier versions wrote, and keeps the user's and edited ones", () => {
  const w = world();
  const commands = w.commands;
  mkdirSync(join(commands, "security"), { recursive: true });
  writeFileSync(join(commands, "vault.md"), "user command");
  writeFileSync(join(commands, "security", "audit.md"), "My subcommand");
  // Written by earlier versions: flat, nested, and one in Claude's skills folder.
  const old = (path: string, text = "old") => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, signed(`---\nname: "x"\ndisable-model-invocation: true\nsk-library-id: "x"\n---\n\n${text}\n`));
  };
  old(join(commands, "deploy", "SKILL.md"));
  old(join(commands, "security", "vault", "SKILL.md"));
  old(join(w.home, ".claude", "skills", "top", "SKILL.md"));
  // Edited since: the user's now.
  old(join(commands, "pack", "mode", "SKILL.md"));
  writeFileSync(join(commands, "pack", "mode", "SKILL.md"), readFileSync(join(commands, "pack", "mode", "SKILL.md"), "utf8") + "A personal edit.\n");
  w.write({ menu: ["claude"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /did remove 3 Claude command files earlier versions of sync wrote; Claude lists the library from sk's MCP server/);
  assert.deepEqual(readdirSync(commands).sort(), ["pack", "security", "vault.md"]);
  assert.deepEqual(readdirSync(join(commands, "security")), ["audit.md"]);
  assert.match(readFileSync(join(commands, "pack", "mode", "SKILL.md"), "utf8"), /A personal edit/);
  assert.equal(existsSync(join(w.home, ".claude", "skills", "top")), false);
  // A second run has nothing to do.
  assert.doesNotMatch(w.sk("sync").stdout, /did remove/);

  // A pick from sk's server is the library skill behind it.
  const event = { hook_event_name: "UserPromptExpansion", command_name: "mcp__sk__pack:mode", expansion_type: "mcp_prompt", session_id: "mcp-test", cwd: w.root };
  const hooked = spawnSync(process.execPath, [SK, "hook", "claude"], { input: JSON.stringify(event), encoding: "utf8", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib } });
  assert.equal(hooked.status, 0);
  const usage = readFileSync(join(w.home, ".local/state/sk/usage.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(usage.some((r) => r.path === "eng/pack/skills/mode" && r.trigger === "user" && r.via === "slash"));
});


test("an upgrade keeps Claude's old command files until sk's server is registered, and a hook never removes them first", () => {
  const w = world();
  mkdirSync(join(w.commands, "security", "vault"), { recursive: true });
  writeFileSync(join(w.commands, "security", "vault", "SKILL.md"), signed('---\nname: "vault"\nsk-library-id: "vault"\n---\n\nold\n'));
  w.write({ menu: ["claude"] });
  // The SessionStart hook: no server yet, so the old menu stays.
  assert.equal(w.sk("sync", "--hook").status, 0);
  assert.ok(existsSync(join(w.commands, "security", "vault", "SKILL.md")));
  // Without the claude command a hand-run sync prints it, and still keeps them.
  const printed = spawnSync(process.execPath, [SK, "sync"], { cwd: w.root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib, SK_CLAUDE_BIN: join(w.root, "no-claude") } });
  assert.match(printed.stdout, /claude mcp add-json -s user sk/);
  assert.ok(existsSync(join(w.commands, "security", "vault", "SKILL.md")));
  // With it, the server goes in and the old files go out.
  const run = w.sk("sync");
  assert.match(run.stdout, /did add sk's MCP server/);
  assert.match(run.stdout, /did remove 1 Claude command files/);
  assert.equal(existsSync(join(w.commands, "security")), false);
  assert.equal(JSON.parse(readFileSync(join(w.home, ".claude.json"), "utf8")).mcpServers.sk.args.at(-1), "mcp");
  // Taken out of "menu": the server goes with it.
  w.write({});
  assert.match(w.sk("sync").stdout, /did take sk's MCP server out of/);
  assert.equal(JSON.parse(readFileSync(join(w.home, ".claude.json"), "utf8")).mcpServers.sk, undefined);
});

test("a source that fails to open leaves every menu as it was", () => {
  const w = world();
  // A team source with a skill $SKILLS_HOME does not hold.
  const team = join(w.root, "team");
  mkdirSync(join(team, "ops", "runbook"), { recursive: true });
  writeFileSync(join(team, "ops", "runbook", "SKILL.md"), "---\nname: runbook\ndescription: x\n---\n");
  w.write({ menu: ["cursor", "opencode"], sources: [{ name: "team", dir: team }] });
  assert.equal(w.sk("sync").status, 0);
  assert.ok(existsSync(join(w.opencode, "ops:runbook.md")));
  const before = [readdirSync(w.cursor).sort(), readdirSync(w.opencode).sort()];
  // A second source that refuses (not a git checkout): sync stops before its sources open.
  mkdirSync(join(w.root, "broken"));
  writeFileSync(join(w.root, "broken", "README"), "not a checkout");
  w.write({ menu: ["cursor", "opencode"], sources: [{ name: "team", dir: team }, { name: "broken", repo: "https://example.invalid/x.git", path: join(w.root, "broken") }] });
  assert.match(w.sk("sync").stderr, /is not a git checkout/);
  w.sk("sync", "--hook");
  assert.deepEqual([readdirSync(w.cursor).sort(), readdirSync(w.opencode).sort()], before);
});
test("sk's server leaves out a skill Claude has installed and lists one menu name once", () => {
  const w = world();
  mkdirSync(join(w.home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(w.lib, "security", "vault"), join(w.home, ".claude", "skills", "vault"));
  mkdirSync(join(w.lib, "notes", "my skill"));
  writeFileSync(join(w.lib, "notes", "my skill", "SKILL.md"), "---\nname: my skill\ndescription: x\n---\n");
  mkdirSync(join(w.lib, "notes", "my-skill"));
  writeFileSync(join(w.lib, "notes", "my-skill", "SKILL.md"), "---\nname: my-skill\ndescription: x\n---\n");
  const rpc = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "prompts/list" });
  const run = spawnSync(process.execPath, [SK, "mcp"], { cwd: w.root, encoding: "utf8", input: rpc + "\n", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib } });
  const names = JSON.parse(run.stdout.trim().split("\n")[0]).result.prompts.map((p: { name: string }) => p.name);
  assert.equal(names.includes("security:vault"), false);
  assert.equal(names.filter((n: string) => n === "notes:my-skill").length, 1);
});

test("sk's OpenCode plugin carries the manifest and library it was installed with", () => {
  const w = world();
  w.write({ menu: ["opencode"] });
  mkdirSync(join(w.home, ".config", "opencode"), { recursive: true });
  assert.equal(w.sk("init", "--hooks").status, 0);
  const plugin = readFileSync(join(w.home, ".config", "opencode", "plugins", "sk-telemetry.js"), "utf8");
  assert.match(plugin, new RegExp(`const env = \\{[^\\n]*"SKILLS_HOME":${JSON.stringify(w.lib).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.match(plugin, /child\.on\("error", \(\) => \{\}\)/);
});

test("Claude: a failed update keeps the old command files, and the printed command can repair it", () => {
  const w = world();
  mkdirSync(join(w.commands, "security", "vault"), { recursive: true });
  writeFileSync(join(w.commands, "security", "vault", "SKILL.md"), signed('---\nname: "vault"\nsk-library-id: "vault"\n---\n\nold\n'));
  writeFileSync(join(w.home, ".claude.json"), JSON.stringify({ mcpServers: { sk: { command: "sk", args: ["mcp"] } } }));
  // A claude whose remove works and whose add-json fails.
  const broken = join(w.root, "half-claude");
  writeFileSync(broken, `#!${process.execPath}\nconst fs=require("node:fs");const f=process.env.HOME+"/.claude.json";const a=process.argv.slice(2);if(a[1]==="remove"){const c=JSON.parse(fs.readFileSync(f,"utf8"));delete c.mcpServers.sk;fs.writeFileSync(f,JSON.stringify(c));process.exit(0);}process.exit(1);\n`, { mode: 0o755 });
  w.write({ menu: ["claude"] });
  const run = spawnSync(process.execPath, [SK, "sync"], { cwd: w.root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib, SK_CLAUDE_BIN: broken } });
  assert.ok(existsSync(join(w.commands, "security", "vault", "SKILL.md")), run.stdout);
  assert.doesNotMatch(run.stdout, /did remove/);
  // The entry is gone, so the command to run is the add alone.
  assert.match(run.stdout, /has sk's MCP server: claude mcp add-json -s user sk/);
  assert.doesNotMatch(run.stdout, /claude mcp remove sk/);
  // A hook with the menu off leaves the files; a hand-run sync takes them.
  w.write({});
  w.sk("sync", "--hook");
  assert.ok(existsSync(join(w.commands, "security", "vault", "SKILL.md")));
  w.sk("sync");
  assert.equal(existsSync(join(w.commands, "security")), false);
});

test("sk's server: a name is the first skill's, installed or not, and a pick of a hidden prompt still loads", () => {
  const w = world();
  // Two sources hold security/vault; the first is linked into Claude's skills folder.
  const team = join(w.root, "team");
  mkdirSync(join(team, "security", "vault"), { recursive: true });
  writeFileSync(join(team, "security", "vault", "SKILL.md"), "---\nname: vault\ndescription: team copy\n---\n");
  writeFileSync(join(w.home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, sources: [{ name: "team", dir: team }, { name: "lib", dir: w.lib }] }));
  mkdirSync(join(w.home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(team, "security", "vault"), join(w.home, ".claude", "skills", "vault"));
  const rpc = (id: number, method: string, params?: unknown) => JSON.stringify({ jsonrpc: "2.0", id, method, params });
  const run = spawnSync(process.execPath, [SK, "mcp"], { cwd: w.root, encoding: "utf8", input: `${rpc(1, "prompts/list")}\n${rpc(2, "prompts/get", { name: "security:vault" })}\n`, env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib } });
  const [list, got] = run.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(list.result.prompts.some((p: { name: string }) => p.name === "security:vault"), false);
  assert.match(got.result.messages[0].content.text, /link /);
});

test("loose skills share one Codex plugin, a lib group gets its own, and an agent this machine lacks gets nothing", () => {
  const w = world();
  for (const [dir, name] of [["loose-one", "loose-one"], ["loose-two", "loose-two"], ["lib/libskill", "libskill"]]) {
    mkdirSync(join(w.lib, dir), { recursive: true });
    writeFileSync(join(w.lib, dir, "SKILL.md"), `---\nname: ${name}\ndescription: A ${name}. Use when asked.\n---\n\nBody.\n`);
  }
  rmSync(join(w.home, ".cursor"), { recursive: true });
  w.write({ menu: true });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const plugins = readdirSync(w.codex).sort();
  assert.ok(plugins.includes("skills") && plugins.includes("sk-lib") && !plugins.includes("lib") && !plugins.includes("loose-one"), plugins.join(","));
  assert.deepEqual(readdirSync(join(w.codex, "skills", "local", "skills")).sort(), ["loose-one", "loose-two"]);
  assert.doesNotMatch(run.stdout, /left out of Codex's menu/);
  // No Cursor home, no Cursor menu: "menu": true is the agents this machine has.
  assert.equal(existsSync(join(w.home, ".cursor")), false);
  // config.toml did not exist, so there is no "file as it was" to keep, now or on a later sync.
  writeFileSync(join(w.lib, "loose-one", "extra.md"), "x\n");
  mkdirSync(join(w.lib, "fresh", "new"), { recursive: true });
  writeFileSync(join(w.lib, "fresh", "new", "SKILL.md"), "---\nname: new\ndescription: New. Use when asked.\n---\n\nBody.\n");
  assert.equal(w.sk("sync").status, 0);
  assert.match(readFileSync(join(w.home, ".codex", "config.toml"), "utf8"), /\[plugins\."fresh@sk"\]/);
  assert.equal(existsSync(join(w.home, ".codex", "config.toml.bak-sk-menu")), false);
});

test("sync says when Codex has plugins turned off", () => {
  const w = world();
  writeFileSync(join(w.home, ".codex", "config.toml"), '[features]\nplugins = false\n');
  w.write({ menu: true });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /plugins = false under \[features\], so Codex loads no plugin/);
  writeFileSync(join(w.home, ".codex", "config.toml"), '[features]\nplugins = true\n');
  assert.doesNotMatch(w.sk("sync").stdout, /plugins = false/);
});
