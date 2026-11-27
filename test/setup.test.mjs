import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spanFor, telemetry } from "../skills/sk/scripts/ship.mjs";
import { serviceUnit } from "../skills/sk/scripts/service.mjs";
const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.mjs", import.meta.url));
test("setup dry-run, adoption, update and uninstall restore config and the original skill", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-setup-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const name of ["claude", "codex", "cursor-agent", "opencode"])
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const env = {
    HOME: root,
    PATH: bin,
    SK_STATE: join(root, "state"),
    SK_MANIFEST: join(root, "manifest.json"),
    SKILLS_HOME: join(root, "library"),
  };
  const original = {
    ".claude/skills/sample/SKILL.md": "---\nname: sample\ndescription: sample\n---\n",
    ".claude.json": '{ "mcpServers": {} }\n',
    ".codex/config.toml": "# initial bytes",
    ".codex/AGENTS.md": "original\n",
    ".config/opencode/opencode.jsonc": "{\n// retained comment\n}\n",
    ".cursor/hooks.json": '{"version":1, "hooks":{}}',
  };
  for (const [p, s] of Object.entries(original)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), s);
  }
  function run(...args) {
    const p = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr + p.stdout);
  }
  run("setup", "--adopt", "--dry-run");
  assert.equal(existsSync(env.SK_STATE), false);
  run("setup", "--adopt");
  assert.equal(existsSync(join(root, "library/sample/SKILL.md")), true);
  const first = readFileSync(join(root, ".claude.json"), "utf8");
  run("setup");
  run("update");
  assert.equal(readFileSync(join(root, ".claude.json"), "utf8"), first);
  run("uninstall");
  run("uninstall");
  for (const [p, s] of Object.entries(original)) assert.equal(readFileSync(join(root, p), "utf8"), s, p);
  for (const p of [
    "manifest.json",
    "manifest.lock.json",
    "library/sample",
    ".claude/skills/sk",
    ".codex/config.toml.bak-sk-menu",
    ".codex/hooks.json",
    ".config/opencode/plugins/sk-telemetry.js",
    ".cursor/skills/sk-library",
  ])
    assert.equal(existsSync(join(root, p)), false, p);
});
test("OTLP retries with the same parent and keeps a partial tail until the next flush", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-otlp-")),
    saved = { SK_STATE: process.env.SK_STATE, SK_MANIFEST: process.env.SK_MANIFEST };
  Object.assign(process.env, { SK_STATE: root, SK_MANIFEST: join(root, "manifest.json") });
  t.after(() => {
    for (const [k, v] of Object.entries(saved))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    rmSync(root, { force: true, recursive: true });
  });
  const bodies = [];
  let healthy = false;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    bodies.push(Buffer.concat(chunks));
    res.writeHead(healthy ? 200 : 503, { "Content-Type": "application/x-protobuf" });
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  writeFileSync(
    process.env.SK_MANIFEST,
    JSON.stringify({ telemetry: { otlp: { endpoint: "http://127.0.0.1:" + server.address().port + "/v1/traces" } } }),
  );
  const common = {
      ts: "2026-11-27T12:00:00Z",
      agent: "claude",
      session: "private-session",
      prompt: "private-prompt",
      secret: "SECRET-CANARY",
    },
    skill = { ...common, event: "skill", skill: "sample" },
    tool = { ...common, event: "tool", tool: "read", outcome: "success" };
  const parents = {};
  const a = spanFor(skill, 0, "f", parents),
    b = spanFor(tool, 12, "f", parents);
  assert.equal(b.parentSpanContext.spanId, a.spanContext().spanId);
  const file = join(root, "usage.jsonl");
  writeFileSync(file, JSON.stringify(skill) + "\n" + JSON.stringify(tool));
  await assert.rejects(telemetry(["flush"]), /HTTP 503/);
  healthy = true;
  await telemetry(["flush"]);
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(readdirSync(root).filter((s) => s.startsWith("otlp-")).length, 1);
  writeFileSync(file, "\n", { flag: "a" });
  await telemetry(["flush"]);
  await telemetry(["flush"]);
  assert.equal(bodies.length, 3);
  for (const body of bodies) assert.doesNotMatch(body.toString(), /private-session|private-prompt|SECRET-CANARY/);
  assert.match(serviceUnit("darwin", 7340).text, /127\.0\.0\.1:7340/);
});
