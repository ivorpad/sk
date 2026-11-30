import { execFile } from "node:child_process";
import { accessSync, constants, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, resolve, sep } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { splitArguments } from "./cli-arguments.ts";

export type Hint = { name: string; detail: string; usage?: string; value?: string; joined?: boolean };
export type Hints = { actions: Hint[]; flags: Hint[]; usage: string; positional?: string };
const empty = (): Hints => ({ actions: [], flags: [], usage: "" });

export function executable(file: string) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile() && (process.platform !== "win32" || /\.(exe|com)$/i.test(file));
  } catch { return false; }
}

export function installedClis(cwd: string) {
  const commands = new Map<string, string>();
  for (const dir of new Set((process.env.PATH ?? "").split(delimiter))) {
    const parent = resolve(cwd, dir);
    let entries;
    try { entries = readdirSync(parent, { withFileTypes: true }); } catch { continue; }
    for (const item of entries) {
      if (item.isDirectory() || /[\x00-\x1f\x7f]/.test(item.name)) continue;
      const file = resolve(parent, item.name);
      const name = process.platform === "win32" ? item.name.replace(/\.(exe|com)$/i, "") : item.name;
      if (!commands.has(name) && executable(file)) commands.set(name, file);
    }
  }
  return commands;
}

export function cliPath(name: string, cwd: string, commands: Map<string, string>) {
  if (commands.has(name)) return commands.get(name);
  if (name.includes("/") || name.includes(sep)) {
    const file = resolve(cwd, name);
    if (executable(file)) return file;
  }
}

export function systemManual(file: string) {
  return process.platform !== "win32" && ["/bin", "/sbin", "/usr/bin", "/usr/sbin"].includes(dirname(file)) &&
    /^[a-z0-9][\w.-]*$/i.test(basename(file)) && executable("/usr/bin/man");
}

// Read help only after a selection. A missing or unconventional help page leaves manual entry available.
function readHelp(file: string, args: string[], cwd: string): Promise<string> {
  return new Promise(done => {
    const child = execFile(file, args, { cwd, timeout: 2200, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
      env: { ...process.env, LC_ALL: "C", NO_COLOR: "1", PAGER: "cat", MANPAGER: "cat", MANWIDTH: "100" } },
      (err, stdout, stderr) => done(err?.killed ? "" : stdout + "\n" + stderr));
    child.stdin?.end();
  });
}

export function parseCliHelp(text: string, manual = false): Hints {
  const hints = empty();
  const lines = stripVTControlCharacters(text).replace(/.\x08/g, "").replaceAll("\t", "        ").split(/\r?\n/);
  let section = "", braces = new Set<string>();
  const unique = (items: Hint[], value: Hint) => {
    if (!items.some(item => item.name === value.name)) items.push(value);
  };
  for (const [i, line] of lines.entries()) {
    const s = line.trim();
    if (!s) continue;
    const usage = /^usage:\s*(.*)/i.exec(s);
    if (usage && !hints.usage) hints.usage = usage[1] || lines[i + 1]?.trim() || "";
    if (!/^\s/.test(line)) {
      section = s.replace(/:$/, "").toLowerCase();
      braces = new Set();
      if (["synopsis", "usage"].includes(section) && !hints.usage) hints.usage = lines[i + 1]?.trim() ?? "";
      continue;
    }
    const group = /^\{([\w,-]+)\}\s*$/.exec(s);
    if (group && /positional|subcommand|command/.test(section)) {
      braces = new Set(group[1].split(","));
      for (const name of braces) unique(hints.actions, { name, detail: "" });
      continue;
    }
    if (/^--?[\w?]/.test(s) && !/example/.test(section)) {
      const [spec, desc] = s.split(/\s{2,}/, 2);
      const detail = desc ?? lines[i + 1]?.trim() ?? "";
      const last = spec.split(/,\s*(?=-)/).at(-1) ?? spec;
      const operand = /^--?[\w?-]+(=|\s+)([^\s,]+)$/.exec(last);
      for (const flag of spec.match(/(?:^|,\s*)(--?[\w?][\w-]*)/g) ?? []) {
        const name = flag.replace(/^,\s*/, "");
        if (!["-h", "--help"].includes(name)) unique(hints.flags, { name, detail, usage: spec,
          ...(operand && {value: operand[2], joined: operand[1] === "=" && last.startsWith(name + "=")}) });
      }
      continue;
    }
    if (manual && /^(verbs|commands|subcommands)$/.test(section)) {
      const row = /^\s{1,7}([a-z][\w-]*)(?=\s|$)(.*)$/.exec(line);
      if (row && !/[.:;]$/.test(s)) {
        unique(hints.actions, { name: row[1], detail: lines[i + 1]?.trim() ?? "", usage: s });
      }
      continue;
    }
    const [declaration, description] = s.split(/\s{2,}/, 2);
    const row = /^([a-z][\w-]*):?(?:\s+[<\[].*)?$/i.exec(declaration);
    const commandSection = /^(?:.*\s)?(?:subcommands|commands|actions|verbs)$/.test(section);
    if (commandSection && /^[\w-]+(?:,\s*[\w-]+)+,?$/.test(s)) {
      for (const name of s.split(/,\s*/).filter(Boolean)) unique(hints.actions, {name, detail:""});
    }
    if (row && section === "positional arguments" && !braces.size) hints.positional ??= row[1];
    if (row && (braces.has(row[1]) || commandSection)) {
      const prev = hints.actions.find(a => a.name === row[1]);
      if (prev && description) prev.detail = description;
      else unique(hints.actions, { name: row[1], detail: description ?? "" });
    }
  }
  if (!hints.actions.length && !hints.positional)
    hints.positional = /<([\w-]+)>/.exec(hints.usage.replace(/\[[^\]]*\]/g, ""))?.[1];
  return hints;
}

