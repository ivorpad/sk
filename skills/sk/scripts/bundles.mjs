import { libraries } from "./sources.mjs";
import { skillsIn } from "./library.mjs";

// Library plugins already namespace their public skill names (matt:pr).
export function bundleNames() {
  return new Set(
    libraries().flatMap((root) => skillsIn(root).flatMap((s) => [s.bundle, s.name.includes(":") && s.name.split(":")[0]].filter(Boolean))),
  );
}
export function selections(manifest, known, origin) {
  const picked = new Map();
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
