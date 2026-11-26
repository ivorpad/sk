// sk init, add and remove: the manifest and the agents' hooks, without editing JSON by hand.
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { agentHomes, manifestPath } from "./paths.mjs";

const TIERS = ["always-on", "core", "domain"];

function fail(message) {
  process.stderr.write(`sk: ${message}\n`);
  return 2;
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  // Through a link, so a manifest kept in a dotfiles folder stays a link.
  const target = existsSync(file) ? realpathSync(file) : file;
  writeFileSync(`${target}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${target}.tmp`, target);
}

// A flag's value, removed from args. Undefined when the flag is absent.
function take(args, flag) {
  const i = args.indexOf(flag);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value === undefined || value.startsWith("--") ? null : value;
}

// How a hook should start sk: `sk` when that name on PATH is this install,
// else this node and this script by their full paths.
function command() {
  const self = realpathSync(process.argv[1]);
  const names = process.platform === "win32" ? ["sk.cmd", "sk.exe", "sk"] : ["sk"];
  for (const dir of (process.env.PATH || "").split(delimiter).filter(Boolean)) {
    for (const name of names) {
      try {
        if (process.platform === "win32" ? existsSync(join(dir, name)) : realpathSync(join(dir, name)) === self) return "sk";
      } catch {}
    }
  }
  const quote = (s) => (/[\s"']/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
  return `${quote(process.execPath)} ${quote(self)}`;
}

// Adds sk's entries to one agent's hooks file, keeping everything already
// there. An entry sk wrote earlier, under any path, is updated in place.
function hooks(file, wanted, sk) {
  const config = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const before = JSON.stringify(config);
  config.hooks ??= {};
  for (const { event, matcher, args } of wanted) {
    const groups = (config.hooks[event] ??= []);
    const mine = new RegExp(`(^|[\\\\/"' ])sk(\\.mjs)?["']? ${args}$`);
    const text = `${sk} ${args}`;
    const old = groups.flatMap((g) => g.hooks ?? []).find((h) => typeof h.command === "string" && mine.test(h.command));
    if (old) old.command = text;
    else groups.push({ ...(matcher && { matcher }), hooks: [{ type: "command", command: text, timeout: 10 }] });
  }
  if (JSON.stringify(config) === before) return false;
  if (existsSync(file) && !existsSync(`${file}.bak-sk`)) copyFileSync(file, `${file}.bak-sk`);
  writeJson(file, config);
  return true;
}

// init [--repo <git url>] [--branch <name>] [--hooks]
export function init(args) {
  args = [...args];
  const repo = take(args, "--repo");
  const branch = take(args, "--branch");
  const withHooks = args.includes("--hooks");
  const rest = args.filter((a) => a !== "--hooks");
  if (repo === null || branch === null || rest.length > 0) return fail("usage: init [--repo <git url>] [--branch <name>] [--hooks]");
  const file = manifestPath();
  const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { version: 1, skills: {} };
  const before = JSON.stringify(manifest);
  if (repo) manifest.source = { ...manifest.source, repo, ...(branch && { branch }) };
  else if (branch && manifest.source) manifest.source.branch = branch;
  if (!existsSync(file) || JSON.stringify(manifest) !== before) {
    writeJson(file, manifest);
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);

  if (withHooks) {
    const sk = command();
    const homes = agentHomes();
    const refresh = { event: "SessionStart", args: "sync --hook" };
    const plans = [
      [homes.claude, "settings.json", [{ event: "PostToolUse", matcher: "Skill", args: "hook claude" }, { event: "UserPromptExpansion", args: "hook claude" }, refresh]],
      [homes.codex, "hooks.json", [{ event: "UserPromptSubmit", args: "hook codex" }, refresh]],
    ];
    for (const [home, name, wanted] of plans) {
      if (!existsSync(home)) {
        console.log(`No ${home}: skipped its hooks`);
        continue;
      }
      const changed = hooks(join(home, name), wanted, sk);
      console.log(`${changed ? "Added sk's hooks to" : "sk's hooks are already in"} ${join(home, name)}`);
    }
    if (existsSync(homes.codex)) console.log("Codex runs a new hook only after you open /hooks in Codex and trust it");
  }
  console.log("Next: sk add <skill name>..., then sk sync");
  return 0;
}

function edit(change) {
  const file = manifestPath();
  if (!existsSync(file)) return fail(`no manifest at ${file}; run: sk init`);
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.skills ??= {};
  const said = change(manifest.skills);
  writeJson(file, manifest);
  console.log(`${said}. Run: sk sync`);
  return 0;
}

// add <name>... [--tier always-on|core|domain]
export function add(args) {
  args = [...args];
  const tier = take(args, "--tier") ?? "core";
  if (!TIERS.includes(tier) || args.length === 0 || args.some((a) => a.startsWith("--"))) {
    return fail(`usage: add <skill name>... [--tier ${TIERS.join("|")}]`);
  }
  return edit((skills) => {
    for (const name of args) skills[name] = { ...skills[name], tier };
    return `Added ${args.join(", ")} as ${tier}`;
  });
}

// remove <name>...
export function remove(args) {
  if (args.length === 0 || args.some((a) => a.startsWith("--"))) return fail("usage: remove <skill name>...");
  return edit((skills) => {
    const gone = args.filter((name) => delete skills[name] && true);
    return `Removed ${gone.join(", ")}`;
  });
}
