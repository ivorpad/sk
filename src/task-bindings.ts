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
  const bindings: Record<string, Binding> = {},
    notes: string[] = [],
    unresolved: string[] = [];
  const scriptParams = new Map<number, string[]>();
  const first = steps[0];
  const input = "tool" in first ? positionalField(schemas.get(first.tool)) : {};
  for (const [i, s] of steps.entries()) {
    const prev = i ? "step" + i : "input";
    let route = prev,
      label: string;
    if ("tool" in s) {
      label = s.tool;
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
          if (i && matches.length !== 1) {
            unresolved.push(
              `step${i + 1}.${arg} needs a binding; available fields: ${fields.map((k) => prev + "." + k).join(", ")}`,
            );
            continue;
          }
          map[arg] = prev + "." + (i ? matches[0] : arg);
        }
        // Preserve optional fields when passing the original input unchanged.
        if (i) bindings[String(i + 1)] = map;
        route = JSON.stringify(map);
      }
    } else if ("script" in s) {
      label = s.script;
      const args = await parameters(s.script, file);
      scriptParams.set(i, args);
      if (i >= 2 && args.length === i) {
        const paths = args.map((_, n) => "step" + (n + 1));
        bindings[String(i + 1)] = paths;
        route = args.map((n, j) => n + " ← " + paths[j]).join(", ");
      }
    } else label = "cli" in s ? s.cli.join(" ") : s.skill;
    notes.push(`step${i + 1}  ${label}  ←  ${route}`);
  }
  return { ...input, bindings, notes, unresolved, scriptParams };
}

// A whole-object path supplies the MCP input. A field map must supply every
// required field before the task can be saved.
export function missingBindings(
  steps: Step[],
  schemas: Map<string, McpTool>,
  bindings: Record<string, Binding>,
  unresolved: string[],
) {
  const missing = new Set(
    unresolved.filter((note) => {
      const index = /^step(\d+)\./.exec(note)?.[1];
      return !index || !Object.hasOwn(bindings, index);
    }),
  );
  for (const [index, binding] of Object.entries(bindings)) {
    const step = steps[Number(index) - 1];
    if (typeof binding === "string" || !step) continue;
    if (Array.isArray(binding)) {
      if ("cli" in step && binding.length !== 1) missing.add("step" + index + ": a CLI step takes one stdin value");
      if ("tool" in step) missing.add("step" + index + ": an MCP tool takes named arguments");
      continue;
    }
    if (!("tool" in step)) continue;
    for (const field of schemas.get(step.tool)?.inputSchema?.required ?? []) {
      if (!Object.hasOwn(binding, field)) missing.add("step" + index + "." + field + " needs a binding");
    }
  }
  return [...missing];
}
