// A GitHub page link to a folder or a SKILL.md is a repository, a branch and a path.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openSkillRepository, parseRepositoryTarget } from "../src/skill-fetch.ts";

test("a GitHub tree or blob link names the repository, the branch and the folder", () => {
  const repo = "https://github.com/acme/skills.git";
  assert.deepEqual(parseRepositoryTarget("https://github.com/acme/skills/tree/master/socratic-tutor"), { repo, github: "acme/skills", ref: "master", path: "socratic-tutor" });
  assert.deepEqual(parseRepositoryTarget("https://github.com/acme/skills/blob/main/cat/tool/SKILL.md"), { repo, github: "acme/skills", ref: "main", path: "cat/tool" });
  assert.deepEqual(parseRepositoryTarget("https://github.com/acme/skills/tree/v1.2/"), { repo, github: "acme/skills", ref: "v1.2" });
  assert.deepEqual(parseRepositoryTarget("https://github.com/acme/skills/tree/main/my%20skill?plain=1#top"), { repo, github: "acme/skills", ref: "main", path: "my skill" });
  // The forms that worked before stay as they were.
  assert.deepEqual(parseRepositoryTarget("https://github.com/acme/skills"), { repo, github: "acme/skills" });
  assert.deepEqual(parseRepositoryTarget("acme/skills"), { repo, github: "acme/skills" });
});

test("a link to a folder lists only the skills in it, from that branch", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-links-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Found now: the test empties PATH below, and the fixture server still shows files with git.
  const gitBin = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim() + "/git";
  const git = (...args: string[]) => execFileSync(gitBin, ["-C", root, ...args], { encoding: "utf8" });
  for (const name of ["teach/socratic-tutor", "teach/quiz", "other/notes"]) {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "SKILL.md"), `---\nname: ${name.split("/")[1]}\ndescription: x\n---\n`);
  }
  git("init", "-q", "--initial-branch=master");
  git("add", ".");
  git("-c", "user.name=F", "-c", "user.email=f@example.invalid", "commit", "-qm", "f");
  const commit = git("rev-parse", "HEAD").trim();
  const tree = git("ls-tree", "-rz", "HEAD").split("\0").filter(Boolean).map((row) => {
    const tab = row.indexOf("\t");
    const [mode, type, sha] = row.slice(0, tab).split(" ");
    return { mode, type, sha, path: row.slice(tab + 1) };
  });
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url ?? "");
    asked.push(path);
    if (path === "/repos/acme/skills/git/matching-refs/heads/feature") return res.end(JSON.stringify([{ ref: "refs/heads/feature/x" }]));
    if (["/repos/acme/skills/commits/master", "/repos/acme/skills/commits/feature/x"].includes(path)) return res.end(JSON.stringify({ sha: commit }));
    if (path === `/repos/acme/skills/git/trees/${commit}?recursive=1`) return res.end(JSON.stringify({ truncated: false, tree }));
    const prefix = `/acme/skills/${commit}/`;
    if (path.startsWith(prefix)) return res.end(execFileSync(gitBin, ["-C", root, "show", `${commit}:${path.slice(prefix.length)}`]));
    res.statusCode = 404;
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await new Promise<void>((done) => server.once("listening", done));
  t.after(() => server.close());
  const address = server.address();
  if (!address || typeof address === "string") throw Error("no port");
  const old = { PATH: process.env.PATH, SK_GITHUB_API_URL: process.env.SK_GITHUB_API_URL, SK_GITHUB_RAW_URL: process.env.SK_GITHUB_RAW_URL };
  try {
    // No git on PATH: sk reads the repository through GitHub's API, here the fixture server.
    process.env.PATH = "";
    process.env.SK_GITHUB_API_URL = process.env.SK_GITHUB_RAW_URL = `http://127.0.0.1:${address.port}`;
    const one = await openSkillRepository("https://github.com/acme/skills/tree/master/teach/socratic-tutor");
    t.after(one.cleanup);
    assert.deepEqual([one.ref, one.commit, one.skills.map((s) => s.path)], ["master", commit, ["teach/socratic-tutor"]]);
    assert.ok(asked.includes("/repos/acme/skills/commits/master"));
    const slash = await openSkillRepository("https://github.com/acme/skills/tree/feature/x/teach/quiz");
    t.after(slash.cleanup);
    assert.deepEqual([slash.ref, slash.skills.map(s => s.path)], ["feature/x", ["teach/quiz"]]);
    const folder = await openSkillRepository("https://github.com/acme/skills/tree/master/teach");
    t.after(folder.cleanup);
    assert.deepEqual(folder.skills.map((s) => s.path).sort(), ["teach/quiz", "teach/socratic-tutor"]);
    await assert.rejects(openSkillRepository("https://github.com/acme/skills/tree/master/nope"), /no skill in nope of acme\/skills/);
  } finally {
    for (const [key, value] of Object.entries(old)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
