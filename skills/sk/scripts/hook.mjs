// sk hook claude|codex: one line in usage.jsonl per skill load an agent's hook
// reports. It reads the hook's JSON from stdin and keeps the skill, its version
// and whether the user typed it or the agent chose it. The prompt, its
// arguments and the working folder are read to find the skill and never stored.
//
// Claude Code: PostToolUse on the Skill tool (the agent chose it, or sk linked
// it because the user asked) and UserPromptExpansion (the user typed /name, or
// picked a library skill from the lib menu).
// Codex: UserPromptSubmit, for each $name in the prompt that is a skill. Codex
// has no event for a skill the model picks itself.
//
// Codex only: a $name that is a library skill Codex does not hold is injected.
// Codex resolves $name against its own skill folders and nothing else, and it
// gives the model whatever a UserPromptSubmit hook prints as context for that
// turn. So the hook prints the skill. Nothing of the library is installed, and
// nothing is in context until the skill is called.
//
// With "menu" in the manifest, sync gives Codex the library as a plugin named
// lib, and the $ picker inserts $lib:<name>. Codex loads that one itself, so
// the hook only writes it down.
//
// Otherwise a hook must never hold up or change the session: no output, exit
// code 0, and a failure leaves one line in hook-errors.log.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { skillsIn } from "./library.mjs";
import { codexEntry } from "./menu.mjs";
import { agentHomes, stateDir as stateFolder } from "./paths.mjs";
import { libraries } from "./sources.mjs";
import { stamp } from "./stamp.mjs";

const stateDir = stateFolder();

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

// A skill folder as a record's identity: where it sits and which version it is.
function identify(dir) {
  const at = real(dir);
  for (const root of libraries().map(real).filter(Boolean)) {
    if (at && (at + sep).startsWith(root + sep)) {
      return { skill: basename(at), path: relative(root, at).split(sep).join("/"), source: "library", ...stamp(at) };
    }
    // A library skill that links to another checkout resolves outside the library.
    const known = skillsIn(root).find((s) => real(s.dir) === at);
    if (known) return { skill: known.name, path: known.path, source: "library", ...stamp(at) };
  }
  return { skill: basename(at), path: null, source: "user", ...stamp(at) };
}

// A library skill by its folder name, else by the name in its frontmatter,
// which is what an agent lists when the two differ.
function inLibrary(name) {
  for (const root of libraries()) {
    const all = skillsIn(root);
    let hits = all.filter((s) => s.name === name);
    if (hits.length === 0) hits = all.filter((s) => s.title === name);
    if (hits.length === 1) return hits[0].dir;
  }
  return undefined;
}

// What an agent can call a skill or an id. Anything else in a hook event is
// not a name, and is not written down.
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const named = (value) => (typeof value === "string" && NAME.test(value) ? value : undefined);

// A skill sk cannot find on disk: a plugin's (plugin:skill) or one built into the agent.
function unresolved(name, trigger, via) {
  return { skill: name, path: null, source: name.includes(":") ? "plugin" : "unknown", version: null, dirty: null, digest: null, trigger, via };
}

// Claude Code: the folder behind a skill name, or undefined for a slash
// command that is not a skill. A copy made by `sk link` names its origin.
function claudeFolder(name, cwd) {
  const config = agentHomes().claude;
  // The user's folder, then the project's, from the working folder up.
  const roots = [config];
  for (let at = typeof cwd === "string" ? cwd : ""; at && dirname(at) !== at; at = dirname(at)) roots.push(join(at, ".claude"));
  for (const dir of roots.map((r) => join(r, "skills", name))) {
    const mark = join(dir, ".sk-link");
    if (existsSync(mark)) return { dir: JSON.parse(readFileSync(mark, "utf8")).source, linked: true };
    if (existsSync(join(dir, "SKILL.md"))) return { dir };
  }
  return undefined;
}

function claude(event) {
  if (event.hook_event_name === "PostToolUse" && event.tool_name === "Skill") {
    if (event.tool_response?.success !== true) return [];
    const name = named(event.tool_input?.skill);
    if (!name) return [];
    const found = claudeFolder(name, event.cwd);
    if (found) return [{ ...identify(found.dir), trigger: found.linked ? "user" : "agent", via: found.linked ? "sk" : "skill-tool" }];
    return [unresolved(name, "agent", "skill-tool")];
  }
  if (event.hook_event_name === "UserPromptExpansion") {
    const name = named(event.command_name);
    if (!name) return [];
    if (event.expansion_type === "mcp_prompt") {
      // The lib server's menu: mcp__lib__vault, or mcp__plugin_sk_lib__vault from the plugin.
      const picked = /^mcp__(?:plugin_[^_]+_)?lib__(.+)$/.exec(name)?.[1];
      const dir = picked && inLibrary(picked);
      return dir ? [{ ...identify(dir), trigger: "user", via: "lib" }] : [];
    }
    if (event.command_source === "plugin") return [unresolved(name, "user", "slash")];
    const found = claudeFolder(name, event.cwd);
    return found ? [{ ...identify(found.dir), trigger: "user", via: "slash" }] : [];
  }
  return [];
}

