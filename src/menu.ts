// "menu" in the manifest: every library skill in an agent's own picker, at no
// cost in the model's context until one is called.
//
//   "menu": true                  every agent below that the manifest's "agents" allows
//   "menu": ["codex", "cursor"]   only these
//
// Claude Code and OpenCode list an MCP server's prompts in their / menu, so
// Claude also reads user-level command files for short, explicit-only names.
// Codex and Cursor list only what they find on disk, so sync writes one small
// entry per skill where that agent alone looks, marked so the agent never
// offers it to the model:
//
// - Codex: a plugin named lib in <codex home>/plugins/cache/sk/lib/local, and
//   `[plugins."lib@sk"]` in config.toml. The $ picker lists lib:<name>. Each
//   entry carries agents/openai.yaml with allow_implicit_invocation: false.
//   Cursor reads ~/.codex/skills and ~/.agents/skills, and reads neither this.
//   The manifest is .codex-plugin/plugin.json on purpose: Codex cuts a skill
//   of the other kind of plugin (a plugin.json at the root) at 8,000 bytes.
//   Codex lists at most 2,000 folders from one skills root, so the entries
//   are spread over one root per first character (skills/w/wrangler).
// - Cursor: <cursor home>/skills/sk-library/<name>, each with
//   disable-model-invocation: true. The / menu lists <name>.
//
// An entry is the skill's text under a frontmatter sync writes, with one line
// added that names the folder its other files are in. It is a copy, so a changed skill reaches the menu on
// the next sync, which Claude Code's and Codex's SessionStart hooks run.
// .sk-menu.json in each folder lists the entries sync wrote there. It removes
// only the files it writes in them, and a folder only once it is empty.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { version } from "./distribution.ts";
import { agentHomes, agentTargets, selectedAgentNames, type AgentSelection } from "./paths.ts";

import type { LibrarySkill } from "./library.ts";

type MenuSkill = LibrarySkill & { id: string };
type MenuOptions = { dry: boolean; unattended: boolean; sourceRoot?: string; targets?: AgentSelection };
type MenuManifest = { menu?: unknown; agents?: AgentSelection };
type FileMenu = {
  root: string;
  top: string;
  place: (name: string) => string;
  extra: (names: string[], sourceRoot?: string) => Record<string, string>;
  entry: (skill: MenuSkill) => Record<string, string>;
  files: string[];
  own: string[];
  config?: { file: string; table: string; block: string; named: RegExp; header: RegExp; written: RegExp };
  limit?: (names: string[]) => string | undefined;
};
type MenuMark = { entries: string[] };

const MARK = ".sk-menu.json";
// Codex stops listing a skills root after this many folders, two per entry here.
const CODEX_FOLDERS = 2000;
// The skills root an entry of Codex's plugin sits in.
const shard = (name: string) => (/^[a-z0-9]/i.test(name) ? name[0].toLowerCase() : "_");
// Where sync puts Codex's entry for a library skill, for the hook to look.
export const codexEntry = (codexHome: string, id: string) => join(codexHome, "plugins", "cache", "sk", "lib", "local", "skills", shard(folder(id)), folder(id), "SKILL.md");

