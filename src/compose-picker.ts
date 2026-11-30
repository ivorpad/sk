import { isObject } from "./manifest-data.ts";
import { callInputs, labeledValues, readCalls, StepError, type Call, type Source, type Trace } from "./composed-calls.ts";
import { cliPath, installedClis, systemManual } from "./cli-discovery.ts";
import { describeSource, pickCli, showCli } from "./cli-picker.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { Composition } from "./composition.ts";
import { PickerCancelled, shellArg, type Choice, type taskPicker } from "./task-picker.ts";

type UI = ReturnType<typeof taskPicker>;
class TrialDeclined extends Error {}
type Preview = (calls: Call[], input: string, confirmed: Set<string>, trace?: Trace) => Promise<unknown>;

function summary(call: Call) {
  if ("cli" in call) return showCli(call);
  const args = Object.entries(call.args).map(([k, v]) => k + "=" + describeSource(v)).join(", ");
  return call.as + " = " + call.tool + "(" + args + ")";
}

function resultText(value: unknown, limit: number) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "";
  return text.length > limit ? text.slice(0, limit) + "…" : text || "(no output)";
}

export async function compose(
  name: string, ui: UI, sources: Choice[],
  inspect: (source: string) => Promise<McpTool[]>,
  preview: Preview,
  save: (calls: Call[]) => void,
  existing?: Composition, cwd = process.cwd(),
) {
  const programs = installedClis(cwd);
  const rows = [...programs].sort(([a], [b]) => a.localeCompare(b)).map(([bin, file]) => ({
    value: "cli:" + bin, title: bin,
    label: systemManual(file) ? "CLI · Read installed manual" : "CLI · Read " + shellArg(bin) + " --help",
  }));
  const preferred = rows.find(row => row.title === name);
  const options = [...(preferred ? [preferred] : []), ...sources, ...rows.filter(row => row !== preferred)];
  const calls = [...(existing?.calls ?? [])];
  const replacing = existing !== undefined && !existing.calls;
  if (replacing) {
    ui.start();
    const current = existing.steps.map(step =>
      "tool" in step ? step.tool : "script" in step ? step.script : step.cli.map(shellArg).join(" "));
    ui.note([...current, "", "Choose the new steps below. Press Esc to keep the current command."].join("\n"), "Current /" + name);
  }
  const pick = (first: boolean) => ui.suggest("Choose a CLI or MCP tool for /" + name, first
    ? [...options, { value: "collection", title: "Add an MCP tool collection…" }] : options, "Type a name, for example wc", query => {
      const file = cliPath(query, cwd, programs);
      if (!file) return;
      if (!programs.has(query)) return { value: "raw:" + query, title: query, label: "CLI path · Enter arguments directly" };
      return { value: "raw:" + query, title: "Enter arguments for " + query + " directly", label: "Skip help lookup" };
    }, "Command not found");
  const initial = calls.length ? undefined : await pick(true);
  if (initial === "collection") return false;

  const tools = new Map<string, McpTool[]>();
  let sampleText = "";
  async function sample(prefix: Call[], trace?: Trace) {
    const needsText = prefix.flatMap(callInputs).some(b =>
      typeof b === "object" && ("param" in b || "rest" in b || ("from" in b && b.from === "input")));
    if (needsText) sampleText = await ui.ask("Type an example after /" + name, sampleText || undefined);
    const approved = new Set<string>();
    for (;;) {
      try { return await preview(prefix, sampleText, approved, trace); }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const token = /then pass --confirm (\S+)$/.exec(message)?.[1];
        if (error instanceof StepError || !token || approved.has(token)) throw error;
        const host = /^confirm host command (\[.*\]) in \S+, then pass/.exec(message);
        const prompt = host ? "Run " + (JSON.parse(host[1]) as string[]).map(shellArg).join(" ") + "?"
          : "Run this example? " + message.split(", then pass")[0];
        if (!await ui.consent(prompt)) throw new TrialDeclined("Example skipped");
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

  async function makeStep(source: string, index: number) {
    const before = calls.slice(0, index);
    let call: Call;
    if (source.startsWith("cli:") || source.startsWith("raw:")) {
      const bin = source.slice(4), file = cliPath(bin, cwd, programs);
      if (!file) throw Error("Command not found: " + bin);
      call = await pickCli(name, bin, file, ui, before, bind, cwd, source.startsWith("cli:"));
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
      for (const field of fields) args[field] = await bind(field, before, schema.properties?.[field]);
      call = { as: method, tool: source + "." + method, args };
    }
    if (calls[index]) return { ...call, as: calls[index].as };
    const base = call.as.replace(/[^a-z0-9_-]/gi, "-").replace(/^[^a-z0-9]+/i, "").slice(0, 120) || "result";
    call.as = base;
    for (let n = 2; call.as === "input" || calls.some(c => c.as === call.as); n++) call.as = base + "-" + n;
    return call;
  }

  // The same generator owns the picker and save action for every composition.
  // Only this authoring path imports Plop. The runner reads the saved data.
  const { default: nodePlop } = await import("node-plop");
  const plop = await nodePlop();
  const generator = plop.setGenerator("compose", {
    prompts: async () => {
      if (initial) calls.push(await makeStep(initial, calls.length));
      let tried = false, failed: number | undefined;
      for (;;) {
        ui.note(calls.map(summary).join("\n"), "/" + name);
        const save = { value: "save", title: (replacing ? "Replace /" : "Save /") + name };
        const trial = { value: "try", title: "Try /" + name, label: "Run an example now" };
        const edit = { value: "edit", title: failed !== undefined ? "Edit the failed step" : "Edit a step" };
        const action = await ui.choose("Choose what to do", [
          ...(failed !== undefined ? [edit, trial, save] : tried ? [save, trial, edit] : [trial, save, edit]),
          {value:"add", title:"Add another step"},
        ]);
        if (action === "save") return { calls };
        if (action === "try") {
          try {
            const result = await sample(calls, (i, ref, args, value) => {
              if (calls.length > 1) ui.note(resultText(args, 350) + "\n→ " + resultText(value, 350), "Step " + (i + 1) + " · " + ref);
            });
            ui.note(resultText(result, 1500), "Result from /" + name);
            tried = true; failed = undefined;
          } catch (error) {
            if (error instanceof PickerCancelled) throw error;
            if (error instanceof TrialDeclined) continue;
            failed = error instanceof StepError ? error.index : calls.length - 1;
            tried = false;
            ui.note(error instanceof Error ? error.message : String(error), "Example failed");
          }
          continue;
        }
        if (action === "add") calls.push(await makeStep(await pick(false), calls.length));
        else {
          const index = failed ?? (calls.length === 1 ? 0 : Number(await ui.choose("Choose a step to edit",
            calls.map((step, i) => ({value:String(i), title:summary(step)})))));
          const current = calls[index];
          const file = "cli" in current && cliPath(current.cli[0], cwd, programs);
          if ("cli" in current && file) {
            const bin = current.cli[0];
            const mode = await ui.choose("Edit " + current.as, [
              {value:"action", title:"Choose an action for " + bin, label:systemManual(file) ? "Read installed manual" : "Read " + shellArg(bin) + " --help"},
              {value:"args", title:"Edit arguments"}, {value:"replace", title:"Choose a different CLI or MCP tool"},
            ]);
            if (mode === "replace") calls[index] = await makeStep(await pick(false), index);
            else calls[index] = { ...await pickCli(name, bin, file, ui, calls.slice(0, index), bind, cwd,
              mode === "action", mode === "args" ? current : undefined), as: current.as };
          } else calls[index] = await makeStep(await pick(false), index);
        }
        tried = false; failed = undefined;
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
