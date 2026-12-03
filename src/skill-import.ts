import { createHash } from "node:crypto";
import { accessSync, constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { library } from "./library.ts";
import { manifestSources, type ManifestSource } from "./manifest-data.ts";
import type { SkillEntry } from "./bundles.ts";
import { dataDir, manifestPath, physicalPath } from "./paths.ts";
import { checkoutPath } from "./source.ts";
import { now } from "./sync.ts";
import { matches, chooseName } from "./skill-names.ts";
import { catalog, ownsPrefix, layers, tilde, type CatalogSkill } from "./sources.ts";
import { searchMultiselect } from "./vendor/skills-ui.ts";
import { runSearchPrompt, searchSkills } from "./vendor/skills-find.ts";
import { shellArg } from "./task-picker.ts";
import { openSkillRepository, parseRepositoryTarget, repositoryHead, type RepositorySkill, type SkillRepository } from "./skill-fetch.ts";

// Where an imported skill came from, as .sk-origin.json beside it records it.
type Origin = { version: 1; skill?: string; subpath?: string; digest?: string }
  & ({ kind: "local"; repo: string; ref: null; commit: null } | { kind: "repo"; repo: string; ref: string; commit: string });
type Journal = { items: { name: string; digest: string | undefined; hadOriginal: boolean }[]; committed?: boolean };
type ImportOptions = {
  targets: string[]; skills: string[]; allPaths: boolean; force: boolean; update: boolean;
  yes?: boolean; dry?: boolean; patches?: boolean; as?: string; ref?: string | null; tier?: string; from?: string;
};
type ImportManifest = { version?: number; skills?: Record<string, SkillEntry>; source?: unknown; sources?: ManifestSource[] };
type Picked = { name: string; path: string; dir: string };
type Planned = { skill: Picked; name: string; dest: string; origin: Origin; stage: string | null; backup: string | null; written: boolean };
const errorCode = (error: unknown) => (error instanceof Error && "code" in error ? error.code : undefined);

const originFile = ".sk-origin.json";
const skillName = /^[a-z0-9][a-z0-9._:-]*$/i;
const readJSON = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const tty = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
const clean = (value: unknown) => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
const localPath = (value: string) => value.startsWith("./") || value.startsWith("../") || value.startsWith("~") || isAbsolute(value);
const repoTarget = (value: string) => /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(value) || /^[^\s/@]+\/[^\s/@]+(?:@[^\s]+)?$/.test(value);

function recoverImport(transaction: string) {
  const file = join(transaction, "journal.json");
  if (!existsSync(file)) return;
  const journal: Journal = readJSON(file);
  if (!Array.isArray(journal.items) || !journal.items.every(item =>
    typeof item.name === "string" && skillName.test(item.name) && typeof item.digest === "string" && /^[a-f0-9]{64}$/.test(item.digest)
    && typeof item.hadOriginal === "boolean")) throw Error("Invalid skill import journal at " + file);
  if (journal.committed) return;
  for (const [index, item] of journal.items.entries()) {
    const backup = join(transaction, "backup-" + index);
    const dest = join(dirname(transaction), item.name);
    if (!existsSync(backup) && item.hadOriginal) continue;
    if (existsSync(dest)) {
      if (existingOrigin(dest)?.digest !== item.digest || importedDigest(dest) !== item.digest)
        throw Error("interrupted import has local edits at " + dest + (existsSync(backup) ? "; original at " + backup : ""));
      rmSync(dest, { recursive: true });
    }
    if (existsSync(backup)) renameSync(backup, dest);
  }
}

function withImportTransaction<T>(directory: string, work: (transaction: string) => T): T {
  const transaction = join(directory, ".sk-import-transaction");
  const deadline = Date.now() + 5_000;
  for (;;) {
    try { mkdirSync(transaction, { mode: 0o700 }); break; }
    catch (error) {
      if (errorCode(error) !== "EEXIST") throw error;
      if (!lstatSync(transaction).isDirectory()) throw Error("Expected an import transaction directory at " + transaction);
      const ownerFile = join(transaction, "owner.json");
      if (existsSync(ownerFile)) {
        const owner = readJSON(ownerFile);
        let alive = true;
        try { process.kill(owner.pid, 0); } catch (error) { if (errorCode(error) === "ESRCH") alive = false; }
        if (!alive) { recoverImport(transaction); rmSync(transaction, { recursive: true }); continue; }
      }
      if (Date.now() >= deadline) throw Error("Skill import is busy. Retry the command.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  writeFileSync(join(transaction, "owner.json"), JSON.stringify({ pid: process.pid }), { mode: 0o600 });
  try { return work(transaction); }
  finally {
    // Keep originals available if the filesystem also refuses rollback.
    if (!readdirSync(transaction).some(name => name.startsWith("backup-"))) rmSync(transaction, { recursive: true, force: true });
  }
}

function safeTarget(target: string | undefined) {
  // A registry hit carries a source or a slug; one with neither names nothing to fetch.
  if (target === undefined) throw Error("the search result names no repository");
  // A page link's query and fragment are the page's (GitLab adds ?ref_type=heads); the URL git clones must have none.
  const repo = parseRepositoryTarget(target).repo;
  if (/^(?:https?|ssh):\/\//i.test(repo)) {
    const url = new URL(repo);
    if ((url.protocol !== "ssh:" && url.username) || url.password || url.search || url.hash) throw Error("use a repository URL without credentials, query parameters, or fragments; configure Git authentication separately");
  }
  return target;
}

export function importedDigest(dir: string) {
  const hash = createHash("sha256");
  function visit(path: string, name: string) {
    const st = lstatSync(path);
    hash.update(JSON.stringify([name, st.mode & 0o777, st.isDirectory() ? "directory" : st.isSymbolicLink() ? "link" : "file"]));
    if (st.isDirectory()) {
      for (const child of readdirSync(path).sort()) if (child !== originFile && child !== ".git") visit(join(path, child), name ? name + "/" + child : child);
    } else if (st.isSymbolicLink()) hash.update(readlinkSync(path));
    else if (st.isFile()) hash.update(readFileSync(path));
    else throw Error("unsupported file in skill: " + path);
  }
  visit(dir, "");
  return hash.digest("hex");
}

function writableDirectory(path: string) {
  let parent = path;
  while (!existsSync(parent) && parent !== dirname(parent)) parent = dirname(parent);
  try { accessSync(parent, constants.W_OK); return statSync(parent).isDirectory(); } catch { return false; }
}

function destination(manifest: ImportManifest | undefined, preferred: string | undefined) {
  const explicit = manifest ? manifestSources(manifest, library) : [];
  const checkouts = [join(dataDir(), "sources"), join(dataDir(), "checkouts"),
    ...explicit.filter(item => item.repo).map(checkoutPath)].map(physicalPath);
  function managed(directory: string) {
    const path = physicalPath(directory);
    return checkouts.some(root => {
      const suffix = relative(root, path);
      return suffix !== ".." && !suffix.startsWith(".." + sep) && !isAbsolute(suffix);
    });
  }
  const writable = explicit.filter(item => item.dir && !item.repo && writableDirectory(tilde(item.dir)) && !managed(tilde(item.dir)));
  const personal = writable.find(item => item.name === "library" || physicalPath(tilde(item.dir!)) === physicalPath(library));
  const source = preferred ? explicit.find(item => item.name === preferred) : personal ?? writable[0];
  if (source?.repo) throw Error(preferred + " is a repository source; choose a local library folder for imports");
  if (preferred && !source && preferred !== "local" && (manifest || preferred !== "library"))
    throw Error("unknown import destination: " + preferred);
  // A source that is not a repository is a folder (manifestSources checks it).
  if (source && !source.dir) throw Error(source.name + " has no folder; choose a local library folder for imports");
  const directory = resolve(source?.dir ? tilde(source.dir) : library);
  if (!writableDirectory(directory)) throw Error("skill library is not writable: " + directory);
  if (managed(directory)) throw Error("sk manages this checkout; choose a local library folder for imports: " + directory);
  if (source) return { directory, source: source.name, sources: explicit };
  let name = preferred ?? "local";
  for (let suffix = 2; explicit.some(item => item.name === name); suffix++) name = "local-" + suffix;
  return { directory, source: name, sources: [...explicit, { name, dir: directory }] };
}

function selectionArgs(source: string, names: string[]) {
  if (names.length === 1 && /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i.test(source) && skillName.test(names[0]))
    return [source + "@" + names[0]];
  return [source, ...names.flatMap(name => ["--skill", name])];
}

async function selectSkills(skills: RepositorySkill[], names: string[], source: string, options: ImportOptions): Promise<RepositorySkill[] | null> {
  const valid = [...new Set(skills.map(skill => skill.name))];
  if (names.length) {
    const missing = names.filter(name => !valid.includes(name));
    if (missing.length) throw Error("unknown --skill " + missing.join(", ") + "; valid skills: " + valid.join(", "));
    return skills.filter(skill => names.includes(skill.name));
  }
  if (skills.length <= 1) return skills;
  if (!tty()) {
    const choices = valid.map(name => ["sk", "add", ...selectionArgs(source, [name]), ...importFlags(options)].map(shellArg).join(" "));
    throw Error("Select a skill from " + clean(source) + "\n" + choices.join("\n"));
  }
  const picked = await searchMultiselect({
    message: "Select skills to install", items: skills.map(skill => ({ value: skill.path, label: clean(skill.name), detail: clean(skill.description ?? ""), group: clean(skill.group ?? "General") })),
    required: true, maxVisible: 20, showDetail: true, showSelectedSummary: false, selectAll: true, selectGroups: true,
  });
  return Array.isArray(picked) ? skills.filter(skill => picked.includes(skill.path)) : null;
}

function parse(args: string[]) {
  const options: ImportOptions = { targets: [], skills: [], allPaths: false, force: false, update: false };
  const valueFlags = new Map<string, "skills" | "as" | "ref" | "tier" | "from">([["--skill", "skills"], ["--as", "as"], ["--ref", "ref"], ["--tier", "tier"], ["--from", "from"]]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (valueFlags.has(arg)) {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw Error(arg + " needs a value");
      const key = valueFlags.get(arg);
      if (key === "skills") options.skills.push(...value.split(",").filter(Boolean)); else if (key) options[key] = value;
    } else if (arg === "--all-paths") options.allPaths = true;
    else if (arg === "--force") options.force = true;
    else if (arg === "--update") options.update = true;
    else if (arg === "--yes" || arg === "-y") options.yes = true;
    else if (arg === "--dry-run") options.dry = true;
    else if (arg === "--patches") options.patches = true;
    else if (arg.startsWith("--")) throw Error("unknown add option " + arg);
    else options.targets.push(arg);
  }
  if (options.targets.length !== 1) throw Error("add an import with one path, repository, or search query");
  if (options.tier && !["always-on", "core", "domain"].includes(options.tier)) throw Error("invalid skill tier " + options.tier);
  if (options.as && !/^[a-z0-9][a-z0-9._:-]*$/i.test(options.as)) throw Error("invalid skill name " + options.as);
  return options;
}

function importFlags({ as, ref, allPaths, tier, from, force }: Partial<ImportOptions>) {
  const flags = [];
  if (as) flags.push("--as", as);
  if (ref) flags.push("--ref", ref);
  if (allPaths) flags.push("--all-paths");
  if (tier) flags.push("--tier", tier);
  if (from) flags.push("--from", from);
  if (force) flags.push("--force");
  return flags;
}

async function registryTarget(query: string, options: ImportOptions) {
  if (tty()) {
    const picked = await runSearchPrompt(query);
    return picked ? { target: safeTarget(picked.source || picked.slug), skill: picked.name } : null;
  }
  const { skills } = await searchSkills(query);
  const commands = skills.map(skill => ["sk", "add", ...selectionArgs(safeTarget(skill.source || skill.slug), [skill.name]), ...importFlags(options)].map(shellArg).join(" "));
  throw Error("Choose a registry skill" + (commands.length ? "\n" + commands.join("\n") : ": no matches for " + clean(query)) + "\nRun sk add " + shellArg(query) + " in a terminal to search.");
}

function sameOrigin(a: Origin, b: Origin) {
  return a.kind === b.kind && a.repo === b.repo && a.subpath === b.subpath;
}

function existingOrigin(dir: string): Origin | null {
  return existsSync(join(dir, originFile)) ? readJSON(join(dir, originFile)) : null;
}

export function needsImport(args: string[], available: CatalogSkill[]) {
  if (args.some(arg => ["--skill", "--as", "--ref", "--all-paths", "--force", "--update"].includes(arg))) return true;
  const flags = [...args];
  for (const flag of ["--tier", "--from"]) {
    const i = flags.indexOf(flag);
    if (i !== -1) flags.splice(i, 2);
  }
  const target = flags[0];
  const local = (value: string) => matches(available, value).length > 0;
  if (flags.length && existsSync(manifestPath()) && flags.every(t => !localPath(t) && !/^(?:https?:|ssh:|git@|file:)/.test(t))) {
    const manifest = readJSON(manifestPath());
    const git = manifestSources(manifest, library).filter(s => s.repo);
    if (git.length && (git.some(s => !existsSync(checkoutPath(s))) || flags.some(t => !local(t)))) {
      const opened = layers(manifest, {}, { dry: true, unattended: false, timeout: 30_000 });
      try {
        const found = catalog(opened, { includeSelf: true, tasks: false });
        available.splice(0, available.length, ...found);
      } finally { for (const source of opened) source.done(); }
    }
  }
  if (flags.length !== 1 || local(target)) return false;
  if (ownsPrefix(target)) return false;
  if (args.includes("--from") && !localPath(target) && !repoTarget(target)) return false;
  return localPath(target) || repoTarget(target) || !existsSync(manifestPath()) || !available.some(skill => skill.name === target);
}

export async function importSkill(args: string[]) {
  const options = parse(args);
  const file = manifestPath();
  const before: ImportManifest | undefined = existsSync(file) ? readJSON(file) : undefined;
  let target = safeTarget(options.targets[0]);
  let previousSelection;
  // A link or a folder: every library copy of its skills, compared and confirmed one by one.
  if (options.update && (repoTarget(target) || localPath(target))) return (await import("./skill-update.ts")).updateFromLink(target, options);
  if (options.update) {
    const found = matches(catalog(undefined, { includeSelf: true }), target, options.from, undefined, false);
    const skill = (await chooseName("update", target, found))?.skill;
    if (!skill) throw Error("no imported skill named " + target);
    const origin = existingOrigin(skill.dir);
    if (!origin) throw Error(target + " has no import origin");
    previousSelection = before?.skills?.[skill.id];
    options.tier ??= previousSelection?.tier;
    options.from ??= previousSelection?.from ?? skill.source;
    target = safeTarget(origin.repo);
    options.ref ??= origin.ref;
    options.skills = [origin.skill ?? skill.name];
    options.as ??= skill.name;
  }
  let repository: SkillRepository | undefined;
  let selected: Picked[];
  let origin: Origin;
  try {
    const disk = resolve(tilde(target));
    if (localPath(target) && existsSync(join(disk, "SKILL.md"))) {
      selected = [{ name: basename(disk), path: ".", dir: disk }];
      if (options.skills.length && !options.skills.includes(selected[0].name)) throw Error("unknown --skill " + options.skills.join(", ") + "; valid skills: " + selected[0].name);
      origin = { version: 1, kind: "local", repo: realpathSync(disk), ref: null, commit: null };
    } else {
      if (!localPath(target) && !repoTarget(target)) {
        if (ownsPrefix(target)) throw Error("no import location for " + target);
        const found = await registryTarget(target, options);
        if (!found) return 0;
        target = found.target;
        options.skills = [found.skill];
      }
      const at = /^([^\s/@]+\/[^\s/@]+)@([^\s]+)$/.exec(target);
      if (at) { target = at[1]; if (!options.skills.length) options.skills = [at[2]]; }
      repository = await openSkillRepository(target, { ref: options.ref ?? undefined, allPaths: options.allPaths });
      const choices = await selectSkills(repository.skills, options.skills, target, options);
      if (!choices) return 0;
      if (!choices.length) throw Error("no published skills in " + clean(target));
      selected = await repository.checkout(choices.map(skill => skill.path));
      origin = { version: 1, kind: "repo", repo: repository.repo, ref: repository.ref, commit: repository.commit };
    }
    if (options.as && selected.length !== 1) throw Error("--as requires one selected skill");
    const into = destination(before, options.from ?? previousSelection?.from);
    const names = new Set();
    const planned = selected.map((skill): Planned => {
      const name = options.as ?? skill.name;
      if (!skillName.test(name)) throw Error("invalid imported skill name " + clean(name));
      if (names.has(name)) throw Error("two selected skills share " + name + "");
      names.add(name);
      const dest = join(into.directory, name);
      const next = { ...origin, skill: skill.name, subpath: skill.path };
      if (existsSync(dest)) {
        const old = existingOrigin(dest);
        if (!old || !sameOrigin(old, next)) throw Error(name + " already exists from a different origin");
        if (old.digest !== importedDigest(dest) && !options.force) throw Error(name + " has local edits; keep them or pass --force to replace them");
      }
      return { skill, name, dest, origin: next, stage: null, backup: null, written: false };
    });
    mkdirSync(into.directory, { recursive: true });
    return withImportTransaction(into.directory, transaction => {
      let installed = false;
      try {
        for (const [index, item] of planned.entries()) {
          item.stage = join(transaction, "stage-" + index);
          if (existsSync(item.dest)) {
            const old = existingOrigin(item.dest);
            if (!old || !sameOrigin(old, item.origin)) throw Error(item.name + " already exists from a different origin");
            if (old.digest !== importedDigest(item.dest) && !options.force) throw Error(item.name + " has local edits; keep them or pass --force to replace them");
          }
          cpSync(item.skill.dir, item.stage, { recursive: true, verbatimSymlinks: true, filter: path => basename(path) !== ".git" && basename(path) !== originFile });
          item.origin.digest = importedDigest(item.stage);
          writeFileSync(join(item.stage, originFile), JSON.stringify(item.origin, null, 2) + "\n", { mode: 0o600 });
        }
        const journal: Journal = { items: planned.map(item => ({ name: item.name, digest: item.origin.digest, hadOriginal: existsSync(item.dest) })) };
        const saveJournal = () => {
          writeFileSync(join(transaction, "journal.tmp"), JSON.stringify(journal), { mode: 0o600 });
          renameSync(join(transaction, "journal.tmp"), join(transaction, "journal.json"));
        };
        saveJournal();
        for (const [index, item] of planned.entries()) {
          if (existsSync(item.dest)) {
            item.backup = join(transaction, "backup-" + index);
            renameSync(item.dest, item.backup);
          }
          if (!item.stage) throw Error(item.name + " was not staged");
          renameSync(item.stage, item.dest);
          item.written = true;
        }
        const after: ImportManifest = structuredClone(before ?? { version: 1, skills: {} });
        after.sources = into.sources;
        delete after.source;
        after.skills ??= {};
        // An import goes into the library and its menus only. It is linked into the agents' own
        // folders, where each session loads it, only when asked with --tier or listed already.
        const imported = catalog([{ name: into.source, root: into.directory, home: into.directory }], { includeSelf: true, tasks: false });
        const ids = new Map(planned.map(item => [item.name, imported.find(s => physicalPath(s.dir) === physicalPath(item.dest))!.id]));
        for (const item of planned) {
          const id = ids.get(item.name)!;
          const tier = options.tier ?? after.skills[id]?.tier;
          if (tier) after.skills[id] = { ...after.skills[id], tier, from: into.source };
        }
        const code = now({ before, after });
        if (code !== 0) return code;
        installed = true;
        journal.committed = true;
        saveJournal();
        console.log("Imported " + planned.map(item => item.name).join(", ") + " into " + into.directory);
        const tiers = new Set(planned.map(item => after.skills?.[ids.get(item.name)!]?.tier));
        for (const group of tiers.size === 1 ? [planned] : planned.map(item => [item])) {
          const names = origin.kind === "repo" ? group.map(item => item.skill.name) : [];
          const tier = after.skills[ids.get(group[0].name)!]?.tier;
          const replay = ["sk", "add", ...selectionArgs(target, names), ...importFlags({
            ...options, tier: options.tier ?? tier, from: options.from && into.source,
          })];
          console.log(replay.map(shellArg).join(" "));
        }
        if (!before) console.log("Run sk setup to put the library in your agents.");
        return 0;
      } finally {
        for (const item of planned) {
          if (item.stage) rmSync(item.stage, { recursive: true, force: true });
          if (installed) {
            if (item.backup) rmSync(item.backup, { recursive: true, force: true });
          } else {
            if (item.written) rmSync(item.dest, { recursive: true, force: true });
            if (item.backup) renameSync(item.backup, item.dest);
          }
        }
      }
    });
  } finally { repository?.cleanup(); }
}

export async function outdated(args: string[]) {
  const json = args.includes("--json");
  const names = args.filter(arg => arg !== "--json");
  if (names.some(arg => arg.startsWith("--"))) throw Error("usage: sk outdated [name...] [--json]");
  const found = catalog(undefined, { includeSelf: true }).flatMap(skill => {
    const origin = existingOrigin(skill.dir);
    return origin?.kind === "repo" && (!names.length || names.includes(skill.name)) ? [{ skill, origin }] : [];
  });
  const missing = names.filter(name => !found.some(item => item.skill.name === name));
  if (missing.length) throw Error("no repository import named " + missing.join(", "));
  const rows = [];
  for (const { skill, origin } of found) {
    const latest = await repositoryHead(origin.repo, origin.ref);
    rows.push({ name: skill.name, current: origin.commit, latest, outdated: latest !== origin.commit, edited: importedDigest(skill.dir) !== origin.digest });
  }
  if (json) console.log(JSON.stringify(rows, null, 2));
  else for (const row of rows) console.log(row.name + " " + (row.outdated ? "outdated" : "up to date") + (row.edited ? " (local edits)" : ""));
  return 0;
}
