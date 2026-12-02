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

async function transport(entry: ServerEntry) {
  const url = entry.baseUrl ?? entry.url;
  if (entry.auth || entry.oauth || entry.type === "sse" || entry.transport === "sse")
    throw Error("this MCP transport needs mcporter or a configured HTTP bearer token");
  if (url) {
    const headers = strings(entry.http_headers ?? entry.headers);
    for (const [key, variable] of Object.entries(entry.env_http_headers ?? {})) headers[key] = environment("${" + variable + "}");
    if (entry.bearer_token_env_var) headers.Authorization = "Bearer " + environment("${" + entry.bearer_token_env_var + "}");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    return new StreamableHTTPClientTransport(new URL(environment(url)), { requestInit: { headers } });
  }
  if (typeof entry.command !== "string" || (entry.args !== undefined && !Array.isArray(entry.args)))
    throw Error("expected an MCP command with argv or a Streamable HTTP URL");
  const env = strings(entry.env);
  for (const variable of Array.isArray(entry.env_vars) ? entry.env_vars : []) {
    if (typeof variable === "string" && process.env[variable] !== undefined) env[variable] = process.env[variable]!;
  }
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  return new StdioClientTransport({ command: entry.command, args: (entry.args ?? []).map(environment),
    cwd: typeof entry.cwd === "string" ? entry.cwd : undefined, env, stderr: "ignore" });
}

export async function openMcp(entry: ServerEntry, budget?: RunBudget) {
  const [{ Client }, { CallToolResultSchema }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"), import("@modelcontextprotocol/sdk/types.js"),
  ]);
  const client = new Client({ name: "sk", version: "1" });
  try {
    await client.connect(await transport(entry), { signal: budget?.signal, timeout: budget?.remaining() ?? 45_000 });
    const allow = [entry.allowedTools, entry.allowed_tools, entry.enabled_tools];
    const deny = [entry.blockedTools, entry.blocked_tools, entry.disabled_tools];
    if ([...allow, ...deny].some(list => list !== undefined && !Array.isArray(list))) throw Error("invalid native MCP tool filter");
    const tools: McpTool[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await client.listTools({ cursor }, { signal: budget?.signal, timeout: budget?.remaining() });
      for (const tool of page.tools) {
        if (validMcpName(tool.name) && allow.every(list => !Array.isArray(list) || list.includes(tool.name))
            && deny.every(list => !Array.isArray(list) || !list.includes(tool.name))) tools.push(tool as McpTool);
      }
      cursor = page.nextCursor;
      if (cursor && cursors.has(cursor)) throw Error("MCP server repeated a tools/list cursor");
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return {
      tools,
      close: () => client.close(),
      async call(tool: string, args: Record<string, unknown>, signal?: AbortSignal) {
        const result = CallToolResultSchema.parse(await client.callTool({ name: tool, arguments: args }, undefined, { signal, timeout: budget?.remaining() }));
        if (result.isError) throw Error(result.content.find(item => item.type === "text")?.text ?? `MCP call failed: ${tool}`);
        return result.structuredContent ?? result;
      },
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
