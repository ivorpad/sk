// Library skills as Claude Code and OpenCode commands. Both folders are the
// user's own as well, so each file sync writes carries a checksum of itself:
// sync rewrites or removes only a file that still matches it, and an edited
// or hand-made command keeps its name.
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fold, folder, menuLabel, quote, read, real, rewrite, type MenuOptions, type MenuSkill } from "./menu-files.ts";

// Claude treats a commands directory containing SKILL.md as a single command.
// Keep that filename and the native commands from the tested Claude release free.
const claudeReserved = new Set(
  ("skill help exit quit __remote-workflow agents auto-mode-setup autocompact batch claude-api clear code-review color compact config context dataviz debug deep-research design design-consent design-revoke design-sync doctor effort fast fewer-permission-prompts focus goal heapdump init insights list-agents loop mcp model output-style plugin-authoring recap reload-plugins reload-skills rename run run-skill-generator security-review simplify team-onboarding update-config usage verify workflow-authoring workflow-launch-exec").split(" "),
);
export function claudeCommandName(id: string) {
  const short = folder(id);
  return claudeReserved.has(short.toLowerCase()) ? "sk-" + short : short;
}
const commandHash = (text: string) => createHash("sha256").update(text).digest("hex");
const marker = /^---\nsk-menu-sha256: ([a-f0-9]{64})\n/;
function ownedCommand(text: string | undefined) {
  const mark = marker.exec(text ?? "");
  return !!text && !!mark && commandHash("---\n" + text.slice(mark[0].length)) === mark[1];
}
const signed = (body: string) => body.replace(/^---\n/, "---\nsk-menu-sha256: " + commandHash(body) + "\n");
const isDir = (path: string) => !!lstatSync(path, { throwIfNoEntry: false })?.isDirectory();
const isFile = (path: string) => !!lstatSync(path, { throwIfNoEntry: false })?.isFile();

