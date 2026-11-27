import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { manifestPath } from "./paths.mjs";

export function layerFiles(user = manifestPath(), cwd = process.cwd()) {
  let root = cwd;
  while (!existsSync(join(root, ".git")) && dirname(root) !== root) root = dirname(root);
  const files = [
    ...(existsSync(join(root, ".git")) ? [["repository", join(root, ".sk.json")]] : []),
    ["directory", join(cwd, ".sk.json")],
    ["user", user],
    ["local", join(cwd, ".sk.local.json")],
  ];
  const seen = new Set();
  return files.filter(([, file]) => !seen.has(resolve(file)) && seen.add(resolve(file)));
}

export function manifestLayers(user = manifestPath(), cwd = process.cwd()) {
  return layerFiles(user, cwd)
    .filter(([, file]) => existsSync(file))
    .map(([name, file]) => ({ name, file, value: JSON.parse(readFileSync(file, "utf8")) }));
}

export function codePolicies(layers = manifestLayers()) {
  const policies = new Map();
  for (const { value, file } of layers) {
    for (const [name, next] of Object.entries(value.codeMode ?? {})) {
      if (!next || typeof next !== "object" || Array.isArray(next)) throw Error(`invalid codeMode.${name} in ${file}`);
      for (const key of ["allow", "deny"]) {
        if (next[key] !== undefined && !(Array.isArray(next[key]) && next[key].every((s) => typeof s === "string")))
          throw Error(`${file}: ${name}.${key} must be a list of tool names`);
      }
      if (next.mode !== undefined && !["mcp", "code"].includes(next.mode)) throw Error(`${file}: unknown mode for ${name}`);
      if (next.output !== undefined && !["inline", "file"].includes(next.output)) throw Error(`${file}: unknown output for ${name}`);
      const current = policies.get(name) ?? { deny: [], output: "file" };
      const workflows = new Map(current.workflows);
      if (next.workflows !== undefined && (!next.workflows || typeof next.workflows !== "object" || Array.isArray(next.workflows)))
        throw Error(`${file}: ${name}.workflows must map names to script files`);
      for (const [id, path] of Object.entries(next.workflows ?? {})) {
        if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id) || typeof path !== "string" || !/\.[cm]?[jt]s$/.test(path))
          throw Error(`${file}: invalid workflow ${id}, expected a .ts or .js file`);
        const script = resolve(dirname(file), path);
        if (workflows.has(id) && workflows.get(id) !== script)
          throw Error(`workflow ${name}.${id} is already declared at ${workflows.get(id)}`);
        workflows.set(id, script);
      }
      const allow = current.allow === undefined ? next.allow : current.allow.filter((tool) => !next.allow || next.allow.includes(tool));
      policies.set(name, {
        allow,
        deny: [...new Set([...current.deny, ...(next.deny ?? [])])],
        mode: current.mode ?? next.mode,
        output: next.output ?? current.output,
        ...(workflows.size && { workflows }),
      });
    }
  }
  return policies;
}
