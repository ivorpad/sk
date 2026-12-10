// Where sk keeps its own files and where each agent keeps its skills. sk's
// files live in one folder, ~/.sk ($SK_HOME). A user who sets the XDG
// variables gets the XDG layout for that kind of file instead:
// $XDG_CONFIG_HOME/sk, $XDG_STATE_HOME/sk, $XDG_DATA_HOME/sk.
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, realpathSync } from "node:fs";

const env = process.env;
const windows = process.platform === "win32";

// The folder OpenHands keeps across upgrades (~/.openhands, mounted from the
// host), when sk runs inside an OpenHands container. A conversation's shell has
// OH_PERSISTENCE_DIR; a docker exec into the container has only the build
// variables, so then ~/.openhands must exist. Everything else in the container
// is replaced when OpenHands is upgraded.
export function openhandsDir() {
  const dir = env.OH_PERSISTENCE_DIR || (env.OPENHANDS_BUILD_GIT_SHA || env.OH_CONVERSATIONS_PATH ? join(homedir(), ".openhands") : "");
  return dir && existsSync(dir) ? dir : undefined;
}

// sk's one folder: $SK_HOME, else ~/.sk, or <openhands>/sk inside OpenHands so it survives an upgrade.
export const skHome = () => {
  const openhands = env.SK_HOME ? undefined : openhandsDir();
  return env.SK_HOME || (openhands ? join(openhands, "sk") : join(homedir(), ".sk"));
};
// $XDG_<kind>_HOME/sk when the user set it, else sk's folder.
const folder = (xdg: string) => {
  const directory = env[xdg];
  return directory ? join(directory, "sk") : skHome();
};

// What the user wants (sources, agents, menu, skills): $SK_MANIFEST, else config.json.
export const manifestPath = () => env.SK_MANIFEST || join(folder("XDG_CONFIG_HOME"), "config.json");
// What sk did on this machine (state.json, usage.jsonl, sessions/): $SK_STATE, else sk's folder.
export const stateDir = () => env.SK_STATE || folder("XDG_STATE_HOME");
// Checkouts of git sources and Code Mode packages: $SK_DATA, else sk's folder.
export const dataDir = () => env.SK_DATA || folder("XDG_DATA_HOME");

// Resolve symlinks even when the last part of a destination does not exist yet.
export function physicalPath(file: string) {
  const absolute = resolve(file);
  let parent = absolute;
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
  return join(realpathSync(parent), relative(parent, absolute));
}

// Each agent's own config folder, as that agent resolves it.
export const agentNames = ["claude", "codex", "opencode", "cursor", "copilot", "grok", "pi"] as const;
// Without "agents" in the manifest sync serves these. Pi is served only when named.
export const defaultAgentNames = ["claude", "codex", "opencode", "cursor", "copilot", "grok"] as const;
export type AgentName = (typeof agentNames)[number];
export type AgentTarget = { agent: AgentName; id: string; dir: string };
export type AgentSelection = readonly string[] | Record<string, Record<string, string>> | readonly AgentTarget[];

export const agentHomes = (target?: AgentTarget) => ({
  claude: env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
  codex: env.CODEX_HOME || join(homedir(), ".codex"),
  opencode: env.OPENCODE_CONFIG_DIR || join(env.XDG_CONFIG_HOME || (windows ? env.APPDATA || join(homedir(), "AppData", "Roaming") : join(homedir(), ".config")), "opencode"),
  cursor: join(homedir(), ".cursor"),
  copilot: env.COPILOT_HOME || join(homedir(), ".copilot"),
  grok: env.GROK_HOME || join(homedir(), ".grok"),
  pi: env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"),
  // ~/.agents/skills, which Codex, OpenCode, Cursor, Copilot, Grok and Pi all read.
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
  const input = selection ?? defaultAgentNames;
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

// The agents a setup receipt holds, plus any that "agents" names and it doesn't: one added since, such as Pi.
export function withNamedTargets(held: AgentTarget[], named?: AgentSelection): AgentTarget[] {
  const extra = named ? agentTargets(named).filter((t) => !held.some((h) => h.agent === t.agent && profileDirectory(h.dir) === t.dir)) : [];
  return [...held, ...extra];
}
