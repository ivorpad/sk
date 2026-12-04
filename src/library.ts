// The skill library: $SKILLS_HOME, else ~/.skills (<openhands>/sk/library inside
// OpenHands, outside the skills folders OpenHands loads). One folder per skill, loose
// (<library>/<name>/SKILL.md), in a category folder (<library>/<category>/<name>/SKILL.md),
// or inside a plugin bundle that sits in a category.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { openhandsDir } from "./paths.ts";

export const library = process.env.SKILLS_HOME || (openhandsDir() ? join(openhandsDir() as string, "sk", "library") : join(homedir(), ".skills"));

type SkillFolder = { name: string; category: string; dir: string; path: string; bundle?: string };
export type LibrarySkill = SkillFolder & { file: string; title: string; description: string };

// A frontmatter value, including folded (>) and literal (|) blocks and a plain
// value that starts on the next, indented line.
function field(file: string, key: string) {
  const text = readFileSync(file, "utf8");
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const lines = fm.split(/\r?\n/);
  const i = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (i === -1) return "";
  let value = lines[i].slice(key.length + 1).trim();
  // In a > or | block the quotes and backslashes are the text itself.
  const block = /^[>|][-+]?$/.test(value);
  if (value === "" || block) {
    const lines2 = [];
    for (let j = i + 1; j < lines.length && /^(\s+\S|\s*$)/.test(lines[j]); j++) {
      lines2.push(lines[j].trim());
    }
    value = lines2.join(" ");
  }
  return (block ? value : unquote(value)).trim();
}

// A quoted YAML value as the text it stands for: "..." with YAML's escapes
// read, '...' with '' as one quote. An escape YAML does not have stays as written.
const ESCAPES: Record<string, string> = { 0: "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\u0085", _: "\u00a0", L: "\u2028", P: "\u2029" };
function unquote(value: string) {
  const double = /^"(.*)"$/s.exec(value);
  if (double) {
    return double[1].replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])/g, (all: string, e: string) => {
      if (/^[xuU]./.test(e)) {
        const code = parseInt(e.slice(1), 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : all;
      }
      return Object.hasOwn(ESCAPES, e) ? ESCAPES[e] : all;
    });
  }
  const single = /^'(.*)'$/s.exec(value);
  return single ? single[1].replace(/''/g, "'") : value;
}

// Every skill in the library, read fresh from disk each call: a folder holding
// SKILL.md is a skill, any other folder is a category one level down.
// `name` is the folder name, which is what `use <name>` takes.
export function localSkills() {
  return skillsIn(library);
}

// The same for any library folder, such as the checkout `sync` keeps of a git source.
// The library is the user's own, so every SKILL.md in it is a skill, at any
// depth. A folder holding a SKILL.md is one skill and is not searched further:
// what it carries (examples, templates) is the skill's own. The category is the
// top folder; a plugin bundle (PLUGIN_MANIFESTS) met on the way names the group
// of the skills under it instead. A skill whose frontmatter
// name carries a prefix (pstack:poteto-mode) goes by that name, since the folder name
// alone would clash across bundles.
export function skillsIn(library: string): LibrarySkill[] {
  if (!existsSync(library)) return [];
  const found: SkillFolder[] = [];
  const visited = new Set<string>();
  const walk = (dir: string, path: string, category: string, bundle: string) => {
    const real = realpathSync(dir);
    if (visited.has(real)) return;
    visited.add(real);
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: basename(dir), category, dir, path, bundle });
      return;
    }
    const inner = bundle || bundleAt(dir, basename(dir)) || "";
    for (const sub of folders(dir)) walk(join(dir, sub), `${path}/${sub}`, category, inner);
  };
  const rootBundle = bundleAt(library, basename(library));
  for (const top of folders(library)) {
    const dir = join(library, top);
    if (rootBundle && top === "skills") { walk(dir,top,"",rootBundle); continue; }
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: top, category: "", dir, path: top });
      continue;
    }
    const topBundle = bundleAt(dir, top);
    if (topBundle) {
      walk(dir, top, "", topBundle);
      continue;
    }
    for (const sub of folders(dir)) walk(join(dir, sub), `${top}/${sub}`, top, "");
  }
  return found.map((s) => {
    const file = join(s.dir, "SKILL.md");
    const title = field(file, "name");
    return { ...s, name: title.includes(":") ? title : s.name, file, title, description: field(file, "description") };
  });
}

// The files that make a folder a plugin bundle, for every agent sk knows.
export const PLUGIN_MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"];

function bundleAt(dir: string, fallback: string): string | undefined {
  for (const marker of PLUGIN_MANIFESTS) {
    const file=join(dir,marker);
    if (existsSync(file)) {
      if (marker==="plugin.json" && !existsSync(join(dir,"skills"))) continue;
      try {
        const name: unknown = JSON.parse(readFileSync(file, "utf8"))?.name;
        return typeof name === "string" && name ? name : fallback;
      } catch {
        return fallback;
      }
    }
  }
}

// Folders and links to folders. A link that leads nowhere is not one.
export function folders(dir: string) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules")
    .filter((e) => e.isDirectory() || (e.isSymbolicLink() && isFolder(join(dir, e.name))))
    .map((e) => e.name)
    .sort();
}

function isFolder(path: string) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
