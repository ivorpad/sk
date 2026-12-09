import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";
import { cli, createSetupHome, snapshotTree, writeFile, writeSkill } from "./fixtures/setup-home.mjs";

function run(fixture, args, expected = 0, options) {
  const result = fixture.run(args, options);
  assert.equal(result.status, expected, result.output);
  return result.output;
}
function twoProfiles(t) {
  const fixture = createSetupHome(t);
  for (const dir of [".claude/projects", ".claude-work/projects"]) mkdirSync(join(fixture.home, dir), { recursive: true });
  writeFile(fixture.home, ".claude.json", '{ "mcpServers": {}, "personal": true }\n');
  writeFile(fixture.home, ".claude-work/.claude.json", '{ "mcpServers": {}, "personal": "work" }\n');
  return fixture;
}

test("redirecting either terminal stream requires a fresh library choice, permits previews and reuses a saved manifest", t => {
  for (const [stdin, stdout] of [[true, false], [false, true]]) {
    const fixture = twoProfiles(t);
    const terminal = "data:text/javascript," + encodeURIComponent(`process.stdin.isTTY=${stdin};process.stdout.isTTY=${stdout};`);
    const execute = args => spawnSync(process.execPath, ["--import", terminal, cli, "setup", ...args], { cwd: fixture.project, env: fixture.env, encoding: "utf8", timeout: 10000 });
    const before = snapshotTree(fixture.home);
    const refused = execute([]);
    assert.equal(refused.status, 2, refused.stdout + refused.stderr);
    assert.deepEqual(snapshotTree(fixture.home), before);
    const preview = execute(["--dry-run"]);
    assert.equal(preview.status, 0, preview.stdout + preview.stderr);
    assert.deepEqual(snapshotTree(fixture.home), before);
    writeFile(fixture.home, ".sk/config.json", JSON.stringify({ version: 1, skills: {} }));
    const saved = execute([]);
    assert.equal(saved.status, 0, saved.stdout + saved.stderr);
  }
});

test("setup expands a home-relative library path and rejects malformed profile selectors before writes", t => {
  const fixture = twoProfiles(t);
  const before = snapshotTree(fixture.home);
  assert.match(run(fixture, ["setup", "--agent", "claude@default@other", "--empty"], 2), /Invalid agent profile/);
  assert.deepEqual(snapshotTree(fixture.home), before);
  writeSkill(fixture.home, "team/pdf", "pdf", "TILDE_LIBRARY_BODY");
  run(fixture, ["setup", "--agent", "claude@default", "--dir", "~/team"]);
  const manifest = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8"));
  assert.equal(manifest.sources[0].dir, join(fixture.home, "team"));
  assert.match(run(fixture, ["use", "pdf"]), /TILDE_LIBRARY_BODY/);
});

