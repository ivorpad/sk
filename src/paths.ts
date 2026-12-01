// Where sk keeps its own files and where each agent keeps its skills. Every
// path comes from an environment variable or the platform's convention:
// XDG folders on Linux and macOS, %APPDATA% and %LOCALAPPDATA% on Windows.
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, realpathSync } from "node:fs";

const env = process.env;
const windows = process.platform === "win32";

// $XDG_<kind>_HOME/sk, else the platform's default for that kind of file.
function base(xdg: string, unix: string[], win: [string | undefined, string, string?]) {
  const directory = env[xdg];
  if (directory) return join(directory, "sk");
  if (windows) return join(win[0] || join(homedir(), "AppData", win[1]), "sk", win[2] ?? "");
  return join(homedir(), ...unix, "sk");
}

// The manifest: $SK_MANIFEST, else manifest.json in the config folder.
export const manifestPath = () => env.SK_MANIFEST || join(base("XDG_CONFIG_HOME", [".config"], [env.APPDATA, "Roaming"]), "manifest.json");
// receipts.jsonl, usage.jsonl, sync.json: $SK_STATE, else the state folder.
export const stateDir = () => env.SK_STATE || base("XDG_STATE_HOME", [".local", "state"], [env.LOCALAPPDATA, "Local", "state"]);
// Checkouts of git sources: $SK_DATA, else the data folder.
export const dataDir = () => env.SK_DATA || base("XDG_DATA_HOME", [".local", "share"], [env.LOCALAPPDATA, "Local", "data"]);

// Resolve symlinks even when the last part of a destination does not exist yet.
export function physicalPath(file: string) {
  const absolute = resolve(file);
  let parent = absolute;
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
  return join(realpathSync(parent), relative(parent, absolute));
}

// Each agent's own config folder, as that agent resolves it.
export const agentNames = ["claude", "codex", "opencode", "cursor"] as const;
export type AgentName = (typeof agentNames)[number];
export type AgentTarget = { agent: AgentName; id: string; dir: string };
export type AgentSelection = readonly string[] | Record<string, Record<string, string>> | readonly AgentTarget[];

export const agentHomes = (target?: AgentTarget) => ({
  claude: env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
  codex: env.CODEX_HOME || join(homedir(), ".codex"),
  opencode: env.OPENCODE_CONFIG_DIR || join(env.XDG_CONFIG_HOME || (windows ? env.APPDATA || join(homedir(), "AppData", "Roaming") : join(homedir(), ".config")), "opencode"),
  cursor: join(homedir(), ".cursor"),
  // ~/.agents/skills, which Codex, OpenCode and Cursor all read.
  shared: join(homedir(), ".agents"),
  ...(target && { [target.agent]: target.dir }),
});

function profileDirectory(path: string) {
  const expanded = path === "~" ? homedir() : path.startsWith("~/") || path.startsWith("~\\") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(expanded)) throw Error("agent profile directory must be absolute: " + path);
  try { return realpathSync(expanded); } catch { return resolve(expanded); }
}

export function agentTargets(selection?: AgentSelection): AgentTarget[] {
  const homes = agentHomes();
  const input = selection ?? agentNames;
  const targets: AgentTarget[] = [];
  const add = (agent: string, id: string, dir: unknown) => {
    if (!agentNames.includes(agent as AgentName)) throw Error('"agents" names ' + agent + "; sync knows " + agentNames.join(", "));
    if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) throw Error("invalid agent profile id: " + id);
    if (typeof dir !== "string") throw Error("agent profile directory must be a string");
    const target = { agent: agent as AgentName, id, dir: profileDirectory(dir) };
    if (!targets.some(old => old.agent === agent && old.dir === target.dir)) targets.push(target);
  };
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") add(item, "default", homes[item as AgentName]);
      else if (item && typeof item === "object") add(item.agent, item.id, item.dir);
      else throw Error('"agents" must list agent names or physical profiles');
    }
  } else {
    for (const [agent, profiles] of Object.entries(input)) {
      if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) throw Error('"agents".' + agent + " must map profile ids to directories");
      for (const [id, dir] of Object.entries(profiles)) add(agent, id, dir);
    }
  }
  return targets;
}

export const selectedAgentNames = (selection?: AgentSelection) => [...new Set(agentTargets(selection).map(target => target.agent))];
