// Run: npm test
// A menu entry is the skill's folder to the agent: its SKILL.md under sync's
// frontmatter, and each of its other files linked in by itself.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-links-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(lib, path)), { recursive: true });
    writeFileSync(join(lib, path), text);
  };
  put("security/vault/SKILL.md", "---\nname: vault\ndescription: Read secrets.\n---\n\nRun scripts/vault.sh.\n");
  put("security/vault/scripts/vault.sh", "echo hi\n");
  put("security/vault/references/deep/api.md", "# API\n");
  put("security/vault/.git/HEAD", "ref\n");
  // A skill inside the skill, as an example: Codex lists any SKILL.md it finds below a skills root.
  put("security/vault/examples/inner/SKILL.md", "---\nname: inner\ndescription: x\n---\n");
  put("security/vault/examples/inner/run.sh", "echo inner\n");
  put("security/vault/examples/notes.md", "notes\n");
  put("security/vault/agents/openai.yaml", "policy:\n  allow_implicit_invocation: true\n");
  mkdirSync(join(home, ".sk"), { recursive: true });
  for (const dir of [".codex", ".cursor", ".copilot", ".config/opencode"]) mkdirSync(join(home, dir), { recursive: true });
  writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, skills: {}, menu: true, agents: ["codex", "cursor", "copilot", "opencode"] }));
  const entries = {
    codex: join(home, ".codex", "plugins", "cache", "sk", "security", "local", "skills", "vault"),
    cursor: join(home, ".cursor", "skills", "sk-library", "security-vault"),
    copilot: join(home, ".copilot", "skills", "sk-library", "security-vault"),
    opencode: join(home, ".config", "opencode", "skills", "sk-library", process.platform === "win32" ? "security-vault" : "security:vault"),
  };
  const sync = () => {
    const run = spawnSync(process.execPath, [SK, "sync"], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_TELEMETRY: "local" } });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    return run.stdout;
  };
  return { root, lib, entries, sync };
}

// Every path under an entry, a link marked with its target.
const tree = (dir: string, at = ""): string[] =>
  readdirSync(join(dir, at)).sort().flatMap((name) => {
    const path = at ? `${at}/${name}` : name;
    const kind = lstatSync(join(dir, path));
    return kind.isDirectory() ? tree(dir, path) : [kind.isSymbolicLink() ? `${path} -> ${readlinkSync(join(dir, path))}` : path];
  });

test("each entry links every file of the skill by itself, and leaves out a nested skill and dot-files", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync();
  const vault = join(w.lib, "security", "vault");
  const linked = ["examples/notes.md", "references/deep/api.md", "scripts/vault.sh"].map((p) => `${p} -> ${join(vault, p)}`);
  // Codex writes its own agents/openai.yaml, which keeps the model from calling the skill: the skill's own is not linked over it.
  assert.deepEqual(tree(w.entries.codex), ["SKILL.md", "agents/openai.yaml", ...linked]);
  assert.equal(readFileSync(join(w.entries.codex, "agents", "openai.yaml"), "utf8"), "policy:\n  allow_implicit_invocation: false\n");
  for (const agent of ["cursor", "copilot", "opencode"] as const) assert.deepEqual(tree(w.entries[agent]), ["SKILL.md", `agents/openai.yaml -> ${join(vault, "agents/openai.yaml")}`, ...linked], agent);
  for (const dir of Object.values(w.entries)) {
    // A relative path in the SKILL.md resolves from the entry, to the library's file.
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo hi\n");
    assert.doesNotMatch(readFileSync(join(dir, "SKILL.md"), "utf8"), /Its other files are in/);
    // Only the one SKILL.md: no folder is a link that would carry the nested one in.
    assert.equal(existsSync(join(dir, "examples", "inner")), false);
  }
  assert.doesNotMatch(w.sync(), /written/);
});

test("a file the skill drops loses its link and its emptied folder, a new one is linked in, and the menu's removal takes the links", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync();
  const vault = join(w.lib, "security", "vault");
  rmSync(join(vault, "references"), { recursive: true });
  writeFileSync(join(vault, "scripts", "new.sh"), "echo new\n");
  w.sync();
  for (const dir of Object.values(w.entries)) {
    assert.equal(existsSync(join(dir, "references")), false);
    assert.equal(readlinkSync(join(dir, "scripts", "new.sh")), join(vault, "scripts", "new.sh"));
  }
  rmSync(vault, { recursive: true });
  writeFileSync(join(w.lib, "keep.md"), "");
  mkdirSync(join(w.lib, "notes", "plain"), { recursive: true });
  writeFileSync(join(w.lib, "notes", "plain", "SKILL.md"), "# Plain\n");
  w.sync();
  for (const dir of Object.values(w.entries)) assert.equal(existsSync(dir), false, dir);
});
