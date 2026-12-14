// "menu" in the manifest: every library skill in an agent's own picker, at no
// cost in the model's context until one is called.
//
//   "menu": true                  every agent below that the manifest's "agents" allows
//   "menu": ["codex", "cursor"]   only these
//
// Each writer renders the name the catalog assigned to the skill.
// - Claude Code: sk's MCP server, registered as sk, one prompt per skill
//   (/sk:<group>:<name>). No files: Cursor imports every file under
//   <claude home>/commands as a command of its own.
// - OpenCode: <opencode home>/skills/sk-library/<group>:<name>, picked with
//   @<group>:<name>, each with disable-model-invocation: true. OpenCode's
//   skill id is the folder's name. The command files earlier versions wrote
//   in <opencode home>/commands are taken out.
// - Codex: one plugin per group in <codex home>/plugins/cache/sk/<group>/local
//   and `[plugins."<group>@sk"]` in config.toml. The $ picker lists
//   <group>:<name>. Each entry carries agents/openai.yaml with
//   allow_implicit_invocation: false. Cursor reads ~/.codex/skills and
//   ~/.agents/skills, and reads neither this. The manifest is
//   .codex-plugin/plugin.json on purpose: Codex cuts a skill of the other kind
//   of plugin (a plugin.json at the root) at 8,000 bytes.
// - Cursor: <cursor home>/skills/sk-library/<group>-<name>, each with
//   disable-model-invocation: true. Cursor's names take no ":".
// - Copilot CLI: <copilot home>/skills/sk-library/<group>-<name>, named
//   <group>:<name>, each with disable-model-invocation: true, which keeps it in
//   the / menu and out of the model's skill list (checked in 1.0.119).
//   Copilot reads ~/.agents/skills too, and no other agent reads this.
// - Pi: <pi home>/skills/sk-library/<group>-<name>, picked with
//   /skill:<group>-<name> (menu-pi.ts). Pi is in a menu only when "agents"
//   names it.
//
// The Claude files are in menu-commands.ts. An entry here is the
// skill's folder: its text under a frontmatter sync writes and a link to
// each of its other files (menu-files.ts), so the agent's own skill tool
// gives the entry as the skill's base directory and its relative paths
// resolve. A changed skill reaches the menu on the next sync, which Claude Code's and
// Codex's SessionStart hooks run. .sk-menu.json in each folder lists the
// entries sync wrote there. It removes only the files it writes in them, and a
// folder only once it is empty.
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { cliPath, nodePath, version } from "./distribution.ts";
import { grokCursorSkills, isGrokMenuHome, sharedMenuTargets } from "./grok.ts";
import { library } from "./library.ts";
import { copilotSkills } from "./copilot-skills.ts";
import { pruneFileMenu } from "./task-menu-prune.ts";
import { claudeCommands, openCodeCommands, piPrompts } from "./menu-commands.ts";
import { piMenu, piOwnNames } from "./menu-pi.ts";
export { piMenu } from "./menu-pi.ts";
import { codexFolder, codexRoot, codexPluginsOf, codexPlugin, escape } from "./codex-names.ts";
import { entry, checkMenuKeys, fold, folder, menuLabel, menuName, piKey, put, read, real, rewrite, skillFiles, type EntryFile, type MenuOptions, type MenuSkill } from "./menu-files.ts";
import { drop, Ledger, MARK, readMark } from "./menu-ledger.ts";
import { agentHomes, agentTargets, manifestPath, selectedAgentNames, type AgentSelection } from "./paths.ts";

export { claudeCommandId, claudeCommandName, hasClaudeSubcommands } from "./menu-commands.ts";
export { entry, folder, menuLabel, menuName, piKey } from "./menu-files.ts";

