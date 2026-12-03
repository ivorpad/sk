// Run: npm test
// Sources as layers, tags and channels, the lock file, per-harness copies,
// add and remove, and the launcher. Remotes are bare repositories on disk.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");
const sh = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }).trim();

function skill(dir, path, description = path, extra = "") {
  mkdirSync(join(dir, path), { recursive: true });
  writeFileSync(join(dir, path, "SKILL.md"), `---\nname: ${path.split("/").pop()}\ndescription: ${description}\n${extra}---\n\n# ${path}\n`);
}

// A remote and the clone that pushes to it.
function repo(root, name, fill) {
  const remote = join(root, `${name}.git`);
  const work = join(root, `${name}-author`);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["clone", "-q", remote, work], { stdio: "ignore" });
  const push = (message, change, ...refs) => {
    change(work);
    sh(work, "add", "-A");
    sh(work, "commit", "-qm", message);
    sh(work, "push", "-q", "origin", "HEAD:main", ...refs);
    return sh(work, "rev-parse", "HEAD");
  };
  return { remote, work, push, first: push("first", fill) };
}

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-layers-")));
  const home = join(root, "home");
  mkdirSync(join(home, ".sk"), { recursive: true });
  const w = {
    root,
    home,
    manifest: join(home, ".sk", "config.json"),
    env: {},
    sk: (...args) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: join(root, "no-library"), ...w.env } }),
    write: (manifest) => writeFileSync(w.manifest, JSON.stringify({ version: 1, ...manifest })),
    read: () => JSON.parse(readFileSync(w.manifest, "utf8")),
    lock: () => JSON.parse(readFileSync(w.manifest.replace(".json", ".lock.json"), "utf8")),
    folder: (agent) => join(home, { claude: ".claude", codex: ".codex", opencode: ".config/opencode", cursor: ".cursor", copilot: ".copilot", grok: ".grok" }[agent], "skills"),
  };
  return w;
}

const native = (agent, id) => ["cursor", "opencode"].includes(agent) ? id.replaceAll(":", "-") : id;
const AGENTS = ["claude", "codex", "opencode", "cursor", "copilot", "grok"];

test("the team source's own list is installed for everyone, and the user's manifest only adds to it", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy");
    skill(dir, "ops/rollback");
    writeFileSync(join(dir, "sk.json"), JSON.stringify({ skills: { deploy: { tier: "always-on" } } }));
  });
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: {} });
  assert.match(w.sk("sync").stdout, /1 skills .*Reachable: claude 1, codex 1, opencode 1, cursor 1, copilot 1, grok 1/);
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { rollback: { tier: "core" } } });
  w.sk("sync");
  for (const agent of AGENTS) assert.deepEqual(readdirSync(w.folder(agent)), ["team:ops:deploy", "team:ops:rollback"].map(id => native(agent, id)), agent);
  assert.deepEqual(Object.fromEntries(Object.entries(w.lock().skills).map(([k, v]) => [k, v.source])), { "team:ops:deploy": "team", "team:ops:rollback": "team" });
  // The team's skill cannot be taken out from the user's side.
  const removed = w.sk("remove", "deploy");
  assert.equal(removed.status, 2);
  assert.match(removed.stderr, /team:ops:deploy not in your manifest; a skill a source lists for everyone is removed in that source/);
  assert.equal(existsSync(join(w.folder("claude"), "team:ops:deploy")), true);
});

