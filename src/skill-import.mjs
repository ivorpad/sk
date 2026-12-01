import { createHash } from "node:crypto";
import { accessSync, constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { library } from "./library.ts";
import { manifestSources } from "./manifest-data.ts";
import { manifestPath } from "./paths.ts";
import { now } from "./sync.mjs";
import { catalog, layers, tilde } from "./sources.mjs";
import { searchMultiselect } from "./vendor/skills-ui.mjs";
import { runSearchPrompt, searchSkills } from "./vendor/skills-find.mjs";
import { shellArg } from "./task-picker.ts";
import { openSkillRepository, repositoryHead } from "./skill-fetch.ts";

const originFile = ".sk-origin.json";
const skillName = /^[a-z0-9][a-z0-9._:-]*$/i;
const readJSON = file => JSON.parse(readFileSync(file, "utf8"));
const tty = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
const clean = value => stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
const localPath = value => value.startsWith("./") || value.startsWith("../") || value.startsWith("~") || isAbsolute(value);
const repoTarget = value => /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(value) || /^[^\s/@]+\/[^\s/@]+(?:@[^\s]+)?$/.test(value);

function recoverImport(transaction) {
  const file = join(transaction, "journal.json");
  if (!existsSync(file)) return;
  const journal = readJSON(file);
  if (!Array.isArray(journal.items) || !journal.items.every(item =>
    typeof item.name === "string" && skillName.test(item.name) && /^[a-f0-9]{64}$/.test(item.digest)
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

function withImportTransaction(directory, work) {
  const transaction = join(directory, ".sk-import-transaction");
  const deadline = Date.now() + 5_000;
  for (;;) {
    try { mkdirSync(transaction, { mode: 0o700 }); break; }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (!lstatSync(transaction).isDirectory()) throw Error("Expected an import transaction directory at " + transaction);
      const ownerFile = join(transaction, "owner.json");
      if (existsSync(ownerFile)) {
        const owner = readJSON(ownerFile);
        let alive = true;
        try { process.kill(owner.pid, 0); } catch (error) { if (error.code === "ESRCH") alive = false; }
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

function safeTarget(target) {
  if (/^(?:https?|ssh):\/\//i.test(target)) {
    const url = new URL(target);
    if ((url.protocol !== "ssh:" && url.username) || url.password || url.search || url.hash) throw Error("use a repository URL without credentials, query parameters, or fragments; configure Git authentication separately");
  }
  return target;
}

export function importedDigest(dir) {
  const hash = createHash("sha256");
  function visit(path, name) {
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

function writableDirectory(path) {
  let parent = path;
  while (!existsSync(parent) && parent !== dirname(parent)) parent = dirname(parent);
  try { accessSync(parent, constants.W_OK); return statSync(parent).isDirectory(); } catch { return false; }
}

function inGitCheckout(path) {
  let parent = resolve(path);
  const missing = [];
  while (!existsSync(parent) && parent !== dirname(parent)) { missing.unshift(basename(parent)); parent = dirname(parent); }
  parent = join(realpathSync(parent), ...missing);
  while (parent !== dirname(parent)) {
    if (existsSync(join(parent, ".git"))) return true;
    parent = dirname(parent);
  }
  return existsSync(join(parent, ".git"));
}

function destination(manifest, preferred) {
  const sources = manifestSources(manifest ?? {}, library);
  const eligible = sources.filter(item => item.dir && !item.repo && writableDirectory(tilde(item.dir)) && !inGitCheckout(tilde(item.dir)));
  let source = eligible.find(item => item.name === preferred) ?? eligible[0];
  const explicit = manifest ? manifestSources(manifest, library) : [];
  if (source && explicit.some(item => item.name === source.name)) return { directory: resolve(tilde(source.dir)), source: source.name, sources: explicit };
  const directory = source ? resolve(tilde(source.dir)) : resolve(library);
  if (!writableDirectory(directory)) throw Error("skill library is not writable: " + directory);
  if (inGitCheckout(directory)) throw Error("choose a writable directory source outside a Git checkout before importing skills");
  const existing = explicit.find(item => item.dir && resolve(tilde(item.dir)) === directory && !item.repo);
  if (existing) return { directory, source: existing.name, sources: explicit };
  let name = "local";
  for (let suffix = 2; explicit.some(item => item.name === name); suffix++) name = "local-" + suffix;
  return { directory, source: name, sources: [...explicit, { name, dir: directory }] };
}

function selectionArgs(source, names) {
  if (names.length === 1 && /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i.test(source) && skillName.test(names[0]))
    return [source + "@" + names[0]];
  return [source, ...names.flatMap(name => ["--skill", name])];
}

async function selectSkills(skills, names, source, options) {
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

function parse(args) {
  const options = { targets: [], skills: [], allPaths: false, force: false, update: false };
  const valueFlags = new Map([["--skill", "skills"], ["--as", "as"], ["--ref", "ref"], ["--tier", "tier"], ["--from", "from"]]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (valueFlags.has(arg)) {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw Error(arg + " needs a value");
      const key = valueFlags.get(arg);
      if (key === "skills") options.skills.push(...value.split(",").filter(Boolean)); else options[key] = value;
    } else if (arg === "--all-paths") options.allPaths = true;
    else if (arg === "--force") options.force = true;
    else if (arg === "--update") options.update = true;
    else if (arg === "--yes" || arg === "-y") options.yes = true;
    else if (arg.startsWith("--")) throw Error("unknown add option " + arg);
    else options.targets.push(arg);
  }
  if (options.targets.length !== 1) throw Error("add an import with one path, repository, or search query");
  if (options.tier && !["always-on", "core", "domain"].includes(options.tier)) throw Error("invalid skill tier " + options.tier);
  if (options.as && !/^[a-z0-9][a-z0-9._:-]*$/i.test(options.as)) throw Error("invalid skill name " + options.as);
  return options;
}

function importFlags({ as, ref, allPaths, tier, from, force }) {
  const flags = [];
  if (as) flags.push("--as", as);
  if (ref) flags.push("--ref", ref);
  if (allPaths) flags.push("--all-paths");
  if (tier) flags.push("--tier", tier);
  if (from) flags.push("--from", from);
  if (force) flags.push("--force");
  return flags;
}

async function registryTarget(query, options) {
  if (tty()) {
    const picked = await runSearchPrompt(query);
    return picked ? { target: safeTarget(picked.source || picked.slug), skill: picked.name } : null;
  }
  const { skills } = await searchSkills(query);
  const commands = skills.map(skill => ["sk", "add", ...selectionArgs(safeTarget(skill.source || skill.slug), [skill.name]), ...importFlags(options)].map(shellArg).join(" "));
  throw Error("Choose a registry skill" + (commands.length ? "\n" + commands.join("\n") : ": no matches for " + clean(query)) + "\nRun sk add " + shellArg(query) + " in a terminal to search.");
}

function sameOrigin(a, b) {
  return a.kind === b.kind && a.repo === b.repo && a.subpath === b.subpath;
}

function existingOrigin(dir) {
  return existsSync(join(dir, originFile)) ? readJSON(join(dir, originFile)) : null;
}

export function needsImport(args, bundles, available = catalog(undefined, { includeSelf: true })) {
  if (args.some(arg => ["--skill", "--as", "--ref", "--all-paths", "--force", "--update"].includes(arg))) return true;
  const flags = [...args];
  for (const flag of ["--tier", "--from"]) {
    const i = flags.indexOf(flag);
    if (i !== -1) flags.splice(i, 2);
  }
  if (flags.length !== 1) return false;
  const target = flags[0];
  if (bundles.has(target) || available.some(skill => [skill.name, skill.title, skill.path].includes(target))) return false;
  if (!localPath(target) && !/^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(target) && existsSync(manifestPath())) {
    const manifest = readJSON(manifestPath());
    if (manifestSources(manifest, library).some(source => source.repo)) {
      const opened = layers(manifest, {}, { dry: true, unattended: false, timeout: 30_000 });
      try {
        const found = catalog(opened.map(source => source.root), { includeSelf: true });
        available.push(...found);
        for (const skill of found) if (skill.bundle) bundles.add(skill.bundle);
        if (bundles.has(target) || found.some(skill => [skill.name, skill.title, skill.path].includes(target))) return false;
      } finally { for (const source of opened) source.done(); }
    }
  }
  if (args.includes("--from") && !localPath(target) && !repoTarget(target)) return false;
  return localPath(target) || repoTarget(target) || !existsSync(manifestPath()) || !available.some(skill => skill.name === target);
}

export async function importSkill(args) {
  const options = parse(args);
  const file = manifestPath();
  const before = existsSync(file) ? readJSON(file) : undefined;
  let target = safeTarget(options.targets[0]);
  let previousSelection;
  if (options.update) {
    const skill = catalog(undefined, { includeSelf: true }).find(item => [item.name, item.path].includes(target));
    if (!skill) throw Error("no imported skill named " + target);
    const origin = existingOrigin(skill.dir);
    if (!origin) throw Error(target + " has no import origin");
    previousSelection = before?.skills?.[skill.name];
    options.tier ??= previousSelection?.tier;
    options.from ??= previousSelection?.from;
    target = safeTarget(origin.repo);
    options.ref ??= origin.ref;
    options.skills = [origin.skill ?? skill.name];
    options.as ??= skill.name;
  }
  let repository;
  let selected;
  let origin;
  try {
    const disk = resolve(tilde(target));
    if (localPath(target) && existsSync(join(disk, "SKILL.md"))) {
      selected = [{ name: basename(disk), path: ".", dir: disk }];
      if (options.skills.length && !options.skills.includes(selected[0].name)) throw Error("unknown --skill " + options.skills.join(", ") + "; valid skills: " + selected[0].name);
      origin = { version: 1, kind: "local", repo: realpathSync(disk), ref: null, commit: null };
    } else {
      if (!localPath(target) && !repoTarget(target)) {
        const found = await registryTarget(target, options);
        if (!found) return 0;
        target = found.target;
        options.skills = [found.skill];
      }
      const at = /^([^\s/@]+\/[^\s/@]+)@([^\s]+)$/.exec(target);
      if (at) { target = at[1]; if (!options.skills.length) options.skills = [at[2]]; }
      repository = await openSkillRepository(target, { ref: options.ref, allPaths: options.allPaths });
      const choices = await selectSkills(repository.skills, options.skills, target, options);
      if (!choices) return 0;
      if (!choices.length) throw Error("no published skills in " + clean(target));
      selected = await repository.checkout(choices.map(skill => skill.path));
      origin = { version: 1, kind: "repo", repo: repository.repo, ref: repository.ref, commit: repository.commit };
    }
    if (options.as && selected.length !== 1) throw Error("--as requires one selected skill");
    const into = destination(before, options.from ?? previousSelection?.from);
    const names = new Set();
    const planned = selected.map(skill => {
      const name = options.as ?? skill.name;
      if (!skillName.test(name)) throw Error("invalid imported skill name " + clean(name));
      if (names.has(name)) throw Error("two selected skills share " + name + "; add one with --as");
      names.add(name);
      const dest = join(into.directory, name);
      const elsewhere = catalog(undefined, { includeSelf: true }).find(existing => existing.name === name && resolve(existing.dir) !== resolve(dest));
      if (elsewhere) throw Error(name + " already exists in another source; choose --as <name>");
      const next = { ...origin, skill: skill.name, subpath: skill.path };
      if (existsSync(dest)) {
        const old = existingOrigin(dest);
        if (!old || !sameOrigin(old, next)) throw Error(name + " already exists from a different origin; choose --as <name>");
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
            if (!old || !sameOrigin(old, item.origin)) throw Error(item.name + " already exists from a different origin; choose --as <name>");
            if (old.digest !== importedDigest(item.dest) && !options.force) throw Error(item.name + " has local edits; keep them or pass --force to replace them");
          }
          cpSync(item.skill.dir, item.stage, { recursive: true, verbatimSymlinks: true, filter: path => basename(path) !== ".git" && basename(path) !== originFile });
          item.origin.digest = importedDigest(item.stage);
          writeFileSync(join(item.stage, originFile), JSON.stringify(item.origin, null, 2) + "\n", { mode: 0o600 });
        }
        const journal = { items: planned.map(item => ({ name: item.name, digest: item.origin.digest, hadOriginal: existsSync(item.dest) })) };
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
          renameSync(item.stage, item.dest);
          item.written = true;
        }
        const after = structuredClone(before ?? { version: 1, skills: {} });
        after.sources = into.sources;
        delete after.source;
        after.skills ??= {};
        for (const item of planned) after.skills[item.name] = { ...after.skills[item.name], tier: options.tier ?? after.skills[item.name]?.tier ?? "core", from: into.source };
        const code = now({ before, after });
        if (code !== 0) return code;
        installed = true;
        journal.committed = true;
        saveJournal();
        console.log("Imported " + planned.map(item => item.name).join(", ") + " into " + into.directory);
        const tiers = new Set(planned.map(item => after.skills[item.name].tier));
        for (const group of tiers.size === 1 ? [planned] : planned.map(item => [item])) {
          const names = origin.kind === "repo" ? group.map(item => item.skill.name) : [];
          const tier = after.skills[group[0].name].tier;
          const replay = ["sk", "add", ...selectionArgs(target, names), ...importFlags({
            ...options, tier: options.tier ?? (tier === "core" ? undefined : tier), from: options.from && into.source,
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

export async function outdated(args) {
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
