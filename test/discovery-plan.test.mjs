import assert from "node:assert/strict";
import { renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createSetupHome, fixtureCredentials, snapshotTree, writeFile } from "./fixtures/setup-home.mjs";

function report(fixture, command = "discover", env) {
  const result = fixture.run(["doctor", command, "--json"], { env });
  assert.equal(result.status, 0, result.output);
  const value = JSON.parse(result.stdout);
  for (const credential of fixtureCredentials) assert.ok(!result.output.includes(credential), "discovery must redact credentials");
  assert.equal(fixture.records(fixture.serverLog).length, 0, "discovery launched an MCP server");
  return value;
}

test("discovery reports off-PATH profiles, conflicts and malformed config alongside healthy servers without launching MCP", t => {
  const fixture = createSetupHome(t, { agents: ["claude", "codex", "cursor", "opencode"], full: true });
  const localBin = join(fixture.home, ".local", "bin");
  mkdirSync(localBin, { recursive: true });
  renameSync(join(fixture.bin, "claude"), join(localBin, "claude"));
  writeFile(fixture.home, ".cursor/mcp.json", '{"mcpServers": { broken');
  const before = snapshotTree(fixture.home);
  const value = report(fixture);
  assert.deepEqual(report(fixture, "--discover"), value);
  const claude = value.agents.find(agent => agent.agent === "claude");
  assert.equal(claude.bin.onPath, false);
  assert.equal(claude.bin.path, join(localBin, "claude"));
  assert.ok(claude.profiles.some(profile => profile.id === "work"));
  assert.ok(!claude.profiles.some(profile => profile.id === "worktrees"));
  assert.ok(value.mcp.find(server => server.name === "people").conflict);
  assert.ok(value.mcp.some(server => server.name === "c-user"));
  assert.ok(value.mcp.some(server => server.name === "c-local"));
  assert.equal(value.mcp.find(server => server.name === "c-local").defs[0].source,"local");
  assert.equal(value.mcp.find(server => server.name === "c-work").defs[0].profile,"claude@work");
  assert.equal(value.mcp.find(server => server.name === "c-work").defs[0].source,"user");
  assert.deepEqual(value.windowsProfiles,[]);
  assert.ok(value.mcp.some(server => server.name === "plugin_fixture_c-plugin"));
  assert.ok(!value.mcp.some(server => server.name === "c-not-loaded"));
  assert.ok(value.warnings.some(warning => warning.file.endsWith(".cursor/mcp.json") && warning.problem.includes("line")));
  assert.deepEqual(snapshotTree(fixture.home), before);
});

for (const state of ["missing", "ancient", "old", "broken", "ok"]) {
  test("discovery reads registrations itself while mcporter is " + state + " and not chosen", t => {
    const fixture = createSetupHome(t, { full: true, mcporter: state });
    const value = report(fixture);
    assert.ok(value.mcp.some(server => server.name === "people"));
    assert.ok(fixture.records(fixture.porterLog).every(args => args.includes("--version")));
  });
  test("discovery identifies mcporter " + state + " without contacting servers", t => {
    const fixture = createSetupHome(t, { full: true, mcporter: state });
    const value = report(fixture, "discover", { SK_MCP_ADAPTER: "mcporter" });
    assert.equal(value.mcporter.state, state === "ancient" ? "old" : state);
    assert.equal(value.mcporter.canImport, ["old", "ok"].includes(state));
    assert.equal(value.mcporter.noOAuth, state === "ok");
    assert.ok(value.mcp.some(server => server.name === "people"));
    const commands = fixture.records(fixture.porterLog);
    assert.ok(commands.every(args => args.includes("--version") || args.includes("config")));
    for (const args of commands.filter(args => args.includes("import"))) {
      assert.ok(args.includes("--path"));
      assert.notEqual(args[args.indexOf("import") + 1], "claude");
    }
    if (["old", "ok"].includes(state)) assert.ok(commands.some(args => args.includes("import")));
    else assert.ok(commands.every(args => args.includes("--version")));
  });
}

