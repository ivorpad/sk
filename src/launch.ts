// sk claude | codex | opencode | cursor | copilot [args...]: bring the skills up to date,
// then start the agent with the arguments passed through untouched.
//
// Starting must never wait on skills: the sync here is the unattended one (five
// seconds for the network, never a clone, silent), a problem is one line on
// stderr, and the agent starts either way. When the manifest and the lock file
// are what they were at the last start, and that was under ten minutes ago, the
// sync is skipped altogether.
// The program for each agent is its usual name; "launch" in the manifest names another.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { manifestPath } from "./paths.ts";
import { readState, writeState } from "./state.ts";
import { layerFiles } from "./manifest-layers.ts";
import { hasWorkflowMenuReceipt } from "./workflow-menus.ts";
import { lockPath, quietly } from "./sync.ts";
import { findAgentBinary } from "./profiles.ts";
import type { AgentName } from "./paths.ts";

export const AGENTS = { claude: "claude", codex: "codex", opencode: "opencode", cursor: "cursor-agent", copilot: "copilot", grok: "grok", pi: "pi" };
const FRESH = 600_000;
const isAgent = (agent: string): agent is AgentName => Object.hasOwn(AGENTS, agent);

const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");

function refresh() {
  const manifest = manifestPath();
  const configured = layerFiles(manifest).some(([, file]) => existsSync(file));
  if (!configured && !hasWorkflowMenuReceipt(manifest)) return;
  const key = () => {
    const hash = createHash("sha256");
    for (const [,file] of layerFiles(manifest)) hash.update(file).update("\0").update(read(file)).update("\0");
    return hash.update(read(lockPath(manifest))).digest("hex");
  };
  const saved = readState("launch");
  const last: { key?: unknown; at?: number } = saved && typeof saved === "object" ? saved : {};
  if (configured && last.key === key() && Date.now() - (last.at ?? NaN) < FRESH) return;
  const { problem } = quietly();
  if (problem) {
    process.stderr.write(`sk: skills not refreshed: ${problem.split("\n")[0]}\n`);
    return;
  }
  writeState("launch", { key: key(), at: Date.now() });
}

// Resolves when the agent has exited, with this process exiting the way it did.
export function launch(agent: string, args: string[]) {
  try {
    refresh();
  } catch (e) {
    process.stderr.write(`sk: skills not refreshed: ${(e as Error).message}\n`);
  }
  let program: string | undefined = isAgent(agent) ? AGENTS[agent] : undefined;
  try {
    program = (isAgent(agent) ? findAgentBinary(agent, false)?.path : undefined) ?? (JSON.parse(read(manifestPath()) || "{}") as { launch?: Record<string, string | undefined> }).launch?.[agent] ?? program;
  } catch {}
  return new Promise(() => {
    const child = spawn(program ?? agent, args, { stdio: "inherit", shell: process.platform === "win32" });
    // The terminal sends an interrupt to both; the agent decides what it means.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => child.kill(signal));
    child.on("error", (e: NodeJS.ErrnoException) => {
      process.stderr.write(`sk: could not start ${program} (${e.code}); is it installed? "launch": {"${agent}": "<program>"} in the manifest names another\n`);
      process.exit(127);
    });
    child.on("exit", (code, signal) => {
      if (signal) {
        process.removeAllListeners(signal);
        process.kill(process.pid, signal);
      } else process.exit(code ?? 0);
    });
  });
}
