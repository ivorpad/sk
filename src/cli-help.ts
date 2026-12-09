type Page = [description: string, operands?: string, details?: string];

const cliConfirmation = "Before saving a CLI step, show the user the command and where their input goes (arguments or stdin). Ask whether to run it directly or ask for confirmation each time. Use their answer, including a preference they already gave for this step. In a script, put --confirmation direct or --confirmation ask after each --cli command.";

const pages: Record<string, Page> = {
  help: ["Show help for one command", "[command...]", "Use sk help all for the full command list."],
  setup: ["Connect a library to your agents", "", "In a terminal, run sk setup and press Enter to use the detected profiles and an empty library. In a pipe, choose a library above. Use --agent PROFILE[,PROFILE] to select profiles. Use --telemetry off|local|<endpoint> to choose where usage records go; it asks in a terminal and records nothing by default. In a terminal it also asks whether sk find should rank with TypeSafe Jev (sk ranking), which is off by default. Setup writes the manifest, links sk into each agent, installs its hooks, registers sk's MCP server in Claude Code and lists the library in each agent's menu. sk uninstall undoes it."],
  "setup empty": ["Start with an empty library", "", "Uses ~/.skills, or SKILLS_HOME. Existing agent skills stay in place."],
  "setup adopt": ["Move existing agent skills into the library", "", "Originals get private backups. For conflicting copies, choose in a terminal or pass --resolve NAME=both|newest|skip."],
  "setup dir": ["Use a local skills folder", "<path>"],
  "setup repo": ["Use a Git repository as the library", "<url>", "Git is required for a repository library. Use --ref REF to select a branch or tag."],
  find: ["Search for a skill", "<words...>", "Searches your library. Add --registry to search skills.sh too, which sends your words there. Use --json for local results as JSON. Local results are ranked by keyword, or with TypeSafe Jev once sk ranking jev turns it on. --jev uses Jev for one search, --keyword skips it, and --context TEXT adds a task constraint for Jev."],
  ranking: ["Show or choose how sk find ranks local skills", "[jev [--credential env:NAME|keychain:SERVICE|op://…] | keyword]", "Keyword is the default. jev sends each search's query and your skills' names and descriptions to TypeSafe, and reads the key from env:TYPESAFE_API_KEY. --credential reads it from another variable, the macOS Keychain or 1Password instead. Without a key, sk find warns and ranks by keyword. sk setup asks about this too."],
  use: ["Load a skill for this request", "<skill>", "Pass a name, category/name, folder or owner/repo@skill. Use --out to save the complete prompt and get its path. Read supporting files from the directory in the prompt."],
  add: ["Install a skill or save a task", "<name>...", "Pass a library skill, bundle, ./folder or owner/repo@skill. A repository alone opens a picker in a terminal and lists choices in a pipe. A bare name prefers your library. Use a full name such as juniper:qa:reframe for a configured source. Use --skill NAME for multiple repository entries, or --all for every one and --tier TIER for placement. Refresh an import with sk update NAME.\n\nIn a terminal, an unused group:name opens the personal task editor. To supply steps directly, use sk add <task> with --tool, --cli, or --script. " + cliConfirmation + "\n\nTo run the single CLI step in an existing task directly, use sk add betterdisplay:displays --confirmation direct. Use --confirmation ask to ask on each run. See sk codemode add --help for bindings and examples."],
  run: ["Run a saved task or executable library skill", "<task> [args...]", "Project tasks run in their project. Personal tasks from ~/.sk/config.json run anywhere, including group:name tasks. Positional words become input text. Use -- before literal arguments or --args JSON for structured input. A CLI step saved as direct runs without --confirm. For a step that asks, review the command and pass --confirm TOKEN for that run. CLI tokens are task.step1, task.step2, and so on. MCP tokens are server.tool or source:server.tool. Use the exact token printed by the error."],
  check: ["Verify an executable skill's MCP tools and command requirements", "<skill>", "Prints ready only when every requirement holds. Otherwise it names the requirement with SK_REQUIREMENT_MISSING or SK_REQUIREMENT_UNVERIFIED, or SK_SCHEMA_DRIFT server.tool when a used tool's input schema changed."],
  doctor: ["Check agent integration", "[command]", "With no subcommand, check native picker and hook status. Add --json for machine-readable results."],
  "doctor discover": ["List binaries, profiles and MCP registrations", "", "Use --json for the inventory. Discovery reads configurations without launching their MCP servers."],
  "doctor skill": ["Check native picker and hook evidence for a skill", "<name>", "Use --json for machine-readable results."],
  skill: ["Read or install the guide for coding agents", "[command]"],
  "skill show": ["Print the agent guide from this installation"],
  "skill write": ["Write the loader skill into a folder", "<folder>", "An edited or foreign entry requires --force to replace."],
  codemode: ["Manage saved tasks and MCP tools", "<command>"],
  "codemode add": ["Create or edit a saved task", "<task>", `Open the task editor in a terminal. In a pipe, specify the steps.
  sk codemode add person --tool codex:people.lookup
  sk codemode add <task> --from <source> --tool <name>
  sk codemode add <task> --from <package@version> --tool <name>
A group:name task goes in ~/.sk/config.json (or SK_MANIFEST) and runs anywhere. Plain names go in the project's .sk.json by default. Use --personal for a personal task with a plain name, or --skill to write an executable skill to your library.

Repeat --tool SERVER.TOOL, --script FILE.ts#export, or --cli PROGRAM ARG... in execution order. CLI steps run argv directly. A script exports a default function or the named export after #. Scripts run without network, filesystem, environment, or host command access.

${cliConfirmation}

Use --bindings JSON to map one-based step numbers to inputs. Paths are input, step1, step2, and optional .field selectors. An array supplies separate script arguments. For example:
  sk add betterdisplay:help --cli betterdisplaycli help --confirmation ask --script ./filter.ts --bindings '{"2":["input","step1"]}'
This calls filter.ts's default export as (query, help). A CLI binding supplies stdin. Without a binding, a step receives the previous result. CLI stdout is parsed as JSON when valid, otherwise a string.

--cli arguments are fixed argv. For dynamic arguments, use named calls in the manifest, for example:
  {"as":"set","cli":["echo","set"],"confirmation":"ask","args":[{"prefix":"-brightness=","value":{"from":"input"}}]}
A project’s direct choice applies in this checkout on this machine. A portable skill asks on each run. See sk skill show for personal task and HTTP tokenCommand recipes.

Use --set FIELD=VALUE for fixed tool input or --append to extend a task. A docs task can use --library NAME and --choice /owner/library. The sk add <task> --tool shortcut also saves a task.`],
  "codemode list": ["List saved tasks and workflows", "[server]"],
  "codemode login": ["Sign in to a registered HTTP MCP server", "<server>", "For OAuth, opens the sign-in page with $BROWSER, or prints its URL, and waits up to 3 minutes for the browser to return. The registered URL must match the resource in the server's OAuth metadata. Tokens go into credentials.json in sk's state folder and refresh on their own. Check with sk codemode types <server>.\n\nFor a static bearer token, set codeMode.SERVER.tokenCommand in the personal manifest to an argv array such as [\"/path/to/helper\"]. The helper prints one token line. See sk skill show for a working registration."],
  "codemode logout": ["Remove the credential for this registration and URL", "<server>"],
  "codemode export": ["Export a saved task as a portable skill", "<task> <dir>", "Use a plain task name. Creates <dir>/<task> with SKILL.md, its execution contract and any script steps."],
  "codemode remove": ["Remove a saved task and its native entries", "<task>"],
  "codemode clean": ["Remove stale native task entries"],
  "codemode update": ["Update a saved npm tool version", "[package|workflow]", "Use --check to compare saved versions with the registry."],
  "codemode apply": ["Remove native registrations managed by Code Mode", "", "Use --profile NAME to select a profile or --dry-run to preview changes. Restore registrations with sk codemode undo."],
  "codemode undo": ["Restore registrations removed by apply", "", "Use --profile NAME for a partial restore or --dry-run to preview."],
  "codemode types": ["Print types for tools on the selected servers", "<server[,server...]>", "Reads registered MCP servers, connects, and prints their tool input schemas. HTTP authentication uses native headers, OAuth via sk codemode login, or codeMode.SERVER.tokenCommand. See sk skill show for a standalone MCPORTER_CONFIG registration example."],
  "codemode gen": ["Generate tool bindings for a server", "<server> [folder]"],
  "codemode save": ["Run a script once and save it as a draft skill", "<name> <server> <script.ts> [--args JSON]", "Records the tools the script calls. Run the saved skill with sk run <name>."],
  "codemode run": ["Run a saved workflow or a script against selected servers", "<workflow> | <servers> <script|workflow>", "Use --args JSON for input and --confirm TOKEN for an approval requested by the workflow."],
  tool: ["Inspect or invoke an MCP tool", "<server.tool> [--args JSON]", "Use sk codemode types SERVER for tool names and argument schemas. Pass --confirm server.tool when requested. A source:server.tool reference selects one registration. HTTP bearer tokens can come from codeMode.SERVER.tokenCommand in ~/.sk/config.json. See sk skill show for the config shape."],
  "tool list": ["List available MCP tools", "[server]"],
  init: ["Configure a library source", "", "Use --dir PATH or --repo URL (--ref REF for a branch or tag), with --name NAME for another source, and --hooks to install the usage hooks. sk setup does all of this for you."],
  source: ["List, add or remove skill sources", "list | add <name> --repo <url> [--ref <ref>] | add <name> --dir <folder> | remove <name>", "Each source's skills are listed as <name>:<group>:<skill> in every agent, served by the same sk server. Removing a source takes its skills out of every agent's menu and deletes the checkout sk made for it. Your own folder or repository stays. In a terminal it asks whether to delete the source's usage records from the local log too."],
  sync: ["Install the skills selected in the manifest", "", "Use --dry-run for a preview, --json for a report, --frozen to require the locked revisions or --prune to also remove dangling links sync did not make."],
  remove: ["Remove a saved task, skill, or bundle", "<name>...", "Use sk remove group:name for a personal task. If a plain name identifies both a selected skill and a saved task, choose which to remove in a terminal."],
  outdated: ["Check imported skills for newer revisions", "[name...]", "Use --json for machine-readable results."],
  update: ["Refresh setup or an imported skill", "[skill]", "With no name, refresh setup. With a name, refresh that import. Use --force to replace local edits to the skill."],
  uninstall: ["Restore files managed by setup", "", "Use --profile NAME to remove one profile or --dry-run for a preview. sk uninstall --hooks, on its own, removes only the usage hooks."],
  index: ["Write the library indexes", "", "Use --check to report whether the indexes are current."],
  claude: ["Refresh skills and start Claude Code", "[agent arguments...]"],
  codex: ["Refresh skills and start Codex", "[agent arguments...]"],
  cursor: ["Refresh skills and start Cursor Agent", "[agent arguments...]"],
  opencode: ["Refresh skills and start OpenCode", "[agent arguments...]"],
  copilot: ["Refresh skills and start Copilot CLI", "[agent arguments...]"],
  grok: ["Refresh skills and start Grok", "[agent arguments...]"],
  service: ["Manage the shared local MCP service", "<command>"],
  "service install": ["Install the local MCP service", "", "Use --port PORT, --start to start it, or --dry-run for a preview."],
  "service remove": ["Remove the local MCP service", "", "Use --dry-run for a preview."],
  stats: ["Read skill usage", "[skill]", "Use --day YYYY-MM-DD or --json."],
  telemetry: ["Show or choose where usage records go", "[off | local | otlp <endpoint>]", "Recording is off until you choose. otlp takes --credential env:NAME|keychain:SERVICE|op://…, --auth bearer|basic|header:NAME, --read phoenix (sk stats reads Phoenix back) and --local (keep a copy for sk stats)."],
  "telemetry login": ["Store the export credential", "[keychain service]"],
  "telemetry send": ["Send usage spans supplied by the hook"],
  lint: ["Check skills against the authoring rules", "[folder|name]...", "Use --all to check the library, --strict for stricter checks or --json for a report."],
  eval: ["Run a skill's evaluation cases", "<skill>", "Choose an agent with --agent, a recording with --replay or an output folder with --record. Flags after -- go to the agent, such as -- --permission-mode acceptEdits."],
  mcp: ["Serve the library over stdio", "", "Use --resources to expose resources or --text for prompts with the full skill text."],
  hook: ["Handle a native agent hook event on stdin", "<claude|codex|cursor|opencode|grok>", "A prompt that is exactly /name args ($name in Codex) for an executable skill or task runs it once and returns the result as context. Grok gets it at the turn's first tool call, because it drops a prompt hook's reply. SK_DISPATCH=0 turns that off."],
  link: ["Load a skill through Claude Code's native Skill tool", "<skill>"],
  unlink: ["Remove a session skill from the picker", "<name>"],
  prune: ["Clean expired session copies and temporary skill files", "", "Use --hours N to change their maximum age or --dry-run for a preview."],
};

