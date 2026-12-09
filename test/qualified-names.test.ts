import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";

const cli = new URL("../dist/sk.js", import.meta.url).pathname;
const mine = "pstack:reframe", copy = "juniper:pstack:reframe";
const theirs = "juniper:qa:reframe", mutation = "juniper:qa:mutation-testing";
function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-qualified-")));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, "home"), config = join(home, ".sk/config.json");
  const library = join(root, "mine"), employer = join(root, "juniper");
  const sources = [{ name: "juniper", dir: employer }, { name: "library", dir: library }];
  const homes = [join(home, ".claude"), join(home, ".claude-second")];
  const agents = { claude: { default: homes[0], second: homes[1] }, cursor: { default: join(home, ".cursor") },
    codex: { default: join(home, ".codex") }, opencode: { default: join(home, ".config/opencode") } };
  const manifest = (skills = {}, declared = sources) => writeFileSync(config, JSON.stringify({ sources: declared, menu: true, agents, skills }));
  const read = () => JSON.parse(readFileSync(config, "utf8"));
  const skill = (dir: string, path: string, name: string, desc: string) => {
    mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, path, "SKILL.md"), `---\nname: ${name}\ndescription: ${desc}\n---\n\n${desc}\n`);
  };
  for (const dir of [library, employer]) {
    const file = join(dir, "pstack/.claude-plugin/plugin.json");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{"name":"pstack"}');
    skill(dir, "pstack/skills/reframe", "reframe", dir === library ? "Personal copy" : "Employer copy");
  }
  skill(employer, "qa/reframe", "reframe", "Independent QA skill");
  skill(employer, "qa/mutation-testing", "mutation-testing", "Mutation skill");
  for (const dir of [dirname(config), ...homes, agents.codex.default, agents.cursor.default, agents.opencode.default]) mkdirSync(dir, { recursive: true });
  manifest();
  const env = { PATH: process.env.PATH, HOME: home, SK_HOME: dirname(config), SKILLS_HOME: library, SK_TELEMETRY: "off", SK_CLAUDE_BIN: "/usr/bin/false" };
  const run = (args: string[], input = "") => spawnSync(process.execPath, [cli, ...args], { cwd: root, env, input, encoding: "utf8", timeout: 20000 });
  const ok = (...args: string[]) => {
    const r = run(args);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r.stdout;
  };
  const links = (name: string, target: string) => {
    for (const h of homes) {
      const dir = join(h, "skills", name);
      if (target.startsWith(library + "/")) assert.equal(realpathSync(dir), target);
      else {
        const original = readFileSync(join(target, "SKILL.md"), "utf8");
        assert.equal(readFileSync(join(dir, "SKILL.md"), "utf8"), original.replace(/^name:.*$/m, "name: " + JSON.stringify(name)));
        assert.equal(JSON.parse(readFileSync(join(dir, ".sk-adapted.json"), "utf8")).skill, name);
      }
    }
  };
  return { root, env, home, employer, library, sources, homes, agents, manifest, read, skill, ok, run, links };
}

test("all four prompts and commands retain their descriptions, including after installation", t => {
  const f = fixture(t);
  f.ok("sync");
  f.ok("add", theirs);
  const names = [mine, copy, theirs, mutation].sort();
  const list = f.run(["mcp"], JSON.stringify({ jsonrpc: "2.0", id: 1, method: "prompts/list" }) + "\n");
  assert.equal(list.status, 0, list.stderr);
  const rows = JSON.parse(list.stdout).result.prompts;
  assert.deepEqual(rows.map((p: {name: string}) => p.name).sort(), names);
  for (const [name, desc] of [[mine,"Personal copy"],[copy,"Employer copy"],[theirs,"Independent QA skill"],[mutation,"Mutation skill"]]) {
    assert.equal(rows.find((p: {name: string}) => p.name === name).description, desc);
    assert.ok(readFileSync(join(f.agents.opencode.default, "skills", "sk-library", name, "SKILL.md"), "utf8").includes(desc));
  }
});

for (const [input, id, owner, path] of [
  ["reframe", mine, "library", "pstack/skills/reframe"], ["pstack", mine, "library", "pstack/skills/reframe"],
  [theirs, theirs, "employer", "qa/reframe"], ["mutation-testing", mutation, "employer", "qa/mutation-testing"],
] as const) test("sk add " + input + " installs " + id, t => {
  const f = fixture(t);
  f.ok("add", input);
  f.links(owner === "library" ? "reframe" : id, join(f[owner], path));
  if (owner === "employer") assert.deepEqual(Object.keys(f.read().skills), [id]);
});

