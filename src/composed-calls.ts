import { readConfirmation, type Confirmation } from "./cli-confirmation.ts";
import { isObject } from "./manifest-data.ts";
import { validMcpName } from "./manifest-layers.ts";
import { splitArguments } from "./cli-arguments.ts";

export type Source =
  | { from: string; firstLabel?: string; afterWord?: string }
  | { literal: unknown };
export type CliValue = Source | { param: string };
export type CliArgument = string | CliValue | { rest: true } | { prefix: string; value: CliValue };
export type CliCall = { as: string; cli: string[]; confirmation?: Confirmation; args?: CliArgument[]; stdin?: Source };
export type Call =
  | { as: string; tool: string; args: Record<string, Source> }
  | CliCall;

export function callInputs(call: Call) {
  if ("tool" in call) return Object.values(call.args);
  const args = (call.args ?? []).map(a => typeof a === "object" && "prefix" in a ? a.value : a);
  return call.stdin ? [...args, call.stdin] : args;
}

export type Trace = (index: number, name: string, args: unknown, result: unknown) => void;

export class StepError extends Error {
  index: number;
  constructor(index: number, name: string, cause: unknown) {
    super("Step " + (index + 1) + " (" + name + "): " + (cause instanceof Error ? cause.message : String(cause)) + (index ? "\ncompleted steps: " + index : ""), { cause });
    this.index = index;
  }
}

function readSource(raw: unknown, available: Set<string>): Source {
  if (isObject(raw)) {
    const keys = Object.keys(raw);
    if (keys.length === 1 && Object.hasOwn(raw, "literal")) return { literal: raw.literal };
    if (typeof raw.from === "string" && available.has(raw.from)) {
      if (keys.length === 1) return { from: raw.from };
      if (keys.length === 2 && typeof raw.firstLabel === "string" && raw.firstLabel.trim() && !/[:\r\n]/.test(raw.firstLabel))
        return { from: raw.from, firstLabel: raw.firstLabel };
      if (keys.length === 2 && typeof raw.afterWord === "string" && /^\S+$/.test(raw.afterWord))
        return { from: raw.from, afterWord: raw.afterWord };
    }
  }
  throw Error("expected a literal, the command input, or a binding to an earlier call");
}

function readCliValue(value: unknown, available: Set<string>): CliValue {
  if (isObject(value) && Object.keys(value).length === 1 && validMcpName(value.param)) return {param:value.param};
  return readSource(value, available);
}

function readCliArgument(value: unknown, available: Set<string>): CliArgument {
  if (typeof value === "string" && !value.includes("\0")) return value;
  if (isObject(value) && value.rest === true && Object.keys(value).length === 1) return {rest:true};
  if (isObject(value) && typeof value.prefix === "string" && !value.prefix.includes("\0") && Object.keys(value).length === 2)
    return {prefix:value.prefix, value:readCliValue(value.value, available)};
  return readCliValue(value, available);
}

// Each reference is checked before its result name enters the scope.
export function readCalls(rows: unknown[]): Call[] {
  const available = new Set(["input"]);
  return rows.map(row => {
    if (!isObject(row) || !validMcpName(row.as) || available.has(row.as)) throw Error("invalid or duplicate call result name");
    let call: Call;
    if (Object.keys(row).length === 3 && typeof row.tool === "string" && isObject(row.args)) {
      const args = Object.fromEntries(Object.entries(row.args).map(([key, value]) => [key, readSource(value, available)]));
      call = { as: row.as, tool: row.tool, args };
    } else if (Object.keys(row).every(k => ["as", "cli", "args", "stdin", "confirmation"].includes(k)) &&
        (row.args === undefined || Array.isArray(row.args)) && Array.isArray(row.cli) && row.cli.length && row.cli[0] &&
        row.cli.every(arg => typeof arg === "string" && !arg.includes("\0"))) {
      const confirmation = readConfirmation(row.confirmation);
      call = { as: row.as, cli: [...row.cli], ...(confirmation && { confirmation }) };
      if (Array.isArray(row.args)) call.args = row.args.map(v => readCliArgument(v, available));
      if (row.stdin !== undefined) call.stdin = readSource(row.stdin, available);
    } else throw Error("a named step needs a tool with arguments or a CLI with valid arguments");
    available.add(row.as);
    return call;
  });
}

