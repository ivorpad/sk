import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { cli, createSetupHome, snapshotTree, writeFile, writeSkill } from "./fixtures/setup-home.mjs";

function success(result) {
  assert.equal(result.status, 0, result.output);
  return result;
}

test("piped fresh setup requires a library choice and leaves every home entry unchanged", t => {
  const fixture = createSetupHome(t);
  const before = snapshotTree(fixture.home);
  const result = fixture.run(["setup"]);
  assert.equal(result.status, 2, result.output);
  for (const choice of ["--adopt", "--empty", "--dir", "--repo"]) assert.ok(result.output.includes(choice), result.output);
  assert.deepEqual(snapshotTree(fixture.home), before);
});

test("piped setup dry runs show a preview without writing a home entry", t => {
  const fixture = createSetupHome(t);
  const before = snapshotTree(fixture.home);
  for (const args of [["setup", "--dry-run"], ["setup", "--empty", "--dry-run"], ["setup", "--adopt", "--dry-run"]]) {
    const result = success(fixture.run(args));
    assert.match(result.output, /library|set up|configure/i);
    assert.deepEqual(snapshotTree(fixture.home), before, args.join(" "));
  }
});

for (const choice of ["--empty", "--yes"]) {
  test(`explicit setup ${choice} succeeds twice with one set of hooks`, t => {
    const fixture = createSetupHome(t);
    success(fixture.run(["setup", choice]));
    const settings = join(fixture.home, ".claude/settings.json");
    const first = readFileSync(settings, "utf8");
    success(fixture.run(["setup", choice]));
    assert.equal(readFileSync(settings, "utf8"), first);
    const { hooks } = JSON.parse(first);
    for (const [event, matchers] of Object.entries(hooks)) {
      const commands = matchers.flatMap(matcher => matcher.hooks ?? []).map(hook => hook.command);
      assert.equal(new Set(commands).size, commands.length, `duplicate hook in ${event}`);
    }
    assert.ok(Object.keys(hooks).includes("SessionStart"));
    success(fixture.run(["uninstall"]));
    success(fixture.run(["uninstall"]));
  });
}

test("missing Git stops init and setup repository choices before any home write", t => {
  for (const command of ["init", "setup"]) {
    const fixture = createSetupHome(t);
    const before = snapshotTree(fixture.home);
    const result = fixture.run([command, "--repo", "https://example.invalid/team.git"]);
    assert.equal(result.status, 2, result.output);
    assert.match(result.output, /git is required for a repository library/i);
    assert.deepEqual(snapshotTree(fixture.home), before, command);
    assert.equal(existsSync(fixture.env.SK_MANIFEST), false);
    writeSkill(fixture.root, "library/pdf", "pdf");
    success(fixture.run([command, "--dir", join(fixture.root, "library")]));
    assert.ok(existsSync(fixture.env.SK_MANIFEST));
  }
});

test("a skills registry outage preserves local search results and exits zero", t => {
  const fixture = createSetupHome(t);
  writeSkill(fixture.home, ".skills/pdf", "pdf", "fixture PDF body");
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.error('npm error code EAI_AGAIN'); process.exit(1);\n`, { mode: 0o755 });
  const result = success(fixture.run(["find", "pdf"]));
  assert.match(result.stdout, /pdf fixture/);
  assert.equal(result.output.split("skills.sh unreachable").length - 1, 1);
  assert.doesNotMatch(result.output, /EAI_AGAIN|npm error/);
  const local = success(fixture.run(["find", "--local", "--json", "pdf"]));
  const parsed = JSON.parse(local.stdout);
  assert.ok(parsed.hits.some(hit => hit.name === "pdf"));
  assert.doesNotMatch(local.output, /unreachable/);
});

test("a cached registry runner distinguishes an empty search from an outage", async t => {
  const fixture = createSetupHome(t);
  writeSkill(fixture.home, ".skills/pdf", "pdf");
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.log('SKILLS\\n\\nNo skills found for "pdf"')\n`, { mode: 0o755 });
  let status = 200;
  const server = createServer((request, response) => {
    assert.equal(request.url, "/api/search?q=pdf");
    response.writeHead(status).end(JSON.stringify({ skills: [] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  for (status of [200, 503]) {
    const env = { ...fixture.env, SKILLS_API_URL: "http://127.0.0.1:" + server.address().port };
    const child = spawn(process.execPath, [cli, "find", "pdf"], { cwd: fixture.project, env });
    const closed = once(child, "close");
    let output = "";
    child.stdout.on("data", bytes => { output += bytes; });
    child.stderr.on("data", bytes => { output += bytes; });
    child.stdin.end();
    assert.equal((await closed)[0], 0);
    assert.match(output, /pdf fixture/);
    assert.equal(output.includes("No skills found"), status === 200);
    assert.equal(output.split("skills.sh unreachable").length - 1, status === 503 ? 1 : 0);
  }
});

test("a registry command failure keeps a nonzero exit and its diagnostic", t => {
  const fixture = createSetupHome(t);
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.error('fixture registry invocation failed'); process.exit(7);\n`, { mode: 0o755 });
  const result = fixture.run(["find", "pdf"]);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /fixture registry invocation failed/);
});

test("top-level help exits zero and teaches the six common actions", t => {
  const fixture = createSetupHome(t);
  const result = success(fixture.run(["--help"]));
  for (const action of ["setup", "find", "use", "add", "codemode add", "run"]) assert.ok(result.stdout.includes(action), result.output);
  assert.equal(result.stderr, "");
});

test("doctor on an empty machine explains which agents it searched for", t => {
  const fixture = createSetupHome(t, { agents: [] });
  const result = fixture.run(["doctor"]);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /claude|codex|opencode|cursor/i);
  assert.match(result.output, /install|searched|PATH/i);
});
