import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { manifestPath } from "./paths.mjs";

export function manifestLayers(user = manifestPath(), cwd = process.cwd()) {
  let root = cwd;
  while (!existsSync(join(root, ".git")) && dirname(root) !== root) root = dirname(root);
  const files = [
    ...(existsSync(join(root, ".git")) ? [["repository", join(root, ".sk.json")]] : []),
    ["directory", join(cwd, ".sk.json")],
    ["user", user],
    ["local", join(cwd, ".sk.local.json")],
  ];
  const seen = new Set();
  return files
    .filter(([, file]) => existsSync(file) && !seen.has(resolve(file)) && seen.add(resolve(file)))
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
      const allow = current.allow === undefined ? next.allow : current.allow.filter((tool) => !next.allow || next.allow.includes(tool));
      policies.set(name, {
        allow,
        deny: [...new Set([...current.deny, ...(next.deny ?? [])])],
        mode: current.mode ?? next.mode,
        output: next.output ?? current.output,
      });
    }
  }
  return policies;
}
