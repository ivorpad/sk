// sk init, add and remove: the manifest and the agents' hooks, without editing JSON by hand.
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { agentHomes, manifestPath } from "./paths.mjs";
import { now } from "./sync.mjs";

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

// How a hook should start sk: this node and the installed `sk` by their full
// paths, because an agent started from a dock or a launcher often has neither
// on its PATH. The `sk` is the one on PATH when that is this install, a path
// that stays put across upgrades; otherwise this script, with `lasting` false.
function command() {
  const self = realpathSync(process.argv[1]);
  const names = process.platform === "win32" ? ["sk.cmd", "sk.exe", "sk"] : ["sk"];
  const quote = (s) => (/[\s"']/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
  for (const dir of (process.env.PATH || "").split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const bin = join(dir, name);
      try {
        if (process.platform === "win32") {
          if (existsSync(bin)) return { text: quote(bin), lasting: true };
        } else if (realpathSync(bin) === self) return { text: `${quote(process.execPath)} ${quote(bin)}`, lasting: true };
      } catch {}
    }
  }
  return { text: `${quote(process.execPath)} ${quote(self)}`, lasting: false };
}

// One agent's hooks file with sk's entries added, or the reason it cannot be
// done. Nothing is written here, so every file is checked before any changes.
function hooks(file, wanted, sk) {
  let config = {};
  if (existsSync(file)) {
    try {
      config = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return { problem: `${file} is not plain JSON (a comment, or a syntax error); add the hooks from the README by hand` };
    }
  }
  const odd = (v) => v !== undefined && (typeof v !== "object" || v === null);
  if (odd(config) || Array.isArray(config) || odd(config.hooks) || Array.isArray(config.hooks)) return { problem: `${file} does not hold a hooks object` };
  const before = JSON.stringify(config);
  config.hooks ??= {};
  for (const { event, matcher, args } of wanted) {
    if (config.hooks[event] !== undefined && !Array.isArray(config.hooks[event])) return { problem: `${file}: hooks.${event} is not a list` };
    const groups = (config.hooks[event] ??= []);
    // An entry sk wrote before: optional VAR=value words, optionally a node,
    // then sk under any path, then exactly these arguments. A command that
    // wraps sk in anything else (timeout, cd, env) is the user's and is left alone.
    const word = `(?:"[^"]*"|'[^']*'|\\S+)`;
    const mine = new RegExp(
      `^((?:[A-Za-z_][A-Za-z0-9_]*=\\S+\\s+)*)(?:(?=${word}\\s)["']?[^"'\\s]*node(?:\\.exe)?["']?\\s+)?["']?(?:[^"'\\s]*[\\\\/])?sk(?:\\.mjs|\\.cmd)?["']? ${args}$`,
    );
    const old = groups.flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks : [])).find((h) => typeof h?.command === "string" && mine.test(h.command));
    if (old) old.command = `${mine.exec(old.command)[1]}${sk} ${args}`;
    else groups.push({ ...(matcher && { matcher }), hooks: [{ type: "command", command: `${sk} ${args}`, timeout: 10 }] });
  }
  return { config, changed: JSON.stringify(config) !== before };
}

