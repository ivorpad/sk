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
  for (const choice of ["sk setup empty", "sk setup adopt", "sk setup dir <path>", "sk setup repo <url>"]) assert.ok(result.output.includes(choice), result.output);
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

for (const choice of ["empty", "--empty", "--yes"]) {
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

test("sk find names the folder it searched, not a personal library that isn't there", t => {
  const fixture = createSetupHome(t);
  writeSkill(fixture.root, "library/pdf", "pdf");
  success(fixture.run(["setup", "--dir", join(fixture.root, "library")]));
  const find = success(fixture.run(["find", "pdf"]));
  assert.ok(find.stdout.includes("Local (" + join(fixture.root, "library") + "):"), find.stdout);
  assert.ok(!find.stdout.includes(join(fixture.home, ".skills")), find.stdout);
});

test("a skills registry outage preserves local search results and exits zero", t => {
  const fixture = createSetupHome(t);
  writeSkill(fixture.home, ".skills/pdf", "pdf", "fixture PDF body");
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.error('npm error code EAI_AGAIN'); process.exit(1);\n`, { mode: 0o755 });
  const result = success(fixture.run(["find", "--registry", "pdf"]));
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
    const child = spawn(process.execPath, [cli, "find", "--registry", "pdf"], { cwd: fixture.project, env });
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

test("registry results give an on-demand command for the first match", t => {
  const fixture = createSetupHome(t);
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.log("example/skills@pdf   14 installs");\n`, { mode: 0o755 });
  assert.match(success(fixture.run(["find", "--registry", "pdf"])).stdout, /Load with sk use example\/skills@pdf/);
});

test("a registry command failure keeps a nonzero exit and its diagnostic", t => {
  const fixture = createSetupHome(t);
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.error('fixture registry invocation failed'); process.exit(7);\n`, { mode: 0o755 });
  const result = fixture.run(["find", "--registry", "pdf"]);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /fixture registry invocation failed/);
});

test("sk find searches only the library unless --registry is given, and the registry search runs with telemetry off", t => {
  const fixture = createSetupHome(t);
  const marker = join(fixture.root, "registry-calls");
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nrequire("fs").appendFileSync(${JSON.stringify(marker)}, JSON.stringify({ argv: process.argv.slice(2), telemetry: process.env.DISABLE_TELEMETRY, track: process.env.DO_NOT_TRACK }) + "\\n");\nconsole.log("example/skills@pdf   14 installs");\n`, { mode: 0o755 });
  const local = success(fixture.run(["find", "pdf"]));
  assert.doesNotMatch(local.stdout, /Registry \(skills\.sh\)/);
  assert.equal(existsSync(marker), false, "a plain sk find started the registry runner");
  success(fixture.run(["find", "--local", "pdf"]));
  assert.equal(existsSync(marker), false, "--local started the registry runner");
  const remote = success(fixture.run(["find", "--registry", "pdf"]));
  assert.match(remote.stdout, /Registry \(skills\.sh\)/);
  const calls = readFileSync(marker, "utf8").trim().split("\n").map(line => JSON.parse(line));
  assert.equal(calls.length, 1);
  assert.ok(calls[0].argv.includes("find"));
  assert.equal(calls[0].telemetry, "1");
  assert.equal(calls[0].track, "1");
});

test("top-level help exits zero and teaches the six common actions", t => {
  const fixture = createSetupHome(t);
  const result = success(fixture.run(["--help"]));
  for (const action of ["setup", "find", "use", "add", "run", "remove"]) assert.ok(result.stdout.includes("  sk " + action + " "), result.output);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout.split("\n").filter(line => line.startsWith("  sk ")).length, 6);
  assert.doesNotMatch(result.stdout, /--dry-run|--agent|--tool/);
  assert.match(result.stdout, /sk skill show/);
});