test("discovery detects mcporter outside PATH and reports invalid TOML without printing file contents", t => {
  const fixture = createSetupHome(t, { full: true });
  fixture.installMcporter("ok", join(fixture.home, ".bun", "bin"));
  writeFile(fixture.home, ".codex/config.toml", '[mcp_servers.people]\nTOKEN = "' + fixtureCredentials[2] + '"\ninvalid = [');
  const value = report(fixture);
  assert.equal(value.mcporter.state, "ok");
  assert.equal(value.mcporter.path, join(fixture.home, ".bun", "bin", "mcporter"));
  assert.ok(value.warnings.some(warning => warning.file.endsWith(".codex/config.toml") && warning.problem.includes("TOML")));
  assert.ok(value.mcp.some(server => server.name === "c-user"));
});

test("native task setup resolves the active profile and expands an enabled plugin root", t => {
  const fixture = createSetupHome(t, { full: true });
  const configured = fixture.run(["add", "person", "--tool", "codex:people.lookup"]);
  assert.equal(configured.status, 0, configured.output);
  const run = fixture.run(["run", "person", "owner-42"]);
  assert.equal(run.status, 0, run.output);
  assert.match(run.output, /Ada/);
  assert.ok(fixture.records(fixture.serverLog).length > 0);
  const plugin = fixture.run(["add", "plugin-person", "--tool", "claude:plugin_fixture_c-plugin.lookup"]);
  assert.equal(plugin.status, 0, plugin.output);
  const pluginRoot = join(fixture.home, ".claude/plugins/cache/market/fixture/1.0");
  assert.ok(fixture.records(fixture.serverLog).some(args => args.includes(pluginRoot)));
  const alias = fixture.run(["codemode","add","alias-person","--from","codex@default:people","--tool","lookup"]);
  assert.equal(alias.status,0,alias.output);
  const aliased = fixture.run(["run","alias-person","owner-42"]);
  assert.equal(aliased.status,0,aliased.output);
  assert.match(aliased.output,/Ada/);
});

test("legacy tool listing retains conflicting qualified registrations", t => {
  const fixture = createSetupHome(t, { full: true });
  const result = fixture.run(["tool", "--list"]);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /codex:people: lookup/);
  assert.match(result.output, /codex@alt:people: lookup/);
});

test("task source lookup uses the current project while discovery retains other project scopes", t => {
  const fixture = createSetupHome(t, { full: true });
  const config = {mcpServers:{"c-user":{command:fixture.server}},projects:{
    [fixture.project]:{mcpServers:{current:{command:fixture.server}}},
    [join(fixture.root,"other")]:{mcpServers:{other:{command:fixture.server}}},
  }};
  writeFile(fixture.home,".claude.json",JSON.stringify(config));
  const discovered = report(fixture);
  assert.ok(discovered.mcp.some(row=>row.name === "other"));
  const current = fixture.run(["add","current-person","--tool","claude:current.lookup"]);
  assert.equal(current.status,0,current.output);
  const other = fixture.run(["add","other-person","--tool","claude:other.lookup"]);
  assert.equal(other.status,2,other.output);
  assert.match(other.output,/unknown MCP server claude:other/);
});

test("discovery and setup dry-run leave HOME unchanged with npm on PATH", t => {
  const fixture = createSetupHome(t, { agents: ["claude", "codex", "cursor", "opencode"], full: true });
  const env = {PATH:fixture.bin + (process.platform === "win32" ? ";" : ":") + process.env.PATH};
  for (const args of [["doctor","--discover","--json"],["setup","--empty","--dry-run"]]) {
    const before = snapshotTree(fixture.home);
    const result = fixture.run(args,{env});
    assert.equal(result.status,0,result.output);
    assert.deepEqual(snapshotTree(fixture.home),before,args.join(" ") + " wrote to HOME");
  }
});
