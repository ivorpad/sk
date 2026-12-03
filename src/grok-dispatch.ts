import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { typedCommand } from "./dispatch.ts";
import { stateDir } from "./paths.ts";

// Grok 2.0.9 drops whatever a UserPromptSubmit hook returns (its hook docs list this as a known
// gap), so a typed command's result can't reach the model from the prompt hook. sk runs the
// command there anyway, keeps the result for the session, and hands it over at the turn's first
// PreToolUse. The model's own `sk run` of the same task is denied with the result as the reason.
// Any other first tool call gets the result as additionalContext and keeps its normal permission
// flow. Measured on 2026-12-03: both replies reach the model, the prompt hook's do not.
const TTL = 10 * 60_000;
const LIMIT = 10_000; // Grok clips PreToolUse context and reasons at 10,000 characters

type Kept = { at: number; name: string; text: string };
const file = (session: string) =>
  join(stateDir(), "grok-dispatch", createHash("sha256").update(session).digest("hex").slice(0, 32) + ".json");

// A kept result belongs to one turn: the turn's end and the next prompt drop it, so an unused
// result can't reach a later message or deny a real rerun there.
export function clearForGrok(session: unknown) {
  if (typeof session === "string" && session) rmSync(file(session), { force: true });
}

export function keepForGrok(session: unknown, prompt: unknown, text: string) {
  const command = typedCommand(prompt, "/");
  if (typeof session !== "string" || !session || !command) return;
  mkdirSync(join(stateDir(), "grok-dispatch"), { recursive: true, mode: 0o700 });
  writeFileSync(file(session), JSON.stringify({ at: Date.now(), name: command.name, text } satisfies Kept), { mode: 0o600 });
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The reply for this PreToolUse, or undefined when nothing is waiting for the session.
export function handOverToGrok(session: unknown, toolName: unknown, toolInput: unknown): string | undefined {
  if (typeof session !== "string" || !session) return undefined;
  // Parallel tool calls run their hooks at once: the one whose rename wins hands the result over.
  const claimed = file(session) + "." + process.pid + ".claimed";
  try { renameSync(file(session), claimed); } catch { return undefined; }
  let kept: Kept;
  try { kept = JSON.parse(readFileSync(claimed, "utf8")); } catch { return undefined; } finally { rmSync(claimed, { force: true }); }
  if (!kept || typeof kept.text !== "string" || Date.now() - kept.at > TTL) return undefined;
  const text = kept.text.slice(0, LIMIT);
  const command = toolName === "run_terminal_command" && toolInput && typeof toolInput === "object"
    ? (toolInput as { command?: unknown }).command : undefined;
  const rerun = typeof command === "string" && new RegExp(`\\bsk\\b[^\\n]*\\brun\\s+['"]?${escape(kept.name)}(?:['"\\s]|$)`).test(command);
  return JSON.stringify({ hookSpecificOutput: rerun
    ? { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: text }
    : { hookEventName: "PreToolUse", additionalContext: text } });
}
