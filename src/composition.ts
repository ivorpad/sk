import { cliRunsDirectly, readConfirmation, type Confirmation } from "./cli-confirmation.ts";
import type { RunBudget } from "./task-deadline.ts";
import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { validLibraryId } from "./context7-task.ts";
import { cliArgv, readCalls, runCalls, type Call, type Trace } from "./composed-calls.ts";
import { isObject } from "./manifest-data.ts";
import { manifestLayers, validMcpName } from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";

export type Step = { tool: string } | { script: string } | { cli: string[]; confirmation?: Confirmation } | { skill: string };
export type Argument = string | { literal: unknown };
export type Binding = string | Argument[] | Record<string, Argument>;
export type Composition = {
  calls?: Call[];
  mode?: "tools";
  defaults?: Record<string, string>;
  route?: "context7-docs";
  libraries?: Record<string, string>;
  inputKey?: string;
  inputType?: string;
  bindings?: Record<string, Binding>;
  steps: Step[];
  file: string;
  code?: string;
  servers?: string[];
  toolSchemas?: Record<string, string>;
  skillRoot?: string;
  requires?: import("./task-requirements.ts").Requirements;
  description?: string;
  picker?: string | false;
};

const legacySettings = ["mode", "bindings", "defaults", "route", "libraries", "inputKey", "inputType"] as const;

// Keep the alias, description and any project annotations when redefining a task.
export function workflowMetadata(spec?: Record<string, unknown>) {
  const metadata = { ...spec };
  delete metadata.steps;
  for (const key of legacySettings) delete metadata[key];
  return metadata;
}

export function toolReference(ref: string) {
  const match = /^(?:(mcporter|(?:claude|codex|cursor|opencode|pi)(?:@[a-zA-Z0-9_-]+)?):)?([\w-]+)\.([\w-]+)$/.exec(ref);
  if (!match || !validMcpName(match[2]) || !validMcpName(match[3]))
    throw Error(`invalid tool reference ${ref}; use server.tool or source:server.tool`);
  return { source: match[1] ?? "all", server: match[2], tool: match[3] };
}