test("explicit profile setup replays its printed command and selectively restores one physical profile", t => {
  const fixture = twoProfiles(t);
  writeSkill(fixture.home, ".skills/pdf", "pdf", "PROFILE_SKILL_RESULT");
  const args = ["setup", "--agent", "claude@default,claude@work", "--empty"];
  const before = [".claude.json", ".claude-work/.claude.json"].map(path => readFileSync(join(fixture.home, path), "utf8"));
  const output = run(fixture, args);
  assert.match(output, /sk setup empty --agent claude@default,claude@work/);
  const receipt = join(fixture.env.SK_STATE, "state.json");
  assert.equal(JSON.parse(readFileSync(receipt, "utf8")).setup.targets.length, 2);
  const installed = snapshotTree(fixture.home).filter(file => !file.path.includes(".sk-setup-") && !file.path.includes("state.json"));
  run(fixture, args);
  const repeated = snapshotTree(fixture.home).filter(file => !file.path.includes(".sk-setup-") && !file.path.includes("state.json"));
  assert.deepEqual(repeated, installed);
  for (const profile of [".claude", ".claude-work"]) {
    const settings = JSON.parse(readFileSync(join(fixture.home, profile, "settings.json"), "utf8"));
    const starts = settings.hooks.SessionStart;
    const commands = starts.flatMap(group => group.hooks.map(hook => hook.command));
    assert.equal(commands.length, new Set(commands).size);
    // Claude lists the library from sk's MCP server, registered as sk, and no command files.
    assert.equal(existsSync(join(fixture.home, profile, "commands", "pdf", "SKILL.md")), false);
    const config = profile === ".claude" ? join(fixture.home, ".claude.json") : join(fixture.home, profile, ".claude.json");
    const { args } = JSON.parse(readFileSync(config, "utf8")).mcpServers.sk;
    // Node starts each session's server with a small young heap.
    assert.deepEqual([args[0], args.at(-1)], ["--max-semi-space-size=1", "mcp"]);
  }
  run(fixture, ["uninstall", "--profile", "work"]);
  // Claude's CLI writes .claude.json in its own format: what it holds is what must come back.
  assert.deepEqual(JSON.parse(readFileSync(join(fixture.home, ".claude-work/.claude.json"), "utf8")), JSON.parse(before[1]));
  assert.ok(!existsSync(join(fixture.home, ".claude-work/settings.json")));
  // The default profile keeps its sk server.
  assert.ok(JSON.parse(readFileSync(join(fixture.home, ".claude.json"), "utf8")).mcpServers.sk);
  assert.match(run(fixture, ["use", "pdf"]), /PROFILE_SKILL_RESULT/);
  const remaining = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8"));
  assert.deepEqual(Object.keys(remaining.agents.claude), ["default"]);
  run(fixture, ["setup"]);
  assert.ok(!existsSync(join(fixture.home, ".claude-work/settings.json")));
  run(fixture, ["uninstall"]);
  assert.deepEqual(JSON.parse(readFileSync(join(fixture.home, ".claude.json"), "utf8")), JSON.parse(before[0]));
});

test("adoption skips conflicts, resolves them on retry and keeps shared skills available to surviving profiles", t => {
  const fixture = twoProfiles(t);
  for (const profile of [".claude", ".claude-work"]) writeSkill(fixture.home, profile + "/skills/vault", "vault", "SHARED_VAULT_BODY");
  writeSkill(fixture.home, ".agents/skills/shared-one", "shared-one", "SHARED_SKILL_BODY");
  writeSkill(fixture.home, ".claude/skills/pdf", "pdf", "PERSONAL_PDF_REVISION");
  writeSkill(fixture.home, ".claude-work/skills/pdf", "pdf", "WORK_PDF_REVISION");
  writeSkill(fixture.home, ".claude-work/skills/extra", "extra", "UNRELATED_BODY");
  const args = ["setup", "--agent", "claude@default,claude@work", "--adopt"];
  const output = run(fixture, args);
  assert.match(output, /--resolve pdf=both/);
  assert.ok(existsSync(join(fixture.home, ".skills/extra/SKILL.md")));
  assert.ok(existsSync(join(fixture.home, ".claude/skills/pdf/SKILL.md")));
  assert.ok(existsSync(join(fixture.home, ".claude-work/skills/pdf/SKILL.md")));
  run(fixture, [...args, "--resolve", "pdf=both"]);
  const pdfs = readdirSync(join(fixture.home, ".skills")).filter(name => name.startsWith("pdf-"));
  assert.equal(pdfs.length, 2);
  assert.ok(pdfs.some(name => readFileSync(join(fixture.home, ".skills", name, "SKILL.md"), "utf8").includes("WORK_PDF_REVISION")));
  run(fixture, ["uninstall", "--profile", "work"]);
  assert.match(readFileSync(join(fixture.home, ".claude-work/skills/vault/SKILL.md"), "utf8"), /SHARED_VAULT_BODY/);
  assert.match(run(fixture, ["use", "vault"]), /SHARED_VAULT_BODY/);
  assert.match(run(fixture, ["use", "shared-one"]), /SHARED_SKILL_BODY/);
  assert.ok(JSON.parse(readFileSync(join(fixture.home, ".claude.json"), "utf8")).mcpServers.sk);
  run(fixture, ["uninstall"]);
  assert.match(readFileSync(join(fixture.home, ".claude/skills/vault/SKILL.md"), "utf8"), /SHARED_VAULT_BODY/);
  assert.match(readFileSync(join(fixture.home, ".agents/skills/shared-one/SKILL.md"), "utf8"), /SHARED_SKILL_BODY/);
});

