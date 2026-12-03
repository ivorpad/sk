import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse } from "smol-toml";
import { agentHomes, agentTargets, physicalPath, type AgentSelection } from "./paths.ts";

function vendorSkills(vendor: "cursor" | "claude", home: string) {
  const override = process.env["GROK_" + vendor.toUpperCase() + "_SKILLS_ENABLED"];
  if (override !== undefined) return !["false", "0", "off", "no", ""].includes(override.toLowerCase());
  try {
    const config = parse(readFileSync(join(home, "config.toml"), "utf8"));
    const compat = config.compat as Partial<Record<typeof vendor, { skills?: boolean }>> | undefined;
    return compat?.[vendor]?.skills !== false;
  } catch { return true; }
}

export const grokCursorSkills = (home = agentHomes().grok) => vendorSkills("cursor", home);
export const isGrokMenuHome = (home: string) => physicalPath(home) === physicalPath(join(homedir(), ".cursor"));
export const grokSkillRoots = (home: string) => [join(homedir(), ".agents", "skills"),
  ...(["claude", "cursor"] as const).filter(vendor => vendorSkills(vendor, home)).map(vendor => join(homedir(), "." + vendor, "skills"))];

export function sharedMenuTargets(selection?: AgentSelection) {
  return agentTargets(agentTargets(selection).map(target => target.agent === "grok"
    ? { agent: "cursor" as const, id: "default", dir: join(homedir(), ".cursor") }
    : target));
}

export function sharedMenuSelection(selection?: AgentSelection): AgentSelection | undefined {
  if (selection === undefined) return undefined;
  const targets = sharedMenuTargets(selection);
  return Array.isArray(selection) && selection.every(item => typeof item === "string")
    ? [...new Set(targets.map(target => target.agent))] : targets;
}
