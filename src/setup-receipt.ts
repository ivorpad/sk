import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { parse } from "jsonc-parser";
import { physicalPath } from "./paths.ts";
import { readState, writeState } from "./state.ts";
import type { JsonPath, StoredReceipt } from "./setup-types.ts";

// A receipt as JSON: on disk its snapshots are backup references, in memory the text itself.
type Entry = {
  [key: string]: unknown; file: string; after?: unknown; block?: unknown; blockFromAfter?: boolean;
  patches?: { path: JsonPath; value?: unknown }[]; patchValuesFromAfter?: boolean;
};
type ReceiptData = {
  [key: string]: unknown; manifest: string; files?: Entry[]; syncLock?: Entry; codex?: Entry;
  codexes?: Entry[] | Record<string, Entry>; receiptVersion?: number; backupOwner?: string; snapshotBackups?: Reference[];
};
type Reference = { backup: string; sha256: string; encoding?: unknown };
type Transform = (anchor: string, value: unknown) => unknown;

const fingerprint = (text: string) => createHash("sha256").update(text).digest("hex");
const has = (value: object, key: string) => Object.hasOwn(value, key);

function atomic(file: string, text: string) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const target = existsSync(file) ? realpathSync(file) : file;
  const temporary = target + ".sk-" + randomUUID();
  try {
    writeFileSync(temporary, text, { flag: "wx", mode: 0o600 });
    chmodSync(temporary, 0o600);
    renameSync(temporary, target);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function backup(anchor: string, value: unknown, owner: string) {
  if (value === null) return null;
  const encoding = typeof value === "string" ? "text" : "json";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const sha256 = fingerprint(text);
  const file = physicalPath(anchor) + ".sk-setup-" + owner + "-" + sha256 + ".bak";
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const prefix = basename(physicalPath(anchor)) + ".sk-setup-" + owner + "-";
  for (const name of readdirSync(dirname(file)).filter((name) => name.startsWith(prefix))) {
    const processId = /\.bak\.sk-(\d+)-/.exec(name)?.[1];
    if (!processId) continue;
    try { process.kill(Number(processId), 0); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") rmSync(join(dirname(file), name), { force: true });
    }
  }
  if (existsSync(file)) {
    checkedText({ backup: file, sha256 });
    chmodSync(file, 0o600);
  } else {
    const temporary = file + ".sk-" + process.pid + "-" + randomUUID();
    try {
      writeFileSync(temporary, text, { flag: "wx", mode: 0o600 });
      chmodSync(temporary, 0o600);
      linkSync(temporary, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      checkedText({ backup: file, sha256 });
    } finally {
      rmSync(temporary, { force: true });
    }
    chmodSync(file, 0o600);
  }
  return { backup: file, sha256, encoding };
}

const isReference = (value: unknown): value is Reference => !!value && typeof value === "object" &&
  "backup" in value && typeof value.backup === "string" && "sha256" in value && typeof value.sha256 === "string";

function assertReference(reference: unknown): asserts reference is Reference {
  if (!isReference(reference))
    throw Error("Invalid setup backup reference");
}

function checkedText(reference: unknown) {
  assertReference(reference);
  let text: string;
  try {
    if (!lstatSync(reference.backup).isFile()) throw Error("not a file");
    text = readFileSync(reference.backup, "utf8");
  } catch {
    throw Error("Setup backup is missing or changed: " + reference.backup);
  }
  if (fingerprint(text) !== reference.sha256)
    throw Error("Setup backup is missing or changed: " + reference.backup);
  return text;
}

function restore(reference: unknown) {
  if (reference === null) return null;
  assertReference(reference);
  const text = checkedText(reference);
  if (reference.encoding === "text") return text;
  if (reference.encoding === "json") return JSON.parse(text);
  throw Error("Invalid setup backup encoding: " + reference.backup);
}

function snapshots(record: Entry, fields: string[], transform: Transform) {
  const next: Entry = { ...record };
  for (const field of fields) if (has(record, field)) next[field] = transform(record.file, record[field]);
  return next;
}

function fileSnapshot(record: Entry, transform: Transform, storing: boolean) {
  const next = snapshots(record, ["before", "after"], transform);
  if (record.patches) {
    if (storing) {
      next.patches = record.patches.map(({ path }) => ({ path }));
      next.patchValuesFromAfter = true;
    } else if (record.patchValuesFromAfter) {
      const after: unknown = parse(String(next.after ?? "{}"));
      next.patches = record.patches.map(({ path }) => ({
        path, value: path.reduce((value: unknown, key) => (value as Record<string | number, unknown> | null | undefined)?.[key], after),
      }));
      delete next.patchValuesFromAfter;
    } else next.patches = transform(record.file, record.patches) as Entry["patches"];
  }
  if (has(record, "block")) {
    if (storing && typeof record.after === "string" && record.after.endsWith(String(record.block))) {
      next.block = String(record.block).length;
      next.blockFromAfter = true;
    } else if (record.blockFromAfter) {
      next.block = String(next.after).substring(String(next.after).length - Number(record.block));
      delete next.blockFromAfter;
    } else next.block = transform(record.file, record.block);
  }
  return next;
}

function transformReceipt(receipt: ReceiptData, transform: Transform, storing = false) {
  const next: ReceiptData = { ...receipt };
  if (has(receipt, "originalManifest")) next.originalManifest = transform(receipt.manifest, receipt.originalManifest);
  next.files = (receipt.files ?? []).map((file) => fileSnapshot(file, transform, storing));
  if (receipt.syncLock) next.syncLock = snapshots(receipt.syncLock, ["before", "after"], transform);
  if (receipt.codex) next.codex = snapshots(receipt.codex, ["before", "installed"], transform);
  if (receipt.codexes) {
    const codex = (value: Entry) => snapshots(value, ["before", "installed"], transform);
    next.codexes = Array.isArray(receipt.codexes)
      ? receipt.codexes.map(codex)
      : Object.fromEntries(Object.entries(receipt.codexes).map(([key, value]) => [key, codex(value)]));
  }
  return next;
}

function references(value: unknown): Reference[] {
  if (!value || typeof value !== "object") return [];
  if (isReference(value) && value.encoding)
    return [value];
  return Object.values(value).flatMap(references);
}

// The receipt sk keeps: the setup section of state.json. A path names a file
// of its own instead, as older receipts and the tests use.
export const SETUP_RECEIPT = "state.json#setup";
function storedReceipt(file: string): ReceiptData | null {
  if (file === SETUP_RECEIPT) return (readState("setup") as ReceiptData | undefined) ?? null;
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}
function storeReceipt(file: string, value: ReceiptData | null) {
  if (file === SETUP_RECEIPT) return writeState("setup", value ?? undefined);
  if (value === null) return rmSync(file);
  atomic(file, JSON.stringify(value));
}

export function loadSetupReceipt(file: string): StoredReceipt | null {
  const receipt = storedReceipt(file);
  if (!receipt) return null;
  if (receipt.receiptVersion === undefined) return receipt as StoredReceipt;
  if (receipt.receiptVersion !== 2) throw Error("Unsupported setup receipt version in " + file);
  const restored = transformReceipt(receipt, (_anchor, value) => restore(value));
  delete restored.receiptVersion;
  delete restored.backupOwner;
  delete restored.snapshotBackups;
  return restored as StoredReceipt;
}

export function saveSetupReceipt(file: string, receipt: ReceiptData) {
  const previous = storedReceipt(file);
  const saved = previous?.backupOwner ?? "";
  const owner = /^[a-f\d-]{32,36}$/.test(saved)
    ? saved
    : fingerprint(physicalPath(file)).slice(0, 32);
  const backups = new Map(references(previous).map((reference) => [reference.backup, reference]));
  const stored = transformReceipt(receipt, (anchor, value) => {
    const reference = backup(anchor, value, owner);
    if (reference) backups.set(reference.backup, reference);
    return reference;
  }, true);
  stored.receiptVersion = 2;
  stored.backupOwner = owner;
  stored.snapshotBackups = [...backups.values()];
  storeReceipt(file, stored);
}

export function removeSetupReceipt(file: string) {
  const receipt = storedReceipt(file);
  if (!receipt) return;
  if (receipt.receiptVersion === 2) {
    const backups = new Map<string, Reference>((receipt.snapshotBackups ?? []).map((reference) => [reference.backup, reference]));
    const current = { ...receipt };
    delete current.snapshotBackups;
    for (const reference of references(current)) {
      checkedText(reference);
      backups.set(reference.backup, reference);
    }
    storeReceipt(file, null);
    for (const reference of backups.values()) {
      const suffix = ".sk-setup-" + receipt.backupOwner + "-" + reference.sha256 + ".bak";
      if (!reference.backup.endsWith(suffix)) continue;
      try {
        checkedText(reference);
        rmSync(reference.backup, { force: true });
      } catch {
        if (existsSync(reference.backup)) console.log("Kept changed setup backup at " + reference.backup);
      }
    }
  } else storeReceipt(file, null);
}
