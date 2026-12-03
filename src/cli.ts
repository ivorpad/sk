// sk: find and load skills on demand.
//
//   node sk.mjs find <words...>                 local library, then skills.sh
//   node sk.mjs use <name | owner/repo@skill | url --skill <name>>   print the skill as a prompt
//   node sk.mjs link <same targets>             Claude Code: copy it into the skills folder for the Skill tool
//   node sk.mjs unlink <name>                   take it out of the listing, keeping its other files for the session
//   node sk.mjs prune [--hours N] [--dry-run] [--hook]   delete temp folders and copies whose session has ended
//   node sk.mjs index [--check]                 write INDEX.md and INDEX.json from the library's frontmatter
//   node sk.mjs claude | codex | opencode | cursor | copilot [args...]   bring the skills up to date, then start that agent
//   node sk.mjs init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source>] [--hooks]
//   node sk.mjs add <name>... [--tier T] [--from <source>] | remove <name>...   change the manifest and install at once
//   node sk.mjs sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook]   install the manifest's skills in every agent
//   node sk.mjs lint [<folder or name>...] [--all] [--json] [--strict]   check skills against the authoring rules
//   node sk.mjs eval <skill> [--agent claude|codex] [--replay <folder>] [--record <folder>] [--json]   run the skill's eval cases
//   node sk.mjs stats [skill] [--day YYYY-MM-DD] [--json]   local skill measurements
//   node sk.mjs skill write <folder>            sk's own skill as a generated entry that runs the installed sk
//   node sk.mjs mcp [--resources] [--text]      MCP server over stdio: one prompt per library skill, so
//                                               `/<name>` autocompletes in Claude Code's and OpenCode's / menu
//
// Library: $SKILLS_HOME, else ~/.skills. One folder per skill, loose or in a
// category folder: <library>/<name>/SKILL.md or <library>/<category>/<name>/SKILL.md.
// A bare name finds the skill in any category.
// Runner: --runner npx|pnpm|bun, else $SK_RUNNER, else npx. It is stopped after
// $SK_RUNNER_TIMEOUT milliseconds, else 90 seconds.
// --out writes the output to a temp file and prints the path instead.

import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  cpSync,
  existsSync,
  rmSync,
  statSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { exitOnMissingArguments, helpPage, helpRequest } from "./cli-help.ts";
import { cliPath, skCommand, version } from "./distribution.ts";
import { library, type LibrarySkill } from "./library.ts";
import { menuLabel } from "./menu-files.ts";
import { catalog } from "./sources.ts";
import { Refusal } from "./source.ts";
import { skill } from "./skill.ts";
import { gitAvailable, openSkillRepository, parseRepositoryTarget } from "./skill-fetch.ts";
import { mcp } from "./mcp.ts";
import { sync } from "./sync.ts";
import { evaluate } from "./eval.ts";
import { installHooks } from "./hook-install.ts";
import { hook, openCodeStream, readStdin } from "./hook.ts";
import { index } from "./index.ts";
import { AGENTS, launch } from "./launch.ts";
import { lint } from "./lint.ts";
import { add, init, outdated } from "./manifest.ts";
import { agentHomes } from "./paths.ts";
import { groupedTask } from "./composition.ts";

// sk <agent> [args...] starts that agent, and its arguments are the agent's, not sk's.
if (Object.hasOwn(AGENTS, process.argv[2])) await launch(process.argv[2], process.argv.slice(3));

const args = process.argv.slice(2);
const helpTopic = helpRequest(args) ?? exitOnMissingArguments(args);
const forwarded = args[0] === "run" || (args[0] === "codemode" && args[1] === "run");
const optionIndex = (flag: string) => {
  const at = args.indexOf(flag), end = forwarded ? args.indexOf("--") : -1;
  return end >= 0 && at > end ? -1 : at;
};
let runner = process.env.SK_RUNNER || "npx";
const ri = optionIndex("--runner");
if (ri !== -1) {
  runner = args[ri + 1] || runner;
  args.splice(ri, 2);
}
// --out: save the full output to a temp file and print its path, so a long
// skill is read whole instead of cut off by the agent's tool output limit.
const oi = optionIndex("--out");
const out = oi !== -1;
if (out) args.splice(oi, 1);
const [command, ...rest] = args;
// Claude Code watches this folder and picks up a new skill mid-session.
const claudeSkills = join(agentHomes().claude, "skills");

