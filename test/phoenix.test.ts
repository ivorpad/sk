import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { opentelemetry } = require("@opentelemetry/otlp-transformer/build/src/generated/root.js");
const Request = opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest;
const hex = (b?: Uint8Array) => Buffer.from(b ?? []).toString("hex");
type AnyValue = { stringValue?: string; boolValue?: boolean; intValue?: number | { toString(): string }; doubleValue?: number };
const value = (v: AnyValue) => v.stringValue ?? v.boolValue ?? Number(v.intValue ?? v.doubleValue);

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-phoenix-")));
after(() => rmSync(root, { recursive: true, force: true }));
const lib = join(root, "library"),
  state = join(root, "state"),
  bin = join(root, "bin"),
  config = join(root, "manifest.json"),
  keychainLog = join(root, "security.log");
mkdirSync(join(lib, "sample"), { recursive: true });
writeFileSync(join(lib, "sample", "SKILL.md"), "---\nname: sample\ndescription: sample\n---\nbody");
mkdirSync(bin);
// A stand-in for macOS `security`: it answers lookups with a fixed token and
// records how a new secret reached it.
writeFileSync(
  join(bin, "security"),
  `#!/bin/sh\necho "argv: $*" >> "${keychainLog}"\nif [ "$1" = "-i" ]; then cat >> "${keychainLog}"; exit 0; fi\nif [ "$1" = find-generic-password ] && [ "$3" = sk-test ]; then echo kc-token; exit 0; fi\nexit 44\n`,
  { mode: 0o755 },
);

// A collector that stores OTLP spans and serves them back the way Phoenix's
// REST API lists a project's spans.
type Received = {
  project: unknown;
  name: string;
  context: { trace_id: string; span_id: string };
  parent_id: string | null;
  attributes: Record<string, unknown>;
};
const received: Received[] = [];
const auth: (string | undefined)[] = [];
const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c);
  auth.push(req.headers.authorization);
  if (req.method === "POST" && req.url === "/v1/traces") {
    for (const rs of (Request.decode(Buffer.concat(chunks)) as any).resourceSpans) {
      const project = rs.resource.attributes.find((a: { key: string }) => a.key === "openinference.project.name");
      for (const ss of rs.scopeSpans)
        for (const s of ss.spans)
          received.push({
            project: project && value(project.value),
            name: s.name,
            context: { trace_id: hex(s.traceId), span_id: hex(s.spanId) },
            parent_id: s.parentSpanId?.length ? hex(s.parentSpanId) : null,
            attributes: Object.fromEntries(s.attributes.map((a: { key: string; value: AnyValue }) => [a.key, value(a.value)])),
          });
    }
    res.writeHead(200, { "Content-Type": "application/x-protobuf" });
    return res.end();
  }
  const url = new URL(req.url ?? "/", "http://x");
  if (req.method === "GET" && url.pathname === "/v1/projects/sk/spans") {
    const start = Number(url.searchParams.get("cursor") ?? 0),
      limit = Number(url.searchParams.get("limit"));
    const page = received.filter((s) => s.project === "sk").slice(start, start + limit);
    const next = start + limit < received.length ? String(start + limit) : null;
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ data: page, next_cursor: next }));
  }
  res.writeHead(404);
  res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", () => r(undefined)));
after(() => server.close());
const endpoint = "http://127.0.0.1:" + (server.address() as { port: number }).port + "/v1/traces";
writeFileSync(
  config,
  JSON.stringify({ sources: [{ name: "test", dir: lib }], telemetry: { otlp: { endpoint, credential: "keychain:sk-test", read: "phoenix" } } }),
);
const env = {
  ...process.env,
  HOME: join(root, "home"),
  PATH: bin + ":" + process.env.PATH,
  SKILLS_HOME: lib,
  SK_MANIFEST: config,
  SK_STATE: state,
  CLAUDE_CONFIG_DIR: join(root, "home", ".claude"),
};
const hook = (event: object) => {
  const r = spawnSync(process.execPath, [cli, "hook", "claude"], { env, input: JSON.stringify(event) });
  assert.equal(r.status, 0, String(r.stderr));
};
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(check(), "collector did not receive the expected spans");
}