test("command help works in a pipe before setup without reading the manifest or launching agents", t => {
  const fixture = createSetupHome(t);
  writeFile(fixture.home, ".sk/config.json", "{broken");
  const before = snapshotTree(fixture.home);
  for (const topic of ["setup", "setup repo", "find", "use", "add", "run", "doctor discover", "codemode add", "codemode undo", "skill show"]) {
    const words = topic.split(" ");
    const page = success(fixture.run(["help", ...words]));
    assert.ok(page.stdout.includes("Usage: sk " + topic));
    assert.equal(page.stderr, "");
    assert.equal(success(fixture.run([...words, "--help"])).stdout, page.stdout);
  }
  assert.match(success(fixture.run(["help", "setup"])).stdout, /sk setup adopt/);
  assert.equal(success(fixture.run(["setup", "repo", "example", "--help"])).stdout, success(fixture.run(["help", "setup", "repo"])).stdout);
  assert.doesNotMatch(success(fixture.run(["setup", "repo", "-h"])).stdout, /sk setup adopt|--resolve/);
  assert.doesNotMatch(success(fixture.run(["codemode", "add", "-h"])).stdout, /sk codemode clean/);
  assert.equal(success(fixture.run(["help", "all"])).stdout, success(fixture.run(["help", "--all"])).stdout);
  assert.equal(fixture.run(["help", "setup", "unknown"]).status, 2);
  assert.deepEqual(fixture.records(fixture.agentLog), []);
  assert.deepEqual(fixture.records(fixture.serverLog), []);
  assert.deepEqual(snapshotTree(fixture.home), before);
});

test("invalid setup commands leave a fresh home unchanged", t => {
  const fixture = createSetupHome(t);
  const before = snapshotTree(fixture.home);
  for (const args of [["reop"], ["repo"], ["dir"], ["empty", "--adopt"], ["dir", ".", "--dir", ".."]]) {
    const result = fixture.run(["setup", ...args]);
    assert.equal(result.status, 2, result.output);
    assert.match(result.stderr, /setup|library/i);
    assert.deepEqual(snapshotTree(fixture.home), before);
  }
});

test("a failed runner preserves its status and diagnostic without printing a saved path", t => {
  const fixture = createSetupHome(t);
  writeFile(fixture.bin, "npx", `#!${process.execPath}\nconsole.log("fixture runner failed"); process.exit(7);\n`, { mode: 0o755 });
  const before = snapshotTree(fixture.env.TMPDIR);
  const result = fixture.run(["use", "https://example.invalid/team", "--out"]);
  assert.equal(result.status, 7, result.output);
  assert.match(result.stderr, /fixture runner failed/);
  assert.equal(result.stdout, "");
  assert.deepEqual(snapshotTree(fixture.env.TMPDIR), before);
});

test("doctor on an empty machine explains which agents it searched for", t => {
  const fixture = createSetupHome(t, { agents: [] });
  const result = fixture.run(["doctor"]);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /claude|codex|opencode|cursor/i);
  assert.match(result.output, /install|searched|PATH/i);
});

test("doctor distinguishes a configured empty library from a missing agent", t => {
  const fixture = createSetupHome(t, { agents: ["codex"] });
  const setup = success(fixture.run(["setup", "empty"]));
  assert.ok(existsSync(join(fixture.home, ".skills")), "an empty library is a folder on disk");
  assert.doesNotMatch(setup.output, /does not exist/);
  assert.equal(setup.stdout.split("Open /hooks").length - 1, 1);
  assert.match(setup.stdout, /sk find pdf/);
  const doctor = fixture.run(["doctor"]);
  assert.equal(doctor.status, 0, doctor.output);
  assert.match(doctor.stdout, /Setup is installed/);
  assert.match(doctor.stdout, /library is empty/);
  assert.doesNotMatch(doctor.stdout, /\/sk use <name>/);
});

test("with usage recording off, doctor checks that the hooks are installed and says it can't watch them run", t => {
  const fixture = createSetupHome(t, { agents: ["cursor"] });
  writeSkill(fixture.home, ".skills/notes/vault", "vault");
  success(fixture.run(["setup", "empty"]));
  const doctor = fixture.run(["doctor", "skill", "vault"]);
  assert.equal(doctor.status, 0, doctor.output);
  assert.match(doctor.stdout, /Cursor picker entry \/notes-vault installed; recording is off, so a pick can't be seen waiting for a pick · hook installed/);
  assert.match(doctor.stdout, /Nothing failed\. Usage recording is off, so doctor can't watch the hooks run/);
  assert.doesNotMatch(doctor.stdout, /run sk doctor skill vault again/);
});
