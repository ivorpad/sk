import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
// Exercise the terminal path through the CLI using pipes controlled by the test.
const terminal = "data:text/javascript," + encodeURIComponent(`
  Object.assign(process.stdin, { isTTY: true, setRawMode(raw) { this.isRaw = raw; return this; } });
  Object.assign(process.stdout, { isTTY: true, columns: 120, rows: 40 });
`);

async function terminalRun(root: string, env: NodeJS.ProcessEnv, args: string[], answers: [string, string[]][], beforeKey?: () => void) {
  const child = spawn(process.execPath, ["--import", terminal, cli, ...args],
    { cwd: root, env, timeout: 10_000 });
  const finished = once(child, "close");
  let pending = "", transcript = "", stderr = "";
  child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
  child.stdout.setEncoding("utf8");
  for await (const chunk of child.stdout) {
    const text = stripVTControlCharacters(String(chunk));
    pending += text;
    transcript += text;
    if (!answers.length && (pending.includes("Saved ") || pending.includes("Cancelled") ||
      (args[0] === "run" && pending.includes(" bytes)")))) child.stdin.end();
    if (answers.length && pending.includes(answers[0][0])) {
      const [, keys] = answers.shift()!;
      pending = "";
      beforeKey?.();
      for (const key of keys) {
        child.stdin.write(key);
        await delay(25);
      }
    }
  }
  const [status] = await finished;
  assert.equal(status, 0, stderr + transcript.slice(-1200));
  assert.deepEqual(answers, [], transcript);
  return transcript;
}


test("bare add can cancel or replace a legacy task without disturbing its metadata or siblings", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-existing-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".git"));
  const manifest = join(root, ".sk.json");
  const metadata = { description: "Look up docs", picker: "manual", owner: "docs team" };
  const old = {
    ...metadata, mode: "tools", route: "context7-docs", libraries: { OpenSearch: "/old/library" },
    steps: [{ tool: "mcporter:context7.resolve-library-id" }, { tool: "mcporter:context7.query-docs" }],
  };
  const sibling = { steps: [{ cli: ["echo", "example"] }] };
  const original = JSON.stringify({ workflows: { docs: old, other: sibling } });
  writeFileSync(manifest, original);
  const config = join(root, "mcporter.json");
  writeFileSync(config, '{"mcpServers":{}}');
  writeFileSync(join(root, "cat"), "#!/bin/sh\necho 'Usage: cat [file...]'\n", { mode: 0o755 });
  const env = { ...process.env, PATH: root, SK_MANIFEST: join(root, "user.json"), SK_STATE: join(root, "state"),
    MCPORTER_CONFIG: config, NO_COLOR: "1" };

  async function pick(answers: [string, string[]][]) {
    const transcript = await terminalRun(root, env, ["codemode", "add", "docs"], answers, () => {
      assert.equal(readFileSync(manifest, "utf8"), original);
    });
    assert.match(transcript, /Current \/docs/);
  }

  await pick([["Choose a CLI or MCP tool for /docs", ["\x1b"]]]);
  assert.equal(readFileSync(manifest, "utf8"), original);
  const nonInteractive = spawnSync(process.execPath, [cli, "codemode", "add", "docs"],
    { cwd: root, env, encoding: "utf8" });
  assert.equal(nonInteractive.status, 2);
  assert.match(nonInteractive.stderr, /sk codemode add docs in a terminal/);
  const differentCalls = spawnSync(process.execPath, [cli, "codemode", "add", "docs", "--cli", "cat"],
    { cwd: root, env, encoding: "utf8" });
  assert.equal(differentCalls.status, 2);
  assert.match(differentCalls.stderr, /sk codemode add docs in a terminal to replace it/);
  assert.equal(readFileSync(manifest, "utf8"), original);

  const calls: [string, string[]][] = [
    ["Choose a CLI or MCP tool for /docs", ["cat", "\r"]],
    ["Add arguments to cat", ["Connect standard input", "\r"]],
    ["Value for stdin", ["\r"]],
  ];
  await pick([...calls, ["Replace /docs", ["\x1b"]]]);
  assert.equal(readFileSync(manifest, "utf8"), original);
  await pick([...calls, ["Replace /docs", ["\x1b[B", "\r"]]]);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")), { workflows: {
    docs: { ...metadata, steps: [{ as: "cat", cli: ["cat"], stdin: { from: "input" } }] }, other: sibling,
  } });
});

