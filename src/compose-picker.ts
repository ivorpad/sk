import { basename } from "node:path";
import { isObject } from "./manifest-data.ts";
import { labeledValues, readCalls, type Call, type Source } from "./composed-calls.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { Composition } from "./composition.ts";
import { PickerCancelled, shellArg, type Choice, type taskPicker } from "./task-picker.ts";

type UI = ReturnType<typeof taskPicker>;
type Preview = (calls: Call[], input: string, confirmed: Set<string>) => Promise<unknown>;

// Arguments are saved as argv. Quotes group words and never start a shell.
function commandWords(line: string) {
  const words: string[] = [];
  let word = "", quote = "", started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (!quote && /\s/.test(ch)) {
      if (started) words.push(word);
      word = ""; started = false;
    } else if (quote && ch === quote) quote = "";
    else if (!quote && (ch === "'" || ch === '"')) { quote = ch; started = true; }
    else if (ch === "\\" && quote !== "'" && (!quote || /["\\]/.test(line[i + 1] ?? ""))) {
      if (++i === line.length) throw Error("Finish the escaped argument.");
      word += line[i]; started = true;
    } else { word += ch; started = true; }
  }
  if (quote) throw Error("Close the quoted argument.");
  if (started) words.push(word);
  if (!words[0]) throw Error("Enter an executable name.");
  return words;
}

function describe(source: Source) {
  if ("literal" in source) return JSON.stringify(source.literal);
  if (source.firstLabel) return `first "${source.firstLabel}" in ${source.from}`;
  if (source.afterWord) return `text after "${source.afterWord}"`;
  return source.from === "input" ? "command text" : source.from;
}

function summary(call: Call) {
  if ("cli" in call) return call.cli.map(shellArg).join(" ") + "  ←  " + describe(call.stdin);
  const args = Object.entries(call.args).map(([k, v]) => k + "=" + describe(v)).join(", ");
  return call.as + " = " + call.tool + "(" + args + ")";
}

export async function compose(
  name: string, ui: UI, sources: Choice[],
  inspect: (source: string) => Promise<McpTool[]>,
  preview: Preview,
  save: (calls: Call[]) => void,
  existing?: Composition,
) {
  const options = [...sources, { value: "cli", title: "CLI command…" }];
  const calls = [...(existing?.calls ?? [])];
  const replacing = existing !== undefined && !existing.calls;
  const saveTitle = replacing ? "Replace /" + name : "Save command";
  if (replacing) {
    ui.start();
    const current = existing.steps.map(step =>
      "tool" in step ? step.tool : "script" in step ? step.script : step.cli.map(shellArg).join(" "));
    ui.note([...current, "", "Choose new calls below. Press Esc to keep the current command."].join("\n"), "Current /" + name);
  }
  const pick = (first: boolean) => ui.choose("Choose a call for " + name, first
    ? [...options, { value: "collection", title: "Add an MCP tool collection…" }] : options, "", 12, true);
  const initial = calls.length ? undefined : await pick(true);
  if (initial === "collection") return false;

  const tools = new Map<string, McpTool[]>();
  let sampleText = "";
  async function sample(prefix: Call[]) {
    sampleText = await ui.ask("Command text to try", sampleText || undefined);
    const approved = new Set<string>();
    for (;;) {
      try { return await preview(prefix, sampleText, approved); }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const token = /then pass --confirm (\S+)$/.exec(message)?.[1];
        if (!token || approved.has(token)) throw error;
        if (!await ui.consent("Run this trial? " + message.split(", then pass")[0])) return ui.cancel();
        approved.add(token);
      }
    }
  }

  async function bind(field: string, before: Call[], schema?: unknown): Promise<Source> {
    const choices: Choice[] = [{ value: "text", title: "Command text" }, { value: "after", title: "Command text after a word…" }];
    before.forEach((call, index) => {
      choices.push({ value: "first:" + index, title: "First labeled value in " + call.as + "…" });
      choices.push({ value: "result:" + index, title: "Whole result of " + call.as });
    });
    choices.push({ value: "fixed", title: "Fixed value…" });
    for (;;) {
      const choice = await ui.choose("Value for " + field, choices);
      if (choice === "text") return { from: "input" };
      if (choice === "after") {
        const word = await ui.ask("Leading command word");
        if (/^\S+$/.test(word)) return { from: "input", afterWord: word };
        ui.note("Enter one word.", field); continue;
      }
      if (choice === "fixed") {
        const value = await ui.ask("Fixed value for " + field);
        if (!isObject(schema) || !schema.type || schema.type === "string") return { literal: value };
        try { return { literal: JSON.parse(value) }; }
        catch { ui.note("Enter a JSON value for this argument.", field); continue; }
      }
      const index = Number(choice.split(":")[1]);
      const from = before[index].as;
      if (choice.startsWith("result:")) return { from };
      try {
        const result = await sample(before.slice(0, index + 1));
        const fields = [...labeledValues(result)].map(([value, label]) => ({ value, label }));
        if (fields.length) return { from, firstLabel: await ui.choose("Take the first value labeled", fields, "", 10, true) };
        ui.note("This sample contains no labeled values. Try different command text or choose another source.", from);
      } catch (error) {
        if (error instanceof PickerCancelled) throw error;
        ui.note(String(error), "Sample failed");
      }
    }
  }

  async function add(source: string) {
    let call: Call;
    if (source === "cli") {
      const cli = commandWords(await ui.ask("Command and arguments"));
      call = { as: basename(cli[0]), cli, stdin: await bind("stdin", calls) };
    } else {
      if (!tools.has(source)) tools.set(source, await ui.lookup("Reading " + source, () => inspect(source), rows => rows.length + " tools"));
      const catalog = tools.get(source)!;
      const method = await ui.choose("Tool from " + source, catalog.map(t => ({value: t.name, label: t.description?.split("\n")[0]})), "", 12, true);
      const schema = catalog.find(t => t.name === method)!.inputSchema;
      const fields = [...(schema.required ?? [])];
      const optional = Object.keys(schema.properties ?? {}).filter(k => !fields.includes(k));
      if (optional.length) {
        const include = await ui.choose("Optional arguments for " + method, [{value:"skip", title:"Use tool defaults"}, {value:"select", title:"Choose arguments…"}]);
        if (include === "select") fields.push(...await ui.many("Include arguments", optional.map(value => ({value})), [], ""));
      }
      const args: Record<string, Source> = Object.create(null);
      for (const field of fields) args[field] = await bind(field, calls, schema.properties?.[field]);
      call = { as: method, tool: source + "." + method, args };
    }
    const base = call.as.replace(/[^a-z0-9_-]/gi, "-").replace(/^[^a-z0-9]+/i, "").slice(0, 120) || "result";
    call.as = base;
    for (let n = 2; call.as === "input" || calls.some(c => c.as === call.as); n++) call.as = base + "-" + n;
    calls.push(call);
  }

  // The same generator owns the picker and save action for every composition.
  // Only this authoring path imports Plop. The runner reads the saved data.
  const { default: nodePlop } = await import("node-plop");
  const plop = await nodePlop();
  const generator = plop.setGenerator("compose", {
    prompts: async () => {
      if (initial) await add(initial);
      for (;;) {
        ui.note(calls.map(summary).join("\n"), "/" + name);
        const action = await ui.choose("What next?", [
          {value:"save", title:saveTitle}, {value:"add", title:"Add another call"},
          {value:"try", title:"Try command"}, {value:"back", title:"Redo last call"},
        ]);
        if (action === "save") return { calls };
        if (action === "try") {
          try { ui.note(JSON.stringify(await sample(calls), null, 2)?.slice(0, 1500) ?? "", "Trial result"); }
          catch (e) { if (e instanceof PickerCancelled) throw e; ui.note(String(e), "Trial failed"); }
        } else {
          if (action === "back") calls.pop();
          await add(await pick(false));
        }
      }
    },
    actions: [answers => {
      save(readCalls(answers.calls));
      return "Saved " + name;
    }],
  });
  const result = await generator.runActions(await generator.runPrompts());
  if (result.failures.length) throw Error(result.failures.map(f => f.error ?? f.message).join("\n"));
  return true;
}
