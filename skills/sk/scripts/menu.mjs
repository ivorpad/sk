// "menu" in the manifest: every library skill in an agent's own picker, at no
// cost in the model's context until one is called.
//
//   "menu": true                  every agent below that the manifest's "agents" allows
//   "menu": ["codex", "cursor"]   only these
//
// Claude Code and OpenCode list an MCP server's prompts in their / menu, so
// the lib server (`sk mcp`) is their menu and nothing is written for them.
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
// the next sync, which the agents' SessionStart hooks run. .sk-menu.json in
// each folder lists what sync wrote there, and sync touches nothing else.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { agentHomes } from "./paths.mjs";

const MARK = ".sk-menu.json";
const HERE = dirname(fileURLToPath(import.meta.url));
// Codex stops listing a skills root after this many folders, two per entry here.
const CODEX_FOLDERS = 2000;
// The skills root an entry of Codex's plugin sits in.
const shard = (name) => (/^[a-z0-9]/i.test(name) ? name[0].toLowerCase() : "_");
// Where sync puts Codex's entry for a library skill, for the hook to look.
export const codexEntry = (codexHome, id) => join(codexHome, "plugins", "cache", "sk", "lib", "local", "skills", shard(folder(id)), folder(id), "SKILL.md");
const version = () => {
  try {
    return JSON.parse(readFileSync(join(HERE, "..", "..", "..", "package.json"), "utf8")).version;
  } catch {
    return "unknown";
  }
};

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The agents sync writes a menu for, and where.
const TARGETS = {
  codex: (homes) => ({
    root: join(homes.codex, "plugins", "cache", "sk", "lib", "local"),
    place: (name) => join("skills", shard(name), name),
    extra: (names) => ({
      ".codex-plugin/plugin.json": `${JSON.stringify({ name: "lib", version: version(), description: "The sk skill library: one entry per skill, loaded when called by name.", skills: [...new Set(names.map(shard))].sort().map((c) => `./skills/${c}`) }, null, 2)}\n`,
    }),
    entry: (s) => ({ "SKILL.md": entry(s, { name: s.id }), "agents/openai.yaml": "policy:\n  allow_implicit_invocation: false\n" }),
    config: { file: join(homes.codex, "config.toml"), table: '[plugins."lib@sk"]', block: '\n# The sk skill library in the $ picker, written by `sk sync` ("menu" in sk\'s manifest).\n[plugins."lib@sk"]\nenabled = true\n' },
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
    entry: (s) => ({ "SKILL.md": entry(s, { name: folder(s.id), "disable-model-invocation": "true" }) }),
  }),
};

// The agents that take the library from the lib MCP server instead.
const SERVED = ["claude", "opencode"];

export const menuAgents = () => Object.keys(TARGETS);

