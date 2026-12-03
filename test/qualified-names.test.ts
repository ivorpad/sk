import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  return { home, employer, library, sources, homes, agents, manifest, read, skill, ok, run, links };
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
    assert.ok(readFileSync(join(f.agents.opencode.default, "commands", name + ".md"), "utf8").includes(desc));
  }
});

for (const [input, id, owner, path] of [
  ["reframe", mine, "library", "pstack/skills/reframe"], ["pstack", mine, "library", "pstack/skills/reframe"],
  [theirs, theirs, "employer", "qa/reframe"], ["mutation-testing", mutation, "employer", "qa/mutation-testing"],
] as const) test("sk add " + input + " installs " + id, t => {
  const f = fixture(t);
  f.ok("add", input);
  f.links(id, join(f[owner], path));
  if (owner === "employer") assert.deepEqual(Object.keys(f.read().skills), [id]);
});

test("sync migrates an old source selection once and installs both reframes in both profiles", t => {
  const f = fixture(t);
  f.manifest({ pstack: { from: "library" }, reframe: { from: "juniper", path: "qa/reframe" } });
  assert.match(f.ok("sync"), /reframe .*juniper:qa:reframe/);
  f.links(mine, join(f.library, "pstack/skills/reframe"));
  f.links(theirs, join(f.employer, "qa/reframe"));
  assert.ok(Object.hasOwn(f.read().skills, theirs));
  assert.doesNotMatch(f.ok("sync"), /reframe .*juniper:qa:reframe/);
  assert.match(f.ok("use", "reframe"), /Personal copy/);
  assert.match(f.ok("use", theirs), /Independent QA skill/);
  f.ok("remove", theirs);
  f.links(mine, join(f.library, "pstack/skills/reframe"));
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
  assert.ok(!existsSync(join(f.homes[0], "skills", mine)));
  assert.ok(!existsSync(join(f.agents.opencode.default, "commands")));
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
  assert.ok(!existsSync(join(f.homes[0], "skills", mine)));
});

test("an implicit personal library wins over a configured source's bundle", t => {
  const f = fixture(t);
  f.manifest({}, f.sources.slice(0, 1));
  f.ok("add", "pstack");
  f.links(mine, join(f.library, "pstack/skills/reframe"));
  f.ok("add", "juniper:pstack");
  f.links(copy, join(f.employer, "pstack/skills/reframe"));
  f.links(mine, join(f.library, "pstack/skills/reframe"));
  assert.deepEqual(Object.keys(f.read().bundles).sort(), ["juniper:pstack", "pstack"]);
});
