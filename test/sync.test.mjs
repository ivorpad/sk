// Every test gets its own home folder and library, so nothing real is read or written.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world(skills = { "security/vault": "Vault", "git/commit": "Commit" }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-test-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  for (const [path, title] of Object.entries(skills)) {
    mkdirSync(join(lib, path, "references"), { recursive: true });
    writeFileSync(join(lib, path, "SKILL.md"), `---\nname: ${path.split("/")[1]}\ndescription: ${title} skill\n---\n\n# ${title}\n`);
    writeFileSync(join(lib, path, "references", "note.txt"), `${title}\n`);
  }
  const git = (...a) => execFileSync("git", ["-C", lib, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  mkdirSync(home, { recursive: true });
  const w = {
    home,
    lib,
    manifest: join(home, ".sk", "config.json"),
    locked: (name) => JSON.parse(readFileSync(join(home, ".sk", "config.lock.json"), "utf8")).skills[name],
    receipts: join(home, ".sk", "receipts.jsonl"),
    head: git("rev-parse", "HEAD").toString().trim(),
    sk: (...args) =>
      spawnSync(process.execPath, [SK, ...args], {
        cwd: root,
        encoding: "utf8",
        env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib },
      }),
    write: (names) => {
      mkdirSync(dirname(w.manifest), { recursive: true });
      writeFileSync(w.manifest, JSON.stringify({ version: 1, skills: Object.fromEntries(names.map((n) => [n, { tier: "always-on" }])) }));
    },
  };
  return w;
}

// Every path under dir with what it is, so two runs can be compared exactly.
function tree(dir) {
  const hash = createHash("sha256");
  const walk = (at) => {
    for (const name of readdirSync(at).filter((n) => n !== "sync.lock.db").sort()) { // sk's lock file stays by design
      const path = join(at, name);
      const st = lstatSync(path);
      if (st.isSymbolicLink()) hash.update(`L ${path} ${readlinkSync(path)}\n`);
      else if (st.isDirectory()) (hash.update(`D ${path}\n`), walk(path));
      else hash.update(`F ${path} `).update(readFileSync(path)).update("\n");
    }
  };
  walk(dir);
  return hash.digest("hex");
}

test("a profile whose skills folder links to another's finds the links sync made there, and removes them when the manifest drops the skill", () => {
  const w = world();
  w.write(["vault", "commit"]);
  assert.equal(w.sk("sync").status, 0);
  mkdirSync(join(w.home, ".claude-work"));
  symlinkSync(join(w.home, ".claude", "skills"), join(w.home, ".claude-work", "skills"));
  w.write(["vault"]);
  const other = spawnSync(process.execPath, [SK, "sync"], { cwd: w.home, encoding: "utf8", env: { PATH: process.env.PATH, HOME: w.home, SKILLS_HOME: w.lib, CLAUDE_CONFIG_DIR: join(w.home, ".claude-work") } });
  assert.equal(other.status, 0, other.stdout + other.stderr);
  assert.deepEqual(readdirSync(join(w.home, ".claude", "skills")), ["security:vault"]);
});

test("a dry run writes nothing", () => {
  const w = world();
  w.write(["vault", "commit"]);
  const before = tree(w.home);
  const run = w.sk("sync", "--dry-run");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /would link .*\.claude\/skills\/security:vault/);
  assert.match(run.stdout, /dry run, nothing written/);
  assert.equal(tree(w.home), before);
});

test("every agent's own folder gets a link to each manifest skill", () => {
  const w = world();
  w.write(["vault", "commit"]);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  for (const folder of [".claude/skills", ".codex/skills", ".config/opencode/skills", ".cursor/skills", ".copilot/skills", ".grok/skills"]) {
    const flat = folder.includes("cursor") || folder.includes("opencode");
    const names = flat ? ["git-commit", "security-vault"] : ["git:commit", "security:vault"];
    assert.deepEqual(readdirSync(join(w.home, folder)), names, folder);
    assert.equal(readFileSync(join(w.home, folder, names[1], "references/note.txt"), "utf8"), "Vault\n");
  }
  assert.match(run.stdout, /Reachable: claude 2, codex 2, opencode 2, cursor 2, copilot 2, grok 2\. Every agent gets the same skills/);
});

