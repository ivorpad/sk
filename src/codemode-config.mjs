import { spawnSync } from "node:child_process";
import { configurationInventory, discoveryReport } from "./mcp-inventory.ts";
import { mcporterState } from "./profiles.ts";
import { appliedRegistrations, appliedServers, archivedSources } from "./codemode-apply.mjs";

export { configurationInventory, discoveryReport, appliedServers, archivedSources };
export { applyMode } from "./codemode-apply.mjs";

export function porterPath() {
  const state = mcporterState();
  if (state.state !== "ok" || !state.path) throw Error(`mcporter ${state.state}: ${state.reason}; install or upgrade with npm i -g mcporter`);
  return state.path;
}

export function hasPorter() {
  return mcporterState().state === "ok";
}

export function porter(args, timeout = 45_000) {
  const path = porterPath();
  const run = spawnSync(path, args, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 });
  if (run.error || run.status !== 0) throw Error("mcporter could not read the server configuration or schema");
  if (args.includes("import") && run.stdout.trim() === "No entries found.") return { entries: [] };
  try { return JSON.parse(run.stdout); }
  catch { throw Error("mcporter returned invalid configuration or schema JSON"); }
}

function usable(registrations) {
  const values = new Map();
  const managed = new Set(registrations.filter(row => row.scope === "managed").map(row => row.source));
  for (const row of registrations) {
    if (managed.has(row.source) && row.scope !== "managed") continue;
    values.set(row.name, row);
  }
  return values;
}

export function taskSources({ aliases = true } = {}) {
  const { registrations } = configurationInventory({ project: true });
  return [...new Set(["claude", "codex", "mcporter", "cursor", "opencode", ...registrations.map(row => row.source), ...(aliases ? registrations.filter(row => !row.profile.endsWith("@project")).map(row => row.profile) : []), ...archivedSources({ aliases })])];
}

export function taskRegistrations(source) {
  const { registrations } = configurationInventory({ project: true });
  const rows = registrations.filter(row => row.source === source || row.profile === source);
  const map = appliedRegistrations(source);
  for (const [name, row] of usable(rows)) map.set(name, row);
  return map;
}

export function taskServers(source, _withPorter = hasPorter()) {
  return new Map([...taskRegistrations(source)].map(([name, row]) => [name, row.entry]));
}

export function discover(source = "all", _withPorter = hasPorter()) {
  const { registrations, warnings } = configurationInventory({ project: true });
  const selected = registrations.filter(row => source === "all" || source === "harness" && row.kind !== "mcporter" || row.source === source || row.profile === source);
  const bindings = source === "all" ? appliedRegistrations() : new Map();
  const origins = new Map([...bindings.keys()].map(name => [name, "sk"]));
  const byName = new Map();
  const managedSources = new Set(selected.filter(row => row.scope === "managed").map(row => row.source));
  for (const row of selected) {
    if (managedSources.has(row.source) && row.scope !== "managed") continue;
    const found = byName.get(row.name) ?? [];
    found.push(row);
    byName.set(row.name, found);
  }
  for (const [name, rows] of byName) {
    const perSource = new Map();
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
  const files = new Map();
  for (const row of selected) {
    const key = row.kind + ":" + row.file;
    const group = files.get(key) ?? { kind: row.kind, file: row.file, entries: [] };
    group.entries.push({ name: row.name, entry: row.entry });
    files.set(key, group);
  }
  const servers = new Map([...bindings].map(([name, row]) => [name, row.entry]));
  return { bindings, servers, imports: [...files.values()], origins, registrations: selected, warnings };
}
