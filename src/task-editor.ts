import { basename, extname } from "node:path";
import { isObject } from "./manifest-data.ts";
import { toolReference, validateBindings, type Argument, type Binding, type Composition } from "./composition.ts";
import type { McpTool } from "./codemode-worker.ts";
import { PickerCancelled, type taskPicker } from "./task-picker.ts";

type UI = ReturnType<typeof taskPicker>;
type Schemas = Map<string, McpTool>;
type Slot = { name: string; source?: Argument; type?: string; optional?: boolean };
type Row = {
  result: string;
  method: string;
  slots: Slot[];
  style: "named" | "positional" | "stdin" | "whole";
  line: string;
};

const ident = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1") || "result";

function fieldType(tool: McpTool | undefined, key: string) {
  const property = tool?.inputSchema?.properties?.[key];
  return isObject(property) && typeof property.type === "string" ? property.type : undefined;
}

function defaultName(step: Composition["steps"][number]) {
  if ("tool" in step) return toolReference(step.tool).server;
  if ("cli" in step) return basename(step.cli[0]);
  if ("skill" in step) return step.skill;
  const path = step.script.split("#")[0];
  return basename(path, extname(path));
}

function resultNames(flow: Composition, scriptParams: Map<number, string[]>, taken: Set<string>) {
  const proposals = flow.steps.map(defaultName);
  // A formatter's parameters often already name the values it consumes.
  for (const [i, params] of scriptParams) {
    const args = flow.bindings?.[i + 1];
    if (!Array.isArray(args)) continue;
    args.forEach((arg, j) => {
      const match = typeof arg === "string" && /^step(\d+)$/.exec(arg);
      if (match && params[j]) proposals[Number(match[1]) - 1] = params[j];
    });
  }
  return proposals.map((proposal) => {
    const base = ident(proposal);
    let name = base;
    for (let n = 2; taken.has(name); n++) name = base + n;
    taken.add(name);
    return name;
  });
}

function sourceLabel(source: Argument | undefined, names: string[], flow: Composition): string {
  if (source === undefined) return "‹choose value›";
  if (typeof source !== "string") return JSON.stringify(source.literal);
  const [root, ...fields] = source.split(".");
  if (root === "input") {
    if (fields.length === 1 && Object.hasOwn(flow.defaults ?? {}, fields[0])) return JSON.stringify(flow.defaults![fields[0]]);
    return fields.join(".") || "input";
  }
  return [names[Number(root.slice(4)) - 1], ...fields].join(".");
}

function objectSlots(binding: Record<string, Argument>, tool?: McpTool): Slot[] {
  const required = tool?.inputSchema?.required ?? [];
  return [...new Set([...required, ...Object.keys(binding), ...Object.keys(tool?.inputSchema?.properties ?? {})])].map(name => ({
    name, source: Object.hasOwn(binding, name) ? binding[name] : undefined,
    type: fieldType(tool, name), optional: !required.includes(name),
  }));
}

