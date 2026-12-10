// Copilot CLI loads a library skill the model asked for through its own skill
// tool, from sk's MCP server (`sk mcp --skills`, mcp-skills.ts). Two things
// make that work, and sync keeps both with the menu:
// - sk's server in <copilot home>/mcp-config.json, as sk. It lists no skill
//   and no tool, so it adds nothing to the model's context.
// - Copilot's MCP skills behind its rollout flag: COPILOT_CLI_ENABLED_FEATURE_FLAGS
//   has to name MCP_SKILLS in the environment Copilot starts in. Sync writes a
//   marked block that adds it to the shell's startup file, and takes the block
//   out with the menu. Copilot asks the user to allow each load.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cliPath, nodePath } from "./distribution.ts";
import { library } from "./library.ts";
import type { MenuOptions } from "./menu-files.ts";
import { ours, readJsonc } from "./menu.ts";
import { manifestPath } from "./paths.ts";

export const MCP_SKILLS = "MCP_SKILLS";
export const copilotServer = () => ({
  type: "local",
  command: nodePath(),
  args: ["--max-semi-space-size=1", cliPath, "mcp", "--skills"],
  env: { SK_MANIFEST: manifestPath(), SKILLS_HOME: library },
  tools: ["*"],
});

// Whether this environment has Copilot's MCP skills on.
export const flagOn = (env = process.env) => (env.COPILOT_CLI_ENABLED_FEATURE_FLAGS ?? "").split(",").map((f) => f.trim()).includes(MCP_SKILLS);

const START = "# >>> sk: Copilot CLI loads library skills through MCP >>>";
const END = "# <<< sk <<<";
const BLOCK = [
  START,
  `case ",$COPILOT_CLI_ENABLED_FEATURE_FLAGS," in *,${MCP_SKILLS},*) ;; *) export COPILOT_CLI_ENABLED_FEATURE_FLAGS="\${COPILOT_CLI_ENABLED_FEATURE_FLAGS:+$COPILOT_CLI_ENABLED_FEATURE_FLAGS,}${MCP_SKILLS}" ;; esac`,
  END,
].join("\n");
const marked = new RegExp(`\\n?${START.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&")}[\\s\\S]*?${END}\\n?`);

// The file every shell of the user's kind reads at start: zsh reads ~/.zshenv
// even when not interactive; bash reads ~/.bashrc in a terminal.
export function startupFile(shell = process.env.SHELL ?? "", home = homedir()) {
  if (process.platform === "win32") return undefined;
  if (shell.endsWith("zsh")) return join(home, ".zshenv");
  if (shell.endsWith("bash")) return join(home, ".bashrc");
  return undefined;
}

function flagBlock(on: boolean, { dry }: MenuOptions) {
  const verb = dry ? "would" : "did";
  const file = startupFile();
  const now = file && existsSync(file) ? readFileSync(file, "utf8") : "";
  const has = marked.test(now);
  if (!file) {
    if (!on) return [];
    const how = process.platform === "win32" ? `setx COPILOT_CLI_ENABLED_FEATURE_FLAGS ${MCP_SKILLS}` : `export COPILOT_CLI_ENABLED_FEATURE_FLAGS=${MCP_SKILLS}`;
    return flagOn() ? [] : [`Copilot loads library skills the model asks for once COPILOT_CLI_ENABLED_FEATURE_FLAGS names ${MCP_SKILLS} where it starts: ${how}`];
  }
  if (on === has) return [];
  if (!dry) writeFileSync(file, on ? `${now}${now && !now.endsWith("\n") ? "\n" : ""}${BLOCK}\n` : now.replace(marked, "\n").replace(/\n+$/, "\n").replace(/^\n$/, ""));
  return [on ? `${verb} add ${MCP_SKILLS} to COPILOT_CLI_ENABLED_FEATURE_FLAGS in ${file}, so Copilot loads library skills the model asks for (open a new terminal)` : `${verb} take sk's ${MCP_SKILLS} block out of ${file}`];
}

// Called by menu sync for each Copilot profile.
export function copilotSkills(home: string, on: boolean, options: MenuOptions) {
  if (options.unattended) return [];
  const verb = options.dry ? "would" : "did";
  const file = join(home, "mcp-config.json");
  const config = readJsonc(file) ?? {};
  const current = config.mcpServers?.sk;
  const want = copilotServer();
  const said: string[] = [];
  if (!on) {
    if (current && ours(current)) {
      delete config.mcpServers.sk;
      if (!options.dry) writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
      said.push(`${verb} take sk's MCP server out of ${file}`);
    }
    return [...said, ...flagBlock(false, options)];
  }
  if (current && !ours(current)) return [`${file} has an MCP server named sk that is not sk's, so Copilot can't load library skills from sk; rename it or remove it`];
  if (JSON.stringify(current) !== JSON.stringify(want)) {
    if (!options.dry) writeFileSync(file, JSON.stringify({ ...config, mcpServers: { ...config.mcpServers, sk: want } }, null, 2) + "\n");
    said.push(`${verb} ${current ? "update" : "add"} sk's MCP server in ${file}: Copilot's model loads a library skill it finds with sk find through its own skill tool`);
  }
  return [...said, ...flagBlock(true, options)];
}
