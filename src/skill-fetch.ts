import { git, gitAvailable, reach, safeRef, sshHost } from "./repository-git.ts";
import { parseRepositoryTarget, resolveRepositoryTarget } from "./repository-target.ts";
import { lfsPointer, materialize, safePath, skipLfs, tree, type TreeEntry } from "./repository-files.ts";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PLUGIN_MANIFESTS } from "./library.ts";

export { parseRepositoryTarget, gitAvailable };

export type RepositorySkill = { name: string; path: string; description: string; group: string };
export type SkillRepository = {
  repo: string;
  ref: string;
  commit: string;
  skills: RepositorySkill[];
  checkout(paths: string[]): Promise<(RepositorySkill & { dir: string })[]>;
  cleanup(): void;
};
type RepositoryOptions = { ref?: string; allPaths?: boolean };

function endpoint(variable: string, fallback: string) {
  const configured = process.env[variable];
  if (!configured) return fallback;
  const url = new URL(configured);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error(`${variable} must be a loopback URL`);
  return configured.replace(/\/$/, "");
}

async function githubResponse(url: string) {
  return fetch(url, {
    headers: { "User-Agent": "sk-cli/1.0", Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw Error("repository host unreachable"); });
}

async function request(url: string) {
  const response = await githubResponse(url);
  if (!response.ok) throw Error(`repository request failed (HTTP ${response.status}); install git for authenticated repositories`);
  return response;
}

async function githubRefs(repository: string, prefix: string) {
  const api = endpoint("SK_GITHUB_API_URL", "https://api.github.com");
  const groups = await Promise.all(["heads", "tags"].map(async kind => {
    const response = await githubResponse(`${api}/repos/${repository}/git/matching-refs/${kind}/${encodeURIComponent(prefix)}`);
    if (response.status === 404) return [];
    if (!response.ok) throw Error(`repository request failed (HTTP ${response.status})`);
    const rows = await response.json() as { ref: string }[];
    return rows.map(row => row.ref);
  }));
  return groups.flat();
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
    if (/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(ref)) return ref;
    const patterns = ref === "HEAD" ? [ref] : ref.startsWith("refs/") ? [ref, ref + "^{}"] : [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`];
    const output = reach(repo, (url, env) => git(["ls-remote", "--", url, ...patterns], tmpdir(), undefined, env));
    const rows = output.trim().split("\n").filter(Boolean);
    const row = rows.find(line => line.endsWith("^{}")) ?? rows[0];
    const commit = row?.split(/\s/)[0];
    if (!commit) throw Error("repository ref does not exist");
    return commit;
  }
  if (!github) throw Error("install git to fetch this repository");
  return githubCommit(github, ref);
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
  const useGit = gitAvailable();
  const { repo, github, ref: linked, path: within, transport } = await resolveRepositoryTarget(target, useGit, githubRefs);
  const ref = safeRef(options.ref ?? linked ?? "HEAD");
  const root = mkdtempSync(join(tmpdir(), "sk-fetch-"));
  const work = join(root, "repository");
  const content = new Map<string, Buffer>();
  let commit: string;
  let entries: TreeEntry[];
  let remote: NodeJS.ProcessEnv = {};
  let parentHost: string | undefined;
  try {
    if (useGit) {
      // The clone is partial, so checkout fetches file contents later over the same transport.
      function clone(url: string, env: NodeJS.ProcessEnv = {}) {
        rmSync(work, { force: true, recursive: true });
        // Git ignores depth and filtering for a bare filesystem path.
        const cloneUrl = isAbsolute(url) ? pathToFileURL(url).href : url;
        git(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--", cloneUrl, work], undefined, undefined, env);
        parentHost = sshHost(url);
        return env;
      }
      remote = transport && transport.url !== repo ? clone(transport.url, transport.env) : reach(repo, clone);
      if (ref !== "HEAD") git(["fetch", "--quiet", "--depth", "1", "origin", ref], work, undefined, remote);
      commit = git(["rev-parse", ref === "HEAD" ? "HEAD" : "FETCH_HEAD^{commit}"], work).trim();
      entries = tree(work, commit, remote);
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
      git([...skipLfs, "sparse-checkout", "set", "--no-cone", "--stdin"], work, metadata.map(entry => sparsePattern(entry.path)).join("\n") + "\n", remote);
      git([...skipLfs, "checkout", "--quiet", "--detach", commit], work, undefined, remote);
    }
    async function read(entry: TreeEntry) {
      if (content.has(entry.path)) return content.get(entry.path)!;
      const data = useGit
        ? readFileSync(join(work, entry.path))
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
      let wanted = entries.filter(entry => selected.some(skill => skill.path === "." || entry.path.startsWith(skill.path + "/")));
      if (!useGit && wanted.some(entry => entry.type !== "blob")) throw Error("install git to fetch the submodule");
      if (useGit && wanted.length) {
        const patterns = new Set([...metadata.map(entry => sparsePattern(entry.path)), ...selected.map(skill => skill.path === "." ? "/*" : sparsePattern(skill.path) + "/")]);
        if (wanted.some(entry => entry.mode === "160000")) patterns.add("/.gitmodules");
        git([...skipLfs, "sparse-checkout", "set", "--no-cone", "--stdin"], work, [...patterns].join("\n") + "\n", remote);
        git([...skipLfs, "checkout", "--quiet", "--force", "--detach", commit], work, undefined, remote);
        wanted = materialize(work, wanted, paths, remote, parentHost);
      } else await batch(wanted, async entry => { await read(entry); });
      return selected.map((skill, index) => {
        const destination = join(root, "selected", String(index));
        rmSync(destination, { force: true, recursive: true });
        mkdirSync(destination, { recursive: true });
        const members = wanted.filter(entry => skill.path === "." || entry.path.startsWith(skill.path + "/"));
        for (const entry of [...members.filter(entry => entry.mode !== "120000"), ...members.filter(entry => entry.mode === "120000")]) {
          const local = skill.path === "." ? entry.path : entry.path.slice(skill.path.length + 1);
          const file = join(destination, local);
          mkdirSync(dirname(file), { recursive: true });
          const source = join(work, entry.path);
          if (entry.mode === "120000") {
            const link = useGit ? readlinkSync(source) : content.get(entry.path)!.toString("utf8");
            const resolved = resolve(dirname(file), link);
            const inside = relative(destination, resolved);
            if (isAbsolute(link) || inside === ".." || inside.startsWith(".." + sep)) throw Error("skill contains a link outside its folder");
            symlinkSync(link, file);
          } else {
            const mode = entry.mode === "100755" ? 0o755 : 0o644;
            if (useGit) copyFileSync(source, file);
            else {
              const bytes = content.get(entry.path)!;
              if (lfsPointer(bytes)) throw Error(`install git and git-lfs to fetch ${entry.path}`);
              writeFileSync(file, bytes);
            }
            chmodSync(file, mode);
          }
        }
        for (const entry of members.filter(entry => entry.mode === "120000")) {
          const local = skill.path === "." ? entry.path : entry.path.slice(skill.path.length + 1);
          const file = join(destination, local);
          if (!existsSync(file) || !lstatSync(file).isSymbolicLink()) throw Error("skill contains a broken or cyclic link");
          const inside = relative(realpathSync(destination), realpathSync(file));
          if (inside === ".." || inside.startsWith(".." + sep) || isAbsolute(inside)) throw Error("skill contains a link outside its folder");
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
