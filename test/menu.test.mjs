// Run: npm test
// "menu": the whole library in Codex's and Cursor's own pickers, as entries the model is never shown.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.mjs");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-menu-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const add = (path, text) => {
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
    write: (manifest) => writeFileSync(join(home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args) => spawnSync(process.execPath, [SK, ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib } }),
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
  assert.equal(existsSync(join(w.home, ".claude")), false);

  // Cursor: its own folder, the entry's name is its folder's, and the model is not offered it.
  assert.deepEqual(readdirSync(w.cursor).filter((n) => !n.startsWith(".")).sort(), NAMES);
  assert.match(readFileSync(join(w.cursor, "pack-mode", "SKILL.md"), "utf8"), /^---\nname: "pack-mode"\ndescription: "A mode\. Use when asked\."\ndisable-model-invocation: true\n---\n/);
  // The skill's own frontmatter is not copied: what it set itself, and a description no YAML reader takes, cannot undo the flag.
  const deploy = readFileSync(join(w.cursor, "deploy", "SKILL.md"), "utf8");
  assert.equal(deploy.match(/disable-model-invocation/g).length, 1);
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

  // Taken out of the manifest, the menu goes, and with it only what sync wrote.
  w.write({});
  assert.match(w.sk("sync").stdout, /did remove cursor's library menu at /);
  assert.equal(existsSync(w.cursor), false);
  assert.equal(existsSync(join(w.home, ".cursor", "skills", "mine")), true);
});

test("Codex: the config line is added once, kept when the user switches the plugin off, and taken back with the menu", () => {
  const w = world();
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  const config = join(w.home, ".codex", "config.toml");
  writeFileSync(config, 'model = "x"\n\n[features]\nplugins = true');
  w.write({ menu: ["codex"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(`${config}.bak-sk-menu`, "utf8"), 'model = "x"\n\n[features]\nplugins = true');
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
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readFileSync(config, "utf8"), 'model = "x"\n\n[features]\nplugins = true\n');
  assert.equal(existsSync(w.codex), false);
});

test("what menu asks for is checked before anything is written, and a folder sync did not make is left alone", () => {
  const w = world();
  for (const [bad, said] of [[["emacs"], /"menu" names emacs; sync writes a menu for codex and cursor/], [["claude"], /"menu" names claude, which lists the library from the lib MCP server/], ["codex", /"menu" is true, false, or a list of agents/], [{ codex: true }, /"menu" is true, false, or a list/]]) {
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
