// Run: npm test
// Where a link cannot be made (EPERM: Windows without Developer Mode) a menu
// entry holds copies of the skill's files. Sync records each copy and each
// link it makes in the menu's mark, and changes or removes only what is still
// as it left it: an edited copy, a file that was there first and a link
// someone added all stay.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SK = join(here, "..", "dist", "sk.js");
const NO_LINKS = join(here, "fixtures", "no-symlinks.mjs");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-copies-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(lib, path)), { recursive: true });
    writeFileSync(join(lib, path), text);
  };
  put("security/vault/SKILL.md", "---\nname: vault\ndescription: Read secrets.\n---\n\nRun scripts/vault.sh.\n");
  put("security/vault/scripts/vault.sh", "echo hi\n");
  put("security/vault/references/api.md", "# API\n");
  put("notes/plain/SKILL.md", "---\nname: plain\ndescription: x\n---\n");
  mkdirSync(join(home, ".sk"), { recursive: true });
  for (const dir of [".codex", ".cursor", ".copilot", ".config/opencode"]) mkdirSync(join(home, dir), { recursive: true });
  const config = (menu: boolean) => writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, skills: {}, menu, agents: ["codex", "cursor", "copilot", "opencode"] }));
  config(true);
  const entries = {
    codex: join(home, ".codex", "plugins", "cache", "sk", "security", "local", "skills", "vault"),
    cursor: join(home, ".cursor", "skills", "sk-library", "security-vault"),
    copilot: join(home, ".copilot", "skills", "sk-library", "security-vault"),
    opencode: join(home, ".config", "opencode", "skills", "sk-library", process.platform === "win32" ? "security-vault" : "security:vault"),
  };
  const sync = (links = false) => {
    const run = spawnSync(process.execPath, [...(links ? [] : ["--import", NO_LINKS]), SK, "sync"], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_TELEMETRY: "local" } });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    return run.stdout;
  };
  return { root, lib, vault: join(lib, "security", "vault"), entries, sync, config };
}

const copy = (file: string) => {
  const kind = lstatSync(file);
  return kind.isFile() && !kind.isSymbolicLink();
};

test("copies made for want of links follow the skill: a dropped file and its folder go, and so does a retired skill", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync();
  for (const dir of Object.values(w.entries)) {
    assert.ok(copy(join(dir, "scripts", "vault.sh")), dir);
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo hi\n");
  }
  writeFileSync(join(w.vault, "scripts", "vault.sh"), "echo new\n");
  rmSync(join(w.vault, "references"), { recursive: true });
  assert.match(w.sync(), /written/);
  for (const dir of Object.values(w.entries)) {
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo new\n", dir);
    assert.equal(existsSync(join(dir, "references")), false, dir);
  }
  assert.doesNotMatch(w.sync(), /written/);
  // The skill retired, another still in the catalog: its entry goes whole.
  rmSync(w.vault, { recursive: true });
  w.sync();
  for (const dir of Object.values(w.entries)) assert.equal(existsSync(dir), false, dir);
});

test("a menu of copies switched off goes whole, so switching it back on builds it again", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync();
  w.config(false);
  w.sync();
  for (const dir of Object.values(w.entries)) assert.equal(existsSync(dirname(dir)), false, dir);
  w.config(true);
  assert.doesNotMatch(w.sync(), /did not put there/);
  for (const dir of Object.values(w.entries)) assert.ok(copy(join(dir, "scripts", "vault.sh")), dir);
});

test("an edited copy, a file that was there first and a link someone added stay", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync();
  const theirs = join(w.root, "theirs.md");
  writeFileSync(theirs, "mine\n");
  for (const dir of Object.values(w.entries)) {
    writeFileSync(join(dir, "scripts", "vault.sh"), "echo edited\n");
    symlinkSync(theirs, join(dir, "theirs.md"));
  }
  // A file the skill gains, already at its path with the same bytes: not sync's to take.
  writeFileSync(join(w.vault, "references", "same.md"), "same\n");
  for (const dir of Object.values(w.entries)) writeFileSync(join(dir, "references", "same.md"), "same\n");
  writeFileSync(join(w.vault, "scripts", "vault.sh"), "echo new\n");
  assert.match(w.sync(), /not put there by sync/);
  for (const dir of Object.values(w.entries)) {
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo edited\n", dir);
    assert.equal(readlinkSync(join(dir, "theirs.md")), theirs, dir);
  }
  rmSync(join(w.vault, "references", "same.md"));
  rmSync(join(w.vault, "scripts", "vault.sh"));
  w.sync();
  for (const dir of Object.values(w.entries)) {
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo edited\n", dir);
    assert.equal(readFileSync(join(dir, "references", "same.md"), "utf8"), "same\n", dir);
    assert.ok(lstatSync(join(dir, "theirs.md")).isSymbolicLink(), dir);
  }
  // The skill retired: its SKILL.md goes, their files and their folder stay.
  rmSync(w.vault, { recursive: true });
  w.sync();
  for (const dir of Object.values(w.entries)) {
    assert.equal(existsSync(join(dir, "SKILL.md")), false, dir);
    assert.equal(readFileSync(join(dir, "scripts", "vault.sh"), "utf8"), "echo edited\n", dir);
    assert.ok(lstatSync(join(dir, "theirs.md")).isSymbolicLink(), dir);
  }
});

test("links from a menu written before the record are taken in, and only the skill's own", (t) => {
  const w = world();
  t.after(() => rmSync(w.root, { recursive: true, force: true }));
  w.sync(true);
  const theirs = join(w.root, "theirs.md");
  writeFileSync(theirs, "mine\n");
  for (const dir of Object.values(w.entries)) {
    symlinkSync(theirs, join(dir, "theirs.md"));
    // The mark as 0.7.0 wrote it: no "placed".
    let root = dirname(dir);
    while (!existsSync(join(root, ".sk-menu.json"))) root = dirname(root);
    const mark = JSON.parse(readFileSync(join(root, ".sk-menu.json"), "utf8"));
    delete mark.placed;
    writeFileSync(join(root, ".sk-menu.json"), JSON.stringify(mark));
  }
  rmSync(join(w.vault, "references"), { recursive: true });
  w.sync(true);
  for (const dir of Object.values(w.entries)) {
    assert.equal(existsSync(join(dir, "references")), false, dir);
    assert.equal(readlinkSync(join(dir, "scripts", "vault.sh")), join(w.vault, "scripts", "vault.sh"), dir);
    assert.equal(readlinkSync(join(dir, "theirs.md")), theirs, dir);
  }
});
