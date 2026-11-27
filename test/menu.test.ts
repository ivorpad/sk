// Run: npm test
// "menu": the whole library in Codex's and Cursor's own pickers, as entries the model is never shown.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.js");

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
  const w = {
    root,
    home,
    lib,
    codex: join(home, ".codex", "plugins", "cache", "sk", "lib", "local"),
    cursor: join(home, ".cursor", "skills", "sk-library"),
    write: (manifest: Record<string, unknown>) => writeFileSync(join(home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib } }),
  };
  return w;
}

const NAMES = ["deploy", "odd", "pack-mode", "plain", "vault"];

test("menu writes one entry per library skill where Codex and Cursor alone look, and each is one the model is not shown", () => {
  const w = world();
  w.write({ menu: true });
  const dry = w.sk("sync", "--dry-run");
  assert.match(dry.stdout, /would bring codex's library menu up to date: 6 written, 0 removed, 5 skills/);
  assert.match(dry.stdout, /would add \[plugins\."lib@sk"\] to .*config\.toml\n/);
  assert.equal(existsSync(join(w.home, ".codex")), false);
  assert.equal(existsSync(join(w.home, ".cursor")), false);

  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  // Codex: a plugin named lib, one skills root per first character, each entry real files with its policy.
  // Not a root plugin.json: Codex cuts a skill of that kind of plugin at 8,000 bytes.
  const plugin = JSON.parse(readFileSync(join(w.codex, ".codex-plugin", "plugin.json"), "utf8"));
  assert.deepEqual([plugin.name, plugin.skills], ["lib", ["./skills/d", "./skills/o", "./skills/p", "./skills/v"]]);
  assert.equal(existsSync(join(w.codex, "plugin.json")), false);
  assert.deepEqual(readdirSync(join(w.codex, "skills")).sort().flatMap((c) => readdirSync(join(w.codex, "skills", c)).map((n) => `${c}/${n}`)), ["d/deploy", "o/odd", "p/pack-mode", "p/plain", "v/vault"]);
  assert.equal(readFileSync(join(w.codex, "skills", "v", "vault", "agents", "openai.yaml"), "utf8"), "policy:\n  allow_implicit_invocation: false\n");
  const vault = readFileSync(join(w.codex, "skills", "v", "vault", "SKILL.md"), "utf8");
  assert.equal(vault, `---\nname: "vault"\ndescription: "Read secrets. Use when asked."\n---\n\nThis is "vault" from the sk skill library, loaded because the user called it. Its other files are in ${join(w.lib, "security", "vault")}: read relative paths from that folder.\n\n# Vault\n\nRun scripts/vault.sh.\n`);
  // The name is the one sk knows the skill by, whatever its frontmatter says, and a bundle skill keeps its prefix.
  assert.match(readFileSync(join(w.codex, "skills", "d", "deploy", "SKILL.md"), "utf8"), /^---\nname: "deploy"\ndescription: "Ship it\. Use when asked\."\n---\n/);
  assert.match(readFileSync(join(w.codex, "skills", "p", "pack-mode", "SKILL.md"), "utf8"), /^---\nname: "pack:mode"\ndescription: "A mode\. Use when asked\."\n---\n/);
  assert.match(readFileSync(join(w.codex, "skills", "p", "plain", "SKILL.md"), "utf8"), /^---\nname: "plain"\ndescription: "Library skill plain"\n---\n\nThis is "plain".*\n\n# No frontmatter here\n$/);
  assert.match(readFileSync(join(w.home, ".codex", "config.toml"), "utf8"), /\n\[plugins\."lib@sk"\]\nenabled = true\n$/);
  // Nothing in a folder another agent reads.
  assert.equal(existsSync(join(w.home, ".codex", "skills")), false);
  assert.equal(existsSync(join(w.home, ".agents")), false);
  assert.equal(existsSync(join(w.home, ".claude", "skills")), false);
  assert.match(readFileSync(join(w.home, ".claude", "commands", "vault", "SKILL.md"), "utf8"), /\ndisable-model-invocation: true\n/);

  // Cursor: its own folder, the entry's name is its folder's, and the model is not offered it.
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.startsWith(".")).sort(), NAMES);
  assert.match(readFileSync(join(w.cursor, "pack-mode", "SKILL.md"), "utf8"), /^---\nname: "pack-mode"\ndescription: "A mode\. Use when asked\."\ndisable-model-invocation: true\n---\n/);
  // The skill's own frontmatter is not copied: what it set itself, and a description no YAML reader takes, cannot undo the flag.
  const deploy = readFileSync(join(w.cursor, "deploy", "SKILL.md"), "utf8");
  assert.equal(deploy.match(/disable-model-invocation/g)?.length, 1);
  assert.match(deploy, /disable-model-invocation: true\n---\n/);
  assert.match(readFileSync(join(w.cursor, "odd", "SKILL.md"), "utf8"), /^---\nname: "odd"\ndescription: "Shows it\. Usage: odd \\"now\\"\."\ndisable-model-invocation: true\n---\n/);

  // A second run changes nothing.
  assert.match(w.sk("sync").stdout, /0 skills .*: 0 change\(s\)/);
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
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.startsWith(".")).sort(), ["deploy", "fresh", "odd", "pack-mode", "theirs", "vault"]);
  assert.match(readFileSync(join(w.cursor, "vault", "SKILL.md"), "utf8"), /description: "New words\."\n[\s\S]*# Vault 2/);
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "mine")), true);

  // As an agent's SessionStart hook it does the same and says nothing.
  writeFileSync(join(w.lib, "cloud", "fresh", "SKILL.md"), "---\nname: fresh\ndescription: y\n---\n");
  const hook = w.sk("sync", "--hook");
  assert.deepEqual([hook.status, hook.stdout, hook.stderr], [0, "", ""]);
  assert.match(readFileSync(join(w.cursor, "fresh", "SKILL.md"), "utf8"), /description: "y"\n/);

  // A file someone put inside one of sync's entries outlives the entry.
  writeFileSync(join(w.cursor, "fresh", "NOTES.txt"), "mine");
  rmSync(join(w.lib, "cloud", "fresh"), { recursive: true });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(join(w.cursor, "fresh")), ["NOTES.txt"]);

  // Taken out of the manifest: a hook leaves the menu alone, a run by hand removes what sync wrote and nothing else.
  w.write({});
  writeFileSync(join(w.cursor, "MY-NOTES.txt"), "mine");
  assert.deepEqual([w.sk("sync", "--hook").stdout, existsSync(join(w.cursor, "vault", "SKILL.md"))], ["", true]);
  const gone = w.sk("sync");
  assert.match(gone.stdout, /did remove cursor's library menu at .*\n.*sk-library still holds files sync did not write; they are left there/);
  assert.deepEqual(readdirSync(w.cursor).sort(), ["MY-NOTES.txt", "fresh", "theirs"]);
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
  mkdirSync(join(w.lib, "b", "foo"), { recursive: true });
  writeFileSync(join(w.lib, "b", "foo", "SKILL.md"), "---\nname: foo\ndescription: lower\n---\n");
  mkdirSync(join(w.lib, "b", "ctl"), { recursive: true });
  writeFileSync(join(w.lib, "b", "ctl", "SKILL.md"), '---\nname: ctl\ndescription: "a\x7fb\u0085c\u2028d # e: f"\n---\n');
  w.write({ menu: ["cursor"] });
  const run = w.sk("sync");
  assert.match(run.stdout, /foo and Foo would share the menu entry foo; foo is left out of cursor's menu/);
  assert.match(readFileSync(join(w.cursor, "Foo", "SKILL.md"), "utf8"), /description: "upper"/);
  // It settles: the second run writes nothing.
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
  const line = readFileSync(join(w.cursor, "ctl", "SKILL.md"), "utf8").split("\n")[2];
  assert.equal(line, 'description: "a\\u007fb\\u0085c\\u2028d # e: f"');
});

