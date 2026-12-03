import * as prompts from "@clack/prompts";
import { stripVTControlCharacters } from "node:util";
import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { searchMultiselect, pc } from "./vendor/skills-ui.ts";
import { shellArg } from "./task-picker.ts";
import type { AgentDiscovery } from "./profiles.ts";
import type { AdoptionPlan, Resolutions } from "./setup-adoption.ts";
import { telemetryValue } from "./telemetry-config.ts";
import { CREDENTIAL } from "./credential.ts";

// What sk setup was asked for, from its arguments or the picker.
export type SetupOptions = {
  resolve: Map<string, string>; adopt?: boolean; empty?: boolean; dir?: string; repo?: string; ref?: string;
  agent?: string; profile?: string; "dry-run"?: boolean; yes?: boolean;
  // Where usage records go: "off", "local" or an OTLP endpoint (--telemetry), or the picker's full choice.
  telemetry?: string | false | Record<string, unknown>;
  // How sk find ranks local skills, when the picker turned Jev on.
  search?: { rank: "jev"; credential?: string };
};
export type CommandOptions = Partial<Omit<SetupOptions, "agent" | "resolve" | "repo">> & { agent?: string | string[]; resolve?: Resolutions; repo?: string | null };
type Profile = { agent: string; id: string };
type WindowsProfile = { dir: string; reason?: string };
export type SourceReport = {
  warnings?: { file: string; problem: string }[];
  windowsProfiles?: WindowsProfile[];
  mcp?: { name: string; defs?: { profile?: string; project?: string; registration?: string; fingerprint: string }[] }[];
};

export class SetupCancelled extends Error {}

const names = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", opencode: "OpenCode", copilot: "Copilot CLI", grok: "Grok", pi: "Pi" };
const clean = (value: unknown) => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
function selected<T>(value: T): Exclude<T, symbol> {
  if (typeof value !== "symbol") return value as Exclude<T, symbol>;
  prompts.cancel("Setup cancelled");
  throw new SetupCancelled("Setup cancelled");
}

export function noAgentMessage(agents: readonly Pick<AgentDiscovery, "agent" | "bin" | "searched">[]) {
  const paths = agents.filter(agent => !agent.bin && agent.searched?.length).map(agent =>
    agent.agent + " was not found. Searched " + agent.searched.join(", "));
  return [...paths, "Install a supported agent, for example npm i -g @openai/codex, then run sk setup."].join("\n");
}

export async function chooseSetup({ agents, options, existing = false, windowsProfiles = [] }: { agents: AgentDiscovery[]; options: SetupOptions; existing?: unknown; windowsProfiles?: WindowsProfile[] }): Promise<SetupOptions> {
  const result: SetupOptions = { ...options };
  if (!process.stdin.isTTY || !process.stdout.isTTY || result.yes) return result;
  console.log();
  prompts.intro(pc.bgCyan(pc.black(" sk setup ")));
  const readOnlyProfiles: WindowsProfile[] = [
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
    const choices: unknown = selected(await searchMultiselect({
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
        validate: (value: string | undefined) => value?.trim() ? undefined : "Enter the library location",
      })).trim();
    } else result[kind] = true;
  }
  // Recording is off unless the user picks a destination. Asked in a setup that
  // is asking anyway; flags that chose everything else leave it off. A rerun keeps the manifest's choice.
  const had = existing && typeof existing === "object" && "telemetry" in existing;
  const asking = !options.agent || (!existing && !options.adopt && !options.empty && !options.dir && !options.repo);
  if (result.telemetry === undefined && !had && asking) {
    const where = selected(await prompts.select({
      message: "Record which skills and tools your agents use?",
      initialValue: "off",
      options: [
        { value: "off", label: "No", hint: "Nothing is recorded. sk telemetry turns it on later" },
        { value: "local", label: "On this machine", hint: "usage.jsonl in ~/.sk, read with sk stats" },
        { value: "otlp", label: "Send to an OTLP endpoint", hint: "Phoenix, Langfuse, Grafana, Honeycomb or any OTLP/HTTP trace backend" },
      ],
    }));
    if (where !== "otlp") result.telemetry = where;
    else {
      const endpoint = selected(await prompts.text({ message: "OTLP traces endpoint", placeholder: "https://…/v1/traces", validate: (v: string | undefined) => { try { telemetryValue(v ?? ""); } catch (e) { return (e as Error).message; } } })).trim();
      const auth = selected(await prompts.select({ message: "How does it take the key?", options: [
        { value: "bearer", label: "Bearer token", hint: "Phoenix" },
        { value: "basic", label: "Basic auth (user:secret)", hint: "Langfuse public:secret key, Grafana instance:token" },
        { value: "header", label: "A named header", hint: "x-honeycomb-team and the like" },
        { value: "none", label: "No key" },
      ] }));
      const header = auth === "header" ? selected(await prompts.text({ message: "Header name", validate: (v: string | undefined) => /^[A-Za-z0-9-]+$/.test(v ?? "") ? undefined : "letters, digits and dashes" })).trim() : "";
      const credential = auth === "none" ? "" : selected(await prompts.text({ message: "Where sk finds the key", placeholder: "env:NAME, keychain:SERVICE or op://vault/item/field", validate: (v: string | undefined) => /^(env:[A-Z_][A-Z0-9_]*|keychain:[\w.-]+|op:\/\/\S+)$/.test(v ?? "") ? undefined : "env:NAME, keychain:SERVICE or an op:// reference, never the key itself" })).trim();
      const read = selected(await prompts.confirm({ message: "Is it Phoenix? sk stats can read records back only from Phoenix", initialValue: false }));
      result.telemetry = telemetryValue(endpoint, { ...(credential && { credential }), ...(header ? { auth: "header:" + header } : auth === "basic" ? { auth } : {}), ...(read && { read: "phoenix" }) });
    }
  }
  // Jev sends the query and skill names and descriptions to TypeSafe, so it is off until chosen.
  if (!(existing && typeof existing === "object" && "search" in existing) && asking) {
    const jev = selected(await prompts.confirm({ message: "Rank sk find results with TypeSafe Jev? It sends your query and your skills' names and descriptions to TypeSafe", initialValue: false }));
    if (jev) {
      const credential = selected(await prompts.text({ message: "Where sk finds the TypeSafe key", initialValue: "env:TYPESAFE_API_KEY", validate: (v: string | undefined) => CREDENTIAL.test(v ?? "") ? undefined : "env:NAME, keychain:SERVICE or an op:// reference, never the key itself" })).trim();
      result.search = { rank: "jev", ...(credential !== "env:TYPESAFE_API_KEY" && { credential }) };
    }
  }
  return result;
}

