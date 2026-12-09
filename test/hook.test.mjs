// Run: npm test
// Each test feeds the hook the JSON an agent sends (shapes captured from Claude
// Code 2.1.332 and Codex 0.171.0) in its own home folder and library.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, statSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SK = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "sk.js");
const CANARY = "zebra-canary-7f3a";

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-hook-")));
  const home = join(root, "home");
  const lib = join(root, "library");
  for (const path of ["security/vault", "git/commit"]) {
    mkdirSync(join(lib, path), { recursive: true });
    writeFileSync(join(lib, path, "SKILL.md"), `---\nname: ${path.split("/")[1]}\ndescription: x\n---\n`);
  }
  const git = (...a) => execFileSync("git", ["-C", lib, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  const state = join(home, ".sk");
  mkdirSync(join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(lib, "security", "vault"), join(home, ".claude", "skills", "vault"));
  return {
    home,
    lib,
    state,
    head: git("rev-parse", "HEAD").toString().trim(),
    hook: (agent, event) =>
      spawnSync(process.execPath, [SK, "hook", agent], {
        encoding: "utf8",
        input: typeof event === "string" ? event : JSON.stringify({ session_id: "s1", prompt_id: "p1", cwd: "/work/shop", transcript_path: `/t/${CANARY}`, ...event }),
        env: { PATH: process.env.PATH, HOME: home, SKILLS_HOME: lib, SK_TELEMETRY: "local" },
      }),
    usage: () => (existsSync(join(state, "usage.jsonl")) ? readFileSync(join(state, "usage.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter(r=>r.event === "skill") : []),
  };
}

const quiet = (run) => assert.deepEqual([run.status, run.stdout, run.stderr], [0, "", ""]);

test("a skill the agent chose is logged once with its version", () => {
  const w = world();
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "vault" }, tool_response: { success: true, commandName: "vault" } }));
  const [r, ...rest] = w.usage();
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [r.agent, r.skill, r.path, r.source, r.version, r.dirty, r.trigger, r.via, r.session, r.prompt],
    ["claude", "security:vault", "security/vault", "library", w.head, false, "agent", "skill-tool", "s1", "p1"],
  );
  assert.match(r.digest, /^[0-9a-f]{16}$/);
});

test("a skill the user typed is logged as theirs, and a slash command that is no skill is not logged", () => {
  const w = world();
  const typed = { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_source: "userSettings", command_args: CANARY, prompt: `/vault ${CANARY}` };
  quiet(w.hook("claude", { ...typed, command_name: "vault" }));
  quiet(w.hook("claude", { ...typed, command_name: "my-command", prompt_id: "p2" }));
  assert.deepEqual(w.usage().map((r) => [r.skill, r.trigger, r.via]), [["security:vault", "user", "slash"]]);
});

test("a skill loaded through sk is the user's, named for its library folder, and counted once with the lib menu pick", () => {
  const w = world();
  const copy = join(w.home, ".claude", "skills", "0831ddb9-commit");
  mkdirSync(copy);
  writeFileSync(join(copy, "SKILL.md"), "copy\n");
  writeFileSync(join(copy, ".sk-link"), JSON.stringify({ source: join(w.lib, "git", "commit"), session: "s1" }));
  quiet(w.hook("claude", { hook_event_name: "UserPromptExpansion", expansion_type: "mcp_prompt", command_name: "mcp__lib__commit", command_source: "mcp" }));
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "0831ddb9-commit" }, tool_response: { success: true } }));
  assert.deepEqual(w.usage().map((r) => [r.skill, r.path, r.trigger, r.via, r.version]), [["git:commit", "git/commit", "user", "lib", w.head]]);
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "0831ddb9-commit" }, tool_response: { success: true }, prompt_id: "p2" }));
  assert.deepEqual(w.usage().map((r) => r.via), ["lib", "sk"]);
});

test("a plugin skill is logged by name without a version, and a failed Skill call is not logged", () => {
  const w = world();
  quiet(w.hook("claude", { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "pstack:bro", command_source: "plugin" }));
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "vault" }, tool_response: { success: false }, prompt_id: "p2" }));
  assert.deepEqual(w.usage().map((r) => [r.skill, r.source, r.version, r.trigger]), [["pstack:bro", "plugin", null, "user"]]);
});

