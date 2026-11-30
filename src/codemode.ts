import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { savedDocsQuery } from "./context7-task.ts";
import { isObject } from "./manifest-data.ts";
import { library } from "./library.ts";
import { stateDir } from "./paths.ts";
import { appendUsage } from "./telemetry.mjs";
import { codePolicies, validMcpName as valid, type CodePolicy, type CodeWorkflow } from "./manifest-layers.ts";
import { applyMode, discover, hasPorter, porter, porterPath } from "./codemode-config.mjs";

import type { openMcp, ServerEntry } from "./mcp-client.ts";
import { compositions, executeComposition, positional, referencedTools, toolReference, type Composition } from "./composition.ts";
import type { Trace } from "./composed-calls.ts";
import { npmEntry, toolResolver } from "./mcp-registrations.ts";
import type { McpTool } from "./codemode-worker.ts";

type Entry = ServerEntry;
type Gateway = {
  native?: Awaited<ReturnType<typeof openMcp>>;
  dir: string;
  server: string;
  entry: Entry;
  policy?: CodePolicy;
  tools: McpTool[];
  confirmed: Set<string>;
  multi: boolean;
};
const allowed = (policy: CodePolicy | undefined, tool: string) =>
  !policy?.deny.includes(tool) && (!policy?.allow || policy.allow.includes(tool));
