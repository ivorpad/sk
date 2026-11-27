import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export async function runIsolate(code, tools, call, input = {}) {
  const [{ Miniflare }, { build }] = await Promise.all([import("miniflare"), import("esbuild")]);
  const worker = fileURLToPath(new URL("./codemode-worker.mjs", import.meta.url));
  const bundle = await build({
    entryPoints: [worker],
    bundle: true,
    format: "esm",
    external: ["cloudflare:workers"],
    write: false,
    logLevel: "silent",
  });
  const access = randomUUID();
  const runtime = new Miniflare({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2026-07-01",
    host: "127.0.0.1",
    port: 0,
    cachePersist: false,
    workerLoaders: { LOADER: {} },
    bindings: { ACCESS: access },
    serviceBindings: {
      GATEWAY: async (request) => {
        try {
          const { tool, args } = await request.json();
          return Response.json(await call(tool, args));
        } catch (e) {
          return new Response(e.message, { status: 400 });
        }
      },
    },
  });
  try {
    const response = await runtime.dispatchFetch("http://sk.invalid/", {
      method: "POST",
      headers: { Authorization: access },
      body: JSON.stringify({ code, tools, input }),
    });
    if (!response.ok) throw Error(`Code Mode runtime returned ${response.status}`);
    const value = await response.json();
    if (value.error) throw Error(value.error);
    return value;
  } finally {
    await runtime.dispose();
  }
}
