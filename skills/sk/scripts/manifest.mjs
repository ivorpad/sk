// sk init, add and remove: the manifest and the agents' hooks, without editing JSON by hand.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { bundleNames } from "./bundles.mjs";
import { manifestPath } from "./paths.mjs";
import { installHooks } from "./hook-install.mjs";
import { installRecord } from "./telemetry.mjs";
import { now } from "./sync.mjs";

const TIERS = ["always-on", "core", "domain"];

function fail(message) {
  process.stderr.write(`sk: ${message}\n`);
  return 2;
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  // Through a link, so a manifest kept in a dotfiles folder stays a link.
  const target = existsSync(file) ? realpathSync(file) : file;
  writeFileSync(`${target}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${target}.tmp`, target);
}

// A flag's value, removed from args. Undefined when the flag is absent.
function take(args, flag) {
  const i = args.indexOf(flag);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value === undefined || value.startsWith("--") ? null : value;
}

// init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]
// With --repo or --dir it adds that source, or updates the one of that name.
// The first source is the team's; later ones only add.
export function init(args) {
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
  const file = manifestPath();
  const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { version: 1, skills: {} };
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
  if (!existsSync(file) || JSON.stringify(manifest) !== before) {
    writeJson(file, manifest);
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);

  if (withHooks && installHooks() !== 0) return 2;
  console.log("Next: sk add <skill name>...");
  return 0;
}

// Changes the manifest's skill list and installs the result in every agent's
// folder at once. If the new list cannot be installed, the manifest goes back
// to what it was.
function edit(change) {
  const file = manifestPath();
  if (!existsSync(file)) return fail(`no manifest at ${file}; run: sk init`);
  const text = readFileSync(file, "utf8");
  const manifest = JSON.parse(text);
  manifest.skills ??= {};
  const previous = new Set(Object.keys(manifest.skills));
  const beforeBundles = new Set(Object.keys(manifest.bundles ?? {}));
  const said = change(manifest.skills, manifest);
  if (typeof said === "number") return said;
  writeJson(file, manifest);
  const code = now();
  if (code !== 0) {
    writeFileSync(realpathSync(file), text);
    process.stderr.write(`sk: the manifest is back as it was\n`);
    return code;
  }
  for (const name of Object.keys(manifest.skills)) if (!previous.has(name)) installRecord(name, "add");
  for (const name of previous) if (!Object.hasOwn(manifest.skills, name)) installRecord(name, "remove");
  for (const name of Object.keys(manifest.bundles ?? {})) if (!beforeBundles.has(name)) installRecord(name, "add");
  for (const name of beforeBundles) if (!Object.hasOwn(manifest.bundles ?? {}, name)) installRecord(name, "remove");
  console.log(said);
  return 0;
}

// add <name>... [--tier always-on|core|domain] [--from <source>]
export function add(args) {
  args = [...args];
  const tier = take(args, "--tier") ?? "core";
  const from = take(args, "--from");
  if (!TIERS.includes(tier) || from === null || args.length === 0 || args.some((a) => a.startsWith("--"))) {
    return fail(`usage: add <skill name>... [--tier ${TIERS.join("|")}] [--from <source>]`);
  }
  const bundles = bundleNames();
  return edit((skills, manifest) => {
    for (const name of args) {
      const table = bundles.has(name) ? (manifest.bundles ??= {}) : skills;
      Object.defineProperty(table, name, {value:{ ...table[name], tier, ...(from && { from }) }, writable:true, configurable:true, enumerable:true});
    }
    return `Added ${args.join(", ")} as ${tier}${from ? ` from ${from}` : ""}`;
  });
}

// remove <name>...
export function remove(args) {
  if (args.length === 0 || args.some((a) => a.startsWith("--"))) return fail("usage: remove <skill name>...");
  return edit((skills, manifest) => {
    const absent = args.filter((name) => !Object.hasOwn(skills,name) && !Object.hasOwn(manifest.bundles ?? {},name));
    if (absent.length > 0) return fail(`${absent.join(", ")} not in your manifest; a skill a source lists for everyone is removed in that source`);
    for (const name of args) { delete skills[name]; if (manifest.bundles) delete manifest.bundles[name]; }
    return `Removed ${args.join(", ")}`;
  });
}
