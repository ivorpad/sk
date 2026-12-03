// Manifest workflows get native, explicit-only commands. Track names per scope so a
// sync in one repository cannot prune another repository's commands.
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { claudeCommandName, hasClaudeSubcommands } from "./menu.ts";
import { agentHomes, agentTargets, defaultAgentNames, manifestPath, physicalPath, selectedAgentNames, stateDir, type AgentSelection } from "./paths.ts";
import { grokCursorSkills, isGrokMenuHome, sharedMenuTargets, sharedMenuSelection } from "./grok.ts";
import { compositions } from "./composition.ts";
import { codePolicies, layerFiles, manifestLayers, type CodeWorkflow } from "./manifest-layers.ts";

const clients = ["claude", "codex", "cursor", "opencode", "copilot"] as const;
type Client = (typeof clients)[number];
type Homes = Record<Client, string>;
type Workflow = { server?: string; id: string; spec: Pick<CodeWorkflow, "file" | "tool" | "description"> & { servers?: string[] } };
type Entry = { kind: "file" | "link"; value: string };
type Action = { file: string; before?: Entry; after?: Entry };
type Scope = { receipt: string; before: string[]; after: string[]; actions: Action[]; pruneRoot?: string };
export type PickerCleanup = { root: string; names?: string[] };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const read = (file: string) => readFileSync(file, "utf8");
function signed(body: string, yaml = false) {
  return body + (yaml ? "# sk-workflow " + hash(body) : "<!-- sk-workflow " + hash(body) + " -->") + "\n";
}
function owned(text: string) {
  const body = text.slice(0, text.lastIndexOf("\n", text.length - 2) + 1);
  return text === signed(body) || text === signed(body, true);
}
function claudePaths(home: string, name: string) {
  const alias = claudeCommandName(name);
  const dir = join(home, "commands", alias);
  const command = join(dir, "SKILL.md");
  const skill = join(home, "skills", alias, "SKILL.md");
  const namespace = hasClaudeSubcommands(dir);
  return { selected: namespace ? skill : command, alternate: namespace ? command : skill, legacy: dir + ".md" };
}
function files(home: Homes, name: string) {
  return [
    { client: "codex", file: join(home.codex, "skills", name, "SKILL.md") },
    { client: "codex", file: join(home.codex, "skills", name, "agents", "openai.yaml") },
    { client: "cursor", file: join(home.cursor, "skills", name, "SKILL.md") },
    { client: "claude", file: claudePaths(home.claude, name).selected },
    { client: "opencode", file: join(home.opencode, "commands", name + ".md") },
    { client: "copilot", file: join(home.copilot, "skills", name, "SKILL.md") },
  ] as const;
}
function content(name: string, workflow: Workflow) {
  const { server, id, spec } = workflow;
  const description = spec.description ?? (spec.servers ? `Run the ${id} workflow using ${spec.servers.join(", ")}.` : `Run the ${id} workflow.`);
  const body = [
    "---",
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(description)}`,
    "disable-model-invocation: true",
    "---",
    "",
    description,
    "",
    server ? `Run \`sk codemode run ${server} ${id}\` to execute this workflow. Pass the user's inputs as a JSON object with \`--args\`. Omit that flag for an empty input. If a required input is missing, ask for it.` : `Run \`sk run ${id}\` with the user’s arguments. If it returns a tool list, choose from those tools and pass named inputs with --args.`,
    "If sk requires confirmation, ask before passing the exact tool named in the message with --confirm. Report the result of the workflow.",
    "",
  ].join("\n");
  return signed(body);
}

const asFile = (value: string): Entry => ({ kind: "file", value });
const same = (a?: Entry, b?: Entry) => a?.kind === b?.kind && a?.value === b?.value;

function replace(file: string, entry: Entry, existing: boolean) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    if (entry.kind === "link") {
      if (!existing) {
        symlinkSync(entry.value, file, "file");
        return;
      }
      symlinkSync(entry.value, tmp, "file");
    } else writeFileSync(tmp, entry.value, { mode: 0o600, flag: "wx" });
    if (existing) renameSync(tmp, file);
    else linkSync(tmp, file);
  } catch (error) {
    // Another harness can finish installing the same file while ours is being written.
    if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !same(current(file), entry)) throw error;
  } finally {
    rmSync(tmp, { force: true });
  }
}
function inside(root: string, file: string) {
  let parent = dirname(file);
  while (!lstatSync(parent, { throwIfNoEntry: false })) parent = dirname(parent);
  const path = relative(realpathSync(root), realpathSync(parent));
  if (isAbsolute(path) || path.split(/[\\/]/)[0] === "..") throw Error(`workflow picker path leads outside ${root}: ${file}`);
}
function current(file: string): Entry | undefined {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (info?.isSymbolicLink()) return { kind: "link", value: readlinkSync(file) };
  if (!info) return undefined;
  if (!info.isFile()) throw Error(`existing workflow picker path is not a regular file: ${file}`);
  return asFile(read(file));
}

