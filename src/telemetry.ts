import {
  appendFileSync,
  closeSync,
  existsSync,
  fstatSync,
  fchmodSync,
  readdirSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { recording, telemetryConfig } from "./telemetry-config.ts";
import { spawnSync } from "node:child_process";
import { basename, join } from "node:path";
import { canonical, classify, inputs, inventory, key, verdict } from "./classify.ts";
import type { ToolInput } from "./classify.ts";
import { reconcile } from "./transcript.ts";
import type { Emit, Load, Observation, SessionState } from "./transcript.ts";
import { withFileLock } from "./file-lock.ts";
import { stateDir } from "./paths.ts";
import { sourceOf } from "./sources.ts";
import { dispatch, place, sink } from "./ship.ts";
import type { Memory, Placed, UsageRow } from "./ship.ts";

/** Token counts under the names each agent reports them by. */
type TokenUsage = {
  input_tokens?: unknown;
  input?: unknown;
  output_tokens?: unknown;
  output?: unknown;
  cached_input_tokens?: unknown;
  cache_read_tokens?: unknown;
  cache?: { read?: unknown; write?: unknown };
  cache_write_input_tokens?: unknown;
  cache_write_tokens?: unknown;
  reasoning_output_tokens?: unknown;
  reasoning?: unknown;
  total_tokens?: unknown;
};
/** A hook event from any agent. Only the fields sk reads are named. */
export type HookEvent = TokenUsage & {
  hook_event_name: string;
  session_id?: unknown;
  conversation_id?: unknown;
  prompt_id?: unknown;
  promptId?: unknown;
  reason?: unknown;
  turn_id?: unknown;
  generation_id?: unknown;
  timestamp?: unknown;
  model?: unknown;
  cwd?: string;
  workspace_roots?: string[];
  observedVia?: unknown;
  tool_use_id?: unknown;
  tool_name?: unknown;
  tool_input?: ToolInput | string;
  tool_response?: { success?: unknown; exit_code?: unknown; exitCode?: unknown };
  tool_result?: { result_type?: unknown };
  exit_code?: unknown;
  transcript_path?: unknown;
  duration_ms?: unknown;
  duration?: unknown;
  token_usage?: TokenUsage;
  tokens?: TokenUsage;
  cost?: unknown;
  prompt?: string;
  command_name?: unknown;
  command_source?: unknown;
  expansion_type?: unknown;
  skill_name?: unknown;
  skill_names?: unknown[];
  attachments?: ({ file_path?: unknown } | null)[];
};
/** A skill a hook saw loaded, as it is recorded. */
export type SkillRecord = { dir?: string; aliases?: string[]; skill: string; path: string | null; [field: string]: unknown };
type Entry = { local: UsageRow } | (Placed & { local?: undefined });

const id = (value: unknown) => (typeof value === "string" && /^[a-z\d][a-z\d_.:-]{0,180}$/i.test(value) ? value : null);
const modelName = (s: unknown) => (typeof s === "string" && /^[\w.:-]+(?:\/[\w.:-]+)?(?:\[\d+[km]\])?$/i.test(s) ? s : null);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);
const phases = {
  start: ["SessionStart", "sessionStart", "session.created"],
  prompt: ["UserPromptSubmit", "beforeSubmitPrompt", "session.inbox.enqueued"],
  skill: ["UserPromptExpansion", "session.skill.activated"],
  begin: ["PreToolUse"],
  tool: ["PostToolUse", "PostToolUseFailure", "postToolUse", "postToolUseFailure", "session.tool.success", "session.tool.failed"],
  reading: ["PostModelRequest", "afterAgentResponse", "session.usage.updated", "session.step.ended"],
  model: ["session.step.started"],
  stop: ["Stop", "StopFailure", "StopCancelled", "stop", "session.execution.interrupted", "session.idle"],
  end: ["SessionEnd", "sessionEnd", "session.deleted"],
};
const kinds = new Map(Object.entries(phases).flatMap(([kind, events]) => events.map((e) => [e, kind])));
// With a Phoenix sink, records leave once this tick or this process ends and
// nothing is written here. Without one, they go to the local log. Records a
// hook makes are held until its session state is saved: a hook that fails
// part way sends nothing, so the next one cannot send them a second time.
let outbox: Placed[] | null = null;
let staged: Entry[] | null = null;
function writeLocal(rows: unknown[]) {
  const dir = stateDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fd = openSync(join(dir, "usage.jsonl"), "a", 0o600);
  try {
    if (fstatSync(fd).mode & 0o077) fchmodSync(fd, 0o600);
    appendFileSync(fd, rows.map((r) => JSON.stringify(r) + "\n").join(""));
  } finally {
    closeSync(fd);
  }
}
// The local log's records about one source's skills: how many, and a way to delete them.
// Delete reads the log again, so a record a hook appended meanwhile is kept.
export function sourceRecords(name: string) {
  const file = join(stateDir(), "usage.jsonl");
  const lines = () => (existsSync(file) ? readFileSync(file, "utf8") : "").split("\n").filter(Boolean);
  const theirs = (line: string) => {
    try { return JSON.parse(line).source === name; } catch { return false; }
  };
  return {
    file,
    count: lines().filter(theirs).length,
    forget() {
      const kept = lines().filter((line) => !theirs(line));
      const temporary = `${file}.${process.pid}.tmp`;
      writeFileSync(temporary, kept.map((line) => line + "\n").join(""), { mode: 0o600 });
      renameSync(temporary, file);
    },
  };
}
// An entry is a span placed for Phoenix, or { local: row } for the local log.
function commit(entries: Entry[]) {
  const local = entries.filter((x) => x.local).map((x) => x.local);
  const placed = entries.filter((x) => !x.local);
  if (local.length) writeLocal(local);
  if (!placed.length) return;
  if (!outbox) {
    outbox = [];
    const send = () => {
      const batch = outbox;
      outbox = null;
      if (batch?.length) dispatch(batch);
    };
    process.once("exit", send);
    setImmediate(send);
  }
  outbox.push(...placed);
}
function append(row: UsageRow, memory: Memory = {}) {
  const { local, otlp } = telemetryConfig();
  // A record about a skill names its source, so one owner's records can be routed or purged.
  const owner = typeof row.skill === "string" && row.source === undefined ? sourceOf(row.skill) : undefined;
  const record = owner ? { ...row, source: owner } : row;
  const entries: Entry[] = [...(otlp ? place(record, memory) : []), ...(local ? [{ local: record }] : [])];
  if (!entries.length) return;
  if (staged) staged.push(...entries);
  else commit(entries);
}
export { append as appendUsage };
export function installRecord(skill: string, action: string) {
  try {
    append({ ts: new Date().toISOString(), agent: "sk", session: null, model: null, event: "install", action, skill });
  } catch {}
}