test("uninstall follows receipt-owned physical profiles after the active environment home changes", t => {
  const fixture = twoProfiles(t);
  const original = readFileSync(join(fixture.home, ".claude-work/.claude.json"), "utf8");
  run(fixture, ["setup", "--agent", "claude@work", "--empty"]);
  const untouched = writeFile(fixture.home, "elsewhere/.claude.json", '{"outside":true}\n');
  run(fixture, ["uninstall"], 0, { env: { CLAUDE_CONFIG_DIR: join(fixture.home, "elsewhere") } });
  assert.deepEqual(JSON.parse(readFileSync(join(fixture.home, ".claude-work/.claude.json"), "utf8")), JSON.parse(original));
  assert.equal(readFileSync(untouched, "utf8"), '{"outside":true}\n');
});

async function terminalSetup(fixture, answers) {
  const { spawn } = await import("node:child_process");
  const { once } = await import("node:events");
  const { stripVTControlCharacters } = await import("node:util");
  const { cli } = await import("./fixtures/setup-home.mjs");
  const terminal = "data:text/javascript," + encodeURIComponent(`
    Object.assign(process.stdin, { isTTY:true, setRawMode(raw) { this.isRaw = raw; return this; } });
    Object.assign(process.stdout, { isTTY:true, columns:120, rows:40 });
  `);
  const child = spawn(process.execPath, ["--import", terminal, cli, "setup"], { cwd: fixture.project, env: { ...fixture.env, TERM: "xterm-256color" }, timeout: 10000 });
  const finished = once(child, "close");
  let output = "", pending = "", errors = "";
  child.stderr.setEncoding("utf8").on("data", chunk => { errors += chunk; });
  child.stdout.setEncoding("utf8");
  for await (const chunk of child.stdout) {
    const text = stripVTControlCharacters(chunk);
    output += text;
    pending += text;
    if (!answers.length && (output.includes("Restart open agent sessions.") || output.includes("Setup cancelled"))) child.stdin.end();
    if (answers.length && pending.includes(answers[0][0])) {
      const [, keys] = answers.shift();
      pending = "";
      for (const key of keys) {
        child.stdin.write(key);
        await new Promise(resolve => setTimeout(resolve, 30));
      }
    }
  }
  const [status] = await finished;
  assert.equal(status, 0, output + errors);
  assert.equal(answers.length, 0, output + errors);
  return output + errors;
}

test("cancelling the setup profile picker leaves the disposable home unchanged", async t => {
  const fixture = twoProfiles(t);
  writeFile(fixture.home, ".sk/config.json", JSON.stringify({ version: 1, codeMode: { fixture: { npm: { package: "fixture-mcp", version: "1.0.0" } } } }));
  const npmLog = join(fixture.home, "npm-launched");
  writeFile(fixture.bin, "npm", `#!${process.execPath}\nif(process.argv.includes('install'))require('node:fs').writeFileSync(${JSON.stringify(npmLog)},'launched'); process.exit(1);\n`, { mode: 0o755 });
  const before = snapshotTree(fixture.home);
  assert.match(await terminalSetup(fixture, [["Which agents and profiles", ["\x1b"]]]), /Setup cancelled/);
  assert.deepEqual(snapshotTree(fixture.home), before);
  assert.ok(!existsSync(npmLog));
});

