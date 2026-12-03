import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundle, strip } from "../src/bundler.ts";

test("bundle inputs list every file pulled in, a re-export-only file and one outside the folder included", async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-bundler-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "skill"));
  writeFileSync(join(root, "skill", "format.ts"), 'export { format } from "../outside.ts";');
  writeFileSync(join(root, "outside.ts"), "export const format = (s: string) => s + '!';");
  const b = await bundle({ contents: `import { format as fn } from "./format.ts"; export default fn;`, resolveDir: join(root, "skill"),
    format: "iife", name: "transformStep" });
  assert.deepEqual(b.inputs.sort(), [join(root, "outside.ts"), join(root, "skill", "format.ts")]);
  assert.equal(new Function(`${b.code}; return transformStep.default("hi");`)(), "hi!");
});

test("a lone TypeScript module exposes its default export at name.default", async () => {
  const b = await bundle({ contents: "export default async (i: { n: number }) => i.n * 2;\nexport const y = 1;",
    lang: "ts", format: "iife", name: "skillModule", alone: true });
  assert.deepEqual(b.exports.sort(), ["default", "y"]);
  assert.equal(await new Function(`${b.code}; return skillModule.default({ n: 21 });`)(), 42);
});

test("strip removes types and leaves imports", async () => {
  const js = await strip('import type { A } from "./a.ts";\nimport { b } from "./b.ts";\nexport const f = (x: A): number => b(x);');
  assert.doesNotMatch(js, /: number|import type/);
  assert.match(js, /from "\.\/b\.ts"/);
});
