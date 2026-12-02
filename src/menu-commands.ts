// Library skills as Claude Code and OpenCode commands. Both folders are the
// user's own as well, so each file sync writes carries a checksum of itself:
// sync rewrites or removes only a file that still matches it, and an edited
// or hand-made command keeps its name.
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { entry, fold, folder, menuLabel, menuName, quote, read, real, rewrite, type MenuOptions, type MenuSkill } from "./menu-files.ts";

type Named = Parameters<typeof menuName>[0];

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

// What Claude's / menu shows for a library skill, as sync writes it. A group
// may share its name with a Claude plugin (pstack): Claude lists both, and a
// bundle's own plugin is where such a group usually comes from.
export function claudeLabel(s: Named) {
  const { group, name } = menuName(s);
  return group ? `${group}:${name}` : claudeCommandName(name);
}

// Claude Code: <home>/commands/<group>/<name>/SKILL.md, which its / menu lists
// as /<group>:<name>. A loose skill is <home>/commands/<name>/SKILL.md. Cursor
// imports flat Claude commands, not this directory form, so it shows none.
export function claudeCommands(home: string, skills: MenuSkill[], enabled: boolean, { dry, unattended }: MenuOptions) {
  if ((!enabled && unattended) || (enabled && !skills.length)) return [];
  const root = join(home, "commands");
  const skillsRoot = join(home, "skills");
  const commands = scan(root, 2), personal = scan(skillsRoot, 1);
  const owned = new Map([...commands.owned, ...personal.owned]);
  const groups = new Set(skills.map((s) => menuName(s).group.toLowerCase()).filter(Boolean));
  const used = new Set<string>(), keep = new Set<string>();
  const notes = [];
  let written = 0;
  for (const s of enabled ? skills : []) {
    const { group, name: short } = menuName(s);
    const name = group ? short : claudeCommandName(short);
    if (!name || name.startsWith(".") || group.startsWith(".")) continue;
    const label = group ? `${group}:${name}` : name;
    const key = (group ? `${group}/${name}` : name).toLowerCase();
    if (used.has(key)) {
      notes.push(`Claude command /${label} already represents another library skill; load ${s.id} with /sk use ${s.id}`);
      continue;
    }
    if (group && commands.whole.has(group.toLowerCase())) {
      const linked = !isDir(join(root, commands.names.get(group.toLowerCase()) ?? group));
      notes.push(linked
        ? `${join(root, group)} is a link of yours, so sync writes nothing through it; load ${s.id} with /sk use ${s.id}`
        : `${join(root, group, "SKILL.md")} is a command of yours, and Claude lists nothing inside its folder; load ${s.id} with /sk use ${s.id}`);
      continue;
    }
    // This very skill installed in Claude's skills folder (the manifest's "skills"): Claude lists it there.
    const installed = join(skillsRoot, personal.names.get(short.toLowerCase()) ?? short);
    if (group && personal.occupied.has(short.toLowerCase()) && real(installed) === real(s.dir)) {
      notes.push(`Claude already has the skill /${short} in ${skillsRoot}, so it gets no /${label}`);
      continue;
    }
    // Subcommands of the user's in the folder this command would take: a SKILL.md there hides them.
    // The folder as it is on disk, whatever its case, for the check and the write alike.
    const groupDir = group ? join(root, commands.names.get(group.toLowerCase()) ?? group) : "";
    const entryDir = group ? join(groupDir, commands.names.get(key)?.split("/").pop() ?? name) : "";
    if (commands.occupied.has(key) || (!group && personal.occupied.has(key)) || (group && hasClaudeSubcommands(entryDir))) {
      notes.push(`Kept existing Claude command /${label}; load ${s.id} with /sk use ${s.id}`);
      continue;
    }
    used.add(key);
    // A SKILL.md beside a folder's subcommands, ours or the user's, would hide
    // them in Claude: such a loose skill goes in Claude's skills folder instead.
    const nests = !group && (groups.has(key) || hasClaudeSubcommands(join(root, commands.names.get(key) ?? name)));
    const file = group
      ? join(entryDir, "SKILL.md")
      : join(nests ? skillsRoot : root, (nests ? personal : commands).names.get(key) ?? name, "SKILL.md");
    keep.add(file);
    const text = signed(entry(s, { name, "disable-model-invocation": "true", "sk-library-id": quote(s.id) }));
    if (owned.get(file) === text) continue;
    written++;
    if (!dry) place(file, text, owned.has(file));
  }
  const removed = prune(owned, keep, [root, skillsRoot], dry);
  if (written || removed) notes.push((dry ? "would" : "did") + " update Claude library commands: " + written + " written, " + removed + " removed");
  return notes;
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
// text. A skill holds those as plain text, so the command only points at the
// skill's SKILL.md, from a folder whose path holds none of them.
const unsafe = /[`$!@]/;
function openCodeText(s: MenuSkill, label: string) {
  const dir = real(s.dir);
  return signed(
    `---\ndescription: ${quote(s.description || `Library skill ${s.id}`)}\nsk-library-id: ${quote(s.id)}\n---\n` +
      `The user called the skill "${label}" from the sk library. Read ${join(dir, "SKILL.md")} now and follow it as your instructions for this request. Its other files are in ${dir}: read relative paths from that folder.\n\n` +
      `The user's request, if any: $ARGUMENTS\n`,
  );
}

// OpenCode: <home>/commands/<group>:<name>.md, listed as /<group>:<name>.
// A file name takes no ":" on Windows, so there it is <group>-<name>.
export function openCodeCommands(home: string, skills: MenuSkill[], enabled: boolean, { dry, unattended }: MenuOptions) {
  if ((!enabled && unattended) || (enabled && !skills.length)) return [];
  const root = join(home, "commands");
  const { owned, occupied } = scan(root, 0);
  const used = new Set<string>(), keep = new Set<string>();
  const notes = [];
  let written = 0;
  for (const s of enabled ? skills : []) {
    const label = process.platform === "win32" ? folder(menuLabel(s)) : menuLabel(s);
    const key = label.toLowerCase();
    if (label.startsWith(".")) continue;
    if (unsafe.test(real(s.dir))) {
      notes.push(`OpenCode would read part of ${real(s.dir)} as command syntax, so ${s.id} has no OpenCode command`);
      continue;
    }
    if (used.has(key) || occupied.has(key)) {
      notes.push(`${used.has(key) ? "OpenCode command /" + label + " already represents another library skill" : "Kept existing OpenCode command /" + label}; ${s.id} has no OpenCode command`);
      continue;
    }
    used.add(key);
    const file = join(root, label + ".md");
    keep.add(file);
    const text = openCodeText(s, label);
    if (owned.get(file) === text) continue;
    written++;
    if (!dry) place(file, text, owned.has(file));
  }
  const removed = prune(owned, keep, [root], dry);
  if (written || removed) notes.push((dry ? "would" : "did") + " update OpenCode library commands: " + written + " written, " + removed + " removed");
  return notes;
}

// The library id behind an OpenCode command name, when sync wrote that command.
export function openCodeCommandId(home: string, name: string): string | undefined {
  if (!/^[a-z0-9_-][a-z0-9._:-]*$/i.test(name)) return;
  const text = read(join(home, "commands", name + ".md"));
  const id = text && ownedCommand(text) ? /^sk-library-id: (".*")$/m.exec(text)?.[1] : undefined;
  return id ? JSON.parse(id) : undefined;
}
