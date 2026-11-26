// The folders skills are installed from: the checkout of the manifest's git
// source when it has one, which is where sync's links lead, then $SKILLS_HOME.
import { readFileSync } from "node:fs";
import { library } from "./library.mjs";
import { manifestPath } from "./paths.mjs";
import { checkoutPath } from "./source.mjs";

export function libraries() {
  const roots = [library];
  try {
    const source = JSON.parse(readFileSync(manifestPath(), "utf8")).source;
    if (source) roots.unshift(checkoutPath(source));
  } catch {}
  return roots;
}