function workflowScopes(manifest: string, selection?: AgentSelection, personalOnly = false) {
  const roots = new Set<string | undefined>([undefined]);
  for (const [level, file] of layerFiles(manifest)) {
    if (level !== "user" && !personalOnly) roots.add(resolve(dirname(file)));
  }
  const explicit = selection !== undefined && (!Array.isArray(selection) || selection.some(item => typeof item !== "string"));
  return [...roots].flatMap((root) => {
    const key = root ?? "user";
    const homes: Homes = root
      ? { claude: join(root, ".claude"), codex: join(root, ".agents"), cursor: join(root, ".cursor"), opencode: join(root, ".opencode"), copilot: join(root, ".github") }
      : agentHomes();
    // Pi gets its commands from the sk-dispatch extension, not from picker files.
    if (!root && explicit) return agentTargets(selection).flatMap(target => target.agent === "pi" ? [] : [{ key, root, h: agentHomes(target) as Homes, clients: [target.agent],
      receipt: join(stateDir(), "workflow-menus", hash(JSON.stringify([key, target.agent, target.dir])) + ".json") }]);
    const receipt = join(stateDir(), "workflow-menus", hash(JSON.stringify([key, ...clients.map((c) => homes[c])])) + ".json");
    return [{ key, root, h: homes, clients: [...clients], receipt }];
  });
}

function configuredAgents(manifest: string): AgentSelection | undefined {
  for (const file of new Set([manifest, manifestPath()])) {
    if (existsSync(file)) {
      const value = JSON.parse(read(file));
      if (value.agents !== undefined) return value.agents;
    }
  }
}

export function hasWorkflowMenuReceipt(manifest: string) {
  return workflowScopes(manifest, sharedMenuSelection(configuredAgents(manifest))).some(({ receipt }) => existsSync(receipt));
}