// A directory-level command hides Markdown commands nested beneath it in Claude.
export function hasClaudeSubcommands(dir: string) {
  if (!isDir(dir)) return false;
  try {
    return readdirSync(dir, { withFileTypes: true }).some(entry =>
      entry.name !== "SKILL.md" && (entry.isDirectory() || /\.md$/i.test(entry.name)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

// A command file sync writes, created only where nothing is, or replacing its own.
function place(file: string, text: string, mine: boolean) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (mine) return rewrite(file, text);
  try {
    writeFileSync(file, text, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST" || read(file) !== text) throw error;
  }
}

// What a folder of commands holds: sync's own files, and the names someone
// else's files already take (lower case, as most disks compare them).
function scan(root: string, depth: number) {
  const owned = new Map<string, string>(), occupied = new Set<string>(), whole = new Set<string>(), names = new Map<string, string>();
  const walk = (dir: string, prefix: string, level: number) => {
    // The commands folder itself may be a link (a second profile sharing the first one's).
    if (!(level === 1 ? statSync(dir, { throwIfNoEntry: false })?.isDirectory() : isDir(dir))) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      const flat = !item.isDirectory() && /\.md$/i.test(item.name);
      const key = prefix + (flat ? item.name.slice(0, -3) : item.name).toLowerCase();
      const file = flat ? path : join(path, "SKILL.md");
      const text = (flat ? item.isFile() : item.isDirectory() && isFile(file)) ? read(file) : undefined;
      // A link to a folder is the user's: nothing is written through it.
      if (item.isSymbolicLink() && statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
        occupied.add(key);
        whole.add(key);
        continue;
      }
      if (item.isDirectory()) names.set(key, item.name);
      if (text && ownedCommand(text)) owned.set(file, text);
      else if (!item.isDirectory() || lstatSync(file, { throwIfNoEntry: false })) {
        occupied.add(key);
        if (item.isDirectory()) whole.add(key);
      }
      if (item.isDirectory() && level < depth) walk(path, key + "/", level + 1);
    }
  };
  walk(root, "", 1);
  return { owned, occupied, whole, names };
}

// Each file sync wrote before and no longer wants goes, with the folders it
// leaves empty, up to the commands folder itself.
function prune(owned: Map<string, string>, keep: Set<string>, roots: string[], dry: boolean) {
  let removed = 0;
  for (const [file, before] of owned) {
    if (keep.has(file) || !isFile(file) || read(file) !== before) continue;
    if (!dry) {
      rmSync(file, { force: true });
      const root = roots.find((r) => file.startsWith(r + sep));
      const parts = root ? relative(root, file).split(sep) : [];
      if (root && parts.length > 1) fold(dirname(file), join(root, parts[0]));
    }
    removed++;
  }
  return removed;
}

// Claude Code lists the library from sk's MCP server, one prompt per skill
// (/sk:security:vault), not from files: Cursor imports every file under
// <home>/commands, nested, linked or hidden, as a command of its own. The
// command files earlier versions wrote are taken out here, in Claude's skills
// folder too; a file whose checksum no longer matches was edited and stays.
export function claudeCommands(home: string, { dry }: Pick<MenuOptions, "dry">, served = true) {
  const root = join(home, "commands");
  const skillsRoot = join(home, "skills");
  const owned = new Map([...scan(root, 2).owned, ...scan(skillsRoot, 1).owned]);
  const removed = prune(owned, new Set(), [root, skillsRoot], dry);
  return removed ? [`${dry ? "would" : "did"} remove ${removed} Claude command files earlier versions of sync wrote${served ? "; Claude lists the library from sk's MCP server" : ""}`] : [];
}

// The library id behind a Claude command name (security:vault, or plantuml), when sync wrote that command.
export function claudeCommandId(home: string, name: string): string | undefined {
  const parts = name.split(":");
  if (parts.length > 2 || !parts.every((p) => /^[a-z0-9_-][a-z0-9._-]*$/i.test(p))) return;
  const dir = join(home, "commands", ...parts);
  const files = isDir(dir) ? [join(dir, "SKILL.md"), dir + ".md"] : [dir + ".md"];
  if (parts.length === 1 && isDir(join(home, "skills", name))) files.push(join(home, "skills", name, "SKILL.md"));
  for (const file of files) {
    if (!isFile(file)) continue;
    const text = read(file);
    if (text && ownedCommand(text)) {
      const id = /^sk-library-id: (".*")$/m.exec(text)?.[1];
      if (id) return JSON.parse(id);
    }
  }
}

// OpenCode runs !`...` and fills $1 and $ARGUMENTS and @file in a command's
// text, and Pi fills $1, $@, $ARGUMENTS and ${...} in a prompt template's. A
// skill holds those as plain text, so the command only points at the skill's
// SKILL.md, from a folder whose path holds none of them.
const unsafe = /[`$!@]/;
function pointerText(s: MenuSkill, label: string) {
  const dir = real(s.dir);
  return signed(
    `---\ndescription: ${quote(s.description || `Library skill ${s.id}`)}\nsk-library-id: ${quote(s.id)}\n---\n` +
      `The user called the skill "${label}" from the sk library. Read ${join(dir, "SKILL.md")} now and follow it as your instructions for this request. Its other files are in ${dir}: read relative paths from that folder.\n\n` +
      `The user's request, if any: $ARGUMENTS\n`,
  );
}
const openCodeText = pointerText;

// Pi's own commands take a typed /name before a prompt template does, and
// /skill:<name> is Pi's skill command (checked in Pi 1.7.0).
const piReserved = new Set("settings model tree thinking scoped-models export import share bug copy name session changelog hotkeys fork clone trust login logout new compact resume reload quit".split(" "));
const piUnsafe = /\$/;

type PointerMenu = { agent: string; kind: string; root: string; unsafe: RegExp; reserved?: (key: string) => boolean };

// One pointer file per library skill, <root>/<group>:<name>.md, listed as
// /<group>:<name>. A file name takes no ":" on Windows, so there it is <group>-<name>.
function pointerMenu(menu: PointerMenu, skills: MenuSkill[], enabled: boolean, { dry, unattended }: MenuOptions) {
  if ((!enabled && unattended) || (enabled && !skills.length)) return [];
  const { agent, kind, root } = menu;
  const { owned, occupied } = scan(root, 0);
  const used = new Set<string>(), keep = new Set<string>();
  const notes = [];
  let written = 0;
  for (const s of enabled ? skills : []) {
    const label = process.platform === "win32" ? folder(menuLabel(s)) : menuLabel(s);
    const key = label.toLowerCase();
    if (label.startsWith(".")) continue;
    if (menu.unsafe.test(real(s.dir))) {
      notes.push(`${agent} would read part of ${real(s.dir)} as ${kind} syntax, so ${s.id} has no ${agent} ${kind}`);
      continue;
    }
    if (menu.reserved?.(key)) {
      notes.push(`${agent}'s own /${label} would run instead, so ${s.id} has no ${agent} ${kind}`);
      continue;
    }
    if (used.has(key) || occupied.has(key)) {
      notes.push(`${used.has(key) ? `${agent} ${kind} /${label} already represents another library skill` : `Kept existing ${agent} ${kind} /${label}`}; ${s.id} has no ${agent} ${kind}`);
      continue;
    }
    used.add(key);
    const file = join(root, label + ".md");
    keep.add(file);
    const text = pointerText(s, label);
    if (owned.get(file) === text) continue;
    written++;
    if (!dry) place(file, text, owned.has(file));
  }
  const removed = prune(owned, keep, [root], dry);
  if (written || removed) notes.push(`${dry ? "would" : "did"} update ${agent} library ${kind}s: ${written} written, ${removed} removed`);
  return notes;
}

// OpenCode: <home>/commands/<group>:<name>.md, listed as /<group>:<name>.
export function openCodeCommands(home: string, skills: MenuSkill[], enabled: boolean, options: MenuOptions) {
  return pointerMenu({ agent: "OpenCode", kind: "command", root: join(home, "commands"), unsafe }, skills, enabled, options);
}

// Pi: <home>/prompts/<group>:<name>.md, a prompt template listed as
// /<group>:<name>. Pi loads only the folder's direct .md children.
export function piPrompts(home: string, skills: MenuSkill[], enabled: boolean, options: MenuOptions) {
  return pointerMenu({ agent: "Pi", kind: "prompt template", root: join(home, "prompts"), unsafe: piUnsafe, reserved: (key) => piReserved.has(key) || key.startsWith("skill:") }, skills, enabled, options);
}

// The library id behind an OpenCode command name, when sync wrote that command.
export function openCodeCommandId(home: string, name: string): string | undefined {
  return pointerId(join(home, "commands"), name);
}

// The library id behind a Pi prompt template, when sync wrote that template.
export function piPromptId(home: string, name: string): string | undefined {
  return pointerId(join(home, "prompts"), name);
}

function pointerId(root: string, name: string): string | undefined {
  if (!/^[a-z0-9_-][a-z0-9._:-]*$/i.test(name)) return;
  const text = read(join(root, name + ".md"));
  const id = text && ownedCommand(text) ? /^sk-library-id: (".*")$/m.exec(text)?.[1] : undefined;
  return id ? JSON.parse(id) : undefined;
}

export function pruneOpenCodeTask(home: string, skill: MenuSkill) {
  const root = join(home, "commands");
  const label = process.platform === "win32" ? folder(menuLabel(skill)) : menuLabel(skill);
  const file = join(root, label + ".md");
  const text = read(file);
  if (!isFile(file) || !ownedCommand(text) || text !== openCodeText(skill, label)) return;
  rmSync(file);
}

export function prunePiTask(home: string, skill: MenuSkill) {
  const label = process.platform === "win32" ? folder(menuLabel(skill)) : menuLabel(skill);
  const file = join(home, "prompts", label + ".md");
  const text = read(file);
  if (!isFile(file) || !ownedCommand(text) || text !== pointerText(skill, label)) return;
  rmSync(file);
}