test("\"agents\" in the manifest limits sync to those agents, and an unknown one is an error", () => {
  const w = world();
  mkdirSync(dirname(w.manifest), { recursive: true });
  writeFileSync(w.manifest, JSON.stringify({ version: 1, agents: ["claude", "codex"], skills: { vault: { tier: "core" } } }));
  const run = w.sk("sync");
  assert.match(run.stdout, /Reachable: claude 1, codex 1\. Every agent/);
  assert.equal(existsSync(join(w.home, ".cursor")), false);
  writeFileSync(w.manifest, JSON.stringify({ version: 1, agents: ["claude", "emacs"], skills: {} }));
  const bad = w.sk("sync");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /"agents" names emacs/);
});

test("a link to the whole library is not an install: it is pointed out, and removed only when the manifest says so", () => {
  const w = world();
  w.write(["vault"]);
  const codex = join(w.home, ".codex", "skills");
  mkdirSync(codex, { recursive: true });
  symlinkSync(w.lib, join(codex, "library"));
  const kept = w.sk("sync");
  assert.match(kept.stdout, /\.codex\/skills\/library hands that agent the whole library/);
  assert.match(kept.stdout, /Not the same in every agent: 0 skipped, 0 other copies under a manifest name, 1 link\(s\) to the whole library/);
  assert.deepEqual(readdirSync(codex), ["library", "security:vault"]);
  const manifest = JSON.parse(readFileSync(w.manifest, "utf8"));
  writeFileSync(w.manifest, JSON.stringify({ ...manifest, exposeLibrary: false }));
  const dry = w.sk("sync", "--dry-run");
  assert.match(dry.stdout, /would remove .*\.codex\/skills\/library -> .* \(it exposes the whole library\)/);
  assert.deepEqual(readdirSync(codex), ["library", "security:vault"]);
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(codex), ["security:vault"]);
});

test("a folder sync did not make with the same files is the same skill, and serves every agent that reads it", () => {
  const w = world();
  w.write(["vault"]);
  const copy = join(w.home, ".claude", "skills", "security:vault");
  mkdirSync(join(copy, "references"), { recursive: true });
  for (const f of ["SKILL.md", "references/note.txt"]) writeFileSync(join(copy, f), readFileSync(join(w.lib, "security", "vault", f)));
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /0 skipped.*Reachable: claude 1, codex 1, opencode 1, cursor 1, copilot 1, grok 1/);
  assert.equal(lstatSync(copy).isDirectory(), true);
});

test("a second sync changes nothing", () => {
  const w = world();
  w.write(["vault", "commit"]);
  assert.equal(w.sk("sync").status, 0);
  const after = tree(w.home);
  const again = w.sk("sync");
  assert.match(again.stdout, /: 0 change\(s\), 0 skipped, 0 receipt\(s\)/);
  assert.equal(tree(w.home), after);
});

test("the manifest and the receipts carry the commit, and a changed file shows as dirty", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const clean = w.locked("security:vault");
  assert.deepEqual(
    { source: clean.source, path: clean.path, version: clean.version, dirty: clean.dirty },
    { source: "library", path: "security/vault", version: w.head, dirty: false },
  );
  // The manifest stays as the person wrote it: the stamp lives in the lock file.
  assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")).skills.vault, { tier: "always-on" });
  const receipts = () => readFileSync(w.receipts, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(receipts().map((r) => [r.skill, r.agent, r.version]), [
    ["security:vault", "claude", w.head],
    ["security:vault", "codex", w.head],
    ["security:vault", "opencode", w.head],
    ["security:vault", "cursor", w.head], ["security:vault", "copilot", w.head], ["security:vault", "grok", w.head],
  ]);
  assert.match(readFileSync(join(w.home, ".codex", "skills", "security:vault", "SKILL.md"), "utf8"), /name: "security:vault"/);

  writeFileSync(join(w.lib, "security", "vault", "references", "note.txt"), "edited\n");
  w.sk("sync");
  const edited = w.locked("security:vault");
  assert.equal(edited.dirty, true);
  assert.equal(edited.version, w.head);
  assert.notEqual(edited.digest, clean.digest);
  assert.equal(receipts().length, 12);
});