test("choosing Jev in interactive setup saves it and prints the sk ranking command", async t => {
  const fixture = twoProfiles(t);
  const output = await terminalSetup(fixture, [
    ["Which agents and profiles", ["\r"]],
    ["Where should your skills live?", ["\r"]],
    ["Record which skills", ["\r"]],
    ["Rank sk find results", ["y", "\r"]],
    ["Where sk finds the TypeSafe key", ["\r"]],
  ]);
  assert.match(output, /^sk ranking jev$/m);
  assert.deepEqual(JSON.parse(readFileSync(join(fixture.home, ".sk/config.json"), "utf8")).search, { rank: "jev" });
});

test("interactive setup and its printed command produce the same native configurations", async t => {
  const interactive = twoProfiles(t), replay = twoProfiles(t);
  for (const fixture of [interactive, replay]) writeSkill(fixture.home, ".skills/pdf", "pdf", "PROFILE_REPLAY_BODY");
  const output = await terminalSetup(interactive, [
    ["Which agents and profiles", ["\r"]],
    ["Where should your skills live?", ["\r"]],
    ["Record which skills", ["\r"]],
    ["Rank sk find results", ["\r"]],
  ]);
  const printed = output.split("\n").find(line => line.startsWith("sk setup empty --agent "));
  assert.equal(printed?.trim(), "sk setup empty --agent claude@default,claude@work --telemetry off");
  run(replay, printed.trim().split(" ").slice(1));
  for (const path of [".claude.json", ".claude-work/.claude.json", ".claude/settings.json", ".claude-work/settings.json"]) {
    const normalize = fixture => {
      let text = readFileSync(join(fixture.home, path), "utf8");
      const marker = /^sk-menu-sha256: ([a-f0-9]{64})\n/m.exec(text);
      if (marker) {
        text = text.replace(marker[0], "");
        assert.equal(marker[1], createHash("sha256").update(text).digest("hex"), path);
      }
      return text.replaceAll(fixture.root, "$FIXTURE");
    };
    const left = normalize(interactive), right = normalize(replay);
    assert.equal(right, left, path);
  }
});

