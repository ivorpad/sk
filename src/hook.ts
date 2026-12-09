import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, readSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, sep, resolve } from "node:path";

// All of stdin. An agent may hand the hook a non-blocking pipe, where a read
// before the event has arrived fails with EAGAIN; wait a moment and read again
// until the end, for at most 5 s, instead of losing the event.
export function readStdin() {
  const chunks: Buffer[] = [], chunk = Buffer.alloc(65536), until = Date.now() + 5000;
  for (;;) {
    let n: number;
    try { n = readSync(0, chunk, 0, chunk.length, null); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EAGAIN" || Date.now() > until) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
      continue;
    }
    if (n === 0) return Buffer.concat(chunks).toString("utf8");
    chunks.push(Buffer.from(chunk.subarray(0, n)));
  }
}
import { nativeName } from "./menu-files.ts";
import { matches } from "./skill-names.ts";
import { claudeCommandId, codexEntry, codexLabel, codexPluginOn, folder, menuLabel } from "./menu.ts";
import { agentHomes, dataDir, stateDir as stateFolder } from "./paths.ts";
import { record } from "./telemetry.ts";
import type { HookEvent, SkillRecord } from "./telemetry.ts";
import { inputs } from "./classify.ts";
import { catalog, sourceOf, type CatalogSkill } from "./sources.ts";
import { stamp } from "./stamp.ts";
import { dispatch } from "./dispatch.ts";
import { clearForGrok, handOverToGrok, keepForGrok } from "./grok-dispatch.ts";

