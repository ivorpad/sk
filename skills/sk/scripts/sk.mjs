#!/usr/bin/env node
// The sk skill's entry point. Inside the installed package it runs the compiled
// CLI; a copy of this skill on its own (the Claude Code plugin, npx skills add)
// runs the sk on PATH, or SK_BIN, with the same arguments.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { constants } from "node:os";
import { delimiter, dirname, join } from "node:path";

const packaged = new URL("../../../dist/sk.js", import.meta.url);
if (existsSync(packaged)) await import(packaged.href);
else {
  const names = process.platform === "win32" ? ["sk.cmd", "sk"] : ["sk"];
  const folders = [dirname(process.execPath), ...(process.env.PATH ?? "").split(delimiter).filter(Boolean)];
  const found = process.env.SK_BIN || folders.flatMap((f) => names.map((n) => join(f, n))).find((p) => existsSync(p));
  const missing = () => {
    console.error("sk is not installed. From a checkout of github.com/ivorpad/sk: npm install, npm pack, then npm install -g ./ivorpad-sk-*.tgz");
    process.exit(127);
  };
  if (!found || !existsSync(found)) missing();
  // sk itself is a node script and runs under this node; a shim another package manager wrote runs as it is.
  const script = realpathSync(found);
  const isNode = /\.(mjs|js|cjs)$/.test(script) || /^#!.*\bnode\b/.test(readFileSync(script, "utf8").slice(0, 200));
  const args = process.argv.slice(2);
  const child = isNode ? spawn(process.execPath, [script, ...args], { stdio: "inherit" }) : spawn(found, args, { stdio: "inherit", shell: process.platform === "win32" });
  child.on("error", missing);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code, signal) => process.exit(code ?? 128 + (constants.signals[signal] ?? 0)));
}
