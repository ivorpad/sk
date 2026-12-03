import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { PLUGIN_MANIFESTS } from "./library.ts";

export type RepositorySkill = { name: string; path: string; description: string; group: string };
export type SkillRepository = {
  repo: string;
  ref: string;
  commit: string;
  skills: RepositorySkill[];
  checkout(paths: string[]): Promise<(RepositorySkill & { dir: string })[]>;
  cleanup(): void;
};
type TreeEntry = { path: string; mode: string; type: string; sha: string };
type RepositoryOptions = { ref?: string; allPaths?: boolean };

function expanded(target: string) {
  return target.startsWith("~/") ? join(homedir(), target.slice(2)) : target;
}

export function parseRepositoryTarget(target: string): { repo: string; github: string | undefined; ref?: string; path?: string } {
  const value = expanded(target);
  if (value.startsWith("file://")) return { repo: fileURLToPath(value), github: undefined };
  if (existsSync(value) || isAbsolute(value) || value.startsWith("./") || value.startsWith("../"))
    return { repo: resolve(value), github: undefined };
  const github = /^(?:https?:\/\/github\.com\/|git@github\.com:)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(value)?.[1];
  if (github) return { repo: `https://github.com/${github}.git`, github };
  // A link to a folder or file on GitHub: .../tree/<branch>/<path> or .../blob/<branch>/<path>/SKILL.md.
  // The branch is the first part after tree/; one with a "/" in its name needs --ref and the repository's URL.
  const page = /^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*?))?\/?(?:[?#].*)?$/.exec(value);
  if (page) return { repo: `https://github.com/${page[1]}.git`, github: page[1], ...linked(page[2], page[3]) };
  // A GitLab link, on gitlab.com or a host of its own: <project>/-/tree/<branch>/<path>. GitLab reserves "-" as a group
  // or project name, so everything before /-/ is the project, however many subgroups deep.
  const gitlab = /^(https?:\/\/[^/?#]+)\/((?:(?!-\/)[\w.-]+\/)+(?!-\/)[\w.-]+?)(?:\.git)?\/-\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*?))?\/?(?:[?#].*)?$/i.exec(value);
  if (gitlab) return { repo: `${gitlab[1].toLowerCase()}/${gitlab[2]}.git`, github: undefined, ...linked(gitlab[3], gitlab[4]) };
  return { repo: value.replace(/\/$/, ""), github: undefined };
}

function linked(ref: string, folder = "") {
  const decode = (part: string) => { try { return decodeURIComponent(part); } catch { throw Error("the link has a malformed %-escape: " + part); } };
  const path = decode(folder).replace(/(?:^|\/)SKILL\.md$/, "");
  return { ref: decode(ref), ...(path && { path }) };
}

// A ref reaches git fetch and ls-remote as an argument, where "-..." would be an option (--upload-pack runs a command).
function safeRef(ref: string) {
  if (ref.startsWith("-")) throw Error("invalid ref " + ref);
  return ref;
}

function git(args: string[], cwd?: string, input?: string, env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync("git", args, {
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

// A private host may want a login over HTTPS that this user has no credential helper for, while their SSH key gets in.
// So an HTTPS URL that hits a login gets one more try as git@host:path, the way go get tries each scheme in turn. The
// HTTPS URL stays the one recorded, so an import keeps one origin whichever transport answered on a given day, and
// every later fetch comes through here again. Nothing in the user's git or ssh settings changes.
function reach<T>(repo: string, attempt: (url: string, env?: NodeJS.ProcessEnv) => T): T {
  try { return attempt(repo); } catch (error) {
    const https = /^https:\/\/([^/@:]+)\/(.+)$/.exec(repo);
    if (!https || !/could not read Username|error: 40[13]\b|Authentication failed for|\bredirect: https?:\/\//.test((error as Error).message)) throw error;
    const ssh = `git@${https[1]}:${https[2]}`;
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

function endpoint(variable: string, fallback: string) {
  const configured = process.env[variable];
  if (!configured) return fallback;
  const url = new URL(configured);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error(`${variable} must be a loopback URL`);
  return configured.replace(/\/$/, "");
}

async function request(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "sk-cli/1.0", Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw Error("repository host unreachable"); });
  if (!response.ok) throw Error(`repository request failed (HTTP ${response.status}); install git for authenticated repositories`);
  return response;
}

async function githubCommit(repository: string, ref: string) {
  const api = endpoint("SK_GITHUB_API_URL", "https://api.github.com");
  const value = await (await request(`${api}/repos/${repository}/commits/${encodeURIComponent(ref)}`)).json() as { sha?: unknown };
  if (typeof value.sha !== "string" || !/^[a-f0-9]{40,64}$/.test(value.sha)) throw Error("repository returned an invalid commit");
  return value.sha;
}

export async function repositoryHead(target: string, ref = "HEAD") {
  const { repo, github } = parseRepositoryTarget(target);
  if (gitAvailable()) {
    safeRef(ref);
    const output = reach(repo, (url, env) => git(["ls-remote", url, ref === "HEAD" ? "HEAD" : ref, ...(ref === "HEAD" ? [] : [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`])], tmpdir(), undefined, env));
    const rows = output.trim().split("\n").filter(Boolean);
    const row = rows.find(line => line.endsWith("^{}")) ?? rows[0];
    const commit = row?.split(/\s/)[0];
    if (!commit) throw Error("repository ref does not exist");
    return commit;
  }
  if (!github) throw Error("install git to fetch this repository");
  return githubCommit(github, ref);
}

function safePath(path: string) {
  if (!path || /[\x00-\x1f\\]/.test(path) || path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").some(part => !part || part === "." || part === ".." || part === ".git"))
    throw Error("repository contains an unsafe path");
  return path;
}

function treePath(path: string) {
  const normalized = posix.normalize(path.replace(/^\.\//, "")).replace(/\/$/, "");
  if (normalized !== ".") safePath(normalized);
  return normalized;
}

function sparsePattern(path: string) {
  return "/" + path.replace(/[\\*?\[\]#!]/g, "\\$&");
}

function field(text: string, key: string) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const lines = frontmatter.split(/\r?\n/);
  const index = lines.findIndex(line => line.startsWith(key + ":"));
  if (index < 0) return "";
  let value = lines[index].slice(key.length + 1).trim();
  if (!value || /^[>|][-+]?$/.test(value)) {
    const block: string[] = [];
    for (let i = index + 1; i < lines.length && /^(?:\s+\S|\s*$)/.test(lines[i]); i++) block.push(lines[i].trim());
    return block.join(" ").trim();
  }
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value) as string; } catch { return value.slice(1, -1); }
  }
  if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1).replaceAll("''", "'");
  return value;
}

function listSkills(entries: TreeEntry[], metadata: Map<string, Buffer>, allPaths: boolean, fallbackName: string) {
  const paths = new Set(entries.filter(entry => entry.type === "blob" && entry.mode !== "120000").map(entry => entry.path));
  const directories = new Set([...paths].filter(path => posix.basename(path) === "SKILL.md").map(path => posix.dirname(path)));
  const groups = new Map<string, string>();
  function json(path: string): Record<string, any> | undefined {
    const content = metadata.get(path);
    if (!content) return;
    try { return JSON.parse(content.toString("utf8")); } catch { throw Error(`invalid repository manifest ${path}`); }
  }
  function put(path: string, group: string) {
    const normalized = treePath(path);
    if (directories.has(normalized) && (!groups.has(normalized) || groups.get(normalized) === "General")) groups.set(normalized, group);
  }
  function under(path: string, group: string) {
    const normalized = treePath(path);
    if (directories.has(normalized)) put(normalized, group);
    else for (const dir of directories) if (posix.dirname(dir) === normalized) put(dir, group);
  }
  const marketplace = json(".claude-plugin/marketplace.json");
  for (const plugin of marketplace?.plugins ?? []) {
    if (typeof plugin.source !== "string" || !plugin.source.startsWith(".")) continue;
    const base = treePath(plugin.source);
    const group = typeof plugin.name === "string" ? plugin.name : "General";
    if (Array.isArray(plugin.skills)) for (const path of plugin.skills) {
      if (typeof path === "string") put(posix.join(base, path), group);
    }
    else {
      const manifest = PLUGIN_MANIFESTS
        .map(file => json(posix.join(base, file))).find(Boolean);
      const declared = manifest?.skills;
      if (typeof declared === "string") under(posix.join(base, declared), group);
      else if (Array.isArray(declared)) for (const path of declared) { if (typeof path === "string") put(posix.join(base, path), group); }
      else under(posix.join(base, "skills"), "General");
    }
  }
  for (const file of PLUGIN_MANIFESTS) {
    const manifest = json(file);
    if (typeof manifest?.skills === "string") under(manifest.skills, "General");
    else if (Array.isArray(manifest?.skills)) for (const path of manifest.skills) { if (typeof path === "string") put(path, "General"); }
  }
  if (!groups.size) under("skills", "General");
  if (!groups.size && directories.has(".")) put(".", "General");
  if (!groups.size || allPaths) for (const dir of directories) {
    const excluded = dir !== "." && dir.split("/").some(part => part.startsWith(".") || ["node_modules", "test", "tests", "fixtures"].includes(part));
    if (allPaths || !excluded) put(dir, "General");
  }
  return [...groups].map(([path, group]) => {
    const text = metadata.get(posix.join(path, "SKILL.md"))?.toString("utf8") ?? "";
    return { path, group, name: field(text, "name") || (path === "." ? fallbackName : posix.basename(path)), description: field(text, "description") };
  }).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

async function batch<T>(values: T[], action: (value: T) => Promise<void>) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(8, values.length) }, async () => {
    while (index < values.length) await action(values[index++]);
  }));
}

export async function openSkillRepository(target: string, options: RepositoryOptions = {}): Promise<SkillRepository> {
  const { repo, github, ref: linked, path: within } = parseRepositoryTarget(target);
  const ref = safeRef(options.ref ?? linked ?? "HEAD");
  const root = mkdtempSync(join(tmpdir(), "sk-fetch-"));
  const work = join(root, "repository");
  const content = new Map<string, Buffer>();
  const useGit = gitAvailable();
  let commit: string;
  let entries: TreeEntry[];
  let remote: NodeJS.ProcessEnv | undefined;
  try {
    if (useGit) {
      // The clone is partial, so checkout fetches file contents later over the same transport.
      remote = reach(repo, (url, env) => {
        rmSync(work, { force: true, recursive: true });
        git(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--", url, work], undefined, undefined, env);
        return env;
      });
      if (ref !== "HEAD") git(["fetch", "--quiet", "--depth", "1", "origin", ref], work, undefined, remote);
      commit = git(["rev-parse", ref === "HEAD" ? "HEAD" : "FETCH_HEAD"], work).trim();
      entries = git(["ls-tree", "-r", "-z", commit], work).split("\0").filter(Boolean).map(row => {
        const tab = row.indexOf("\t");
        const [mode, type, sha] = row.slice(0, tab).split(" ");
        return { mode, type, sha, path: safePath(row.slice(tab + 1)) };
      });
    } else {
      if (!github) throw Error("install git to fetch this repository");
      commit = await githubCommit(github, ref);
      const api = endpoint("SK_GITHUB_API_URL", "https://api.github.com");
      const tree = await (await request(`${api}/repos/${github}/git/trees/${commit}?recursive=1`)).json() as { truncated?: boolean; tree?: TreeEntry[] };
      if (tree.truncated) throw Error("repository tree is truncated; install git to fetch it");
      if (!Array.isArray(tree.tree)) throw Error("repository returned an invalid tree");
      entries = tree.tree.filter(entry => entry.type !== "tree").map(entry => ({ ...entry, path: safePath(entry.path) }));
    }
    const metadata = entries.filter(entry => entry.type === "blob" && entry.mode !== "120000" && /(?:^|\/)(?:SKILL\.md|plugin\.json|marketplace\.json)$/.test(entry.path));
    if (useGit && metadata.length) {
      git(["sparse-checkout", "set", "--no-cone", "--stdin"], work, metadata.map(entry => sparsePattern(entry.path)).join("\n") + "\n");
      git(["checkout", "--quiet", "--detach", commit], work, undefined, remote);
    }
    async function read(entry: TreeEntry) {
      if (content.has(entry.path)) return content.get(entry.path)!;
      const data = useGit
        ? entry.mode === "120000" ? Buffer.from(readlinkSync(join(work, entry.path))) : readFileSync(join(work, entry.path))
        : Buffer.from(await (await request(`${endpoint("SK_GITHUB_RAW_URL", "https://raw.githubusercontent.com")}/${github}/${commit}/${entry.path.split("/").map(encodeURIComponent).join("/")}`)).arrayBuffer());
      content.set(entry.path, data);
      return data;
    }
    await batch(metadata, async entry => { await read(entry); });
    // A link to a folder means the skills in it, whatever the repository's manifest publishes.
    const listed = listSkills(entries, content, options.allPaths || !!within, posix.basename(repo.replace(/\.git$/, "")));
    // A link to a folder: only the skills in it.
    const skills = within ? listed.filter(skill => skill.path === within || skill.path.startsWith(within + "/")) : listed;
    if (within && !skills.length) throw Error(`no skill in ${within} of ${github ?? repo}`);
    async function checkout(paths: string[]) {
      const selected = paths.map(path => {
        const skill = skills.find(item => item.path === path);
        if (!skill) throw Error("unknown skill path " + path);
        return skill;
      });
      const wanted = entries.filter(entry => selected.some(skill => skill.path === "." || entry.path.startsWith(skill.path + "/")));
      if (wanted.some(entry => entry.type !== "blob")) throw Error("skill contains a submodule; fetch its contents before importing");
      if (useGit && wanted.length) {
        const patterns = new Set([...metadata.map(entry => sparsePattern(entry.path)), ...selected.map(skill => skill.path === "." ? "/*" : sparsePattern(skill.path) + "/")]);
        git(["sparse-checkout", "set", "--no-cone", "--stdin"], work, [...patterns].join("\n") + "\n");
        git(["checkout", "--quiet", "--force", "--detach", commit], work, undefined, remote);
      }
      await batch(wanted, async entry => { await read(entry); });
      return selected.map((skill, index) => {
        const destination = join(root, "selected", String(index));
        rmSync(destination, { force: true, recursive: true });
        mkdirSync(destination, { recursive: true });
        const members = wanted.filter(entry => skill.path === "." || entry.path.startsWith(skill.path + "/"));
        for (const entry of [...members.filter(entry => entry.mode !== "120000"), ...members.filter(entry => entry.mode === "120000")]) {
          const local = skill.path === "." ? entry.path : entry.path.slice(skill.path.length + 1);
          const file = join(destination, local);
          mkdirSync(dirname(file), { recursive: true });
          const bytes = content.get(entry.path)!;
          if (entry.mode === "120000") {
            const link = bytes.toString("utf8");
            const resolved = resolve(dirname(file), link);
            const inside = relative(destination, resolved);
            if (isAbsolute(link) || inside === ".." || inside.startsWith(".." + sep)) throw Error("skill contains a link outside its folder");
            symlinkSync(link, file);
          } else {
            const mode = entry.mode === "100755" ? 0o755 : 0o644;
            writeFileSync(file, bytes, { mode });
            chmodSync(file, mode);
          }
        }
        for (const entry of members.filter(entry => entry.mode === "120000")) {
          const local = skill.path === "." ? entry.path : entry.path.slice(skill.path.length + 1);
          const file = join(destination, local);
          if (!existsSync(file) || !lstatSync(file).isSymbolicLink()) throw Error("skill contains a broken or cyclic link");
        }
        return { ...skill, dir: destination };
      });
    }
    return { repo, ref, commit, skills, checkout, cleanup: () => rmSync(root, { force: true, recursive: true }) };
  } catch (error) {
    rmSync(root, { force: true, recursive: true });
    throw error;
  }
}
