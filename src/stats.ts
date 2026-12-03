// Summarize the usage records, from Phoenix when a sink is set, else the local log. A missing counter, session or turn boundary
// cannot establish a zero cost, a successful tool call or a wall time.
import { describe, telemetryConfig } from "./telemetry-config.ts";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { stateDir } from "./paths.ts";
import { remoteUsage } from "./ship.ts";
import type { Evidence } from "./classify.ts";

/** A usage record as stats reads it. Fields beyond ts and agent depend on the event. */
type RawRow = {
  ts: string;
  agent: string;
  event?: string;
  session?: string | null;
  prompt?: string | null;
  call?: string | null;
  skill?: string;
  path?: string | null;
  via?: string;
  trigger?: string;
  model?: string | null;
  version?: string | null;
  dirty?: boolean | null;
  digest?: string | null;
  verdict?: string;
  action?: string;
  tool?: string;
  outcome?: string;
  basis?: string;
  input?: number | null;
  cached?: number | null;
  cacheWrite?: number | null;
  cost?: number | null;
  observations?: { skill?: string; path?: string | null; evidence?: Evidence[] }[];
  shipped?: { path: string; runnable?: boolean }[];
};
/** A record in time order, with the local day it falls on. */
type Row = RawRow & { time: number; order: number; day: string };
type SkillRow = Row & { skill: string };
type Window = { value: number; records: number[] };
/** One skill load and what followed it in its session. */
type StatsLoad = { row: SkillRow; tools: Row[]; peers: Set<string>; end?: Row; verdict?: string; deliverySeen?: boolean; cost?: Window; context?: Window };
type Group = { id: string; name: string; history: StatsLoad[]; installs: (SkillRow & { action: string })[] };

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const hasSkill = (r: Row): r is SkillRow => typeof r.skill === "string";
const isInstall = (r: Row): r is SkillRow & { action: string } => typeof r.skill === "string" && (["add", "remove"] as unknown[]).includes(r.action);
const dayOf = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
function identity(r: { path?: string | null; skill: string }): string;
function identity(r: { path?: string | null; skill?: string }): string | undefined;
function identity(r: { path?: string | null; skill?: string }) {
  return r.path || r.skill;
}
function counts(values: Iterable<string>) {
  const table = new Map<string, number>();
  for (const value of values) table.set(value, (table.get(value) ?? 0) + 1);
  return Object.fromEntries([...table].sort(([a], [b]) => a.localeCompare(b)));
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : null);

