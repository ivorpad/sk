// What every library menu shares: the name a skill goes by, the entry text
// sync writes for it, and the small file operations that never touch anything
// sync did not write.
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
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

// Half of a surrogate pair on its own is no character: a YAML reader refuses its escape.
const wellFormed = (value: string) => String(value).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");

// A value as a quoted YAML string. JSON's quoting is YAML's, except for a few
// characters JSON leaves raw and a YAML reader may refuse.
export const quote = (value: string) => JSON.stringify(wellFormed(value)).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

// The skill's SKILL.md as a menu entry: a frontmatter sync writes itself, one
// line saying where the skill's folder is, then the skill's text unchanged.
// The frontmatter is only what a picker needs (name, description) and what
// `set` adds, each value quoted. A skill's own frontmatter is not copied: one
// an agent cannot parse (an unquoted "word: word" in a description) would lose
// the line that keeps the entry away from the model.
export function entry(s: MenuSkill, set: Record<string, string>) {
  const text = readFileSync(join(s.dir, "SKILL.md"), "utf8");
  const found = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  const body = found ? text.slice(found[0].length) : text;
  const { name, ...rest } = set;
  const lines = [`name: ${quote(name)}`, `description: ${quote(s.description || `Library skill ${s.id}`)}`, ...Object.entries(rest).map(([key, value]) => `${key}: ${value}`)];
  const dir = real(s.dir);
  const note = `This is "${menuLabel(s)}" from the sk skill library, loaded because the user called it. Its other files are in ${dir}: read relative paths from that folder.`;
  return `---\n${lines.join("\n")}\n---\n\n${note}\n\n${body.replace(/^\s*\n/, "")}`;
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
      else if (["cursor", "copilot", "grok"].includes(profile.agent) || process.platform === "win32") key = folder(key);
      const old = keys.get(key.toLowerCase());
      if (old) throw new NameCollision(profile.agent + " menu entry " + key + " is shared by " + old.id + " and " + skill.id);
      keys.set(key.toLowerCase(), skill);
    }
  }
}
