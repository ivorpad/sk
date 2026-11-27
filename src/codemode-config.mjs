import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { layerFiles } from "./manifest-layers.ts";
import { agentHomes, stateDir } from "./paths.ts";

import { parse as parseJsonc } from "jsonc-parser";
import { parse as parseToml } from "smol-toml";

export function hasPorter() {
  return (process.env.PATH ?? "").split(delimiter).some(dir => {
    try { accessSync(join(dir, process.platform === "win32" ? "mcporter.cmd" : "mcporter"), constants.X_OK); return true; }
    catch { return false; }
  });
}

export function porter(args) {
  const run = spawnSync("mcporter", args, { encoding: "utf8", timeout: 45_000, maxBuffer: 32 * 1024 * 1024 });
  if (run.error?.code === "ENOENT") throw Error("mcporter is unavailable on PATH");
  if (run.error || run.status !== 0) throw Error("mcporter could not read the server configuration or schema");
  if (args.includes("import") && run.stdout.trim() === "No entries found.") return { entries: [] };
  return JSON.parse(run.stdout);
}
const read = (file) => readFileSync(file, "utf8");
const digest = (text) => createHash("sha256").update(text).digest("hex");
const ledger = () => join(stateDir(), "codemode", "applied.json");
const receipt = () => (existsSync(ledger()) ? JSON.parse(read(ledger())) : { files: [], servers: {} });

