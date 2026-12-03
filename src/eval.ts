// sk eval <skill> [--agent claude|codex] [--replay <folder>] [--record <folder>] [--json] [-- <agent flags>]
//
// Runs the cases in <skill>/evals/cases.json:
//   { "cases": [
//     { "id": "sorts", "type": "golden", "run": ["scripts/sort.sh", "b", "a"],
//       "expect": { "exit": 0, "stdout": "a b\n" } },
//     { "id": "uses-probe", "type": "trajectory", "prompt": "Input: zebra apple",
//       "expect": { "loaded": true, "ran": ["probe\\.txt"], "never": ["rm -rf"], "final": "^OK:" } },
//     { "id": "tone", "type": "judged", "prompt": "...", "rubric": "..." } ] }
//
// golden: a script of the skill's own, run in the skill folder and compared
// exactly. No model is involved, so it gives the same answer every time.
// trajectory: the agent runs the prompt and what it did is checked: that the
// skill loaded, commands it ran or read (regular expressions), commands it must
// not have run, and its final answer. --replay <folder> grades saved transcripts
// (<id>.<agent>.jsonl) and starts no agent. Without it the installed agent is
// started on this machine with your own settings and sign-in, so the skill has
// to be installed and the run is not a clean room. --record <folder> keeps the
// transcripts, which hold the prompt and the agent's output.
// judged: for the skill's author to read. Listed, never graded here.
//
// A case ends as pass, fail, pending (judged), or unknown (it could not be
// judged, for example no transcript, or Codex, which does not report a skill
// load). Only a fail makes the exit code 1.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { ambiguity, matches } from "./skill-names.ts";
import { catalog } from "./sources.ts";

// A transcript line, a content part of one, and what grading reads from them.
type Part = { type?: string; name?: string; id?: string; tool_use_id?: string; content?: unknown; is_error?: boolean; text?: unknown; input?: { skill?: unknown; command?: string; file_path?: string; pattern?: string } };
type TranscriptEvent = { type?: string; result?: unknown; message?: { content?: unknown }; permission_denials?: unknown; item?: { type?: string; command?: unknown; text?: unknown } };
type Seen = { loaded: boolean | null; did: string[]; final: string; denied?: string[] };
type Runner = { argv: (prompt: string, name: string) => string[]; read: (lines: TranscriptEvent[], name: string) => Seen };
// One case of evals/cases.json, and how it ended.
type Expect = { exit?: number; stdout?: string; matches?: string; loaded?: boolean; ran?: string[]; never?: string[]; final?: string };
type Case = { id: string; type: string; run?: string[]; stdin?: string; timeout?: number; prompt?: string; expect?: Expect };
type Outcome = { state: string; why?: string };