// `since` bounds what is fetched from Phoenix. The local log is read whole.
export async function readUsage(file?: string, since?: Date): Promise<{ rows: RawRow[]; skipped: number }> {
  if (!file) {
    const remote = await remoteUsage(since);
    if (remote) return remote;
    file = join(stateDir(), "usage.jsonl");
  }
  const rows: RawRow[] = [];
  let skipped = 0;
  try {
    for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      let r: RawRow | null;
      try {
        r = JSON.parse(line);
      } catch {
        skipped++;
        continue;
      }
      if (!r || typeof r.agent !== "string" || typeof r.ts !== "string" || !Number.isFinite(Date.parse(r.ts))) {
        skipped++;
        continue;
      }
      if (typeof r.skill === "string" && r.event === undefined) r.event = "skill";
      rows.push(r);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return { rows, skipped };
}

function localWindow(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("--day needs YYYY-MM-DD");
  const start = new Date(day + "T00:00:00");
  if (dayOf(start) !== day) throw Error("invalid calendar day");
  const since = new Date(start);
  since.setDate(start.getDate() - 27);
  return dayOf(since);
}

// A harness may emit the same usage twice, per step and as running totals.
// Use one stream per metric and session. Cursor's snapshots refer to a
// generation. Do not subtract across two generations with an unknown baseline.
function bracket(rows: Row[], loads: StatsLoad[], metric: "cost" | "context") {
  const points: { order: number; value: number; prompt: string | null | undefined }[] = [];
  const agent = rows[0].agent;
  let running = 0;
  const read = (r: Row) => {
    if (metric === "cost") return r.cost;
    if (!finite(r.input)) return null;
    if (agent === "codex") return r.input; // cached input is already included
    return r.input + (finite(r.cached) ? r.cached : 0) + (finite(r.cacheWrite) ? r.cacheWrite : 0);
  };
  const readings = rows.filter((r) => r.event === "reading" && (["total", "delta"] as unknown[]).includes(r.basis) && finite(read(r)));
  const totals = readings.some((r) => r.basis === "total");
  for (const r of readings) {
    if ((totals && r.basis !== "total") || (agent === "cursor" && r.basis !== "total")) continue;
    running = r.basis === "total" ? (read(r) ?? 0) : running + (read(r) ?? 0);
    points.push({ order: r.order, value: running, prompt: r.prompt });
  }
  let i = 0;
  for (const load of loads) {
    while (i < points.length && points[i].order < load.row.order) i++;
    const before = points[i - 1],
      after = points[i];
    if (!before || !after || after.value < before.value) continue;
    if (
      agent === "cursor" &&
      (!load.row.prompt || before.prompt !== load.row.prompt || after.prompt !== load.row.prompt)
    )
      continue;
    load[metric] = { value: after.value - before.value, records: [before.order, after.order] };
  }
}

function sessionLoads(rows: Row[]) {
  const loads: StatsLoad[] = [];
  const latest = new Map<string | undefined, StatsLoad>();
  const active = new Set<StatsLoad>();
  const names = new Set<string>();
  function close(load: StatsLoad, r: Row) {
    load.end = r;
    active.delete(load);
  }
  for (const r of rows) {
    if (r.event === "prompt") {
      for (const load of active) if (!r.prompt || r.prompt !== load.row.prompt) active.delete(load);
    } else if (r.event === "skill" && hasSkill(r)) {
      const load: StatsLoad = { row: r, tools: [], peers: names };
      names.add(identity(r));
      const previous = latest.get(identity(r));
      if (previous) active.delete(previous);
      latest.set(identity(r), load);
      loads.push(load);
      active.add(load);
    } else if (r.event === "verdict") {
      const load = latest.get(identity(r));
      if (load && (!r.prompt || !load.row.prompt || r.prompt === load.row.prompt)) {
        load.verdict = r.verdict;
        if (active.has(load)) close(load, r);
      }
    } else if (r.event === "tool") {
      for (const l of active) {
        if (r.prompt && l.row.prompt && l.row.prompt !== r.prompt) continue;
        const delivery = l.row.call
          ? r.call === l.row.call
          : !l.deliverySeen && r.ts === l.row.ts && (["skill-tool", "read"] as unknown[]).includes(l.row.via);
        if (delivery) {
          l.deliverySeen = true;
          continue;
        }
        l.tools.push(r);
      }
    } else if (r.event === "session-end" || r.event === "turn-end") {
      for (const l of active)
        if (r.event === "session-end" || !r.prompt || !l.row.prompt || r.prompt === l.row.prompt) close(l, r);
    }
  }
  bracket(rows, loads, "cost");
  bracket(rows, loads, "context");
  return loads;
}

function windows(loads: StatsLoad[], metric: "cost" | "context") {
  const samples = loads.map((l) => l[metric]).filter((s): s is Window => Boolean(s));
  const values = samples.map((s) => s.value);
  return {
    mean: mean(values),
    samples: values.length,
    readingRecords: new Set(samples.flatMap((s) => s.records)).size,
  };
}

function references(loads: StatsLoad[]) {
  const files = new Map<string, { available: number; read: number }>();
  for (const { row, tools } of loads) {
    if (!Array.isArray(row.shipped)) continue;
    const observed = new Set<string | undefined>();
    for (const tool of tools.filter((t) => t.outcome === "success")) {
      for (const ob of tool.observations ?? []) {
        if (identity(ob) !== identity(row)) continue;
        for (const e of ob.evidence ?? []) if (e.class === "skill-file" && !e.shell) observed.add(e.path);
      }
    }
    for (const f of row.shipped.filter((f) => f.path?.startsWith("references/"))) {
      const counts = files.get(f.path) ?? { available: 0, read: 0 };
      counts.available++;
      if (observed.has(f.path)) counts.read++;
      files.set(f.path, counts);
    }
  }
  return Object.fromEntries(files);
}

type Summary = ReturnType<typeof summarize>;
function summarize(loads: StatsLoad[], history: StatsLoad[], day: string, from: string) {
  const sessions = new Set(loads.filter((l) => l.row.session).map((l) => l.row.agent + "\0" + l.row.session));
  const dated = history.filter((l) => l.row.day >= from && l.row.day <= day);
  const days = new Set(dated.map((l) => l.row.day)).size;
  const times = loads
    .filter((l): l is StatsLoad & { end: Row } => Boolean(l.end))
    .map((l) => l.end.time - l.row.time)
    .sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  const bySession = new Map<string, string[]>();
  const tools = loads.flatMap((l) => l.tools);
  const known = tools.filter((t) => (["success", "failure"] as unknown[]).includes(t.outcome));
  const failures = known.filter((t) => t.outcome === "failure").length;
  for (const l of loads)
    if (l.row.session)
      bySession.set(
        l.row.agent + "\0" + l.row.session,
        [...l.peers].filter((k) => k !== identity(l.row)),
      );
  const models = loads.map((l) => l.row.model).filter((m): m is string => Boolean(m));
  const versions = loads
    .map(({ row: r }) =>
      r.version && r.dirty && r.digest
        ? r.version + "+" + r.digest
        : r.version || (r.digest ? "digest/" + r.digest : null),
    )
    .filter((v): v is string => Boolean(v));
  const verdicts = loads.map((l) => l.verdict).filter((v): v is string => Boolean(v));
  return {
    usage: {
      invocations: loads.length,
      localProfiles: loads.length ? 1 : 0,
      sessions: sessions.size || null,
      sessionRecords: loads.filter((l) => l.row.session).length,
      triggers: counts(loads.map((l) => l.row.trigger || "unknown")),
    },
    retention: { days, retained: days >= 3, loadRecords: dated.length },
    coUse: { sessions: bySession.size ? counts([...bySession.values()].flat()) : null, sessionCount: bySession.size },
    cost: windows(loads, "cost"),
    context: windows(loads, "context"),
    latency: {
      medianMs: times.length ? (times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2) : null,
      p90Ms: times.length ? times[Math.ceil(0.9 * times.length) - 1] : null,
      completedLoads: times.length,
    },
    errors: {
      failures: known.length ? failures : null,
      rate: known.length ? failures / known.length : null,
      knownOutcomes: known.length,
      unknownOutcomes: tools.length - known.length,
    },
    tools: { counts: tools.length ? counts(tools.map((t) => t.tool || "unknown")) : null, records: tools.length },
    models: { counts: models.length ? counts(models) : null, loadRecords: models.length },
    references: references(loads),
    scriptVerdicts: { counts: verdicts.length ? counts(verdicts) : null, records: verdicts.length },
    versions: { counts: versions.length ? counts(versions) : null, loadRecords: versions.length },
  };
}

export function skillStats(
  raw: RawRow[],
  { day = dayOf(new Date()), skill, rolling = false }: { day?: string; skill?: string; rolling?: boolean } = {},
) {
  const from = localWindow(day);
  const inReport = (date: string) => rolling ? date >= from && date <= day : date === day;
  const sessions = new Map<string, Row[]>(),
    all: StatsLoad[] = [],
    installRows: (SkillRow & { action: string })[] = [];
  // Native async callbacks can append an older tool after its turn end.
  // Stable timestamp order preserves capture order for ties.
  // order and day are set on every row just below.
  const rows = raw.map((r) => ({ ...r, time: Date.parse(r.ts) }) as Row).sort((a, b) => a.time - b.time);
  for (const [order, r] of rows.entries()) {
    r.order = order;
    r.day = dayOf(new Date(r.time));
    if (r.event === "install" && isInstall(r)) {
      installRows.push(r);
      continue;
    }
    if (!r.session) {
      if (r.event === "skill" && hasSkill(r)) all.push({ row: r, tools: [], peers: new Set() });
      continue;
    }
    const key = r.agent + "\0" + r.session;
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key)?.push(r);
  }
  for (const rs of sessions.values()) {
    let segment: Row[] = [];
    for (const r of rs) {
      if (segment.length && r.event === "session-start") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
      segment.push(r);
      if (r.event === "session-end") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
    }
    if (segment.length) for (const l of sessionLoads(segment)) all.push(l);
  }
  const groups = new Map<string, Group>();
  const group = (id: string, name: string) => {
    if (!groups.has(id)) groups.set(id, { id, name, history: [], installs: [] });
    return groups.get(id);
  };
  for (const l of all) group(identity(l.row), l.row.skill)?.history.push(l);
  const named = new Map<string, Group[]>();
  for (const g of groups.values()) {
    if (!named.has(g.name)) named.set(g.name, []);
    named.get(g.name)?.push(g);
  }
  for (const r of installRows.filter((r) => inReport(r.day))) {
    const matches = named.get(r.skill);
    const g = groups.get(r.skill) ?? (matches?.length === 1 ? matches[0] : group(r.skill, r.skill));
    g?.installs.push(r);
  }
  const skills = [];
  const installCoverage = installRows.some((r) => r.day <= day);
  for (const g of groups.values()) {
    const today = g.history.filter((l) => inReport(l.row.day));
    if (skill ? skill !== g.name && skill !== g.id : !today.length && !g.installs.length) continue;
    const agents: Record<string, Summary> = {};
    for (const agent of [
      ...new Set(g.history.filter((l) => l.row.day >= from && l.row.day <= day).map((l) => l.row.agent)),
    ].sort()) {
      agents[agent] = summarize(
        today.filter((l) => l.row.agent === agent),
        g.history.filter((l) => l.row.agent === agent),
        day,
        from,
      );
    }
    const actions = counts(g.installs.map((r) => r.action));
    skills.push({
      skill: g.name,
      path: g.id,
      overall: summarize(today, g.history, day, from),
      agents,
      installs: {
        adds: installCoverage ? (actions.add ?? 0) : null,
        removes: installCoverage ? (actions.remove ?? 0) : null,
        records: g.installs.length,
      },
    });
  }
  return {
    day,
    retentionSince: from,
    dayRecords: rows.filter((r) => r.day === day).length,
    skills: skills.sort((a, b) => a.path.localeCompare(b.path)),
  };
}

