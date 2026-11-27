import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const owners = new Map([["T-17", "Ada"], ["T-18", "Sam"]]);
const id = process.argv[2] ?? "T-17";
if (process.argv.length > 3 || !owners.has(id)) {
  console.error("Usage: node examples/codemode/run.ts [T-17|T-18]");
  process.exit(2);
}
const folder = mkdtempSync(join(tmpdir(), "sk-codemode-example-"));
try {
  const fixture = join(import.meta.dirname, "server.ts");
  const config = join(folder, "mcporter.json");
  const state = join(folder, "state");
  const mcpServers = Object.fromEntries(["tickets", "directory"].map(server => [
    server, { command: process.execPath, args: [fixture, server] },
  ]));
  writeFileSync(config, JSON.stringify({ imports: [], mcpServers }));
  const output = execFileSync("sk", [
    "codemode", "run", "tickets", "owner", "--args", JSON.stringify({ id }),
    "--confirm", "tickets.lookup", "--confirm", "directory.lookup",
  ], {
    cwd: folder,
    env: { ...process.env, SK_MANIFEST: join(import.meta.dirname, ".sk.json"), SK_STATE: state, MCPORTER_CONFIG: config },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const resultLine = /^(.+) \(\d+ bytes\)$/m.exec(output);
  assert.ok(resultLine, "sk did not report a result file");
  const result = JSON.parse(readFileSync(resultLine[1], "utf8"));
  const events = readFileSync(join(state, "usage.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
  const calls = events.filter(event => event.event === "gateway" && event.exit === 0).map(event => `${event.server}.${event.tool}`);
  assert.deepEqual(calls, ["tickets.lookup", "directory.lookup"]);
  assert.deepEqual(result, { ticket: id, owner: owners.get(id) });
  console.log(calls.join(" -> "));
  console.log(JSON.stringify(result));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
