import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { git, reach, safeRef } from "./repository-git.ts";

type Target = { repo: string; github: string | undefined; ref?: string; path?: string };
type Candidate = { target: Target; tail?: string; namespace?: "heads" | "tags" };

function decode(value: string) {
  try { return decodeURIComponent(value); } catch { throw Error("the link has a malformed %-escape: " + value); }
}

function folder(path: string) {
  return path.replace(/\/+$/, "").replace(/(?:^|\/)SKILL\.md$/, "");
}

function candidates(target: string): Candidate[] {
  const value = target.startsWith("~/") ? join(homedir(), target.slice(2)) : target;
  const plain = (repo: string, github?: string) => [{ target: { repo, github } }];
  if (value.startsWith("file://")) return plain(fileURLToPath(value));
  if (isAbsolute(value) || value.startsWith("./") || value.startsWith("../") || existsSync(value)) return plain(resolve(value));
  const shorthand = /^(?:https?:\/\/github\.com\/|git@github\.com:)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(value)?.[1];
  if (shorthand) return plain(`https://github.com/${shorthand}.git`, shorthand);
  if (!/^https?:\/\//i.test(value)) return plain(value.replace(/\/$/, ""));

  const url = new URL(value);
  if (url.username || url.password) throw Error("use a repository URL without credentials; configure Git authentication separately");
  const parts = url.pathname.replace(/^\/|\/$/g, "").split("/");
  const matches: Candidate[] = [];
  function page(end: number, start: number, namespace?: Candidate["namespace"]) {
    if (!parts[start]) return;
    const project = parts.slice(0, end).join("/").replace(/\.git$/, "");
    const [ref, ...rest] = parts.slice(start).map(decode);
    const tail = [ref, ...rest].join("/");
    const path = folder(rest.join("/"));
    const github = url.host === "github.com" && end === 2 ? project : undefined;
    matches.push({ target: { repo: `${url.origin}/${project}.git`, github, ref, ...(path && { path }) }, tail, namespace });
  }
  const divider = parts.indexOf("-");
  if (divider >= 2 && ["tree", "blob"].includes(parts[divider + 1])) page(divider, divider + 2);
  if (parts[2] === "tree" || parts[2] === "blob") page(2, 3);
  if (parts[2] === "src") {
    const kind = parts[3];
    if (["branch", "tag", "commit"].includes(kind)) page(2, 4, kind === "branch" ? "heads" : kind === "tag" ? "tags" : undefined);
    page(2, 3);
  }
  if (parts.at(-2) === "_git" && parts.at(-1)) {
    const path = folder((url.searchParams.get("path") ?? "").replace(/^\//, ""));
    const version = url.searchParams.get("version");
    const revision = version && /^(GB|GT|GC)(.+)$/.exec(version);
    if (version && !revision) throw Error("invalid Azure repository version");
    if (revision || url.searchParams.has("path"))
      matches.unshift({ target: { repo: url.origin + "/" + parts.join("/"), github: undefined, ...(revision && { ref: revision[2] }), ...(path && { path }) },
        namespace: revision && revision[1] !== "GC" ? (revision[1] === "GB" ? "heads" : "tags") : undefined });
  }
  return matches.length ? matches : plain(value.replace(/\/$/, ""));
}

export function parseRepositoryTarget(target: string): Target {
  return candidates(target)[0].target;
}

type Transport = { url: string; env?: NodeJS.ProcessEnv };
type Resolution = Target & { transport?: Transport };
type Advertisement = { refs: string[]; transport: Transport };

function resolveRef({ target, namespace, tail }: Candidate, refs: string[]): Target {
  const names = refs.filter(ref => !ref.endsWith("^{}") && (!namespace || ref.startsWith(`refs/${namespace}/`)))
    .map(ref => ref.replace(/^refs\/(heads|tags)\//, ""));
  const name = tail && names.filter(name => tail === name || tail.startsWith(name + "/")).sort((a, b) => b.length - a.length)[0];
  const ref = name || target.ref;
  // A tree link with a colliding tag follows the branch on later updates too.
  if (!namespace && ref && refs.includes("refs/heads/" + ref) && refs.includes("refs/tags/" + ref)) namespace = "heads";
  const path = name ? folder(tail!.slice(name.length + 1)) : target.path;
  return { ...target, path, ref: ref && namespace ? `refs/${namespace}/${ref}` : ref };
}

function advertise(repo: string): Advertisement {
  return reach(repo, (url, env) => {
    const rows = git(["ls-remote", "--heads", "--tags", "--", url], tmpdir(), undefined, env);
    return { refs: rows.split("\n").map(line => line.split("\t")[1]).filter(Boolean), transport: { url, env } };
  });
}

// A GitLab subgroup can be named "tree", and Bitbucket can have a branch
// named "branch". Probe each distinct clone URL once, including its SSH fallback.
export async function resolveRepositoryTarget(input: string, useGit: boolean, githubRefs: (repo: string, prefix: string) => Promise<string[]>): Promise<Resolution> {
  const options = candidates(input);
  const first = (!useGit && options.find(option => option.target.github)) || options[0];
  for (const { target } of options) if (target.ref) safeRef(target.ref);
  if (!useGit) {
    const { github, path, ref } = first.target;
    const selected = resolveRef(first, github && path && ref ? await githubRefs(github, ref) : []);
    return github ? { ...selected, ref: selected.ref?.replace(/^refs\/heads\//, "") } : selected;
  }
  if (!first.tail && options.length === 1) return resolveRef(first, []);

  const seen = new Map<string, Advertisement | Error>();
  let fallback: Resolution | undefined;
  let failure: Error | undefined;
  for (const candidate of options) {
    const { repo } = candidate.target;
    if (!seen.has(repo)) {
      try { seen.set(repo, advertise(repo)); } catch (error) { seen.set(repo, error as Error); }
    }
    const ad = seen.get(repo)!;
    if (ad instanceof Error) { failure ??= ad; continue; }
    const resolved = { ...resolveRef(candidate, ad.refs), transport: ad.transport };
    fallback ??= resolved;
    const ref = resolved.ref;
    if (!ref || !candidate.tail || /^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(ref)
      || [ref, `refs/heads/${ref}`, `refs/tags/${ref}`].some(name => ad.refs.includes(name))) return resolved;
  }
  if (fallback) return fallback;
  throw failure;
}
