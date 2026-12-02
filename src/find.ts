import { existsSync, readFileSync } from "node:fs";
import { manifestPath } from "./paths.ts";
import { library } from "./library.ts";
import { catalog } from "./sources.ts";
import { readUsage, skillStats } from "./stats.ts";

// A library skill as find ranks it.
export type FindSkill = { name: string; category: string; description: string; path: string; target: string };
// One Jev answer: a choice distribution or a fit score, as the API returns it.
export type JevAnswer = { type: string; confidence: number; choice: string; probabilities: Record<string, number>; noul: number };
export type JevAnswers = Record<string, JevAnswer>;
export type JevSend = (state: object, questions: object) => Promise<JevAnswers>;

const MAX_CANDIDATES = 128;
function lexical<T extends FindSkill>(skills: T[], terms: string[]) {
  return skills
    .map((skill) => {
      const [name, path, description] = [
        skill.name,
        skill.category,
        skill.description,
      ].map((s) => s.toLowerCase());
      const score = terms.reduce(
        (n, t) =>
          n +
          (name.includes(t) ? 3 : 0) +
          (path.includes(t) ? 1 : 0) +
          (description.includes(t) ? 1 : 0),
        0,
      );
      return { ...skill, score };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.name.localeCompare(b.name) ||
        a.path.localeCompare(b.path),
    );
}

const probability = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
export function choice(answer: JevAnswer | undefined, options: string[]) {
  const probs = answer?.probabilities,
    keys = Object.keys(probs ?? {});
  if (
    answer?.type !== "choice" ||
    !probability(answer.confidence) ||
    keys.length !== options.length ||
    !probs ||
    !options.every((k) => Object.hasOwn(probs, k) && probability(probs[k])) ||
    Math.abs(Object.values(probs).reduce((a, b) => a + b, 0) - 1) > 0.0001 ||
    !keys.includes(answer.choice) ||
    probs[answer.choice] !== Math.max(...Object.values(probs))
  )
    throw Error("Jev returned an invalid choice distribution");
  return probs;
}
async function ask(state: object, questions: object, apiKey: string | undefined): Promise<JevAnswers> {
  const request = JSON.stringify({ model: "jev-latest", state, questions });
  if (Buffer.byteLength(request) > 96 * 1024)
    throw Error("Jev search request exceeds 96 KiB");
  const response = await fetch("https://api.typesafe.ai/v1/systemone", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: request,
  });
  if (!response.ok) throw Error(`Jev returned HTTP ${response.status}`);
  if (!response.body) throw Error("Jev returned no body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw Error("Jev response exceeds 2 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")).answers;
}

// SkillRanker's Choice contract includes an abstention option. The second
// request checks fit for shortlisted candidates using their fuller descriptions.
export async function jevRank<T extends FindSkill>(skills: T[], query: string, context: string, evidence: Map<string, object>, send: JevSend): Promise<(T & { fit: number })[]> {
  if (!skills.length) return [];
  const options = Object.fromEntries(
    skills.slice(0, MAX_CANDIDATES).map((s, i) => ["s" + i, s]),
  );
  const state = {
    request: query.slice(0, 3000),
    ...(context && { context: context.slice(0, 3000) }),
  };
  const criteria: Record<string, string> = { none: "No listed skill fits this request." };
  for (const [id, s] of Object.entries(options))
    criteria[id] = `${s.name}: ${s.description.slice(0, 160)}`;
  const answers = await send(state, {
    rank: {
      type: "choice",
      instructions:
        "Which skill would help with the next step of this request? Select none when the tools offered do not fit.",
      criteria,
    },
  });
  const wide = choice(answers?.rank, Object.keys(criteria));
  if (answers.rank.choice === "none") return [];
  const shortlist = Object.keys(options)
    .sort(
      (a, b) =>
        wide[b] - wide[a] || options[a].path.localeCompare(options[b].path),
    )
    .slice(0, 8);
  const questions: Record<string, { type: string; instructions: string }> = {},
    details: Record<string, object> = {};
  for (const id of shortlist) {
    const s = options[id];
    details[id] = {
      name: s.name,
      description: s.description.slice(0, 700),
      ...(evidence.get(s.path) && { observations: evidence.get(s.path) }),
    };
    questions[id] = {
      type: "noul",
      instructions: `Does candidate ${id} fit the user's task? Use its documented purpose and the task context. Observed usage and tool outcomes are secondary evidence. A new skill can fit without observations.`,
    };
  }
  const fits = await send({ ...state, candidates: details }, questions);
  for (const id of shortlist)
    if (fits?.[id]?.type !== "noul" || !probability(fits[id].noul))
      throw Error("Jev returned an invalid fit score");
  return shortlist
    .filter((id) => fits[id].noul >= 0.3)
    .sort(
      (a, b) =>
        fits[b].noul - fits[a].noul ||
        wide[b] - wide[a] ||
        options[a].path.localeCompare(options[b].path),
    )
    .map((id) => ({ ...options[id], fit: fits[id].noul }));
}

export async function search(args: string[]) {
  const config: { rank?: string } = existsSync(manifestPath())
    ? (JSON.parse(readFileSync(manifestPath(), "utf8")).search ?? {})
    : {};
  const flags = [...args],
    take = (flag: string) => {
      const i = flags.indexOf(flag);
      if (i < 0) return false;
      flags.splice(i, 1);
      return true;
    };
  const local = take("--local"),
    json = take("--json"),
    explicit = take("--jev"),
    offline = take("--keyword");
  const ci = flags.indexOf("--context");
  let context = "";
  if (ci >= 0) {
    context = flags[ci + 1];
    if (!context || context.startsWith("--"))
      throw Error("--context needs text");
    flags.splice(ci, 2);
  }
  if (
    !flags.length ||
    flags.some((x) => x.startsWith("--")) ||
    (explicit && offline)
  )
    throw Error(
      "usage: sk find [--jev | --keyword] [--context text] [--local] [--json] <words>",
    );
  const query = flags.join(" "),
    terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const entries = lexical(catalog(undefined, { includeSelf: true }), terms);
  let hits: (FindSkill & { fit?: number })[] = entries.filter((s) => s.score > 0).slice(0, 10),
    method = "keyword",
    warning: string | undefined;
  if (!offline && (explicit || config.rank === "jev")) {
    if (!process.env.TYPESAFE_API_KEY)
      warning = "Jev requires TYPESAFE_API_KEY";
    else
      try {
        const stats = skillStats((await readUsage(undefined, new Date(Date.now() - 29 * 86400000))).rows, { rolling: true }),
          evidence = new Map<string, object>();
        for (const g of stats.skills) {
          const m = g.overall;
          if (!m.retention.loadRecords) continue;
          evidence.set(g.path, {
            loads28d: m.retention.loadRecords,
            days28d: m.retention.days,
            knownToolOutcomes28d: m.errors.knownOutcomes,
            toolFailures28d: m.errors.failures,
          });
        }
        hits = await jevRank(
          entries,
          query,
          context,
          evidence,
          (state, questions) =>
            ask(state, questions, process.env.TYPESAFE_API_KEY),
        );
        method = "jev";
      } catch (e) {
        warning = (e as Error).message;
      }
    if (warning) warning += "; showing keyword matches";
  }
  if (warning) console.error("sk: " + warning);
  if (json)
    console.log(
      JSON.stringify(
        {
          method,
          hits: hits.map((s) => ({
            name: s.name,
            path: s.path,
            target: s.target,
            ...(s.fit !== undefined && { fit: s.fit }),
          })),
          ...(warning && { warning }),
        },
        null,
        2,
      ),
    );
  else {
    console.log(method === "jev" ? "Local (Jev):" : "Local (" + library + "):");
    if (!hits.length)
      console.log(
        method === "jev" ? "  Jev found no suitable skill." : "  none",
      );
    for (const s of hits)
      console.log(
        `  ${s.name}${s.category ? "  (" + s.path + ")" : ""}\n    ${s.description.length > 140 ? s.description.slice(0, 139) + "…" : s.description}`,
      );
  }
  return { registry: !local && !json, words: flags };
}
