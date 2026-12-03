import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openSkillRepository, repositoryHead } from "../src/skill-fetch.ts";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "sk-fetch-test-"));
  const run = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  function file(path: string, value: string | Buffer) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  const skill = (name: string) => `---\nname: ${name}\ndescription: Use ${name} to check imports.\n---\nBody\n`;
  file(".claude-plugin/marketplace.json", JSON.stringify({ plugins: [{ name: "tools", source: "./", skills: ["./skills/pdf"] }] }));
  file("skills/pdf/SKILL.md", skill("pdf"));
  file("skills/pdf/references/guide.md", "An exact reference.\r\n");
  file("skills/pdf/assets/data.bin", Buffer.from([0, 1, 2, 255]));
  file("skills/pdf/scripts/run", "#!/bin/sh\nprintf 'ok\\n'\n");
  chmodSync(join(root, "skills/pdf/scripts/run"), 0o755);
  symlinkSync("../references/guide.md", join(root, "skills/pdf/scripts/guide"));
  file("skills/loose/SKILL.md", skill("loose"));
  file(".agents/skills/contributor/SKILL.md", skill("contributor"));
  file("tests/fixture/SKILL.md", skill("fixture"));
  run("init", "-q", "--initial-branch=main");
  run("add", ".");
  run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "fixture");
  return { root, run, file, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function snapshot(root: string) {
  const rows: unknown[] = [];
  function walk(dir: string) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name), stat = lstatSync(path), local = relative(root, path);
      if (stat.isDirectory()) walk(path);
      else rows.push(stat.isSymbolicLink() ? [local, "link", readlinkSync(path)] : [local, stat.mode & 0o777, readFileSync(path).toString("base64")]);
    }
  }
  walk(root);
  return rows;
}

test("Git and pinned GitHub fallback return the same whole skill with file modes and links", async t => {
  const source = fixture();
  t.after(source.cleanup);
  const git = await openSkillRepository(source.root);
  t.after(git.cleanup);
  assert.deepEqual(git.skills.map(s => [s.name, s.path, s.group]), [["pdf", "skills/pdf", "tools"]]);
  const [picked] = await git.checkout(["skills/pdf"]);
  assert.ok(existsSync(join(picked.dir, "references/guide.md")));
  assert.ok(!existsSync(join(picked.dir, ".git")));
  assert.equal(await repositoryHead(source.root, "main"), git.commit);
  const paths = source.run("ls-tree", "-rz", "HEAD").split("\0").filter(Boolean).map(row => {
    const tab = row.indexOf("\t");
    const [mode, type, sha] = row.slice(0, tab).split(" ");
    return { mode, type, sha, path: row.slice(tab + 1) };
  });
  const requested: string[] = [];
  const gitEnvironment = { ...process.env };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url ?? "");
    requested.push(path);
    if (path === "/repos/example/skills/commits/HEAD") return res.end(JSON.stringify({ sha: git.commit }));
    if (path === `/repos/example/skills/git/trees/${git.commit}?recursive=1`) return res.end(JSON.stringify({ truncated: false, tree: paths }));
    const prefix = `/example/skills/${git.commit}/`;
    if (path.startsWith(prefix)) {
      try { return res.end(execFileSync("git", ["-C", source.root, "show", `${git.commit}:${path.slice(prefix.length)}`], { env: gitEnvironment, stdio: ["pipe", "pipe", "pipe"] })); } catch {}
    }
    res.statusCode = 404;
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const address = server.address();
  if (!address || typeof address === "string") throw Error("fixture server has no port");
  const old = { PATH: process.env.PATH, SK_GITHUB_API_URL: process.env.SK_GITHUB_API_URL, SK_GITHUB_RAW_URL: process.env.SK_GITHUB_RAW_URL };
  try {
    process.env.PATH = "";
    process.env.SK_GITHUB_API_URL = `http://127.0.0.1:${address.port}`;
    process.env.SK_GITHUB_RAW_URL = process.env.SK_GITHUB_API_URL;
    const fallback = await openSkillRepository("example/skills");
    t.after(fallback.cleanup);
    assert.equal(fallback.commit, git.commit);
    assert.deepEqual(fallback.skills, git.skills);
    const [downloaded] = await fallback.checkout(["skills/pdf"]);
    assert.deepEqual(snapshot(downloaded.dir), snapshot(picked.dir));
    assert.ok(requested.some(path => path.includes(`/git/trees/${git.commit}?recursive=1`)));
    assert.ok(requested.filter(path => path.startsWith("/example/skills/")).every(path => path.startsWith(`/example/skills/${git.commit}/`)));
    await assert.rejects(openSkillRepository("https://example.invalid/repo"), /install git/);
  } finally {
    for (const [key, value] of Object.entries(old)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("repository skill listing follows manifests, then skills folders, root and ordinary categories", async t => {
  const source = fixture();
  t.after(source.cleanup);
  const all = await openSkillRepository(source.root, { allPaths: true });
  t.after(all.cleanup);
  assert.deepEqual(all.skills.map(s => s.name).sort(), ["contributor", "fixture", "loose", "pdf"]);
  source.file(".claude-plugin/marketplace.json", JSON.stringify({ plugins: [{ name: "tools", source: "./" }] }));
  source.run("add", ".");
  source.run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "default directory");
  const standard = await openSkillRepository(source.root);
  t.after(standard.cleanup);
  assert.deepEqual(standard.skills.map(s => s.name), ["loose", "pdf"]);
  await assert.rejects(standard.checkout(["absent"]), /unknown skill path/);
  const before = standard.commit;
  const old = await openSkillRepository(source.root, { ref: before });
  t.after(old.cleanup);
  assert.equal(old.commit, before);
});

test("skill links cannot escape the selected skill", async t => {
  const source = fixture();
  t.after(source.cleanup);
  symlinkSync("../../../.git/config", join(source.root, "skills/pdf/escape"));
  source.run("add", ".");
  source.run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "unsafe link");
  const repository = await openSkillRepository(source.root);
  t.after(repository.cleanup);
  await assert.rejects(repository.checkout(["skills/pdf"]), /link outside its folder/);
});

test("a root skill and category skills use their complete tracked directory", async t => {
  const source = fixture();
  t.after(source.cleanup);
  rmSync(join(source.root, ".claude-plugin"), { recursive: true });
  rmSync(join(source.root, "skills"), { recursive: true });
  source.file("security/vault/SKILL.md", "---\nname: vault\ndescription: Retrieve a saved key.\n---\n");
  source.file("security/vault/scripts/read", "fixture bytes\n");
  source.run("add", "-A");
  source.run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "categories");
  const categories = await openSkillRepository(source.root);
  t.after(categories.cleanup);
  assert.deepEqual(categories.skills.map(s => s.path), ["security/vault"]);
  const [vault] = await categories.checkout(["security/vault"]);
  assert.equal(readFileSync(join(vault.dir, "scripts/read"), "utf8"), "fixture bytes\n");
  source.file("SKILL.md", "---\nname: root-skill\ndescription: Read the root.\n---\n");
  source.run("add", "-A");
  source.run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "root");
  const root = await openSkillRepository(source.root);
  t.after(root.cleanup);
  assert.deepEqual(root.skills.map(s => s.path), ["."]);
  const [whole] = await root.checkout(["."]);
  assert.ok(existsSync(join(whole.dir, "security/vault/scripts/read")));
  assert.ok(!existsSync(join(whole.dir, ".git")));
});

