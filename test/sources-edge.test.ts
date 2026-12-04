import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test, { type TestContext } from "node:test";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const skill = "---\nname: kit\ndescription: Read the notes.\n---\n";
function put(root: string, path: string, bytes: string | Buffer) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), bytes);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "sk-edge-test-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, "home"), library = join(root, "library"), repo = join(root, "work");
  const env = {
    HOME: home, SK_HOME: join(home, ".sk"), SKILLS_HOME: library, PATH: process.env.PATH,
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", SK_TELEMETRY: "off", SK_CLAUDE_BIN: "/usr/bin/false",
  };
  put(home, ".sk/config.json", JSON.stringify({ version: 1, sources: [{ name: "library", dir: library }], agents: ["claude"] }));
  function git(cwd: string, ...args: string[]) {
    return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  }
  const config = (key: string, value: string) => git(home, "config", "--global", "--add", key, value);
  config("user.name", "Fixture");
  config("user.email", "fixture@example.invalid");
  mkdirSync(repo);
  git(repo, "init", "-qb", "main");
  put(repo, "teach/kit/SKILL.md", skill);
  put(repo, "other/SKILL.md", "---\nname: other\ndescription: Other.\n---\n");
  function commit(cwd: string) {
    git(cwd, "add", "-A");
    git(cwd, "commit", "-qm", "fixture");
    return git(cwd, "rev-parse", "HEAD");
  }
  const initial = commit(repo);
  function sk(args: string[], extra: NodeJS.ProcessEnv = {}) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: home, env: { ...env, ...extra }, encoding: "utf8", input: "" });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  function ok(args: string[], extra?: NodeJS.ProcessEnv) {
    const result = sk(args, extra);
    assert.equal(result.status, 0, result.output);
    return result.output;
  }
  const bare = (path: string) => {
    git(repo, "clone", "-q", "--bare", ".", path);
    git(path, "config", "uploadpack.allowFilter", "true");
    return pathToFileURL(path).href;
  };
  return { root, repo, home, library, env, git, config, initial, commit, bare, sk, ok };
}

test("page links select only the linked folder at the host's branch, tag or commit", t => {
  const f = fixture(t);
  f.git(f.repo, "checkout", "-qb", "feature/x");
  put(f.repo, "teach/kit/ref", "slash branch");
  const tip = f.commit(f.repo);
  f.git(f.repo, "tag", "feature", f.initial);
  f.git(f.repo, "tag", "-a", "release/v1", "-m", "release");
  const url = f.bare(join(f.root, "remote.git"));
  const hosts = [
    ["https://github.com/acme/skills.git", "https://github.com/acme/skills/tree/feature/x/teach/kit"],
    ["https://github.example.com/acme/skills.git", "https://github.example.com/acme/skills/blob/feature/x/teach/kit/SKILL.md"],
    ["https://juniper.ghe.com/acme/skills.git", "https://juniper.ghe.com/acme/skills/tree/feature%2Fx/teach/kit"],
    ["https://git.example.com/team/acme/skills.git", "https://git.example.com/team/acme/skills/-/blob/feature/x/teach/kit/SKILL.md"],
    ["https://bitbucket.org/acme/skills.git", "https://bitbucket.org/acme/skills/src/feature/x/teach/kit/"],
    ["https://forge.example.com/acme/skills.git", "https://forge.example.com/acme/skills/src/branch/feature/x/teach/kit"],
    ["https://forge.example.com/acme/skills.git", "https://forge.example.com/acme/skills/src/tag/release/v1/teach/kit"],
    ["https://forge.example.com/acme/skills.git", `https://forge.example.com/acme/skills/src/commit/${tip}/teach/kit`],
    ["https://dev.azure.com/acme/project/_git/skills", "https://dev.azure.com/acme/project/_git/skills?path=/teach/kit&version=GBfeature%2Fx"],
    ["https://dev.azure.com/acme/project/_git/skills", "https://dev.azure.com/acme/project/_git/skills?path=/teach/kit&version=GTrelease/v1"],
    ["https://dev.azure.com/acme/project/_git/skills", `https://dev.azure.com/acme/project/_git/skills?path=/teach/kit&version=GC${tip}`],
  ];
  for (const [i, [repo, link]] of hosts.entries()) {
    f.config("url." + url + ".insteadOf", repo);
    const name = "kit-" + i;
    f.ok(["add", link, "--as", name]);
    assert.equal(readFileSync(join(f.library, name, "ref"), "utf8"), "slash branch");
    assert.equal(JSON.parse(readFileSync(join(f.library, name, ".sk-origin.json"), "utf8")).repo, repo);
    assert.match(f.ok(["outdated", name]), /up to date/);
  }
  assert.ok(!existsSync(join(f.library, "other")));
});

