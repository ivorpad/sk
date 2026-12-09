import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const skill = (name: string) => `---\nname: ${name}\ndescription: The ${name} notes.\n---\n`;
function put(root: string, path: string, text: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-source-test-")));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, "home"), library = join(root, "library"), repo = join(root, "team"), folder = join(root, "work");
  const env = {
    HOME: home, SK_HOME: join(home, ".sk"), SKILLS_HOME: library, PATH: process.env.PATH,
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", SK_CLAUDE_BIN: "/usr/bin/false",
  };
  for (const agent of [".codex", ".cursor", ".copilot", ".config/opencode"]) mkdirSync(join(home, agent), { recursive: true });
  put(library, "own/note/SKILL.md", skill("note"));
  put(folder, "ops/deploy/SKILL.md", skill("deploy"));
  put(repo, "teach/kit/SKILL.md", skill("kit"));
  put(home, ".sk/config.json", JSON.stringify({ version: 1, skills: {}, menu: true, agents: ["codex", "cursor", "copilot", "opencode"], telemetry: { local: true } }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" });
  git("init", "-qb", "main");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "fixture", "--allow-empty");
  git("add", "-A");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "skills");
  function sk(args: string[], input = "") {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: home, env, encoding: "utf8", input });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  function ok(args: string[]) {
    const result = sk(args);
    assert.equal(result.status, 0, result.output);
    return result.output;
  }
  // Every entry file under the agents' folders that is a skill of this source,
  // by its menu name (team:kit, team-kit) or its plugin folder (Codex's team/).
  function menus(source: string) {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.isFile() && (readFileSync(path, "utf8").includes(source + ":") || new RegExp(`[/:]${source}[-/:]`).test(path.slice(home.length)))) hits.push(path.slice(home.length + 1));
      }
    };
    for (const agent of [".codex", ".cursor", ".copilot", ".config"]) walk(join(home, agent));
    return hits.sort();
  }
  return { root, home, library, repo, folder, env, sk, ok, menus };
}

