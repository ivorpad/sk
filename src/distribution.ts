import { readFileSync, realpathSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

// src/ and the compiled dist/ both sit one folder below the package root.
const root = new URL("../", import.meta.url);
export const version: string = JSON.parse(readFileSync(new URL("package.json", root), "utf8")).version;
// The CLI hooks and servers run: the compiled entry point.
export const cliPath = fileURLToPath(new URL("dist/sk.js", root));
// The sk skill folder agents get a link to: SKILL.md, references/, scripts/.
export const skillHome = fileURLToPath(new URL("skills/sk", root));
// Files the skill ships beside its scripts: the guide, the OpenCode plugin, the Code Mode worker.
export const scriptAsset = (name: string) => fileURLToPath(new URL(name, new URL("skills/sk/scripts/", root)));

// The node a hook or server command names. A node on PATH that is this same
// binary (Homebrew's /opt/homebrew/bin/node, not the versioned Cellar path it
// leads to) still works after an upgrade; otherwise the one running now.
export function nodePath() {
  let self: string;
  try {
    self = realpathSync(process.execPath);
  } catch {
    return process.execPath;
  }
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    const bin = join(dir, process.platform === "win32" ? "node.exe" : "node");
    try {
      if (realpathSync(bin) === self) return bin;
    } catch {}
  }
  return process.execPath;
}

// How a printed command names this CLI: `sk` when the sk on PATH is this one,
// so one allow rule (Bash(sk:*)) covers it, else node and the full path.
export function skCommand() {
  let self: string;
  try {
    self = realpathSync(cliPath);
  } catch {
    return `node "${cliPath}"`;
  }
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    try {
      if (realpathSync(join(dir, process.platform === "win32" ? "sk.cmd" : "sk")) === self) return "sk";
    } catch {}
  }
  return `node "${cliPath}"`;
}
