// A GitLab page link, on gitlab.com or a self-hosted GitLab, is a project of any depth, a branch and a path.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openSkillRepository, parseRepositoryTarget } from "../src/skill-fetch.ts";

test("a GitLab tree or blob link names the project, the branch and the folder", () => {
  const repo = "https://git.corp.example/team/ai/skills.git";
  assert.deepEqual(parseRepositoryTarget("https://git.corp.example/team/ai/skills/-/tree/main/skills/qa?ref_type=heads"), { repo, github: undefined, ref: "main", path: "skills/qa" });
  assert.deepEqual(parseRepositoryTarget("https://git.corp.example/team/ai/skills/-/blob/main/skills/qa/mutation-testing/SKILL.md"), { repo, github: undefined, ref: "main", path: "skills/qa/mutation-testing" });
  assert.deepEqual(parseRepositoryTarget("https://gitlab.com/acme/skills/-/tree/v1.2"), { repo: "https://gitlab.com/acme/skills.git", github: undefined, ref: "v1.2" });
  // A path that itself holds a "/-/" stays part of the path.
  assert.deepEqual(parseRepositoryTarget("https://gitlab.com/acme/skills/-/tree/main/a/-/b"), { repo: "https://gitlab.com/acme/skills.git", github: undefined, ref: "main", path: "a/-/b" });
  // A plain project URL is cloned as it is, which GitLab accepts.
  assert.deepEqual(parseRepositoryTarget("https://gitlab.com/acme/sub/skills"), { repo: "https://gitlab.com/acme/sub/skills", github: undefined });
  assert.deepEqual(parseRepositoryTarget("HTTPS://GitLab.com/acme/skills/-/tree/main"), { repo: "https://gitlab.com/acme/skills.git", github: undefined, ref: "main" });
  assert.throws(() => parseRepositoryTarget("https://gitlab.com/acme/skills/-/tree/main/100%"), /malformed %-escape/);
});

test("a GitLab folder link installs only the skills in it, from that branch", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-gitlab-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work");
  const git = (...args: string[]) => execFileSync("git", ["-C", work, ...args], { encoding: "utf8" });
  for (const name of ["skills/qa/mutation-testing", "skills/qa/flaky", "skills/arch/mocking"]) {
    mkdirSync(join(work, name), { recursive: true });
    writeFileSync(join(work, name, "SKILL.md"), `---\nname: ${name.split("/").at(-1)}\ndescription: x\n---\n`);
  }
  git("init", "-q", "--initial-branch=main");
  git("add", ".");
  git("-c", "user.name=F", "-c", "user.email=f@example.invalid", "commit", "-qm", "f");
  // The project sits three groups deep on a host of its own; git's insteadOf maps that host to a local bare copy.
  execFileSync("git", ["clone", "-q", "--bare", work, join(root, "host/team/ai/skills.git")]);
  const config = join(root, "gitconfig");
  writeFileSync(config, `[url "file://${root}/host/"]\n\tinsteadOf = https://git.corp.example/\n[uploadpack]\n\tallowFilter = true\n`);
  const old = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = config;
  t.after(() => { if (old === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = old; });

  const folder = await openSkillRepository("https://git.corp.example/team/ai/skills/-/tree/main/skills/qa?ref_type=heads");
  t.after(folder.cleanup);
  assert.deepEqual(folder.skills.map(s => s.path).sort(), ["skills/qa/flaky", "skills/qa/mutation-testing"]);
  const one = await openSkillRepository("https://git.corp.example/team/ai/skills/-/blob/main/skills/arch/mocking/SKILL.md");
  t.after(one.cleanup);
  const [picked] = await one.checkout(one.skills.map(s => s.path));
  assert.equal(picked.name, "mocking");
  await assert.rejects(openSkillRepository("https://git.corp.example/team/ai/skills/-/tree/main/nope"), /no skill in nope/);

  // The CLI takes the link as GitLab's UI copies it, query included, and still refuses one carrying credentials.
  const home = join(root, "home"), library = join(root, "library");
  mkdirSync(home);
  mkdirSync(join(home, ".sk"));
  writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, sources: [{ name: "library", dir: library }], agents: ["claude"] }));
  const env = { PATH: process.env.PATH, HOME: home, SK_HOME: join(home, ".sk"), SKILLS_HOME: library, SK_TELEMETRY: "off", SK_CLAUDE_BIN: "/usr/bin/false", GIT_CONFIG_GLOBAL: config };
  const sk = (...args: string[]) => spawnSync(process.execPath, [new URL("../dist/sk.js", import.meta.url).pathname, ...args], { encoding: "utf8", env, cwd: home, input: "" });
  const added = sk("add", "https://git.corp.example/team/ai/skills/-/tree/main/skills/qa/mutation-testing?ref_type=heads");
  assert.equal(added.status, 0, added.stderr + added.stdout);
  assert.ok(existsSync(join(library, "mutation-testing", "SKILL.md")));
  const secret = sk("add", "https://me:token@git.corp.example/team/ai/skills/-/tree/main/skills/qa/flaky");
  assert.notEqual(secret.status, 0);
  assert.match(secret.stderr, /without credentials/);
});

