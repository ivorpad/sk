import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { draftBindings, missingBindings, positionalField } from "./task-bindings.ts";
import { PickerCancelled, shellArg, taskPicker as picker, type Choice } from "./task-picker.ts";
import { libraryKey, libraryMatches } from "./context7-task.ts";
import { npmExecutables } from "./npm-server.ts";
import { isDeepStrictEqual } from "node:util";
import { npmEntry, toolResolver } from "./mcp-registrations.ts";
import {
  compositions,
  positional,
  referencedTools,
  registrationSteps,
  toolReference,
  validateBindings,
  workflowMetadata,
  type Composition,
  type Step,
} from "./composition.ts";
import { taskServers, taskSources, hasPorter } from "./codemode-config.mjs";
import {
  codePolicies,
  layerFiles,
  manifestLayers,
  validMcpName,
  validPackage,
  validVersion,
  type CodePolicy,
  type NpmPin,
} from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { Trace } from "./composed-calls.ts";
import type { ServerEntry } from "./mcp-client.ts";
import { manifestPath } from "./paths.ts";
import { isObject } from "./manifest-data.ts";
import { applyWorkflowMenus, planWorkflowMenus, type PickerCleanup } from "./workflow-menus.ts";

type Inspect = (name: string, entry: ServerEntry, native: boolean) => Promise<McpTool[]>;
type Options = ReturnType<typeof picker>;
type OpenResolver = (
  ref: string,
  policies: Map<string, CodePolicy>,
) => Promise<{
  requiresConfirmation: boolean;
  lookup(library: string, approved: boolean, signal?: AbortSignal): Promise<unknown>;
}>;
const usage = "sk codemode update [package or task] [--check]";
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : undefined);

function releases(pkg: string) {
  if (!validPackage(pkg)) throw Error("expected an npm package name such as chrome-devtools-mcp");
  const r = spawnSync("npm", ["view", pkg, "dist-tags", "versions", "--json"], {
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (r.error || r.status !== 0)
    throw Error(
      `could not read npm versions for ${pkg}: ${r.error?.message ?? "check the package name and npm registry"}`,
    );
  const metadata = JSON.parse(r.stdout);
  const latest = metadata["dist-tags"]?.latest;
  const versions = [metadata.versions].flat().filter(validVersion) as string[];
  if (!validVersion(latest) || !versions.includes(latest))
    throw Error(`npm returned no published latest version for ${pkg}`);
  const choices = [latest, ...versions.reverse().filter((v) => v !== latest)].map((value) => ({
    value,
    label: value === latest ? "latest (recommended)" : undefined,
  }));
  return { latest, choices };
}

function destination() {
  const files = layerFiles();
  return (
    files.find(([scope, path]) => scope === "directory" && existsSync(path))?.[1] ??
    files.find(([scope]) => scope === "repository")?.[1] ??
    resolve(".sk.json")
  );
}

function commitManifest(file: string, previous: string | undefined, value: object | undefined, cleanup?: PickerCleanup) {
  mkdirSync(dirname(file), { recursive: true });
  const target = existsSync(file) ? realpathSync(file) : file;
  const tmp = target + "." + randomUUID() + ".tmp",
    lock = target + ".codemode-lock";
  mkdirSync(lock, { mode: 0o700 });
  try {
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
    const dropEmpty = cleanup && value && !Object.keys(value).length && !lstatSync(file).isSymbolicLink();
    if (value && !dropEmpty)
      writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", {
        mode: previous === undefined ? 0o600 : statSync(file).mode,
        flag: "wx",
      });
    // Keep the old definition available for retry until its picker files have been pruned.
    if (cleanup) applyWorkflowMenus(plans, false);
    if (dropEmpty) rmSync(target);
    else if (value) renameSync(tmp, target);
    if (!cleanup) {
      try {
        applyWorkflowMenus(plans, false);
      } catch (error) {
        throw Error(`saved ${file}; run sk sync to finish updating pickers: ${error}`);
      }
    }
    return plans.reduce((total, plan) => total + plan.actions.length, 0);
  } finally {
    rmSync(tmp, { force: true });
    rmSync(lock, { recursive: true, force: true });
  }
}

