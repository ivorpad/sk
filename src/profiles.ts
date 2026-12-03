import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, release, tmpdir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { agentHomes, agentNames, manifestPath } from "./paths.ts";
import type { AgentName } from "./paths.ts";

export { agentNames };
export type { AgentName };
export type Binary = { path: string; onPath: boolean; version: string | null };
export type AgentProfile = {
  agent: AgentName;
  id: string;
  dir: string;
  tier: "active" | "stub" | "new";
  ticked: boolean;
  lastUsed: string | null;
  skills: string[];
  readOnly?: boolean;
};
export type AgentDiscovery = { agent: AgentName; bin: Binary | null; profiles: AgentProfile[]; searched: string[] };
export type McporterState = {
  state: "ok" | "old" | "broken" | "missing";
  path: string | null;
  version: string | null;
  canImport: boolean;
  noOAuth: boolean;
  reason: string;
};

const programs: Record<AgentName, string[]> = {
  claude: ["claude"], codex: ["codex"], cursor: ["cursor-agent", "cursor"], opencode: ["opencode"], copilot: ["copilot"], grok: ["grok"], pi: ["pi"],
};
const home = () => homedir();
const windows = process.platform === "win32";
const normalized = (path: string) => {
  try { return realpathSync(path); } catch { return resolve(path); }
};
const directory = (path: string) => {
  try { return statSync(path).isDirectory(); } catch { return false; }
};

export function isWindowsProfilePath(path: string): boolean {
  if (process.platform !== "linux") return false;
  let current = resolve(path);
  while (!existsSync(current) && dirname(current) !== current) current = dirname(current);
  return /^\/mnt\/[a-z](?:\/|$)/i.test(normalized(current));
}

function agentProfileHome(agent: AgentName): string {
  return resolve(agentHomes()[agent]);
}

function defaultHome(agent: AgentName) {
  if (agent === "opencode") return join(process.env.XDG_CONFIG_HOME || (windows ? process.env.APPDATA || join(home(), "AppData", "Roaming") : join(home(), ".config")), "opencode");
  if (agent === "pi") return join(home(), ".pi", "agent");
  return join(home(), "." + agent);
}