test("a personal git source and a local folder add skills, and nothing is ever pushed to the team source", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy"));
  const mine = repo(w.root, "mine", (dir) => skill(dir, "notes/journal"));
  const local = join(w.root, "local-skills");
  skill(local, "scratch");
  const before = sh(team.remote, "rev-parse", "main");
  w.write({ sources: [{ name: "team", repo: team.remote }, { name: "library", repo: mine.remote }, { name: "local", dir: local }], skills: { deploy: { tier: "core" }, journal: { tier: "domain" }, scratch: { tier: "domain" } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /3 skills .* from team main@[0-9a-f]{12}, library main@[0-9a-f]{12}: .*Every agent gets the same skills/);
  assert.equal(readlinkSync(join(w.folder("claude"), "local:scratch")), join(w.home, ".sk/adapted/claude/local:scratch"));
  assert.deepEqual(Object.values(w.lock().skills).map((s) => s.source).sort(), ["library", "local", "team"]);
  assert.deepEqual(Object.keys(w.lock().sources), ["team", "library", "local"]);
  assert.equal(w.lock().skills["notes:journal"].source, "library");
  assert.equal(w.lock().sources.local.dir, realpathSync(local));
  assert.equal(sh(team.remote, "rev-parse", "main"), before);
  assert.deepEqual(sh(team.remote, "for-each-ref", "--format=%(refname)").split("\n"), ["refs/heads/main"]);
});

test("a name two sources both have is never chosen silently, and the team's listed skill cannot be shadowed", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy", "team deploy");
    skill(dir, "ops/review", "team review");
    writeFileSync(join(dir, "sk.json"), JSON.stringify({ skills: { review: {} } }));
  });
  const mine = repo(w.root, "mine", (dir) => {
    skill(dir, "deploy", "my deploy");
    skill(dir, "review", "my review");
  });
  const sources = [{ name: "team", repo: team.remote }, { name: "mine", repo: mine.remote }];
  w.write({ sources, skills: { deploy: { tier: "core" } } });
  const clash = w.sk("sync");
  assert.equal(clash.status, 2);
  assert.match(clash.stderr, /sk add team:ops:deploy/);
  assert.match(clash.stderr, /sk add mine:deploy/);
  assert.equal(existsSync(w.folder("claude")), false);

  assert.equal(w.sk("add", "deploy", "--from", "mine").status, 0);
  assert.match(readFileSync(join(w.folder("cursor"), "mine-deploy", "SKILL.md"), "utf8"), /my deploy/);
  assert.match(readFileSync(join(w.folder("cursor"), "team-ops-review", "SKILL.md"), "utf8"), /team review/);

  w.write({ sources, skills: { review: { tier: "core", from: "mine" } } });
  const shadow = w.sk("sync");
  assert.equal(shadow.status, 0, shadow.stderr);
  assert.match(readFileSync(join(w.folder("cursor"), "mine-review", "SKILL.md"), "utf8"), /my review/);
  assert.match(readFileSync(join(w.folder("cursor"), "team-ops-review", "SKILL.md"), "utf8"), /team review/);
});

test("a tag stays put, a channel moves, and the lock file says which commit each resolved to", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy", "v1"));
  sh(team.work, "tag", "v1.0.0");
  sh(team.work, "push", "-q", "origin", "v1.0.0", "HEAD:refs/heads/stable");
  const second = team.push("v2", (dir) => skill(dir, "ops/deploy", "v2"));

  w.write({ sources: [{ name: "team", repo: team.remote, ref: "v1.0.0" }], skills: { deploy: { tier: "core" } } });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual([w.lock().sources.team.kind, w.lock().sources.team.commit, w.lock().skills["team:ops:deploy"].version], ["tag", team.first, team.first]);
  assert.match(readFileSync(join(w.folder("claude"), "team:ops:deploy", "SKILL.md"), "utf8"), /description: v1/);

  w.write({ sources: [{ name: "team", repo: team.remote, ref: "stable" }], skills: { deploy: { tier: "core" } } });
  w.sk("sync");
  assert.deepEqual([w.lock().sources.team.kind, w.lock().sources.team.commit], ["branch", team.first]);
  sh(team.work, "push", "-q", "origin", "HEAD:refs/heads/stable");
  const moved = w.sk("sync");
  assert.match(moved.stdout, new RegExp(`did move .* to ${second.slice(0, 12)}`));
  assert.deepEqual([w.lock().sources.team.commit, w.lock().skills["team:ops:deploy"].version], [second, second]);
  assert.match(readFileSync(join(w.folder("codex"), "team:ops:deploy", "SKILL.md"), "utf8"), /description: v2/);
});

test("--frozen installs the commit in the lock file, whatever the branch has done since", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy", "v1"));
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  const refused = w.sk("sync", "--frozen");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--frozen needs team in the lock file/);
  w.sk("sync");
  const lock = readFileSync(w.manifest.replace(".json", ".lock.json"), "utf8");
  team.push("v2", (dir) => skill(dir, "ops/deploy", "v2"));
  assert.match(w.sk("sync", "--frozen").stdout, /: 0 change\(s\)/);
  assert.equal(readFileSync(w.manifest.replace(".json", ".lock.json"), "utf8"), lock);
  assert.match(readFileSync(join(w.folder("claude"), "team:ops:deploy", "SKILL.md"), "utf8"), /description: v1/);
});

