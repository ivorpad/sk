// What every library menu shares: the name a skill goes by, the entry text
// sync writes for it, and the small file operations that never touch anything
// sync did not write.
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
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

// Is the file at `file` what the entry wants there?
export const holds = (file: string, want: EntryFile) => {
  if (typeof want === "string") return read(file) === want;
  const kind = lstatSync(file, { throwIfNoEntry: false });
  if (kind?.isSymbolicLink()) return readlinkSync(file) === want.link;
  // A copy stands in where links cannot be made (Windows without the right).
  try {
    return !!kind?.isFile() && readFileSync(file).equals(readFileSync(want.link));
  } catch {
    return false;
  }
};

// The links under an entry's folder that are not in `keep` go, and then any
// folder they leave empty. Sync puts no link of its own anywhere else, and
// nothing in an entry but SKILL.md and its files, so a link there is sync's.
export function sweep(dir: string, keep: Set<string>, at = "") {
  let names: string[];
  try {
    names = readdirSync(join(dir, at));
  } catch {
    return;
  }
  for (const name of names) {
    const path = at ? `${at}/${name}` : name;
    const kind = lstatSync(join(dir, path), { throwIfNoEntry: false });
    if (kind?.isSymbolicLink() && !keep.has(path)) rmSync(join(dir, path), { force: true });
    else if (kind?.isDirectory()) {
      sweep(dir, keep, path);
      fold(join(dir, path), join(dir, path));
    }
  }
}

export function put(file: string, want: EntryFile, dry: boolean) {
  if (holds(file, want)) return false;
  if (dry) return true;
  mkdirSync(dirname(file), { recursive: true });
  if (typeof want === "string") {
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(file);
    writeFileSync(file, want);
    return true;
  }
  rmSync(file, { force: true });
  try {
    symlinkSync(want.link, file);
  } catch (e) {
    // Windows makes links only with Developer Mode or as an administrator: a copy then, brought up to date by each sync.
    if (!(e instanceof Error && "code" in e && e.code === "EPERM")) throw e;
    copyFileSync(want.link, file);
  }
  return true;
}

// One entry taken out: the files sync writes in it and its links, nothing
// else. A file someone put beside them stays, and so does its folder.
export function drop(root: string, path: string, files: string[]) {
  sweep(join(root, path), new Set());
  for (const file of files) {
    rmSync(join(root, path, file), { force: true });
    fold(dirname(join(root, path, file)), join(root, path));
  }
  fold(join(root, path), join(root, path.split(/[\\/]/)[0]));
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
