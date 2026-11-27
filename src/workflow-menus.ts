// Manifest workflows get native, explicit-only commands. Track names per scope so a
// sync in one repository cannot prune another repository's commands.
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { claudeCommandName } from "./menu.ts";
import { agentHomes, stateDir } from "./paths.ts";
import { codePolicies, layerFiles, manifestLayers, type CodeWorkflow } from "./manifest-layers.ts";

const clients = ["claude", "codex", "cursor", "opencode"] as const;
type Client = (typeof clients)[number];
type Homes = Record<Client, string>;
type Workflow = { server: string; id: string; spec: CodeWorkflow };
type Action = { file: string; before?: string; after?: string };
type Scope = { receipt: string; before: string[]; after: string[]; actions: Action[] };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const read = (file: string) => readFileSync(file, "utf8");
function signed(body: string, yaml = false) {
  return body + (yaml ? "# sk-workflow " + hash(body) : "<!-- sk-workflow " + hash(body) + " -->") + "\n";
}
function owned(text: string) {
  const body = text.slice(0, text.lastIndexOf("\n", text.length - 2) + 1);
  return text === signed(body) || text === signed(body, true);
}
function files(home: Homes, name: string) {
  return [
    { client: "claude", file: join(home.claude, "commands", claudeCommandName(name) + ".md") },
    { client: "codex", file: join(home.codex, "skills", name, "SKILL.md") },
    { client: "codex", file: join(home.codex, "skills", name, "agents", "openai.yaml") },
    { client: "cursor", file: join(home.cursor, "skills", name, "SKILL.md") },
    { client: "opencode", file: join(home.opencode, "commands", name + ".md") },
  ] as const;
}
function content(name: string, workflow: Workflow, client: Client, yaml: boolean) {
  if (yaml) return signed("policy:\n  allow_implicit_invocation: false\n", true);
  const { server, id, spec } = workflow;
  const description = spec.description ?? `Run the ${id} workflow using ${spec.servers.join(", ")}.`;
  const header = ["---", `name: ${JSON.stringify(name)}`, `description: ${JSON.stringify(description)}`];
  if (client !== "opencode") header.push("disable-model-invocation: true");
  const body = [
    ...header,
    "---",
    "",
    description,
    "",
    `Run \`sk codemode run ${server} ${id}\` to execute this workflow. Pass the user's inputs as a JSON object with \`--args\`. Omit that flag for an empty input. If a required input is missing, ask for it.`,
    "If sk requires confirmation, ask before passing the exact tool named in the message with --confirm. Report the result of the workflow.",
    ...(client === "opencode" ? ["", "User input: $ARGUMENTS"] : []),
    "",
  ].join("\n");
  return signed(body);
}

