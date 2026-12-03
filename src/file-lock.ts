import { DatabaseSync } from "node:sqlite";

// A lock the OS drops when its holder exits, however it exits: SQLite's write
// lock on the file at `lock`. A crashed holder leaves the file but not the
// lock, so there is no stale age to guess and no lock file to take over.
// Waits up to waitMs for another holder, then throws `busy`.
export function withFileLock<T>(lock: string, waitMs: number, busy: string, work: () => T): T {
  const db = new DatabaseSync(lock, { timeout: waitMs });
  try {
    try {
      db.exec("BEGIN IMMEDIATE");
    } catch (error) {
      if ((error as { errcode?: number }).errcode === 5) throw Error(busy);
      throw error;
    }
    return work();
  } finally {
    db.close();
  }
}
