// Only the byte offset, file identity and numeric measurements survive a
// read. Discard incomplete lines until the writer appends their newline.
import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs";
import { createHash } from "node:crypto";

function* rows(file, state) {
  let fd;
  try {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return;
    fd = openSync(file, "r");
  } catch {
    return;
  }
  try {
    const { dev, ino, size } = fstatSync(fd);
    const identity = dev + ":" + ino;
    if (state.file !== identity || state.offset > size) {
      state.file = identity;
      state.offset = 0;
      state.verified = false;
    }
    const chunk = Buffer.allocUnsafe(65536);
    let offset = state.offset,
      parts = [],
      length = 0;
    while (offset < size) {
      const n = readSync(fd, chunk, 0, Math.min(size - offset, chunk.length), offset);
      if (!n) break;
      let start = 0;
      while (start < n) {
        const end = chunk.subarray(0, n).indexOf(10, start);
        const bytes = chunk.subarray(start, end < 0 ? n : end);
        length += bytes.length;
        if (length <= 16 * 1024 * 1024) parts.push(Buffer.from(bytes));
        if (end < 0) break;
        state.offset = offset + end + 1;
        let row;
        if (length <= 16 * 1024 * 1024) {
          try {
            row = JSON.parse(Buffer.concat(parts, length));
          } catch {}
        }
        parts = [];
        length = 0;
        start = end + 1;
        if (row) yield row;
      }
      offset += n;
    }
  } finally {
    closeSync(fd);
  }
}

const count = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
function commandResult(row) {
  const p = row.payload;
  if (row.type === "event_msg" && p?.type === "item_completed" && p.item?.type === "CommandExecution") {
    const item = p.item;
    const exitCode = Number.isInteger(item.exit_code) ? item.exit_code : null;
    const durationMs = count(item.duration?.secs) === null ? null : item.duration.secs * 1000 + (count(item.duration.nanos) ?? 0) / 1e6;
    const outcome =
      ["failed", "declined"].includes(item.status) || (exitCode !== null && exitCode !== 0)
        ? "failure"
        : item.status === "completed"
          ? "success"
          : "unknown";
    return { call: item.id, exitCode, durationMs, outcome };
  }
  if (row.type === "response_item" && p?.type === "function_call_output" && typeof p.output === "string") {
    const m = /^(?:Chunk ID: [\w-]+\n)?Wall time: ([\d.]+) seconds\nProcess exited with code (-?\d+)\n/.exec(p.output);
    if (m)
      return {
        call: p.call_id,
        durationMs: Number(m[1]) * 1000,
        exitCode: Number(m[2]),
        outcome: Number(m[2]) === 0 ? "success" : "failure",
      };
  }
}

// Streaming transcripts repeat a message as its usage settles. Keep the
// latest numeric contribution for its ID, then emit the corrected total.
function claudeUsage(row, state) {
  const m = row.message;
  if (
    row.type !== "assistant" ||
    typeof m?.id !== "string" ||
    count(m.usage?.input_tokens) === null ||
    count(m.usage?.output_tokens) === null
  )
    return;
  const id = createHash("sha256").update(m.id).digest("hex");
  const reading = {
    input: m.usage.input_tokens,
    output: m.usage.output_tokens,
    cached: count(m.usage.cache_read_input_tokens),
    cacheWrite: count(m.usage.cache_creation_input_tokens),
  };
  const seen = (state.messages ??= {});
  const old = seen[id] ?? {};
  const totals = (state.totals ??= {});
  if (Object.keys(reading).every((k) => reading[k] === old[k])) return;
  for (const [k, v] of Object.entries(reading)) if (v !== null) totals[k] = (totals[k] ?? 0) + v - (old[k] ?? 0);
  seen[id] = reading;
  return { basis: "total", ...totals, cost: null };
}

export function reconcile(agent, event, session, state, emit, modelName, key) {
  if (!session || typeof event.transcript_path !== "string" || !["claude", "codex"].includes(agent)) return;
  if (agent === "codex" && !Object.keys(state.pending ?? {}).length) return;
  const progress = (state.transcript ??= {});
  for (const row of rows(event.transcript_path, progress)) {
    if (agent === "claude") {
      if (row.sessionId !== session) continue;
      state.model = modelName(row.message?.model) ?? state.model;
      const reading = claudeUsage(row, progress);
      if (reading) emit("reading", { ...reading, model: state.model ?? null });
      continue;
    }
    if (row.type === "session_meta") progress.verified = row.payload?.id === session;
    if (!progress.verified) continue;
    const result = commandResult(row);
    if (!result || typeof result.call !== "string") continue;
    const id = key(result.call);
    const pending = state.pending[id];
    if (pending) {
      for (const observation of pending.observations) {
        const active = [...(state.loads ?? []), ...(state.finishing ?? []).flatMap((t) => t.loads)];
        const load = active.find(
          (l) => l.skill === observation.skill && l.path === observation.path && (!l.turn || l.turn === pending.prompt),
        );
        if (load) load.evidence.push(...observation.evidence);
      }
      emit("tool", { ...pending, ...result });
      delete state.pending[id];
      (state.completed ??= []).push(id);
    }
  }
}
