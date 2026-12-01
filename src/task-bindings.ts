import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { McpTool } from "./codemode-worker.ts";
import type { Binding, Step } from "./composition.ts";

export function positionalField(tool?: McpTool) {
  const required = tool?.inputSchema?.required ?? [];
  const names = required.length ? required : Object.keys(tool?.inputSchema?.properties ?? {});
  if (names.length !== 1) return {};
  const schema = tool?.inputSchema?.properties?.[names[0]];
  return {
    inputKey: names[0],
    inputType: typeof schema === "object" && schema ? (schema.type as string | undefined) : undefined,
  };
}

async function parameters(script: string, file: string) {
  const [path, member = "default"] = script.split("#");
  const { transform } = await import("esbuild");
  const text = (
    await transform(readFileSync(resolve(dirname(file), path), "utf8"), { loader: /ts$/.test(path) ? "ts" : "js" })
  ).code;
  const id = member.replace(/\$/g, "\\$");
  const pattern =
    member === "default"
      ? /export default (?:async )?(?:function(?:\s+\w+)?\s*)?\(([^)]*)\)/
      : new RegExp("(?:function\\s+" + id + "\\s*|(?:const|let)\\s+" + id + "\\s*=\\s*(?:async\\s*)?)\\(([^)]*)\\)");
  const args =
    pattern
      .exec(text)?.[1]
      .split(",")
      .map((s) => s.trim()) ?? [];
  return args.every((n) => /^[A-Za-z_$][\w$]*$/.test(n)) ? args : [];
}

export async function draftBindings(steps: Step[], schemas: Map<string, McpTool>, file: string) {
  const bindings: Record<string, Binding> = {};
  const scriptParams = new Map<number, string[]>();
  const first = steps[0];
  const input = first && "tool" in first ? positionalField(schemas.get(first.tool)) : {};
  for (const [i, s] of steps.entries()) {
    const prev = i ? "step" + i : "input";
    if ("tool" in s) {
      const required = schemas.get(s.tool)?.inputSchema?.required ?? [];
      const before = steps[i - 1];
      const fields =
        before && "tool" in before ? Object.keys(schemas.get(before.tool)?.outputSchema?.properties ?? {}) : [];
      if (required.length && (!i || fields.length)) {
        const map: Record<string, string> = {};
        for (const arg of required) {
          const matches = fields.includes(arg)
            ? [arg]
            : fields.filter((k) => k.toLowerCase().endsWith(arg.toLowerCase()));
          if (i && matches.length !== 1) continue;
          map[arg] = prev + "." + (i ? matches[0] : arg);
        }
        // Preserve optional fields when passing the original input unchanged.
        if (i) bindings[String(i + 1)] = map;
      }
    } else if ("script" in s) {
      const args = await parameters(s.script, file);
      scriptParams.set(i, args);
      if (i >= 2 && args.length === i) {
        const paths = args.map((_, n) => "step" + (n + 1));
        bindings[String(i + 1)] = paths;
      }
    }
  }
  return { ...input, bindings, scriptParams };
}

// A whole-object path supplies the MCP input. A field map must supply every
// required field before the task can be saved.
export function missingBindings(
  steps: Step[],
  schemas: Map<string, McpTool>,
  bindings: Record<string, Binding>,
) {
  const missing: string[] = [];
  for (const [index, binding] of Object.entries(bindings)) {
    const step = steps[Number(index) - 1];
    if (!step || typeof binding === "string") continue;
    if (Array.isArray(binding)) {
      if ("cli" in step && binding.length !== 1) throw Error("a CLI step takes one stdin value");
      if ("tool" in step) throw Error("an MCP tool takes named arguments");
      continue;
    }
    if (!("tool" in step)) continue;
    for (const field of schemas.get(step.tool)?.inputSchema?.required ?? []) {
      if (!Object.hasOwn(binding, field)) missing.push(step.tool + "." + field + " needs a value");
    }
  }
  return missing;
}
