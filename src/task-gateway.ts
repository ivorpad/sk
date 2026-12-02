import type { RunBudget } from "./task-deadline.ts";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { stateDir } from "./paths.ts";
import { appendUsage } from "./telemetry.mjs";
import { validMcpName as valid, type CodePolicy } from "./manifest-layers.ts";
import { porter, porterPath } from "./codemode-config.mjs";

import type { openMcp, ServerEntry } from "./mcp-client.ts";
import { allowed } from "./mcp-registrations.ts";
import type { McpTool } from "./codemode-worker.ts";

export type Entry = ServerEntry;
export type Gateway = {
  native?: Awaited<ReturnType<typeof openMcp>>;
  dir: string;
  server: string;
  entry: Entry;
  policy?: CodePolicy;
  tools: McpTool[];
  confirmed: Set<string>;
  multi: boolean;
  budget?: RunBudget;
};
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
export function show(file: string, inline: boolean) {
  console.log(`${file} (${statSync(file).size} bytes)`);
  if (inline) process.stdout.write(readFileSync(file));
  else console.log(summary(file));
}
function descriptor(config: string, server: string, budget?: RunBudget): McpTool[] {
  let r;
  try {
    r = porter(["--config", config, "list", server, "--schema", "--json", "--no-oauth"], budget?.remaining());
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
export function confirmation(server: string, tool: McpTool, entry: Entry) {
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
export async function callTool({ native, dir, server, entry, policy, tools, confirmed, multi, budget }: Gateway, tool: string, args: unknown, signal?: AbortSignal) {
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
        r = await new Promise<{ status: number | null; stderr: string; error?: Error }>((done, reject) => {
          const child = spawn(porterPath(), argv, { stdio: ["ignore", fd, "pipe"], signal, timeout: budget?.remaining() ?? 45_000 });
          let stderr = "";
          child.stderr!.setEncoding("utf8").on("data", chunk => {
            if (stderr.length < 500) stderr += chunk.slice(0, 500 - stderr.length);
          });
          child.once("error", reject);
          child.once("close", status => done({ status, stderr }));
        });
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
export async function gateway(
  dir: string,
  server: string,
  entry: Entry | undefined,
  policy: CodePolicy | undefined,
  confirmed: Set<string>,
  multi: boolean,
  nativeTransport: boolean,
  selectedTools?: Set<string>,
  budget?: RunBudget,
): Promise<Gateway> {
  if (!entry) throw Error(`unknown MCP server ${server}`);
  const native = nativeTransport ? await (await import("./mcp-client.ts")).openMcp(entry, budget) : undefined;
  let tools: McpTool[];
  if (native) tools = native.tools;
  else {
    const config = join(dir, randomUUID() + ".json");
    saveConfig(config, server, entry);
    tools = descriptor(config, server, budget);
  }
  const selected = policy?.npm && !policy.allow ? selectedTools ?? new Set(Array.from(policy.workflows?.values() ?? [], w => w.tool)) : undefined;
  tools = tools.filter(tool => allowed(policy, tool.name) && (!selected || selected.has(tool.name)));
  return { dir, server, entry, policy, tools, confirmed, multi, native, budget };
}

export async function toolResult(ctx: Gateway, tool: string, value: unknown, signal?: AbortSignal, temporary = !!signal) {
  const file = await callTool(ctx, tool, value, signal);
  try {
    if (statSync(file).size > 16 * 1024 * 1024) throw Error(`tool result exceeds the isolate limit: ${file}`);
    return JSON.parse(readFileSync(file, "utf8"));
  } finally {
    if (temporary) rmSync(file, { force: true });
  }
}

export function showResult(result: unknown, inline: boolean) {
  const file = outputFile();
  writeFileSync(file, JSON.stringify(result, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  show(file, inline);
}