test("with a Phoenix sink, hooks send each event to project sk and keep no usage log", async () => {
  const base = { session_id: "private-session", prompt_id: "private-prompt", model: "m1", cwd: root };
  hook({ ...base, hook_event_name: "SessionStart" });
  hook({ ...base, hook_event_name: "UserPromptSubmit", prompt: "PROMPT-CANARY" });
  hook({ ...base, hook_event_name: "PostToolUse", tool_name: "Skill", tool_use_id: "t1", tool_input: { skill: "sample" }, tool_response: { success: true } });
  hook({ ...base, hook_event_name: "PostToolUse", tool_name: "Bash", tool_use_id: "t2", tool_input: { command: "ls" } });
  hook({ ...base, hook_event_name: "Stop" });
  // Each hook sends from its own detached process, so spans can arrive in any order.
  const expected = ["session-start", "prompt", "skill", "tool", "tool", "verdict", "turn-end", "turn"];
  await until(() => received.length >= expected.length);

  assert.equal(existsSync(join(state, "usage.jsonl")), false);
  assert.ok(auth.every((h) => h === "Bearer kc-token"));
  assert.ok(received.every((s) => s.project === "sk"));
  const skill = received.find((s) => s.attributes["sk.event"] === "skill")!;
  const bash = received.find((s) => s.attributes["sk.tool"] === "Bash")!;
  assert.equal(skill.attributes["sk.skill"], "sample");
  assert.equal(bash.parent_id, skill.context.span_id);
  // Each prompt opens a trace whose AGENT root spans the turn; the session's
  // start and end sit in a trace of their own.
  const turnRoot = received.find((s) => s.attributes["sk.event"] === "turn")!;
  assert.equal(turnRoot.parent_id, null);
  assert.equal(turnRoot.attributes["openinference.span.kind"], "AGENT");
  assert.equal(turnRoot.attributes["sk.row"], undefined);
  const inTurn = received.filter((s) => s.context.trace_id === turnRoot.context.trace_id && s !== turnRoot);
  assert.deepEqual(inTurn.map((s) => s.attributes["sk.event"]).sort(), ["prompt", "skill", "tool", "tool", "turn-end", "verdict"]);
  // Tool calls after the skill load, the Skill call included, hang from it.
  for (const s of inTurn)
    assert.equal(s.parent_id, s.attributes["sk.event"] === "tool" ? skill.context.span_id : turnRoot.context.span_id, String(s.name));
  const start = received.find((s) => s.attributes["sk.event"] === "session-start")!;
  assert.notEqual(start.context.trace_id, turnRoot.context.trace_id);
  assert.equal(received.find((s) => s.attributes["sk.event"] === "verdict")!.name, "verdict: sample");
  // Every span says where the session ran: the directory and its project name.
  const project = root.split("/").pop();
  for (const s of received) {
    assert.equal(s.attributes["sk.dir"], root, String(s.name));
    assert.equal(s.attributes["sk.project"], project, String(s.name));
  }
  assert.equal(turnRoot.name, "turn: " + project);
  // Phoenix's input, output and metadata columns carry a summary, never prompt text.
  assert.equal(start.attributes["input.value"], project + " · " + root);
  assert.equal(turnRoot.attributes["input.value"], project + " · " + root);
  assert.equal(turnRoot.attributes["output.value"], "skills: sample · tools: Skill×1, Bash×1 · verdict sample: ships-none");
  for (const s of received) assert.deepEqual(JSON.parse(String(s.attributes["metadata"])), { project, dir: root, agent: "claude" });
  // Phoenix's Sessions view groups spans by the OpenInference session.id.
  const ids = new Set(received.map((s) => s.attributes["session.id"]));
  assert.equal(ids.size, 1);
  assert.match(String([...ids][0]), /^[0-9a-f]{32}$/);
  assert.doesNotMatch(JSON.stringify(received), /private-session|private-prompt|PROMPT-CANARY/);

  // stats and doctor read the same rows back from Phoenix.
  Object.assign(process.env, { SK_MANIFEST: config, SK_STATE: state, PATH: env.PATH });
  const { readUsage } = await import("../src/stats.ts");
  const { rows } = await readUsage();
  assert.deepEqual(
    rows.map((r) => r.event),
    ["session-start", "prompt", "skill", "tool", "tool", "verdict", "turn-end"],
  );
  assert.equal(new Set(rows.map((r) => r.session)).size, 1);
  assert.notEqual(rows[0].session, "private-session");
  assert.equal(rows.find((r) => r.tool === "Bash")!.prompt, rows.find((r) => r.event === "skill")!.prompt);
});

