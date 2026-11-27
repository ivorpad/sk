#!/usr/bin/env node
if (Number.parseInt(process.versions.node, 10) < 24) {
  console.error(`sk: Node.js 24 or later is required (running ${process.version})`);
  process.exit(2);
}

await import("./cli.mjs");
