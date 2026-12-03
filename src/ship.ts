// Phoenix sink. With telemetry.otlp set in the manifest, each hook sends its
// records as OTLP spans from a detached process and keeps no local copy, so a
// failed send never holds up the session. stats and doctor read the records
// back through Phoenix's REST API.
import { authHeader, setTelemetry, telemetryConfig, type Otlp } from "./telemetry-config.ts";
import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cliPath } from "./distribution.ts";
import { manifestPath, stateDir } from "./paths.ts";

const PROJECT = "sk";
const EVENTS = new Set([
  "skill",
  "tool",
  "reading",
  "prompt",
  "session-start",
  "session-end",
  "turn-end",
  "install",
  "verdict",
  "gateway",
]);
const AGENTS = new Set(["claude", "codex", "cursor", "opencode", "sk"]);
const NAMES = ["tool", "skill", "version", "trigger", "via", "outcome", "verdict", "basis", "action", "model", "server", "method"];
const COUNTERS = ["durationMs", "exitCode", "input", "output", "cached", "cacheWrite", "reasoning", "total", "cost", "bytes"];

/** A usage record as the hook writes it. Fields beyond these depend on the event. */
export type UsageRow = {
  ts: string;
  agent: string;
  event?: string;
  session?: string | null;
  prompt?: string | null;
  call?: string | null;
  [field: string]: unknown;
};
/** Token counts one span adds, in OpenInference terms, so Phoenix can sum them per session. */
export type Tokens = { prompt: number; completion: number; cacheRead: number; cacheWrite: number };
/** A prompt's trace while its turn is open. Its AGENT root span is sent when the turn closes. */
type OpenTurn = {
  traceId: string;
  id: string;
  start: string;
  agent: string;
  session: string | null;
  prompt: string | null;
  model: unknown;
  dir: unknown;
  project: unknown;
  // What the turn did, for the root's output summary. A turn opened by an
  // older build has none of these yet.
  skills?: string[];
  tools?: Record<string, number>;
  failures?: number;
  verdicts?: string[];
};
/** What a session remembers between hook processes: its open turn, the turn's last skill load and running token totals. */
export type Memory = { turn?: OpenTurn; skill?: { traceId: string; id: string }; totals?: Record<string, Tokens>; earlier?: Record<string, { traceId: string; id: string }> };
// Closed turns a late row can still name: a verdict that waited on a call, or a call reported at session end.
const EARLIER = 8;
/** A record with its place in a trace, ready to become a span in another process. */
export type Placed = { row: UsageRow; traceId: string; spanId: string; parentId: string | null; tokens?: Tokens; start?: string };
type Sink = Otlp;

const hash = (...parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const pseudonym = (v: string | null | undefined) => (v == null ? null : hash("id", v).slice(0, 32));
const safeName = (s: unknown): s is string => typeof s === "string" && /^[\w.:-]{1,200}$/.test(s);
const clock = (ms: number): [number, number] => [Math.floor(ms / 1000), Math.round((ms % 1000) * 1e6)];
const resource = { attributes: { "service.name": "sk", "openinference.project.name": PROJECT } };

export const sink = (): Otlp | null => telemetryConfig().otlp;
function target(config: Sink) {
  const url = new URL(config.endpoint);
  const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || loopback))
    throw Error("OTLP requires HTTPS or loopback HTTP");
  return url;
}
function auth(reference: string | undefined) {
  if (!reference) return;
  let p: SpawnSyncReturns<string> | undefined;
  if (/^env:[A-Z_][A-Z0-9_]*$/.test(reference)) {
    const v = process.env[reference.slice(4)];
    if (v) return v;
  } else if (/^keychain:[\w.-]+$/.test(reference))
    p = spawnSync("security", ["find-generic-password", "-s", reference.slice(9), "-w"], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    });
  else if (/^op:\/\/[^\r\n]+$/.test(reference))
    p = spawnSync("op", ["read", reference], { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] });
  else throw Error("Use env:NAME, keychain:SERVICE or an op:// credential reference");
  if (p?.status === 0 && p.stdout.trim()) return p.stdout.trim();
  throw Error("OTLP credential is unavailable");
}

