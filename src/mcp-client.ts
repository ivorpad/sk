import { checkToolOutput } from "./mcp-output.ts";
import { cachedTools, cacheKey, storeTools } from "./mcp-cache.ts";
import type { RunBudget } from "./task-deadline.ts";
import { validMcpName } from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";

export type ServerEntry = Record<string, unknown> & { baseUrl?: string; url?: string };

function environment(value: unknown): string {
  if (typeof value !== "string") throw Error("expected a string in MCP transport settings");
  return value.replace(/\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}|\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, a, b) => {
    const key = a ?? b;
    if (process.env[key] === undefined) throw Error(`missing environment variable ${key}`);
    return process.env[key]!;
  });
}
function strings(value: unknown) {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("invalid MCP environment or headers");
  return Object.fromEntries(Object.entries(value).map(([key, text]) => [key, environment(text)]));
}

export function registrationUrl(entry: ServerEntry) {
  const value = entry.baseUrl ?? entry.url;
  if (!value) throw Error("expected an HTTP MCP registration");
  return new URL(environment(value));
}

export function registrationHeaders(entry: ServerEntry, secrets: Set<string>) {
  const headers = strings(entry.http_headers ?? entry.headers);
  for (const [key, variable] of Object.entries(entry.env_http_headers ?? {})) headers[key] = environment("${" + variable + "}");
  if (entry.bearer_token_env_var) headers.Authorization = "Bearer " + environment("${" + entry.bearer_token_env_var + "}");
  for (const [name, value] of Object.entries(headers)) {
    if (/^(?:authorization|proxy-authorization|cookie|(?:.*[-_])?(?:token|api[-_]?key|secret))$/i.test(name) && value)
      secrets.add(value.replace(/^(?:Bearer|Basic) /i, ""));
  }
  return headers;
}

async function transport(entry: ServerEntry, server: string, secrets: Set<string>, budget?: RunBudget) {
  const url = entry.baseUrl ?? entry.url;
  if ((entry.auth && entry.auth !== "oauth") || (entry.oauth && entry.oauth !== true))
    throw Error("unsupported MCP auth setting for " + server + "; use OAuth (sk codemode login), a header or tokenCommand");
  if (url) {
    const headers = registrationHeaders(entry, secrets);
    const endpoint = registrationUrl(entry);
    const { endpointFetch } = await import("./mcp-oauth.ts");
    const sse = entry.type === "sse" || entry.transport === "sse";
    const fetch = endpointFetch(server, endpoint, new Headers(headers).has("authorization"), budget?.signal, secrets, sse);
    if (sse) {
      const { SSEClientTransport } = await import("@modelcontextprotocol/client");
      return new SSEClientTransport(endpoint, { requestInit: { headers }, fetch });
    }
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/client");
    return new StreamableHTTPClientTransport(endpoint, { requestInit: { headers }, fetch });
  }
  if (typeof entry.command !== "string" || (entry.args !== undefined && !Array.isArray(entry.args)))
    throw Error("expected an MCP command with argv or a Streamable HTTP URL");
  const env = strings(entry.env);
  for (const variable of Array.isArray(entry.env_vars) ? entry.env_vars : []) {
    if (typeof variable === "string" && process.env[variable] !== undefined) env[variable] = process.env[variable]!;
  }
  const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
  return new StdioClientTransport({ command: entry.command, args: (entry.args ?? []).map(environment),
    cwd: typeof entry.cwd === "string" ? entry.cwd : undefined, env, stderr: "ignore" });
}

// The tool-list cache key: the connection, its headers or command, and the stored sign-in's
// last change, so a new token, URL or login lists the tools again.
async function toolsKey(entry: ServerEntry, server: string) {
  const url = entry.baseUrl ?? entry.url;
  const headers = url ? registrationHeaders(entry, new Set()) : strings(entry.env);
  const { credentialStamp } = await import("./mcp-oauth.ts");
  return cacheKey(server, url ? [registrationUrl(entry).href, credentialStamp()] : [entry.command, entry.args, entry.cwd], headers);
}

export async function openMcp(entry: ServerEntry, server: string, budget?: RunBudget) {
  const { Client, isCallToolResult } = await import("@modelcontextprotocol/client");
  // auto: probe with server/discover and speak 2026-07-28 when the server does, else the 2025 handshake.
  // Newer servers send output schemas (anyOf unions, for one) that the 2025 protocol has no room for.
  const client = new Client({ name: "sk", version: "1" }, { versionNegotiation: { mode: "auto" } });
  const secrets = new Set<string>();
  try {
    await client.connect(await transport(entry, server, secrets, budget), { signal: budget?.signal, timeout: budget?.remaining() ?? 45_000 });
    const key = await toolsKey(entry, server);
    const cached = cachedTools(key);
    const tools: McpTool[] = cached ?? [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    if (!cached) do {
      const page = await client.listTools({ cursor }, { signal: budget?.signal, timeout: budget?.remaining() });
      checkToolOutput(page.tools, secrets);
      for (const tool of page.tools) {
        if (validMcpName(tool.name)) tools.push(tool as McpTool);
      }
      cursor = page.nextCursor;
      if (cursor && cursors.has(cursor)) throw Error("MCP server repeated a tools/list cursor");
      if (cursor) cursors.add(cursor);
    } while (cursor);
    if (!cached) storeTools(key, tools);
    return {
      tools,
      close: () => client.close(),
      async call(tool: string, args: Record<string, unknown>, signal?: AbortSignal) {
        const result = await client.callTool({ name: tool, arguments: args }, { signal, timeout: budget?.remaining() });
        if (!isCallToolResult(result)) throw Error(`MCP call returned no tool result: ${tool}`);
        checkToolOutput(result, secrets);
        if (result.isError) throw Error(result.content.filter(item => item.type === "text").map(item => item.text).join("\n") || `MCP call failed: ${tool}`);
        return result.structuredContent ?? result;
      },
    };
  } catch (error) {
    await client.close();
    // The SDK wraps a failed server/discover probe; sk's own reason (sign in, rejected token) is the cause.
    const cause = (error as { cause?: unknown })?.cause;
    if (error instanceof Error && error.message.startsWith("Version negotiation probe failed") && cause instanceof Error) throw cause;
    throw error;
  }
}
