import { forgetCliConfirmation } from "./cli-confirmation.ts";
import { existsSync, lstatSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { compositions, groupedTask, referencedTools, toolReference } from "./composition.ts";
import { codePolicies, layerFiles, manifestLayers, validMcpName, type CodePolicy } from "./manifest-layers.ts";
import { npmEntry } from "./mcp-registrations.ts";
import { manifestPath } from "./paths.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";
import { isObject } from "./manifest-data.ts";
import { releases, type Inspect } from "./codemode-source.ts";
import { taskSkillRoot, removeTaskSkill } from "./task-groups.ts";
import { pruneTaskMenus } from "./menu.ts";
import { catalog } from "./sources.ts";
import { taskPicker } from "./task-picker.ts";
import { applyWorkflowMenus, planWorkflowMenus, type PickerCleanup } from "./workflow-menus.ts";

type Options = ReturnType<typeof taskPicker>;
const usage = "sk codemode update [package or task] [--check]";
export const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : undefined);

export function destination() {
  const files = layerFiles();
  return (
    files.find(([scope, path]) => scope === "directory" && existsSync(path))?.[1] ??
    files.find(([scope]) => scope === "repository")?.[1] ??
    resolve(".sk.json")
  );
}

type CommitOptions = { cleanup?: PickerCleanup & { pruneTask?: () => void }; afterWrite?: () => void };
export function commitManifest(file: string, previous: string | undefined, value: object | undefined, { cleanup, afterWrite }: CommitOptions = {}) {
  return withManifestLock(file, (target) => {
    if (read(file) !== previous) throw Error(`manifest changed during the picker, retry: ${file}`);
    const layers = layerFiles()
      .filter(([, path]) => (path === file && value !== undefined) || existsSync(path))
      .map(([name, path]) => ({
        name,
        file: path,
        value: path === file && value !== undefined ? value : JSON.parse(readFileSync(path, "utf8")),
      }));
    codePolicies(layers);
    const agents = layers.find((l) => l.name === "user")?.value.agents;
    const plans = planWorkflowMenus(manifestPath(), agents, false, layers, cleanup);
    const dropEmpty = cleanup && cleanup.root !== "user" && value && !Object.keys(value).length && !lstatSync(file).isSymbolicLink();
    // Keep the old definition available for retry until its picker files have been pruned.
    const prune = cleanup ? () => {
      applyWorkflowMenus(plans, false);
      cleanup.pruneTask?.();
    } : undefined;
    if (value && !dropEmpty) writeManifest(target, value, { beforeRename: prune });
    else {
      prune?.();
      if (dropEmpty) rmSync(target);
    }
    afterWrite?.();
    if (!cleanup) {
      try {
        applyWorkflowMenus(plans, false);
      } catch (error) {
        throw Error(`saved ${file}; run sk sync to finish updating pickers: ${error}`);
      }
    }
    return plans.reduce((total, plan) => total + plan.actions.length, 0);
  });
}

export function taskMatches(id: string) {
  const parts = id.split(".");
  if (!groupedTask(id) && (parts.length > 2 || !parts.every(validMcpName))) return [];
  const name = parts.at(-1)!;
  return layerFiles().flatMap(([scope, file]) => {
    if (groupedTask(id) && scope !== "user") return [];
    const previous = read(file);
    if (previous === undefined) return [];
    const manifest = JSON.parse(previous);
    const owner = parts.length === 2 ? manifest.codeMode?.[parts[0]] : manifest;
    if (!isObject(owner?.workflows) || !Object.hasOwn(owner.workflows, name)) return [];
    const field = parts.length === 2 ? `codeMode.${parts[0]}.workflows.${name}` : `workflows.${name}`;
    return [{ file, previous, manifest, owner, name, scope, field }];
  });
}