// Codex counts cached tokens inside input_tokens. The other clients report them apart.
const CACHE_IN_INPUT: Record<string, boolean> = { codex: true };
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
function tokensOf(row: UsageRow): Tokens {
  const cacheRead = count(row.cached),
    cacheWrite = count(row.cacheWrite);
  const input = count(row.input) + (CACHE_IN_INPUT[row.agent] ? 0 : cacheRead + cacheWrite);
  return { prompt: input, completion: count(row.output), cacheRead, cacheWrite };
}
// A running total becomes what changed since the session's previous total.
// A drop means the client restarted its count, so the new total stands alone.
function stepTokens(row: UsageRow, traceId: string, memory: Memory): Tokens | undefined {
  const now = tokensOf(row);
  let step = now;
  if (row.basis === "total") {
    const last = (memory.totals ??= {})[traceId];
    memory.totals[traceId] = now;
    if (last && now.prompt >= last.prompt && now.completion >= last.completion)
      step = {
        prompt: now.prompt - last.prompt,
        completion: now.completion - last.completion,
        cacheRead: Math.max(0, now.cacheRead - last.cacheRead),
        cacheWrite: Math.max(0, now.cacheWrite - last.cacheWrite),
      };
  }
  return step.prompt || step.completion ? step : undefined;
}

// Records outside any turn: they go in the session's own trace.
const SESSION_EVENTS = new Set(["session-start", "session-end", "install", "gateway"]);

// Give a record its place. Each prompt opens a trace whose AGENT root spans the
// turn, sent once the turn ends or the next prompt or session end closes it.
// Skill loads, readings and the verdict hang from the root, and a tool call
// from the turn's last skill load. Session, turn and call ids leave the
// machine only as pseudonyms, which still group a session's records.
export function place(row: UsageRow, memory: Memory): Placed[] {
  const event = row.event ?? (row.skill ? "skill" : "");
  if (!EVENTS.has(event) || !Number.isFinite(Date.parse(row.ts)) || !AGENTS.has(row.agent)) return [];
  const spanId = randomBytes(8).toString("hex");
  // Salted so it never matches a trace the old spool exporter sent to the
  // default project: Phoenix files later spans under a trace's first project.
  const sessionTrace = hash("sk-session-trace", row.agent, row.session ?? spanId).slice(0, 32);
  const placed: Placed[] = [];
  const close = () => {
    const open = memory.turn;
    if (!open) return;
    const { traceId, id, start, skills = [], tools = {}, failures = 0, verdicts = [], ...fields } = open;
    const summary = [
      skills.length ? "skills: " + [...new Set(skills)].join(", ") : "",
      Object.keys(tools).length ? "tools: " + Object.entries(tools).map(([n, c]) => `${n}×${c}`).join(", ") : "",
      failures ? `${failures} failed` : "",
      ...verdicts.map((v) => "verdict " + v),
    ].filter(Boolean);
    placed.push({
      row: { ...fields, ts: row.ts, event: "turn", summary: summary.join(" · ") || "no tool calls" },
      traceId,
      spanId: id,
      parentId: null,
      start,
    });
    if (open.prompt) {
      const earlier = Object.entries({ ...memory.earlier, [open.prompt]: { traceId, id } }).slice(-EARLIER);
      memory.earlier = Object.fromEntries(earlier);
    }
    delete memory.turn;
    delete memory.skill;
  };
  if (event === "session-start" || event === "session-end") close();
  if (event === "prompt") {
    close();
    memory.turn = {
      traceId: hash("turn", sessionTrace, spanId).slice(0, 32),
      id: randomBytes(8).toString("hex"),
      start: row.ts,
      agent: row.agent,
      session: pseudonym(row.session),
      prompt: pseudonym(row.prompt),
      model: row.model ?? null,
      dir: row.dir ?? null,
      project: row.project ?? null,
      skills: [],
      tools: {},
      failures: 0,
      verdicts: [],
    };
  }
  // A row that names a turn already closed goes to that turn's trace, not the one open now.
  const sessionRow = SESSION_EVENTS.has(event);
  const own = sessionRow ? undefined : memory.turn;
  const named = !sessionRow && row.prompt ? pseudonym(row.prompt) : null;
  const past = named && own?.prompt !== named ? memory.earlier?.[named] : undefined;
  const open = past ? undefined : own;
  const skill = event === "tool" && memory.skill?.traceId === open?.traceId ? memory.skill : undefined;
  if (event === "skill" && open) memory.skill = { traceId: open.traceId, id: spanId };
  if (open) {
    const name = (v: unknown) => (typeof v === "string" ? v : "unknown");
    if (event === "skill") (open.skills ??= []).push(name(row.skill));
    if (event === "tool") {
      const tools = (open.tools ??= {});
      tools[name(row.tool)] = (tools[name(row.tool)] ?? 0) + 1;
      if (row.outcome === "failure") open.failures = (open.failures ?? 0) + 1;
    }
    if (event === "verdict") (open.verdicts ??= []).push(`${name(row.skill)}: ${name(row.verdict)}`);
  }
  placed.push({
    row: { ...row, event, session: pseudonym(row.session), prompt: pseudonym(row.prompt), call: pseudonym(row.call) },
    traceId: past?.traceId ?? open?.traceId ?? sessionTrace,
    spanId,
    parentId: skill?.id ?? past?.id ?? open?.id ?? null,
    ...(event === "reading" && { tokens: stepTokens(row, sessionTrace, memory) }),
  });
  if (event === "turn-end") close();
  return placed;
}

