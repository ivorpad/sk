import type { CatalogSkill } from "./sources.ts";
import { shellArg, taskPicker } from "./task-picker.ts";

export type NameMatch = { name: string; bundle?: boolean; skill: CatalogSkill; personal: boolean };

export function matches(available: CatalogSkill[], input: string, from?: string, path?: string, bundles = true): NameMatch[] {
  const found = new Map<string, NameMatch>();
  for (const skill of available) {
    if (from && from !== skill.source) continue;
    const named = [skill.id, skill.leaf, skill.path].includes(input)
      || (skill.personal && [skill.name, skill.title].includes(input))
      || (from && input === skill.name);
    if (named && (!path || path === skill.path))
      found.set(skill.id, { name: skill.id, skill, personal: skill.personal });
    if (!path && bundles && skill.bundleId && [skill.bundleId, skill.bundle, skill.personal && skill.bundleId.split(":")[0]].includes(input))
      found.set(skill.bundleId, { name: skill.bundleId, bundle: true, skill, personal: skill.personal });
  }
  const all = [...found.values()];
  const own = all.filter(s => s.personal);
  const hits = own.length ? own : all;
  const exact = hits.filter(s => s.name === input);
  return exact.length ? exact : hits;
}

// What Claude Code inserts when the user picks a skill from the @ menu (mcp --resources):
// @lib:vault from a server added as `lib`, @plugin:sk:lib:vault from a plugin one.
export const alias = (target: string | undefined) => target?.replace(/^@(plugin:[^:]+:)?[^:\s]+:(?!\/\/)/, "");

// Agents pass a name as the user typed it or as a menu showed it. The names it may stand for, the
// most literal first: itself; without its /, $ or @; pack/name as pack:name; and without what the
// menu put in front: /sk:security:vault in Claude Code, $skills:tdd and $sk-<group>:<name> in Codex,
// @<server>:<name> from Claude Code's @ menu. Literal keeps the one spelling: owner/repo with
// --skill names a repository, never the library's owner:repo.
export function spellings(input: string, literal = false) {
  if (literal) return [input];
  const sigil = /^[/$@](?=[\w.:-]+$)/.exec(input)?.[0];
  const bare = sigil ? input.slice(1) : input;
  const shown = sigil === "/" ? bare.replace(/^sk:/, "")
    : sigil === "$" ? bare.replace(/^(sk-)?skills:|^sk-/, "")
    : sigil === "@" ? alias(input)! : bare;
  return [...new Set([input, bare, input.replace(/^([\w.-]+)\/([\w.-]+)$/, "$1:$2"), shown])];
}

export function typedMatches(available: CatalogSkill[], input: string, literal: boolean): [string, NameMatch[]] {
  for (const spelling of spellings(input, literal)) {
    const found = matches(available, spelling, undefined, undefined, false);
    if (found.length) return [spelling, found];
  }
  return [input, []];
}

export function ambiguity(verb: string, input: string, hits: NameMatch[]) {
  return [`Several skills or bundles match ${input}. Choose one:`, ...hits.map(h => "  sk " + verb + " " + shellArg(h.name))].join("\n");
}

export async function chooseName(verb: string, input: string, hits: NameMatch[]) {
  if (hits.length <= 1) return hits[0];
  const ui = taskPicker(false, "sk " + verb);
  try {
    const unattended = ["CI", "AI_AGENT", "CODEX_THREAD_ID", "CLAUDECODE", "CURSOR_AGENT", "OPENCODE", "GROK_HOOK_EVENT"].some(key => process.env[key]);
    if (!ui.tty || unattended) throw Error(ambiguity(verb, input, hits));
    const picked = await ui.choose("Choose a skill or bundle", hits.map(h => ({ value: h.name })));
    return hits.find(h => h.name === picked);
  } finally { ui.close(); }
}