export function removeTask(id: string, file?: string) {
  const matches = taskMatches(id).filter(match => !file || match.file === file);
  if (!matches.length) throw Error(`no saved task ${id}`);
  if (matches.length > 1) throw Error(`task ${id} is declared in multiple manifests: ${matches.map(m => m.file).join(", ")}`);
  const { file: target, previous, manifest, owner, name, scope } = matches[0];
  const alias = owner.workflows[name]?.picker ?? name;
  if (alias !== false && !(validMcpName(alias) || groupedTask(alias))) throw Error(`invalid picker name for ${id}`);
  const taskSkill = groupedTask(id) ? catalog().find(skill => skill.dir === resolve(taskSkillRoot(), ...id.split(":"))) : undefined;
  delete owner.workflows[name];
  if (!Object.keys(owner.workflows).length) delete owner.workflows;
  const cleanup = {
    root: scope === "user" ? "user" : dirname(target),
    names: alias === false ? [] : [alias.toLowerCase()],
    pruneTask: taskSkill && (() => {
      pruneTaskMenus(taskSkill, manifest.agents);
      removeTaskSkill(resolve(taskSkill.dir, "SKILL.md"));
    }),
  };
  commitManifest(target, previous, manifest, { cleanup, afterWrite: () => forgetCliConfirmation(id, target) });
  console.log(`Removed ${id} from ${target}`);
}

export function cleanTasks() {
  let removed = 0;
  for (const [scope, file] of layerFiles()) {
    if (scope === "directory" || scope === "repository")
      removed += commitManifest(file, read(file), undefined, { cleanup: { root: dirname(file) } });
  }
  console.log(removed ? `Cleaned ${removed} stale workflow picker file(s).` : "No stale workflow picker files.");
}

function pinnedLayers() {
  return manifestLayers().flatMap((layer) =>
    [...codePolicies([layer])].flatMap(([name, p]) => (p.npm ? [{ file: layer.file, name, pin: p.npm }] : [])),
  );
}

