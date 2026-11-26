// sk sync: install the skills a manifest lists into each agent's native skill
// folder, as symlinks to the library, and stamp each with its version.
//
// Manifest: $SK_MANIFEST, else manifest.json in sk's config folder (paths.mjs)
//   { "version": 1,
//     "source": { "repo": "https://github.com/you/skills.git", "branch": "main" },
//     "skills": { "vault": { "tier": "always-on" } },
//     "keep": ["terminal-browser"], "exposeLibrary": false }
// `source` makes a git repository the library: sync brings a checkout of it up
// to date first (source.mjs), so every machine with the same manifest gets the
// same files. Without it the library is $SKILLS_HOME as it stands.
// `keep` names links sync must never remove, such as one whose target is on a
// disk that is not always mounted. `exposeLibrary: false` removes a link that
// hands an agent the whole library, so it sees the manifest's skills only.
// sync fills in each skill's path, version (the last commit that touched it),
// dirty (uncommitted changes, or no commit at all) and digest (its files).
// "agents": ["claude", "codex"] limits sync to those agents; the default is all four.
// State: $SK_STATE, else sk's state folder: receipts.jsonl gets one line per
// skill and agent whenever a skill arrives or its version changes, and
// sync.json lists the links sync made and where each pointed, the only live
// links it ever removes.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { library, skillsIn } from "./library.mjs";
import { agentHomes, manifestPath, stateDir as stateFolder } from "./paths.mjs";
import { prepare, Refusal } from "./source.mjs";

const TIERS = ["always-on", "core", "domain"];

// Where each agent looks for skills. `write` is the agent's own folder, where
// sync links every manifest skill. `reads` are the other folders the agent also
// loads from: sync never writes there, and reports a different skill it finds
// there under a manifest name, because the agent would list that one too.
// Cursor and OpenCode list a skill once however many of their folders hold it.
// Read folders: each agent's skills docs, checked 26 Nov 2026.
function agents(only) {
  const homes = agentHomes();
  const at = (name) => join(homes[name], "skills");
  const table = [
    { name: "claude", write: at("claude"), reads: [] },
    { name: "codex", write: at("codex"), reads: [at("shared")] },
    { name: "opencode", write: at("opencode"), reads: [at("claude"), at("shared")] },
    { name: "cursor", write: at("cursor"), reads: [at("shared"), at("claude"), at("codex")] },
  ];
  const unknown = (only ?? []).filter((n) => !table.some((a) => a.name === n));
  if (unknown.length > 0) throw new Error(`"agents" names ${unknown.join(", ")}; sync knows ${table.map((a) => a.name).join(", ")}`);
  return only ? table.filter((a) => only.includes(a.name)) : table;
}

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

// Where a symlink points, as written. Undefined for anything that is not one.
function linkText(path) {
  try {
    return lstatSync(path).isSymbolicLink() ? readlinkSync(path) : undefined;
  } catch {
    return undefined;
  }
}

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

// The last commit that touched the skill, whether its files differ from that
// commit, and a hash of the files themselves, which is what identifies a skill
// with uncommitted changes. For a skill folder that links into another
// checkout, the commit is that checkout's. The hash covers what git tracks or
// would track, so a __pycache__ git ignores does not make a new version, and
// it reads through links, so a linked file's content counts.
export function stamp(dir) {
  const git = (...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", timeout: 30_000 });
  const version = git("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version === null || git("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const listed = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ".");
  const files = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean) : walk(dir, "");
  const hash = createHash("sha256");
  for (const name of files.flatMap((f) => expand(dir, f)).sort()) {
    hash.update(`${name}\0`).update(readFileSync(join(dir, name))).update("\0");
  }
  return { version, dirty, digest: hash.digest("hex").slice(0, 16) };
}

// Every file under dir/rel, for a library that is not a git checkout.
function walk(dir, rel) {
  return readdirSync(join(dir, rel))
    .filter((n) => ![".git", "node_modules", ".DS_Store"].includes(n))
    .flatMap((n) => expand(dir, rel ? `${rel}/${n}` : n));
}