// The manifest's "telemetry" and "search" for what setup was given; nothing when it was given nothing.
export const setupChoices = (o: SetupOptions) => ({
  ...(o.telemetry !== undefined && { telemetry: typeof o.telemetry === "string" ? telemetryValue(o.telemetry) : o.telemetry }),
  ...(o.search && { search: o.search }),
});

export async function chooseAdoptionConflicts(plan: AdoptionPlan, { resolve = new Map() }: { resolve?: Resolutions } = {}) {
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

export function setupCommand(options: CommandOptions) {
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
  if (options.telemetry === false || typeof options.telemetry === "string") args.push("--telemetry", options.telemetry || "off");
  else if (options.telemetry && "local" in options.telemetry && !("otlp" in options.telemetry)) args.push("--telemetry", "local");
  return args.map(shellArg).join(" ");
}

export function printSetupCommand(options: CommandOptions) {
  const command = setupCommand(options);
  console.log(command);
  // An endpoint takes flags setup does not: its own command, run after setup.
  const otlp = options.telemetry && typeof options.telemetry === "object" ? (options.telemetry.otlp as Record<string, string> | undefined) : undefined;
  if (options.search) console.log(["sk", "ranking", "jev", ...(options.search.credential ? ["--credential", options.search.credential] : [])].map(shellArg).join(" "));
  if (otlp) console.log(["sk", "telemetry", "otlp", otlp.endpoint, ...(otlp.credential ? ["--credential", otlp.credential] : []), ...(otlp.auth ? ["--auth", otlp.auth] : []), ...(otlp.read ? ["--read", otlp.read] : [])].map(shellArg).join(" "));
  return command;
}

export function adoptionResolutionCommands(plan: AdoptionPlan, targets: readonly Profile[], options: CommandOptions = {}) {
  return plan.skipped.map(name => setupCommand({ ...options, agent: targets.map(target => target.agent + "@" + target.id).join(","), adopt: true, resolve: new Map([[name, "both"]]) }));
}

export function summarizeSources(report: SourceReport, { targets, hint = true }: { targets?: readonly Profile[]; hint?: boolean } = {}) {
  for (const warning of report.warnings ?? []) console.log("MCP discovery: " + clean(warning.file + " · " + warning.problem));
  for (const profile of report.windowsProfiles ?? []) console.log(clean(profile.dir + " · " + (profile.reason ?? "Windows agents, set up from Windows")));
  const selectedProfiles = targets && new Set<string | undefined>(targets.map(target => target.agent + "@" + target.id));
  const physical = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
  const cwd = physical(process.cwd());
  const sources: string[] = [];
  for (const server of report.mcp ?? []) {
    // sk's own server (sk, or lib from earlier versions) is the library, not a source of tools.
    if (server.name === "lib" || server.name === "sk") continue;
    const registrations = new Map<string, Set<string>>();
    for (const def of server.defs ?? []) {
      if (selectedProfiles && !selectedProfiles.has(def.profile)) continue;
      if (def.project) {
        const path = relative(physical(def.project), cwd);
        if (path === ".." || path.startsWith("../") || path.startsWith("..\\") || isAbsolute(path)) continue;
      }
      const profile = def.registration ?? (def.profile?.endsWith("@default") ? def.profile.slice(0, -8) : def.profile);
      if (!profile) continue;
      if (!registrations.has(profile)) registrations.set(profile, new Set());
      registrations.get(profile)?.add(def.fingerprint);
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