export async function update(args: string[], ui: Options, inspect: Inspect, policies: Map<string, CodePolicy>) {
  const check = args.includes("--check"),
    names = args.filter((arg) => arg !== "--check");
  if (names.length > 1 || names[0]?.startsWith("-")) throw Error(usage);
  const recipes = compositions();
  const inRecipe = (id: string, server: string) =>
    referencedTools(recipes.get(id) ?? { file: "", steps: [] }).some((ref) => {
      const t = toolReference(ref);
      return t.source === "all" && t.server === server;
    });
  const pins = pinnedLayers().filter(
    (p) =>
      !names.length ||
      [p.name, p.pin.package].includes(names[0]) ||
      policies.get(p.name)?.workflows?.has(names[0]) ||
      inRecipe(names[0], p.name),
  );
  if (!pins.length) {
    if (names.length) throw Error(`no saved npm package named ${names[0]}`);
    console.log("No saved npm packages.");
    return;
  }
  if (check) {
    for (const { pin } of pins) {
      const { latest } = releases(pin.package);
      console.log(`${pin.package}  ${pin.version}  ${pin.version === latest ? "up to date" : "latest " + latest}`);
    }
    return;
  }
  const selected =
    pins.length === 1
      ? pins[0]
      : pins[
          Number(
            await ui.choose(
              "Update a package",
              pins.map((p, i) => ({ value: String(i + 1), label: `${p.pin.package}@${p.pin.version}  ${p.file}` })),
            ),
          ) - 1
        ];
  const { file, name, pin } = selected;
  const previous = read(file),
    manifest = JSON.parse(previous!);
  if (!isDeepStrictEqual(manifest.codeMode?.[name]?.npm, pin))
    throw Error("npm pin changed during selection; retry the update");
  const { latest, choices } = releases(pin.package);
  if (latest === pin.version) {
    console.log(`${pin.package}@${latest} is up to date.`);
    return;
  }
  const version = await ui.choose(`${pin.package} (installed ${pin.version})`, choices);
  if (version === pin.version) {
    console.log(`Keeping ${pin.package}@${version}.`);
    return;
  }
  const next = { ...pin, version };
  const to = await inspect(name, npmEntry(next), true, policies.get(name));
  const policy = policies.get(name)!;
  const expected = new Set([
    ...(policy.allow ?? []),
    ...[...(policy.workflows?.values() ?? [])].flatMap((w) => (w.tool ? [w.tool] : [])),
  ]);
  for (const flow of recipes.values())
    for (const ref of referencedTools(flow)) {
      const t = toolReference(ref);
      if (t.source === "all" && t.server === name) expected.add(t.tool);
    }
  const available = new Set(to.map((t) => t.name));
  const missing = [...expected].filter((tool) => !available.has(tool));
  const reviewable = [...recipes].filter(
    ([, flow]) =>
      flow.file === file && flow.mode === "tools" && referencedTools(flow).every((ref) => ref.startsWith(name + ".")),
  );
  const selectable = new Set(
    reviewable.flatMap(([, flow]) => referencedTools(flow).map((ref) => toolReference(ref).tool)),
  );
  const fixed = new Set([...(policy.workflows?.values() ?? [])].flatMap((w) => (w.tool ? [w.tool] : [])));
  for (const [id, flow] of recipes) {
    if (reviewable.some(([task]) => task === id)) continue;
    for (const ref of referencedTools(flow)) {
      const t = toolReference(ref);
      if (t.source === "all" && t.server === name) fixed.add(t.tool);
    }
  }
  if (missing.length && (!ui.tty || missing.some((t) => fixed.has(t) || !selectable.has(t)))) {
    throw Error(`${pin.package}@${version} is missing ${missing.join(", ")}; kept ${pin.version}`);
  }
  const old = await inspect(name, npmEntry(pin), true, policy);
  const changed = to.filter(
    (t) => expected.has(t.name) && !isDeepStrictEqual(old.find((o) => o.name === t.name)?.inputSchema, t.inputSchema),
  );
  const added = to.filter((t) => !old.some((o) => o.name === t.name)).map((t) => t.name);
  const removed = old.filter((t) => !available.has(t.name)).map((t) => t.name);
  console.log(`Tools in ${version}: ${to.map((t) => t.name).join(", ")}`);
  if (added.length) console.log("New: " + added.join(", "));
  if (removed.length) console.log("Removed: " + removed.join(", "));
  if (changed.length) {
    console.error("Changed input schemas: " + changed.map((t) => t.name).join(", "));
    if ((await ui.choose("Apply this update?", [{ value: "keep" }, { value: "update" }])) === "keep") return;
  }
  if (ui.tty && (added.length || removed.length || changed.length)) {
    const allowed = new Set(
      (manifest.codeMode[name].allow ?? []).filter((t: string) => available.has(t) && !selectable.has(t)),
    );
    for (const tool of fixed) allowed.add(tool);
    for (const [id, flow] of reviewable) {
      const initial = referencedTools(flow)
        .map((ref) => toolReference(ref).tool)
        .filter((t) => available.has(t));
      const eligible = to.filter((t) => !policy.deny.includes(t.name));
      const names = await ui.many(
        "Review tools for " + id,
        eligible.map((t) => ({ value: t.name })),
        initial,
      );
      for (const tool of names) allowed.add(tool);
      const spec = manifest.workflows[id];
      spec.steps = names.map((tool) => ({ tool: name + "." + tool }));
      if (!names.includes("resolve-library-id") || !names.includes("query-docs")) {
        delete spec.route;
        delete spec.libraries;
      }
      for (const field of Object.keys(spec.defaults ?? {})) {
        if (!names.every((n) => Object.hasOwn(to.find((t) => t.name === n)?.inputSchema?.properties ?? {}, field)))
          throw Error("saved input " + field + " is unavailable in the chosen tools for " + id);
      }
      delete spec.inputKey;
      delete spec.inputType;
      if (names.length === 1) {
        const tool = to.find((t) => t.name === names[0]);
        const free = tool?.inputSchema?.required?.filter((k) => !Object.hasOwn(spec.defaults ?? {}, k)) ?? [];
        if (free.length === 1) spec.inputKey = free[0];
      }
    }
    if (reviewable.length) manifest.codeMode[name].allow = [...allowed];
  }
  manifest.codeMode[name].npm = next;
  commitManifest(file, previous, manifest);
  console.log(`Updated ${pin.package} from ${pin.version} to ${version}.`);
}
