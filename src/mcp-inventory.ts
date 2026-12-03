import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parse as parseJsonc, type ParseError } from "jsonc-parser";
import { parse as parseToml, TomlError } from "smol-toml";
import { discoverAgents, mcporterState, windowsProfilesInWsl } from "./profiles.ts";
import { agentHomes, manifestPath } from "./paths.ts";
import { layerFiles } from "./manifest-layers.ts";
import type { ServerEntry } from "./mcp-client.ts";

export type RegistrationKind = "claude" | "codex" | "cursor" | "opencode" | "pi" | "mcporter";
export type Registration = {
  name: string;
  source: string;
  profile: string;
  scope: "user" | "local" | "project" | "plugin" | "managed";
  kind: RegistrationKind;
  file: string;
  path: string[];
  entry: ServerEntry;
  fingerprint: string;
  managed: boolean;
  project?: string;
};
export type DiscoveryWarning = { file: string; problem: string };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const physical = (file: string) => existsSync(file) ? realpathSync(file) : resolve(file);

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  return value;
}
export function fingerprint(entry: ServerEntry) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(ordered(entry))).digest("hex");
}

export function normalizedEntry(raw: Record<string, unknown>, file: string, pluginRoot?: string): ServerEntry {
  function expand(value: unknown): unknown {
    if (typeof value === "string" && pluginRoot) return value.replaceAll("${CLAUDE_PLUGIN_ROOT}", pluginRoot);
    if (Array.isArray(value)) return value.map(expand);
    if (object(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expand(item)]));
    return value;
  }
  const entry = expand(raw) as ServerEntry;
  if (Array.isArray(entry.command)) [entry.command, ...entry.args] = entry.command;
  if (entry.environment) {
    entry.env = entry.environment;
    delete entry.environment;
  }
  if (typeof entry.cwd === "string") entry.cwd = resolve(dirname(file), entry.cwd);
  return entry;
}