test("--prune clears dangling links, and a different skill folder sync did not make stays and is reported", () => {
  const w = world();
  w.write(["vault", "commit"]);
  const cursor = join(w.home, ".cursor", "skills");
  const claude = join(w.home, ".claude", "skills");
  mkdirSync(cursor, { recursive: true });
  symlinkSync("../../.agents/skills/local/gone", join(cursor, "gone"));
  mkdirSync(join(claude, "security:vault"), { recursive: true });
  writeFileSync(join(claude, "security:vault", "SKILL.md"), "mine\n");

  const plain = w.sk("sync", "--dry-run");
  assert.doesNotMatch(plain.stdout, /gone/);
  const run = w.sk("sync", "--prune");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /did remove .*\.cursor\/skills\/gone -> \.\.\/\.\.\/\.agents\/skills\/local\/gone \(dangling\)/);
  assert.equal(existsSync(join(cursor, "gone")), false);
  assert.equal(readFileSync(join(claude, "security:vault", "SKILL.md"), "utf8"), "mine\n");
  assert.match(run.stdout, /skipped security:vault for claude: .*\.claude\/skills\/security:vault/);
  // Cursor gets its own link, and is told about the other vault in the Claude folder it also reads.
  assert.match(readFileSync(join(cursor, "security-vault/SKILL.md"), "utf8"), /name: "security-vault"/);
  assert.match(run.stdout, /cursor also finds a different security:vault at .*\.claude\/skills\/security:vault/);
  assert.match(run.stdout, /Not the same in every agent: 1 skipped, 3 other copies/);
  assert.equal(realpathSync(join(claude, "git:commit")), join(w.lib, "git", "commit"));
});

test("a skill dropped from the manifest loses the link sync made, and a hand-made link stays", () => {
  const w = world();
  w.write(["vault"]);
  const claude = join(w.home, ".claude", "skills");
  mkdirSync(claude, { recursive: true });
  symlinkSync(join(w.lib, "git", "commit"), join(claude, "commit"));
  w.sk("sync");
  w.write([]);
  const run = w.sk("sync");
  assert.match(run.stdout, /did remove .*\.claude\/skills\/security:vault -> .*security\/vault \(not in the manifest\)/);
  assert.deepEqual(readdirSync(claude), ["commit"]);
});

test("a name the library does not have fails before anything is written", () => {
  const w = world();
  w.write(["vault", "nope"]);
  const before = tree(w.home);
  const run = w.sk("sync");
  assert.equal(run.status, 2);
  assert.match(run.stderr, /nope: 0 skills match/);
  assert.equal(tree(w.home), before);
});

test("use prints a library skill without starting a runner", () => {
  const w = world();
  const run = w.sk("use", "vault", "--runner", "no-such-runner");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /<SKILL\.md>\n---\nname: vault/);
  const dir = /downloaded to:\n(.+)\n/.exec(run.stdout)[1];
  assert.equal(readFileSync(join(dir, "references", "note.txt"), "utf8"), "Vault\n");
});

test("a runner that never answers is stopped, and the pinned skills release is what it was asked for", () => {
  const w = world();
  const bin = join(w.home, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npx"), `#!/bin/sh\necho "$@" > "${w.home}/npx-args"\nexec sleep 30\n`);
  chmodSync(join(bin, "npx"), 0o755);
  const run = spawnSync(process.execPath, [SK, "use", "owner/repo@skill", "--out"], {
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: w.home, SKILLS_HOME: w.lib, SK_RUNNER_TIMEOUT: "2000" },
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /npx skills@1\.9\.0 did not finish/);
  assert.equal(readFileSync(join(w.home, "npx-args"), "utf8"), "--yes skills@1.9.0 use owner/repo@skill\n");
});

test("a library skill that is itself a link to another checkout is linked by its library path", () => {
  const w = world();
  const elsewhere = join(w.home, "..", "checkout", "pyokka");
  mkdirSync(elsewhere, { recursive: true });
  writeFileSync(join(elsewhere, "SKILL.md"), "---\nname: pyokka\ndescription: Linked in\n---\n");
  symlinkSync(elsewhere, join(w.lib, "git", "pyokka"));
  w.write(["pyokka"]);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readlinkSync(join(w.home, ".claude", "skills", "git:pyokka")), join(w.lib, "git", "pyokka"));
  assert.match(readFileSync(join(w.home, ".codex", "skills", "git:pyokka/SKILL.md"), "utf8"), /description: Linked in/);
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
});