const display = (n: number | null, places = 2) => (n === null ? "unknown" : String(Number(n.toFixed(places))));
function list(values: Record<string, number> | null) {
  return values === null
    ? "unknown"
    : Object.entries(values)
        .map(([k, v]) => k + " (" + v + ")")
        .join(", ") || "none recorded";
}
export function formatStats(report: ReturnType<typeof skillStats>) {
  const lines = [report.day + " · " + report.dayRecords + " log records"];
  for (const g of report.skills) {
    lines.push(
      "",
      g.path + " · " + g.overall.retention.days + " days used in 28",
      "  Installs  " +
        display(g.installs.adds) +
        " adds, " +
        display(g.installs.removes) +
        " removals (" +
        g.installs.records +
        " records)",
    );
    const groups = Object.entries(g.agents);
    if (groups.length > 1) groups.unshift(["All harnesses", g.overall]);
    for (const [agent, m] of groups)
      lines.push(
        "  " + agent + " · " + m.usage.invocations + " invocations, " + display(m.usage.sessions) + " sessions",
        "    Retention  " + m.retention.days + "/28 days (" + m.retention.loadRecords + " loads)",
        "    Co-use     " + list(m.coUse.sessions) + " [" + m.coUse.sessionCount + " sessions]",
        "    Cost       " +
          display(m.cost.mean, 6) +
          " USD/load (" +
          m.cost.samples +
          " pairs, " +
          m.cost.readingRecords +
          " readings)",
        "    Context    " +
          display(m.context.mean) +
          " input tokens/load (" +
          m.context.samples +
          " pairs, " +
          m.context.readingRecords +
          " readings)",
        "    Latency    median " +
          display(m.latency.medianMs) +
          " ms, p90 " +
          display(m.latency.p90Ms) +
          " ms (" +
          m.latency.completedLoads +
          " completed loads)",
        "    Errors     " +
          display(m.errors.failures) +
          " failures (" +
          m.errors.knownOutcomes +
          " known outcomes, " +
          m.errors.unknownOutcomes +
          " unknown)",
        "    Tools      " + list(m.tools.counts) + " [" + m.tools.records + " calls]",
        "    Models     " + list(m.models.counts) + " [" + m.models.loadRecords + " loads]",
        "    Versions   " + list(m.versions.counts) + " [" + m.versions.loadRecords + " loads]",
        ...(m.scriptVerdicts.records ? ["    Scripts    " + list(m.scriptVerdicts.counts)] : []),
        ...Object.entries(m.references).map(
          ([path, f]) => "    Reference  " + path + " read in " + f.read + "/" + f.available + " loads",
        ),
      );
  }
  if (!report.skills.length) lines.push("No matching skill records.");
  return lines.join("\n");
}

export async function stats(args: string[]) {
  try {
    let day: string | undefined,
      skill: string | undefined,
      json = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--json") json = true;
      else if (args[i] === "--day" && args[i + 1]) day = args[++i];
      else if (args[i].startsWith("-") || skill) throw Error("usage: sk stats [skill] [--day YYYY-MM-DD] [--json]");
      else skill = args[i];
    }
    // The 28-day window ending on --day, with a day of margin for time zones.
    const since = new Date((day ? Date.parse(localWindow(day)) : Date.now() - 27 * 86400000) - 2 * 86400000);
    const { rows, skipped } = await readUsage(undefined, since);
    const { local, otlp } = telemetryConfig();
    if (!local && !otlp?.read) console.error(otlp ? `sk: records go to ${otlp.endpoint}, which sk stats can't read back; read them there, or add --local or --read phoenix with sk telemetry otlp` : "sk: " + describe());
    const report = skillStats(rows, { day, skill });
    if (skipped) console.error("sk: skipped " + skipped + " unreadable telemetry records");
    console.log(json ? JSON.stringify(report, null, 2) : formatStats(report));
    return 0;
  } catch (error) {
    console.error("sk: " + (error as Error).message);
    return 2;
  }
}
