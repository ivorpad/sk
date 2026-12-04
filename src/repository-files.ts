import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, lstatSync, openSync, readFileSync, renameSync, rmSync } from "node:fs";
import { devNull } from "node:os";
import { join } from "node:path";
import { git, sshUrl } from "./repository-git.ts";

export type TreeEntry = { path: string; mode: string; type: string; sha: string };

export function safePath(path: string) {
  if (!path || /[\x00-\x1f\\]/.test(path) || path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").some(part => !part || part === "." || part === ".." || part.toLowerCase() === ".git"))
    throw Error("repository contains an unsafe path");
  return path;
}

export function tree(work: string, commit: string, env: NodeJS.ProcessEnv): TreeEntry[] {
  return git(["ls-tree", "-r", "-z", commit], work, undefined, env).split("\0").filter(Boolean).map(row => {
    const tab = row.indexOf("\t");
    const [mode, type, sha] = row.slice(0, tab).split(" ");
    return { mode, type, sha, path: safePath(row.slice(tab + 1)) };
  });
}

// Defer smudging until the user has selected a skill. This also handles a
// required system filter whose git-lfs binary is missing on this machine.
export const skipLfs = ["-c", "filter.lfs.clean=", "-c", "filter.lfs.process=", "-c", "filter.lfs.smudge=", "-c", "filter.lfs.required=false"];

const lfsVersions = new Set(["version https://git-lfs.github.com/spec/v1", "version https://hawser.github.com/spec/v1", "version http://git-media.io/v/2"]);
// A checkout can add a CR to each line of a sub-1024-byte Git blob.
const checkoutPointerLimit = 2048;

export function lfsPointer(data: Buffer) {
  if (data.length >= checkoutPointerLimit) return false;
  const text = data.toString("utf8").replaceAll("\r\n", "\n");
  const lines = text.trimEnd().split("\n");
  return Buffer.byteLength(text) < 1024 && lfsVersions.has(lines[0])
    && lines.some(line => /^oid sha256:[a-f0-9]{64}$/.test(line)) && lines.some(line => /^size [0-9]+$/.test(line))
    && lines.slice(1).every(line => /^[a-z0-9.-]+ .+$/.test(line));
}

function pullLfs(work: string, entries: TreeEntry[], folders: string[], prefix: string, env: NodeJS.ProcessEnv) {
  const pointer = (entry: TreeEntry) => {
    const path = join(work, entry.path);
    return entry.type === "blob" && entry.mode !== "120000" && lstatSync(path).size < checkoutPointerLimit && lfsPointer(readFileSync(path));
  };
  const pointers = entries.filter(pointer);
  if (!pointers.length) return;
  let file = prefix + pointers[0].path;
  try { git(["lfs", "version"], work); } catch { throw Error(`install git-lfs to fetch ${file}`); }
  // Git LFS splits --include on commas, even when escaped. In that case
  // smudge the individual pointer through stdin instead of broadening the glob.
  const patterns = folders.filter(path => !path.includes(",")).map(path => path === "." ? "**" : "/" + path.replace(/[\\*?\[\]#!]/g, "\\$&") + "/**");
  try {
    if (patterns.length) {
      git(["-c", "filter.lfs.clean=git-lfs clean -- %f", "-c", "filter.lfs.process=git-lfs filter-process",
        "lfs", "pull", "--include=" + patterns.join(","), "--exclude=", "origin"], work, undefined,
        { ...env, GIT_ATTR_SOURCE: "HEAD", GIT_LFS_SKIP_SMUDGE: "0" });
    }
    for (const entry of pointers.filter(pointer)) {
      // Unattributed pointers also need their object. Stream it to a file:
      // stdout can be arbitrary binary data, larger than git()'s output cap.
      file = prefix + entry.path;
      smudge(work, entry.path, env);
      if (pointer(entry)) throw Error("object is still a pointer");
    }
  } catch (error) { throw Error(`git-lfs could not materialize ${file}: ${(error as Error).message}`); }
}

function smudge(work: string, path: string, env: NodeJS.ProcessEnv) {
  const file = join(work, path), tmp = join(work, ".git-lfs-" + randomUUID());
  const fd = openSync(tmp, "wx", 0o600);
  try {
    const result = spawnSync("git", ["-c", `core.hooksPath=${devNull}`, "-c", "lfs.fetchinclude=", "-c", "lfs.fetchexclude=", "lfs", "smudge", "--", path], {
      cwd: work, input: readFileSync(file), stdio: ["pipe", fd, "pipe"], timeout: 45_000,
      env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "0" },
    });
    if (result.error || result.status !== 0) throw Error("could not download object for " + path);
    renameSync(tmp, file);
  } finally { closeSync(fd); rmSync(tmp, { force: true }); }
}

// Enumerate tracked files at each pinned submodule commit. A module's .git
// file, its hooks and any untracked files never enter the exported tree.
export function materialize(work: string, entries: TreeEntry[], folders: string[], env: NodeJS.ProcessEnv, sshHost?: string, prefix = "", ancestors = new Set<string>()): TreeEntry[] {
  pullLfs(work, entries, folders, prefix, env);
  const files = entries.filter(entry => entry.type === "blob").map(entry => ({ ...entry, path: prefix + entry.path }));
  const modules = entries.filter(entry => entry.mode === "160000");
  if (!modules.length) return files;
  const config = git(["config", "-z", "--file", ".gitmodules", "--get-regexp", "^submodule\\..*\\.path$"], work);
  const names = new Map(config.split("\0").filter(Boolean).map(row => {
    const nl = row.indexOf("\n");
    return [row.slice(nl + 1), row.slice(0, nl).replace(/\.path$/, ".url")];
  }));
  for (const module of modules) {
    const key = names.get(module.path);
    if (!key) throw Error("no submodule URL for " + prefix + module.path);
    const localEnv = { ...env, GIT_LITERAL_PATHSPECS: "1" };
    git(["submodule", "init", "--", module.path], work, undefined, localEnv);
    const url = git(["config", "--get", key], work).trim();
    const id = url + "\0" + module.sha;
    if (ancestors.has(id)) throw Error("cyclic submodule at " + prefix + module.path);
    if (sshHost && url.startsWith(`https://${sshHost}/`)) {
      const ssh = sshUrl(url);
      if (ssh) git(["config", "--local", key, ssh], work);
    }
    git([...skipLfs, "submodule", "update", "--init", "--checkout", "--depth", "1", "--", module.path], work, undefined, localEnv);
    const dir = join(work, module.path);
    const children = materialize(dir, tree(dir, module.sha, env), ["."], env, sshHost, prefix + module.path + "/", new Set([...ancestors, id]));
    for (const entry of children) files.push(entry);
  }
  return files;
}
