// sk lint: check skills against the authoring rules that hold for every
// model and harness. One model-neutral SKILL.md per skill: a short,
// trigger-first description, a body that routes to reference files, calm
// wording, a statement of done, numbered steps with a check, and a table of
// what to do when a step fails. Errors fail the run; warnings do with --strict.
//
//   sk lint                     the manifest's skills
//   sk lint --all               every skill in the library
//   sk lint <folder>...         a skill folder, or a folder of skills
//   --json, --strict
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { skillsIn } from "./library.ts";
import { manifestPath } from "./paths.ts";
import { resolveSelections } from "./bundles.ts";
import { matches } from "./skill-names.ts";
import { catalog } from "./sources.ts";

// Frontmatter the Agent Skills spec defines. Anything else belongs to one
// harness, and sync's adapters write it from `metadata` (adapt.mjs).
const SPEC_FIELDS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"];

export type Frontmatter = { fields: Record<string, string>; body: string; missing?: boolean };
// What every rule reads of one skill.
export type LintSkill = { dir: string; text: string; fm: Frontmatter; body: string; words: string; all: string[] };
export type LintRule = [rule: string, level: "error" | "warning", run: (skill: LintSkill) => string[]];

function frontmatter(text: string): Frontmatter {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const fields: Record<string, string> = {};
  if (!block) return { fields, body: text, missing: true };
  const lines = block[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    let value = m[2].trim();
    if (value === "" || /^[>|][-+]?$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) block.push(lines[++i].trim());
      value = block.join(" ").trim();
    }
    fields[m[1]] = value.replace(/^(["'])([\s\S]*)\1$/, "$2");
  }
  return { fields, body: text.slice(block[0].length) };
}

// Prose only: fenced code and inline code are commands and names, not wording.
const prose = (text: string) => text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "").replace(/`[^`\n]*`/g, "");

function files(dir: string, rel = ""): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    if ([".git", "node_modules"].includes(e.name)) return [];
    const path = rel ? `${rel}/${e.name}` : e.name;
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        isDir = statSync(join(dir, path)).isDirectory();
      } catch {
        return [];
      }
    }
    return isDir ? files(dir, path) : [path];
  });
}

// Every rule: an id, whether breaking it is an error, and a function that
// returns the messages for one skill.
// A skill that is reference material, a guide to an API or a tool with no
// procedure of its own, says so with `sk-kind: reference` under metadata, and
// the three rules that ask for a procedure do not apply to it.
const PROCEDURE = ["done", "steps", "recovery-table"];
const RULES: LintRule[] = [
  ["frontmatter", "error", ({ fm }) => (fm.missing ? ["SKILL.md has no frontmatter block"] : [])],
  ["name", "error", ({ fm }) => (fm.missing || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.fields.name ?? "") ? [] : [`name "${fm.fields.name ?? ""}" is not lowercase words joined by hyphens`])],
  ["name-folder", "warning", ({ fm, dir }) => (fm.fields.name && fm.fields.name !== basename(dir) ? [`name "${fm.fields.name}" differs from the folder "${basename(dir)}"`] : [])],
  [
    "description",
    "error",
    ({ fm }) => {
      const d = fm.fields.description ?? "";
      if (fm.missing) return [];
      if (!d) return ["no description"];
      const out: string[] = [];
      if (d.length > 1024) out.push(`description is ${d.length} characters; the limit is 1024`);
      if (!/\b(use (it |this |only )?(when|for|to|whenever|if|after|before)|(should|can|to) be used (when|for|whenever)|when (the user|you|asked|a |an )|whenever|trigger(s|ed)? (on|when|by))\b/i.test(d)) {
        out.push('description does not say when to use the skill; write "Does X. Use when Y."');
      }
      return out;
    },
  ],
  ["description-length", "warning", ({ fm }) => ((fm.fields.description ?? "").length > 300 && (fm.fields.description ?? "").length <= 1024 ? [`description is ${fm.fields.description.length} characters; aim for under 300`] : [])],
  ["harness-fields", "warning", ({ fm }) => Object.keys(fm.fields).filter((k) => !SPEC_FIELDS.includes(k)).map((k) => `frontmatter field "${k}" belongs to one harness; put it under metadata as sk-* and let sync adapt it`)],
  ["length", "error", ({ text }) => (text.split(/\r?\n/).length > 500 ? [`SKILL.md is ${text.split(/\r?\n/).length} lines; keep it under 500 and move detail to reference files`] : [])],
  [
    "shouting",
    "error",
    ({ words }) => {
      const out: string[] = [];
      const loud = [...new Set(words.match(/\b(MUST( NOT)?|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|REQUIRED|WARNING|URGENT|STOP|ATTENTION|FORBIDDEN|PROHIBITED|ABSOLUTELY|STRICTLY|ESSENTIAL|DO NOT)\b/g) ?? [])];
      if (loud.length > 0) out.push(`emphasis in capitals (${loud.join(", ")}); say it plainly and give the reason`);
      // Three or more words in capitals in a row with only spaces between,
      // at least two of them four letters or longer: a shouted phrase, not a
      // comma-separated list of acronyms such as "HTTP, SSE, RPC".
      const run = (words.replace(/\b(MUST|NOT|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|DO)\b/g, "x").match(/\b[A-Z]{2,}(?: +[A-Z]{2,}){2,}\b/g) ?? []).find(
        (r) => r.split(/ +/).filter((w) => w.length >= 4).length >= 2,
      );
      if (run) out.push(`a run of words in capitals ("${run.slice(0, 40)}")`);
      return out;
    },
  ],
  [
    "bare-never",
    "warning",
    ({ words }) => {
      const bare = words.split(/(?<=[.!?])\s+|\n+/).filter((s) => /\bnever\b/i.test(s) && !/\b(because|since|so that|so it|unless|except|otherwise|or else|as it|which would|to avoid)\b/i.test(s));
      return bare.length > 0 ? [`"never" without a reason or scope, ${bare.length} time(s), first: "${bare[0].trim().slice(0, 70)}"`] : [];
    },
  ],
  [
    "reasoning-scaffold",
    "error",
    ({ words }) => {
      const m = /\b(think(ing)?( it)?( through)? step[- ]by[- ]step|reason step[- ]by[- ]step|show your (reasoning|work)|write out your reasoning|double[- ]check (twice|everything|your work)|be (maximally|extremely) thorough|take a deep breath)\b/i.exec(words);
      return m ? [`reasoning scaffold ("${m[0]}"); effort is the harness's setting, not the skill's`] : [];
    },
  ],
  [
    "done",
    "error",
    ({ words }) =>
      /\b(done when|finished when|complete(d)? when|definition of done|success criteria|stop when|stops? once)\b/i.test(words) || /^#+\s*(done|definition of done|success criteria|completion)\b/im.test(words)
        ? []
        : ['no statement of what done is; add "Done when ..." with the check that proves it'],
  ],
  [
    "steps",
    "error",
    ({ body, words }) => {
      const out: string[] = [];
      // A step is a numbered line and the lines under it, up to the next step or a blank line.
      const listed = words.match(/^[ \t]*\d+[.)][ \t]+\S.*(?:\n(?![ \t]*\d+[.)][ \t])(?![ \t]*$).*)*/gm) ?? [];
      // Or the skill writes its steps as headings, "Step N" or "N.": two or more at one level.
      // Such a step runs to the next heading, and stops early at a table or a "Done when" line,
      // so a check named only in the recovery table does not count. Lists under it are part of it.
      const levels: Record<number, string[]> = {};
      for (const m of words.matchAll(/^(#{1,6})[ \t]+(?:Step[ \t]+\d{1,2}\b|\d{1,2}[.)][ \t]).*(?:\n(?!#{1,6}[ \t]).*)*/gim)) {
        (levels[m[1].length] ??= []).push(m[0].split(/^[ \t]*\|.*\|[ \t]*$|\bdone when\b/im)[0]);
      }
      const headed = Object.values(levels).sort((a, b) => b.length - a.length)[0] ?? [];
      const steps = headed.length >= 2 ? headed : listed;
      if (steps.length < 2) out.push("no numbered steps");
      else if (!steps.some((s) => /\b(check|verify|verifies|confirm|expect|make sure|ensure|should (print|show|return|exit|pass|list|be))\b/i.test(s))) out.push("no numbered step says how to check it worked");
      return out;
    },
  ],
  [
    "recovery-table",
    "error",
    ({ body }) => {
      const headers = body.split(/\r?\n/).filter((line, i, all) => /^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(all[i + 1] ?? ""));
      const ok = headers.some((h) => /\b(errors?|fails?|failure|problems?|symptoms?|goes wrong|issues?|if this|if it|when it|when this)\b/i.test(h) && /\b(recover|recovery|fix|do|do this|action|then|response|next|try)\b/i.test(h));
      return ok ? [] : ["no error recovery table (a table of what fails and what to do then)"];
    },
  ],
  ["mcp-json", "error", ({ all }) => all.filter((f) => basename(f) === ".mcp.json").map((f) => `${f}: a skill must not install tool servers`)],
  ["overlays", "error", ({ all }) => (all.some((f) => f.startsWith("overlays/")) ? ["overlays/ holds per-model wording; keep one model-neutral SKILL.md"] : [])],
  [
    "reference-eager",
    "error",
    ({ words }) => {
      const m = /\bread (all|every|each)( of)?( the)? (reference|references|files|docs)\b|\bbefore (every|each|any) (step|task|action),? read\b/i.exec(words);
      return m ? [`"${m[0]}": link each reference file with the condition for reading it`] : [];
    },
  ],
  [
    "reference-depth",
    "error",
    ({ dir, all }) => {
      // Files for people (README, LICENSE, NOTICE, CHANGELOG) are not reference files.
      const human = (f: string) => /^(readme|license|notice|changelog)\b/i.test(basename(f));
      const deep = all
        .filter((f) => f.endsWith(".md") && f !== "SKILL.md" && !human(f))
        .flatMap((f) => {
          const text = prose(readFileSync(join(dir, f), "utf8"));
          const links = [...text.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:\/\//i.test(l) && basename(l) !== "SKILL.md" && !human(l));
          return links.length > 0 ? [`${f} links to ${links[0]}`] : [];
        });
      const out = deep.length > 0 ? [`${deep.length} reference file(s) link to another, first: ${deep[0]}; reference files are one level deep`] : [];
      // SKILL.md pointing at a file more than one folder down.
      const far = [...readFileSync(join(dir, "SKILL.md"), "utf8").matchAll(/(?<![\w./-])((?:[\w.-]+\/){2,}[\w.-]+\.md)\b/g)].map((m) => m[1]).filter((path) => all.includes(path));
      if (far.length > 0) out.push(`SKILL.md points at ${far[0]}, more than one folder down; keep reference files one level deep`);
      return out;
    },
  ],
  [
    "portable",
    "warning",
    ({ words }) => {
      const m = /(\/Users\/[A-Za-z]|\/home\/[A-Za-z]|[A-Z]:\\\\Users\\\\)/.exec(words);
      return m ? [`a path from one machine ("${m[0]}...")`] : [];
    },
  ],
];

function check(dir: string) {
  const text = readFileSync(join(dir, "SKILL.md"), "utf8");
  const fm = frontmatter(text);
  const skill = { dir, text, fm, body: fm.body, words: prose(fm.body), all: files(dir) };
  const reference = /^metadata:\s*\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+sk-kind:[ \t]*["']?reference\b/m.test(`${/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ""}\n`);
  return RULES.filter(([rule]) => !(reference && PROCEDURE.includes(rule))).flatMap(([rule, level, run]) => run(skill).map((message) => ({ rule, level, message })));
}

// The skill folders a target names: one skill, or every skill under a folder.
function expand(target: string): string[] {
  const dir = resolve(target);
  if (existsSync(join(dir, "SKILL.md"))) return [dir];
  const inside = skillsIn(dir).map((s) => s.dir);
  if (inside.length > 0) return inside;
  return matches(catalog(undefined, { includeSelf: true }), target, undefined, undefined, false)
    .filter(({ skill }) => !skill.personal || [skill.id, skill.name, skill.path].includes(target))
    .map(hit => hit.skill.dir);
}

export function lint(args: string[]) {
  const flags = args.filter((a) => a.startsWith("--"));
  const unknown = flags.filter((f) => !["--all", "--json", "--strict"].includes(f));
  if (unknown.length > 0) {
    process.stderr.write(`sk: lint does not take ${unknown.join(" ")}; usage: lint [<folder or name>...] [--all] [--json] [--strict]\n`);
    return 2;
  }
  const targets = args.filter((a) => !a.startsWith("--"));
  let dirs: string[];
  if (targets.length > 0) {
    dirs = targets.flatMap((t) => {
      const found = expand(t);
      if (found.length === 0) process.stderr.write(`sk: no skill at or named ${t}\n`);
      return found;
    });
    if (dirs.length === 0) return 2;
  } else if (flags.includes("--all")) {
    dirs = catalog(undefined, { includeSelf: true }).map(s => s.dir);
  } else {
    const file = manifestPath();
    if (!existsSync(file)) {
      process.stderr.write(`sk: no manifest at ${file}; name a folder, or use --all for the whole library\n`);
      return 2;
    }
    const known = catalog(undefined, { includeSelf: true });
    const wanted = resolveSelections(JSON.parse(readFileSync(file, "utf8")), known, file).picked;
    dirs = known.filter(s => wanted.has(s.id)).map(s => s.dir);
  }
  const results = dirs.map((dir) => ({ skill: basename(dir), dir, findings: check(dir) }));
  const count = (level: string) => results.reduce((n, r) => n + r.findings.filter((f) => f.level === level).length, 0);
  const failed = (r: { findings: { level: string }[] }) => r.findings.some((f) => f.level === "error" || flags.includes("--strict"));
  if (flags.includes("--json")) {
    console.log(JSON.stringify({ skills: results.length, passed: results.filter((r) => !failed(r)).length, errors: count("error"), warnings: count("warning"), results }, null, 1));
  } else {
    const cwd = process.cwd() + sep;
    for (const r of results) {
      const where = r.dir.startsWith(cwd) ? relative(process.cwd(), r.dir) : r.dir;
      for (const f of r.findings) console.log(`${where}: ${f.level} ${f.rule}: ${f.message}`);
    }
    console.log(`${results.length} skill(s): ${results.filter((r) => !failed(r)).length} pass, ${count("error")} error(s), ${count("warning")} warning(s)`);
  }
  return results.some(failed) ? 1 : 0;
}
