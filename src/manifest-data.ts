export const tiers = ["always-on", "core", "domain"] as const;
export type Tier = (typeof tiers)[number];

export function isTier(value: unknown): value is Tier {
  return tiers.some((tier) => tier === value);
}

type SourceFields = {
  name: string;
  path?: string | null;
  ref?: string | null;
  branch?: string | null;
  commit?: string | null;
};

export type ManifestSource = SourceFields & (
  | { dir: string; repo?: string | null }
  | { repo: string; dir?: string | null }
);

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSource(value: unknown): value is ManifestSource {
  if (!isObject(value) || typeof value.name !== "string" || !value.name) return false;
  const fields = ["dir", "repo", "path", "ref", "branch", "commit"];
  return fields.every((field) => value[field] == null || typeof value[field] === "string")
    && Boolean(value.dir || value.repo);
}

export function manifestSources(manifest: unknown, defaultLibrary: string): ManifestSource[] {
  if (!isObject(manifest)) throw new Error("the manifest must be an object");
  let list: unknown = manifest.sources;
  if (list == null) {
    if (manifest.source == null) return [{ name: "library", dir: defaultLibrary }];
    if (!isObject(manifest.source)) throw new Error('the manifest needs a "source" object');
    list = [{ name: "team", ...manifest.source }];
  }
  if (!Array.isArray(list)) throw new Error('the manifest needs a "sources" list');
  if (!list.every(isSource)) throw new Error('every source needs a "name" and either a "repo" or a "dir" with string source fields');
  const names = list.map((source) => source.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new Error(`two sources share a name: ${names.join(", ")}`);
  return list;
}
