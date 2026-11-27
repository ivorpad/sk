import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
    join(root, ".claude/commands", name + ".md"),
    join(root, ".agents/skills", name, "SKILL.md"),
    join(root, ".agents/skills", name, "agents/openai.yaml"),
    join(root, ".cursor/skills", name, "SKILL.md"),
    join(root, ".opencode/commands", name + ".md"),
  ];
  write(config, { tickets: { workflows: { owner: "./owner.ts" } } });
  assert.match(run(["--dry-run"]), /would update/);
  assert.ok(!existsSync(paths("owner")[0]));
  const syncFromProfile = (profile: string) => promisify(execFile)(process.execPath, [cli, "sync"], {
    cwd: root, env: { ...env, SK_STATE: profile },
  });
  await Promise.all([state, state + "-2", state + "-3", state + "-4"].map(syncFromProfile));
  for (const file of paths("owner")) assert.ok(existsSync(file), file);
  assert.match(readFileSync(paths("owner")[2], "utf8"), /allow_implicit_invocation: false/);
  assert.match(readFileSync(paths("owner")[0], "utf8"), /disable-model-invocation: true/);
  assert.match(readFileSync(paths("owner")[4], "utf8"), /sk codemode run tickets owner/);
  assert.doesNotMatch(run([]), /updated/);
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
  for (const file of paths("ticket-owner")) assert.ok(existsSync(file), file);
  assert.match(readFileSync(paths("ticket-owner")[0], "utf8"), /Find the owner/);
  assert.ok(existsSync(join(home, ".claude/commands/manual.md")));
  assert.ok(!existsSync(join(home, ".claude/commands/ticket-owner.md")));
  run([], true, home);
  assert.ok(paths("ticket-owner").every(existsSync));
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
  assert.ok(!existsSync(join(home, ".claude/commands/manual.md")));
  rmSync(join(root, ".cursor"), { recursive: true, force: true });
  symlinkSync(home, join(root, ".cursor"), "dir");
  write(config, { a: { workflows: { escape: "./a.ts" } } });
  assert.match(run([], false), /outside/);
  assert.ok(!existsSync(paths("escape")[0]));
});
