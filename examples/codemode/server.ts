import { createInterface } from "node:readline";

const records = {
  tickets: { "T-17": "owner-42", "T-18": "owner-81" },
  directory: { "owner-42": "Ada", "owner-81": "Sam" },
};
const server = process.argv[2];
if (server !== "tickets" && server !== "directory") throw Error("Choose tickets or directory");

const data = new Map(Object.entries(records[server]));
const field = server === "tickets" ? "ownerId" : "name";
const tool = {
  name: "lookup",
  description: server === "tickets" ? "Look up a ticket's owner ID" : "Look up a person's name by owner ID",
  annotations: { readOnlyHint: true },
  inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  outputSchema: { type: "object", properties: { [field]: { type: "string" } }, required: [field] },
};

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  let result;
  switch (method) {
    case "initialize":
      result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: server, version: "1" } };
      break;
    case "ping":
      result = {};
      break;
    case "tools/list":
      result = { tools: [tool] };
      break;
    case "tools/call": {
      const key = params.arguments?.id;
      const value = data.get(key);
      if (params.name !== "lookup" || value === undefined) {
        result = { isError: true, content: [{ type: "text", text: `No matching ${server} entry for ${key}` }] };
      } else {
        const row = { [field]: value };
        result = { structuredContent: row, content: [{ type: "text", text: JSON.stringify(row) }] };
      }
      break;
    }
    default:
      console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } }));
      continue;
  }
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
}
