import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isObject } from "./manifest-data.ts";
import { manifestPath } from "./paths.ts";

type LayerName = "repository" | "directory" | "user" | "local";
type LayerFile = [name: LayerName, file: string];
type ManifestLayer = { name: LayerName; file: string; value: unknown };

export type CodePolicy = {
  allow?: string[];
  deny: string[];
  mode?: "mcp" | "code";
  output: "inline" | "file";
  workflows?: Map<string, string>;
};

export function layerFiles(user = manifestPath(), cwd = process.cwd()) {
  let root = cwd;
  while (!existsSync(join(root, ".git")) && dirname(root) !== root) root = dirname(root);
  const files: LayerFile[] = [
    ["directory", join(cwd, ".sk.json")],
    ["user", user],
    ["local", join(cwd, ".sk.local.json")],
  ];
  if (existsSync(join(root, ".git"))) files.unshift(["repository", join(root, ".sk.json")]);
  const seen = new Set<string>();
  return files.filter(([, file]) => !seen.has(resolve(file)) && seen.add(resolve(file)));
}

export function manifestLayers(user = manifestPath(), cwd = process.cwd()): ManifestLayer[] {
  return layerFiles(user, cwd)
    .filter(([, file]) => existsSync(file))
    .map(([name, file]) => ({ name, file, value: JSON.parse(readFileSync(file, "utf8")) }));
}

function toolNames(value: unknown, field: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value) && value.every((name) => typeof name === "string")) return value;
  throw Error(`${field} must be a list of tool names`);
}

export function codePolicies(layers: Pick<ManifestLayer, "value" | "file">[] = manifestLayers()) {
  const policies = new Map<string, CodePolicy>();
  for (const { value, file } of layers) {
    if (!isObject(value)) throw Error(`${file}: the manifest must be an object`);
    if (value.codeMode != null && !isObject(value.codeMode)) throw Error(`${file}: codeMode must map server names to policies`);
    for (const [name, next] of Object.entries(value.codeMode ?? {})) {
      if (!isObject(next)) throw Error(`invalid codeMode.${name} in ${file}`);
      const allow = toolNames(next.allow, `${file}: ${name}.allow`);
      const deny = toolNames(next.deny, `${file}: ${name}.deny`);
      if (next.mode !== undefined && next.mode !== "mcp" && next.mode !== "code") throw Error(`${file}: unknown mode for ${name}`);
      if (next.output !== undefined && next.output !== "inline" && next.output !== "file") throw Error(`${file}: unknown output for ${name}`);
      const current = policies.get(name) ?? { deny: [], output: "file" };
      const workflows = new Map(current.workflows);
      if (next.workflows !== undefined && !isObject(next.workflows))
        throw Error(`${file}: ${name}.workflows must map names to script files`);
      for (const [id, path] of Object.entries(next.workflows ?? {})) {
        if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id) || typeof path !== "string" || !/\.[cm]?[jt]s$/.test(path))
          throw Error(`${file}: invalid workflow ${id}, expected a .ts or .js file`);
        const script = resolve(dirname(file), path);
        if (workflows.has(id) && workflows.get(id) !== script)
          throw Error(`workflow ${name}.${id} is already declared at ${workflows.get(id)}`);
        workflows.set(id, script);
      }
      policies.set(name, {
        allow: current.allow === undefined ? allow : current.allow.filter((tool) => !allow || allow.includes(tool)),
        deny: [...new Set([...current.deny, ...(deny ?? [])])],
        mode: current.mode ?? next.mode,
        output: next.output ?? current.output,
        ...(workflows.size && { workflows }),
      });
    }
  }
  return policies;
}
