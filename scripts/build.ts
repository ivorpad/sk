import { chmodSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = "skills/sk/scripts";
const notice = readFileSync(new URL(import.meta.resolve("jsonc-parser/LICENSE.md")), "utf8").trim().replaceAll("\r\n", "\n");

await build({
  absWorkingDir: root,
  entryPoints: ["src/sk.ts"],
  outfile: `${output}/sk.js`,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  mainFields: ["module", "main"],
  external: ["miniflare", "esbuild", "@opentelemetry/otlp-transformer"],
  footer: { js: `/* Bundled jsonc-parser license\n${notice}\n*/` },
});
chmodSync(new URL("../skills/sk/scripts/sk.js", import.meta.url), 0o755);

// Code Mode bundles the Cloudflare imports for workerd when it starts.
await build({
  absWorkingDir: root,
  entryPoints: ["src/codemode-worker.mjs"],
  outfile: `${output}/codemode-worker.js`,
  format: "esm",
  target: "es2022",
});
