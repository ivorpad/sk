// Run: npm test
// A new user on a clean machine: install the package, sk init, sk add, sk sync
// from a git repository, and the hooks. Nothing here uses the repo checkout
// after `npm pack`: sk runs from where npm installed it, with its own HOME.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

test("install, init, add, sync from a git repository, and the hooks, in a clean home", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-install-")));
  const home = join(root, "home");
  const prefix = join(root, "npm-global");
  mkdirSync(home);
  const npmEnv = { ...process.env, HOME: home, npm_config_cache: join(root, "npm-cache"), npm_config_update_notifier: "false" };
  // prepare compiles dist while the other test files are starting sk from it.
  const source = join(root, "package");
  mkdirSync(source);
  for (const name of ["package.json", "tsconfig.json", "tsconfig.build.json", "scripts", "src", "skills", "README.md", "LICENSE"])
    cpSync(join(REPO, name), join(source, name), { recursive: true });
  symlinkSync(join(REPO, "node_modules"), join(source, "node_modules"), "junction");
  const tarball = execFileSync("npm", ["pack", "--silent", "--pack-destination", root], { cwd: source, env: npmEnv, encoding: "utf8" }).trim().split("\n").pop();
  assert.ok(tarball);
  execFileSync("npm", ["install", "--global", "--silent", "--prefix", prefix, join(root, tarball)], { env: npmEnv, stdio: "ignore" });
  const bin = join(prefix, "bin");
  assert.equal(existsSync(join(bin, "sk")), true);
  // The installed files are a copy: the checkout this test was packed from is not on any path below.
  assert.equal(realpathSync(join(bin, "sk")).startsWith(prefix), true);

  // A sample skills repository, as it would sit on a git host.
  const remote = join(root, "skills.git");
  const author = join(root, "author");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["clone", "-q", remote, author], { stdio: "ignore" });
  for (const [path, text] of [["writing/tone", "Tone"], ["ops/deploy", "Deploy"], ["ops/rollback", "Rollback"]]) {
    mkdirSync(join(author, path, "references"), { recursive: true });
    writeFileSync(join(author, path, "SKILL.md"), `---\nname: ${path.split("/")[1]}\ndescription: ${text}\n---\n\n# ${text}\n`);
    writeFileSync(join(author, path, "references", "notes.md"), `${text} notes\n`);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", author, "-c", "user.name=a", "-c", "user.email=a@example.com", ...a], { encoding: "utf8" }).trim();
  git("add", "-A");
  git("commit", "-qm", "skills");
  git("push", "-q", "origin", "HEAD:main");
  const head = git("rev-parse", "HEAD");

  // Only the install's bin folder, node and the system tools: no variable of the developer's leaks in.
  const env = { HOME: home, SK_TELEMETRY: "local", PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter) };
  const sk = (...args: string[]) => spawnSync("sk", args, { encoding: "utf8", env, cwd: home });
  const ok = (run: ReturnType<typeof sk>) => (assert.equal(run.status, 0, run.stderr + run.stdout), run.stdout);

  // The two agents this user has installed keep their config here.
  mkdirSync(join(home, ".claude"));
  mkdirSync(join(home, ".codex"));
  writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ model: "x", hooks: { Stop: [{ hooks: [{ type: "command", command: "true" }] }] } }));

  assert.match(ok(sk("init", "--repo", remote, "--branch", "main", "--hooks")), /Wrote .*\.sk\/config\.json/);
  ok(sk("add", "tone", "deploy"));
  ok(sk("add", "rollback", "--tier", "domain"));
  ok(sk("remove", "rollback"));
  const first = ok(sk("sync"));
  assert.match(first, /Reachable: claude 2, codex 2, opencode 2, cursor 2, copilot 2, grok 2\. Every agent gets the same skills/);

  // All four agent folders hold the same skills with the same files.
  const folders = [".claude/skills", ".codex/skills", ".config/opencode/skills", ".cursor/skills"].map(f => join(home, f));
  const native = (folder: string, id: string) => /cursor|opencode/.test(folder) ? id.replaceAll(":", "-") : id;
  for (const folder of folders) {
    const ids = ["team:ops:deploy", "team:writing:tone"];
    assert.deepEqual(readdirSync(folder).sort(), ids.map(id => native(folder, id)));
    for (const id of ids) {
      const leaf = id.split(":").at(-1)!;
      const dir = join(folder, native(folder, id));
      assert.equal(readFileSync(join(dir, "references/notes.md"), "utf8"), leaf[0].toUpperCase() + leaf.slice(1) + " notes\n");
    }
  }
  const manifest = JSON.parse(readFileSync(join(home, ".sk", "config.lock.json"), "utf8"));
  assert.deepEqual([manifest.skills["team:writing:tone"].version, manifest.skills["team:writing:tone"].dirty, manifest.skills["team:ops:deploy"].path], [head, false, "ops/deploy"]);
  assert.match(ok(sk("sync")), /: 0 change\(s\)/);

  // The hooks: what init wrote names this node and the installed `sk` in npm's bin
  // folder (not a file inside a versioned package folder), keeps what was there, and runs.
  const installed = `${process.execPath} ${join(bin, "sk")}`;
  const settings = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
  assert.equal(settings.model, "x");
  assert.equal(settings.hooks.Stop[0].hooks[0].command, "true");
  const command = (file: string, event: string, i = 0) => JSON.parse(readFileSync(join(home, file), "utf8")).hooks[event].at(-1 - i).hooks[0].command;
  assert.equal(command(".claude/settings.json", "PostToolUse"), `${installed} hook claude`);
  assert.equal(command(".claude/settings.json", "UserPromptExpansion"), `${installed} hook claude`);
  const claudeHooks: Record<string, { hooks: { async?: boolean }[] }[]> = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8")).hooks;
  assert.ok(claudeHooks.UserPromptExpansion.every((group) => group.hooks.every((h) => !h.async)));
  assert.ok(claudeHooks.PostToolUse.some((group) => group.hooks.some((h) => h.async)));

  assert.equal(command(".claude/settings.json", "SessionStart", 1), `${installed} sync --hook`);
  // The copies `sk link` makes are cleared when a session starts and when it ends.
  assert.equal(command(".claude/settings.json", "SessionStart"), `${installed} prune --hook`);
  assert.equal(command(".claude/settings.json", "SessionEnd"), `${installed} prune --hook`);
  assert.equal(command(".codex/hooks.json", "UserPromptSubmit"), `${installed} hook codex`);
  assert.equal(existsSync(join(home, ".claude", "settings.json.bak-sk")), true);
  assert.match(ok(sk("init", "--hooks")), /sk's hooks are already in .*settings\.json/);

  // An agent started from a dock has almost nothing on its PATH: no sk, no node.
  const fire = (cmd: string, event: Record<string, unknown>) => spawnSync("/bin/sh", ["-c", cmd], { encoding: "utf8", env: { HOME: home, PATH: "/usr/bin:/bin", SK_TELEMETRY: "local" }, input: JSON.stringify(event) });
  const chosen = fire(command(".claude/settings.json", "PostToolUse"), { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "team:writing:tone" }, tool_response: { success: true }, session_id: "s1", prompt_id: "p1" });
  const typed = fire(command(".codex/hooks.json", "UserPromptSubmit"), { hook_event_name: "UserPromptSubmit", turn_id: "t1", session_id: "s2", prompt: "$team:ops:deploy the thing" });
  for (const run of [chosen, typed]) assert.deepEqual([run.status, run.stdout, run.stderr], [0, "", ""]);
  const usage = readFileSync(join(home, ".sk", "usage.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(usage.filter(r => r.event === "install").map(r => [r.action, r.skill]), [
    ["add", "team:writing:tone"], ["add", "team:ops:deploy"], ["add", "team:ops:rollback"], ["remove", "team:ops:rollback"],
  ]);
  assert.deepEqual(usage.filter(r => r.event === "skill").map((r) => [r.agent, r.skill, r.path, r.version, r.trigger]), [
    ["claude", "team:writing:tone", "writing/tone", head, "agent"],
    ["codex", "team:ops:deploy", "ops/deploy", head, "user"],
  ]);

  // A push from the author's machine arrives through the SessionStart hook, without a word.
  mkdirSync(join(author, "ops", "rollback", "extra"), { recursive: true });
  writeFileSync(join(author, "writing", "tone", "SKILL.md"), "---\nname: tone\ndescription: Tone, revised\n---\n");
  git("add", "-A");
  git("commit", "-qm", "revise tone");
  git("push", "-q", "origin", "HEAD:main");
  execFileSync("touch", ["-t", "202001010000", join(home, ".sk", "sources", readdirSync(join(home, ".sk", "sources"))[0], ".git", "FETCH_HEAD")]);
  const start = fire(command(".claude/settings.json", "SessionStart", 1), { hook_event_name: "SessionStart", session_id: "s3" });
  assert.deepEqual([start.status, start.stdout, start.stderr], [0, "", ""]);
  for (const folder of folders) assert.match(readFileSync(join(folder, native(folder, "team:writing:tone"), "SKILL.md"), "utf8"), /Tone, revised/);

  // sk claude and sk codex: the usual way to start an agent. Stand-ins for the
  // two programs record their arguments and what Codex's skill folder held.
  const agents = join(root, "agents-bin");
  mkdirSync(agents);
  for (const name of ["claude", "codex"]) {
    writeFileSync(join(agents, name), `#!/bin/sh\nprintf '%s\\n' "$@" > "${root}/${name}.args"\nls "${home}/.codex/skills" > "${root}/${name}.saw"\nexit 3\n`);
    chmodSync(join(agents, name), 0o755);
  }
  const launchEnv = { ...env, PATH: [agents, env.PATH].join(delimiter) };
  ok(sk("add", "rollback"));
  writeFileSync(join(author, "ops", "rollback", "extra", "more.md"), "more\n");
  git("add", "-A");
  git("commit", "-qm", "more rollback");
  git("push", "-q", "origin", "HEAD:main");
  const pushed = git("rev-parse", "HEAD");
  execFileSync("touch", ["-t", "202001010000", join(home, ".sk", "sources", readdirSync(join(home, ".sk", "sources"))[0], ".git", "FETCH_HEAD")]);
  const claude = spawnSync("sk", ["claude", "--resume", "two words"], { encoding: "utf8", env: launchEnv, cwd: home });
  assert.deepEqual([claude.status, claude.stdout, claude.stderr], [3, "", ""]);
  assert.equal(readFileSync(join(root, "claude.args"), "utf8"), "--resume\ntwo words\n");
  assert.equal(readFileSync(join(root, "claude.saw"), "utf8"), "team:ops:deploy\nteam:ops:rollback\nteam:writing:tone\n");
  assert.equal(readFileSync(join(home, ".cursor", "skills", "team-ops-rollback", "extra", "more.md"), "utf8"), "more\n");
  assert.equal(JSON.parse(readFileSync(join(home, ".sk", "config.lock.json"), "utf8")).sources.team.commit, pushed);
  const codex = spawnSync("sk", ["codex", "exec", "--json"], { encoding: "utf8", env: launchEnv, cwd: home });
  assert.equal(codex.status, 3);
  assert.equal(readFileSync(join(root, "codex.args"), "utf8"), "exec\n--json\n");
});