function removeTask(id: string) {
  const parts = id.split(".");
  if (parts.length > 2 || !parts.every(validMcpName)) throw Error("usage: sk codemode remove <task>");
  const name = parts.at(-1)!;
  const matches = layerFiles().filter(([scope]) => scope !== "user").flatMap(([, file]) => {
    const previous = read(file);
    if (previous === undefined) return [];
    const manifest = JSON.parse(previous);
    const owner = parts.length === 2 ? manifest.codeMode?.[parts[0]] : manifest;
    if (!isObject(owner?.workflows) || !Object.hasOwn(owner.workflows, name)) return [];
    return [{ file, previous, manifest, owner }];
  });
  if (!matches.length) throw Error(`no saved task ${id} in this project`);
  if (matches.length > 1) throw Error(`task ${id} is declared in multiple manifests: ${matches.map(m => m.file).join(", ")}`);
  const { file, previous, manifest, owner } = matches[0];
  const alias = owner.workflows[name]?.picker ?? name;
  if (alias !== false && !validMcpName(alias)) throw Error(`invalid picker name for ${id}`);
  delete owner.workflows[name];
  if (!Object.keys(owner.workflows).length) delete owner.workflows;
  commitManifest(file, previous, manifest, { root: dirname(file), names: alias === false ? [] : [alias.toLowerCase()] });
  console.log(`Removed ${id} from ${file}`);
}

function cleanTasks() {
  let removed = 0;
  for (const [scope, file] of layerFiles()) {
    if (scope === "directory" || scope === "repository")
      removed += commitManifest(file, read(file), undefined, { root: dirname(file) });
  }
  console.log(removed ? `Cleaned ${removed} stale workflow picker file(s).` : "No stale workflow picker files.");
}

function pinnedLayers() {
  return manifestLayers().flatMap((layer) =>
    [...codePolicies([layer])].flatMap(([name, p]) => (p.npm ? [{ file: layer.file, name, pin: p.npm }] : [])),
  );
}

