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
// A hook must never hold up or change the session: no output, exit code 0, and
// a failure leaves one line in hook-errors.log.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import { library, localSkills } from "./library.mjs";
import { stamp } from "./sync.mjs";

const stateDir = process.env.SK_STATE || join(homedir(), ".local", "state", "sk");

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

// A skill folder as a record's identity: where it sits and which version it is.
function identify(dir) {
  const root = real(library);
  const at = real(dir);
  const inside = root && at && (at + sep).startsWith(root + sep);
  // A library skill that links to another checkout resolves outside the library.
  const known = inside ? undefined : localSkills().find((s) => real(s.dir) === at);
  const path = inside ? relative(root, at).split(sep).join("/") : (known?.path ?? null);
  return { skill: basename(known?.dir ?? at), path, source: path ? "library" : "user", ...stamp(at) };
}

function inLibrary(name) {
  const hits = localSkills().filter((s) => s.name === name);
  return hits.length === 1 ? hits[0].dir : undefined;
}

// Claude Code: the folder behind a skill name, or undefined for a slash
// command that is not a skill. A copy made by `sk link` names its origin.
function claudeFolder(name, cwd) {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  for (const dir of [join(config, "skills", name), join(cwd ?? "", ".claude", "skills", name)]) {
    const mark = join(dir, ".sk-link");
    if (existsSync(mark)) return { dir: JSON.parse(readFileSync(mark, "utf8")).source, linked: true };
    if (existsSync(join(dir, "SKILL.md"))) return { dir };
  }
  return undefined;
}

function claude(event) {
  if (event.hook_event_name === "PostToolUse" && event.tool_name === "Skill") {
    if (event.tool_response?.success !== true) return [];
    const name = String(event.tool_input?.skill ?? "");
    const found = claudeFolder(name, event.cwd);
    if (found) return [{ ...identify(found.dir), trigger: found.linked ? "user" : "agent", via: found.linked ? "sk" : "skill-tool" }];
    return [{ skill: name, path: null, source: "plugin", version: null, dirty: null, digest: null, trigger: "agent", via: "skill-tool" }];
  }
  if (event.hook_event_name === "UserPromptExpansion") {
    const name = String(event.command_name ?? "");
    if (event.expansion_type === "mcp_prompt") {
      // The lib server's menu: mcp__lib__vault, or mcp__plugin_sk_lib__vault from the plugin.
      const picked = /^mcp__(?:plugin_[^_]+_)?lib__(.+)$/.exec(name)?.[1];
      const dir = picked && inLibrary(picked);
      return dir ? [{ ...identify(dir), trigger: "user", via: "lib" }] : [];
    }
    if (event.command_source === "plugin") {
      return [{ skill: name, path: null, source: "plugin", version: null, dirty: null, digest: null, trigger: "user", via: "slash" }];
    }
    const found = claudeFolder(name, event.cwd);
    return found ? [{ ...identify(found.dir), trigger: "user", via: "slash" }] : [];
  }
  return [];
}

function codex(event) {
  if (event.hook_event_name !== "UserPromptSubmit") return [];
  const home = process.env.CODEX_HOME || join(homedir(), ".codex");
  const names = new Set([...String(event.prompt ?? "").matchAll(/(?:^|\s)\$([a-z0-9][a-z0-9-]*)/g)].map((m) => m[1]));
  const records = [];
  for (const name of names) {
    const dir =
      [join(home, "skills", name), join(homedir(), ".agents", "skills", name)].find((d) => existsSync(join(d, "SKILL.md"))) ??
      inLibrary(name);
    if (dir) records.push({ ...identify(dir), trigger: "user", via: "dollar" });
  }
  return records;
}

export function hook(agent) {
  let name = "unread";
  try {
    const event = JSON.parse(readFileSync(0, "utf8"));
    name = String(event.hook_event_name);
    const records = agent === "claude" ? claude(event) : agent === "codex" ? codex(event) : [];
    if (records.length === 0) return 0;
    mkdirSync(stateDir, { recursive: true });
    const file = join(stateDir, "usage.jsonl");
    const session = event.session_id ?? null;
    const prompt = event.prompt_id ?? event.turn_id ?? null;
    // One line per skill and prompt: picking a skill from the lib menu and sk
    // then linking it are the same load.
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
