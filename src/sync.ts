// sk sync: install the skills a manifest lists into each agent's own skill
// folder, from one or more sources, and record exactly what was installed.
//
// Manifest (paths.ts says where it lives):
//   { "version": 1,
//     "sources": [
//       { "name": "team", "repo": "https://example.com/team/skills.git", "ref": "stable" },
//       { "name": "mine", "repo": "https://example.com/me/skills.git" },
//       { "name": "local", "dir": "~/skills" } ],
//     "skills": { "vault": { "tier": "core" }, "notes": { "tier": "domain", "from": "mine" } },
//     "agents": ["claude", "codex"], "keep": ["terminal-browser"],
//     "exposeLibrary": { "codex": "/etc/codex/skills/library" },
//     "menu": true,
//     "launch": { "cursor": "cursor-agent" } }
//
// Sources are layers, in order. A git source (source.mjs) is kept as a checkout
// at `ref`, a branch that moves (a channel) or a tag that does not, or at a
// pinned `commit`. A `dir` source is a plain folder used as it stands. With no
// sources the one layer is the folder $SKILLS_HOME points at. A source may
// carry an `sk.json` at its root, { "skills": { name: { tier } } }: the skills
// everyone using that source gets. The manifest's own list only adds to those.
// A name two sources both have is never picked silently: the manifest entry
// must say `from`.
//
// Each skill is a symlink in each agent's folder. A skill whose metadata asks
// for something a harness spells its own way (adapt.mjs) gets a copy with that
// harness's spelling instead. What was installed, from which commit, goes to
// manifest.lock.json beside the manifest, and `--frozen` installs exactly that.
//
// "exposeLibrary" hands an agent the whole library through one link instead of
// one link per skill, for an agent whose picker can list skills its model is
// not shown (Codex with `[skills] include_instructions = false`). sync keeps
// <data>/library pointing at the sources and checks that the named path leads
// there. `false` removes a whole-library link from the agents' own folders.
// "menu" puts every library skill in the picker of an agent that lists only
// what is on disk (Codex, Cursor), as one small entry per skill that the agent
// never shows its model (menu.mjs).
// State (paths.ts): receipts.jsonl gets a line per skill and agent whenever a
// skill arrives or its version changes, and sync.json lists the links sync
// made, the only links it ever removes unless `--prune` is given.
import { withFileLock } from "./file-lock.ts";
import {
  accessSync,
  appendFileSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { adaptation, materialize } from "./adapt.ts";
import { stamp } from "./stamp.ts";
import { grokSkillRoots } from "./grok.ts";
import { library, skillsIn } from "./library.ts";
import { agentHomes, agentTargets, selectedAgentNames, dataDir, manifestPath, stateDir as stateFolder } from "./paths.ts";
import { selections } from "./bundles.ts";
import { planWorkflowMenus, applyWorkflowMenus } from "./workflow-menus.ts"; import { taskSkillRoot, writeTaskSkills } from "./task-groups.ts";
import { layerFiles } from "./manifest-layers.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";
import { refresh } from "./skill.ts";
import { Refusal } from "./source.ts";
import { catalog, isGitLayer, layers, tilde, unique } from "./sources.ts";
import { menus, wanted as menuWanted } from "./menu.ts";
import { errorCode, messageOf, must, pushAll, readLinks, writeLinks, USER_SYNC_STATE, type Agent, type AgentSelection, type ExposePath, type Layer, type Lead, type LockFile, type Locked, type Manifest, type Materialize, type MenuPlans, type Plan, type PlanList, type PlanOptions, type PlanSkill, type QuietOptions, type Reach, type Removal, type Link, type Skip, type Clash, type RunOptions, type Selected, type Selection, type SelectionManifest, type StampKey, type StateLink, type SyncState } from "./sync-types.ts";
import { piExtensions } from "./pi-extension.ts";
import { tiers, isTier } from "./manifest-data.ts";
const STAMP: StampKey[] = ["source", "path", "version", "dirty", "digest"];

// Where each agent looks for skills. `write` is the agent's own folder, where
// sync links every manifest skill. `reads` are the other folders the agent also
// loads from: sync never writes there, and reports a different skill it finds
// there under a manifest name, because the agent would list that one too.
// Cursor and OpenCode list a skill once however many of their folders hold it.
export function agents(only?: AgentSelection): Agent[] {
  const homes = agentHomes();
  // The folder itself, not a link to it: a second profile whose skills folder
  // links to the first one's must find the links sync recorded under the first.
  const at = (name: keyof typeof homes) => canonicalFolder(join(homes[name], "skills"));
  const reads = { claude: [], codex: [at("shared")], opencode: [at("claude"), at("shared")], cursor: [at("shared"), at("claude"), at("codex")], copilot: [at("shared")], grok: [], pi: [at("shared")] };
  return agentTargets(only).map(target => ({ name: target.agent, id: target.id, home: target.dir,
    write: canonicalFolder(join(target.dir, "skills")), reads: target.agent === "grok" ? grokSkillRoots(target.dir).map(canonicalFolder) : reads[target.agent] }));
}

function real(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

// Resolve existing parents too. A new profile may be below a symlink (macOS
// /var, for example); receipts must have the same path once the folder exists.
function canonicalFolder(path: string): string {
  const resolved = real(path);
  if (resolved || dirname(path) === path) return resolved ?? path;
  return resolve(canonicalFolder(dirname(path)),relative(dirname(path),path));
}

// Where a symlink points, as written. Undefined for anything that is not one.
function linkText(path: string) {
  try {
    return lstatSync(path).isSymbolicLink() ? readlinkSync(path) : undefined;
  } catch {
    return undefined;
  }
}

function readJson<T>(file: string, fallback: T): T; function readJson(file: string): Manifest; function readJson(file: string, fallback?: unknown) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, "utf8"));
}

