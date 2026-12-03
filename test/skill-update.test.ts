// sk update <link>: the properties a TLA+ model of the decision checked (no
// silent loss, nothing deleted, namespace kept, base recorded), on the real
// command, with a local git repository as upstream.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { decide } from "../src/skill-update.ts";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world(t: test.TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-update-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const up = join(root, "upstream"), lib = join(root, "library"), home = join(root, "home");
  const put = (file: string, body: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, body); };
  const git = (...args: string[]) => execFileSync("git", ["-C", up, ...args], { encoding: "utf8" });
  const commit = () => { git("add", "-A"); git("-c", "user.name=F", "-c", "user.email=f@example.invalid", "commit", "-qm", "c"); };
  const skill = (name: string, body: string, as = name) => `---\nname: ${as}\ndescription: ${name} skill\n---\n${body}`;
  mkdirSync(up);
  git("init", "-q", "--initial-branch=main");
  put(join(up, "skills/alpha/SKILL.md"), skill("alpha", "Run `beta` first.\nline two\n"));
  put(join(up, "skills/beta/SKILL.md"), skill("beta", "one\ntwo\nthree\nfour\nfive\n"));
  put(join(up, "skills/gamma/SKILL.md"), skill("gamma", "Then `alpha`.\n"));
  commit();
  // The library's copies: alpha namespaced by hand (grp:), with a note of the user's;
  // beta as upstream has it; delta only in the library.
  put(join(lib, "grp/alpha/SKILL.md"), skill("alpha", "Run `grp:beta` first.\nline two\n", '"grp:alpha"'));
  put(join(lib, "grp/alpha/notes.md"), "mine\n");
  put(join(lib, "grp/beta/SKILL.md"), skill("beta", "one\ntwo\nthree\nfour\nfive\n", '"grp:beta"'));
  put(join(lib, "grp/delta/SKILL.md"), skill("delta", "only here\n"));
  put(join(home, ".sk/config.json"), JSON.stringify({ version: 1, skills: {}, agents: [] }));
  const sk = (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_STATE: join(root, "state") } });
  const read = (path: string) => readFileSync(join(lib, path), "utf8");
  return { up, lib, home, git, put, commit, sk, read, state: () => JSON.parse(readFileSync(join(root, "state", "state.json"), "utf8")).bases ?? {} };
}

test("decide is the model's Decide for every combination of upstream, copy and base", () => {
  const values = [undefined, "1", "2", "3"];
  for (const u of values) for (const l of values) for (const b of values) {
    const want = u === undefined ? "extra" : l === undefined ? "new" : l === u ? "same" : b === undefined ? "ask" : u === b ? "keep" : l === b ? "take" : "merge";
    assert.equal(decide(u, l, b), want, JSON.stringify({ u, l, b }));
  }
});

