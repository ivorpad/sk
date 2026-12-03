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

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
// Exercise the terminal path through the CLI using pipes controlled by the test.
const terminal = "data:text/javascript," + encodeURIComponent(`
  Object.assign(process.stdin, { isTTY: true, setRawMode(raw) { this.isRaw = raw; return this; } });
  Object.assign(process.stdout, { isTTY: true, columns: 120, rows: 40 });
`);

async function terminalRun(root: string, env: NodeJS.ProcessEnv, args: string[], answers: [string, string[]][], beforeKey?: () => void) {
  const child = spawn(process.execPath, ["--import", terminal, cli, ...args],
    { cwd: root, env: { ...env, TERM: "xterm-256color" }, timeout: 10_000 });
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
  writeFileSync(join(root, "cat"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = { ...process.env, PATH: root, SK_DISCOVERY_SYSTEM_PATHS: "0", SK_MANIFEST: join(root, "user.json"), SK_STATE: join(root, "state"),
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
  const differentCalls = spawnSync(process.execPath, [cli, "codemode", "add", "docs", "--cli", "cat", "--confirmation", "ask"],
    { cwd: root, env, encoding: "utf8" });
  assert.equal(differentCalls.status, 2);
  assert.match(differentCalls.stderr, /sk codemode add docs in a terminal to replace it/);
  assert.equal(readFileSync(manifest, "utf8"), original);

  const calls: [string, string[]][] = [
    ["Choose a CLI or MCP tool for /docs", ["cat", "\r"]],
    ["Enter arguments for cat", ["\r"]],
    ["Choose input for cat", ["Connect standard input", "\r"]],
    ["Value for stdin", ["\r"]],
    ["Ask before each run?", ["ask", "\r"]],
  ];
  await pick([...calls, ["Replace /docs", ["\x1b"]]]);
  assert.equal(readFileSync(manifest, "utf8"), original);
  await pick([...calls, ["Replace /docs", ["\x1b[B", "\r"]]]);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")), { workflows: {
    docs: { ...metadata, steps: [{ as: "cat", cli: ["cat"], confirmation: "ask", stdin: { from: "input" } }] }, other: sibling,
  } });
});

test("the picker edits a saved sequence in place and runs its literal bindings", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-step-bindings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = join(root, ".sk.json"), config = join(root, "mcporter.json");
  writeFileSync(config, '{"mcpServers":{}}');
  writeFileSync(join(root, "format.ts"), "export function format(value: string) { return 'Script: ' + value; }");
  const steps = [{script: "format.ts#format"}, {cli: [process.execPath, "-e", "process.stdin.pipe(process.stdout)"]}];
  const initial = {workflows: {format: {steps, description: "fixture", owner: "team", bindings: {"1": [{literal: "original"}]}}}};
  const original = JSON.stringify(initial);
  writeFileSync(manifest, original);
  const env = {...process.env, HOME: root, PATH: root, MCPORTER_CONFIG: config, SK_DISCOVERY_SYSTEM_PATHS: "0",
    SK_STATE: join(root, "state"), SK_MANIFEST: join(root, "user.json"), NO_COLOR: "1"};
  const command = ["codemode", "add", "format"];
  const down = "\x1b[B", enter = "\r";
  const edit = (): [string, string[]][] => [
    ["Choose a CLI or MCP tool", ["Edit existing step bindings…", enter]],
    ["Review task bindings", [down, enter]],
    ["Choose a step to edit", [down, enter]],
    ["Choose an argument", [enter]],
    ["cli · stdin", [down, enter]],
    ["Value for stdin", ['a "quoted" value', enter]],
  ];
  await terminalRun(root, env, command, [...edit(), ["Review task bindings", ["\x1b"]]]);
  assert.equal(readFileSync(manifest, "utf8"), original);
  const run = () => spawnSync(process.execPath, [cli, "run", "format", "--confirm", "format.step2"], {cwd: root, env, encoding: "utf8"});
  const before = run();
  assert.equal(before.status, 0, before.stderr);
  assert.match(before.stdout, /Script: original/);
  await terminalRun(root, env, command, [...edit(), ["Review task bindings", [enter]]]);
  const flow = JSON.parse(readFileSync(manifest, "utf8")).workflows.format;
  assert.deepEqual(flow, {...initial.workflows.format, bindings: {"1": [{literal: "original"}], "2": [{literal: 'a "quoted" value'}]}});
  const after = run();
  assert.equal(after.status, 0, after.stderr);
  assert.match(after.stdout.replaceAll('\\"', '"'), /a "quoted" value/);

  const trial = await terminalRun(root, env, ["codemode", "add"], [
    ["Name this command", ["fresh", enter]],
    ["Choose a CLI or MCP tool", ["Script function…", enter]],
    ["Script path, optionally followed by #exportName", ["format.ts#format", enter]],
    ["Review task bindings", [down, down, enter]],
    ["Input to try", ["trial-value", enter]],
    ["Review task bindings", [enter]],
  ]);
  assert.match(trial, /Script: trial-value/);
  const fresh = spawnSync(process.execPath, [cli, "run", "fresh", "saved-value"], {cwd: root, env, encoding: "utf8"});
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.match(fresh.stdout, /Script: saved-value/);
});

