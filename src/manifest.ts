// sk init, add and remove: the manifest and the agents' hooks, without editing JSON by hand.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { SkillEntry } from "./bundles.ts";
import { chooseName, matches, type NameMatch } from "./skill-names.ts";
import { catalog, ownsPrefix, sourceEntries } from "./sources.ts";
import { dataDir, manifestPath } from "./paths.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";
import { installHooks } from "./hook-install.ts";
import { installRecord, sourceRecords } from "./telemetry.ts";
import { confirm } from "@clack/prompts";
import { now } from "./sync.ts";
import { checkoutPath, requireRepositoryGit } from "./source.ts";
import { importSkill, needsImport } from "./skill-import.ts";
export { outdated } from "./skill-import.ts";

import { tiers, isTier } from "./manifest-data.ts";

type SourceEntry = { name: string; repo?: string; dir?: string; ref?: string; branch?: string; path?: string };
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

// source list | add <name> --repo <url> [--ref <ref>] | add <name> --dir <folder> | remove <name>
export async function source(args: string[]) {
  const [verb, name, ...rest] = args;
  if (verb === "list" && args.length === 1) return listSources();
  if (verb === "add" && name && SOURCE_NAME.test(name) && name !== "library") {
    const repo = take(rest, "--repo"), dir = take(rest, "--dir"), ref = take(rest, "--ref");
    if (rest.length === 0 && Boolean(repo) !== Boolean(dir) && ref !== null && !(dir && ref)) return addSource({ name, ...(repo ? { repo } : { dir: resolve(dir!) }), ...(ref ? { ref } : {}) });
  }
  if (verb === "remove" && name && rest.length === 0) return removeSource(name);
  return fail("usage: source list | add <name> --repo <git url> [--ref <branch or tag>] | add <name> --dir <folder> | remove <name>");
}
const SOURCE_NAME = /^[a-z][a-z0-9-]{0,39}$/;

// Adding the same source again changes nothing. A different source under a taken name is refused, so nothing is replaced unseen.
function addSource(entry: SourceEntry) {
  if (entry.repo) requireRepositoryGit();
  const said = `Added source ${entry.name}: its skills are listed as ${entry.name}:<group>:<skill>`;
  return edit((_skills, manifest) => {
    // An earlier manifest's single "source" becomes the first of "sources", as init does.
    manifest.sources ??= manifest.source ? [{ name: "team", ...manifest.source }] : [];
    delete manifest.source;
    const taken = manifest.sources.find(s => s.name === entry.name);
    if (taken) return isDeepStrictEqual(taken, entry) ? said : fail(`a source named ${entry.name} already exists; sk source remove ${entry.name} first`);
    manifest.sources.push(entry);
    return said;
  }, { create: true });
}

function listSources() {
  const counts = new Map<string, number>();
  for (const s of catalog(undefined, { tasks: false })) counts.set(s.source, (counts.get(s.source) ?? 0) + 1);
  for (const s of sourceEntries()) {
    const from = s.repo ? `${s.repo}${s.ref ?? s.branch ? "#" + (s.ref ?? s.branch) : ""}` : s.home;
    console.log(`${s.name}\t${counts.get(s.name) ?? 0} skills\t${from}`);
  }
  return 0;
}

