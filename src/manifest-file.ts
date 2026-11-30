import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Older Code Mode clients take this same lock beside the real file.
export function withManifestLock<T>(file: string, work: (target: string) => T): T {
  mkdirSync(dirname(file), { recursive: true });
  const target = existsSync(file) ? realpathSync(file) : file;
  const lock = target + ".codemode-lock";
  const deadline = Date.now() + 5_000;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      mkdirSync(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw Error("Manifest is busy. Retry the command for " + file);
      Atomics.wait(wait, 0, 0, 20);
    }
  }
  try {
    return work(target);
  } finally {
    rmdirSync(lock);
  }
}

// Stage the replacement first. A failed install or picker cleanup leaves the manifest in place.
export function writeManifest(target: string, value: object, options: { beforeRename?: () => void; createMode?: number } = {}) {
  const tmp = target + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx", mode: statSync(target, { throwIfNoEntry: false })?.mode ?? options.createMode ?? 0o600,
    });
    options.beforeRename?.();
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
