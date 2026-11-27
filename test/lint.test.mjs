// Run: npm test
// One skill that passes every rule, then one change per rule that must fail it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "sk", "scripts", "sk.mjs");

const GOOD = `---
name: release-notes
description: Writes release notes from merged pull requests. Use when the user asks for release notes or a changelog entry.
metadata:
  sk-invocation: explicit
---

# Release notes

1. List the merged pull requests since the last tag with \`scripts/merged.sh\`.
2. Group them by area and write one line each, because readers scan by area.
3. Check the result: run \`scripts/validate.sh notes.md\` and expect "ok".

Read references/style.md when a pull request has no clear area.

Done when \`scripts/validate.sh\` prints "ok" and the file is saved. Ask before publishing.

| If this fails | Do this |
|---|---|
| No tag found | Ask the user for the starting commit |
| validate.sh reports a missing area | Add the area and run it again |
`;

function world(skill = GOOD, extra = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-lint-")));
  const dir = join(root, "library", "writing", "release-notes");
  mkdirSync(join(dir, "references"), { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), skill);
  writeFileSync(join(dir, "references", "style.md"), "Covers tone for release notes. Applies when a line reads badly.\n");
  for (const [file, text] of Object.entries(extra)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  const run = (...args) => spawnSync(process.execPath, [SK, "lint", ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: join(root, "home"), SKILLS_HOME: join(root, "library") } });
  return { root, dir, run };
}

const rules = (run) => [...new Set(JSON.parse(run.stdout).results.flatMap((r) => r.findings.map((f) => f.rule)))].sort();

test("a skill written to the rules passes with nothing to report", () => {
  const w = world();
  const run = w.run(w.dir);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /1 skill\(s\): 1 pass, 0 error\(s\), 0 warning\(s\)/);
  assert.deepEqual(rules(w.run(w.dir, "--json")), []);
});

const BREAKS = [
  ["description", (s) => s.replace("Use when the user asks for release notes or a changelog entry.", "Handy.")],
  ["description", (s) => s.replace("description: Writes", `description: ${"Writes notes. ".repeat(90)}Use when asked. Writes`)],
  ["frontmatter", (s) => s.replace(/^---[\s\S]*?---\n/, "")],
  ["name", (s) => s.replace("name: release-notes", "name: Release Notes")],
  ["length", (s) => s + "\nmore\n".repeat(260)],
  ["shouting", (s) => s.replace("Group them by area", "You MUST group them by area")],
  ["shouting", (s) => s.replace("Group them by area", "CRITICAL: group them by area")],
  ["shouting", (s) => s.replace("Group them by area", "DO THIS EVERY TIME and group them by area")],
  ["reasoning-scaffold", (s) => s.replace("# Release notes", "# Release notes\n\nThink step by step before you write.")],
  ["done", (s) => s.replace(/Done when .*\n/, "")],
  ["steps", (s) => s.replace(/^\d\. /gm, "- ")],
  ["steps", (s) => s.replace("3. Check the result: run", "3. Then run").replace(' and expect "ok"', "").replace(/Done when .*\n/, "Done when the file is saved.\n")],
  ["recovery-table", (s) => s.replace(/\| If this fails[\s\S]*$/, "")],
  ["reference-eager", (s) => s.replace("Read references/style.md when a pull request has no clear area.", "Read all reference files first.")],
  ["shouting", (s) => s.replace("Group them by area", "You are REQUIRED to STOP here. WARNING: this is URGENT. Group them by area")],
  ["recovery-table", (s) => s.replace("| If this fails | Do this |", "| When to read | Document |")],
  ["done", (s) => s.replace(/Done when .*\n/, "The download is done, check the docs.\n")],
  ["steps", (s) => s.replace(/3\. Check the result.*\n/, "3. Save the file.\n\nLater you might check the docs.\n")],
];

for (const [rule, change] of BREAKS) {
  test(`${rule}: fails when ${change.toString().slice(7, 70).replace(/\s+/g, " ")}`, () => {
    const w = world(change(GOOD));
    const run = w.run(w.dir, "--json");
    assert.equal(run.status, 1);
    assert.ok(rules(run).includes(rule), `${rules(run)}`);
  });
}

test("files that break a rule: .mcp.json, overlays, and a reference file that links to another", () => {
  for (const [rule, extra] of [
    ["mcp-json", { ".mcp.json": "{}" }],
    ["overlays", { "overlays/claude.md": "Be brief." }],
    ["reference-depth", { "references/style.md": "See [the long guide](deep/guide.md) for more.\n" }],
    ["reference-depth", { "references/deep/er/guide.md": "Deep.\n", "SKILL.md": GOOD.replace("Read references/style.md when", "Read references/deep/er/guide.md or references/style.md when") }],
  ]) {
    const w = world(GOOD, extra);
    const run = w.run(w.dir, "--json");
    assert.equal(run.status, 1, rule);
    assert.deepEqual(rules(run), [rule]);
  }
});