function fail(message: string, status = 2): never {
  process.stderr.write(`sk: ${message}\n`);
  process.exit(status);
}

// The skills CLI release sk was checked against. Unpinned, the runner asks the
// registry for the latest on every call.
const SKILLS_CLI = "skills@1.9.0";
// A runner with no network or no writable cache waits forever otherwise.
const RUNNER_TIMEOUT = Number(process.env.SK_RUNNER_TIMEOUT) || 90_000;

// `skills` through the chosen runner. Windows needs a shell to find npx.cmd.
function skills(...cliArgs: string[]) {
  return run(cliArgs, {});
}

function finished(bin: string, result: SpawnSyncReturns<string | Buffer>) {
  if (result.error || result.signal) {
    fail(`${bin} ${SKILLS_CLI} did not finish (${(result.error as NodeJS.ErrnoException | undefined)?.code ?? result.signal}); no network or npm cache?`);
  }
  return result.status ?? 1;
}

async function findResult(bin: string, result: SpawnSyncReturns<Buffer>, words: string[]) {
  const errors = result.stderr?.toString() ?? "";
  let printed = result.stdout?.toString() ?? "";
  const networkError = /\b(?:EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT)\b|fetch failed|network is unreachable/i;
  let unreachable = (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT" || networkError.test(errors) || (result.status !== 0 && networkError.test(printed));
  // skills@1.9.0 reports both a registry outage and a genuine empty search as "No skills found".
  if (!unreachable && result.status === 0 && /^No skills found for /m.test(stripVTControlCharacters(printed))) {
    const url = new URL("/api/search", process.env.SKILLS_API_URL || "https://skills.sh");
    url.searchParams.set("q", words.join(" "));
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(RUNNER_TIMEOUT, 5000)) });
      unreachable = !response.ok;
      await response.body?.cancel();
    } catch { unreachable = true; }
  }
  if (unreachable) {
    console.error("sk: skills.sh unreachable");
    return 0;
  }
  if (errors) process.stderr.write(errors);
  const status = finished(bin, result);
  const first = /^\s*([\w][\w.-]*\/[\w][\w.-]*@[\w][\w.:-]*)(?=\s|$)/m.exec(stripVTControlCharacters(printed));
  if (status === 0 && first) printed = printed.trimEnd() + "\n\nLoad with sk use " + first[1] + "\n";
  if (!out) process.stdout.write(printed);
  else if (status === 0) save(printed);
  else process.stderr.write(printed);
  return status;
}

function run(cliArgs: string[], { cwd, quiet }: { cwd?: string; quiet?: boolean }) {
  const [bin, pre] = ({
    npx: ["npx", ["--yes"]],
    pnpm: ["pnpm", ["dlx"]],
    bun: ["bunx", []],
  } as Record<string, [string, string[]]>)[runner] ?? fail(`unknown runner ${runner}; use npx, pnpm or bun`);
  const windows = process.platform === "win32";
  // With a shell, Windows splits unquoted arguments at spaces ("C:\Users\Jane Doe\...").
  const argv = [...pre, SKILLS_CLI, ...cliArgs].map((a) =>
    windows && /\s/.test(a) ? `"${a}"` : a,
  );
  if (quiet) {
    return finished(bin, spawnSync(bin, argv, { stdio: "ignore", shell: windows, cwd, timeout: RUNNER_TIMEOUT }));
  }
  const search = cliArgs[0] === "find";
  if (!out && !search) {
    return finished(bin, spawnSync(bin, argv, { stdio: "inherit", shell: windows, timeout: RUNNER_TIMEOUT }));
  }
  const result = spawnSync(bin, argv, {
    stdio: ["ignore", "pipe", search ? "pipe" : "inherit"],
    shell: windows,
    maxBuffer: 64 * 1024 * 1024,
    timeout: RUNNER_TIMEOUT,
  });
  if (search) return findResult(bin, result, cliArgs.slice(1));
  const status = finished(bin, result);
  const printed = result.stdout?.toString() ?? "";
  if (status === 0) save(printed);
  else process.stderr.write(printed);
  return status;
}

function save(text: string) {
  const file = join(mkdtempSync(join(tmpdir(), "sk-")), "skill.txt");
  writeFileSync(file, text);
  console.log(`Saved ${text.split("\n").length} lines to ${file}. Read all of it before acting.`);
}

