import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  rmdirSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { cliPath as cli, skillHome as skillDir } from "./distribution.ts";
import { parse, modify, applyEdits, type ParseError } from "jsonc-parser";
import { agentHomes, agentTargets, stateDir, manifestPath, type AgentName } from "./paths.ts";
import { discoverAgents, isWindowsProfilePath, windowsProfilesInWsl } from "./profiles.ts";
import { planAdoptions, moveSkill, restoreAdoptions } from "./setup-adoption.ts";
import { subcommandRows } from "./cli-help.ts";
import { SetupCancelled, noAgentMessage, chooseSetup, chooseAdoptionConflicts, printSetupCommand, summarizeSources, adoptionResolutionCommands, setupTelemetry } from "./setup-picker.ts";
import { loadSetupReceipt, saveSetupReceipt, removeSetupReceipt, SETUP_RECEIPT } from "./setup-receipt.ts";
import { checkoutPath, requireReachable, requireRepositoryGit } from "./source.ts";
import { withManifestLock } from "./manifest-file.ts";
import { manifestSources } from "./manifest-data.ts";
import { library } from "./library.ts";
import { installHooks, hookReceipt, hookInstalled, hasHooks } from "./hook-install.ts";
import { sync, lockPath } from "./sync.ts";
import { menus } from "./menu.ts";
import { sharedMenuTargets } from "./grok.ts";
import { planWorkflowMenus, applyWorkflowMenus } from "./workflow-menus.ts";
import { catalog, tilde } from "./sources.ts";
import { readLinks, writeLinks, hasUserLinks, USER_SYNC_STATE, type AgentDiscovery, type AgentTarget, type JsonPath, type LibraryChoice, type Patch, type SetupFile, type SetupLink, type SetupManifest, type SetupOptions, type SetupReceipt, type SourceReport, type StoredReceipt, type SyncLink, type SyncState } from "./setup-types.ts";
const receipt = () => SETUP_RECEIPT;
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);
const entry = (file: string) => lstatSync(file, { throwIfNoEntry: false });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function put(file: string, data: string | null) {
  if (data === null) {
    rmSync(file, { force: true });
    return;
  }
  const target = existsSync(file) ? realpathSync(file) : file;
  mkdirSync(dirname(target), { mode: 0o700, recursive: true });
  const tmp = target + "." + randomUUID();
  try {
    writeFileSync(tmp, data, {
      mode: (entry(target)?.mode ?? 0) & 0o777 || 0o600,
      flag: "wx",
    });
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
const save = (r: SetupReceipt) => saveSetupReceipt(receipt(), r);
export const tested: Partial<Record<AgentName, string>> = {
  claude: "2.1.334",
  codex: "0.173.0",
  cursor: "2026.12.02-5c6ebdc",
  opencode: "2.4.3", copilot: "1.0.119", grok: "2.0.9",
};
export function detected(versions = true) {
  return discoverAgents({ versions }).flatMap(({ agent, bin }) => bin
    ? [{ agent, bin: bin.path, version: bin.version ?? undefined }]
    : []);
}

function object(text: string | null | undefined, file: string): SetupManifest {
  const errors: ParseError[] = [];
  const value: SetupManifest = parse(text ?? "{}", errors, { allowTrailingComma: true });
  if (errors.length || !value || Array.isArray(value) || typeof value !== "object")
    throw Error("Invalid config: " + file);
  return value;
}
const get = (obj: unknown, path: JsonPath) => path.reduce((v: unknown, k) => (v as Record<string | number, unknown> | null | undefined)?.[k], obj);
const edit = (text: string | null | undefined, path: JsonPath, value: unknown) =>
  applyEdits(
    text ?? "{}",
    modify(text ?? "{}", path, value, {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    }),
  );
export function configFiles(target?: AgentTarget): Partial<Record<string, string>> {
  const homes = agentHomes(target);
  return {
    claude: join(physical(homes.claude) === physical(join(homedir(), ".claude")) ? homedir() : homes.claude, ".claude.json"),
    opencode:
      ((!target || resolve(target.dir) === resolve(agentHomes().opencode)) && process.env.OPENCODE_CONFIG) ||
      ["opencode.jsonc", "opencode.json"].map((n) => join(homes.opencode, n)).find(existsSync) ||
      join(homes.opencode, "opencode.json"),
  };
}

const profileKey = (target: { agent: string; id: string }) => target.agent + "@" + target.id;
function physical(file: string) {
  const path = resolve(file);
  let parent = path;
  while (!existsSync(parent) && parent !== dirname(parent)) parent = dirname(parent);
  return join(realpathSync(parent), relative(parent, path));
}
function profileManifest(targets: AgentTarget[]) {
  const agents: Record<string, Record<string, string>> = {};
  for (const { agent, id, dir } of targets) (agents[agent] ??= {})[id] = dir;
  return agents;
}
function prepareFiles(targets: AgentTarget[], manifest: SetupManifest, desired: Record<string, unknown>) {
  const files: SetupFile[] = [];
  function json(file: string, patches: Patch[], owners: string[] = []) {
    file = physical(file);
    const existing = files.find((item) => item.file === file);
    if (existing) {
      existing.owners = [...new Set([...existing.owners, ...owners])];
      return;
    }
    const before = read(file), original = object(before, file);
    let after = before;
    for (const { path, value } of patches) {
      if (same(get(original, path), value)) continue;
      if (owners.length && get(original, path) !== undefined)
        throw Error("Existing registration at " + file + " (" + path.join(".") + ")");
      after = edit(after, path, value);
    }
    if (before !== after || owners.length) files.push({ file, before, after, patches, owners });
  }
  json(manifestPath(), Object.entries(desired)
    .filter(([key, value]) => !same(manifest[key], value))
    .map(([key, value]) => ({ path: [key], value })));
  for (const target of targets) {
    // Claude Code's library menu, sk's MCP server, is registered by the sync
    // setup runs ("menu"), as Codex's plugin tables are, so every later sync
    // keeps it current and an upgrade gets it too.
    const { agent, dir } = target, owner = profileKey(target);
    if (agent !== "codex") continue;
    const file = physical(join(dir, "AGENTS.md")), before = read(file);
    const existing = files.find((item) => item.file === file);
    if (existing) { existing.owners.push(owner); continue; }
    const line = "For a request to find or use a skill, read " + join(dir, "skills", "sk", "SKILL.md") + ".";
    if (!before?.includes(line)) {
      const block = (before && !before.endsWith("\n") ? "\n" : "") + line + "\n";
      files.push({ file, before, after: (before ?? "") + block, block, owners: [owner] });
    }
  }
  return files;
}

// What a rerun of setup writes into a config it changed before: the recorded
// "after", minus a lib MCP server an older setup registered (and a parent
// object setup made only for it). Setup registers none now, and the user may
// have removed it as sync asks. The receipt keeps the patch, so uninstall
// still takes out a lib server that is there.
function reapplied(file: SetupFile) {
  let text = file.after;
  if (text === null || text === undefined) return text;
  for (const patch of file.patches ?? []) {
    if (patch.path.at(-1) !== "lib") continue;
    text = edit(text, patch.path, undefined);
    const parent = patch.path.slice(0, -1);
    const left = parent.length ? get(object(text, file.file), parent) : undefined;
    if (left && typeof left === "object" && !Object.keys(left).length && get(object(file.before, file.file), parent) === undefined) text = edit(text, parent, undefined);
  }
  return text;
}

function changeSetupFiles(files: SetupFile[], change: (file: SetupFile) => void) {
  for (const f of files) {
    if (f.file === physical(manifestPath())) withManifestLock(f.file, () => change(f));
    else change(f);
  }
}
function undoFile(f: SetupFile) {
  const now = read(f.file);
  if (now === f.before) return;
  if (now === f.after) {
    put(f.file, f.before);
    return;
  }
  if (now === null) return;
  if (f.block) {
    if (now.includes(f.block)) put(f.file, now.replace(f.block, ""));
    return;
  }
  const orig = object(f.before, f.file),
    cur = object(now, f.file);
  let edited = now;
  for (const { path, value } of f.patches ?? []) {
    if (!same(get(cur, path), value)) continue;
    edited = edit(edited, path, get(orig, path));
    if (
      path.length === 2 &&
      !Object.hasOwn(orig, path[0]) &&
      !Object.keys(object(edited, f.file)[path[0]] ?? {}).length
    )
      edited = edit(edited, [path[0]], undefined);
  }
  if (edited !== now) put(f.file, f.before === null && !Object.keys(object(edited, f.file)).length ? null : edited);
}
function ownedLinks(targets: AgentTarget[]) {
  const links: SetupLink[] = [];
  for (const target of targets) {
    const path = join(target.dir, "skills", "sk");
    if (entry(path)) continue;
    if (target.agent === "claude" && (read(join(target.dir, "plugins", "installed_plugins.json")) ?? "").includes('"sk@sk"')) continue;
    const previous = links.find((link) => physical(dirname(link.path)) === physical(dirname(path)));
    if (previous) previous.owners.push(profileKey(target));
    else links.push({ path, owners: [profileKey(target)] });
  }
  return links;
}
const sources = ["empty", "adopt", "dir", "repo"];

function options(command: string, args: string[]): SetupOptions {
  if (command === "setup" && args[0] && !args[0].startsWith("-")) {
    if (!sources.includes(args[0])) throw Error("Unknown setup command " + args[0] + ". Run sk setup --help.");
    if (["dir", "repo"].includes(args[0]) && (!args[1] || args[1].startsWith("--")))
      throw Error("Usage: sk setup " + (args[0] === "dir" ? "dir <path>" : "repo <url>"));
    args = ["--" + args[0], ...args.slice(1)];
  }
  const result: SetupOptions = { resolve: new Map() }, flags: Record<string, unknown> = result;
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key.startsWith("--") && sources.includes(key.slice(2)) && sources.some(source => flags[source]))
      throw Error("Choose one library source. Run sk setup --help.");
    if (["--dir", "--repo", "--ref", "--agent", "--profile", "--resolve", "--telemetry"].includes(key)) {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw Error(key + " requires a value");
      if (key === "--resolve") {
        const [name, choice, ...rest] = value.split("=");
        if (!name || rest.length || !["newest", "both", "skip"].includes(choice))
          throw Error("--resolve expects skill=newest|both|skip");
        result.resolve.set(name, choice);
      } else flags[key.slice(2)] = value;
    } else if (["--adopt", "--empty", "--dry-run", "--yes"].includes(key)) flags[key.slice(2)] = true;
    else throw Error("Unknown argument " + key + ". Run sk " + command + " --help.");
  }
  if (result.ref && !result.repo) throw Error("--ref requires a repository library");
  if (result.resolve.size && !result.adopt) throw Error("--resolve requires sk setup adopt");
  return result;
}
const libraryChoice = (o: SetupOptions) => o.adopt || o.empty || o.dir || o.repo;
function selectedTargets(o: SetupOptions, manifest: SetupManifest, discovered: AgentDiscovery[]) {
  const all = discovered.flatMap((agent) => agent.profiles.map((profile) => ({ ...profile, installed: !!agent.bin })));
  let selected: AgentTarget[];
  if (o.agent) {
    const selectors: string[] = Array.isArray(o.agent) ? o.agent : o.agent.split(",");
    selected = selectors.map((selector) => {
      if (selector.split("@").length > 2) throw Error("Invalid agent profile " + selector);
      const [agent, id] = selector.split("@");
      const match = id ? all.find((profile) => profile.agent === agent && profile.id === id)
        : all.find((profile) => profile.agent === agent && resolve(profile.dir) === resolve(agentHomes()[profile.agent] ?? "."));
      if (!match) throw Error(all.length
        ? "Unknown agent profile " + selector + ". Choose " + all.map(profileKey).join(", ") + ". A second profile is a folder beside the first, named for its id (~/.claude-work for claude@work, ~/.codex-work for codex@work), that the agent has used: it holds .claude.json for Claude, config.toml for Codex. Start the agent once with CLAUDE_CONFIG_DIR or CODEX_HOME set to that folder, or run sk setup with the variable set"
        : noAgentMessage(discovered));
      if (match.readOnly) throw Error("Windows agents must be set up from Windows: " + selector);
      return match;
    });
  } else if (manifest.agents) selected = agentTargets(manifest.agents);
  // The profile an environment variable points at (CLAUDE_CONFIG_DIR, CODEX_HOME) is the one this shell uses. Pi is set up only when the manifest names it.
  else selected = all.filter((profile) => profile.installed && !profile.readOnly && profile.agent !== "pi" && (profile.ticked || resolve(profile.dir) === resolve(agentHomes()[profile.agent] ?? ".")));
  if (!selected.length) throw Error(noAgentMessage(discovered));
  return agentTargets(selected);
}
function assertWritableProfiles(targets: AgentTarget[], extra: (string | undefined)[] = []) {
  const paths = [...extra];
  for (const target of targets) {
    paths.push(target.dir, configFiles(target)[target.agent], ...["skills", "commands", "settings.json", "hooks.json", "config.toml", "AGENTS.md", "plugins/sk-telemetry.js"].map(path => join(target.dir, path)));
  }
  const path = paths.find(path => path && isWindowsProfilePath(path));
  if (path) throw Error("Windows agents must be set up from Windows: " + path);
}
function storedTargets(r: StoredReceipt) {
  if (r.targets) return agentTargets(r.targets);
  return agentTargets(r.names).map((target) => {
    const hook = r.hooks?.find((item): item is AgentTarget => typeof item === "object" && item.agent === target.agent);
    return hook ?? target;
  });
}
function normalizeReceipt(r: StoredReceipt): SetupReceipt {
  const targets = (r.targets = storedTargets(r));
  r.names = [...new Set(targets.map((target) => target.agent))];
  r.hooks = (r.hooks ?? []).map((hook) => typeof hook === "string" ? targets.find((target) => target.agent === hook) : hook).filter((hook): hook is AgentTarget => Boolean(hook));
  r.codexes ??= r.codex ? [{ ...r.codex, profile: profileKey(targets.find((target) => target.agent === "codex") as AgentTarget) }] : [];
  for (const config of r.codexes) config.profiles ??= [config.profile];
  r.links = (r.links ?? []).map((link) => typeof link === "string" ? {
    path: link,
    owners: targets.filter((target) => link === join(target.dir, "skills", "sk")).map(profileKey),
  } : link);
  for (const file of r.files) file.owners ??= targets.filter((target) => {
    const config = configFiles(target)[target.agent];
    return (config && physical(config) === file.file) || file.file === physical(join(target.dir, "AGENTS.md"));
  }).map(profileKey);
  return r as SetupReceipt;
}
function addPlan(r: SetupReceipt, targets: AgentTarget[], manifest: SetupManifest, desired: Record<string, unknown>) {
  const newTargets = targets.filter((target) => !r.targets.some((old) => old.agent === target.agent && old.dir === target.dir));
  const files = prepareFiles(newTargets, manifest, desired);
  for (const file of files) {
    const saved = r.files.find((old) => old.file === file.file);
    if (!saved) r.files.push(file);
    else {
      saved.owners = [...new Set([...saved.owners, ...file.owners])];
      for (const patch of file.patches ?? []) {
        const previous = saved.patches?.find((old) => same(old.path, patch.path));
        if (previous) previous.value = patch.value;
        else (saved.patches ??= []).push(patch);
      }
      for (const patch of file.patches ?? []) saved.after = edit(saved.after, patch.path, patch.value);
      if (!file.patches && file.block && !saved.after?.includes(file.block)) saved.after = (saved.after ?? "") + file.block;
    }
  }
  for (const target of newTargets) {
    const path = join(target.dir, "skills", "sk");
    const previous = r.links.find((link) => join(physical(dirname(link.path)), "sk") === join(physical(dirname(path)), "sk"));
    if (previous) previous.owners = [...new Set([...previous.owners, profileKey(target)])];
  }
  r.links.push(...ownedLinks(newTargets).filter((link) => !r.links.some((old) => join(physical(dirname(old.path)), "sk") === join(physical(dirname(link.path)), "sk"))));
  r.hooks.push(...newTargets.filter((target) => hasHooks(target.agent) && !hookInstalled(target.agent, target.dir)));
  for (const target of newTargets.filter((target) => target.agent === "codex")) {
    const file = physical(join(target.dir, "config.toml"));
    const config = r.codexes.find(config => config.file === file);
    if (config) config.profiles = [...new Set([...(config.profiles ?? [config.profile]), profileKey(target)])];
    else r.codexes.push({ file, profile: profileKey(target), profiles: [profileKey(target)], before: read(file), hadBackup: existsSync(file + ".bak-sk-menu") });
  }
  // Folders setup or its first sync may create, recorded only when missing now: uninstall removes them once empty.
  const fresh = (dir: string) => !existsSync(dir) && !(r.created ??= []).includes(dir);
  for (const target of newTargets)
    for (const dir of [target.dir, ...["skills", "commands", "plugins", "plugins/cache", "skills/sk-library"].map((d) => join(target.dir, d))]) if (fresh(dir)) r.created?.push(dir);
  for (const dir of [dirname(manifestPath()), stateDir()]) if (fresh(dir)) r.created?.push(dir);
  r.targets.push(...newTargets);
  r.names = [...new Set(r.targets.map((target) => target.agent))];
}
function underProfile(path: string, target: AgentTarget) {
  const rel = relative(target.dir, resolve(path));
  return !rel.startsWith("..") && !isAbsolute(rel);
}
function removeTrackedLinks(r: SetupReceipt, removed: AgentTarget[], remaining: AgentTarget[]) {
  const chosen = (r.addedLinks ?? []).filter((link) => removed.some((target) => underProfile(link.path, target)) && !remaining.some((target) => underProfile(link.path, target)));
  if (!remaining.length) chosen.push(...(r.addedLinks ?? []).filter((link) => !chosen.includes(link)));
  const syncState = USER_SYNC_STATE;
  // The last profile out also takes the links later syncs made (a skill sk add installed), not only setup's own.
  if (!remaining.length && hasUserLinks())
    chosen.push(...readLinks(syncState).links.filter((link) => !(r.previousLinks ?? []).some((old) => same(old, link)) && !chosen.some((owned) => same(owned, link))));
  for (const link of chosen) if (entry(link.path)?.isSymbolicLink() && readlinkSync(link.path) === link.target) rmSync(link.path);
  if (hasUserLinks() && chosen.length) {
    const state: SyncState = readLinks(syncState);
    state.links = state.links.filter((link) => !chosen.some((owned) => same(link, owned)));
    writeLinks(syncState, !state.links.length && !r.hadSyncState && !remaining.length ? null : state);
  }
  r.addedLinks = (r.addedLinks ?? []).filter((link) => !chosen.includes(link));
}
async function uninstall(r: SetupReceipt | null, o: SetupOptions) {
  if (!r) { console.log("No sk setup receipt for this profile."); return 0; }
  const requested = o.profile?.split(",");
  const removed = requested ? r.targets.filter((target) => requested.includes(target.id) || requested.includes(profileKey(target))) : r.targets;
  if (requested && !removed.length) {
    if (requested.every((name) => (r.removedProfiles ?? []).includes(name))) {
      console.log("Profiles already restored: " + o.profile);
      return 0;
    }
    throw Error("No configured profile matches " + o.profile);
  }
  const keys = new Set(removed.map(profileKey)), remaining = r.targets.filter((target) => !keys.has(profileKey(target)));
  const keptMenus = sharedMenuTargets(remaining);
  const removedMenus = sharedMenuTargets(removed).filter(t => !keptMenus.some(k => k.agent === t.agent && k.dir === t.dir));
  const files = r.files.filter((file) => file.owners.length ? file.owners.some((owner) => keys.has(owner)) && !file.owners.some((owner) => !keys.has(owner)) : !remaining.length);
  if (files.length) console.log((o["dry-run"] ? "Would restore " : "Restore ") + files.map((file) => file.file).join(", "));
  const hookId = (target: AgentTarget) => (hasHooks(target.agent) ? hookReceipt(target.agent, target.dir) : undefined);
  const hooks = r.hooks.filter((target) => keys.has(profileKey(target)) && !remaining.some(other => hookId(other) === hookId(target)));
  if (o["dry-run"]) {
    // The rest of what the real run does, in the order it does it.
    for (const target of hooks) console.log(`Would take sk's hooks out of ${target.agent} at ${target.dir}`);
    const links = r.links.filter((link) => link.owners.some((owner) => keys.has(owner)) && !link.owners.some((owner) => !keys.has(owner)));
    if (links.length) console.log(`Would remove ${links.length} sk link(s): ${links.map((link) => link.path).join(", ")}`);
    for (const line of menus({ ...r.originalManifest, menu: false }, catalog(), { dry: true, unattended: false, sourceRoot: library, targets: removedMenus })) console.log(line);
    return 0;
  }
  if (!remaining.length && existsSync(join(stateDir(), "service.json"))) await (await import("./service.ts")).service(["remove"]);
  if (installHooks(true, hooks) !== 0) throw Error("Could not restore hooks");
  const removedCodex = r.codexes.filter(config => config.profiles.every(owner => keys.has(owner)));
  const exactCodex = new Set(removedCodex.filter((config) => Object.hasOwn(config, "installed") && read(config.file) === config.installed).map((config) => config.file));
  removeTrackedLinks(r, removed, remaining);
  applyWorkflowMenus(planWorkflowMenus(manifestPath(), removedMenus, true), false);
  // What the menus could not undo themselves (claude missing, say) is said, with the command to run.
  for (const line of menus({ ...r.originalManifest, menu: false }, catalog(), { dry: false, unattended: false, sourceRoot: library, targets: removedMenus })) console.log(line);
  changeSetupFiles([...files].reverse(), undoFile);
  for (const config of removedCodex) {
    const now = read(config.file);
    if (exactCodex.has(config.file) && now !== config.before) put(config.file, config.before);
    else if (config.before === null && now === "") put(config.file, null);
    if (config.before !== null && read(config.file) === config.before + "\n") put(config.file, config.before);
    if (!config.hadBackup && config.before !== null && read(config.file + ".bak-sk-menu") === config.before) rmSync(config.file + ".bak-sk-menu");
  }
  for (const link of r.links.filter((link) => link.owners.some((owner) => keys.has(owner)) && !link.owners.some((owner) => !keys.has(owner))))
    if (entry(link.path)?.isSymbolicLink() && readlinkSync(link.path) === r.skillDir) rmSync(link.path);
  const moves = r.moves.filter((move) => !remaining.length || (move.profiles ?? [move.profile]).every((owner) => keys.has(owner)));
  const retainedMoves = r.moves.filter((move) => !moves.includes(move));
  if (remaining.length) {
    withManifestLock(manifestPath(), () => {
      const after = edit(read(manifestPath()), ["agents"], profileManifest(remaining));
      put(manifestPath(), after);
      const manifestFile = r.files.find((file) => file.file === physical(manifestPath()));
      const patch = manifestFile?.patches?.find((item) => same(item.path, ["agents"]));
      if (patch) patch.value = profileManifest(remaining);
      if (manifestFile) manifestFile.after = edit(manifestFile.after, ["agents"], profileManifest(remaining));
    });
    r.removedProfiles = [...new Set([...(r.removedProfiles ?? []), ...removed.flatMap((target) => [target.id, profileKey(target)])])];
    r.targets = remaining;
    r.names = [...new Set(remaining.map((target) => target.agent))];
    r.files = r.files.filter((file) => !files.includes(file));
    for (const file of r.files) file.owners = file.owners.filter((owner) => !keys.has(owner));
    r.hooks = r.hooks.flatMap((target) => keys.has(profileKey(target)) ? remaining.filter(other => hookId(other) === hookId(target)).slice(0, 1) : [target]);
    r.hooks = r.hooks.filter((target, index, targets) => targets.findIndex(other => hookId(other) === hookId(target)) === index);
    r.codexes = r.codexes.filter((config) => !removedCodex.includes(config));
    for (const config of r.codexes) { config.profiles = config.profiles.filter(owner => !keys.has(owner)); config.profile = config.profiles[0]; }
    r.links = r.links.filter((link) => link.owners.some((owner) => !keys.has(owner)));
    for (const link of r.links) link.owners = link.owners.filter((owner) => !keys.has(owner));
    r.moves = retainedMoves;
    if (sync([]) !== 0) throw Error("Profile removed. Fix the remaining sync problem and rerun sk sync.");
  } else if (r.syncLock && read(r.syncLock.file) === r.syncLock.after) put(r.syncLock.file, r.syncLock.before);
  restoreAdoptions(moves, { retainedMoves });
  if (remaining.length) save(r);
  if (!remaining.length) removeSetupReceipt(receipt());
  // Deepest first, and only an empty folder: anything put there since stays.
  if (!remaining.length) for (const dir of [...(r.created ?? [])].sort((x, y) => y.length - x.length)) try { rmdirSync(dir); } catch {}
  console.log("Restored setup-managed files. Restart open agent sessions.");
  if (!remaining.length) {
    // What is the user's and stays: said, with the way to remove each.
    const manifestFile = r.files.find((file) => file.file === physical(manifestPath()));
    const lock = lockPath(manifestPath());
    if (existsSync(manifestPath()) && manifestFile?.before == null) console.log(`Kept ${manifestPath()}${existsSync(lock) ? " and its lock file" : ""}: it changed after setup (skills you added or removed). Delete ${existsSync(lock) ? "both" : "it"} to forget them.`);
    else if (existsSync(lock) && r.syncLock?.before == null) console.log(`Kept ${lock}. Delete it to forget the revisions sync recorded.`);
    const dir = r.choice?.dir ? tilde(r.choice.dir) : library;
    if (existsSync(dir)) console.log(`Kept your library at ${dir}.`);
    if (r.choice?.repo) {
      const checkout = checkoutPath({ repo: r.choice.repo, ...(r.choice.ref && { ref: r.choice.ref }) });
      if (existsSync(checkout)) console.log(`Kept sk's checkout of ${r.choice.repo} at ${checkout}. Delete it to free the space.`);
    }
    console.log(`Kept usage records and sync's own state in ${stateDir()}. To remove the sk command too: npm uninstall -g @ivorpad/sk`);
  }
  return 0;
}
async function setupWork(command: string, args: string[], onInstalled?: () => unknown) {
  let o = options(command, args);
  const dry = !!o["dry-run"];
  if (o.profile && command !== "uninstall") throw Error("--profile is used with sk uninstall");
  if (command !== "setup" && Object.keys(o).some((key) => key !== "dry-run" && key !== "resolve" && !(command === "uninstall" && key === "profile")))
    throw Error("usage: sk " + command + " [--dry-run]" + (command === "uninstall" ? " [--profile name]" : ""));
  const stored = loadSetupReceipt(receipt());
  if (stored && stored.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
  let r: SetupReceipt | null = stored ? normalizeReceipt(stored) : null;
  if (r) assertWritableProfiles(r.targets, [r.manifest, ...r.files.map(file => file.file), ...r.links.map(link => link.path), ...r.moves.flatMap(move => [move.src, move.dest, move.backup])]);
  const manifest = object(read(manifestPath()), manifestPath());
  if (command === "update" && !r) throw Error("Run sk setup first");
  const fresh = command === "setup" && !r;
  if (fresh && !libraryChoice(o) && !existsSync(manifestPath()) && !dry && !o.yes &&
      (!process.stdin.isTTY || !process.stdout.isTTY)) {
    console.log("Library choices\n" + subcommandRows("setup"));
    const agents = discoverAgents({ versions: false });
    if (!agents.some(agent => agent.bin)) console.log(noAgentMessage(agents));
    return 2;
  }
  let targets: AgentTarget[];
  let report: SourceReport = {};
  if (command !== "uninstall") {
    const agents = discoverAgents({ versions: false });
    if (fresh && process.stdin.isTTY && process.stdout.isTTY && !dry && !o.yes) {
      const chosen = await chooseSetup({ agents, options: o, existing: existsSync(manifestPath()) ? manifest : undefined, windowsProfiles: windowsProfilesInWsl() });
      if (!chosen) return 0;
      o = chosen;
    }
    if (fresh && !libraryChoice(o) && o.yes) o.empty = true;
    if (o.dir) o.dir = tilde(o.dir);
    if (o.repo) requireRepositoryGit();
    if (o.dir && !statSync(resolve(o.dir)).isDirectory()) throw Error("Source is not a directory");
    const savedSource = manifest.source || manifest.sources?.length ? manifestSources(manifest, library)[0] : null;
    if (r && (o.dir || o.repo) && !savedSource) throw Error("This manifest uses a different library source. Use sk init to edit it, or sk uninstall and then sk setup with the new one.");
    if ((o.dir || o.repo) && savedSource) {
      const equal = o.dir ? savedSource.dir && physical(tilde(savedSource.dir)) === physical(o.dir)
        : savedSource.repo === o.repo && (savedSource.ref ?? null) === (o.ref ?? null);
      if (!equal) throw Error("This manifest uses a different library source. Use sk init to edit it, or sk uninstall and then sk setup with the new one.");
    }
    // A new repository is read once before anything is written for it.
    if (o.repo && !savedSource && !dry) requireReachable(o.repo, o.ref);
    const effectiveChoice: LibraryChoice | undefined = savedSource ? savedSource.dir ? { dir: tilde(savedSource.dir) } : { repo: savedSource.repo, ...(savedSource.ref && { ref: savedSource.ref }) } : r?.choice;
    targets = r && !o.agent ? r.targets : selectedTargets(o, manifest, agents);
    assertWritableProfiles(targets, [manifestPath(), stateDir(), library]);
    if (fresh || o.agent || !r) {
      const allTargets = [...(r?.targets ?? []), ...targets.filter((target) => !(r?.targets ?? []).some((old) => old.agent === target.agent && old.dir === target.dir))];
      const desired = { ...manifest, version: manifest.version ?? 1, skills: manifest.skills ?? {},
        // Folders, not names, whenever a name alone would mean another folder in a shell with other variables set.
        agents: o.agent || allTargets.some((target) => target.id !== "default" || resolve(target.dir) !== resolve(agentHomes()[target.agent])) || !Array.isArray(manifest.agents ?? []) ? profileManifest(allTargets) : manifest.agents ?? [...new Set(allTargets.map((target) => target.agent))], menu: true, ...setupTelemetry(o) };
      if (o.dir || o.repo) {
        if (!savedSource) desired.sources = [{ name: "team", ...(o.dir ? { dir: resolve(o.dir) } : { repo: o.repo, ...(o.ref && { ref: o.ref }) }) }];
      }
      r ??= { installedAt: new Date().toISOString(), manifest: manifestPath(), names: [], targets: [], originalManifest: manifest,
        hadSyncState: hasUserLinks(), previousLinks: readLinks(USER_SYNC_STATE).links,
        syncLock: { file: lockPath(manifestPath()), before: read(lockPath(manifestPath())) }, files: [], skillDir, links: [], moves: [], hooks: [], codexes: [] };
      addPlan(r, targets, manifest, desired);
      r.choice ??= effectiveChoice ?? Object.fromEntries((["adopt", "empty", "dir", "repo", "ref"] as const).filter((key) => o[key]).map((key) => [key, o[key]])) as LibraryChoice;
    }
    if (o.adopt) {
      let plan = planAdoptions(targets, library, { resolve: o.resolve });
      if (process.stdin.isTTY && process.stdout.isTTY && plan.conflicts.length && !dry && !o.yes) {
        const choices = await chooseAdoptionConflicts(plan, { resolve: o.resolve });
        if (!choices) return 0;
        o.resolve = choices;
        plan = planAdoptions(targets, library, { resolve: choices });
      }
      for (const line of adoptionResolutionCommands(plan, targets, o)) console.log(line);
      for (const move of plan.moves) if (!r.moves.some((old) => old.src === move.src && old.digest === move.digest)) r.moves.push(move);
    }
    report = (await import("./mcp-inventory.ts")).discoveryReport({ project: false, versions: false });
    console.log("Set up " + r.targets.map(profileKey).join(", ") + ". Library: " + (o.dir ?? o.repo ?? effectiveChoice?.dir ?? effectiveChoice?.repo ?? library));
    for (const file of r.files) console.log("  configure " + file.file);
    for (const move of r.moves) console.log("  adopt " + move.src + " into " + move.dest + " (backup " + move.backup + ")");
    if (dry) return 0;
  }
  if (!r || (command === "uninstall" && dry)) return await uninstall(r, o);
  const lock = join(stateDir(), "setup.lock");
  mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
  try { writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const pid = Number(read(lock));
    try { if (!pid) throw Error(); process.kill(pid, 0); }
    catch (problem) {
      if ((problem as NodeJS.ErrnoException).code && (problem as NodeJS.ErrnoException).code !== "ESRCH") throw Error("Another setup holds " + lock);
      rmSync(lock, { force: true });
      writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    }
    if (Number(read(lock)) !== process.pid) throw Error("Another setup holds " + lock);
  }
  try {
    if (command === "uninstall") return await uninstall(r, o);
    save(r);
    if (command === "update" && r.skillDir !== skillDir) {
      // A lib MCP server an older setup registered is left as it is: setup
      // registers none now, and sync names it so the user can remove it.
      for (const link of r.links) if (entry(link.path)?.isSymbolicLink() && readlinkSync(link.path) === r.skillDir) rmSync(link.path);
      r.skillDir = skillDir;
      save(r);
    }
    for (const target of r.targets) mkdirSync(target.dir, { recursive: true });
    for (const move of r.moves) moveSkill(move);
    changeSetupFiles(r.files, (file) => {
      // A file is setup's to write while it holds what it had before setup, or
      // what setup last wrote there: a rerun that adds profiles updates it.
      const now = read(file.file);
      if (now !== file.before && (file.applied === undefined || now !== file.applied)) return;
      if (!(file.patches ?? []).some((patch) => patch.path.at(-1) === "lib")) {
        put(file.file, file.after);
        file.applied = file.after;
        return;
      }
      const text = reapplied(file);
      if (!same(object(text, file.file), object(file.before, file.file))) put(file.file, text);
      file.applied = read(file.file);
    });
    for (const link of r.links) if (!entry(link.path)) {
      mkdirSync(dirname(link.path), { recursive: true });
      symlinkSync(skillDir, link.path, process.platform === "win32" ? "junction" : "dir");
    }
    if (installHooks(false, r.targets) !== 0 || sync([]) !== 0) throw Error("Setup incomplete. Fix the reported problem and rerun sk setup, or run sk uninstall to undo what setup did.");
    const currentLinks: SyncLink[] = readLinks(USER_SYNC_STATE).links;
    r.addedLinks = currentLinks.filter((link) => !r.previousLinks.some((old) => same(old, link)));
    r.syncLock.after = read(r.syncLock.file);
    for (const config of r.codexes) config.installed = read(config.file);
    save(r);
    printSetupCommand({ ...r.choice, ...o, agent: r.targets.map(profileKey).join(",") });
    const nextCommand = summarizeSources(report, { targets: r.targets, hint: false });
    if (r.names.includes("cursor")) console.log("Trust your workspace in Cursor.");
    if (command === "setup") await onInstalled?.();
    console.log("Restart open agent sessions.");
    console.log(nextCommand ?? "Try sk find pdf to search for your first skill.");
    return 0;
  } finally { rmSync(lock, { force: true }); }
}

export async function setup(command: string, args: string[], onInstalled?: () => unknown) {
  try { return await setupWork(command, args, onInstalled); }
  catch (error) {
    if (error instanceof SetupCancelled) return 0;
    throw error;
  }
}