function writeJson(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

export const lockPath = (manifestFile: string) => manifestFile.replace(/(\.json)?$/, ".lock.json");

// Everything sync would do, as data: nothing here writes.
function plan(manifest: Manifest, state: SyncState, lock: LockFile, sources: Layer[], { unattended, prune, scope, known = new Map(sources.map(layer => [layer.name, skillsIn(layer.root)])) }: PlanOptions): Plan {
  // What is wanted: each source's own list first, then the manifest's, which only adds.
  const problems: string[] = [];
  const wanted = new Map<string, Selected>();
  for (const layer of scope ? [] : sources) {
    const defaults = readJson<SelectionManifest>(join(layer.root, "sk.json"), {});
    const listed = defaults.skills ?? {};
    for (const [name, entry] of Object.entries(listed)) {
      if (wanted.has(name)) problems.push(`${name}: listed by both ${must(wanted.get(name), name).from} and ${layer.name}`);
      else wanted.set(name, { ...entry, tier: entry.tier ?? "always-on", from: layer.name, listed: layer.name, origin:"source "+layer.name });
    }
  }
  for (const [name, entry] of scope?.selected ?? selections(manifest, known, "user")) {
    const team = wanted.get(name);
    if (team && entry.from && entry.from !== team.from) {
      problems.push(`${name}: ${team.from} lists it for everyone, so the one in ${entry.from} cannot take its name; rename yours`);
    } else if (!team) wanted.set(name, entry);
  }

  // A skill a source lists for everyone wins its name. Say so when a later source has one too.
  const hidden = [...wanted].filter(([, e]) => e.listed).flatMap(([name, e]) => sources.filter((l) => l.name !== e.listed && must(known.get(l.name), l.name).some((s) => s.name === name)).map((l) => `${name}: ${e.listed} lists it for everyone, so the ${name} in ${l.name} is not installed; rename it to use it`));
  const skills = [...wanted].flatMap(([name, entry]) => {
    if ([".", ".."].includes(name) || /[\\/]/.test(name)) { problems.push(`invalid skill name: ${name}`); return []; }
    if (!isTier(entry.tier)) problems.push(`${name}: tier must be one of ${tiers.join(", ")}`);
    if (entry.from && !known.has(entry.from)) {
      problems.push(`${name}: no source named ${entry.from}; sources are ${[...known.keys()].join(", ")}`);
      return [];
    }
    const hits = sources
      .filter((layer) => !entry.from || layer.name === entry.from)
      .flatMap((layer) => must(known.get(layer.name), layer.name).filter((s) => (entry.path ? s.path === entry.path : s.name === name)).map((s) => ({ layer, s })));
    const from = [...new Set(hits.map((h) => h.layer.name))];
    if (from.length > 1) {
      problems.push(`${name}: both ${from.join(" and ")} have a skill of that name; choose one with: sk add ${name} --from <source>`);
      return [];
    }
    if (hits.length !== 1) {
      const where = entry.from ?? sources.map((l) => l.name).join(", ");
      problems.push(`${name}: ${hits.length} skills match in ${where}${hits.length ? `: ${hits.map((h) => h.s.path).join(", ")}; set "path"` : ""}`);
      return [];
    }
    const { layer, s } = hits[0];
    const dir = join(layer.home, s.path);
    // Whether the name alone finds this skill, or the manifest's "path" is what tells two apart.
    const alone = sources.flatMap((l) => must(known.get(l.name), l.name).filter((k) => k.name === name)).length === 1;
    return [{ name, entry, source: layer.name, read: s.dir, dir, real: real(dir) ?? dir, path: s.path, alone, ...stamp(s.dir) }];
  });
  const exposes = exposure(manifest, sources);
  problems.push(...exposes.problems, ...menuWanted(manifest).problems);
  if (problems.length > 0) throw new Error(problems.join("\nsk: "));

  const allAgents = scope?.agents ?? [...agents(), ...agents(manifest.agents)];
  const allowed = selectedAgentNames(manifest.agents);
  const table = scope?.agents ? allAgents.filter(a => allowed.includes(a.name)) : agents(manifest.agents);
  const adaptedRoot = join(scope?.stateDir ?? dataDir(),"adapted");
  const active = new Map(table.map((a) => [a.write, a]));
  // What each folder holds once the removals below are done: name -> where it
  // leads. Dot entries are the harness's own (Codex's .system) and are never
  // read, counted or touched.
  const folders = new Map<string, Map<string, string | undefined>>();
  const listing = (folder: string) => {
    if (!folders.has(folder)) {
      const names = existsSync(folder) ? readdirSync(folder).filter((n) => !n.startsWith(".")) : [];
      folders.set(folder, new Map(names.map((n) => [n, real(join(folder, n))])));
    }
    return must(folders.get(folder), folder);
  };

  // Where each agent's link for a skill should lead: the skill's own folder,
  // or a copy in that harness's spelling when the skill needs one.
  const copies: Materialize[] = [];
  const target = new Map<string, Lead>();
  for (const agent of table) {
    for (const skill of skills) {
      const change = adaptation(agent.name, skill.read);
      if (!change) {
        target.set(`${agent.name}/${skill.name}`, { dir: skill.dir, real: skill.real });
        continue;
      }
      const dir = join(adaptedRoot,agent.name,skill.name);
      const made = readJson<{ digest?: string; change?: string }>(join(dir, ".sk-adapted.json"), {});
      if (made.digest !== skill.digest || made.change !== change.id || change.current?.(dir) === false) copies.push({ agent: agent.name, skill: skill.name, from: skill.read, dir, change, digest: skill.digest });
      target.set(`${agent.name}/${skill.name}`, { dir, real: real(dir) ?? dir, adapted: change.id });
    }
  }
  const leads = (agent: Agent, skill: PlanSkill) => must(target.get(`${agent.name}/${skill.name}`), `${agent.name}/${skill.name}`);
  const refused = skills.filter((s) => existsSync(join(s.read, "overlays"))).map((s) => s.name);
  // Copies sync wrote earlier for a skill or a request that is gone.
  const kept = new Set([...target.values()].filter((t) => t.adapted).map((t) => t.dir));
  const stale = allAgents.flatMap((a) => {
    const folder = join(adaptedRoot,a.name);
    return (existsSync(folder) ? readdirSync(folder) : []).map((n) => join(folder, n)).filter((d) => !kept.has(d) && existsSync(join(d, ".sk-adapted.json")));
  });
  // Every folder that is some agent's install of this skill.
  const installs = (skill: PlanSkill) => new Set<string | undefined>([skill.real, ...table.map((a) => leads(a, skill).real)]);

  // A link goes when sync made it, it still points where sync pointed it, and
  // that is no longer where this agent's copy of a manifest skill lives; or
  // when it hands over the whole library and the manifest says not to. A
  // dangling link sync did not make goes only with --prune.
  const removals: Removal[] = [];
  const made = new Map(state.links.map((l) => [l.path, l.target]));
  const whole = new Set([real(library), real(join(dataDir(), "library")), ...sources.map((l) => real(l.home))].filter(Boolean));
  const exposed: string[] = [];
  for (const folder of new Set([...allAgents.map((a) => a.write), ...state.links.map(l => dirname(l.path))])) {
    const agent = active.get(folder);
    const wantedHere = new Set(agent ? skills.map((s) => leads(agent, s).real) : []);
    for (const [name, leadsTo] of listing(folder)) {
      const path = join(folder, name);
      const text = linkText(path);
      if (text === undefined || (manifest.keep ?? []).includes(name)) continue;
      const mine = made.get(path) === text;
      let reason: string | undefined;
      // An agent the manifest no longer lists keeps everything but sync's own links.
      if (!agent) reason = mine ? "that agent is not in the manifest" : undefined;
      else if (leadsTo === undefined) reason = mine || (prune && !unattended) ? "dangling" : undefined;
      else if (mine && !wantedHere.has(leadsTo)) reason = skills.some((s) => s.name === name) ? "the skill moved" : "not in the manifest";
      else if (exposes.paths.some((e) => e.path === path)) continue; // the link "exposeLibrary" asks for
      else if (whole.has(leadsTo)) {
        if (manifest.exposeLibrary === false && !unattended) reason = "it exposes the whole library";
        else exposed.push(path);
      }
      if (!reason) continue;
      removals.push({ path, target: text, reason });
      listing(folder).delete(name);
    }
  }

  // Is the folder at `there` this skill: one of its installs, or a copy with the same files?
  const digests = new Map<string, string>();
  const same = (there: string | undefined, skill: PlanSkill) => {
    if (installs(skill).has(there)) return true;
    if (!there || !existsSync(join(there, "SKILL.md"))) return false;
    if (!digests.has(there)) digests.set(there, stamp(there).digest);
    return digests.get(there) === skill.digest;
  };

  const links: Link[] = [];
  const skips: Skip[] = [];
  const reach: Reach[] = [];
  const clashes: Clash[] = [];
  for (const agent of table) {
    for (const skill of skills) {
      // A different skill under this name in another folder the agent reads:
      // the agent would list it too. sync leaves it alone and reports it.
      for (const folder of agent.reads) {
        if (listing(folder).has(skill.name) && !same(listing(folder).get(skill.name), skill)) {
          clashes.push({ agent: agent.name, skill: skill.name, path: join(folder, skill.name) });
        }
      }
      // In the agent's own folder: sync's link under any name, or the skill's
      // name already holding the same files.
      const lead = leads(agent, skill);
      const own = listing(agent.write);
      const linked = [...own].find(([, t]) => t === lead.real)?.[0];
      if (linked ?? (own.has(skill.name) && same(own.get(skill.name), skill))) {
        reach.push({ agent: agent.name, skill: skill.name, via: join(agent.write, linked ?? skill.name), ...(!linked && { copy: true }) });
        continue;
      }
      const path = join(agent.write, skill.name);
      if (own.has(skill.name)) {
        skips.push({ agent: agent.name, skill: skill.name, path, reason: "name taken by a different skill sync did not make" });
        continue;
      }
      links.push({ path, target: lead.dir, skill: skill.name });
      own.set(skill.name, lead.real);
      reach.push({ agent: agent.name, skill: skill.name, via: path, fresh: true, ...(lead.adapted && { adapted: lead.adapted }) });
    }
  }

  // The lock: which commit each source is at, and what each skill is.
  const locked: Locked = {
    version: 1,
    sources: Object.fromEntries(sources.filter(isGitLayer).map((l) => [l.name, { repo: l.repo, ref: l.ref, kind: l.kind, commit: l.target }])),
    skills: Object.fromEntries(skills.map((s) => [s.name, Object.fromEntries(STAMP.map((k) => [k, s[k]]))])),
  };
  // Manifests sync stamped before the lock file existed carry the stamp themselves.
  const before = (s: PlanSkill): Partial<Record<StampKey, unknown>> => lock.skills?.[s.name] ?? (s.entry.digest ? { ...s.entry, source: s.source } : {});
  const stamps = skills
    .filter((s) => STAMP.some((k) => before(s)[k] !== s[k]))
    .map((s) => ({ skill: s.name, from: before(s).version ?? null, to: s.version, dirty: s.dirty, digest: s.digest }));
  return { manifest, state, skills, removals, links, skips, reach, stamps, exposed, clashes, copies, stale, refused, hidden, locked, agents: table.map((a) => a.name) };
}

// What "exposeLibrary" asks for, checked before anything is written: an object
// of agent name to an absolute path (or one under ~).
function exposure(manifest: Manifest, sources: Layer[]) {
  const wanted = manifest.exposeLibrary;
  if (wanted === undefined || wanted === false) return { paths: [], problems: [] };
  const known: string[] = agents().map((a) => a.name);
  if (wanted === null || typeof wanted !== "object" || Array.isArray(wanted)) return { paths: [], problems: ['"exposeLibrary" is false, or an object such as { "codex": "/etc/codex/skills/library" }'] };
  const problems: string[] = [];
  const paths: ExposePath[] = [];
  for (const [agent, where] of Object.entries(wanted)) {
    if (!known.includes(agent)) problems.push(`"exposeLibrary" names ${agent}; sync knows ${known.join(", ")}`);
    else if (typeof where !== "string" || !isAbsolute(tilde(where))) problems.push(`"exposeLibrary".${agent} must be an absolute path, or one under ~`);
    else paths.push({ agent, path: tilde(where) });
  }
  // Each source is one entry in the library folder, so its name has to be a plain one.
  for (const layer of sources) if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(layer.name)) problems.push(`source name "${layer.name}" must be letters, digits, dot, dash or underscore to be part of the exposed library`);
  return { paths, problems };
}

