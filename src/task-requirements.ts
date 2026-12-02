import { spawnSync } from "node:child_process";
import { openSync, readSync, closeSync } from "node:fs";
import { splitArguments } from "./cli-arguments.ts";
import { cliPath } from "./cli-discovery.ts";
import { referencedTools, toolReference, type Composition } from "./composition.ts";
import { isObject } from "./manifest-data.ts";
import { validMcpName, type CodePolicy } from "./manifest-layers.ts";
import { toolResolver } from "./mcp-registrations.ts";
import type { RunBudget } from "./task-deadline.ts";
import { gateway, type Gateway } from "./task-gateway.ts";

export type Requirements = { mcp: Map<string, string[]>; cli: Map<string, string | undefined> };
const minimum = /^>=(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function invalid(field: string): never { throw Error("SK_REQUIREMENT_UNVERIFIED invalid requires." + field); }

export function readRequirements(raw: unknown): Requirements {
  const mcp = new Map<string, string[]>(), cli = new Map<string, string | undefined>();
  if (raw === undefined) return { mcp, cli };
  if (!isObject(raw) || Object.keys(raw).some(k => k !== "mcp" && k !== "cli")) invalid("schema");
  if (raw.mcp !== undefined && !isObject(raw.mcp)) invalid("mcp");
  for (const [server, spec] of Object.entries(raw.mcp ?? {})) {
    if (!validMcpName(server) || !isObject(spec) || Object.keys(spec).some(k => k !== "tools") ||
      !Array.isArray(spec.tools) || !spec.tools.every(t => typeof t === "string" && validMcpName(t))) invalid("mcp." + server);
    mcp.set(server, spec.tools);
  }
  if (raw.cli !== undefined && !isObject(raw.cli)) invalid("cli");
  for (const [exe, spec] of Object.entries(raw.cli ?? {})) {
    if (!/^[\w][\w.+-]*$/.test(exe) || !isObject(spec) || Object.keys(spec).some(k => k !== "version") ||
      spec.version !== undefined && (typeof spec.version !== "string" || !minimum.test(spec.version))) invalid("cli." + exe);
    cli.set(exe, spec.version);
  }
  return { mcp, cli };
}

function missing(name: string): never { throw Error("SK_REQUIREMENT_MISSING " + name); }
function checkExecutable(exe: string, version: string | undefined, budget: RunBudget) {
  const file = cliPath(exe, process.cwd()) ?? missing(exe);
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(512);
    const line = buf.subarray(0, readSync(fd, buf)).toString().split("\n")[0];
    if (line.startsWith("#!")) {
      const [interpreter, ...args] = line.slice(2).trim().split(/\s+/);
      if (!cliPath(interpreter, process.cwd())) missing(exe + " interpreter " + interpreter);
      if (/\/env$/.test(interpreter)) {
        const name = args[0] === "-S" ? splitArguments(args.slice(1).join(" "))[0] : args[0];
        if (!name || name.startsWith("-") || name.includes("=")) throw Error("SK_REQUIREMENT_UNVERIFIED " + exe + " interpreter");
        if (!cliPath(name, process.cwd())) missing(exe + " interpreter " + name);
      }
    }
  } finally { closeSync(fd); }
  if (!version) return;
  const r = spawnSync(file, ["--version"], { timeout: budget.remaining(), encoding: "utf8", maxBuffer: 64 * 1024 });
  const actual = /\bv?(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?\b/.exec(r.stdout ?? "");
  if (r.status !== 0 || !actual) throw Error("SK_REQUIREMENT_UNVERIFIED " + exe + " version");
  const required = minimum.exec(version)!;
  for (let i = 1; i <= 3; i++) {
    if (BigInt(actual[i]) > BigInt(required[i])) return;
    if (BigInt(actual[i]) < BigInt(required[i])) missing(exe + " " + version);
  }
  if (actual[4]) missing(exe + " " + version);
}

export async function checkRequirements(flow: Composition, policies: Map<string, CodePolicy>, gateways: Map<string, Gateway>, dir: string, budget: RunBudget, checking: (name: string) => void) {
  const cli = new Map(flow.requires?.cli);
  for (const step of flow.calls ?? flow.steps) if ("cli" in step && !cli.has(step.cli[0])) cli.set(step.cli[0], undefined);
  for (const [exe, version] of cli) {
    checking(exe);
    try { checkExecutable(exe, version, budget); }
    catch (error) {
      if (error instanceof Error && error.message.startsWith("SK_REQUIREMENT_")) throw error;
      throw Error("SK_REQUIREMENT_UNVERIFIED " + exe + " executable");
    }
  }

  const groups = new Map<string, Set<string>>();
  for (const server of flow.servers ?? []) groups.set("all:" + server, new Set());
  for (const ref of [...referencedTools(flow), ...Object.keys(flow.toolSchemas ?? {})]) {
    const { source, server, tool } = toolReference(ref);
    const key = source + ":" + server;
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key)!.add(tool);
  }
  for (const [server, tools] of flow.requires?.mcp ?? []) {
    const key = "all:" + server;
    if (!groups.has(key)) groups.set(key, new Set());
    for (const tool of tools) groups.get(key)!.add(tool);
  }
  const resolveTool = toolResolver(policies, true);
  for (const [key, tools] of groups) {
    const [source, server] = key.split(":");
    checking(server);
    const ref = (source === "all" ? "" : source + ":") + server + "." + (tools.values().next().value ?? "list");
    try {
      const { entry, native, policy } = resolveTool(ref);
      const ctx = await gateway(dir, server, entry, policy, new Set(), true, native, tools, budget);
      gateways.set(key, ctx);
      for (const tool of tools) {
        const schema = ctx.tools.find(t => t.name === tool);
        if (!schema) missing(server + "." + tool + " unavailable or denied");
        const ref = (source === "all" ? "" : source + ":") + server + "." + tool;
        const expected = flow.toolSchemas?.[ref];
        if (expected && (await import("./portable-skill.ts")).schemaDigest(schema) !== expected)
          throw Error("SK_SCHEMA_DRIFT " + server + "." + tool + (source === "all" ? "" : " (" + source + ")"));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith("SK_REQUIREMENT_") || message.startsWith("SK_SCHEMA_DRIFT ")) throw error;
      const known = /unknown MCP server|authentication required|authentication failed|credentials rejected|missing environment variable/.test(message);
      throw Error("SK_REQUIREMENT_" + (known ? "MISSING " : "UNVERIFIED ") + server + ": " + message);
    }
  }
}
