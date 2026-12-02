// Run: npm test
// What counts as a skill in a library folder: loose, in a category, or inside a plugin bundle.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { skillsIn } from "../src/library.ts";

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts");

function library(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-library-")));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const skill = (name: string, description = `${name} skill. Use when asked.`) => `---\nname: ${JSON.stringify(name)}\ndescription: ${description}\n---\n\n# ${name}\n`;

test("a plugin bundle in a category is walked, and its skills go by their prefixed names", () => {
  const root = library({
    "vault/SKILL.md": skill("vault"),
    "git/commit/SKILL.md": skill("commit"),
    // A skill at any depth is one; a SKILL.md inside another skill's folder is not.
    "git/commit/examples/demo/SKILL.md": skill("demo"),
    "git/notes/deeper/hidden/SKILL.md": skill("hidden"),
    "engineering/pack/.claude-plugin/plugin.json": "{}",
    "engineering/pack/skills/mode/SKILL.md": skill("pack:mode"),
    "engineering/pack/skills/group/plain/SKILL.md": skill("plain"),
    "engineering/pack/skills/mode/references/inner/SKILL.md": skill("inner"),
    "engineering/other/.cursor-plugin/plugin.json": "{}",
    "engineering/other/skills/mode/SKILL.md": skill("other:mode"),
  });
  symlinkSync(join(root, "nowhere"), join(root, "git", "dangling"));
  const found = skillsIn(root);
  assert.deepEqual(
    found.map((s) => `${s.name} @ ${s.path}`).sort(),
    ["commit @ git/commit", "hidden @ git/notes/deeper/hidden", "other:mode @ engineering/other/skills/mode", "pack:mode @ engineering/pack/skills/mode", "plain @ engineering/pack/skills/group/plain", "vault @ vault"],
  );
  assert.equal(found.find((s) => s.name === "pack:mode")?.category, "engineering");
});

test("a command that takes a skill name finds a bundle skill by its prefixed name, and not by its folder name", () => {
  const root = library({
    "engineering/pack/.claude-plugin/plugin.json": "{}",
    "engineering/pack/skills/mode/SKILL.md": skill("pack:mode", "Sets the mode. Use when asked for the mode."),
  });
  // lint resolves a name the way use and link do, and needs no network.
  const sk = (...args: string[]) => spawnSync(process.execPath, [join(SCRIPTS, "..", "..", "..", "dist", "sk.js"), ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: join(root, "home"), SKILLS_HOME: root } });
  const run = sk("lint", "pack:mode", "--json");
  assert.equal(JSON.parse(run.stdout).results[0].dir, join(root, "engineering", "pack", "skills", "mode"));
  assert.equal(sk("lint", "mode").status, 2);
});

test("a Codex-only bundle is a bundle, and a skill at any depth is a skill, but nothing inside a skill is", () => {
  const lib = mkdtempSync(join(tmpdir(), "sk-buried-"));
  const skill = (dir: string, name: string) => {
    mkdirSync(join(lib, dir), { recursive: true });
    writeFileSync(join(lib, dir, "SKILL.md"), `---\nname: ${name}\ndescription: d\n---\n`);
  };
  mkdirSync(join(lib, "cpack", ".codex-plugin"), { recursive: true });
  writeFileSync(join(lib, "cpack", ".codex-plugin", "plugin.json"), '{"name":"cpack"}');
  skill("cpack/skills/cx", "cx");
  skill("deep/a/b/three", "three");
  skill("cat/real", "real");
  skill("cat/real/examples/inner", "inner");
  assert.deepEqual(skillsIn(lib).map((s) => [s.name, s.category, s.bundle ?? ""]).sort(), [["cx", "", "cpack"], ["real", "cat", ""], ["three", "deep", ""]]);
  rmSync(lib, { recursive: true });
});
