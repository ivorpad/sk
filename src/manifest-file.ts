import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { withFileLock } from "./file-lock.ts";
import { stateDir } from "./paths.ts";

// One writer per manifest, keyed by its real path. The lock lives in sk's
// state folder, not beside the manifest, so a project's .sk.json gets no
// neighbour. The OS drops the lock of a writer that died.
export function withManifestLock<T>(file: string, work: (target: string) => T): T {
  mkdirSync(dirname(file), { recursive: true });
  const target = existsSync(file) ? realpathSync(file) : file;
  const locks = join(stateDir(), "manifest-locks");
  mkdirSync(locks, { recursive: true, mode: 0o700 });
  const lock = join(locks, createHash("sha256").update(target).digest("hex").slice(0, 32) + ".db");
  return withFileLock(lock, 5_000, () => { throw Error("Manifest is busy. Retry the command for " + file); }, () => work(target));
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