function replace(file: string, value: string, existing: boolean) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, value, { mode: 0o600, flag: "wx" });
    if (existing) renameSync(tmp, file);
    else linkSync(tmp, file);
  } catch (error) {
    // Another harness can finish installing the same file while ours is being written.
    if ((error as NodeJS.ErrnoException).code !== "EEXIST" || current(file) !== value) throw error;
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
function inside(root: string, file: string) {
  let parent = dirname(file);
  while (!lstatSync(parent, { throwIfNoEntry: false })) parent = dirname(parent);
  const path = relative(realpathSync(root), realpathSync(parent));
  if (isAbsolute(path) || path.split(/[\\/]/)[0] === "..") throw Error(`workflow picker path leads outside ${root}: ${file}`);
}
function current(file: string) {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return undefined;
  if (!info.isFile()) throw Error(`existing workflow picker path is not a regular file: ${file}`);
  return read(file);
}

export function planWorkflowMenus(manifest: string, allowed: readonly string[] = clients, remove = false) {
  const layers = remove ? [] : manifestLayers(manifest);
  if (!remove) codePolicies(layers); // Validate merged policies before writing any scope.
  const byScope = new Map<string, Map<string, Workflow>>();
  const scopes = new Map<string, string | undefined>([["user", undefined]]);
  for (const [level, file] of layerFiles(manifest)) {
    if (level !== "user") scopes.set(resolve(dirname(file)), resolve(dirname(file)));
  }
  const names = new Map<string, Workflow>();
  for (const layer of layers) {
    const root = layer.name === "user" ? "user" : resolve(dirname(layer.file));
    const selected = byScope.get(root) ?? new Map<string, Workflow>();
    for (const [server, policy] of codePolicies([layer])) {
      for (const [id, spec] of policy.workflows ?? []) {
        const name = (spec.picker ?? id).toLowerCase();
        const other = names.get(name.toLowerCase());
        if (other && (other.server !== server || other.id !== id || other.spec.file !== spec.file))
          throw Error(
            `workflow picker "${name}" is claimed by ${other.server}.${other.id} and ${server}.${id}; choose a different picker name`,
          );
        const workflow = { server, id, spec };
        selected.set(name, workflow);
        names.set(name.toLowerCase(), workflow);
      }
    }
    byScope.set(root, selected);
  }
  const plans: Scope[] = [];
  for (const [key, root] of scopes) {
    const h: Homes = root
      ? {
          claude: join(root, ".claude"),
          codex: join(root, ".agents"),
          cursor: join(root, ".cursor"),
          opencode: join(root, ".opencode"),
        }
      : agentHomes();
    const receipt = join(stateDir(), "workflow-menus", hash(JSON.stringify([key, ...clients.map((c) => h[c])])) + ".json");
    const before: string[] = existsSync(receipt) ? JSON.parse(read(receipt)) : [];
    if (!Array.isArray(before) || !before.every((n) => typeof n === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(n)))
      throw Error(`invalid workflow picker receipt: ${receipt}`);
    const selected = byScope.get(key) ?? new Map<string, Workflow>();
    const after = [...selected.keys()].sort(),
      actions: Action[] = [];
    if (!before.length && !after.length) continue;
    const destinations = new Map<string, string>();
    for (const name of after) {
      for (const { client, file } of files(h, name)) {
        if (!allowed.includes(client)) continue;
        const other = destinations.get(file);
        if (other) throw Error(`workflow pickers ${other} and ${name} both use ${file}; choose a different picker name`);
        destinations.set(file, name);
      }
    }
    for (const name of new Set([...before, ...after])) {
      const workflow = selected.get(name);
      for (const { client, file } of files(h, name)) {
        const install = workflow && allowed.includes(client);
        if (root) inside(root, file);
        else if (existsSync(h[client])) inside(h[client], file);
        const info = lstatSync(file, { throwIfNoEntry: false });
        if (!install && info && !info.isFile()) continue;
        if (!install && destinations.has(file)) continue;
        const old = current(file);
        const next = install ? content(name, workflow, client, file.endsWith(".yaml")) : undefined;
        if (old === next) continue;
        if (old !== undefined && !owned(old)) {
          if (install)
            throw Error(
              `workflow picker "${name}" would overwrite ${file}; choose another picker name or move the existing file`,
            );
          continue; // A locally edited command belongs to its author.
        }
        actions.push({ file, before: old, after: next });
      }
    }
    plans.push({ receipt, before, after, actions });
  }
  return plans;
}

export function applyWorkflowMenus(plans: Scope[], dry: boolean) {
  const notes: string[] = [];
  for (const { receipt, before, after, actions } of plans) {
    if (actions.length)
      notes.push(
        `${dry ? "would update" : "updated"} ${actions.length} workflow picker file(s) for ${[...new Set([...before, ...after])].join(", ")}`,
      );
    if (dry) continue;
    const combined = [...new Set([...before, ...after])].sort();
    // Record new names before touching files so interrupted installs and removals can be retried.
    if (JSON.stringify(combined) !== JSON.stringify(before))
      replace(receipt, JSON.stringify(combined) + "\n", existsSync(receipt));
    for (const { file, before: old, after: next } of actions) {
      const observed = current(file);
      if (observed === next) continue;
      if (observed !== old) throw Error(`workflow picker changed during sync: ${file}`);
      if (next !== undefined) replace(file, next, old !== undefined);
      else {
        rmSync(file, { force: true });
        if (file.endsWith("openai.yaml") || file.endsWith("SKILL.md")) {
          for (const parent of file.endsWith("openai.yaml") ? [dirname(file), dirname(dirname(file))] : [dirname(file)]) {
            try {
              rmdirSync(parent);
            } catch {
              /* A skill can have other files. */
            }
          }
        }
      }
    }
    if (!after.length) rmSync(receipt, { force: true });
    else if (combined.length !== after.length) replace(receipt, JSON.stringify(after) + "\n", true);
  }
  return notes;
}