function profileId(agent: AgentName, dir: string) {
  if (normalized(dir) === normalized(defaultHome(agent))) return "default";
  const prefix = agent === "opencode" ? "opencode" : "." + agent;
  const name = basename(dir);
  if (!name.startsWith(prefix + "-") && !name.startsWith(prefix + "_")) return "env";
  const suffix = name.slice(prefix.length + 1);
  const id = /^[a-z0-9][a-z0-9_-]*$/i.test(suffix) ? suffix
    : suffix.replace(/[^a-z0-9_-]+/gi, "-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, "");
  if (!id) return "profile-" + createHash("sha256").update(normalized(dir)).digest("hex").slice(0, 8);
  return id === "default" || id === "project" ? "profile-" + id : id;
}

export const activeProfileId = (agent: AgentName) => discoverProfiles(agent).find(profile => normalized(profile.dir) === normalized(agentProfileHome(agent)))?.id ?? profileId(agent, agentProfileHome(agent));

const systemLocations = () => process.env.SK_DISCOVERY_SYSTEM_PATHS !== "0";

function binaryNames(name: string) {
  return windows && !/\.(?:cmd|exe|bat)$/i.test(name) ? [name + ".exe", name + ".cmd", name] : [name];
}

function executable(path: string) {
  try {
    accessSync(path, windows ? constants.F_OK : constants.X_OK);
    return statSync(path).isFile();
  } catch { return false; }
}

function knownBins(npmPrefix?: string) {
  const h = home();
  const dirs = [join(h, ".local", "bin"), join(h, ".bun", "bin"), join(h, ".volta", "bin"), join(h, ".asdf", "shims"), join(h, ".local", "share", "mise", "shims")];
  const prefix = process.env.npm_config_prefix || process.env.NPM_CONFIG_PREFIX || npmPrefix;
  if (prefix) dirs.push(windows ? prefix : join(prefix, "bin"));
  if (windows && process.env.APPDATA) dirs.push(join(process.env.APPDATA, "npm"));
  if (systemLocations()) dirs.push(dirname(process.execPath), "/opt/homebrew/bin", "/usr/local/bin");
  return [...new Set(dirs)];
}

function candidates(names: string[], extra: string[], npmPrefix?: string) {
  const pathDirs = (process.env.PATH || "").split(delimiter).filter(Boolean);
  const onPath = pathDirs.flatMap(dir => names.flatMap(name => binaryNames(name).map(bin => resolve(dir, bin))));
  const known = knownBins(npmPrefix).flatMap(dir => names.flatMap(name => binaryNames(name).map(bin => join(dir, bin))));
  return [...new Set([...onPath, ...extra, ...known])].map(path => ({ path, onPath: onPath.includes(path) }));
}

function version(path: string) {
  const probe = mkdtempSync(join(tmpdir(), "sk-version-"));
  const config = join(probe, "config"), data = join(probe, "data"), state = join(probe, "state"), cache = join(probe, "cache"), temporary = join(probe, "tmp");
  for (const dir of [config, data, state, cache, temporary]) mkdirSync(dir);
  try {
    const result = spawnSync(path, ["--version"], { encoding: "utf8", timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true, cwd: probe,
      env: { ...process.env, HOME: probe, USERPROFILE: probe, XDG_CONFIG_HOME: config, XDG_DATA_HOME: data, XDG_STATE_HOME: state, XDG_CACHE_HOME: cache,
        CLAUDE_CONFIG_DIR: join(probe, ".claude"), CODEX_HOME: join(probe, ".codex"), OPENCODE_CONFIG_DIR: join(config, "opencode"), OPENCODE_CONFIG: join(config, "opencode.json"), CURSOR_CONFIG_DIR: join(probe, ".cursor"), GROK_HOME: join(probe, ".grok"), GROK_DISABLE_AUTOUPDATER: "1", COPILOT_HOME: join(probe, ".copilot"), COPILOT_CACHE_HOME: cache, COPILOT_AUTO_UPDATE: "false",
        APPDATA: config, LOCALAPPDATA: data, TMPDIR: temporary, TMP: temporary, TEMP: temporary, npm_config_cache: cache, npm_config_logs_max: "0", npm_config_update_notifier: "false" } });
    const output = result.stdout || "";
    const parsed = output.match(/(?:^|\s)v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/)?.[1] ?? null;
    return { result, parsed };
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
}

const npmPrefixes = new Map<string, string | undefined>();

function npmGlobalPrefix() {
  const npm = candidates(["npm"], []).find(item => executable(item.path));
  if (!npm) return undefined;
  const st = statSync(npm.path);
  const key = [home(), process.env.PATH, process.env.SK_DISCOVERY_SYSTEM_PATHS, npm.path, st.dev, st.ino, st.size, st.mtimeMs].join("\n");
  if (npmPrefixes.has(key)) return npmPrefixes.get(key);
  const cache = mkdtempSync(join(tmpdir(), "sk-npm-prefix-"));
  try {
    const result = spawnSync(npm.path, ["prefix", "-g"], { encoding: "utf8", timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true,
      env: { ...process.env, npm_config_cache: cache, npm_config_logs_max: "0", npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" } });
    const output = result.stdout?.trim();
    const prefix = result.status === 0 && output && isAbsolute(output) && !output.includes("\n") ? output : undefined;
    npmPrefixes.set(key, prefix);
    return prefix;
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

function launchNames() {
  try {
    const data: unknown = JSON.parse(readFileSync(manifestPath(), "utf8"));
    if (data && typeof data === "object" && "launch" in data && data.launch && typeof data.launch === "object") return data.launch as Record<string, unknown>;
  } catch {}
  return {};
}

function installedBinary(agent: AgentName, probe: boolean, launch: unknown, npmPrefix?: string) {
  const h = home();
  const extra: Record<AgentName, string[]> = {
    claude: [join(h, ".claude", "local", windows ? "claude.exe" : "claude")],
    codex: [],
    cursor: systemLocations() && process.platform === "darwin" ? ["/Applications/Cursor.app/Contents/Resources/app/bin/cursor"] : windows && process.env.LOCALAPPDATA ? [join(process.env.LOCALAPPDATA, "Programs", "cursor", "resources", "app", "bin", "cursor.cmd")] : [],
    opencode: [join(h, ".opencode", "bin", windows ? "opencode.exe" : "opencode")],
    copilot: [],
    grok: [join(h, ".grok", "bin", windows ? "grok.exe" : "grok")],
    pi: [],
  };
  const names = typeof launch === "string" && launch ? [launch] : programs[agent];
  const choices = typeof launch === "string" && /[/\\]/.test(launch)
    ? [{ path: resolve(launch.replace(/^~(?=[/\\])/, h)), onPath: false }]
    : candidates(names, typeof launch === "string" ? [] : extra[agent], npmPrefix);
  const found = choices.find(item => executable(item.path));
  const probed = found && probe ? version(found.path) : null;
  const bin = found ? { ...found, version: probed?.result.status === 0 ? probed.parsed : null } : null;
  return { bin, searched: choices.map(item => item.path) };
}

export function findAgentBinary(agent: AgentName, versions = false): Binary | null {
  return installedBinary(agent, versions, launchNames()[agent], npmGlobalPrefix()).bin;
}

function profileMarker(agent: AgentName, dir: string, id: string) {
  if (agent === "claude") return existsSync(id === "default" ? join(home(), ".claude.json") : join(dir, ".claude.json"));
  if (agent === "codex" || agent === "grok") return ["config.toml", "auth.json"].some(name => existsSync(join(dir, name)));
  if (agent === "cursor") return ["cli-config.json", "mcp.json"].some(name => existsSync(join(dir, name)));
  if (agent === "copilot") return ["config.json", "settings.json", "session-state"].some(name => existsSync(join(dir, name)));
  if (agent === "pi") return ["settings.json", "auth.json", "mcp.json", "trust.json"].some(name => existsSync(join(dir, name)));
  return ["opencode.json", "opencode.jsonc"].some(name => existsSync(join(dir, name)));
}

function namesIn(dir: string) {
  try { return readdirSync(dir).sort(); } catch { return []; }
}

export function discoverProfiles(agent: AgentName, installed = false, now = Date.now()): AgentProfile[] {
  const base = defaultHome(agent);
  const active = agentProfileHome(agent);
  const prefix = agent === "opencode" ? "opencode" : "." + agent;
  const siblings = agent === "cursor" || agent === "pi" ? [] : namesIn(dirname(base)).filter(name => name.startsWith(prefix + "-") || name.startsWith(prefix + "_")).map(name => join(dirname(base), name));
  const isLink = (path: string) => {
    try { return Number(lstatSync(path).isSymbolicLink()); } catch { return 1; }
  };
  siblings.sort((a, b) => isLink(a) - isLink(b));
  const paths = [...new Set([base, active, ...siblings])];
  const seen = new Set<string>();
  const profiles = paths.flatMap(dir => {
    const real = normalized(dir);
    if (seen.has(real)) return [];
    seen.add(real);
    const id = profileId(agent, dir);
    const marker = profileMarker(agent, dir, id);
    const isActive = real === normalized(active);
    if (!marker && !(installed && (id === "default" || isActive))) return [];
    if (!marker && directory(dir) && id !== "default" && !isActive) return [];
    const files = ["history.jsonl", "sessions", "projects", "auth.json", ".claude.json", "mcp.json", "cli-config.json", "config.toml", "opencode.json", "opencode.jsonc"];
    const timestamps = files.flatMap(file => {
      const path = agent === "claude" && id === "default" && file === ".claude.json" ? join(home(), file) : join(dir, file);
      try { return [statSync(path).mtimeMs]; } catch { return []; }
    });
    const last = timestamps.length ? Math.max(...timestamps) : null;
    const used = agent === "claude" ? ["projects", "history.jsonl"].some(name => existsSync(join(dir, name))) : agent === "codex" ? ["sessions", "auth.json"].some(name => existsSync(join(dir, name))) : true;
    const tier = !marker ? "new" : used ? "active" : "stub";
    const readOnly = isWindowsProfilePath(dir);
    const ticked = installed && !readOnly && (id === "default" || tier === "active" && last !== null && now - last < 90 * 86400000);
    const skills = namesIn(join(dir, "skills")).filter(name => !name.startsWith(".") && existsSync(join(dir, "skills", name, "SKILL.md")));
    return [{ agent, id, dir, tier, ticked, lastUsed: last === null ? null : new Date(last).toISOString(), skills, ...(readOnly && { readOnly: true }) } satisfies AgentProfile];
  });
  for (const [id, matches] of Map.groupBy(profiles, profile => profile.id)) {
    const rank = (profile: AgentProfile) => basename(profile.dir) === prefix + "-" + id ? 0 : basename(profile.dir) === prefix + "_" + id ? 1 : 2;
    matches.sort((a, b) => rank(a) - rank(b) || a.dir.localeCompare(b.dir));
    for (const profile of matches.slice(1)) profile.id = id + "-" + createHash("sha256").update(normalized(profile.dir)).digest("hex").slice(0, 8);
  }
  return profiles;
}

export function discoverAgents(options: { versions?: boolean; now?: number } = {}): AgentDiscovery[] {
  const probe = options.versions !== false;
  const launch = launchNames();
  const prefix = npmGlobalPrefix();
  return agentNames.map(agent => {
    const found = installedBinary(agent, probe, launch[agent], prefix);
    return { agent, ...found, profiles: discoverProfiles(agent, found.bin !== null, options.now) };
  });
}

let cachedPorter: { environment: string; fingerprint: string; value: McporterState } | undefined;

export function mcporterState(): McporterState {
  const environment = [home(), process.env.PATH, process.env.APPDATA, process.env.npm_config_prefix, process.env.NPM_CONFIG_PREFIX, process.env.SK_DISCOVERY_SYSTEM_PATHS].join("\n");
  if (cachedPorter?.environment === environment && cachedPorter.value.path) {
    try {
      const st = statSync(cachedPorter.value.path);
      if (cachedPorter.fingerprint === [st.dev, st.ino, st.size, st.mtimeMs].join(":")) return cachedPorter.value;
    } catch {}
  }
  const found = candidates(["mcporter"], [], npmGlobalPrefix()).find(item => executable(item.path));
  const empty = { path: null, version: null, canImport: false, noOAuth: false };
  if (!found) return { state: "missing", ...empty, reason: "mcporter is missing; install with npm i -g mcporter" };
  const { result, parsed } = version(found.path);
  if (result.error || result.status !== 0 || !parsed || !/^\d+\.\d+\.\d+/.test(parsed)) return {
    state: "broken", ...empty, path: found.path, version: parsed,
    reason: (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT" ? "mcporter --version timed out" : result.status === 0 ? "mcporter --version did not report a version" : "mcporter --version exited " + (result.status ?? result.signal ?? "with an error"),
  };
  const [major, minor] = parsed.split(".").map(Number);
  const canImport = major > 0 || minor >= 4;
  const noOAuth = major > 0 || minor >= 12;
  const value: McporterState = { state: noOAuth ? "ok" : "old", path: found.path, version: parsed, canImport, noOAuth,
    reason: noOAuth ? "discovery and --no-oauth supported" : canImport ? "mcporter needs 0.12.0 for --no-oauth; upgrade with npm i -g mcporter" : "mcporter needs 0.4.0 for import; upgrade with npm i -g mcporter" };
  const st = statSync(found.path);
  cachedPorter = { environment, fingerprint: [st.dev, st.ino, st.size, st.mtimeMs].join(":"), value };
  return value;
}

export function windowsProfilesInWsl(): { dir: string; readOnly: true; reason: string }[] {
  if (process.platform !== "linux" || !/microsoft/i.test(release()) && !process.env.WSL_DISTRO_NAME) return [];
  return namesIn("/mnt/c/Users").filter(name => !["Public", "Default", "Default User", "All Users"].includes(name)).flatMap(name => {
    const dir = join("/mnt/c/Users", name);
    return directory(dir) && [".claude", ".codex", ".cursor", ".copilot", ".config/opencode", "AppData/Roaming/opencode", "AppData/Local/opencode"].some(folder => directory(join(dir, folder))) ? [{ dir, readOnly: true as const, reason: "Windows agents, set up from Windows" }] : [];
  });
}
