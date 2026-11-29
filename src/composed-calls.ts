import { isObject } from "./manifest-data.ts";
import { validMcpName } from "./manifest-layers.ts";

export type Source =
  | { from: string; firstLabel?: string; afterWord?: string }
  | { literal: unknown };
export type Call =
  | { as: string; tool: string; args: Record<string, Source> }
  | { as: string; cli: string[]; stdin: Source };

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

// Each reference is checked before its result name enters the scope.
export function readCalls(rows: unknown[]): Call[] {
  const available = new Set(["input"]);
  return rows.map(row => {
    if (!isObject(row) || !validMcpName(row.as) || available.has(row.as)) throw Error("invalid or duplicate call result name");
    let call: Call;
    if (Object.keys(row).length === 3 && typeof row.tool === "string" && isObject(row.args)) {
      const args = Object.fromEntries(Object.entries(row.args).map(([key, value]) => [key, readSource(value, available)]));
      call = { as: row.as, tool: row.tool, args };
    } else if (Object.keys(row).length === 3 && Array.isArray(row.cli) && row.cli.length && row.cli[0] &&
        row.cli.every(arg => typeof arg === "string" && !arg.includes("\0"))) {
      call = { as: row.as, cli: row.cli, stdin: readSource(row.stdin, available) };
    } else throw Error("a named call needs a tool and arguments, or a CLI and stdin");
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

export async function runCalls(
  calls: Call[], input: unknown,
  tool: (ref: string, args: unknown) => Promise<unknown>,
  cli: (argv: string[], stdin: unknown) => unknown,
) {
  const values = new Map<string, unknown>([["input", input]]);
  let result: unknown;
  for (const call of calls) {
    if ("tool" in call) {
      const args = Object.fromEntries(Object.entries(call.args).map(([name, source]) => [name, argument(source, values)]));
      result = await tool(call.tool, args);
    } else result = await cli(call.cli, argument(call.stdin, values));
    values.set(call.as, result);
  }
  return result;
}
