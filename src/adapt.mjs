// Per-harness adapters: the same request, spelled the way each harness reads
// it. A skill states what it needs once, under `metadata` in its frontmatter,
// in words no harness owns:
//
//   metadata:
//     sk-invocation: explicit      # load only when the user asks for it by name
//     sk-paths: "src/**/*.sql"     # offer only when working on matching files
//
// sync links a skill that asks for nothing. One that does gets a copy per
// harness with that harness's spelling added, and nothing else changed. The
// table holds only spellings checked against each harness's own skills docs on
// 26 Nov 2026; a harness with no checked spelling for a request gets the base.
// Nothing here varies by model: a harness can run any model.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const frontmatter = (text) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";

// What the skill asks for.
function requests(text) {
  const fm = frontmatter(text);
  const meta = /^metadata:\s*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(`${fm}\n`)?.[1] ?? "";
  // The value of a key: quoted, or bare up to a trailing "# comment".
  const value = (key) => {
    const raw = new RegExp(`^[ \\t]+${key}:[ \\t]*(.*)$`, "m").exec(meta)?.[1]?.trim();
    if (raw === undefined) return undefined;
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    return quoted ? quoted[2] : raw.replace(/\s+#.*$/, "").trim();
  };
  return { explicit: value("sk-invocation") === "explicit", paths: value("sk-paths") };
}

// A frontmatter line added to SKILL.md, unless the skill already carries that field.
const field = (name, value) => (dir) => {
  const file = join(dir, "SKILL.md");
  const text = readFileSync(file, "utf8");
  if (new RegExp(`^${name}:`, "m").test(frontmatter(text))) return;
  writeFileSync(file, text.replace(/^---\r?\n/, (open) => `${open}${name}: ${value}\n`));
};

// Codex reads invocation policy from agents/openai.yaml beside SKILL.md.
const codexPolicy = (dir) => {
  const file = join(dir, "agents", "openai.yaml");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (/allow_implicit_invocation/.test(text)) return;
  mkdirSync(dirname(file), { recursive: true });
  // Under the policy the file already has, or in a new one.
  const policy = /^policy:[ \t]*\r?\n/m;
  const next = policy.test(text)
    ? text.replace(policy, (line) => `${line}  allow_implicit_invocation: false\n`)
    : `${text}${text && !text.endsWith("\n") ? "\n" : ""}policy:\n  allow_implicit_invocation: false\n`;
  writeFileSync(file, next);
};

const noModel = field("disable-model-invocation", "true");
const SPELLINGS = {
  claude: { explicit: noModel },
  cursor: { explicit: noModel, paths: (value) => field("paths", JSON.stringify(value)) },
  opencode: { explicit: noModel },
  codex: { explicit: codexPolicy },
};

// What `agent` needs changed in the skill at `dir`, or undefined when the base serves as it is.
export function adaptation(agent, dir) {
  const file = join(dir, "SKILL.md");
  if (!existsSync(file)) return undefined;
  const asks = requests(readFileSync(file, "utf8"));
  const table = SPELLINGS[agent] ?? {};
  const steps = [];
  // Wording for one model family never reaches an agent's folder: every one
  // of them is a folder Cursor also reads, and Cursor runs any model.
  if (existsSync(join(dir, "overlays"))) steps.push(["base-only", (copy) => rmSync(join(copy, "overlays"), { recursive: true, force: true })]);
  if (asks.explicit && table.explicit) steps.push(["explicit", table.explicit]);
  if (asks.paths && table.paths) steps.push(["paths", table.paths(asks.paths)]);
  return steps.length > 0 ? { id: steps.map(([name]) => name).join("+"), steps: steps.map(([, run]) => run) } : undefined;
}

// Writes the harness's copy: the skill's files, the changes, and a note of
// which version of the skill it was made from. Built beside the target and
// swapped in, so an agent never reads half a copy.
export function materialize({ from, dir, change, digest, skill, agent }) {
  const staged = `${dir}.tmp-${process.pid}`;
  rmSync(staged, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  cpSync(from, staged, { recursive: true, dereference: true, filter: (path) => !/[\\/]\.git$/.test(path) });
  for (const step of change.steps) step(staged);
  writeFileSync(join(staged, ".sk-adapted.json"), `${JSON.stringify({ skill, agent, change: change.id, digest })}\n`);
  rmSync(dir, { recursive: true, force: true });
  renameSync(staged, dir);
}
