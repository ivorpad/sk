// What `sk link` tells the model in an agent other than Claude Code: how that
// agent's own skill tool loads the library skill. Each agent marks the shells
// it runs: COPILOT_CLI, OPENCODE, CODEX_THREAD_ID, CURSOR_AGENT. Claude Code
// (CLAUDECODE) and a shell no agent marked keep link's copy for the Skill tool.
// Returns undefined for those, and the lines to print otherwise.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { skCommand } from "./distribution.ts";
import { codexEntry } from "./codex-names.ts";
import { flagOn } from "./copilot-skills.ts";
import { skillUri } from "./mcp-skills.ts";
import { menuLabel, real, type MenuSkill } from "./menu-files.ts";
import { ours, readJsonc } from "./menu.ts";
import { openCodeKey, openCodeMenu } from "./menu.ts";
import { agentHomes } from "./paths.ts";

export type NativeAgent = "copilot" | "opencode" | "codex" | "cursor";
export function callingAgent(env = process.env): NativeAgent | undefined {
  if (env.CLAUDECODE) return undefined;
  if (env.COPILOT_CLI) return "copilot";
  if (env.OPENCODE) return "opencode";
  if (env.CODEX_THREAD_ID) return "codex";
  if (env.CURSOR_AGENT) return "cursor";
  return undefined;
}

// skill is the library skill, or undefined for a folder or a registry skill.
export function nativeLoad(agent: NativeAgent, skill: MenuSkill | undefined, target: string, dir: string, env = process.env) {
  const text = [`Load it as text instead: ${skCommand()} use ${target}`];
  const files = `Its other files are in ${real(dir)}: run its scripts and read its references from there.`;
  if (!skill) return [`${target} is not in the library, so this agent's skill tool has no entry for it.`, ...text];
  const homes = agentHomes();
  if (agent === "copilot") {
    const server = readJsonc(join(homes.copilot, "mcp-config.json"))?.mcpServers?.sk;
    if (!server || !ours(server)) return [`Copilot loads library skills from sk's MCP server, which ${join(homes.copilot, "mcp-config.json")} doesn't register: run ${skCommand()} sync.`, ...text];
    if (!flagOn(env)) return ["This Copilot session started without MCP_SKILLS in COPILOT_CLI_ENABLED_FEATURE_FLAGS, so its skill tool can't load from sk; a new terminal after sk sync has it.", ...text];
    return [`Call the skill tool with server "sk" and uri "${skillUri(skill)}". Copilot asks the user to allow the load.`, files];
  }
  if (agent === "opencode") {
    const id = openCodeKey(skill);
    if (!existsSync(join(openCodeMenu(homes).root, id, "SKILL.md"))) return [`OpenCode has no library entry ${id}: run ${skCommand()} sync, then start a new session.`, ...text];
    return [`Call the skill tool with id "${id}".`];
  }
  if (agent === "codex") {
    const file = codexEntry(homes.codex, skill);
    if (!existsSync(file)) return [`Codex has no library entry for ${menuLabel(skill)}: run ${skCommand()} sync.`, ...text];
    return [`Read ${file} and follow it as the skill ${menuLabel(skill)}. Its base directory is ${dirname(file)}: resolve its relative paths from there.`];
  }
  return [`This agent's model has no skill tool that loads ${menuLabel(skill)}.`, ...text];
}

export function printNativeLoad(skill: MenuSkill | undefined, target: string, dir: string) {
  for (const line of nativeLoad(callingAgent() as NativeAgent, skill, target, dir)) console.log(line);
  return 0;
}
