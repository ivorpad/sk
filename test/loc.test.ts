// Run: npm test
// No source file passes 500 lines. The files that already had, listed in
// loc-baseline.json, may only shrink: lower a file's number when a split
// brings it down, and drop it once it is under 500. The same rule runs before
// each commit in .githooks/pre-commit (git config core.hooksPath .githooks).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const LIMIT = 500;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const baseline: Record<string, number> = JSON.parse(readFileSync(join(root, "test", "loc-baseline.json"), "utf8"));

test("no source file is over 500 lines, and none already over it grows", () => {
  const listed = spawnSync("git", ["ls-files", "src", "test", "scripts"], { cwd: root, encoding: "utf8" });
  assert.equal(listed.status, 0, listed.stderr);
  const files = listed.stdout.split("\n").filter((f) => /\.(ts|mts|cts|js|mjs|cjs|sh|py)$/.test(f) && !/(^|\/)vendor\/|\.d\.ts$/.test(f));
  const problems: string[] = [];
  for (const file of files) {
    let lines: number;
    try {
      lines = readFileSync(join(root, file), "utf8").split("\n").length - 1;
    } catch {
      continue; // listed by git but deleted in the working tree
    }
    const allowed = baseline[file];
    if (allowed === undefined && lines > LIMIT) problems.push(`${file} is ${lines} lines, over ${LIMIT}: split it`);
    else if (allowed !== undefined && lines > allowed) problems.push(`${file} grew to ${lines} lines from ${allowed}: split it instead`);
    else if (allowed !== undefined && lines < allowed) problems.push(`${file} shrank to ${lines} lines: set it to ${lines} in test/loc-baseline.json${lines <= LIMIT ? ", or drop it, since it is under the limit" : ""}`);
  }
  for (const file of Object.keys(baseline)) if (!files.includes(file)) problems.push(`${file} is in test/loc-baseline.json but no longer exists: drop it`);
  assert.deepEqual(problems, []);
});
