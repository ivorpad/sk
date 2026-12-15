// Run: npm test
// Pi's library menu: an extension sync writes, with one command per library skill.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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

test("Pi gets a library extension with a command per skill, only when \"agents\" names it, and keeps the user's templates", async () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const prompts = join(piHome, "prompts");
  const ext = join(piHome, "extensions", "sk-library");
  mkdirSync(prompts, { recursive: true });
  writeFileSync(join(prompts, "review.md"), "my review");
  writeFileSync(join(prompts, "cloud:odd.md"), "my odd");
  writeFileSync(join(prompts, "security:vault.md"), oldTemplate('---\ndescription: "Read secrets."\nsk-library-id: "security:vault"\n---\nRead it.\n'));
  // A loose skill named like Pi's own /model, and one in a folder named skill.
  mkdirSync(join(w.lib, "model"));
  writeFileSync(join(w.lib, "model", "SKILL.md"), "---\nname: model\ndescription: x\n---\n");
  mkdirSync(join(w.lib, "skill", "x"), { recursive: true });
  writeFileSync(join(w.lib, "skill", "x", "SKILL.md"), "---\nname: x\ndescription: x\n---\n");
  // Without "agents" naming Pi, Pi gets no menu, and the templates earlier versions wrote go.
  w.write({ menu: true });
  const first = w.sk("sync");
  assert.equal(first.status, 0);
  assert.match(first.stdout, /did remove 1 Pi prompt templates earlier versions of sync wrote/);
  assert.deepEqual(readdirSync(prompts).sort(), ["cloud:odd.md", "review.md"]);
  assert.equal(existsSync(ext), false);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Kept your Pi prompt template \/cloud:odd; cloud:odd has no Pi command/);
  assert.match(run.stdout, /Pi's own \/model would run instead, so model has no Pi command/);
  assert.match(run.stdout, /Pi's own \/skill:x would run instead/);
  const listed = JSON.parse(readFileSync(join(ext, "skills.json"), "utf8"));
  assert.deepEqual(listed.map((s: { name: string }) => s.name), ["pack:mode", "security:vault"]);
  assert.equal(existsSync(join(piHome, "skills")), false);
  assert.equal(readFileSync(join(prompts, "cloud:odd.md"), "utf8"), "my odd");

  // The extension as Pi loads it: a pick sends Pi's skill block, and sk link's output becomes that block.
  const commands = new Map<string, { handler: (args: string) => Promise<void> }>();
  const hooks = new Map<string, (event: unknown) => Promise<unknown>>();
  const sent: string[] = [];
  const mod = await import(join(ext, "index.js") + "?" + Date.now());
  mod.default({ registerCommand: (name: string, c: { handler: (args: string) => Promise<void> }) => commands.set(name, c), on: (name: string, h: (event: unknown) => Promise<unknown>) => hooks.set(name, h), sendUserMessage: (text: string) => sent.push(text) });
  assert.deepEqual([...commands.keys()], ["pack:mode", "security:vault"]);
  await commands.get("security:vault")!.handler("rotate the staging key");
  const vaultDir = join(w.lib, "security", "vault");
  assert.equal(sent[0], `<skill name="security:vault" location="${join(vaultDir, "SKILL.md")}">\nReferences are relative to ${vaultDir}.\n\n# Vault\n</skill>\n\nrotate the staging key`);
  const linked = `Read ${join(vaultDir, "SKILL.md")} and follow it as the skill security:vault. Its base directory is ${vaultDir}: resolve its relative paths from there.\n`;
  const result = await hooks.get("tool_result")!({ toolName: "bash", isError: false, input: { command: "sk link security:vault" }, content: [{ type: "text", text: linked }] }) as { content: { text: string }[] };
  assert.equal(result.content[0].text, sent[0].split("\n\nrotate")[0]);
  assert.equal(await hooks.get("tool_result")!({ toolName: "bash", isError: false, input: { command: "cat notes.txt" }, content: [{ type: "text", text: linked }] }), undefined);

  // A second skill named in the same prompt comes in with the first, whether a command starts the prompt or not.
  const vaultBlock = sent[0].split("\n\nrotate")[0];
  const modeDir = join(w.lib, "eng", "pack", "skills", "mode");
  const modeBlock = `<skill name="pack:mode" location="${join(modeDir, "SKILL.md")}">\nReferences are relative to ${modeDir}.\n\n# Mode\n</skill>`;
  await commands.get("security:vault")!.handler("rotate it in /pack:mode, then /security:vault again and /tmp/x");
  assert.equal(sent[1], vaultBlock + "\n\n" + modeBlock + "\n\nrotate it in /pack:mode, then /security:vault again and /tmp/x");
  const input = (text: string, source = "interactive") => hooks.get("input")!({ text, source }) as Promise<{ action: string; text: string } | undefined>;
  assert.deepEqual(await input("rotate with $security:vault and (/pack:mode)"), { action: "transform", text: vaultBlock + "\n\n" + modeBlock + "\n\nrotate with $security:vault and (/pack:mode)" });
  assert.deepEqual(await input("/skill:x with /pack:mode"), { action: "transform", text: "/skill:x with /pack:mode\n\n" + modeBlock });
  assert.equal(await input("read /tmp/pack:mode and $HOME"), undefined);
  assert.equal(await input("use /pack:mode", "extension"), undefined);
  // $ lists the library anywhere and a pick writes /<name>; a later / lists it once a command starts the prompt.
  type Provider = { triggerCharacters: string[]; getSuggestions: (lines: string[], line: number, col: number, options: object) => Promise<{ prefix: string; items: { value: string }[] } | string>; applyCompletion: (lines: string[], line: number, col: number, item: { value: string }, prefix: string) => { lines: string[]; cursorCol: number } | string };
  let make: ((current: object) => Provider) | undefined;
  await hooks.get("session_start")!({});
  await (hooks.get("session_start") as unknown as (event: object, ctx: object) => Promise<void>)({}, { ui: { addAutocompleteProvider: (f: (current: object) => Provider) => { make = f; } } });
  const provider = make!({ getSuggestions: async () => "PI", applyCompletion: () => "PI" });
  assert.deepEqual(provider.triggerCharacters, ["$"]);
  const suggest = async (line: string, options = {}) => {
    const found = await provider.getSuggestions([line], 0, line.length, options);
    return typeof found === "string" ? found : [found.prefix, ...found.items.map((item) => item.value)];
  };
  assert.deepEqual(await suggest("rotate with $vau"), ["$vau", "/security:vault"]);
  assert.deepEqual(await suggest("rotate with $"), ["$", "/pack:mode", "/security:vault"]);
  assert.deepEqual(await suggest("/security:vault then /pa"), ["/pa", "/pack:mode"]);
  assert.deepEqual(await suggest("rotate with /"), ["/", "/pack:mode", "/security:vault"]);
  assert.deepEqual(await suggest("rotate with /ault"), ["/ault", "/security:vault"]);
  assert.equal(await suggest("/pa"), "PI");
  assert.equal(await suggest("  /"), "PI");
  assert.equal(await suggest("/security:vault then /pa", { force: true }), "PI");
  assert.equal(await suggest("/security:vault then /usr/lo"), "PI");
  const line = "rotate with $vau now";
  assert.deepEqual(provider.applyCompletion([line], 0, 16, { value: "/security:vault" }, "$vau"), { lines: ["rotate with /security:vault  now"], cursorLine: 0, cursorCol: 28 });
  assert.equal(provider.applyCompletion(["/pa"], 0, 3, { value: "pack:mode" }, "/pa"), "PI");

  // A compound command keeps the rest of its output and its other parts.
  const image = { type: "image", data: "x" };
  const compound = await hooks.get("tool_result")!({ toolName: "bash", isError: false, input: { command: "sk link security:vault && echo CHECK" }, content: [image, { type: "text", text: "BEFORE\n" + linked + "CHECK\n" }] }) as { content: { text?: string }[] };
  assert.deepEqual(compound.content[0], image);
  assert.equal(compound.content[1].text, "BEFORE\n" + sent[0].split("\n\nrotate")[0] + "\nCHECK\n");

  // A second sync changes nothing; the menu off takes out only what sync wrote.
  assert.doesNotMatch(w.sk("sync").stdout, /library menu/);
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(ext), false);
  // Taking Pi out of "agents" takes the menu out too.
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  assert.ok(existsSync(join(ext, "index.js")));
  mkdirSync(join(w.home, ".codex"), { recursive: true });
  w.write({ menu: true, agents: { codex: { default: join(w.home, ".codex") } } });
  const dropped = w.sk("sync");
  assert.equal(dropped.status, 0, dropped.stderr);
  assert.equal(existsSync(ext), false);
  assert.deepEqual(readdirSync(prompts).sort(), ["cloud:odd.md", "review.md"]);
});