const resultDir = () => join(stateDir(), "tool-results");
function outputFile() {
  mkdirSync(resultDir(), { recursive: true, mode: 0o700 });
  return join(resultDir(), randomUUID() + ".json");
}
function summary(file: string) {
  if (statSync(file).size <= 256 * 1024) {
    try {
      const result = JSON.parse(readFileSync(file, "utf8"));
      const content = result?.content?.find((item: { type?: string }) => item.type === "text")?.text;
      if (typeof content === "string") return content.slice(0, 2048).split(/\r?\n/).slice(0, 20).join("\n").trimEnd();
    } catch {}
  }
  const fd = openSync(file, "r"),
    buf = Buffer.alloc(2048);
  try {
    return buf
      .subarray(0, readSync(fd, buf, 0, buf.length, 0))
      .toString()
      .split(/\r?\n/)
      .slice(0, 20)
      .join("\n")
      .trimEnd();
  } finally {
    closeSync(fd);
  }
}
function show(file: string, inline: boolean) {
  console.log(`${file} (${statSync(file).size} bytes)`);
  if (inline) process.stdout.write(readFileSync(file));
  else console.log(summary(file));
}
function descriptor(config: string, server: string): McpTool[] {
  let r;
  try {
    r = porter(["--config", config, "list", server, "--schema", "--json", "--no-oauth"]);
  } catch (error) {
    const version = spawnSync(porterPath(), ["--version"], {encoding:"utf8", timeout:3_000});
    const match = /(?:^|\s)v?(\d+)\.(\d+)\.(\d+)/.exec(version.stdout ?? "");
    if (match && Number(match[1]) === 0 && Number(match[2]) < 12) {
      throw Error("listing tools without opening OAuth needs mcporter 0.12.0 or later");
    }
    throw error;
  }
  if (!Array.isArray(r.tools) || (r.status && r.status !== "ok"))
    throw Error(`could not list ${server}: ${r.status ?? "missing tools"}`);
  return r.tools.filter((t: McpTool) => valid(t.name));
}
function confirmation(server: string, tool: McpTool, entry: Entry) {
  // mcporter versions which omit MCP annotations cannot vouch for side effects.
  if (tool.annotations?.readOnlyHint === true) return false;
  return !(
    server === "context7" &&
    ["query-docs", "resolve-library-id"].includes(tool.name) &&
    /^https:\/\/mcp\.context7\.com(?:\/|$)/.test(entry.baseUrl ?? entry.url ?? "")
  );
}
function saveConfig(file: string, server: string, entry: Entry) {
  writeFileSync(file, JSON.stringify({ imports: [], mcpServers: { [server]: entry } }), { mode: 0o600, flag: "wx" });
}
async function callTool({ native, dir, server, entry, policy, tools, confirmed, multi }: Gateway, tool: string, args: unknown, signal?: AbortSignal) {
  const ts = new Date().toISOString(),
    start = performance.now();
  let exit = 2,
    bytes = 0;
  try {
    const schema = tools.find((t) => t.name === tool);
    if (!allowed(policy, tool) || !schema) throw Error(`tool unavailable or denied: ${server}.${tool}`);
    if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("--args needs a JSON object");
    const qualified = `${server}.${tool}`;
    if (confirmation(server, schema, entry) && !confirmed.has(qualified) && (multi || !confirmed.has(tool)))
      throw Error(`confirm ${server}.${tool} with the user, then pass --confirm ${multi ? qualified : tool}`);
    if (native) {
      const result = await native.call(tool, args as Record<string, unknown>, signal);
      const file = outputFile();
      writeFileSync(file, JSON.stringify(result) + "\n", { mode: 0o600, flag: "wx" });
      bytes = statSync(file).size;
      exit = 0;
      return file;
    }
    const config = join(dir, randomUUID() + ".json");
    const { allowedTools, allowed_tools, blockedTools, blocked_tools, ...rest } = entry;
    // The listed schema has already passed native restrictions. Pin the transport
    // to the exact name as mcporter otherwise tries to correct misspellings.
    saveConfig(config, server, { ...rest, allowedTools: [tool] });
    const file = outputFile(),
      fd = openSync(file, "wx", 0o600);
    let r, discard = false;
    try {
      const argv = ["--config", config, "call", `${server}.${tool}`, "--args", JSON.stringify(args), "--output", "json", "--no-oauth"];
      if (signal) {
        // Typeahead can supersede this call while mcporter is waiting on the server.
        const { stdout } = await promisify(execFile)(porterPath(), argv, { signal, timeout: 45_000, maxBuffer: 16 * 1024 * 1024 });
        writeFileSync(fd, stdout);
        r = { status: 0, stderr: "", error: undefined };
      } else {
        r = spawnSync(porterPath(), argv, { stdio: ["ignore", fd, "pipe"], timeout: 45_000, maxBuffer: 1024 * 1024 });
      }
    } catch (error) {
      discard = true;
      throw error;
    } finally {
      closeSync(fd);
      if (discard) rmSync(file, { force: true });
      rmSync(config, { force: true });
    }
    bytes = statSync(file).size;
    exit = r.status ?? 1;
    if (exit !== 0)
      throw Error(
        `${server}.${tool} failed (${file}): ${summary(file) || String(r.stderr ?? r.error?.message ?? "").slice(0, 500)}`,
      );
    return file;
  } finally {
    appendUsage({
      ts,
      event: "gateway",
      agent: "sk",
      server,
      tool,
      exit,
      bytes,
      durationMs: Math.round(performance.now() - start),
    });
  }
}
function printSkill(server: string, tools: McpTool[], types: string, root: string, workflows?: Map<string, CodeWorkflow>) {
  const name =
    "cm-" +
    server
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-$/, "");
  const path = join(root, name);
  const skill = join(path, "SKILL.md"),
    definitions = join(path, "tools.d.ts");
  const marker = "<!-- Generated by sk codemode gen -->";
  if (existsSync(path) && (!existsSync(skill) || !readFileSync(skill, "utf8").includes(marker)))
    throw Error(`existing skill at ${path}`);
  mkdirSync(path, { recursive: true });
  const lines = tools.map(
    (t) =>
      `- \`${t.name}\` — \`sk tool ${server}.${t.name} --args '<JSON object>'\`; arguments: ${
        Object.entries(t.inputSchema?.properties ?? {})
          .map(
            ([k, v]) =>
              `${k}${t.inputSchema?.required?.includes(k) ? "" : "?"} (${typeof v === "object" ? (v.type ?? "value") : "value"})`,
          )
          .join(", ") || "none"
      }.`,
  );
  const body = [
    "---",
    `name: ${name}`,
    `description: Use when calling ${server} tools or combining their results in a script.`,
    "metadata:",
    "  sk-kind: reference",
    "---",
    "",
    marker,
    "",
    `For one call, use the matching command below. For several calls, read \`tools.d.ts\` and run \`sk codemode run ${server} <script.ts>\`. The script is an async arrow function. Return only the fields you need. The CLI prints a result file and its size. Ask the user before any operation that changes external state.`,
    "",
    ...lines,
    ...Array.from(workflows ?? [], ([id, workflow]) => {
      const run = `- Run workflow \`${id}\` with \`sk codemode run ${server} ${id} --args '<JSON object>'\`.`;
      return workflow.servers.length === 1
        ? run
        : run + ` See the namespaces and signatures with \`sk codemode types ${workflow.servers.join(",")}\`.`;
    }),
    "",
  ].join("\n");
  writeFileSync(definitions, types + "\n");
  writeFileSync(skill, body);
  console.log(skill);
}