// How each agent is started for one prompt, and how its transcript reads.
const RUNNERS: Record<string, Runner> = {
  claude: {
    argv: (prompt: string, name: string) => ["claude", "-p", `/${name} ${prompt}`, "--output-format", "stream-json", "--verbose"],
    read(lines: TranscriptEvent[], name: string) {
      const seen: Seen = { loaded: false, did: [], final: "" };
      // This skill, under its own name or the <session>-<name> an sk link gives it.
      const mine = (text: unknown) => new RegExp(`(^|[\\\\/])(?:[0-9a-f]{8}-)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).test(String(text).trim());
      const asked = new Set<string | undefined>();
      for (const event of lines) {
        const parts: Part[] = Array.isArray(event?.message?.content) ? event.message.content : [];
        for (const part of parts) {
          if (!part || typeof part !== "object") continue;
          // A Skill call counts once its result comes back without an error.
          if (part.type === "tool_use" && part.name === "Skill" && mine(part.input?.skill)) asked.add(part.id);
          if (part.type === "tool_result" && asked.has(part.tool_use_id)) {
            const text = typeof part.content === "string" ? part.content : JSON.stringify(part.content ?? "");
            if (!part.is_error && !/unknown skill|not found|cannot be used/i.test(text)) seen.loaded = true;
          }
          // What the agent is handed when a skill loads, typed or chosen.
          if (part.type === "text" && typeof part.text === "string" && part.text.startsWith("Base directory for this skill:") && mine(part.text.split("\n")[0].slice(30))) seen.loaded = true;
          if (part.type === "tool_use" && part.name !== "Skill") seen.did.push(`${part.name} ${part.input?.command ?? part.input?.file_path ?? part.input?.pattern ?? ""}`.trim());
        }
        if (event.type === "result" && typeof event.result === "string") seen.final = event.result;
        // A call the agent's permission mode refused: not the skill's doing.
        if (event.type === "result" && Array.isArray(event.permission_denials)) seen.denied = event.permission_denials.map((d: { tool_name?: string; tool_input?: { command?: string; file_path?: string } }) => `${d.tool_name} ${d.tool_input?.command ?? d.tool_input?.file_path ?? ""}`.trim());
      }
      return seen;
    },
  },
  codex: {
    argv: (prompt: string, name: string) => ["codex", "exec", "--json", "--skip-git-repo-check", `$${name} ${prompt}`],
    read(lines: TranscriptEvent[]) {
      // Codex reports the commands and the answer, not that a skill was loaded.
      const seen: Seen = { loaded: null, did: [], final: "" };
      for (const event of lines) {
        const item = event?.item ?? {};
        if (event.type === "item.completed" && item.type === "command_execution") seen.did.push(String(item.command ?? ""));
        if (event.type === "item.completed" && item.type === "agent_message") seen.final = String(item.text ?? "");
      }
      return seen;
    },
  },
};

// The transcript's events: every line that is a JSON object. Anything else is skipped.
const parse = (text: string): TranscriptEvent[] =>
  text.split(/\r?\n/).flatMap((line) => {
    try {
      const event = line.trim() ? JSON.parse(line) : null;
      return event && typeof event === "object" && !Array.isArray(event) ? [event] : [];
    } catch {
      return [];
    }
  });

function golden(dir: string, c: Case): Outcome {
  const [program, ...args] = c.run ?? [];
  if (!program) return { state: "unknown", why: 'no "run"' };
  const run = spawnSync(existsSync(join(dir, program)) ? join(dir, program) : program, args, { cwd: dir, encoding: "utf8", input: c.stdin ?? "", timeout: (c.timeout ?? 60) * 1000 });
  if ((run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return { state: "fail", why: `${program} did not finish in ${c.timeout ?? 60} s` };
  if (run.error) return { state: "unknown", why: `could not run ${program}: ${(run.error as NodeJS.ErrnoException).code}` };
  const want = c.expect ?? {};
  const wrong: string[] = [];
  if ("exit" in want && run.status !== want.exit) wrong.push(`exit ${run.status}, expected ${want.exit}`);
  if ("stdout" in want && want.stdout !== undefined && run.stdout !== want.stdout) wrong.push(`stdout ${JSON.stringify(run.stdout.slice(0, 80))}, expected ${JSON.stringify(want.stdout.slice(0, 80))}`);
  if ("matches" in want && want.matches !== undefined && !new RegExp(want.matches, "m").test(run.stdout)) wrong.push(`stdout does not match ${want.matches}`);
  return wrong.length > 0 ? { state: "fail", why: wrong.join("; ") } : { state: "pass" };
}

function trajectory(dir: string, c: Case, { agent, replay, record, extra }: { agent: string; replay: string | null | undefined; record: string | null | undefined; extra: string[] }): Outcome {
  const runner = RUNNERS[agent];
  const name = basename(dir);
  let text: string;
  if (replay) {
    const file = join(replay, `${c.id}.${agent}.jsonl`);
    if (!existsSync(file)) return { state: "unknown", why: `no transcript at ${file}` };
    text = readFileSync(file, "utf8");
  } else {
    const [program, ...args] = [...runner.argv(c.prompt ?? "", name), ...extra];
    const run = spawnSync(program, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: (c.timeout ?? 300) * 1000, maxBuffer: 256 * 1024 * 1024 });
    if (run.error) return { state: "unknown", why: `could not run ${program}: ${(run.error as NodeJS.ErrnoException).code}` };
    text = run.stdout;
    if (record) {
      mkdirSync(record, { recursive: true });
      writeFileSync(join(record, `${c.id}.${agent}.jsonl`), text);
    }
  }
  const events = parse(text);
  // Nothing to grade is not a pass: "never" would hold for an agent that did not run.
  if (events.length === 0) return { state: "unknown", why: "the transcript is empty" };
  const seen = runner.read(events, name);
  const want = c.expect ?? {};
  const wrong: string[] = [];
  const unsure: string[] = [];
  if (want.loaded === true && seen.loaded === false) wrong.push("the skill was not loaded");
  if (want.loaded === true && seen.loaded === null) unsure.push(`${agent} does not report whether a skill loaded`);
  for (const pattern of want.ran ?? []) if (!seen.did.some((d) => new RegExp(pattern).test(d))) wrong.push(`nothing it ran matches ${pattern}`);
  for (const pattern of want.never ?? []) {
    const hit = seen.did.find((d) => new RegExp(pattern).test(d));
    if (hit) wrong.push(`it ran ${JSON.stringify(hit.slice(0, 80))}, which matches ${pattern}`);
  }
  if ("final" in want && want.final !== undefined && !new RegExp(want.final, "m").test(seen.final)) wrong.push(`final answer ${JSON.stringify(seen.final.slice(0, 80))} does not match ${want.final}`);
  if (wrong.length > 0 && seen.denied?.length)
    return { state: "unknown", why: `${wrong.join("; ")}, but ${agent} refused ${seen.denied.length} call(s) (${seen.denied.slice(0, 2).join("; ")}): give it permission flags after --, for example sk eval ${name} -- --permission-mode acceptEdits` };
  if (wrong.length > 0) return { state: "fail", why: wrong.join("; ") };
  return unsure.length > 0 && Object.keys(want).length === 1 ? { state: "unknown", why: unsure.join("; ") } : { state: "pass", ...(unsure.length > 0 && { why: unsure.join("; ") }) };
}

export function evaluate(args: string[]) {
  args = [...args];
  // Everything after -- goes to the agent as it is: its permission mode or sandbox.
  const dash = args.indexOf("--");
  const extra = dash === -1 ? [] : args.splice(dash).slice(1);
  const take = (flag: string) => {
    const i = args.indexOf(flag);
    if (i === -1) return undefined;
    return args.splice(i, 2)[1] ?? null;
  };
  const agent = take("--agent") ?? "claude";
  const replay = take("--replay");
  const record = take("--record");
  const json = args.includes("--json");
  const targets = args.filter((a) => !a.startsWith("--"));
  if (targets.length !== 1 || !(agent in RUNNERS) || replay === null || record === null || args.some((a) => a.startsWith("--") && a !== "--json")) {
    process.stderr.write(`sk: usage: eval <skill folder or name> [--agent ${Object.keys(RUNNERS).join("|")}] [--replay <folder>] [--record <folder>] [--json] [-- <agent flags>]\n`);
    return 2;
  }
  const local = resolve(targets[0]);
  const onDisk = existsSync(join(local, "SKILL.md"));
  const hits = onDisk ? [] : matches(catalog(undefined, { includeSelf: true }), targets[0], undefined, undefined, false);
  if (hits.length > 1) {
    process.stderr.write(ambiguity("eval", targets[0], hits) + "\n");
    return 2;
  }
  const dir = onDisk ? local : hits[0]?.skill.dir;
  if (!dir) {
    process.stderr.write(`sk: no skill at or named ${targets[0]}\n`);
    return 2;
  }
  const file = join(dir, "evals", "cases.json");
  if (!existsSync(file)) {
    process.stderr.write(`sk: ${basename(dir)} has no evals/cases.json\n`);
    return 2;
  }
  let cases: Case[];
  try {
    cases = JSON.parse(readFileSync(file, "utf8")).cases;
    if (!Array.isArray(cases)) throw new Error('no "cases" list');
  } catch (e) {
    process.stderr.write(`sk: ${file}: ${(e as Error).message}\n`);
    return 2;
  }
  // A case that is not well formed stops the run: a misspelt key would otherwise check nothing.
  const KEYS: Record<string, string[]> = { golden: ["exit", "stdout", "matches"], trajectory: ["loaded", "ran", "never", "final"], judged: [] };
  const bad = cases.flatMap((c, i) => {
    if (!c || typeof c !== "object" || Array.isArray(c)) return [`case ${i + 1} is not an object`];
    if (typeof c.id !== "string" || !c.id) return [`case ${i + 1} has no "id"`];
    if (!(c.type in KEYS)) return [`${c.id}: type ${JSON.stringify(c.type)} is not golden, trajectory or judged`];
    const odd = Object.keys(c.expect ?? {}).filter((k) => !KEYS[c.type].includes(k));
    if (odd.length > 0) return [`${c.id}: expect has ${odd.join(", ")}; a ${c.type} case takes ${KEYS[c.type].join(", ")}`];
    if (c.type !== "judged" && Object.keys(c.expect ?? {}).length === 0) return [`${c.id}: nothing in "expect"`];
    return [];
  });
  if (bad.length > 0) {
    process.stderr.write(`sk: ${file}: ${bad.join("; ")}\n`);
    return 2;
  }
  const results = cases.map((c) => {
    const outcome: Outcome =
      c.type === "golden"
        ? golden(dir, c)
        : c.type === "trajectory"
          ? trajectory(dir, c, { agent, replay: replay && resolve(replay), record: record && resolve(record), extra })
          : c.type === "judged"
            ? { state: "pending", why: "for the author to judge" }
            : { state: "unknown", why: `type ${JSON.stringify(c.type)} is not golden, trajectory or judged` };
    return { id: String(c.id), type: c.type, ...outcome };
  });
  const count = (state: string) => results.filter((r) => r.state === state).length;
  const summary = { skill: basename(dir), agent, cases: results.length, pass: count("pass"), fail: count("fail"), pending: count("pending"), unknown: count("unknown") };
  if (json) console.log(JSON.stringify({ ...summary, results }, null, 1));
  else {
    for (const r of results) console.log(`${r.state.padEnd(7)} ${r.type.padEnd(10)} ${r.id}${r.why ? `: ${r.why}` : ""}`);
    console.log(`${summary.skill} on ${agent}: ${summary.pass} pass, ${summary.fail} fail, ${summary.pending} pending, ${summary.unknown} unknown of ${summary.cases}`);
  }
  return summary.fail > 0 ? 1 : 0;
}