test("find a CLI, choose its action, try the user's exact text and run the saved command in a fresh process", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-cli-picker-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), log = join(root, "events"), manifest = join(root, ".sk.json");
  mkdirSync(bin);
  const config = join(root, "mcporter.json");
  writeFileSync(config, '{"mcpServers":{}}');
  const env = { ...process.env, PATH: bin, MCPORTER_CONFIG: config, HOME: root, CODEX_HOME: join(root, "codex"),
    SK_STATE: join(root, "state"), SK_MANIFEST: join(root, "user.json"), NO_COLOR: "1", EVENTS: log };
  writeFileSync(join(bin, "quill"), "#!" + process.execPath + "\n" + [
    'const fs = require("node:fs"), argv = process.argv.slice(2);',
    'if (argv.at(-1) === "--help") {',
    ' console.log(argv.length === 1 ? "Commands:\\n  seek   Search text" : "Usage: quill seek <question>\\nOptions:\\n  --limit COUNT  Limit results");',
    '} else {',
    ' const stdin = fs.readFileSync(0, "utf8");',
    ' fs.appendFileSync(process.env.EVENTS, JSON.stringify({argv,stdin}) + "\\n");',
    ' console.log("found it");',
    '}', ""].join("\n"), { mode: 0o755 });
  const command = ["codemode", "add", "lookup"];
  await terminalRun(root, env, command, [
    ["Choose a CLI or MCP tool", ["sdsds"]], ["Command not found: sdsds", ["\x1b"]],
  ]);
  assert.ok(!existsSync(manifest) && !existsSync(log));
  const question = "how  queues handle 'late' jobs?";
  const transcript = await terminalRun(root, env, command, [
    ["Choose a CLI or MCP tool", ["quill", "\r"]],
    ["Choose an action for quill", ["seek", "\r"]],
    ["Add arguments to quill seek", ["--limit", "\r"]],
    ["Set --limit COUNT", ["3", "\r"]],
    ["Add arguments to quill seek --limit 3", ["Use the text after /lookup", "\r"]],
    ["Try /lookup", ["\r"]],
    ["Type an example after /lookup", [question, "\r"]],
    ["Run quill seek", ["y"]],
    ["Result from /lookup", ["\r"]],
  ], () => assert.ok(!existsSync(manifest)));
  assert.match(transcript, /found it/);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")).workflows.lookup.steps,
    [{ as: "quill", cli: ["quill", "seek"], args: ["--limit", "3", { from: "input" }] }]);
  const events = () => readFileSync(log, "utf8").trim().split("\n").map(s => JSON.parse(s));
  const expected = { argv: ["seek", "--limit", "3", question], stdin: "" };
  assert.deepEqual(events(), [expected]);
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, "run", "lookup", ...args], {cwd: root, env, encoding:"utf8"});
  const denied = run(question);
  assert.equal(denied.status, 2);
  assert.match(denied.stderr, /--confirm lookup.step1/);
  assert.deepEqual(events(), [expected]);
  assert.equal(run(question, "--confirm", "lookup.step1").status, 0);
  assert.deepEqual(events(), [expected, expected]);
  await terminalRun(root, env, ["run", "lookup", question], [["Run quill seek", ["y"]]]);
  assert.deepEqual(events(), [expected, expected, expected]);
  const rest = ["--out", "--runner", "--args", "two words", "", "--confirm", "literal"];
  writeFileSync(manifest, JSON.stringify({workflows:{lookup:{steps:[{as:"quill",cli:["quill"],args:[{rest:true}]}]}}}));
  assert.equal(run("--confirm", "lookup.step1", "--", ...rest).status, 0);
  assert.deepEqual(events().at(-1), {argv:rest, stdin:""});
});