const common = ["setup", "find", "use", "add", "run", "remove"];
const groups: Record<string, string[]> = {
  Library: ["find", "ranking", "use", "add", "remove", "sync", "outdated", "index", "init", "source"],
  Installation: ["setup", "doctor", "update", "uninstall", "skill", "service"],
  "Saved tasks": ["codemode", "check", "run", "tool"],
  "Agent launch": ["claude", "codex", "opencode", "cursor", "copilot", "grok"],
  Usage: ["stats", "telemetry"],
  Development: ["lint", "eval"],
  Integration: ["hook", "mcp", "link", "unlink", "prune"],
};

function usage(command: string) {
  return ["sk", command, pages[command][1]].filter(Boolean).join(" ");
}

function rows(commands: string[], withArguments: boolean) {
  if (!commands.length) return "";
  const labels = commands.map(key => withArguments ? usage(key) : "sk " + key);
  const width = Math.max(...labels.map(label => label.length));
  return commands.map((key, i) => "  " + labels[i].padEnd(width + 2) + pages[key][0]).join("\n");
}

function childrenOf(path: string) {
  return Object.keys(pages).filter(key => key.startsWith(path + " "));
}

// The help table as data, for docs/reference/commands.md (scripts/command-reference.ts).
export function helpReference() {
  return Object.entries(groups).map(([group, commands]) => ({ group, commands: commands.flatMap(key => [key, ...childrenOf(key)])
    .filter(key => Object.hasOwn(pages, key)).map(key => ({ key, usage: usage(key), description: pages[key][0], details: pages[key][2] ?? "" })) }));
}