test("a mistyped flag stops sync before it writes", () => {
  const w = world();
  w.write(["vault"]);
  const before = tree(w.home);
  for (const flags of [["--dryrun"], ["--manifest"], ["--manifest", "--dry-run"]]) {
    const run = w.sk("sync", ...flags);
    assert.equal(run.status, 2, flags.join(" "));
    assert.match(run.stderr, /usage: sync \[--dry-run\]/);
  }
  assert.equal(tree(w.home), before);
});

test("a link the user put where sync's link was is theirs, even after the skill leaves the manifest", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const mine = join(w.home, "mine");
  mkdirSync(mine);
  writeFileSync(join(mine, "SKILL.md"), "mine\n");
  const path = join(w.home, ".claude", "skills", "security:vault");
  rmSync(path);
  symlinkSync(mine, path);
  w.write([]);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readlinkSync(path), mine);
  assert.doesNotMatch(run.stdout, /remove .*\.claude/);
  assert.match(run.stdout, /did remove .*\.codex\/skills\/security:vault/);
});

test("a file git ignores does not make a new version, and a linked file's content does", () => {
  const w = world();
  const vault = join(w.lib, "security", "vault");
  writeFileSync(join(w.lib, ".gitignore"), "__pycache__/\n");
  const outside = join(w.home, "..", "shared.md");
  writeFileSync(outside, "one\n");
  symlinkSync(outside, join(vault, "shared.md"));
  execFileSync("git", ["-C", w.lib, "add", "-A"]);
  execFileSync("git", ["-C", w.lib, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "link"]);
  w.write(["vault"]);
  w.sk("sync");
  const digest = () => w.locked("security:vault").digest;
  const first = digest();

  mkdirSync(join(vault, "__pycache__"));
  writeFileSync(join(vault, "__pycache__", "a.pyc"), "x");
  assert.match(w.sk("sync").stdout, /: 0 change\(s\), 0 skipped, 0 receipt\(s\)/);
  assert.equal(digest(), first);

  writeFileSync(outside, "two\n");
  assert.match(w.sk("sync").stdout, /did stamp security:vault/);
  assert.notEqual(digest(), first);
});

test("a manifest that is a link stays a link, untouched, and its lock file sits beside the real file", () => {
  const w = world();
  const kept = join(w.home, "dotfiles", "manifest.json");
  const text = JSON.stringify({ version: 1, skills: { vault: { tier: "core", owner: "me" } } });
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(kept, text);
  mkdirSync(dirname(w.manifest), { recursive: true });
  symlinkSync(kept, w.manifest);
  assert.equal(w.sk("sync").status, 0);
  assert.equal(readlinkSync(w.manifest), kept);
  assert.equal(readFileSync(kept, "utf8"), text);
  assert.equal(JSON.parse(readFileSync(join(w.home, "dotfiles", "manifest.lock.json"), "utf8")).skills["security:vault"].version, w.head);
});

test("a manifest an earlier sk stamped hands its stamps to the lock file, with no receipt for a skill that did not change", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const lock = w.locked("security:vault");
  mkdirSync(dirname(w.manifest), { recursive: true });
  writeFileSync(w.manifest, JSON.stringify({ version: 1, skills: { vault: { tier: "always-on", path: lock.path, version: lock.version, dirty: lock.dirty, digest: lock.digest } } }));
  execFileSync("rm", [join(w.home, ".sk", "config.lock.json")]);
  const run = w.sk("sync");
  assert.match(run.stdout, /: 0 change\(s\), 0 skipped, 0 receipt\(s\)/);
  assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")).skills.vault, { tier: "always-on" });
  assert.equal(w.locked("security:vault").digest, lock.digest);
});

