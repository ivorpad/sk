// A manifest's git source: the repository the skills come from, kept as a
// checkout that `sync` brings to the wanted commit before it links anything.
//
//   { "name": "team", "repo": "https://github.com/you/skills.git", "ref": "main",
//     "commit": "<sha, to pin>", "path": "<your own checkout, to use it>" }
//
// `ref` is a branch, which moves and so works as a channel ("stable"), or a
// tag, which does not ("v1.4.0"). `branch` is the older spelling of `ref`.
//
// Without `path` the checkout is sync's own, in sk's data folder (paths.ts),
// and sync moves it freely. With `path` it is yours: sync only fast-forwards the
// branch. Either way a checkout with uncommitted changes is left exactly as it
// is and sync stops, and nothing here ever resets, cleans or forces. The
// checkout moves only after sync has checked the manifest against the new commit.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dataDir } from "./paths.ts";

// Thrown when sync must not go on. The message is for the person, and nothing was changed.
export class Refusal extends Error {}

// What names a git source: the manifest's fields, or setup's choice before it is saved.
export type GitSource = { repo?: string | null; path?: string | null; ref?: string | null; branch?: string | null; commit?: string | null };
export type GitResult = { ok: boolean; out: string; why: string };
// A source's checkout as prepare leaves it: `target` is null only until prepare has found the commit.
export type Checkout = {
  dir: string;
  root: string;
  head: string | null;
  target: string | null;
  ref: string;
  kind: "branch" | "tag";
  notes: string[];
  done: () => void;
  move: () => void;
};
export type PrepareOptions = { dry?: boolean; unattended?: boolean; timeout: number };

export function requireRepositoryGit() {
  if (!git(undefined, ["--version"], 5_000).ok)
    throw new Refusal("git is required for a repository library");
}

// Can this machine read the repository, before setup writes anything for it?
export function requireReachable(repo: string, ref?: string | null) {
  const found = git(undefined, ["ls-remote", "--exit-code", repo, ref || "HEAD"], 30_000);
  if (found.ok) return;
  const why = !found.why || /exited 2$/.test(found.why) ? `it has no ${ref ? "branch or tag " + ref : "default branch"}`
    : /Username|terminal prompts|Permission denied|publickey|Authentication|not found|does not exist|Could not read from remote/i.test(found.why)
      ? "it does not exist, or it is private and this machine has no Git credentials for it (an SSH key, or a credential helper for HTTPS)"
      : found.why;
  throw new Refusal(`could not read ${repo}: ${why}. Nothing was changed.`);
}

// https://github.com/You/Skills.git, git@github.com:you/skills, ssh://git@github.com/you/skills,
// a user name or token before the host and a trailing slash are all one repository.
function canonical(repo: string | null | undefined) {
  return String(repo)
    .trim()
    .replace(/^[^@/\s]+@([^:/]+):/, "https://$1/")
    .replace(/^[a-z+]+:\/\/(?:[^/@\s]+@)?/i, "https://")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .toLowerCase();
}

export function checkoutPath(source: GitSource) {
  if (source.path) return source.path.replace(/^~(?=$|\/)/, homedir());
  const slug = canonical(source.repo).split(/[/:]/).filter(Boolean).slice(-2).join("-").replace(/[^a-z0-9._-]/g, "-");
  // Checkouts lived in "checkouts" before. One made then stays where it is, so
  // the links that lead into it keep working; new ones go under "sources".
  const before = join(dataDir(), "checkouts", slug);
  return existsSync(before) ? before : join(dataDir(), "sources", slug);
}

// A URL as it is safe to print: without the user name or token some remotes carry.
const plain = (text: string | null | undefined) => String(text).replace(/\/\/[^/@\s]+@/g, "//");

// git that never stops to ask for a password and never outlives its timeout.
function git(dir: string | undefined, args: string[], timeout = 60_000): GitResult {
  const result = spawnSync("git", dir ? ["-C", dir, ...args] : args, {
    encoding: "utf8",
    timeout,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || "ssh -oBatchMode=yes",
    },
  });
  const ok = result.status === 0 && !result.error;
  // git's own reason: its error line when it prints one, else the last thing it said.
  const said = (result.stderr || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const why = result.error && "code" in result.error && result.error.code === "ETIMEDOUT" ? `no answer in ${timeout / 1000} s` : plain(said.find((l) => /^(fatal|error)|rejected|clobber/i.test(l)) ?? said.pop() ?? `git exited ${result.status}`);
  return { ok, out: (result.stdout || "").trim(), why };
}