function step(value: unknown, portable = false): Step {
  if (isObject(value) && (Object.keys(value).length === 1 ||
      Array.isArray(value.cli) && Object.keys(value).every(key => ["cli", "confirmation"].includes(key)))) {
    if (portable && validMcpName(value.skill)) return { skill: value.skill };
    if (typeof value.tool === "string") {
      toolReference(value.tool);
      return { tool: value.tool };
    }
    if (typeof value.script === "string" && /\.[cm]?[jt]s(?:#[A-Za-z_$][\w$]*)?$/.test(value.script))
      return { script: value.script };
    if (
      Array.isArray(value.cli) &&
      value.cli.length &&
      value.cli.every((v) => typeof v === "string" && !v.includes("\0")) &&
      value.cli[0]
    ) {
      const confirmation = readConfirmation(value.confirmation);
      return { cli: value.cli, ...(confirmation && { confirmation }) };
    }
  }
  throw Error("expected a tool reference, a JS/TS script, or a CLI argv array");
}

// group:name, such as betterdisplay:brightness. Only ~/.sk/config.json may use it, because the
// name becomes a library menu entry in every project (see task-groups.ts).
export const groupedTask = (id: unknown): id is string =>
  typeof id === "string" && /^[a-z0-9][a-z0-9_-]{0,63}:[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);

export function compositions(layers = manifestLayers(), portable = false) {
  const result = new Map<string, Composition>();
  for (const { file, value, name: scope } of layers) {
    if (!isObject(value) || value.workflows === undefined) continue;
    if (!isObject(value.workflows)) throw Error(`${file}: workflows must map names to compositions`);
    for (const [name, spec] of Object.entries(value.workflows)) {
      if (groupedTask(name) && scope !== "user")
        throw Error(`${file}: workflow ${name}: group:name tasks go in your own ~/.sk/config.json, not a project's`);
      if (!(validMcpName(name) || groupedTask(name)) || !isObject(spec) || !Array.isArray(spec.steps) || !spec.steps.length)
        throw Error(`${file}: workflow ${name} needs ordered steps`);
      const { description, picker } = spec;
      if (description !== undefined && (typeof description !== "string" || !description.trim()))
        throw Error(`invalid description for ${name}`);
      if (picker !== undefined && picker !== false && !validMcpName(picker)) throw Error(`invalid picker for ${name}`);
      if (result.has(name)) throw Error(`workflow ${name} already declared in ${result.get(name)!.file}`);
      const named = spec.steps.some(s => isObject(s) && Object.hasOwn(s, "as"));
      const calls = named ? readCalls(spec.steps) : undefined;
      if (calls && legacySettings.some(key => spec[key] !== undefined))
        throw Error("named calls specify their arguments beside each call");
      const steps = calls
        ? calls.map(call => step("tool" in call ? { tool: call.tool } : { cli: call.cli, ...(call.confirmation && { confirmation: call.confirmation }) }))
        : spec.steps.map(s => step(s, portable));
      if (spec.mode !== undefined && (spec.mode !== "tools" || steps.some((s) => !("tool" in s))))
        throw Error(`invalid tool selection for ${name}`);
      if (
        (spec.inputKey !== undefined && typeof spec.inputKey !== "string") ||
        (spec.inputType !== undefined && typeof spec.inputType !== "string")
      )
        throw Error("invalid positional input");
      if (
        spec.defaults !== undefined &&
        (!isObject(spec.defaults) || Object.values(spec.defaults).some((v) => typeof v !== "string"))
      )
        throw Error("invalid saved arguments");
      if (spec.route !== undefined && spec.route !== "context7-docs") throw Error("unknown task route");
      const libraries = spec.libraries;
      if (libraries !== undefined) {
        if (spec.route !== "context7-docs" || !isObject(libraries))
          throw Error(`${file}: libraries on ${name} requires a Context7 docs task and a map of names to IDs`);
        const keys = Object.keys(libraries).map(key => key.trim().toLowerCase());
        if (keys.some(key => !key) || new Set(keys).size !== keys.length || !Object.values(libraries).every(validLibraryId))
          throw Error(`${file}: invalid or duplicate library name or ID on ${name}`);
      }
      const bindings = validateBindings(spec.bindings ?? {}, steps.length);
      result.set(name, {
        file,
        ...(calls && { calls }),
        steps,
        description,
        picker,
        mode: spec.mode,
        defaults: spec.defaults as Record<string, string> | undefined,
        route: spec.route,
        libraries: libraries as Record<string, string> | undefined,
        inputKey: spec.inputKey,
        inputType: spec.inputType,
        bindings,
      });
    }
  }
  return result;
}

export function registrationSteps(args: string[], file: string) {
  const steps: Step[] = [];
  const flags = ["--tool", "--script", "--cli", "--confirmation"];
  for (let i = 0; i < args.length;) {
    const flag = args[i++];
    if (flag === "--confirmation") {
      const choice = args[i++], previous = steps.at(-1);
      if (!previous || !("cli" in previous) || previous.confirmation !== undefined)
        throw Error("--confirmation must follow one CLI step");
      if (choice !== "ask" && choice !== "direct") throw Error("--confirmation expects ask or direct");
      previous.confirmation = choice;
      continue;
    }
    if (!flags.includes(flag)) throw Error(`unexpected step ${flag}; use --tool, --script or --cli`);
    let end = i;
    while (end < args.length && !flags.includes(args[end])) end++;
    const values = args.slice(i, end);
    if (flag !== "--cli" && values.length !== 1) throw Error(`${flag} needs one argument`);
    if (flag === "--script") {
      const [part, member, extra] = values[0].split("#");
      if (extra !== undefined || member === "") throw Error("use path.ts#exportName");
      const path = resolve(part);
      if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw Error(`script not found: ${path}`);
      steps.push(step({ script: relative(dirname(file), path) + (member ? "#" + member : "") }));
    } else steps.push(step(flag === "--cli" ? { cli: values } : { tool: values[0] }));
    i = end;
  }
  if (!steps.length) throw Error("a workflow needs at least one step");
  return steps;
}

export function validateBindings(value: unknown, count: number): Record<string, Binding> {
  if (!isObject(value)) throw Error("bindings must map step numbers to input paths");
  for (const [index, binding] of Object.entries(value)) {
    const n = Number(index);
    if (!Number.isInteger(n) || n < 1 || n > count) throw Error(`unknown step ${index}`);
    const refs =
      typeof binding === "string"
        ? [binding]
        : Array.isArray(binding)
          ? binding
          : isObject(binding)
            ? Object.values(binding)
            : [null];
    for (const path of refs) {
      if (isObject(path) && Object.keys(path).length === 1 && Object.hasOwn(path, "literal")) continue;
      if (typeof path !== "string" || !/^(input|step[1-9]\d*)(?:\.[A-Za-z0-9_-]+)*$/.test(path))
        throw Error(`invalid binding ${path}`);
      const src = path.split(".")[0];
      if (src !== "input" && Number(src.slice(4)) >= n) throw Error(`step ${n} can only bind earlier results`);
    }
  }
  return value as Record<string, Binding>;
}

function bindingCode(path: Argument) {
  if (typeof path !== "string") return `JSON.parse(${JSON.stringify(JSON.stringify(path.literal))})`;
  const [root, ...keys] = path.split(".");
  return (
    (root === "input" ? "input" : "results[" + (Number(root.slice(4)) - 1) + "]") +
    keys.map((k) => "[" + JSON.stringify(k) + "]").join("")
  );
}

export function positional(value: string, key?: string, kind?: string) {
  if (kind === "number" || kind === "integer") {
    const n = Number(value);
    if (!Number.isFinite(n) || (kind === "integer" && !Number.isInteger(n))) throw Error("expected a numeric argument");
    return key ? { [key]: n } : n;
  }
  if (kind === "boolean") {
    if (!["true", "false"].includes(value)) throw Error("expected true or false");
    return key ? { [key]: value === "true" } : value === "true";
  }
  if (kind === "array" || kind === "object" || kind === "null") {
    const parsed: unknown = JSON.parse(value);
    if (kind === "array" ? !Array.isArray(parsed) : kind === "object" ? !isObject(parsed) : parsed !== null)
      throw Error("expected a JSON " + kind);
    return key ? { [key]: parsed } : parsed;
  }
  return key ? { [key]: value } : value;
}

export function referencedTools(flow: Composition) {
  return flow.steps.flatMap((s) => ("tool" in s ? [s.tool] : []));
}

function command(argv: string[], cwd: string, input: unknown, budget?: RunBudget): Promise<unknown> {
  return new Promise((done, reject) => {
    budget?.remaining();
    const child = execFile(argv[0], argv.slice(1), { cwd, signal: budget?.signal, timeout: budget ? 0 : 25_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) return reject(Error(argv[0] + " failed: " + (stderr.trim().slice(0, 500) || error.message)));
        try { done(JSON.parse(stdout)); } catch { done(stdout); }
      });
    child.stdin?.on("error", error => {
      if ((error as NodeJS.ErrnoException).code !== "EPIPE") reject(error);
    });
    child.stdin?.end(input === undefined || typeof input === "string" ? input : JSON.stringify(input) + "\n");
  });
}

export async function executeComposition(
  name: string,
  flow: Composition,
  input: unknown,
  confirmed: Set<string>,
  call: (ref: string, input: unknown) => Promise<unknown>,
  words?: string[], trace?: Trace,
  approveHost?: (argv: string[]) => Promise<boolean>,
  budget?: RunBudget,
  runChild?: (name: string, value: unknown) => Promise<unknown>,
) {
  const scriptRoot = flow.skillRoot ?? dirname(flow.file);
  const cwd = flow.skillRoot ? process.cwd() : scriptRoot;
  if (flow.calls) {
    for (const [i, step] of flow.calls.entries()) {
      const token = name + ".step" + (i + 1);
      if ("cli" in step && !confirmed.has(token) && !cliRunsDirectly(name, flow, i)) {
        const argv = cliArgv(flow.calls, input, words)(step);
        if (!approveHost) throw Error(`confirm host command ${JSON.stringify(argv)} in ${name}, then pass --confirm ${token}`);
        if (!await approveHost(argv)) throw Error("Run cancelled");
      }
    }
    return runCalls(flow.calls, input, call, (argv, stdin) => command(argv, cwd, stdin, budget), words, trace);
  }
  const methods: McpTool[] = [];
  const lines = ["async (input) => { let value = input; const results = []; try {"];
  const handlers = new Map<string, (value: unknown) => unknown>();
  for (const [i, s] of flow.steps.entries()) {
    const key = "step" + (i + 1);
    const binding = flow.bindings?.[String(i + 1)];
    let values = "value, input, results";
    if (Array.isArray(binding)) {
      if ("script" in s) values = binding.map(bindingCode).join(",");
      else if ("cli" in s && binding.length === 1) lines.push("value = " + bindingCode(binding[0]) + ";");
      else throw Error("use positional bindings for script arguments or a single CLI stdin value");
    } else if (typeof binding === "string") lines.push("value = " + bindingCode(binding) + ";");
    else if (binding)
      lines.push(
        "value = {" +
          Object.entries(binding)
            .map(([k, v]) => "[" + JSON.stringify(k) + "]:" + bindingCode(v))
            .join(",") +
          "};",
      );
    if ("script" in s) {
      const [module, member = "default"] = s.script.split("#");
      const path = resolve(scriptRoot, module);
      const { build } = await import("esbuild");
      const result = await build({
        stdin: {
          contents: `import { ${member} as fn } from ${JSON.stringify(path)}; export default fn;`,
          resolveDir: scriptRoot,
        },
        metafile: !!flow.skillRoot,
        bundle: true,
        write: false,
        format: "iife",
        globalName: "transformStep",
        platform: "browser",
        target: "es2022",
        logLevel: "silent",
        legalComments: "none",
      });
      if (flow.skillRoot) {
        const { inside } = await import("./portable-skill.ts");
        for (const file of Object.keys(result.metafile!.inputs)) {
          if (file !== "<stdin>" && !inside(flow.skillRoot, resolve(file))) throw Error(`script import escapes skill: ${file}`);
        }
      }
      lines.push(`{ ${result.outputFiles[0].text}\nvalue = await transformStep.default(${values}); }`);
    } else {
      if ("cli" in s && !confirmed.has(name + "." + key) && !cliRunsDirectly(name, flow, i)) {
        if (!approveHost) throw Error(`confirm host command ${JSON.stringify(s.cli)} in ${name}, then pass --confirm ${name}.${key}`);
        if (!await approveHost(s.cli)) throw Error("Run cancelled");
      }
      if ("skill" in s) {
        if (!runChild) throw Error("missing skill runner");
        handlers.set(key, value => runChild(s.skill, value));
      } else handlers.set(key, "tool" in s ? (value) => call(s.tool, value) : (value) => command(s.cli, cwd, value, budget));
      methods.push({ name: key, inputSchema: { type: "object", properties: { value: {} }, required: ["value"] } });
      lines.push(`value = await codemode.${key}({value});`);
    }
    lines.push("results.push(value);");
  }
  lines.push('return value; } catch (error) { if (results.length) throw Error(error.message + "\\ncompleted steps: " + results.length); throw error; } }');
  const { runIsolate } = await import("./codemode-runtime.ts");
  const { result } = await runIsolate(
    lines.join("\n"),
    [{ server: name, tools: methods }],
    (_server, method, args) => {
      budget?.remaining();
      const handler = handlers.get(method);
      if (!handler || !isObject(args)) throw Error(`unknown step in ${name}`);
      return handler(args.value);
    },
    input,
  );
  return result;
}
