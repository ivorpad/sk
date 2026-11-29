import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  const env = { ...process.env, PATH: root, SK_MANIFEST: join(root, "user.json"), SK_STATE: join(root, "state"),
    MCPORTER_CONFIG: config, NO_COLOR: "1" };

  async function pick(answers: [string, string[]][]) {
    const child = spawn(process.execPath, ["--import", terminal, cli, "codemode", "add", "docs"],
      { cwd: root, env, timeout: 10_000 });
    const finished = once(child, "close");
    let pending = "", transcript = "", stderr = "";
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.stdout.setEncoding("utf8");
    for await (const chunk of child.stdout) {
      const text = stripVTControlCharacters(String(chunk));
      pending += text;
      transcript += text;
      if (!answers.length && (pending.includes("Saved docs in") || pending.includes("Cancelled"))) child.stdin.end();
      if (answers.length && pending.includes(answers[0][0])) {
        const [, keys] = answers.shift()!;
        pending = "";
        assert.equal(readFileSync(manifest, "utf8"), original);
        for (const key of keys) {
          child.stdin.write(key);
          await delay(25);
        }
      }
    }
    const [status] = await finished;
    assert.equal(status, 0, stderr + transcript.slice(-1200));
    assert.deepEqual(answers, [], transcript);
    assert.match(transcript, /Current \/docs/);
  }

  await pick([["Choose a call for docs", ["\x1b"]]]);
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
    ["Choose a call for docs", ["CLI command", "\r"]],
    ["Command and arguments", ["cat", "\r"]],
    ["Value for stdin", ["\r"]],
  ];
  await pick([...calls, ["Replace /docs", ["\x1b"]]]);
  assert.equal(readFileSync(manifest, "utf8"), original);
  await pick([...calls, ["Replace /docs", ["\r"]]]);
  assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")), { workflows: {
    docs: { ...metadata, steps: [{ as: "cat", cli: ["cat"], stdin: { from: "input" } }] }, other: sibling,
  } });
});
