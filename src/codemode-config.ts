import { spawnSync } from "node:child_process";
import { configurationInventory, discoveryReport } from "./mcp-inventory.ts";
import { mcporterState } from "./profiles.ts";
import { appliedRegistrations, appliedServers, archivedSources, type AppliedRow } from "./codemode-apply.ts";
import type { Registration } from "./mcp-inventory.ts";

export { configurationInventory, discoveryReport, appliedServers, archivedSources };
export { applyMode } from "./codemode-apply.ts";

export function porterPath() {
  const state = mcporterState();
  if (state.state !== "ok" || !state.path) throw Error(`mcporter ${state.state}: ${state.reason}; install or upgrade with npm i -g mcporter`);
  return state.path;
}

// sk calls MCP servers with its own client. mcporter is a tool some people use,
// so it handles calls only when they pick it with SK_MCP_ADAPTER=mcporter.
export function porterChosen() {
  return process.env.SK_MCP_ADAPTER === "mcporter";
}

export function porter(args: string[], timeout = 45_000) {
  const path = porterPath();
  const run = spawnSync(path, args, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    // mcporter exits 1 on a 401 but still prints its JSON report; name the auth failure.
    let report: { name?: unknown; issue?: { kind?: unknown; statusCode?: unknown } } | undefined;
    try { report = run.error ? undefined : JSON.parse(run.stdout); } catch {}
    if (report?.issue?.kind === "auth") {
      const code = typeof report.issue.statusCode === "number" ? " (HTTP " + report.issue.statusCode + ")" : "";
      throw Error("authentication failed for " + (typeof report.name === "string" ? report.name : "the MCP server") + code);
    }
    throw Error("mcporter could not read the server configuration or schema");
  }
  if (args.includes("import") && run.stdout.trim() === "No entries found.") return { entries: [] };
  try { return JSON.parse(run.stdout); }
  catch { throw Error("mcporter returned invalid configuration or schema JSON"); }
}

function usable(registrations: Registration[]) {
  const values = new Map<string, Registration>();
  const managed = new Set(registrations.filter(row => row.scope === "managed").map(row => row.source));
  for (const row of registrations) {
    if (managed.has(row.source) && row.scope !== "managed") continue;
    values.set(row.name, row);
  }
  return values;
}

export function taskSources({ aliases = true } = {}) {
  const { registrations } = configurationInventory({ project: true });
  return [...new Set(["claude", "codex", "mcporter", "cursor", "opencode", "pi", ...registrations.map(row => row.source), ...(aliases ? registrations.filter(row => !row.profile.endsWith("@project")).map(row => row.profile) : []), ...archivedSources({ aliases })])];
}

export function taskRegistrations(source: string): Map<string, Registration | AppliedRow> {
  const { registrations } = configurationInventory({ project: true });
  const rows = registrations.filter(row => row.source === source || row.profile === source);
  const map: Map<string, Registration | AppliedRow> = appliedRegistrations(source);
  for (const [name, row] of usable(rows)) map.set(name, row);
  return map;
}

export function taskServers(source: string, _withPorter = porterChosen()) {
  return new Map([...taskRegistrations(source)].map(([name, row]) => [name, row.entry]));
}

export function discover(source = "all", _withPorter = porterChosen()) {
  const { registrations, warnings } = configurationInventory({ project: true });
  const selected = registrations.filter(row => source === "all" || source === "harness" && row.kind !== "mcporter" || row.source === source || row.profile === source);
  const bindings: Map<string, Registration | AppliedRow> = source === "all" ? appliedRegistrations() : new Map();
  const origins = new Map([...bindings.keys()].map(name => [name, "sk"]));
  const byName = new Map<string, Registration[]>();
  const managedSources = new Set(selected.filter(row => row.scope === "managed").map(row => row.source));
  for (const row of selected) {
    if (managedSources.has(row.source) && row.scope !== "managed") continue;
    const found = byName.get(row.name) ?? [];
    found.push(row);
    byName.set(row.name, found);
  }
  for (const [name, rows] of byName) {
    const perSource = new Map<string, Registration>();
    for (const row of rows) {
      if (rows.some(other => other.source === row.source && other.scope === "managed") && row.scope !== "managed") continue;
      perSource.set(row.source, row);
    }
    const active = [...perSource.values()];
    const fingerprints = new Set(active.map(row => row.fingerprint));
    if (fingerprints.size > 1) {
      for (const row of active) {
        bindings.set(row.source + ":" + name, row);
        origins.set(row.source + ":" + name, row.source);
      }
      continue;
    }
    const row = active.at(-1);
    if (row) {
      bindings.set(name, row);
      origins.set(name, row.source);
    }
  }
  const files = new Map<string, { kind: Registration["kind"]; file: string; entries: { name: string; entry: Registration["entry"] }[] }>();
  for (const row of selected) {
    const key = row.kind + ":" + row.file;
    const group = files.get(key) ?? { kind: row.kind, file: row.file, entries: [] };
    group.entries.push({ name: row.name, entry: row.entry });
    files.set(key, group);
  }
  const servers = new Map([...bindings].map(([name, row]) => [name, row.entry]));
  return { bindings, servers, imports: [...files.values()], origins, registrations: selected, warnings };
}