function real(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

function adaptedSkill(at: string, skills: CatalogSkill[]) {
  const agent = basename(dirname(at));
  const parent = dirname(dirname(at));
  const scoped = dirname(parent);
  const mark = join(at, ".sk-adapted.json");
  if (!existsSync(mark)) return;
  const managed = parent === real(join(dataDir(), "adapted")) ||
    basename(parent) === "adapted" && dirname(scoped) === real(join(stateFolder(), "scopes"));
  if (!managed) return;
  const saved = JSON.parse(readFileSync(mark, "utf8"));
  if (saved.agent === agent) return skills.find(s => s.id === saved.skill && basename(at) === nativeName(agent, s));
}

// A skill folder as a record's identity: where it sits and which version it is.
function identify(dir: string) {
  const at = real(dir);
  const skills = catalog(undefined, { includeSelf: true });
  const known = skills.find(s => real(s.dir) === at) ?? (at && adaptedSkill(at, skills));
  if (known) return { dir: at, skill: known.id, path: known.path, source: known.source, ...stamp(known.dir) };
  return { dir: at, skill: basename(at as string), path: null, source: "user", ...stamp(at as string) };
}

// A library skill by its folder name, else by the name in its frontmatter,
// which is what an agent lists when the two differ.
function inLibrary(name: string) {
  const hits = matches(catalog(undefined, {includeSelf: true}), name, undefined, undefined, false);
  return hits.length === 1 ? hits[0].skill.dir : undefined;
}

// What an agent can call a skill or an id. Anything else in a hook event is
// not a name, and is not written down.
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const named = (value: unknown) => (typeof value === "string" && NAME.test(value) ? value : undefined);

// A skill sk cannot find on disk: a plugin's (plugin:skill) or one built into the agent.
const isName = (value: unknown): value is string => named(value) !== undefined;

function unresolved(name: string, trigger: string, via: string) {
  return {
    skill: name,
    path: null,
    source: sourceOf(name) ?? (name.includes(":") ? "plugin" : "unknown"),
    version: null,
    dirty: null,
    digest: null,
    trigger,
    via,
  };
}

// Claude Code: the folder behind a skill name, or undefined for a slash
// command that is not a skill. A copy made by `sk link` names its origin.
function claudeFolder(name: string, cwd: unknown): { dir: string; linked?: boolean; aliases?: string[] } | undefined {
  const config = agentHomes().claude;
  // The user's folder, then the project's, from the working folder up.
  const roots = [config];
  for (let at = typeof cwd === "string" ? cwd : ""; at && dirname(at) !== at; at = dirname(at)) roots.push(join(at, ".claude"));
  for (const dir of roots.map((r) => join(r, "skills", name))) {
    const mark = join(dir, ".sk-link");
    if (existsSync(mark)) return { dir: JSON.parse(readFileSync(mark, "utf8")).source, linked: true, aliases: [dir] };
    if (existsSync(join(dir, "SKILL.md"))) return { dir };
  }
  return undefined;
}

function claude(event: HookEvent): SkillRecord[] {
  if (event.hook_event_name === "PostToolUse" && event.tool_name === "Skill") {
    if (event.tool_response?.success !== true) return [];
    const name = named(typeof event.tool_input === "object" ? event.tool_input?.skill : undefined);
    if (!name) return [];
    const found = claudeFolder(name, event.cwd);
    if (found)
      return [
        {
          ...identify(found.dir),
          aliases: found.aliases,
          trigger: found.linked ? "user" : "agent",
          via: found.linked ? "sk" : "skill-tool",
        },
      ];
    return [unresolved(name, "agent", "skill-tool")];
  }
  if (event.hook_event_name === "UserPromptExpansion") {
    const name = named(event.command_name);
    if (!name) return [];
    if (event.expansion_type === "mcp_prompt") {
      // sk's server: mcp__sk__security:vault, or mcp__lib__vault from earlier
      // versions (mcp__plugin_sk_lib__vault from the plugin).
      const [, server, picked] = /^mcp__(?:plugin_[^_]+_)?(sk|lib)__(.+)$/.exec(name) ?? [];
      const all = picked ? catalog() : [];
      const dir = (all.find((s) => menuLabel(s) === picked) ?? all.find((s) => s.id === picked))?.dir ?? (picked && inLibrary(picked));
      return dir ? [{ ...identify(dir), trigger: "user", via: server === "sk" ? "slash" : "lib" }] : [];
    }
    if (event.command_source === "plugin") return [unresolved(name, "user", "slash")];
    if (event.command_source === "userSettings") {
      const id = claudeCommandId(agentHomes().claude, name);
      const skill = id && catalog().find((s) => s.id === id);
      if (skill) return [{ ...identify(skill.dir), trigger: "user", via: "slash" }];
    }
    const found = claudeFolder(name, event.cwd);
    return found ? [{ ...identify(found.dir), trigger: "user", via: "slash" }] : [];
  }
  return [];
}

// Copilot CLI, through hooks under Claude Code's event names, which give it
// Claude Code's fields. A / pick reaches the prompt hook as a prompt that
// holds the skill ("The user explicitly invoked the "/name" skill." and its
// base directory); the model's own pick is its skill tool.
function copilot(event: HookEvent): SkillRecord[] {
  if (event.hook_event_name === "UserPromptSubmit") {
    const prompt = event.prompt ?? "";
    const name = named(/^The user explicitly invoked the "\/([^"]+)" skill\./.exec(prompt)?.[1]);
    if (!name) return [];
    const byName = picked(name, "slash-label");
    if (byName.length) return byName;
    const base = /^Base directory for this skill: (.+)$/m.exec(prompt)?.[1];
    return base && existsSync(join(base, "SKILL.md")) ? [{ ...identify(base), trigger: "user", via: "slash" }] : [unresolved(name, "user", "slash")];
  }
  if (event.hook_event_name === "PostToolUse" && event.tool_name === "skill") {
    if (event.tool_result?.result_type !== "success") return [];
    const name = named(typeof event.tool_input === "object" ? event.tool_input?.skill : undefined);
    if (!name) return [];
    const installed = join(agentHomes().copilot, "skills", name);
    const found = existsSync(join(installed, "SKILL.md")) ? [identify(installed)] : picked(name, "slash-label");
    return found.length ? found.map((s) => ({ ...s, trigger: "agent", via: "skill-tool" })) : [unresolved(name, "agent", "skill-tool")];
  }
  return [];
}

// Is this skill folder one Codex loads by itself: an entry of one of its skill
// folders that is the skill, or leads to a folder that holds it?
function codexHolds(dir: string, roots: string[]) {
  const at = real(dir);
  return roots.some((root) => {
    let names: string[] = [];
    try {
      names = readdirSync(root);
    } catch {}
    return names.some((n) => {
      const entry = real(join(root, n));
      return entry && at && (at === entry || (at + sep).startsWith(entry + sep));
    });
  });
}

