// Where sk keeps its own files and where each agent keeps its skills. Every
// path comes from an environment variable or the platform's convention:
// XDG folders on Linux and macOS, %APPDATA% and %LOCALAPPDATA% on Windows.
import { homedir } from "node:os";
import { join } from "node:path";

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

// Each agent's own config folder, as that agent resolves it.
export const agentHomes = () => ({
  claude: env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
  codex: env.CODEX_HOME || join(homedir(), ".codex"),
  opencode: join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode"),
  cursor: join(homedir(), ".cursor"),
  // ~/.agents/skills, which Codex, OpenCode and Cursor all read.
  shared: join(homedir(), ".agents"),
});
