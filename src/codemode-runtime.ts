import { randomUUID } from "node:crypto";
import { scriptAsset } from "./distribution.ts";
import type { ServerTools } from "./codemode-worker.ts";

export async function runIsolate(
  code: string | { tool: string } | null,
  providers: ServerTools[],
  call?: (server: string, tool: string, args: unknown) => unknown,
  input: unknown = {},
): Promise<{ types?: string; result?: unknown }> {
  const [{ Miniflare }, { build }] = await Promise.all([import("miniflare"), import("esbuild")]);
  const worker = scriptAsset("codemode-worker.js");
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
      GATEWAY: async (request: { json(): Promise<unknown> }) => {
        try {
          const { server, tool, args } = (await request.json()) as { server: string; tool: string; args: unknown };
          if (!call) throw Error("no gateway supplied");
          return Response.json(await call(server, tool, args));
        } catch (e) {
          return new Response(e instanceof Error ? e.message : String(e), { status: 400 });
        }
      },
    },
  });
  try {
    const response = await runtime.dispatchFetch("http://sk.invalid/", {
      method: "POST",
      headers: { Authorization: access },
      body: JSON.stringify({ code, providers, input }),
    });
    if (!response.ok) throw Error(`Code Mode runtime returned ${response.status}`);
    const value = (await response.json()) as { types?: string; result?: unknown; error?: string };
    if (value.error) throw Error(value.error);
    return value;
  } finally {
    await runtime.dispose();
  }
}
