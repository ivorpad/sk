// npm run build: compile src/ to dist/ with tsc, one .js per source file, and
// bundle the Code Mode worker, which workerd loads as one file.
import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { strip } from "../src/bundler.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

const tsc = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve("typescript/bin/tsc")), "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);
chmodSync(new URL("../dist/sk.js", import.meta.url), 0o755);

// Code Mode bundles the Cloudflare imports for workerd when it starts.
writeFileSync(new URL("../dist/codemode-worker.bundle.js", import.meta.url), await strip(readFileSync(new URL("../src/codemode-worker.ts", import.meta.url), "utf8")));
