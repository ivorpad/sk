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
// The pinned yaml parser.
import { isAlias, isMap, isNode, isScalar, parseDocument, type Document } from "yaml";
/*! Bundled yaml license
Copyright Eemeli Aro <eemeli@gmail.com>

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/

type Step = (dir: string) => void;
// What a harness needs changed in a skill: the steps to run on a copy, and a
// check that an existing copy is still the one these steps make.
export type Adaptation = { id: string; steps: Step[]; current?: (copy: string) => boolean };
export type Materialize = { from: string; dir: string; change: Adaptation; digest: string; skill: string; agent: string };
type Spellings = { explicit?: Step; paths?: (value: string) => Step };

const frontmatter = (text: string) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";

// What the skill asks for.
function requests(text: string) {
  const fm = frontmatter(text);
  const meta = /^metadata:\s*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(`${fm}\n`)?.[1] ?? "";
  // The value of a key: quoted, or bare up to a trailing "# comment".
  const value = (key: string) => {
    const raw = new RegExp(`^[ \\t]+${key}:[ \\t]*(.*)$`, "m").exec(meta)?.[1]?.trim();
    if (raw === undefined) return undefined;
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    return quoted ? quoted[2] : raw.replace(/\s+#.*$/, "").trim();
  };
  return { explicit: value("sk-invocation") === "explicit", paths: value("sk-paths") };
}

// A frontmatter line added to SKILL.md, unless the skill already carries that field.
const field = (name: string, value: string): Step => (dir) => {
  const file = join(dir, "SKILL.md");
  const text = readFileSync(file, "utf8");
  if (new RegExp(`^${name}:`, "m").test(frontmatter(text))) return;
  writeFileSync(file, text.replace(/^---\r?\n/, (open) => `${open}${name}: ${value}\n`));
};

// Codex reads invocation policy from agents/openai.yaml beside SKILL.md.
const policyFile = (dir: string) => join(dir, "agents", "openai.yaml");
function codexPolicy(dir: string, explicit: boolean) {
  const file = policyFile(dir);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const doc: Document = parseDocument(text);
  try {
    if (doc.errors.length) throw doc.errors[0];
    const root = doc.toJS({ mapAsMap: true });
    const empty = !doc.contents || (root === null && isScalar(doc.contents) && doc.contents.source === "");
    if (!empty && !(root instanceof Map)) throw Error("expected a root mapping");
    const flag = "allow_implicit_invocation";
    const policy = root?.get("policy");
    if (root?.has("policy") && !(policy instanceof Map)) throw Error("policy must be a mapping");
    const misplaced = () => Error(flag + " belongs at policy." + flag);
    if (root?.has(flag)) throw misplaced();
    const nested = [...(root ?? [])].filter(([key]) => key !== "policy").map(([, value]) => value);
    for (const [key, value] of policy ?? []) {
      if (key !== flag) nested.push(value);
    }
    const seen = new Set();
    while (nested.length) {
      const node = nested.pop();
      if (!(node instanceof Map || Array.isArray(node)) || seen.has(node)) continue;
      seen.add(node);
      if (node instanceof Map && node.has(flag)) throw misplaced();
      for (const child of node.values()) nested.push(child);
    }
    if (policy?.has(flag)) {
      if (typeof policy.get(flag) !== "boolean") throw Error("policy." + flag + " must be a boolean");
      return;
    }
    if (!explicit) return;
    const node = doc.get("policy", true);
    if (isAlias(node) || (isNode(node) && node.anchor) || (policy && !node)) {
      // Detach shared YAML nodes so adding the flag cannot change another field.
      const updated = new Map([[flag, false], ...policy]);
      doc.contents = doc.createNode(new Map(root).set("policy", updated));
    } else if (isMap(node)) {
      node.items.unshift(doc.createPair(flag, false));
    } else {
      if (empty && doc.contents) doc.contents = doc.createNode({});
      doc.setIn(["policy", flag], false);
    }
    return doc.toString();
  } catch (error) {
    throw Error(file + ": " + (error instanceof Error ? error.message : String(error)), { cause: error });
  }
}

const noModel = field("disable-model-invocation", "true");
const SPELLINGS: Record<string, Spellings | undefined> = {
  claude: { explicit: noModel },
  cursor: { explicit: noModel, paths: (value: string) => field("paths", JSON.stringify(value)) },
  opencode: { explicit: noModel },
  copilot: { explicit: noModel },
  grok: { explicit: noModel },
  // Pi follows the Agent Skills field and still offers the skill as /skill:<name>.
  pi: { explicit: noModel },
};

// What `agent` needs changed in the skill at `dir`, or undefined when the base serves as it is.
export function adaptation(agent: string, dir: string, name?: string): Adaptation | undefined {
  const file = join(dir, "SKILL.md");
  if (!existsSync(file)) return undefined;
  const source = readFileSync(file, "utf8");
  const asks = requests(source);
  const table = SPELLINGS[agent] ?? {};
  const steps: [string, Step][] = [];
  // Wording for one model family never reaches an agent's folder: every one
  // of them is a folder Cursor also reads, and Cursor runs any model.
  if (existsSync(join(dir, "overlays"))) steps.push(["base-only", (copy) => rmSync(join(copy, "overlays"), { recursive: true, force: true })]);
  let current: Adaptation["current"];
  if (agent === "codex") {
    const next = codexPolicy(dir, asks.explicit);
    if (asks.explicit) steps.push(["explicit", copy => {
      if (next === undefined) return;
      mkdirSync(dirname(policyFile(copy)), { recursive: true });
      writeFileSync(policyFile(copy), next);
    }]);
    // Rebuild copies made by the old text-based adapter even if the source digest matches.
    if (next !== undefined) current = copy => existsSync(policyFile(copy)) && readFileSync(policyFile(copy), "utf8") === next;
  }
  if (asks.explicit && table.explicit) steps.push(["explicit", table.explicit]);
  if (asks.paths && table.paths) steps.push(["paths", table.paths(asks.paths)]);
  if (name) {
    const fm = frontmatter(source);
    const line = /^name:[^\r\n]*(?:\r?\n[ \t]+[^\r\n]*)*/m;
    const field = "name: " + JSON.stringify(name);
    if (![name, JSON.stringify(name), "'" + name + "'"].includes(line.exec(fm)?.[0].slice(5).trim() ?? "")) {
      steps.push(["name=" + name, copy => {
        const path = join(copy, "SKILL.md");
        const text = readFileSync(path, "utf8");
        const header = /^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/.exec(text)?.[0];
        const updated = header ? (line.test(header) ? header.replace(line, field) : header.replace(/^---/, "---\n" + field)) : "---\n" + field + "\n---\n";
        writeFileSync(path, updated + text.slice(header?.length ?? 0));
      }]);
    }
  }
  return steps.length > 0 ? { id: steps.map(([name]) => name).join("+"), steps: steps.map(([, run]) => run), current } : undefined;
}

// Writes the harness's copy: the skill's files, the changes, and a note of
// which version of the skill it was made from. Built beside the target and
// swapped in, so an agent never reads half a copy.
export function materialize({ from, dir, change, digest, skill, agent }: Materialize) {
  const staged = `${dir}.tmp-${process.pid}`;
  rmSync(staged, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  cpSync(from, staged, { recursive: true, dereference: true, filter: (path) => !/[\\/]\.git$/.test(path) });
  for (const step of change.steps) step(staged);
  writeFileSync(join(staged, ".sk-adapted.json"), `${JSON.stringify({ skill, agent, change: change.id, digest })}\n`);
  rmSync(dir, { recursive: true, force: true });
  renameSync(staged, dir);
}
