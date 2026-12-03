// Usage recording is off until the user picks where records go: this machine,
// or any OTLP/HTTP backend, with the key sent the way that backend takes it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function world(t: test.TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-telemetry-config-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), lib = join(root, "library");
  mkdirSync(join(lib, "notes", "sample"), { recursive: true });
  writeFileSync(join(lib, "notes", "sample", "SKILL.md"), "---\nname: sample\ndescription: x\n---\n");
  mkdirSync(join(home, ".sk"), { recursive: true });
  writeFileSync(join(home, ".sk", "config.json"), JSON.stringify({ version: 1, skills: {} }));
  const env = { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SECRET: "pk-lf-1:sk-lf-2" };
  const sk = (...args: string[]) => spawnSync(process.execPath, [SK, ...args], { cwd: root, encoding: "utf8", env });
  const hook = (event: object) => spawnSync(process.execPath, [SK, "hook", "claude"], { cwd: root, encoding: "utf8", env, input: JSON.stringify(event) });
  const manifest = () => JSON.parse(readFileSync(join(home, ".sk", "config.json"), "utf8"));
  return { root, home, sk, hook, manifest };
}
const skillEvent = { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "sample" }, tool_response: { success: true }, session_id: "s1", prompt_id: "p1" };

test("with no choice made nothing is recorded, no session file either, and sk stats says how to turn it on", t => {
  const w = world(t);
  assert.equal(w.hook(skillEvent).status, 0);
  assert.equal(existsSync(join(w.home, ".sk", "usage.jsonl")), false);
  assert.equal(existsSync(join(w.home, ".sk", "sessions")), false);
  assert.match(w.sk("stats").stderr, /Usage recording is off\. sk telemetry local or sk telemetry otlp <endpoint> turns it on/);
  assert.match(w.sk("telemetry").stdout, /^Usage recording is off\./);
});

test("sk telemetry local records on this machine, and sk telemetry off stops it", t => {
  const w = world(t);
  assert.match(w.sk("telemetry", "local").stdout, /Usage records go to the local log/);
  assert.deepEqual(w.manifest().telemetry, { local: true });
  w.hook(skillEvent);
  assert.match(readFileSync(join(w.home, ".sk", "usage.jsonl"), "utf8"), /"skill":"sample"/);
  w.sk("telemetry", "off");
  assert.equal(w.manifest().telemetry, undefined);
  const before = readFileSync(join(w.home, ".sk", "usage.jsonl"), "utf8");
  w.hook(skillEvent);
  assert.equal(readFileSync(join(w.home, ".sk", "usage.jsonl"), "utf8"), before);
});

test("any OTLP endpoint takes the records, with the key as a bearer token, basic auth or a named header", async t => {
  const seen: Record<string, string | undefined>[] = [];
  const server = createServer((req, res) => {
    seen.push({ path: req.url, authorization: req.headers.authorization, team: req.headers["x-team"] as string | undefined, type: req.headers["content-type"] });
    req.resume();
    req.on("end", () => res.end("{}"));
  });
  server.listen(0, "127.0.0.1");
  await new Promise<void>(done => server.once("listening", done));
  t.after(() => server.close());
  const port = (server.address() as { port: number }).port;
  const endpoint = `http://127.0.0.1:${port}/api/public/otel/v1/traces`;
  const until = async (n: number) => { for (let i = 0; i < 100 && seen.length < n; i++) await new Promise(r => setTimeout(r, 50)); assert.ok(seen.length >= n, "no span arrived"); };

  for (const [auth, check] of [
    ["basic", (s: Record<string, string | undefined>) => assert.equal(s.authorization, "Basic " + Buffer.from("pk-lf-1:sk-lf-2").toString("base64"))],
    ["bearer", (s: Record<string, string | undefined>) => assert.equal(s.authorization, "Bearer pk-lf-1:sk-lf-2")],
    ["header:x-team", (s: Record<string, string | undefined>) => { assert.equal(s.team, "pk-lf-1:sk-lf-2"); assert.equal(s.authorization, undefined); }],
  ] as const) {
    const w = world(t);
    const set = w.sk("telemetry", "otlp", endpoint, "--credential", "env:SECRET", "--auth", auth);
    assert.equal(set.status, 0, set.stderr);
    const from = seen.length;
    w.hook(skillEvent);
    await until(from + 1);
    for (const s of seen.slice(from)) { check(s); assert.equal(s.path, "/api/public/otel/v1/traces"); assert.equal(s.type, "application/x-protobuf"); }
    // Not Phoenix, so sk stats names where the records went instead of reading them.
    assert.match(w.sk("stats").stderr, new RegExp(`records go to ${endpoint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, which sk stats can't read back`));
    assert.equal(existsSync(join(w.home, ".sk", "usage.jsonl")), false);
  }
});

test("a credential is a reference, never the key, and a bad choice changes nothing", t => {
  const w = world(t);
  assert.match(w.sk("telemetry", "otlp", "https://example.invalid/v1/traces", "--credential", "sk-lf-2").stderr, /never the key itself/);
  assert.match(w.sk("telemetry", "otlp", "http://example.invalid/v1/traces").stderr, /https:\/\/, or http:\/\/ on this machine/);
  assert.match(w.sk("telemetry", "otlp", "https://example.invalid/v1/traces", "--auth", "digest").stderr, /"bearer", "basic" or "header:NAME"/);
  assert.equal(w.manifest().telemetry, undefined);
});

test("setup records nothing unless told where, and --telemetry chooses", t => {
  for (const [args, want] of [[[], undefined], [["--telemetry", "local"], { local: true }], [["--telemetry", "off"], false]] as const) {
    const w = world(t);
    rmSync(join(w.home, ".sk", "config.json"));
    mkdirSync(join(w.home, ".claude"), { recursive: true });
    writeFileSync(join(w.home, ".claude.json"), "{}");
    const run = w.sk("setup", "empty", "--agent", "claude", ...args);
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.deepEqual(w.manifest().telemetry, want, JSON.stringify(args));
  }
});
