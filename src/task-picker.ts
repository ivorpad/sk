import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import * as prompts from "@clack/prompts";
import { searchMultiselect, pc } from "./vendor/skills-ui.mjs";

export type Choice = { value: string; label?: string };
export class PickerCancelled extends Error {}

// Schemas and library descriptions may come from a remote server.
const display = (value = "") => stripVTControlCharacters(value).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");

export function shellArg(value: string) {
  return /^[a-z0-9_@%+=:,./-]+$/i.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}

export function taskPicker(update = false) {
  const tty = !!process.stdin.isTTY && !!process.stdout.isTTY;
  let started = false;
  let lines: ReturnType<typeof createInterface> | undefined;
  let iterator: AsyncIterator<string> | undefined;

  function start() {
    if (!tty || started) return;
    started = true;
    console.log();
    prompts.intro(pc.bgCyan(pc.black(update ? " sk codemode update " : " sk codemode add ")));
  }
  function cancel(): never {
    prompts.cancel("Cancelled");
    throw new PickerCancelled("selection cancelled");
  }
  function missing(title: string, choices: Choice[], flag: string): never {
    const rows = choices.map((c) => "  " + display(c.value) + (c.label ? "  " + display(c.label) : ""));
    throw Error([title, ...rows, flag].filter(Boolean).join("\n"));
  }
  // 'update' also accepts line-based input from existing callers.
  async function updateLine(prompt: string, fallback: string) {
    process.stderr.write(prompt + (fallback ? " [" + fallback + "]" : "") + " > ");
    lines ??= createInterface({ input: process.stdin, crlfDelay: Infinity });
    iterator ??= lines[Symbol.asyncIterator]();
    const r = await iterator.next();
    if (r.done) throw Error("selection cancelled");
    return r.value.trim() || fallback;
  }
  async function ask(
    message: string,
    fallback = "",
    placeholder = "",
    hint = "",
    validate?: (value: string | undefined) => string | undefined,
  ) {
    if (!tty) {
      if (update) return updateLine(message, fallback);
      return missing(message, [], hint);
    }
    start();
    const result = await prompts.text({ message, placeholder, initialValue: fallback || undefined, validate });
    if (typeof result === "symbol") return cancel();
    return result.trim();
  }
  async function choose(message: string, choices: Choice[], hint = "", maxItems = 12) {
    if (!tty && !update) return missing(message, choices, hint);
    if (!choices.length) throw Error("no choices for " + message);
    if (tty) {
      start();
      const result = await prompts.select({
        message,
        options: choices.map((c) => ({
          value: c.value,
          label: display(c.value),
          hint: display(c.label) || undefined,
        })),
        maxItems,
      });
      if (typeof result === "symbol") return cancel();
      return result;
    }
    for (const [i, c] of choices.entries()) console.error("  " + (i + 1) + ". " + c.value + "  " + (c.label ?? ""));
    for (;;) {
      const answer = await updateLine(message + " (number or name)", "1");
      const match = choices.find((c) => c.value === answer) ?? (/^\d+$/.test(answer) && choices[Number(answer) - 1]);
      if (match) return match.value;
    }
  }
  async function many(message: string, choices: Choice[], initial: string[] = [], hint = ""): Promise<string[]> {
    if (!choices.length) throw Error("no tools available");
    if (!tty) return missing(message, choices, hint);
    start();
    const result = await searchMultiselect({
      message,
      items: choices.map((c) => ({ value: c.value, label: display(c.value), detail: display(c.label) })),
      unit: "tools",
      required: true,
      maxVisible: 20,
      showDetail: true,
      showSelectedSummary: false,
      selectAll: true,
      initialSelected: initial,
    });
    if (!Array.isArray(result)) return cancel();
    return result;
  }
  async function confirm(message: string) {
    start();
    const result = await prompts.confirm({ message });
    if (result !== true) cancel();
  }
  async function lookup<T>(message: string, read: () => Promise<T>, done: (result: T) => string) {
    if (!started) return read();
    const spin = prompts.spinner();
    spin.start(message);
    try {
      const result = await read();
      if (spin.isCancelled) throw new PickerCancelled("selection cancelled");
      spin.stop(done(result));
      return result;
    } catch (err) {
      if (!spin.isCancelled) spin.error("Lookup failed");
      throw err;
    }
  }
  function note(body: string, title: string) {
    if (started) prompts.note(body, title);
    else console.error(body);
  }
  function saved(message: string, args: string[]) {
    const command = ["sk", "codemode", "add", ...args].map(shellArg).join(" ");
    if (started) {
      prompts.log.success(message);
      prompts.outro(command);
    } else console.log(message + "\n" + command);
  }
  return {
    start,
    ask,
    choose,
    many,
    confirm,
    lookup,
    note,
    saved,
    tty,
    get started() {
      return started;
    },
    close: () => lines?.close(),
  };
}