test("overlapping page shapes use a reachable repository and its advertised refs", t => {
  const f = fixture(t);
  const remote = join(f.root, "host/acme/skills.git");
  put(f.repo, "nested/-/tree/main/teach/kit/SKILL.md", skill);
  f.commit(f.repo);
  f.git(f.repo, "branch", "branch");
  f.bare(remote);
  f.config("url." + pathToFileURL(join(f.root, "host")).href + "/.insteadOf", "https://git.example.com/");
  const prefix = "https://git.example.com/acme/skills";
  f.ok(["add", prefix + "/tree/main/nested/-/tree/main/teach/kit"]);
  const origin = JSON.parse(readFileSync(join(f.library, "kit/.sk-origin.json"), "utf8"));
  assert.equal(origin.subpath, "nested/-/tree/main/teach/kit");
  f.ok(["add", prefix + "/src/branch/teach/kit", "--as", "bb"]);
  assert.equal(JSON.parse(readFileSync(join(f.library, "bb/.sk-origin.json"), "utf8")).ref, "branch");
});

test("a missing git-lfs refuses the entire change and names the pointer", t => {
  const f = fixture(t);
  f.ok(["add", pathToFileURL(f.repo).href, "--skill", "kit"]);
  put(f.repo, "teach/kit/big.pdf", `version https://git-lfs.github.com/spec/v1\next-0-extra sha256:${"0".repeat(64)}\noid sha256:${"0".repeat(64)}\nsize 12345\n`);
  put(f.repo, "teach/kit/new", "changed");
  f.commit(f.repo);
  put(f.root, "bin/git-lfs", "#!/bin/sh\nexit 1\n");
  chmodSync(join(f.root, "bin/git-lfs"), 0o755);
  f.config("filter.lfs.required", "true");
  f.config("filter.lfs.process", "git-lfs filter-process");
  const result = f.sk(["update", "kit"], { PATH: join(f.root, "bin") + ":" + f.env.PATH });
  assert.notEqual(result.status, 0);
  assert.match(result.output, /git-lfs.*teach\/kit\/big\.pdf/);
  assert.ok(!existsSync(join(f.library, "kit/big.pdf")));
  assert.ok(!existsSync(join(f.library, "kit/new")));
  assert.equal(JSON.parse(readFileSync(join(f.library, "kit/.sk-origin.json"), "utf8")).commit, f.initial);
  // The old client used a different version URL. CRLF conversion can also
  // push a valid 1023-byte pointer past 1024 bytes in the working tree.
  const legacy = `version https://hawser.github.com/spec/v1\noid sha256:${"0".repeat(64)}\nsize 12345\nx `;
  put(f.repo, "teach/kit/big.pdf", legacy.padEnd(1022, "a") + "\n");
  f.commit(f.repo);
  f.config("core.autocrlf", "true");
  assert.match(f.sk(["update", "kit"], { PATH: join(f.root, "bin") + ":" + f.env.PATH }).output, /git-lfs.*big\.pdf/);
});

