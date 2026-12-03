// Run: npm test
// sync with a git source. Each test has its own "GitHub" (a bare repository),
// a second machine that pushes to it, and a home folder that syncs from it.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

// A running sync, as sk's SQLite lock sees one.
const holdLock = (file) => {
  const db = new DatabaseSync(file);
  db.exec("BEGIN IMMEDIATE");
  return db;
};
const held = (file) => {
  try {
    holdLock(file).close();
    return false;
  } catch {
    return true;
  }
};

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");
const sh = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }).trim();

function skill(dir, name, body = name) {
  mkdirSync(join(dir, name), { recursive: true });
  writeFileSync(join(dir, name, "SKILL.md"), `---\nname: ${name.split("/").pop()}\ndescription: ${body}\n---\n`);
}

function claudeCopy(w, name, source) {
  const dir = join(w.home, ".claude", "skills", name);
  assert.equal(realpathSync(dir), join(w.state, "adapted", "claude", name));
  const original = readFileSync(join(source, "SKILL.md"), "utf8");
  assert.equal(readFileSync(join(dir, "SKILL.md"), "utf8"), original.replace(/^name:.*$/m, "name: " + JSON.stringify(name)));
}

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-src-")));
  const remote = join(root, "remote.git");
  const other = join(root, "other-machine");
  const home = join(root, "home");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["clone", "-q", remote, other], { stdio: "ignore" });
  skill(other, "security/vault");
  skill(other, "git/commit");
  sh(other, "add", "-A");
  sh(other, "commit", "-qm", "first");
  sh(other, "push", "-q", "origin", "HEAD:main");
  mkdirSync(join(home, ".sk"), { recursive: true });
  const w = {
    root,
    remote,
    other,
    home,
    first: sh(other, "rev-parse", "HEAD"),
    manifest: join(home, ".sk", "config.json"),
    checkout: join(home, ".sk", "sources", `${root.split("/").pop().toLowerCase()}-remote`),
    state: join(home, ".sk"),
    env: {},
    sk: (...args) =>
      spawnSync(process.execPath, [SK, ...args], {
        cwd: root,
        encoding: "utf8",
        env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: join(root, "no-library"), SK_TELEMETRY: "local", ...w.env },
      }),
    write: (names, source = {}, extra = {}) =>
      writeFileSync(w.manifest, JSON.stringify({ version: 1, source: { repo: remote, branch: "main", ...source }, skills: Object.fromEntries(names.map((n) => [n, { tier: "core" }])), ...extra })),
    read: () => JSON.parse(readFileSync(w.manifest.replace(".json", ".lock.json"), "utf8")),
    push: (message, change) => {
      change(other);
      sh(other, "add", "-A");
      sh(other, "commit", "-qm", message);
      sh(other, "push", "-q", "origin", "HEAD:main");
      return sh(other, "rev-parse", "HEAD");
    },
  };
  return w;
}

test("the first sync clones the source and links from the checkout, at the commit on the remote", () => {
  const w = world();
  w.write(["vault"]);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  claudeCopy(w, "team:security:vault", join(w.checkout, "security", "vault"));
  assert.match(readFileSync(join(w.home, ".codex", "skills", "team:security:vault", "SKILL.md"), "utf8"), /name: "team:security:vault"/);
  const entry = w.read().skills["team:security:vault"];
  assert.deepEqual([entry.version, entry.dirty, entry.path], [w.first, false, "security/vault"]);
  assert.match(w.sk("sync").stdout, /: 0 change\(s\), 0 skipped, 0 receipt\(s\)/);
});

test("a skill pushed from another machine arrives on the next sync, and a changed one is restamped", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const before = w.read().skills["team:security:vault"].digest;
  const second = w.push("canary", (dir) => {
    skill(dir, "testing/canary");
    skill(dir, "security/vault", "edited elsewhere");
  });
  w.write(["vault", "canary"]);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, new RegExp(`did move .* from ${w.first.slice(0, 12)} to ${second.slice(0, 12)}`));
  assert.match(readFileSync(join(w.home, ".claude", "skills", "team:testing:canary", "SKILL.md"), "utf8"), /name: "team:testing:canary"/);
  assert.match(readFileSync(join(w.home, ".codex", "skills", "team:security:vault", "SKILL.md"), "utf8"), /edited elsewhere/);
  const now = w.read().skills;
  assert.deepEqual([now["team:testing:canary"].version, now["team:security:vault"].version, now["team:security:vault"].dirty], [second, second, false]);
  assert.notEqual(now["team:security:vault"].digest, before);
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
});

