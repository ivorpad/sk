import { createHash, randomUUID } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, rmdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export type AdoptionTarget = { agent: string; id: string; dir: string };
export type AdoptionCopy = { name?: string; src: string; digest: string; mtime: number; profile: string; profiles: string[] };
export type AdoptionConflict = { name: string; copies: AdoptionCopy[] };
export type Resolutions = Map<string, string> | Record<string, string>;
export type AdoptionOptions = { resolve?: Resolutions; sharedDir?: string; only?: string[] };
// A receipt from an older setup may lack profiles and writes.
export type AdoptionMove = {
  profile: string; profiles?: string[]; name: string; src: string; dest: string; digest: string; keep: boolean; writes?: boolean;
  backup: string; replaced?: { digest: string; backup: string };
};
export type AdoptionPlan = { moves: AdoptionMove[]; conflicts: AdoptionConflict[]; skipped: string[] };

const entry = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const profileName = (target: AdoptionTarget) => target.agent === "shared" ? "shared" : target.agent + "@" + target.id;

export function treeDigest(dir: string) {
  const hash = createHash("sha256");
  function visit(path: string, rel: string) {
    const st = lstatSync(path);
    hash.update(JSON.stringify([rel, st.mode & 0o777, st.isFile() ? "file" : st.isDirectory() ? "dir" : "link"]));
    if (st.isDirectory()) for (const name of readdirSync(path).sort()) visit(join(path, name), join(rel, name));
    else if (st.isSymbolicLink()) hash.update(readlinkSync(path));
    else if (st.isFile()) hash.update(createHash("sha256").update(readFileSync(path)).digest());
    else throw Error("Unsupported file in skill: " + path);
  }
  visit(dir, ".");
  return hash.digest("hex");
}

export function planAdoptions(targets: readonly AdoptionTarget[], library: string, options: AdoptionOptions = {}): AdoptionPlan {
  const resolutions = options.resolve instanceof Map ? options.resolve : new Map(Object.entries(options.resolve ?? {}));
  const sources = [...targets, { agent: "shared", id: "default", dir: options.sharedDir ?? join(homedir(), ".agents") }];
  const roots = new Map<string, AdoptionTarget & { root: string; profiles: string[] }>();
  for (const target of sources) {
    const folder = join(target.dir, "skills");
    if (!existsSync(folder)) continue;
    const root = realpathSync(folder);
    if (!roots.has(root)) roots.set(root, { ...target, root, profiles: [] });
    roots.get(root)?.profiles.push(profileName(target));
  }
  const groups = new Map<string, AdoptionCopy[]>();
  for (const target of roots.values()) for (const name of readdirSync(target.root).sort()) {
    const src = join(target.root, name);
    if (name === "sk" || name.startsWith(".") || !existsSync(join(src, "SKILL.md")) || entry(src)?.isSymbolicLink()) continue;
    if (options.only && !options.only.includes(name)) continue;
    const dest = join(library, name);
    if (existsSync(dest) && realpathSync(dest) === realpathSync(src)) continue;
    const inside = relative(src, resolve(dest));
    if (!inside.startsWith("..") && !isAbsolute(inside)) throw Error("Library is inside " + src);
    const item = { name, src, digest: treeDigest(src), mtime: statSync(src).mtimeMs, profile: profileName(target), profiles: target.profiles };
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)?.push(item);
  }
  const moves: AdoptionMove[] = [], conflicts: AdoptionConflict[] = [], skipped: string[] = [];
  for (const [name, copies] of groups) {
    const base = join(library, name), current = entry(base);
    const existing: AdoptionCopy | null = current ? { src: base, digest: treeDigest(base), mtime: statSync(base).mtimeMs, profile: "library", profiles: [] } : null;
    const variants = new Set([...copies, ...(existing ? [existing] : [])].map(copy => copy.digest));
    const conflict = variants.size > 1;
    if (conflict) conflicts.push({ name, copies: [...copies, ...(existing ? [existing] : [])] });
    const choice = resolutions.get(name) ?? "skip";
    if (conflict && choice === "skip") {
      skipped.push(name);
      continue;
    }
    if (!["skip", "newest", "both"].includes(choice)) throw Error("Unknown adoption resolution for " + name);
    const newest = [...copies, ...(existing ? [existing] : [])].sort((a, b) => b.mtime - a.mtime || a.src.localeCompare(b.src))[0];
    const destinations = new Map<string, string>();
    let replacementAssigned = false;
    for (const copy of copies) {
      let dest = base;
      if (conflict && choice === "both") {
        if (existing?.digest === copy.digest) dest = base;
        else if (destinations.has(copy.digest)) dest = destinations.get(copy.digest) ?? dest;
        else {
          const suffix = copy.profile.replaceAll("@", "-");
          dest = join(library, name + "-" + suffix);
          let index = 2;
          while ((entry(dest) && treeDigest(dest) !== copy.digest) || [...destinations].some(([digest, path]) => path === dest && digest !== copy.digest)) dest = join(library, name + "-" + suffix + "-" + index++);
        }
      }
      destinations.set(copy.digest, dest);
      const writes = !conflict || choice === "both" || copy.digest === newest.digest;
      const move: AdoptionMove = {
        profile: copy.profile, profiles: copy.profiles, name, src: copy.src, dest,
        digest: copy.digest, keep: !!entry(dest) && !(conflict && choice === "newest" && existing?.digest !== newest.digest), writes,
        backup: join(dirname(dirname(copy.src)), ".sk-adopt-" + randomUUID(), name),
      };
      if (conflict && choice === "newest" && writes && existing && existing.digest !== newest.digest && !replacementAssigned) {
        replacementAssigned = true;
        move.replaced = { digest: existing.digest, backup: join(library, ".sk-adopt-" + randomUUID(), name) };
      }
      moves.push(move);
    }
  }
  return { moves, conflicts, skipped };
}


