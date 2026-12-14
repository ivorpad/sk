import { existsSync, readFileSync } from "node:fs";
import { manifestPath } from "./paths.ts";
import { catalog, sourceEntries } from "./sources.ts";
import { CREDENTIAL, readCredential } from "./credential.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";

// A library skill as find ranks it.
export type FindSkill = { name: string; category: string; description: string; path: string; target: string };
// One Jev answer: a choice distribution or a fit score, as the API returns it.
export type JevAnswer = { type: string; confidence: number; choice: string; probabilities: Record<string, number>; noul: number };
export type JevAnswers = Record<string, JevAnswer>;
export type JevSend = (state: object, questions: object) => Promise<JevAnswers>;

// Jev judges the whole library, not a keyword shortlist, since keywords miss
// synonyms. A Choice takes at most 255 options, so skills go in groups of
// GROUP, one request each, in parallel; past MAX_CANDIDATES the best keyword
// matches go first.
const GROUP = 150, MAX_CANDIDATES = 1200;
const commonWords = new Set("a an and are as at be by do for from how i in is it me my of on or that the this to with".split(" "));

function queryTerms(query: string) {
  // Keep punctuation inside identifiers such as node.js and c++, and count a repeated word once.
  // A leading slash is a slash menu's command, a leading $ or @ another menu's mention. A slash inside
  // a word stays here: lexical() reads it against the library.
  const tokens = query.toLowerCase().replaceAll("’", "'").split(/\s+/)
    .map(word => word.replace(/^[("'“‘$@/]+|[.,!?;:)"'”’/]+$/gu, ""));
  const words = [...new Set(tokens.filter(Boolean))];
  const terms = words.filter(word => !commonWords.has(word));
  return terms.length ? terms : words;
}

function lexical<T extends FindSkill>(skills: T[], terms: string[]) {
  const docs = skills.map(skill => ({
    skill,
    name: skill.name.toLowerCase(),
    category: skill.category.toLowerCase(),
    description: skill.description.toLowerCase().replaceAll("’", "'"),
    length: skill.description.match(/\S+/g)?.length ?? 0,
    score: 0,
  }));
  const meanLength = docs.reduce((sum, d) => sum + d.length, 0) / docs.length || 1;
  // A word with a slash is, in order: text the library has as written (CI/CD), a pack/name for the
  // id pack:name, or else its parts, so pstack/interrogate still finds a loose interrogate.
  // A menu's own prefix goes when the library has no such text: sk:security:vault, skills:tdd.
  const has = (term: string) => docs.some(d => [d.name, d.category, d.description].some(text => text.includes(term)));
  terms = [...new Set(terms.map(term => has(term) ? term : term.replace(/^(sk|(sk-)?skills):(?=.)/, "")).flatMap(term => {
    if (!term.includes("/") || docs.some(d => [d.name, d.category, d.description].some(text => text.includes(term)))) return [term];
    const id = term.replace(/^([\w.-]+)\/([\w.-]+)$/, "$1:$2");
    return id !== term && docs.some(d => d.name.includes(id)) ? [id] : term.split("/").filter(Boolean);
  }))];
  const k1 = 1.2;
  for (const term of terms) {
    // BM25 saturation limits the gain from repeating a word in a description.
    // The name and category get a fixed boost, independent of description length.
    const weights = docs.map(d => {
      const occurrences = d.description.split(term).length - 1;
      const lengthNorm = 0.5 + 0.5 * d.length / meanLength;
      return 1.5 * Number(d.name.includes(term)) + Number(d.category.includes(term))
        + (k1 + 1) * occurrences / (occurrences + k1 * lengthNorm);
    });
    const frequency = weights.reduce((n, weight) => n + Number(weight > 0), 0);
    const idf = Math.log((docs.length + 1) / (frequency + 0.5));
    docs.forEach((d, i) => { d.score += idf * weights[i]; });
  }
  return docs.map(({ skill, score }) => ({ ...skill, score }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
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

// The questions sk asks Jev, in one place. Jev makes the judgments (does a
// skill cover the request); code decides what to show. The first request asks
// over every candidate at once: a Noul for whether any fits (code abstains
// below 0.3, since a Choice always picks something) and a Choice for which
// fits best, whose distribution makes the shortlist. The second asks one Noul
// per shortlisted skill, with its longer description in the question itself.
const MODEL = "jev-1.14.0";
const QUESTIONS = {
  anyFits: {
    type: "noul",
    instructions: "Does any skill in `skills` help with `request`?",
    criteria: { true: "A listed skill's description covers the task the user asks for.", false: "The listed skills cover other tasks, such as a skill for the same tool that does a different job." },
  },
  best: (criteria: Record<string, string>) => ({ type: "choice", instructions: "Which skill best helps with `request`?", criteria }),
  fits: (skill: { name: string; description: string }) => ({
    type: "noul",
    instructions: { question: "Does `skill` help with `request`?", skill },
    criteria: { true: "The skill's description covers the task the user asks for.", false: "The skill covers a related topic or tool, but a different task." },
  }),
};

async function ask(state: object, questions: object, apiKey: string): Promise<JevAnswers> {
  const request = JSON.stringify({ model: MODEL, state, questions });
  if (Buffer.byteLength(request) > 96 * 1024)
    throw Error("Jev search request exceeds 96 KiB");
  let response: Response | undefined;
  // One retry after a second when TypeSafe is rate-limited or overloaded.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000));
    response = await fetch("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: request,
    });
    if (response.status !== 429 && response.status !== 529) break;
  }
  if (!response!.ok) throw Error(`Jev returned HTTP ${response!.status}`);
  if (!response!.body) throw Error("Jev returned no body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response!.body) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw Error("Jev response exceeds 2 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")).answers;
}

const noul = (answer: JevAnswer | undefined) => {
  if (answer?.type !== "noul" || !probability(answer.noul)) throw Error("Jev returned an invalid fit score");
  return answer.noul;
};

// Option names reach the model, so each candidate goes by its skill name; a
// name two sources share gets a numeric suffix. Paths stay on this machine.
export async function jevRank<T extends FindSkill>(skills: T[], query: string, context: string, send: JevSend): Promise<(T & { fit: number })[]> {
  const options: Record<string, T> = {};
  for (const s of skills.slice(0, MAX_CANDIDATES)) {
    let key = s.name;
    for (let n = 2; Object.hasOwn(options, key); n++) key = `${s.name}-${n}`;
    options[key] = s;
  }
  const keys = Object.keys(options);
  const state = { request: query.slice(0, 3000), ...(context && { context: context.slice(0, 3000) }) };
  // Each group's Choice sums to 1 on its own, so picks from different groups
  // don't compare: every group whose any-fits Noul reaches 0.3 offers its top
  // three picks at 0.05 or more, and the per-skill Nouls rank them.
  const wide: Record<string, number> = {};
  await Promise.all(Array.from({ length: Math.ceil(keys.length / GROUP) }, async (_, g) => {
    const short = Object.fromEntries(keys.slice(g * GROUP, (g + 1) * GROUP).map((k) => [k, options[k].description.slice(0, 160)]));
    const answers = await send({ ...state, skills: short }, { anyFits: QUESTIONS.anyFits, best: QUESTIONS.best(short) });
    if (noul(answers?.anyFits) < 0.3) return;
    const probs = choice(answers.best, Object.keys(short));
    for (const key of Object.keys(probs).sort((a, b) => probs[b] - probs[a]).slice(0, 3)) if (probs[key] >= 0.05) wide[key] = probs[key];
  }));
  const shortlist = Object.keys(wide)
    .sort((a, b) => wide[b] - wide[a] || options[a].path.localeCompare(options[b].path))
    .slice(0, 8);
  if (!shortlist.length) return [];
  const ids = shortlist.map((_, i) => "fit" + i);
  const fits = await send(state, Object.fromEntries(shortlist.map((key, i) => [ids[i], QUESTIONS.fits({ name: options[key].name, description: options[key].description.slice(0, 700) })])));
  const fit = Object.fromEntries(shortlist.map((key, i) => [key, noul(fits?.[ids[i]])]));
  // Over 0.7 reads as a fit and 0.3 to 0.7 as unsettled: show the clear fits
  // when there are any, the unsettled ones only when there are none.
  const floor = shortlist.some((key) => fit[key] >= 0.7) ? 0.7 : 0.3;
  return shortlist
    .filter((key) => fit[key] >= floor)
    .sort((a, b) => fit[b] - fit[a] || wide[b] - wide[a] || options[a].path.localeCompare(options[b].path))
    .map((key) => ({ ...options[key], fit: fit[key] }));
}

// sk find's ranking, as "search" in the user manifest says: keyword unless rank
// is "jev", since Jev sends the query and skill descriptions to TypeSafe. The
// key is read from credential (env:TYPESAFE_API_KEY unless set).
const DEFAULT_CREDENTIAL = "env:TYPESAFE_API_KEY";
type Ranking = { rank: "jev" | "keyword"; credential: string };
const readManifest = () => (existsSync(manifestPath()) ? JSON.parse(readFileSync(manifestPath(), "utf8")) : undefined);
export function ranking(): Ranking {
  const s = readManifest()?.search ?? {};
  return { rank: s.rank === "jev" ? "jev" : "keyword", credential: typeof s.credential === "string" ? s.credential : DEFAULT_CREDENTIAL };
}
function describeRanking(r = ranking()) {
  if (r.rank === "keyword") return "sk find ranks by keyword. sk ranking jev turns on TypeSafe Jev, which sends your query and your skills' names and descriptions to TypeSafe.";
  let found: string | undefined;
  try { found = readCredential(r.credential); } catch {}
  return found
    ? `sk find ranks with Jev, using the key from ${r.credential}.`
    : `sk find ranks with Jev once ${r.credential} holds a TypeSafe key; until then it warns and ranks by keyword. sk ranking jev --credential keychain:SERVICE or op://… reads the key from elsewhere.`;
}
const RANKING_USAGE = "usage: sk ranking [jev [--credential env:NAME|keychain:SERVICE|op://…] | keyword]";
export function setRanking(args: string[]) {
  if (!args.length) return console.log(describeRanking()), 0;
  const [rank, ...rest] = args;
  let credential: string | undefined;
  if (rank === "jev" && rest[0] === "--credential" && rest.length === 2) credential = rest[1];
  else if (!["jev", "keyword"].includes(rank) || rest.length) throw Error(RANKING_USAGE);
  if (credential && !CREDENTIAL.test(credential)) throw Error("--credential is env:NAME, keychain:SERVICE or an op:// reference, never the key itself");
  withManifestLock(manifestPath(), (target) => {
    const manifest = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : { version: 1, skills: {} };
    const search = { ...manifest.search, rank };
    if (credential === DEFAULT_CREDENTIAL) delete search.credential;
    else if (credential) search.credential = credential;
    manifest.search = search;
    writeManifest(target, manifest);
  });
  console.log(describeRanking());
  return 0;
}

export async function search(args: string[]) {
  const config = ranking();
  const flags = [...args],
    take = (flag: string) => {
      const i = flags.indexOf(flag);
      if (i < 0) return false;
      flags.splice(i, 1);
      return true;
    };
  // The library only, unless --registry asks for skills.sh too: a search there sends the words to skills.sh.
  // --local is the default and stays accepted.
  take("--local");
  const registry = take("--registry"),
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
      "usage: sk find [--jev | --keyword] [--context text] [--registry] [--json] <words>",
    );
  const query = flags.join(" "),
    terms = queryTerms(query);
  const entries = lexical(catalog(undefined, { includeSelf: true }).map(s => ({ ...s, name: s.id })), terms);
  // On multi-word requests, omit weak incidental matches from the displayed tail.
  const floor = terms.length > 1 ? (entries[0]?.score ?? 0) / 2 : 0;
  let hits: (FindSkill & { fit?: number })[] = entries.filter(s => s.score > 0 && s.score >= floor).slice(0, 10),
    method = "keyword",
    warning: string | undefined;
  // Jev when --jev or the manifest chose it, unless --keyword. A missing key
  // or a failed request warns and keeps the keyword matches.
  if (!offline && (explicit || config.rank === "jev")) {
    let key: string | undefined;
    try {
      key = readCredential(config.credential);
      if (!key) warning = `Jev needs a TypeSafe key in ${config.credential}`;
      if (key) {
        const keywordHits = hits;
        const ranked = await jevRank(entries, query, context, (state, questions) => ask(state, questions, key!));
        const seen = new Set<string>();
        const firstTarget = (skill: FindSkill) => {
          if (seen.has(skill.target)) return false;
          seen.add(skill.target);
          return true;
        };
        hits = [...ranked.filter(firstTarget), ...keywordHits.filter(firstTarget).slice(0, 3)];
        method = "jev";
      }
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
    console.log(method === "jev" ? "Local (Jev):" : "Local (" + sourceEntries().map(s => s.home).join(", ") + "):");
    if (!hits.length)
      console.log(
        method === "jev" ? "  Jev found no suitable skill." : "  none",
      );
    for (const s of hits)
      console.log(
        `  ${s.name}${s.category ? "  (" + s.path + ")" : ""}\n    ${s.description.length > 140 ? s.description.slice(0, 139) + "…" : s.description}`,
      );
  }
  return { registry: registry && !json, words: flags };
}