test("a skill that asks to be loaded only by name gets each harness's own spelling, and nothing else differs", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy", "Deploys. Use when asked.", 'metadata:\n  sk-invocation: explicit\n  sk-paths: "infra/**"\n');
    mkdirSync(join(dir, "ops", "deploy", "references"));
    writeFileSync(join(dir, "ops", "deploy", "references", "steps.md"), "steps\n");
    skill(dir, "ops/plain");
  });
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" }, plain: { tier: "core" } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Reachable: claude 2, codex 2, opencode 2, cursor 2, copilot 2, grok 2\. Every agent gets the same skills/);
  const md = (agent) => readFileSync(join(w.folder(agent), native(agent, "team:ops:deploy"), "SKILL.md"), "utf8");
  const base = readFileSync(join(team.work, "ops", "deploy", "SKILL.md"), "utf8");
  const labeled = (agent, text) => text.replace("name: deploy", 'name: "' + native(agent, "team:ops:deploy") + '"');
  for (const agent of ["claude", "opencode", "copilot", "grok"]) assert.equal(md(agent), labeled(agent, base.replace("---\n", "---\ndisable-model-invocation: true\n")), agent);
  assert.equal(md("cursor"), labeled("cursor", base.replace("---\n", '---\npaths: "infra/**"\ndisable-model-invocation: true\n')));
  assert.equal(md("codex"), labeled("codex", base));
  assert.equal(readFileSync(join(w.folder("codex"), "team:ops:deploy", "agents", "openai.yaml"), "utf8"), "policy:\n  allow_implicit_invocation: false\n");
  for (const agent of AGENTS) assert.equal(readFileSync(join(w.folder(agent), native(agent, "team:ops:deploy"), "references", "steps.md"), "utf8"), "steps\n", agent);
  assert.equal(realpathSync(join(w.folder("claude"), "team:ops:plain")), join(w.home, ".sk/adapted/claude/team:ops:plain"));
  assert.match(w.sk("sync").stdout, /: 0 change\(s\), 0 skipped, 0 receipt\(s\)/);

  // A change to the skill reaches every harness's copy on the next sync.
  team.push("edit", (dir) => writeFileSync(join(dir, "ops", "deploy", "references", "steps.md"), "new steps\n"));
  const again = w.sk("sync");
  assert.match(again.stdout, /did write .*adapted\/codex\/team:ops:deploy \(team:ops:deploy for codex: explicit\+name=team:ops:deploy\)/);
  for (const agent of AGENTS) assert.equal(readFileSync(join(w.folder(agent), native(agent, "team:ops:deploy"), "references", "steps.md"), "utf8"), "new steps\n", agent);
});

test("add and remove install in every agent's folder at once, and a skill that cannot be installed leaves the manifest as it was", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy");
    skill(dir, "ops/rollback");
  });
  assert.equal(w.sk("init", "--repo", team.remote).status, 0);
  assert.deepEqual(w.read().sources, [{ name: "team", repo: team.remote }]);
  const added = w.sk("add", "deploy", "rollback", "--tier", "always-on");
  assert.equal(added.status, 0, added.stderr);
  for (const agent of AGENTS) assert.deepEqual(readdirSync(w.folder(agent)), ["team:ops:deploy", "team:ops:rollback"].map(id => native(agent, id)), agent);
  const before = readFileSync(w.manifest, "utf8");
  const bad = w.sk("add", "no-such-skill", "--from", "team");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /no-such-skill: 0 skills match[\s\S]*the manifest is back as it was/);
  assert.equal(readFileSync(w.manifest, "utf8"), before);
  assert.equal(w.sk("remove", "rollback").status, 0);
  for (const agent of AGENTS) assert.deepEqual(readdirSync(w.folder(agent)), [native(agent, "team:ops:deploy")], agent);
  assert.equal(w.sk("remove", "never-added").status, 2);
});

for (const operation of ["add", "remove"]) {
  for (const cloneSucceeds of [false, true]) {
    test(`a task saved while sk ${operation} fetches survives a ${cloneSucceeds ? "successful" : "failed"} sync`, (t) => {
      const w = world();
      t.after(() => rmSync(w.root, { recursive: true, force: true }));
      mkdirSync(join(w.root, ".git"));
      const projectFile = join(w.root, ".sk.json");
      if (operation === "remove") symlinkSync(w.manifest, projectFile);
      else w.manifest = projectFile;
      const originalSkill = { tier: "core", path: "known", version: "old", dirty: false, digest: "old" };
      const sample = { tier: "core" };
      const skills = operation === "add" ? { known: originalSkill } : { known: originalSkill, sample };
      const remote = cloneSucceeds
        ? repo(w.root, "team", (dir) => { skill(dir, "known"); skill(dir, "sample"); }).remote
        : join(w.root, "missing.git");
      w.write({ skills, agents: ["claude"], sources: [{ name: "team", repo: remote }] });
      const bin = join(w.root, "bin");
      mkdirSync(bin);
      w.env = { SK_MANIFEST: w.manifest, PATH: bin + delimiter + process.env.PATH, TEST_PATH: process.env.PATH,
        TEST_NODE: process.execPath, TEST_CLI: SK, TEST_SAVED: join(w.root, "save.log") };
      // Run the second CLI while the first is inside clone, with no timing assumptions.
      writeFileSync(join(bin, "git"), `#!/bin/sh
export PATH="$TEST_PATH"
if [ "$1" = clone ]; then
  "$TEST_NODE" "$TEST_CLI" codemode add daily --cli cat --confirmation ask > "$TEST_SAVED" || exit 73
fi
exec git "$@"
`, { mode: 0o755 });
      const result = w.sk(operation, "sample");
      assert.match(readFileSync(w.env.TEST_SAVED, "utf8"), /Saved daily/);
      assert.equal(result.status, cloneSucceeds ? 0 : 1, result.stderr);
      if (!cloneSucceeds) assert.match(result.stderr, /could not clone/);
      const job = w.sk("run", "daily", "two words", "--confirm", "daily.step1");
      assert.equal(job.status, 0, job.stderr);
      const resultFile = job.stdout.split("\n")[0].replace(/ \(\d+ bytes\)$/, "");
      assert.equal(JSON.parse(readFileSync(resultFile, "utf8")), "two words");
      const expected = cloneSucceeds ? { "team:known": { tier: "core" } } : { ...skills };
      if (cloneSucceeds && operation === "add") expected["team:sample"] = sample;
      assert.deepEqual(w.read().skills, expected);
      if (operation === "remove") assert.ok(lstatSync(projectFile).isSymbolicLink());
      assert.match(readFileSync(join(w.root, ".claude", "commands", "daily", "SKILL.md"), "utf8"), /sk run daily/);
    });
  }
}

// A stand-in for an agent: it records its arguments and the skills it would find, then exits as told.
function fakeAgent(w, name) {
  const bin = join(w.root, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$@" > "${w.root}/${name}.args"\nls "${w.folder("claude")}" > "${w.root}/${name}.skills" 2>/dev/null\nexit \${FAKE_EXIT:-0}\n`);
  chmodSync(join(bin, name), 0o755);
  w.env = { ...w.env, PATH: [bin, process.env.PATH].join(delimiter) };
}

test("sk claude brings the skills up to date, then starts the agent with its arguments and its exit code", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy"));
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  w.sk("sync");
  team.push("add", (dir) => {
    skill(dir, "ops/rollback");
    writeFileSync(join(dir, "sk.json"), JSON.stringify({ skills: { rollback: {} } }));
  });
  execFileSync("touch", ["-t", "202001010000", join(w.home, ".sk", "sources", readdirSync(join(w.home, ".sk", "sources"))[0], ".git", "FETCH_HEAD")]);
  fakeAgent(w, "claude");
  w.env.FAKE_EXIT = "7";
  const run = w.sk("claude", "-p", "hello there", "--out", "--runner", "x");
  assert.deepEqual([run.status, run.stdout, run.stderr], [7, "", ""]);
  assert.equal(readFileSync(join(w.root, "claude.args"), "utf8"), "-p\nhello there\n--out\n--runner\nx\n");
  // The skill pushed since the last sync was in place before the agent started.
  assert.equal(readFileSync(join(w.root, "claude.skills"), "utf8"), "team:ops:deploy\nteam:ops:rollback\n");
});

test("the launcher skips the sync when nothing changed, names another program from the manifest, and says when the program is missing", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy"));
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } }, launch: { cursor: "my-cursor", opencode: "sk-test-no-such-program" } });
  w.sk("sync");
  fakeAgent(w, "my-cursor");
  assert.equal(w.sk("cursor", "chat").status, 0);
  assert.equal(readFileSync(join(w.root, "my-cursor.args"), "utf8"), "chat\n");
  // The launcher's record is the launch section of state.json.
  const stamp = () => JSON.stringify(JSON.parse(readFileSync(join(w.home, ".sk", "state.json"), "utf8")).launch);
  const first = stamp();
  // Second start: same manifest and lock, so no sync runs and the stamp is not rewritten.
  team.push("later", (dir) => skill(dir, "ops/rollback"));
  assert.equal(w.sk("cursor").status, 0);
  assert.equal(stamp(), first);
  // A name no machine has, so the test does not start a real agent where one is installed.
  const missing = w.sk("opencode");
  assert.equal(missing.status, 127);
  assert.match(missing.stderr, /could not start sk-test-no-such-program \(ENOENT\)/);
});

test("the agent still starts, after one line, when the skills cannot be refreshed: a dead remote, a dirty checkout, a missing skill", async () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy"));
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  w.sk("sync");
  fakeAgent(w, "codex");
  const checkout = join(w.home, ".sk", "sources", readdirSync(join(w.home, ".sk", "sources"))[0]);
  const old = () => execFileSync("touch", ["-t", "202001010000", join(checkout, ".git", "FETCH_HEAD")]);

  const server = createServer(() => {});
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const dead = `http://127.0.0.1:${server.address().port}/team.git`;
  sh(checkout, "remote", "set-url", "origin", dead);
  w.write({ sources: [{ name: "team", repo: dead, path: checkout }], skills: { deploy: { tier: "core" } } });
  old();
  const started = Date.now();
  const slow = w.sk("codex", "resume");
  server.close();
  assert.equal(slow.status, 0, slow.stderr);
  assert.ok(Date.now() - started < 9000, `took ${Date.now() - started} ms`);
  assert.equal(readFileSync(join(w.root, "codex.args"), "utf8"), "resume\n");

  sh(checkout, "remote", "set-url", "origin", team.remote);
  writeFileSync(join(checkout, "scribble.txt"), "x\n");
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  const dirty = w.sk("codex", "one");
  assert.equal(dirty.status, 0);
  assert.match(dirty.stderr, /^sk: skills not refreshed: .*uncommitted change/);
  assert.equal(readFileSync(join(w.root, "codex.args"), "utf8"), "one\n");

  execFileSync("rm", [join(checkout, "scribble.txt")]);
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" }, ghost: { tier: "core" } } });
  const missing = w.sk("codex", "two");
  assert.equal(missing.status, 0);
  assert.match(missing.stderr, /^sk: skills not refreshed: ghost: 0 skills match/);
  assert.equal(readFileSync(join(w.root, "codex.args"), "utf8"), "two\n");
});

test("per-model overlays never reach an agent's folder: the skill is installed as its base only, and sync says so", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy", "base wording");
    mkdirSync(join(dir, "ops", "deploy", "overlays"));
    writeFileSync(join(dir, "ops", "deploy", "overlays", "claude.md"), "Claude-only wording\n");
  });
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /deploy has overlays\/: per-model wording is left out of every agent's copy/);
  for (const agent of AGENTS) {
    assert.equal(readFileSync(join(w.folder(agent), native(agent, "team:ops:deploy"), "SKILL.md"), "utf8"), readFileSync(join(team.work, "ops", "deploy", "SKILL.md"), "utf8").replace("name: deploy", 'name: "' + native(agent, "team:ops:deploy") + '"'), agent);
    assert.equal(existsSync(join(w.folder(agent), native(agent, "team:ops:deploy"), "overlays")), false, agent);
  }
});

test("--frozen stops on any difference from the lock file and never writes it", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy");
    skill(dir, "ops/rollback");
  });
  const sources = [{ name: "team", repo: team.remote }];
  w.write({ sources, skills: { deploy: { tier: "core" } } });
  w.sk("sync");
  const file = w.manifest.replace(".json", ".lock.json");
  const lock = readFileSync(file, "utf8");
  w.write({ sources, skills: { deploy: { tier: "core" }, rollback: { tier: "core" } } });
  const extra = w.sk("sync", "--frozen");
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /--frozen: the lock file does not match what would be installed for team:ops:rollback/);
  assert.equal(readFileSync(file, "utf8"), lock);
  assert.equal(existsSync(join(w.folder("claude"), "team:ops:rollback")), false);

  w.write({ sources, skills: { deploy: { tier: "core" } } });
  writeFileSync(file, lock.replace(/"digest": "[0-9a-f]{4}/, '"digest": "0000'));
  const tampered = readFileSync(file, "utf8");
  const edited = w.sk("sync", "--frozen");
  assert.equal(edited.status, 1);
  assert.match(edited.stderr, /does not match what would be installed for team:ops:deploy/);
  assert.equal(readFileSync(file, "utf8"), tampered);

  // The same commit under another ref name is still a difference: the lock says which ref.
  writeFileSync(file, lock);
  sh(team.work, "push", "-q", "origin", "HEAD:refs/heads/stable");
  w.write({ sources: [{ name: "team", repo: team.remote, ref: "stable" }], skills: { deploy: { tier: "core" } } });
  const renamed = w.sk("sync", "--frozen");
  assert.equal(renamed.status, 1);
  assert.match(renamed.stderr, /does not match what would be installed for source team/);
  assert.equal(readFileSync(file, "utf8"), lock);
});

test("a ref that is both a branch and a tag is refused, so a tag pin cannot turn into a channel", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => skill(dir, "ops/deploy", "v1"));
  sh(team.work, "tag", "v1");
  sh(team.work, "push", "-q", "origin", "v1");
  w.write({ sources: [{ name: "team", repo: team.remote, ref: "v1" }], skills: { deploy: { tier: "core" } } });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(w.lock().sources.team.kind, "tag");
  team.push("v2", (dir) => skill(dir, "ops/deploy", "v2"));
  sh(team.work, "push", "-q", "origin", "HEAD:refs/heads/v1");
  const run = w.sk("sync");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /has both a branch and a tag named v1; pin "commit", or rename one/);
  assert.match(readFileSync(join(w.folder("claude"), "team:ops:deploy", "SKILL.md"), "utf8"), /description: v1/);
  assert.equal(w.lock().sources.team.commit, team.first);
});

test("a harness copy follows the skill: a comment after the value, an existing policy, and removal when nothing asks for it", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/deploy", "Deploys. Use when asked.", "metadata:\n  sk-invocation: explicit   # load only when asked\n");
    mkdirSync(join(dir, "ops", "deploy", "agents"));
    writeFileSync(join(dir, "ops", "deploy", "agents", "openai.yaml"), "interface:\n  display_name: Deploy\npolicy:\n  other: 1\n");
    mkdirSync(join(dir, "ops", "deploy", "node_modules", "dep"), { recursive: true });
    writeFileSync(join(dir, "ops", "deploy", "node_modules", "dep", "index.js"), "module.exports = 1;\n");
  });
  w.write({ sources: [{ name: "team", repo: team.remote }], skills: { deploy: { tier: "core" } } });
  assert.equal(w.sk("sync").status, 0);
  assert.match(readFileSync(join(w.folder("claude"), "team:ops:deploy", "SKILL.md"), "utf8"), /^---\ndisable-model-invocation: true\n/);
  assert.equal(readFileSync(join(w.folder("codex"), "team:ops:deploy", "agents", "openai.yaml"), "utf8"), "interface:\n  display_name: Deploy\npolicy:\n  allow_implicit_invocation: false\n  other: 1\n");
  assert.equal(existsSync(join(w.folder("cursor"), "team-ops-deploy", "node_modules", "dep", "index.js")), true);
  const copies = join(w.home, ".sk", "adapted");
  assert.deepEqual(readdirSync(join(copies, "codex")), ["team:ops:deploy"]);

  team.push("no longer explicit", (dir) => skill(dir, "ops/deploy", "Deploys. Use when asked."));
  const run = w.sk("sync");
  assert.match(run.stdout, /team:ops:deploy for codex: name=team:ops:deploy/);
  assert.doesNotMatch(readFileSync(join(w.folder("codex"), "team:ops:deploy", "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation/);
  assert.equal(realpathSync(join(w.folder("claude"), "team:ops:deploy")), join(w.home, ".sk/adapted/claude/team:ops:deploy"));
});

test("a source default installs only its own copy of a shared leaf", () => {
  const w = world();
  const team = repo(w.root, "team", (dir) => {
    skill(dir, "ops/review", "team review");
    writeFileSync(join(dir, "sk.json"), JSON.stringify({ skills: { review: {} } }));
  });
  const local = join(w.root, "local-skills");
  skill(local, "review", "my review");
  w.write({ sources: [{ name: "team", repo: team.remote }, { name: "local", dir: local }], skills: {} });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /1 skills in/);
  assert.match(readFileSync(join(w.folder("claude"), "team:ops:review", "SKILL.md"), "utf8"), /team review/);
});