test("partial clone and sparse checkout hydrate selected LFS files without user filter configuration", t => {
  const f = fixture(t);
  if (spawnSync("git", ["lfs", "version"], { env: f.env }).status !== 0) return t.skip("git-lfs unavailable");
  f.git(f.repo, "lfs", "install", "--local");
  f.git(f.repo, "lfs", "track", "*.bin");
  const bytes = Buffer.alloc(3 * 1024 * 1024, 0xbe);
  const path = "references/deep/õ.bin";
  put(f.repo, "teach/kit/" + path, bytes);
  put(f.repo, "other/unavailable.bin", "unselected");
  f.commit(f.repo);
  put(f.repo, "teach/kit/unattributed", f.git(f.repo, "show", "HEAD:teach/kit/" + path) + "\n");
  f.commit(f.repo);
  const remote = join(f.root, "remote.git");
  f.git(f.root, "init", "-q", "--bare", "-b", "main", remote);
  f.git(remote, "config", "uploadpack.allowFilter", "true");
  f.git(f.repo, "remote", "add", "origin", pathToFileURL(remote).href);
  f.git(f.repo, "push", "-q", "origin", "main");
  const other = f.git(f.repo, "show", "HEAD:other/unavailable.bin").split("sha256:")[1].slice(0, 64);
  rmSync(join(remote, "lfs/objects", other.slice(0, 2), other.slice(2, 4), other));
  const packets = join(f.root, "packets");
  f.ok(["add", pathToFileURL(remote).href, "--skill", "kit"], { GIT_TRACE_PACKET: packets });
  assert.match(readFileSync(packets, "utf8"), /filter blob:none/);
  assert.deepEqual(readFileSync(join(f.library, "kit", path)), bytes);
  assert.deepEqual(readFileSync(join(f.library, "kit/unattributed")), bytes);
});

test("shallow submodules use the parent's Azure SSH fallback and only selected scripts arrive", async t => {
  const f = fixture(t);
  const sub = join(f.root, "sub");
  f.git(f.root, "init", "-q", "-b", "main", sub);
  put(sub, "note", "first");
  f.commit(sub);
  put(sub, "note", "pinned");
  f.commit(sub);
  f.git(f.repo, "-c", "protocol.file.allow=always", "submodule", "add", "-q", pathToFileURL(sub).href, "teach/kit/vendor");
  f.git(f.repo, "config", "-f", ".gitmodules", "submodule.teach/kit/vendor.url", "https://dev.azure.com/acme/proj/_git/vendor");
  const sha = f.git(sub, "rev-parse", "HEAD");
  f.git(f.repo, "update-index", "--add", "--cacheinfo", "160000", sha, "other/unused");
  f.git(f.repo, "config", "-f", ".gitmodules", "submodule.unused.path", "other/unused");
  f.git(f.repo, "config", "-f", ".gitmodules", "submodule.unused.url", "../unavailable");
  // A relative hooksPath can otherwise run a repository-supplied post-checkout.
  put(f.repo, "teach/kit/scripts/post-checkout", '#!/bin/sh\ntouch "$HOME/ran-skill-script"\n');
  chmodSync(join(f.repo, "teach/kit/scripts/post-checkout"), 0o755);
  symlinkSync("../vendor/note", join(f.repo, "teach/kit/scripts/link"));
  mkdirSync(join(f.repo, "other/unused"), { recursive: true });
  f.commit(f.repo);
  assert.match(f.git(f.repo, "ls-tree", "-r", "HEAD"), /160000 commit .*other\/unused/);
  f.config("core.hooksPath", "teach/kit/scripts");
  const server = spawn(process.execPath, ["-e", 'require("http").createServer((q,s)=>{s.writeHead(401,{"WWW-Authenticate":"Basic realm=fixture"});s.end()}).listen(0,"127.0.0.1",function(){process.stdout.write(String(this.address().port))})'], { env: f.env });
  t.after(() => server.kill());
  const port = await new Promise<string>(resolve => server.stdout.once("data", data => resolve(String(data).trim())));
  f.config(`url.http://127.0.0.1:${port}/.insteadOf`, "https://dev.azure.com/");
  const ssh = join(f.root, "ssh");
  put(f.root, "ssh", `#!${process.execPath}
const fs = require('node:fs'), cp = require('node:child_process');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.HOME + '/ssh-log', JSON.stringify(args) + '\\n');
if (!args.includes('git@ssh.dev.azure.com')) process.exit(1);
const routes = ${JSON.stringify({ "git-upload-pack 'v3/acme/proj/vendor'": sub, "git-upload-pack 'v3/acme/proj/skills'": f.repo })};
const dir = routes[args.at(-1)];
if (!dir) process.exit(1);
const env = {...process.env};
if (args.at(-1).endsWith("/vendor'")) env.GIT_TRACE_PACKET = env.HOME + '/vendor-packets';
process.exit(cp.spawnSync('git', ['upload-pack', dir], {stdio:'inherit',env}).status ?? 1);
`);
  chmodSync(ssh, 0o755);
  f.ok(["add", "https://dev.azure.com/acme/proj/_git/skills?path=/teach/kit&version=GBmain"], { GIT_SSH_COMMAND: ssh, GIT_SSH_VARIANT: "ssh" });
  assert.equal(readFileSync(join(f.library, "kit/vendor/note"), "utf8"), "pinned");
  assert.ok(!existsSync(join(f.library, "kit/vendor/.git")));
  assert.equal(readlinkSync(join(f.library, "kit/scripts/link")), "../vendor/note");
  assert.equal(lstatSync(join(f.library, "kit/scripts/post-checkout")).mode & 0o111, 0o111);
  assert.ok(!existsSync(join(f.home, "ran-skill-script")));
  const log = readFileSync(join(f.home, "ssh-log"), "utf8");
  assert.match(log, /v3\/acme\/proj\/vendor/);
  assert.doesNotMatch(log, /unavailable/);
  assert.match(readFileSync(join(f.home, "vendor-packets"), "utf8"), /deepen 1\b/);
});

