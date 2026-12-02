import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { adaptation, materialize } from "../src/adapt.mjs";
import { executeComposition } from "../src/composition.ts";

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), "sk-g1-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("authoring an unqualified tool uses its selected stdio registration's allowlist", t => {
  const cwd = directory(t);
  const config = join(cwd, ".codex");
  mkdirSync(config);
  const fixture = fileURLToPath(new URL("../examples/codemode/server.ts", import.meta.url));
  writeFileSync(join(config, "config.toml"), [
    "[mcp_servers.tickets]", "command = " + JSON.stringify(process.execPath),
    "args = " + JSON.stringify([fixture, "tickets"]),
  ].join("\n"));
  const manifest = join(cwd, "policies.json");
  const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
  function author(task, allow) {
    writeFileSync(manifest, JSON.stringify({ codeMode: {
      tickets: { allow: ["lookup"] }, "codex:tickets": { allow },
    } }));
    const r = spawnSync(process.execPath, [cli, "codemode", "add", task, "--tool", "tickets.lookup"], {
      cwd, env: { HOME: cwd, USERPROFILE: cwd, PATH: cwd, SK_DISCOVERY_SYSTEM_PATHS: "0",
        CODEX_HOME: config, SK_MANIFEST: manifest, SK_STATE: join(cwd, "state") },
      encoding: "utf8", timeout: 15000,
    });
    assert.ifError(r.error);
    return r;
  }
  const allowed = author("read-ticket", ["lookup"]);
  assert.equal(allowed.status, 0, allowed.stderr);
  const denied = author("other-ticket", []);
  assert.equal(denied.status, 2, denied.stdout);
  assert.match(denied.stderr, /unavailable or denied/);
});

test("adding invocation policy to a flow mapping preserves sibling fields", t => {
  const from = directory(t), dir = join(directory(t), "installed");
  mkdirSync(join(from, "agents"));
  writeFileSync(join(from, "SKILL.md"), "---\nmetadata:\n  sk-invocation: explicit\n---\n");
  const policyFile = join("agents", "openai.yaml");
  const source = 'policy: { owner: team }\ninterface: { display_name: "Proof" }\n';
  writeFileSync(join(from, policyFile), source);
  materialize({ from, dir, change: adaptation("codex", from), agent: "codex", skill: "demo", digest: "1" });
  assert.equal(readFileSync(join(from, policyFile), "utf8"), source);
  assert.deepEqual(parse(readFileSync(join(dir, policyFile), "utf8")), {
    policy: { owner: "team", allow_implicit_invocation: false }, interface: { display_name: "Proof" },
  });
});

test("a confirmed named child times out before a later step can run", async t => {
  const dir = directory(t);
  const steps = [
    { as: "slow", cli: [process.execPath, "-e", "setTimeout(() => console.log(1), 32000)"] },
    { as: "next", tool: "server.next", args: {} },
  ];
  let calls = 0;
  await assert.rejects(executeComposition("task", { file: join(dir, ".sk.json"), steps, calls: steps },
    {}, new Set(["task.step1"]), async () => ++calls), /failed/);
  assert.equal(calls, 0);
});