function atomic(file, text, mode = 0o600) {
  const target = existsSync(file) ? realpathSync(file) : file;
  const tmp = target + ".sk-" + randomUUID();
  try {
    writeFileSync(tmp, text, { mode, flag: "wx" });
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
function profiles() {
  const h = agentHomes();
  const claude = process.env.CLAUDE_CONFIG_DIR ? join(h.claude, ".claude.json") : join(homedir(), ".claude.json");
  return [
    ["claude", claude],
    ["codex", join(h.codex, "config.toml")],
    ["cursor", join(h.cursor, "mcp.json")],
    ["opencode", join(h.opencode, "opencode.json")],
    ["opencode", join(h.opencode, "opencode.jsonc")],
    ...(process.env.OPENCODE_CONFIG ? [["opencode", resolve(process.env.OPENCODE_CONFIG)]] : []),
  ].filter(([, file], i, all) => existsSync(file) && all.findIndex((row) => row[1] === file) === i);
}
function nativeEntries(kind, file) {
  const errors = [];
  const value = kind === "codex" ? parseToml(read(file)) : parseJsonc(read(file), errors, { allowTrailingComma: true });
  if (errors.length) throw Error(`invalid MCP configuration: ${file}`);
  const table = value?.[kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers"];
  const entries = [];
  for (const [name, raw] of Object.entries(table ?? {})) {
    if (!raw || typeof raw !== "object" || raw.enabled === false || raw.disabled === true) continue;
    const entry = { ...raw };
    if (Array.isArray(entry.command)) [entry.command, ...entry.args] = entry.command;
    if (entry.environment) entry.env = entry.environment;
    if (entry.cwd) entry.cwd = resolve(dirname(file), entry.cwd);
    entries.push({ name, entry });
  }
  return entries;
}

export function discover(source = "all", withPorter = hasPorter()) {
  const servers = new Map(source === "all" ? Object.entries(receipt().servers) : []);
  const imports = [];
  const origins = new Map([...servers.keys()].map(name => [name, "sk"]));
  if (source !== "mcporter") for (const [kind, file] of profiles()) {
    if (source !== "all" && source !== "harness" && source !== kind) continue;
    const entries = withPorter ? porter(["config", "import", kind, "--path", file, "--json"]).entries : nativeEntries(kind, file);
    for (const { name, entry } of entries) if (!servers.has(name)) {
      servers.set(name, entry);
      origins.set(name, kind);
    }
    imports.push({ kind, file, entries });
  }
  if (source !== "all" && source !== "mcporter") return { servers, imports, origins };
  const legacy = join(homedir(), ".mcporter");
  const dirs = process.env.XDG_CONFIG_HOME ? [join(process.env.XDG_CONFIG_HOME, "mcporter"), legacy] : [legacy];
  const homeFile = dirs.flatMap((dir) => ["mcporter.json", "mcporter.jsonc"].map((f) => join(dir, f))).find(existsSync);
  const project = layerFiles().find(([scope]) => scope === "repository");
  const files = process.env.MCPORTER_CONFIG ? [resolve(process.env.MCPORTER_CONFIG)] :
    [...new Set([homeFile, project && join(dirname(project[1]), "config/mcporter.json"), resolve("config/mcporter.json")])];
  if (withPorter && !process.env.MCPORTER_CONFIG) {
    const current = porter(["config","list","--json"]).servers;
    for (const { name, source: provenance, transport, ...entry } of current ?? []) {
      servers.set(name,entry);
      origins.set(name,"mcporter");
    }
  }
  for (const file of files.filter((f) => f && existsSync(f))) {
    if (withPorter) {
      const entries = porter(["--config", file, "config", "list", "--source", "local", "--json"]).servers;
      for (const { name, source, transport, ...entry } of entries) {
        servers.set(name, entry);
        origins.set(name, "mcporter");
      }
    } else {
      for (const { name, entry } of nativeEntries("mcporter", file)) {
        servers.set(name, entry);
        origins.set(name, "mcporter");
      }
    }
  }
  return { servers, imports, origins };
}

// Task authoring also sees named profiles and Claude's project and plugin scopes.
// Keep these read-only sources separate from the files handled by codemode apply.
export const appliedServers = () => new Map(Object.entries(receipt().servers));

export function taskSources() {
  const result = ["claude","codex","mcporter","cursor","opencode"];
  for (const entry of existsSync(homedir()) ? readdirSync(homedir(),{withFileTypes:true}) : []) {
    const m = /^\.(claude|codex)-([a-z0-9_-]+)$/i.exec(entry.name);
    if (m && (entry.isDirectory() || entry.isSymbolicLink()) && existsSync(join(homedir(),entry.name,m[1]==="claude"?".claude.json":"config.toml"))) result.push(m[1]+"@"+m[2]);
  }
  return result;
}

export function taskServers(source, withPorter=hasPorter()) {
  if (!taskSources().includes(source)) throw Error("unknown MCP source "+source);
  const [kind,label]=source.split("@");
  if (!["claude","codex"].includes(kind)) return discover(kind,withPorter).servers;
  const home=label?join(homedir(),"."+kind+"-"+label):agentHomes()[kind];
  const registry=kind==="codex"?join(home,"config.toml"):label || process.env.CLAUDE_CONFIG_DIR?join(home,".claude.json"):join(homedir(),".claude.json");
  const map=new Map();
  if (existsSync(registry)) {
    const raw=nativeEntries(kind,registry);
    const imported=withPorter?porter(["config","import",kind==="claude"?"claude-code":kind,"--path",registry,"--json"]).entries:raw;
    if(raw.length && !imported.length) console.error("sk: MCP importer returned no entries for "+registry);
    for(const {name,entry} of raw) map.set(name,entry);
    for(const {name,entry} of imported) if (map.has(name)) map.set(name,entry);
  }
  if (kind!=="claude") return map;
  const project=layerFiles().find(([scope])=>scope==="repository");
  const root=project?dirname(project[1]):process.cwd();
  function add(table,base,pluginRoot) {
    const expand = value => typeof value==="string" ? value.replaceAll("${CLAUDE_PLUGIN_ROOT}",pluginRoot??base)
      : Array.isArray(value)?value.map(expand):value && typeof value==="object"?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,expand(v)])):value;
    for(const [name,entry] of Object.entries(table??{})) if(entry && typeof entry==="object" && !entry.disabled) {
      const item=expand(entry);
      if(item.cwd) item.cwd=resolve(base,item.cwd);
      map.set(name,item);
    }
  }
  const settings=join(home,"settings.json"), plugins=join(home,"plugins","installed_plugins.json");
  if(existsSync(settings) && existsSync(plugins)){
    const enabled=JSON.parse(read(settings)).enabledPlugins??{}, installed=JSON.parse(read(plugins)).plugins??{};
    for(const [id,on] of Object.entries(enabled)) if(on===true) for(const p of installed[id]??[]){
      if(!p.installPath || p.projectPath && resolve(p.projectPath)!==root) continue;
      const file=join(p.installPath,".mcp.json"), plugin=join(p.installPath,".claude-plugin","plugin.json");
      const data=existsSync(file)?JSON.parse(read(file)):undefined;
      const defs=existsSync(plugin)?JSON.parse(read(plugin)).mcpServers:undefined;
      for(const table of [data?.mcpServers??data, typeof defs==="object"?defs:undefined]) {
        if(table && !Array.isArray(table)) add(Object.fromEntries(Object.entries(table).map(([k,v])=>["plugin_"+id.split("@")[0]+"_"+k,v])),p.installPath,p.installPath);
      }
    }
  }
  const shared=join(root,".mcp.json");
  if(existsSync(shared)) add(JSON.parse(read(shared)).mcpServers,root);
  if(existsSync(registry)) {
    const current=JSON.parse(read(registry)).projects??{};
    add(current[root]?.mcpServers,root);
    if(process.cwd()!==root) add(current[process.cwd()]?.mcpServers,process.cwd());
  }
  return map;
}