test("a host that wants a login over HTTPS is fetched over SSH with the user's own key, and keeps one origin", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-gitlab-ssh-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work");
  mkdirSync(join(work, "skills/qa/mutation-testing"), { recursive: true });
  writeFileSync(join(work, "skills/qa/mutation-testing/SKILL.md"), "---\nname: mutation-testing\ndescription: x\n---\n");
  const git = (...args: string[]) => execFileSync("git", ["-C", work, ...args], { encoding: "utf8" });
  git("init", "-q", "--initial-branch=main");
  git("add", ".");
  git("-c", "user.name=F", "-c", "user.email=f@example.invalid", "commit", "-qm", "f");
  execFileSync("git", ["clone", "-q", "--bare", work, join(root, "host/team/ai/skills.git")]);
  // HTTPS answers 401, as a private GitLab does without a login, and 404 under /missing/. It runs in its own process: sk's git calls block this one. It writes the port as plain text: console.log colors a number when the test runner forces color.
  const server = spawn(process.execPath, ["-e", `require("http").createServer((q, s) => { if (q.url.includes("/missing/")) { s.writeHead(404); return s.end(); } s.writeHead(401, { "WWW-Authenticate": "Basic realm=x" }); s.end(); }).listen(0, "127.0.0.1", function () { process.stdout.write(String(this.address().port)); });`]);
  t.after(() => server.kill());
  const port = await new Promise<string>(done => server.stdout.once("data", data => done(String(data).trim())));
  // git@git.corp.example: stands for the SSH remote, and reaches the bare copy.
  const config = join(root, "gitconfig");
  const ssh = `[url "file://${root}/host/"]\n\tinsteadOf = git@git.corp.example:\n[uploadpack]\n\tallowFilter = true\n`;
  writeFileSync(config, `[url "http://127.0.0.1:${port}/"]\n\tinsteadOf = https://git.corp.example/\n` + ssh);
  const home = join(root, "home"), library = join(root, "library");
  mkdirSync(join(home, ".sk"), { recursive: true });
  writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, sources: [{ name: "library", dir: library }], agents: ["claude"] }));
  const env = { PATH: process.env.PATH, HOME: home, SK_HOME: join(home, ".sk"), SKILLS_HOME: library, SK_TELEMETRY: "off", SK_CLAUDE_BIN: "/usr/bin/false", GIT_CONFIG_GLOBAL: config };
  const sk = (...args: string[]) => spawnSync(process.execPath, [new URL("../dist/sk.js", import.meta.url).pathname, ...args], { encoding: "utf8", env, cwd: home, input: "" });

  const added = sk("add", "https://git.corp.example/team/ai/skills/-/blob/main/skills/qa/mutation-testing/SKILL.md");
  assert.equal(added.status, 0, added.stderr + added.stdout);
  assert.ok(existsSync(join(library, "mutation-testing", "SKILL.md")));
  // Every later fetch makes the same choice again.
  const outdated = sk("outdated");
  assert.equal(outdated.status, 0, outdated.stderr + outdated.stdout);
  assert.match(outdated.stdout, /mutation-testing up to date/);

  // Neither transport reaches it: the SSH half says why, not git's stock hint.
  const gone = sk("add", "https://git.corp.example/team/ai/gone/-/tree/main");
  assert.notEqual(gone.status, 0);
  assert.match(gone.stderr, /over SSH as git@git\.corp\.example:team\/ai\/gone\.git: .*does not appear to be a git repository.*may not exist/);
  // A missing repository is not a login, even with 403 in its path.
  const missing = sk("add", "https://git.corp.example/missing/403/skills/-/tree/main");
  assert.notEqual(missing.status, 0);
  assert.doesNotMatch(missing.stderr, /over SSH/);
  // A ref is never an option to git.
  const option = sk("add", "https://git.corp.example/team/ai/skills/-/tree/--upload-pack=touch%20pwned/skills");
  assert.match(option.stderr, /invalid ref --upload-pack/);
  assert.ok(!existsSync(join(home, "pwned")));

  // HTTPS opens later (a token, a credential helper): the import is still the same origin.
  writeFileSync(config, `[url "file://${root}/host/"]\n\tinsteadOf = https://git.corp.example/\n` + ssh);
  const again = sk("add", "https://git.corp.example/team/ai/skills/-/blob/main/skills/qa/mutation-testing/SKILL.md");
  assert.equal(again.status, 0, again.stderr + again.stdout);
});
