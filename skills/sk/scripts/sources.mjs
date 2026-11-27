// The manifest's sources, and the folders they put skills in.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { library, skillsIn } from "./library.mjs";
import { manifestPath } from "./paths.mjs";
import { checkoutPath, prepare, Refusal } from "./source.mjs";

// The manifest's sources as written, whichever spelling it uses: `sources`, the
// single `source` of earlier manifests, or none, which means $SKILLS_HOME.
export function declared(manifest) {
  const list = manifest.sources ?? (manifest.source ? [{ name: "team", ...manifest.source }] : [{ name: "library", dir: library }]);
  const names = list.map((s) => s.name);
  const odd = list.filter((s) => !s.name || (!s.repo && !s.dir));
  if (odd.length > 0) throw new Error('every source needs a "name" and either a "repo" or a "dir"');
  if (new Set(names).size !== names.length) throw new Error(`two sources share a name: ${names.join(", ")}`);
  return list;
}

export const tilde = (path) => path.replace(/^~(?=$|[\\/])/, homedir());

// Every folder skills are installed from, first source first: each git
// source's checkout, each plain folder, and $SKILLS_HOME last.
export function libraries() {
  let roots = [];
  try {
    roots = declared(JSON.parse(readFileSync(manifestPath(), "utf8"))).map((s) => (s.dir ? tilde(s.dir) : checkoutPath(s)));
  } catch {}
  return unique([...roots, library]);
}

// One folder once, whatever it is called: ~/.skills is often a link to a source's folder.
export function unique(roots) {
  const seen = new Set();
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
export function catalog(roots = libraries(), { includeSelf = false } = {}) {
  const all = roots.flatMap((root) => skillsIn(root)).filter((s) => includeSelf || s.name !== "sk");
  const count = new Map();
  for (const s of all) count.set(s.name, (count.get(s.name) ?? 0) + 1);
  return all.map((s) => (count.get(s.name) > 1 ? { ...s, id: s.category ? `${s.category}-${s.name}` : s.name, target: s.path } : { ...s, id: s.name, target: s.name }));
}

// Each source as a layer: `root` is the folder to read skills from for this
// run and `home` is where links point. They differ only when a git source's
// wanted commit is being previewed before the checkout moves to it.
export function layers(manifest, lock, { dry, unattended, frozen, timeout }) {
  const opened = [];
  try {
    for (const source of declared(manifest)) {
      if (source.dir) {
        const dir = tilde(source.dir);
        opened.push({ name: source.name, root: dir, home: dir, notes: existsSync(dir) ? [] : [`${dir} does not exist`], done: () => {}, move: () => {} });
        continue;
      }
      const pinned = frozen ? lock.sources?.[source.name]?.commit : undefined;
      if (frozen && !pinned) throw new Refusal(`--frozen needs ${source.name} in the lock file; run sync once without it`);
      const checkout = prepare({ ...source, ...(pinned && { commit: pinned }) }, { dry, unattended, timeout });
      opened.push({ name: source.name, repo: source.repo, home: checkout.dir, ...checkout });
    }
  } catch (e) {
    for (const layer of opened) layer.done();
    throw e;
  }
  return opened;
}
