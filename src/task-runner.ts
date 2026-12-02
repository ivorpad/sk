import type { RunBudget } from "./task-deadline.ts";
import { savedDocsQuery } from "./context7-task.ts";
import { isObject } from "./manifest-data.ts";
import { executeComposition, positional, referencedTools, toolReference, type Composition } from "./composition.ts";
import { toolResolver } from "./mcp-registrations.ts";
import { confirmation, gateway, showResult, toolResult, type Gateway } from "./task-gateway.ts";
import type { Trace } from "./composed-calls.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { CodePolicy } from "./manifest-layers.ts";

export async function runComposition(
  name: string,
  flow: Composition,
  input: unknown,
  confirmed: Set<string>,
  policies: Map<string, CodePolicy>,
  gateways: Map<string, Gateway>,
  dir: string,
  words?: string[],
  choice?: string,
  displayResult = true,
  trace?: Trace,
  budget?: RunBudget,
  runChild?: (name: string, value: unknown) => Promise<unknown>,
) {
  budget?.remaining();
  const refs = [...new Set(referencedTools(flow))];
  const resolveTool = toolResolver(policies);
  const calls = new Map<string, { ctx: Gateway; tool: string }>();
  let target: string | undefined;
  if (flow.mode === "tools") {
    const requested = words?.[0];
    const matches = requested ? refs.filter((r) => r === requested || toolReference(r).tool === requested) : [];
    if (matches.length > 1) throw Error("choose a qualified tool: " + matches.join(" or "));
    target = matches[0];
    if (target) words = words!.slice(1);
    if (!target && refs.length === 1) target = refs[0];
  }
  const docsTask = flow.route === "context7-docs";
  const method = target && toolReference(target).tool;
  if (docsTask && method === "resolve-library-id")
    throw Error(`Choose a library during setup with sk codemode add ${name} --library <name>`);
  const docsQuery = docsTask && (!target || method === "query-docs");
  if (docsQuery) {
    if (words?.length) {
      if (input !== undefined) throw Error("use positional arguments or --args JSON");
      input = { libraryName: words[0], query: words.slice(1).join(" ") };
      words = [];
    }
    input = savedDocsQuery(name, flow.libraries, isObject(input) ? { ...flow.defaults, ...input } : input, choice);
    target ??= refs.find(ref => toolReference(ref).tool === "query-docs");
    if (!target) throw Error("the docs task needs query-docs");
  }
  const activeRefs = target ? [target] : refs;
  const schemas = new Map<string, McpTool>();
  for (const ref of activeRefs) {
    const { source, server, tool } = toolReference(ref),
      key = source + ":" + server;
    let ctx = gateways.get(key);
    if (!ctx) {
      const { entry, native, policy } = resolveTool(ref);
      const selected = new Set(
        refs
          .map(toolReference)
          .filter((t) => t.server === server && t.source === source)
          .map((t) => t.tool),
      );
      ctx = await gateway(dir, server, entry, policy, new Set(), true, native, selected, budget);
      gateways.set(key, ctx);
    }
    const schema = ctx.tools.find((t) => t.name === tool);
    if (!schema) throw Error(`tool unavailable or denied: ${ref}`);
    schemas.set(ref, schema);
    const needsCall = flow.mode !== "tools" || !!target;
    if (
      needsCall &&
      confirmation(server, schema, ctx.entry) &&
      !confirmed.has(ref) &&
      !(refs.length === 1 && confirmed.has(tool))
    )
      throw Error(`confirm ${ref} with the user, then pass --confirm ${ref}`);
    ctx.confirmed.add(server + "." + tool);
    calls.set(ref, { ctx, tool });
  }
  const invoke = async (ref: string, value: unknown) => {
    budget?.remaining();
    const { ctx, tool } = calls.get(ref)!;
    return toolResult(ctx, tool, value, budget?.signal, false);
  };
  if (flow.mode === "tools" && !target) {
    if (words?.length) throw Error("choose one of " + refs.map((r) => toolReference(r).tool).join(", "));
    console.log(
      JSON.stringify(
        [...schemas].map(([ref, t]) => ({
          tool: toolReference(ref).tool,
          inputSchema: t.inputSchema,
          description: t.description,
        })),
        null,
        2,
      ),
    );
    return;
  }
  if (words?.length) {
    if (input !== undefined) throw Error("use positional arguments or --args JSON");
    const schema = target ? schemas.get(target)?.inputSchema : undefined;
    const free = schema?.required?.filter((k) => !Object.hasOwn(flow.defaults ?? {}, k));
    if (free && free.length > 1) throw Error("supply --args with " + free.join(", "));
    const key = free?.[0] ?? flow.inputKey;
    if (schema && !key) throw Error("this tool accepts named arguments via --args");
    const property = key ? schema?.properties?.[key] : undefined;
    input = positional(
      words.join(" "),
      key,
      typeof property === "object" && typeof property?.type === "string" ? property.type : flow.inputType,
    );
  }
  if (flow.defaults && !docsQuery) {
    if (input !== undefined && (!input || typeof input !== "object" || Array.isArray(input)))
      throw Error("expected named arguments");
    input = { ...(input as object), ...flow.defaults };
  }
  if (target) {
    const required = schemas.get(target)?.inputSchema?.required ?? [];
    if (required.some((k) => !input || typeof input !== "object" || !Object.hasOwn(input, k)))
      throw Error("required input: " + required.join(", "));
  }
  const approve = displayResult && flow.calls && process.stdin.isTTY && process.stdout.isTTY
    ? async (argv: string[]) => (await import("./task-picker.ts")).confirmHostRun(argv) : undefined;
  let result: unknown;
  const servers = flow.servers;
  if (flow.code && servers && flow.skillRoot) {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { runIsolate, scriptCode } = await import("./codemode-runtime.ts");
    const providers = servers.map(server => {
      const ctx = gateways.get("all:" + server)!;
      return { server, tools: ctx.tools };
    });
    const path = resolve(flow.skillRoot, flow.code);
    const execution = await runIsolate(await scriptCode(readFileSync(path), path), providers, (server, tool, args) => {
      budget?.remaining();
      const ctx = gateways.get("all:" + server);
      if (!servers.includes(server) || !ctx) throw Error("undeclared server: " + server);
      return toolResult({ ...ctx, confirmed, multi: providers.length > 1 }, tool, args, budget?.signal);
    }, input);
    result = execution.result;
  } else result = target ? await invoke(target, input ?? {}) : await executeComposition(name, flow, input === undefined ? {} : input, confirmed, invoke, words, trace, approve, budget, runChild);
  budget?.remaining();
  if (displayResult) showResult(result, calls.size > 0 && [...gateways.values()].every((ctx) => ctx.policy?.output === "inline"));
  return result;
}

