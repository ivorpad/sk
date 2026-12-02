// A skill folder's identity: its commit, whether it has uncommitted changes, and a hash of its files.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";

export type Stamp = { version: string | null; dirty: boolean; digest: string };

// The last commit that touched the skill, whether its files differ from that
// commit, and a hash of the files themselves, which is what identifies a skill
// with uncommitted changes. For a skill folder that links into another
// checkout, the commit is that checkout's. The hash covers what git tracks or
// would track, so a __pycache__ git ignores does not make a new version, and
// it reads through links, so a linked file's content counts.
export function stamp(dir: string): Stamp {
  const git = (...a: string[]) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", timeout: 30_000 });
  const version = git("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version === null || git("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const hash = createHash("sha256");
  for (const name of shippedPaths(dir)) {
    hash
      .update(`${name}\0`)
      .update(readFileSync(join(dir, name)))
      .update("\0");
  }
  return { version, dirty, digest: hash.digest("hex").slice(0, 16) };
}

// Use the same inventory for the version digest and telemetry. A symlink
// may point into another checkout, or back to a parent already being visited.
export function shippedPaths(dir: string): string[] {
  const listed = spawnSync("git", ["-C", dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."], {
    encoding: "utf8",
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const parents = new Set<string>();
  function visit(rel: string): string[] {
    const file = join(dir, rel);
    const st = statSync(file, { throwIfNoEntry: false });
    if (!st) return [];
    if (st.isFile()) return [rel];
    if (!st.isDirectory()) return [];
    const target = realpathSync(file);
    if (parents.has(target)) return [];
    parents.add(target);
    try {
      return readdirSync(file)
        .filter((n) => ![".git", "node_modules", ".DS_Store"].includes(n))
        .flatMap((n) => visit(rel ? rel + "/" + n : n));
    } finally {
      parents.delete(target);
    }
  }
  const paths = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean).flatMap(visit) : visit("");
  return [...new Set(paths)].sort();
}
