import { writeSkill } from "./portable-skill.ts";
import { library } from "./library.ts";
import { basename, dirname, relative, resolve } from "node:path";
import { draftBindings, missingBindings, positionalField } from "./task-bindings.ts";
import { PickerCancelled, shellArg, taskPicker as picker } from "./task-picker.ts";
import { libraryKey, libraryMatches } from "./context7-task.ts";
import { isDeepStrictEqual } from "node:util";
import { allowed, registrationPolicy, toolResolver } from "./mcp-registrations.ts";
import {
  compositions,
  groupedTask,
  referencedTools,
  registrationSteps,
  toolReference,
  validateBindings,
  workflowMetadata,
  type Composition,
  type Step,
} from "./composition.ts";
import { taskRegistrations, porterChosen } from "./codemode-config.ts";
import {
  codePolicies,
  manifestLayers,
  validMcpName,
  type CodePolicy,
} from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { Trace } from "./composed-calls.ts";
import { manifestPath } from "./paths.ts";
import { authorFlags as flags } from "./codemode-author-flags.ts";
import { rememberCliConfirmation } from "./cli-confirmation.ts";
import { chooseCliConfirmation } from "./cli-picker.ts";
import { findTool, selectSource, sourceChoices, type Inspect } from "./codemode-source.ts";
import { read, destination, commitManifest, removeTask, cleanTasks, update } from "./codemode-author-store.ts";