test("Codex: each $name that is a skill is logged, and other $words are not", () => {
  const w = world();
  mkdirSync(join(w.home, ".codex", "skills"), { recursive: true });
  symlinkSync(w.lib, join(w.home, ".codex", "skills", "library"));
  quiet(w.hook("codex", { hook_event_name: "UserPromptSubmit", turn_id: "t1", prompt_id: undefined, model: "m", prompt: `$vault print $HOME and $nothing then ${CANARY} $commit` }));
  assert.deepEqual(w.usage().map((r) => [r.agent, r.skill, r.path, r.trigger, r.via, r.prompt, r.version]), [
    ["codex", "security:vault", "security/vault", "user", "dollar", "t1", w.head],
    ["codex", "git:commit", "git/commit", "user", "dollar", "t1", w.head],
  ]);
});

test("nothing from the prompt or its arguments reaches the state folder, while the working folder is recorded", () => {
  const w = world();
  w.hook("claude", { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "vault", command_source: "userSettings", command_args: CANARY, prompt: `/vault ${CANARY}` });
  w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "vault", args: CANARY }, tool_response: { success: true }, prompt_id: "p2" });
  w.hook("codex", { hook_event_name: "UserPromptSubmit", turn_id: "t1", prompt_id: undefined, prompt: `$vault ${CANARY}` });
  w.hook("claude", `{"prompt": "${CANARY}", broken`);
  const scan = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir,name);
      if (statSync(file).isDirectory()) scan(file);
      else assert.equal(readFileSync(file,"utf8").includes(CANARY), false, name);
    }
  };
  scan(w.state);
  assert.equal(w.usage().length, 3);
  // The working folder says which project a session was in.
  assert.ok(w.usage().every((r) => r.dir === "/work/shop" && r.project === "shop"));
});

test("bad input, an unknown agent and an unrelated event all end quietly with exit 0", () => {
  const w = world();
  quiet(w.hook("claude", "not json"));
  quiet(w.hook("cursor", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "vault" }, tool_response: { success: true } }));
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: CANARY } }));
  assert.equal(w.usage().length, 0);
  assert.match(readFileSync(join(w.state, "hook-errors.log"), "utf8"), /claude unread SyntaxError\n$/);
});

test("Codex: a skill is found by its frontmatter name too, and inside quotes or brackets", () => {
  const w = world();
  mkdirSync(join(w.lib, "qa", "web-qa-explain"), { recursive: true });
  writeFileSync(join(w.lib, "qa", "web-qa-explain", "SKILL.md"), "---\nname: web-qa\ndescription: x\n---\n");
  w.hook("codex", { hook_event_name: "UserPromptSubmit", turn_id: "t1", prompt_id: undefined, prompt: 'use $web-qa, then ($vault) and "$commit".' });
  assert.deepEqual(w.usage().map((r) => [r.skill, r.path]), [
    ["qa:web-qa-explain", "qa/web-qa-explain"],
    ["security:vault", "security/vault"],
    ["git:commit", "git/commit"],
  ]);
});

test("a project skill is found from a subfolder of the project, with the project's commit as its version", () => {
  const w = world();
  const repo = join(w.home, "repo");
  mkdirSync(join(repo, ".claude", "skills", "deploy"), { recursive: true });
  mkdirSync(join(repo, "sub", "deeper"), { recursive: true });
  writeFileSync(join(repo, ".claude", "skills", "deploy", "SKILL.md"), "---\nname: deploy\n---\n");
  const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  const cwd = join(repo, "sub", "deeper");
  quiet(w.hook("claude", { hook_event_name: "UserPromptExpansion", expansion_type: "slash_command", command_name: "deploy", command_source: "projectSettings", cwd }));
  quiet(w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "deploy" }, tool_response: { success: true }, prompt_id: "p2", cwd }));
  const head = git("rev-parse", "HEAD").toString().trim();
  assert.deepEqual(w.usage().map((r) => [r.skill, r.source, r.path, r.version, r.trigger]), [
    ["deploy", "user", null, head, "user"],
    ["deploy", "user", null, head, "agent"],
  ]);
});