// Finds the commit the source names and says which folder to read skills
// from, without moving anything: `root` is the checkout when it is already at
// that commit, else the commit opened beside it in a throwaway worktree (or,
// when there is no checkout yet and this is a dry run, a throwaway clone).
// sync plans against `root`, and only when the plan holds calls `move`, so a
// manifest the new commit cannot satisfy leaves the agents on the old one.
// `done` removes whatever was thrown up. `unattended` (an agent starting)
// never clones and skips a fetch made in the last ten minutes.
export function prepare(source: GitSource, { dry, unattended, timeout }: PrepareOptions): Checkout {
  if (!source.repo) throw new Refusal('the manifest\'s "source" needs a "repo"');
  const dir = checkoutPath(source);
  const managed = !source.path;
  const branch = source.ref || source.branch || "main";
  const notes: string[] = [];
  const result: Checkout = { dir, root: dir, head: null, target: null, ref: branch, kind: "branch", notes, done: () => {}, move: () => {} };
  // A pinned commit, else the branch of that name on origin, else the tag.
  const pick = (at: string) => {
    const find = (name: string) => git(at, ["rev-parse", "--verify", "--quiet", name]).out;
    if (source.commit) return find(`${source.commit}^{commit}`);
    const tip = find(`refs/remotes/origin/${branch}`);
    const tag = find(`refs/tags/${branch}^{commit}`);
    // A pin that could mean two commits is not a pin.
    if (tip && tag) throw new Refusal(`${plain(source.repo)} has both a branch and a tag named ${branch}; pin "commit", or rename one`);
    result.kind = tag ? "tag" : "branch";
    return tip || tag;
  };
  const missing = (at: string) => new Refusal(`${plain(source.repo)} has no ${source.commit ? `commit ${source.commit}` : `branch or tag ${branch}`} that ${at} knows of`);

  if (!existsSync(join(dir, ".git"))) {
    if (!managed) throw new Refusal(`${dir} is not a git checkout; clone ${plain(source.repo)} there, or drop "path" to let sync keep its own`);
    if (existsSync(dir) && readdirSync(dir).length > 0) throw new Refusal(`${dir} exists and is not a git checkout; move it away`);
    if (unattended) throw new Refusal(`no checkout of ${plain(source.repo)} yet; run sync once by hand`);
    // A dry run clones somewhere it can throw away; a real run clones in place.
    const into = dry ? join(mkdtempSync(join(tmpdir(), "sk-preview-")), "clone") : dir;
    mkdirSync(dirname(into), { recursive: true });
    const clone = git(undefined, ["clone", "--quiet", "--branch", branch, source.repo, into], Math.max(timeout, 300_000));
    if (!clone.ok) throw new Refusal(`could not clone ${plain(source.repo)}: ${clone.why}`);
    if (dry) {
      result.done = () => rmSync(dirname(into), { recursive: true, force: true });
      result.target = pick(into);
      if (!result.target) throw (result.done(), missing("a fresh clone"));
      if (source.commit) git(into, ["checkout", "--quiet", "--detach", result.target]);
      result.root = into;
      notes.push(`would clone ${plain(source.repo)} to ${dir}`);
      return result;
    }
    notes.push(`cloned ${plain(source.repo)} to ${dir}`);
  }
  // A run that was killed leaves its preview behind: clear what is over an hour old.
  git(dir, ["worktree", "prune"]);
  for (const name of readdirSync(tmpdir())) {
    const old = join(tmpdir(), name);
    try {
      if (name.startsWith("sk-preview-") && Date.now() - statSync(old).mtimeMs > 3_600_000) rmSync(old, { recursive: true, force: true });
    } catch {}
  }
  const origin = git(dir, ["remote", "get-url", "origin"]).out;
  if (canonical(origin) !== canonical(source.repo)) {
    throw new Refusal(`${dir} is a checkout of ${plain(origin)}, not ${plain(source.repo)}`);
  }
  const changed = git(dir, ["status", "--porcelain"]).out.split("\n").filter(Boolean);
  if (changed.length > 0) {
    throw new Refusal(
      `${dir} has ${changed.length} uncommitted change(s), the first being "${changed[0].trim()}". Commit, stash or discard them; sync changed nothing`,
    );
  }

  let fetched = 0;
  try {
    fetched = statSync(join(dir, ".git", "FETCH_HEAD")).mtimeMs;
  } catch {}
  if (!(unattended && Date.now() - fetched < 600_000)) {
    const fetch = git(dir, ["fetch", "--quiet", "--tags", "origin", "+refs/heads/*:refs/remotes/origin/*"], timeout);
    if (!fetch.ok) notes.push(`could not fetch from ${plain(source.repo)} (${fetch.why}); using what is already here`);
  }
  const target = pick(dir);
  if (!target) throw missing(dir);
  const head = git(dir, ["rev-parse", "HEAD"]).out;
  result.head = head;
  result.target = target;
  if (head === target) return result;

  if (!managed) {
    // Your own checkout: only ever a fast-forward of the branch you are on.
    const on = git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"]).out;
    if (source.commit || result.kind !== "branch" || on !== branch) {
      throw new Refusal(
        `${dir} is your own checkout, on ${on || "no branch"} at ${head.slice(0, 12)}; sync only fast-forwards ${branch} there. Move it to ${target.slice(0, 12)} yourself, or drop "path"`,
      );
    }
    if (git(dir, ["merge-base", "--is-ancestor", target, head]).ok) {
      // Commits here that origin lacks, and nothing new from origin: what is checked out is what gets linked.
      notes.push(`${dir} has commits origin/${branch} lacks; linking what is checked out`);
      result.target = head;
      return result;
    }
    if (!git(dir, ["merge-base", "--is-ancestor", head, target]).ok) {
      throw new Refusal(`${dir} cannot fast-forward to origin/${branch} (it has commits origin lacks); push or rebase them`);
    }
  }
  const preview = mkdtempSync(join(tmpdir(), "sk-preview-"));
  const add = git(dir, ["worktree", "add", "--quiet", "--detach", preview, target]);
  if (!add.ok) throw new Refusal(`could not open ${target.slice(0, 12)} to check it: ${add.why}`);
  result.root = preview;
  result.done = () => {
    git(dir, ["worktree", "remove", "--force", preview]);
    result.done = () => {};
  };
  result.move = () => {
    result.done();
    const moved = managed ? git(dir, ["checkout", "--quiet", "--detach", target]) : git(dir, ["merge", "--quiet", "--ff-only", `refs/remotes/origin/${branch}`]);
    if (!moved.ok) throw new Refusal(`could not move ${dir} to ${target.slice(0, 12)}: ${moved.why}`);
  };
  return result;
}