const KINDS: Record<string, string> = { tool: "TOOL", reading: "LLM", turn: "AGENT" };
// The provider each client's models come from, when its model label has no prefix.
const PROVIDERS: Record<string, string> = { claude: "anthropic", codex: "openai" };

// Phoenix prices a span from llm.model_name and llm.provider. OpenCode labels
// models "provider/model", Claude appends a context size such as "[1m]", and
// Cursor's Auto mode reports "default", which names nothing to price.
function llmModel(agent: string, label: unknown): { name: string; provider: string } | undefined {
  if (typeof label !== "string" || label === "default") return;
  const [prefix, rest] = label.includes("/") ? label.split("/", 2) : [undefined, label];
  const provider = prefix ?? PROVIDERS[agent];
  const name = rest?.replace(/\[\d+[km]\]$/i, "");
  return provider && name ? { name, provider } : undefined;
}

export function spanFor({ row, traceId, spanId, parentId, tokens, start }: Placed, seq = 0) {
  const event = row.event ?? "";
  const attributes: Record<string, string | number> = {
    "sk.agent": row.agent,
    "sk.event": event,
    "sk.seq": seq,
    "openinference.span.kind": KINDS[event] ?? "CHAIN",
  };
  // A turn root is a container, not a usage record, so stats never counts it.
  if (event !== "turn") attributes["sk.row"] = JSON.stringify(row);
  const model = event === "reading" ? llmModel(row.agent, row.model) : undefined;
  if (model) {
    attributes["llm.model_name"] = model.name;
    attributes["llm.provider"] = model.provider;
  }
  if (tokens) {
    attributes["llm.token_count.prompt"] = tokens.prompt;
    attributes["llm.token_count.completion"] = tokens.completion;
    attributes["llm.token_count.total"] = tokens.prompt + tokens.completion;
    attributes["llm.token_count.prompt_details.cache_read"] = tokens.cacheRead;
    attributes["llm.token_count.prompt_details.cache_write"] = tokens.cacheWrite;
  }
  // Phoenix's Sessions view groups spans by this OpenInference attribute.
  if (typeof row.session === "string") attributes["session.id"] = row.session;
  for (const k of NAMES) if (safeName(row[k])) attributes["sk." + k] = row[k];
  for (const k of ["dir", "project"]) {
    const v = row[k];
    if (typeof v === "string" && v.length <= 1000) attributes["sk." + k] = v;
  }
  // Phoenix's columns show input, output and metadata. They get where the
  // session ran and what a turn did, never prompt or reply text.
  const where = [row.project, row.dir].filter((v) => typeof v === "string").join(" · ");
  attributes["metadata"] = JSON.stringify({ project: row.project ?? null, dir: row.dir ?? null, agent: row.agent });
  if ((event === "turn" || event === "session-start") && where) {
    attributes["input.value"] = where;
    attributes["input.mime_type"] = "text/plain";
  }
  if (event === "turn" && typeof row.summary === "string") {
    attributes["output.value"] = row.summary;
    attributes["output.mime_type"] = "text/plain";
  }
  for (const k of COUNTERS) {
    const n = row[k];
    if (typeof n === "number" && Number.isFinite(n)) attributes["sk." + k] = n;
  }
  const at = Date.parse(row.ts);
  const duration = typeof row.durationMs === "number" && Number.isFinite(row.durationMs) ? Math.max(0, row.durationMs) : 0;
  return {
    name:
      event === "verdict"
        ? `verdict: ${attributes["sk.skill"] ?? "unknown"}`
        : event === "turn" && attributes["sk.project"]
          ? `turn: ${attributes["sk.project"]}`
          : String(attributes["sk.skill"] ?? attributes["sk.tool"] ?? event),
    kind: 0,
    spanContext: () => ({ traceId, spanId, traceFlags: 1 }),
    ...(parentId && { parentSpanContext: { traceId, spanId: parentId, traceFlags: 1 } }),
    resource,
    instrumentationScope: { name: "sk" },
    startTime: clock(start ? Date.parse(start) : Math.max(0, at - duration)),
    endTime: clock(at),
    status: { code: row.outcome === "failure" ? 2 : 0 },
    attributes,
    links: [],
    events: [],
  };
}