// Is this skill folder one Codex loads by itself: an entry of one of its skill
// folders that is the skill, or leads to a folder that holds it?
function codexHolds(dir, roots) {
  const at = real(dir);
  return roots.some((root) => {
    let names = [];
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
function injected(name, dir) {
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

function codex(event, inject) {
  if (event.hook_event_name !== "UserPromptSubmit") return [];
  const homes = agentHomes();
  // $name at the start, after a space, or after an opening quote or bracket.
  // Pasted shell text with a $variable that is also a skill's name counts too:
  // the prompt is all Codex shows a hook, so it cannot be told apart from a pick.
  const prompt = typeof event.prompt === "string" ? event.prompt : "";
  // A bundle skill carries its prefix ($pstack:poteto-mode), and a pick from
  // the lib plugin carries that one's too ($lib:vault, $lib:pstack:poteto-mode).
  const names = new Set([...prompt.matchAll(/(?:^|[\s"'(\[])\$([a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*){0,2})/g)].map((m) => m[1]));
  const roots = [join(homes.codex, "skills"), join(homes.shared, "skills")];
  const records = [];
  for (const name of names) {
    const own = roots.map((r) => join(r, name)).find((d) => existsSync(join(d, "SKILL.md")));
    let dir = own ?? inLibrary(name);
    // $lib:<name>, when sync wrote that entry of the plugin: Codex holds it.
    const picked = !dir && name.startsWith("lib:") && existsSync(codexEntry(homes.codex, name.slice(4))) ? inLibrary(name.slice(4)) : undefined;
    if (picked) {
      records.push({ ...identify(picked), trigger: "user", via: "lib" });
      continue;
    }
    if (!dir) continue;
    const held = Boolean(own) || codexHolds(dir, roots);
    records.push({ ...identify(dir), trigger: "user", via: held ? "dollar" : "sk-inject" });
    if (!held) inject.push(injected(name, dir));
  }
  return records;
}

export function hook(agent) {
  let name = "unread";
  try {
    const event = JSON.parse(readFileSync(0, "utf8"));
    name = String(event.hook_event_name);
    const inject = [];
    const records = agent === "claude" ? claude(event) : agent === "codex" ? codex(event, inject) : [];
    // First, so a problem writing the log below cannot keep the skill from the model.
    if (inject.length > 0) process.stdout.write(`${inject.join("\n\n")}\n`);
    if (records.length === 0) return 0;
    mkdirSync(stateDir, { recursive: true });
    const file = join(stateDir, "usage.jsonl");
    const session = named(event.session_id) ?? null;
    const prompt = named(event.prompt_id) ?? named(event.turn_id) ?? null;
    // One line per skill and prompt: picking a skill from the lib menu and sk
    // then linking it are the same load. Two hooks for one prompt that run at
    // the same instant can still both write.
    const seen = existsSync(file) ? readFileSync(file, "utf8").split("\n").slice(-200) : [];
    const ts = new Date().toISOString();
    for (const r of records) {
      const key = `"skill":${JSON.stringify(r.skill)},"path":${JSON.stringify(r.path)}`;
      const tail = `"session":${JSON.stringify(session)},"prompt":${JSON.stringify(prompt)}}`;
      if (prompt && seen.some((l) => l.includes(key) && l.endsWith(tail))) continue;
      const line = JSON.stringify({
        ts,
        agent,
        skill: r.skill,
        path: r.path,
        source: r.source,
        version: r.version,
        dirty: r.dirty,
        digest: r.digest,
        trigger: r.trigger,
        via: r.via,
        session,
        prompt,
      });
      appendFileSync(file, `${line}\n`);
      seen.push(line);
    }
  } catch (e) {
    try {
      mkdirSync(stateDir, { recursive: true });
      appendFileSync(join(stateDir, "hook-errors.log"), `${new Date().toISOString()} ${agent} ${name} ${e?.code ?? e?.name ?? "error"}\n`);
    } catch {}
  }
  return 0;
}
