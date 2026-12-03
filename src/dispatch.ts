// Typed-command dispatch: "/report T-1" (or "$report T-1" in Codex) runs the
// executable skill or task once through `sk run`, before the model replies, and
// hands the model the result as context. Arguments are data: they are split into
// words here and passed as argv, never through a shell.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { contractPointer } from "./skill-frontmatter.ts";
import { compositions } from "./composition.ts";
import { codePolicies } from "./manifest-layers.ts";
import { matches as skillMatches } from "./skill-names.ts";
import { catalog } from "./sources.ts";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
export const PREVIEW = 2048;

// Words with '…' and "…" quoting. Undefined for an unclosed quote, so the
// prompt falls through to the model. Self-contained: the Pi extension embeds it.
export function words(text: string): string[] | undefined {
  const out: string[] = [];
  let word = "", inWord = false, quote = "";
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = "";
      else word += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      inWord = true;
    } else if (/\s/.test(ch)) {
      if (inWord) out.push(word);
      word = "";
      inWord = false;
    } else {
      word += ch;
      inWord = true;
    }
  }
  if (quote) return undefined;
  if (inWord) out.push(word);
  return out;
}

// What the model is told after a dispatch. Self-contained: the Pi extension embeds it.
export function contextText(name: string, status: number | null, stdout: string, stderr: string, read: (file: string) => string) {
  const limit = 2048;
  const clip = (text: string) => text.length > limit ? text.slice(0, limit) + "\n[preview cut at " + limit + " characters]" : text;
  const found = /^(.+) \((\d+) bytes\)$/m.exec(stdout);
  let result = "";
  if (status === 0 && found) {
    try { result = read(found[1]); } catch { result = ""; }
  }
  const lines = status === 0
    ? ["sk already ran " + name + " for this prompt. Status: succeeded.",
      ...(found ? ["Result file: " + found[1] + " (" + found[2] + " bytes)."] : []),
      "Preview:", clip(result || stdout.trim())]
    : ["sk already ran " + name + " for this prompt. Status: failed (exit " + (status ?? "killed") + ").",
      "Error:", clip((stderr.trim() || stdout.trim() || "no output").replace(/^sk: /gm, ""))];
  lines.push("Do not run " + name + " again for this prompt: use this result, and tell the user if it failed.");
  return lines.join("\n");
}

// A manifest task, a codeMode workflow or a library skill with an sk contract.
export function executable(name: string) {
  if (!NAME.test(name)) return false;
  try {
    if (compositions().has(name)) return true;
    for (const policy of codePolicies().values()) if (policy.workflows?.has(name)) return true;
  } catch {}
  const matches = skillMatches(catalog(undefined, { includeSelf: true, tasks: false }), name, undefined, undefined, false).map(hit => hit.skill);
  if (matches.length !== 1) return false;
  try { return contractPointer(readFileSync(matches[0].file, "utf8")) === "references/sk.json"; } catch { return false; }
}

// The command a prompt starts with, when it is exactly `<sigil>name [args]`.
export function typedCommand(prompt: unknown, sigil: "/" | "$") {
  if (typeof prompt !== "string") return undefined;
  const text = prompt.trim();
  if (!text.startsWith(sigil)) return undefined;
  const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(text.slice(1));
  if (!match || !NAME.test(match[1])) return undefined;
  const args = words(match[2] ?? "");
  return args && { name: match[1], args };
}

// Run the typed command once and return the context for the model, or
// undefined when the prompt is not a dispatchable command.
export function dispatch(prompt: unknown, sigil: "/" | "$", cwd: string) {
  if (process.env.SK_DISPATCH === "0") return undefined;
  const command = typedCommand(prompt, sigil);
  if (!command || !executable(command.name)) return undefined;
  const run = spawnSync(process.execPath, [process.argv[1], "run", command.name, ...command.args], {
    cwd, env: process.env, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 10 * 60_000, killSignal: "SIGKILL",
  });
  return contextText(command.name, run.error ? null : run.status, run.stdout ?? "", run.stderr ?? String(run.error ?? ""), file => readFileSync(file, "utf8"));
}
