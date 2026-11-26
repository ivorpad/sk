// A skill folder's identity: its commit, whether it has uncommitted changes, and a hash of its files.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The last commit that touched the skill, whether its files differ from that
// commit, and a hash of the files themselves, which is what identifies a skill
// with uncommitted changes. For a skill folder that links into another
// checkout, the commit is that checkout's. The hash covers what git tracks or
// would track, so a __pycache__ git ignores does not make a new version, and
// it reads through links, so a linked file's content counts.
export function stamp(dir) {
  const git = (...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8", timeout: 30_000 });
  const version = git("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version === null || git("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const listed = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ".");
  const files = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean) : walk(dir, "");
  const hash = createHash("sha256");
  for (const name of files.flatMap((f) => expand(dir, f)).sort()) {
    hash.update(`${name}\0`).update(readFileSync(join(dir, name))).update("\0");
  }
  return { version, dirty, digest: hash.digest("hex").slice(0, 16) };
}

// Every file under dir/rel, for a library that is not a git checkout.
function walk(dir, rel) {
  return readdirSync(join(dir, rel))
    .filter((n) => ![".git", "node_modules", ".DS_Store"].includes(n))
    .flatMap((n) => expand(dir, rel ? `${rel}/${n}` : n));
}

// A listed path as the files it holds: itself, the files of a folder (git
// lists a link to a folder as one entry), or nothing when it is gone.
function expand(dir, rel) {
  let st;
  try {
    st = statSync(join(dir, rel));
  } catch {
    return [];
  }
  return st.isDirectory() ? walk(dir, rel) : st.isFile() ? [rel] : [];
}
