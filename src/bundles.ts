import { libraries } from "./sources.ts";
import { skillsIn, type LibrarySkill } from "./library.ts";

// A manifest's entry for a skill or a bundle. Manifests sync stamped before the lock file carry the stamp too.
export type SkillEntry = { tier?: string; from?: string; path?: string; bundle?: string; version?: string | null; dirty?: boolean; digest?: string };
// An entry once picked: where it was asked for, and the tier it gets.
export type Selected = SkillEntry & { origin: string; tier: string; listed?: string; alsoFrom?: string[] };
export type SelectionManifest = { skills?: Record<string, SkillEntry>; bundles?: Record<string, SkillEntry> };

// Library plugins already namespace their public skill names (matt:pr).
export function bundleNames(): Set<string> {
  return new Set(
    libraries().flatMap((root) => skillsIn(root).flatMap((s) => [s.bundle, s.name.includes(":") && s.name.split(":")[0]].filter((n): n is string => Boolean(n)))),
  );
}
export function selections(manifest: SelectionManifest, known: Map<string, LibrarySkill[]>, origin: string): Map<string, Selected> {
  const picked = new Map<string, Selected>();
  const bundles = new Map(Object.entries(manifest.bundles ?? {}));
  const available = [...known.values()].flat();
  for (const [name, entry] of Object.entries(manifest.skills ?? {})) {
    // On the first add from a git source, discovery happens after checkout.
    if (!available.some((s) => s.name === name) && available.some((s) => s.bundle === name || s.name.startsWith(name + ":")))
      bundles.set(name, entry);
    else picked.set(name, { ...entry, origin, tier: entry.tier ?? "core" });
  }
  for (const [bundle, entry] of bundles) {
    let members = 0;
    for (const [source, skills] of known) {
      if (entry.from && source !== entry.from) continue;
      for (const skill of skills) {
        if (skill.bundle !== bundle && !skill.name.startsWith(bundle + ":")) continue;
        members++;
        const previous = picked.get(skill.name);
        if (previous?.bundle && (previous.from !== source || previous.path !== skill.path))
          throw Error(`multiple bundle members named ${skill.name}; choose a source with --from`);
        if (!previous) picked.set(skill.name, { ...entry, origin, bundle, from: source, path: skill.path, tier: entry.tier ?? "core" });
      }
    }
    if (!members) throw Error(`no skills in bundle ${bundle}${entry.from ? " from " + entry.from : ""}`);
  }
  return picked;
}
