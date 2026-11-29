import { chmodSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = "skills/sk/scripts";
const tomlNotice = readFileSync(new URL("../node_modules/smol-toml/LICENSE", import.meta.url), "utf8").trim();
const notice = readFileSync(new URL(import.meta.resolve("jsonc-parser/LICENSE.md")), "utf8").trim().replaceAll("\r\n", "\n");

const pickerLicenses = [
  "src/vendor/skills-LICENSE",
  ...["@clack/prompts/LICENSE", "@clack/core/LICENSE", "sisteransi/license", "fast-string-width/license",
    "fast-string-truncated-width/license", "fast-wrap-ansi/LICENSE", "picocolors/LICENSE"].map(path => "node_modules/" + path),
].map(path => path + "\n" + readFileSync(new URL("../" + path, import.meta.url), "utf8").trim()).join("\n");

await build({
  absWorkingDir: root,
  entryPoints: ["src/sk.ts"],
  outfile: `${output}/sk.js`,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  mainFields: ["module", "main"],
  external: ["miniflare", "esbuild", "node-plop", "@modelcontextprotocol/sdk/*", "@opentelemetry/otlp-transformer"],
  footer: { js: `/* Bundled jsonc-parser license\n${notice}\nBundled smol-toml license\n${tomlNotice}\n${pickerLicenses}\n*/` },
});
chmodSync(new URL("../skills/sk/scripts/sk.js", import.meta.url), 0o755);

// Code Mode bundles the Cloudflare imports for workerd when it starts.
await build({
  absWorkingDir: root,
  entryPoints: ["src/codemode-worker.ts"],
  outfile: `${output}/codemode-worker.js`,
  format: "esm",
  target: "es2022",
});