// Extra flags (--skill <name>, as skills.sh prompts give) pass through to `skills use`.
async function use(target: string | undefined, extra: string[]) {
  target = alias(target);
  if (!target) fail("use needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const dir = resolve(target.replace(/^~(?=$|[\/\\])/, homedir()));
  const fromLibrary = named(target);
  if (fromLibrary && /^[\w.-]+\/[\w.-]+$/.test(target) && !target.startsWith(".")) {
    console.error(`Using the library skill ${target}. For the repository, use https://github.com/${target}.`);
  }
  const local = fromLibrary ?? (existsSync(join(dir, "SKILL.md")) ? dir : undefined);
  if (local && extra.length === 0) return useLocal(local);
  if (local) return skills("use", local, ...extra);
  if (target.includes("/")) {
    const { source, skill } = remote(target, extra);
    if ((!extra.length || (extra.length === 2 && extra[0] === "--skill")) && parseRepositoryTarget(source).github && !gitAvailable()) {
      const repo = await openSkillRepository(source);
      try {
        const matches = repo.skills.filter(entry => !skill || entry.name === skill);
        if (matches.length !== 1)
          throw Error("Choose one skill from " + source + ": " + (repo.skills.map(entry => entry.name).join(", ") || "no published skills"));
        const [picked] = await repo.checkout([matches[0].path]);
        return useLocal(picked.dir);
      } finally { repo.cleanup(); }
    }
    return skills("use", target, ...extra);
  }
  fail(`no skill named ${target} in ${library} or .claude/skills; run: ${skCommand()} find ${target}`);
}

// A skill already on disk needs no runner or registry. This is the prompt
// `skills use <dir>` prints (skills@1.9.0 src/use.ts), built in-process.
function useLocal(dir: string) {
  const skillDir = join(mkdtempSync(join(tmpdir(), "skills-use-")), dir.split(sep).filter(Boolean).at(-1) ?? fail(`${dir} has no folder name`));
  cpSync(dir, skillDir, { recursive: true, dereference: true });
  const parts = [
    "You are being given a Skill to execute for the user's next request.",
    "Use the following SKILL.md as your instructions:",
    `<SKILL.md>\n${readFileSync(join(skillDir, "SKILL.md"), "utf8")}\n</SKILL.md>`,
  ];
  if (readdirSync(skillDir).some((n) => n !== "SKILL.md")) {
    parts.push(
      `Supporting files for this skill were downloaded to:\n${skillDir}\n\nWhen the SKILL.md references relative paths, read them from that directory.`,
    );
  }
  const text = `${parts.join("\n\n")}\n`;
  if (out) save(text);
  else process.stdout.write(text);
  return 0;
}

// What Claude Code inserts when the user picks a skill from the @ menu (mcp --resources):
// @lib:vault from a server added as `lib`, @plugin:sk:lib:vault from a plugin one.
function alias(target: string | undefined) {
  return target?.replace(/^@(plugin:[^:]+:)?[^:\s]+:(?!\/\/)/, "");
}

// A library path (security/vault), a bare name or a menu's <group>:<name>: the library first, then a skill
// installed in this project's or the user's .claude/skills. An installed skill the Skill tool won't take
// (disable-model-invocation) still loads here when the user asks for it.
function named(name: string) {
  const all = catalog(undefined, { includeSelf: true });
  if (name.includes("/")) return all.find((skill: LibrarySkill) => skill.path === name)?.dir;
  let hits = all.filter((s: LibrarySkill) => s.name === name);
  // A folder name beats a frontmatter name or the menus' security:vault; those are the fallback.
  if (hits.length === 0) hits = all.filter((s: LibrarySkill) => s.title === name || menuLabel(s) === name);
  if (hits.length > 1) {
    fail(`${hits.length} skills named ${name}: ${hits.map((s: LibrarySkill) => s.path).join(", ")}. Pick one by path`);
  }
  if (hits.length === 1) return hits[0].dir;
  const dirs = [join(process.cwd(), ".claude", "skills"), claudeSkills];
  return dirs.map((d) => join(d, name)).find((d) => existsSync(join(d, "SKILL.md")));
}

// owner/repo@skill, or a source plus --skill <name>.
function remote(target: string, extra: string[]): { source: string; skill: string | undefined } {
  const si = extra.indexOf("--skill");
  if (si !== -1) return { source: target, skill: extra[si + 1] };
  const at = target.lastIndexOf("@");
  if (at > 0 && !target.slice(at).includes("/")) {
    return { source: target.slice(0, at), skill: target.slice(at + 1) };
  }
  // A URL or repo on its own: fine when it holds (or points at) a single skill.
  return { source: target, skill: undefined };
}

// The skill's folder on disk: the library copy, or a registry skill fetched
// into a temp project with `skills add --copy`, which never touches real skill folders.
function resolveDir(target: string, extra: string[]) {
  // A folder on disk: path/to/skill
  if (existsSync(join(resolve(target), "SKILL.md"))) return resolve(target);
  const local = named(target);
  if (local) return local;
  if (!target.includes("/")) {
    fail(`no skill named ${target} in ${library} or .claude/skills; run: ${skCommand()} find ${target}`);
  }
  const { source, skill } = remote(target, extra);
  const tmp = mkdtempSync(join(tmpdir(), "sk-"));
  const pick = skill ? ["--skill", skill] : [];
  const status = run(["add", source, ...pick, "--copy", "-y", "-a", "claude-code"], {
    cwd: tmp,
    quiet: true,
  });
  const root = join(tmp, ".claude", "skills");
  const found = existsSync(root)
    ? readdirSync(root).filter((n) => existsSync(join(root, n, "SKILL.md")))
    : [];
  if (status !== 0 || found.length === 0) {
    fail(`could not fetch ${skill ?? "a skill"} from ${source}; use: ${skCommand()} use ${target} ${extra.join(" ")} --out`);
  }
  if (skill) return join(root, skill);
  if (found.length > 1) {
    fail(`${source} has ${found.length} skills: ${found.join(", ")}. Pick one: ${source} --skill <name>`);
  }
  return join(root, found[0]);
}

// Claude Code: copy the skill into its skills folder, where the watcher lists it
// for the Skill tool. A copy, not a symlink: the Skill tool hands the skill paths
// under claudeSkills/<name>, and a copy keeps them working after unlink with
// nothing to dangle. The copy's SKILL.md drops disable-model-invocation, since
// sk only loads a skill the user asked for.
function link(target: string | undefined, extra: string[]) {
  target = alias(target);
  if (!target) fail("link needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const dir = resolveDir(target, extra);
  const name = folderName(dir.split(/[\\/]/).pop() ?? "");
  const path = join(claudeSkills, name);
  if (existsSync(path) && !isOurs(path)) {
    fail(`${path} already exists; not replacing it. Load that one, or use: ${skCommand()} use ${target} --out`);
  }
  mkdirSync(claudeSkills, { recursive: true });
  // Build beside it, then swap, so a failure leaves nothing half-copied in the listing.
  const staged = mkdtempSync(join(claudeSkills, `.${name}.sk-`));
  writeFileSync(join(staged, MARK), JSON.stringify(owner(dir)));
  cpSync(dir, staged, { recursive: true, dereference: true });
  const skillFile = join(staged, "SKILL.md");
  const text = readFileSync(skillFile, "utf8");
  const invocable = modelInvocable(text);
  if (invocable !== text) writeFileSync(skillFile, invocable);
  rmSync(path, { recursive: true, force: true });
  renameSync(staged, path);
  const fetched = fetchedRoot(dir);
  if (fetched) rmSync(fetched, { recursive: true, force: true });
  // Give Claude Code's file watcher time to list it.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  console.log(`Linked ${name} from ${dir}`);
  if (invocable !== text) console.log("Removed disable-model-invocation from the copy, so the Skill tool takes it");
  // The full path: an agent runs this line as it is, from whatever folder it is in.
  console.log(`Call the Skill tool with "${name}", then run: ${skCommand()} unlink ${name}`);
  return 0;
}

// SKILL.md without a `disable-model-invocation:` line in its frontmatter.
function modelInvocable(text: string) {
  const fm = /^---\r?\n[\s\S]*?\r?\n---/.exec(text)?.[0];
  if (!fm) return text;
  return fm.replace(/^disable-model-invocation:.*\r?\n/m, "") + text.slice(fm.length);
}

// <session>-<name>: two sessions loading the same skill get a folder each, so
// one ending never removes files the other is using. The Skill tool takes this
// folder name, and lists the skill's own name beside it.
function folderName(skill: string) {
  const session = (process.env.CLAUDE_CODE_SESSION_ID || "").slice(0, 8);
  return session ? `${session}-${skill}` : skill;
}

// Marks a folder link made in claudeSkills, with the Claude Code process it was
// made in (CLAUDE_PID) so prune leaves it alone while that session runs.
const MARK = ".sk-link";

function owner(source: string) {
  const pid = Number(process.env.CLAUDE_PID) || undefined;
  return { source, pid, session: process.env.CLAUDE_CODE_SESSION_ID };
}

function isOurs(path: string) {
  return existsSync(join(path, MARK));
}

function readMark(path: string): { source?: string; pid?: number; session?: string } {
  try {
    return JSON.parse(readFileSync(join(path, MARK), "utf8"));
  } catch {
    return {};
  }
}

function alive(pid: number | undefined) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// The sk-* folder resolveDir fetched a registry skill into, if dir is one.
function fetchedRoot(dir: string) {
  const parts = relative(tmpdir(), dir).split(sep);
  const fetched = parts.length === 4 && /^sk-/.test(parts[0]) && parts[1] === ".claude" && parts[2] === "skills";
  return fetched ? join(tmpdir(), parts[0]) : undefined;
}

// Drop the skill from the listing once the Skill tool has loaded it. Only
// SKILL.md goes: scripts/, references/ and the rest stay at the paths the skill
// was given until the session ends and prune removes them.
function unlink(given: string | undefined) {
  if (!given) fail("unlink needs a skill name");
  // The name link printed, or the skill's own name in this session.
  const name = isOurs(join(claudeSkills, given)) ? given : folderName(given);
  const path = join(claudeSkills, name);
  if (!existsSync(path)) return console.log(`Nothing linked as ${name}; nothing to unlink`), 0;
  if (!isOurs(path)) fail(`${path} was not made by sk link; leaving it alone`);
  rmSync(join(path, "SKILL.md"), { force: true });
  const rest = readdirSync(path).filter((n) => n !== MARK);
  if (rest.length === 0) rmSync(path, { recursive: true, force: true });
  console.log(`Unlinked ${name}`);
  if (rest.length > 0) console.log(`Kept ${rest.join(", ")} in ${path} for this session`);
  return 0;
}

// Temp folders this skill leaves behind: sk-* from --out, and skills-use-*
// where `skills use` copies supporting files, once older than --hours. Folders
// link made in the Claude Code skills folder go once their session has ended,
// or, without a recorded session, once older than --hours.
// --hook: run from a SessionStart or SessionEnd hook, which passes the session
// as JSON on stdin. SessionEnd fires while the process is still alive, so the
// ending session's folders are matched by session_id instead.
function prune(flags: string[]) {
  const hook = flags.includes("--hook");
  // As a hook it says nothing: an agent puts what a SessionStart hook prints into the conversation.
  const say = hook ? () => {} : (line: string) => console.log(line);
  let ending: string | undefined;
  if (hook) {
    try {
      const event = JSON.parse(readStdin());
      if (event.hook_event_name === "SessionEnd") ending = event.session_id;
    } catch {}
  }
  const hi = flags.indexOf("--hours");
  const hours = hi === -1 ? 1 : Number(flags[hi + 1]);
  if (!Number.isFinite(hours) || hours < 0) fail("--hours needs a number of hours, 0 or more");
  const dry = flags.includes("--dry-run");
  const tmp = tmpdir();
  const cutoff = Date.now() - hours * 3600_000;
  const verb = dry ? "would remove" : "removed";

  let links = 0;
  if (existsSync(claudeSkills)) {
    for (const entry of readdirSync(claudeSkills)) {
      const path = join(claudeSkills, entry);
      if (!isOurs(path)) continue;
      const { pid, session } = readMark(path);
      const ended = ending !== undefined && session === ending;
      if (!ended && (pid ? alive(pid) : statSync(join(path, MARK)).mtimeMs > cutoff)) {
        say(`kept ${path}${pid ? ` (session ${pid} running)` : ""}`);
        continue;
      }
      if (!dry) rmSync(path, { recursive: true, force: true });
      say(`${verb} ${path}`);
      links++;
    }
  }

  let dirs = 0;
  // SessionEnd hooks get 1.5 s; the temp folder scan waits for the next SessionStart.
  for (const entry of ending === undefined ? readdirSync(tmp) : []) {
    if (!/^(sk-|skills-use-)/.test(entry)) continue;
    const path = join(tmp, entry);
    let st;
    try {
      st = statSync(path);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.mtimeMs > cutoff) continue;
    if (!dry) rmSync(path, { recursive: true, force: true });
    dirs++;
  }
  say(`${verb} ${dirs} temp folder(s) older than ${hours}h from ${tmp} and ${links} linked skill folder(s)`);
  return 0;
}

switch (helpTopic === undefined ? command : "help") {
  case "help": {
    const page = helpPage(helpTopic ?? "");
    if (!page) fail("unknown help topic " + helpTopic + ". Run sk help all for the command list.");
    console.log(page);
    break;
  }
  case "find": {
    try {
      const {search} = await import("./find.ts");
      const {registry,words} = await search(rest);
      if (registry) {
        console.log("\nRegistry (skills.sh):");
        process.exitCode = await skills("find", ...words);
      }
    } catch (e) { fail((e as Error).message); }
    break;
  }
  case "use":
    try { process.exitCode = await use(rest[0], rest.slice(1)); } catch (error) { fail((error as Error).message); }
    break;
  case "link":
    process.exit(link(rest[0], rest.slice(1)));
  case "unlink":
    process.exit(unlink(rest[0]));
  case "prune":
    process.exit(rest.includes("--hook") && process.env.GROK_HOOK_EVENT ? 0 : prune(rest));
  case "index":
    process.exit(index(rest));
  case "init":
    try { process.exitCode = init(rest); } catch (error) { fail((error as Error).message); }
    break;
  case "add":
    try {
      if ((rest.length === 1 && groupedTask(rest[0])) || rest.some(arg => ["--tool", "--script", "--cli", "--confirmation"].includes(arg))) {
        const { codeMode } = await import("./codemode.ts");
        process.exitCode = await codeMode("codemode", ["add", ...rest]);
      } else process.exitCode = await add(rest);
    } catch (error) { fail((error as Error).message, error instanceof Refusal ? 1 : 2); }
    break;
  case "outdated":
    try { process.exitCode = await outdated(rest); } catch (error) { fail((error as Error).message); }
    break;
  case "remove":
    process.exit(await (await import("./remove.ts")).remove(rest));
  case "lint":
    process.exit(lint(rest));
  case "eval":
    process.exit(evaluate(rest));
  case "tool":
  case "check":
  case "run":
  case "codemode": {
    const { codeMode } = await import("./codemode.ts");
    process.exitCode = await codeMode(command, rest);
    break;
  }
  case "stats": {
    const { stats } = await import("./stats.ts");
    process.exitCode = await stats(rest);
    break;
  }
  case "sync":
    process.exit(rest.includes("--hook") && process.env.GROK_HOOK_EVENT ? 0 : sync(rest));
  case "--version":
    console.log(version);
    break;
  case "update":
    if (rest[0] && !rest[0].startsWith("-")) {
      try { process.exitCode = await add(["--update", ...rest]); }
      catch (error) { fail((error as Error).message, error instanceof Refusal ? 1 : 2); }
      break;
    }
    // With no skill name, update refreshes the installed setup.
  case "setup":
  case "uninstall":
  case "doctor":
  case "service":
  case "telemetry": {
    try {
      if (command === "uninstall" && rest.length === 1 && rest[0] === "--hooks") process.exit(installHooks(true, undefined));
      if (command === "doctor") process.exitCode = await (await import("./doctor.ts")).doctor(rest);
      else if (command === "telemetry") process.exitCode = await (await import("./ship.ts")).telemetry(rest);
      else if (command === "service") process.exitCode = await (await import("./service.ts")).service(rest);
      else {
        const { setup } = await import("./setup.ts");
        process.exitCode = await setup(command, rest, async () => {
          const { codePolicies } = await import("./manifest-layers.ts");
          const { npmEntry } = await import("./npm-server.ts");
          for (const policy of codePolicies().values()) if (policy.npm) npmEntry(policy.npm);
        });
      }
    } catch (error) { fail((error as Error).message); }
    break;
  }
  case "hook":
    if (rest[0] === "grok" && rest[1] === "--sync") process.exit(sync(["--hook"]));
    if (rest[0] === "opencode" && rest[1] === "--stream") {
      const { createInterface } = await import("node:readline");
      await openCodeStream(createInterface({input:process.stdin,crlfDelay:Infinity}));
      break;
    }
    process.exit(hook(rest[0], undefined));
  case "skill":
    process.exitCode = skill(rest);
    break;
  case "mcp":
    mcp(rest);
    break;
  default:
    if (command) fail(`unknown command ${command}. Run sk help all for the command list.`);
    fail(helpPage("") ?? "");
}