// Takes the source out of the manifest with every skill and bundle chosen from it, then syncs:
// its menu entries and links leave every agent, open MCP sessions get list_changed from the
// folder scan, and a checkout sk made for it is deleted. The source's own folder or repository stays.
async function removeSource(name: string) {
  if (name === "library") return fail("library is your own skills folder (SKILLS_HOME), not a source sk can remove");
  const text = read(manifestPath());
  const entry = text === undefined ? undefined : (JSON.parse(text) as EditableManifest).sources?.find(s => s.name === name);
  if (!entry) return fail(`no source named ${name}; sk source list shows the sources`);
  const checkout = entry.repo ? checkoutPath(entry) : null;
  const code = edit((skills, manifest) => {
    manifest.sources = manifest.sources?.filter(s => s.name !== name);
    if (!manifest.sources?.length) delete manifest.sources;
    for (const table of [skills, manifest.bundles ?? {}])
      for (const [key, chosen] of Object.entries(table)) if (key.startsWith(name + ":") || chosen.from === name) delete table[key];
    return `Removed source ${name}`;
  });
  if (code !== 0) return code;
  if (checkout && checkout.startsWith(dataDir() + "/") && existsSync(checkout)) rmSync(checkout, { recursive: true, force: true });
  // Its usage records are history the person may still want, so only a yes in a terminal deletes them.
  const records = sourceRecords(name);
  if (!records.count) return 0;
  const yes = process.stdin.isTTY && process.stdout.isTTY &&
    await confirm({ message: `Delete the ${records.count} usage records about ${name}'s skills from ${records.file}? Copies sent to a collector stay there`, initialValue: false }) === true;
  if (yes) records.forget();
  console.log(yes ? `Deleted ${records.count} usage records about ${name}'s skills` : `Kept ${records.count} usage records about ${name}'s skills in ${records.file}`);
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
  const said = change(manifest.skills, manifest);
  if (typeof said === "number") return said;
  const code = now({ before, after: manifest });
  if (code !== 0) {
    process.stderr.write(read(file) === text
      ? "sk: the manifest is back as it was\n"
      : "sk: the requested skill changes were not saved\n");
    return code;
  }
  const available = catalog(undefined, { includeSelf: true, tasks: false });
  const selected = (value?: EditableManifest) => new Set([value?.skills, value?.bundles].flatMap(table =>
    Object.entries(table ?? {}).map(([key, entry]) => {
      const hits = matches(available, key, entry.from, entry.path);
      return hits.length === 1 ? hits[0].name : key;
    })));
  const previous = selected(before), current = selected(manifest);
  for (const id of current) if (!previous.has(id)) installRecord(id, "add");
  for (const id of previous) if (!current.has(id)) installRecord(id, "remove");
  console.log(said);
  if (!before) console.log("Run sk setup to put the library in your agents.");
  return 0;
}

// add <name>... [--tier always-on|core|domain] [--from <source>]
export async function add(args: string[]) {
  const available = catalog(undefined, { includeSelf: true, tasks: false });
  if (needsImport(args, available)) return importSkill(args);
  args = [...args];
  const tier = take(args, "--tier") ?? "core";
  const from = take(args, "--from");
  if (!isTier(tier) || from === null || args.length === 0 || args.some((a) => a.startsWith("--"))) {
    return fail(`usage: add <skill name>... [--tier ${tiers.join("|")}] [--from <source>]`);
  }
  const choices: { input: string; hit?: NameMatch }[] = [];
  for (const input of args) {
    const hit = await chooseName("add", input, matches(available, input, from ?? undefined));
    if (!hit && ownsPrefix(input))
      return fail("no skill or bundle named " + input);
    choices.push({ input, hit });
  }
  return edit((skills, manifest) => {
    for (const { input, hit } of choices) {
      const name = hit?.name ?? input;
      const table = hit?.bundle ? (manifest.bundles ??= {}) : skills;
      const path = input.includes("/") ? hit?.skill.path : undefined;
      if (path) console.log("Using local " + input + "; for the repository use https://github.com/" + input);
      const legacy = hit && Object.keys(table).find(k => {
        if (k === name) return false;
        const entry = table[k];
        const candidates = matches(available, k, entry.from, entry.path);
        return candidates.length === 1 && candidates[0].name === name;
      });
      const old = Object.hasOwn(table, name) ? table[name] : legacy ? table[legacy] : {};
      if (legacy) delete table[legacy];
      if (from && input !== name && Object.hasOwn(table, input) && !table[input].from && matches(available, input).length > 1) delete table[input];
      Object.defineProperty(table, name, { value: { ...old, tier, ...(path && {path}), ...(from && {from}) }, enumerable: true, configurable: true, writable: true });
    }
    return "Added " + choices.map(c => c.hit?.name ?? c.input).join(", ") + " as " + tier;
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