// This is a projection of the runnable Composition. The editor never parses the displayed program.
function taskView(name: string, flow: Composition, schemas: Schemas, scriptParams: Map<number, string[]>) {
  const inputs = new Map<string, string | undefined>();
  let wholeInput = false;
  function noteInput(arg: Argument | undefined, type?: string) {
    if (typeof arg !== "string") return;
    if (arg === "input") wholeInput = true;
    if (!arg.startsWith("input.")) return;
    const [, field, next] = arg.split(".");
    if (!Object.hasOwn(flow.defaults ?? {}, field)) inputs.set(field, next ? "object" : type ?? inputs.get(field));
  }
  const methods = flow.steps.map(step => {
    if ("tool" in step) { const {server, tool} = toolReference(step.tool); return server + "." + tool; }
    if ("cli" in step) return "cli";
    if ("skill" in step) return step.skill;
    return step.script.split("#")[1] ?? ident(defaultName(step));
  });
  const rows = flow.steps.map((step, i): Row => {
    const prev = i ? "step" + i : "input";
    const binding = flow.bindings?.[i + 1];
    const tool = "tool" in step ? schemas.get(step.tool) : undefined;
    let method = methods[i];
    if ("tool" in step && flow.steps.some((other, j) => "tool" in other && other.tool !== step.tool && methods[j] === method))
      method = step.tool;
    let style: Row["style"], slots: Slot[];
    if ("tool" in step && binding === undefined && i === 0 && Object.keys(tool?.inputSchema?.properties ?? {}).length) {
      const fields = [...new Set([...(tool?.inputSchema?.required ?? []), ...Object.keys(flow.defaults ?? {})])];
      if (!fields.length && flow.inputKey) fields.push(flow.inputKey);
      slots = objectSlots(Object.fromEntries(fields.map(key => [key, "input." + key])), tool);
      style = "named";
    } else if (isObject(binding)) {
      slots = objectSlots(binding as Record<string, Argument>, tool);
      style = "named";
    } else if ("script" in step) {
      const params = scriptParams.get(i) ?? [];
      // The runner supplies value, original input and previous results for an unbound script.
      const args = Array.isArray(binding) ? binding : [binding ?? prev, ...["input", "results"].slice(0, Math.max(0, params.length - 1))];
      slots = args.map((source, j) => ({ name: params[j] ?? "arg" + (j + 1), source }));
      style = "positional";
    } else {
      style = "cli" in step ? "stdin" : "whole";
      slots = [{ name: style === "stdin" ? "stdin" : "arguments", type: style === "whole" ? "object" : undefined,
        source: Array.isArray(binding) ? binding[0] : binding ?? prev }];
    }
    for (const slot of slots) noteInput(slot.source, slot.type);
    return { method, result: "", slots, style, line: "" };
  });
  const names = resultNames(flow, scriptParams, new Set(["input", "results", ...inputs.keys()]));
  for (const [i, row] of rows.entries()) {
    row.result = names[i];
    const step = flow.steps[i];
    const args = row.slots.filter(s => s.source !== undefined || !s.optional).map(slot => {
      const value = slot.source === "results" ? "[" + names.slice(0, i).join(", ") + "]" : sourceLabel(slot.source, names, flow);
      return row.style === "named" || row.style === "stdin" ? slot.name + "=" + value : value;
    });
    if ("cli" in step) {
      if (row.style === "named") args.splice(0, args.length, "stdin={" + args.join(", ") + "}");
      args.unshift(...step.cli.map(s => JSON.stringify(s)));
    } else if ("script" in step && row.style === "named") {
      args.splice(0, args.length, "{" + args.join(", ") + "}");
    }
    row.line = row.result + " = " + row.method + "(" + args.join(", ") + ")";
  }
  const signature = [...inputs.keys()];
  if (!signature.length && wholeInput) signature.push("input");
  const lines = [name + "(" + signature.join(", ") + ")", ...rows.map(r => "  " + r.line)];
  if (rows.length) lines.push("  return " + rows.at(-1)!.result);
  return { rows, inputs, wholeInput, text: lines.join("\n") };
}

function updatePositionalInput(flow: Composition, view: ReturnType<typeof taskView>) {
  delete flow.inputKey;
  delete flow.inputType;
  if (view.inputs.size === 1) {
    const [key, type] = [...view.inputs][0];
    flow.inputKey = key;
    if (type) flow.inputType = type;
  }
}

function fixedValue(text: string, type?: string) {
  if (!type || type === "string") return text;
  const value = JSON.parse(text);
  if (type === "integer" ? !Number.isInteger(value) : type === "array" ? !Array.isArray(value) :
      type === "object" ? !isObject(value) : type === "null" ? value !== null : typeof value !== type)
    throw Error("Expected a value of type " + type + ".");
  return value;
}

async function trialInput(ui: UI, view: ReturnType<typeof taskView>) {
  if (!view.inputs.size) {
    if (!view.wholeInput) return {};
    const raw = await ui.ask("Input to try");
    return raw.startsWith("{") || raw.startsWith("[") ? JSON.parse(raw) : raw;
  }
  const input: Record<string, unknown> = Object.create(null);
  for (const [key, type] of view.inputs) input[key] = fixedValue(await ui.ask(key), type);
  return input;
}