// What "menu" asks for, checked before anything is written.
export function wanted(manifest) {
  const menu = manifest.menu;
  if (menu === undefined || menu === false) return { agents: [], problems: [] };
  const allowed = manifest.agents ?? [...menuAgents(), ...SERVED];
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
export const folder = (id) => id.replace(/[^A-Za-z0-9._-]/g, "-");

// The skill's SKILL.md as a menu entry: a frontmatter sync writes itself, one
// line saying where the skill's folder is, then the skill's text unchanged.
// The frontmatter is only what a picker needs (name, description) and what
// `set` adds, each value quoted. A skill's own frontmatter is not copied: one
// an agent cannot parse (an unquoted "word: word" in a description) would lose
// the line that keeps the entry away from the model.
export function entry(s, set) {
  const text = readFileSync(join(s.dir, "SKILL.md"), "utf8");
  const found = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  const body = found ? text.slice(found[0].length) : text;
  const { name, ...rest } = set;
  const lines = [`name: ${JSON.stringify(name)}`, `description: ${JSON.stringify(s.description || `Library skill ${s.id}`)}`, ...Object.entries(rest).map(([key, value]) => `${key}: ${value}`)];
  const dir = real(s.dir);
  const note = `This is "${s.id}" from the sk skill library, loaded because the user called it. Its other files are in ${dir}: read relative paths from that folder.`;
  return `---\n${lines.join("\n")}\n---\n\n${note}\n\n${body.replace(/^\s*\n/, "")}`;
}

function readMark(root) {
  try {
    const mark = JSON.parse(readFileSync(join(root, MARK), "utf8"));
    return mark !== null && typeof mark === "object" && Array.isArray(mark.entries) ? mark : undefined;
  } catch {
    return undefined;
  }
}

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

function put(file, text, dry) {
  if (read(file) === text) return false;
  if (!dry) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return true;
}

// One agent's menu brought in line with the catalog. Returns what it did, as lines.
function build(agent, target, skills, { dry, unattended }) {
  const said = [];
  const verb = dry ? "would" : "did";
  const { root } = target;
  const mark = readMark(root);
  if (!mark && existsSync(root) && readdirSync(root).length > 0) return [`${root} holds files sync did not put there, so ${agent} gets no library menu; move it away`];

  const names = new Map();
  for (const s of skills) {
    const name = folder(s.id);
    if (names.has(name)) said.push(`${s.id} and ${names.get(name).id} would share the menu entry ${name}; ${s.id} is left out of ${agent}'s menu`);
    else names.set(name, s);
  }
  const over = target.limit?.([...names.keys()]);
  if (over) said.push(over);

  let written = 0;
  for (const [file, text] of Object.entries(target.extra([...names.keys()]))) if (put(join(root, file), text, dry)) written++;
  for (const [name, s] of names) {
    let changed = false;
    for (const [file, text] of Object.entries(target.entry(s))) changed = put(join(root, target.place(name), file), text, dry) || changed;
    if (changed) written++;
  }
  // Only what an earlier sync wrote here is ever removed: each entry is the folder it wrote, from the menu's root.
  const entries = [...names.keys()].map((name) => target.place(name).split(sep).join("/")).sort();
  const gone = (mark?.entries ?? []).filter((path) => !entries.includes(path) && !path.split("/").includes(".."));
  if (!dry) {
    for (const path of gone) {
      rmSync(join(root, path), { recursive: true, force: true });
      // A folder of entries that is empty now goes too.
      try {
        if (dirname(path) !== ".") rmdirSync(join(root, dirname(path)));
      } catch {}
    }
  }
  if (!dry && (written > 0 || gone.length > 0 || !mark || mark.entries.join("\n") !== entries.join("\n"))) put(join(root, MARK), `${JSON.stringify({ by: `sk ${version()}`, agent, entries })}\n`, dry);
  if (written > 0 || gone.length > 0) said.push(`${verb} bring ${agent}'s library menu up to date: ${written} written, ${gone.length} removed, ${names.size} skills in ${root}`);

  // The one line of the agent's config that turns the menu on.
  if (target.config) {
    const { file, table, block } = target.config;
    const text = read(file) ?? "";
    const at = text.indexOf(table);
    if (at === -1) {
      if (unattended) said.push(`${agent} lists the library once ${file} has ${table} with enabled = true; run sk sync by hand to add it`);
      else {
        if (!dry) {
          mkdirSync(dirname(file), { recursive: true });
          if (text) writeFileSync(`${file}.bak-sk-menu`, text);
          writeFileSync(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${block}`);
        }
        said.push(`${verb} add ${table} to ${file}${text ? ` (the file as it was: ${file}.bak-sk-menu)` : ""}`);
      }
    } else if (/^enabled\s*=\s*false/m.test(text.slice(at + table.length).split(/^\[/m)[0])) said.push(`${table} is switched off in ${file}, so ${agent} does not list the library`);
  }
  return said;
}

// A menu sync wrote earlier for an agent "menu" no longer names.
function clear(agent, target, { dry }) {
  if (!readMark(target.root)) return [];
  if (!dry) {
    rmSync(target.root, { recursive: true, force: true });
    if (target.config) {
      const { file, block } = target.config;
      const text = read(file);
      if (text?.includes(block)) writeFileSync(file, text.replace(block, ""));
    }
  }
  return [`${dry ? "would" : "did"} remove ${agent}'s library menu at ${target.root} ("menu" no longer asks for it)`];
}

// Called by sync once the sources are in place. `skills` is the catalog.
export function menus(manifest, skills, { dry, unattended }) {
  const { agents } = wanted(manifest);
  const homes = agentHomes();
  return menuAgents().flatMap((agent) => {
    const target = TARGETS[agent](homes);
    return agents.includes(agent) ? build(agent, target, skills, { dry, unattended }) : clear(agent, target, { dry });
  });
}
