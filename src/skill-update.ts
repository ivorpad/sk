// sk update <link>: bring the library's copies of a repository's skills up to
// date, wherever in the library they are, with a diff and a choice for each
// change. Nothing a user edited is replaced without their say, no library
// skill is deleted, and a namespaced copy (<group>:<name>) stays so: a TLA+
// model of this decision checked those over every order of upstream changes,
// edits and runs, and test/skill-update.test.ts holds decide to its table.
// The upstream commit each copy matches (its base) goes to sk's state.json,
// "bases", by the copy's real path, and upstream's files at that commit to
// <sk data>/bases: the library gets no files of sk's. Like a package's
// upstream tarball beside its patch series, the snapshot is what a copy's own
// changes are measured against, so an update needs no fetch of the old commit
// and survives an upstream that rewrote its history.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import * as prompts from "@clack/prompts";
import { catalog } from "./sources.ts";
import { openSkillRepository, type SkillRepository } from "./skill-fetch.ts";
import { importedDigest } from "./skill-import.ts";
import { dataDir } from "./paths.ts";
import { readStateEntry, writeStateEntry } from "./state.ts";
import { sync } from "./sync.ts";

const ORIGIN = ".sk-origin.json";
// Files a copy holds for itself: never compared, never removed.
const OWN = new Set([ORIGIN, ".DS_Store", ".git"]);

type Files = Map<string, Buffer>;
export type Decision = "extra" | "new" | "same" | "keep" | "take" | "merge" | "ask";
type Origin = { kind?: string; repo?: string; commit?: string; subpath?: string; snapshot?: string };
type Spelling = (text: string, skillFile: boolean) => string;
// back takes the group off; forward puts it back the way the copy has it, when that can be learned.
type Namespace = { group: string; back: Spelling; forward?: Spelling };
// upstream, plain, base and merged are without the namespace; local is the copy as it is.
type Row = { name: string; decision: Decision; upstream?: Files; raw?: Files; path?: string; dir?: string; local?: Files; plain?: Files; base?: Files; ns?: Namespace; merged?: Files; conflict?: boolean };

// The model's Decide. Each argument is a digest of the files upstream has, in the copy's spelling.
export function decide(upstream: string | undefined, local: string | undefined, base: string | undefined): Decision {
  if (upstream === undefined) return "extra";
  if (local === undefined) return "new";
  if (local === upstream) return "same";
  if (base === undefined) return "ask";
  if (upstream === base) return "keep";
  if (local === base) return "take";
  return "merge";
}

function read(dir: string, into: Files = new Map(), at = ""): Files {
  if (!existsSync(dir)) return into;
  for (const name of readdirSync(dir).sort()) {
    if (OWN.has(name)) continue;
    const path = join(dir, name), local = at ? at + "/" + name : name;
    const st = lstatSync(path);
    if (st.isDirectory()) read(path, into, local);
    else if (st.isFile()) into.set(local, readFileSync(path));
  }
  return into;
}

// A copy's files compared over the paths upstream has: files only the copy has are its own additions.
const digest = (files: Files, over: Files) => JSON.stringify([...over.keys()].map(path => [path, files.get(path)?.toString("base64") ?? null]));
const text = (data: Buffer) => !data.includes(0);
const map = (files: Files, f: Spelling) =>
  new Map([...files].map(([path, data]) => [path, text(data) ? Buffer.from(f(data.toString("utf8"), path === "SKILL.md")) : data]));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME = /^name:[ \t]*.*$/m;