test("sync migrates an old source selection once and installs both reframes in both profiles", t => {
  const f = fixture(t);
  f.manifest({ pstack: { from: "library" }, reframe: { from: "juniper", path: "qa/reframe" } });
  assert.match(f.ok("sync"), /reframe .*juniper:qa:reframe/);
  f.links("reframe", join(f.library, "pstack/skills/reframe"));
  f.links(theirs, join(f.employer, "qa/reframe"));
  assert.ok(Object.hasOwn(f.read().skills, theirs));
  assert.doesNotMatch(f.ok("sync"), /reframe .*juniper:qa:reframe/);
  assert.match(f.ok("use", "reframe"), /Personal copy/);
  assert.match(f.ok("use", theirs), /Independent QA skill/);
  f.ok("remove", theirs);
  f.links("reframe", join(f.library, "pstack/skills/reframe"));
});

test("only the personal library owns a declared frontmatter group", t => {
  const f = fixture(t);
  f.skill(f.employer, "ops/vault", "security:vault", "Source vault");
  f.skill(f.library, "security/vault", "vault", "Personal vault");
  f.ok("add", "juniper:ops:vault");
  assert.match(f.ok("use", "security:vault"), /Personal vault/);
  assert.match(f.ok("use", "juniper:ops:vault"), /Source vault/);
  assert.equal(f.run(["add", "juniper:missing"]).status, 2);
});

test("a pipe receives qualified commands for ambiguous names", t => {
  const f = fixture(t);
  const dir = join(f.home, "cedar");
  f.skill(dir, "qa/mutation-testing", "mutation-testing", "Other mutation skill");
  f.manifest({}, [...f.sources, { name: "cedar", dir }]);
  for (const verb of ["add","use","remove"]) {
    const result = f.run([verb, "mutation-testing"]);
    assert.notEqual(result.status, 0);
    for (const source of ["juniper","cedar"]) assert.ok(result.stderr.includes(`sk ${verb} ${source}:qa:mutation-testing`), result.stderr);
  }
});

