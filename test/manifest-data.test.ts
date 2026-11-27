import assert from "node:assert/strict";
import test from "node:test";
import { isTier, manifestSources } from "../src/manifest-data.ts";

test("sources keep legacy names, ref fields and local checkout paths", () => {
  assert.deepEqual(manifestSources({}, "/library"), [{ name: "library", dir: "/library" }]);
  assert.deepEqual(manifestSources({ source: { repo: "example", branch: "main" } }, "/library"), [
    { name: "team", repo: "example", branch: "main" },
  ]);
  const source = { name: "work", repo: "example", dir: "/local", path: "/checkout", ref: "stable", extra: true };
  assert.deepEqual(manifestSources({ sources: [source] }, "/library"), [source]);
  assert.deepEqual(manifestSources({ sources: [], source }, "/library"), []);
  assert.throws(() => manifestSources({ sources: [source, source] }, "/library"), /two sources share a name/);
  assert.throws(() => manifestSources({ sources: [{ name: "work", repo: 1 }] }, "/library"), /source/);
  assert.equal(isTier("always-on"), true);
  assert.equal(isTier("sometimes"), false);
});