test("warnings do not fail a run unless --strict, and wording inside code is not read as wording", () => {
  const warned = GOOD.replace("metadata:", "disable-model-invocation: true\nmetadata:").replace("Group them by area", "Never drop a pull request. Group them by area");
  const w = world(warned + "\n```sh\nexport MUST_HAVE=1 # NEVER EVER DO THIS\n```\nSet `ALWAYS_ON` to 1. It speaks HTTP, SSE, RPC and JSON.\n");
  const run = w.run(w.dir, "--json");
  assert.equal(run.status, 0, run.stdout);
  assert.deepEqual(rules(run), ["bare-never", "harness-fields"]);
  assert.equal(w.run(w.dir, "--strict").status, 1);
});

test("steps written as \"Step N\" or \"N.\" headings count, with the check anywhere under one, and a description may say \"should be used when\"", () => {
  const headed = GOOD.replace(/^1\. .*\n2\. .*\n3\. (.*)\n/m, "## Step 1: List\n\nList the merged pull requests.\n\n## Step 2: Write\n\nGroup them by area.\n\n$1\n\n## After\n");
  assert.match(headed, /## Step 2/);
  const w = world(headed.replace("Use when the user asks", "This skill should be used when the user asks"));
  assert.deepEqual(rules(w.run(w.dir, "--json")), []);
  const unchecked = world(headed.replace(/Check the result.*\n/, "Save it.\n").replace(/Done when .*\n/, "Done when the file is saved.\n"));
  assert.deepEqual(rules(unchecked.run(unchecked.dir, "--json")), ["steps"]);
  const one = world(headed.replace("## Step 2: Write", "## Write"));
  assert.deepEqual(rules(one.run(one.dir, "--json")), ["steps"]);
  // Not steps: one numbered heading over a list, year headings, a check that is only in the table, a bare "used for".
  const lone = world(headed.replace("## Step 2: Write", "## Write").replace("Group them by area.", "1. Group them by area."));
  assert.deepEqual(rules(lone.run(lone.dir, "--json")), ["steps"]);
  const years = world(headed.replace("## Step 1: List", "## 2025. A year").replace("## Step 2: Write", "## 2026. Another year"));
  assert.deepEqual(rules(years.run(years.dir, "--json")), ["steps"]);
  const tabled = world(headed.replace(/Check the result.*\n/, "Save it.\n").replace("\n## After\n", "").replace("| No tag found | Ask the user", "| No tag found | Check the tag and ask the user"));
  assert.deepEqual(rules(tabled.run(tabled.dir, "--json")), ["steps"]);
  const used = world(GOOD.replace("Use when the user asks for release notes or a changelog entry.", "A library commonly used for release notes."));
  assert.deepEqual(rules(used.run(used.dir, "--json")), ["description"]);
  const plain = world(headed.replace("## Step 1: List", "### 1. List").replace("## Step 2: Write", "### 2. Write"));
  assert.deepEqual(rules(plain.run(plain.dir, "--json")), []);
});

test("lint takes a library folder, a skill name, and --all, and says so when nothing matches", () => {
  const w = world();
  assert.match(w.run(join(w.root, "library")).stdout, /1 skill\(s\): 1 pass/);
  assert.match(w.run("release-notes").stdout, /1 skill\(s\): 1 pass/);
  assert.match(w.run("--all").stdout, /1 skill\(s\): 1 pass/);
  const none = w.run("no-such-skill");
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no skill at or named no-such-skill/);
  assert.equal(w.run("--fix").status, 2);
});

test("a skill marked as reference material is not asked for steps, a done line or a recovery table, and is still held to the rest", () => {
  const guide = `---
name: release-notes
description: Guide to the release notes format. Use when writing or reviewing release notes.
metadata:
  sk-kind: reference
---

# Release notes format

Each line names one change. Group lines by area, because readers scan by area.
`;
  const w = world(guide);
  assert.deepEqual(rules(w.run(w.dir, "--json")), []);
  assert.equal(w.run(w.dir).status, 0);
  const loud = world(guide.replace("Each line names one change.", "You MUST name one change per line."));
  assert.deepEqual(rules(loud.run(loud.dir, "--json")), ["shouting"]);
  const unmarked = world(guide.replace("metadata:\n  sk-kind: reference\n", ""));
  assert.deepEqual(rules(unmarked.run(unmarked.dir, "--json")), ["done", "recovery-table", "steps"]);
});
