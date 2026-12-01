// Run: npm test
// The whole library through one link, and sk's own skill as a generated entry.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.js");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-expose-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const add = (base, path) => {
    mkdirSync(join(base, path), { recursive: true });
    writeFileSync(join(base, path, "SKILL.md"), `---\nname: ${path.split("/").pop()}\ndescription: A skill. Use when asked.\n---\n`);
  };
  add(lib, "security/vault");
  add(join(root, "extra"), "notes/journal");
  mkdirSync(join(home, ".config", "sk"), { recursive: true });
  const w = {
    root,
    home,
    lib,
    data: join(home, ".local", "share", "sk"),
    write: (manifest) => writeFileSync(join(home, ".config", "sk", "manifest.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, ...w.env } }),
    env: {},
  };
  return w;
}

test("exposeLibrary keeps one library path and points the agent's path at it, and installs no skill for it", () => {
  const w = world();
  const path = join(w.root, "system", "codex", "skills", "library");
  w.write({ exposeLibrary: { codex: path } });
  assert.match(w.sk("sync", "--dry-run").stdout, /would point .*share\/sk\/library at .*\/library\n.*would point .*system\/codex\/skills\/library at/);
  assert.equal(existsSync(join(w.data, "library")), false);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(readlinkSync(join(w.data, "library")), w.lib);
  assert.equal(readlinkSync(path), join(w.data, "library"));
  assert.equal(existsSync(join(path, "security", "vault", "SKILL.md")), true);
  assert.equal(existsSync(join(w.home, ".codex", "skills")), false);
  assert.match(w.sk("sync").stdout, /0 skills .*: 0 change\(s\)/);

  // Two sources: the library path is a folder with one link each, and the agent's link does not move.
  w.write({ exposeLibrary: { codex: path }, sources: [{ name: "team", dir: w.lib }, { name: "mine", dir: join(w.root, "extra") }] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readlinkSync(join(w.data, "library", "team")), w.lib);
  assert.equal(existsSync(join(path, "mine", "notes", "journal", "SKILL.md")), true);
  // One source again: back to a single link, and the second source's link is gone with it.
  w.write({ exposeLibrary: { codex: path }, sources: [{ name: "mine", dir: join(w.root, "extra") }] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readlinkSync(join(w.data, "library")), join(w.root, "extra"));

  // What it asks for is checked before anything is written.
  for (const [bad, said] of [[{ emacs: path }, /"exposeLibrary" names emacs/], [{ codex: "rel/library" }, /must be an absolute path/], [{ codex: 5 }, /must be an absolute path/], [true, /is false, or an object/]]) {
    w.write({ exposeLibrary: bad });
    const run = w.sk("sync");
    assert.equal(run.status, 2);
    assert.match(run.stderr, said);
  }
  w.write({ exposeLibrary: { codex: path }, sources: [{ name: "a/b", dir: w.lib }, { name: "mine", dir: join(w.root, "extra") }] });
  assert.match(w.sk("sync").stderr, /source name "a\/b" must be/);
});

test("the library path is never made over files sync did not put there, and a link someone else made is named when it is replaced", () => {
  const w = world();
  const path = join(w.root, "system", "library");
  mkdirSync(join(w.data, "library"), { recursive: true });
  writeFileSync(join(w.data, "library", "mine.txt"), "keep me\n");
  w.write({ exposeLibrary: { codex: path } });
  for (const args of [["sync", "--dry-run"], ["sync"]]) assert.match(w.sk(...args).stderr, /share\/sk\/library holds files sync did not put there/);
  assert.equal(readFileSync(join(w.data, "library", "mine.txt"), "utf8"), "keep me\n");
  rmSync(join(w.data, "library"), { recursive: true });
  mkdirSync(dirname(path), { recursive: true });
  symlinkSync(join(w.root, "extra"), path);
  assert.match(w.sk("sync").stdout, /did point .*system\/library at .*share\/sk\/library \(it led to .*\/extra\)/);
  // A path inside the agent's own folder is the link that was asked for, not a leak to report.
  const own = join(w.home, ".codex", "skills", "library");
  w.write({ exposeLibrary: { codex: own } });
  assert.equal(w.sk("sync").status, 0);
  const again = w.sk("sync");
  assert.doesNotMatch(again.stdout, /hands that agent the whole library/);
  assert.match(again.stdout, /0 change\(s\)/);
});

test("exposeLibrary says the one command to run when the path needs admin rights, and leaves a real folder alone", () => {
  const w = world();
  const locked = join(w.root, "locked");
  mkdirSync(locked);
  chmodSync(locked, 0o555);
  w.write({ exposeLibrary: { codex: join(locked, "skills", "library") } });
  const dry = w.sk("sync", "--dry-run");
  const run = w.sk("sync");
  chmodSync(locked, 0o755);
  // A dry run says the same as the real one, and counts the same changes.
  if (process.getuid?.() !== 0) assert.equal(dry.stdout.split("\n").filter((l) => /codex needs/.test(l)).join(), run.stdout.split("\n").filter((l) => /codex needs/.test(l)).join());
  if (process.getuid?.() !== 0) assert.match(run.stdout, /codex needs .*locked\/skills\/library to lead to .*admin rights\. Once: sudo mkdir -p ".*locked\/skills" && sudo ln -sfn/);
  assert.equal(run.status, 0);
  mkdirSync(join(w.root, "taken"));
  w.write({ exposeLibrary: { codex: join(w.root, "taken") } });
  assert.match(w.sk("sync").stdout, /taken is a real folder/);
});

test("sk skill write makes a generated entry that runs the installed sk, and sync keeps it current", () => {
  const w = world();
  const dir = join(w.lib, "agents", "sk");
  assert.match(w.sk("skill", "write", dir).stdout, /Wrote sk's skill/);
  assert.match(readFileSync(join(dir, "SKILL.md"), "utf8"), /^---\nname: sk\n[\s\S]*?---\n<!-- Generated by `sk skill write`/);
  assert.match(w.sk("skill", "write", dir).stdout, /already current/);

  // The launcher hands its arguments to the sk it finds, and its exit code back.
  const fake = join(w.root, "fake-sk.mjs");
  writeFileSync(fake, 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(7);\n');
  const run = spawnSync(process.execPath, [join(dir, "scripts", "sk.mjs"), "link", "pack:mode", "--x"], { encoding: "utf8", env: { PATH: "/nowhere", SK_BIN: fake } });
  assert.deepEqual([run.status, run.stdout.trim()], [7, '["link","pack:mode","--x"]']);
  const guide = spawnSync(process.execPath, [join(dir, "scripts", "sk.mjs"), "skill", "show"], {
    encoding: "utf8", env: { HOME: w.home, PATH: "/nowhere", SK_BIN: SK },
  });
  assert.equal(guide.status, 0, guide.stderr);
  assert.equal(guide.stdout, readFileSync(new URL("../skills/sk/references/guide.md", import.meta.url), "utf8"));

  // An entry another sk generated, untouched since: sync writes it again.
  const mark = (files) => createHash("sha256").update(Object.keys(files).sort().map((k) => `${k}\0${files[k]}\0`).join("")).digest("hex").slice(0, 16);
  const old = { "SKILL.md": "---\nname: sk\ndescription: Old. Use when asked.\n---\nold\n", "scripts/sk.mjs": "// old launcher\n" };
  for (const [name, text] of Object.entries(old)) writeFileSync(join(dir, name), text);
  writeFileSync(join(dir, ".sk-generated.json"), JSON.stringify({ by: "sk 0.0.1", digest: mark(old) }));
  w.write({});
  assert.match(w.sk("sync").stdout, /did write .*agents\/sk again/);
  assert.match(w.sk("skill", "write", dir).stdout, /already current/);

  // One edited by hand is reported, by sync and by write, and stays as it is.
  writeFileSync(join(dir, "SKILL.md"), `${readFileSync(join(dir, "SKILL.md"), "utf8")}\nmy note\n`);
  assert.match(w.sk("sync").stdout, /agents\/sk was edited after sk generated it/);
  assert.equal(w.sk("skill", "write", dir).status, 1);
  assert.match(readFileSync(join(dir, "SKILL.md"), "utf8"), /my note/);
  assert.equal(w.sk("skill", "write", dir, "--force").status, 0);

  // A mark that is not an object, and a folder that holds only a script, are someone else's too.
  writeFileSync(join(dir, ".sk-generated.json"), "null");
  assert.equal(w.sk("skill", "write", dir).status, 1);
  assert.equal(w.sk("sync").status, 0);
  mkdirSync(join(w.root, "loose", "scripts"), { recursive: true });
  writeFileSync(join(w.root, "loose", "scripts", "sk.mjs"), "// mine\n");
  assert.match(w.sk("skill", "write", join(w.root, "loose")).stderr, /holds a skill sk did not generate/);
  assert.match(w.sk("skill", "write", fake).stderr, /is a file/);
  // No sk to run: one line and exit 127, also when SK_BIN names a file that is not there.
  const none = spawnSync(process.execPath, [join(w.lib, "agents", "sk", "scripts", "sk.mjs"), "x"], { encoding: "utf8", env: { PATH: "/nowhere", SK_BIN: join(w.root, "gone") } });
  assert.deepEqual([none.status, /sk is not installed/.test(none.stderr)], [127, true]);
  // A skill sk did not generate is never replaced without --force.
  const other = join(w.lib, "security", "vault");
  assert.match(w.sk("skill", "write", other).stderr, /holds a skill sk did not generate/);
});