test("Codex: the config line is added once, kept when the user switches the plugin off, and taken back with the menu", () => {
  const w = world();
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  const config = join(w.home, ".codex", "config.toml");
  writeFileSync(config, 'model = "x"\n\n[features]\nplugins = true', { mode: 0o600 });
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(`${config}.bak-sk-menu`, "utf8"), 'model = "x"\n\n[features]\nplugins = true');
  // The config holds keys and tokens: the copy and the rewritten file keep its mode.
  if (process.platform !== "win32") assert.deepEqual([statSync(config).mode & 0o777, statSync(`${config}.bak-sk-menu`).mode & 0o777], [0o600, 0o600]);
  const text = readFileSync(config, "utf8");
  assert.match(text, /^model = "x"\n\n\[features\]\nplugins = true\n\n# The sk skill library.*\n\[plugins\."lib@sk"\]\nenabled = true\n$/);
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8"), text);

  // Switched off by the user: sync says so and leaves the file alone.
  writeFileSync(config, text.replace("enabled = true", "enabled = false"));
  assert.match(w.sk("sync").stdout, /\[plugins\."lib@sk"\] is switched off in .*config\.toml, so codex does not list the library/);
  assert.match(readFileSync(config, "utf8"), /enabled = false/);

  // A skill that leaves takes its entry, and the root that is empty after it, out of the plugin.
  writeFileSync(config, text);
  rmSync(join(w.lib, "cloud", "deploy"), { recursive: true });
  assert.match(w.sk("sync").stdout, /did bring codex's library menu up to date: 1 written, 1 removed, 4 skills/);
  assert.deepEqual(readdirSync(join(w.codex, "skills")).sort(), ["o", "p", "v"]);
  assert.deepEqual(JSON.parse(readFileSync(join(w.codex, ".codex-plugin", "plugin.json"), "utf8")).skills, ["./skills/o", "./skills/p", "./skills/v"]);

  w.write({});
  assert.match(w.sk("sync").stdout, /did take \[plugins\."lib@sk"\] out of .*config\.toml/);
  assert.equal(readFileSync(config, "utf8"), 'model = "x"\n\n[features]\nplugins = true\n');
  assert.equal(existsSync(join(w.home, ".codex", "plugins", "cache", "sk")), false);
  assert.equal(existsSync(join(w.home, ".codex", "plugins", "cache")), true);

  // The plugin named in another spelling TOML allows, or switched off that way: never a second definition.
  for (const own of ["[plugins.'lib@sk']\nenabled = false\n", '[plugins]\n"lib@sk" = { enabled = false }\n', 'plugins."lib@sk".enabled = false\n', '["plugins"."lib@sk"]\nenabled = false\n', 'plugins = { "lib@sk" = { enabled = false } }\n']) {
    writeFileSync(config, own);
    w.write({ menu: ["codex"] });
    assert.match(w.sk("sync").stdout, /config\.toml names lib@sk in its own way, so sync adds nothing there|is switched off in/);
    assert.equal(readFileSync(config, "utf8"), own);
  }
  writeFileSync(config, '[ plugins."lib@sk" ]\nenabled = false\n');
  assert.match(w.sk("sync").stdout, /is switched off in/);
  assert.equal(readFileSync(config, "utf8"), '[ plugins."lib@sk" ]\nenabled = false\n');

  // A config that is a link to a file kept elsewhere stays a link, and the file it leads to gets the table.
  if (process.platform !== "win32") {
    const kept = join(w.root, "dotfiles-config.toml");
    writeFileSync(kept, 'model = "y"\n', { mode: 0o600 });
    rmSync(config);
    rmSync(`${config}.bak-sk-menu`);
    symlinkSync(kept, config);
    assert.equal(w.sk("sync").status, 0);
    assert.equal(lstatSync(config).isSymbolicLink(), true);
    assert.match(readFileSync(kept, "utf8"), /^model = "y"\n\n# The sk skill library.*\n\[plugins\."lib@sk"\]\nenabled = true\n$/);
    assert.equal(statSync(kept).mode & 0o777, 0o600);
    rmSync(config);
  }
  // Any mention counts, a comment or a line with a # inside a string included: better no table than two.
  for (const own of ['# [plugins."lib@sk"]\n', 'plugins = { "a#b" = { enabled = true }, "lib@sk" = { enabled = false } }\n']) {
    writeFileSync(config, own);
    assert.match(w.sk("sync").stdout, /names lib@sk in its own way, so sync adds nothing there/);
    assert.equal(readFileSync(config, "utf8"), own);
  }
  // Changed since sync wrote it (the comment gone, a key added): taken out only when it is still sync's own two lines.
  writeFileSync(config, 'a = 1\n\n[plugins."lib@sk"]\nenabled = true\n\n[other]\nb = 2\n');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  w.write({});
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8"), "a = 1\n\n[other]\nb = 2\n");
  writeFileSync(config, '[plugins."lib@sk"]\nenabled = true\nextra = 1\n');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  w.write({});
  assert.match(w.sk("sync").stdout, /\[plugins\."lib@sk"\] in .*config\.toml is not as sync wrote it, so it is left there; remove it by hand/);
  assert.equal(readFileSync(config, "utf8"), '[plugins."lib@sk"]\nenabled = true\nextra = 1\n');
});

test("what menu asks for is checked before anything is written, and a folder sync did not make is left alone", () => {
  const w = world();
  for (const [bad, said] of ([[["emacs"], /"menu" names emacs; sync writes a menu for codex and cursor and claude/], [["opencode"], /"menu" names opencode, which lists the library from the lib MCP server/], ["codex", /"menu" is true, false, or a list of agents/], [{ codex: true }, /"menu" is true, false, or a list/]] as const)) {
    w.write({ menu: bad });
    const run = w.sk("sync");
    assert.equal(run.status, 2);
    assert.match(run.stderr, said);
    assert.equal(existsSync(join(w.home, ".cursor")), false);
  }
  // "agents" narrows what true means.
  w.write({ menu: true, agents: ["claude", "cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(w.codex), false);
  assert.equal(existsSync(join(w.cursor, "vault", "SKILL.md")), true);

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
  writeFileSync(join(w.lib, "eng", "pack", "skills", "x", "SKILL.md"), '---\nname: "a:b"\ndescription: x\n---\n');
  mkdirSync(join(w.lib, "cloud", "a-b"), { recursive: true });
  writeFileSync(join(w.lib, "cloud", "a-b", "SKILL.md"), "---\nname: a-b\ndescription: x\n---\n");
  w.write({ menu: ["cursor"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0);
  assert.match(run.stdout, /a:b and a-b would share the menu entry a-b; a:b is left out of cursor's menu/);
  assert.match(readFileSync(join(w.cursor, "a-b", "SKILL.md"), "utf8"), /This is "a-b" from/);
});

test("a description the skill wrote as a quoted YAML string is read as the text it stands for, so a menu does not show its escapes", () => {
  const w = world();
  mkdirSync(join(w.lib, "cloud", "quoted"), { recursive: true });
  writeFileSync(join(w.lib, "cloud", "quoted", "SKILL.md"), '---\nname: quoted\ndescription: "Use for \\"how\\", and it\'s C:\\\\x."\n---\n# Q\n');
  mkdirSync(join(w.lib, "cloud", "single"), { recursive: true });
  writeFileSync(join(w.lib, "cloud", "single", "SKILL.md"), "---\nname: single\ndescription: 'It''s \"fine\": yes'\n---\n# S\n");
  w.write({ menu: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(join(w.cursor, "quoted", "SKILL.md"), "utf8").split("\n")[2], 'description: "Use for \\"how\\", and it\'s C:\\\\x."');
  assert.equal(readFileSync(join(w.cursor, "single", "SKILL.md"), "utf8").split("\n")[2], 'description: "It\'s \\"fine\\": yes"');
  // In a | or > block the quotes and backslashes are the text; other YAML escapes are read, an unknown one is kept; half a surrogate pair is replaced.
  const cases = [["block", 'description: |\n  "a \\"b\\" c"', '"\\"a \\\\\\"b\\\\\\" c\\""'], ["mixed", 'description: "a\\x41\\tb\\qc"', '"aA\\tb\\\\qc"'], ["lone", 'description: "a\\ud83d b"', '"a\ufffd b"'], ["nextline", 'description:\n  "a \\"b\\" c"', '"a \\"b\\" c"']];
  for (const [name, line] of cases) {
    mkdirSync(join(w.lib, "cloud", name), { recursive: true });
    writeFileSync(join(w.lib, "cloud", name, "SKILL.md"), `---\nname: ${name}\n${line}\n---\n# X\n`);
  }
  assert.equal(w.sk("sync").status, 0);
  for (const [name, , want] of cases) assert.equal(readFileSync(join(w.cursor, name, "SKILL.md"), "utf8").split("\n")[2], `description: ${want}`, name);
  // The same text in sk's own search output.
  assert.match(w.sk("find", "quoted", "--runner", "none").stdout + "", /Use for "how", and it's C:\\x\./);
});

test("Claude short commands keep foreign files and edited commands, including on removal", () => {
  const w = world();
  const commands = join(w.home, ".claude", "commands");
  mkdirSync(commands, { recursive: true });
  writeFileSync(join(commands, "vault.md"), "user command");
  symlinkSync(join(w.root, "missing"), join(commands, "odd.md"));
  mkdirSync(join(commands, "plain"));
  writeFileSync(join(commands, "plain", "custom.md"), "My subcommand");
  for (const name of ["skill", "debug"]) {
    mkdirSync(join(w.lib, "notes", name));
    writeFileSync(join(w.lib, "notes", name, "SKILL.md"), "# " + name);
  }
  w.write({ menu: ["claude"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(join(commands, "vault.md"), "utf8"), "user command");
  assert.equal(lstatSync(join(commands, "odd.md")).isSymbolicLink(), true);
  for (const name of ["skill", "debug"]) {
    assert.equal(existsSync(join(commands, name + ".md")), false);
    assert.equal(existsSync(join(commands, "sk-" + name, "SKILL.md")), true);
  }
  const event = {
    hook_event_name: "UserPromptExpansion", command_name: "pack-mode",
    command_source: "userSettings", expansion_type: "slash_command",
    session_id: "alias-test", cwd: w.root,
  };
  const hooked = spawnSync(process.execPath, [SK, "hook", "claude"], {
    input: JSON.stringify(event), encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib },
  });
  assert.equal(hooked.status, 0);
  const usage = readFileSync(join(w.home, ".local/state/sk/usage.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(usage.some((r) => r.path === "eng/pack/skills/mode" && r.trigger === "user" && r.via === "slash"));
  const fallback = join(w.home, ".claude", "skills", "plain", "SKILL.md");
  assert.ok(existsSync(fallback));
  assert.ok(!existsSync(join(commands, "plain", "SKILL.md")));
  const own = join(commands, "deploy", "SKILL.md");
  const legacy = join(commands, "deploy.md");
  writeFileSync(legacy, readFileSync(own));
  rmSync(own);
  assert.equal(w.sk("sync").status, 0);
  assert.ok(!existsSync(legacy));
  assert.ok(existsSync(own));
  const edited = readFileSync(own, "utf8") + "A personal edit.\n";
  writeFileSync(own, edited);
  w.write({});
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(own, "utf8"), edited);
  assert.equal(readFileSync(join(commands, "vault.md"), "utf8"), "user command");
  assert.equal(existsSync(fallback), false);
  assert.equal(readFileSync(join(commands, "plain", "custom.md"), "utf8"), "My subcommand");
});