test("a dry run shows what the new commit brings without moving the checkout", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const second = w.push("canary", (dir) => skill(dir, "testing/canary"));
  w.write(["vault", "canary"]);
  const run = w.sk("sync", "--dry-run");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, new RegExp(`would move .* to ${second.slice(0, 12)}`));
  assert.match(run.stdout, /would link .*\.claude\/skills\/team:testing:canary -> .*adapted\/claude\/team:testing:canary/);
  assert.equal(sh(w.checkout, "rev-parse", "HEAD"), w.first);
  assert.equal(existsSync(join(w.home, ".claude", "skills", "team:testing:canary")), false);
  assert.equal(sh(w.checkout, "worktree", "list").split("\n").length, 1);
});

test("a checkout with uncommitted work is left alone and sync stops", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  w.push("more", (dir) => skill(dir, "testing/canary"));
  writeFileSync(join(w.checkout, "security", "vault", "SKILL.md"), "my unsaved edit\n");
  writeFileSync(join(w.checkout, "notes.txt"), "untracked\n");
  w.write(["vault", "canary"]);
  const run = w.sk("sync");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /has 2 uncommitted change\(s\).*sync changed nothing/);
  assert.equal(readFileSync(join(w.checkout, "security", "vault", "SKILL.md"), "utf8"), "my unsaved edit\n");
  assert.equal(readFileSync(join(w.checkout, "notes.txt"), "utf8"), "untracked\n");
  assert.equal(sh(w.checkout, "rev-parse", "HEAD"), w.first);
  assert.equal(existsSync(join(w.home, ".claude", "skills", "team:testing:canary")), false);
});

test("a pinned commit holds while the branch moves on", () => {
  const w = world();
  w.push("later", (dir) => skill(dir, "security/vault", "newer"));
  w.write(["vault"], { commit: w.first });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(sh(w.checkout, "rev-parse", "HEAD"), w.first);
  assert.equal(w.read().skills["team:security:vault"].version, w.first);
  assert.doesNotMatch(readFileSync(join(w.home, ".claude", "skills", "team:security:vault", "SKILL.md"), "utf8"), /newer/);
});

test("your own checkout is only fast-forwarded, and never when it has diverged or is another repository", () => {
  const w = world();
  const mine = join(w.root, "my-library");
  execFileSync("git", ["clone", "-q", w.remote, mine], { stdio: "ignore" });
  const second = w.push("canary", (dir) => skill(dir, "testing/canary"));
  w.write(["vault", "canary"], { path: mine });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual([sh(mine, "rev-parse", "HEAD"), sh(mine, "symbolic-ref", "--short", "HEAD")], [second, "main"]);
  claudeCopy(w, "team:testing:canary", join(mine, "testing", "canary"));

  skill(mine, "git/local-only");
  sh(mine, "add", "-A");
  sh(mine, "commit", "-qm", "not pushed");
  const local = sh(mine, "rev-parse", "HEAD");
  w.push("third", (dir) => skill(dir, "git/third"));
  const diverged = w.sk("sync");
  assert.equal(diverged.status, 1);
  assert.match(diverged.stderr, /cannot fast-forward/);
  assert.equal(sh(mine, "rev-parse", "HEAD"), local);

  const stranger = join(w.root, "stranger");
  execFileSync("git", ["init", "-q", "-b", "main", stranger]);
  sh(stranger, "remote", "add", "origin", "https://example.invalid/someone/else.git");
  w.write(["vault"], { path: stranger });
  const wrong = w.sk("sync");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /is a checkout of https:\/\/example\.invalid\/someone\/else\.git, not/);
});

test("links sync made into a plain library follow the skill when a source is added", () => {
  const w = world();
  const lib = join(w.root, "old-library");
  skill(lib, "security/vault");
  w.env = { SKILLS_HOME: lib };
  writeFileSync(w.manifest, JSON.stringify({ version: 1, skills: { vault: { tier: "core" } } }));
  w.sk("sync");
  assert.equal(readlinkSync(join(w.home, ".claude", "skills", "security:vault")), join(lib, "security", "vault"));
  w.write(["vault"]);
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readlinkSync(join(w.home, ".claude", "skills", "security:vault")), join(lib, "security", "vault"));
  w.write(["team:security:vault"]);
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(join(w.home, ".claude", "skills", "security:vault")), false);
  claudeCopy(w, "team:security:vault", join(w.checkout, "security", "vault"));
});

