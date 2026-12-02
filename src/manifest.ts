// sk init, add and remove: the manifest and the agents' hooks, without editing JSON by hand.
import { existsSync, readFileSync } from "node:fs";
import { bundleNames, type SkillEntry } from "./bundles.ts";
import { catalog } from "./sources.ts";
import { manifestPath } from "./paths.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";
import { installHooks } from "./hook-install.ts";
import { installRecord } from "./telemetry.ts";
import { now } from "./sync.ts";
import { requireRepositoryGit } from "./source.ts";
import { importSkill, needsImport } from "./skill-import.ts";
export { outdated } from "./skill-import.ts";

import { tiers, isTier } from "./manifest-data.ts";

type SourceEntry = { name: string; repo?: string; dir?: string; ref?: string; branch?: string };
// The parts of the manifest init, add and remove change; the rest is carried as it is.
export type EditableManifest = {
  version?: number;
  skills?: Record<string, SkillEntry>;
  bundles?: Record<string, SkillEntry>;
  source?: Omit<SourceEntry, "name">;
  sources?: SourceEntry[];
};
type Change = (skills: Record<string, SkillEntry>, manifest: EditableManifest) => string | number;

function fail(message: string) {
  process.stderr.write(`sk: ${message}\n`);
  return 2;
}

const read = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : undefined;

// A flag's value, removed from args. Undefined when the flag is absent.
function take(args: string[], flag: string) {
  const i = args.indexOf(flag);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value === undefined || value.startsWith("--") ? null : value;
}

// init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]
// With --repo or --dir it adds that source, or updates the one of that name.
// The first source is the team's; later ones only add.
export function init(args: string[]) {
  args = [...args];
  const repo = take(args, "--repo");
  const dir = take(args, "--dir");
  const ref = take(args, "--ref") ?? take(args, "--branch");
  const name = take(args, "--name");
  const withHooks = args.includes("--hooks");
  const rest = args.filter((a) => a !== "--hooks");
  if ([repo, dir, ref, name].includes(null) || rest.length > 0 || (repo && dir)) {
    return fail("usage: init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]");
  }
  if (repo) requireRepositoryGit();
  const file = manifestPath();
  const text = read(file);
  const manifest: EditableManifest = text === undefined ? { version: 1, skills: {} } : JSON.parse(text);
  const before = JSON.stringify(manifest);
  if (repo || dir || ref) {
    // An earlier manifest's single "source" becomes the first of "sources".
    manifest.sources ??= manifest.source ? [{ name: "team", ...manifest.source }] : [];
    delete manifest.source;
    const called = name ?? (manifest.sources.length === 0 || !(repo || dir) ? (manifest.sources[0]?.name ?? "team") : repo ? "personal" : "local");
    let source = manifest.sources.find((s) => s.name === called);
    if (!source) manifest.sources.push((source = { name: called }));
    if (repo) Object.assign(source, { repo });
    if (dir) Object.assign(source, { dir });
    if (ref) Object.assign(source, { ref });
    if (ref) delete source.branch;
    if (!source.repo && !source.dir) return fail(`source ${called} needs --repo or --dir`);
  }
  if (text === undefined || JSON.stringify(manifest) !== before) {
    withManifestLock(file, (target) => {
      if (read(target) !== text) throw Error("Manifest changed during init. Retry sk init for " + file);
      writeManifest(target, manifest, { createMode: 0o666 });
    });
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);

  if (withHooks && installHooks() !== 0) return 2;
  console.log("Next: sk add <skill name>...");
  return 0;
}

// Sync against a proposed selection. A failed install has no manifest write to undo.
function edit(change: Change, { create = false } = {}) {
  const file = manifestPath();
  if (!existsSync(file) && !create) return fail(`no manifest at ${file}; run: sk init`);
  const text = read(file);
  const before: EditableManifest | undefined = text === undefined ? undefined : JSON.parse(text);
  const manifest: EditableManifest = structuredClone(before ?? { version: 1, skills: {} });
  manifest.skills ??= {};
  const previous = new Set(Object.keys(manifest.skills));
  const beforeBundles = new Set(Object.keys(manifest.bundles ?? {}));
  const said = change(manifest.skills, manifest);
  if (typeof said === "number") return said;
  const code = now({ before, after: manifest });
  if (code !== 0) {
    process.stderr.write(read(file) === text
      ? "sk: the manifest is back as it was\n"
      : "sk: the requested skill changes were not saved\n");
    return code;
  }
  for (const name of Object.keys(manifest.skills)) if (!previous.has(name)) installRecord(name, "add");
  for (const name of previous) if (!Object.hasOwn(manifest.skills, name)) installRecord(name, "remove");
  for (const name of Object.keys(manifest.bundles ?? {})) if (!beforeBundles.has(name)) installRecord(name, "add");
  for (const name of beforeBundles) if (!Object.hasOwn(manifest.bundles ?? {}, name)) installRecord(name, "remove");
  console.log(said);
  if (!before) console.log("Run sk setup to put the library in your agents.");
  return 0;
}

// add <name>... [--tier always-on|core|domain] [--from <source>]
export async function add(args: string[]) {
  const bundles = bundleNames();
  const available = catalog(undefined, { includeSelf: true });
  if (needsImport(args, bundles, available)) return importSkill(args);
  args = [...args];
  const tier = take(args, "--tier") ?? "core";
  const from = take(args, "--from");
  if (!isTier(tier) || from === null || args.length === 0 || args.some((a) => a.startsWith("--"))) {
    return fail(`usage: add <skill name>... [--tier ${tiers.join("|")}] [--from <source>]`);
  }
  return edit((skills, manifest) => {
    for (const target of args) {
      const local = target.includes("/") ? available.find(skill => skill.path === target) : undefined;
      const name = local?.name ?? target;
      const table = bundles.has(name) ? (manifest.bundles ??= {}) : skills;
      Object.defineProperty(table, name, {value:{ ...table[name], tier, ...(local && { path: local.path }), ...(from && { from }) }, writable:true, configurable:true, enumerable:true});
      if (local) console.log("Using local " + target + "; for the repository use https://github.com/" + target);
    }
    return `Added ${args.join(", ")} as ${tier}${from ? ` from ${from}` : ""}`;
  }, { create: true });
}

// remove <name>...
export function remove(args: string[]) {
  if (args.length === 0 || args.some((a) => a.startsWith("--"))) return fail("usage: remove <skill name>...");
  return edit((skills, manifest) => {
    const absent = args.filter((name) => !Object.hasOwn(skills,name) && !Object.hasOwn(manifest.bundles ?? {},name));
    if (absent.length > 0) return fail(`${absent.join(", ")} not in your manifest; a skill a source lists for everyone is removed in that source`);
    for (const name of args) { delete skills[name]; if (manifest.bundles) delete manifest.bundles[name]; }
    return `Removed ${args.join(", ")}`;
  });
}