test("sk doctor checks Pi's own library command, not Cursor's picker", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const bin = join(w.home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "pi"), "#!/bin/sh\necho 1.10.0\n", { mode: 0o755 });
  const doctor = () => spawnSync(process.execPath, [SK, "doctor", "skill", "vault"], { cwd: w.home, encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: w.home, SKILLS_HOME: w.lib, SK_TELEMETRY: "local" } });
  w.write({ menu: false, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const before = doctor();
  assert.match(before.stdout + before.stderr, /pi .*Pi command \/security:vault missing/);
  w.write({ menu: true, agents: { pi: { default: piHome } } });
  assert.equal(w.sk("sync").status, 0);
  const after = doctor();
  const out = after.stdout + after.stderr;
  assert.match(out, /pi .*Pi command \/security:vault passed/);
  assert.doesNotMatch(out.split("\n").filter(line => line.startsWith("pi ")).join("\n"), /Cursor/);
});

test("Pi named in a list of agents, as the README says, gets its menu, and loses it when the list drops it", () => {
  const w = world();
  const ext = join(w.home, ".pi", "agent", "extensions", "sk-library", "index.js");
  mkdirSync(join(w.home, ".pi", "agent"), { recursive: true });
  writeFileSync(join(w.home, ".pi", "agent", "settings.json"), "{}");
  w.write({ menu: true, agents: ["cursor", "pi"] });
  const run = w.sk("sync");
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(ext), run.stdout);
  w.write({ menu: true, agents: ["cursor"] });
  assert.equal(w.sk("sync").status, 0);
  assert.equal(existsSync(ext), false);
});