const real = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The agents sync writes a menu for, and where.
const TARGETS: Record<string, (homes: ReturnType<typeof agentHomes>) => FileMenu> = {
  codex: (homes) => ({
    root: join(homes.codex, "plugins", "cache", "sk", "lib", "local"),
    place: (name) => join("skills", shard(name), name),
    extra: (names, sourceRoot) => {
      const commit = sourceRoot ? spawnSync("git", ["-C", sourceRoot, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", timeout: 3000 }) : undefined;
      const manifest = {
        name: "lib",
        version: commit?.status === 0 ? commit.stdout.trim() : "unversioned",
        description: "The sk skill library: one entry per skill, loaded when called by name.",
        skills: [...new Set(names.map(shard))].sort().map((c) => `./skills/${c}`),
      };
      return { ".codex-plugin/plugin.json": JSON.stringify(manifest, null, 2) + "\n" };
    },
    entry: (s) => ({ "SKILL.md": entry(s, { name: s.id }), "agents/openai.yaml": "policy:\n  allow_implicit_invocation: false\n" }),
    files: ["SKILL.md", "agents/openai.yaml"],
    own: [".codex-plugin/plugin.json"],
    // The folders sync made above the plugin's own, removed with it when empty: plugins/cache/sk.
    top: join(homes.codex, "plugins", "cache", "sk"),
    config: {
      file: join(homes.codex, "config.toml"),
      table: '[plugins."lib@sk"]',
      block: '\n# The sk skill library in the $ picker, written by `sk sync` ("menu" in sk\'s manifest).\n[plugins."lib@sk"]\nenabled = true\n',
      // The plugin named anywhere in the file, a comment included. TOML has many spellings for one
      // table (quoted, dotted, inline), a # may sit inside a string, and a second definition is a
      // file Codex cannot read. A file that only mentions it gets no table and a line saying so.
      named: /lib@sk/,
      header: /^[ \t]*\[[ \t]*plugins[ \t]*\.[ \t]*(["'])lib@sk\1[ \t]*\][ \t]*$/m,
      // The table as sync wrote it and nothing added to it, with or without the comment above it.
      written: /(?:\n# The sk skill library in the \$ picker[^\n]*)?\n\[plugins\."lib@sk"\]\nenabled = true\n(?=\n*(?:\[|$))/,
    },
    limit: (names) => {
      const count = new Map();
      for (const n of names) count.set(shard(n), (count.get(shard(n)) ?? 0) + 1);
      const over = [...count].filter(([, n]) => n * 2 + 1 > CODEX_FOLDERS).map(([c]) => c);
      return over.length > 0 ? `Codex lists at most ${CODEX_FOLDERS} folders from one skills root, and the skills that start with ${over.join(", ")} need more: some will be missing from its $ picker` : undefined;
    },
  }),
  cursor: (homes) => ({
    root: join(homes.cursor, "skills", "sk-library"),
    place: (name) => name,
    extra: () => ({}),
    files: ["SKILL.md"],
    own: [],
    top: join(homes.cursor, "skills", "sk-library"),
    entry: (s) => ({ "SKILL.md": entry(s, { name: folder(s.id), "disable-model-invocation": "true" }) }),
  }),
};

// The agents that take the library from the lib MCP server instead.
const SERVED = ["opencode"];

export const menuAgents = () => [...Object.keys(TARGETS), "claude"];

// What "menu" asks for, checked before anything is written.
export function wanted(manifest: MenuManifest) {
  const menu = manifest.menu;
  if (menu === undefined || menu === false) return { agents: [], problems: [] };
  const allowed: readonly string[] = manifest.agents ? selectedAgentNames(manifest.agents) : [...menuAgents(), ...SERVED];
  if (menu === true) return { agents: menuAgents().filter((a) => allowed.includes(a)), problems: [] };
  if (!Array.isArray(menu) || menu.some((a) => typeof a !== "string")) return { agents: [], problems: ['"menu" is true, false, or a list of agents such as ["codex", "cursor"]'] };
  const problems = [];
  for (const a of menu) {
    if (SERVED.includes(a)) problems.push(`"menu" names ${a}, which lists the library from the lib MCP server (sk mcp), not from files; leave it out`);
    else if (!menuAgents().includes(a)) problems.push(`"menu" names ${a}; sync writes a menu for ${menuAgents().join(" and ")}`);
  }
  return { agents: menu.filter((a) => menuAgents().includes(a)), problems };
}

// A menu entry's folder name: the skill's id, with what a file name cannot hold swapped out.
export const folder = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, "-");

// Half of a surrogate pair on its own is no character: a YAML reader refuses its escape.
const wellFormed = (value: string) => String(value).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");

// A value as a quoted YAML string. JSON's quoting is YAML's, except for a few
// characters JSON leaves raw and a YAML reader may refuse.
const quote = (value: string) => JSON.stringify(wellFormed(value)).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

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
  const note = `This is "${s.id}" from the sk skill library, loaded because the user called it. Its other files are in ${dir}: read relative paths from that folder.`;
  return `---\n${lines.join("\n")}\n---\n\n${note}\n\n${body.replace(/^\s*\n/, "")}`;
}

// An entry the mark may name: a path of plain folder names below the menu's
// root. Anything else in a damaged or edited mark is ignored, never removed.
const plain = (path: unknown) => typeof path === "string" && path.length > 0 && path.split(/[\\/]/).every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== "." && part !== "..");

function readMark(root: string): MenuMark | undefined {
  try {
    const mark = JSON.parse(readFileSync(join(root, MARK), "utf8"));
    return mark !== null && typeof mark === "object" && Array.isArray(mark.entries) ? { ...mark, entries: mark.entries.filter(plain) } : undefined;
  } catch {
    return undefined;
  }
}

const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

function put(file: string, text: string, dry: boolean) {
  if (read(file) === text) return false;
  if (!dry) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return true;
}

// A folder that is empty goes, and then its parents up to `stop`, each only if empty.
function fold(dir: string, stop: string) {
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

// One entry taken out: the files sync writes in it and nothing else. A file
// someone put beside them stays, and so does its folder.
function drop(root: string, path: string, files: string[]) {
  for (const file of files) {
    rmSync(join(root, path, file), { force: true });
    fold(dirname(join(root, path, file)), join(root, path));
  }
  fold(join(root, path), join(root, path.split(/[\\/]/)[0]));
}

// The agent's config file with one change, written beside it and swapped in
// with the mode it had, so a secret in it is never left readable by others.
function rewrite(link: string, text: string) {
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

// One agent's menu brought in line with the catalog. Returns what it did, as lines.
function build(agent: string, target: FileMenu, skills: MenuSkill[], { dry, unattended, sourceRoot }: MenuOptions) {
  const said = [];
  const verb = dry ? "would" : "did";
  const { root } = target;
  const mark = readMark(root);
  if (!mark && existsSync(root) && readdirSync(root).length > 0) return [`${root} holds files sync did not put there, so ${agent} gets no library menu; move it away`];
  // A source that is unmounted or mid-checkout reads as no skills at all. That is not a reason to empty the menu.
  if (skills.length === 0 && mark && mark.entries.length > 0) return [`the library reads as empty, so ${agent}'s menu of ${mark.entries.length} entries is left as it is`];

  // One entry per name, whatever its case: most disks hold Foo and foo in one folder.
  const names = new Map<string, MenuSkill>();
  const taken = new Map<string, MenuSkill>();
  for (const s of skills) {
    const name = folder(s.id);
    const key = name.toLowerCase();
    if (taken.has(key)) said.push(`${s.id} and ${taken.get(key)!.id} would share the menu entry ${name}; ${s.id} is left out of ${agent}'s menu`);
    else {
      taken.set(key, s);
      names.set(name, s);
    }
  }
  const over = target.limit?.([...names.keys()]);
  if (over) said.push(over);

  let written = 0;
  const files = new Set();
  for (const [file, text] of Object.entries(target.extra([...names.keys()],sourceRoot))) if (put(join(root, file), text, dry)) written++;
  for (const [name, s] of names) {
    let changed = false;
    for (const [file, text] of Object.entries(target.entry(s))) {
      files.add(file);
      changed = put(join(root, target.place(name), file), text, dry) || changed;
    }
    if (changed) written++;
  }
  // Only what an earlier sync wrote here is ever removed: each entry is the folder it wrote, from the menu's root.
  const entries = [...names.keys()].map((name) => target.place(name).split(sep).join("/")).sort();
  const gone = (mark?.entries ?? []).filter((path) => !entries.includes(path));
  if (!dry) for (const path of gone) drop(root, path, target.files);
  if (!dry && (written > 0 || gone.length > 0 || !mark || mark.entries.join("\n") !== entries.join("\n"))) put(join(root, MARK), `${JSON.stringify({ by: `sk ${version}`, agent, entries })}\n`, dry);
  if (written > 0 || gone.length > 0) said.push(`${verb} bring ${agent}'s library menu up to date: ${written} written, ${gone.length} removed, ${names.size} skills in ${root}`);

  // The one table of the agent's config that turns the menu on. It is added
  // by a run someone is watching, and only when the file does not name the
  // plugin in any spelling: a second definition is a file the agent cannot read.
  if (target.config) {
    const { file, table, named, header, block } = target.config;
    const text = read(file) ?? "";
    if (!named.test(text)) {
      if (unattended) said.push(`${agent} lists the library once ${file} has ${table} with enabled = true; run sk sync by hand to add it`);
      else {
        const backup = `${file}.bak-sk-menu`;
        const kept = text && !existsSync(backup);
        if (!dry) {
          if (kept) {
            copyFileSync(file, backup);
            chmodSync(backup, 0o600);
          }
          rewrite(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${block}`);
        }
        said.push(`${verb} add ${table} to ${file}${kept ? ` (the file as it was: ${backup})` : ""}`);
      }
    } else {
      const at = header.exec(text);
      if (!at) said.push(`${file} names lib@sk in its own way, so sync adds nothing there; ${agent} lists the library when that entry has enabled = true`);
      else if (/^[ \t]*enabled[ \t]*=[ \t]*false/m.test(text.slice(at.index + at[0].length).split(/^[ \t]*\[/m)[0])) said.push(`${table} is switched off in ${file}, so ${agent} does not list the library`);
    }
  }
  return said;
}

// A menu sync wrote earlier for an agent "menu" no longer names: its entries,
// its own files and its config table go, and anything else found there stays.
// Only a run someone is watching does this.
function clear(agent: string, target: FileMenu, { dry, unattended }: MenuOptions) {
  const mark = readMark(target.root);
  if (!mark || unattended) return [];
  const said = [];
  const verb = dry ? "would" : "did";
  if (!dry) {
    for (const path of mark.entries) drop(target.root, path, target.files);
    for (const file of [...target.own, MARK]) {
      rmSync(join(target.root, file), { force: true });
      fold(dirname(join(target.root, file)), target.root);
    }
    fold(target.root, target.top);
  }
  said.push(`${verb} remove ${agent}'s library menu at ${target.root} ("menu" no longer asks for it)`);
  if (!dry && existsSync(target.root)) said.push(`${target.root} still holds files sync did not write; they are left there`);
  if (target.config) {
    const { file, table, header, written } = target.config;
    const text = read(file) ?? "";
    if (written.test(text)) {
      if (!dry) rewrite(file, text.replace(written, ""));
      said.push(`${verb} take ${table} out of ${file}`);
    } else if (header.test(text)) said.push(`${table} in ${file} is not as sync wrote it, so it is left there; remove it by hand`);
  }
  return said;
}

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
const claudeMarker = /^---\nsk-menu-sha256: ([a-f0-9]{64})\n/;
function ownedCommand(text: string | undefined) {
  const mark = claudeMarker.exec(text ?? "");
  return !!text && !!mark && commandHash("---\n" + text.slice(mark[0].length)) === mark[1];
}

// A directory-level command hides Markdown commands nested beneath it in Claude.
export function hasClaudeSubcommands(dir: string) {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
  try {
    return readdirSync(dir, { withFileTypes: true }).some(entry =>
      entry.name !== "SKILL.md" && (entry.isDirectory() || /\.md$/i.test(entry.name)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

// The commands folder is shared with the user. A checksum distinguishes an
// untouched generated file from an independently created or edited command.
function claudeCommands(home: string, skills: MenuSkill[], enabled: boolean, { dry, unattended }: MenuOptions) {
  if ((!enabled && unattended) || (enabled && !skills.length)) return [];
  const root = join(home, "commands");
  const skillsRoot = join(home, "skills");
  const owned = new Map<string, string>(), folders = new Map<string, string>();
  const occupied = new Set<string>(), namespaces = new Set<string>();
  for (const dir of [root, skillsRoot]) {
    if (!existsSync(dir)) continue;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      const flat = dir === root && !item.isDirectory() && /\.md$/i.test(item.name);
      const key = (flat ? item.name.slice(0, -3) : item.name).toLowerCase();
      const file = flat ? path : join(path, "SKILL.md");
      const regular = flat ? item.isFile() : item.isDirectory() && lstatSync(file, { throwIfNoEntry: false })?.isFile();
      const text = regular ? read(file) : undefined;
      if (item.isDirectory()) folders.set(join(dir, key), item.name);
      if (dir === root && item.isDirectory() && hasClaudeSubcommands(path)) namespaces.add(key);
      if (text && ownedCommand(text)) owned.set(file, text);
      else if (!item.isDirectory() || lstatSync(file, { throwIfNoEntry: false }) || dir === skillsRoot) occupied.add(key);
    }
  }
  const used = new Set<string>(), keep = new Set<string>();
  const notes = [];
  let written = 0, removed = 0;
  for (const s of enabled ? skills : []) {
    const name = claudeCommandName(s.id);
    if (!name || name.startsWith(".")) continue;
    const key = name.toLowerCase();
    if (used.has(key)) {
      notes.push("Claude command /" + name + " already represents another library skill; use the lib menu for " + s.id);
      continue;
    }
    if (occupied.has(key)) {
      notes.push("Kept existing Claude command /" + name + "; use the lib menu for " + s.id);
      continue;
    }
    used.add(key);
    // Cursor imports flat Claude commands separately from its skills. Claude
    // also accepts this directory form, which leaves Cursor one skill row.
    // Putting SKILL.md beside a personal subcommand hides that subcommand in Claude.
    const dir = namespaces.has(key) ? skillsRoot : root;
    const file = join(dir, folders.get(join(dir, key)) ?? name, "SKILL.md");
    keep.add(file);
    const body = entry(s, { name, "disable-model-invocation": "true", "sk-library-id": quote(s.id) });
    const text = body.replace(/^---\n/, "---\nsk-menu-sha256: " + commandHash(body) + "\n");
    if (owned.get(file) === text) continue;
    written++;
    if (dry) continue;
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    if (owned.has(file)) rewrite(file, text);
    else {
      try {
        writeFileSync(file, text, { flag: "wx", mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || read(file) !== text) throw error;
      }
    }
  }
  for (const [file, before] of owned) {
    if (keep.has(file) || !lstatSync(file, { throwIfNoEntry: false })?.isFile() || read(file) !== before) continue;
    if (!dry) {
      rmSync(file, { force: true });
      if (dirname(file) !== root) fold(dirname(file), dirname(file));
    }
    removed++;
  }
  if (written || removed) notes.push((dry ? "would" : "did") + " update Claude short commands: " + written + " written, " + removed + " removed");
  return notes;
}

export function claudeCommandId(home: string, name: string): string | undefined {
  if (!/^[a-z0-9_-][a-z0-9._-]*$/i.test(name)) return;
  const dir = join(home, "commands", name);
  const files = lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ? [join(dir, "SKILL.md"), dir + ".md"] : [dir + ".md"];
  const skill = join(home, "skills", name);
  if (lstatSync(skill, { throwIfNoEntry: false })?.isDirectory()) files.push(join(skill, "SKILL.md"));
  for (const file of files) {
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const text = read(file);
    if (text && ownedCommand(text)) {
      const id = /^sk-library-id: (".*")$/m.exec(text)?.[1];
      if (id) return JSON.parse(id);
    }
  }
}

// Called by sync once the sources are in place. `skills` is the catalog.
export function menus(manifest: MenuManifest, skills: MenuSkill[], { dry, unattended, sourceRoot, targets }: MenuOptions) {
  const { agents } = wanted(manifest);
  const selected = targets ?? (manifest.agents && !Array.isArray(manifest.agents) ? manifest.agents : undefined);
  return agentTargets(selected).filter(target => menuAgents().includes(target.agent)).flatMap((profile) => {
    const agent = profile.agent;
    const homes = agentHomes(profile);
    if (agent === "claude") return claudeCommands(homes.claude, skills, agents.includes(agent), { dry, unattended });
    const target = TARGETS[agent](homes);
    return agents.includes(agent) ? build(agent, target, skills, { dry, unattended, sourceRoot }) : clear(agent, target, { dry, unattended });
  });
}