async function gateway(
  dir: string,
  server: string,
  entry: Entry | undefined,
  policy: CodePolicy | undefined,
  confirmed: Set<string>,
  multi: boolean,
  nativeTransport: boolean,
  selectedTools?: Set<string>,
): Promise<Gateway> {
  if (!entry) throw Error(`unknown MCP server ${server}`);
  const native = nativeTransport ? await (await import("./mcp-client.ts")).openMcp(entry) : undefined;
  let tools: McpTool[];
  if (native) tools = native.tools;
  else {
    const config = join(dir, randomUUID() + ".json");
    saveConfig(config, server, entry);
    tools = descriptor(config, server);
  }
  const selected = policy?.npm && !policy.allow ? selectedTools ?? new Set(Array.from(policy.workflows?.values() ?? [], w => w.tool)) : undefined;
  tools = tools.filter(tool => allowed(policy, tool.name) && (!selected || selected.has(tool.name)));
  return { dir, server, entry, policy, tools, confirmed, multi, native };
}

function readInput(raw?: string): Record<string, unknown> {
  const input = raw === undefined ? {} : JSON.parse(raw);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("--args needs a JSON object");
  return input;
}

async function toolResult(ctx: Gateway, tool: string, value: unknown, signal?: AbortSignal) {
  const file = await callTool(ctx, tool, value, signal);
  try {
    if (statSync(file).size > 16 * 1024 * 1024) throw Error(`tool result exceeds the isolate limit: ${file}`);
    return JSON.parse(readFileSync(file, "utf8"));
  } finally {
    if (signal) rmSync(file, { force: true });
  }
}