test("telemetry login hands the key to the Keychain on stdin, never in argv", () => {
  const r = spawnSync(process.execPath, [cli, "telemetry", "login"], { env, input: "tok.abc-123\n" });
  assert.equal(r.status, 0, String(r.stderr));
  const log = readFileSync(keychainLog, "utf8");
  assert.match(log, /add-generic-password -U -a sk -s sk-phoenix -w "tok\.abc-123"/);
  assert.ok(log.split("\n").filter((l) => l.startsWith("argv:")).every((l) => !l.includes("tok.abc-123")));
  const bad = spawnSync(process.execPath, [cli, "telemetry", "login"], { env, input: 'a"b' });
  assert.notEqual(bad.status, 0);
});

test("a send the collector refuses is logged with its status, without the payload", async () => {
  const placed = [{ row: { ts: new Date().toISOString(), agent: "claude", event: "prompt", session: "s" }, traceId: "a".repeat(32), spanId: "b".repeat(16), parentId: null }];
  const refused = join(root, "refused.json");
  writeFileSync(refused, JSON.stringify({ telemetry: { otlp: { endpoint: endpoint.replace("/v1/traces", "/nowhere"), credential: "keychain:sk-test" } } }));
  // The collector runs in this process, so the sender must not block it.
  const child = spawn(process.execPath, [cli, "telemetry", "send"], {
    env: { ...env, SK_MANIFEST: refused, SK_SPANS: JSON.stringify(placed) },
    stdio: "ignore",
  });
  const status = await new Promise((r) => child.on("exit", r));
  assert.equal(status, 1);
  const log = readFileSync(join(state, "hook-errors.log"), "utf8");
  assert.match(log, /telemetry send HTTP 404\n$/);
  assert.doesNotMatch(log, /kc-token|"prompt"/);
});

test("token readings become per-step llm.token_count attributes Phoenix can add up", async () => {
  const { place, spanFor } = await import("../src/ship.ts");
  const memory = {};
  const at = (n: number) => new Date(Date.UTC(2026, 10, 27, 12, 0, n)).toISOString();
  const reading = (n: number, basis: string, input: number, output: number, cached = 0) =>
    place({ ts: at(n), agent: "claude", session: "s1", prompt: "p", event: "reading", basis, input, output, cached }, memory).at(-1)!;
  const counts = (p: ReturnType<typeof reading>) => {
    const a = spanFor(p).attributes;
    return [a["llm.token_count.prompt"], a["llm.token_count.completion"], a["llm.token_count.total"], a["llm.token_count.prompt_details.cache_read"]];
  };
  // Running totals: each span carries only what this step added.
  assert.deepEqual(counts(reading(1, "total", 100, 10, 40)), [140, 10, 150, 40]);
  assert.deepEqual(counts(reading(2, "total", 150, 30, 40)), [190, 30, 220, 40].map((n, i) => n - [140, 10, 150, 40][i]));
  // A per-step reading passes through as it is.
  assert.deepEqual(counts(reading(3, "delta", 7, 3)), [7, 3, 10, 0]);
  assert.equal(spanFor(reading(4, "total", 150, 30, 40)).attributes["llm.token_count.total"], undefined);
  assert.equal(spanFor(reading(5, "delta", 1, 1)).attributes["openinference.span.kind"], "LLM");
});

