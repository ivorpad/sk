import { physicalPath } from "./paths.ts";
import type { CatalogSkill, Layer, LockFile } from "./sources.ts";
import { ambiguity, matches } from "./skill-names.ts";

export type SkillEntry = { tier?: string; from?: string; path?: string; bundle?: string; version?: string | null; dirty?: boolean; digest?: string };
export type Selected = SkillEntry & { origin: string; tier: string; listed?: string; alsoFrom?: string[] };
export type SelectionManifest = { skills?: Record<string, SkillEntry>; bundles?: Record<string, SkillEntry> };

// Follow a renamed source only when its previous and current locations match uniquely.
export function renamedSources(lock: LockFile, layers: Layer[]) {
  const old = Object.entries(lock.sources ?? {});
  const names = new Set(layers.map(l => l.name));
  const renamed = new Map<string, string>();
  for (const [alias, previous] of old) {
    if (!previous || names.has(alias)) continue;
    const same = layers.filter(l => l.repo ? previous.repo === l.repo && previous.ref === l.ref : previous.dir === physicalPath(l.home));
    if (same.length !== 1 || Object.hasOwn(lock.sources ?? {}, same[0].name)) continue;
    const peers = old.filter(([, s]) => previous.repo ? s?.repo === previous.repo && s?.ref === previous.ref : s?.dir === previous.dir);
    if (peers.length === 1) renamed.set(alias, same[0].name);
  }
  return renamed;
}

export function resolveSelections(manifest: SelectionManifest, available: CatalogSkill[], origin: string, renamed = new Map<string, string>()) {
  const picked = new Map<string, Selected>();
  const migrations: string[] = [];
  const normalized: SelectionManifest = {};
  const explicit = new Set<string>();
  for (const field of ["skills", "bundles"] as const) {
    if (!manifest[field]) continue;
    normalized[field] ??= {};
    for (const [original, prior] of Object.entries(manifest[field]!)) {
      const prefix = original.split(":")[0];
      const input = original.includes(":") && renamed.has(prefix) ? renamed.get(prefix) + original.slice(prefix.length) : original;
      const entry = prior.from && renamed.has(prior.from) ? { ...prior, from: renamed.get(prior.from) } : prior;
      let hits = matches(available, input, entry.from, entry.path);
      if (field === "bundles") hits = hits.filter(h => h.bundle);
      if (hits.length > 1) throw Error(ambiguity("add", input, hits));
      const hit = hits[0];
      if (!hit && field === "bundles") throw Error("no skills in bundle " + input);
      const name = hit?.name ?? input;
      const table = hit?.bundle ? "bundles" : field;
      const entries = normalized[table] ??= {};
      const stored = hit?.personal ? input : name;
      if (Object.hasOwn(entries, stored)) throw Error("multiple selections of " + name + " in " + origin);
      Object.defineProperty(entries, stored, { value: entry, enumerable: true, configurable: true, writable: true });
      if (original !== stored || entry !== prior) migrations.push(`Read ${original} as ${name} in ${origin}`);
      const members = hit?.bundle ? available.filter(s => s.bundleId === name) : [hit?.skill];
      for (const s of members) {
        const id = s?.id ?? name;
        if (hit?.bundle && explicit.has(id)) continue;
        if (!hit?.bundle) explicit.add(id);
        picked.set(id, { ...entry, ...(s && { from: s.source, path: s.path }), ...(hit?.bundle && { bundle: name }), origin, tier: entry.tier ?? "core" });
      }
    }
  }
  return { picked, normalized, migrations };
}
