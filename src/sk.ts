#!/usr/bin/env node
if (Number.parseInt(process.versions.node, 10) < 24) {
  console.error(`sk: Node.js 24 or later is required (running ${process.version})`);
  process.exit(2);
}

if (process.send && process.argv[2] === "--sk-task-worker") {
  const { runWorker } = await import("./task-deadline.ts");
  process.once("message", async (invocation: Parameters<typeof runWorker>[0]) => {
    const controller = new AbortController();
    process.once("message", () => controller.abort(Error("task deadline exceeded")));
    try { await runWorker(invocation, controller.signal); }
    catch (error) {
      process.send!({ error: error instanceof Error ? error.message : String(error) });
      process.exitCode = 2;
    } finally { process.disconnect(); }
  });
} else await import("./cli.mjs");
