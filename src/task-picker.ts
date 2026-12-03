import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import * as prompts from "@clack/prompts";
import { searchMultiselect, pc } from "./vendor/skills-ui.ts";
import { runSearchPrompt } from "./vendor/skills-find.ts";

export type Choice = { value: string; label?: string; title?: string };
export type SearchRow = { name: string; source: string; installs?: number };
export class PickerCancelled extends Error {}

// Schemas and library descriptions may come from a remote server.
const display = (value = "") => stripVTControlCharacters(value).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");

export function shellArg(value: string) {
  return /^[a-z0-9_@%+=:,./-]+$/i.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}

export async function confirmHostRun(argv: string[]) {
  const answer = await prompts.confirm({ message: display("Run " + argv.map(shellArg).join(" ") + "?") });
  return answer === true;
}

export function taskPicker(update = false, title = update ? "sk codemode update" : "sk codemode add") {
  const tty = !!process.stdin.isTTY && !!process.stdout.isTTY;
  let started = false;
  let lines: ReturnType<typeof createInterface> | undefined;
  let iterator: AsyncIterator<string> | undefined;

  function start() {
    if (!tty || started) return;
    started = true;
    console.log();
    prompts.intro(pc.bgCyan(pc.black(" " + title + " ")));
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
  async function ask(message: string, initialValue?: string, placeholder?: string,
    options: { validate?: (value: string) => string | undefined; trim?: boolean } = {}) {
    if (!tty) return missing(message, [], "Run the interactive editor in a terminal.");
    start();
    const result = await prompts.text({ message, initialValue, placeholder, validate: value => options.validate?.(value ?? "") });
    if (typeof result === "symbol") return cancel();
    return options.trim === false ? result : result.trim();
  }
  async function choose(message: string, choices: Choice[], hint = "", maxItems = 12, searchable = false) {
    if (!tty && !update) return missing(message, choices, hint);
    if (!choices.length) throw Error("no choices for " + message);
    if (tty) {
      start();
      const select = searchable ? prompts.autocomplete<string> : prompts.select<string>;
      const result = await select({
        message,
        options: choices.map((c) => ({
          value: c.value,
          label: display(c.title ?? c.value),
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
  async function suggest(message: string, choices: Choice[], placeholder: string,
    typed: (query: string) => Choice, validate: (value: string) => string | undefined) {
    if (!tty) return missing(message, [], "Run the picker in a terminal.");
    start();
    let lastQuery: string | undefined;
    let rows: { value: { id: string }; label: string; hint: string }[] = [];
    const result = await prompts.autocomplete<{ id: string }>({
      message, placeholder, maxItems: 8, filter: () => true,
      options() {
        const query = this.userInput.trim();
        if (query === lastQuery) return rows;
        let matches = choices;
        if (query) {
          const search = query.toLowerCase();
          const exact = choices.find(c => (c.title ?? c.value) === query);
          matches = [exact ?? typed(query), ...choices.filter(c => c !== exact && (c.title ?? c.value).toLowerCase().includes(search))];
        }
        // Clack keeps focus by value. New row identities reset Enter to the literal name when typing resumes.
        lastQuery = query;
        rows = matches.map(c => ({ value: { id: c.value }, label: display(c.title ?? c.value), hint: display(c.label) }));
        return rows;
      },
      validate: value => value && !Array.isArray(value) ? validate(value.id) : "Choose a CLI or MCP tool",
    });
    if (typeof result === "symbol") return cancel();
    return result.id;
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
  async function consent(message: string) {
    start();
    const result = await prompts.confirm({ message: display(message) });
    if (typeof result === "symbol") return cancel();
    return result;
  }
  async function search(
    label: string,
    initial: string,
    none: string,
    find: (query: string, signal: AbortSignal) => Promise<SearchRow[]>,
  ) {
    start();
    const pending = new Set<Promise<SearchRow[]>>();
    try {
      return (await runSearchPrompt(initial, undefined, {
        label,
        none,
        failed: "Search failed. Edit the query to retry or press Esc.",
        async search(query: string, _owner: unknown, signal: AbortSignal) {
          const request = find(query, signal);
          pending.add(request);
          try {
            const rows = await request;
            return {
              skills: rows.map((row) => ({ ...row, query, name: display(row.name), source: display(row.source) })),
            };
          } finally {
            pending.delete(request);
          }
        },
      })) as (SearchRow & { query: string }) | null;
    } finally {
      await Promise.allSettled(pending);
    }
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
    const clean = stripVTControlCharacters(body).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, " ");
    if (started) prompts.note(clean, display(title));
    else console.error(clean);
  }
  function saved(message: string, args: string[], run = false) {
    const command = (run ? ["sk", "run", ...args] : ["sk", "codemode", "add", ...args]).map(shellArg).join(" ");
    if (started) {
      prompts.log.success(message);
      prompts.outro(command);
    } else console.log(message + "\n" + command);
  }
  return {
    start,
    ask,
    choose,
    suggest,
    many,
    consent,
    cancel,
    search,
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
