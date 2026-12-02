import { realpathSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import metadata from "../package.json" with { type: "json" };

export const version = metadata.version;
// Both the checkout and a standalone skill resolve this to the shipped CLI.
const cliURL = import.meta.resolve("#sk-cli");
export const cliPath = fileURLToPath(cliURL);
export const scriptAsset = (name: string) => fileURLToPath(new URL(name, cliURL));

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
