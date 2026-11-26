// sk sync: install the skills a manifest lists into each agent's native skill
// folder, as symlinks to the library, and stamp each with its version.
//
// Manifest: $SK_MANIFEST, else ~/.config/sk/manifest.json
//   { "version": 1, "skills": { "vault": { "tier": "always-on" } } }
// sync fills in path, version (the last commit that touched the skill),
// dirty (uncommitted changes, or no commit at all) and digest (its files).
// State: $SK_STATE, else ~/.local/state/sk: receipts.jsonl gets one line per
// skill and agent whenever a skill arrives or its version changes, and
// sync.json lists the links sync made, the only live links it ever removes.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { library, localSkills } from "./library.mjs";

const TIERS = ["always-on", "core", "domain"];

// Where each agent looks for skills, in the order sync fills them. `write` is
// the agent's own folder. `reads` are all the folders it loads from, so a skill
// one agent's folder already holds is not linked again for the next agent.
// Codex scans below a linked folder, so a link to the whole library counts.
// Read folders: Cursor and OpenCode skills docs, checked 26 Nov 2026.
function agents() {
  const home = homedir();
  const claude = join(process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "skills");
  const codex = join(process.env.CODEX_HOME || join(home, ".codex"), "skills");
  const shared = join(home, ".agents", "skills");
  const opencode = join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "opencode", "skills");
  const cursor = join(home, ".cursor", "skills");
  return [
    { name: "claude", write: claude, reads: [claude] },
    { name: "codex", write: codex, reads: [codex, shared], deep: true },
    { name: "opencode", write: opencode, reads: [opencode, claude, shared] },
    { name: "cursor", write: cursor, reads: [cursor, shared, claude, codex] },
  ];
}

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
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
// with uncommitted changes.
function stamp(dir) {
  const git = (...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" });
  const version = git("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version === null || git("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const hash = createHash("sha256");
  const walk = (at, rel) => {
    for (const e of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if ([".git", "node_modules", ".DS_Store"].includes(e.name)) continue;
      const path = join(at, e.name);
      const name = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path, name);
      else if (e.isFile()) hash.update(`${name}\0`).update(readFileSync(path)).update("\0");
    }
  };
  walk(dir, "");
  return { version, dirty, digest: hash.digest("hex").slice(0, 16) };
}

// Everything sync would do, as data: nothing here writes.
function plan(manifestFile, stateFile) {
  if (!existsSync(manifestFile)) {
    throw new Error(`no manifest at ${manifestFile}; write {"version":1,"skills":{"<name>":{"tier":"always-on"}}} there or pass --manifest <file>`);
  }
  const manifest = readJson(manifestFile);
  const state = readJson(stateFile, { links: [] });
  const known = localSkills();
  const skills = Object.entries(manifest.skills ?? {}).map(([name, entry]) => {
    if (!TIERS.includes(entry.tier)) throw new Error(`${name}: tier must be one of ${TIERS.join(", ")}`);
    const hits = known.filter((s) => (entry.path ? s.path === entry.path : s.name === name));
    if (hits.length !== 1) {
      throw new Error(`${name}: ${hits.length} skills match in ${library}${hits.length ? `: ${hits.map((s) => s.path).join(", ")}; set "path"` : ""}`);
    }
    // `inside` is where the skill sits in the library, which differs from
    // `real` when the library folder is itself a link to another checkout.
    const inside = join(real(library), hits[0].path);
    return { name, entry, dir: hits[0].dir, real: real(hits[0].dir), inside, path: hits[0].path, ...stamp(hits[0].dir) };
  });

  const table = agents();
  // What each folder holds once the removals below are done: name -> where it leads.
  const folders = new Map();
  const listing = (root) => {
    if (!folders.has(root)) {
      const names = existsSync(root) ? readdirSync(root) : [];
      folders.set(root, new Map(names.map((n) => [n, real(join(root, n))])));
    }
    return folders.get(root);
  };

  const removals = [];
  const wanted = new Set(skills.map((s) => s.real));
  for (const root of table.map((a) => a.write)) {
    for (const [name, target] of listing(root)) {
      const path = join(root, name);
      if (!isLink(path)) continue;
      const dropped = state.links.includes(path) && !wanted.has(target);
      if (target !== undefined && !dropped) continue;
      removals.push({ path, reason: target === undefined ? "dangling" : "not in the manifest" });
      listing(root).delete(name);
    }
  }

  const links = [];
  const skips = [];
  const reach = [];
  for (const agent of table) {
    for (const skill of skills) {
      const via = agent.reads.flatMap((root) =>
        [...listing(root)]
          .filter(([, t]) => t === skill.real || (agent.deep && t && skill.inside.startsWith(t + sep)))
          .map(([n]) => join(root, n)),
      )[0];
      if (via) {
        reach.push({ agent: agent.name, skill: skill.name, via });
        continue;
      }
      // Another skill already answers to this name for this agent: leave both alone.
      const taken = agent.reads.map((root) => join(root, skill.name)).find((p) => listing(dirname(p)).has(skill.name));
      if (taken) {
        skips.push({ agent: agent.name, skill: skill.name, path: taken, reason: "name taken by a skill sync did not make" });
        continue;
      }
      const path = join(agent.write, skill.name);
      links.push({ path, target: skill.dir, skill: skill.name });
      listing(agent.write).set(skill.name, skill.real);
      reach.push({ agent: agent.name, skill: skill.name, via: path, fresh: true });
    }
  }

  const stamps = skills
    .filter((s) => ["path", "version", "dirty", "digest"].some((k) => s.entry[k] !== s[k]))
    .map((s) => ({ skill: s.name, from: s.entry.version ?? null, to: s.version, dirty: s.dirty, digest: s.digest }));
  return { manifest, state, skills, removals, links, skips, reach, stamps };
}

function apply(p, manifestFile, stateFile, stateDir) {
  for (const r of p.removals) {
    if (isLink(r.path)) rmSync(r.path);
  }
  for (const l of p.links) {
    mkdirSync(dirname(l.path), { recursive: true });
    symlinkSync(l.target, l.path, "dir");
  }
  if (p.stamps.length > 0) {
    for (const s of p.skills) {
      p.manifest.skills[s.name] = { ...s.entry, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest };
    }
    writeJson(manifestFile, p.manifest);
  }
  const gone = new Set(p.removals.map((r) => r.path));
  const made = [...p.state.links.filter((l) => !gone.has(l)), ...p.links.map((l) => l.path)];
  if (p.links.length > 0 || made.length !== p.state.links.length) writeJson(stateFile, { links: made });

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

// sync [--dry-run] [--manifest <file>] [--json]
export function sync(flags) {
  const dry = flags.includes("--dry-run");
  const mi = flags.indexOf("--manifest");
  const manifestFile =
    (mi !== -1 && flags[mi + 1]) || process.env.SK_MANIFEST || join(homedir(), ".config", "sk", "manifest.json");
  const stateDir = process.env.SK_STATE || join(homedir(), ".local", "state", "sk");
  const stateFile = join(stateDir, "sync.json");
  let p;
  try {
    p = plan(manifestFile, stateFile);
  } catch (e) {
    process.stderr.write(`sk: ${e.message}\n`);
    return 2;
  }
  const receipts = dry ? 0 : apply(p, manifestFile, stateFile, stateDir);
  if (flags.includes("--json")) {
    const { removals, links, skips, reach, stamps } = p;
    console.log(JSON.stringify({ dryRun: dry, removals, links, skips, reach, stamps }, null, 1));
    return 0;
  }
  const verb = dry ? "would" : "did";
  for (const r of p.removals) console.log(`${verb} remove ${r.path} (${r.reason})`);
  for (const l of p.links) console.log(`${verb} link ${l.path} -> ${l.target}`);
  for (const s of p.skips) console.log(`skipped ${s.skill} for ${s.agent}: ${s.path} (${s.reason})`);
  for (const s of p.stamps) {
    console.log(`${verb} stamp ${s.skill} ${s.to?.slice(0, 12) ?? "no commit"}${s.dirty ? " dirty" : ""} ${s.digest}`);
  }
  const changes = p.removals.length + p.links.length + p.stamps.length;
  const reached = (a) => p.reach.filter((r) => r.agent === a).length;
  console.log(
    `${p.skills.length} skills in ${manifestFile}: ${changes} change(s)${dry ? " pending (dry run, nothing written)" : ""}, ` +
      `${p.skips.length} skipped, ${receipts} receipt(s). Reachable: ${agents().map((a) => `${a.name} ${reached(a.name)}`).join(", ")}`,
  );
  return 0;
}
