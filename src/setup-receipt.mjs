import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { parse } from "jsonc-parser";

const fingerprint = (text) => createHash("sha256").update(text).digest("hex");
const has = (value, key) => Object.hasOwn(value, key);

function physicalPath(file) {
  let parent = resolve(file);
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
  return join(realpathSync(parent), relative(parent, resolve(file)));
}

function atomic(file, text) {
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

function backup(anchor, value, owner) {
  if (value === null) return null;
  const encoding = typeof value === "string" ? "text" : "json";
  const text = encoding === "text" ? value : JSON.stringify(value);
  const sha256 = fingerprint(text);
  const file = physicalPath(anchor) + ".sk-setup-" + owner + "-" + sha256 + ".bak";
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const prefix = basename(physicalPath(anchor)) + ".sk-setup-" + owner + "-";
  for (const name of readdirSync(dirname(file)).filter((name) => name.startsWith(prefix))) {
    const processId = /\.bak\.sk-(\d+)-/.exec(name)?.[1];
    if (!processId) continue;
    try { process.kill(Number(processId), 0); }
    catch (error) {
      if (error.code === "ESRCH") rmSync(join(dirname(file), name), { force: true });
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
      if (error.code !== "EEXIST") throw error;
      checkedText({ backup: file, sha256 });
    } finally {
      rmSync(temporary, { force: true });
    }
    chmodSync(file, 0o600);
  }
  return { backup: file, sha256, encoding };
}

function checkedText(reference) {
  if (!reference || typeof reference.backup !== "string" || typeof reference.sha256 !== "string")
    throw Error("Invalid setup backup reference");
  let text;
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

function restore(reference) {
  if (reference === null) return null;
  const text = checkedText(reference);
  if (reference.encoding === "text") return text;
  if (reference.encoding === "json") return JSON.parse(text);
  throw Error("Invalid setup backup encoding: " + reference.backup);
}

function snapshots(record, fields, transform) {
  const next = { ...record };
  for (const field of fields) if (has(record, field)) next[field] = transform(record.file, record[field]);
  return next;
}

function fileSnapshot(record, transform, storing) {
  const next = snapshots(record, ["before", "after"], transform);
  if (record.patches) {
    if (storing) {
      next.patches = record.patches.map(({ path }) => ({ path }));
      next.patchValuesFromAfter = true;
    } else if (record.patchValuesFromAfter) {
      const after = parse(next.after ?? "{}");
      next.patches = record.patches.map(({ path }) => ({
        path, value: path.reduce((value, key) => value?.[key], after),
      }));
      delete next.patchValuesFromAfter;
    } else next.patches = transform(record.file, record.patches);
  }
  if (has(record, "block")) {
    if (storing && typeof record.after === "string" && record.after.endsWith(record.block)) {
      next.block = record.block.length;
      next.blockFromAfter = true;
    } else if (record.blockFromAfter) {
      next.block = next.after.substring(next.after.length - record.block);
      delete next.blockFromAfter;
    } else next.block = transform(record.file, record.block);
  }
  return next;
}

function transformReceipt(receipt, transform, storing = false) {
  const next = { ...receipt };
  if (has(receipt, "originalManifest")) next.originalManifest = transform(receipt.manifest, receipt.originalManifest);
  next.files = (receipt.files ?? []).map((file) => fileSnapshot(file, transform, storing));
  if (receipt.syncLock) next.syncLock = snapshots(receipt.syncLock, ["before", "after"], transform);
  if (receipt.codex) next.codex = snapshots(receipt.codex, ["before", "installed"], transform);
  if (receipt.codexes) {
    const codex = (value) => snapshots(value, ["before", "installed"], transform);
    next.codexes = Array.isArray(receipt.codexes)
      ? receipt.codexes.map(codex)
      : Object.fromEntries(Object.entries(receipt.codexes).map(([key, value]) => [key, codex(value)]));
  }
  return next;
}

function references(value) {
  if (!value || typeof value !== "object") return [];
  if (typeof value.backup === "string" && typeof value.sha256 === "string" && value.encoding)
    return [value];
  return Object.values(value).flatMap(references);
}

export function loadSetupReceipt(file) {
  if (!existsSync(file)) return null;
  const receipt = JSON.parse(readFileSync(file, "utf8"));
  if (receipt.receiptVersion === undefined) return receipt;
  if (receipt.receiptVersion !== 2) throw Error("Unsupported setup receipt version in " + file);
  const restored = transformReceipt(receipt, (_anchor, value) => restore(value));
  delete restored.receiptVersion;
  delete restored.backupOwner;
  delete restored.snapshotBackups;
  return restored;
}

export function saveSetupReceipt(file, receipt) {
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const owner = /^[a-f\d-]{32,36}$/.test(previous?.backupOwner ?? "")
    ? previous.backupOwner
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
  atomic(file, JSON.stringify(stored));
}

export function removeSetupReceipt(file) {
  if (!existsSync(file)) return;
  const receipt = JSON.parse(readFileSync(file, "utf8"));
  if (receipt.receiptVersion === 2) {
    const backups = new Map((receipt.snapshotBackups ?? []).map((reference) => [reference.backup, reference]));
    const current = { ...receipt };
    delete current.snapshotBackups;
    for (const reference of references(current)) {
      checkedText(reference);
      backups.set(reference.backup, reference);
    }
    rmSync(file);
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
  } else rmSync(file);
}
