import { lstatSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { FileMenu } from "./menu.ts";
import { fold, holds, sweep, type MenuSkill } from "./menu-files.ts";

export function pruneFileMenu(target: FileMenu, skill: MenuSkill, mark?: { entries: string[] }) {
  const relative = target.place(target.key(skill)).split(sep).join("/");
  if (!mark?.entries.includes(relative)) return;
  const dir = join(target.root, relative);
  const expected = target.entry(skill);
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  if (Object.entries(expected).some(([name, want]) => !holds(join(dir, name), want))) return;
  for (const name of target.files) {
    const file = join(dir, name);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  }
  sweep(dir, new Set());
  for (const name of target.files) {
    const file = join(dir, name);
    rmSync(file);
    fold(dirname(file), dir);
  }
  mark.entries = mark.entries.filter(name => name !== relative);
  writeFileSync(join(target.root, ".sk-menu.json"), JSON.stringify(mark) + "\n");
  fold(dir, dir);
}
