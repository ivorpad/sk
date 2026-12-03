// state.json: what sk did on this machine, one section per writer. setup keeps
// its receipt there, sync the links it made, hook installs one entry per hooks
// file, and the launcher its last refresh. Several writers can run at once (a
// sync from each new session), so every change reads the file, changes its own
// section and swaps the file in under a short lock: no writer loses another's
// section.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stateDir } from "./paths.ts";

export type StateSection = "setup" | "sync" | "hooks" | "launch" | "bases" | "cliConfirmation";
type StateFile = Partial<Record<StateSection, unknown>>;

export const statePath = () => join(stateDir(), "state.json");

function load(file: string): StateFile {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error(`${file} is not a JSON object`);
  return parsed as StateFile;
}

// The file with its sections, swapped in whole; gone once it has none.
function save(file: string, state: StateFile) {
  if (Object.keys(state).length === 0) return rmSync(file, { force: true });
  const staged = `${file}.sk-${process.pid}`;
  writeFileSync(staged, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  renameSync(staged, file);
}

// A lock held longer than this belongs to a process that died holding it.
const STALE_MS = 10_000;
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function locked<T>(file: string, work: () => T): T {
  const lock = file + ".lock";
  mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      let age = 0;
      try {
        age = Date.now() - statSync(lock).mtimeMs;
      } catch {
        continue; // released between the two calls
      }
      if (age > STALE_MS) rmSync(lock, { force: true });
      else if (attempt > 200) throw Error(`${lock} is held by another sk; try again in a moment`);
      else pause(10);
    }
  }
  try {
    return work();
  } finally {
    rmSync(lock, { force: true });
  }
}

// One section as it is now, or undefined when sk has none.
export function readState(section: StateSection): unknown {
  return load(statePath())[section];
}

// Replace one section; undefined removes it, and the file goes with its last section.
export function writeState(section: StateSection, value: unknown) {
  const file = statePath();
  locked(file, () => {
    const state = load(file);
    if (value === undefined) delete state[section];
    else state[section] = value;
    save(file, state);
  });
}

// A section that holds a map (hooks: one entry per hooks file), changed one key at a time.
export function readStateEntry(section: StateSection, key: string): unknown {
  const map = readState(section);
  return map && typeof map === "object" ? (map as Record<string, unknown>)[key] : undefined;
}

export function writeStateEntry(section: StateSection, key: string, value: unknown) {
  const file = statePath();
  locked(file, () => {
    const state = load(file);
    const current = state[section];
    const map: Record<string, unknown> = current && typeof current === "object" && !Array.isArray(current) ? { ...(current as Record<string, unknown>) } : {};
    if (value === undefined) delete map[key];
    else map[key] = value;
    if (Object.keys(map).length) state[section] = map;
    else delete state[section];
    save(file, state);
  });
}

// sync's links. The user-level list lives in state.json; a project scope keeps
// its own sync.json in its folder, so the same calls take either.
export type SyncLink = { path: string; target: string };
export const USER_SYNC_STATE = "state.json#sync";
export function readLinks(file: string): { links: SyncLink[] } {
  const value = file === USER_SYNC_STATE ? readState("sync") : (() => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw e; } })();
  const links = value && typeof value === "object" && Array.isArray((value as { links?: unknown }).links) ? (value as { links: SyncLink[] }).links : [];
  return { links };
}
export function writeLinks(file: string, value: { links: SyncLink[] } | null) {
  if (file === USER_SYNC_STATE) return writeState("sync", value ?? undefined);
  if (value === null) return rmSync(file, { force: true });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
export const hasUserLinks = () => readState("sync") !== undefined;