// The one path that is the whole library: a link to the only source's folder,
// or a folder holding one link per source. Then each path "exposeLibrary"
// names for an agent is made a link to it, or reported when it cannot be.
// A dry run goes through the same checks and writes nothing.
function expose(manifest: Manifest, sources: Layer[], { dry }: { dry: boolean }) {
  const { paths } = exposure(manifest, sources);
  if (paths.length === 0) return [];
  const said: string[] = [];
  const lib = join(dataDir(), "library");
  const verb = dry ? "would" : "did";
  // Can a link be made at this path? Asked of the nearest folder that exists.
  const writable = (path: string) => {
    let dir = dirname(path);
    while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
    try {
      accessSync(dir, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  };
  // Only a link is replaced, or the folder of links sync itself made for several sources.
  const point = (path: string, target: string) => {
    const led = linkText(path);
    if (led === target) return;
    if (led === undefined && existsSync(path) && readdirSync(path).some((n) => linkText(join(path, n)) === undefined)) throw new Error(`${path} holds files sync did not put there; move it away`);
    if (!dry) {
      if (led !== undefined) rmSync(path);
      else if (existsSync(path)) rmSync(path, { recursive: true });
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(target, path, "dir");
    }
    said.push(`${verb} point ${path} at ${target}${led !== undefined ? ` (it led to ${led})` : ""}`);
  };
  if (sources.length === 1) point(lib, sources[0].home);
  else {
    if (linkText(lib) !== undefined) {
      if (!dry) rmSync(lib);
    } else if (existsSync(lib) && readdirSync(lib).some((n) => linkText(join(lib, n)) === undefined)) throw new Error(`${lib} holds files sync did not put there; move it away`);
    if (!dry) mkdirSync(lib, { recursive: true });
    const names = new Set(sources.map((l) => l.name));
    for (const layer of sources) point(join(lib, layer.name), layer.home);
    for (const name of existsSync(lib) && linkText(lib) === undefined ? readdirSync(lib) : []) {
      if (names.has(name)) continue;
      if (!dry) rmSync(join(lib, name));
      said.push(`${verb} remove ${join(lib, name)} (no source of that name now)`);
    }
  }
  for (const { agent, path } of paths) {
    if (linkText(path) === lib) continue;
    if (existsSync(path) && linkText(path) === undefined) {
      said.push(`${path} is a real folder, so ${agent} does not get the library through it; move it away`);
      continue;
    }
    const admin = `${agent} needs ${path} to lead to ${lib}, and that folder needs admin rights. Once: sudo mkdir -p "${dirname(path)}" && sudo ln -sfn "${lib}" "${path}"`;
    if (!writable(path)) {
      said.push(admin);
      continue;
    }
    try {
      point(path, lib);
    } catch (e) {
      if (!["EACCES", "EPERM", "EROFS"].includes(errorCode(e))) throw e;
      said.push(admin);
    }
  }
  return said;
}

// Carry only the selection changes into the latest manifest. A picker may have saved during a fetch.
function mergeSelections(current: Manifest, before: Manifest = {}, after: Manifest): Manifest {
  let merged = current;
  for (const key of ["version", "skills", "bundles", "source", "sources"]) {
    if (isDeepStrictEqual(before[key], after[key]) || isDeepStrictEqual(current[key], after[key])) continue;
    if (!isDeepStrictEqual(current[key], before[key]))
      throw Error("The " + key + " selection changed during sync. Retry the command.");
    if (merged === current) merged = { ...current };
    if (after[key] === undefined) delete merged[key];
    else merged[key] = after[key];
  }
  return merged;
}

function commitSelections(p: Plan, file: string, original: Manifest, workflowMenus: MenuPlans, install: (plans: MenuPlans) => void) {
  let desired = p.manifest;
  // Earlier manifests kept stamps in each skill. The lock file now holds them.
  if (Object.values(desired.skills ?? {}).some((entry) => "digest" in entry)) {
    const skills = Object.fromEntries(Object.entries(desired.skills ?? {}).map(([name, entry]) => {
      const drop = ["version", "dirty", "digest"];
      if (p.skills.find((s) => s.name === name)?.alone) drop.push("path");
      return [name, Object.fromEntries(Object.entries(entry).filter(([key]) => !drop.includes(key)))];
    }));
    desired = { ...desired, skills };
  }
  if (desired === original) return install(workflowMenus);
  return withManifestLock(file, (target) => {
    const current = readJson<Manifest>(target, {});
    const merged = mergeSelections(current, original, desired);
    const plans = planWorkflowMenus(file, current.agents);
    if (merged === current) install(plans);
    else writeManifest(target, merged, { beforeRename: () => install(plans) });
  });
}

function apply(p: Plan, manifestFile: string, stateFile: string, stateDir: string) {
  // The state file is written even when a step fails, so a link made before
  // the failure is still known to be sync's.
  const gone = new Set<string>();
  const added: StateLink[] = [];
  try {
    for (const c of p.copies) materialize(c);
    for (const dir of p.stale) rmSync(dir, { recursive: true, force: true });
    for (const r of p.removals) {
      if (linkText(r.path) === r.target) rmSync(r.path);
      gone.add(r.path);
    }
    for (const l of p.links) {
      mkdirSync(dirname(l.path), { recursive: true });
      symlinkSync(l.target, l.path, "dir");
      added.push({ path: l.path, target: l.target });
    }
  } finally {
    const links = [...p.state.links.filter((l) => !gone.has(l.path)), ...added];
    if (added.length > 0 || links.length !== p.state.links.length) writeLinks(stateFile, { links });
  }
  const lockFile = p.scope?.lockFile ?? lockPath(real(manifestFile) ?? manifestFile);
  if (JSON.stringify(readJson(lockFile, null)) !== JSON.stringify(p.locked)) writeJson(lockFile, p.locked);

  const changed = new Set([...p.stamps.map((s) => s.skill), ...p.copies.map((c) => c.skill)]);
  const ts = new Date().toISOString();
  const receipts = p.reach
    .filter((r) => r.fresh || changed.has(r.skill))
    .map((r) => {
      const s = must(p.skills.find((k) => k.name === r.skill), r.skill);
      return { ts, event: "install", skill: s.name, source: s.source, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest, agent: r.agent, via: r.via, ...(r.adapted && { adapted: r.adapted }) };
    });
  if (receipts.length > 0) {
    mkdirSync(stateDir, { recursive: true });
    appendFileSync(join(stateDir, "receipts.jsonl"), receipts.map((r) => `${JSON.stringify(r)}\n`).join(""));
  }
  return receipts.length;
}

const FLAGS = ["--dry-run", "--json", "--manifest", "--hook", "--frozen", "--prune"];

// sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook]
// --hook is for an agent's SessionStart hook: it says nothing, always exits 0,
// gives the network five seconds, and steps aside when another sync is running.
export function sync(flags: string[]) {
  // A mistyped --dry-run must not turn into a real run.
  const usage = (message: string) => {
    process.stderr.write(`sk: ${message}; usage: sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook]\n`);
    return 2;
  };
  const mi = flags.indexOf("--manifest");
  if (mi !== -1 && (flags[mi + 1] === undefined || flags[mi + 1].startsWith("--"))) return usage("--manifest needs a file");
  const unknown = flags.filter((f, i) => !FLAGS.includes(f) && !(mi !== -1 && i === mi + 1));
  if (unknown.length > 0) return usage(`sync does not take ${unknown.join(" ")}`);
  const dry = flags.includes("--dry-run");
  const unattended = flags.includes("--hook");
  if (dry && unattended) return usage("--hook does not go with --dry-run");
  const options = { manifestFile: (mi !== -1 && flags[mi + 1]) || manifestPath(), frozen: flags.includes("--frozen"), prune: flags.includes("--prune") };
  if (unattended) {
    quietly(options);
    return 0;
  }
  return locked(dry, () => run({ ...options, dry, json: flags.includes("--json"), say: (line) => console.log(line) }));
}

// One sync writes at a time. The OS drops the lock of a run that died.
function locked(dry: boolean, work: () => number, held = (): number => (process.stderr.write("sk: another sync is running; try again in a moment\n"), 1)) {
  if (dry) return work();
  const lock = join(stateFolder(), "sync.lock.db");
  // The first folder this had to create, so a run that writes nothing can take it away again.
  const created = mkdirSync(stateFolder(), { recursive: true });
  return withFileLock(lock, 0, held, () => {
    try {
      return work();
    } finally {
      // A run that wrote nothing takes away the folders it made for the lock: each one only if it is empty.
      if (created && readdirSync(stateFolder()).every((name) => name === "sync.lock.db")) {
        rmSync(lock, { force: true });
        for (let dir = stateFolder(); ; dir = dirname(dir)) {
          try {
            rmdirSync(dir);
          } catch {
            break;
          }
          if (dir === created) break;
        }
      }
    }
  });
}

// A sync nobody is watching: an agent starting, or sk about to start one. It
// prints nothing, never clones, gives the network five seconds and steps aside
// when another sync is running. A problem goes to hook-errors.log and comes
// back as `problem`, for a caller that has a terminal to say it on.
export function quietly(options: QuietOptions = {}) {
  const stateDir = stateFolder();
  let problem: string | undefined;
  let code = 0;
  try {
    code = locked(
      false,
      () =>
        run({
          manifestFile: manifestPath(),
          ...options,
          unattended: true,
          say: () => {},
          fail: (m: string) => {
            problem = m;
            appendFileSync(join(stateDir, "hook-errors.log"), `${new Date().toISOString()} sync ${m}\n`);
          },
        }),
      () => 0,
    );
  } catch (e) {
    problem = messageOf(e);
  }
  return { code, problem };
}

// A sync for add and remove: it prints what changed and returns the exit code.
export function now(selection: Selection) {
  return locked(false, () => run({ manifestFile: manifestPath(), selection, say: (line) => console.log(line) }));
}

function run({ dry = false, unattended = false, frozen, prune, manifestFile, selection, json, say, fail = (m) => process.stderr.write(`sk: ${m}\n`) }: RunOptions) {
  const stateDir = stateFolder();
  const stateFile = USER_SYNC_STATE;
  let sources: Layer[] = [];
  const done = () => sources.forEach((l) => l.done());
  let p: Plan, original: Manifest;
  const scopes: Plan[] = [];
  let workflowMenus: MenuPlans;
  // The manifest once read, for the menus: they list the library's folders,
  // not the manifest's skills, so a skill the manifest names and the library
  // lost must not freeze every agent's menu.
  let menuManifest: Manifest | undefined;
  try {
    if (!existsSync(manifestFile) && !selection) {
      const projectWorkflows = !selection && manifestFile === manifestPath() ? planWorkflowMenus(manifestFile) : [];
      if (!projectWorkflows.length) throw new Error(`no manifest at ${manifestFile}; run: sk init, or pass --manifest <file>`);
      const notes = applyWorkflowMenus(projectWorkflows, dry);
      if (json) say(JSON.stringify({ dryRun: Boolean(dry), notes }));
      else for (const note of notes) say(note);
      return 0;
    }
    original = readJson<Manifest>(manifestFile, {});
    const manifest = selection ? mergeSelections(original, selection.before, selection.after) : original;
    const target = real(manifestFile) ?? manifestFile;
    workflowMenus = planWorkflowMenus(manifestFile, manifest.agents);
    const state: SyncState = readLinks(stateFile);
    const lock = readJson<LockFile>(lockPath(target), {});
    const timeout = Number(process.env.SK_FETCH_TIMEOUT) || (unattended ? 5_000 : 30_000);
    sources = layers(manifest, lock, { dry, unattended, frozen, timeout });
    // From here the menus have every source to read, even if the plan fails.
    menuManifest = manifest;
    const known = new Map(sources.map(layer => [layer.name,skillsIn(layer.root)]));
    p = plan(manifest, state, lock, sources, { unattended, prune, known });
    const inherited = new Map(p.skills.map(s => [s.name,s.entry]));
    const groups = new Map<string, { name: string; file: string; value: Manifest }[]>();
    for (const [name,file] of layerFiles(manifestFile)) {
      if (name === "user") continue;
      const root = dirname(resolve(file));
      const byRoot = groups.get(root) ?? [];
      if (existsSync(file)) {
        const value = selection && real(file) === target ? manifest : readJson(file);
        byRoot.push({ name, file, value });
      }
      groups.set(root,byRoot);
    }
    for (const [root,configs] of groups) {
      const scopeDir = join(stateDir,"scopes",createHash("sha256").update(root).digest("hex"));
      const localState = join(scopeDir,"sync.json"), lockFile = join(scopeDir,"lock.json");
      if (!configs.length && !existsSync(localState)) continue;
      const selected = new Map<string, Selected>();
      for (const {name,file,value} of configs) {
        for (const [id,entry] of selections(value,known,`${name} ${file}`)) {
          const previous = inherited.get(id);
          if (!previous) { selected.set(id,entry); inherited.set(id,entry); }
          else {
            if ((previous.from && entry.from && previous.from !== entry.from) || (previous.path && entry.path && previous.path !== entry.path)) throw Error(`conflicting selections of ${id} in ${previous.origin} and ${entry.origin}`);
            (previous.alsoFrom ??= []).push(entry.origin);
          }
        }
      }
      const homes: Record<Agent["name"], string> = {claude:".claude",codex:".agents",opencode:".opencode",cursor:".cursor",copilot:".github",grok:".grok",pi:".pi"};
      const scopedAgents = agents().map(a => {
        const write=join(root,homes[a.name],"skills");
        // A project configuration cannot install a link through a parent symlink outside its tree.
        for (const candidate of [dirname(write),write]) {
          if (existsSync(candidate) && relative(root,realpathSync(candidate)).split(/[\\/]/)[0] === "..") throw Error(`project skill folder leads outside ${root}: ${candidate}`);
        }
        return {name:a.name,write,reads:[a.write,...a.reads]};
      });
      const scope = {stateDir:scopeDir,lockFile,agents:scopedAgents,selected};
      const oldLock = readJson<LockFile>(lockFile,{});
      const project = plan({agents:manifest.agents,skills:{}},readJson<SyncState>(localState,{links:[]}),oldLock,sources,{unattended,prune:false,scope,known});
      project.scope = scope;
      project.stateFile = localState;
      if (frozen && JSON.stringify(project.locked.skills) !== JSON.stringify(oldLock.skills ?? {})) throw new Refusal(`--frozen: project skills changed in ${root}`);
      scopes.push(project);
    }
    // --frozen installs what the lock file says and nothing else: any
    // difference stops it, and the lock file is never written.
    if (frozen) {
      const differs = [...new Set([...Object.keys(p.locked.skills), ...Object.keys(lock.skills ?? {})])].filter((n) => JSON.stringify(p.locked.skills[n]) !== JSON.stringify(lock.skills?.[n]));
      for (const name of Object.keys(p.locked.sources)) if (JSON.stringify(p.locked.sources[name]) !== JSON.stringify(lock.sources?.[name])) differs.push(`source ${name}`);
      if (differs.length > 0) throw new Refusal(`--frozen: the lock file does not match what would be installed for ${differs.join(", ")}; run sync without --frozen to update it`);
    }
  } catch (e) {
    if (menuManifest && !frozen) {
      try {
        for (const note of menus(menuManifest, catalog(unique([...sources.map((l) => l.home), library, taskSkillRoot()])), { dry, unattended, sourceRoot: sources[0]?.home ?? library })) say(note);
      } catch {}
    }
    done();
    fail(messageOf(e));
    return e instanceof Refusal ? 1 : 2;
  }
  // The plan holds for the wanted commits, so the checkouts may move to them
  // now. Copies in a harness's spelling are then made from the moved checkout.
  let receipts = 0;
  try {
    if (!dry) {
      for (const layer of sources) layer.move();
      for (const section of [p,...scopes]) for (const copy of section.copies) copy.from = must(section.skills.find(s => s.name === copy.skill), copy.skill).dir;
    }
  } catch (e) {
    done();
    fail(messageOf(e));
    return 1;
  }
  function install(plans: MenuPlans) {
    if (!dry) {
      receipts = apply(p, manifestFile, stateFile, stateDir);
      for (const section of scopes) receipts += apply(section,manifestFile,must(section.stateFile, "a project's state file"),stateDir);
    }
    for (const section of scopes) for (const key of ["skills","removals","links","skips","reach","stamps","clashes","copies","stale","refused","hidden"] satisfies PlanList[])
      pushAll(p, section, key);
    p.notes = [...expose(p.manifest, sources, { dry }), ...applyWorkflowMenus(plans, dry), ...writeTaskSkills(!!dry)];
    p.notes.push(...menus(p.manifest, catalog(unique([...sources.map((l) => l.home), library, taskSkillRoot()])), { dry, unattended, sourceRoot: sources[0]?.home ?? library }), ...piExtensions(agents(p.manifest.agents), p, !!dry));
    // A generated sk entry in a plain-folder source follows the installed sk.
    for (const layer of sources.filter((l) => !l.repo)) {
      for (const s of skillsIn(layer.home).filter((k) => k.name === "sk")) {
        const was = refresh(s.dir, { dry });
        if (was === "stale") p.notes.push(`${dry ? "would" : "did"} write ${s.dir} again: it was generated by another sk`);
        if (was === "edited") p.notes.push(`${s.dir} was edited after sk generated it; sk skill write --force replaces it`);
      }
    }
  }
  try {
    if (dry) install(workflowMenus);
    else commitSelections(p, manifestFile, original, workflowMenus, install);
  } catch (e) {
    fail(`sync stopped part way: ${messageOf(e)}. Fix that and run it again; it picks up where it stopped`);
    return 1;
  } finally {
    done();
  }
  const git = sources.filter(isGitLayer);
  const moved = git.filter((l): l is typeof l & { head: string } => l.head !== null && l.head !== l.target);
  const identical = p.skips.length + p.clashes.length + p.exposed.length === 0;
  const provenance = p.skills.map(s => ({skill:s.name,layer:[s.entry.origin,...(s.entry.alsoFrom ?? [])].join(", "),...(s.entry.bundle && {bundle:s.entry.bundle})}));
  if (json) {
    const { removals, links, skips, reach, stamps, exposed, clashes, copies } = p;
    const from = git.map((l) => ({ name: l.name, checkout: l.home, ref: l.ref, kind: l.kind, from: l.head, to: l.target, notes: l.notes }));
    say(JSON.stringify({ dryRun: Boolean(dry), sources: from, provenance, identical, removals, links, copies: copies.map(({ agent, skill, change }) => ({ agent, skill, change: change.id })), skips, clashes, reach, stamps, exposed, notes: p.notes }, null, 1));
    return 0;
  }
  const verb = dry ? "would" : "did";
  if (dry) for (const row of provenance) say(`${row.skill} from ${row.layer}${row.bundle ? " (bundle "+row.bundle+")" : ""}`);
  for (const layer of sources) for (const note of layer.notes ?? []) say(note);
  for (const l of moved) say(`${verb} move ${l.home} from ${l.head.slice(0, 12)} to ${l.target.slice(0, 12)}`);
  for (const c of p.copies) say(`${verb} write ${c.dir} (${c.skill} for ${c.agent}: ${c.change.id})`);
  for (const r of p.removals) say(`${verb} remove ${r.path} -> ${r.target} (${r.reason})`);
  for (const l of p.links) say(`${verb} link ${l.path} -> ${l.target}`);
  for (const s of p.skips) say(`skipped ${s.skill} for ${s.agent}: ${s.path} (${s.reason})`);
  for (const c of p.clashes) say(`${c.agent} also finds a different ${c.skill} at ${c.path}`);
  for (const name of p.refused) say(`${name} has overlays/: per-model wording is left out of every agent's copy, because each folder is one Cursor reads with any model`);
  for (const note of p.hidden) say(note);
  for (const dir of p.stale) say(`${verb} remove ${dir} (a copy nothing uses now)`);
  for (const e of p.exposed) say(`${e} hands that agent the whole library; "exposeLibrary": false in the manifest removes it`);
  for (const note of p.notes ?? []) say(note);
  for (const s of p.stamps) {
    say(`${verb} stamp ${s.skill} ${s.to?.slice(0, 12) ?? "no commit"}${s.dirty ? " dirty" : ""} ${s.digest}`);
  }
  const changes = moved.length + p.copies.length + p.removals.length + p.links.length + p.stamps.length + (p.notes ?? []).filter((n) => /^(did|would) /.test(n)).length;
  const reached = (a: string) => p.reach.filter((r) => r.agent === a).length;
  const at = git.length > 0 ? ` from ${git.map((l) => `${l.name} ${l.ref}@${l.target.slice(0, 12)}`).join(", ")}` : "";
  say(
    `${p.skills.length} skills in ${manifestFile}${at}: ${changes} change(s)${dry ? " pending (dry run, nothing written)" : ""}, ` +
      `${p.skips.length} skipped, ${receipts} receipt(s). Reachable: ${p.agents.map((a) => `${a} ${reached(a)}`).join(", ")}. ` +
      (identical
        ? "Every agent gets the same skills"
        : `Not the same in every agent: ${p.skips.length} skipped, ${p.clashes.length} other cop${p.clashes.length === 1 ? "y" : "ies"} under a manifest name, ` +
          `${p.exposed.length} link(s) to the whole library`),
  );
  return 0;
}
