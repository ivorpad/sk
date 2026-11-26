// The manifest's sources, and the folders they put skills in.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { library } from "./library.mjs";
import { manifestPath } from "./paths.mjs";
import { checkoutPath } from "./source.mjs";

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
  return roots.includes(library) ? roots : [...roots, library];
}
