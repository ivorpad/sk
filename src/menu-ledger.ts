// What sync placed in a menu besides the text files it writes: each link and
// the file it leads to, and each copy made where a link cannot be (Windows
// without the right) with the SHA-256 of the bytes it copied. The record lives
// in the menu's mark, .sk-menu.json, by path from the menu's root. Sync
// replaces or removes such a path only while it is still what the record
// says, so a copy someone edited, a file that was there first and a link
// someone added all stay.
import { createHash } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

import { fold } from "./menu-files.ts";

export type Placed = { link: string } | { sha256: string };
export type MenuMark = { entries: string[]; placed?: Record<string, Placed>; [key: string]: unknown };
export const MARK = ".sk-menu.json";

// An entry the mark may name: a path of plain folder names below the menu's
// root. Anything else in a damaged or edited mark is ignored, never removed.
const plain = (path: unknown) => typeof path === "string" && path.length > 0 && path.split(/[\\/]/).every((part) => /^[A-Za-z0-9._:-]+$/.test(part) && (process.platform !== "win32" || !part.includes(":")) && part !== "." && part !== "..");
// A placed path: below one of the mark's entries, with no part that climbs out.
const below = (path: string, entries: string[]) =>
  entries.some((e) => path.startsWith(e + "/")) && path.split("/").every((part) => part && part !== "." && part !== ".." && !/[\\\0]/.test(part));
const record = (value: unknown): value is Placed =>
  !!value && typeof value === "object" && (typeof (value as { link?: unknown }).link === "string" ? isAbsolute((value as { link: string }).link) : /^[0-9a-f]{64}$/.test(String((value as { sha256?: unknown }).sha256)));

export function readMark(root: string): MenuMark | undefined {
  try {
    const mark = JSON.parse(readFileSync(join(root, MARK), "utf8"));
    if (mark === null || typeof mark !== "object" || !Array.isArray(mark.entries)) return undefined;
    const entries: string[] = mark.entries.filter(plain);
    // A mark written before sync kept this record has no "placed" at all.
    if (mark.placed === undefined) return { ...mark, entries };
    const placed = mark.placed !== null && typeof mark.placed === "object" ? mark.placed : {};
    return { ...mark, entries, placed: Object.fromEntries(Object.entries(placed).filter(([path, value]) => below(path, entries) && record(value))) as Record<string, Placed> };
  } catch {
    return undefined;
  }
}

const sha256 = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

export class Ledger {
  placed: Record<string, Placed>;
  changed = false;
  // Paths sync wanted but found holding a file it did not put there.
  kept: string[] = [];

  readonly root: string;

  constructor(root: string, mark?: MenuMark) {
    this.root = root;
    this.placed = { ...mark?.placed };
    // Before this record, every link in an entry was sync's, each leading to
    // the file at the same path in the skill's folder. Those links are taken
    // in once; any other link, and every plain file, stays someone's.
    if (mark && mark.placed === undefined) for (const entry of mark.entries) this.adopt(entry, "");
  }

  private adopt(entry: string, at: string) {
    let names: string[];
    try {
      names = readdirSync(join(this.root, entry, at));
    } catch {
      return;
    }
    for (const name of names) {
      const rest = at ? `${at}/${name}` : name;
      const file = join(this.root, entry, rest);
      const kind = lstatSync(file, { throwIfNoEntry: false });
      if (kind?.isDirectory()) this.adopt(entry, rest);
      else if (kind?.isSymbolicLink()) {
        const to = readlinkSync(file);
        const path = to.split(/[\\/]/).join("/");
        // The skill's folder, where the link starts: one holding a SKILL.md, or one gone with its skill.
        const skill = path.slice(0, -rest.length - 1);
        if (isAbsolute(to) && path.endsWith("/" + rest) && (existsSync(join(skill, "SKILL.md")) || !existsSync(to))) this.note(`${entry}/${rest}`, { link: to });
      }
    }
  }

  private note(path: string, placed: Placed) {
    if (JSON.stringify(this.placed[path]) === JSON.stringify(placed)) return;
    this.placed[path] = placed;
    this.changed = true;
  }

  private forget(path: string) {
    if (!(path in this.placed)) return;
    delete this.placed[path];
    this.changed = true;
  }

  // Is the path still what sync put there?
  owns(path: string) {
    const placed = this.placed[path];
    const file = join(this.root, path);
    const kind = lstatSync(file, { throwIfNoEntry: false });
    if (!placed || !kind) return false;
    if ("link" in placed) return kind.isSymbolicLink() && readlinkSync(file) === placed.link;
    try {
      return kind.isFile() && sha256(file) === placed.sha256;
    } catch {
      return false;
    }
  }

  // Is the path a link to `to`, or sync's own copy of it, up to date?
  holds(path: string, to: string) {
    const file = join(this.root, path);
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return readlinkSync(file) === to;
    if (!this.owns(path)) return false;
    try {
      return readFileSync(file).equals(readFileSync(to));
    } catch {
      return false;
    }
  }

  // A link to `to` at the path, or a copy of its file where links cannot be
  // made, brought up to date by each sync. Returns whether it wrote.
  link(path: string, to: string, dry: boolean) {
    const file = join(this.root, path);
    if (this.holds(path, to)) {
      if (!dry && lstatSync(file).isSymbolicLink()) this.note(path, { link: to });
      return false;
    }
    const taken = !!lstatSync(file, { throwIfNoEntry: false });
    if (taken && !this.owns(path)) {
      this.kept.push(path);
      if (!dry) this.forget(path);
      return false;
    }
    if (dry) return true;
    mkdirSync(dirname(file), { recursive: true });
    if (taken) rmSync(file, { force: true });
    try {
      symlinkSync(to, file);
      this.note(path, { link: to });
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "EPERM")) throw e;
      // Never over a file: one that appeared since the check above stays.
      copyFileSync(to, file, constants.COPYFILE_EXCL);
      this.note(path, { sha256: sha256(file) });
    }
    return true;
  }

  // What sync placed in the entry `at` that `keep` does not name goes, and
  // then any folder that leaves empty. A path no longer as sync left it stays.
  sweep(at: string, keep = new Set<string>()) {
    for (const path of Object.keys(this.placed)) {
      if (!path.startsWith(at + "/") || keep.has(path.slice(at.length + 1))) continue;
      if (this.owns(path)) {
        rmSync(join(this.root, path), { force: true });
        fold(dirname(join(this.root, path)), join(this.root, at));
      }
      this.forget(path);
    }
  }
}

// One entry taken out: the files sync writes in it and what it placed there,
// nothing else. A file someone put beside them stays, and so does its folder.
export function drop(ledger: Ledger, path: string, files: string[]) {
  const root = ledger.root;
  ledger.sweep(path);
  for (const file of files) {
    rmSync(join(root, path, file), { force: true });
    fold(dirname(join(root, path, file)), join(root, path));
  }
  fold(join(root, path), join(root, path.split(/[\\/]/)[0]));
}
