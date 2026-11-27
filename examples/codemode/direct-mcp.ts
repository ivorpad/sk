import { join } from "node:path";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

async function connected<T>(transport: StdioClientTransport | StreamableHTTPClientTransport, use: (client: Client) => Promise<T>) {
  const client = new Client({ name: "sk-example", version: "1" });
  try {
    await client.connect(transport);
    return await use(client);
  } finally {
    await client.close();
  }
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  if (result.isError) throw Error(`MCP tool ${name} failed`);
  return result;
}

function lookup(server: "tickets" | "directory", id: string, field: string) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, "server.ts"), server],
  });
  return connected(transport, async client => {
    const result = await call(client, "lookup", { id });
    const value = result.structuredContent?.[field];
    if (typeof value !== "string") throw Error(`${server}.lookup returned no ${field} for ${id}`);
    return value;
  });
}

async function main() {
  const [command, ...words] = process.argv.slice(2);
  if (command === "ticket" && words.length === 1) {
    const [ticket] = words;
    const ownerId = await lookup("tickets", ticket, "ownerId");
    console.log(JSON.stringify({ ticket, owner: await lookup("directory", ownerId, "name") }));
  } else if (command === "docs" && words.length) {
    const transport = new StreamableHTTPClientTransport(new URL("https://developers.openai.com/mcp"));
    const result = await connected(transport, client => call(client, "search_openai_docs", { query: words.join(" "), limit: 1 }));
    const content = result.content.find(block => block.type === "text");
    if (!content) throw Error("OpenAI Docs search failed");
    const url = JSON.parse(content.text).hits?.[0]?.url;
    if (typeof url !== "string") throw Error("OpenAI Docs returned no matching page");
    console.log(url);
  } else if (command === "prompt" && words.length === 1) {
    const env = getDefaultEnvironment();
    for (const key of ["SK_MANIFEST", "SKILLS_HOME", "SK_DATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME"]) {
      const value = process.env[key];
      if (value) env[key] = value;
    }
    const transport = new StdioClientTransport({ command: "sk", args: ["mcp"], env });
    const prompt = await connected(transport, client => client.getPrompt({ name: words[0] }));
    for (const message of prompt.messages) {
      if (message.content.type === "text") console.log(message.content.text);
    }
  } else {
    throw Error('Usage: node direct-mcp.ts ticket T-17 | docs "Responses API" | prompt outline');
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
