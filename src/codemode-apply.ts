import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, basename, join, resolve, relative, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import { parse as parseJsonc, modify, applyEdits, type ParseError } from "jsonc-parser";
import { parse as parseToml, type TomlTable, type TomlValue } from "smol-toml";
import { configurationInventory, normalizedEntry, type Registration, type RegistrationKind } from "./mcp-inventory.ts";
import { stateDir, agentHomes } from "./paths.ts";
import type { ServerEntry } from "./mcp-client.ts";

export type Alias = { source: string; profile: string };
// One registration a receipt file removed; legacy receipts carry no scope.
export type ArchivedRegistration = { name: string; source: string; profile: string; kind: RegistrationKind; scope?: Registration["scope"]; path: string[]; aliases?: Alias[]; project?: string; fingerprint: string };
export type ReceiptFile = { file: string; backup: string; before: string; after: string; preserveEdits?: boolean; registrations: ArchivedRegistration[] };
export type Receipt = { version: 2; files: ReceiptFile[] };
export type ArchivedRow = ArchivedRegistration & { file: string; entry: ServerEntry };
export type AppliedRow = ArchivedRow & { priority: number };
type LegacyReceipt = { version?: number; files?: Omit<ReceiptFile, "registrations">[]; servers?: Record<string, unknown> };

const ledger = () => join(stateDir(), "codemode", "applied.json");
const read = (file: string) => readFileSync(file, "utf8");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const at = (value: unknown, path: string[]) => path.reduce<unknown>((parent, key) => (parent as Record<string, unknown> | null | undefined)?.[key], value);
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])])) : value;
const fingerprint = (value: unknown) => digest(JSON.stringify(canonical(value)));
const physical = (file: string) => existsSync(file) ? realpathSync(file) : resolve(file);