test("--json lists the plan, and --manifest picks the file", () => {
  const w = world();
  const file = join(w.home, "other.json");
  writeFileSync(file, JSON.stringify({ version: 1, skills: { commit: { tier: "domain" } } }));
  const run = w.sk("sync", "--dry-run", "--json", "--manifest", file);
  assert.equal(run.status, 0, run.stderr);
  const plan = JSON.parse(run.stdout);
  assert.equal(plan.dryRun, true);
  assert.deepEqual(plan.links.map((l) => l.skill), Array(6).fill("git:commit"));
  assert.equal(plan.identical, true);
  assert.equal(plan.stamps[0].to, w.head);
});

test("a folder sync cannot write to stops it with a message, and the next run finishes the job", () => {
  const w = world();
  w.write(["vault"]);
  const codex = join(w.home, ".codex");
  mkdirSync(codex);
  chmodSync(codex, 0o555);
  const stopped = w.sk("sync");
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /sync stopped part way: EACCES/);
  chmodSync(codex, 0o755);
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  w.write([]);
  w.sk("sync");
  assert.deepEqual(readdirSync(join(w.home, ".claude", "skills")), []);
  assert.deepEqual(readdirSync(join(codex, "skills")), []);
});

test("a dangling link the manifest says to keep stays", () => {
  const w = world();
  const claude = join(w.home, ".claude", "skills");
  mkdirSync(claude, { recursive: true });
  symlinkSync("/Volumes/away/terminal-browser", join(claude, "terminal-browser"));
  symlinkSync("/Volumes/away/other", join(claude, "other"));
  mkdirSync(dirname(w.manifest), { recursive: true });
  writeFileSync(w.manifest, JSON.stringify({ version: 1, skills: {}, keep: ["terminal-browser"] }));
  assert.equal(w.sk("sync", "--prune").status, 0);
  assert.deepEqual(readdirSync(claude), ["terminal-browser"]);
});

test("a different skill under a manifest name in a folder an agent also reads is reported, and the run says the agents differ", () => {
  const w = world();
  w.write(["vault", "commit"]);
  const shared = join(w.home, ".agents", "skills", "security:vault");
  mkdirSync(shared, { recursive: true });
  writeFileSync(join(shared, "SKILL.md"), "an older copy\n");
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  for (const agent of ["codex", "opencode", "cursor", "copilot", "grok"]) assert.match(run.stdout, new RegExp(`${agent} also finds a different security:vault at .*\\.agents/skills/security:vault`));
  assert.match(run.stdout, /Not the same in every agent: 0 skipped, 5 other copies under a manifest name/);
  assert.equal(readFileSync(join(shared, "SKILL.md"), "utf8"), "an older copy\n");
  execFileSync("rm", ["-r", shared]);
  assert.match(w.sk("sync").stdout, /Reachable: claude 2, codex 2, opencode 2, cursor 2, copilot 2, grok 2\. Every agent gets the same skills/);
});

test("an agent taken out of the manifest's \"agents\" loses sync's links and keeps everything else", () => {
  const w = world();
  w.write(["vault"]);
  w.sk("sync");
  const cursor = join(w.home, ".cursor", "skills");
  mkdirSync(join(cursor, "mine"));
  mkdirSync(dirname(w.manifest), { recursive: true });
  writeFileSync(w.manifest, JSON.stringify({ version: 1, agents: ["claude"], skills: { vault: { tier: "core" } } }));
  const run = w.sk("sync");
  assert.match(run.stdout, /did remove .*\.cursor\/skills\/security-vault -> .* \(that agent is not in the manifest\)/);
  assert.deepEqual(readdirSync(cursor), ["mine"]);
  assert.deepEqual(readdirSync(join(w.home, ".codex", "skills")), []);
  assert.deepEqual(readdirSync(join(w.home, ".claude", "skills")), ["security:vault"]);
  assert.match(w.sk("sync").stdout, /: 0 change\(s\)/);
});

