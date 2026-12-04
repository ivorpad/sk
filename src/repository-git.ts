import { spawnSync } from "node:child_process";
import { devNull, tmpdir } from "node:os";

// A ref reaches git fetch and ls-remote as an argument, where "-..." would be an option (--upload-pack runs a command).
export function safeRef(ref: string) {
  if (ref.startsWith("-")) throw Error("invalid ref " + ref);
  return ref;
}

export function git(args: string[], cwd?: string, input?: string, env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync("git", ["-c", `core.hooksPath=${devNull}`, "-c", "submodule.recurse=false", ...args], {
    cwd, input, encoding: "utf8", timeout: 45_000, maxBuffer: 64 * 1024 * 1024,
    // English messages, so reach() can tell a login from other failures.
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...env },
  });
  // git's own last line says why (a repository that is not there, a ref it does not have). After an ssh failure git
  // adds a fixed hint, so the line before it, ssh's own, is the reason.
  const hint = /^(?:fatal: Could not read from remote repository\.|Please make sure you have the correct access rights|and the repository exists\.)$/;
  const why = result.stderr?.trim().split("\n").map(line => line.trim()).filter(line => line && !hint.test(line)).at(-1)?.replace(/^(fatal|error): /, "");
  if (result.error || result.status !== 0) throw Error(`could not fetch repository (git ${(result.error as NodeJS.ErrnoException | undefined)?.code ?? `exited ${result.status}`}${why ? `: ${why}` : ""})`);
  return result.stdout;
}

export function sshUrl(repo: string) {
  const match = /^https:\/\/([^/@:]+)\/(.+)$/i.exec(repo);
  if (!match) return;
  const azure = /^([^/]+)\/([^/]+)\/_git\/([^/]+)$/i.exec(match[2]);
  if (match[1].toLowerCase() === "dev.azure.com" && azure)
    return `git@ssh.dev.azure.com:v3/${azure[1]}/${azure[2]}/${azure[3]}`;
  return `git@${match[1]}:${match[2]}`;
}

export function sshHost(url: string) {
  const host = url.startsWith("ssh://") ? new URL(url).hostname : /^git@([^:]+):/.exec(url)?.[1];
  return host === "ssh.dev.azure.com" ? "dev.azure.com" : host;
}

// A private host may want a login over HTTPS that this user has no credential helper for, while their SSH key gets in.
// So an HTTPS URL that hits a login gets one more try as git@host:path, the way go get tries each scheme in turn. The
// HTTPS URL stays the one recorded, so an import keeps one origin whichever transport answered on a given day, and
// every later fetch comes through here again. Nothing in the user's git or ssh settings changes.
export function reach<T>(repo: string, attempt: (url: string, env?: NodeJS.ProcessEnv) => T): T {
  try { return attempt(repo); } catch (error) {
    const ssh = sshUrl(repo);
    if (!ssh || !/could not read Username|error: 40[13]\b|Authentication failed for|\bredirect: https?:\/\//.test((error as Error).message)) throw error;
    // A host key or passphrase prompt would wait on a terminal sk does not show. The user's own ssh command still wins.
    const own = process.env.GIT_SSH_COMMAND || process.env.GIT_SSH || spawnSync("git", ["config", "--get", "core.sshCommand"], { cwd: tmpdir(), encoding: "utf8", timeout: 5_000 }).stdout?.trim();
    try { return attempt(ssh, own ? {} : { GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=10" }); } catch (second) {
      throw Error(`${(error as Error).message}; over SSH as ${ssh}: ${(second as Error).message.replace(/^could not fetch repository /, "")}. The repository may not exist, or neither transport has your login`);
    }
  }
}

export function gitAvailable() {
  const result = spawnSync("git", ["--version"], { encoding: "utf8", timeout: 5_000 });
  return !result.error && result.status === 0;
}