async function editArgument(
  ui: UI, flow: Composition, schemas: Schemas, view: ReturnType<typeof taskView>, index: number, field: number,
) {
  const row = view.rows[index];
  const slot = row.slots[field];
  const choices = [
    {value: "argument", title: "Command argument"},
    {value: "literal", title: "Fixed value"},
  ];
  for (let i = 0; i < index; i++) {
    const root = "step" + (i + 1), label = view.rows[i].result;
    choices.push({value: root, title: label});
    const step = flow.steps[i];
    if ("tool" in step) for (const key of Object.keys(schemas.get(step.tool)?.outputSchema?.properties ?? {})) {
      if (/^[\w-]+$/.test(key)) choices.push({value: root + "." + key, title: label + "." + key});
    }
    choices.push({value: "field:" + root, title: "Another field of " + label + "…"});
  }
  if (slot.optional && row.style === "named") choices.push({value: "omit", title: "Omit this argument"});
  const picked = await ui.choose(row.method + " · " + slot.name, choices);
  let source: Argument | undefined = picked;
  if (picked === "argument") {
    const key = await ui.ask("Command argument name", slot.name);
    if (!/^[A-Za-z_][\w-]*$/.test(key)) throw Error("Use a name such as id or question.");
    source = "input." + key;
  } else if (picked === "literal") {
    source = {literal: fixedValue(await ui.ask("Value for " + slot.name), slot.type)};
  } else if (picked.startsWith("field:")) {
    const path = await ui.ask("Field path");
    if (!/^[\w-]+(?:\.[\w-]+)*$/.test(path)) throw Error("Enter a field such as owner.id.");
    source = picked.slice(6) + "." + path;
  } else if (picked === "omit") source = undefined;

  let binding: Binding;
  if (row.style === "named") {
    const entries = row.slots.map((s, j) => [s.name, j === field ? source : s.source] as const);
    binding = Object.fromEntries(entries.filter((e): e is readonly [string, Argument] => e[1] !== undefined));
  } else if (row.style === "positional") {
    const args = row.slots.map((s, j) => j === field ? source! : s.source!);
    if (args.includes("results")) {
      // Keep the legacy third script parameter (the array of all previous values) implicit.
      if (field === 0 && typeof source === "string" && args[1] === "input") binding = source;
      else throw Error("This script uses the runner's implicit results argument. Bind it to a specific result first.");
    } else binding = args;
  } else if (typeof source === "string") binding = source;
  else if (row.style === "stdin") binding = [source!];
  else {
    if (!isObject(source?.literal)) throw Error("A tool takes an object. Supply its named arguments.");
    binding = Object.fromEntries(Object.entries(source.literal).map(([k, v]) => [k, {literal: v}]));
  }
  (flow.bindings ??= {})[index + 1] = binding;
  if (picked === "argument" && typeof source === "string" && flow.defaults) {
    delete flow.defaults[source.slice("input.".length)];
    if (!Object.keys(flow.defaults).length) delete flow.defaults;
  }
}

export async function reviewBindings(
  name: string, ui: UI, flow: Composition, schemas: Schemas, scriptParams: Map<number, string[]>,
  problems: () => string[], trial: (input: unknown, approved: Set<string>) => Promise<unknown>,
) {
  for (;;) {
    const view = taskView(name, flow, schemas, scriptParams);
    ui.note(view.text, "Current /" + name);
    const missing = problems();
    if (missing.length) ui.note(missing.join("\n"), "Missing arguments");
    const action = await ui.choose("Review task bindings", [
      { value: "save", title: "Save" }, { value: "edit", title: "Edit an argument" }, { value: "try", title: "Try the task" },
    ]);
    if (action === "save") {
      if (!missing.length) return;
      continue;
    }
    try {
      if (action === "try") {
        const input = await trialInput(ui, view);
        const approved = new Set<string>();
        for (;;) {
          try { await trial(input, approved); break; }
          catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const token = /then pass --confirm (\S+)$/.exec(message)?.[1];
            if (!token || approved.has(token)) throw error;
            ui.note(message, "Trial");
            if (!await ui.consent("Run this trial call?")) break;
            approved.add(token);
          }
        }
        continue;
      }
      const index = Number(await ui.choose("Choose a step to edit", view.rows.map((row, i) => ({
        value: String(i), title: row.line,
      }))));
      const fields = view.rows[index].slots.map((slot, i) => ({ value: String(i), title: slot.name }));
      const field = await ui.choose("Choose an argument", [...fields, { value: "raw", title: "Enter a binding as JSON or a path" }]);
      if (field === "raw") {
        const fallback = index === 0 ? "input" : "step" + index;
        const text = await ui.ask("Input path, JSON field map, or JSON argument list", JSON.stringify(flow.bindings?.[index + 1] ?? fallback));
        let value: unknown;
        try { value = JSON.parse(text); } catch { value = text; }
        flow.bindings = validateBindings({ ...flow.bindings, [index + 1]: value }, flow.steps.length);
      } else {
        await editArgument(ui, flow, schemas, view, index, Number(field));
      }
      updatePositionalInput(flow, taskView(name, flow, schemas, scriptParams));
    } catch (error) {
      if (error instanceof PickerCancelled) throw error;
      ui.note(error instanceof Error ? error.message : String(error), name);
    }
  }
}