// One writer per session, including concurrently dispatched hooks. Keep only
// the current turn's inventories and hashed identities of session-made files.
function withSession(agent: string, session: string | null, fn: (state: SessionState) => void) {
  if (!session) {
    fn({});
    return;
  }
  const root = join(stateDir(), "sessions");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = join(root, key(agent + "\0" + session));
  withFileLock(file + ".lock.db", 2200, () => { throw Error("session busy"); }, () => {
    const state: SessionState = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    fn(state);
    // Completed call ids suppress late asynchronous deliveries. Retain this
    // small tombstone briefly, then sweep it when another session starts.
    if (state.endedAt) {
      // A resumed session reads on from where its transcript left off and keeps
      // its running token totals, so nothing it already reported is counted twice.
      for (const prop of Object.keys(state) as (keyof SessionState)[]) if (!["endedAt", "completed", "model", "transcript", "otlp"].includes(prop)) delete state[prop];
    }
    const tmp = file + "." + process.pid;
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
    renameSync(tmp, file);
  });
}

function usage(e: HookEvent) {
  const v = e.token_usage ?? e.tokens ?? e;
  const reading = {
    input: number(v.input_tokens ?? v.input),
    output: number(v.output_tokens ?? v.output),
    cached: number(v.cached_input_tokens ?? v.cache_read_tokens ?? v.cache?.read),
    cacheWrite: number(v.cache_write_input_tokens ?? v.cache_write_tokens ?? v.cache?.write),
    reasoning: number(v.reasoning_output_tokens ?? v.reasoning),
    total: number(v.total_tokens),
    cost: number(e.cost),
  };
  return Object.values(reading).some((n) => n !== null) ? reading : null;
}