test("truncated GitHub trees require Git instead of offering a partial skill list", async t => {
  const commit = "1".repeat(40);
  const server = createServer((req, res) => {
    res.end(JSON.stringify(req.url?.includes("/commits/") ? { sha: commit } : { truncated: true, tree: [] }));
  });
  server.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const address = server.address();
  if (!address || typeof address === "string") throw Error("fixture server has no port");
  const path = process.env.PATH, api = process.env.SK_GITHUB_API_URL;
  try {
    process.env.PATH = "";
    process.env.SK_GITHUB_API_URL = `http://127.0.0.1:${address.port}`;
    await assert.rejects(openSkillRepository("example/skills"), /tree is truncated; install git/);
  } finally {
    if (path === undefined) delete process.env.PATH; else process.env.PATH = path;
    if (api === undefined) delete process.env.SK_GITHUB_API_URL; else process.env.SK_GITHUB_API_URL = api;
  }
});

test("built CLI installs identical Git and GitHub imports including origin, modes and links through sync", async t => {
  const source = fixture();
  t.after(source.cleanup);
  const commit = source.run("rev-parse", "HEAD").trim();
  const entries = source.run("ls-tree", "-rz", "HEAD").split("\0").filter(Boolean).map(row => {
    const tab = row.indexOf("\t");
    const [mode, type, sha] = row.slice(0, tab).split(" ");
    return { mode, type, sha, path: row.slice(tab + 1) };
  });
  const requests: string[] = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url ?? "");
    requests.push(path);
    if (path === "/repos/example/skills/commits/HEAD" || path === `/repos/example/skills/commits/${commit}`) return res.end(JSON.stringify({ sha: commit }));
    if (path === `/repos/example/skills/git/trees/${commit}?recursive=1`) return res.end(JSON.stringify({ truncated: false, tree: entries }));
    const prefix = `/example/skills/${commit}/`;
    if (path.startsWith(prefix)) {
      try { return res.end(execFileSync("git", ["-C", source.root, "show", `${commit}:${path.slice(prefix.length)}`], { stdio: ["pipe", "pipe", "pipe"] })); } catch {}
    }
    res.statusCode = 404;
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const address = server.address();
  if (!address || typeof address === "string") throw Error("fixture server has no port");
  const temporary = mkdtempSync(join(tmpdir(), "sk-cli-fetch-test-"));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const githubURL = `http://127.0.0.1:${address.port}`;
  const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
  const gitExecPath = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
  const gitCore = join(gitExecPath, "git");
  const gitExecutable = existsSync(gitCore) ? gitCore : process.env.PATH?.split(delimiter).map(path => join(path, "git")).find(path => existsSync(path));
  assert.ok(gitExecutable, "fixture requires Git for the Git import route");
  function disposable(name: string, withGit: boolean) {
    const root = join(temporary, name), home = join(root, "home"), work = join(root, "project"), bin = join(root, "bin");
    for (const dir of [home, work, bin]) mkdirSync(dir, { recursive: true });
    symlinkSync(process.execPath, join(bin, "node"));
    if (withGit) symlinkSync(gitExecutable!, join(bin, "git"));
    const env: NodeJS.ProcessEnv = {
      HOME: home, USERPROFILE: home, PATH: bin, TERM: "dumb", NO_COLOR: "1",
      SK_MANIFEST: join(home, "manifest.json"), SK_STATE: join(home, "state"), SK_DATA: join(home, "data"), SKILLS_HOME: join(home, "library"),
      GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
      // A linked git looks for its helpers beside the link; Apple's git keeps them only in its own exec path.
      ...(withGit ? { GIT_EXEC_PATH: gitExecPath } : {}),
      GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: "url." + pathToFileURL(source.root).href + ".insteadOf", GIT_CONFIG_VALUE_0: "https://github.com/example/skills.git",
      GIT_CONFIG_KEY_1: "protocol.file.allow", GIT_CONFIG_VALUE_1: "always",
      SK_GITHUB_API_URL: githubURL, SK_GITHUB_RAW_URL: githubURL, TMPDIR: root,
    };
    async function run(args: string[]) {
      const child = spawn(process.execPath, [cli, ...args], { cwd: work, env, stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
      let output = "";
      child.stdout.on("data", chunk => { output += chunk; });
      child.stderr.on("data", chunk => { output += chunk; });
      const status = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
      assert.equal(status, 0, output);
      return output;
    }
    return { home, installed: join(home, "library/pdf"), run };
  }
  const git = disposable("git", true), fallback = disposable("github", false);
  const args = ["add", "example/skills", "--skill", "pdf", "--ref", commit, "--tier", "core"];
  assert.match(await git.run(args), /Imported pdf/);
  assert.equal(requests.length, 0, "Git route must use the Git repository");
  const prompt = await fallback.run(["use", "example/skills@pdf", "--out"]);
  const saved = / lines to (.+)\. Read all of it/.exec(prompt);
  assert.ok(saved, prompt);
  const body = readFileSync(saved[1], "utf8");
  assert.match(body, /<SKILL.md>/);
  const support = /Supporting files for this skill were downloaded to:\n([^\n]+)/.exec(body);
  assert.ok(support, body);
  assert.deepEqual(readFileSync(join(support[1], "scripts/run")), readFileSync(join(source.root, "skills/pdf/scripts/run")));
  assert.deepEqual(readdirSync(fallback.home), [], "on-demand use changed the home");
  assert.match(await fallback.run(args), /Imported pdf/);
  const installed = snapshot(git.installed);
  assert.deepEqual(snapshot(fallback.installed), installed);
  const origin = JSON.parse(readFileSync(join(git.installed, ".sk-origin.json"), "utf8"));
  assert.equal(origin.repo, "https://github.com/example/skills.git");
  assert.equal(origin.commit, commit);
  assert.equal(origin.ref, commit);
  assert.equal(lstatSync(join(git.installed, ".sk-origin.json")).mode & 0o777, 0o600);
  assert.ok(lstatSync(join(fallback.installed, "scripts/guide")).isSymbolicLink());
  assert.equal(lstatSync(join(fallback.installed, "scripts/run")).mode & 0o777, 0o755);
  await git.run(["sync"]);
  await fallback.run(["sync"]);
  assert.deepEqual(snapshot(git.installed), installed);
  assert.deepEqual(snapshot(fallback.installed), installed);
  assert.deepEqual(snapshot(join(git.home, ".codex/skills/pdf")), snapshot(join(fallback.home, ".codex/skills/pdf")));
  assert.deepEqual(snapshot(join(git.home, ".claude/skills/pdf")), snapshot(join(fallback.home, ".claude/skills/pdf")));
  assert.ok(requests.some(path => path === `/repos/example/skills/git/trees/${commit}?recursive=1`));
  assert.ok(requests.filter(path => path.startsWith("/example/skills/")).every(path => path.startsWith(`/example/skills/${commit}/`)));
});
