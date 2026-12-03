import { DatabaseSync } from "node:sqlite";

// A lock the OS drops when its holder exits, however it exits: SQLite's write
// lock on the file at `lock`. A crashed holder leaves the file but not the
// lock, so there is no stale age to guess and no lock file to take over.
// Waits up to waitMs for another holder, then returns what `busy` returns.
// Work that returns a promise holds the lock until the promise settles.
export function withFileLock<T>(lock: string, waitMs: number, busy: () => T, work: () => T): T {
  const db = new DatabaseSync(lock, { timeout: waitMs });
  let held = false;
  try {
    try {
      db.exec("BEGIN IMMEDIATE");
    } catch (error) {
      if ((error as { errcode?: number }).errcode === 5) return busy();
      throw error;
    }
    const result = work();
    if (result instanceof Promise) {
      held = true;
      return result.finally(() => db.close()) as T;
    }
    return result;
  } finally {
    if (!held) db.close();
  }
}