// Fish also ships declarative completions. Read literal rows only; never source completion scripts.
function completionHints(file: string, actions: string[]) {
  const name = basename(file), result = empty();
  const dirs = [resolve(process.env.XDG_CONFIG_HOME || resolve(homedir(), ".config"), "fish/completions"),
    ...[resolve(dirname(dirname(file)), "share"), ...(process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(delimiter)]
      .map(dir => resolve(dir, "fish/vendor_completions.d"))];
  for (const dir of new Set(dirs)) {
    const path = resolve(dir, name + ".fish");
    let text: string;
    try {
      const stat = statSync(path);
      if (!stat.isFile() || stat.size > 256_000) continue;
      text = readFileSync(path, "utf8");
    } catch { continue; }
    for (const line of text.split(/\r?\n/)) {
      if (!/^\s*complete\s/.test(line)) continue;
      let words: string[];
      try { words = splitArguments(line); } catch { continue; }
      const option = (key: string) => { const i = words.indexOf(key); return i < 0 ? "" : words[i + 1] ?? ""; };
      if (option("-c") !== name) continue;
      const condition = option("-n"), last = actions.at(-1);
      const root = /^__fish_(?:use_subcommand|no_subcommand)$/.test(condition);
      const subtree = condition.startsWith("__fish_seen_subcommand_from ") && !!last && condition.split(/\s+/).slice(1).includes(last);
      if (condition && !(root && !last) && !subtree) continue;
      const detail = option("-d"), short = option("-s"), long = option("-l");
      for (const flag of [short && "-" + short, long && "--" + long]) {
        if (/^--?[\w-]+$/.test(flag)) result.flags.push({ name: flag, detail });
      }
      const candidates = option("-a");
      if (!short && !long && (root || subtree) && /^[\w-]+(?:\s+[\w-]+)*$/.test(candidates)) {
        for (const action of candidates.split(/\s+/)) {
          if (/^[a-z][\w-]*$/i.test(action)) result.actions.push({ name: action, detail });
        }
      }
    }
    if (result.actions.length || result.flags.length) break;
  }
  return result;
}

export async function discoverCli(file: string, actions: string[], cwd: string) {
  const manual = systemManual(file);
  if (manual && actions.length) return empty();
  const text = manual ? await readHelp("/usr/bin/man", [basename(file)], cwd)
    : await readHelp(file, [...actions, "--help"], cwd);
  const hints = parseCliHelp(text, manual);
  const extra = completionHints(file, actions);
  for (const field of ["actions", "flags"] as const) {
    for (const hint of extra[field]) if (!hints[field].some(h => h.name === hint.name)) hints[field].push(hint);
  }
  return hints;
}
