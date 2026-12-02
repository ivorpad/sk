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
  const gateways = new Map<string, Gateway>();
  try {
    const { checkRequirements } = await import("./task-requirements.ts");
    const checking = (requirement: string | null) => process.send?.({ requirement });
    await checkRequirements(flow, policies, gateways, dir, budget, checking);
    checking(null);
    if (checkOnly) return;
    await runComposition(name, flow, input, confirmed, policies, gateways, dir, words, choice, true, undefined, budget);
  } finally {
    await Promise.allSettled([...gateways.values()].map(g => g.connection.close()));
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
