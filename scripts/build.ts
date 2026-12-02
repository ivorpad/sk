// npm run build: compile src/ to dist/ with tsc, one .js per source file, and
// bundle the Code Mode worker, which workerd loads as one file.
import { spawnSync } from "node:child_process";
import { chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));

// dist/ is written over, never emptied first: a test that packs the package
// rebuilds while other tests run the CLI from it.
const tsc = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve("typescript/bin/tsc")), "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);
chmodSync(new URL("../dist/sk.js", import.meta.url), 0o755);

// Code Mode bundles the Cloudflare imports for workerd when it starts.
await build({
  absWorkingDir: root,
  entryPoints: ["src/codemode-worker.ts"],
  outfile: "dist/codemode-worker.bundle.js",
  format: "esm",
  target: "es2022",
});