// A copy namespaced as <group>:<name>: its SKILL.md name says so. The copy's
// own rewrite is learned as the characters around each namespaced name (a
// backtick on both sides, a slash before a space), and kept only when undoing
// and redoing it gives back every file of the copy byte for byte. A copy
// namespaced by hand, unevenly, gets its namespace back by a merge instead.
function learnNamespace(name: string, local: Files, siblings: string[]): Namespace | undefined {
  const line = NAME.exec(local.get("SKILL.md")?.toString("utf8") ?? "")?.[0];
  const group = line && new RegExp(`^name:[ \\t]*["']?([\\w.-]+):${escape(name)}["']?[ \\t]*$`).exec(line)?.[1];
  if (!group || !line) return undefined;
  const names = [...siblings].sort((a, b) => b.length - a.length).map(escape).join("|");
  const prefixed = new RegExp(`(?<![\\w.-])${escape(group)}:(${names})(?![\\w-])`, "g");
  const bare = new RegExp(`(?<![\\w.:-])(${names})(?![\\w-])`, "g");
  const pair = (t: string, at: number, length: number) => (t[at - 1] ?? "^") + (t[at + length] ?? "$");
  const around = new Set<string>();
  for (const data of local.values()) if (text(data)) {
    const t = data.toString("utf8");
    for (const m of t.matchAll(prefixed)) around.add(pair(t, m.index, m[0].length));
  }
  const forward: Spelling = (t, skillFile) => {
    const out = t.replace(bare, (m: string, _n: string, at: number, all: string) => (around.has(pair(all, at, m.length)) ? `${group}:${m}` : m));
    return skillFile ? out.replace(NAME, line) : out;
  };
  const back: Spelling = (t, skillFile) => (skillFile ? t.replace(NAME, `name: ${name}`) : t).replace(prefixed, "$1");
  const proven = [...local].every(([path, data]) => !text(data) || forward(back(data.toString("utf8"), path === "SKILL.md"), path === "SKILL.md") === data.toString("utf8"));
  return { group, back, ...(proven && { forward }) };
}

// Where the library keeps this repository's skills: the folder holding most
// of them, at any depth. A same-named skill elsewhere is another skill.
function placeFor(names: string[]) {
  const bare = (s: { name: string; title?: string }) => (s.title ?? s.name).replace(/^[\w.-]+:/, "");
  const found = catalog(undefined, { includeSelf: true }).filter(s => names.includes(basename(s.dir)) || names.includes(bare(s)));
  const count = new Map<string, number>();
  for (const s of found) count.set(dirname(s.dir), (count.get(dirname(s.dir)) ?? 0) + 1);
  const folder = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!folder) return undefined;
  const local = new Map<string, string>();
  for (const s of found) if (dirname(s.dir) === folder) local.set(names.includes(basename(s.dir)) ? basename(s.dir) : bare(s), s.dir);
  const extras = readdirSync(folder).filter(n => existsSync(join(folder, n, "SKILL.md")) && ![...local.values()].includes(join(folder, n)));
  return { folder, local, extras };
}