// Hand placed records to detached senders. Environment blocks are bounded, so
// a large batch goes out in several processes.
export function dispatch(placed: Placed[]) {
  for (let i = 0; i < placed.length; ) {
    const batch: Placed[] = [];
    let size = 0;
    while (i < placed.length) {
      const next = JSON.stringify(placed[i]).length;
      if (batch.length && size + next > 200_000) break;
      size += next;
      batch.push(placed[i++]!);
    }
    const proc = spawn(process.execPath, [cliPath, "telemetry", "send"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, SK_SPANS: JSON.stringify(batch) },
    });
    proc.on("error", () => {});
    proc.unref();
  }
}

// A detached sender has no one to tell, so a failed send goes to the same log
// as other hook problems. It names the reason, never the payload.
function report(reason: string) {
  try {
    mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
    appendFileSync(join(stateDir(), "hook-errors.log"), `${new Date().toISOString()} telemetry send ${reason}\n`, { mode: 0o600 });
  } catch {}
}

async function send() {
  try {
    return await post();
  } catch (e) {
    report((e as Error).message);
    return 1;
  }
}

async function post() {
  const config = sink();
  if (!config) return 0;
  const placed: Placed[] = JSON.parse(process.env.SK_SPANS ?? "[]");
  if (!placed.length) return 0;
  const { ProtobufTraceSerializer: codec } = await import("@opentelemetry/otlp-transformer");
  const credential = auth(config.credential);
  const spans = placed.map((p, i) => spanFor(p, i)) as unknown as Parameters<typeof codec.serializeRequest>[0];
  const res = await fetch(target(config), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/x-protobuf",
      ...authHeader(config, credential),
    },
    body: codec.serializeRequest(spans) as Uint8Array<ArrayBuffer>,
  });
  await res.body?.cancel();
  if (res.ok) return 0;
  report("HTTP " + res.status);
  return 1;
}

function login(args: string[]) {
  if (args.length > 1) throw Error("usage: sk telemetry login [keychain service]");
  const service = args[0] ?? "sk-phoenix";
  if (!/^[\w.-]+$/.test(service)) throw Error("Keychain service names use letters, digits, dot, dash and underscore");
  const key = readFileSync(0, "utf8").trim();
  // `security -i` takes the command on stdin, which keeps the key out of argv.
  if (!/^[\w.~+/=-]+$/.test(key)) throw Error("Pipe the API key on stdin: one token with no spaces or quotes");
  const p = spawnSync("security", ["-i"], {
    input: `add-generic-password -U -a sk -s ${service} -w "${key}"\n`,
    encoding: "utf8",
  });
  if (p.status !== 0 || p.stderr?.trim()) throw Error("security could not store the key: " + (p.stderr?.trim() || p.status));
  console.log(`Stored the key in the login Keychain as ${service}. Set telemetry.otlp.credential to "keychain:${service}".`);
  return 0;
}

export async function telemetry(args: string[]) {
  if (args[0] === "send" && args.length === 1) return send();
  if (args[0] === "login") return login(args.slice(1));
  return setTelemetry(args);
}

type PhoenixSpan = { attributes?: Record<string, unknown> };

// The records Phoenix holds for this sink since a date, oldest first. Null when
// no sink is set, so callers read the local log instead.
export async function remoteUsage(since?: Date): Promise<{ rows: UsageRow[]; skipped: number } | null> {
  const config = sink();
  if (!config?.read) return null;
  const base = target(config).href.replace(/\/v1\/traces\/?$/, "");
  const credential = auth(config.credential);
  const found: { row: UsageRow; seq: number }[] = [];
  let skipped = 0,
    cursor: string | null = null;
  do {
    const page = new URL(base + "/v1/projects/" + PROJECT + "/spans");
    page.searchParams.set("limit", "1000");
    if (since) page.searchParams.set("start_time", since.toISOString());
    if (cursor) page.searchParams.set("cursor", cursor);
    const res = await fetch(page, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: { Accept: "application/json", ...authHeader(config, credential) },
    });
    if (res.status === 404) {
      await res.body?.cancel();
      break; // no span has reached the project yet
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw Error("Phoenix returned HTTP " + res.status + " for " + page.pathname);
    }
    const body = (await res.json()) as { data?: PhoenixSpan[]; next_cursor?: string | null };
    for (const span of body.data ?? []) {
      let row: UsageRow | undefined;
      try {
        row = JSON.parse(String(span.attributes?.["sk.row"]));
      } catch {}
      if (span.attributes?.["sk.event"] === "turn") continue;
      if (row && typeof row.agent === "string" && Number.isFinite(Date.parse(row.ts)))
        found.push({ row, seq: Number(span.attributes?.["sk.seq"]) || 0 });
      else skipped++;
    }
    cursor = body.next_cursor ?? null;
  } while (cursor);
  found.sort((a, b) => Date.parse(a.row.ts) - Date.parse(b.row.ts) || a.seq - b.seq);
  return { rows: found.map((f) => f.row), skipped };
}
