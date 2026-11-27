import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readUsage, skillStats, formatStats } from "../src/stats.mjs";

const fixture = fileURLToPath(new URL("./fixtures/stats-live.jsonl", import.meta.url));
const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
const day = "2026-11-27";
test("recorded loads in four real clients retain their distinct counters and outcomes", async () => {
  const { rows } = await readUsage(fixture);
  // Use the local calendar date of the recorded session regardless of runner zone.
  const date = new Date(rows[0].ts);
  const localDay = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  const report = skillStats(rows, { day: localDay });
  const { claude, cursor, opencode } = report.skills.find((g) => g.skill === "probe-skill").agents;
  const codex = report.skills.find((g) => g.skill === "single-load").agents.codex;
  assert.deepEqual(opencode.cost, { mean: 0, samples: 1, readingRecords: 2 });
  assert.equal(opencode.context.mean, 10551 + 2304 - 448);
  assert.equal(codex.context.mean, 22080); // request deltas, cached tokens included
  for (const m of [claude, cursor, codex]) assert.equal(m.cost.mean, null);
  assert.equal(claude.context.mean, null);
  assert.equal(cursor.context.mean, null);
  assert.equal(claude.latency.medianMs, 6303);
  assert.equal(cursor.latency.p90Ms, 20189);
  for (const m of [claude, cursor, opencode, codex]) {
    assert.equal(m.errors.failures, 1);
    assert.equal(m.usage.invocations, 1);
    assert.equal(m.usage.sessions, 1);
  }
  assert.deepEqual(codex.tools.counts, { Bash: 2 }); // initial SKILL.md read is the load
  assert.deepEqual(opencode.tools.counts, { shell: 3 });
  assert.deepEqual(claude.models.counts, { "claude-haiku-5-5": 1 });
  assert.equal(claude.versions.loadRecords, 1);
});
test("a mixed log through the CLI covers the daily measures, rolling boundary and incomplete records", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "stats-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, SK_STATE: dir, SK_MANIFEST: join(dir, "no-manifest.json"), TZ: "UTC" };
  const run = (...args) => execFileSync(process.execPath, [cli, "stats", ...args], { env, encoding: "utf8" });
  const base = { agent: "opencode", session: "s", prompt: "one", model: "m" };
  const rows = [];
  const event = (at, kind, fields = {}) => rows.push({ ...base, ts: at, event: kind, ...fields });
  for (const date of ["2026-10-30", "2026-10-31", "2026-11-20"])
    event(date + "T12:00:00Z", undefined, { skill: "a", path: "cat/a", session: date });
  const timed = (sec, kind, f) => event(day + "T12:00:" + String(sec).padStart(2, "0") + "Z", kind, f);
  const load = { skill: "a", path: "cat/a", trigger: "user", version: "abc" };
  timed(0, "reading", { basis: "total", cost: 2, input: 10 });
  timed(1, "skill", load);
  timed(2, "skill", { skill: "b", version: "b1" });
  timed(3, "tool", { tool: "Read", outcome: "success" });
  timed(4, "reading", { basis: "total", cost: 5, input: 70 });
  timed(5, "tool", { tool: "Edit", outcome: "failure" });
  timed(6, "verdict", { ...load, verdict: "used-shipped" });
  timed(8, "turn-end", {});
  timed(9, "prompt", { prompt: "two" });
  timed(10, "skill", { ...load, prompt: "two", trigger: "agent", version: "def" });
  timed(11, "tool", { prompt: "two", tool: "Read", outcome: "unknown" });
  timed(12, "reading", { prompt: "two", basis: "total", cost: 7, input: 100 });
  timed(18, "turn-end", { prompt: "two" });
  timed(19, "install", { agent: "sk", session: null, skill: "a", action: "add" });
  timed(20, "install", { agent: "sk", session: null, skill: "a", action: "remove" });
  // A concurrent harness can use the same native session id.
  timed(21, "reading", { agent: "claude", basis: "total", cost: 999, input: 999 });
  writeFileSync(
    join(dir, "usage.jsonl"),
    [...rows.slice(0, 6), ...rows.slice(6).reverse()].map((r) => JSON.stringify(r)).join("\n") + '\n{"ts":',
  );
  const g = JSON.parse(run("cat/a", "--day", day, "--json")).skills[0],
    m = g.agents.opencode;
  assert.deepEqual(m.usage, {
    invocations: 2,
    localProfiles: 1,
    sessions: 1,
    sessionRecords: 2,
    triggers: { agent: 1, user: 1 },
  });
  assert.deepEqual(m.retention, { days: 3, retained: true, loadRecords: 4 });
  assert.deepEqual(m.coUse, { sessions: { b: 1 }, sessionCount: 1 });
  assert.deepEqual(m.cost, { mean: 2.5, samples: 2, readingRecords: 3 });
  assert.equal(m.context.mean, 45);
  assert.deepEqual(m.latency, { medianMs: 6500, p90Ms: 8000, completedLoads: 2 });
  assert.deepEqual(m.errors, { failures: 1, rate: 0.5, knownOutcomes: 2, unknownOutcomes: 1 });
  assert.deepEqual(m.tools.counts, { Edit: 1, Read: 2 });
  assert.deepEqual(m.models.counts, { m: 2 });
  assert.deepEqual(m.versions.counts, { abc: 1, def: 1 });
  assert.deepEqual(g.installs, { adds: 1, removes: 1, records: 2 });
  assert.equal(g.overall.usage.invocations, 2);
  assert.equal(m.scriptVerdicts.counts["used-shipped"], 1);
  const old = JSON.parse(run("a", "--day", "2026-10-31", "--json")).skills[0];
  assert.equal(old.installs.adds, null);
  assert.equal(old.overall.cost.mean, null);
  assert.match(formatStats({ day, dayRecords: 1, skills: [old] }), /unknown USD\/load/);
  assert.notEqual(spawnSync(process.execPath, [cli, "stats", "--day", "2026-02-30"], { env }).status, 0);
  assert.equal(readFileSync(join(dir, "usage.jsonl"), "utf8").endsWith('{"ts":'), true);
});
