// The manifest's sources, and the folders they put skills in.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { manifestSources } from "./manifest-data.ts";
import type { LibrarySkill } from "./library.ts";
import { library, skillsIn } from "./library.ts";
import { manifestPath, skHome } from "./paths.ts";
import { join } from "node:path";
import { checkoutPath, prepare, Refusal, type Checkout } from "./source.ts";

// A source as sync reads it: a plain folder, or a git checkout at the wanted commit.
export type FolderLayer = { name: string; root: string; home: string; notes: string[]; done: () => void; move: () => void; repo?: undefined };
export type GitLayer = Checkout & { name: string; repo: string; home: string; target: string };
export type Layer = FolderLayer | GitLayer;
export const isGitLayer = (layer: Layer): layer is GitLayer => Boolean(layer.repo);
export type CatalogSkill = LibrarySkill & { id: string; target: string };
export type LockFile = { version?: number; sources?: Record<string, { repo?: string; ref?: string; kind?: string; commit?: string | null } | undefined>; skills?: Record<string, Record<string, unknown> | undefined> };
export type LayerOptions = { dry?: boolean; unattended?: boolean; frozen?: boolean; timeout: number };

export const tilde = (path: string) => path.replace(/^~(?=$|[\\/])/, homedir());

// Every folder skills are installed from, first source first: each git
// source's checkout, each plain folder, and $SKILLS_HOME last.
export function libraries() {
  let roots: string[] = [];
  try {
    roots = manifestSources(JSON.parse(readFileSync(manifestPath(), "utf8")), library).map((s) => (s.dir ? tilde(s.dir) : checkoutPath(s)));
  } catch {}
  return unique([...roots, library, join(skHome(), "task-skills")]); // task-skills: see task-groups.ts
}

// One folder once, whatever it is called: ~/.skills is often a link to a source's folder.
export function unique(roots: string[]) {
  const seen = new Set<string>();
  return roots.filter((root) => {
    let key = root;
    try {
      key = realpathSync(root);
    } catch {}
    return !seen.has(key) && seen.add(key);
  });
}

// Every library skill once, under the id a menu shows for it: its name, or
// <category>-<name> when two categories hold a skill of that name. `target` is
// what `use` and `link` take for it. sk's own skill is left out, since /sk is
// already the way in.
export function catalog(roots: string[] = libraries(), { includeSelf = false } = {}): CatalogSkill[] {
  const all = roots.flatMap((root) => skillsIn(root)).filter((s) => includeSelf || s.name !== "sk");
  const count = new Map<string, number>();
  for (const s of all) count.set(s.name, (count.get(s.name) ?? 0) + 1);
  return all.map((s) => ((count.get(s.name) ?? 0) > 1 ? { ...s, id: s.category ? `${s.category}-${s.name}` : s.name, target: s.path } : { ...s, id: s.name, target: s.name }));
}

// Each source as a layer: `root` is the folder to read skills from for this
// run and `home` is where links point. They differ only when a git source's
// wanted commit is being previewed before the checkout moves to it.
export function layers(manifest: unknown, lock: LockFile, { dry, unattended, frozen, timeout }: LayerOptions): Layer[] {
  const opened: Layer[] = [];
  try {
    for (const source of manifestSources(manifest, library)) {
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