// A listed path as the files it holds: itself, the files of a folder (git
// lists a link to a folder as one entry), or nothing when it is gone.
function expand(dir, rel) {
  let st;
  try {
    st = statSync(join(dir, rel));
  } catch {
    return [];
  }
  return st.isDirectory() ? walk(dir, rel) : st.isFile() ? [rel] : [];
}

// Everything sync would do, as data: nothing here writes. `root` is the folder
// the skills are read from and `home` is where links point, which differ only
// in a dry run that previews a commit the checkout is not at yet.
function plan(manifest, state, { root, home, unattended }) {
  const known = skillsIn(root);
  // Every problem with the manifest is reported at once, before anything is planned.
  const problems = [];
  const skills = Object.entries(manifest.skills ?? {}).flatMap(([name, entry]) => {
    if (!TIERS.includes(entry.tier)) problems.push(`${name}: tier must be one of ${TIERS.join(", ")}`);
    const hits = known.filter((s) => (entry.path ? s.path === entry.path : s.name === name));
    if (hits.length !== 1) {
      problems.push(`${name}: ${hits.length} skills match in ${home}${hits.length ? `: ${hits.map((s) => s.path).join(", ")}; set "path"` : ""}`);
      return [];
    }
    const dir = join(home, hits[0].path);
    return [{ name, entry, dir, real: real(dir) ?? dir, path: hits[0].path, ...stamp(hits[0].dir) }];
  });
  if (problems.length > 0) throw new Error(problems.join("\nsk: "));

  const table = agents(manifest.agents);
  const active = new Set(table.map((a) => a.write));
  // What each folder holds once the removals below are done: name -> where it leads.
  const folders = new Map();
  const listing = (folder) => {
    if (!folders.has(folder)) {
      const names = existsSync(folder) ? readdirSync(folder) : [];
      folders.set(folder, new Map(names.map((n) => [n, real(join(folder, n))])));
    }
    return folders.get(folder);
  };

  // A link goes when it leads nowhere, when sync made it, it still points
  // where sync pointed it, and that is no longer where a manifest skill lives,
  // or when it hands over the whole library and the manifest says not to.
  // An agent starting only clears up after sync itself.
  const removals = [];
  const wanted = new Set(skills.map((s) => s.real));
  const made = new Map(state.links.map((l) => [l.path, l.target]));
  const whole = new Set([real(library), real(home)].filter(Boolean));
  const exposed = [];
  for (const folder of agents().map((a) => a.write)) {
    for (const [name, target] of listing(folder)) {
      const path = join(folder, name);
      const text = linkText(path);
      if (text === undefined || (manifest.keep ?? []).includes(name)) continue;
      const mine = made.get(path) === text;
      let reason;
      // An agent the manifest no longer lists keeps everything but sync's own links.
      if (!active.has(folder)) reason = mine ? "that agent is not in the manifest" : undefined;
      else if (target === undefined) reason = mine || !unattended ? "dangling" : undefined;
      else if (mine && !wanted.has(target)) reason = skills.some((s) => s.name === name) ? "the skill moved" : "not in the manifest";
      else if (whole.has(target)) {
        if (manifest.exposeLibrary === false && !unattended) reason = "it exposes the whole library";
        else exposed.push(path);
      }
      if (!reason) continue;
      removals.push({ path, target: text, reason });
      listing(folder).delete(name);
    }
  }

  // Is the folder at `there` this skill: the skill itself, or a copy with the same files?
  const digests = new Map();
  const same = (there, skill) => {
    if (there === skill.real) return true;
    if (!there || !existsSync(join(there, "SKILL.md"))) return false;
    if (!digests.has(there)) digests.set(there, stamp(there).digest);
    return digests.get(there) === skill.digest;
  };

  const links = [];
  const skips = [];
  const reach = [];
  const clashes = [];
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
      const own = listing(agent.write);
      const linked = [...own].find(([, t]) => t === skill.real)?.[0];
      if (linked ?? (own.has(skill.name) && same(own.get(skill.name), skill))) {
        reach.push({ agent: agent.name, skill: skill.name, via: join(agent.write, linked ?? skill.name), ...(!linked && { copy: true }) });
        continue;
      }
      const path = join(agent.write, skill.name);
      if (own.has(skill.name)) {
        skips.push({ agent: agent.name, skill: skill.name, path, reason: "name taken by a different skill sync did not make" });
        continue;
      }
      links.push({ path, target: skill.dir, skill: skill.name });
      own.set(skill.name, skill.real);
      reach.push({ agent: agent.name, skill: skill.name, via: path, fresh: true });
    }
  }

  const stamps = skills
    .filter((s) => ["path", "version", "dirty", "digest"].some((k) => s.entry[k] !== s[k]))
    .map((s) => ({ skill: s.name, from: s.entry.version ?? null, to: s.version, dirty: s.dirty, digest: s.digest }));
  return { manifest, state, skills, removals, links, skips, reach, stamps, exposed, clashes, agents: table.map((a) => a.name) };
}