test("check the exact CLI name, enter fixed words, try the user's text and run the saved command", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-cli-picker-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), log = join(root, "events"), manifest = join(root, ".sk.json");
  mkdirSync(bin);
  const config = join(root, "mcporter.json");
  writeFileSync(config, '{"mcpServers":{}}');
  const env = { ...process.env, PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0", MCPORTER_CONFIG: config, HOME: root, CODEX_HOME: join(root, "codex"),
    SK_STATE: join(root, "state"), SK_MANIFEST: join(root, "user.json"), NO_COLOR: "1", EVENTS: log };
  writeFileSync(join(bin, "quill"), "#!" + process.execPath + "\n" + [
    'const fs = require("node:fs"), argv = process.argv.slice(2);',
    'const stdin = fs.readFileSync(0, "utf8");',
    'fs.appendFileSync(process.env.EVENTS, JSON.stringify({argv,stdin}) + "\\n");',
    'console.log("found it");', ""].join("\n"), { mode: 0o755 });
  writeFileSync(join(bin, "orly-helper"), '#!/bin/sh\nprintf "unexpected run" >> "$EVENTS"\n', { mode: 0o755 });
  const command = ["codemode", "add", "lookup"];
  await terminalRun(root, env, command, [
    ["Choose a CLI or MCP tool", ["orly", "\r"]],
    ["Command not found: orly", ["\x7f", "\x7f", "\x7f", "\x7f", "quill", "\r"]],
    ["Enter arguments for quill", ["\x1b"]],
  ]);
  assert.ok(!existsSync(manifest) && !existsSync(log));
  const question = "how  queues handle 'late' jobs?";
  const transcript = await terminalRun(root, env, command, [
    ["Choose a CLI or MCP tool", ["quill", "\r"]],
    ["Enter arguments for quill", ['seek --in "team docs', "\r"]],
    ["Close the quoted argument.", ['"', "\r"]],
    ["Choose input for quill seek", ["\r"]],
    ["Ask before each run?", ["ask", "\r"]],
    ["Try /lookup", ["\r"]],
    ["Type an example after /lookup", [question, "\r"]],
    ["Run quill seek", ["y"]],
    ["Result from /lookup", ["\r"]],
  ], () => assert.ok(!existsSync(manifest)));
  assert.match(transcript, /found it/);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")).workflows.lookup.steps,
    [{ as: "quill", cli: ["quill", "seek", "--in", "team docs"], confirmation: "ask", args: [{ from: "input" }] }]);
  const events = () => readFileSync(log, "utf8").trim().split("\n").map(s => JSON.parse(s));
  const expected = { argv: ["seek", "--in", "team docs", question], stdin: "" };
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
  const rest = ["--out", "--runner", "--args", "two words", "", "--confirm", "literal", "--help"];
  writeFileSync(manifest, JSON.stringify({workflows:{lookup:{steps:[{as:"quill",cli:["quill"],args:[{rest:true}]}]}}}));
  assert.equal(run("--confirm", "lookup.step1", "--", ...rest).status, 0);
  assert.deepEqual(events().at(-1), {argv:rest, stdin:""});
});

test("save and edit fixed arguments without launching the CLI or losing later inputs", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-cli-fixed-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const config = join(root, "mcporter.json"), manifest = join(root, ".sk.json"), log = join(root, "events");
  writeFileSync(config, '{"mcpServers":{}}');
  writeFileSync(join(root, "quill-helper"), '#!/bin/sh\nprintf x >> "$EVENTS"\n', {mode: 0o755});
  const env = {...process.env, PATH: root, SK_DISCOVERY_SYSTEM_PATHS: "0", HOME: root, MCPORTER_CONFIG: config, SK_STATE: join(root, "state"),
    SK_MANIFEST: join(root, "user.json"), EVENTS: log, NO_COLOR: "1"};
  const command = ["codemode", "add", "count"];
  await terminalRun(root, env, command, [
    ["Choose a CLI or MCP tool", ["quill", "\x1b[B", "\r"]],
    ["Enter arguments for quill-helper", ['--label "two words" ""', "\r"]],
    ["Choose input for quill-helper", ["Skip input", "\r"]],
    ["Ask before each run?", ["ask", "\r"]],
    ["Save /count", ["\x1b[B", "\r"]],
  ]);
  const saved = () => JSON.parse(readFileSync(manifest, "utf8")).workflows.count.steps;
  const cli = ["quill-helper", "--label", "two words", ""];
  assert.deepEqual(saved(), [{as: "quill-helper", cli, confirmation: "ask"}]);
  assert.ok(!existsSync(log));

  const bindings = [{param: "file"}, "--", {rest: true}], stdin = {literal: "data"};
  writeFileSync(manifest, JSON.stringify({workflows: {count: {steps: [
    {as: "quill-helper", cli, args: ["before", ...bindings], stdin},
  ]}}}));
  await terminalRun(root, env, command, [
    ["Edit a step", ["\x1b[B", "\x1b[B", "\r"]],
    ["Edit arguments", ["\r"]],
    ["Enter arguments for quill-helper", [" --quiet", "\r"]],
    ["Keep these inputs", ["\r"]],
    ["Ask before each run?", ["ask", "\r"]],
    ["Save /count", ["\x1b[B", "\r"]],
  ]);
  assert.deepEqual(saved(), [{as: "quill-helper", cli: [...cli, "before", "--quiet"], confirmation: "ask", args: bindings, stdin}]);
  await terminalRun(root, env, command, [
    ["Edit a step", ["\x1b[B", "\x1b[B", "\r"]],
    ["Set up this step again", ["\x1b[B", "\x1b[B", "\r"]],
    ["Choose a CLI or MCP tool", ["quill-helper", "\r"]],
    ["Enter arguments for quill-helper", ["ask", "\r"]],
    ["Use the text after /count", ["\r"]],
    ["Ask before each run?", ["ask", "\r"]],
    ["Save /count", ["\x1b[B", "\r"]],
  ]);
  assert.deepEqual(saved(), [{as: "quill-helper", cli: ["quill-helper", "ask"], confirmation: "ask", args: [{from: "input"}]}]);
  assert.ok(!existsSync(log));
});