test("a skill sk cannot find is labelled unknown, and values that are not names are not written", () => {
  const w = world();
  const call = (skill, extra = {}) => w.hook("claude", { hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill }, tool_response: { success: true }, ...extra });
  quiet(call("code-review", { prompt_id: "p2" }));
  quiet(call(`../../${CANARY}`, { prompt_id: "p3" }));
  quiet(call({ a: CANARY }, { prompt_id: "p4" }));
  quiet(call("", { prompt_id: "p5" }));
  quiet(call("vault", { session_id: { x: CANARY }, prompt_id: `two words ${CANARY}` }));
  assert.deepEqual(w.usage().map((r) => [r.skill, r.source, r.session, r.prompt]), [
    ["code-review", "unknown", "s1", "p2"],
    ["security:vault", "library", null, null],
  ]);
  assert.equal(readFileSync(join(w.state, "usage.jsonl"), "utf8").includes(CANARY), false);
});

test("Codex: a $name for a library skill Codex does not hold is handed to the model for that turn, and one it holds is left to Codex", () => {
  const w = world();
  mkdirSync(join(w.lib, "big", "long"), { recursive: true });
  writeFileSync(join(w.lib, "big", "long", "SKILL.md"), `---\nname: long\ndescription: x\n---\n${"A line of the long skill.\n".repeat(400)}`);
  mkdirSync(join(w.lib, "eng", "pack", ".claude-plugin"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", ".claude-plugin", "plugin.json"), "{}");
  mkdirSync(join(w.lib, "eng", "pack", "skills", "mode"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", "skills", "mode", "SKILL.md"), '---\nname: "pack:mode"\ndescription: x\n---\n# Mode\n');
  // Installed in Codex's own folder: Codex loads it, the hook says nothing.
  mkdirSync(join(w.home, ".codex", "skills"), { recursive: true });
  symlinkSync(join(w.lib, "git", "commit"), join(w.home, ".codex", "skills", "commit"));
  const submit = (prompt) => w.hook("codex", { hook_event_name: "UserPromptSubmit", turn_id: "t9", prompt_id: undefined, prompt });
  quiet(submit("$commit this and print $HOME and $nothing"));

  const one = submit(`$vault ${CANARY}`);
  assert.equal(one.status, 0);
  assert.match(one.stdout, /^<skill>\n<name>vault<\/name>\n<path>.*security\/vault\/SKILL\.md<\/path>\n/);
  assert.match(one.stdout, /Its SKILL\.md follows in full\..*\n\n---\nname: vault/);
  assert.match(one.stdout, /<\/skill>\n$/);
  assert.equal(one.stdout.includes(CANARY), false);
  // A long skill is given whole too: Codex saves what it cuts to a file it names, and the hook says where to look.
  const long = submit("$long now");
  assert.equal(long.stdout.match(/A line of the long skill\./g).length, 400);
  assert.match(long.stdout.split("\n").slice(0, 6).join("\n"), /read the rest from the file named after "Full hook output saved to", or from .*big\/long\/SKILL\.md/);
  // A bundle skill by its prefixed name, and two skills in one prompt.
  const two = submit("$pack:mode then $vault");
  assert.equal(two.stdout.match(/<skill>/g).length, 2);
  assert.match(two.stdout, /<name>pack:mode<\/name>/);
  assert.deepEqual(
    w.usage().map((r) => [r.skill, r.via]),
    [["git:commit", "dollar"], ["security:vault", "sk-inject"], ["big:long", "sk-inject"], ["pack:mode", "sk-inject"]],
  );
  // Nothing was put in any agent's folder.
  assert.deepEqual(readdirSync(join(w.home, ".codex", "skills")), ["commit"]);
});

test("Codex: a pick from one of sync's plugins is one Codex loads itself, so the hook writes it down and prints nothing", () => {
  const w = world();
  mkdirSync(join(w.lib, "eng", "pack", ".claude-plugin"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", ".claude-plugin", "plugin.json"), "{}");
  mkdirSync(join(w.lib, "eng", "pack", "skills", "mode"), { recursive: true });
  writeFileSync(join(w.lib, "eng", "pack", "skills", "mode", "SKILL.md"), '---\nname: "pack:mode"\ndescription: x\n---\n# Mode\n');
  let turn = 0;
  // Each prompt is its own turn: the log keeps one row per skill and turn.
  const submit = (prompt) => w.hook("codex", { hook_event_name: "UserPromptSubmit", turn_id: "t9-" + turn++, prompt_id: undefined, prompt });
  // Without the plugin on disk, $security:vault is the skill by its menu name, handed over by the hook.
  assert.match(submit("$security:vault please").stdout, /<name>security:vault<\/name>/);
  // The entries as sync writes them: each names the skill it stands for.
  for (const [plugin, name, label] of [["security", "vault", "security:vault"], ["pack", "mode", "pack:mode"]]) {
    const dir = join(w.home, ".codex", "plugins", "cache", "sk", plugin, "local", "skills", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: "${name}"\ndescription: "x"\n---\n\nThis is "${label}" from the sk skill library, loaded because the user called it.\n`);
  }
  // On disk but not turned on in config.toml (a hook-run sync adds no table): Codex lists nothing, so the hook hands it over.
  assert.match(submit("$pack:mode go").stdout, /<name>pack:mode<\/name>/);
  const config = join(w.home, ".codex", "config.toml");
  writeFileSync(config, '[plugins."security@sk"]\nenabled = false\n\n[plugins."pack@sk"]\nenabled = false\n');
  assert.match(submit("$pack:mode go").stdout, /<name>pack:mode<\/name>/);
  // A category skill by its menu name too.
  assert.match(submit("$security:vault go").stdout, /<name>security:vault<\/name>/);
  // Turned on in another spelling: Codex lists it, so no hand-over.
  writeFileSync(config, '[plugins]\n"pack@sk" = { enabled = true }\n');
  quiet(submit("$pack:mode go"));
  // Switched off with the table name quoted, or every plugin switched off: handed over.
  writeFileSync(config, '["plugins"."pack@sk"]\nenabled = false\n');
  assert.match(submit("$pack:mode go").stdout, /<name>pack:mode<\/name>/);
  writeFileSync(config, '[features]\nplugins = false\n\n[plugins."pack@sk"]\nenabled = true\n');
  assert.match(submit("$pack:mode go").stdout, /<name>pack:mode<\/name>/);
  // A group Codex knows as sk-browser, its plugin off: handed over by that name.
  mkdirSync(join(w.lib, "browser", "browse"), { recursive: true });
  writeFileSync(join(w.lib, "browser", "browse", "SKILL.md"), "---\nname: browse\ndescription: x\n---\n");
  writeFileSync(config, '[plugins."browser@openai-bundled"]\nenabled = true\n\n[plugins."sk-browser@sk"]\nenabled = false\n');
  assert.match(submit("$sk-browser:browse go").stdout, /<name>sk-browser:browse<\/name>/);
  writeFileSync(config, '[plugins."security@sk"]\nenabled = true\n\n[plugins."pack@sk"]\nenabled = true\n');
  const before = w.usage().length;
  quiet(submit("$security:vault and $pack:mode please"));
  assert.deepEqual(
    w.usage().slice(before).map((r) => [r.skill, r.path, r.via, r.trigger]),
    [["security:vault", "security/vault", "dollar", "user"], ["pack:mode", "eng/pack/skills/mode", "dollar", "user"]],
  );
  // The lib plugin of earlier versions, while it is still there and on.
  for (const name of ["v/vault", "p/pack-mode"]) {
    mkdirSync(join(w.home, ".codex", "plugins", "cache", "sk", "lib", "local", "skills", name), { recursive: true });
    writeFileSync(join(w.home, ".codex", "plugins", "cache", "sk", "lib", "local", "skills", name, "SKILL.md"), "x");
  }
  writeFileSync(config, '[plugins."lib@sk"]\nenabled = true\n');
  const old = w.usage().length;
  quiet(submit("$lib:vault and $lib:pack:mode please"));
  assert.deepEqual(w.usage().slice(old).map((r) => [r.skill, r.via]), [["security:vault", "lib"], ["pack:mode", "lib"]]);
  // The bare name still reaches the model through the hook.
  assert.match(submit("$vault now").stdout, /^<skill>\n<name>vault<\/name>/);
});

test("Cursor: a menu entry's name wins over another skill whose id is the same text", () => {
  const w = world();
  for (const name of ["threat-model", "security-threat-model"]) {
    mkdirSync(join(w.lib, "security", name), { recursive: true });
    writeFileSync(join(w.lib, "security", name, "SKILL.md"), `---\nname: ${name}\ndescription: x\n---\n`);
  }
  // /security-threat-model is Cursor's entry for security/threat-model, and the id of security/security-threat-model.
  w.hook("cursor", { hook_event_name: "beforeSubmitPrompt", prompt: "/security-threat-model check this", cwd: w.lib });
  assert.deepEqual(w.usage().map((r) => r.path), ["security/threat-model"]);
});

test("OpenCode: a typed /name is the skill of that id, not a Cursor folder name", () => {
  const w = world();
  for (const name of ["threat-model", "security-threat-model"]) {
    mkdirSync(join(w.lib, "security", name), { recursive: true });
    writeFileSync(join(w.lib, "security", name, "SKILL.md"), `---\nname: ${name}\ndescription: x\n---\n`);
  }
  w.hook("opencode", { hook_event_name: "session.inbox.enqueued", prompt: "/security-threat-model check", cwd: w.lib });
  w.hook("opencode", { hook_event_name: "session.inbox.enqueued", prompt: "/security:threat-model check", cwd: w.lib, session_id: "b" });
  assert.deepEqual(w.usage().map((r) => r.path), process.platform === "win32" ? ["security/threat-model", "security/threat-model"] : ["security/security-threat-model", "security/threat-model"]);
});

// Payloads as Copilot CLI 1.0.119 sends them to hooks under Claude Code's event names.
test("Copilot CLI: a / pick of a library entry and a skill the model loads are logged; a failed load and a plain prompt are not", () => {
  const w = world();
  const pick = (name, base) => `The user explicitly invoked the "/${name}" skill. Follow its instructions now.\n\n<skill-context name="${name}">\nBase directory for this skill: ${base}\n\nBody\n\n\nARGUMENTS: go\n</skill-context>`;
  quiet(w.hook("copilot", { hook_event_name: "UserPromptSubmit", prompt: pick("security:vault", join(w.home, ".copilot", "skills", "sk-library", "security-vault")) }));
  quiet(w.hook("copilot", { hook_event_name: "UserPromptSubmit", prompt: "/security:vault but typed as plain text", session_id: "s2" }));
  mkdirSync(join(w.home, ".copilot", "skills"), { recursive: true });
  symlinkSync(join(w.lib, "git", "commit"), join(w.home, ".copilot", "skills", "commit"));
  quiet(w.hook("copilot", { hook_event_name: "PostToolUse", session_id: "s3", tool_use_id: "call_1", tool_name: "skill", tool_input: { skill: "commit" }, tool_result: { result_type: "success", text_result_for_llm: "loaded" } }));
  quiet(w.hook("copilot", { hook_event_name: "PostToolUse", session_id: "s4", tool_use_id: "call_2", tool_name: "skill", tool_input: { skill: "commit" }, tool_result: { result_type: "failure" } }));
  assert.deepEqual(w.usage().map((r) => [r.agent, r.skill, r.path, r.trigger, r.via, r.session]), [
    ["copilot", "security:vault", "security/vault", "user", "slash", "s1"],
    ["copilot", "git:commit", "git/commit", "agent", "skill-tool", "s3"],
  ]);
});

test("Copilot CLI: a picked skill sk doesn't know is logged under its own folder", () => {
  const w = world();
  const own = join(w.home, ".copilot", "skills", "notes");
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, "SKILL.md"), "---\nname: notes\ndescription: x\n---\n");
  quiet(w.hook("copilot", { hook_event_name: "UserPromptSubmit", prompt: `The user explicitly invoked the "/notes" skill. Follow its instructions now.\n\n<skill-context name="notes">\nBase directory for this skill: ${own}\n\nx\n</skill-context>` }));
  assert.deepEqual(w.usage().map((r) => [r.skill, r.source, r.trigger, r.via]), [["notes", "user", "user", "slash"]]);
});
