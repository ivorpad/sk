import { fork, spawnSync } from "node:child_process";
import { cliPath } from "./distribution.ts";
import type { Composition } from "./composition.ts";
import type { CodePolicy } from "./manifest-layers.ts";
import { runComposition } from "./task-runner.ts";
import type { Gateway } from "./task-gateway.ts";

type Invocation = {
  name: string;
  flow: Composition;
  input: unknown;
  confirmed: Set<string>;
  policies: Map<string, CodePolicy>;
  dir: string;
  words: string[];
  choice?: string;
  checkOnly?: boolean;
};

export type RunBudget = { signal: AbortSignal; remaining(): number };
const now = () => performance.timeOrigin + performance.now();

export async function runWorker({ name, flow, input, confirmed, policies, dir, words, choice, checkOnly, expires }: Invocation & { expires: number }, signal: AbortSignal) {
  const budget: RunBudget = { signal, remaining() {
    signal.throwIfAborted();
    const ms = Math.ceil(expires - now());
    if (ms <= 0) throw Error("task deadline exceeded");
    return Math.min(ms, 2 ** 31 - 1);
  } };
  if (!checkOnly) (await import("./mcp-cache.ts")).toolListCache.enabled = true;
  const graph = new Map<string, { flow: Composition; gateways: Map<string, Gateway> }>();
  const { libraryTask } = await import("./portable-skill.ts");
  function visit(id: string, task: Composition, ancestors: Set<string>) {
    budget.remaining();
    if (ancestors.has(id)) throw Error("skill cycle: " + [...ancestors, id].join(" -> "));
    if (graph.has(id)) return;
    graph.set(id, { flow: task, gateways: new Map() });
    ancestors.add(id);
    for (const step of task.steps) {
      if (!("skill" in step)) continue;
      const child = graph.get(step.skill)?.flow ?? libraryTask(step.skill, false)?.flow;
      if (!child) throw Error("unknown child skill " + step.skill);
      visit(step.skill, child, ancestors);
    }
    ancestors.delete(id);
  }
  visit(name, flow, new Set());
  try {
    const { checkRequirements } = await import("./task-requirements.ts");
    const checking = (requirement: string | null) => process.send?.({ requirement });
    for (const node of graph.values()) await checkRequirements(node.flow, policies, node.gateways, dir, budget, checking);
    checking(null);
    if (checkOnly) return;
    const run = async (id: string, value: unknown, root = false): Promise<unknown> => {
      const node = graph.get(id)!;
      return runComposition(id, node.flow, value, confirmed, policies, node.gateways, dir,
        root ? words : undefined, root ? choice : undefined, root, undefined, budget, run);
    };
    await run(name, input, true);
  } finally {
    await Promise.allSettled([...graph.values()].flatMap(node => [...node.gateways.values()].map(g => g.connection.close())));
  }
}

// Keep the clock outside discovery, compilation, the isolate and synchronous transports.
export async function runWithDeadline(invocation: Invocation, timeoutMs: number) {
  const deadline = now() + timeoutMs;
  const posix = process.platform !== "win32";
  const child = fork(cliPath, ["--sk-task-worker"], {
    detached: posix, serialization: "advanced", stdio: ["inherit", "inherit", "inherit", "ipc"], execArgv: [],
  });
  const kill = () => {
    if (!child.pid) return;
    if (!posix) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      child.kill("SIGKILL");
    } else {
      try { process.kill(-child.pid, "SIGKILL"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
    }
  };
  let expired = false;
  let timer: NodeJS.Timeout;
  const checkDeadline = () => {
    const remaining = deadline - now();
    if (remaining > 0) {
      timer = setTimeout(checkDeadline, Math.min(Math.ceil(remaining), 2 ** 31 - 1));
      return;
    }
    expired = true;
    if (posix && child.connected) {
      child.send("abort", () => {});
      timer = setTimeout(kill, 50);
    } else kill();
  };
  checkDeadline();
  process.once("exit", kill);
  const interrupt = () => kill();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    await new Promise<void>((done, reject) => {
      let failure: string | undefined;
      let requirement: string | null = invocation.name;
      child.on("message", message => {
        if (typeof message !== "object" || !message) return;
        if ("error" in message) failure = String(message.error);
        if ("requirement" in message) requirement = typeof message.requirement === "string" ? message.requirement : null;
      });
      child.once("error", reject);
      child.once("exit", (status, reason) => {
        if (expired || now() >= deadline) reject(Error((requirement ? "SK_REQUIREMENT_UNVERIFIED " + requirement + ": " : "") + `task deadline exceeded (${timeoutMs} ms)`));
        else if (status !== 0) reject(Error(failure ?? `task worker exited with ${reason ?? status}`));
        else done();
      });
      child.send({ ...invocation, expires: deadline }, error => { if (error) reject(error); });
    });
  } finally {
    clearTimeout(timer!);
    process.off("exit", kill);
    process.off("SIGTERM", interrupt);
    process.off("SIGINT", interrupt);
    if (expired || (child.exitCode === null && child.signalCode === null)) kill();
  }
}