// A skill as the context a hook hands Codex for one turn: what it is and where
// it lives first, then its SKILL.md in full, so the model needs no file read
// (a sandbox may not let it read outside the workspace). Codex keeps about
// 2,500 tokens of a hook's output and saves the whole of a longer one to a
// file it names at the end, which is where the rest of a long skill is read.
function injected(name: string, dir: string) {
  const at = real(dir) ?? dir;
  const file = join(at, "SKILL.md");
  return [
    "<skill>",
    `<name>${name}</name>`,
    `<path>${file}</path>`,
    `The user called the skill "${name}" with $${name}. It is not installed in Codex: sk hands it over for this request only.`,
    `Follow it as your instructions for this request. Its other files are in ${at}; read relative paths from there.`,
    `Its SKILL.md follows in full. If it is cut short below, read the rest from the file named after "Full hook output saved to", or from ${file}, before you act.`,
    "",
    readFileSync(file, "utf8").trimEnd(),
    "</skill>",
  ].join("\n");
}

function codex(event: HookEvent, inject: string[]) {
  if (event.hook_event_name !== "UserPromptSubmit") return [];
  const homes = agentHomes();
  // $name at the start, after a space, or after an opening quote or bracket.
  // Pasted shell text with a $variable that is also a skill's name counts too:
  // the prompt is all Codex shows a hook, so it cannot be told apart from a pick.
  const prompt = typeof event.prompt === "string" ? event.prompt : "";
  // A pick from sync's plugins carries its group ($security:vault,
  // $pstack:poteto-mode); one from the lib plugin of earlier versions carries
  // that one's too ($lib:vault, $lib:pstack:poteto-mode).
  const names = new Set(
    [...prompt.matchAll(/(?:^|[\s"'(\[])\$([a-zA-Z0-9][a-zA-Z0-9_.-]*(?::[a-zA-Z0-9][a-zA-Z0-9_.-]*){0,2})/g)].map((m) => m[1]),
  );
  const roots = [join(homes.codex, "skills"), join(homes.shared, "skills")];
  const records: SkillRecord[] = [];
  for (const name of names) {
    // $<group>:<name>, when sync wrote that entry and its plugin is on: Codex holds it.
    const listed = fromCodexMenu(homes.codex, name);
    if (listed) {
      records.push({ ...identify(listed.skill.dir), trigger: "user", via: listed.legacy ? "lib" : "dollar" });
      continue;
    }
    const own = roots.map((r) => join(r, name)).find((d) => existsSync(join(d, "SKILL.md")));
    // $<group>:<name> of a category skill whose plugin Codex does not list: the menu name finds it.
    const dir = own ?? inLibrary(name) ?? (name.includes(":") ? catalog().find((s) => menuLabel(s) === name || codexLabel(homes.codex, s) === name)?.dir : undefined);
    if (!dir) continue;
    const held = Boolean(own) || codexHolds(dir, roots);
    records.push({ ...identify(dir), trigger: "user", via: held ? "dollar" : "sk-inject" });
    if (!held) inject.push(injected(name, dir));
  }
  return records;
}

// The library skill behind $<plugin>:<name>, when Codex lists it: the entry
// sync wrote there names it, and the plugin's table in config.toml is on. An
// entry whose plugin is off or missing is no pick, so the hook hands the skill
// over instead. $lib:<id> is the single plugin of earlier versions, in
// skills/<first character>/<name>, until a hand-run sync removes it.
function fromCodexMenu(codexHome: string, name: string) {
  const at = name.indexOf(":");
  if (at < 1) return;
  const [plugin, rest] = [name.slice(0, at), name.slice(at + 1)];
  const legacy = plugin === "lib";
  const entry = legacy || process.platform === "win32" ? folder(rest) : rest;
  if (![plugin, entry].every((p) => /^[A-Za-z0-9._:-]+$/.test(p) && p !== "." && p !== "..")) return;
  if (!codexPluginOn(codexHome, plugin)) return;
  const shard = /^[a-z0-9]/i.test(entry) ? entry[0].toLowerCase() : "_";
  const file = join(codexHome, "plugins", "cache", "sk", plugin, "local", "skills", ...(legacy ? [shard, entry] : [entry]), "SKILL.md");
  if (!existsSync(file)) return;
  if (legacy) {
    const hits = matches(catalog(), rest, undefined, undefined, false);
    const skill = hits.length === 1 ? hits[0].skill : undefined;
    return skill && { skill, legacy };
  }
  // The entry's place names it: sync writes each skill at the one path codexEntry gives.
  const skill = catalog().find((s) => real(codexEntry(codexHome, s)) === real(file));
  return skill && { skill, legacy };
}

// A skill by name: a menu entry's name first (security:vault), then, for a
// pick typed in a picker or any name on Windows, the folder name (security-vault), then the
// skill's own id or title. A skill tool's name is never a Cursor folder name.
function picked(name: unknown, via: string): SkillRecord[] {
  if (!isName(name)) return [];
  if (via === "skill-tool" || via === "activation") {
    const installed = join(agentHomes().opencode, "skills", name);
    if (existsSync(join(installed, "SKILL.md"))) return [{ ...identify(installed), trigger: "user", via }];
  }
  const all = catalog();
  const s =
    all.find((s) => menuLabel(s) === name) ??
    (via === "slash" || process.platform === "win32" ? all.find((s) => folder(menuLabel(s)) === name) : undefined) ??
    all.find(s => s.id === name || folder(s.id) === name || (s.personal && [s.name, s.title].includes(name)));
  return s ? [{ ...identify(s.dir), trigger: "user", via: via === "slash-label" ? "slash" : via }] : [];
}

function extraLoads(agent: string, event: HookEvent): SkillRecord[] {
  if (agent === "opencode" && event.hook_event_name === "session.tool.success" && event.tool_name === "skill")
    return picked(event.skill_name ?? (typeof event.tool_input === "object" ? event.tool_input?.id : undefined), "skill-tool").map((s) => ({ ...s, trigger: "agent" }));
  if (agent === "opencode" && event.hook_event_name === "session.skill.activated") return picked(event.skill_name, "activation");
  if (
    (agent === "cursor" && event.hook_event_name === "beforeSubmitPrompt") ||
    (agent === "grok" && event.hook_event_name === "UserPromptSubmit") ||
    (agent === "opencode" && event.hook_event_name === "session.inbox.enqueued")
  ) {
    const match = /^\s*\/(?:lib:)?([\w.:-]+)(?:\s|$)/.exec(event.prompt ?? "");
    // OpenCode expands a command before enqueuing it. Sync's library
    // commands, like the sk mcp --text response, start with the skill's name.
    const handedOver = agent === "opencode" && /^The user called the skill "([\w.:-]+)" from the sk library\./.exec(event.prompt ?? "");
    const names = [...(Array.isArray(event.skill_names) ? event.skill_names : []), match?.[1], handedOver ? handedOver[1] : undefined].filter(Boolean);
    // Cursor's names are folder names (security-vault); OpenCode's are too only on Windows.
    const folders = agent === "cursor" || agent === "grok" || process.platform === "win32";
    const loads = names.flatMap((n) => picked(n, folders ? "slash" : "slash-label"));
    if (agent === "cursor" && Array.isArray(event.attachments))
      for (const a of event.attachments)
        if (typeof a?.file_path === "string" && basename(a.file_path) === "SKILL.md")
          loads.push(...fromFiles(agent, [resolve(event.cwd ?? ".", a.file_path)], "user"));
    return loads;
  }
  if (!["PostToolUse", "postToolUse", "session.tool.success"].includes(event.hook_event_name)) return [];
  const paths = inputs(event.tool_name, event.tool_input, event.cwd ?? event.workspace_roots?.[0] ?? process.cwd()).readPaths ?? [];
  return fromFiles(agent, paths, "agent");
}

function fromFiles(agent: string, paths: string[], trigger: string) {
  const files = paths.filter((p) => basename(p) === "SKILL.md" && existsSync(p)).map(real).filter(Boolean);
  if (!files.length) return [];
  const homes = agentHomes();
  const all = catalog();
  const nativeHome = homes[agent as keyof typeof homes];
  const native = new Set<CatalogSkill>();
  for (const file of files) {
    if (!file) continue;
    const known = all.find(s => real(s.file) === file) ?? adaptedSkill(dirname(file), all);
    if (known) native.add(known);
    else if (nativeHome) {
      // An existing copy in a native folder can also supply the install.
      const copies = all.filter(s => real(join(nativeHome, "skills", nativeName(agent, s), "SKILL.md")) === file);
      if (copies.length === 1) native.add(copies[0]);
    }
  }
  return all.flatMap((s) => {
    const entries: string[] = [];
    if (agent === "codex") entries.push(codexEntry(homes.codex, s));
    if (agent === "cursor" || agent === "grok") entries.push(join(homes.cursor, "skills", "sk-library", folder(menuLabel(s)), "SKILL.md"));
    return native.has(s) || entries.some((p) => files.includes(real(p))) ? [{ ...identify(s.dir), trigger, via: "read" }] : [];
  });
}

export function hook(agent: string, line?: HookEvent | string) {
  let name = "unread";
  if (!["claude", "codex", "cursor", "opencode", "grok", "copilot"].includes(agent)) return 0;
  if (agent === "claude" && process.env.GROK_HOOK_EVENT) return 0;
  try {
    const event: HookEvent = typeof line === "object" && line !== null ? line : JSON.parse(line ?? readStdin());
    if (agent === "grok") {
      if (event.hook_event_name === "UserPromptSubmit" || /^Stop/.test(event.hook_event_name)) clearForGrok(event.session_id);
      if (event.hook_event_name === "Stop" && event.reason !== "end_turn") return 0;
      event.prompt_id ??= event.promptId;
    }
    name = named(event.hook_event_name) ?? "unknown";
    const inject: string[] = [];
    const loads = agent === "claude" ? claude(event) : agent === "codex" ? codex(event, inject) : agent === "copilot" ? copilot(event) : [];
    // A prompt that is exactly a typed command runs it now, once, and the model gets the result.
    const prompting = agent === "cursor" ? event.hook_event_name === "beforeSubmitPrompt"
      : agent !== "opencode" && agent !== "copilot" && event.hook_event_name === "UserPromptSubmit";
    const ran = prompting ? dispatch(event.prompt, agent === "codex" ? "$" : "/", event.cwd ?? event.workspace_roots?.[0] ?? process.cwd()) : undefined;
    // Grok drops a prompt hook's reply, so its result waits for the first tool call (grok-dispatch.ts).
    const handover = agent === "grok" && event.hook_event_name === "PreToolUse" ? handOverToGrok(event.session_id, event.tool_name, event.tool_input) : undefined;
    if (ran !== undefined && agent === "grok") keepForGrok(event.session_id, event.prompt, ran);
    else if (handover !== undefined) process.stdout.write(handover + "\n");
    else if (ran !== undefined) {
      // The skill already ran, so its body is not injected: the model would only run it again.
      process.stdout.write(JSON.stringify(agent === "cursor" ? { continue: true, additional_context: ran }
        : { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: ran } }) + "\n");
    } else if (inject.length) process.stdout.write(inject.join("\n\n") + "\n");
    record(agent, event, [...loads, ...extraLoads(agent, event)]);
  } catch (e) {
    try {
      const stateDir = stateFolder();
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      appendFileSync(
        join(stateDir, "hook-errors.log"),
        new Date().toISOString() + " " + agent + " " + name + " " + (named((e as NodeJS.ErrnoException).code) ?? named((e as NodeJS.ErrnoException).name) ?? "error") + "\n",
        { mode: 0o600 },
      );
    } catch {}
  }
  return 0;
}

// A standalone OpenCode server may exit immediately after its last model
// response. EOF on its private pipe is then our final lifecycle observation.
export async function openCodeStream(lines: AsyncIterable<string>) {
  const active = new Map();
  for await (const line of lines) {
    let e: HookEvent;
    try {
      e = JSON.parse(line);
    } catch {
      hook("opencode", line);
      continue;
    }
    if (!e || !named(e.session_id)) continue;
    if (e.hook_event_name === "session.deleted") active.delete(e.session_id);
    else if (["session.created", "session.inbox.enqueued"].includes(e.hook_event_name) || active.has(e.session_id))
      active.set(e.session_id, { session_id: e.session_id, turn_id: e.turn_id, model: e.model });
    hook("opencode", e);
  }
  for (const session of active.values())
    hook("opencode", { ...session, hook_event_name: "session.deleted", observedVia: "plugin-disconnect" });
}
