import { lstatSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { FileMenu } from "./menu.ts";
import { fold, read, type MenuSkill } from "./menu-files.ts";
import { Ledger, MARK, type MenuMark } from "./menu-ledger.ts";

export function pruneFileMenu(target: FileMenu, skill: MenuSkill, mark?: MenuMark) {
  const relative = target.place(target.key(skill)).split(sep).join("/");
  if (!mark?.entries.includes(relative)) return;
  const dir = join(target.root, relative);
  const expected = target.entry(skill);
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  const ledger = new Ledger(target.root, mark);
  if (Object.entries(expected).some(([name, want]) => (typeof want === "string" ? read(join(dir, name)) !== want : !ledger.holds(`${relative}/${name}`, want.link)))) return;
  for (const name of target.files) {
    const file = join(dir, name);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  }
  ledger.sweep(relative);
  for (const name of target.files) {
    const file = join(dir, name);
    rmSync(file);
    fold(dirname(file), dir);
  }
  mark.entries = mark.entries.filter(name => name !== relative);
  writeFileSync(join(target.root, MARK), JSON.stringify({ ...mark, placed: ledger.placed }) + "\n");
  fold(dir, dir);
}