function apply(p, manifestFile, stateFile, stateDir) {
  // The state file is written even when a step fails, so a link made before
  // the failure is still known to be sync's.
  const gone = new Set();
  const added = [];
  try {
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
    if (added.length > 0 || links.length !== p.state.links.length) writeJson(stateFile, { links });
  }
  if (p.stamps.length > 0) {
    for (const s of p.skills) {
      p.manifest.skills[s.name] = { ...s.entry, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest };
    }
    // Through a linked manifest, so the link stays a link.
    writeJson(real(manifestFile), p.manifest);
  }

  const restamped = new Set(p.stamps.map((s) => s.skill));
  const ts = new Date().toISOString();
  const receipts = p.reach
    .filter((r) => r.fresh || restamped.has(r.skill))
    .map((r) => {
      const s = p.skills.find((k) => k.name === r.skill);
      return { ts, event: "install", skill: s.name, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest, agent: r.agent, via: r.via };
    });
  if (receipts.length > 0) {
    mkdirSync(stateDir, { recursive: true });
    appendFileSync(join(stateDir, "receipts.jsonl"), receipts.map((r) => `${JSON.stringify(r)}\n`).join(""));
  }
  return receipts.length;
}

// sync [--dry-run] [--manifest <file>] [--json] [--hook]
// --hook is for an agent's SessionStart hook: it says nothing, always exits 0,
// gives the network five seconds, and steps aside when another sync is running.
export function sync(flags) {
  // A mistyped --dry-run must not turn into a real run.
  const usage = (message) => {
    process.stderr.write(`sk: ${message}; usage: sync [--dry-run] [--manifest <file>] [--json] [--hook]\n`);
    return 2;
  };
  const mi = flags.indexOf("--manifest");
  if (mi !== -1 && (flags[mi + 1] === undefined || flags[mi + 1].startsWith("--"))) return usage("--manifest needs a file");
  const unknown = flags.filter((f, i) => !["--dry-run", "--json", "--manifest", "--hook"].includes(f) && !(mi !== -1 && i === mi + 1));
  if (unknown.length > 0) return usage(`sync does not take ${unknown.join(" ")}`);
  const dry = flags.includes("--dry-run");
  const unattended = flags.includes("--hook");
  if (dry && unattended) return usage("--hook does not go with --dry-run");
  const manifestFile = (mi !== -1 && flags[mi + 1]) || manifestPath();
  const stateDir = stateFolder();
  if (!unattended) return run({ dry, manifestFile, stateDir, json: flags.includes("--json"), say: (line) => console.log(line) });

  // One sync at a time. A lock left by a run that died is taken over after two minutes.
  const lock = join(stateDir, "sync.lock");
  try {
    mkdirSync(stateDir, { recursive: true });
    try {
      mkdirSync(lock);
    } catch {
      if (Date.now() - statSync(lock).mtimeMs < 120_000) return 0;
    }
    try {
      const code = run({ unattended, manifestFile, stateDir, say: () => {}, fail: (m) => appendFileSync(join(stateDir, "hook-errors.log"), `${new Date().toISOString()} sync ${m}\n`) });
      void code;
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  } catch {}
  return 0;
}

function run({ dry, unattended, manifestFile, stateDir, json, say, fail = (m) => process.stderr.write(`sk: ${m}\n`) }) {
  const stateFile = join(stateDir, "sync.json");
  let checkout;
  let p;
  try {
    if (!existsSync(manifestFile)) {
      throw new Error(`no manifest at ${manifestFile}; run: sk init, or pass --manifest <file>`);
    }
    const manifest = readJson(manifestFile);
    const state = readJson(stateFile, { links: [] });
    if (manifest.source) {
      const timeout = Number(process.env.SK_FETCH_TIMEOUT) || (unattended ? 5_000 : 30_000);
      checkout = prepare(manifest.source, { dry, unattended, timeout });
    }
    p = plan(manifest, state, { root: checkout?.root ?? library, home: checkout?.dir ?? library, unattended });
  } catch (e) {
    checkout?.done();
    fail(e.message);
    return e instanceof Refusal ? 1 : 2;
  }
  // The plan holds for the wanted commit, so the checkout may move to it now.
  let receipts = 0;
  try {
    if (!dry) checkout?.move();
  } catch (e) {
    checkout?.done();
    fail(e.message);
    return 1;
  }
  try {
    if (!dry) receipts = apply(p, manifestFile, stateFile, stateDir);
  } catch (e) {
    fail(`sync stopped part way: ${e.message}. Fix that and run it again; it picks up where it stopped`);
    return 1;
  } finally {
    checkout?.done();
  }
  const moved = checkout && checkout.head !== null && checkout.head !== checkout.target;
  if (json) {
    const { removals, links, skips, reach, stamps, exposed, clashes } = p;
    const identical = skips.length === 0 && clashes.length === 0 && exposed.length === 0;
    const source = checkout && { checkout: checkout.dir, from: checkout.head, to: checkout.target, notes: checkout.notes };
    say(JSON.stringify({ dryRun: Boolean(dry), source, identical, removals, links, skips, clashes, reach, stamps, exposed }, null, 1));
    return 0;
  }
  const verb = dry ? "would" : "did";
  for (const note of checkout?.notes ?? []) say(note);
  if (moved) say(`${verb} move ${checkout.dir} from ${checkout.head.slice(0, 12)} to ${checkout.target.slice(0, 12)}`);
  for (const r of p.removals) say(`${verb} remove ${r.path} -> ${r.target} (${r.reason})`);
  for (const l of p.links) say(`${verb} link ${l.path} -> ${l.target}`);
  for (const s of p.skips) say(`skipped ${s.skill} for ${s.agent}: ${s.path} (${s.reason})`);
  for (const c of p.clashes) say(`${c.agent} also finds a different ${c.skill} at ${c.path}`);
  for (const e of p.exposed) say(`${e} hands that agent the whole library; "exposeLibrary": false in the manifest removes it`);
  for (const s of p.stamps) {
    say(`${verb} stamp ${s.skill} ${s.to?.slice(0, 12) ?? "no commit"}${s.dirty ? " dirty" : ""} ${s.digest}`);
  }
  const changes = (moved ? 1 : 0) + p.removals.length + p.links.length + p.stamps.length;
  const reached = (a) => p.reach.filter((r) => r.agent === a).length;
  const at = checkout ? ` from ${checkout.dir} at ${checkout.target.slice(0, 12)}` : "";
  say(
    `${p.skills.length} skills in ${manifestFile}${at}: ${changes} change(s)${dry ? " pending (dry run, nothing written)" : ""}, ` +
      `${p.skips.length} skipped, ${receipts} receipt(s). Reachable: ${p.agents.map((a) => `${a} ${reached(a)}`).join(", ")}. ` +
      (p.skips.length + p.clashes.length + p.exposed.length === 0
        ? "Every agent gets the same skills"
        : `Not the same in every agent: ${p.skips.length} skipped, ${p.clashes.length} other cop${p.clashes.length === 1 ? "y" : "ies"} under a manifest name, ` +
          `${p.exposed.length} link(s) to the whole library`),
  );
  return 0;
}
