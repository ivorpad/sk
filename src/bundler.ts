import { join } from "node:path";

// Bundling and TypeScript stripping for Code Mode and task scripts, on
// rolldown (optional dependency; native bindings ship as platform packages,
// with no install script for npm to warn about).

export type Bundle = {
  code: string;
  // Absolute paths of the files that went in, without the contents entry.
  inputs: string[];
  exports: string[];
};

type Options = {
  // Source text bundled as if it were a file in resolveDir, like esbuild's stdin.
  contents?: string;
  entry?: string;
  resolveDir?: string;
  lang?: "ts" | "js";
  format: "esm" | "iife";
  name?: string;
  platform?: "browser" | "node" | "neutral";
  external?: (string | RegExp)[];
  // Compile the source alone and leave every import as written.
  alone?: boolean;
};

const STDIN = "__sk_stdin__";

export async function bundle(o: Options): Promise<Bundle> {
  const { rolldown } = await import("rolldown");
  const virtual = o.contents === undefined ? undefined : join(o.resolveDir ?? process.cwd(), `${STDIN}.${o.lang ?? "js"}`);
  const inputs = new Set<string>();
  const build = await rolldown({
    input: virtual ?? o.entry!,
    platform: o.platform ?? "browser",
    external: o.alone ? (id: string) => id !== virtual && id !== o.entry : o.external,
    logLevel: "silent",
    transform: { target: "es2022" },
    // Inputs come from load, which sees every module; the chunk's moduleIds
    // leave out a file that only re-exports another.
    plugins: [{
      name: "sk-inputs",
      resolveId: (id: string) => (virtual && id === virtual ? id : null),
      load: (id: string) => {
        if (virtual && id === virtual) return { code: o.contents!, moduleType: o.lang ?? "js" };
        if (!id.startsWith("\0")) inputs.add(id);
        return null;
      },
    }],
  });
  try {
    const { output } = await build.generate({ format: o.format, name: o.name,
      // A default export stays at name.default, as with esbuild's globalName.
      exports: "named", comments: { legal: false }, codeSplitting: false });
    const chunk = output[0];
    return { code: chunk.code, inputs: [...inputs], exports: chunk.exports };
  } finally {
    await build.close();
  }
}

// TypeScript to JavaScript, one file, imports untouched.
export async function strip(source: string, lang: "ts" | "js" = "ts") {
  const { transform } = await import("rolldown/utils");
  const out = await transform(`input.${lang}`, source, { lang, target: "es2022" });
  if (out.errors.length) throw Error(out.errors.map(e => e.message).join("\n"));
  return out.code;
}