test("a remote that never answers costs the timeout and nothing else", async () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const server = createServer(() => {});
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const dead = `http://127.0.0.1:${server.address().port}/remote.git`;
  sh(w.checkout, "remote", "set-url", "origin", dead);
  w.write(["vault"], { repo: dead, path: w.checkout });
  w.env = { SK_FETCH_TIMEOUT: "1500" };
  const started = Date.now();
  const run = w.sk("sync");
  server.close();
  assert.equal(run.status, 0, run.stderr);
  assert.ok(Date.now() - started < 8000, `took ${Date.now() - started} ms`);
  assert.match(run.stdout, /could not fetch from .* \(no answer in 1\.5 s\); using what is already here/);
  claudeCopy(w, "team:security:vault", join(w.checkout, "security", "vault"));
});

test("--hook brings in a new commit without a word, and leaves links it did not make", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const cursor = join(w.home, ".cursor", "skills");
  mkdirSync(cursor, { recursive: true });
  symlinkSync("/Volumes/away/thing", join(cursor, "thing"));
  w.push("canary", (dir) => skill(dir, "testing/canary"));
  w.write(["vault", "canary"]);
  execFileSync("touch", ["-t", "202001010000", join(w.checkout, ".git", "FETCH_HEAD")]);
  const run = w.sk("sync", "--hook");
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, "", ""]);
  assert.equal(existsSync(join(w.home, ".claude", "skills", "team:testing:canary", "SKILL.md")), true);
  assert.deepEqual(readdirSync(cursor), ["team-security-vault", "team-testing-canary", "thing"]);
  assert.equal(held(join(w.state, "sync.lock.db")), false);
});

test("--hook stays quiet and exits 0 when it cannot run: no manifest, a dirty checkout, another sync running", () => {
  const w = world();
  const quiet = (run) => assert.deepEqual([run.status, run.stdout, run.stderr], [0, "", ""]);
  quiet(w.sk("sync", "--hook"));
  w.write(["vault"]);
  w.sk("sync");
  writeFileSync(join(w.checkout, "notes.txt"), "untracked\n");
  quiet(w.sk("sync", "--hook"));
  assert.match(readFileSync(join(w.state, "hook-errors.log"), "utf8"), /sync .*uncommitted change/);
  execFileSync("rm", [join(w.checkout, "notes.txt")]);
  w.push("canary", (dir) => skill(dir, "testing/canary"));
  w.write(["vault", "canary"]);
  execFileSync("touch", ["-t", "202001010000", join(w.checkout, ".git", "FETCH_HEAD")]);
  const running = holdLock(join(w.state, "sync.lock.db"));
  quiet(w.sk("sync", "--hook"));
  running.close();
  assert.equal(existsSync(join(w.home, ".claude", "skills", "team:testing:canary")), false);
  // A sync killed holding the lock: the next one runs at once, with no stale age to wait out.
  const killed = spawnSync(process.execPath, ["--input-type=module", "-e",
    `import { DatabaseSync } from "node:sqlite"; new DatabaseSync(${JSON.stringify(join(w.state, "sync.lock.db"))}).exec("BEGIN IMMEDIATE"); process.kill(process.pid, "SIGKILL");`]);
  assert.equal(killed.signal, "SIGKILL");
  quiet(w.sk("sync", "--hook"));
  assert.equal(existsSync(join(w.home, ".claude", "skills", "team:testing:canary", "SKILL.md")), true);
});

test("the usage hook names a skill linked from the checkout by its path in the source", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const event = { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "team:security:vault" }, tool_response: { success: true }, session_id: "s", prompt_id: "p" };
  const run = spawnSync(process.execPath, [SK, "hook", "claude"], { encoding: "utf8", input: JSON.stringify(event), env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: join(w.root, "no-library"), SK_TELEMETRY: "local" } });
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, "", ""]);
  const loads = () => readFileSync(join(w.state,"usage.jsonl"),"utf8").trim().split("\n").map(JSON.parse).filter(r=>r.event==="skill");
  const [r] = loads();
  assert.deepEqual([r.skill, r.path, r.source, r.version, r.dirty], ["team:security:vault", "security/vault", "team", w.first, false]);
  const codex = spawnSync(process.execPath, [SK, "hook", "codex"], { encoding: "utf8", input: JSON.stringify({ hook_event_name: "UserPromptSubmit", turn_id: "t", prompt: "$commit go" }), env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: join(w.root, "no-library"), SK_TELEMETRY: "local" } });
  assert.equal(codex.status, 0);
  assert.equal(loads()[1].path, "git/commit");
});