// Remove complete native tables, including their child tables. Leave any
// other spelling alone if its removal cannot be verified through the importer.
function removeToml(text, names) {
  if (text.includes('"""') || text.includes("'''")) throw Error("manual edit needed for a multiline TOML string");
  const headers = [...text.matchAll(/^[ \t]*\[\[?[^\r\n]+?\]\]?[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
  const found = new Set();
  let after = text.slice(0, headers[0]?.index ?? text.length);
  for (const [i, h] of headers.entries()) {
    const m = /^\s*\[\s*(?:"mcp_servers"|'mcp_servers'|mcp_servers)\s*\.\s*(?:"([^"\\]+)"|'([^']+)'|([A-Za-z0-9_-]+))\s*(?:\.|\])/.exec(
      h[0],
    );
    const name = m && (m[1] ?? m[2] ?? m[3]);
    if (names.has(name)) found.add(name);
    else after += text.slice(h.index, headers[i + 1]?.index ?? text.length);
  }
  return { after, found };
}
async function removeJson(text, parent, names) {
  const { parseTree, findNodeAtLocation, modify, applyEdits } = await import("jsonc-parser");
  const errors = [],
    root = parseTree(text, errors, { allowTrailingComma: true });
  if (errors.length || !root) throw Error("invalid JSON config");
  const found = new Set();
  for (const name of names) {
    const path = [parent, name];
    if (findNodeAtLocation(root, path)) {
      text = applyEdits(text, modify(text, path, undefined, {}));
      found.add(name);
    }
  }
  return { after: text, found };
}
async function changes(imports, policies) {
  const edits = [];
  for (const { kind, file, entries } of imports) {
    const names = new Set(entries.map((e) => e.name).filter((name) => policies.get(name)?.mode === "code"));
    if (!names.size) continue;
    const before = read(file);
    const { after, found } =
      kind === "codex" ? removeToml(before, names) : await removeJson(before, kind === "opencode" ? "mcp" : "mcpServers", names);
    for (const name of names) if (!found.has(name)) throw Error(`cannot safely isolate ${name} in ${file}`);
    edits.push({ file, names: [...names], before, after });
  }
  return edits;
}
export async function applyMode(args, policies) {
  if (args.length > 1 || args.some((s) => !["--dry-run", "--undo"].includes(s)))
    throw Error("usage: sk codemode apply [--dry-run | --undo]");
  const dry = args.includes("--dry-run"),
    undo = args.includes("--undo");
  const dir = dirname(ledger()),
    lock = join(dir, "edit.lock");
  if (!dry) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    mkdirSync(lock, { mode: 0o700 });
  }
  try {
    const saved = receipt();
    if (undo) {
      const current = new Map();
      for (const r of [...saved.files].reverse()) {
        const old = read(r.backup),
          now = current.get(r.file) ?? read(r.file);
        if (digest(old) !== r.before || ![r.after, r.before].includes(digest(now)))
          throw Error(`config or backup changed since apply: ${r.file}`);
        current.set(r.file, old);
      }
      for (const [file, original] of current) {
        atomic(file, original, statSync(file).mode);
        console.log(`restored ${file}`);
      }
      rmSync(ledger(), { force: true });
      return 0;
    }
    const { servers, imports } = discover(),
      edits = await changes(imports, policies);
    for (const { file, names } of edits) for (const name of names) console.log(`${dry ? "would remove" : "remove"} ${file} ${name}`);
    if (dry) return 0;
    for (const { file, names, before, after } of edits) {
      if (read(file) !== before) throw Error(`config changed during apply: ${file}`);
      const backup = file + ".sk-" + new Date().toISOString().replace(/:/g, "-") + "-" + randomUUID() + ".bak";
      writeFileSync(backup, before, { flag: "wx", mode: 0o600 });
      saved.servers = Object.fromEntries([...Object.entries(saved.servers), ...names.map((name) => [name, servers.get(name)])]);
      saved.files.push({ file, backup, before: digest(before), after: digest(after) });
      atomic(ledger(), JSON.stringify(saved));
      atomic(file, after, statSync(file).mode);
    }
    return 0;
  } finally {
    if (!dry) rmSync(lock, { recursive: true });
  }
}