test("Pi's extension folder is sync's only when sync made it, and its removal leaves the user's files", () => {
  const w = world();
  const piHome = join(w.home, ".pi", "agent");
  const ext = join(piHome, "extensions", "sk-library");
  const on = () => { w.write({ menu: true, agents: { pi: { default: piHome } } }); return w.sk("sync"); };
  const off = () => { w.write({ menu: false, agents: { pi: { default: piHome } } }); return w.sk("sync"); };
  // The user's own folder of that name: sync writes nothing in it, on or off.
  mkdirSync(ext, { recursive: true });
  writeFileSync(join(ext, "skills.json"), "MY JSON");
  writeFileSync(join(ext, "user-note.txt"), "MY NOTE");
  const mine = () => [readdirSync(ext).sort(), readFileSync(join(ext, "skills.json"), "utf8"), readFileSync(join(ext, "user-note.txt"), "utf8")];
  const untouched = [["skills.json", "user-note.txt"], "MY JSON", "MY NOTE"];
  for (const run of [on(), on(), off()]) {
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(mine(), untouched);
  }
  assert.match(on().stdout, /holds files sync did not write, so Pi gets no library menu/);
  // A folder sync made: a note added later survives on, on again and off, and the folder stays for it.
  rmSync(ext, { recursive: true });
  assert.equal(on().status, 0);
  assert.deepEqual(readdirSync(ext).sort(), ["index.js", "skills.json"]);
  writeFileSync(join(ext, "user-note.txt"), "MY NOTE");
  assert.equal(on().status, 0);
  assert.equal(readFileSync(join(ext, "user-note.txt"), "utf8"), "MY NOTE");
  // The folder as 0.7.7 wrote it, with its own mark line, is still sync's: it is rewritten, not refused.
  writeFileSync(join(ext, "index.js"), "// Generated by sk sync for the library menu. sk rewrites or removes this folder; edits are lost.\nexport default function () {}\n");
  const upgraded = on();
  assert.match(upgraded.stdout, /did write Pi's library menu/);
  assert.match(readFileSync(join(ext, "index.js"), "utf8"), /tool_result/);
  assert.match(off().stdout, /keeping the files sync did not write/);
  assert.deepEqual(readdirSync(ext), ["user-note.txt"]);
  assert.equal(readFileSync(join(ext, "user-note.txt"), "utf8"), "MY NOTE");
});