function writeVerdicts(loads: Load[], turn: string | null | undefined, emit: Emit) {
  for (const load of loads)
    emit("verdict", { skill: load.skill, path: load.path, prompt: turn, verdict: verdict(load.files, load.evidence) });
}
function endTurn(state: SessionState, emit: Emit) {
  if (state.loads?.length) (state.finishing ??= []).push({ turn: state.turn, loads: state.loads });
  state.loads = [];
  settle(state, emit);
}
function settle(state: SessionState, emit: Emit) {
  state.finishing = (state.finishing ?? []).filter(({ turn, loads }) => {
    if (Object.values(state.pending ?? {}).some((p) => p.prompt === (turn ?? null))) return true;
    writeVerdicts(loads, turn, emit);
    return false;
  });
}
function sweep() {
  const dir = join(stateDir(), "sessions");
  const marker = join(dir, ".last-cleanup");
  const now = Date.now(),
    day = 86400000;
  if (now - (statSync(marker, { throwIfNoEntry: false })?.mtimeMs ?? 0) < day) return;
  writeFileSync(marker, "", { mode: 0o600 });
  for (const name of readdirSync(dir).filter((n) => /^[a-f0-9]{64}$/.test(n))) {
    const file = join(dir, name);
    const st = statSync(file, { throwIfNoEntry: false });
    if (!st || now - st.mtimeMs <= day) continue;
    // A hook writing this session holds its lock: leave the session for the next sweep.
    try {
      withFileLock(file + ".lock.db", 0, () => {}, () => {
        const old: SessionState = JSON.parse(readFileSync(file, "utf8"));
        if (!old.endedAt) return;
        rmSync(file, { force: true });
        rmSync(file + ".lock.db", { force: true });
        rmSync(file + ".lock", { force: true }); // the lock file sk 0.5.0 and earlier used
      });
    } catch {}
  }
}

// A directory's project is its git repository's folder name, else its own name.
function projectOf(dir: string) {
  const git = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] });
  return basename(git.status === 0 && git.stdout.trim() ? git.stdout.trim() : dir);
}

export function record(agent: string, e: HookEvent, loads: SkillRecord[]) {
  // Off unless the user chose where records go: no record and no session file.
  if (!recording()) return;
  const name = e.hook_event_name;
  const kind = kinds.get(name);
  if (!kind) return;
  const session = id(e.session_id ?? e.conversation_id);
  const prompt = id(e.prompt_id ?? e.turn_id ?? e.generation_id);
  const ts = new Date(number(e.timestamp) ?? Date.now()).toISOString();
  staged = [];
  try {
    recordIn(agent, e, loads, name, kind, session, prompt, ts);
    commit(staged);
  } finally {
    staged = null;
  }
}

