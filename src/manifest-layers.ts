import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isObject } from "./manifest-data.ts";
import { manifestPath } from "./paths.ts";

type LayerName = "repository" | "directory" | "user" | "local";
type LayerFile = [name: LayerName, file: string];
type ManifestLayer = { name: LayerName; file: string; value: unknown };

export type NpmPin = { package: string; version: string; executable?: string; args?: string[] };
export const validPackage = (name: unknown): name is string =>
  typeof name === "string" && name.length <= 214 && /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name);
export const validVersion = (value: unknown): value is string =>
  typeof value === "string" && /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/.test(value);
export type CodeWorkflow = ({ file: string; tool?: never } | { file?: never; tool: string }) & { servers: string[]; picker?: string | false; description?: string };

export function validMcpName(name: unknown): name is string {
  return typeof name === "string" && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(name);
}

export type CodePolicy = {
  npm?: NpmPin;
  allow?: string[];
  deny: string[];
  mode?: "mcp" | "code";
  output: "inline" | "file";
  workflows?: Map<string, CodeWorkflow>;
  // argv that prints a bearer token for an HTTP server; run without a shell, never stored.
  tokenCommand?: string[];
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
  return files.filter(([, file]) => {
    const target = existsSync(file) ? realpathSync(file) : resolve(file);
    if (seen.has(target)) return false;
    seen.add(target);
    return true;
  });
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
      let npm = current.npm;
      if (next.npm !== undefined) {
        if (!isObject(next.npm) || !validPackage(next.npm.package) || !validVersion(next.npm.version))
          throw Error(`${file}: ${name}.npm needs a package and an exact version`);
        if (npm && (npm.package !== next.npm.package || npm.version !== next.npm.version))
          throw Error(`conflicting npm pins for ${name} in ${file}`);
        const { executable, args } = next.npm;
        if (executable !== undefined && !validMcpName(executable) || args !== undefined && (!Array.isArray(args) || !args.every(v => typeof v === "string")))
          throw Error(`${file}: invalid npm launch settings for ${name}`);
        if (npm && (npm.executable !== executable || JSON.stringify(npm.args ?? []) !== JSON.stringify(args ?? []))) throw Error(`conflicting npm launch settings for ${name}`);
        npm = { package: next.npm.package, version: next.npm.version, ...(executable && { executable }), ...(args && { args }) };
      }
      const tokenCommand = (next.tokenCommand === undefined ? current.tokenCommand : next.tokenCommand) as string[] | undefined;
      if (next.tokenCommand !== undefined && (!Array.isArray(next.tokenCommand) || !next.tokenCommand.length || !next.tokenCommand.every(v => typeof v === "string") || !next.tokenCommand[0]))
        throw Error(`${file}: ${name}.tokenCommand must be a command and its arguments, as a list of strings`);
      const workflows = new Map(current.workflows);
      if (next.workflows !== undefined && !isObject(next.workflows))
        throw Error(`${file}: ${name}.workflows must map names to script files`);
      for (const [id, workflow] of Object.entries(next.workflows ?? {})) {
        const path = isObject(workflow) ? workflow.file : workflow;
        const tool = isObject(workflow) ? workflow.tool : undefined;
        const script = typeof path === "string" && /\.[cm]?[jt]s$/.test(path) ? resolve(dirname(file), path) : undefined;
        if (!validMcpName(id) || !(tool === undefined ? script : validMcpName(tool) && path === undefined))
          throw Error(`${file}: invalid workflow ${id}, expected a script file or MCP tool`);
        const others = isObject(workflow) ? workflow.servers : undefined;
        if (others !== undefined && (!Array.isArray(others) || !others.every(validMcpName)))
          throw Error(`${file}: workflow ${id}.servers must be a list of MCP server names`);
        const servers = [...new Set<string>([name, ...(others ?? [])])];
        const picker = isObject(workflow) ? workflow.picker : undefined;
        const description = isObject(workflow) ? workflow.description : undefined;
        if (picker !== undefined && picker !== false && !validMcpName(picker)) throw Error(`${file}: invalid picker name for ${name}.${id}`);
        if (description !== undefined && (typeof description !== "string" || !description.trim()))
          throw Error(`${file}: invalid description for ${name}.${id}`);
        if (!validMcpName(name)) throw Error(`${file}: invalid MCP server name ${name}`);
        if (tool !== undefined && servers.length > 1) throw Error(`${file}: a tool workflow uses a single server`);
        const previous = workflows.get(id);
        if (previous && (previous.file !== script || previous.tool !== tool || (picker !== undefined && (previous.picker ?? id) !== picker) || previous.servers.length !== servers.length || servers.some(s => !previous.servers.includes(s))))
          throw Error(`workflow ${name}.${id} is already declared at ${previous.file} with servers ${previous.servers.join(",")}`);
        workflows.set(id, { ...previous, ...(script ? { file: script, tool: undefined } : { tool: tool as string, file: undefined }), servers, ...(picker !== undefined && { picker }), ...(description && { description }) });
      }
      policies.set(name, {
        ...(npm && { npm }),
        allow: current.allow === undefined ? allow : current.allow.filter((tool) => !allow || allow.includes(tool)),
        deny: [...new Set([...current.deny, ...(deny ?? [])])],
        mode: current.mode ?? next.mode,
        output: next.output ?? current.output,
        ...(workflows.size && { workflows }),
        ...(tokenCommand && { tokenCommand }),
      });
    }
  }
  return policies;
}