test("a commit the manifest cannot be satisfied from leaves the checkout, the links and the manifest where they were", () => {
  const w = world();
  w.write(["vault", "commit"]);
  w.sk("sync");
  const before = readFileSync(w.manifest, "utf8");
  w.push("drop commit, edit vault", (dir) => {
    execFileSync("rm", ["-r", join(dir, "git", "commit")]);
    skill(dir, "security/vault", "edited elsewhere");
  });
  for (const flags of [[], ["--hook"]]) {
    execFileSync("touch", ["-t", "202001010000", join(w.checkout, ".git", "FETCH_HEAD")]);
    const run = w.sk("sync", ...flags);
    if (flags.length === 0) {
      assert.equal(run.status, 2);
      assert.match(run.stderr, /commit: 0 skills match/);
    }
    assert.equal(sh(w.checkout, "rev-parse", "HEAD"), w.first);
    assert.equal(existsSync(join(w.home, ".claude", "skills", "team:git:commit", "SKILL.md")), true);
    assert.doesNotMatch(readFileSync(join(w.home, ".codex", "skills", "team:security:vault", "SKILL.md"), "utf8"), /edited elsewhere/);
    assert.equal(readFileSync(w.manifest, "utf8"), before);
    assert.equal(sh(w.checkout, "worktree", "list").split("\n").length, 1);
  }
});

test("a first dry run clones nowhere that stays", () => {
  const w = world();
  w.write(["vault"]);
  const run = w.sk("sync", "--dry-run");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /would clone .* to .*sources/);
  assert.match(run.stdout, /would link .*\.claude\/skills\/team:security:vault -> .*adapted\/claude\/team:security:vault/);
  assert.deepEqual(readdirSync(w.home), [".sk"]);
  assert.deepEqual(readdirSync(join(w.home, ".sk")), ["config.json"]);
});

test("your own checkout with a commit you have not pushed is linked as it stands, and a second sync changes nothing", () => {
  const w = world();
  const mine = join(w.root, "my-library");
  execFileSync("git", ["clone", "-q", w.remote, mine], { stdio: "ignore" });
  skill(mine, "git/local-only");
  sh(mine, "add", "-A");
  sh(mine, "commit", "-qm", "not pushed");
  w.write(["vault", "local-only"], { path: mine });
  const first = w.sk("sync");
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /has commits origin\/main lacks; linking what is checked out/);
  assert.doesNotMatch(first.stdout, /did move/);
  claudeCopy(w, "team:git:local-only", join(mine, "git", "local-only"));
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
});

test("a token in the remote's URL is never printed or logged", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  sh(w.checkout, "remote", "set-url", "origin", "https://someone:SECRETTOKEN@example.invalid/x/y.git");
  const run = w.sk("sync");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /is a checkout of https:\/\/example\.invalid\/x\/y\.git/);
  w.sk("sync", "--hook");
  w.write(["vault"], { repo: "https://someone:SECRETTOKEN@example.invalid/x/y.git", path: w.checkout });
  w.env = { SK_FETCH_TIMEOUT: "3000" };
  const unreachable = w.sk("sync");
  const log = readFileSync(join(w.state, "hook-errors.log"), "utf8");
  for (const text of [run.stderr, run.stdout, unreachable.stdout, unreachable.stderr, log]) assert.equal(text.includes("SECRETTOKEN"), false);
});

test("the same repository written as https, scp-style ssh or ssh:// is one repository", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  w.env = { SK_FETCH_TIMEOUT: "2000" };
  for (const [origin, repo] of [
    ["ssh://git@example.invalid/you/skills.git", "git@example.invalid:you/skills.git"],
    ["https://example.invalid/you/skills", "ssh://git@example.invalid/you/skills.git"],
    ["https://someone:token@example.invalid/You/Skills.git/", "https://example.invalid/you/skills"],
  ]) {
    sh(w.checkout, "remote", "set-url", "origin", origin);
    w.write(["vault"], { repo, path: w.checkout });
    const run = w.sk("sync");
    assert.equal(run.status, 0, `${origin} vs ${repo}: ${run.stderr}`);
    assert.match(run.stdout, /could not fetch from/);
  }
});

test("a preview a killed run left behind is cleared by the next sync", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const stale = mkdtempSync(join(tmpdir(), "sk-preview-"));
  sh(w.checkout, "worktree", "add", "-q", "--detach", join(stale, "tree"), w.first);
  execFileSync("rm", ["-r", join(stale, "tree")]);
  execFileSync("touch", ["-t", "202001010000", stale]);
  assert.equal(sh(w.checkout, "worktree", "list").split("\n").length, 2);
  w.env = { TMPDIR: tmpdir() };
  assert.equal(w.sk("sync").status, 0);
  assert.equal(sh(w.checkout, "worktree", "list").split("\n").length, 1);
  assert.equal(existsSync(stale), false);
});
