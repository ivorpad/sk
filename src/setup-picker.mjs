import * as prompts from "@clack/prompts";
import { stripVTControlCharacters } from "node:util";
import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { searchMultiselect, pc } from "./vendor/skills-ui.mjs";
import { shellArg } from "./task-picker.ts";

export class SetupCancelled extends Error {}

const names = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", opencode: "OpenCode" };
const clean = value => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
function selected(value) {
  if (typeof value !== "symbol") return value;
  prompts.cancel("Setup cancelled");
  throw new SetupCancelled("Setup cancelled");
}

export function noAgentMessage(agents) {
  const paths = agents.filter(agent => !agent.bin && agent.searched?.length).map(agent =>
    agent.agent + " was not found. Searched " + agent.searched.join(", "));
  return [...paths, "Install a supported agent, for example npm i -g @openai/codex, then run sk setup."].join("\n");
}

export async function chooseSetup({ agents, options, existing = false, windowsProfiles = [] }) {
  const result = { ...options };
  if (!process.stdin.isTTY || !process.stdout.isTTY || result.yes) return result;
  console.log();
  prompts.intro(pc.bgCyan(pc.black(" sk setup ")));
  const readOnlyProfiles = [
    ...windowsProfiles,
    ...agents.flatMap(agent => agent.profiles.filter(profile => profile.readOnly)),
  ];
  if (readOnlyProfiles.length) {
    const rows = [...new Set(readOnlyProfiles.map(profile => clean(profile.dir + " · " + (profile.reason ?? "Windows agents, set up from Windows"))))];
    prompts.note(rows.join("\n"), "Windows profiles (read only)");
  }
  if (!result.agent) {
    const profiles = agents.flatMap(agent => agent.profiles.filter(profile => !profile.readOnly).map(profile => ({ ...profile, installed: !!agent.bin })));
    if (!profiles.length) throw Error(noAgentMessage(agents));
    const choices = selected(await searchMultiselect({
      message: "Which agents and profiles should sk set up?",
      items: profiles.map(profile => ({
        value: profile.agent + "@" + profile.id,
        label: clean(names[profile.agent] + (profile.id === "default" ? "" : " · " + profile.id)),
        hint: clean(profile.dir + (!profile.installed ? ", config only" : profile.tier === "stub" ? ", unused" : "")),
      })),
      initialSelected: profiles.filter(profile => profile.ticked).map(profile => profile.agent + "@" + profile.id),
      required: true,
      maxVisible: 20,
      unit: "profiles",
    }));
    if (!Array.isArray(choices)) throw new SetupCancelled("Setup cancelled");
    result.agent = choices.join(",");
  }
  if (!existing && !result.adopt && !result.empty && !result.dir && !result.repo) {
    const kind = selected(await prompts.select({
      message: "Where should your skills live?",
      options: [
        { value: "empty", label: "Empty", hint: "Start a fresh library" },
        { value: "adopt", label: "Adopt", hint: "Move the selected profiles' skills into the library" },
        { value: "repo", label: "Repository", hint: "A team library from Git" },
        { value: "dir", label: "Folder", hint: "A library you already have" },
      ],
    }));
    if (kind === "repo" || kind === "dir") {
      result[kind] = selected(await prompts.text({
        message: kind === "repo" ? "Repository URL" : "Library folder",
        validate: value => value?.trim() ? undefined : "Enter the library location",
      })).trim();
    } else result[kind] = true;
  }
  return result;
}

export async function chooseAdoptionConflicts(plan, { resolve = new Map() } = {}) {
  const result = resolve instanceof Map ? new Map(resolve) : new Map(Object.entries(resolve));
  if (!process.stdin.isTTY || !process.stdout.isTTY) return result;
  for (const conflict of plan.conflicts) {
    if (result.has(conflict.name)) continue;
    prompts.note(conflict.copies.map(copy => clean(copy.profile + "  " + copy.src)).join("\n"), "Different copies of " + clean(conflict.name));
    result.set(conflict.name, selected(await prompts.select({
      message: "Adopt " + clean(conflict.name) + "?",
      options: [
        { value: "newest", label: "Keep newest", hint: "Keep the other copies in their private adoption backups" },
        { value: "both", label: "Keep both", hint: "Give each distinct copy a profile-qualified name" },
        { value: "skip", label: "Skip", hint: "Keep these copies where they are" },
      ],
    })));
  }
  return result;
}

export function setupCommand(options) {
  const args = ["sk", "setup"];
  if (options.adopt) args.push("adopt");
  else if (options.dir) args.push("dir", options.dir);
  else if (options.repo) {
    args.push("repo", options.repo);
    if (options.ref) args.push("--ref", options.ref);
  } else args.push("empty");
  if (options.agent) args.push("--agent", Array.isArray(options.agent) ? options.agent.join(",") : options.agent);
  const resolutions = options.resolve instanceof Map ? options.resolve : new Map(Object.entries(options.resolve ?? {}));
  for (const [name, resolution] of resolutions) args.push("--resolve", name + "=" + resolution);
  return args.map(shellArg).join(" ");
}

export function printSetupCommand(options) {
  const command = setupCommand(options);
  console.log(command);
  return command;
}

export function adoptionResolutionCommands(plan, targets, options = {}) {
  return plan.skipped.map(name => setupCommand({ ...options, agent: targets.map(target => target.agent + "@" + target.id).join(","), adopt: true, resolve: new Map([[name, "both"]]) }));
}

export function summarizeSources(report, { targets, hint = true } = {}) {
  for (const warning of report.warnings ?? []) console.log("MCP discovery: " + clean(warning.file + " · " + warning.problem));
  for (const profile of report.windowsProfiles ?? []) console.log(clean(profile.dir + " · " + (profile.reason ?? "Windows agents, set up from Windows")));
  const selectedProfiles = targets && new Set(targets.map(target => target.agent + "@" + target.id));
  const physical = path => { try { return realpathSync(path); } catch { return resolve(path); } };
  const cwd = physical(process.cwd());
  const sources = [];
  for (const server of report.mcp ?? []) {
    // sk's own server (sk, or lib from earlier versions) is the library, not a source of tools.
    if (server.name === "lib" || server.name === "sk") continue;
    const registrations = new Map();
    for (const def of server.defs ?? []) {
      if (selectedProfiles && !selectedProfiles.has(def.profile)) continue;
      if (def.project) {
        const path = relative(physical(def.project), cwd);
        if (path === ".." || path.startsWith("../") || path.startsWith("..\\") || isAbsolute(path)) continue;
      }
      const profile = def.registration ?? (def.profile?.endsWith("@default") ? def.profile.slice(0, -8) : def.profile);
      if (!profile) continue;
      if (!registrations.has(profile)) registrations.set(profile, new Set());
      registrations.get(profile).add(def.fingerprint);
    }
    for (const [profile, fingerprints] of registrations) if (fingerprints.size === 1) sources.push(profile + ":" + server.name);
  }
  if (!sources.length) return null;
  console.log("MCP sources found");
  for (const source of sources) console.log("  " + clean(source));
  const command = ["sk", "codemode", "add", "my-tools", "--from", sources[0]].map(shellArg).join(" ");
  if (hint) console.log(command);
  return command;
}
