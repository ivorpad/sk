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

// A writer killed with the lock held, then many writers at once: the old lock file let two of
// them in after the stale limit and lost writes (4 of 40 runs). Nothing may be lost or stuck.
test("a writer killed while holding the lock neither blocks the next writers nor lets two in at once", async (t) => {
  const state = new URL("../src/state.ts", import.meta.url).href;
  for (let round = 0; round < 5; round++) {
    const dir = mkdtempSync(join(tmpdir(), "sk-state-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const env = { ...process.env, SK_STATE: dir };
    const spinner = spawn(process.execPath, ["--input-type=module", "-e",
      `const { writeStateEntry } = await import(${JSON.stringify(state)}); for (let i = 0; ; i++) writeStateEntry("setup", "spin", i);`], { env, stdio: "inherit" });
    await new Promise((ok) => setTimeout(ok, 300 + round * 37));
    spinner.kill("SIGKILL");
    await new Promise((ok) => spinner.on("exit", ok));
    const startAt = Date.now() + 300;
    const writers = Array.from({ length: 8 }, (_, i) => new Promise<number | null>((done) => {
      const child = spawn(process.execPath, ["--input-type=module", "-e",
        `const { writeStateEntry } = await import(${JSON.stringify(state)}); while (Date.now() < ${startAt}) {} writeStateEntry("hooks", "w${i}", ${i});`], { env, stdio: "inherit" });
      child.on("exit", done);
    }));
    assert.deepEqual(await Promise.all(writers), [0, 0, 0, 0, 0, 0, 0, 0]);
    const hooks = JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).hooks;
    assert.equal(Object.keys(hooks).length, 8);
  }
});