function mergeFile(ours: Buffer | undefined, base: Buffer | undefined, theirs: Buffer | undefined): { data?: Buffer; conflict: boolean } {
  if (ours && theirs && ours.equals(theirs)) return { data: ours, conflict: false };
  if (!base) return ours && theirs ? { data: ours, conflict: true } : { data: ours ?? theirs, conflict: false };
  if (ours?.equals(base)) return { data: theirs, conflict: false };
  if (theirs?.equals(base)) return { data: ours, conflict: false };
  if (!ours || !theirs || !text(ours) || !text(theirs)) return { data: ours, conflict: true };
  const dir = mkdtempSync(join(tmpdir(), "sk-merge-"));
  try {
    for (const [n, d] of [["ours", ours], ["base", base], ["theirs", theirs]] as const) writeFileSync(join(dir, n), d);
    const r = spawnSync("git", ["merge-file", "-p", join(dir, "ours"), join(dir, "base"), join(dir, "theirs")], { maxBuffer: 64 * 1024 * 1024 });
    return { data: r.stdout, conflict: r.status !== 0 };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function diff(a: Files | undefined, b: Files, label: string, all = false) {
  const dir = mkdtempSync(join(tmpdir(), "sk-diff-"));
  try {
    mkdirSync(join(dir, "library"));
    mkdirSync(join(dir, "upstream"));
    for (const [side, files] of [["library", a ?? new Map()], ["upstream", b]] as const)
      for (const [path, data] of files) if (all || b.has(path)) { mkdirSync(dirname(join(dir, side, path)), { recursive: true }); writeFileSync(join(dir, side, path), data); }
    const r = spawnSync("git", ["diff", "--no-index", "--stat", "-p", process.stdout.isTTY ? "--color" : "--no-color", "library", "upstream"], { cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return `--- ${label}\n` + r.stdout;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const snapshotDir = (id: string) => join(dataDir(), "bases", id);
function record(dir: string, repo: SkillRepository, path: string, files: Files) {
  const id = createHash("sha256").update(realpathSync(dir)).digest("hex").slice(0, 32), at = snapshotDir(id);
  rmSync(at, { recursive: true, force: true });
  for (const [p, d] of files) { mkdirSync(dirname(join(at, p)), { recursive: true }); writeFileSync(join(at, p), d); }
  writeStateEntry("bases", realpathSync(dir), { kind: "repo", repo: repo.repo, ref: repo.ref, commit: repo.commit, subpath: path, snapshot: id });
}
// The base sk recorded, else the origin an import (sk add) wrote beside the skill.
function baseOf(dir: string): Origin {
  const saved = readStateEntry("bases", realpathSync(dir));
  if (saved && typeof saved === "object") return saved as Origin;
  return existsSync(join(dir, ORIGIN)) ? JSON.parse(readFileSync(join(dir, ORIGIN), "utf8")) : {};
}
// A skill's new files, plus every file only the copy has, staged beside it and swapped in.
function write(dir: string, files: Files, keep: Files, repo: SkillRepository, path: string, raw: Files) {
  const stage = `${dir}.sk-update-${process.pid}`, old = `${dir}.sk-old-${process.pid}`;
  rmSync(stage, { recursive: true, force: true });
  for (const [p, d] of new Map([...keep, ...files])) { mkdirSync(dirname(join(stage, p)), { recursive: true }); writeFileSync(join(stage, p), d); }
  // An import's own record (sk add, sk outdated) moves to the new commit with it.
  if (existsSync(join(dir, ORIGIN))) {
    const origin = { ...JSON.parse(readFileSync(join(dir, ORIGIN), "utf8")), ref: repo.ref, commit: repo.commit };
    writeFileSync(join(stage, ORIGIN), JSON.stringify({ ...origin, digest: importedDigest(stage), digestVersion: 2 }, null, 2) + "\n");
  }
  if (existsSync(dir)) renameSync(dir, old);
  renameSync(stage, dir);
  rmSync(old, { recursive: true, force: true });
  record(dir, repo, path, raw);
}

// Files without the namespace, spelled the way the copy spells them: by its
// learned rewrite, else by merging them onto the copy, which keeps the copy's
// spelling on every line they leave alone.
function respell(r: Row, files: Files): Files {
  if (!r.ns) return files;
  if (r.ns.forward) return map(files, r.ns.forward);
  return new Map([...files].map(([p, d]) => {
    const m = r.local?.has(p) && text(d) ? mergeFile(r.local.get(p), r.plain!.get(p), d) : undefined;
    return [p, m && !m.conflict && m.data ? m.data : d];
  }));
}

const LABEL: Record<Decision, string> = { extra: "only in the library, left as it is", new: "new upstream", same: "the same", keep: "only your edits, kept", take: "changed upstream", merge: "changed upstream and by you", ask: "differs, with no record of which copy it came from" };

export async function updateFromLink(link: string, { yes = false, dry = false, patches = false }: { yes?: boolean; dry?: boolean; patches?: boolean }) {
  const repo = await openSkillRepository(link);
  const bases = new Map<string, SkillRepository>();
  try {
    const picked = await repo.checkout(repo.skills.map(s => s.path));
    const names = picked.map(s => (s.path === "." ? s.name : basename(s.path)));
    const place = placeFor(names);
    if (!place) throw Error(`no copy of these skills in the library; add them with sk add ${link}`);
    const rows: Row[] = [];
    for (const [i, s] of picked.entries()) {
      const name = names[i], dir = place.local.get(name), upstream = read(s.dir);
      if (!dir) { rows.push({ name, decision: "new", upstream, raw: upstream, path: s.path }); continue; }
      const local = read(dir);
      const ns = learnNamespace(name, local, names);
      // Everything compared without the namespace, so only real changes differ.
      const spell = (files: Files) => (ns ? map(files, ns.back) : files);
      const plain = spell(local);
      const origin = baseOf(dir);
      let base: Files | undefined;
      const kept = origin.snapshot && existsSync(snapshotDir(origin.snapshot)) ? read(snapshotDir(origin.snapshot)) : undefined;
      if (kept && origin.repo === repo.repo && origin.subpath === s.path) base = spell(kept);
      else if (origin.kind === "repo" && origin.commit && origin.repo === repo.repo && origin.subpath === s.path) {
        if (!bases.has(origin.commit)) bases.set(origin.commit, await openSkillRepository(repo.repo, { ref: origin.commit }));
        const [old] = await bases.get(origin.commit)!.checkout([s.path]).catch(() => [undefined]);
        if (old) base = spell(read(old.dir));
      }
      const theirs = spell(upstream);
      const decision = decide(digest(theirs, theirs), digest(plain, theirs), base && digest(base, theirs));
      const row: Row = { name, decision, upstream: theirs, raw: upstream, path: s.path, dir, local, plain, base, ns };
      // Your patch: this copy against upstream's files at its base, the namespace included.
      if (patches && kept) console.log(diff(kept, local, `${name}: your changes to upstream ${origin.commit?.slice(0, 12)}`, true));
      if (decision === "merge" && base) {
        row.merged = new Map();
        row.conflict = false;
        for (const p of new Set([...theirs.keys(), ...base.keys()])) {
          const m = mergeFile(plain.get(p), base.get(p), theirs.get(p));
          if (m.data) row.merged.set(p, m.data);
          row.conflict ||= m.conflict;
        }
      }
      rows.push(row);
    }
    for (const name of place.extras) rows.push({ name, decision: "extra", dir: join(place.folder, name) });

    console.log(`${repo.repo.replace(/\.git$/, "")} at ${repo.commit.slice(0, 12)}, against ${place.folder}:`);
    const unlearned = (r: Row) => !!r.ns && !r.ns.forward && r.decision !== "same" && r.decision !== "keep";
    for (const d of ["new", "take", "merge", "ask", "keep", "same", "extra"] as Decision[]) {
      const of = rows.filter(r => r.decision === d);
      if (of.length) console.log(`  ${LABEL[d]} (${of.length}): ${of.map(r => r.name + (r.conflict ? " [conflict]" : "") + (unlearned(r) ? " [namespace by merge]" : "")).join(", ")}`);
    }
    const changes = rows.filter(r => ["new", "take", "merge", "ask"].includes(r.decision));
    // Copies that differ from upstream in the same files are shown and asked about together.
    const differing = (r: Row) => [...r.upstream!].filter(([p, d]) => !r.plain?.get(p)?.equals(d)).map(([p]) => p).join(", ");
    const groups = new Map<string, Row[]>();
    for (const r of changes) { const key = r.decision + ":" + (r.conflict ? "!" : "") + differing(r); groups.set(key, [...(groups.get(key) ?? []), r]); }
    // Every skill's own diff: a group shares changed paths, not changes.
    for (const r of changes) console.log(diff(r.plain, r.decision === "merge" && !r.conflict ? r.merged! : r.upstream!, r.name));
    if (dry || !changes.length) return 0;

    // Preselected: new skills, upstream-only changes and clean merges. Anything
    // else is asked one by one, and keeps the library's copy unless told otherwise.
    const safe = (r: Row) => r.decision === "new" || r.decision === "take" || (r.decision === "merge" && !r.conflict);
    const chosen = new Map<Row, "take" | "overwrite">();
    if (yes) for (const r of changes.filter(safe)) chosen.set(r, "take");
    else if (process.stdin.isTTY && process.stdout.isTTY) {
      if (changes.some(safe)) {
        const picks = await prompts.multiselect({ message: "Apply these?", options: changes.filter(safe).map(r => ({ value: r.name, label: `${r.name} (${LABEL[r.decision]})` })), initialValues: changes.filter(safe).map(r => r.name), required: false });
        if (prompts.isCancel(picks)) return 1;
        for (const r of changes.filter(safe)) if ((picks as string[]).includes(r.name)) chosen.set(r, "take");
      }
      for (const of of groups.values()) {
        if (safe(of[0])) continue;
        const who = of.length > 1 ? `${of.length} skills (${of.map(r => r.name).join(", ")})` : of[0].name;
        const how = await prompts.select({ message: `${who}: ${LABEL[of[0].decision]}${of[0].conflict ? ", and merging conflicts" : ""}, in ${differing(of[0])}. Each one's diff is above.`, initialValue: "keep", options: [
          { value: "keep", label: of.length > 1 ? "keep the library's copy of all of them" : "keep the library's copy" },
          { value: "overwrite", label: of.length > 1 ? `take upstream's for all ${of.length}, replacing what differs` : "take upstream's, replacing what differs" },
          ...(of.length > 1 ? [{ value: "each", label: "decide for each one" }] : []),
        ] });
        if (prompts.isCancel(how)) return 1;
        if (how === "overwrite") for (const r of of) chosen.set(r, "overwrite");
        if (how === "each") for (const r of of) {
          const one = await prompts.select({ message: `${r.name}: take upstream's ${differing(r)}?`, initialValue: "keep", options: [{ value: "keep", label: "keep the library's copy" }, { value: "overwrite", label: "take upstream's" }] });
          if (prompts.isCancel(one)) return 1;
          if (one === "overwrite") chosen.set(r, "overwrite");
        }
      }
    } else {
      console.log("Nothing written. Run it in a terminal to choose, or add --yes to apply new skills, upstream-only changes and clean merges.");
      return 0;
    }

    // A new skill follows the namespace the folder's other copies use.
    const sibling = rows.find(r => r.ns?.forward)?.ns ?? rows.find(r => r.ns)?.ns;
    for (const [r, how] of chosen) {
      if (r.decision === "new") {
        const files = sibling ? map(r.upstream!, (t, skillFile) => { const out = sibling.forward ? sibling.forward(t, false) : t; return skillFile ? out.replace(NAME, `name: "${sibling.group}:${r.name}"`) : out; }) : r.upstream!;
        write(join(place.folder, r.name), files, new Map(), repo, r.path!, r.raw!);
      } else {
        // Files only the copy has stay, and so do files the copy has that upstream never did.
        const own = new Map([...read(r.dir!)].filter(([p]) => !r.upstream!.has(p) && !r.base?.has(p)));
        write(r.dir!, respell(r, how === "take" && r.decision === "merge" ? r.merged! : r.upstream!), own, repo, r.path!, r.raw!);
      }
      console.log(`updated ${r.name}`);
    }
    // A copy that is already the same gets its base, so the next update can tell your edits from upstream's.
    for (const r of rows.filter(r => r.decision === "same" && r.dir)) record(r.dir!, repo, r.path!, r.raw!);
    return chosen.size ? sync([]) : 0;
  } finally {
    repo.cleanup();
    for (const b of bases.values()) b.cleanup();
  }
}