type InventoryOptions = { project?: boolean; versions?: boolean; nativeOnly?: boolean };
const inventories = new Map<string, { value: ReturnType<typeof readInventory>; watched: Map<string, string> }>();
function stamp(file: string) {
  try { const stat = statSync(file); return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`; }
  catch { return "missing"; }
}
// Pi loads a project's .pi files only for a project it trusts: the closest saved
// decision for the folder or a parent in trust.json, else defaultProjectTrust "always".
export function piTrusts(home: string, project: string) {
  const json = (file: string) => {
    try { const value: unknown = JSON.parse(readFileSync(file, "utf8")); return object(value) ? value : undefined; } catch { return undefined; }
  };
  const saved = new Map<string, boolean>();
  for (const [path, value] of Object.entries(json(join(home, "trust.json")) ?? {}))
    if (typeof value === "boolean") saved.set(physical(path), value);
  for (let at = physical(project); ; at = dirname(at)) {
    const decision = saved.get(at);
    if (decision !== undefined) return decision;
    if (dirname(at) === at) break;
  }
  return json(join(home, "settings.json"))?.defaultProjectTrust === "always";
}

export function configurationInventory(options: InventoryOptions = {}) {
  const key = JSON.stringify([options.project ?? false, options.versions ?? false, options.nativeOnly ?? false, process.cwd(), homedir(), process.env.PATH,
    process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME, process.env.OPENCODE_CONFIG_DIR, process.env.OPENCODE_CONFIG,
    process.env.XDG_CONFIG_HOME, process.env.MCPORTER_CONFIG, process.env.SK_MANIFEST, process.env.PI_CODING_AGENT_DIR]);
  const cached = inventories.get(key);
  if (cached && [...cached.watched].every(([file, value]) => stamp(file) === value)) return cached.value;
  const watched = new Map<string, string>();
  const watch = (file: string) => watched.set(file, stamp(file));
  watch(homedir());
  watch(manifestPath());
  const value = readInventory(options, watch);
  inventories.set(key, { value, watched });
  return value;
}
function readInventory(options: InventoryOptions, watch: (file: string) => unknown) {
  const agents = discoverAgents({ versions: options.versions ?? false });
  const warnings: DiscoveryWarning[] = [];
  const registrations: Registration[] = [];
  let mcporter: ReturnType<typeof mcporterState> | undefined; // looked up only when mcporter is chosen
  const files = new Map<string, Record<string, unknown> | undefined>();
  const withProject = options.project ?? false;
  const cwd = physical(process.cwd());
  const repository = layerFiles().find(([scope]) => scope === "repository");
  const projectRoot = repository ? dirname(repository[1]) : cwd;
  const projectDirs = [...new Set([physical(projectRoot), cwd])];
  const homes = agentHomes();
  function read(file: string, toml = false) {
    watch(file);
    const key = physical(file);
    if (files.has(key)) return files.get(key);
    if (!existsSync(file)) return undefined;
    let value: unknown;
    try {
      const text = readFileSync(file, "utf8");
      if (toml) value = parseToml(text);
      else {
        const errors: ParseError[] = [];
        value = parseJsonc(text, errors, { allowTrailingComma: true });
        if (errors.length) {
          const offset = errors[0].offset;
          const prefix = text.slice(0, offset);
          const line = prefix.split("\n").length;
          const column = offset - prefix.lastIndexOf("\n");
          warnings.push({ file, problem: `invalid JSON at line ${line}, column ${column}` });
          files.set(key, undefined);
          return undefined;
        }
      }
      if (!object(value)) {
        warnings.push({ file, problem: "configuration must contain an object" });
        files.set(key, undefined);
        return undefined;
      }
    } catch (error) {
      const position = error instanceof TomlError ? ` at line ${error.line}, column ${error.column}` : "";
      warnings.push({ file, problem: toml ? "invalid TOML" + position : "could not read configuration" });
      files.set(key, undefined);
      return undefined;
    }
    files.set(key, value);
    return value;
  }
  function addTable(table: unknown, fields: Omit<Registration, "name" | "entry" | "fingerprint" | "path"> & { path: string[] }, pluginRoot?: string, prefix = "") {
    if (!object(table)) return;
    for (const [server, raw] of Object.entries(table)) {
      if (!object(raw) || raw.enabled === false || raw.disabled === true) continue;
      const entry = normalizedEntry(raw, fields.file, pluginRoot);
      const name = prefix + server;
      const registration = { ...fields, name, path: [...fields.path, server], entry, fingerprint: fingerprint(entry) };
      if (!registrations.some(item => item.source === registration.source && item.scope === registration.scope && item.name === name && physical(item.file) === physical(fields.file) && JSON.stringify(item.path) === JSON.stringify(registration.path))) registrations.push(registration);
    }
  }
  function fileTable(file: string, kind: RegistrationKind, source: string, profile: string, scope: Registration["scope"] = "user", project?: string) {
    const config = read(file, kind === "codex");
    const parent = kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers";
    let table = config?.[parent];
    let path = [parent];
    if (kind === "opencode" && object(table) && object(table.servers)) {
      table = table.servers;
      path.push("servers");
    }
    const native = object(table) ? table : {};
    if (!options.nativeOnly && process.env.SK_MCP_ADAPTER === "mcporter" && kind !== "pi" && config && (mcporter ??= mcporterState()).canImport && mcporter.path && Object.keys(native).length) {
      const args = kind === "mcporter"
        ? ["--config", file, "config", "list", "--source", "local", "--json"]
        : ["config", "import", kind === "claude" ? "claude-code" : kind, "--path", file, "--json"];
      const imported = spawnSync(mcporter.path, args, { encoding: "utf8", timeout: 5000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
      try {
        if (imported.error || imported.status !== 0) throw Error();
        const parsed: unknown = imported.stdout.trim() === "No entries found." ? { entries: [] } : JSON.parse(imported.stdout);
        const rows = object(parsed) ? (kind === "mcporter" ? parsed.servers : parsed.entries) : undefined;
        if (!Array.isArray(rows)) throw Error();
        const normalized = new Map<string, Record<string, unknown>>();
        for (const row of rows) {
          if (!object(row) || typeof row.name !== "string") continue;
          if (kind === "mcporter") {
            const { name: _name, source: _source, transport: _transport, ...entry } = row;
            normalized.set(row.name, entry);
          } else if (object(row.entry)) normalized.set(row.name, row.entry);
        }
        const missing = Object.keys(native).filter(name => !normalized.has(name));
        if (missing.length) warnings.push({ file, problem: "MCP importer returned no entries for " + missing.length + " parsed registrations; using parsed definitions" });
        table = Object.fromEntries(Object.entries(native).map(([name, entry]) => [name,
          object(entry) && entry.enabled !== false && entry.disabled !== true ? { ...entry, ...normalized.get(name) } : entry]));
      } catch {
        warnings.push({ file, problem: "MCP importer could not read configuration; using parsed definitions" });
      }
    }
    addTable(table, { kind, source, profile, scope, file, path, managed: false, ...(project && { project }) });
    return config;
  }
  for (const agent of agents) {
    for (const profile of agent.profiles) {
      watch(profile.dir);
      if (profile.readOnly) continue;
      const active = physical(profile.dir) === physical(homes[agent.agent]);
      const source = active ? agent.agent : agent.agent + "@" + profile.id;
      const label = agent.agent + "@" + profile.id;
      if (agent.agent === "codex") fileTable(join(profile.dir, "config.toml"), "codex", source, label);
      if (agent.agent === "cursor") fileTable(join(profile.dir, "mcp.json"), "cursor", source, label);
      if (agent.agent === "pi") fileTable(join(profile.dir, "mcp.json"), "pi", source, label);
      if (agent.agent === "opencode") {
        for (const name of ["opencode.json", "opencode.jsonc"]) fileTable(join(profile.dir, name), "opencode", source, label);
        if (active && process.env.OPENCODE_CONFIG) fileTable(resolve(process.env.OPENCODE_CONFIG), "opencode", source, label);
      }
      if (agent.agent !== "claude") continue;
      const defaultHome = physical(profile.dir) === physical(join(homedir(), ".claude"));
      const registry = defaultHome ? join(homedir(), ".claude.json") : join(profile.dir, ".claude.json");
      const config = fileTable(registry, "claude", source, label);
      if (object(config?.projects)) {
        for (const [project, settings] of Object.entries(config.projects)) {
          if (!object(settings) || withProject && !projectDirs.includes(physical(project))) continue;
          addTable(settings.mcpServers, { kind: "claude", source, profile: label, scope: "local", file: registry, path: ["projects", project, "mcpServers"], managed: false, project });
        }
      }
      const settings = read(join(profile.dir, "settings.json"));
      const installed = read(join(profile.dir, "plugins", "installed_plugins.json"));
      const enabled = object(settings?.enabledPlugins) ? settings.enabledPlugins : {};
      const plugins = object(installed?.plugins) ? installed.plugins : {};
      for (const [id, on] of Object.entries(enabled)) {
        if (on !== true || !Array.isArray(plugins[id])) continue;
        for (const plugin of plugins[id]) {
          if (!object(plugin) || typeof plugin.installPath !== "string") continue;
          const project = typeof plugin.projectPath === "string" ? physical(plugin.projectPath) : undefined;
          if (project && withProject && !projectDirs.includes(project)) continue;
          const folder = plugin.installPath;
          const file = join(folder, ".mcp.json");
          const data = read(file);
          const prefix = "plugin_" + id.split("@")[0] + "_";
          if (data) addTable(data.mcpServers ?? data, { kind: "claude", source, profile: label, scope: "plugin", file, path: data.mcpServers ? ["mcpServers"] : [], managed: true, ...(project && { project }) }, folder, prefix);
          for (const manifest of [join(folder, ".claude-plugin", "plugin.json"), join(folder, "plugin.json")]) {
            const definition = read(manifest)?.mcpServers;
            if (typeof definition === "string") {
              const serverFile = resolve(folder, definition);
              const table = read(serverFile);
              if (table) addTable(table.mcpServers ?? table, { kind: "claude", source, profile: label, scope: "plugin", file: serverFile, path: table.mcpServers ? ["mcpServers"] : [], managed: true, ...(project && { project }) }, folder, prefix);
            } else addTable(definition, { kind: "claude", source, profile: label, scope: "plugin", file: manifest, path: ["mcpServers"], managed: true, ...(project && { project }) }, folder, prefix);
          }
        }
      }
    }
  }
  const managedFile = process.platform === "darwin" ? "/Library/Application Support/ClaudeCode/managed-mcp.json" : process.platform === "win32" ? join(process.env.ProgramFiles || "C:\\Program Files", "ClaudeCode", "managed-mcp.json") : "/etc/claude-code/managed-mcp.json";
  if (existsSync(managedFile)) {
    const managed = read(managedFile);
    for (const profile of agents.find(agent => agent.agent === "claude")?.profiles ?? []) {
      const source = physical(profile.dir) === physical(homes.claude) ? "claude" : "claude@" + profile.id;
      addTable(managed?.mcpServers, { kind: "claude", source, profile: "claude@" + profile.id, scope: "managed", file: managedFile, path: ["mcpServers"], managed: true });
    }
  }
  const projectMcporterFiles = withProject ? projectDirs.flatMap(folder => ["mcporter.json", "mcporter.jsonc"].map(name => join(folder, "config", name))) : [];
  const mcporterFiles = process.env.MCPORTER_CONFIG ? [resolve(process.env.MCPORTER_CONFIG)] : [
    ...[join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "mcporter"), join(homedir(), ".mcporter")].flatMap(folder => ["mcporter.json", "mcporter.jsonc"].map(name => join(folder, name))),
    ...projectMcporterFiles,
  ];
  const projectMcporterOwners = new Map(projectDirs.flatMap(folder => ["mcporter.json", "mcporter.jsonc"].map(name => [physical(join(folder, "config", name)), folder])));
  for (const file of [...new Set(mcporterFiles.map(physical))]) {
    const project = withProject ? projectMcporterOwners.get(file) : undefined;
    fileTable(file, "mcporter", "mcporter", "mcporter", project ? "project" : "user", project);
  }
  if (withProject) {
    for (const project of projectDirs) {
      fileTable(join(project, ".mcp.json"), "claude", "claude", "claude@project", "project", project);
      fileTable(join(project, ".cursor", "mcp.json"), "cursor", "cursor", "cursor@project", "project", project);
      fileTable(join(project, ".codex", "config.toml"), "codex", "codex", "codex@project", "project", project);
      for (const name of ["opencode.json", "opencode.jsonc"]) fileTable(join(project, name), "opencode", "opencode", "opencode@project", "project", project);
      if (piTrusts(homes.pi, project)) fileTable(join(project, ".pi", "mcp.json"), "pi", "pi", "pi@project", "project", project);
    }
  }
  return { agents, registrations, warnings, get mcporter() { return mcporter ??= mcporterState(); } };
}

export function discoveryReport(options: { project?: boolean; versions?: boolean } = {}) {
  const inventory = configurationInventory({ ...options, versions: options.versions ?? true });
  const groups = new Map<string, Registration[]>();
  for (const registration of inventory.registrations) {
    const rows = groups.get(registration.name) ?? [];
    rows.push(registration);
    groups.set(registration.name, rows);
  }
  const agents = inventory.agents.map(agent => ({
    ...agent,
    profiles: agent.profiles.map(profile => ({
      ...profile,
      mcp: [...new Set(inventory.registrations.filter(registration => registration.profile === agent.agent + "@" + profile.id).map(registration => registration.name))],
    })),
  }));
  const mcp = [...groups].map(([name, rows]) => ({
    name,
    conflict: new Set(rows.map(row => row.fingerprint)).size > 1,
    defs: rows.map(({ entry, ...registration }) => {
      const url = entry.baseUrl ?? entry.url;
      let host: string | undefined;
      if (typeof url === "string") {
        try { host = new URL(url).hostname; } catch {}
      }
      return {
        ...registration,
        source: registration.scope,
        registration: registration.source,
        transport: url ? "http" : "stdio",
        ...(host && { host }),
        ...(typeof entry.command === "string" && { command: basename(entry.command) }),
      };
    }),
  }));
  return { agents, mcporter: inventory.mcporter, mcp, warnings: inventory.warnings, windowsProfiles: windowsProfilesInWsl() };
}
