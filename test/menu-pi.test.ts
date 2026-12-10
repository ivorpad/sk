// Run: npm test
// Pi's library menu: one prompt template per library skill in <pi home>/prompts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

test("Pi gets a prompt template per library skill, only when \"agents\" names it, and keeps its own commands and the user's templates", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const prompts = join(piHome, "prompts");
  mkdirSync(prompts, { recursive: true });
  writeFileSync(join(prompts, "review.md"), "my review");
  writeFileSync(join(prompts, "cloud:odd.md"), "my odd");
  // A loose skill named like Pi's own /model, a group Pi reads as /skill:<name>, and a path Pi would fill in.
  mkdirSync(join(w.lib, "model"));
  writeFileSync(join(w.lib, "model", "SKILL.md"), "---\nname: model\ndescription: x\n---\n");
  mkdirSync(join(w.lib, "skill", "x"), { recursive: true });
  writeFileSync(join(w.lib, "skill", "x", "SKILL.md"), "---\nname: x\ndescription: x\n---\n");
  mkdirSync(join(w.lib, "cloud", "cost$1"));
  writeFileSync(join(w.lib, "cloud", "cost$1", "SKILL.md"), "---\nname: cost\ndescription: x\n---\n");
  // Without "agents" naming Pi, the menu leaves Pi alone.
  w.write({ menu: true });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(prompts).sort(), ["cloud:odd.md", "review.md"]);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Kept existing Pi prompt template \/cloud:odd; cloud:odd has no Pi prompt template/);
  assert.match(run.stdout, /Pi's own \/model would run instead, so model has no Pi prompt template/);
  assert.match(run.stdout, /Pi's own \/skill:x would run instead/);
  assert.match(run.stdout, /Pi would read part of .*cost\$1 as prompt template syntax/);
  const vault = readFileSync(join(prompts, "security:vault.md"), "utf8");
  assert.match(vault, /^---\nsk-menu-sha256: [a-f0-9]{64}\ndescription: "Read secrets\. Use when asked\."\nsk-library-id: "security:vault"\n---\n/);
  assert.match(vault, new RegExp(`Read ${join(w.lib, "security", "vault", "SKILL.md").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} now`));
  assert.match(vault, /The user's request, if any: \$ARGUMENTS\n$/);
  assert.ok(existsSync(join(prompts, "pack:mode.md")));
  assert.equal(readFileSync(join(prompts, "cloud:odd.md"), "utf8"), "my odd");
  // A second sync changes nothing; the menu off takes out only what sync wrote.
  assert.doesNotMatch(w.sk("sync").stdout, /Pi library prompt templates/);
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.deepEqual(readdirSync(prompts).sort(), ["cloud:odd.md", "review.md"]);
  // Taking Pi out of "agents" takes the templates out too.
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.ok(existsSync(join(prompts, "security:vault.md")));
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  w.write({ menu: true, agents: { codex: { default: join(w.home, ".codex") } } });
  const dropped = w.sk("sync");
  assert.equal(dropped.status, 0, dropped.stderr);
  assert.deepEqual(readdirSync(prompts).sort(), ["cloud:odd.md", "review.md"]);
});

test("sk doctor checks Pi's own prompt template, not Cursor's picker", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const bin = join(w.home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "pi"), "#!/bin/sh\necho 1.7.0\n", { mode: 0o755 });
  const doctor = () => spawnSync(process.execPath, [SK, "doctor", "skill", "vault"], { cwd: w.home, encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: w.home, SKILLS_HOME: w.lib, SK_TELEMETRY: "local" } });
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const before = doctor();
  assert.match(before.stdout + before.stderr, /pi .*Pi prompt template \/security:vault missing/);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const after = doctor();
  const out = after.stdout + after.stderr;
  assert.match(out, /pi .*Pi prompt template \/security:vault passed/);
  assert.doesNotMatch(out.split("\n").filter(line => line.startsWith("pi ")).join("\n"), /Cursor/);
});

test("Pi named in a list of agents, as the README says, gets its templates, and loses them when the list drops it", () => {
  const w = world();
  const prompts = join(w.home, ".pi", "agent", "prompts");
  mkdirSync(join(w.home, ".pi", "agent"), { recursive: true });
  writeFileSync(join(w.home, ".pi", "agent", "settings.json"), "{}");
  w.write({ menu: true, agents: ["cursor", "pi"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(join(prompts, "security:vault.md")), run.stdout);
  w.write({ menu: true, agents: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(join(prompts, "security:vault.md")), false);
});
