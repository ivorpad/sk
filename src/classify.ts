// Only these three observations contribute to a script verdict: a shipped
// file's identity, when a referenced file was made, and command shape.
import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { shippedPaths } from "./stamp.ts";

/** A file a skill ships, as telemetry identifies it. */
export type ShippedFile = { path: string; digest: string; size: number; runnable: boolean; keys: string[] };
/** What one tool call touched: the paths it named, read, ran or wrote. */
export type ToolCall = { write?: boolean; shell?: boolean; paths: string[]; readPaths?: string[]; runPaths?: string[]; length?: number | null };
/** A tool's input as a hook event carries it. Only the fields read here are named. */
export type ToolInput = {
  file_path?: unknown;
  filePath?: unknown;
  path?: unknown;
  command?: unknown;
  cmd?: unknown;
  patchText?: unknown;
  patch?: unknown;
  input?: unknown;
  id?: unknown;
  skill?: unknown;
  workdir?: string;
  working_directory?: string;
  workingDirectory?: string;
  cwd?: string;
};
/** One observation behind a script verdict. */
export type Evidence = { class: "skill-file" | "copy" | "session-file" | "inline"; path?: string; runnable?: boolean; shell?: boolean; length?: number };

export const key = (word: string) => createHash("sha256").update(word).digest("hex");
export function canonical(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function fingerprint(path: string) {
  const fd = openSync(path, "r");
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(65536);
  let shebang = false,
    first = true;
  try {
    for (let n; (n = readSync(fd, buffer, 0, buffer.length, null)) > 0;) {
      if (first) shebang = n >= 2 && buffer[0] === 35 && buffer[1] === 33;
      first = false;
      hash.update(buffer.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
  return { digest: hash.digest("hex"), shebang };
}

export function inventory(dir: string, aliases: string[] = []) {
  const files: ShippedFile[] = [];
  for (const name of shippedPaths(dir)) {
    if (name === "SKILL.md" || name === ".sk-link") continue;
    const file = join(dir, name);
    const st = statSync(file, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    const { digest, shebang } = fingerprint(file);
    files.push({
      path: name,
      digest,
      size: st.size,
      runnable: name.startsWith("scripts/") || !!(st.mode & 0o111) || shebang,
      keys: [...new Set([dir, ...aliases].map((root) => key(canonical(join(root, name)))))],
    });
  }
  return files;
}

// Tokenize ordinary quoted paths without executing substitutions. Redirection
// destinations create files; mentioning that destination does not run it.
function commandShape(cmd: string) {
  const segments: string[][] = [];
  let words: string[] = [],
    word = "",
    quote = "",
    length = 0,
    redirect = false;
  let program = /\n|<</.test(cmd);
  const endWord = () => {
    if (word && !redirect) words.push(word);
    if (word) redirect = false;
    word = "";
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (c === "\\" && quote !== "'" && i + 1 < cmd.length) {
      word += cmd[++i];
      continue;
    }
    if (quote) {
      if (c === quote) {
        program ||= length > 200;
        quote = "";
      } else {
        word += c;
        length++;
      }
    } else if (c === '"' || c === "'") {
      quote = c;
      length = 0;
    } else if (c === ">") {
      endWord();
      redirect = true;
    } else if (/[;&|()\n]/.test(c)) endSegment();
    else if (/[\s<>]/.test(c)) endWord();
    else word += c;
  }
  endSegment();
  return { segments, program };
}

const fileReaders = new Set(["cat", "head", "tail", "more", "less", "bat", "rg", "grep"]);
const fileOperations = new Set([
  "git",
  "wc",
  "diff",
  "cmp",
  "open",
  "prettier",
  "eslint",
  "sort",
  "uniq",
  "find",
  "du",
  "file",
  "md5sum",
  "shasum",
  "cp",
  "mv",
  "chmod",
  "touch",
  "rm",
  "ls",
  "stat",
  "echo",
  "printf",
  "test",
  "[",
]);
const shells = new Set(["bash", "shell", "exec_command", "shell_command", "functions.exec_command", "terminal", "run_terminal_cmd", "run_terminal_command"]);
const reads = new Set(["read", "read_file", "readfile"]);
const writes = new Set(["write", "write_file", "writefile", "edit", "edit_file", "strreplace"]);
export function inputs(tool: unknown, args: ToolInput | string | null | undefined, cwd: string): ToolCall {
  const kind = String(tool).toLowerCase();
  const fields: ToolInput = typeof args === "object" && args !== null ? args : {};
  const file = fields.file_path ?? fields.filePath ?? fields.path;
  const cmd = fields.command ?? fields.cmd;
  if (["patch", "apply_patch", "functions.apply_patch"].includes(kind)) {
    const patch = typeof args === "string" ? args : (args?.patchText ?? args?.patch ?? args?.command ?? args?.input);
    if (typeof patch === "string")
      return {
        write: true,
        paths: [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm)].map((m) => resolve(cwd, m[1].trim())),
      };
  }
  if (shells.has(kind) && typeof cmd === "string") {
    const { segments, program } = commandShape(cmd);
    let base = resolve(cwd, fields.workdir ?? fields.working_directory ?? fields.workingDirectory ?? fields.cwd ?? ".");
    const paths = [],
      readPaths = [],
      runPaths = [];
    const parts = [...segments];
    for (let i = 0; i < parts.length; i++) {
      const [command, ...args] = parts[i];
      const tool = basename(command);
      if (tool === "cd") {
        if (args.length === 1) base = resolve(base, args[0]);
        continue;
      }
      const nested = args.indexOf("-c");
      if (nested >= 0 && args[nested + 1] && i < 64) parts.push(...commandShape(args[nested + 1]).segments);
      const operands = args.map((p) => p.replace(/^--[\w-]+=/, ""));
      const candidates = [command, ...operands].map((p) => resolve(base, p));
      // An explicit command path is the executable, irrespective of its flags.
      if (command.includes("/") || command.includes("\\")) {
        paths.push(candidates[0]);
        runPaths.push(candidates[0]);
      }
      const printRange = args[0] === "-n" && /^(?:\d+|\$)(?:,(?:\d+|\$))?p$/.test(args[1]) && args.length >= 3;
      if (fileReaders.has(tool) || printRange) {
        paths.push(...candidates);
        readPaths.push(...candidates);
        for (let j = 0; j < args.length; j++)
          if (args[j - 1] === "-f" || /^--file=/.test(args[j])) runPaths.push(resolve(base, operands[j]));
        if (/\|\s*[^|&;\s]+\s*$/.test(cmd) && i === segments.length - 2) runPaths.push(...candidates);
      } else if (!fileOperations.has(tool)) {
        paths.push(...candidates);
        runPaths.push(...candidates);
      }
    }
    return { shell: true, paths, readPaths, runPaths, length: program ? cmd.length : null };
  }
  if (typeof file !== "string" || !(reads.has(kind) || writes.has(kind))) return { paths: [] };
  const paths = [resolve(cwd, file)];
  return { paths, readPaths: reads.has(kind) ? paths : [], write: writes.has(kind) };
}

export function classify(call: ToolCall, files: ShippedFile[], start: number | undefined, wasWritten: (hash: string) => boolean) {
  const evidence: Evidence[] = [];
  if (call.write) return evidence;
  for (const path of new Set(call.paths)) {
    const id = key(canonical(path));
    const shipped = files.find((f) => f.keys.includes(id));
    if (shipped) {
      evidence.push({ class: "skill-file", path: shipped.path, runnable: shipped.runnable, shell: call.runPaths?.includes(path) ?? false });
      continue;
    }
    if (!call.runPaths?.includes(path)) continue;
    let st;
    try {
      st = statSync(path);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const made = wasWritten(id) || (start && st.birthtimeMs > start);
    // APFS clones can inherit the source birth time. A newer change time
    // only counts when the bytes also match a particular shipped file.
    if (!made && !(start && st.ctimeMs > start)) continue;
    const candidates = files.filter((f) => f.size === st.size);
    const digest = candidates.length && fingerprint(path).digest;
    const copy = candidates.find((f) => f.digest === digest);
    if (copy) evidence.push({ class: "copy", path: copy.path, runnable: copy.runnable });
    else if (made) evidence.push({ class: "session-file" });
  }
  if (call.length) evidence.push({ class: "inline", length: call.length });
  return evidence;
}

export function verdict(files: ShippedFile[], evidence: Evidence[]) {
  if (!files.some((f) => f.runnable)) return "ships-none";
  if (evidence.some((e) => e.runnable && (e.shell || e.class === "copy"))) return "used-shipped";
  if (evidence.some((e) => ["session-file", "inline"].includes(e.class))) return "wrote-its-own";
  return "none-run";
}
