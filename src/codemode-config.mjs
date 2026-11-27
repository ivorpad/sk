import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { layerFiles } from "./manifest-layers.ts";
import { agentHomes, stateDir } from "./paths.ts";

import { parse as parseJsonc } from "jsonc-parser";
import { parse as parseToml } from "smol-toml";

export function hasPorter() {
  return (process.env.PATH ?? "").split(delimiter).some(dir => {
    try { accessSync(join(dir, process.platform === "win32" ? "mcporter.cmd" : "mcporter"), constants.X_OK); return true; }
    catch { return false; }
  });
}

export function porter(args) {
  const run = spawnSync("mcporter", args, { encoding: "utf8", timeout: 45_000, maxBuffer: 32 * 1024 * 1024 });
  if (run.error?.code === "ENOENT") throw Error("mcporter is unavailable on PATH");
  if (run.error || run.status !== 0) throw Error("mcporter could not read the server configuration or schema");
  if (args.includes("import") && run.stdout.trim() === "No entries found.") return { entries: [] };
  return JSON.parse(run.stdout);
}
const read = (file) => readFileSync(file, "utf8");
const digest = (text) => createHash("sha256").update(text).digest("hex");
const ledger = () => join(stateDir(), "codemode", "applied.json");
const receipt = () => (existsSync(ledger()) ? JSON.parse(read(ledger())) : { files: [], servers: {} });