test("line ending conversions preserve receipts, while edits to text and binary files still count", t => {
  const f = fixture(t);
  const bytes = Buffer.from([255, 13, 10]);
  put(f.repo, "teach/kit/data", bytes);
  f.commit(f.repo);
  f.config("core.autocrlf", "true");
  const add = ["add", pathToFileURL(f.repo).href, "--skill", "kit"];
  f.ok(add);
  const dir = join(f.library, "kit");
  const receipt = () => JSON.parse(readFileSync(join(dir, ".sk-origin.json"), "utf8"));
  const edited = () => JSON.parse(f.ok(["outdated", "kit", "--json"]))[0].edited;
  const digest = receipt().digest;
  assert.equal(readFileSync(join(dir, "SKILL.md"), "utf8"), skill.replaceAll("\n", "\r\n"));
  // Recreate the previous release's hash from raw bytes, then convert the
  // old checkout before the first run with this release.
  const legacy = createHash("sha256");
  legacy.update(JSON.stringify(["", lstatSync(dir).mode & 0o777, "directory"]));
  for (const name of ["SKILL.md", "data"]) {
    legacy.update(JSON.stringify([name, lstatSync(join(dir, name)).mode & 0o777, "file"]));
    legacy.update(readFileSync(join(dir, name)));
  }
  put(dir, ".sk-origin.json", JSON.stringify({ ...receipt(), digestVersion: undefined, digest: legacy.digest("hex") }));
  assert.equal(edited(), false);
  put(dir, "SKILL.md", skill);
  assert.equal(edited(), false);
  f.config("core.autocrlf", "false");
  f.ok(add);
  assert.equal(receipt().digest, digest);
  put(dir, "SKILL.md", skill + "edited\n");
  assert.equal(edited(), true);
  assert.match(f.sk(add).output, /has local edits/);
  put(dir, "SKILL.md", skill);
  put(dir, "data", Buffer.from([255, 10]));
  assert.equal(edited(), true);
  assert.match(f.sk(add).output, /has local edits/);
});