function atomic(file: string, text: string, mode = 0o600) {
  const target = existsSync(file) ? realpathSync(file) : file;
  const tmp = target + ".sk-" + randomUUID();
  try {
    writeFileSync(tmp, text, { mode, flag: "wx" });
    chmodSync(tmp, mode & 0o777);
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
function parse(text: string, kind: RegistrationKind, file: string): Record<string, unknown> {
  try {
    if (kind === "codex") return parseToml(text);
    const errors: ParseError[] = [];
    const value = parseJsonc(text, errors, { allowTrailingComma: true });
    if (errors.length || !value || typeof value !== "object") throw Error();
    return value;
  } catch {
    throw Error("invalid MCP configuration: " + file);
  }
}
function legacyKind(file: string): RegistrationKind {
  if (basename(file) === "config.toml") return "codex";
  if (basename(file).startsWith("opencode.") || process.env.OPENCODE_CONFIG && resolve(process.env.OPENCODE_CONFIG) === resolve(file)) return "opencode";
  if (basename(file) === ".claude.json") return "claude";
  if (basename(file) === "mcp.json" && dirname(file).endsWith(".cursor")) return "cursor";
  return "mcporter";
}
function legacySource(kind: RegistrationKind, file: string) {
  const home = dirname(file);
  const match = new RegExp("^\\." + kind + "[-_](.+)$").exec(basename(home));
  const active = (agentHomes() as Partial<Record<string, string>>)[kind];
  return match && active && resolve(active) !== resolve(home) ? kind + "@" + match[1] : kind;
}
function readReceipt(): Receipt {
  if (!existsSync(ledger())) return { version: 2, files: [] };
  let saved: LegacyReceipt;
  try { saved = JSON.parse(read(ledger())); }
  catch { throw Error("invalid MCP apply receipt: " + ledger()); }
  if (saved.version === 2) return saved as Receipt;
  const files = (saved.files ?? []).map(row => {
    const kind = legacyKind(row.file), source = legacySource(kind, row.file);
    const original = parse(read(row.backup), kind, row.file);
    const parent = kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers";
    const registrations = Object.entries((original[parent] ?? {}) as Record<string, unknown>).filter(([name]) => Object.hasOwn(saved.servers ?? {}, name))
      .map(([name, value]) => ({ name, source, profile: source, kind, path: [parent, name], fingerprint: fingerprint(value) }));
    return { ...row, registrations };
  });
  return { version: 2, files };
}
function backup(row: ReceiptFile) {
  let original: string;
  try { original = read(row.backup); }
  catch { throw Error("MCP backup is missing: " + row.backup); }
  if (digest(original) !== row.before) throw Error("MCP backup changed: " + row.backup);
  return original;
}
function archivedRows(): ArchivedRow[] {
  return readReceipt().files.flatMap(row => {
    const original = backup(row);
    return row.registrations.flatMap(registration => {
      const value = at(parse(original, registration.kind, row.file), registration.path);
      if (value === undefined || fingerprint(value) !== registration.fingerprint) throw Error("MCP backup registration changed: " + row.backup);
      return (registration.aliases ?? [{ source: registration.source, profile: registration.profile }]).map(alias =>
        ({ ...registration, ...alias, file: row.file, entry: normalizedEntry(value as Record<string, unknown>, row.file) }));
    });
  });
}
export function archivedSources({ aliases = true } = {}) {
  return [...new Set(archivedRows().flatMap(row => aliases ? [row.source, row.profile] : [row.source]).filter(Boolean))];
}
function activeProfileMatches(row: ArchivedRow, source: string) {
  if (row.scope === "project") return true;
  if (source.includes("@") || !["claude", "codex", "cursor", "opencode"].includes(source)) return true;
  const home = agentHomes()[source as "claude" | "codex" | "cursor" | "opencode"];
  const file = source === "claude" ? join(physical(home) === physical(join(homedir(), ".claude")) ? homedir() : home, ".claude.json")
    : source === "codex" ? join(home, "config.toml")
    : source === "cursor" ? join(home, "mcp.json") : process.env.OPENCODE_CONFIG;
  if (file) return existsSync(file) && realpathSync(file) === realpathSync(row.file);
  return existsSync(home) && realpathSync(home) === realpathSync(dirname(row.file));
}
export function appliedRegistrations(source = "all") {
  const result = new Map<string, AppliedRow>(), choices = new Map<string, AppliedRow>();
  for (const row of archivedRows()) {
    const projectPath = row.project && relative(physical(row.project), physical(process.cwd()));
    if (projectPath && (projectPath === ".." || projectPath.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) || isAbsolute(projectPath))) continue;
    if (source !== "all" && (source !== row.source && source !== row.profile && source !== row.kind || !activeProfileMatches(row, source))) continue;
    const key = row.source + ":" + row.name;
    const previous = choices.get(key);
    const priority = row.scope === "local" || row.scope === "project" ? 2 : 1;
    if (!previous || priority >= previous.priority) choices.set(key, { ...row, priority });
  }
  for (const row of choices.values()) {
    const conflicting = [...choices.values()].some(other => other.name === row.name && !isDeepStrictEqual(other.entry, row.entry));
    result.set(source === "all" && conflicting ? row.source + ":" + row.name : row.name, row);
  }
  return result;
}
export function appliedServers(source = "all") {
  return new Map([...appliedRegistrations(source)].map(([name, row]) => [name, row.entry]));
}
function tomlSections(text: string) {
  const headers = [...text.matchAll(/^[ \t]*\[\[?[^\r\n]+?\]\]?[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
  return headers.map((header, index) => {
    let path: string[];
    try {
      let value: TomlValue = parseToml(header[0] + "\n__sk_probe__ = 1\n");
      path = [];
      while (value && typeof value === "object" && !Object.hasOwn(value, "__sk_probe__")) {
        const keys: string[] = Object.keys(value);
        if (keys.length !== 1 || Array.isArray(value)) throw Error();
        path.push(keys[0]);
        value = (value as TomlTable)[keys[0]];
      }
    } catch { path = []; }
    return { path, start: header.index, end: headers[index + 1]?.index ?? text.length };
  });
}
function remove(text: string, registrations: Pick<ArchivedRegistration, "name" | "kind" | "path">[], file: string) {
  const kind = registrations[0].kind;
  const before = parse(text, kind, file);
  if (kind === "codex") {
    const names = new Set(registrations.map(row => row.name));
    const sections = tomlSections(text).filter(section => section.path[0] === "mcp_servers" && names.has(section.path[1]));
    for (const name of names) if (!sections.some(section => section.path[1] === name))
      throw Error("cannot safely isolate " + name + " in " + file);
    let after = text;
    for (const section of sections.reverse()) after = after.slice(0, section.start) + after.slice(section.end);
    const expected = structuredClone(before);
    for (const name of names) delete (expected.mcp_servers as Record<string, unknown>)[name];
    if (expected.mcp_servers && !Object.keys(expected.mcp_servers).length) delete expected.mcp_servers;
    const actual = parse(after, kind, file);
    if (actual.mcp_servers && !Object.keys(actual.mcp_servers).length) delete actual.mcp_servers;
    if (!isDeepStrictEqual(canonical(actual), canonical(expected))) throw Error("cannot safely isolate MCP tables in " + file);
    return after;
  }
  let after = text;
  for (const row of registrations) after = applyEdits(after, modify(after, row.path, undefined, {}));
  const value = parse(after, kind, file);
  for (const row of registrations) if (at(value, row.path) !== undefined)
    throw Error("cannot safely isolate " + row.name + " in " + file);
  return after;
}
function restore(row: ReceiptFile, now: string, partial = false) {
  const original = backup(row);
  if (!partial && !row.preserveEdits && [row.after, row.before].includes(digest(now))) return original;
  const kind = row.registrations[0]?.kind ?? legacyKind(row.file);
  const before = parse(original, kind, row.file);
  let after = now;
  for (const registration of row.registrations) {
    const value = at(before, registration.path), present = at(parse(after, kind, row.file), registration.path);
    if (present !== undefined) {
      if (!isDeepStrictEqual(value, present)) throw Error("MCP registration changed since apply: " + row.file + " (" + registration.name + ")");
      continue;
    }
    if (kind === "codex") {
      const blocks = tomlSections(original).filter(section => section.path[0] === "mcp_servers" && section.path[1] === registration.name)
        .map(section => original.slice(section.start, section.end)).join("");
      if (!blocks) throw Error("cannot restore MCP table in " + row.file);
      after += (after.endsWith("\n") ? "" : "\n") + blocks;
    } else after = applyEdits(after, modify(after, registration.path, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  }
  parse(after, kind, row.file);
  return after;
}
function lockDirectory(dir: string) {
  try { mkdirSync(dir, { mode: 0o700 }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const owner = join(dir, "owner.json");
    if (!existsSync(owner)) throw Error("Another MCP edit holds " + dir);
    const { pid }: { pid: number } = JSON.parse(read(owner));
    try { process.kill(pid, 0); throw Error("Another MCP edit holds " + dir); }
    catch (failure) { if ((failure as NodeJS.ErrnoException).code !== "ESRCH") throw failure; }
    rmSync(dir, { recursive: true });
    mkdirSync(dir, { mode: 0o700 });
  }
  writeFileSync(join(dir, "owner.json"), JSON.stringify({ pid: process.pid }), { mode: 0o600 });
}
function applyOptions(args: string[]) {
  const flags = [...args], profileIndex = flags.indexOf("--profile");
  let profile: string | undefined;
  if (profileIndex !== -1) {
    profile = flags[profileIndex + 1];
    if (!profile || profile.startsWith("--")) throw Error("--profile requires a profile name");
    flags.splice(profileIndex, 2);
  }
  if (flags.some(flag => !["--dry-run", "--undo"].includes(flag)) || new Set(flags).size !== flags.length)
    throw Error("usage: sk codemode apply [--dry-run] [--undo] [--profile name]");
  return { dry: flags.includes("--dry-run"), undo: flags.includes("--undo"), profile };
}
const matchesProfile = (row: { source: string; profile?: string; aliases?: Alias[] }, selected: string | undefined): boolean | undefined => !selected || [row.source, row.profile, row.profile?.split("@")[1] ?? row.source.split("@")[1] ?? "default"].includes(selected)
  || row.aliases?.some(alias => matchesProfile(alias, selected));
export async function applyMode(args: string[], policies: Map<string, { mode?: string }>) {
  const { dry, undo, profile } = applyOptions(args);
  const dir = dirname(ledger()), lock = join(dir, "edit.lock");
  if (!dry) { mkdirSync(dir, { recursive: true, mode: 0o700 }); lockDirectory(lock); }
  try {
    const saved = readReceipt();
    if (undo) {
      const selected = saved.files.filter(row => row.registrations.some(registration => matchesProfile(registration, profile)) || !profile);
      const originals = new Map<string, string>();
      const edited = new Map<ReceiptFile, boolean>();
      for (const row of [...selected].reverse()) {
        const now = originals.get(row.file) ?? read(row.file);
        edited.set(row, row.preserveEdits || digest(now) !== row.after);
        const registrations = row.registrations.filter(registration => matchesProfile(registration, profile));
        originals.set(row.file, restore({ ...row, registrations }, now, registrations.length !== row.registrations.length));
      }
      for (const [file, text] of originals) {
        console.log((dry ? "would restore " : "restored ") + file);
        if (!dry) atomic(file, text, statSync(file).mode);
      }
      if (!dry) {
        saved.files = saved.files.flatMap(row => {
          if (!selected.includes(row)) return [row];
          const registrations = row.registrations.filter(registration => !matchesProfile(registration, profile));
          const restored = originals.get(row.file);
          if (restored === undefined) throw Error("no restored text for " + row.file);
          return registrations.length ? [{ ...row, registrations, preserveEdits: edited.get(row), after: digest(restored) }] : [];
        });
        if (saved.files.length) atomic(ledger(), JSON.stringify(saved));
        else rmSync(ledger(), { force: true });
      }
      return 0;
    }
    if (!dry) for (const row of saved.files) {
      const original = backup(row), now = read(row.file);
      if (digest(now) === row.before) atomic(row.file, remove(original, row.registrations, row.file), statSync(row.file).mode);
    }
    const inventory = configurationInventory({ project: false, versions: false });
    const selected = inventory.registrations.filter(row => !row.managed && row.scope !== "plugin" && matchesProfile(row, profile)
      && (policies.get(row.source + ":" + row.name) ?? policies.get(row.name))?.mode === "code");
    const groups = new Map<string, (Registration & { aliases: Alias[] })[]>();
    for (const registration of selected) {
      const physical = realpathSync(registration.file);
      if (inventory.registrations.some(row => row.managed && realpathSync(row.file) === physical)) continue;
      if (!groups.has(physical)) groups.set(physical, []);
      const rows = groups.get(physical);
      if (!rows) continue;
      const same = rows.find(row => JSON.stringify(row.path) === JSON.stringify(registration.path));
      if (same) same.aliases.push({ source: registration.source, profile: registration.profile });
      else {
        const aliases = inventory.registrations.filter(row => realpathSync(row.file) === physical && JSON.stringify(row.path) === JSON.stringify(registration.path))
          .map(row => ({ source: row.source, profile: row.profile }));
        rows.push({ ...registration, aliases });
      }
    }
    const edits: { file: string; before: string; after: string; registrations: ArchivedRegistration[] }[] = [];
    for (const [file, registrations] of groups) {
      const before = read(file), after = remove(before, registrations, file);
      const raw = parse(before, registrations[0].kind, file);
      const records = registrations.map(({ name, source, profile: owner, kind, scope, path, aliases, project }) =>
        ({ name, source, profile: owner, kind, scope, path, aliases, ...(project && { project }), fingerprint: fingerprint(at(raw, path)) }));
      edits.push({ file, before, after, registrations: records });
    }
    for (const edit of edits) for (const registration of edit.registrations)
      console.log((dry ? "would remove " : "remove ") + edit.file + " " + registration.name);
    if (dry) return 0;
    atomic(ledger(), JSON.stringify(saved));
    for (const edit of edits) {
      if (read(edit.file) !== edit.before) throw Error("config changed during apply: " + edit.file);
      const backupFile = edit.file + ".sk-" + randomUUID() + ".bak";
      writeFileSync(backupFile, edit.before, { flag: "wx", mode: 0o600 });
      chmodSync(backupFile, 0o600);
      saved.files.push({ file: edit.file, backup: backupFile, before: digest(edit.before), after: digest(edit.after), registrations: edit.registrations });
      atomic(ledger(), JSON.stringify(saved));
      atomic(edit.file, edit.after, statSync(edit.file).mode);
    }
    return 0;
  } finally { if (!dry) rmSync(lock, { recursive: true, force: true }); }
}