export function subcommandRows(path: string) {
  return rows(childrenOf(path), true);
}

export function helpPage(path: string): string | undefined {
  if (!path) {
    return "Find and load skills in your coding agents.\n\n" + rows(common, true)
      + "\n\nUse sk <command> --help for usage, sk help all for the command list, or sk skill show for the agent guide.";
  }
  if (path === "all" || path === "--all") {
    return Object.entries(groups).map(([name, commands]) =>
      name + "\n" + rows(commands.flatMap(key => [key, ...childrenOf(key)]), false)).join("\n\n")
      + "\n\nUse sk <command> --help to see its subcommands and options.";
  }
  if (!Object.hasOwn(pages, path)) return undefined;
  const [description, , details] = pages[path];
  const children = subcommandRows(path);
  return [description, "Usage: " + usage(path), children, details,
    children && "Use sk " + path + " <command> --help for details."].filter(Boolean).join("\n\n");
}

// sk codemode login with no server: the command's help page on stderr, exit 2. hook is left out
// because agents call it, codemode add because bare it opens the task picker, and bare group
// commands already show their page.
export function exitOnMissingArguments(args: string[]): undefined {
  const path = args.join(" ");
  if (!Object.hasOwn(pages, path) || ["hook", "codemode", "codemode add", "service", "help"].includes(path)) return undefined;
  if (!pages[path][1]?.startsWith("<")) return undefined;
  console.error(helpPage(path));
  process.exit(2);
}

export function helpRequest(args: string[]): string | undefined {
  const [first, ...rest] = args;
  if (first === "help" || first === "--help" || first === "-h") {
    if (rest.length === 1 && ["--help", "-h"].includes(rest[0])) return "help";
    return rest.join(" ");
  }
  if (args.at(-1) === "--help" || args.at(-1) === "-h") {
    const path = args.slice(0, -1).join(" ");
    if (Object.hasOwn(pages, path)) return path;
    if (args.includes("--") || first === "run" || (first === "codemode" && rest[0] === "run") || args.includes("--cli")) return;
    if (!Object.hasOwn(pages, first)) return;
    const subcommand = first + " " + rest[0];
    if (Object.hasOwn(pages, subcommand)) return subcommand;
    if (["setup", "doctor", "skill", "codemode", "service", "telemetry"].includes(first) && !rest[0].startsWith("-")) return subcommand;
    return first;
  }
  if (args.length === 1 && ["skill", "codemode", "tool", "service"].includes(first)) return first;
  return undefined;
}