type MenuManifest = { menu?: unknown; agents?: AgentSelection };
export type FileMenu = {
  root: string;
  top: string;
  // The entry's name in this menu, unique within it.
  key: (skill: MenuSkill) => string;
  place: (name: string) => string;
  extra: (names: string[], sourceRoot?: string) => Record<string, string>;
  entry: (skill: MenuSkill) => Record<string, EntryFile>;
  files: string[];
  own: string[];
  config?: { file: string; table: string; block: string; named: RegExp; header: RegExp; written: RegExp };
  limit?: (folders: number) => string | undefined;
};
export { codexEntry, codexLabel } from "./codex-names.ts";

// Codex stops listing a skills root after this many folders, an entry's own and its subfolders.
const CODEX_FOLDERS = 2000;

// Is <plugin>@sk turned on in Codex's config: its table there, not switched off?
export function codexPluginOn(codexHome: string, plugin: string) {
  const text = read(join(codexHome, "config.toml")) ?? "";
  // [features] plugins = false: Codex loads no plugin at all.
  const features = /^[ \t]*\[[ \t]*features[ \t]*\][^\n]*\n([\s\S]*?)(?=^[ \t]*\[|$(?![\s\S]))/m.exec(text)?.[1] ?? "";
  if (/^[ \t]*plugins[ \t]*=[ \t]*false/m.test(features) || /^[ \t]*features[ \t]*\.[ \t]*plugins[ \t]*=[ \t]*false/m.test(text)) return false;
  const id = escape(plugin + "@sk");
  const at = new RegExp(`^[ \\t]*\\[[ \\t]*(["']?)plugins\\1[ \\t]*\\.[ \\t]*(["'])${id}\\2[ \\t]*\\][ \\t]*$`, "m").exec(text);
  if (at) return !/^[ \t]*enabled[ \t]*=[ \t]*false/m.test(text.slice(at.index + at[0].length).split(/^[ \t]*\[/m)[0]);
  // Named in another spelling TOML allows ("pack@sk" = { enabled = true }): on unless its line says false.
  const line = text.split("\n").find((l) => new RegExp(`(?<![\\w.-])${id}`).test(l) && !/^\s*#/.test(l));
  return !!line && !/enabled[ \t]*=[ \t]*false/.test(line);
}
// One of sync's Codex plugins, named <plugin>@sk in config.toml.
function codexMenu(homes: ReturnType<typeof agentHomes>, plugin: string): FileMenu {
  const id = escape(`${plugin}@sk`);
  return {
    root: join(codexRoot(homes.codex), plugin, "local"),
    key: (s) => menuName(s).name,
    place: (name) => join("skills", codexFolder(name)),
    extra: (names, sourceRoot) => {
      const commit = sourceRoot ? spawnSync("git", ["-C", sourceRoot, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", timeout: 3000 }) : undefined;
      const manifest = {
        name: plugin,
        version: commit?.status === 0 ? commit.stdout.trim() : "unversioned",
        description: `The ${plugin} skills of the sk library: one entry per skill, loaded when called by name.`,
        skills: names.length > 0 ? ["./skills"] : [],
      };
      return { ".codex-plugin/plugin.json": JSON.stringify(manifest, null, 2) + "\n" };
    },
    entry: (s) => ({ ...skillFiles(s, ["agents/openai.yaml"]), "SKILL.md": entry(s, { name: menuName(s).name }), "agents/openai.yaml": "policy:\n  allow_implicit_invocation: false\n" }),
    files: ["SKILL.md", "agents/openai.yaml"],
    own: [".codex-plugin/plugin.json"],
    // The folders sync made above the plugin's own, removed with it when empty: plugins/cache/sk.
    top: codexRoot(homes.codex),
    config: {
      file: join(homes.codex, "config.toml"),
      table: `[plugins."${plugin}@sk"]`,
      block: `\n# Library skills in the $ picker, written by \`sk sync\` ("menu" in sk's manifest).\n[plugins."${plugin}@sk"]\nenabled = true\n`,
      // The plugin named anywhere in the file, a comment included. TOML has many spellings for one
      // table (quoted, dotted, inline), a # may sit inside a string, and a second definition is a
      // file Codex cannot read. A file that only mentions it gets no table and a line saying so.
      named: new RegExp(`(?<![\\w.-])${id}`),
      header: new RegExp(`^[ \\t]*\\[[ \\t]*plugins[ \\t]*\\.[ \\t]*(["'])${id}\\1[ \\t]*\\][ \\t]*$`, "m"),
      // The table as sync wrote it and nothing added to it, with or without the comment above it.
      written: new RegExp(`(?:\\n# (?:Library skills|The sk skill library) in the \\$ picker[^\\n]*)?\\n\\[plugins\\."${id}"\\]\\nenabled = true\\n(?=\\n*(?:\\[|# (?:Library skills|The sk skill library) in the \\$ picker|$))`),
    },
    limit: (folders) =>
      folders > CODEX_FOLDERS ? `Codex lists at most ${CODEX_FOLDERS} folders from one skills root, and ${plugin} needs ${folders}: some of its skills will be missing from the $ picker` : undefined,
  };
}
// Earlier versions of sync wrote one plugin for the whole library ($lib:vault),
// in skills/<first character>/<name>. Sync takes it out.
function legacyCodexMenu(homes: ReturnType<typeof agentHomes>): FileMenu {
  return { ...codexMenu(homes, "lib"), place: (name) => join("skills", /^[a-z0-9]/i.test(name) ? name[0].toLowerCase() : "_", name) };
}

const cursorMenu = (homes: ReturnType<typeof agentHomes>): FileMenu => ({
  root: join(homes.cursor, "skills", "sk-library"),
  key: (s) => folder(menuLabel(s)),
  place: (name) => name,
  extra: () => ({}),
  files: ["SKILL.md"],
  own: [],
  top: join(homes.cursor, "skills", "sk-library"),
  entry: (s) => ({ ...skillFiles(s), "SKILL.md": entry(s, { name: folder(menuLabel(s)), "disable-model-invocation": "true" }) }),
});

// Copilot CLI takes ":" in a skill's name, so its entry keeps the menu's one name.
// It refuses a description over 1,024 characters, so a longer one is cut, in
// UTF-8 bytes to be safe. Only the menu shows it: the model never sees the entry.
const COPILOT_DESCRIPTION = 1024;
export const shorter = (text: string) => {
  if (Buffer.byteLength(text) <= COPILOT_DESCRIPTION) return text;
  let chars = [...text];
  while (Buffer.byteLength(chars.join("").trimEnd() + "…") > COPILOT_DESCRIPTION) chars = chars.slice(0, -1);
  return chars.join("").trimEnd() + "…";
};
const copilotMenu = (homes: ReturnType<typeof agentHomes>): FileMenu => ({
  root: join(homes.copilot, "skills", "sk-library"),
  key: (s) => folder(menuLabel(s)),
  place: (name) => name,
  extra: () => ({}),
  files: ["SKILL.md"],
  own: [],
  top: join(homes.copilot, "skills", "sk-library"),
  entry: (s) => ({ ...skillFiles(s), "SKILL.md": entry({ ...s, description: shorter(s.description) }, { name: menuLabel(s), "disable-model-invocation": "true" }) }),
});

function piMenus(homes: ReturnType<typeof agentHomes>, skills: MenuSkill[], on: boolean, options: MenuOptions) {
  const own = piOwnNames(homes), shadowed = skills.filter((s) => own.has(piKey(s)));
  const said = shadowed.map((s) => `${s.id} shares the name ${piKey(s)} with your own Pi skill, so it has no Pi menu entry`);
  return [...piPrompts(homes.pi, options), ...(on ? [...said, ...build("pi", piMenu(homes), skills.filter((s) => !shadowed.includes(s)), options)] : clear("pi", piMenu(homes), options))];
}

// OpenCode's skill id is its folder's name, ":" included except on Windows.
export const openCodeKey = (s: MenuSkill) => (process.platform === "win32" ? folder(menuLabel(s)) : menuLabel(s));
export const openCodeMenu = (homes: ReturnType<typeof agentHomes>): FileMenu => ({
  root: join(homes.opencode, "skills", "sk-library"),
  key: openCodeKey,
  place: (name) => name,
  extra: () => ({}),
  files: ["SKILL.md"],
  own: [],
  top: join(homes.opencode, "skills", "sk-library"),
  entry: (s) => ({ ...skillFiles(s), "SKILL.md": entry(s, { name: openCodeKey(s), "disable-model-invocation": "true" }) }),
});

export const menuAgents = () => ["codex", "cursor", "claude", "opencode", "copilot", "grok", "pi"];

// What "menu" asks for, checked before anything is written.
export function wanted(manifest: MenuManifest) {
  const menu = manifest.menu;
  if (menu === undefined || menu === false) return { agents: [], problems: [] };
  const allowed: readonly string[] = manifest.agents ? selectedAgentNames(manifest.agents) : menuAgents();
  if (menu === true) return { agents: menuAgents().filter((a) => allowed.includes(a)), problems: [] };
  if (!Array.isArray(menu) || menu.some((a) => typeof a !== "string")) return { agents: [], problems: ['"menu" is true, false, or a list of agents such as ["codex", "cursor"]'] };
  const problems = [];
  for (const a of menu) if (!menuAgents().includes(a)) problems.push(`"menu" names ${a}; sync writes a menu for ${menuAgents().join(", ")}`);
  return { agents: menu.filter((a) => menuAgents().includes(a)), problems };
}

// One menu brought in line with the catalog. Returns what it did, as lines.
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
    const name = target.key(s);
    const key = name.toLowerCase();
    if (taken.has(key)) said.push(`${s.id} and ${taken.get(key)!.id} would share the menu entry ${name}; ${s.id} is left out of ${agent}'s menu`);
    else {
      taken.set(key, s);
      names.set(name, s);
    }
  }
  const ledger = new Ledger(root, mark);
  let written = 0;
  let folders = 1;
  for (const [file, text] of Object.entries(target.extra([...names.keys()], sourceRoot))) if (put(join(root, file), text, dry)) written++;
  for (const [name, s] of names) {
    let changed = false;
    const files = target.entry(s);
    const at = target.place(name).split(sep).join("/");
    for (const [file, want] of Object.entries(files)) changed = (typeof want === "string" ? put(join(root, at, file), want, dry) : ledger.link(`${at}/${file}`, want.link, dry)) || changed;
    // A file the skill no longer has leaves its link behind otherwise.
    if (!dry) ledger.sweep(at, new Set(Object.keys(files)));
    folders += new Set(Object.keys(files).flatMap((file) => file.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/")))).size + 1;
    if (changed) written++;
  }
  const over = target.limit?.(folders);
  if (over) said.push(over);
  // Only what an earlier sync wrote here is ever removed: each entry is the folder it wrote, from the menu's root.
  const entries = [...names.keys()].map((name) => target.place(name).split(sep).join("/")).sort();
  const gone = (mark?.entries ?? []).filter((path) => !entries.includes(path));
  if (!dry) for (const path of gone) drop(ledger, path, target.files);
  if (!dry && (written > 0 || gone.length > 0 || ledger.changed || !mark || mark.entries.join("\n") !== entries.join("\n"))) put(join(root, MARK), `${JSON.stringify({ by: `sk ${version}`, agent, entries, placed: ledger.placed })}\n`, dry);
  if (ledger.kept.length) said.push(`${ledger.kept.length} files in ${agent}'s menu were not put there by sync, so they stay as they are and their skills' own files are not linked there (${join(root, ledger.kept[0])}${ledger.kept.length > 1 ? " and others" : ""}); remove them to have them linked`);
  if (written > 0 || gone.length > 0) said.push(`${verb} bring ${agent}'s library menu up to date: ${written} written, ${gone.length} removed, ${names.size} skills in ${root}`);

  // The one table of the agent's config that turns the menu on. It is added
  // by a run someone is watching, and only when the file does not name the
  // plugin in any spelling: a second definition is a file the agent cannot read.
  if (target.config) {
    const { file, table, named, header, block } = target.config;
    const text = read(file) ?? "";
    if (!named.test(text)) {
      if (unattended) said.push(`${agent} lists these skills once ${file} has ${table} with enabled = true; run sk sync by hand to add it`);
      else {
        const backup = `${file}.bak-sk-menu`;
        // Only the file as the user had it: once sk has a table there, that moment is past.
        const kept = text && !existsSync(backup) && !/^[ \t]*\[[ \t]*plugins[ \t]*\.[ \t]*"[^"]+@sk"[ \t]*\]/m.test(text);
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
      if (!at) said.push(`${file} names ${table.slice(10, -2)} in its own way, so sync adds nothing there; ${agent} lists these skills when that entry has enabled = true`);
      else if (/^[ \t]*enabled[ \t]*=[ \t]*false/m.test(text.slice(at.index + at[0].length).split(/^[ \t]*\[/m)[0])) said.push(`${table} is switched off in ${file}, so ${agent} does not list these skills`);
    }
  }
  return said;
}

// A menu sync wrote earlier that is no longer wanted: its entries, its own
// files and its config table go, and anything else found there stays. Only a
// run someone is watching does this.
function clear(agent: string, target: FileMenu, { dry, unattended }: MenuOptions, why = '"menu" no longer asks for it') {
  const mark = readMark(target.root);
  if (!mark || unattended) return [];
  const said = [];
  const verb = dry ? "would" : "did";
  if (!dry) {
    const ledger = new Ledger(target.root, mark);
    for (const path of mark.entries) drop(ledger, path, target.files);
    for (const file of [...target.own, MARK]) {
      rmSync(join(target.root, file), { force: true });
      fold(dirname(join(target.root, file)), target.root);
    }
    fold(target.root, target.top);
  }
  said.push(`${verb} remove ${agent}'s library menu at ${target.root} (${why})`);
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

// Codex: one plugin per group. A plugin sync wrote before that no group needs
// now goes, and so does the single lib plugin of earlier versions.
function codexMenus(homes: ReturnType<typeof agentHomes>, skills: MenuSkill[], enabled: boolean, options: MenuOptions) {
  const taken = codexPluginsOf(join(homes.codex, "config.toml"));
  const groups = new Map<string, MenuSkill[]>();
  for (const s of enabled ? skills : []) {
    const plugin = codexPlugin(s, taken);
    if (plugin + ":" + menuName(s).name === s.id && options.nativeCodex?.has(join(real(join(homes.codex, "skills")), s.id))) continue;
    groups.set(plugin, [...(groups.get(plugin) ?? []), s]);
  }
  const root = codexRoot(homes.codex);
  const earlier = existsSync(root) ? readdirSync(root).filter((name) => readMark(join(root, name, "local"))) : [];
  const menu = (plugin: string) => (plugin === "lib" ? legacyCodexMenu(homes) : codexMenu(homes, plugin));
  // A library that reads as empty leaves every plugin as it is.
  if (enabled && skills.length === 0) return earlier.flatMap((plugin) => build(`codex ${plugin}@sk`, menu(plugin), [], options));
  const said = [];
  for (const plugin of earlier.filter((p) => !groups.has(p) || p === "lib"))
    said.push(...clear(`codex ${plugin}@sk`, menu(plugin), options, !enabled ? '"menu" no longer asks for it' : plugin === "lib" ? "each group of skills has its own plugin now" : "no library skill is in that group now"));
  for (const [plugin, list] of groups) said.push(...build(`codex ${plugin}@sk`, codexMenu(homes, plugin), list, options));
  const config = read(join(homes.codex, "config.toml")) ?? "";
  if (groups.size && !options.unattended && /^[ \t]*\[[ \t]*features[ \t]*\][^\n]*\n(?:(?!^[ \t]*\[)[\s\S])*?^[ \t]*plugins[ \t]*=[ \t]*false/m.test(config))
    said.push(`${join(homes.codex, "config.toml")} has plugins = false under [features], so Codex loads no plugin and its $ menu has no library; set it to true`);
  return said;
}

// JSONC: comments and trailing commas out, outside strings, before parsing.
export const readJsonc = (file: string) => {
  const text = (read(file) ?? "null").replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str ?? "").replace(/,(\s*[}\]])/g, "$1");
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
// Only a server that is sk's: one running sk's mcp command, or sk's local service.
export const ours = (server: unknown) => {
  const flat = (typeof server === "string" ? server : JSON.stringify(server ?? "")).replace(/\\?["'\[\],:{}=]/g, " ").replace(/\s+/g, " ");
  // sk's command, or sk's local service: port 7339, or its /mcp/text and /mcp/resources on any port.
  return /(^|[\s/\\])sk(\.m?js)? (args )?mcp\b/.test(flat) || /(127\.0\.0\.1|localhost) 7339\/mcp\b|(127\.0\.0\.1|localhost) \d+\/mcp\/(text|resources)\b/.test(flat);
};

// A lib MCP server an older sk registered lists every library skill a second
// time beside the menus. Sync names it in a run someone watches; removing it
// is the user's call, since the registration is in their own config.
function libServer(agent: string, homes: ReturnType<typeof agentHomes>, { unattended }: MenuOptions) {
  if (unattended) return [];
  const how = "which lists every library skill a second time as /lib:<name>; remove it";
  if (agent === "claude") {
    const own = real(homes.claude) === real(join(homedir(), ".claude"));
    const file = join(own ? homedir() : homes.claude, ".claude.json");
    const prefix = own ? "" : `CLAUDE_CONFIG_DIR=${homes.claude} `;
    return ours(readJsonc(file)?.mcpServers?.lib) ? [`${file} registers sk's MCP server as lib, ${how} with ${prefix}claude mcp remove lib -s user`] : [];
  }
  if (agent === "opencode") {
    const file = ["opencode.jsonc", "opencode.json"].map((n) => join(homes.opencode, n)).find(existsSync);
    const config = file && readJsonc(file);
    return ours(config?.mcp?.lib ?? config?.mcp?.servers?.lib) ? [`${file} registers sk's MCP server as lib, ${how} from "mcp"`] : [];
  }
  if (agent === "codex") {
    const file = join(homes.codex, "config.toml");
    const text = read(file) ?? "";
    const at = /^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*(["']?)lib\1[ \t]*\][^\n]*\n([\s\S]*?)(?=^[ \t]*\[|$(?![\s\S]))/m.exec(text);
    return at && ours(at[2]) ? [`${file} registers sk's MCP server as lib, ${how} from [mcp_servers]`] : [];
  }
  return [];
}

// sk's MCP server as Claude Code runs it: this sk, with the manifest and
// library it was given, so a server started from Claude's own environment
// reads the same ones. Every Claude session starts its own copy and keeps it
// for the session's life, so its young heap is capped at 1 MB: idle, the
// server holds 46 MB instead of 58 (measured with 723 skills), and lists the
// library as fast. V8 takes the flag only at startup, so it is node's argument.
export const skServer = () => ({ type: "stdio", command: nodePath(), args: ["--max-semi-space-size=1", cliPath, "mcp"], env: { SK_MANIFEST: manifestPath(), SKILLS_HOME: library } });

// Claude Code's library menu is sk's MCP server, registered as sk in the
// profile's .claude.json. Sync keeps it there the way it keeps Codex's plugin
// tables, added and kept current by a run someone watches, and taken out with
// "menu" when it is still sk's. Claude rewrites that file often, so the write
// is Claude's own: claude mcp add-json and claude mcp remove, for that profile.
// A hook only reports, and so does a run without the claude command, which
// then prints it. A server named sk that is not sk's stays.
// Returns whether the profile has sk's server, which is when the command files
// earlier versions wrote may go.
function claudeServer(home: string, on: boolean, { dry, unattended }: MenuOptions) {
  const own = real(home) === real(join(homedir(), ".claude"));
  const file = join(own ? homedir() : home, ".claude.json");
  const current = readJsonc(file)?.mcpServers?.sk;
  const want = skServer();
  const verb = dry ? "would" : "did";
  const env = { ...process.env };
  if (own) delete env.CLAUDE_CONFIG_DIR;
  else env.CLAUDE_CONFIG_DIR = home;
  const prefix = own ? "" : `CLAUDE_CONFIG_DIR=${home} `;
  const quoteArg = (a: string) => (/^[\w./:=@-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`);
  const claude = process.env.SK_CLAUDE_BIN || "claude";
  // One claude mcp command; false when it could not run or failed.
  const run = (args: string[]) => {
    if (dry) return true;
    const done = spawnSync(claude, args, { env, encoding: "utf8", timeout: 20000 });
    return done.status === 0;
  };
  const add = ["mcp", "add-json", "-s", "user", "sk", JSON.stringify(want)];
  const remove = ["mcp", "remove", "sk", "-s", "user"];
  const shown = (args: string[]) => prefix + ["claude", ...args].map(quoteArg).join(" ");
  if (!on) {
    if (!current || !ours(current) || unattended) return { ready: false, said: [] };
    return { ready: false, said: [run(remove) ? `${verb} take sk's MCP server out of ${file} ("menu" no longer asks for Claude)` : `take sk's MCP server out of ${file}: ${shown(remove)}`] };
  }
  if (current && !ours(current)) return { ready: false, said: [`${file} has an MCP server named sk that is not sk's, so Claude's / menu has no library; rename it or remove it`] };
  if (JSON.stringify(current) === JSON.stringify(want)) return { ready: true, said: [] };
  if (unattended) return { ready: !!current, said: [] };
  // add-json refuses a name that is taken, so a server to bring up to date goes first.
  // Registered is what the file says afterwards, not what the command exited with.
  const ok = (!current || run(remove)) && run(add) && (dry || JSON.stringify(readJsonc(file)?.mcpServers?.sk) === JSON.stringify(want));
  if (!ok) {
    // What the file holds now decides, not what it held before: a remove that
    // worked and an add that did not leave no server, so the old files stay.
    const now = dry ? current : readJsonc(file)?.mcpServers?.sk;
    return { ready: !!now && ours(now), said: [`Claude lists the library once ${file} has sk's MCP server: ${now ? shown(remove) + " && " : ""}${shown(add)}`] };
  }
  return { ready: !dry || !!current, said: [`${verb} ${current ? "update" : "add"} sk's MCP server in ${file} (claude mcp add-json): Claude lists the library as /sk:<group>:<name> in a new session`] };
}

function menuProfiles(manifest: MenuManifest, targets?: AgentSelection) {
  const { agents } = wanted(manifest);
  const selected = targets ?? (manifest.agents && !Array.isArray(manifest.agents) ? manifest.agents : undefined);
  const grokOn = agents.includes("grok") && agentTargets(selected ?? manifest.agents).some(t =>
    t.agent === "grok" && grokCursorSkills(t.dir) && (!!manifest.agents || !!selected || existsSync(t.dir)));
  // A list of agent names selects nothing by itself: the default homes, plus any it names that aren't among them (Pi).
  const named = !selected && Array.isArray(manifest.agents) ? sharedMenuTargets(manifest.agents) : [];
  const base = sharedMenuTargets(selected);
  const all = [...base, ...named.filter(t => !base.some(b => b.agent === t.agent && real(b.dir) === real(t.dir)))];
  const profiles = all.map(profile => {
    const home = profile.dir;
    const shared = profile.agent === "cursor" && grokOn && isGrokMenuHome(home);
    const enabled = agents.includes(profile.agent) || shared;
    const absent = !selected && !manifest.agents && manifest.menu === true && !existsSync(home) && !shared;
    return { profile, enabled, absent };
  });
  return profiles;
}

export function validateMenuNames(manifest: MenuManifest, skills: MenuSkill[], targets?: AgentSelection) {
  const enabled = menuProfiles(manifest, targets).filter(p => p.enabled).map(p => p.profile);
  checkMenuKeys(enabled, skills, home => {
    const taken = codexPluginsOf(join(home, "config.toml"));
    return s => codexPlugin(s, taken) + ":" + codexFolder(menuName(s).name);
  });
}
// Called by sync once the sources are in place. `skills` is the catalog.
export function menus(manifest: MenuManifest, skills: MenuSkill[], { dry, unattended, sourceRoot, targets, nativeCodex }: MenuOptions) {
  validateMenuNames(manifest, skills, targets);
  const profiles = menuProfiles(manifest, targets);
  const options = { dry, unattended, sourceRoot, nativeCodex };
  const targeted = profiles.map(({ profile }) => profile.agent + " " + real(profile.dir));
  // An agent no profile names still loses the files earlier versions wrote for it, in a run someone watches.
  const untargeted = (agent: "opencode" | "pi") => !targeted.includes(agent + " " + real(agentHomes()[agent]));
  const gone = [...(untargeted("pi") ? piMenus(agentHomes(), [], false, options) : []), ...(untargeted("opencode") && !unattended ? openCodeCommands(agentHomes().opencode, options) : [])];
  return [...gone, ...profiles.flatMap(({ profile, enabled, absent }) => {
    const agent = profile.agent;
    const homes = agentHomes(profile);
    const home = profile.dir;
    const on = enabled && !absent;
    if (absent && !options.unattended && !(agent === "claude" && readJsonc(join(homedir(), ".claude.json"))?.mcpServers?.sk))
      return [`${agent} gets no menu: ${home} does not exist. "agents" in the manifest chooses the agents.`];
    const extra = on ? libServer(agent, homes, options) : [];
    if (agent === "claude") {
      // The command files go once the server is there to take their place, or with the menu.
      const server = claudeServer(homes.claude, on, options);
      // With the menu off, as for the other agents, only a run someone watches takes the files out.
      return [...server.said, ...(server.ready || (!on && !unattended) ? claudeCommands(homes.claude, options, on) : []), ...extra];
    }
    if (agent === "opencode") return [...openCodeCommands(homes.opencode, options), ...(on ? build(agent, openCodeMenu(homes), skills, options) : clear(agent, openCodeMenu(homes), options)), ...extra];
    if (agent === "pi") return piMenus(homes, skills, on, options);
    if (agent === "codex") return [...codexMenus(homes, skills, on, options), ...extra];
    const files = agent === "copilot" ? copilotMenu(homes) : cursorMenu(homes);
    const loader = agent === "copilot" ? copilotSkills(homes.copilot, on, options) : [];
    return [...(on ? build(agent, files, skills, options) : clear(agent, files, options)), ...loader];
  })];
}

export function pruneTaskMenus(skill: MenuSkill, selection?: AgentSelection) {
  for (const profile of sharedMenuTargets(selection)) {
    const homes = agentHomes(profile);
    const target = profile.agent === "codex" ? codexMenu(homes, codexPlugin(skill, codexPluginsOf(join(homes.codex, "config.toml")))) :
      profile.agent === "cursor" ? cursorMenu(homes) : profile.agent === "copilot" ? copilotMenu(homes) : profile.agent === "opencode" ? openCodeMenu(homes) : profile.agent === "pi" ? piMenu(homes) : undefined;
    if (target) pruneFileMenu(target, skill, readMark(target.root));
  }
}