// init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]
// With --repo or --dir it adds that source, or updates the one of that name.
// The first source is the team's; later ones only add.
export function init(args) {
  args = [...args];
  const repo = take(args, "--repo");
  const dir = take(args, "--dir");
  const ref = take(args, "--ref") ?? take(args, "--branch");
  const name = take(args, "--name");
  const withHooks = args.includes("--hooks");
  const rest = args.filter((a) => a !== "--hooks");
  if ([repo, dir, ref, name].includes(null) || rest.length > 0 || (repo && dir)) {
    return fail("usage: init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]");
  }
  const file = manifestPath();
  const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { version: 1, skills: {} };
  const before = JSON.stringify(manifest);
  if (repo || dir || ref) {
    // An earlier manifest's single "source" becomes the first of "sources".
    manifest.sources ??= manifest.source ? [{ name: "team", ...manifest.source }] : [];
    delete manifest.source;
    const called = name ?? (manifest.sources.length === 0 || !(repo || dir) ? (manifest.sources[0]?.name ?? "team") : repo ? "personal" : "local");
    let source = manifest.sources.find((s) => s.name === called);
    if (!source) manifest.sources.push((source = { name: called }));
    if (repo) Object.assign(source, { repo });
    if (dir) Object.assign(source, { dir });
    if (ref) Object.assign(source, { ref });
    if (ref) delete source.branch;
    if (!source.repo && !source.dir) return fail(`source ${called} needs --repo or --dir`);
  }
  if (!existsSync(file) || JSON.stringify(manifest) !== before) {
    writeJson(file, manifest);
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);

  if (withHooks) {
    const sk = command();
    const homes = agentHomes();
    const refresh = { event: "SessionStart", args: "sync --hook" };
    const files = [
      // prune: the copies `sk link` made go when their session ends, and at the next start if it ended badly.
      [homes.claude, "settings.json", [{ event: "PostToolUse", matcher: "Skill", args: "hook claude" }, { event: "UserPromptExpansion", args: "hook claude" }, refresh, { event: "SessionStart", args: "prune --hook" }, { event: "SessionEnd", args: "prune --hook" }]],
      [homes.codex, "hooks.json", [{ event: "UserPromptSubmit", args: "hook codex" }, refresh]],
    ];
    const plans = files.filter(([home]) => existsSync(home)).map(([home, name, wanted]) => ({ file: join(home, name), ...hooks(join(home, name), wanted, sk.text) }));
    const problems = plans.filter((p) => p.problem);
    if (problems.length > 0) return fail(`${problems.map((p) => p.problem).join("; ")}. No hooks file was changed`);
    for (const [home] of files.filter(([home]) => !existsSync(home))) console.log(`No ${home}: skipped its hooks`);
    for (const plan of plans) {
      if (plan.changed) {
        if (existsSync(plan.file) && !existsSync(`${plan.file}.bak-sk`)) copyFileSync(plan.file, `${plan.file}.bak-sk`);
        writeJson(plan.file, plan.config);
      }
      console.log(`${plan.changed ? "Added sk's hooks to" : "sk's hooks are already in"} ${plan.file}`);
    }
    if (!sk.lasting) console.log(`sk is not on your PATH, so the hooks run ${sk.text}, which may not last; install it with npm install -g and run init --hooks again`);
    if (existsSync(homes.codex)) console.log("Codex runs a new or changed hook only after you open /hooks in Codex and trust it");
  }
  console.log("Next: sk add <skill name>...");
  return 0;
}

// Changes the manifest's skill list and installs the result in every agent's
// folder at once. If the new list cannot be installed, the manifest goes back
// to what it was.
function edit(change) {
  const file = manifestPath();
  if (!existsSync(file)) return fail(`no manifest at ${file}; run: sk init`);
  const text = readFileSync(file, "utf8");
  const manifest = JSON.parse(text);
  manifest.skills ??= {};
  const said = change(manifest.skills);
  if (typeof said === "number") return said;
  writeJson(file, manifest);
  const code = now();
  if (code !== 0) {
    writeFileSync(realpathSync(file), text);
    process.stderr.write(`sk: the manifest is back as it was\n`);
    return code;
  }
  console.log(said);
  return 0;
}

// add <name>... [--tier always-on|core|domain] [--from <source>]
export function add(args) {
  args = [...args];
  const tier = take(args, "--tier") ?? "core";
  const from = take(args, "--from");
  if (!TIERS.includes(tier) || from === null || args.length === 0 || args.some((a) => a.startsWith("--"))) {
    return fail(`usage: add <skill name>... [--tier ${TIERS.join("|")}] [--from <source>]`);
  }
  return edit((skills) => {
    for (const name of args) skills[name] = { ...skills[name], tier, ...(from && { from }) };
    return `Added ${args.join(", ")} as ${tier}${from ? ` from ${from}` : ""}`;
  });
}

// remove <name>...
export function remove(args) {
  if (args.length === 0 || args.some((a) => a.startsWith("--"))) return fail("usage: remove <skill name>...");
  return edit((skills) => {
    const absent = args.filter((name) => !(name in skills));
    if (absent.length > 0) return fail(`${absent.join(", ")} not in your manifest; a skill a source lists for everyone is removed in that source`);
    for (const name of args) delete skills[name];
    return `Removed ${args.join(", ")}`;
  });
}
