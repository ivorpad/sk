// A manifest's git source: the repository the skills come from, kept as a
// checkout that `sync` brings to the wanted commit before it links anything.
//
//   "source": { "repo": "https://github.com/you/skills.git", "branch": "main",
//               "commit": "<sha, to pin>", "path": "<your own checkout, to use it>" }
//
// Without `path` the checkout is sync's own, under $SK_DATA or ~/.local/share/sk,
// and sync moves it freely. With `path` it is yours: sync only fast-forwards the
// branch. Either way a checkout with uncommitted changes is left exactly as it
// is and sync stops, and nothing here ever resets, cleans or forces.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

// Thrown when sync must not go on. The message is for the person, and nothing was changed.
export class Refusal extends Error {}

const dataDir = () => process.env.SK_DATA || join(homedir(), ".local", "share", "sk");

// https://github.com/You/Skills.git, git@github.com:you/skills and a trailing slash are one repository.
function canonical(repo) {
  return String(repo)
    .trim()
    .replace(/^git@([^:]+):/, "https://$1/")
    .replace(/^ssh:\/\/git@/, "https://")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .toLowerCase();
}

export function checkoutPath(source) {
  if (source.path) return source.path.replace(/^~(?=$|\/)/, homedir());
  const slug = canonical(source.repo).split(/[/:]/).filter(Boolean).slice(-2).join("-").replace(/[^a-z0-9._-]/g, "-");
  return join(dataDir(), "checkouts", slug);
}

// git that never stops to ask for a password and never outlives its timeout.
function git(dir, args, timeout) {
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
  const why = result.error?.code === "ETIMEDOUT" ? `no answer in ${timeout / 1000} s` : (result.stderr || "").trim().split("\n").pop();
  return { ok, out: (result.stdout || "").trim(), why };
}

// Brings the checkout to the commit the source names and says which folder to
// read skills from. In a dry run an existing checkout is not moved: the wanted
// commit is opened beside it in a throwaway worktree, which `done` removes.
// `unattended` (an agent starting) never clones and skips a fetch made in the
// last ten minutes.
export function prepare(source, { dry, unattended, timeout }) {
  if (!source.repo) throw new Refusal('the manifest\'s "source" needs a "repo"');
  const dir = checkoutPath(source);
  const managed = !source.path;
  const branch = source.branch || "main";
  const notes = [];
  if (!existsSync(join(dir, ".git"))) {
    if (!managed) throw new Refusal(`${dir} is not a git checkout; clone ${source.repo} there, or drop "path" to let sync keep its own`);
    if (existsSync(dir) && readdirSync(dir).length > 0) throw new Refusal(`${dir} exists and is not a git checkout; move it away`);
    if (unattended) throw new Refusal(`no checkout of ${source.repo} yet; run sync once by hand`);
    mkdirSync(dirname(dir), { recursive: true });
    const clone = git(undefined, ["clone", "--quiet", "--branch", branch, source.repo, dir], Math.max(timeout, 300_000));
    if (!clone.ok) throw new Refusal(`could not clone ${source.repo}: ${clone.why}`);
    notes.push(`cloned ${source.repo} to ${dir}`);
  }
  const origin = git(dir, ["remote", "get-url", "origin"]).out;
  if (canonical(origin) !== canonical(source.repo)) {
    throw new Refusal(`${dir} is a checkout of ${origin}, not ${source.repo}`);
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
    const fetch = git(dir, ["fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`], timeout);
    if (!fetch.ok) notes.push(`could not reach ${source.repo} (${fetch.why}); using what is already here`);
  }
  const want = source.commit ? `${source.commit}^{commit}` : `refs/remotes/origin/${branch}`;
  const target = git(dir, ["rev-parse", "--verify", "--quiet", want]).out;
  if (!target) throw new Refusal(`${dir} has no ${source.commit ? `commit ${source.commit}` : `branch ${branch} from origin`}`);
  const head = git(dir, ["rev-parse", "HEAD"]).out;
  const result = { dir, root: dir, head, target, notes, done: () => {} };
  if (head === target) return result;

  if (dry) {
    const preview = mkdtempSync(join(tmpdir(), "sk-preview-"));
    const add = git(dir, ["worktree", "add", "--quiet", "--detach", preview, target]);
    if (!add.ok) throw new Refusal(`could not open ${target.slice(0, 12)} for a dry run: ${add.why}`);
    result.root = preview;
    result.done = () => git(dir, ["worktree", "remove", "--force", preview]);
    return result;
  }
  if (managed) {
    const move = git(dir, ["checkout", "--quiet", "--detach", target]);
    if (!move.ok) throw new Refusal(`could not move ${dir} to ${target.slice(0, 12)}: ${move.why}`);
    return result;
  }
  // Your own checkout: only ever a fast-forward of the branch you are on.
  const on = git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"]).out;
  if (source.commit || on !== branch) {
    throw new Refusal(
      `${dir} is your own checkout, on ${on || "no branch"} at ${head.slice(0, 12)}; sync only fast-forwards ${branch} there. Move it to ${target.slice(0, 12)} yourself, or drop "path"`,
    );
  }
  const merge = git(dir, ["merge", "--quiet", "--ff-only", `refs/remotes/origin/${branch}`]);
  if (!merge.ok) throw new Refusal(`${dir} cannot fast-forward to origin/${branch} (it has commits origin lacks); push or rebase them`);
  return result;
}
