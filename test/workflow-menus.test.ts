import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));

test("one manifest produces scoped workflow pickers, updates them, and removes only owned entries", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "sk-workflow-menus-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "project"),
    home = join(temp, "home"),
    state = join(temp, "state");
  const config = join(root, ".sk.json"),
    personal = join(home, "sk.json");
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(home);
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    SK_STATE: state,
    SK_MANIFEST: personal,
    SKILLS_HOME: join(home, "library"),
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    CODEX_HOME: join(home, ".codex"),
    XDG_CONFIG_HOME: join(home, ".config"),
  };
  const run = (flags: string[], ok = true, cwd = root) => {
    const r = spawnSync(process.execPath, [cli, "sync", ...flags], { cwd, env, encoding: "utf8" });
    assert.equal(r.status === 0, ok, r.stderr + r.stdout);
    return r.stderr + r.stdout;
  };
  const write = (file: string, codeMode: unknown) => writeFileSync(file, JSON.stringify({ codeMode }));
  const paths = (name: string) => [
    join(root, ".claude/commands", name, "SKILL.md"),
    join(root, ".agents/skills", name, "SKILL.md"),
    join(root, ".agents/skills", name, "agents/openai.yaml"),
    join(root, ".opencode/commands", name + ".md"),
  ];
  const cursorCopy = (name: string) => join(root, ".cursor/skills", name, "SKILL.md");
  const assertShared = (files: string[]) => {
    const [claude, definition, policy, opencode] = files;
    assert.ok(lstatSync(definition).isFile());
    for (const link of [claude, opencode]) {
      assert.ok(lstatSync(link).isSymbolicLink());
      assert.equal(realpathSync(link), realpathSync(definition));
    }
    assert.match(readFileSync(policy, "utf8"), /allow_implicit_invocation: false/);
  };
  write(config, { tickets: { workflows: { owner: "./owner.ts" } } });
  assert.match(run(["--dry-run"]), /would update/);
  assert.ok(!existsSync(paths("owner")[0]));
  const syncFromProfile = (profile: string) => promisify(execFile)(process.execPath, [cli, "sync"], {
    cwd: root, env: { ...env, SK_STATE: profile },
  });
  await Promise.all([state, state + "-2", state + "-3", state + "-4"].map(syncFromProfile));
  for (const file of paths("owner")) assert.ok(existsSync(file), file);
  assertShared(paths("owner"));
  assert.ok(!existsSync(cursorCopy("owner")));
  assert.match(readFileSync(paths("owner")[0], "utf8"), /disable-model-invocation: true/);
  assert.match(readFileSync(paths("owner")[3], "utf8"), /sk codemode run tickets owner/);
  assert.doesNotMatch(run([]), /updated/);
  // Earlier versions wrote signed Markdown in each client. Upgrade those entries
  // in place, including the Cursor copy now covered by the shared skill.
  const legacyBody = "Instructions from the previous version.\n";
  const digest = createHash("sha256").update(legacyBody).digest("hex");
  for (const file of [paths("owner")[0], cursorCopy("owner"), paths("owner")[3]]) {
    rmSync(file, { force: true });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, legacyBody + `<!-- sk-workflow ${digest} -->\n`);
  }
  run([]);
  assertShared(paths("owner"));
  assert.ok(!existsSync(cursorCopy("owner")));
  const flatClaude = join(root, ".claude/commands/owner.md");
  symlinkSync("../../.agents/skills/owner/SKILL.md", flatClaude);
  rmSync(paths("owner")[0]);
  run([]);
  assert.ok(!lstatSync(flatClaude, { throwIfNoEntry: false }));
  assertShared(paths("owner"));
  const subcommand = join(dirname(paths("owner")[0]), "custom.md");
  writeFileSync(subcommand, "personal subcommand");
  run([]);
  const alternate = join(root, ".claude/skills/owner/SKILL.md");
  assert.equal(realpathSync(alternate), realpathSync(paths("owner")[1]));
  assert.ok(!existsSync(paths("owner")[0]));
  assert.equal(readFileSync(subcommand, "utf8"), "personal subcommand");
  rmSync(subcommand);
  run([]);
  assert.ok(!lstatSync(alternate, { throwIfNoEntry: false }));
  const linkInode = lstatSync(paths("owner")[0]).ino;
  write(config, { tickets: { workflows: { owner: { file: "./owner.ts", description: "Updated in the manifest." } } } });
  run([]);
  assert.equal(lstatSync(paths("owner")[0]).ino, linkInode);
  for (const file of [paths("owner")[0], paths("owner")[1], paths("owner")[3]])
    assert.match(readFileSync(file, "utf8"), /Updated in the manifest/);
  writeFileSync(personal, JSON.stringify({ agents: ["cursor", "opencode"] }));
  run([]);
  assert.ok(lstatSync(cursorCopy("owner")).isFile());
  assert.equal(realpathSync(paths("owner")[3]), realpathSync(cursorCopy("owner")));
  assert.ok(!existsSync(paths("owner")[0]));
  assert.ok(!existsSync(paths("owner")[1]));
  write(personal, { docs: { workflows: { manual: "./manual.ts" } } });
  write(config, {
    tickets: {
      workflows: {
        owner: { file: "./owner.ts", servers: ["directory"], picker: "ticket-owner", description: "Find the owner." },
      },
    },
  });
  run([]);
  assert.ok(paths("owner").every((file) => !existsSync(file)));
  assertShared(paths("ticket-owner"));
  assert.match(readFileSync(paths("ticket-owner")[0], "utf8"), /Find the owner/);
  assert.ok(existsSync(join(home, ".claude/commands/manual/SKILL.md")));
  assert.ok(!existsSync(join(home, ".claude/commands/ticket-owner/SKILL.md")));
  run([], true, home);
  assert.ok(paths("ticket-owner").every(existsSync));
  rmSync(paths("ticket-owner")[0]);
  writeFileSync(paths("ticket-owner")[0], "my edited command");
  assert.match(run([], false), /would overwrite/);
  write(config, {});
  run([]);
  assert.equal(readFileSync(paths("ticket-owner")[0], "utf8"), "my edited command");
  assert.ok(
    paths("ticket-owner")
      .slice(1)
      .every((file) => !existsSync(file)),
  );
  write(config, { a: { workflows: { clash: "./a.ts" } }, b: { workflows: { clash: "./b.ts" } } });
  assert.match(run([], false), /choose a different picker name/);
  assert.ok(!existsSync(paths("clash")[0]));
  write(config, {});
  write(personal, {});
  run([]);
  assert.ok(!existsSync(join(home, ".claude/commands/manual/SKILL.md")));
  // Deleting the last manifest should prune dangling links on the next launch.
  rmSync(personal);
  write(config, { a: { workflows: { gone: "./gone.ts" } } });
  run([]);
  write(config, { a: { workflows: { gone: { file: "./gone.ts", picker: false } } } });
  run([]);
  for (const file of paths("gone")) assert.ok(!lstatSync(file, { throwIfNoEntry: false }), file);
  assert.doesNotMatch(run([]), /updated/);
  const list = spawnSync(process.execPath, [cli, "codemode", "list", "a"], { cwd: root, env, encoding: "utf8" });
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /a\.gone/);
  write(config, { a: { workflows: { gone: "./gone.ts" } } });
  run([]);
  rmSync(config);
  rmSync(paths("gone")[1]);
  const bin = join(temp, "bin");
  mkdirSync(bin);
  if (process.platform !== "win32") {
    symlinkSync(process.execPath, join(bin, "claude"));
    const launch = spawnSync(process.execPath, [cli, "claude", "--version"], {
      cwd: root, env: { ...env, PATH: bin }, encoding: "utf8",
    });
    assert.equal(launch.status, 0, launch.stderr);
  } else run([]);
  for (const file of paths("gone")) assert.ok(!lstatSync(file, { throwIfNoEntry: false }), file);
  rmSync(join(root, ".cursor"), { recursive: true, force: true });
  symlinkSync(home, join(root, ".cursor"), "dir");
  write(config, { a: { workflows: { escape: "./a.ts" } } });
  assert.match(run([], false), /outside/);
  assert.ok(!existsSync(paths("escape")[0]));
});
