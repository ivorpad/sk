// What every library menu shares: the name a skill goes by, the entry text
// sync writes for it, and the small file operations that never touch anything
// sync did not write.
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { CatalogSkill } from "./sources.ts";
import type { LibrarySkill } from "./library.ts";
import type { AgentSelection, AgentTarget } from "./paths.ts";

export type MenuSkill = LibrarySkill & { id: string };
export type MenuOptions = { dry: boolean; unattended: boolean; sourceRoot?: string; targets?: AgentSelection; nativeCodex?: Set<string> };

export const real = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

export const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

// A menu entry's folder name: the skill's id, with what a file name cannot hold swapped out.
export const folder = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, "-");

export class NameCollision extends Error {}

// Stock installs used the personal skill's own name, including any prefix it declares.
export function nativeName(agent: string, skill: Pick<CatalogSkill, "personal" | "name" | "id">) {
  const name = skill.personal ? skill.name : skill.id;
  if (/[\\/]/.test(name) || name === "." || name === "..") throw Error("invalid native skill name: " + name);
  if (skill.personal) return process.platform === "win32" ? name.replaceAll(":", "-") : name;
  return agent === "cursor" || agent === "opencode" || process.platform === "win32" ? folder(name) : name;
}

type Named = { name: string; category?: string; bundle?: string; resolved?: { group: string; name: string } };
// The group and name a skill goes by in every menu. A name that carries its
// own prefix (pstack:poteto-mode) keeps it; otherwise the bundle or the
// category folder is the group. Each part is a plain file name.
export function menuName(s: Named) {
  if (s.resolved) return s.resolved;
  const at = s.name.indexOf(":");
  const [group, name] = at > 0 ? [s.name.slice(0, at), s.name.slice(at + 1)] : [s.bundle || s.category || "", s.name];
  return { group: group ? folder(group) : "", name: folder(name) };
}
// What you type after / or $: security:vault, or plantuml for a loose skill.
export const menuLabel = (s: Named) => {
  const { group, name } = menuName(s);
  return group ? `${group}:${name}` : name;
};
// Pi warns at startup about a skill name that is more than a-z, 0-9 and single
// hyphens, so its entry is security-vault, picked as /skill:security-vault.
export const piKey = (s: Named) => menuLabel(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Half of a surrogate pair on its own is no character: a YAML reader refuses its escape.
const wellFormed = (value: string) => String(value).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");

// A value as a quoted YAML string. JSON's quoting is YAML's, except for a few
// characters JSON leaves raw and a YAML reader may refuse.
export const quote = (value: string) => JSON.stringify(wellFormed(value)).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

// The skill's SKILL.md as a menu entry: a frontmatter sync writes itself, then
// the skill's text unchanged. The frontmatter is only what a picker needs
// (name, description) and what `set` adds, each value quoted. A skill's own
// frontmatter is not copied: one an agent cannot parse (an unquoted "word:
// word" in a description) would lose the line that keeps the entry away from
// the model. The skill's other files sit beside it as links (skillFiles), so
// the agent's own skill tool names the entry as the skill's folder.
export function entry(s: MenuSkill, set: Record<string, string>) {
  const text = readFileSync(join(s.dir, "SKILL.md"), "utf8");
  const found = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  const body = found ? text.slice(found[0].length) : text;
  const { name, ...rest } = set;
  const lines = [`name: ${quote(name)}`, `description: ${quote(s.description || `Library skill ${s.id}`)}`, ...Object.entries(rest).map(([key, value]) => `${key}: ${value}`)];
  return `---\n${lines.join("\n")}\n---\n\n${body.replace(/^\s*\n/, "")}`;
}

// One file of a menu entry: text sync writes, or a link to a file of the skill.
export type EntryFile = string | { link: string };

// Every file of the skill but its SKILL.md, as links by path from the skill's
// folder. Each file is its own link, never a folder: a folder linked in would
// carry a nested skill's SKILL.md, which Codex lists as a skill of its own.
// A folder holding a SKILL.md is another skill and stays out, and so do
// dot-files (.git) and the paths in `skip`, which the entry writes itself.
export function skillFiles(s: MenuSkill, skip: string[] = []) {
  const root = real(s.dir);
  const files: Record<string, EntryFile> = {};
  const seen = new Set<string>();
  const walk = (dir: string, at: string) => {
    if (seen.has(real(dir))) return;
    seen.add(real(dir));
    let names: string[];
    try {
      names = readdirSync(dir).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith(".")) continue;
      const path = at ? `${at}/${name}` : name;
      const file = join(dir, name);
      const kind = statSync(file, { throwIfNoEntry: false });
      if (!kind || skip.includes(path) || path === "SKILL.md") continue;
      if (kind.isDirectory()) {
        if (!existsSync(join(file, "SKILL.md"))) walk(file, path);
      } else if (kind.isFile()) files[path] = { link: join(root, ...path.split("/")) };
    }
  };
  walk(root, "");
  return files;
}

// A text file of an entry, written unless it already reads so. Links and
// copies of the skill's files are the ledger's (menu-ledger.ts).
export function put(file: string, want: string, dry: boolean) {
  if (read(file) === want) return false;
  if (dry) return true;
  mkdirSync(dirname(file), { recursive: true });
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(file);
  writeFileSync(file, want);
  return true;
}

// A folder that is empty goes, and then its parents up to `stop`, each only if empty.
export function fold(dir: string, stop: string) {
  for (let at = dir; at.startsWith(stop) && at.length >= stop.length; at = dirname(at)) {
    try {
      rmdirSync(at);
    } catch (e) {
      // Already gone is fine; holding something is where it stops.
      if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) return;
    }
    if (at === stop) return;
  }
}

// The agent's config file with one change, written beside it and swapped in
// with the mode it had, so a secret in it is never left readable by others.
export function rewrite(link: string, text: string) {
  // A config kept elsewhere and linked in (a dotfiles folder) stays a link: the file it leads to is the one replaced.
  const file = existsSync(link) ? real(link) : link;
  let mode = 0o600;
  try {
    mode = statSync(file).mode & 0o777;
  } catch {}
  mkdirSync(dirname(file), { recursive: true });
  const staged = `${file}.sk-${process.pid}`;
  writeFileSync(staged, text, { mode });
  chmodSync(staged, mode);
  renameSync(staged, file);
}

export function checkMenuKeys(profiles: AgentTarget[], skills: MenuSkill[], codexNames: (home: string) => (skill: MenuSkill) => string) {
  for (const profile of profiles) {
    const codexLabel = profile.agent === "codex" ? codexNames(profile.dir) : undefined;
    const keys = new Map<string, MenuSkill>();
    for (const skill of skills) {
      let key = menuLabel(skill);
      if (codexLabel) key = codexLabel(skill);
      else if (profile.agent === "pi") key = piKey(skill);
      else if (["cursor", "copilot", "grok"].includes(profile.agent) || process.platform === "win32") key = folder(key);
      const old = keys.get(key.toLowerCase());
      if (old) throw new NameCollision(profile.agent + " menu entry " + key + " is shared by " + old.id + " and " + skill.id);
      keys.set(key.toLowerCase(), skill);
    }
  }
}