test("session traces never reuse the trace ids the old spool exporter sent to the default project", async () => {
  const { createHash } = await import("node:crypto");
  const { place } = await import("../src/ship.ts");
  const old = createHash("sha256").update(JSON.stringify(["session", "claude", "s9"])).digest("hex").slice(0, 32);
  const [start] = place({ ts: new Date().toISOString(), agent: "claude", session: "s9", event: "session-start" }, {});
  assert.notEqual(start!.traceId, old);
});

test("reading spans name the model and provider so Phoenix can price them", async () => {
  const { place, spanFor } = await import("../src/ship.ts");
  const llm = (agent: string, model: string) => {
    const [p] = place({ ts: new Date().toISOString(), agent, session: "s", event: "reading", basis: "delta", input: 5, output: 1, model }, {});
    const a = spanFor(p!).attributes;
    return [a["llm.model_name"], a["llm.provider"]];
  };
  assert.deepEqual(llm("claude", "claude-opus-5-5[1m]"), ["claude-opus-5-5", "anthropic"]);
  assert.deepEqual(llm("codex", "gpt-6.2-astra"), ["gpt-6.2-astra", "openai"]);
  assert.deepEqual(llm("opencode", "anthropic/claude-sonnet-5-5"), ["claude-sonnet-5-5", "anthropic"]);
  // Cursor's Auto mode reports "default", which names no model to price.
  assert.deepEqual(llm("cursor", "default"), [undefined, undefined]);
});

test("a turn opened by an older build, without summary counters, still closes", async () => {
  const { place } = await import("../src/ship.ts");
  const ts = new Date().toISOString();
  const memory = {
    turn: { traceId: "a".repeat(32), id: "b".repeat(16), start: ts, agent: "claude", session: "x", prompt: "y", model: null, dir: null, project: null },
  } as Parameters<typeof place>[1];
  const tool = place({ ts, agent: "claude", session: "s", event: "tool", tool: "Bash", outcome: "failure" }, memory);
  assert.equal(tool.length, 1);
  const end = place({ ts, agent: "claude", session: "s", event: "turn-end" }, memory);
  assert.equal(end.at(-1)!.row.summary, "tools: Bash×1 · 1 failed");
});

test("records from a hook that fails part way are not sent, so the next hook cannot send them twice", async () => {
  const { record } = await import("../src/telemetry.ts");
  const before = received.length;
  const load = {
    get skill(): string {
      throw new Error("boom");
    },
  };
  Object.assign(process.env, { SK_MANIFEST: config, SK_STATE: state, PATH: env.PATH });
  record("claude", { session_id: "fails-part-way", prompt_id: "p", model: "m1", hook_event_name: "SessionStart", cwd: root }, []);
  assert.throws(() => record("claude", { session_id: "fails-part-way", prompt_id: "p", model: "m1", hook_event_name: "UserPromptSubmit", cwd: root }, [load as never]), /boom/);
  await new Promise((r) => setTimeout(r, 1500));
  const sent = received.slice(before).map((s) => s.attributes["sk.event"]);
  assert.deepEqual(sent, ["session-start"]);
});

// TLC path (spans/Spans.tla): turn 1's interrupted call is reported at session end with its
// verdict, while turn 2 is open. Both went into turn 2's trace and its summary.
test("a row for a turn already closed goes to that turn's trace, not the open one's", async () => {
  const { place } = await import("../src/ship.ts");
  const memory = {};
  const ts = new Date().toISOString();
  const at = (event: string, prompt: string, extra = {}) => place({ ts, agent: "claude", session: "s", prompt, event, ...extra }, memory);
  const p1 = at("prompt", "p1").at(-1)!.traceId;
  at("skill", "p1", { skill: "sample" });
  at("turn-end", "p1");
  const p2 = at("prompt", "p2").at(-1)!.traceId;
  const late = [...at("tool", "p1", { tool: "Bash", outcome: "unknown" }), ...at("verdict", "p1", { skill: "sample", verdict: "unused" })];
  assert.deepEqual(late.map((p) => p.traceId), [p1, p1]);
  const root = at("turn-end", "p2").find((p) => p.row.event === "turn")!;
  assert.equal(root.traceId, p2);
  assert.equal(root.row.summary, "no tool calls");
});