test("Cursor flattening conflicts fail before installing skills or menus", t => {
  const f = fixture(t);
  f.skill(f.employer, "qa/mutation/testing", "testing", "First");
  f.skill(f.employer, "qa-testing", "qa-testing", "Second");
  f.manifest({ [mine]: {} });
  const result = f.run(["sync"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /juniper-qa-testing/);
  assert.ok(!existsSync(join(f.homes[0], "skills", "reframe")));
  assert.ok(!existsSync(join(f.agents.opencode.default, "skills", "sk-library")));
});

test("a renamed source keeps its selected skill, bundle and locked provenance", t => {
  const f = fixture(t);
  f.ok("add", theirs, "juniper:pstack");
  const file = join(f.home, ".sk", "config.json");
  const lock = () => JSON.parse(readFileSync(join(dirname(file), "config.lock.json"), "utf8"));
  const old = lock().skills[theirs];
  const manifest = f.read();
  manifest.sources[0].name = "cedar";
  writeFileSync(file, JSON.stringify(manifest));
  assert.match(f.ok("sync"), /juniper:qa:reframe .*cedar:qa:reframe/);
  assert.deepEqual(Object.keys(f.read().skills), ["cedar:qa:reframe"]);
  assert.deepEqual(Object.keys(f.read().bundles), ["cedar:pstack"]);
  assert.deepEqual(lock().skills["cedar:qa:reframe"], { ...old, source: "cedar" });
  f.links("cedar:qa:reframe", join(f.employer, "qa/reframe"));
  f.links("cedar:pstack:reframe", join(f.employer, "pstack/skills/reframe"));
  assert.ok(!existsSync(join(f.homes[0], "skills", theirs)));
});

test("Codex keeps one picker entry as a skill is installed and removed", t => {
  const f = fixture(t);
  const c = f.agents.codex.default;
  const plugin = join(c, "plugins/cache/sk/juniper/local/skills/qa:reframe/SKILL.md");
  f.ok("sync");
  assert.ok(existsSync(plugin));
  f.ok("add", theirs);
  assert.ok(!existsSync(plugin));
  assert.match(readFileSync(join(c, "skills", theirs, "SKILL.md"), "utf8"), /name: "juniper:qa:reframe"/);
  f.ok("remove", theirs);
  assert.ok(existsSync(plugin));
});

test("an incoming task cannot take a source alias before the first sync", t => {
  const f = fixture(t);
  const manifest = { ...f.read(), skills: { [mine]: {} }, workflows: { "juniper:check": { steps: [{ cli: ["echo"] }] } } };
  writeFileSync(join(f.home, ".sk/config.json"), JSON.stringify(manifest));
  const result = f.run(["sync"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /alias juniper/);
  assert.ok(!existsSync(join(f.homes[0], "skills", "reframe")));
});

test("an implicit personal library wins over a configured source's bundle", t => {
  const f = fixture(t);
  f.manifest({}, f.sources.slice(0, 1));
  f.ok("add", "pstack");
  f.links("reframe", join(f.library, "pstack/skills/reframe"));
  f.ok("add", "juniper:pstack");
  f.links(copy, join(f.employer, "pstack/skills/reframe"));
  f.links("reframe", join(f.library, "pstack/skills/reframe"));
  assert.deepEqual(Object.keys(f.read().bundles).sort(), ["juniper:pstack", "pstack"]);
});

test("an upgrade sync preserves the stock journal and bundle member links", t => {
  const f = fixture(t);
  f.skill(f.library, "notes/journal", "journal", "Personal journal");
  f.manifest({ pstack: {}, journal: {} }, f.sources.filter(s => s.name === "library"));
  const folders = [...f.homes, f.agents.codex.default, f.agents.cursor.default, f.agents.opencode.default].map(h => join(h, "skills"));
  const config = join(f.home, ".sk/config.json");
  writeFileSync(config, JSON.stringify({ ...f.read(), menu: false }));
  if (process.env.SK_TEST_STOCK_CLI) {
    const stock = spawnSync(process.execPath, [process.env.SK_TEST_STOCK_CLI, "sync"], { cwd: f.root, env: f.env, encoding: "utf8" });
    assert.equal(stock.status, 0, stock.stderr);
  } else {
    // The stock layout and its ownership receipt also exercise upgrades in a shallow checkout.
    const links = folders.flatMap(folder => {
      mkdirSync(folder, { recursive: true });
      return [["journal", "notes/journal"], ["reframe", "pstack/skills/reframe"]].map(([name, source]) => {
        const path = join(folder, name), target = join(f.library, source);
        symlinkSync(target, path, "dir");
        return { path, target };
      });
    });
    writeFileSync(join(f.home, ".sk/state.json"), JSON.stringify({ sync: { links } }));
  }
  const snapshot = () => folders.map(folder => readdirSync(folder).sort().map(name => {
    const path = join(folder, name);
    const stat = lstatSync(path, { bigint: true });
    return { name, target: readlinkSync(path), inode: stat.ino, ctime: stat.ctimeNs };
  }));
  const before = snapshot();
  for (const links of before) assert.deepEqual(links.map(l => [l.name, l.target]), [
    ["journal", join(f.library, "notes/journal")], ["reframe", join(f.library, "pstack/skills/reframe")],
  ]);
  const report = JSON.parse(f.ok("sync", "--json"));
  assert.deepEqual(report.links, []);
  assert.deepEqual(report.removals, []);
  assert.deepEqual(snapshot(), before);
  const lock = JSON.parse(readFileSync(join(f.home, ".sk/config.lock.json"), "utf8"));
  assert.deepEqual(Object.keys(lock.skills).sort(), ["notes:journal", mine]);
});

for (const agent of ["cursor", "opencode"] as const) test(agent + " checks bare personal names against encoded source names", t => {
  const f = fixture(t);
  f.skill(f.library, "notes/juniper-qa-reframe", "juniper-qa-reframe", "Personal skill");
  const file = join(f.home, ".sk/config.json");
  writeFileSync(file, JSON.stringify({ ...f.read(), menu: false, agents: [agent], skills: {
    "notes:juniper-qa-reframe": {}, [theirs]: {},
  } }));
  const result = f.run(["sync"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, new RegExp(agent + " skill folder juniper-qa-reframe"));
  assert.match(result.stderr, /notes:juniper-qa-reframe/);
  assert.match(result.stderr, /juniper:qa:reframe/);
  assert.ok(!existsSync(join(f.agents[agent].default, "skills")));
});

test("a bare native link to an adapted personal skill keeps its qualified hook identity", t => {
  const f = fixture(t);
  for (const group of ["first", "second"]) {
    f.skill(f.library, group + "/journal", "journal", "Journal");
    const file = join(f.library, group, "journal/SKILL.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("name: journal", "name: journal\nmetadata:\n  sk-invocation: explicit"));
  }
  const config = join(f.home, ".sk/config.json");
  const select = (name: string) => writeFileSync(config, JSON.stringify({
    ...f.read(), menu: false, agents: ["opencode"], skills: { [name]: {} },
  }));
  select("first:journal");
  f.ok("sync");
  const path = join(f.agents.opencode.default, "skills/journal");
  const original = lstatSync(path, { bigint: true });
  select("second:journal");
  const report = JSON.parse(f.ok("sync", "--json"));
  assert.deepEqual([report.links, report.removals], [[], []]);
  assert.equal(lstatSync(path, { bigint: true }).ctimeNs, original.ctimeNs);
  assert.equal(JSON.parse(readFileSync(join(path, ".sk-adapted.json"), "utf8")).skill, "second:journal");
  const result = spawnSync(process.execPath, [cli, "hook", "opencode"], { cwd: f.root, env: { ...f.env, SK_TELEMETRY: "local" },
    input: JSON.stringify({ hook_event_name: "session.skill.activated", skill_name: "journal", session_id: "s1", cwd: f.root }), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const rows = readFileSync(join(f.home, ".sk/usage.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(rows.filter(r => r.event === "skill").map(r => [r.skill, r.path]), [["second:journal", "second/journal"]]);
});