export function labeledValues(result: unknown): Map<string, string> {
  const blocks = typeof result === "string" ? [result] : isObject(result) && Array.isArray(result.content)
    ? result.content.flatMap(block => isObject(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : [])
    : [];
  if (isObject(result) && result.isError === true) throw Error(blocks.join("\n") || "tool returned an error");
  const fields = new Map<string, string>();
  for (const block of blocks) {
    for (const line of block.split(/\r?\n/)) {
      const match = /^(?:[-*]\s+)?([^:\n]+):\s*(.+)$/.exec(line.trim());
      if (!match) continue;
      const label = match[1].trim(), value = match[2].trim();
      if (label && value && !fields.has(label)) fields.set(label, value);
    }
  }
  return fields;
}

function argument(source: Source, values: Map<string, unknown>) {
  if ("literal" in source) return source.literal;
  const value = values.get(source.from);
  if (source.afterWord !== undefined) {
    const match = typeof value === "string" && /^(\S+)\s([\s\S]*)$/.exec(value.trimStart());
    if (!match || match[1] !== source.afterWord || !match[2].trim())
      throw Error("expected " + source.afterWord + " followed by the command text");
    return match[2];
  }
  if (source.firstLabel !== undefined) {
    const found = labeledValues(value).get(source.firstLabel);
    if (found === undefined) throw Error('no "' + source.firstLabel + '" value in ' + source.from);
    return found;
  }
  if (source.from === "input") {
    if (typeof value !== "string" || !value.trim()) throw Error("supply command text");
    return value.trim();
  }
  return value;
}

export function cliArgv(calls: Call[], input: unknown, words?: string[]) {
  const slots = calls.flatMap(callInputs);
  const names = [...new Set(slots.flatMap(arg => typeof arg === "object" && "param" in arg ? [arg.param] : []))];
  const hasRest = slots.some(arg => typeof arg === "object" && "rest" in arg);
  const tokens = words ?? ((names.length || hasRest) && typeof input === "string" ? splitArguments(input) : []);
  if (tokens.length < names.length) throw Error("Supply <" + names[tokens.length] + "> for this command");
  if (names.length && !hasRest && tokens.length > names.length &&
      !slots.some(arg => typeof arg === "object" && "from" in arg && arg.from === "input"))
    throw Error("Expected " + names.length + " named argument(s). Quote values that contain spaces.");
  function resolveArg(arg: CliArgument, values?: Map<string, unknown>): string[] {
    if (typeof arg === "object" && "prefix" in arg) return [arg.prefix + resolveArg(arg.value, values)[0]];
    if (typeof arg === "object" && "rest" in arg) return tokens.slice(names.length);
    if (typeof arg === "object" && "param" in arg) return [tokens[names.indexOf(arg.param)]];
    if (!values && typeof arg === "object" && "from" in arg && arg.from !== "input")
      return ["<result of " + arg.from + ">"];
    const value = typeof arg === "string" ? arg : "from" in arg && arg.from === "input" && !arg.firstLabel && !arg.afterWord
      ? input : argument(arg, values ?? new Map([["input", input]]));
    if (typeof value !== "string" || value.includes("\0")) throw Error("Supply text for this CLI argument");
    return [value];
  }
  return (call: CliCall, values?: Map<string, unknown>) => [...call.cli, ...(call.args ?? []).flatMap(arg => resolveArg(arg, values))];
}

export async function runCalls(
  calls: Call[], input: unknown,
  tool: (ref: string, args: unknown) => Promise<unknown>,
  cli: (argv: string[], stdin: unknown) => unknown,
  words?: string[], trace?: Trace,
) {
  const values = new Map<string, unknown>([["input", input]]);
  const resolveArgv = cliArgv(calls, input, words);
  let result: unknown;
  for (const [index, call] of calls.entries()) {
    try {
      if ("tool" in call) {
        const args = Object.fromEntries(Object.entries(call.args).map(([name, source]) => [name, argument(source, values)]));
        result = await tool(call.tool, args);
        if (isObject(result) && result.isError === true) labeledValues(result);
        trace?.(index, call.tool, args, result);
      } else {
        const argv = resolveArgv(call, values);
        const stdin = call.stdin && argument(call.stdin, values);
        result = await cli(argv, stdin);
        trace?.(index, call.cli[0], argv, result);
      }
    } catch (error) {
      throw new StepError(index, call.as, error);
    }
    values.set(call.as, result);
  }
  return result;
}