async function update(args: string[], ui: Options, inspect: Inspect, policies: Map<string, CodePolicy>) {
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
  const to = await inspect(name, npmEntry(next), true);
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
  const old = await inspect(name, npmEntry(pin), true);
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

type Trial = (
  name: string,
  flow: Composition,
  input: unknown,
  confirmed: Set<string>,
  policies: Map<string, CodePolicy>,
  displayResult?: boolean,
  trace?: Trace,
) => Promise<unknown>;

function sourceChoices(scope?: string): Choice[] {
  const rows = (scope ? [scope] : taskSources()).flatMap((kind) =>
    [...taskServers(kind)].filter(([name]) => validMcpName(name)).map(([name, entry]) => ({ kind, name, entry })),
  );
  return rows.map(({ kind, name, entry }) => ({
    value: kind + ":" + name,
    label: rows.some((row) => row.name === name && !isDeepStrictEqual(row.entry, entry))
      ? "another " + name + " registration differs"
      : undefined,
  }));
}

// List schemas only when the user asks to search by tool. Opening the server
// picker alone must not start every installed stdio server.
async function findTool(
  query: string,
  ui: Options,
  inspect: Inspect,
  policies: Map<string, CodePolicy>,
  exact: boolean,
) {
  if (!query.trim()) throw Error("enter a tool name to search for");
  const matches: Choice[] = [];
  const unavailable: string[] = [];
  const native = !hasPorter();
  for (const source of taskSources()) {
    for (const [server, entry] of taskServers(source)) {
      if (!validMcpName(server)) continue;
      const policy = policies.get(server);
      try {
        const tools = await inspect(server, entry, native);
        for (const tool of tools) {
          if (policy?.deny.includes(tool.name) || (policy?.allow && !policy.allow.includes(tool.name))) continue;
          if (exact ? tool.name !== query : !tool.name.toLowerCase().includes(query.toLowerCase())) continue;
          matches.push({ value: source + ":" + server + "." + tool.name, label: tool.description?.split("\n")[0] });
        }
      } catch {
        unavailable.push(source + ":" + server);
      }
    }
  }
  if (unavailable.length) console.error("Could not read tools from " + unavailable.join(", "));
  if (!matches.length) throw Error("no available tool matches " + query);
  if (matches.length === 1 && !unavailable.length) return matches[0].value;
  if (exact && !ui.tty) throw Error("specify a qualified tool: " + matches.map((m) => m.value).join(" or "));
  return ui.choose("Choose the tool and source", matches, "Use --tool with a qualified name from this list.");
}

async function searchNpm(query: string, signal: AbortSignal) {
  const url = new URL("https://registry.npmjs.org/-/v1/search");
  url.search = new URLSearchParams({ text: query, size: "20" }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
  if (!response.ok) throw Error("npm search failed with HTTP " + response.status);
  const { objects } = (await response.json()) as {
    objects: { package: { name: string; version: string }; downloads?: { monthly?: number } }[];
  };
  return objects
    .filter((row) => validPackage(row.package.name))
    .map((row) => ({
      name: row.package.name,
      source: row.package.version,
      installs: row.downloads?.monthly,
    }));
}

async function selectSource(
  value: string | undefined,
  ui: Options,
  task: string,
  policies: Map<string, CodePolicy>,
  inspect: Inspect,
  executable?: string,
) {
  let searchedTool: string | undefined;
  if (!value || taskSources().includes(value)) {
    ui.start();
    const scope = value;
    const choices = await ui.lookup(
      "Reading MCP servers…",
      async () => sourceChoices(scope),
      (rows) => "Found " + rows.length + " MCP servers",
    );
    if (!value)
      choices.push(
        { value: "Search tools", label: "Find a tool across configured servers" },
        { value: "npm package…", label: "Pin a package to an exact version" },
      );
    value = await ui.choose(
      value ? value + " servers" : "Where do " + task + "'s tools come from?",
      choices,
      "Supply --from <source:server> or --from <package@version>.",
    );
    if (value === "npm package…") {
      const selected = await ui.search("Search npm:", "mcp", "No packages found", searchNpm);
      if (!selected) return ui.cancel();
      value = selected.name;
    }
    if (value === "Search tools") {
      const ref = await findTool(await ui.ask("Tool name"), ui, inspect, policies, false);
      value = ref.slice(0, ref.lastIndexOf("."));
      searchedTool = toolReference(ref).tool;
    }
  }
  if (value.includes(":")) {
    if (executable) throw Error("--executable requires an npm package");
    const [kind, name, extra] = value.split(":");
    if (extra !== undefined || !taskSources().includes(kind) || !validMcpName(name))
      throw Error("invalid server source " + value);
    const server = taskServers(kind).get(name);
    if (!server) throw Error("unknown registered server " + value);
    return { name, prefix: value + ".", entry: server as ServerEntry, native: !hasPorter(), searchedTool };
  }
  const at = value.lastIndexOf("@");
  const pkg = at > 0 ? value.slice(0, at) : value;
  const exact = at > 0 ? value.slice(at + 1) : undefined;
  if (!validPackage(pkg) || (exact !== undefined && !validVersion(exact)))
    throw Error("expected package or package@exact.version");
  const version =
    exact ?? (await ui.choose("Version of " + pkg, releases(pkg).choices, "Supply --from " + pkg + "@<version>."));
  const pin: NpmPin = { package: pkg, version };
  const bins = npmExecutables(pin);
  if (!bins.length) throw Error(pkg + "@" + version + " does not publish a server executable");
  if (executable && !bins.includes(executable))
    throw Error("unknown executable " + executable + "; choose from " + bins.join(", "));
  pin.executable =
    executable ??
    (bins.includes(basename(pkg))
      ? basename(pkg)
      : bins.length === 1
        ? bins[0]
        : await ui.choose(
            "Server executable",
            bins.map((value) => ({ value })),
            "Supply --executable <name>.",
          ));
  pin.args = [];
  const name = "npm-" + task;
  if (!validMcpName(name) || (policies.has(name) && !isDeepStrictEqual(policies.get(name)?.npm, pin)))
    throw Error("server name already in use: " + name);
  return { name, prefix: name + ".", pin, entry: npmEntry(pin), native: true };
}

function flags(args: string[]) {
  const steps: string[] = [],
    defaults: Record<string, string> = Object.create(null);
  let from: string | undefined,
    bindings: string | undefined,
    library: string | undefined,
    choice: string | undefined,
    executable: string | undefined,
    confirm: string | undefined,
    append = false,
    yes = false;
  for (let i = 0; i < args.length; i++) {
    const k = args[i];
    if (k === "--append") {
      append = true;
      continue;
    }
    if (k === "--yes") {
      yes = true;
      continue;
    }
    if (k === "--cli") {
      steps.push(k);
      while (
        i + 1 < args.length &&
        !["--tool", "--script", "--cli", "--from", "--set", "--bindings", "--yes", "--append"].includes(args[i + 1])
      )
        steps.push(args[++i]);
      continue;
    }
    if (!["--from", "--set", "--bindings", "--library", "--choice", "--executable", "--confirm"].includes(k)) {
      steps.push(k);
      continue;
    }
    const v = args[++i];
    if (!v || v.startsWith("--")) throw Error(k + " needs a value");
    if (k === "--from") {
      if (from) throw Error("supply --from once");
      from = v;
    }
    if (k === "--bindings") bindings = v;
    if (k === "--library") {
      if (library || !v.trim()) throw Error("supply one library name");
      library = v.trim();
    }
    if (k === "--choice") choice = v;
    if (k === "--executable") executable = v;
    if (k === "--confirm") confirm = v;
    if (k === "--set") {
      const at = v.indexOf("=");
      if (at <= 0 || !validMcpName(v.slice(0, at))) throw Error("--set expects field=value");
      defaults[v.slice(0, at)] = v.slice(at + 1);
    }
  }
  if (choice && !library) throw Error("--choice needs --library during setup");
  if (confirm && !library) throw Error("--confirm requires --library");
  if (executable && !from) throw Error("--executable requires --from <package@version>");
  return { steps, from, bindings, defaults, yes, append, library, choice, executable, confirm };
}

async function chooseLibrary(
  flow: Composition,
  library: string | undefined,
  choice: string | undefined,
  ui: Options,
  openResolver: OpenResolver,
  policies: Map<string, CodePolicy>,
  confirm?: string,
) {
  const ref = referencedTools(flow).find((ref) => ref.endsWith(".resolve-library-id"));
  if (flow.route !== "context7-docs" || !ref)
    throw Error("--library requires a docs task with resolve-library-id and query-docs");
  if (confirm && confirm !== ref) throw Error("--confirm expects " + ref);
  const live = ui.tty && !choice;
  let approved = confirm === ref;
  if (live && !approved) {
    approved = await ui.consent("Allow library lookups using " + ref + " while you type?");
    if (!approved) return;
  }
  const resolver = await ui.lookup(
    "Connecting to " + ref + "…",
    () => openResolver(ref, policies),
    () => "Connected to " + ref,
  );
  if (resolver.requiresConfirmation && !approved) {
    if (!ui.tty) throw Error("confirm " + ref + " with the user, then pass --confirm " + ref);
    approved = await ui.consent("Allow the library lookup using " + ref + "?");
    if (!approved) return;
  }
  const matches = async (query: string, signal?: AbortSignal) =>
    libraryMatches(await resolver.lookup(query, approved, signal));
  if (live) {
    const row = await ui.search("Library to remember:", library ?? "", "No libraries found", async (query, signal) =>
      query.trim() ? (await matches(query.trim(), signal)).map((m) => ({ name: m.id, source: m.title })) : [],
    );
    if (!row) return;
    library = row.query.trim();
    choice = row.name;
  } else {
    if (!library) throw Error("supply --library <name>");
    const rows = await matches(library);
    if (!rows.length) throw Error("Context7 returned no recognizable library IDs for " + library);
    if (choice && !rows.some((row) => row.id === choice))
      throw Error("library ID is absent from this resolver result: " + choice);
    choice ??= await ui.choose(
      "Save a library for " + library,
      rows.map((m) => ({ value: m.id, label: m.title })),
      "Supply --choice <library-id> from this list.",
    );
  }
  const key = libraryKey(flow.libraries, library) ?? library;
  return {
    key,
    id: choice,
    libraries: { ...flow.libraries, [key]: choice },
    flags: ["--library", key, "--choice", choice, ...(resolver.requiresConfirmation ? ["--confirm", ref] : [])],
  };
}

export async function author(
  args: string[],
  policies: Map<string, CodePolicy>,
  inspect: Inspect,
  trial: Trial,
  openResolver: OpenResolver,
) {
  if (args[0] === "remove") {
    if (args.length !== 2) throw Error("usage: sk codemode remove <task>");
    removeTask(args[1]);
    return 0;
  }
  if (args[0] === "clean") {
    if (args.length !== 1) throw Error("usage: sk codemode clean");
    cleanTasks();
    return 0;
  }
  const ui = picker(args[0] === "update");
  try {
    if (args[0] === "update") {
      await update(args.slice(1), ui, inspect, policies);
      return 0;
    }
    const name = args[1];
    if (!validMcpName(name))
      throw Error("Usage: sk codemode add <task> [--from <source:server> | <package@version>] [--tool <name>]...");
    const options = flags(args.slice(2)),
      file = destination(),
      previous = read(file);
    const manifest = JSON.parse(previous ?? "{}");
    const existing = compositions().get(name);
    if (existing && existing.file !== file) throw Error(`edit ${name} from its manifest directory: ${existing.file}`);
    if (existing && !ui.tty && args.length === 2)
      throw Error(`task ${name} is saved in ${file}. Run sk codemode add ${name} in a terminal to edit it.`);
    if (ui.tty && args.length === 2) {
      const { compose } = await import("./compose-picker.ts");
      const saved = await compose(name, ui, sourceChoices(), async source => {
        const [scope, server] = source.split(":");
        const entry = taskServers(scope).get(server);
        if (!entry) throw Error("unknown registered server " + source);
        const policy = policies.get(server);
        return (await inspect(server, entry, !hasPorter())).filter(tool =>
          !policy?.deny.includes(tool.name) && (!policy?.allow || policy.allow.includes(tool.name)));
      }, (calls, input, confirmed, trace) => trial(name, {file, steps: calls, calls}, input, confirmed, policies, false, trace), calls => {
        manifest.workflows = { ...manifest.workflows, [name]: { ...workflowMetadata(manifest.workflows?.[name]), steps: calls } };
        commitManifest(file, previous, manifest);
      }, existing, dirname(file));
      if (saved) {
        ui.saved(`Saved ${name} in ${file}`, [name], true);
        return 0;
      }
    }
    if (existing?.calls && options.append) throw Error("add a call in the picker with sk codemode add " + name);
    if (options.library && existing && !options.from && !options.steps.length) {
      if (options.bindings || Object.keys(options.defaults).length)
        throw Error("configure the library separately from step bindings or defaults");
      const selection = await chooseLibrary(
        existing,
        options.library,
        options.choice,
        ui,
        openResolver,
        policies,
        options.confirm,
      );
      if (!selection) return 0;
      manifest.workflows[name].libraries = selection.libraries;
      commitManifest(file, previous, manifest);
      ui.saved(`Saved ${selection.key} → ${selection.id} in ${file}`, [name, ...selection.flags]);
      return 0;
    }
    const base = options.append ? existing : undefined;
    if (options.append && (!base || base.file !== file)) throw Error("append needs a task already saved in " + file);
    if (base?.defaults) options.defaults = { ...base.defaults, ...options.defaults };
    const catalog = new Map<string, McpTool>(),
      resolved = new Map<string, McpTool[]>();
    const replay = [name, ...(options.append ? ["--append"] : [])];
    let steps: Step[], mode: "tools" | undefined, route: "context7-docs" | undefined;
    if (options.from || !options.steps.length || options.steps.join(" ") === "--tool") {
      mode = "tools";
      const src = await selectSource(options.from, ui, name, policies, inspect, options.executable);
      const source = src.pin ? src.pin.package + "@" + src.pin.version : src.prefix.slice(0, -1);
      if (base && base.mode !== "tools")
        throw Error("append to a sequence with --tool source:server.tool, --script, or --cli");
      const otherLayers = "pin" in src && base ? manifestLayers().filter((layer) => layer.file !== file) : undefined;
      const policy = otherLayers ? codePolicies(otherLayers).get(src.name) : policies.get(src.name);
      if (options.steps.length < 2) ui.start();
      const tools = await ui.lookup(
        "Reading tools from " + source + "…",
        async () =>
          (await inspect(src.name, src.entry, src.native)).filter(
            (t) => !policy?.deny.includes(t.name) && (!policy?.allow || policy.allow.includes(t.name)),
          ),
        (rows) => "Found " + rows.length + (rows.length === 1 ? " tool" : " tools"),
      );
      const explicit =
        options.steps.length > 1
          ? registrationSteps(
              options.steps.map((v, i, a) => (a[i - 1] === "--tool" ? src.prefix + v : v)),
              file,
            )
          : [];
      if (explicit.some((s) => !("tool" in s)))
        throw Error("--from selects tools; use qualified --tool references in a sequence");
      const selected = explicit.length
        ? explicit.map((s) => (s as { tool: string }).tool.slice(src.prefix.length))
        : src.searchedTool
          ? [src.searchedTool]
          : await ui.many(
              "Select tools from " + source,
              tools.map((t) => ({ value: t.name, label: t.description })),
              [],
              "Use sk codemode add " +
                name +
                " --from " +
                shellArg(source) +
                " --tool <name>. Repeat --tool to select several.",
            );
      replay.push("--from", source);
      if (src.pin?.executable && src.pin.executable !== basename(src.pin.package))
        replay.push("--executable", src.pin.executable);
      for (const tool of selected) replay.push("--tool", tool);
      const oldRefs = base ? referencedTools(base) : [];
      const names = [
        ...new Set([...oldRefs.filter((r) => r.startsWith(src.prefix)).map((r) => toolReference(r).tool), ...selected]),
      ];
      steps = names.map((n) => {
        const ref = src.prefix + n,
          schema = tools.find((t) => t.name === n);
        if (!schema) throw Error("tool unavailable or denied: " + ref);
        catalog.set(ref, schema);
        return { tool: ref };
      });
      if (base) steps = [...base.steps, ...steps.filter((s) => "tool" in s && !oldRefs.includes(s.tool))];
      if ("pin" in src && src.pin) {
        manifest.codeMode = {
          ...manifest.codeMode,
          [src.name]: { ...manifest.codeMode?.[src.name], npm: src.pin, allow: [...new Set(names)] },
        };
      }
      if (
        names.includes("resolve-library-id") &&
        names.includes("query-docs") &&
        tools.find((t) => t.name === "resolve-library-id")?.inputSchema?.properties?.libraryName &&
        tools.find((t) => t.name === "query-docs")?.inputSchema?.properties?.libraryId
      )
        route = "context7-docs";
    } else {
      for (let i = 1; i < options.steps.length; i++) {
        if (options.steps[i - 1] === "--tool" && validMcpName(options.steps[i])) {
          options.steps[i] = await findTool(options.steps[i], ui, inspect, policies, true);
        }
      }
      if (base?.mode === "tools" && base.steps.length > 1)
        throw Error("append tools with --from, or create a separate ordered sequence");
      steps = [...(base?.steps ?? []), ...registrationSteps(options.steps, file)];
    }
    const resolveTool = toolResolver(policies);
    for (const s of steps)
      if ("tool" in s && !catalog.has(s.tool)) {
        let ref = s.tool,
          binding;
        try {
          binding = resolveTool(ref);
        } catch (err) {
          if (!ui.tty || !(err instanceof Error) || !err.message.startsWith("multiple registrations")) throw err;
          const alternatives = err.message.split("; specify ")[1].split(" or ");
          ref = await ui.choose(
            "Choose a registration for " + ref,
            alternatives.map((value) => ({ value })),
          );
          binding = resolveTool(ref);
        }
        const { server, tool } = toolReference(ref),
          key = binding.reference.slice(0, binding.reference.lastIndexOf("."));
        if (!resolved.has(key)) resolved.set(key, await inspect(server, binding.entry, binding.native));
        const schema = resolved.get(key)!.find((t) => t.name === tool),
          policy = policies.get(server);
        if (!schema || policy?.deny.includes(tool) || (policy?.allow && !policy.allow.includes(tool)))
          throw Error("tool unavailable or denied: " + ref);
        s.tool = binding.reference;
        catalog.set(s.tool, schema);
      }
    const first = steps[0];
    const firstTool = "tool" in first ? catalog.get(first.tool) : undefined;
    const free = firstTool?.inputSchema?.required?.filter((k) => !Object.hasOwn(options.defaults, k)) ?? [];
    if (Object.keys(options.defaults).length && !firstTool) throw Error("--set requires an MCP input");
    for (const k of Object.keys(options.defaults))
      if (![...catalog.values()].some((t) => Object.hasOwn(t.inputSchema?.properties ?? {}, k)))
        throw Error("unknown saved argument " + k);
    const draft =
      mode === "tools"
        ? { ...positionalField(firstTool), bindings: {}, notes: [], unresolved: [] }
        : await draftBindings(steps, catalog, file);
    const key = free.length === 1 ? free[0] : draft.inputKey;
    const flow: Composition = {
      file,
      steps,
      ...(mode && { mode }),
      ...((route ?? (mode && base?.route)) && { route: route ?? base?.route }),
      ...(existing?.libraries && (route || base?.route) && { libraries: existing.libraries }),
      ...(base?.description && { description: base.description }),
      ...(base?.picker !== undefined && { picker: base.picker }),
      ...(key && { inputKey: key }),
      ...(draft.inputType && { inputType: draft.inputType }),
      ...(Object.keys(options.defaults).length && { defaults: options.defaults }),
    };
    const bindingOptions = {
      ...draft.bindings,
      ...base?.bindings,
      ...(options.bindings && validateBindings(JSON.parse(options.bindings), steps.length)),
    };
    if (Object.keys(bindingOptions).length) flow.bindings = bindingOptions;
    let unresolved = missingBindings(steps, catalog, bindingOptions, draft.unresolved);
    if (mode !== "tools" && steps.length > 1) {
      ui.note(draft.notes.join("\n"), "How " + name + " chains its steps");
      if (unresolved.length) console.error(unresolved.join("\n"));
      if (ui.tty && !options.yes)
        for (;;) {
          const action = await ui.choose("Review task bindings", [
            { value: "save" },
            { value: "edit" },
            { value: "try" },
          ]);
          if (action === "save") {
            if (!unresolved.length) break;
            console.error("Edit the missing bindings first.");
            continue;
          }
          if (action === "edit") {
            const n = await ui.ask("Step number");
            const b = await ui.ask(
              "Input path, JSON field map, or JSON argument list",
              JSON.stringify(flow.bindings?.[n] ?? (Number(n) === 1 ? "input" : "step" + (Number(n) - 1))),
            );
            let value: unknown;
            try {
              value = JSON.parse(b);
            } catch {
              value = b;
            }
            flow.bindings = validateBindings({ ...flow.bindings, [n]: value }, steps.length);
            unresolved = missingBindings(steps, catalog, flow.bindings, draft.unresolved);
            console.error(JSON.stringify(flow.bindings));
            continue;
          }
          const sample = await ui.ask("Trial input (value or JSON object)");
          const approved = new Set<string>();
          for (;;) {
            try {
              await trial(
                name,
                flow,
                sample.startsWith("{") ? JSON.parse(sample) : positional(sample, flow.inputKey, flow.inputType),
                approved,
                policies,
              );
              break;
            } catch (e) {
              const msg = e instanceof Error ? e.message : String(e);
              console.error(msg);
              const token = /then pass --confirm (\S+)$/.exec(msg)?.[1];
              if (
                !token ||
                (await ui.choose("Run this trial call?", [{ value: "cancel" }, { value: "confirm" }])) !== "confirm"
              )
                break;
              approved.add(token);
            }
          }
        }
      if (unresolved.length) throw Error(unresolved.join("\n") + "; supply --bindings");
    }
    if (mode === "tools" && steps.length > 1 && ui.started) {
      const summary =
        flow.route === "context7-docs"
          ? "At setup: resolve-library-id finds libraries to save.\nAt run: query-docs receives the saved library ID and the question."
          : referencedTools(flow).join("\n");
      ui.note(summary, flow.route ? "How " + name + " looks up docs" : "Tools available to " + name);
    }
    if (!mode) {
      for (const step of steps.slice(base?.steps.length ?? 0)) {
        if ("tool" in step) replay.push("--tool", step.tool);
        else if ("script" in step) {
          const [path, member] = step.script.split("#");
          replay.push("--script", relative(process.cwd(), resolve(dirname(file), path)) + (member ? "#" + member : ""));
        } else replay.push("--cli", ...step.cli);
      }
      if (flow.bindings) replay.push("--bindings", JSON.stringify(flow.bindings));
      if (steps.length > 1) replay.push("--yes");
    } else if (options.bindings) replay.push("--bindings", options.bindings);
    for (const [field, value] of Object.entries(options.defaults)) replay.push("--set", field + "=" + value);
    if (options.library || (flow.route === "context7-docs" && ui.started && !options.yes)) {
      const draftPolicies = codePolicies([
        ...manifestLayers().filter((layer) => layer.file !== file),
        { file, value: manifest },
      ]);
      const selection = await chooseLibrary(
        flow,
        options.library,
        options.choice,
        ui,
        openResolver,
        draftPolicies,
        options.confirm,
      );
      if (selection) {
        flow.libraries = selection.libraries;
        replay.push(...selection.flags);
      }
    }
    const { file: unused, ...settings } = flow;
    const saved = manifest.workflows?.[name];
    const definition = { ...workflowMetadata(saved), ...settings };
    // Repeating the tool selection can add or change a library on the same docs task.
    const comparable =
      saved?.route === "context7-docs" && definition.libraries ? { ...saved, libraries: definition.libraries } : saved;
    if (!base && existing && !isDeepStrictEqual(comparable, definition)) {
      if (!ui.tty) throw Error(`task ${name} already exists in ${file}. Run sk codemode add ${name} in a terminal to replace it.`);
      const action = await ui.choose(`Replace the saved /${name} command?`, [
        { value: "keep", title: "Keep current command" }, { value: "replace", title: "Replace /" + name },
      ]);
      if (action === "keep") return 0;
    }
    manifest.workflows = { ...manifest.workflows, [name]: definition };
    commitManifest(file, previous, manifest);
    ui.saved(`Saved ${name} in ${file}. Run with sk run ${name}`, replay);
    return 0;
  } catch (err) {
    if (err instanceof PickerCancelled) return 0;
    throw err;
  } finally {
    ui.close();
  }
}