test("update finds the copies, adds a new skill in their namespace, and writes nothing over a copy it cannot place", t => {
  const w = world(t);
  const dry = w.sk("update", w.up, "--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /against .*library\/grp:/);
  assert.match(dry.stdout, /new upstream \(1\): gamma/);
  assert.match(dry.stdout, /the same \(2\): alpha, beta/);
  assert.match(dry.stdout, /only in the library, left as it is \(1\): delta/);
  assert.equal(existsSync(join(w.lib, "grp/gamma")), false);

  const run = w.sk("update", w.up, "--yes");
  assert.equal(run.status, 0, run.stderr);
  // NamespaceKept, for a new skill: it follows its siblings' learned spelling.
  assert.match(w.read("grp/gamma/SKILL.md"), /^---\nname: "grp:gamma"\n[\s\S]*Then `grp:alpha`\./);
  // The bases are sk's, in its state: no file of sk's in the library.
  assert.equal(existsSync(join(w.lib, "grp/beta/.sk-origin.json")), false);
  assert.deepEqual(Object.keys(w.state()).map(p => p.split("/").slice(-2).join("/")).sort(), ["grp/alpha", "grp/beta", "grp/gamma"]);
  // ExtrasUntouched.
  assert.equal(w.read("grp/delta/SKILL.md"), "---\nname: delta\ndescription: delta skill\n---\nonly here\n");
});

test("an upstream change is taken, an edit of the user's survives a merge, and a conflict is never written without them", t => {
  const w = world(t);
  assert.equal(w.sk("update", w.up, "--yes").status, 0);
  // Upstream changes alpha: with a base, an untouched copy takes it, namespace and notes kept.
  w.put(join(w.up, "skills/alpha/SKILL.md"), "---\nname: alpha\ndescription: alpha skill\n---\nRun `beta` first.\nline two, changed\n");
  w.commit();
  const taken = w.sk("update", w.up, "--yes");
  assert.match(taken.stdout, /changed upstream \(1\): alpha/);
  assert.equal(w.read("grp/alpha/SKILL.md"), '---\nname: "grp:alpha"\ndescription: alpha skill\n---\nRun `grp:beta` first.\nline two, changed\n');
  assert.equal(w.read("grp/alpha/notes.md"), "mine\n");

  // The user edits beta's first line; upstream changes its last: a clean merge keeps both.
  w.put(join(w.lib, "grp/beta/SKILL.md"), w.read("grp/beta/SKILL.md").replace("one\n", "ONE (mine)\n"));
  w.put(join(w.up, "skills/beta/SKILL.md"), "---\nname: beta\ndescription: beta skill\n---\none\ntwo\nthree\nfour\nFIVE\n");
  w.commit();
  const merged = w.sk("update", w.up, "--yes");
  assert.match(merged.stdout, /changed upstream and by you \(1\): beta\n/);
  assert.match(w.read("grp/beta/SKILL.md"), /name: "grp:beta"[\s\S]*ONE \(mine\)\ntwo\nthree\nfour\nFIVE\n$/);

  // Upstream now changes the line the user edited: NoSilentLoss.
  w.put(join(w.up, "skills/beta/SKILL.md"), "---\nname: beta\ndescription: beta skill\n---\nuno\ntwo\nthree\nfour\nFIVE\n");
  w.commit();
  const conflict = w.sk("update", w.up, "--yes");
  assert.match(conflict.stdout, /changed upstream and by you \(1\): beta \[conflict\]/);
  assert.match(w.read("grp/beta/SKILL.md"), /ONE \(mine\)/);
  // A run with nothing chosen in a pipe writes nothing at all.
  const piped = w.sk("update", w.up);
  assert.match(piped.stdout, /Nothing written/);
  assert.match(w.read("grp/beta/SKILL.md"), /ONE \(mine\)/);
});

test("a copy with no record of its source is shown and asked about, never taken by --yes", t => {
  const w = world(t);
  w.put(join(w.lib, "grp/beta/SKILL.md"), w.read("grp/beta/SKILL.md").replace("three", "3"));
  const run = w.sk("update", w.up, "--yes");
  assert.match(run.stdout, /differs, with no record of which copy it came from \(1\): beta/);
  assert.match(run.stdout, /-3\n\+three/);
  assert.match(w.read("grp/beta/SKILL.md"), /\n3\n/);
});

test("skills asked about together still show their own diffs, since one answer applies to all of them", t => {
  const w = world(t);
  w.put(join(w.lib, "grp/beta/SKILL.md"), w.read("grp/beta/SKILL.md").replace("three", "3"));
  w.put(join(w.lib, "grp/alpha/SKILL.md"), w.read("grp/alpha/SKILL.md").replace("line two", "my line"));
  const run = w.sk("update", w.up, "--dry-run");
  assert.match(run.stdout, /differs, with no record of which copy it came from \(2\): alpha, beta/);
  assert.match(run.stdout, /--- alpha\n[\s\S]*-my line\n\+line two/);
  assert.match(run.stdout, /--- beta\n[\s\S]*-3\n\+three/);
});

test("each copy's base is kept as a snapshot in sk's folder, so an upstream that rewrote its history still merges, and --patches shows the copy's own changes", t => {
  const w = world(t);
  assert.equal(w.sk("update", w.up, "--yes").status, 0);
  // Snapshots live in sk's data folder, never in the library.
  assert.ok(existsSync(join(w.home, ".sk", "bases")));
  assert.equal(existsSync(join(w.lib, "grp/alpha/.sk-origin.json")), false);
  // Upstream rewrites history: the recorded commit is gone from the repository.
  w.put(join(w.up, "skills/alpha/SKILL.md"), "---\nname: alpha\ndescription: alpha skill\n---\nRun `beta` first.\nline two, rewritten\n");
  w.git("add", "-A");
  w.git("-c", "user.name=F", "-c", "user.email=f@example.invalid", "commit", "-q", "--amend", "-m", "rewritten");
  w.git("reflog", "expire", "--expire=now", "--all");
  w.git("gc", "-q", "--prune=now");
  const run = w.sk("update", w.up, "--yes");
  assert.match(run.stdout, /changed upstream \(1\): alpha/);
  assert.equal(w.read("grp/alpha/SKILL.md"), '---\nname: "grp:alpha"\ndescription: alpha skill\n---\nRun `grp:beta` first.\nline two, rewritten\n');
  // The copy's patch: its namespace rewrite against upstream's base.
  const patches = w.sk("update", w.up, "--dry-run", "--patches");
  assert.match(patches.stdout, /--- alpha: your changes to upstream [0-9a-f]{12}\n[\s\S]*-name: alpha\n\+name: "grp:alpha"[\s\S]*-Run `beta` first\.\n\+Run `grp:beta` first\./);
});
