import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));

test("a group:name task in ~/.sk/config.json runs, confirms by its step and gets library menu names", t => {
  const h = mkdtempSync(join(tmpdir(), "sk-groups-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  const manifest = join(h, "sk", "config.json");
  mkdirSync(join(h, "sk", "workflows"), { recursive: true });
  mkdirSync(join(h, "work"));
  writeFileSync(join(h, "sk", "workflows", "shout.ts"), "export const shout = (out: string) => ({ said: String(out).trim().toUpperCase() });\n");
  const write = (workflows: object) => writeFileSync(manifest, JSON.stringify({ agents: ["opencode", "codex"], menu: true, workflows }));
  write({ "display:hello": { description: "Say hello.", steps: [{ cli: ["echo", "hello"] }, { script: "./workflows/shout.ts#shout" }] } });
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: join(h, "home"), USERPROFILE: join(h, "home"), SK_HOME: join(h, "sk"), SK_STATE: join(h, "state"),
    SK_MANIFEST: manifest, SKILLS_HOME: join(h, "library"), XDG_CONFIG_HOME: join(h, "home", ".config"),
  };
  for (const key of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "OPENCODE_CONFIG_DIR", "OPENCODE_CONFIG", "COPILOT_HOME", "SK_MCP_ADAPTER"]) delete env[key];
  const sk = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: join(h, "work"), env, encoding: "utf8", input: "" });

  assert.match(sk("run", "display:hello").stderr, /--confirm display:hello\.step1/);
  const ran = sk("run", "display:hello", "--confirm", "display:hello.step1");
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /"said": "HELLO"/);

  const synced = sk("sync");
  assert.equal(synced.status, 0, synced.stderr);
  const skill = join(h, "sk", "task-skills", "display", "hello", "SKILL.md");
  assert.match(readFileSync(skill, "utf8"), /Run `sk run display:hello`/);
  assert.ok(existsSync(join(h, "home", ".config", "opencode", "skills", "sk-library", "display:hello", "SKILL.md")));
  assert.ok(existsSync(join(h, "home", ".codex", "plugins", "cache", "sk", "display", "local", "skills", "hello", "SKILL.md")));
  assert.ok(!existsSync(join(h, "home", ".config", "opencode", "commands", "display-hello.md")), "no plain workflow picker as well");

  const extra = join(h, "home", ".codex", "plugins", "cache", "sk", "display", "local", "skills", "hello", "notes.txt");
  writeFileSync(extra, "Keep these notes.");
  const removed = sk("remove", "display:hello");
  assert.equal(removed.status, 0, removed.stderr);
  assert.ok(!existsSync(join(h, "home", ".config", "opencode", "skills", "sk-library", "display:hello", "SKILL.md")));
  assert.ok(!existsSync(join(h, "home", ".codex", "plugins", "cache", "sk", "display", "local", "skills", "hello", "SKILL.md")));
  assert.equal(readFileSync(extra, "utf8"), "Keep these notes.");
  assert.ok(!existsSync(dirname(skill)), "a removed task loses its menu folder");

  const project = join(h, "work", ".sk.json");
  writeFileSync(project, JSON.stringify({ workflows: { "display:hello": { steps: [{ cli: ["echo", "hi"] }] } } }));
  assert.match(sk("run", "display:hello").stderr, /group:name tasks go in your own ~\/\.sk\/config\.json/);
});
