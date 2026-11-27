import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { manifestPath, stateDir } from "./paths.mjs";

const hash = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const events = new Set([
  "skill",
  "tool",
  "reading",
  "session-start",
  "session-end",
  "turn-end",
  "install",
  "verdict",
  "gateway",
]);
const safeName = (s) => typeof s === "string" && /^[\w.:-]{1,200}$/.test(s);
const clock = (ms) => [Math.floor(ms / 1000), Math.round((ms % 1000) * 1e6)];
const resource = { attributes: { "service.name": "sk" } };
function sink() {
  if (!existsSync(manifestPath())) return;
  return JSON.parse(readFileSync(manifestPath(), "utf8")).telemetry?.otlp;
}
export function scheduleFlush() {
  if (!sink()?.endpoint) return;
  const proc = spawn(process.execPath, [fileURLToPath(new URL("sk.mjs", import.meta.url)), "telemetry", "flush"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  proc.on("error", () => {});
  proc.unref();
}
export function spanFor(row, offset, fileId, parents) {
  const event = row.event ?? (row.skill ? "skill" : "");
  const at = Date.parse(row.ts);
  if (
    !events.has(event) ||
    !Number.isFinite(at) ||
    !["claude", "codex", "cursor", "opencode", "sk"].includes(row.agent)
  )
    return;
  const traceId = hash("session", row.agent, row.session ?? fileId + ":" + offset).slice(0, 32);
  const spanId = hash(fileId, offset).slice(0, 16);
  const turn = hash(traceId, row.prompt ?? null).slice(0, 32);
  if (event === "session-start" || event === "session-end") delete parents[traceId];
  const parent = parents[traceId];
  if (event === "skill") parents[traceId] = { turn, id: spanId };
  if (event === "turn-end") delete parents[traceId];
  const attributes = {
    "sk.agent": row.agent,
    "sk.event": event,
    "openinference.span.kind": event === "tool" ? "TOOL" : "CHAIN",
  };
  for (const k of [
    "tool",
    "skill",
    "version",
    "trigger",
    "via",
    "outcome",
    "verdict",
    "basis",
    "action",
    "model",
    "server",
    "method",
  ]) {
    if (safeName(row[k])) attributes["sk." + k] = row[k];
  }
  for (const k of [
    "durationMs",
    "exitCode",
    "input",
    "output",
    "cached",
    "cacheWrite",
    "reasoning",
    "total",
    "cost",
    "bytes",
  ]) {
    if (Number.isFinite(row[k])) attributes["sk." + k] = row[k];
  }
  const duration = Number.isFinite(row.durationMs) ? Math.max(0, row.durationMs) : 0;
  return {
    name: attributes["sk.skill"] ?? attributes["sk.tool"] ?? event,
    kind: 0,
    spanContext: () => ({ traceId, spanId, traceFlags: 1 }),
    ...(event === "tool" && parent?.turn === turn && { parentSpanContext: { spanId: parent.id } }),
    resource,
    instrumentationScope: { name: "sk" },
    startTime: clock(Math.max(0, at - duration)),
    endTime: clock(at),
    status: { code: row.outcome === "failure" ? 2 : 0 },
    attributes,
    links: [],
    events: [],
  };
}
function auth(reference) {
  if (!reference) return;
  if (/^env:[A-Z_][A-Z0-9_]*$/.test(reference)) {
    const v = process.env[reference.slice(4)];
    if (v) return v;
  } else if (/^op:\/\/[^\r\n]+$/.test(reference)) {
    const p = spawnSync("op", ["read", reference], {
      encoding: "utf8",
      timeout: 8000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    if (p.status === 0 && p.stdout.trim()) return p.stdout.trim();
  } else throw Error("Use env:NAME or an op:// credential reference");
  throw Error("OTLP credential is unavailable");
}
function acquire(lock) {
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    return true;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const pid = Number(readFileSync(lock, "utf8"));
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    if (e.code !== "ESRCH") return false;
  }
  rmSync(lock, { force: true });
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
}
async function* lines(file, start, end) {
  let tail = Buffer.alloc(0),
    offset = start;
  for await (const chunk of createReadStream(file, { start, end: end - 1 })) {
    const data = tail.length ? Buffer.concat([tail, chunk]) : chunk;
    let cursor = 0,
      stop;
    while ((stop = data.indexOf(10, cursor)) >= 0) {
      const line = data.subarray(cursor, stop);
      yield { line, offset, next: offset + line.length + 1 };
      offset += line.length + 1;
      cursor = stop + 1;
    }
    tail = data.subarray(cursor);
    if (tail.length > 8 * 1024 * 1024) throw Error("Usage record exceeds 8 MiB");
  }
}
export async function telemetry(args) {
  if (args.length !== 1 || args[0] !== "flush") throw Error("usage: sk telemetry flush");
  const config = sink();
  if (!config?.endpoint) {
    console.log("OTLP export is off.");
    return 0;
  }
  const url = new URL(config.endpoint);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("OTLP requires HTTPS or loopback HTTP");
  const dir = stateDir(),
    file = join(dir, "usage.jsonl");
  if (!existsSync(file)) return 0;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = hash(url.href),
    marker = join(dir, "otlp-" + key + ".json"),
    lock = marker + ".lock";
  if (!acquire(lock)) return 0;
  try {
    const stat = statSync(file),
      fileId = [stat.dev, stat.ino, stat.birthtimeMs].join("/");
    let cursor = existsSync(marker) ? JSON.parse(readFileSync(marker, "utf8")) : {};
    if (cursor.file !== fileId || cursor.offset > stat.size) cursor = { file: fileId, offset: 0, parents: {} };
    if (cursor.offset === stat.size) return 0;
    const { ProtobufTraceSerializer: codec } = await import("@opentelemetry/otlp-transformer");
    if (!codec) throw Error("Install sk with its optional OpenTelemetry serializer");
    const credential = auth(config.credential);
    let spans = [],
      next = cursor.offset,
      count = 0,
      skipped = 0;
    async function send() {
      if (spans.length) {
        const res = await fetch(url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: {
            "Content-Type": "application/x-protobuf",
            ...(credential && { Authorization: "Bearer " + credential }),
          },
          body: codec.serializeRequest(spans),
        });
        if (!res.ok) {
          await res.body?.cancel();
          throw Error("Collector returned HTTP " + res.status + "; pending records retained");
        }
        const ack = codec.deserializeResponse(new Uint8Array(await res.arrayBuffer()));
        if (Number(ack.partialSuccess?.rejectedSpans ?? 0) > 0)
          throw Error("Collector rejected spans; pending records retained");
        count += spans.length;
        spans = [];
      }
      cursor.offset = next;
      const tmp = marker + "." + randomUUID();
      writeFileSync(tmp, JSON.stringify(cursor), { mode: 0o600, flag: "wx" });
      renameSync(tmp, marker);
    }
    for await (const row of lines(file, cursor.offset, stat.size)) {
      let parsed;
      try {
        parsed = JSON.parse(row.line);
      } catch {
        skipped++;
      }
      const span = parsed && spanFor(parsed, row.offset, fileId, cursor.parents);
      if (span) spans.push(span);
      next = row.next;
      if (spans.length >= 128) await send();
    }
    if (next !== cursor.offset) await send();
    console.log("Exported " + count + " spans" + (skipped ? ", skipped " + skipped + " invalid rows" : "") + ".");
    return 0;
  } finally {
    rmSync(lock, { force: true });
  }
}
