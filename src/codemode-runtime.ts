import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { ServerTools } from "./codemode-worker.ts";

export async function scriptCode(bytes: Buffer, path: string) {
  const source = bytes.toString("utf8");
  const loader = /\.[cm]?ts$/.test(path) ? "ts" : "js";
  const { bundle, strip } = await import("./bundler.ts");
  if (/\bexport\b/.test(source)) {
    const wrapped = await bundle({ contents: source, lang: loader, format: "iife", name: "skillModule", alone: true });
    if (wrapped.exports.includes("default")) return `async (input) => { ${wrapped.code}\nreturn await skillModule.default(input); }`;
  }
  return loader === "ts" ? strip(source) : source;
}

export async function runIsolate(
  code: string | { tool: string } | null,
  providers: ServerTools[],
  call?: (server: string, tool: string, args: unknown) => unknown,
  input: unknown = {},
): Promise<{ types?: string; result?: unknown }> {
  const [{ Miniflare }, { bundle }] = await Promise.all([import("miniflare"), import("./bundler.ts")]);
  // Built into dist/ by npm run build (from src/ or dist/, one folder up is the package root), with its Cloudflare imports bundled for workerd.
  const worker = fileURLToPath(new URL("../dist/codemode-worker.bundle.js", import.meta.url));
  const worker_ = await bundle({ entry: worker, format: "esm", external: ["cloudflare:workers"] });
  const access = randomUUID();
  const runtime = new Miniflare({
    modules: true,
    script: worker_.code,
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
