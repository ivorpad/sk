// The manifest's sources, and the folders they put skills in.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { manifestSources } from "./manifest-data.ts";
import { menuLabel, menuName, folder } from "./menu-files.ts";
import type { LibrarySkill } from "./library.ts";
import { library, skillsIn } from "./library.ts";
import { manifestPath, physicalPath, skHome } from "./paths.ts";
import { join } from "node:path";
import { checkoutPath, prepare, Refusal, type Checkout } from "./source.ts";

// A source as sync reads it: a plain folder, or a git checkout at the wanted commit.
export type FolderLayer = { name: string; root: string; home: string; notes: string[]; done: () => void; move: () => void; repo?: undefined };
export type GitLayer = Checkout & { name: string; repo: string; home: string; target: string };
export type Layer = FolderLayer | GitLayer;
export const isGitLayer = (layer: Layer): layer is GitLayer => Boolean(layer.repo);
export type QualifiedName = string & { readonly __qualifiedName: unique symbol };
export type CatalogSkill = LibrarySkill & {
  id: QualifiedName; target: QualifiedName; source: string; personal: boolean;
  leaf: string; resolved: { group: string; name: string }; bundleId?: string;
};
type CatalogRoot = { name: string; root: string; home: string; skills?: LibrarySkill[] };

export type LockFile = { version?: number; sources?: Record<string, { repo?: string; dir?: string; ref?: string; kind?: string; commit?: string | null } | undefined>; skills?: Record<string, Record<string, unknown> | undefined> };
export type LayerOptions = { dry?: boolean; unattended?: boolean; frozen?: boolean; timeout: number };

export const tilde = (path: string) => path.replace(/^~(?=$|[\\/])/, homedir());

function configured(manifest: unknown) {
  const sources = [...manifestSources(manifest, library)];
  const local = physicalPath(library);
  if (existsSync(library) && !sources.some(s => s.name === "library" || physicalPath(s.dir ? tilde(s.dir) : checkoutPath(s)) === local))
    sources.push({ name: "library", dir: library });
  return sources;
}

// Every configured source, the personal library included, with the folder its skills are read from.
export function sourceEntries() {
  const config = existsSync(manifestPath()) ? JSON.parse(readFileSync(manifestPath(), "utf8")) : {};
  return configured(config).map(s => ({ ...s, home: s.dir ? tilde(s.dir) : checkoutPath(s) }));
}

function sourceRoots(): CatalogRoot[] {
  return sourceEntries().map(s => ({ name: s.name, home: s.home, root: s.home }));
}
const taskRoot = () => join(skHome(), "task-skills");
export const isPersonal = (s: CatalogRoot) => s.name === "library" || physicalPath(s.home) === physicalPath(library);
// The source a qualified skill id comes from, for a skill outside the personal library: "work" for work:w:b.
export const sourceOf = (id: string) => id.includes(":") ? sourceRoots().find(s => !isPersonal(s) && id.startsWith(s.name + ":"))?.name : undefined;
export const ownsPrefix = (name: string) => sourceOf(name) !== undefined;

export function libraries() {
  return unique([...sourceRoots().map(s => s.home), library, taskRoot()]);
}
export function unique(roots: string[]) {
  const seen = new Set<string>();
  return roots.filter(root => {
    const key = physicalPath(root);
    return !seen.has(key) && seen.add(key);
  });
}

export function catalog(roots = sourceRoots(), { includeSelf = false, tasks = true }: { includeSelf?: boolean; tasks?: boolean | LibrarySkill[] } = {}): CatalogSkill[] {
  const inputs = [...roots];
  if (tasks) inputs.push({ name: "library", root: taskRoot(), home: taskRoot(), skills: Array.isArray(tasks) ? tasks : undefined });
  const result: CatalogSkill[] = [];
  const aliases = new Set<string>(), groups = new Set<string>(), ids = new Map<string, CatalogSkill>();
  for (const root of inputs) {
    const personal = isPersonal(root);
    const alias = root.name;
    if (!personal) {
      if (!/^[a-z0-9][a-z0-9._-]*$/i.test(alias)) throw Error("invalid source alias " + alias);
      if (aliases.has(alias.toLowerCase())) throw Error("two sources share alias " + alias);
      aliases.add(alias.toLowerCase());
    }
    for (const s of root.skills ?? skillsIn(root.root)) {
      if (!includeSelf && personal && s.name === "sk") continue;
      const leaf = s.name.split(":").at(-1)!;
      const own = personal ? menuName(s) : menuName({ ...s, name: leaf });
      const local = menuLabel({ ...s, resolved: own });
      const resolved = personal ? own : { group: alias, name: local };
      if ([own.group, own.name].some(v => v === "." || v === "..") || !own.name) throw Error("invalid skill name in " + s.dir);
      const id = menuLabel({ ...s, resolved }) as QualifiedName;
      const bundle = s.bundle ? folder(s.bundle) : personal && s.name.includes(":") ? own.group : undefined;
      if (personal) for (const group of [own.group, bundle, s.category]) if (group) groups.add(group.toLowerCase());
      const skill = { ...s, id, target: id, resolved, leaf, source: alias, personal,
        bundleId: bundle ? (personal ? bundle : alias + ":" + bundle) : undefined };
      const previous = ids.get(id.toLowerCase());
      if (previous) throw Error("skill name " + id + " is shared by " + previous.dir + " and " + s.dir);
      ids.set(id.toLowerCase(), skill);
      result.push(skill);
    }
  }
  for (const alias of aliases) if (groups.has(alias)) throw Error("source alias " + alias + " clashes with a personal group or bundle");
  for (const s of result) {
    if (s.bundleId && ids.has(s.bundleId.toLowerCase())) throw Error("bundle and skill share the name " + s.bundleId);
  }
  return result;
}

// Each source as a layer: `root` is the folder to read skills from for this
// run and `home` is where links point. They differ only when a git source's
// wanted commit is being previewed before the checkout moves to it.
export function layers(manifest: unknown, lock: LockFile, { dry, unattended, frozen, timeout }: LayerOptions): Layer[] {
  const opened: Layer[] = [];
  try {
    for (const source of configured(manifest)) {
      if (source.dir) {
        const dir = tilde(source.dir);
        opened.push({ name: source.name, root: dir, home: dir, notes: existsSync(dir) ? [] : [`${dir} does not exist`], done: () => {}, move: () => {} });
        continue;
      }
      const pinned = frozen ? lock.sources?.[source.name]?.commit : undefined;
      if (frozen && !pinned) throw new Refusal(`--frozen needs ${source.name} in the lock file; run sync once without it`);
      const checkout = prepare({ ...source, ...(pinned && { commit: pinned }) }, { dry, unattended, timeout });
      // prepare refuses a source without a repo and returns only once it has a target.
      const { repo } = source, { target } = checkout;
      if (!repo || target === null) throw new Refusal(`${source.name}: prepare returned no commit`);
      opened.push({ name: source.name, repo, home: checkout.dir, ...checkout, target });
    }
  } catch (e) {
    for (const layer of opened) layer.done();
    throw e;
  }
  return opened;
}
