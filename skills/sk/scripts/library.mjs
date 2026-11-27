// The skill library: $SKILLS_HOME, else ~/.skills. One folder per skill, loose
// (<library>/<name>/SKILL.md), in a category folder (<library>/<category>/<name>/SKILL.md),
// or inside a plugin bundle that sits in a category.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const library = process.env.SKILLS_HOME || join(homedir(), ".skills");

// A frontmatter value, including folded (>) and literal (|) blocks and a plain
// value that starts on the next, indented line.
function field(file, key) {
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
const ESCAPES = { 0: "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\u0085", _: "\u00a0", L: "\u2028", P: "\u2029" };
function unquote(value) {
  const double = /^"(.*)"$/s.exec(value);
  if (double) {
    return double[1].replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])/g, (all, e) => {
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
// A category may also hold a plugin bundle (a folder with .claude-plugin/plugin.json or
// .cursor-plugin/plugin.json): its skills sit deeper, in the bundle's own layout, and are
// found by walking it. Ordinary categories keep the one-level scan, so examples and
// reference material inside a skill never show up as skills. A skill whose frontmatter
// name carries a prefix (pstack:poteto-mode) goes by that name, since the folder name
// alone would clash across bundles.
export function skillsIn(library) {
  if (!existsSync(library)) return [];
  const found = [];
  const visited = new Set();
  const walk = (dir, path, category) => {
    const real = realpathSync(dir);
    if (visited.has(real)) return;
    visited.add(real);
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: path.split("/").at(-1), category, dir, path });
      return;
    }
    for (const sub of folders(dir)) walk(join(dir, sub), `${path}/${sub}`, category);
  };
  for (const top of folders(library)) {
    const dir = join(library, top);
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: top, category: "", dir, path: top });
      continue;
    }
    for (const sub of folders(dir)) {
      const inner = join(dir, sub);
      if (existsSync(join(inner, "SKILL.md"))) found.push({ name: sub, category: top, dir: inner, path: `${top}/${sub}` });
      else if (BUNDLE.some((marker) => existsSync(join(inner, marker, "plugin.json")))) walk(inner, `${top}/${sub}`, top);
    }
  }
  return found.map((s) => {
    const file = join(s.dir, "SKILL.md");
    const title = field(file, "name");
    return { ...s, name: title.includes(":") ? title : s.name, file, title, description: field(file, "description") };
  });
}

const BUNDLE = [".claude-plugin", ".cursor-plugin"];

// Folders and links to folders. A link that leads nowhere is not one.
export function folders(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules")
    .filter((e) => e.isDirectory() || (e.isSymbolicLink() && isFolder(join(dir, e.name))))
    .map((e) => e.name)
    .sort();
}

function isFolder(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
