import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const server = fileURLToPath(new URL("../examples/codemode/server.ts", import.meta.url));

function write(file, contents) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
}

function world(t) {
  const root = mkdtempSync(join(tmpdir(), "sk-setup-dx-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const project = join(root, "project");
  const library = join(root, "library");
  const bin = join(root, "bin");
  for (const dir of [home, project, library, bin]) mkdirSync(dir);
  symlinkSync(process.execPath, join(bin, process.platform === "win32" ? "node.exe" : "node"));
  const manifest = join(home, "manifest.json");
  const env = {
    HOME: home,
    USERPROFILE: home,
    PATH: bin,
    SK_STATE: join(root, "state"),
    SK_MANIFEST: manifest,
    SKILLS_HOME: library,
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    CODEX_HOME: join(home, ".codex"),
    XDG_CONFIG_HOME: join(home, ".config"),
    NO_COLOR: "1",
  };
  function run(args, cwd = project, input = "", status = 0) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, env, input, encoding: "utf8", timeout: 30_000 });
    assert.equal(result.status, status, String(result.error ?? "") + result.stdout + result.stderr);
    t.diagnostic(`sk ${args.join(" ")} -> ${result.status}`);
    return result.stdout + result.stderr;
  }
  return { home, project, library, manifest, run };
}

test("existing bundle installs survive sync and remove their own selections", t => {
  const w = world(t);
  write(w.manifest, JSON.stringify({ version: 1, sources: [{ name: "team", dir: w.library }], skills: {} }));
  write(join(w.library, "data-analyst", "plugin.json"), JSON.stringify({ name: "data-analyst", version: "1.0" }));
  for (const name of ["analyze", "run-query"])
    write(join(w.library, "data-analyst", "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: Use when testing ${name}.\n---\n${name} bundle content\n`);
  write(join(w.library, "data-analyst", "skills", "analyze", "references", "query.md"), "Referenced query instructions\n");
  w.run(["add", "data-analyst", "--from", "team"], w.home);
  assert.deepEqual(JSON.parse(readFileSync(w.manifest, "utf8")).bundles, { "data-analyst": { tier: "core", from: "team" } });
  for (const [agentDir, nativeName] of [[".claude", "data-analyst:analyze"], [".codex", "data-analyst:analyze"], [".cursor", "data-analyst-analyze"], [".config/opencode", "data-analyst-analyze"]]) {
    const entry = join(w.home, agentDir, "skills", nativeName, "SKILL.md");
    assert.match(readFileSync(entry, "utf8"), /analyze bundle content/);
    assert.equal(readFileSync(join(dirname(entry), "references", "query.md"), "utf8"), "Referenced query instructions\n");
  }
  w.run(["sync"], w.home);
  assert.match(w.run(["use", "analyze"], w.home), /analyze bundle content/);
  w.run(["remove", "data-analyst"], w.home);
  assert.ok(!existsSync(join(w.home, ".claude", "skills", "data-analyst:analyze")));
  assert.equal(readFileSync(join(w.library, "data-analyst", "skills", "analyze", "references", "query.md"), "utf8"), "Referenced query instructions\n");
});

test("the add tool shortcut stays runnable through all native task routes and its lifecycle", t => {
  const w = world(t);
  write(join(w.project, ".git", "HEAD"), "ref: refs/heads/main\n");
  write(join(w.home, ".codex", "config.toml"), `[mcp_servers.people]\ncommand = ${JSON.stringify(process.execPath)}\nargs = ${JSON.stringify([server, "directory"])}\n`);
  const added = w.run(["add", "person", "--tool", "codex:people.lookup"]);
  assert.match(added, /sk codemode add person --tool codex:people\.lookup/);
  const projectManifest = join(w.project, ".sk.json");
  assert.deepEqual(JSON.parse(readFileSync(projectManifest, "utf8")).workflows.person.steps, [{ tool: "codex:people.lookup" }]);
  const shared = join(w.project, ".agents", "skills", "person", "SKILL.md");
  const claude = join(w.project, ".claude", "commands", "person", "SKILL.md");
  const openCode = join(w.project, ".opencode", "commands", "person.md");
  assert.ok(lstatSync(shared).isFile());
  for (const entry of [claude, openCode]) assert.equal(realpathSync(entry), realpathSync(shared));
  assert.match(readFileSync(shared, "utf8"), /disable-model-invocation: true/);
  assert.match(readFileSync(shared, "utf8"), /sk run person/);
  assert.match(readFileSync(join(dirname(shared), "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation: false/);
  assert.ok(!existsSync(join(w.project, ".cursor", "skills", "person", "SKILL.md")));
  assert.match(w.run(["run", "person", "owner-42"]), /"name": "Ada"/);
  assert.match(w.run(["codemode", "list"]), /person/);
  w.run(["sync"]);
  assert.match(w.run(["run", "person", "owner-42"]), /"name": "Ada"/);
  w.run(["codemode", "remove", "person"]);
  for (const entry of [shared, claude, openCode]) assert.ok(!existsSync(entry), entry);
  assert.doesNotMatch(w.run(["codemode", "list"]), /person/);
  w.run(["add", "person", "--tool", "codex:people.lookup"]);
  const value = JSON.parse(readFileSync(projectManifest, "utf8"));
  delete value.workflows.person;
  writeFileSync(projectManifest, JSON.stringify(value));
  w.run(["codemode", "clean"]);
  for (const entry of [shared, claude, openCode]) assert.ok(!existsSync(entry), entry);
  assert.match(w.run(["run", "person", "owner-42"], w.project, "", 2), /unknown task person/);
});
