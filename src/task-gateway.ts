import type { RunBudget } from "./task-deadline.ts";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { stateDir } from "./paths.ts";
import { appendUsage } from "./telemetry.ts";
import { validMcpName as valid, type CodePolicy } from "./manifest-layers.ts";
import { porter, porterPath } from "./codemode-config.ts";

import { checkLargeToolOutput, checkToolOutput } from "./mcp-output.ts";
import { registrationHeaders, type ServerEntry } from "./mcp-client.ts";
import { allowed } from "./mcp-registrations.ts";
import type { McpTool } from "./codemode-worker.ts";

export type Entry = ServerEntry;
type Connection = {
  auth: "native" | "unverified";
  listTools(): McpTool[];
  call(tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string>;
  close(): Promise<void>;
};
export type Gateway = {
  connection: Connection;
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
export async function callTool({ connection, server, entry, policy, tools, confirmed, multi }: Gateway, tool: string, args: unknown, signal?: AbortSignal) {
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
    const file = await connection.call(tool, args as Record<string, unknown>, signal);
    bytes = statSync(file).size;
    exit = 0;
    return file;
  } catch (error) {
    if (error instanceof PorterError) { exit = error.status; bytes = error.bytes; }
    throw error;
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
class PorterError extends Error {
  status: number;
  bytes: number;
  constructor(message: string, status: number, bytes: number) {
    super(message);
    this.status = status;
    this.bytes = bytes;
  }
}
async function porterCall(dir: string, server: string, entry: Entry, tool: string, args: unknown, secrets: Set<string>, signal?: AbortSignal, budget?: RunBudget) {
  const config = join(dir, randomUUID() + ".json");
  const { allowedTools, allowed_tools, blockedTools, blocked_tools, ...rest } = entry;
  // The listed schema has already passed native restrictions. Pin the transport
  // to the exact name as mcporter otherwise tries to correct misspellings.
  saveConfig(config, server, { ...rest, allowedTools: [tool] });
  const file = outputFile();
  const staged = secrets.size ? join(dir, randomUUID() + ".result") : file;
  const fd = openSync(staged, "wx", 0o600);
  let r, discard = false;
  try {
    const argv = ["--config", config, "call", `${server}.${tool}`, "--args", JSON.stringify(args), "--output", "json", "--no-oauth"];
    if (signal) {
      r = await new Promise<{ status: number | null; stderr: string; error?: Error }>((done, reject) => {
        const child = spawn(porterPath(), argv, { stdio: ["ignore", fd, "pipe"], signal, timeout: budget?.remaining() ?? 45_000 });
        let stderr = "";
        child.stderr!.setEncoding("utf8").on("data", chunk => {
          if (stderr.length < 1024 * 1024) stderr += chunk.slice(0, 1024 * 1024 - stderr.length);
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
    if (discard) rmSync(staged, { force: true });
    rmSync(config, { force: true });
  }

  const exit = r.status ?? 1;
  const bytes = statSync(staged).size;
  // Large successful results stay on disk. The isolate applies the same 16 MiB limit.
  const body = bytes <= 16 * 1024 * 1024 ? readFileSync(staged, "utf8") : undefined;
  let result;
  if (body) { try { result = JSON.parse(body); } catch {} }
  if (secrets.size) {
    try {
      if (body === undefined) await checkLargeToolOutput(staged, secrets);
      else checkToolOutput(result ?? body, secrets);
      checkToolOutput(String(r.stderr ?? ""), secrets);
      renameSync(staged, file);
    } finally { rmSync(staged, { force: true }); }
  }
  if (result?.isError === true) {
    const blocks = Array.isArray(result.content) ? result.content.filter((v: {type?: string}) => v?.type === "text") : [];
    throw new PorterError(blocks.map((v: {text: string}) => v.text).join("\n") || `MCP call failed: ${tool}`, exit || 1, bytes);
  }
  if (exit !== 0)
    throw new PorterError(`${server}.${tool} failed (${file}): ${body || r.stderr || r.error?.message || ""}`, exit, bytes);
  return file;
}
// codeMode.<server>.tokenCommand: run the helper once for this connection, without a
// shell, and send its output as the bearer token. The token stays in this process's
// environment, so a config written for an adapter holds only the ${...} reference.
function tokenEntry(server: string, entry: Entry, argv: string[], budget?: RunBudget): Entry {
  const limit = Math.min(10_000, budget ? budget.remaining() : 10_000);
  const run = spawnSync(argv[0], argv.slice(1), { cwd: process.cwd(), env: process.env, encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"], timeout: limit, killSignal: "SIGKILL", maxBuffer: 1024 * 1024, windowsHide: true });
  const failed = (why: string) => Error(`tokenCommand for ${server} ${why}; no token was sent`);
  if (run.error && (run.error as NodeJS.ErrnoException).code === "ETIMEDOUT") throw failed(`did not finish in ${Math.round(limit / 1000)} s`);
  if (run.error) throw failed(`could not start (${(run.error as NodeJS.ErrnoException).code ?? run.error.message})`);
  if (run.status !== 0) throw failed(`exited ${run.status ?? run.signal}`);
  const token = run.stdout.trim();
  if (!token) throw failed("printed nothing");
  if (/[\r\n]/.test(token)) throw failed("printed more than one line");
  const key = "SK_TOKEN_" + randomUUID().replace(/-/g, "");
  process.env[key] = token;
  const { http_headers, headers, env_http_headers, bearer_token_env_var: _bearer, ...rest } = entry as Record<string, unknown>;
  const keep = (table: unknown) => Object.fromEntries(Object.entries(table && typeof table === "object" ? table : {}).filter(([name]) => name.toLowerCase() !== "authorization"));
  return { ...rest, headers: { ...keep(http_headers ?? headers), Authorization: "Bearer ${" + key + "}" },
    ...(env_http_headers !== undefined && { env_http_headers: keep(env_http_headers) }) } as Entry;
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
  if (policy?.tokenCommand && (entry.url || entry.baseUrl)) entry = tokenEntry(server, entry, policy.tokenCommand, budget);
  const forced = process.env.SK_MCP_ADAPTER;
  if (forced && !["native", "mcporter"].includes(forced)) throw Error("invalid SK_MCP_ADAPTER");
  let connection: Connection;
  let nativeSelected = forced ? forced === "native" : nativeTransport;
  if (!forced && !nativeSelected && (entry.url || entry.baseUrl)) {
    const { usesNativeOAuth } = await import("./mcp-oauth.ts");
    nativeSelected = entry.auth === "oauth" || entry.oauth === true || usesNativeOAuth(server);
  }
  if (nativeSelected) {
    const native = await (await import("./mcp-client.ts")).openMcp(entry, server, budget);
    connection = { auth: "native", listTools: () => native.tools, close: native.close,
      async call(tool, args, signal) {
        const result = await native.call(tool, args, signal);
        const file = outputFile();
        writeFileSync(file, JSON.stringify(result) + "\n", { mode: 0o600, flag: "wx" });
        return file;
      },
    };
  } else {
    const secrets = new Set<string>();
    if (entry.url || entry.baseUrl) registrationHeaders(entry, secrets);
    connection = { auth: "unverified", async close() {},
      listTools() {
        const config = join(dir, randomUUID() + ".json");
        saveConfig(config, server, entry);
        try {
          const tools = descriptor(config, server, budget);
          checkToolOutput(tools, secrets);
          return tools;
        }
        finally { rmSync(config, { force: true }); }
      },
      call: (tool, args, signal) => porterCall(dir, server, entry, tool, args, secrets, signal, budget),
    };
  }
  let tools = connection.listTools();
  for (const key of ["enabled_tools", "allowed_tools", "allowedTools", "disabled_tools", "blocked_tools", "blockedTools"]) {
    const list = entry[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { await connection.close(); throw Error("invalid MCP tool filter"); }
    const include = key.startsWith("allowed") || key.startsWith("enabled");
    tools = tools.filter(t => include === list.includes(t.name));
  }
  const selected = policy?.npm && !policy.allow ? selectedTools ?? new Set(Array.from(policy.workflows?.values() ?? [], w => w.tool)) : undefined;
  tools = tools.filter(tool => allowed(policy, tool.name) && (!selected || selected.has(tool.name)));
  return { dir, server, entry, policy, tools, confirmed, multi, connection, budget };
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

