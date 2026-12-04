// Run: npm test
// sk inside an OpenHands container: where it keeps its files, and what setup,
// add, find, use and uninstall do there. OH_PERSISTENCE_DIR stands in for the
// container's ~/.openhands, the one folder an OpenHands upgrade keeps.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { installPrefix } from "../src/bootstrap.ts";
import { entryState, openhandsCommand, openhandsSkillText } from "../src/openhands-setup.ts";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");

function container() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-ohh-")));
  const home = join(root, "home"), oh = join(home, ".openhands");
  mkdirSync(oh, { recursive: true });
  const sk = (args: string[], extra: Record<string, string> = {}) => spawnSync(process.execPath, [SK, ...args], {
    cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, OH_PERSISTENCE_DIR: oh, ...extra },
  });
  return { root, home, oh, sk };
}

test("inside OpenHands, sk keeps its settings, library and permanent install under the persistence folder", () => {
  const c = container();
  const run = c.sk(["setup"]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, new RegExp(`sk keeps its settings in ${c.oh}/sk and the library in ${c.oh}/sk/library\\.`));
  assert.deepEqual(JSON.parse(readFileSync(join(c.oh, "sk", "config.json"), "utf8")), { version: 1, skills: {}, agents: [] });
  assert.ok(!existsSync(join(c.home, ".sk")));
  assert.equal(installPrefix("/usr/local", "/home/u", () => true, "/home/u/.openhands"), "/home/u/.openhands/sk/npm");
  assert.equal(installPrefix("/usr/local", "/home/u", () => true, undefined), "/usr/local");
  // A docker exec shell has only OpenHands' build variables; ~/.openhands must then exist.
  const exec = spawnSync(process.execPath, [SK, "setup", "--dry-run"], { cwd: c.root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: c.home, OPENHANDS_BUILD_GIT_SHA: "abc" } });
  assert.match(exec.stdout, /is up to date/);
});

test("setup writes sk's skill where OpenHands lists it, with the command spelled out, and uninstall removes only that", () => {
  const c = container();
  const dir = join(c.oh, "skills", "sk");
  let run = c.sk(["setup"]);
  assert.equal(run.status, 0, run.stderr);
  const text = readFileSync(join(dir, "SKILL.md"), "utf8");
  const command = `node ${realpathSync(SK)}`;
  assert.match(text, /^---\nname: sk\n/);
  assert.ok(text.includes(`## On this OpenHands host\n\n\`sk\` is not on this shell's PATH. Wherever this skill or sk's output says \`sk\`, run:\n\n\`\`\`\n${command}\n\`\`\``));
  assert.ok(text.includes(`run \`${command} use <name>\` and follow what it prints. That includes skills marked disable-model-invocation`));
  // This sk is not under the persistence folder, so setup says how to get one that is.
  assert.match(run.stdout, /which an OpenHands upgrade replaces\. For an install that lasts, run: npx -y @ivorpad\/sk setup/);
  run = c.sk(["setup"]);
  assert.match(run.stdout, /skills\/sk is up to date/);
  writeFileSync(join(dir, "SKILL.md"), text + "\nmine\n");
  run = c.sk(["setup"]);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /holds a SKILL\.md sk did not write or that was edited since; move it away or pass --force/);
  assert.equal(c.sk(["setup", "--force"]).status, 0);
  run = c.sk(["uninstall"]);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(!existsSync(dir));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), "---\nname: sk\ndescription: someone else's\n---\n");
  assert.match(c.sk(["uninstall"]).stdout, /was not written by sk setup; nothing to remove/);
  assert.ok(existsSync(join(dir, "SKILL.md")));
});

test("the command carries SK_HOME and SKILLS_HOME when setup ran with them, and prefers the persistent bin link", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-ohc-")));
  const oh = join(root, "oh"), script = join(oh, "sk", "npm", "lib", "sk.js");
  mkdirSync(join(oh, "sk", "npm", "bin"), { recursive: true });
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, "");
  assert.equal(openhandsCommand(oh, script, {}), `node ${script}`);
  execFileSync("ln", ["-s", script, join(oh, "sk", "npm", "bin", "sk")]);
  assert.equal(openhandsCommand(oh, script, {}), join(oh, "sk", "npm", "bin", "sk"));
  assert.equal(openhandsCommand(oh, script, { SK_HOME: "/tmp/a b", SKILLS_HOME: "/tmp/lib" }), `env SK_HOME='/tmp/a b' SKILLS_HOME=/tmp/lib ${join(oh, "sk", "npm", "bin", "sk")}`);
  const dir = join(root, "entry");
  assert.equal(entryState(dir, openhandsSkillText("x")), "absent");
});

test("an agent can add every skill of a folder at once, then find and load a disable-model-invocation one", () => {
  const c = container();
  const repo = join(c.root, "plugin");
  for (const [name, hidden] of [["bro", true], ["teach", false]] as const) {
    mkdirSync(join(repo, "skills", name), { recursive: true });
    writeFileSync(join(repo, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name === "bro" ? "Restate the last message in plain words" : "Teach a topic"}\n${hidden ? "disable-model-invocation: true\n" : ""}---\n\nThe ${name} body.\n`);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  assert.equal(c.sk(["setup"]).status, 0);
  let run = c.sk(["add", repo]);
  assert.equal(run.status, 2);
  assert.match(run.stderr, new RegExp(`or all of them with: sk add ${repo} --all`));
  run = c.sk(["add", repo, "--all"]);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(join(c.oh, "sk", "library", "bro", "SKILL.md")));
  run = c.sk(["find", "restate", "plain", "words"]);
  assert.match(run.stdout, /bro/);
  run = c.sk(["use", "bro"]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /disable-model-invocation: true[\s\S]*The bro body\./);
  // Nothing went into the skills folders OpenHands loads, apart from sk's own skill.
  assert.deepEqual(spawnSync("ls", [join(c.oh, "skills")], { encoding: "utf8" }).stdout.trim().split("\n"), ["sk"]);
});
