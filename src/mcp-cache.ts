import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { McpTool } from "./codemode-worker.ts";
import { stateDir } from "./paths.ts";

// A server's tool list, kept for 10 minutes so a repeat sk tool or sk run call skips tools/list.
// Only callers that opt in read it: sk check, authoring and sk tool list always ask the server.
const TTL = 10 * 60_000;
export const toolListCache = { enabled: false };

type Entry = { at: number; tools: McpTool[] };
const file = () => join(stateDir(), "mcp-tools-cache.json");

// The key covers the connection and its credentials, so a new token or URL lists again.
export function cacheKey(server: string, connection: unknown, headers: Record<string, string>) {
  return createHash("sha256").update(JSON.stringify([server, connection, Object.entries(headers).sort()])).digest("hex");
}

function read(): Record<string, Entry> {
  try { return JSON.parse(readFileSync(file(), "utf8")); } catch { return {}; }
}

export function cachedTools(key: string): McpTool[] | undefined {
  if (!toolListCache.enabled) return undefined;
  const entry = read()[key];
  return entry && Date.now() - entry.at < TTL ? entry.tools : undefined;
}

export function storeTools(key: string, tools: McpTool[]) {
  const now = Date.now();
  const entries = Object.fromEntries(Object.entries(read()).filter(([, e]) => now - e.at < TTL));
  entries[key] = { at: now, tools };
  try {
    mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
    const tmp = file() + "." + randomUUID();
    writeFileSync(tmp, JSON.stringify(entries), { mode: 0o600 });
    renameSync(tmp, file());
  } catch {}
}