function recordIn(
  agent: string,
  e: HookEvent,
  loads: SkillRecord[],
  name: string,
  kind: string,
  session: string | null,
  prompt: string | null,
  ts: string,
) {
  withSession(agent, session, (state) => {
    if (state.endedAt && kind !== "start") return;
    if (kind === "start" && state.endedAt) {
      delete state.endedAt;
      state.completed = [];
    }
    state.model = modelName(e.model) ?? state.model;
    // Where the session runs, so its records can be told apart by project.
    const cwd = typeof e.cwd === "string" ? e.cwd : typeof e.workspace_roots?.[0] === "string" ? e.workspace_roots[0] : null;
    if (cwd && cwd !== state.dir) {
      state.dir = cwd;
      state.project = projectOf(cwd);
    }
    const flush = () => {
      for (const row of state.awaitingModel ?? []) append({ ...row, model: state.model ?? null }, (state.otlp ??= {}));
      delete state.awaitingModel;
    };
    const emit = (event: string, fields: Record<string, unknown> = {}) => {
      const row: UsageRow = { ts, agent, session, prompt: prompt ?? state.turn ?? null, model: state.model ?? null, dir: state.dir ?? null, project: state.project ?? null, event, ...fields };
      // Both clients can publish a session before choosing a model. Hold
      // these sanitized rows in the durable session file until that choice.
      if (!state.model && session && state.start && !["end", "stop"].includes(kind)) (state.awaitingModel ??= []).push(row);
      else {
        flush();
        append(row, (state.otlp ??= {}));
      }
    };
    if (agent === "claude") reconcile(agent, e, session, state, emit, modelName, key);
    if (state.model) flush();
    if (kind === "start") {
      if (state.start) return;
      if (session) sweep();
      state.start = Date.parse(ts);
      emit("session-start", { observedVia: id(e.observedVia) ?? name });
      return;
    }
    if (kind === "model") return;
    if (kind === "prompt" || (!state.turn && prompt)) {
      if (state.turn && prompt !== state.turn) endTurn(state, emit);
      state.turn = prompt;
    }
    if (kind === "prompt") emit("prompt");
    state.loads ??= [];
    for (const { dir, aliases, ...skill } of loads) {
      const old = state.loads.find((l) => l.skill === skill.skill && l.path === skill.path && prompt && l.turn === prompt);
      if (old) {
        if (dir && aliases?.length) old.files = inventory(dir, aliases);
        continue;
      }
      const files = dir ? inventory(dir, aliases) : [];
      state.loads.push({ skill: skill.skill, path: skill.path, turn: prompt, files, evidence: [] });
      emit("skill", { ...skill, ...(kind === "tool" && { call: id(e.tool_use_id) }), shipped: files.map(({ path, runnable }) => ({ path, runnable })) });
    }
    if (kind === "tool" || kind === "begin") {
      const tool = id(e.tool_name);
      if (!tool) return;
      const call = inputs(tool, e.tool_input, e.cwd ?? e.workspace_roots?.[0] ?? process.cwd());
      const code = e.exit_code ?? e.tool_response?.exit_code ?? e.tool_response?.exitCode;
      const failed =
        name.endsWith("Failure") ||
        name.endsWith(".failed") ||
        e.tool_response?.success === false ||
        (Number.isInteger(code) && code !== 0);
      const callId = id(e.tool_use_id);
      const callKey = callId && key(callId);
      state.pending ??= {};
      state.writes ??= [];
      if (callKey && state.completed?.includes(callKey)) return;
      const observations: Observation[] = [];
      const active = [...state.loads, ...(state.finishing ?? []).flatMap((t) => t.loads)];
      for (const l of active.filter((l) => !prompt || !l.turn || l.turn === prompt)) {
        const evidence = classify(call, l.files, state.start, (h) => state.writes?.includes(h) ?? false);
        if (evidence.length) observations.push({ skill: l.skill, path: l.path, evidence });
        if (kind === "tool") l.evidence.push(...evidence);
      }
      const fields = { tool, call: callId, observations, prompt: prompt ?? state.turn ?? null };
      if (callKey && agent === "codex" && call.shell && typeof e.transcript_path === "string") {
        // The successful tool adapter also returns shell exits other than 0.
        // Its post-hook stdout alone cannot distinguish those outcomes.
        if (!state.completed?.includes(callKey) && (kind === "tool" || !state.pending[callKey])) state.pending[callKey] = { ...fields, ts };
        return;
      }
      if (kind === "begin") {
        if (callKey && !state.completed?.includes(callKey)) state.pending[callKey] = { ...fields, ts };
        return;
      }
      if (!failed && call.write)
        for (const path of call.paths) {
          const h = key(canonical(path));
          if (!state.writes.includes(h)) state.writes.push(h);
        }
      const began = callKey ? state.pending[callKey]?.ts : undefined;
      if (callKey) {
        delete state.pending[callKey];
        (state.completed ??= []).push(callKey);
      }
      emit("tool", {
        ...fields,
        outcome: failed ? "failure" : "success",
        durationMs: number(e.duration_ms ?? e.duration) ?? (began ? number(Date.parse(ts) - Date.parse(began)) : null),
        exitCode: Number.isInteger(code) ? code : null,
      });
      settle(state, emit);
    }
    if (kind === "reading" || name === "stop") {
      const reading = usage(e);
      if (reading) emit("reading", { basis: ["session.usage.updated", "stop"].includes(name) ? "total" : "delta", ...reading });
    }
    if (kind === "stop" || kind === "end") {
      if (agent === "codex") reconcile(agent, e, session, state, emit, modelName, key);
      if (kind === "end") {
        for (const [id, fields] of Object.entries(state.pending ?? {})) {
          emit("tool", { ...fields, outcome: "unknown", durationMs: null, exitCode: null });
          (state.completed ??= []).push(id);
        }
        state.pending = {};
      }
      endTurn(state, emit);
      emit(kind === "end" ? "session-end" : "turn-end", { observedVia: id(e.observedVia) ?? name });
      if (kind === "end") {
        state.endedAt = Date.now();
      }
    }
  });
}
