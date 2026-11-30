import { accessSync, constants, readdirSync, statSync } from "node:fs";
import { delimiter, resolve, sep } from "node:path";

const windows = process.platform === "win32";

function executable(file: string) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile() && (!windows || /\.(exe|com)$/i.test(file));
  } catch { return false; }
}

function pathDirs(cwd: string) {
  const path = process.env.PATH ?? (windows ? "" : "/usr/bin:/bin");
  return new Set(path.split(delimiter).map(dir => resolve(cwd, dir)));
}

export function installedClis(cwd: string) {
  const names = new Set<string>();
  for (const dir of pathDirs(cwd)) {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const item of entries) {
      if (item.isDirectory() || /[\x00-\x1f\x7f]/.test(item.name)) continue;
      const name = windows ? item.name.replace(/\.(exe|com)$/i, "") : item.name;
      if (!names.has(name) && executable(resolve(dir, item.name))) names.add(name);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

// Recheck the exact name on Enter. The list may have changed since the picker opened.
export function cliPath(name: string, cwd: string) {
  if (!name || name.includes("\0")) return;
  const dirs = name.includes("/") || name.includes(sep) ? [cwd] : pathDirs(cwd);
  const names = windows && !/\.(exe|com)$/i.test(name) ? [name + ".exe", name + ".com"] : [name];
  for (const dir of dirs) {
    for (const entry of names) {
      const file = resolve(dir, entry);
      if (executable(file)) return file;
    }
  }
}
