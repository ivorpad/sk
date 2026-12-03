import { spawnSync } from "node:child_process";

// The pid runs the process that wrote the mark at markedAt. A pid that runs a
// process started after the mark was reused once that session died.
export function alive(pid: number | undefined, markedAt: number) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") return false;
  }
  if (process.platform === "win32") return true;
  const etime = spawnSync("ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8" }).stdout?.trim() ?? "";
  const parts = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime);
  if (!parts) return true; // ps had no answer: keep the copy, as before
  const [days, hours, minutes, seconds] = parts.slice(1).map((n) => Number(n ?? 0));
  const started = Date.now() - (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
  return started <= markedAt + 2000; // ps rounds to whole seconds
}
