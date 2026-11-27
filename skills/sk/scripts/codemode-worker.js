import { DynamicWorkerExecutor, generateTypesFromJsonSchema, normalizeCode, sanitizeToolName } from "@cloudflare/codemode";
var codemode_worker_default = {
  async fetch(request, env) {
    if (request.headers.get("Authorization") !== env.ACCESS) return new Response(null, { status: 403 });
    const { code, providers, input } = await request.json();
    const names = /* @__PURE__ */ new Set();
    const bindings = [];
    const types = [];
    try {
      for (const { server, tools } of providers) {
        const name = providers.length === 1 ? "codemode" : sanitizeToolName(server);
        if (names.has(name)) throw Error(`two MCP servers map to the same JavaScript namespace: ${name}`);
        names.add(name);
        if (new Set(tools.map((t) => sanitizeToolName(t.name))).size !== tools.length)
          throw Error(`two tool names on ${server} map to the same JavaScript method`);
        if (code === null) {
          const definitions = generateTypesFromJsonSchema(Object.fromEntries(tools.map((t) => [t.name, t])));
          const scope = `__SkProvider${types.length}`;
          types.push(
            providers.length === 1 ? definitions : `declare namespace ${scope} {
${definitions.replace("declare const codemode:", "export const methods:")}
}
declare const ${name}: typeof ${scope}.methods;`
          );
          continue;
        }
        const fns = Object.fromEntries(
          tools.map((tool) => [
            tool.name,
            async (args = {}) => {
              const response = await env.GATEWAY.fetch("https://gateway.invalid/tool", {
                method: "POST",
                body: JSON.stringify({ server, tool: tool.name, args })
              });
              if (!response.ok) throw Error(await response.text());
              return response.json();
            }
          ])
        );
        bindings.push({ name, fns });
      }
      if (code === null) return Response.json({ types: types.join("\n\n") });
      const executor = new DynamicWorkerExecutor({ loader: env.LOADER, timeout: 3e4, globalOutbound: null });
      const inputProvider = providers.length === 1 ? "workflow" : "__sk_input";
      bindings.push({ name: inputProvider, fns: { input: async () => input } });
      const fn = typeof code === "string" ? normalizeCode(code.trimEnd().replace(/;$/, "")) : `async (input) => codemode[${JSON.stringify(sanitizeToolName(code.tool))}](input)`;
      const { result, error } = await executor.execute(`async () => (${fn})(await ${inputProvider}.input())`, bindings);
      return Response.json(error ? { error } : { result: result ?? null });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : String(error) });
    }
  }
};
export {
  codemode_worker_default as default
};
