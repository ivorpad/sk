import { DynamicWorkerExecutor, generateTypesFromJsonSchema, normalizeCode, sanitizeToolName } from "@cloudflare/codemode";
var codemode_worker_default = {
  async fetch(request, env) {
    if (request.headers.get("Authorization") !== env.ACCESS) return new Response(null, { status: 403 });
    const { code, tools, input } = await request.json();
    const methods = new Set(tools.map((t) => sanitizeToolName(t.name)));
    if (methods.size !== tools.length) return Response.json({ error: "two tool names map to the same JavaScript method" });
    if (code === null) return Response.json({ types: generateTypesFromJsonSchema(Object.fromEntries(tools.map((t) => [t.name, t]))) });
    const fns = Object.fromEntries(
      tools.map((tool) => [
        tool.name,
        async (args = {}) => {
          const response = await env.GATEWAY.fetch("https://gateway.invalid/tool", {
            method: "POST",
            body: JSON.stringify({ tool: tool.name, args })
          });
          if (!response.ok) throw Error(await response.text());
          return response.json();
        }
      ])
    );
    const executor = new DynamicWorkerExecutor({ loader: env.LOADER, timeout: 3e4, globalOutbound: null });
    try {
      const fn = normalizeCode(code.trimEnd().replace(/;$/, ""));
      const { result, error } = await executor.execute(`async () => (${fn})(await workflow.input())`, [
        { name: "codemode", fns },
        { name: "workflow", fns: { input: async () => input } }
      ]);
      return Response.json(error ? { error } : { result: result ?? null });
    } catch (e) {
      return Response.json({ error: e.message });
    }
  }
};
export {
  codemode_worker_default as default
};