test("a source added with sk source add is in every agent's menu, and remove takes all of it out", (t) => {
  const f = fixture(t);
  assert.match(f.ok(["source", "add", "team", "--repo", f.repo, "--ref", "main"]), /Added source team/);
  assert.match(f.ok(["source", "add", "work", "--dir", f.folder]), /Added source work/);
  // The same source again changes nothing, and another one under a taken name is refused.
  f.ok(["source", "add", "work", "--dir", f.folder]);
  assert.match(f.sk(["source", "add", "work", "--dir", f.library]).output, /already exists/);

  const listed = f.ok(["source", "list"]);
  assert.match(listed, /^team\t1 skills\t.*#main$/m);
  assert.match(listed, /^work\t1 skills\t/m);
  assert.match(listed, /^library\t1 skills\t/m);
  for (const agent of [".codex/", ".cursor/", ".copilot/", ".config/opencode/"]) {
    assert.ok(f.menus("team").some(p => p.startsWith(agent)), `team in ${agent}: ${f.menus("team")}`);
    assert.ok(f.menus("work").some(p => p.startsWith(agent)), `work in ${agent}`);
  }
  const checkouts = join(f.home, ".sk/sources");
  assert.equal(readdirSync(checkouts).length, 1);

  assert.match(f.ok(["source", "remove", "team"]), /Removed source team/);
  assert.deepEqual(f.menus("team"), []);
  assert.ok(f.menus("work").length > 0, "the other source stays");
  assert.deepEqual(readdirSync(checkouts), [], "the checkout sk made is deleted");
  assert.ok(existsSync(join(f.repo, "teach/kit/SKILL.md")), "the repository itself is left alone");

  f.ok(["source", "remove", "work"]);
  assert.deepEqual(f.menus("work"), []);
  assert.ok(existsSync(join(f.folder, "ops/deploy/SKILL.md")), "the folder itself is left alone");
  const manifest = JSON.parse(readFileSync(join(f.home, ".sk/config.json"), "utf8"));
  assert.equal(manifest.sources, undefined);
  assert.match(f.ok(["source", "list"]), /^library\t1 skills\t/);

  assert.match(f.sk(["source", "remove", "work"]).output, /no source named work/);
  assert.match(f.sk(["source", "remove", "library"]).output, /your own skills folder/);
  assert.match(f.sk(["source", "add", "Bad Name", "--dir", f.folder]).output, /usage: source/);
});

test("removing a source takes the skills chosen from it out of the manifest", (t) => {
  const f = fixture(t);
  f.ok(["source", "add", "work", "--dir", f.folder]);
  f.ok(["add", "work:ops:deploy"]);
  f.ok(["add", "own:note"]);
  f.ok(["source", "remove", "work"]);
  const manifest = JSON.parse(readFileSync(join(f.home, ".sk/config.json"), "utf8"));
  assert.deepEqual(Object.keys(manifest.skills), ["own:note"]);
});

test("an open MCP session hears list_changed when a source is added or removed", async (t) => {
  const f = fixture(t);
  const server = spawn(process.execPath, [cli, "mcp"], { cwd: f.home, env: f.env, stdio: ["pipe", "pipe", "inherit"] });
  t.after(() => server.kill());
  let out = "";
  server.stdout.on("data", (chunk) => (out += chunk));
  const send = (msg: object) => server.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
  const until = async (pattern: RegExp, from = 0) => {
    for (let waited = 0; waited < 15_000; waited += 100) {
      if (pattern.test(out.slice(from))) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail(`no ${pattern} in ${out.slice(from)}`);
  };
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  await until(/"id":1/);
  // The server reads the folder list once at start: let it, before the source changes.
  await new Promise((r) => setTimeout(r, 500));
  let mark = out.length;
  f.ok(["source", "add", "work", "--dir", f.folder]);
  await until(/prompts\/list_changed/, mark);
  send({ id: 2, method: "prompts/list" });
  await until(/"id":2/, mark);
  assert.match(out.slice(mark), /"name":"work:ops:deploy"/);

  mark = out.length;
  f.ok(["source", "remove", "work"]);
  await until(/prompts\/list_changed/, mark);
  send({ id: 3, method: "prompts/list" });
  await until(/"id":3/, mark);
  assert.doesNotMatch(out.slice(mark), /work:ops:deploy/);
});

test("usage records about a source's skill name that source", (t) => {
  const f = fixture(t);
  f.ok(["source", "add", "work", "--dir", f.folder]);
  const event = (hook: string, extra: object) => JSON.stringify({ hook_event_name: hook, session_id: "s1", cwd: f.home, ...extra });
  for (const [hook, extra] of [
    ["SessionStart", {}],
    ["UserPromptSubmit", { prompt: "deploy it" }],
    ["PreToolUse", { tool_name: "Skill", tool_input: { skill: "work:ops:deploy" }, tool_use_id: "c1" }],
    ["PostToolUse", { tool_name: "Skill", tool_input: { skill: "work:ops:deploy" }, tool_use_id: "c1", tool_response: { success: true } }],
    ["Stop", {}],
    ["SessionEnd", {}],
  ] as const) {
    const result = f.sk(["hook", "claude"], event(hook, extra));
    assert.equal(result.status, 0, result.output);
  }
  const rows = readFileSync(join(f.home, ".sk/usage.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const about = rows.filter((r) => r.skill === "work:ops:deploy");
  assert.ok(about.length > 0, JSON.stringify(rows));
  assert.deepEqual([...new Set(about.map((r) => r.source))], ["work"], JSON.stringify(about));

  // Without a terminal to ask in, removing the source keeps its records and says where they are.
  assert.match(f.ok(["source", "remove", "work"]), new RegExp(`Kept ${about.length} usage records about work's skills in .*usage\\.jsonl`));
  assert.equal(readFileSync(join(f.home, ".sk/usage.jsonl"), "utf8").trim().split("\n").length, rows.length);
});