export function planWorkflowMenus(manifest: string, selection: AgentSelection = configuredAgents(manifest) ?? defaultAgentNames, remove = false, layers = remove ? [] : manifestLayers(manifest), cleanup?: PickerCleanup) {
  const selected = agentTargets(selection).filter(target => target.agent !== "grok" || grokCursorSkills(target.dir));
  const allowedTargets = sharedMenuTargets(selected);
  const allowed: readonly string[] = selectedAgentNames(allowedTargets);
  const grokEnabled = selected.some(target => target.agent === "grok");
  selection = sharedMenuSelection(selection)!;
  const merged = codePolicies(layers);
  const byScope = new Map<string, Map<string, Workflow>>();
  const names = new Map<string, Workflow>();
  for (const layer of layers) {
    const root = layer.name === "user" ? "user" : resolve(dirname(layer.file));
    const selected = byScope.get(root) ?? new Map<string, Workflow>();
    const entries: { workflow: Workflow; picker?: string | false }[] = [];
    for (const [server, policy] of codePolicies([layer])) {
      for (const [id, spec] of policy.workflows ?? []) entries.push({
        workflow: { server, id, spec }, picker: merged.get(server)?.workflows?.get(id)?.picker,
      });
    }
    for (const [id, spec] of compositions([layer])) {
      if (id.includes(":")) continue; // group:name tasks become library menu entries (task-groups.ts)
      if ([...merged.values()].some(policy => policy.workflows?.has(id)))
        throw Error(`workflow name ${id} is already registered on an MCP server`);
      entries.push({ workflow: { id, spec }, picker: spec.picker });
    }
    for (const { workflow, picker } of entries) {
      byScope.set(root, selected);
      if (picker === false) continue;
      const { id, spec, server } = workflow;
      const name = (picker ?? id).toLowerCase();
      const other = names.get(name);
      if (other && (other.server !== server || other.id !== id || other.spec.file !== spec.file || other.spec.tool !== spec.tool))
        throw Error(`workflow picker "${name}" is claimed by ${other.server ? other.server + "." : ""}${other.id} and ${server ? server + "." : ""}${id}; choose a different picker name`);
      selected.set(name, workflow);
      names.set(name, workflow);
    }
  }
  const plans: Scope[] = [];
  const explicit = !Array.isArray(selection) || selection.some(item => typeof item !== "string");
  for (const { key, root, h, receipt, clients: scopeClients } of workflowScopes(manifest, selection, remove && explicit)) {
    if (cleanup && root !== cleanup.root) continue;
    const enabled = clients.filter(client => scopeClients.includes(client) && allowed.includes(client) && (root !== undefined ||
      allowedTargets.some(target => target.agent === client && physicalPath(target.dir) === physicalPath(h[client]))));
    const before: string[] = existsSync(receipt) ? JSON.parse(read(receipt)) : [];
    if (!Array.isArray(before) || !before.every((n) => typeof n === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(n)))
      throw Error(`invalid workflow picker receipt: ${receipt}`);
    const selected = byScope.get(key) ?? new Map<string, Workflow>();
    const active = [...selected.keys()].sort();
    const candidates = new Set(cleanup ? cleanup.names ?? before : [...before, ...active]);
    const after = cleanup ? before.filter(name => !candidates.has(name) || selected.has(name)) : active;
    const actions: Action[] = [];
    if (!before.length && !byScope.has(key) && !cleanup?.names?.length) continue;
    const destinations = new Map<string, string>();
    for (const name of active) {
      for (const { client, file } of files(h, name).filter(path => scopeClients.includes(path.client))) {
        if (!enabled.includes(client)) continue;
        const other = destinations.get(file);
        if (other) throw Error(`workflow pickers ${other} and ${name} both use ${file}; choose a different picker name`);
        destinations.set(file, name);
      }
    }
    for (const name of candidates) {
      const workflow = selected.get(name);
      if (cleanup && workflow) continue;
      const tracked = before.includes(name) || !!cleanup?.names?.includes(name);
      const paths = files(h, name).filter(path => scopeClients.includes(path.client));
      // The first enabled client owns the one body. Cursor already indexes both the
      // project's .agents/skills and the default personal ~/.codex/skills.
      const primary = paths.find(({ client }) => enabled.includes(client))?.file;
      const grokNeedsCursor = !root && grokEnabled && isGrokMenuHome(h.cursor);
      const cursorReadsCodex = !grokNeedsCursor && enabled.includes("codex") && scopeClients.includes("codex") && (root !== undefined || resolve(h.codex) === join(homedir(), ".codex"));
      // Older releases exposed a flat Claude command that Cursor imported a second time.
      const { legacy, alternate } = claudePaths(h.claude, name);
      const knownPaths = [...paths, ...(scopeClients.includes("claude") ? [legacy, alternate].map(file => ({ client: "claude" as const, file })) : [])];
      for (const { client, file } of knownPaths) {
        // A personal skill directory can link outside the managed home. Only
        // inspect an alternate that could contain an earlier managed entry.
        if (file === alternate && (!tracked || !lstatSync(dirname(file), { throwIfNoEntry: false })?.isDirectory())) continue;
        const install = workflow && enabled.includes(client) && primary !== undefined && file !== alternate;
        // Copilot reads a project's .agents/skills, where Codex's entry already is.
        const redundant = (client === "cursor" && cursorReadsCodex) || (client === "copilot" && root !== undefined && enabled.includes("codex") && scopeClients.includes("codex"));
        if (root) inside(root, file);
        else if (existsSync(h[client])) inside(h[client], file);
        const info = lstatSync(file, { throwIfNoEntry: false });
        if (!install && info && !info.isFile() && !info.isSymbolicLink()) continue;
        if (!install && destinations.has(file)) continue;
        const old = current(file);
        let next: Entry | undefined;
        if (install && !redundant && file !== legacy) {
          if (file === primary) next = asFile(content(name, workflow));
          else if (file.endsWith("openai.yaml")) next = asFile(signed("policy:\n  allow_implicit_invocation: false\n", true));
          else next = { kind: "link", value: relative(dirname(file), primary) };
        }
        if (same(old, next)) continue;
        const managed = old?.kind === "link"
          ? tracked && knownPaths.some((p) => p.file !== file && !p.file.endsWith(".yaml") && old.value === relative(dirname(file), p.file))
          : old && owned(old.value);
        if (old && !managed) {
          if (install)
            throw Error(
              `workflow picker "${name}" would overwrite ${file}; choose another picker name or move the existing file`,
            );
          continue; // A locally edited command belongs to its author.
        }
        actions.push({ file, before: old, after: next });
      }
    }
    plans.push({ receipt, before, after, actions, pruneRoot: cleanup?.root });
  }
  return plans;
}

export function applyWorkflowMenus(plans: Scope[], dry: boolean) {
  const notes: string[] = [];
  for (const { receipt, before, after, actions, pruneRoot } of plans) {
    if (actions.length)
      notes.push(
        `${dry ? "would update" : "updated"} ${actions.length} workflow picker file(s) for ${[...new Set([...before, ...after])].join(", ")}`,
      );
    if (dry) continue;
    const combined = [...new Set([...before, ...after])].sort();
    // Record new names before touching files so interrupted installs and removals can be retried.
    if (JSON.stringify(combined) !== JSON.stringify(before))
      replace(receipt, asFile(JSON.stringify(combined) + "\n"), existsSync(receipt));
    for (const { file, before: old, after: next } of actions) {
      const observed = current(file);
      if (same(observed, next)) continue;
      if (!same(observed, old)) throw Error(`workflow picker changed during sync: ${file}`);
      if (next !== undefined) replace(file, next, old !== undefined);
      else {
        rmSync(file, { force: true });
        const parent = dirname(file);
        const stop = pruneRoot ?? (file.endsWith("openai.yaml") ? dirname(dirname(parent))
          : file.endsWith("SKILL.md") ? dirname(parent) : parent);
        for (let dir = parent; dir !== stop; dir = dirname(dir)) {
          try { rmdirSync(dir); }
          catch { break; } // A user file or another workflow still needs this directory.
        }
      }
    }
    if (!after.length) rmSync(receipt, { force: true });
    else if (combined.length !== after.length) replace(receipt, asFile(JSON.stringify(after) + "\n"), true);
  }
  return notes;
}