test("edits made before partial uninstall survive the final restore", t => {
  const fixture = twoProfiles(t);
  run(fixture, ["setup", "--agent", "claude@default,claude@work", "--empty"]);
  const manifest = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8"));
  manifest.userNote = "keep this edit";
  writeFileSync(fixture.env.SK_MANIFEST, JSON.stringify(manifest));
  const configPath = join(fixture.home, ".claude-work/.claude.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  config.userNote = "keep this config edit";
  writeFileSync(configPath, JSON.stringify(config));
  run(fixture, ["uninstall", "--profile", "work"]);
  run(fixture, ["uninstall"]);
  assert.equal(JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8")).userNote, "keep this edit");
  const restored = JSON.parse(readFileSync(configPath, "utf8"));
  assert.equal(restored.userNote, "keep this config edit");
  assert.deepEqual(restored.mcpServers, {});
});

for (const mode of ["together", "retry"]) test(`profiles installed ${mode} retain shared physical config and skill links until their last owner leaves`, t => {
  const fixture = twoProfiles(t);
  const original = readFileSync(join(fixture.home, ".claude.json"), "utf8");
  const workConfig = join(fixture.home, ".claude-work/.claude.json");
  rmSync(workConfig);
  symlinkSync(join(fixture.home, ".claude.json"), workConfig);
  mkdirSync(join(fixture.home, ".claude/skills"));
  symlinkSync(join(fixture.home, ".claude/skills"), join(fixture.home, ".claude-work/skills"));
  writeFile(fixture.home, ".claude/settings.json", '{"originalSetting":true}\n');
  symlinkSync(join(fixture.home, ".claude/settings.json"), join(fixture.home, ".claude-work/settings.json"));
  if (mode === "together") run(fixture, ["setup", "--agent", "claude@default,claude@work", "--empty"]);
  else {
    run(fixture, ["setup", "--agent", "claude@default", "--empty"]);
    run(fixture, ["setup", "--agent", "claude@work"]);
  }
  run(fixture, ["uninstall", "--profile", "default"]);
  // Setup registers no MCP server: each agent lists the library from the files sync writes.
  assert.equal(JSON.parse(readFileSync(workConfig, "utf8")).mcpServers?.lib, undefined);
  assert.ok(existsSync(join(fixture.home, ".claude-work/skills/sk/SKILL.md")));
  assert.ok(JSON.parse(readFileSync(join(fixture.home, ".claude-work/settings.json"), "utf8")).hooks.SessionStart.length);
  run(fixture, ["uninstall", "--profile", "work"]);
  assert.deepEqual(JSON.parse(readFileSync(workConfig, "utf8")), JSON.parse(original));
  assert.ok(!existsSync(join(fixture.home, ".claude-work/skills/sk")));
  assert.equal(readFileSync(join(fixture.home, ".claude/settings.json"), "utf8"), '{"originalSetting":true}\n');
});

test("Linux refuses Windows profile config symlinks and manifest targets without writing", { skip: process.platform !== "linux" || process.env.SK_WSL_FIXTURE !== "1" }, t => {
  try { mkdirSync("/mnt/c/Users", { recursive: true }); }
  catch { t.skip("needs a writable simulated Windows mount"); return; }
  const windows = mkdtempSync("/mnt/c/Users/sk-setup-fixture-");
  t.after(() => rmSync(windows, { recursive: true, force: true }));
  for (const mode of ["config", "manifest", "receipt"]) {
    const fixture = twoProfiles(t);
    const config = writeFile(windows, mode + "/.claude.json", '{"windowsOwned":true}\n');
    if (mode === "receipt") run(fixture, ["setup", "--agent", "claude@default", "--empty"]);
    if (mode === "manifest") writeFile(fixture.home, ".sk/config.json", JSON.stringify({ agents: { claude: { work: join(windows, mode) } } }));
    else {
      rmSync(join(fixture.home, ".claude.json"));
      symlinkSync(config, join(fixture.home, ".claude.json"));
    }
    const before = snapshotTree(fixture.home), windowsBefore = snapshotTree(windows);
    const args = mode === "receipt" ? ["uninstall"] : mode === "manifest" ? ["setup", "--empty"] : ["setup", "--agent", "claude@default", "--empty"];
    assert.match(run(fixture, args, 2), /Windows agents must be set up from Windows/);
    assert.deepEqual(snapshotTree(fixture.home), before);
    assert.deepEqual(snapshotTree(windows), windowsBefore);
  }
});

test("shared Codex config retains the original snapshot until the final profile leaves", t => {
  const fixture = createSetupHome(t, { agents: ["codex"] });
  mkdirSync(join(fixture.home, ".codex-work"), { recursive: true });
  const original = '# original Codex configuration\nmodel = "fixture"\n';
  writeFile(fixture.home, ".codex/config.toml", original);
  symlinkSync(join(fixture.home, ".codex/config.toml"), join(fixture.home, ".codex-work/config.toml"));
  writeSkill(fixture.home, ".skills/pdf", "pdf", "CODEX_SHARED_SKILL");
  run(fixture, ["setup", "--agent", "codex@default,codex@work", "--empty"]);
  run(fixture, ["uninstall", "--profile", "default"]);
  assert.match(readFileSync(join(fixture.home, ".codex-work/config.toml"), "utf8"), /\[plugins\."skills@sk"\]/);
  run(fixture, ["uninstall"]);
  assert.equal(readFileSync(join(fixture.home, ".codex/config.toml"), "utf8"), original);
});

for (const kind of ["dir", "repo"]) test(`explicit ${kind} setup flags replay twice and preserve later personal sources`, t => {
  const fixture = twoProfiles(t);
  const team = join(fixture.root, "team"), personal = join(fixture.root, "personal"), other = join(fixture.root, "other");
  for (const dir of [team, personal, other]) mkdirSync(dir);
  writeSkill(team, "pdf", "pdf", "TEAM_RETRY_SKILL");
  if (kind === "repo") {
    const git = process.platform === "win32" ? "git" : "/usr/bin/git";
    symlinkSync(git, join(fixture.bin, "git"));
    const args = ["-C", team, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid"];
    for (const command of [["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "fixture"]])
      execFileSync(git, [...args, ...command], { env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  }
  const args = ["setup", kind, team, ...(kind === "repo" ? ["--ref", "main"] : []), "--agent", "claude@default"];
  run(fixture, args);
  const hooks = readFileSync(join(fixture.home, ".claude/settings.json"), "utf8");
  const manifest = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8"));
  manifest.sources.push({ name: "personal", dir: personal });
  writeFileSync(fixture.env.SK_MANIFEST, JSON.stringify(manifest));
  for (let retry = 0; retry < 2; retry++) {
    run(fixture, args);
    assert.equal(readFileSync(join(fixture.home, ".claude/settings.json"), "utf8"), hooks);
    assert.deepEqual(JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8")).sources, manifest.sources);
  }
  const before = snapshotTree(fixture.home);
  for (const prefix of [["setup"], ["setup", "--agent", "claude@default"]]) {
    assert.match(run(fixture, [...prefix, "--" + kind, other], 2), /different library source/);
    assert.deepEqual(snapshotTree(fixture.home), before);
  }
  if (kind === "repo") {
    assert.match(run(fixture, ["setup", "--repo", team, "--ref", "different"], 2), /different library source/);
    assert.deepEqual(snapshotTree(fixture.home), before);
  }
  const fresh = twoProfiles(t);
  writeFile(fresh.home, ".sk/config.json", JSON.stringify({ version: 1, sources: manifest.sources }));
  const preview = run(fresh, ["setup", "--dry-run"]);
  assert.ok(preview.includes("Library: " + team), preview);
  if (kind === "repo") symlinkSync("/usr/bin/git", join(fresh.bin, "git"));
  const output = run(fresh, ["setup"]);
  assert.ok(output.includes("sk setup " + kind + " " + team), output);
  if (kind === "repo") assert.ok(output.includes("--ref main"), output);
});

test("bare setup on an empty machine prints library choices, searched executables and an install command without writes", t => {
  const fixture = createSetupHome(t, { agents: [] });
  const before = snapshotTree(fixture.home);
  const output = run(fixture, ["setup"], 2);
  assert.match(output, /Library choices/);
  assert.match(output, /claude was not found\. Searched/);
  assert.match(output, /codex was not found\. Searched/);
  assert.match(output, /npm i -g @openai\/codex/);
  const explicit = run(fixture, ["setup", "empty", "--agent", "codex@default"], 2);
  assert.match(explicit, /codex was not found\. Searched/);
  assert.match(explicit, /npm i -g @openai\/codex/);
  assert.deepEqual(snapshotTree(fixture.home), before);
});

test("setup ends with a selected usable MCP source hint after the restart tip", t => {
  const fixture = createSetupHome(t, { full: true });
  writeFile(fixture.home, ".claude-broken/.claude.json", '{"mcpServers":');
  for (let retry = 0; retry < 2; retry++) {
    const output = run(fixture, ["setup", "--agent", "claude@default", "--empty"]);
    const lines = output.trim().split("\n");
    assert.equal(lines.at(-1), "sk codemode add my-tools --from claude:c-user");
    assert.match(lines.at(-2), /Restart open agent sessions/);
    assert.ok(output.includes(".claude-broken/.claude.json"), output);
    assert.ok(!lines.at(-1).includes("lib"));
    assert.ok(!lines.at(-1).includes("c-work"));
  }
});

test("setup with a repository this machine cannot read stops before writing anything", t => {
  const fixture = createSetupHome(t, { agents: ["claude"] });
  symlinkSync(process.platform === "win32" ? "git" : "/usr/bin/git", join(fixture.bin, "git"));
  const before = snapshotTree(fixture.home);
  const result = run(fixture, ["setup", "repo", join(fixture.home, "no-such-repo")], 2);
  assert.match(result, /could not read .*no-such-repo: .*Nothing was changed\./);
  assert.deepEqual(snapshotTree(fixture.home), before);
});

test("uninstall takes out a skill added after setup too, and says what it leaves", t => {
  const fixture = createSetupHome(t, { agents: ["claude"] });
  writeSkill(fixture.home, ".skills/security/vault", "vault", "VAULT_AFTER_SETUP");
  run(fixture, ["setup", "--agent", "claude@default", "--empty"]);
  run(fixture, ["add", "vault"]);
  assert.ok(existsSync(join(fixture.home, ".claude/skills/vault/SKILL.md")));
  const out = run(fixture, ["uninstall"]);
  assert.equal(existsSync(join(fixture.home, ".claude/skills/vault")), false);
  assert.match(out, /Kept .*config\.json and its lock file: it changed after setup/);
  assert.match(out, /npm uninstall -g @ivorpad\/sk/);
});

test("setup in a shell with CLAUDE_CONFIG_DIR sets up that profile and writes folders, not names", t => {
  const fixture = createSetupHome(t, { agents: ["claude"] });
  mkdirSync(join(fixture.home, ".claude-work"), { recursive: true });
  const env = { CLAUDE_CONFIG_DIR: join(fixture.home, ".claude-work") };
  run(fixture, ["setup", "--empty"], 0, { env });
  assert.ok(existsSync(join(fixture.home, ".claude-work/skills/sk")));
  const agents = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8")).agents;
  assert.ok(!Array.isArray(agents) && Object.values(agents.claude).some((dir) => dir.endsWith(".claude-work")), JSON.stringify(agents));
  assert.match(run(fixture, ["setup", "--agent", "claude@nope", "--empty"], 2), /~\/\.claude-work for claude@work.*holds \.claude\.json/);
});

test("a second setup that adds an agent writes it into the manifest, so sync gives it a menu", t => {
  const fixture = createSetupHome(t, { agents: ["claude", "codex"] });
  writeSkill(fixture.home, ".skills/notes/hello", "hello", "HELLO_RERUN");
  run(fixture, ["setup", "empty", "--agent", "codex@default"]);
  run(fixture, ["setup", "empty", "--agent", "claude@default"]);
  const agents = JSON.parse(readFileSync(fixture.env.SK_MANIFEST, "utf8")).agents;
  assert.deepEqual(Object.keys(agents).sort(), ["claude", "codex"], JSON.stringify(agents));
  assert.match(readFileSync(join(fixture.home, ".claude.json"), "utf8"), /"sk"/);
  run(fixture, ["uninstall"]);
  assert.equal(existsSync(fixture.env.SK_MANIFEST), false);
});

test("uninstall removes the folders setup created once they are empty, and keeps one that holds something", t => {
  const fixture = createSetupHome(t, { agents: ["claude", "codex"] });
  const had = existsSync(join(fixture.home, ".claude/skills"));
  run(fixture, ["setup", "empty", "--agent", "claude@default,codex@default"]);
  writeFile(fixture.home, ".codex/skills/mine/SKILL.md", "---\nname: mine\ndescription: Mine. Use when asked.\n---\n");
  run(fixture, ["uninstall"]);
  assert.equal(had, false);
  assert.equal(existsSync(join(fixture.home, ".claude/skills")), false);
  assert.ok(existsSync(join(fixture.home, ".codex/skills/mine/SKILL.md")));
});