test("init --hooks changes no file when one of them cannot be read, and keeps what the user put before sk", () => {
  const w = world();
  const claude = join(w.home, ".claude", "settings.json");
  const codex = join(w.home, ".codex", "hooks.json");
  mkdirSync(dirname(claude), { recursive: true });
  mkdirSync(dirname(codex), { recursive: true });
  const mine = { hooks: { PostToolUse: [{ matcher: "Skill", hooks: [{ type: "command", command: "SK_STATE=/custom/state /old/node /old/place/sk.mjs hook claude" }] }] } };
  writeFileSync(claude, JSON.stringify(mine));
  writeFileSync(codex, '{ // my note\n "hooks": {} }');
  const stopped = w.sk("init", "--hooks");
  assert.equal(stopped.status, 2);
  assert.match(stopped.stderr, /hooks\.json is not plain JSON .*No hooks file was changed/);
  assert.equal(readFileSync(claude, "utf8"), JSON.stringify(mine));
  assert.equal(readFileSync(codex, "utf8"), '{ // my note\n "hooks": {} }');

  writeFileSync(codex, JSON.stringify({ hooks: {} }));
  assert.equal(w.sk("init", "--hooks").status, 0);
  const after = JSON.parse(readFileSync(claude, "utf8")).hooks;
  assert.equal(after.PostToolUse.length, 1);
  assert.match(after.PostToolUse[0].hooks[0].command, /^SK_STATE=\/custom\/state \S+ \S+sk\.js hook claude$/);
  assert.doesNotMatch(after.PostToolUse[0].hooks[0].command, /\/old\//);
  assert.equal(after.UserPromptExpansion.length, 1);
  assert.match(w.sk("init", "--hooks").stdout, /sk's hooks are already in .*settings\.json/);

  // A command that wraps sk is the user's: init adds its own entry beside it and leaves that one alone.
  for (const wrapped of ["timeout 5 sk hook codex", "cd /x && sk hook codex", "env SK_STATE=/x sk hook codex", "mytool --flag sk hook codex"]) {
    writeFileSync(codex, JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: wrapped }] }] } }));
    assert.equal(w.sk("init", "--hooks").status, 0);
    const groups = JSON.parse(readFileSync(codex, "utf8")).hooks.UserPromptSubmit;
    assert.deepEqual([groups.length, groups[0].hooks[0].command], [2, wrapped], wrapped);
  }
});

test("a harness's own entries are never read, counted or touched: dot folders, and anything that is not sync's link", () => {
  const w = world();
  w.write(["vault"]);
  const codex = join(w.home, ".codex", "skills");
  mkdirSync(join(codex, ".system", "vault"), { recursive: true });
  writeFileSync(join(codex, ".system", "vault", "SKILL.md"), "built in\n");
  mkdirSync(join(codex, "plugin-skill"));
  symlinkSync("/nowhere/at/all", join(codex, "someone-elses-dangling-link"));
  const before = tree(join(codex, ".system"));
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Reachable: claude 1, codex 1, opencode 1, cursor 1, copilot 1, grok 1\. Every agent gets the same skills/);
  assert.equal(tree(join(codex, ".system")), before);
  assert.deepEqual(readdirSync(codex), [".system", "plugin-skill", "security:vault", "someone-elses-dangling-link"]);
  w.write([]);
  w.sk("sync");
  assert.deepEqual(readdirSync(codex), [".system", "plugin-skill", "someone-elses-dangling-link"]);
});

test("a stamped manifest keeps its path when that is what tells two skills of one name apart", () => {
  const w = world({ "security/vault": "Vault", "git/commit": "Commit", "other/vault": "Other vault" });
  mkdirSync(dirname(w.manifest), { recursive: true });
  writeFileSync(w.manifest, JSON.stringify({ version: 1, skills: { vault: { tier: "core", path: "other/vault", version: "x", dirty: false, digest: "y" }, commit: { tier: "core", path: "git/commit", version: "x", dirty: false, digest: "y" } } }));
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")).skills, { vault: { tier: "core", path: "other/vault" }, commit: { tier: "core" } });
  const again = w.sk("sync");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /: 0 change\(s\)/);
  assert.equal(realpathSync(join(w.home, ".claude", "skills", "other:vault")), join(w.lib, "other", "vault"));
});