type Options = ReturnType<typeof picker>;
type OpenResolver = (
  ref: string,
  policies: Map<string, CodePolicy>,
) => Promise<{
  requiresConfirmation: boolean;
  lookup(library: string, approved: boolean, signal?: AbortSignal): Promise<unknown>;
}>;
type Trial = (
  name: string,
  flow: Composition,
  input: unknown,
  confirmed: Set<string>,
  policies: Map<string, CodePolicy>,
  displayResult?: boolean,
  trace?: Trace,
) => Promise<unknown>;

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
  const ui = picker(args[0] === "update", args[0] === "add" && groupedTask(args[1]) ? "sk add" : undefined);
  try {
    if (args[0] === "update") {
      await update(args.slice(1), ui, inspect, policies);
      return 0;
    }
    const portable = args.includes("--skill"), personal = args.includes("--personal");
    if (portable && personal) throw Error("--personal cannot be combined with --skill");
    args = args.filter(arg => arg !== "--skill" && arg !== "--personal");
    const name = args[1] ?? (ui.tty ? await ui.ask("Name this command") : undefined);
    const grouped = groupedTask(name);
    if (grouped && portable) throw Error("--skill requires a plain task name. A group:name task is personal.");
    if (!(validMcpName(name) || grouped))
      throw Error("Usage: sk codemode add <task> [--from <source:server> | <package@version>] [--tool <name>]...");
    const entry = [name, ...(personal && !grouped ? ["--personal"] : [])], edit = (grouped ? "sk add " : "sk codemode add ") + entry.join(" ");
    const options = flags(args.slice(2)),
      file = grouped || personal ? manifestPath() : destination(),
      previous = read(file);
    const manifest = JSON.parse(previous ?? "{}");
    const saveWithConfirmation = (chosen: number[]) => {
      const scope = file === manifestPath() ? "user" : "directory";
      const flow = compositions([{ name: scope, file, value: manifest }]).get(name)!;
      commitManifest(file, previous, manifest, { afterWrite: () => rememberCliConfirmation(name, flow, chosen) });
    };
    const existing = portable ? undefined : compositions().get(name);
    if (existing && existing.file !== file) throw Error(`edit ${name} from its manifest directory: ${existing.file}`);
    if (existing && options.steps[0] === "--confirmation") {
      if (args.length !== 4)
        throw Error("to change confirmation, supply only the task name and --confirmation ask or --confirmation direct");
      const settings = manifest.workflows[name];
      const indices = settings.steps.flatMap((step: Step, i: number) => "cli" in step ? [i] : []);
      if (indices.length !== 1) throw Error("changing confirmation by task name requires exactly one CLI step");
      settings.steps[indices[0]].confirmation = options.steps[1];
      saveWithConfirmation(indices);
      console.log(`Saved confirmation ${options.steps[1]} for ${name} in ${file}`);
      return 0;
    }
    if (existing && !ui.tty && args.length === 2)
      throw Error(`task ${name} is saved in ${file}. Run ${edit} in a terminal to edit it.`);
    if (grouped && !ui.tty && args.length === 2) throw Error(`Run ${edit} in a terminal, or supply --cli, --script, or --tool.`);
    let editExisting = false, pickedScript = false;
    if (ui.tty && args.length <= 2) {
      const pickedTools = new Map<string, McpTool>();
      const { compose } = await import("./compose-picker.ts");
      const saved = await compose(name, ui, sourceChoices(), async source => {
        const [scope, server] = source.split(":");
        const row = taskRegistrations(scope).get(server);
        if (!row) throw Error("unknown registered server " + source);
        const policy = registrationPolicy(policies, row);
        const tools = (await inspect(server, row.entry, !porterChosen(), policy)).filter(tool => allowed(policy, tool.name));
        for (const tool of tools) pickedTools.set(source + "." + tool.name, tool);
        return tools;
      }, (calls, input, confirmed, trace) => trial(name, {file, steps: calls, calls}, input, confirmed, policies, false, trace), async (calls, chosen) => {
        if (portable) {
          if (calls.some(call => "cli" in call && call.confirmation === "direct"))
            throw Error("Portable CLI steps require confirmation. Choose ask every time before saving.");
          const schemas = new Map<string, McpTool>();
          for (const call of calls) if ("tool" in call) {
            const tool = pickedTools.get(call.tool);
            if (!tool) throw Error("tool unavailable: " + call.tool);
            schemas.set(call.tool, tool);
          }
          await writeSkill(name, library, { steps: calls }, { file, steps: calls }, schemas);
          return;
        }
        manifest.workflows = { ...manifest.workflows, [name]: { ...workflowMetadata(manifest.workflows?.[name]), steps: calls } };
        saveWithConfirmation(chosen);
      }, existing, dirname(file));
      if (saved === true) {
        ui.saved(`Saved ${name} in ${portable ? library : file}`, [name], true);
        return 0;
      }
      editExisting = saved === "edit-bindings";
      pickedScript = saved === "script";
      if (pickedScript) options.steps.push("--script", await ui.ask("Script path, optionally followed by #exportName"));
    }
    if (existing?.calls && options.append) throw Error("add a call in the picker with " + edit);
    if (options.library && existing && !options.from && !options.steps.length) {
      if (options.bindings || Object.keys(options.defaults).length)
        throw Error("configure the library separately from step bindings or defaults");
      const methods = referencedTools(existing);
      const resolver = methods.find(ref => toolReference(ref).tool === "resolve-library-id");
      const sameServer = resolver && methods.includes(resolver.replace(/\.resolve-library-id$/, ".query-docs"));
      const docs = existing.mode === "tools" && sameServer ? { ...existing, route: "context7-docs" as const } : existing;
      const selection = await chooseLibrary(
        docs,
        options.library,
        options.choice,
        ui,
        openResolver,
        policies,
        options.confirm,
      );
      if (!selection) return 0;
      Object.assign(manifest.workflows[name], { route: docs.route, libraries: selection.libraries });
      commitManifest(file, previous, manifest);
      ui.saved(`Saved ${selection.key} → ${selection.id} in ${file}`, [...entry, ...selection.flags]);
      return 0;
    }
    const base = options.append || editExisting ? existing : undefined;
    if (options.append && (!base || base.file !== file)) throw Error("append needs a task already saved in " + file);
    if (base?.defaults) options.defaults = { ...base.defaults, ...options.defaults };
    const catalog = new Map<string, McpTool>(),
      resolved = new Map<string, McpTool[]>();
    const replay = [...entry, ...(options.append ? ["--append"] : [])];
    let steps: Step[], mode: "tools" | undefined, route: "context7-docs" | undefined;
    if (editExisting && base) {
      steps = base.steps;
    } else if (options.from || !options.steps.length || options.steps.join(" ") === "--tool") {
      mode = "tools";
      const src = await selectSource(options.from, ui, name, policies, inspect, options.executable);
      const source = src.pin ? src.pin.package + "@" + src.pin.version : src.prefix.slice(0, -1);
      if (base && base.mode !== "tools")
        throw Error("append to a sequence with --tool source:server.tool, --script, or --cli");
      const otherLayers = "pin" in src && base ? manifestLayers().filter((layer) => layer.file !== file) : undefined;
      const applicable = otherLayers ? codePolicies(otherLayers) : policies;
      const policy = src.registration ? registrationPolicy(applicable, src.registration) : applicable.get(src.name);
      if (options.steps.length < 2) ui.start();
      const tools = await ui.lookup(
        "Reading tools from " + source + "…",
        async () =>
          (await inspect(src.name, src.entry, src.native, policy)).filter(
            (t) => allowed(policy, t.name),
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
    const firstNew = base?.steps.length ?? 0;
    const bindings = options.bindings ? validateBindings(JSON.parse(options.bindings), steps.length) : undefined;
    for (const [i, step] of steps.entries()) {
      if (i < firstNew) continue;
      if (!("cli" in step) || step.confirmation !== undefined) continue;
      const stdin = bindings?.[String(i + 1)] ?? (i ? "step" + i : "input");
      const command = step.cli.map(shellArg).join(" ") + "  ← stdin: " + (typeof stdin === "string" ? stdin : JSON.stringify(stdin));
      if (ui.tty) {
        step.confirmation = await chooseCliConfirmation(ui, command);
        continue;
      }
      throw Error(`${command}\nAsk the user whether to run this command directly or ask for confirmation each time. Add --confirmation ask or --confirmation direct after this CLI step.`);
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
        if (!resolved.has(key)) resolved.set(key, await inspect(server, binding.entry, binding.native, binding.policy));
        const schema = resolved.get(key)!.find((t) => t.name === tool);
        if (!schema || !allowed(binding.policy, tool))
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
        ? { ...positionalField(firstTool), bindings: {}, notes: [], unresolved: [], scriptParams: new Map<number, string[]>() }
        : await draftBindings(steps, catalog, file);
    const key = editExisting ? base?.inputKey : free.length === 1 ? free[0] : draft.inputKey;
    const inputType = editExisting ? base?.inputType : draft.inputType;
    const flow: Composition = {
      file,
      steps,
      ...(mode && { mode }),
      ...((route ?? (mode && base?.route)) && { route: route ?? base?.route }),
      ...(existing?.libraries && (route || base?.route) && { libraries: existing.libraries }),
      ...(base?.description && { description: base.description }),
      ...(base?.picker !== undefined && { picker: base.picker }),
      ...(key && { inputKey: key }),
      ...(inputType && { inputType }),
      ...(Object.keys(options.defaults).length && { defaults: options.defaults }),
    };
    const bindingOptions = {
      ...(!editExisting && draft.bindings),
      ...base?.bindings,
      ...bindings,
    };
    if (Object.keys(bindingOptions).length) flow.bindings = bindingOptions;
    const problems = () => missingBindings(steps, catalog, flow.bindings ?? {}, editExisting ? [] : draft.unresolved);
    let unresolved = problems();
    if (mode !== "tools" && (steps.length > 1 || editExisting || pickedScript)) {
      if (ui.tty && !options.yes) {
        const { reviewBindings } = await import("./task-editor.ts");
        await reviewBindings(name, ui, flow, catalog, draft.scriptParams, problems,
          (sample, approved) => trial(name, flow, sample, approved, policies));
        unresolved = problems();
      } else {
        ui.note(draft.notes.join("\n"), "How " + name + " chains its steps");
      }
    }
    if (unresolved.length) throw Error(unresolved.join("\n") + "; supply --bindings");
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
        } else if ("cli" in step) {
          replay.push("--cli", ...step.cli);
          if (step.confirmation) replay.push("--confirmation", step.confirmation);
        }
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
    if (portable) {
      if (steps.some(step => "cli" in step && step.confirmation === "direct"))
        throw Error("Portable CLI steps require --confirmation ask. Choose direct when saving a personal or project task.");
      console.log(await writeSkill(name, library, settings, flow, catalog));
      return 0;
    }
    const saved = manifest.workflows?.[name];
    const definition = { ...workflowMetadata(saved), ...settings };
    // Repeating the tool selection can add or change a library on the same docs task.
    const comparable =
      saved?.route === "context7-docs" && definition.libraries ? { ...saved, libraries: definition.libraries } : saved;
    if (!base && existing && !isDeepStrictEqual(comparable, definition)) {
      if (!ui.tty) throw Error(`task ${name} already exists in ${file}. Run ${edit} in a terminal to replace it.`);
      const action = await ui.choose(`Replace the saved /${name} command?`, [
        { value: "keep", title: "Keep current command" }, { value: "replace", title: "Replace /" + name },
      ]);
      if (action === "keep") return 0;
    }
    manifest.workflows = { ...manifest.workflows, [name]: definition };
    saveWithConfirmation(steps.flatMap((step, i) => i >= firstNew && "cli" in step && step.confirmation === "direct" ? [i] : []));
    ui.saved(`Saved ${name} in ${file}. Run with sk run ${name}`, editExisting ? [name] : replay, editExisting);
    return 0;
  } catch (err) {
    if (err instanceof PickerCancelled) return 0;
    throw err;
  } finally {
    ui.close();
  }
}
