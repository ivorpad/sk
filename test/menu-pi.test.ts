// Run: npm test
// Pi's library menu: one hidden skill per library skill in <pi home>/skills/sk-library,
// picked as /skill:<name>.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-menu-pi-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  const add = (path: string, text: string) => {
    mkdirSync(join(lib, path), { recursive: true });
    writeFileSync(join(lib, path, "SKILL.md"), text);
  };
  add("security/vault", "---\nname: vault\ndescription: Read secrets. Use when asked.\n---\n\n# Vault\n");
  add("cloud/odd", "---\nname: odd\ndescription: Shows it.\n---\n# Odd\n");
  mkdirSync(join(lib, "eng", "pack", ".claude-plugin"), { recursive: true });
  writeFileSync(join(lib, "eng", "pack", ".claude-plugin", "plugin.json"), "{}");
  add("eng/pack/skills/mode", '---\nname: "pack:mode"\ndescription: A mode. Use when asked.\n---\n# Mode\n');
  mkdirSync(join(home, ".sk"), { recursive: true });
  return {
    home,
    lib,
    write: (manifest: Record<string, unknown>) => writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, skills: {}, ...manifest })),
    sk: (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_TELEMETRY: "local" } }),
  };
}

// A prompt template as earlier versions of sync wrote it, signed with its checksum.
const oldTemplate = (body: string) => body.replace(/^---\n/, "---\nsk-menu-sha256: " + createHash("sha256").update(body).digest("hex") + "\n");

test("Pi gets a hidden skill per library skill, only when \"agents\" names it, and keeps the user's own skills and templates", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const prompts = join(piHome, "prompts");
  const menu = join(piHome, "skills", "sk-library");
  mkdirSync(prompts, { recursive: true });
  writeFileSync(join(prompts, "review.md"), "my review");
  writeFileSync(join(prompts, "security:vault.md"), oldTemplate('---\ndescription: "Read secrets."\nsk-library-id: "security:vault"\n---\nRead it.\n'));
  // The user's own Pi skill named like the library's cloud:odd entry.
  mkdirSync(join(piHome, "skills", "mine"), { recursive: true });
  writeFileSync(join(piHome, "skills", "mine", "SKILL.md"), "---\nname: cloud-odd\ndescription: Mine.\n---\nUSER_OWNED\n");
  // Without "agents" naming Pi, Pi gets no menu, and the templates earlier versions wrote go.
  w.write({ menu: true });
  const first = w.sk("sync");
  assert.equal(first.status, 0);
  assert.match(first.stdout, /did remove 1 Pi prompt templates earlier versions of sync wrote/);
  assert.deepEqual(readdirSync(prompts), ["review.md"]);
  assert.equal(existsSync(menu), false);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /cloud:odd shares the name cloud-odd with your own Pi skill, so it has no Pi menu entry/);
  assert.deepEqual(readdirSync(menu).filter(name => !name.startsWith(".")).sort(), ["pack-mode", "security-vault"]);
  const vault = readFileSync(join(menu, "security-vault", "SKILL.md"), "utf8");
  assert.match(vault, /^---\nname: "security-vault"\ndescription: "Read secrets\. Use when asked\."\ndisable-model-invocation: true\n/);
  assert.match(vault, /# Vault/);
  assert.match(readFileSync(join(piHome, "skills", "mine", "SKILL.md"), "utf8"), /USER_OWNED/);
  // A second sync changes nothing; the menu off takes out only what sync wrote.
  assert.doesNotMatch(w.sk("sync").stdout, /library menu/);
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(menu), false);
  assert.ok(existsSync(join(piHome, "skills", "mine", "SKILL.md")));
  // Taking Pi out of "agents" takes the menu out too.
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.ok(existsSync(join(menu, "security-vault", "SKILL.md")));
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  w.write({ menu: true, agents: { codex: { default: join(w.home, ".codex") } } });
  const dropped = w.sk("sync");
  assert.equal(dropped.status, 0, dropped.stderr);
  assert.equal(existsSync(menu), false);
  assert.deepEqual(readdirSync(prompts), ["review.md"]);
});

test("sk doctor checks Pi's own skill entry, not Cursor's picker", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const bin = join(w.home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "pi"), "#!/bin/sh\necho 1.10.0\n", { mode: 0o755 });
  const doctor = () => spawnSync(process.execPath, [SK, "doctor", "skill", "vault"], { cwd: w.home, encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: w.home, SKILLS_HOME: w.lib, SK_TELEMETRY: "local" } });
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const before = doctor();
  assert.match(before.stdout + before.stderr, /pi .*Pi skill \/skill:security-vault missing/);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const after = doctor();
  const out = after.stdout + after.stderr;
  assert.match(out, /pi .*Pi skill \/skill:security-vault passed/);
  assert.doesNotMatch(out.split("\n").filter(line => line.startsWith("pi ")).join("\n"), /Cursor/);
});

test("Pi named in a list of agents, as the README says, gets its menu, and loses it when the list drops it", () => {
  const w = world();
  const entry = join(w.home, ".pi", "agent", "skills", "sk-library", "security-vault", "SKILL.md");
  mkdirSync(join(w.home, ".pi", "agent"), { recursive: true });
  writeFileSync(join(w.home, ".pi", "agent", "settings.json"), "{}");
  w.write({ menu: true, agents: ["cursor", "pi"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(entry), run.stdout);
  w.write({ menu: true, agents: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(entry), false);
});