function atomic(file, text, mode = 0o600) {
  const target = existsSync(file) ? realpathSync(file) : file;
  const tmp = target + ".sk-" + randomUUID();
  try {
    writeFileSync(tmp, text, { mode, flag: "wx" });
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
function profiles() {
  const h = agentHomes();
  const claude = process.env.CLAUDE_CONFIG_DIR ? join(h.claude, ".claude.json") : join(homedir(), ".claude.json");
  return [
    ["claude", claude],
    ["codex", join(h.codex, "config.toml")],
    ["cursor", join(h.cursor, "mcp.json")],
    ["opencode", join(h.opencode, "opencode.json")],
    ["opencode", join(h.opencode, "opencode.jsonc")],
    ...(process.env.OPENCODE_CONFIG ? [["opencode", resolve(process.env.OPENCODE_CONFIG)]] : []),
  ].filter(([, file], i, all) => existsSync(file) && all.findIndex((row) => row[1] === file) === i);
}
function nativeEntries(kind, file) {
  const errors = [];
  const value = kind === "codex" ? parseToml(read(file)) : parseJsonc(read(file), errors, { allowTrailingComma: true });
  if (errors.length) throw Error(`invalid MCP configuration: ${file}`);
  const table = value?.[kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers"];
  const entries = [];
  for (const [name, raw] of Object.entries(table ?? {})) {
    if (!raw || typeof raw !== "object" || raw.enabled === false || raw.disabled === true) continue;
    const entry = { ...raw };
    if (Array.isArray(entry.command)) [entry.command, ...entry.args] = entry.command;
    if (entry.environment) entry.env = entry.environment;
    if (entry.cwd) entry.cwd = resolve(dirname(file), entry.cwd);
    entries.push({ name, entry });
  }
  return entries;
}

export function discover(source = "all", withPorter = hasPorter()) {
  const servers = new Map(source === "all" ? Object.entries(receipt().servers) : []);
  const imports = [];
  if (source !== "mcporter") for (const [kind, file] of profiles()) {
    const entries = withPorter ? porter(["config", "import", kind, "--path", file, "--json"]).entries : nativeEntries(kind, file);
    for (const { name, entry } of entries) if (!servers.has(name)) servers.set(name, entry);
    imports.push({ kind, file, entries });
  }
  if (source === "harness") return { servers, imports };
  const legacy = join(homedir(), ".mcporter");
  const dirs = process.env.XDG_CONFIG_HOME ? [join(process.env.XDG_CONFIG_HOME, "mcporter"), legacy] : [legacy];
  const homeFile = dirs.flatMap((dir) => ["mcporter.json", "mcporter.jsonc"].map((f) => join(dir, f))).find(existsSync);
  const project = layerFiles().find(([scope]) => scope === "repository");
  const files = process.env.MCPORTER_CONFIG ? [resolve(process.env.MCPORTER_CONFIG)] :
    [...new Set([homeFile, project && join(dirname(project[1]), "config/mcporter.json"), resolve("config/mcporter.json")])];
  for (const file of files.filter((f) => f && existsSync(f))) {
    if (withPorter) {
      const entries = porter(["--config", file, "config", "list", "--source", "local", "--json"]).servers;
      for (const { name, source, transport, ...entry } of entries) servers.set(name, entry);
    } else {
      for (const { name, entry } of nativeEntries("mcporter", file)) servers.set(name, entry);
    }
  }
  return { servers, imports };
}

// Remove complete native tables, including their child tables. Leave any
// other spelling alone if its removal cannot be verified through the importer.
function removeToml(text, names) {
  if (text.includes('"""') || text.includes("'''")) throw Error("manual edit needed for a multiline TOML string");
  const headers = [...text.matchAll(/^[ \t]*\[\[?[^\r\n]+?\]\]?[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
  const found = new Set();
  let after = text.slice(0, headers[0]?.index ?? text.length);
  for (const [i, h] of headers.entries()) {
    const m = /^\s*\[\s*(?:"mcp_servers"|'mcp_servers'|mcp_servers)\s*\.\s*(?:"([^"\\]+)"|'([^']+)'|([A-Za-z0-9_-]+))\s*(?:\.|\])/.exec(
      h[0],
    );
    const name = m && (m[1] ?? m[2] ?? m[3]);
    if (names.has(name)) found.add(name);
    else after += text.slice(h.index, headers[i + 1]?.index ?? text.length);
  }
  return { after, found };
}
async function removeJson(text, parent, names) {
  const { parseTree, findNodeAtLocation, modify, applyEdits } = await import("jsonc-parser");
  const errors = [],
    root = parseTree(text, errors, { allowTrailingComma: true });
  if (errors.length || !root) throw Error("invalid JSON config");
  const found = new Set();
  for (const name of names) {
    const path = [parent, name];
    if (findNodeAtLocation(root, path)) {
      text = applyEdits(text, modify(text, path, undefined, {}));
      found.add(name);
    }
  }
  return { after: text, found };
}
async function changes(imports, policies) {
  const edits = [];
  for (const { kind, file, entries } of imports) {
    const names = new Set(entries.map((e) => e.name).filter((name) => policies.get(name)?.mode === "code"));
    if (!names.size) continue;
    const before = read(file);
    const { after, found } =
      kind === "codex" ? removeToml(before, names) : await removeJson(before, kind === "opencode" ? "mcp" : "mcpServers", names);
    for (const name of names) if (!found.has(name)) throw Error(`cannot safely isolate ${name} in ${file}`);
    edits.push({ file, names: [...names], before, after });
  }
  return edits;
}
export async function applyMode(args, policies) {
  if (args.length > 1 || args.some((s) => !["--dry-run", "--undo"].includes(s)))
    throw Error("usage: sk codemode apply [--dry-run | --undo]");
  const dry = args.includes("--dry-run"),
    undo = args.includes("--undo");
  const dir = dirname(ledger()),
    lock = join(dir, "edit.lock");
  if (!dry) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    mkdirSync(lock, { mode: 0o700 });
  }
  try {
    const saved = receipt();
    if (undo) {
      const current = new Map();
      for (const r of [...saved.files].reverse()) {
        const old = read(r.backup),
          now = current.get(r.file) ?? read(r.file);
        if (digest(old) !== r.before || ![r.after, r.before].includes(digest(now)))
          throw Error(`config or backup changed since apply: ${r.file}`);
        current.set(r.file, old);
      }
      for (const [file, original] of current) {
        atomic(file, original, statSync(file).mode);
        console.log(`restored ${file}`);
      }
      rmSync(ledger(), { force: true });
      return 0;
    }
    const { servers, imports } = discover(),
      edits = await changes(imports, policies);
    for (const { file, names } of edits) for (const name of names) console.log(`${dry ? "would remove" : "remove"} ${file} ${name}`);
    if (dry) return 0;
    for (const { file, names, before, after } of edits) {
      if (read(file) !== before) throw Error(`config changed during apply: ${file}`);
      const backup = file + ".sk-" + new Date().toISOString().replace(/:/g, "-") + "-" + randomUUID() + ".bak";
      writeFileSync(backup, before, { flag: "wx", mode: 0o600 });
      saved.servers = Object.fromEntries([...Object.entries(saved.servers), ...names.map((name) => [name, servers.get(name)])]);
      saved.files.push({ file, backup, before: digest(before), after: digest(after) });
      atomic(ledger(), JSON.stringify(saved));
      atomic(file, after, statSync(file).mode);
    }
    return 0;
  } finally {
    if (!dry) rmSync(lock, { recursive: true });
  }
}