export function moveSkill(move: AdoptionMove) {
  if (entry(move.backup)) return;
  if (!entry(move.src) || treeDigest(move.src) !== move.digest) throw Error("Skill changed before adoption: " + move.src);
  if (move.writes !== false) {
    if (move.replaced && !entry(move.replaced.backup) && entry(move.dest)) {
      if (treeDigest(move.dest) !== move.replaced.digest) throw Error("Library copy changed: " + move.dest);
      mkdirSync(dirname(move.replaced.backup), { recursive: true, mode: 0o700 });
      renameSync(move.dest, move.replaced.backup);
    }
    if (!entry(move.dest)) {
      mkdirSync(dirname(move.dest), { recursive: true });
      const stage = move.dest + ".sk-" + randomUUID();
      try {
        cpSync(move.src, stage, { recursive: true, verbatimSymlinks: true });
        if (treeDigest(stage) !== move.digest) throw Error("Copy verification failed: " + move.src);
        renameSync(stage, move.dest);
      } finally { rmSync(stage, { recursive: true, force: true }); }
    }
    if (treeDigest(move.dest) !== move.digest) throw Error("Library copy changed: " + move.dest);
  }
  mkdirSync(dirname(move.backup), { recursive: true, mode: 0o700 });
  renameSync(move.src, move.backup);
}

export function restoreAdoptions(moves: AdoptionMove[], options: { retainedMoves?: AdoptionMove[] } = {}) {
  for (const move of moves) {
    if (!entry(move.backup)) continue;
    if (entry(move.src)) throw Error("Restore destination already exists: " + move.src);
    mkdirSync(dirname(move.src), { recursive: true });
    renameSync(move.backup, move.src);
    rmdirSync(dirname(move.backup));
  }
  for (const [dest, owners] of Map.groupBy(moves, move => move.dest)) {
    if (options.retainedMoves?.some(move => move.dest === dest)) continue;
    const libraryCopy = entry(dest);
    const writers = owners.filter(move => move.writes !== false);
    if (libraryCopy?.isDirectory() && writers.length && !writers.some(move => move.keep && !move.replaced)) {
      const digest = treeDigest(dest);
      const restored = writers.some(move => {
        const copy = entry(move.src);
        return copy?.isDirectory() && (copy.dev !== libraryCopy.dev || copy.ino !== libraryCopy.ino) && move.digest === digest && treeDigest(move.src) === digest;
      });
      if (restored) rmSync(dest, { recursive: true });
      else console.log("Kept adopted skill at " + dest);
    } else if (libraryCopy) console.log("Kept adopted skill at " + dest);
    for (const move of owners) if (move.replaced && entry(move.replaced.backup)) {
      if (!entry(dest)) {
        renameSync(move.replaced.backup, dest);
        rmdirSync(dirname(move.replaced.backup));
      } else console.log("Kept previous library skill at " + move.replaced.backup);
    }
  }
}