function showResult(result: unknown, inline: boolean) {
  const file = outputFile();
  writeFileSync(file, JSON.stringify(result, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  show(file, inline);
}

async function runComposition(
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
) {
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
    const policy = policies.get(server);
    let ctx = gateways.get(key);
    if (!ctx) {
      const { entry, native } = resolveTool(ref);
      const selected = new Set(
        refs
          .map(toolReference)
          .filter((t) => t.server === server && t.source === source)
          .map((t) => t.tool),
      );
      ctx = await gateway(dir, server, entry, policy, new Set(), true, native, selected);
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
    const { ctx, tool } = calls.get(ref)!;
    return toolResult(ctx, tool, value);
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
  const result = target ? await invoke(target, input ?? {}) : await executeComposition(name, flow, input ?? {}, confirmed, invoke, words, trace, approve);
  if (displayResult) showResult(result, calls.size > 0 && [...gateways.values()].every((ctx) => ctx.policy?.output === "inline"));
  return result;
}

export async function codeMode(command: string, args: string[]) {
  let dir: string | undefined;
  let pending: { server: string; tool: string } | undefined;
  const gateways = new Map<string, Gateway>();
  const start = Date.now();
  try {
    if (command === "codemode" && (!args.length || (args.length <= 2 && ["--help", "-h"].includes(args.at(-1)!)))) {
      console.log(
        [
          "sk add <name> --tool [source:]server.tool [--script file.ts] [--cli command args...]",
          "sk codemode add <task> [--append] [--from source] [--tool name]... [--set field=value]",
          "sk codemode add <task> --from <package@version> [--executable name] --tool <name>",
          "sk codemode add <docs-task> --library <name> [--choice /owner/library] [--confirm resolver]",
          "sk run <task> [arguments...] [--args JSON]",
          "sk codemode remove <task>               Remove a project task and its picker entries",
          "sk codemode clean                       Clean stale project picker entries",
          "sk codemode update --check               Compare saved npm versions with latest",
          "sk codemode update [package|workflow]    Pick and verify a new version",
          "sk codemode run <workflow> [--args JSON] [--confirm tool]",
          "sk codemode run <servers> <file|workflow> [--args JSON] [--confirm server.tool]",
          "sk codemode list [server] | types <servers> | gen <server> [folder] | apply [--dry-run|--undo]",
        ].join("\n"),
      );
      return 0;
    }
    const policies = codePolicies();
    if (command === "codemode" && ["add", "update", "remove", "clean"].includes(args[0])) {
      const { author } = await import("./codemode-author.ts");
      return await author(
        args,
        policies,
        async (server, entry, native) => {
          mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
          dir ??= mkdtempSync(join(stateDir(), "cm-"));
          const g = await gateway(dir, server, entry, undefined, new Set(), false, native);
          try {
            return g.tools;
          } finally {
            await g.native?.close();
          }
        },
        async (name, flow, input, confirmed, trialPolicies, displayResult, trace) => {
          mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
          dir ??= mkdtempSync(join(stateDir(), "cm-"));
          const connections = new Map<string, Gateway>();
          try {
            return await runComposition(name, flow, input, confirmed, trialPolicies, connections, dir, undefined, undefined, displayResult, trace);
          } finally {
            await Promise.allSettled([...connections.values()].map((g) => g.native?.close()));
          }
        },
        async (ref, lookupPolicies) => {
          const { server, tool } = toolReference(ref);
          const { entry, native } = toolResolver(lookupPolicies)(ref);
          mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
          dir ??= mkdtempSync(join(stateDir(), "cm-"));
          const ctx = await gateway(dir, server, entry, lookupPolicies.get(server), new Set(), true, native, new Set([tool]));
          gateways.set(ref, ctx);
          const schema = ctx.tools.find(t => t.name === tool);
          if (!schema) throw Error("tool unavailable or denied: " + ref);
          return {
            requiresConfirmation: confirmation(server, schema, entry),
            async lookup(library, approved, signal) {
              if (approved) ctx.confirmed.add(server + "." + tool);
              return toolResult(ctx, tool, { libraryName: library, query: library + " documentation" }, signal);
            },
          };
        },
      );
    }
    if (command === "codemode" && args[0] === "list") {
      if (args.length > 2) throw Error("usage: sk codemode list [server]");
      if (!args[1]) for (const [id, flow] of compositions()) console.log(`${id}  ${flow.steps.length} step(s)`);
      for (const [server, policy] of policies) {
        if (!args[1] || args[1] === server)
          for (const [workflow, spec] of policy.workflows ?? [])
            console.log(`${server}.${workflow}  ${spec.file ?? spec.tool}`);
      }
      return 0;
    }
    if (command === "codemode" && args[0] === "apply") return await applyMode(args.slice(1), policies);
    // A task can pass sk's own option names literally after the standard end-of-options marker.
    const taskName = command === "run" ? args[0] : command === "codemode" && args[0] === "run" ? args[1] : undefined;
    const savedTasks = command === "run" || (command === "codemode" && args.includes("run")) ? compositions() : undefined;
    const separator = taskName && savedTasks?.get(taskName)?.calls?.some(c => "cli" in c && c.args?.length)
      ? args.indexOf("--") : -1;
    const rest = separator < 0 ? [...args] : args.slice(0, separator);
    const confirmed = new Set<string>();
    while (rest.includes("--confirm")) {
      const i = rest.indexOf("--confirm"),
        value = rest[i + 1];
      const parts = value?.split(".");
      if (value?.includes(":")) toolReference(value);
      if (!parts || (!value.includes(":") && (parts.length > 2 || !parts.every(valid))))
        throw Error("--confirm needs a tool name or server.tool");
      confirmed.add(value);
      rest.splice(i, 2);
    }
    if (
      (command === "run" || (command === "codemode" && rest[0] === "run")) &&
      savedTasks?.has(command === "run" ? rest[0] : rest[1])
    ) {
      const [name, ...tokens] = command === "run" ? rest : rest.slice(1);
      const flow = savedTasks.get(name)!;
      if ([...policies.values()].some((p) => p.workflows?.has(name))) throw Error("ambiguous workflow " + name);
      let input: unknown, choice: string | undefined;
      const words: string[] = [];
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === "--args") {
          if (tokens[i + 1] === undefined) throw Error("--args needs JSON");
          input = readInput(tokens[++i]);
        } else if (tokens[i] === "--choice") {
          choice = tokens[++i];
          if (!choice) throw Error("--choice needs a library ID");
        } else words.push(tokens[i]);
      }
      mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
      dir = mkdtempSync(join(stateDir(), "cm-"));
      if (separator >= 0) words.push(...args.slice(separator + 1));
      await runComposition(name, flow, input, confirmed, policies, gateways, dir, words, choice);
      return 0;
    }
    if (command === "run") {
      const [name, ...params] = rest;
      const match = [...policies.values()].filter((p) => p.workflows?.has(name));
      if (!name) throw Error("usage: sk run <task> [arguments...]");
      if (!match.length) throw Error(`unknown task ${name}` + (valid(name) ? `. Add it first with sk codemode add ${name}` : ""));
      if (match.length > 1) throw Error("ambiguous task " + name);
      if (params.length && params[0] !== "--args") throw Error("this legacy workflow accepts --args JSON");
      return await codeMode("codemode", ["run", ...args]);
    }
    if (command === "codemode" && rest[0] === "run" && (rest.length === 2 || rest[2] === "--args")) {
      const matches = [...policies].filter(([, policy]) => policy.workflows?.has(rest[1]));
      if (matches.length !== 1)
        throw Error(matches.length ? "ambiguous workflow, supply its server" : `unknown workflow ${rest[1]}`);
      rest.splice(1, 0, matches[0][0]);
    }
    const [operation, selector, scriptOrName] = rest;
    const listing = command === "tool" && operation === "--list";
    const direct = command === "tool" && !listing;
    const usage =
      "usage: sk tool --list [server] | tool server.tool [--args JSON] | codemode gen <server> [folder] | codemode types <servers> | codemode run <server[,server...]> <script.ts|workflow> [--args JSON]";
    let names: string[];
    let workflow: CodeWorkflow | undefined;
    if (direct) {
      const [server, tool, ...extra] = (operation ?? "").split(".");
      if (
        !valid(server) ||
        !valid(tool) ||
        extra.length ||
        !(rest.length === 1 || (rest.length === 3 && selector === "--args"))
      )
        throw Error(usage);
      pending = { server, tool };
      if (!allowed(policies.get(server), tool)) throw Error(`denied: ${server}.${tool}`);
      names = [server];
    } else if (listing) {
      if (rest.length > 2 || (selector !== undefined && !valid(selector))) throw Error(usage);
      names = selector ? [selector] : [];
    } else {
      names = selector?.split(",") ?? [];
      if (!names.length || !names.every(valid) || new Set(names).size !== names.length) throw Error(usage);
      if (operation === "run" && (rest.length === 3 || (rest.length === 5 && rest[3] === "--args"))) {
        workflow = policies.get(names[0])?.workflows?.get(scriptOrName);
        if (workflow) {
          const declared = workflow.servers;
          if (names.length > 1 && (names.length !== declared.length || names.some((name) => !declared.includes(name))))
            throw Error(`workflow ${scriptOrName} declares servers ${declared.join(",")}`);
          names = declared;
        }
      } else if (
        !(operation === "types" && rest.length === 2) &&
        !(operation === "gen" && names.length === 1 && [2, 3].includes(rest.length))
      ) {
        throw Error(usage);
      }
    }
    const multi = names.length > 1;
    if (multi && [...confirmed].some((name) => !name.includes(".")))
      throw Error("multi-server workflows require --confirm server.tool");
    const withPorter = hasPorter();
    const servers =
      names.length && names.every((name) => policies.get(name)?.npm)
        ? new Map<string, Entry>()
        : discover("all", withPorter).servers;
    for (const [name, policy] of policies) if (policy.npm) servers.set(name, npmEntry(policy.npm));
    mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
    dir = mkdtempSync(join(stateDir(), "cm-"));
    let failures = 0;
    for (const server of listing && !names.length ? [...servers.keys()].filter(name => valid(name) || /^[\w@-]+:[\w-]+$/.test(name)).sort() : names) {
      try {
        const policy = policies.get(server);
        const context = await gateway(
          dir,
          server,
          servers.get(server),
          policy,
          confirmed,
          multi,
          !!policy?.npm || !withPorter || server.includes(":"),
        );
        gateways.set(server, context);
        if (listing) console.log(`${server}: ${context.tools.map((t) => t.name).join(", ")}`);
      } catch (error) {
        if (!listing) throw error;
        console.error(`${server}: ${error instanceof Error ? error.message : String(error)}`);
        failures++;
      }
    }
    if (listing) return failures ? 1 : 0;
    const primary = gateways.get(names[0])!;
    if (direct && pending) {
      const input = readInput(scriptOrName);
      const { tool } = pending;
      pending = undefined;
      show(await callTool(primary, tool, input), primary.policy?.output === "inline");
      return 0;
    }
    const { runIsolate } = await import("./codemode-runtime.ts");
    const providers = [...gateways.values()].map(({ server, tools }) => ({ server, tools }));
    if (operation !== "run") {
      const { types } = await runIsolate(null, providers);
      if (typeof types !== "string") throw Error("Code Mode did not return tool declarations");
      if (operation === "types") console.log(types);
      else
        printSkill(
          primary.server,
          primary.tools,
          types,
          scriptOrName ? resolve(scriptOrName) : library,
          primary.policy?.workflows,
        );
      return 0;
    }
    const input = readInput(rest[4]);
    let code: string | { tool: string };
    if (workflow?.tool) {
      if (!primary.tools.some((tool) => tool.name === workflow.tool))
        throw Error(`tool unavailable or denied: ${primary.server}.${workflow.tool}`);
      providers[0].tools = primary.tools.filter((tool) => tool.name === workflow.tool);
      code = { tool: workflow.tool };
    } else {
      const script = workflow?.file ?? scriptOrName;
      code = readFileSync(script, "utf8").replace(/^\s*export\s+default\s+/, "");
      if (/\.[cm]?ts$/.test(script)) {
        const { transform } = await import("esbuild");
        code = (await transform(code, { loader: "ts", target: "es2022" })).code;
      }
    }
    const { result } = await runIsolate(
      code,
      providers,
      async (server, tool, args) => {
        const context = gateways.get(server);
        if (!context) throw Error(`server unavailable in this workflow: ${server}`);
        return await toolResult(context, tool, args);
      },
      input,
    );
    showResult(
      result,
      [...gateways.values()].every((ctx) => ctx.policy?.output === "inline"),
    );
    return 0;
  } catch (error) {
    console.error("sk: " + (error instanceof Error ? error.message : String(error)));
    return 2;
  } finally {
    if (pending)
      appendUsage({
        ts: new Date(start).toISOString(),
        event: "gateway",
        agent: "sk",
        ...pending,
        exit: 2,
        bytes: 0,
        durationMs: Date.now() - start,
      });
    await Promise.allSettled([...gateways.values()].map((gateway) => gateway.native?.close()));
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}
