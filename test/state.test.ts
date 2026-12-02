// Run: npm test
// state.json holds one section per writer; each change leaves the others as they were.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("each section of state.json changes alone, entries come and go, and the file goes with its last section", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sk-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.SK_STATE = dir;
  return import("../src/state.ts").then(({ readState, writeState, writeStateEntry, readStateEntry, statePath }) => {
    writeState("setup", { installedAt: "x" });
    writeState("sync", { links: [{ path: "/a", target: "/b" }] });
    writeStateEntry("hooks", "h1", { file: "/f" });
    assert.deepEqual(readState("setup"), { installedAt: "x" });
    assert.deepEqual(readStateEntry("hooks", "h1"), { file: "/f" });
    writeState("sync", undefined);
    assert.equal(readState("sync"), undefined);
    assert.deepEqual(readState("setup"), { installedAt: "x" });
    writeStateEntry("hooks", "h1", undefined);
    assert.equal(readState("hooks"), undefined);
    assert.equal(existsSync(statePath() + ".lock"), false);
    writeState("setup", undefined);
    assert.equal(existsSync(statePath()), false);
  });
});

test("writers in separate processes at once do not lose each other's sections", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sk-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const state = new URL("../src/state.ts", import.meta.url).href;
  const script = (section: string) => `const { writeStateEntry } = await import(${JSON.stringify(state)}); for (let i = 0; i < 40; i++) writeStateEntry("hooks", "${section}-" + i, { i });`;
  // Started together, so their writes interleave.
  const runs = ["a", "b", "c"].map((name) => new Promise<number | null>((done) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", script(name)], { env: { ...process.env, SK_STATE: dir }, stdio: "inherit" });
    child.on("exit", done);
  }));
  return Promise.all(runs).then((codes) => {
    assert.deepEqual(codes, [0, 0, 0]);
    const hooks = JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).hooks;
    assert.equal(Object.keys(hooks).length, 120);
  });
});
