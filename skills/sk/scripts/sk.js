#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target2, all) => {
  for (var name in all)
    __defProp(target2, name, { get: all[name], enumerable: true });
};

// package.json
var package_default;
var init_package = __esm({
  "package.json"() {
    package_default = {
      name: "@ivorpad/sk",
      version: "0.4.0",
      description: "One skill that loads every other skill on demand, and a CLI that installs the few you always want into Claude Code, Codex, OpenCode and Cursor from one manifest.",
      license: "MIT",
      author: "Ivor Padilla",
      homepage: "https://github.com/ivorpad/sk",
      repository: {
        type: "git",
        url: "git+https://github.com/ivorpad/sk.git"
      },
      keywords: [
        "skills",
        "agent-skills",
        "claude-code",
        "codex",
        "cursor",
        "opencode"
      ],
      bin: {
        sk: "skills/sk/scripts/sk.js"
      },
      files: [
        "skills/sk"
      ],
      engines: {
        node: ">=24"
      },
      scripts: {
        build: "node scripts/build.ts",
        typecheck: "tsc --noEmit",
        test: 'node --test "test/*.test.{mjs,ts}"'
      },
      optionalDependencies: {
        "@cloudflare/codemode": "0.5.6",
        "@modelcontextprotocol/sdk": "1.26.0",
        "@opentelemetry/otlp-transformer": "0.209.0",
        esbuild: "0.28.2",
        miniflare: "4.20260730.0"
      },
      devDependencies: {
        "@types/node": "^24.19.4",
        "jsonc-parser": "3.3.1",
        "smol-toml": "1.9.1",
        typescript: "~5.9.3"
      },
      type: "module",
      imports: {
        "#sk-cli": "./skills/sk/scripts/sk.js"
      }
    };
  }
});

// src/distribution.ts
import { fileURLToPath } from "node:url";
var version, cliURL, cliPath, scriptAsset;
var init_distribution = __esm({
  "src/distribution.ts"() {
    "use strict";
    init_package();
    version = package_default.version;
    cliURL = import.meta.resolve("#sk-cli");
    cliPath = fileURLToPath(cliURL);
    scriptAsset = (name) => fileURLToPath(new URL(name, cliURL));
  }
});

// src/library.ts
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
function field(file, key2) {
  const text = readFileSync(file, "utf8");
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const lines = fm.split(/\r?\n/);
  const i = lines.findIndex((l) => l.startsWith(`${key2}:`));
  if (i === -1) return "";
  let value = lines[i].slice(key2.length + 1).trim();
  const block = /^[>|][-+]?$/.test(value);
  if (value === "" || block) {
    const lines2 = [];
    for (let j = i + 1; j < lines.length && /^(\s+\S|\s*$)/.test(lines[j]); j++) {
      lines2.push(lines[j].trim());
    }
    value = lines2.join(" ");
  }
  return (block ? value : unquote(value)).trim();
}
function unquote(value) {
  const double = /^"(.*)"$/s.exec(value);
  if (double) {
    return double[1].replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])/g, (all, e) => {
      if (/^[xuU]./.test(e)) {
        const code = parseInt(e.slice(1), 16);
        return code <= 1114111 ? String.fromCodePoint(code) : all;
      }
      return Object.hasOwn(ESCAPES, e) ? ESCAPES[e] : all;
    });
  }
  const single = /^'(.*)'$/s.exec(value);
  return single ? single[1].replace(/''/g, "'") : value;
}
function localSkills() {
  return skillsIn(library);
}
function skillsIn(library2) {
  if (!existsSync(library2)) return [];
  const found = [];
  const visited = /* @__PURE__ */ new Set();
  const walk = (dir, path, category, bundle) => {
    const real4 = realpathSync(dir);
    if (visited.has(real4)) return;
    visited.add(real4);
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: basename(dir), category, dir, path, bundle });
      return;
    }
    for (const sub of folders(dir)) walk(join(dir, sub), `${path}/${sub}`, category, bundle);
  };
  const rootBundle = bundleAt(library2, basename(library2));
  for (const top of folders(library2)) {
    const dir = join(library2, top);
    if (rootBundle && top === "skills") {
      walk(dir, top, "", rootBundle);
      continue;
    }
    if (existsSync(join(dir, "SKILL.md"))) {
      found.push({ name: top, category: "", dir, path: top });
      continue;
    }
    const topBundle = bundleAt(dir, top);
    if (topBundle) {
      walk(dir, top, "", topBundle);
      continue;
    }
    for (const sub of folders(dir)) {
      const inner = join(dir, sub);
      if (existsSync(join(inner, "SKILL.md"))) found.push({ name: sub, category: top, dir: inner, path: `${top}/${sub}` });
      else {
        const bundle = bundleAt(inner, sub);
        if (bundle) walk(inner, `${top}/${sub}`, top, bundle);
      }
    }
  }
  return found.map((s) => {
    const file = join(s.dir, "SKILL.md");
    const title = field(file, "name");
    return { ...s, name: title.includes(":") ? title : s.name, file, title, description: field(file, "description") };
  });
}
function bundleAt(dir, fallback) {
  for (const marker of [".claude-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"]) {
    const file = join(dir, marker);
    if (existsSync(file)) {
      if (marker === "plugin.json" && !existsSync(join(dir, "skills"))) continue;
      try {
        const name = JSON.parse(readFileSync(file, "utf8"))?.name;
        return typeof name === "string" && name ? name : fallback;
      } catch {
        return fallback;
      }
    }
  }
}
function folders(dir) {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && e.name !== "node_modules").filter((e) => e.isDirectory() || e.isSymbolicLink() && isFolder(join(dir, e.name))).map((e) => e.name).sort();
}
function isFolder(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
var library, ESCAPES;
var init_library = __esm({
  "src/library.ts"() {
    "use strict";
    library = process.env.SKILLS_HOME || join(homedir(), ".skills");
    ESCAPES = { 0: "\0", a: "\x07", b: "\b", t: "	", "	": "	", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1B", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\x85", _: "\xA0", L: "\u2028", P: "\u2029" };
  }
});

// src/manifest-data.ts
function isTier(value) {
  return tiers.some((tier) => tier === value);
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isSource(value) {
  if (!isObject(value) || typeof value.name !== "string" || !value.name) return false;
  const fields = ["dir", "repo", "path", "ref", "branch", "commit"];
  return fields.every((field3) => value[field3] == null || typeof value[field3] === "string") && Boolean(value.dir || value.repo);
}
function manifestSources(manifest, defaultLibrary) {
  if (!isObject(manifest)) throw new Error("the manifest must be an object");
  let list2 = manifest.sources;
  if (list2 == null) {
    if (manifest.source == null) return [{ name: "library", dir: defaultLibrary }];
    if (!isObject(manifest.source)) throw new Error('the manifest needs a "source" object');
    list2 = [{ name: "team", ...manifest.source }];
  }
  if (!Array.isArray(list2)) throw new Error('the manifest needs a "sources" list');
  if (!list2.every(isSource)) throw new Error('every source needs a "name" and either a "repo" or a "dir" with string source fields');
  const names = list2.map((source) => source.name);
  if (new Set(names).size !== names.length) throw new Error(`two sources share a name: ${names.join(", ")}`);
  return list2;
}
var tiers;
var init_manifest_data = __esm({
  "src/manifest-data.ts"() {
    "use strict";
    tiers = ["always-on", "core", "domain"];
  }
});

// src/paths.ts
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";
function base(xdg, unix, win) {
  const directory = env[xdg];
  if (directory) return join2(directory, "sk");
  if (windows) return join2(win[0] || join2(homedir2(), "AppData", win[1]), "sk", win[2] ?? "");
  return join2(homedir2(), ...unix, "sk");
}
var env, windows, manifestPath, stateDir, dataDir, agentHomes;
var init_paths = __esm({
  "src/paths.ts"() {
    "use strict";
    env = process.env;
    windows = process.platform === "win32";
    manifestPath = () => env.SK_MANIFEST || join2(base("XDG_CONFIG_HOME", [".config"], [env.APPDATA, "Roaming"]), "manifest.json");
    stateDir = () => env.SK_STATE || base("XDG_STATE_HOME", [".local", "state"], [env.LOCALAPPDATA, "Local", "state"]);
    dataDir = () => env.SK_DATA || base("XDG_DATA_HOME", [".local", "share"], [env.LOCALAPPDATA, "Local", "data"]);
    agentHomes = () => ({
      claude: env.CLAUDE_CONFIG_DIR || join2(homedir2(), ".claude"),
      codex: env.CODEX_HOME || join2(homedir2(), ".codex"),
      opencode: join2(env.XDG_CONFIG_HOME || join2(homedir2(), ".config"), "opencode"),
      cursor: join2(homedir2(), ".cursor"),
      // ~/.agents/skills, which Codex, OpenCode and Cursor all read.
      shared: join2(homedir2(), ".agents")
    });
  }
});

// src/source.mjs
import { spawnSync } from "node:child_process";
import { existsSync as existsSync2, mkdirSync, mkdtempSync, readdirSync as readdirSync2, rmSync, statSync as statSync2 } from "node:fs";
import { homedir as homedir3, tmpdir } from "node:os";
import { dirname, join as join3 } from "node:path";
function canonical(repo) {
  return String(repo).trim().replace(/^[^@/\s]+@([^:/]+):/, "https://$1/").replace(/^[a-z+]+:\/\/(?:[^/@\s]+@)?/i, "https://").replace(/\/+$/, "").replace(/\.git$/, "").toLowerCase();
}
function checkoutPath(source) {
  if (source.path) return source.path.replace(/^~(?=$|\/)/, homedir3());
  const slug = canonical(source.repo).split(/[/:]/).filter(Boolean).slice(-2).join("-").replace(/[^a-z0-9._-]/g, "-");
  const before = join3(dataDir(), "checkouts", slug);
  return existsSync2(before) ? before : join3(dataDir(), "sources", slug);
}
function git(dir, args2, timeout = 6e4) {
  const result = spawnSync("git", dir ? ["-C", dir, ...args2] : args2, {
    encoding: "utf8",
    timeout,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || "ssh -oBatchMode=yes"
    }
  });
  const ok = result.status === 0 && !result.error;
  const said = (result.stderr || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const why = result.error?.code === "ETIMEDOUT" ? `no answer in ${timeout / 1e3} s` : plain(said.find((l) => /^(fatal|error)|rejected|clobber/i.test(l)) ?? said.pop() ?? `git exited ${result.status}`);
  return { ok, out: (result.stdout || "").trim(), why };
}
function prepare(source, { dry, unattended, timeout }) {
  if (!source.repo) throw new Refusal(`the manifest's "source" needs a "repo"`);
  const dir = checkoutPath(source);
  const managed = !source.path;
  const branch = source.ref || source.branch || "main";
  const notes = [];
  const result = { dir, root: dir, head: null, target: null, ref: branch, kind: "branch", notes, done: () => {
  }, move: () => {
  } };
  const pick = (at) => {
    const find = (name) => git(at, ["rev-parse", "--verify", "--quiet", name]).out;
    if (source.commit) return find(`${source.commit}^{commit}`);
    const tip = find(`refs/remotes/origin/${branch}`);
    const tag = find(`refs/tags/${branch}^{commit}`);
    if (tip && tag) throw new Refusal(`${plain(source.repo)} has both a branch and a tag named ${branch}; pin "commit", or rename one`);
    result.kind = tag ? "tag" : "branch";
    return tip || tag;
  };
  const missing = (at) => new Refusal(`${plain(source.repo)} has no ${source.commit ? `commit ${source.commit}` : `branch or tag ${branch}`} that ${at} knows of`);
  if (!existsSync2(join3(dir, ".git"))) {
    if (!managed) throw new Refusal(`${dir} is not a git checkout; clone ${plain(source.repo)} there, or drop "path" to let sync keep its own`);
    if (existsSync2(dir) && readdirSync2(dir).length > 0) throw new Refusal(`${dir} exists and is not a git checkout; move it away`);
    if (unattended) throw new Refusal(`no checkout of ${plain(source.repo)} yet; run sync once by hand`);
    const into = dry ? join3(mkdtempSync(join3(tmpdir(), "sk-preview-")), "clone") : dir;
    mkdirSync(dirname(into), { recursive: true });
    const clone = git(void 0, ["clone", "--quiet", "--branch", branch, source.repo, into], Math.max(timeout, 3e5));
    if (!clone.ok) throw new Refusal(`could not clone ${plain(source.repo)}: ${clone.why}`);
    if (dry) {
      result.done = () => rmSync(dirname(into), { recursive: true, force: true });
      result.target = pick(into);
      if (!result.target) throw result.done(), missing("a fresh clone");
      if (source.commit) git(into, ["checkout", "--quiet", "--detach", result.target]);
      result.root = into;
      notes.push(`would clone ${plain(source.repo)} to ${dir}`);
      return result;
    }
    notes.push(`cloned ${plain(source.repo)} to ${dir}`);
  }
  git(dir, ["worktree", "prune"]);
  for (const name of readdirSync2(tmpdir())) {
    const old = join3(tmpdir(), name);
    try {
      if (name.startsWith("sk-preview-") && Date.now() - statSync2(old).mtimeMs > 36e5) rmSync(old, { recursive: true, force: true });
    } catch {
    }
  }
  const origin = git(dir, ["remote", "get-url", "origin"]).out;
  if (canonical(origin) !== canonical(source.repo)) {
    throw new Refusal(`${dir} is a checkout of ${plain(origin)}, not ${plain(source.repo)}`);
  }
  const changed = git(dir, ["status", "--porcelain"]).out.split("\n").filter(Boolean);
  if (changed.length > 0) {
    throw new Refusal(
      `${dir} has ${changed.length} uncommitted change(s), the first being "${changed[0].trim()}". Commit, stash or discard them; sync changed nothing`
    );
  }
  let fetched = 0;
  try {
    fetched = statSync2(join3(dir, ".git", "FETCH_HEAD")).mtimeMs;
  } catch {
  }
  if (!(unattended && Date.now() - fetched < 6e5)) {
    const fetch2 = git(dir, ["fetch", "--quiet", "--tags", "origin", "+refs/heads/*:refs/remotes/origin/*"], timeout);
    if (!fetch2.ok) notes.push(`could not fetch from ${plain(source.repo)} (${fetch2.why}); using what is already here`);
  }
  const target2 = pick(dir);
  if (!target2) throw missing(dir);
  const head = git(dir, ["rev-parse", "HEAD"]).out;
  result.head = head;
  result.target = target2;
  if (head === target2) return result;
  if (!managed) {
    const on = git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"]).out;
    if (source.commit || result.kind !== "branch" || on !== branch) {
      throw new Refusal(
        `${dir} is your own checkout, on ${on || "no branch"} at ${head.slice(0, 12)}; sync only fast-forwards ${branch} there. Move it to ${target2.slice(0, 12)} yourself, or drop "path"`
      );
    }
    if (git(dir, ["merge-base", "--is-ancestor", target2, head]).ok) {
      notes.push(`${dir} has commits origin/${branch} lacks; linking what is checked out`);
      result.target = head;
      return result;
    }
    if (!git(dir, ["merge-base", "--is-ancestor", head, target2]).ok) {
      throw new Refusal(`${dir} cannot fast-forward to origin/${branch} (it has commits origin lacks); push or rebase them`);
    }
  }
  const preview = mkdtempSync(join3(tmpdir(), "sk-preview-"));
  const add2 = git(dir, ["worktree", "add", "--quiet", "--detach", preview, target2]);
  if (!add2.ok) throw new Refusal(`could not open ${target2.slice(0, 12)} to check it: ${add2.why}`);
  result.root = preview;
  result.done = () => {
    git(dir, ["worktree", "remove", "--force", preview]);
    result.done = () => {
    };
  };
  result.move = () => {
    result.done();
    const moved = managed ? git(dir, ["checkout", "--quiet", "--detach", target2]) : git(dir, ["merge", "--quiet", "--ff-only", `refs/remotes/origin/${branch}`]);
    if (!moved.ok) throw new Refusal(`could not move ${dir} to ${target2.slice(0, 12)}: ${moved.why}`);
  };
  return result;
}
var Refusal, plain;
var init_source = __esm({
  "src/source.mjs"() {
    "use strict";
    init_paths();
    Refusal = class extends Error {
    };
    plain = (text) => String(text).replace(/\/\/[^/@\s]+@/g, "//");
  }
});

// src/sources.mjs
import { existsSync as existsSync3, readFileSync as readFileSync2, realpathSync as realpathSync2 } from "node:fs";
import { homedir as homedir4 } from "node:os";
function libraries() {
  let roots = [];
  try {
    roots = manifestSources(JSON.parse(readFileSync2(manifestPath(), "utf8")), library).map((s) => s.dir ? tilde(s.dir) : checkoutPath(s));
  } catch {
  }
  return unique([...roots, library]);
}
function unique(roots) {
  const seen = /* @__PURE__ */ new Set();
  return roots.filter((root) => {
    let key2 = root;
    try {
      key2 = realpathSync2(root);
    } catch {
    }
    return !seen.has(key2) && seen.add(key2);
  });
}
function catalog(roots = libraries(), { includeSelf = false } = {}) {
  const all = roots.flatMap((root) => skillsIn(root)).filter((s) => includeSelf || s.name !== "sk");
  const count3 = /* @__PURE__ */ new Map();
  for (const s of all) count3.set(s.name, (count3.get(s.name) ?? 0) + 1);
  return all.map((s) => count3.get(s.name) > 1 ? { ...s, id: s.category ? `${s.category}-${s.name}` : s.name, target: s.path } : { ...s, id: s.name, target: s.name });
}
function layers(manifest, lock, { dry, unattended, frozen, timeout }) {
  const opened = [];
  try {
    for (const source of manifestSources(manifest, library)) {
      if (source.dir) {
        const dir = tilde(source.dir);
        opened.push({ name: source.name, root: dir, home: dir, notes: existsSync3(dir) ? [] : [`${dir} does not exist`], done: () => {
        }, move: () => {
        } });
        continue;
      }
      const pinned = frozen ? lock.sources?.[source.name]?.commit : void 0;
      if (frozen && !pinned) throw new Refusal(`--frozen needs ${source.name} in the lock file; run sync once without it`);
      const checkout = prepare({ ...source, ...pinned && { commit: pinned } }, { dry, unattended, timeout });
      opened.push({ name: source.name, repo: source.repo, home: checkout.dir, ...checkout });
    }
  } catch (e) {
    for (const layer of opened) layer.done();
    throw e;
  }
  return opened;
}
var tilde;
var init_sources = __esm({
  "src/sources.mjs"() {
    "use strict";
    init_manifest_data();
    init_library();
    init_paths();
    init_source();
    tilde = (path) => path.replace(/^~(?=$|[\\/])/, homedir4());
  }
});

// src/skill.mjs
import { createHash } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync3, statSync as statSync3, writeFileSync } from "node:fs";
import { dirname as dirname2, join as join4, resolve } from "node:path";
function files() {
  const skill2 = readFileSync3(scriptAsset("../SKILL.md"), "utf8");
  const note = "<!-- Generated by `sk skill write` from the sk package. Edit it there, not here. -->\n";
  const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(skill2)?.[0] ?? "";
  return { "SKILL.md": fm + note + skill2.slice(fm.length), "scripts/sk.mjs": LAUNCHER };
}
function state(dir) {
  let mark;
  try {
    mark = JSON.parse(readFileSync3(join4(dir, MARK), "utf8"));
  } catch {
  }
  if (mark === null || typeof mark !== "object") return Object.keys(files()).some((f) => existsSync4(join4(dir, f))) ? "foreign" : "absent";
  const now2 = digest(onDisk(dir));
  if (now2 !== mark.digest) return "edited";
  return now2 === digest(files()) ? "current" : "stale";
}
function write(dir) {
  const set = files();
  for (const [name, text] of Object.entries(set)) {
    mkdirSync2(dirname2(join4(dir, name)), { recursive: true });
    writeFileSync(join4(dir, name), text);
  }
  writeFileSync(join4(dir, MARK), `${JSON.stringify({ by: `sk ${version}`, digest: digest(set) }, null, 2)}
`);
}
function refresh(dir, { dry }) {
  const was = state(dir);
  if (was === "stale" && !dry) write(dir);
  return was;
}
function skill(args2) {
  const [verb, target2, ...flags2] = args2;
  if (verb !== "write" || !target2 || flags2.some((f) => f !== "--force")) {
    process.stderr.write("sk: usage: skill write <folder> [--force]\n");
    return 2;
  }
  const dir = resolve(target2);
  if (existsSync4(dir) && !statSync3(dir).isDirectory()) {
    process.stderr.write(`sk: ${dir} is a file; skill write needs a folder
`);
    return 1;
  }
  const was = state(dir);
  if ((was === "foreign" || was === "edited") && !flags2.includes("--force")) {
    process.stderr.write(`sk: ${dir} holds a skill ${was === "foreign" ? "sk did not generate" : "that was edited after sk generated it"}; move it away, or pass --force to replace SKILL.md and scripts/sk.mjs
`);
    return 1;
  }
  write(dir);
  console.log(was === "current" ? `${dir} is already current` : `Wrote sk's skill to ${dir} (SKILL.md, scripts/sk.mjs, ${MARK})`);
  return 0;
}
var MARK, LAUNCHER, digest, onDisk;
var init_skill = __esm({
  "src/skill.mjs"() {
    "use strict";
    init_distribution();
    MARK = ".sk-generated.json";
    LAUNCHER = `#!/usr/bin/env node
// Generated by \`sk skill write\`. Do not edit: sk's code lives in the installed
// package, and this file only runs it with the same arguments.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { constants } from "node:os";
import { delimiter, dirname, join } from "node:path";

const names = process.platform === "win32" ? ["sk.cmd", "sk"] : ["sk"];
const folders = [dirname(process.execPath), ...(process.env.PATH ?? "").split(delimiter).filter(Boolean)];
// SK_BIN names the sk to run, for a machine with more than one.
const found = process.env.SK_BIN || folders.flatMap((f) => names.map((n) => join(f, n))).find((p) => existsSync(p));
const missing = () => {
  console.error("sk is not installed. Install it with: npm install -g github:ivorpad/sk");
  process.exit(127);
};
if (!found || !existsSync(found)) missing();
// sk itself is a node script and runs under this node. A shim another package
// manager wrote (a shell script, a .cmd) is run as the program it is.
const script = realpathSync(found);
const isNode = /.(mjs|js|cjs)$/.test(script) || /^#!.*\bnode\b/.test(readFileSync(script, "utf8").slice(0, 200));
const args = process.argv.slice(2);
const child = isNode ? spawn(process.execPath, [script, ...args], { stdio: "inherit" }) : spawn(found, args, { stdio: "inherit", shell: process.platform === "win32" });
child.on("error", missing);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? 128 + (constants.signals[signal] ?? 0)));
`;
    digest = (set) => createHash("sha256").update(Object.keys(set).sort().map((k) => `${k}\0${set[k]}\0`).join("")).digest("hex").slice(0, 16);
    onDisk = (dir) => Object.fromEntries(Object.keys(files()).map((f) => [f, existsSync4(join4(dir, f)) ? readFileSync3(join4(dir, f), "utf8") : ""]));
  }
});

// src/mcp.mjs
import { existsSync as existsSync5, readFileSync as readFileSync4, realpathSync as realpathSync3 } from "node:fs";
import { createServer } from "node:http";
import { join as join5 } from "node:path";
function mcp(flags2) {
  const brief = (s) => s.description.length > 200 ? `${s.description.slice(0, 199)}\u2026` : s.description;
  const listed = () => catalog();
  const find = (id2) => listed().find((s) => s.id === id2);
  const handedOver = (s) => {
    let dir = s.dir;
    try {
      dir = realpathSync3(s.dir);
    } catch {
    }
    return [
      `The user called the skill "${s.id}" from the sk library. It is not installed in this agent: sk hands it over for this request.`,
      `Follow the SKILL.md below as your instructions. Its other files are in ${dir}; read relative paths from there.`,
      "The user's request for it is what they typed with this command, or their next message. With no request yet, say the skill is loaded and wait for one.",
      "",
      `<SKILL.md path="${join5(dir, "SKILL.md")}">`,
      readFileSync4(join5(dir, "SKILL.md"), "utf8").trimEnd(),
      "</SKILL.md>"
    ].join("\n");
  };
  const makeHandlers = (withResources2, whole = false) => {
    const handlers2 = {
      initialize: (p) => ({
        protocolVersion: p?.protocolVersion ?? "2025-06-18",
        capabilities: {
          prompts: { listChanged: true },
          tools: {},
          ...withResources2 && { resources: { listChanged: true } }
        },
        serverInfo: { name: "sk", version }
      }),
      ping: () => ({}),
      "tools/list": () => ({ tools: [] }),
      "prompts/list": () => ({
        prompts: listed().map((s) => ({
          name: s.id,
          title: s.title || s.name,
          description: brief(s) || `Library skill ${s.path}`
        }))
      }),
      // No arguments: Claude Code splits what follows the command at spaces and
      // hands the server one word per declared argument. The model still gets
      // the whole text in a <command-args> tag next to this prompt (Claude Code
      // 2.1.317), so the prompt points the model there.
      "prompts/get": (p) => {
        const s = find(p?.name);
        if (!s) throw { code: -32602, message: `no skill named ${p?.name} in ${libraries().join(", ")}` };
        if (whole) return { description: brief(s), messages: [{ role: "user", content: { type: "text", text: handedOver(s) } }] };
        const text = `Load the library skill "${s.target}". Step 1: call the Skill tool with skill "sk" (or "sk:sk" if it is listed that way) and args "link ${s.target}". Step 2: do what sk's instructions say for an agent with a Skill tool, which Claude Code has: run its link command for "${s.target}", call the Skill tool with the name that command prints, then run the unlink command it prints. Only an agent with no Skill tool, or a link that fails, takes the text path (use ${s.target} --out). Text typed after this command (the <command-args> tag) is the user's request for the loaded skill; act on it after these steps.`;
        return { description: brief(s), messages: [{ role: "user", content: { type: "text", text } }] };
      }
    };
    if (withResources2) {
      Object.assign(handlers2, {
        "resources/list": () => ({
          resources: listed().map((s) => ({
            uri: s.id,
            name: s.id,
            title: s.title || s.name,
            description: brief(s),
            mimeType: "text/plain"
          }))
        }),
        "resources/templates/list": () => ({ resourceTemplates: [] }),
        "resources/read": (p) => {
          const s = find(p?.uri);
          if (!s) throw { code: -32002, message: `no skill named ${p?.uri} in ${libraries().join(", ")}` };
          const text = `Library skill ${s.target} (${s.path}). The user picked it; load it with: node <sk> use ${s.target}`;
          return { contents: [{ uri: s.id, mimeType: "text/plain", text }] };
        }
      });
    }
    return handlers2;
  };
  const answer = (handlers2, msg) => {
    if (msg === null || typeof msg !== "object" || msg.id === void 0 || msg.method === void 0) return null;
    const handler = Object.hasOwn(handlers2, msg.method) ? handlers2[msg.method] : void 0;
    if (!handler) return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `unknown method ${msg.method}` } };
    try {
      return { jsonrpc: "2.0", id: msg.id, result: handler(msg.params) };
    } catch (e) {
      return { jsonrpc: "2.0", id: msg.id, error: { code: e.code ?? -32603, message: e.message ?? String(e) } };
    }
  };
  const names = () => libraries().filter((root) => existsSync5(root)).flatMap((root) => folders(root).flatMap((top) => existsSync5(join5(root, top, "SKILL.md")) ? [`${root}/${top}`] : folders(join5(root, top)).map((sub) => `${root}/${top}/${sub}`))).join("\n");
  const scan = () => {
    try {
      return names();
    } catch {
      return null;
    }
  };
  const watch = (onChange) => {
    let seen = scan() ?? "";
    setInterval(() => {
      const now2 = scan();
      if (now2 === null || now2 === seen) return;
      seen = now2;
      onChange();
    }, 5e3).unref();
  };
  const at = flags2.indexOf("--http");
  if (at !== -1) return serveHttp(flags2[at + 1], makeHandlers, answer, watch);
  const withResources = flags2.includes("--resources");
  const handlers = makeHandlers(withResources, flags2.includes("--text"));
  const send2 = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}
`);
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        send2({ id: null, error: { code: -32700, message: "parse error" } });
        continue;
      }
      const reply = answer(handlers, msg);
      if (reply) send2(reply);
    }
  });
  process.stdin.on("end", () => {
    setTimeout(() => process.exit(0), 2e3).unref();
    process.stdout.write("", () => process.exit(0));
  });
  watch(() => {
    send2({ method: "notifications/prompts/list_changed" });
    if (withResources) send2({ method: "notifications/resources/list_changed" });
  });
}
function serveHttp(spec, makeHandlers, answer, watch) {
  const [given, port] = spec?.includes(":") ? [spec.slice(0, spec.lastIndexOf(":")), spec.slice(spec.lastIndexOf(":") + 1)] : ["127.0.0.1", spec];
  const host = given.replace(/^\[(.*)\]$/, "$1");
  if (!/^\d+$/.test(port ?? "") || Number(port) > 65535) {
    console.error("usage: node sk.mjs mcp --http [host:]port");
    process.exit(2);
  }
  const endpoints = { "/mcp": makeHandlers(false), "/mcp/resources": makeHandlers(true), "/mcp/text": makeHandlers(false, true) };
  const streams = /* @__PURE__ */ new Set();
  const json = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body === void 0 ? void 0 : JSON.stringify(body));
  };
  const server = createServer((req, res) => {
    const path = String(req.url ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
    const handlers = endpoints[path];
    if (!handlers) return json(res, 404, { error: "not found; use /mcp, /mcp/resources or /mcp/text" });
    if (req.headers.origin && !LOCAL_ORIGIN.test(req.headers.origin)) return json(res, 403, { error: "origin not allowed" });
    if (req.method === "GET") {
      if (!String(req.headers.accept ?? "").includes("text/event-stream")) {
        res.writeHead(405, { Allow: "POST, GET" });
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(": sk\n\n");
      const stream = { res, withResources: path === "/mcp/resources" };
      streams.add(stream);
      req.on("close", () => streams.delete(stream));
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST, GET" });
      return res.end();
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY) return void chunks.push(chunk);
      if (!res.headersSent) json(res, 413, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "request body over 1 MiB" } });
      req.destroy();
    });
    req.on("end", () => {
      if (size > MAX_BODY) return;
      let msg;
      try {
        msg = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
      }
      if (msg === null || typeof msg !== "object" || Array.isArray(msg) && msg.length === 0) {
        return json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "not a JSON-RPC message" } });
      }
      const replies = (Array.isArray(msg) ? msg : [msg]).map((m) => answer(handlers, m)).filter(Boolean);
      if (replies.length === 0) {
        res.writeHead(202);
        return res.end();
      }
      json(res, 200, Array.isArray(msg) ? replies : replies[0]);
    });
  });
  setInterval(() => {
    for (const { res } of streams) res.write(": ping\n\n");
  }, 25e3).unref();
  watch(() => {
    for (const { res, withResources } of streams) {
      res.write(`event: message
data: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/prompts/list_changed" })}

`);
      if (withResources) {
        res.write(`event: message
data: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/resources/list_changed" })}

`);
      }
    }
  });
  server.listen(Number(port), host, () => console.error(`sk mcp: http://${host}:${server.address().port}/mcp, /mcp/resources and /mcp/text`));
}
var LOCAL_ORIGIN, MAX_BODY;
var init_mcp = __esm({
  "src/mcp.mjs"() {
    "use strict";
    init_distribution();
    init_library();
    init_sources();
    LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
    MAX_BODY = 1 << 20;
  }
});

// src/adapt.mjs
import { cpSync, existsSync as existsSync6, mkdirSync as mkdirSync3, readFileSync as readFileSync5, renameSync, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname3, join as join6 } from "node:path";
function requests(text) {
  const fm = frontmatter(text);
  const meta = /^metadata:\s*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(`${fm}
`)?.[1] ?? "";
  const value = (key2) => {
    const raw = new RegExp(`^[ \\t]+${key2}:[ \\t]*(.*)$`, "m").exec(meta)?.[1]?.trim();
    if (raw === void 0) return void 0;
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    return quoted ? quoted[2] : raw.replace(/\s+#.*$/, "").trim();
  };
  return { explicit: value("sk-invocation") === "explicit", paths: value("sk-paths") };
}
function adaptation(agent, dir) {
  const file = join6(dir, "SKILL.md");
  if (!existsSync6(file)) return void 0;
  const asks = requests(readFileSync5(file, "utf8"));
  const table = SPELLINGS[agent] ?? {};
  const steps = [];
  if (existsSync6(join6(dir, "overlays"))) steps.push(["base-only", (copy) => rmSync2(join6(copy, "overlays"), { recursive: true, force: true })]);
  if (asks.explicit && table.explicit) steps.push(["explicit", table.explicit]);
  if (asks.paths && table.paths) steps.push(["paths", table.paths(asks.paths)]);
  return steps.length > 0 ? { id: steps.map(([name]) => name).join("+"), steps: steps.map(([, run3]) => run3) } : void 0;
}
function materialize({ from, dir, change, digest: digest3, skill: skill2, agent }) {
  const staged2 = `${dir}.tmp-${process.pid}`;
  rmSync2(staged2, { recursive: true, force: true });
  mkdirSync3(dirname3(dir), { recursive: true });
  cpSync(from, staged2, { recursive: true, dereference: true, filter: (path) => !/[\\/]\.git$/.test(path) });
  for (const step2 of change.steps) step2(staged2);
  writeFileSync2(join6(staged2, ".sk-adapted.json"), `${JSON.stringify({ skill: skill2, agent, change: change.id, digest: digest3 })}
`);
  rmSync2(dir, { recursive: true, force: true });
  renameSync(staged2, dir);
}
var frontmatter, field2, codexPolicy, noModel, SPELLINGS;
var init_adapt = __esm({
  "src/adapt.mjs"() {
    "use strict";
    frontmatter = (text) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
    field2 = (name, value) => (dir) => {
      const file = join6(dir, "SKILL.md");
      const text = readFileSync5(file, "utf8");
      if (new RegExp(`^${name}:`, "m").test(frontmatter(text))) return;
      writeFileSync2(file, text.replace(/^---\r?\n/, (open) => `${open}${name}: ${value}
`));
    };
    codexPolicy = (dir) => {
      const file = join6(dir, "agents", "openai.yaml");
      const text = existsSync6(file) ? readFileSync5(file, "utf8") : "";
      if (/allow_implicit_invocation/.test(text)) return;
      mkdirSync3(dirname3(file), { recursive: true });
      const policy = /^policy:[ \t]*\r?\n/m;
      const next = policy.test(text) ? text.replace(policy, (line) => `${line}  allow_implicit_invocation: false
`) : `${text}${text && !text.endsWith("\n") ? "\n" : ""}policy:
  allow_implicit_invocation: false
`;
      writeFileSync2(file, next);
    };
    noModel = field2("disable-model-invocation", "true");
    SPELLINGS = {
      claude: { explicit: noModel },
      cursor: { explicit: noModel, paths: (value) => field2("paths", JSON.stringify(value)) },
      opencode: { explicit: noModel },
      codex: { explicit: codexPolicy }
    };
  }
});

// src/stamp.mjs
import { spawnSync as spawnSync2 } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { readdirSync as readdirSync3, readFileSync as readFileSync6, realpathSync as realpathSync4, statSync as statSync4 } from "node:fs";
import { join as join7 } from "node:path";
function stamp(dir) {
  const git2 = (...a) => spawnSync2("git", ["-C", dir, ...a], { encoding: "utf8", timeout: 3e4 });
  const version2 = git2("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version2 === null || git2("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const hash4 = createHash2("sha256");
  for (const name of shippedPaths(dir)) {
    hash4.update(`${name}\0`).update(readFileSync6(join7(dir, name))).update("\0");
  }
  return { version: version2, dirty, digest: hash4.digest("hex").slice(0, 16) };
}
function shippedPaths(dir) {
  const listed = spawnSync2("git", ["-C", dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."], {
    encoding: "utf8",
    timeout: 3e4,
    maxBuffer: 64 * 1024 * 1024
  });
  const parents = /* @__PURE__ */ new Set();
  function visit3(rel) {
    const file = join7(dir, rel);
    const st = statSync4(file, { throwIfNoEntry: false });
    if (!st) return [];
    if (st.isFile()) return [rel];
    if (!st.isDirectory()) return [];
    const target2 = realpathSync4(file);
    if (parents.has(target2)) return [];
    parents.add(target2);
    try {
      return readdirSync3(file).filter((n) => ![".git", "node_modules", ".DS_Store"].includes(n)).flatMap((n) => visit3(rel ? rel + "/" + n : n));
    } finally {
      parents.delete(target2);
    }
  }
  const paths = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean).flatMap(visit3) : visit3("");
  return [...new Set(paths)].sort();
}
var init_stamp = __esm({
  "src/stamp.mjs"() {
    "use strict";
  }
});

// src/bundles.mjs
function bundleNames() {
  return new Set(
    libraries().flatMap((root) => skillsIn(root).flatMap((s) => [s.bundle, s.name.includes(":") && s.name.split(":")[0]].filter(Boolean)))
  );
}
function selections(manifest, known, origin) {
  const picked2 = /* @__PURE__ */ new Map();
  const bundles = new Map(Object.entries(manifest.bundles ?? {}));
  const available = [...known.values()].flat();
  for (const [name, entry3] of Object.entries(manifest.skills ?? {})) {
    if (!available.some((s) => s.name === name) && available.some((s) => s.bundle === name || s.name.startsWith(name + ":")))
      bundles.set(name, entry3);
    else picked2.set(name, { ...entry3, origin, tier: entry3.tier ?? "core" });
  }
  for (const [bundle, entry3] of bundles) {
    let members = 0;
    for (const [source, skills2] of known) {
      if (entry3.from && source !== entry3.from) continue;
      for (const skill2 of skills2) {
        if (skill2.bundle !== bundle && !skill2.name.startsWith(bundle + ":")) continue;
        members++;
        const previous = picked2.get(skill2.name);
        if (previous?.bundle && (previous.from !== source || previous.path !== skill2.path))
          throw Error(`multiple bundle members named ${skill2.name}; choose a source with --from`);
        if (!previous) picked2.set(skill2.name, { ...entry3, origin, bundle, from: source, path: skill2.path, tier: entry3.tier ?? "core" });
      }
    }
    if (!members) throw Error(`no skills in bundle ${bundle}${entry3.from ? " from " + entry3.from : ""}`);
  }
  return picked2;
}
var init_bundles = __esm({
  "src/bundles.mjs"() {
    "use strict";
    init_sources();
    init_library();
  }
});

// src/menu.ts
import { createHash as createHash3 } from "node:crypto";
import { spawnSync as spawnSync3 } from "node:child_process";
import { chmodSync, copyFileSync, existsSync as existsSync7, lstatSync, mkdirSync as mkdirSync4, readdirSync as readdirSync4, readFileSync as readFileSync7, realpathSync as realpathSync5, renameSync as renameSync2, rmdirSync, rmSync as rmSync3, statSync as statSync5, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname4, join as join8, sep } from "node:path";
function wanted(manifest) {
  const menu2 = manifest.menu;
  if (menu2 === void 0 || menu2 === false) return { agents: [], problems: [] };
  const allowed2 = manifest.agents ?? [...menuAgents(), ...SERVED];
  if (menu2 === true) return { agents: menuAgents().filter((a) => allowed2.includes(a)), problems: [] };
  if (!Array.isArray(menu2) || menu2.some((a) => typeof a !== "string")) return { agents: [], problems: ['"menu" is true, false, or a list of agents such as ["codex", "cursor"]'] };
  const problems = [];
  for (const a of menu2) {
    if (SERVED.includes(a)) problems.push(`"menu" names ${a}, which lists the library from the lib MCP server (sk mcp), not from files; leave it out`);
    else if (!menuAgents().includes(a)) problems.push(`"menu" names ${a}; sync writes a menu for ${menuAgents().join(" and ")}`);
  }
  return { agents: menu2.filter((a) => menuAgents().includes(a)), problems };
}
function entry(s, set) {
  const text = readFileSync7(join8(s.dir, "SKILL.md"), "utf8");
  const found = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  const body = found ? text.slice(found[0].length) : text;
  const { name, ...rest2 } = set;
  const lines = [`name: ${quote(name)}`, `description: ${quote(s.description || `Library skill ${s.id}`)}`, ...Object.entries(rest2).map(([key2, value]) => `${key2}: ${value}`)];
  const dir = real(s.dir);
  const note = `This is "${s.id}" from the sk skill library, loaded because the user called it. Its other files are in ${dir}: read relative paths from that folder.`;
  return `---
${lines.join("\n")}
---

${note}

${body.replace(/^\s*\n/, "")}`;
}
function readMark(root) {
  try {
    const mark = JSON.parse(readFileSync7(join8(root, MARK2), "utf8"));
    return mark !== null && typeof mark === "object" && Array.isArray(mark.entries) ? { ...mark, entries: mark.entries.filter(plain2) } : void 0;
  } catch {
    return void 0;
  }
}
function put(file, text, dry) {
  if (read(file) === text) return false;
  if (!dry) {
    mkdirSync4(dirname4(file), { recursive: true });
    writeFileSync3(file, text);
  }
  return true;
}
function fold(dir, stop) {
  for (let at = dir; at.startsWith(stop) && at.length >= stop.length; at = dirname4(at)) {
    try {
      rmdirSync(at);
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) return;
    }
    if (at === stop) return;
  }
}
function drop(root, path, files4) {
  for (const file of files4) {
    rmSync3(join8(root, path, file), { force: true });
    fold(dirname4(join8(root, path, file)), join8(root, path));
  }
  fold(join8(root, path), join8(root, path.split(/[\\/]/)[0]));
}
function rewrite(link2, text) {
  const file = existsSync7(link2) ? real(link2) : link2;
  let mode = 384;
  try {
    mode = statSync5(file).mode & 511;
  } catch {
  }
  mkdirSync4(dirname4(file), { recursive: true });
  const staged2 = `${file}.sk-${process.pid}`;
  writeFileSync3(staged2, text, { mode });
  chmodSync(staged2, mode);
  renameSync2(staged2, file);
}
function build(agent, target2, skills2, { dry, unattended, sourceRoot }) {
  const said = [];
  const verb = dry ? "would" : "did";
  const { root } = target2;
  const mark = readMark(root);
  if (!mark && existsSync7(root) && readdirSync4(root).length > 0) return [`${root} holds files sync did not put there, so ${agent} gets no library menu; move it away`];
  if (skills2.length === 0 && mark && mark.entries.length > 0) return [`the library reads as empty, so ${agent}'s menu of ${mark.entries.length} entries is left as it is`];
  const names = /* @__PURE__ */ new Map();
  const taken = /* @__PURE__ */ new Map();
  for (const s of skills2) {
    const name = folder(s.id);
    const key2 = name.toLowerCase();
    if (taken.has(key2)) said.push(`${s.id} and ${taken.get(key2).id} would share the menu entry ${name}; ${s.id} is left out of ${agent}'s menu`);
    else {
      taken.set(key2, s);
      names.set(name, s);
    }
  }
  const over = target2.limit?.([...names.keys()]);
  if (over) said.push(over);
  let written = 0;
  const files4 = /* @__PURE__ */ new Set();
  for (const [file, text] of Object.entries(target2.extra([...names.keys()], sourceRoot))) if (put(join8(root, file), text, dry)) written++;
  for (const [name, s] of names) {
    let changed = false;
    for (const [file, text] of Object.entries(target2.entry(s))) {
      files4.add(file);
      changed = put(join8(root, target2.place(name), file), text, dry) || changed;
    }
    if (changed) written++;
  }
  const entries = [...names.keys()].map((name) => target2.place(name).split(sep).join("/")).sort();
  const gone = (mark?.entries ?? []).filter((path) => !entries.includes(path));
  if (!dry) for (const path of gone) drop(root, path, target2.files);
  if (!dry && (written > 0 || gone.length > 0 || !mark || mark.entries.join("\n") !== entries.join("\n"))) put(join8(root, MARK2), `${JSON.stringify({ by: `sk ${version}`, agent, entries })}
`, dry);
  if (written > 0 || gone.length > 0) said.push(`${verb} bring ${agent}'s library menu up to date: ${written} written, ${gone.length} removed, ${names.size} skills in ${root}`);
  if (target2.config) {
    const { file, table, named: named3, header, block } = target2.config;
    const text = read(file) ?? "";
    if (!named3.test(text)) {
      if (unattended) said.push(`${agent} lists the library once ${file} has ${table} with enabled = true; run sk sync by hand to add it`);
      else {
        const backup = `${file}.bak-sk-menu`;
        const kept = text && !existsSync7(backup);
        if (!dry) {
          if (kept) {
            copyFileSync(file, backup);
            chmodSync(backup, statSync5(file).mode & 511);
          }
          rewrite(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}${block}`);
        }
        said.push(`${verb} add ${table} to ${file}${kept ? ` (the file as it was: ${backup})` : ""}`);
      }
    } else {
      const at = header.exec(text);
      if (!at) said.push(`${file} names lib@sk in its own way, so sync adds nothing there; ${agent} lists the library when that entry has enabled = true`);
      else if (/^[ \t]*enabled[ \t]*=[ \t]*false/m.test(text.slice(at.index + at[0].length).split(/^[ \t]*\[/m)[0])) said.push(`${table} is switched off in ${file}, so ${agent} does not list the library`);
    }
  }
  return said;
}
function clear(agent, target2, { dry, unattended }) {
  const mark = readMark(target2.root);
  if (!mark || unattended) return [];
  const said = [];
  const verb = dry ? "would" : "did";
  if (!dry) {
    for (const path of mark.entries) drop(target2.root, path, target2.files);
    for (const file of [...target2.own, MARK2]) {
      rmSync3(join8(target2.root, file), { force: true });
      fold(dirname4(join8(target2.root, file)), target2.root);
    }
    fold(target2.root, target2.top);
  }
  said.push(`${verb} remove ${agent}'s library menu at ${target2.root} ("menu" no longer asks for it)`);
  if (!dry && existsSync7(target2.root)) said.push(`${target2.root} still holds files sync did not write; they are left there`);
  if (target2.config) {
    const { file, table, header, written } = target2.config;
    const text = read(file) ?? "";
    if (written.test(text)) {
      if (!dry) rewrite(file, text.replace(written, ""));
      said.push(`${verb} take ${table} out of ${file}`);
    } else if (header.test(text)) said.push(`${table} in ${file} is not as sync wrote it, so it is left there; remove it by hand`);
  }
  return said;
}
function claudeCommandName(id2) {
  const short = folder(id2);
  return claudeReserved.has(short.toLowerCase()) ? "sk-" + short : short;
}
function ownedCommand(text) {
  const mark = claudeMarker.exec(text ?? "");
  return !!text && !!mark && commandHash("---\n" + text.slice(mark[0].length)) === mark[1];
}
function hasClaudeSubcommands(dir) {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
  try {
    return readdirSync4(dir, { withFileTypes: true }).some((entry3) => entry3.name !== "SKILL.md" && (entry3.isDirectory() || /\.md$/i.test(entry3.name)));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}
function claudeCommands(home, skills2, enabled, { dry, unattended }) {
  if (!enabled && unattended || enabled && !skills2.length) return [];
  const root = join8(home, "commands");
  const skillsRoot = join8(home, "skills");
  const owned3 = /* @__PURE__ */ new Map(), folders2 = /* @__PURE__ */ new Map();
  const occupied = /* @__PURE__ */ new Set(), namespaces = /* @__PURE__ */ new Set();
  for (const dir of [root, skillsRoot]) {
    if (!existsSync7(dir)) continue;
    for (const item of readdirSync4(dir, { withFileTypes: true })) {
      const path = join8(dir, item.name);
      const flat = dir === root && !item.isDirectory() && /\.md$/i.test(item.name);
      const key2 = (flat ? item.name.slice(0, -3) : item.name).toLowerCase();
      const file = flat ? path : join8(path, "SKILL.md");
      const regular = flat ? item.isFile() : item.isDirectory() && lstatSync(file, { throwIfNoEntry: false })?.isFile();
      const text = regular ? read(file) : void 0;
      if (item.isDirectory()) folders2.set(join8(dir, key2), item.name);
      if (dir === root && item.isDirectory() && hasClaudeSubcommands(path)) namespaces.add(key2);
      if (text && ownedCommand(text)) owned3.set(file, text);
      else if (!item.isDirectory() || lstatSync(file, { throwIfNoEntry: false }) || dir === skillsRoot) occupied.add(key2);
    }
  }
  const used = /* @__PURE__ */ new Set(), keep = /* @__PURE__ */ new Set();
  const notes = [];
  let written = 0, removed = 0;
  for (const s of enabled ? skills2 : []) {
    const name = claudeCommandName(s.id);
    if (!name || name.startsWith(".")) continue;
    const key2 = name.toLowerCase();
    if (used.has(key2)) {
      notes.push("Claude command /" + name + " already represents another library skill; use the lib menu for " + s.id);
      continue;
    }
    if (occupied.has(key2)) {
      notes.push("Kept existing Claude command /" + name + "; use the lib menu for " + s.id);
      continue;
    }
    used.add(key2);
    const dir = namespaces.has(key2) ? skillsRoot : root;
    const file = join8(dir, folders2.get(join8(dir, key2)) ?? name, "SKILL.md");
    keep.add(file);
    const body = entry(s, { name, "disable-model-invocation": "true", "sk-library-id": quote(s.id) });
    const text = body.replace(/^---\n/, "---\nsk-menu-sha256: " + commandHash(body) + "\n");
    if (owned3.get(file) === text) continue;
    written++;
    if (dry) continue;
    mkdirSync4(dirname4(file), { recursive: true, mode: 448 });
    if (owned3.has(file)) rewrite(file, text);
    else {
      try {
        writeFileSync3(file, text, { flag: "wx", mode: 384 });
      } catch (error) {
        if (error.code !== "EEXIST" || read(file) !== text) throw error;
      }
    }
  }
  for (const [file, before] of owned3) {
    if (keep.has(file) || !lstatSync(file, { throwIfNoEntry: false })?.isFile() || read(file) !== before) continue;
    if (!dry) {
      rmSync3(file, { force: true });
      if (dirname4(file) !== root) fold(dirname4(file), dirname4(file));
    }
    removed++;
  }
  if (written || removed) notes.push((dry ? "would" : "did") + " update Claude short commands: " + written + " written, " + removed + " removed");
  return notes;
}
function claudeCommandId(home, name) {
  if (!/^[a-z0-9_-][a-z0-9._-]*$/i.test(name)) return;
  const dir = join8(home, "commands", name);
  const files4 = lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ? [join8(dir, "SKILL.md"), dir + ".md"] : [dir + ".md"];
  const skill2 = join8(home, "skills", name);
  if (lstatSync(skill2, { throwIfNoEntry: false })?.isDirectory()) files4.push(join8(skill2, "SKILL.md"));
  for (const file of files4) {
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const text = read(file);
    if (text && ownedCommand(text)) {
      const id2 = /^sk-library-id: (".*")$/m.exec(text)?.[1];
      if (id2) return JSON.parse(id2);
    }
  }
}
function menus(manifest, skills2, { dry, unattended, sourceRoot }) {
  const { agents: agents2 } = wanted(manifest);
  const homes = agentHomes();
  return menuAgents().flatMap((agent) => {
    if (agent === "claude") return claudeCommands(homes.claude, skills2, agents2.includes(agent), { dry, unattended });
    const target2 = TARGETS[agent](homes);
    return agents2.includes(agent) ? build(agent, target2, skills2, { dry, unattended, sourceRoot }) : clear(agent, target2, { dry, unattended });
  });
}
var MARK2, CODEX_FOLDERS, shard, codexEntry, real, TARGETS, SERVED, menuAgents, folder, wellFormed, quote, plain2, read, claudeReserved, commandHash, claudeMarker;
var init_menu = __esm({
  "src/menu.ts"() {
    "use strict";
    init_distribution();
    init_paths();
    MARK2 = ".sk-menu.json";
    CODEX_FOLDERS = 2e3;
    shard = (name) => /^[a-z0-9]/i.test(name) ? name[0].toLowerCase() : "_";
    codexEntry = (codexHome, id2) => join8(codexHome, "plugins", "cache", "sk", "lib", "local", "skills", shard(folder(id2)), folder(id2), "SKILL.md");
    real = (path) => {
      try {
        return realpathSync5(path);
      } catch {
        return path;
      }
    };
    TARGETS = {
      codex: (homes) => ({
        root: join8(homes.codex, "plugins", "cache", "sk", "lib", "local"),
        place: (name) => join8("skills", shard(name), name),
        extra: (names, sourceRoot) => {
          const commit2 = sourceRoot ? spawnSync3("git", ["-C", sourceRoot, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", timeout: 3e3 }) : void 0;
          const manifest = {
            name: "lib",
            version: commit2?.status === 0 ? commit2.stdout.trim() : "unversioned",
            description: "The sk skill library: one entry per skill, loaded when called by name.",
            skills: [...new Set(names.map(shard))].sort().map((c) => `./skills/${c}`)
          };
          return { ".codex-plugin/plugin.json": JSON.stringify(manifest, null, 2) + "\n" };
        },
        entry: (s) => ({ "SKILL.md": entry(s, { name: s.id }), "agents/openai.yaml": "policy:\n  allow_implicit_invocation: false\n" }),
        files: ["SKILL.md", "agents/openai.yaml"],
        own: [".codex-plugin/plugin.json"],
        // The folders sync made above the plugin's own, removed with it when empty: plugins/cache/sk.
        top: join8(homes.codex, "plugins", "cache", "sk"),
        config: {
          file: join8(homes.codex, "config.toml"),
          table: '[plugins."lib@sk"]',
          block: '\n# The sk skill library in the $ picker, written by `sk sync` ("menu" in sk\'s manifest).\n[plugins."lib@sk"]\nenabled = true\n',
          // The plugin named anywhere in the file, a comment included. TOML has many spellings for one
          // table (quoted, dotted, inline), a # may sit inside a string, and a second definition is a
          // file Codex cannot read. A file that only mentions it gets no table and a line saying so.
          named: /lib@sk/,
          header: /^[ \t]*\[[ \t]*plugins[ \t]*\.[ \t]*(["'])lib@sk\1[ \t]*\][ \t]*$/m,
          // The table as sync wrote it and nothing added to it, with or without the comment above it.
          written: /(?:\n# The sk skill library in the \$ picker[^\n]*)?\n\[plugins\."lib@sk"\]\nenabled = true\n(?=\n*(?:\[|$))/
        },
        limit: (names) => {
          const count3 = /* @__PURE__ */ new Map();
          for (const n of names) count3.set(shard(n), (count3.get(shard(n)) ?? 0) + 1);
          const over = [...count3].filter(([, n]) => n * 2 + 1 > CODEX_FOLDERS).map(([c]) => c);
          return over.length > 0 ? `Codex lists at most ${CODEX_FOLDERS} folders from one skills root, and the skills that start with ${over.join(", ")} need more: some will be missing from its $ picker` : void 0;
        }
      }),
      cursor: (homes) => ({
        root: join8(homes.cursor, "skills", "sk-library"),
        place: (name) => name,
        extra: () => ({}),
        files: ["SKILL.md"],
        own: [],
        top: join8(homes.cursor, "skills", "sk-library"),
        entry: (s) => ({ "SKILL.md": entry(s, { name: folder(s.id), "disable-model-invocation": "true" }) })
      })
    };
    SERVED = ["opencode"];
    menuAgents = () => [...Object.keys(TARGETS), "claude"];
    folder = (id2) => id2.replace(/[^A-Za-z0-9._-]/g, "-");
    wellFormed = (value) => String(value).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\uFFFD");
    quote = (value) => JSON.stringify(wellFormed(value)).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    plain2 = (path) => typeof path === "string" && path.length > 0 && path.split(/[\\/]/).every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== "." && part !== "..");
    read = (file) => {
      try {
        return readFileSync7(file, "utf8");
      } catch {
        return void 0;
      }
    };
    claudeReserved = new Set(
      "skill help exit quit __remote-workflow agents auto-mode-setup autocompact batch claude-api clear code-review color compact config context dataviz debug deep-research design design-consent design-revoke design-sync doctor effort fast fewer-permission-prompts focus goal heapdump init insights list-agents loop mcp model output-style plugin-authoring recap reload-plugins reload-skills rename run run-skill-generator security-review simplify team-onboarding update-config usage verify workflow-authoring workflow-launch-exec".split(" ")
    );
    commandHash = (text) => createHash3("sha256").update(text).digest("hex");
    claudeMarker = /^---\nsk-menu-sha256: ([a-f0-9]{64})\n/;
  }
});

// src/context7-task.ts
function libraryKey(libraries2, name) {
  return Object.keys(libraries2 ?? {}).find((key2) => key2.trim().toLowerCase() === name.trim().toLowerCase());
}
function libraryMatches(result) {
  const text = typeof result === "string" ? result : isObject(result) && Array.isArray(result.content) ? result.content.flatMap((block) => isObject(block) && typeof block.text === "string" ? [block.text] : []).join("\n") : "";
  const unique2 = /* @__PURE__ */ new Map();
  let title = "", id2 = "";
  for (const line of text.split(/\r?\n/)) {
    const field3 = /^- (Title|Context7-compatible library ID|Description):\s*(.+?)\s*$/i.exec(line);
    if (!field3) continue;
    switch (field3[1].toLowerCase()) {
      case "title":
        title = field3[2];
        id2 = "";
        break;
      case "context7-compatible library id":
        id2 = field3[2];
        if (validLibraryId(id2) && !unique2.has(id2)) unique2.set(id2, { id: id2, title, description: "" });
        break;
      case "description": {
        const match = unique2.get(id2);
        if (match) match.description = field3[2];
        break;
      }
    }
  }
  return [...unique2.values()];
}
async function documentation(task, input, refs, savedId, choice2, call) {
  if (!isObject(input) || typeof input.libraryName !== "string" || typeof input.query !== "string" || !input.libraryName || !input.query)
    throw Error("supply a library name followed by a question");
  const resolver = refs.find((r) => r.endsWith(".resolve-library-id")), query = refs.find((r) => r.endsWith(".query-docs"));
  if (!resolver || !query) throw Error("the docs route needs both resolve-library-id and query-docs");
  if (savedId && (!choice2 || choice2 === savedId)) return call(query, { libraryId: savedId, query: input.query });
  const found = await call(resolver, { libraryName: input.libraryName, query: input.query });
  const ids = libraryMatches(found).map((match) => match.id);
  if (!ids.length) throw Error("Context7 returned no recognizable library IDs for " + input.libraryName);
  if (choice2) {
    if (!ids.includes(choice2)) throw Error("library ID is absent from this resolver result: " + choice2);
    return call(query, { libraryId: choice2, query: input.query });
  }
  if (ids.length === 1) {
    const [onlyId] = ids;
    return call(query, { libraryId: onlyId, query: input.query });
  }
  const name = input.libraryName;
  const arg = /^[a-z0-9_@./-]+$/i.test(name) ? name : "'" + name.replaceAll("'", "'\\''") + "'";
  throw Error(`Several Context7 libraries match ${name}. Choose once with sk codemode add ${task} --library ${arg}`);
}
var validLibraryId;
var init_context7_task = __esm({
  "src/context7-task.ts"() {
    "use strict";
    init_manifest_data();
    validLibraryId = (id2) => typeof id2 === "string" && /^\/[^\s/]+\/[^\s]+$/.test(id2);
  }
});

// src/manifest-layers.ts
var manifest_layers_exports = {};
__export(manifest_layers_exports, {
  codePolicies: () => codePolicies,
  layerFiles: () => layerFiles,
  manifestLayers: () => manifestLayers,
  validMcpName: () => validMcpName,
  validPackage: () => validPackage,
  validVersion: () => validVersion
});
import { existsSync as existsSync8, readFileSync as readFileSync8 } from "node:fs";
import { dirname as dirname5, join as join9, resolve as resolve2 } from "node:path";
function validMcpName(name) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(name);
}
function layerFiles(user = manifestPath(), cwd = process.cwd()) {
  let root = cwd;
  while (!existsSync8(join9(root, ".git")) && dirname5(root) !== root) root = dirname5(root);
  const files4 = [
    ["directory", join9(cwd, ".sk.json")],
    ["user", user],
    ["local", join9(cwd, ".sk.local.json")]
  ];
  if (existsSync8(join9(root, ".git"))) files4.unshift(["repository", join9(root, ".sk.json")]);
  const seen = /* @__PURE__ */ new Set();
  return files4.filter(([, file]) => !seen.has(resolve2(file)) && seen.add(resolve2(file)));
}
function manifestLayers(user = manifestPath(), cwd = process.cwd()) {
  return layerFiles(user, cwd).filter(([, file]) => existsSync8(file)).map(([name, file]) => ({ name, file, value: JSON.parse(readFileSync8(file, "utf8")) }));
}
function toolNames(value, field3) {
  if (value === void 0) return void 0;
  if (Array.isArray(value) && value.every((name) => typeof name === "string")) return value;
  throw Error(`${field3} must be a list of tool names`);
}
function codePolicies(layers2 = manifestLayers()) {
  const policies = /* @__PURE__ */ new Map();
  for (const { value, file } of layers2) {
    if (!isObject(value)) throw Error(`${file}: the manifest must be an object`);
    if (value.codeMode != null && !isObject(value.codeMode)) throw Error(`${file}: codeMode must map server names to policies`);
    for (const [name, next] of Object.entries(value.codeMode ?? {})) {
      if (!isObject(next)) throw Error(`invalid codeMode.${name} in ${file}`);
      const allow = toolNames(next.allow, `${file}: ${name}.allow`);
      const deny = toolNames(next.deny, `${file}: ${name}.deny`);
      if (next.mode !== void 0 && next.mode !== "mcp" && next.mode !== "code") throw Error(`${file}: unknown mode for ${name}`);
      if (next.output !== void 0 && next.output !== "inline" && next.output !== "file") throw Error(`${file}: unknown output for ${name}`);
      const current2 = policies.get(name) ?? { deny: [], output: "file" };
      let npm = current2.npm;
      if (next.npm !== void 0) {
        if (!isObject(next.npm) || !validPackage(next.npm.package) || !validVersion(next.npm.version))
          throw Error(`${file}: ${name}.npm needs a package and an exact version`);
        if (npm && (npm.package !== next.npm.package || npm.version !== next.npm.version))
          throw Error(`conflicting npm pins for ${name} in ${file}`);
        const { executable: executable2, args: args2 } = next.npm;
        if (executable2 !== void 0 && !validMcpName(executable2) || args2 !== void 0 && (!Array.isArray(args2) || !args2.every((v) => typeof v === "string")))
          throw Error(`${file}: invalid npm launch settings for ${name}`);
        if (npm && (npm.executable !== executable2 || JSON.stringify(npm.args ?? []) !== JSON.stringify(args2 ?? []))) throw Error(`conflicting npm launch settings for ${name}`);
        npm = { package: next.npm.package, version: next.npm.version, ...executable2 && { executable: executable2 }, ...args2 && { args: args2 } };
      }
      const workflows = new Map(current2.workflows);
      if (next.workflows !== void 0 && !isObject(next.workflows))
        throw Error(`${file}: ${name}.workflows must map names to script files`);
      for (const [id2, workflow] of Object.entries(next.workflows ?? {})) {
        const path = isObject(workflow) ? workflow.file : workflow;
        const tool = isObject(workflow) ? workflow.tool : void 0;
        const script = typeof path === "string" && /\.[cm]?[jt]s$/.test(path) ? resolve2(dirname5(file), path) : void 0;
        if (!validMcpName(id2) || !(tool === void 0 ? script : validMcpName(tool) && path === void 0))
          throw Error(`${file}: invalid workflow ${id2}, expected a script file or MCP tool`);
        const others = isObject(workflow) ? workflow.servers : void 0;
        if (others !== void 0 && (!Array.isArray(others) || !others.every(validMcpName)))
          throw Error(`${file}: workflow ${id2}.servers must be a list of MCP server names`);
        const servers = [.../* @__PURE__ */ new Set([name, ...others ?? []])];
        const picker = isObject(workflow) ? workflow.picker : void 0;
        const description = isObject(workflow) ? workflow.description : void 0;
        if (picker !== void 0 && picker !== false && !validMcpName(picker)) throw Error(`${file}: invalid picker name for ${name}.${id2}`);
        if (description !== void 0 && (typeof description !== "string" || !description.trim()))
          throw Error(`${file}: invalid description for ${name}.${id2}`);
        if (!validMcpName(name)) throw Error(`${file}: invalid MCP server name ${name}`);
        if (tool !== void 0 && servers.length > 1) throw Error(`${file}: a tool workflow uses a single server`);
        const previous = workflows.get(id2);
        if (previous && (previous.file !== script || previous.tool !== tool || picker !== void 0 && (previous.picker ?? id2) !== picker || previous.servers.length !== servers.length || servers.some((s) => !previous.servers.includes(s))))
          throw Error(`workflow ${name}.${id2} is already declared at ${previous.file} with servers ${previous.servers.join(",")}`);
        workflows.set(id2, { ...previous, ...script ? { file: script, tool: void 0 } : { tool, file: void 0 }, servers, ...picker !== void 0 && { picker }, ...description && { description } });
      }
      policies.set(name, {
        ...npm && { npm },
        allow: current2.allow === void 0 ? allow : current2.allow.filter((tool) => !allow || allow.includes(tool)),
        deny: [.../* @__PURE__ */ new Set([...current2.deny, ...deny ?? []])],
        mode: current2.mode ?? next.mode,
        output: next.output ?? current2.output,
        ...workflows.size && { workflows }
      });
    }
  }
  return policies;
}
var validPackage, validVersion;
var init_manifest_layers = __esm({
  "src/manifest-layers.ts"() {
    "use strict";
    init_manifest_data();
    init_paths();
    validPackage = (name) => typeof name === "string" && name.length <= 214 && /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name);
    validVersion = (value) => typeof value === "string" && /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/.test(value);
  }
});

// src/codemode-runtime.ts
var codemode_runtime_exports = {};
__export(codemode_runtime_exports, {
  runIsolate: () => runIsolate
});
import { randomUUID } from "node:crypto";
async function runIsolate(code, providers, call, input = {}) {
  const [{ Miniflare }, { build: build2 }] = await Promise.all([import("miniflare"), import("esbuild")]);
  const worker = scriptAsset("codemode-worker.js");
  const bundle = await build2({
    entryPoints: [worker],
    bundle: true,
    format: "esm",
    external: ["cloudflare:workers"],
    write: false,
    logLevel: "silent"
  });
  const access = randomUUID();
  const runtime = new Miniflare({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2026-07-01",
    host: "127.0.0.1",
    port: 0,
    cachePersist: false,
    workerLoaders: { LOADER: {} },
    bindings: { ACCESS: access },
    serviceBindings: {
      GATEWAY: async (request) => {
        try {
          const { server, tool, args: args2 } = await request.json();
          if (!call) throw Error("no gateway supplied");
          return Response.json(await call(server, tool, args2));
        } catch (e) {
          return new Response(e instanceof Error ? e.message : String(e), { status: 400 });
        }
      }
    }
  });
  try {
    const response = await runtime.dispatchFetch("http://sk.invalid/", {
      method: "POST",
      headers: { Authorization: access },
      body: JSON.stringify({ code, providers, input })
    });
    if (!response.ok) throw Error(`Code Mode runtime returned ${response.status}`);
    const value = await response.json();
    if (value.error) throw Error(value.error);
    return value;
  } finally {
    await runtime.dispose();
  }
}
var init_codemode_runtime = __esm({
  "src/codemode-runtime.ts"() {
    "use strict";
    init_distribution();
  }
});

// src/composition.ts
import { spawnSync as spawnSync4 } from "node:child_process";
import { statSync as statSync6 } from "node:fs";
import { dirname as dirname6, relative, resolve as resolve3 } from "node:path";
function toolReference(ref) {
  const match = /^(?:(mcporter|(?:claude|codex)(?:@[a-zA-Z0-9_-]+)?|cursor|opencode):)?([\w-]+)\.([\w-]+)$/.exec(ref);
  if (!match || !validMcpName(match[2]) || !validMcpName(match[3]))
    throw Error(`invalid tool reference ${ref}; use server.tool or source:server.tool`);
  return { source: match[1] ?? "all", server: match[2], tool: match[3] };
}
function step(value) {
  if (isObject(value) && Object.keys(value).length === 1) {
    if (typeof value.tool === "string") {
      toolReference(value.tool);
      return { tool: value.tool };
    }
    if (typeof value.script === "string" && /\.[cm]?[jt]s(?:#[A-Za-z_$][\w$]*)?$/.test(value.script))
      return { script: value.script };
    if (Array.isArray(value.cli) && value.cli.length && value.cli.every((v) => typeof v === "string" && !v.includes("\0")) && value.cli[0])
      return { cli: value.cli };
  }
  throw Error("expected a tool reference, a JS/TS script, or a CLI argv array");
}
function compositions(layers2 = manifestLayers()) {
  const result = /* @__PURE__ */ new Map();
  for (const { file, value } of layers2) {
    if (!isObject(value) || value.workflows === void 0) continue;
    if (!isObject(value.workflows)) throw Error(`${file}: workflows must map names to compositions`);
    for (const [name, spec] of Object.entries(value.workflows)) {
      if (!validMcpName(name) || !isObject(spec) || !Array.isArray(spec.steps) || !spec.steps.length)
        throw Error(`${file}: workflow ${name} needs ordered steps`);
      const { description, picker } = spec;
      if (description !== void 0 && (typeof description !== "string" || !description.trim()))
        throw Error(`invalid description for ${name}`);
      if (picker !== void 0 && picker !== false && !validMcpName(picker)) throw Error(`invalid picker for ${name}`);
      if (result.has(name)) throw Error(`workflow ${name} already declared in ${result.get(name).file}`);
      const steps = spec.steps.map(step);
      if (spec.mode !== void 0 && (spec.mode !== "tools" || steps.some((s) => !("tool" in s))))
        throw Error(`invalid tool selection for ${name}`);
      if (spec.inputKey !== void 0 && typeof spec.inputKey !== "string" || spec.inputType !== void 0 && typeof spec.inputType !== "string")
        throw Error("invalid positional input");
      if (spec.defaults !== void 0 && (!isObject(spec.defaults) || Object.values(spec.defaults).some((v) => typeof v !== "string")))
        throw Error("invalid saved arguments");
      if (spec.route !== void 0 && spec.route !== "context7-docs") throw Error("unknown task route");
      const libraries2 = spec.libraries;
      if (libraries2 !== void 0) {
        if (spec.route !== "context7-docs" || !isObject(libraries2))
          throw Error(`${file}: libraries on ${name} requires a Context7 docs task and a map of names to IDs`);
        const keys = Object.keys(libraries2).map((key2) => key2.trim().toLowerCase());
        if (keys.some((key2) => !key2) || new Set(keys).size !== keys.length || !Object.values(libraries2).every(validLibraryId))
          throw Error(`${file}: invalid or duplicate library name or ID on ${name}`);
      }
      const bindings = validateBindings(spec.bindings ?? {}, steps.length);
      result.set(name, {
        file,
        steps,
        description,
        picker,
        mode: spec.mode,
        defaults: spec.defaults,
        route: spec.route,
        libraries: libraries2,
        inputKey: spec.inputKey,
        inputType: spec.inputType,
        bindings
      });
    }
  }
  return result;
}
function registrationSteps(args2, file) {
  const steps = [];
  const flags2 = ["--tool", "--script", "--cli"];
  for (let i = 0; i < args2.length; ) {
    const flag = args2[i++];
    if (!flags2.includes(flag)) throw Error(`unexpected step ${flag}; use --tool, --script or --cli`);
    let end = i;
    while (end < args2.length && !flags2.includes(args2[end])) end++;
    const values = args2.slice(i, end);
    if (flag !== "--cli" && values.length !== 1) throw Error(`${flag} needs one argument`);
    if (flag === "--script") {
      const [part, member, extra] = values[0].split("#");
      if (extra !== void 0 || member === "") throw Error("use path.ts#exportName");
      const path = resolve3(part);
      if (!statSync6(path, { throwIfNoEntry: false })?.isFile()) throw Error(`script not found: ${path}`);
      steps.push(step({ script: relative(dirname6(file), path) + (member ? "#" + member : "") }));
    } else steps.push(step(flag === "--cli" ? { cli: values } : { tool: values[0] }));
    i = end;
  }
  if (!steps.length) throw Error("a workflow needs at least one step");
  return steps;
}
function validateBindings(value, count3) {
  if (!isObject(value)) throw Error("bindings must map step numbers to input paths");
  for (const [index2, binding] of Object.entries(value)) {
    const n = Number(index2);
    if (!Number.isInteger(n) || n < 1 || n > count3) throw Error(`unknown step ${index2}`);
    const refs = typeof binding === "string" ? [binding] : Array.isArray(binding) ? binding : isObject(binding) ? Object.values(binding) : [null];
    for (const path of refs) {
      if (typeof path !== "string" || !/^(input|step[1-9]\d*)(?:\.[A-Za-z0-9_-]+)*$/.test(path))
        throw Error(`invalid binding ${path}`);
      const src = path.split(".")[0];
      if (src !== "input" && Number(src.slice(4)) >= n) throw Error(`step ${n} can only bind earlier results`);
    }
  }
  return value;
}
function bindingCode(path) {
  const [root, ...keys] = path.split(".");
  return (root === "input" ? "input" : "results[" + (Number(root.slice(4)) - 1) + "]") + keys.map((k) => "[" + JSON.stringify(k) + "]").join("");
}
function positional(value, key2, kind) {
  if (kind === "number" || kind === "integer") {
    const n = Number(value);
    if (!Number.isFinite(n) || kind === "integer" && !Number.isInteger(n)) throw Error("expected a numeric argument");
    return key2 ? { [key2]: n } : n;
  }
  if (kind === "boolean") {
    if (!["true", "false"].includes(value)) throw Error("expected true or false");
    return key2 ? { [key2]: value === "true" } : value === "true";
  }
  return key2 ? { [key2]: value } : value;
}
function referencedTools(flow) {
  return flow.steps.flatMap((s) => "tool" in s ? [s.tool] : []);
}
function command(argv, cwd, input) {
  const r = spawnSync4(argv[0], argv.slice(1), {
    cwd,
    encoding: "utf8",
    shell: false,
    timeout: 25e3,
    maxBuffer: 16 * 1024 * 1024,
    input: typeof input === "string" ? input : JSON.stringify(input) + "\n"
  });
  if (r.error || r.status !== 0)
    throw Error(
      `${argv[0]} failed: ${r.error?.message || r.stderr?.trim().slice(0, 500) || `exit ${r.status ?? r.signal}`}`
    );
  try {
    return JSON.parse(r.stdout);
  } catch {
    return r.stdout;
  }
}
async function executeComposition(name, flow, input, confirmed, call) {
  const cwd = dirname6(flow.file);
  const methods = [];
  const lines = ["async (input) => { let value = input; const results = [];"];
  const handlers = /* @__PURE__ */ new Map();
  for (const [i, s] of flow.steps.entries()) {
    const key2 = "step" + (i + 1);
    const binding = flow.bindings?.[String(i + 1)];
    let values = "value, input, results";
    if (Array.isArray(binding)) {
      if (!("script" in s)) throw Error("positional bindings require a script step");
      values = binding.map(bindingCode).join(",");
    } else if (typeof binding === "string") lines.push("value = " + bindingCode(binding) + ";");
    else if (binding)
      lines.push(
        "value = {" + Object.entries(binding).map(([k, v]) => "[" + JSON.stringify(k) + "]:" + bindingCode(v)).join(",") + "};"
      );
    if ("script" in s) {
      const [module, member = "default"] = s.script.split("#");
      const path = resolve3(cwd, module);
      const { build: build2 } = await import("esbuild");
      const result2 = await build2({
        stdin: {
          contents: `import { ${member} as fn } from ${JSON.stringify(path)}; export default fn;`,
          resolveDir: cwd
        },
        bundle: true,
        write: false,
        format: "iife",
        globalName: "transformStep",
        platform: "browser",
        target: "es2022",
        logLevel: "silent",
        legalComments: "none"
      });
      lines.push(`{ ${result2.outputFiles[0].text}
value = await transformStep.default(${values}); }`);
    } else {
      if ("cli" in s && !confirmed.has(name + "." + key2))
        throw Error(`confirm host command ${JSON.stringify(s.cli)} in ${name}, then pass --confirm ${name}.${key2}`);
      handlers.set(key2, "tool" in s ? (value) => call(s.tool, value) : (value) => command(s.cli, cwd, value));
      methods.push({ name: key2, inputSchema: { type: "object", properties: { value: {} }, required: ["value"] } });
      lines.push(`value = await codemode.${key2}({value});`);
    }
    lines.push("results.push(value);");
  }
  lines.push("return value; }");
  const { runIsolate: runIsolate2 } = await Promise.resolve().then(() => (init_codemode_runtime(), codemode_runtime_exports));
  const { result } = await runIsolate2(
    lines.join("\n"),
    [{ server: name, tools: methods }],
    (_server, method, args2) => {
      const handler = handlers.get(method);
      if (!handler || !isObject(args2)) throw Error(`unknown step in ${name}`);
      return handler(args2.value);
    },
    input
  );
  return result;
}
var init_composition = __esm({
  "src/composition.ts"() {
    "use strict";
    init_context7_task();
    init_manifest_data();
    init_manifest_layers();
  }
});

// src/workflow-menus.ts
import { createHash as createHash4, randomUUID as randomUUID2 } from "node:crypto";
import {
  existsSync as existsSync9,
  linkSync,
  lstatSync as lstatSync2,
  mkdirSync as mkdirSync5,
  readFileSync as readFileSync9,
  readlinkSync,
  realpathSync as realpathSync6,
  renameSync as renameSync3,
  rmSync as rmSync4,
  rmdirSync as rmdirSync2,
  symlinkSync,
  writeFileSync as writeFileSync4
} from "node:fs";
import { homedir as homedir5 } from "node:os";
import { dirname as dirname7, isAbsolute, join as join10, relative as relative2, resolve as resolve4 } from "node:path";
function signed(body, yaml = false) {
  return body + (yaml ? "# sk-workflow " + hash(body) : "<!-- sk-workflow " + hash(body) + " -->") + "\n";
}
function owned(text) {
  const body = text.slice(0, text.lastIndexOf("\n", text.length - 2) + 1);
  return text === signed(body) || text === signed(body, true);
}
function claudePaths(home, name) {
  const alias2 = claudeCommandName(name);
  const dir = join10(home, "commands", alias2);
  const command3 = join10(dir, "SKILL.md");
  const skill2 = join10(home, "skills", alias2, "SKILL.md");
  const namespace = hasClaudeSubcommands(dir);
  return { selected: namespace ? skill2 : command3, alternate: namespace ? command3 : skill2, legacy: dir + ".md" };
}
function files2(home, name) {
  return [
    { client: "codex", file: join10(home.codex, "skills", name, "SKILL.md") },
    { client: "codex", file: join10(home.codex, "skills", name, "agents", "openai.yaml") },
    { client: "cursor", file: join10(home.cursor, "skills", name, "SKILL.md") },
    { client: "claude", file: claudePaths(home.claude, name).selected },
    { client: "opencode", file: join10(home.opencode, "commands", name + ".md") }
  ];
}
function content(name, workflow) {
  const { server, id: id2, spec } = workflow;
  const description = spec.description ?? (spec.servers ? `Run the ${id2} workflow using ${spec.servers.join(", ")}.` : `Run the ${id2} workflow.`);
  const body = [
    "---",
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(description)}`,
    "disable-model-invocation: true",
    "---",
    "",
    description,
    "",
    server ? `Run \`sk codemode run ${server} ${id2}\` to execute this workflow. Pass the user's inputs as a JSON object with \`--args\`. Omit that flag for an empty input. If a required input is missing, ask for it.` : `Run \`sk run ${id2}\` with the user\u2019s arguments. If it returns a tool list, choose from those tools and pass named inputs with --args.`,
    "If sk requires confirmation, ask before passing the exact tool named in the message with --confirm. Report the result of the workflow.",
    ""
  ].join("\n");
  return signed(body);
}
function replace(file, entry3, existing) {
  mkdirSync5(dirname7(file), { recursive: true });
  const tmp = file + "." + randomUUID2() + ".tmp";
  try {
    if (entry3.kind === "link") {
      if (!existing) {
        symlinkSync(entry3.value, file, "file");
        return;
      }
      symlinkSync(entry3.value, tmp, "file");
    } else writeFileSync4(tmp, entry3.value, { mode: 384, flag: "wx" });
    if (existing) renameSync3(tmp, file);
    else linkSync(tmp, file);
  } catch (error) {
    if (error.code !== "EEXIST" || !same(current(file), entry3)) throw error;
  } finally {
    rmSync4(tmp, { force: true });
  }
}
function inside(root, file) {
  let parent = dirname7(file);
  while (!lstatSync2(parent, { throwIfNoEntry: false })) parent = dirname7(parent);
  const path = relative2(realpathSync6(root), realpathSync6(parent));
  if (isAbsolute(path) || path.split(/[\\/]/)[0] === "..") throw Error(`workflow picker path leads outside ${root}: ${file}`);
}
function current(file) {
  const info = lstatSync2(file, { throwIfNoEntry: false });
  if (info?.isSymbolicLink()) return { kind: "link", value: readlinkSync(file) };
  if (!info) return void 0;
  if (!info.isFile()) throw Error(`existing workflow picker path is not a regular file: ${file}`);
  return asFile(read2(file));
}
function workflowScopes(manifest) {
  const roots = /* @__PURE__ */ new Set([void 0]);
  for (const [level, file] of layerFiles(manifest)) {
    if (level !== "user") roots.add(resolve4(dirname7(file)));
  }
  return [...roots].map((root) => {
    const key2 = root ?? "user";
    const h = root ? { claude: join10(root, ".claude"), codex: join10(root, ".agents"), cursor: join10(root, ".cursor"), opencode: join10(root, ".opencode") } : agentHomes();
    const receipt3 = join10(stateDir(), "workflow-menus", hash(JSON.stringify([key2, ...clients.map((c) => h[c])])) + ".json");
    return { key: key2, root, h, receipt: receipt3 };
  });
}
function hasWorkflowMenuReceipt(manifest) {
  return workflowScopes(manifest).some(({ receipt: receipt3 }) => existsSync9(receipt3));
}
function planWorkflowMenus(manifest, allowed2 = clients, remove2 = false, layers2 = remove2 ? [] : manifestLayers(manifest)) {
  const merged = codePolicies(layers2);
  const byScope = /* @__PURE__ */ new Map();
  const names = /* @__PURE__ */ new Map();
  for (const layer of layers2) {
    const root = layer.name === "user" ? "user" : resolve4(dirname7(layer.file));
    const selected = byScope.get(root) ?? /* @__PURE__ */ new Map();
    const entries = [];
    for (const [server, policy] of codePolicies([layer])) {
      for (const [id2, spec] of policy.workflows ?? []) entries.push({
        workflow: { server, id: id2, spec },
        picker: merged.get(server)?.workflows?.get(id2)?.picker
      });
    }
    for (const [id2, spec] of compositions([layer])) {
      if ([...merged.values()].some((policy) => policy.workflows?.has(id2)))
        throw Error(`workflow name ${id2} is already registered on an MCP server`);
      entries.push({ workflow: { id: id2, spec }, picker: spec.picker });
    }
    for (const { workflow, picker } of entries) {
      byScope.set(root, selected);
      if (picker === false) continue;
      const { id: id2, spec, server } = workflow;
      const name = (picker ?? id2).toLowerCase();
      const other = names.get(name);
      if (other && (other.server !== server || other.id !== id2 || other.spec.file !== spec.file || other.spec.tool !== spec.tool))
        throw Error(`workflow picker "${name}" is claimed by ${other.server ? other.server + "." : ""}${other.id} and ${server ? server + "." : ""}${id2}; choose a different picker name`);
      selected.set(name, workflow);
      names.set(name, workflow);
    }
  }
  const plans = [];
  for (const { key: key2, root, h, receipt: receipt3 } of workflowScopes(manifest)) {
    const before = existsSync9(receipt3) ? JSON.parse(read2(receipt3)) : [];
    if (!Array.isArray(before) || !before.every((n) => typeof n === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(n)))
      throw Error(`invalid workflow picker receipt: ${receipt3}`);
    const selected = byScope.get(key2) ?? /* @__PURE__ */ new Map();
    const after = [...selected.keys()].sort(), actions = [];
    if (!before.length && !byScope.has(key2)) continue;
    const destinations = /* @__PURE__ */ new Map();
    for (const name of after) {
      for (const { client, file } of files2(h, name)) {
        if (!allowed2.includes(client)) continue;
        const other = destinations.get(file);
        if (other) throw Error(`workflow pickers ${other} and ${name} both use ${file}; choose a different picker name`);
        destinations.set(file, name);
      }
    }
    for (const name of /* @__PURE__ */ new Set([...before, ...after])) {
      const workflow = selected.get(name);
      const paths = files2(h, name);
      const primary = paths.find(({ client }) => allowed2.includes(client))?.file;
      const cursorReadsCodex = allowed2.includes("codex") && (root !== void 0 || resolve4(h.codex) === join10(homedir5(), ".codex"));
      const { legacy, alternate } = claudePaths(h.claude, name);
      const knownPaths = [...paths, ...[legacy, alternate].map((file) => ({ client: "claude", file }))];
      for (const { client, file } of knownPaths) {
        if (file === alternate && (!before.includes(name) || !lstatSync2(dirname7(file), { throwIfNoEntry: false })?.isDirectory())) continue;
        const install = workflow && allowed2.includes(client) && primary !== void 0 && file !== alternate;
        const redundant = client === "cursor" && cursorReadsCodex;
        if (root) inside(root, file);
        else if (existsSync9(h[client])) inside(h[client], file);
        const info = lstatSync2(file, { throwIfNoEntry: false });
        if (!install && info && !info.isFile() && !info.isSymbolicLink()) continue;
        if (!install && destinations.has(file)) continue;
        const old = current(file);
        let next;
        if (install && !redundant && file !== legacy) {
          if (file === primary) next = asFile(content(name, workflow));
          else if (file.endsWith("openai.yaml")) next = asFile(signed("policy:\n  allow_implicit_invocation: false\n", true));
          else next = { kind: "link", value: relative2(dirname7(file), primary) };
        }
        if (same(old, next)) continue;
        const managed = old?.kind === "link" ? before.includes(name) && knownPaths.some((p) => p.file !== file && !p.file.endsWith(".yaml") && old.value === relative2(dirname7(file), p.file)) : old && owned(old.value);
        if (old && !managed) {
          if (install)
            throw Error(
              `workflow picker "${name}" would overwrite ${file}; choose another picker name or move the existing file`
            );
          continue;
        }
        actions.push({ file, before: old, after: next });
      }
    }
    plans.push({ receipt: receipt3, before, after, actions });
  }
  return plans;
}
function applyWorkflowMenus(plans, dry) {
  const notes = [];
  for (const { receipt: receipt3, before, after, actions } of plans) {
    if (actions.length)
      notes.push(
        `${dry ? "would update" : "updated"} ${actions.length} workflow picker file(s) for ${[.../* @__PURE__ */ new Set([...before, ...after])].join(", ")}`
      );
    if (dry) continue;
    const combined = [.../* @__PURE__ */ new Set([...before, ...after])].sort();
    if (JSON.stringify(combined) !== JSON.stringify(before))
      replace(receipt3, asFile(JSON.stringify(combined) + "\n"), existsSync9(receipt3));
    for (const { file, before: old, after: next } of actions) {
      const observed = current(file);
      if (same(observed, next)) continue;
      if (!same(observed, old)) throw Error(`workflow picker changed during sync: ${file}`);
      if (next !== void 0) replace(file, next, old !== void 0);
      else {
        rmSync4(file, { force: true });
        if (file.endsWith("openai.yaml") || file.endsWith("SKILL.md")) {
          for (const parent of file.endsWith("openai.yaml") ? [dirname7(file), dirname7(dirname7(file))] : [dirname7(file)]) {
            try {
              rmdirSync2(parent);
            } catch {
            }
          }
        }
      }
    }
    if (!after.length) rmSync4(receipt3, { force: true });
    else if (combined.length !== after.length) replace(receipt3, asFile(JSON.stringify(after) + "\n"), true);
  }
  return notes;
}
var clients, hash, read2, asFile, same;
var init_workflow_menus = __esm({
  "src/workflow-menus.ts"() {
    "use strict";
    init_menu();
    init_paths();
    init_composition();
    init_manifest_layers();
    clients = ["claude", "codex", "cursor", "opencode"];
    hash = (s) => createHash4("sha256").update(s).digest("hex");
    read2 = (file) => readFileSync9(file, "utf8");
    asFile = (value) => ({ kind: "file", value });
    same = (a, b) => a?.kind === b?.kind && a?.value === b?.value;
  }
});

// src/sync.mjs
import {
  accessSync,
  appendFileSync,
  constants,
  existsSync as existsSync10,
  lstatSync as lstatSync3,
  mkdirSync as mkdirSync6,
  readdirSync as readdirSync5,
  readFileSync as readFileSync10,
  readlinkSync as readlinkSync2,
  realpathSync as realpathSync7,
  renameSync as renameSync4,
  rmdirSync as rmdirSync3,
  rmSync as rmSync5,
  statSync as statSync7,
  symlinkSync as symlinkSync2,
  writeFileSync as writeFileSync5
} from "node:fs";
import { createHash as createHash5 } from "node:crypto";
import { dirname as dirname8, isAbsolute as isAbsolute2, join as join11, relative as relative3, resolve as resolve5 } from "node:path";
function agents(only) {
  const homes = agentHomes();
  const at = (name) => canonicalFolder(join11(homes[name], "skills"));
  const table = [
    { name: "claude", write: at("claude"), reads: [] },
    { name: "codex", write: at("codex"), reads: [at("shared")] },
    { name: "opencode", write: at("opencode"), reads: [at("claude"), at("shared")] },
    { name: "cursor", write: at("cursor"), reads: [at("shared"), at("claude"), at("codex")] }
  ];
  const unknown = (only ?? []).filter((n) => !table.some((a) => a.name === n));
  if (unknown.length > 0) throw new Error(`"agents" names ${unknown.join(", ")}; sync knows ${table.map((a) => a.name).join(", ")}`);
  return only ? table.filter((a) => only.includes(a.name)) : table;
}
function real2(path) {
  try {
    return realpathSync7(path);
  } catch {
    return void 0;
  }
}
function canonicalFolder(path) {
  const resolved = real2(path);
  if (resolved || dirname8(path) === path) return resolved ?? path;
  return resolve5(canonicalFolder(dirname8(path)), relative3(dirname8(path), path));
}
function linkText(path) {
  try {
    return lstatSync3(path).isSymbolicLink() ? readlinkSync2(path) : void 0;
  } catch {
    return void 0;
  }
}
function readJson(file, fallback) {
  if (!existsSync10(file)) return fallback;
  return JSON.parse(readFileSync10(file, "utf8"));
}
function writeJson(file, value) {
  mkdirSync6(dirname8(file), { recursive: true });
  writeFileSync5(`${file}.tmp`, `${JSON.stringify(value, null, 2)}
`);
  renameSync4(`${file}.tmp`, file);
}
function plan(manifest, state2, lock, sources, { unattended, prune: prune2, scope, known = new Map(sources.map((layer) => [layer.name, skillsIn(layer.root)])) }) {
  const problems = [];
  const wanted2 = /* @__PURE__ */ new Map();
  for (const layer of scope ? [] : sources) {
    const defaults = readJson(join11(layer.root, "sk.json"), {});
    const listed = defaults.skills ?? {};
    for (const [name, entry3] of Object.entries(listed)) {
      if (wanted2.has(name)) problems.push(`${name}: listed by both ${wanted2.get(name).from} and ${layer.name}`);
      else wanted2.set(name, { ...entry3, tier: entry3.tier ?? "always-on", from: layer.name, listed: layer.name, origin: "source " + layer.name });
    }
  }
  for (const [name, entry3] of scope?.selected ?? selections(manifest, known, "user")) {
    const team = wanted2.get(name);
    if (team && entry3.from && entry3.from !== team.from) {
      problems.push(`${name}: ${team.from} lists it for everyone, so the one in ${entry3.from} cannot take its name; rename yours`);
    } else if (!team) wanted2.set(name, entry3);
  }
  const hidden = [...wanted2].filter(([, e]) => e.listed).flatMap(([name, e]) => sources.filter((l) => l.name !== e.listed && known.get(l.name).some((s) => s.name === name)).map((l) => `${name}: ${e.listed} lists it for everyone, so the ${name} in ${l.name} is not installed; rename it to use it`));
  const skills2 = [...wanted2].flatMap(([name, entry3]) => {
    if ([".", ".."].includes(name) || /[\\/]/.test(name)) {
      problems.push(`invalid skill name: ${name}`);
      return [];
    }
    if (!isTier(entry3.tier)) problems.push(`${name}: tier must be one of ${tiers.join(", ")}`);
    if (entry3.from && !known.has(entry3.from)) {
      problems.push(`${name}: no source named ${entry3.from}; sources are ${[...known.keys()].join(", ")}`);
      return [];
    }
    const hits = sources.filter((layer2) => !entry3.from || layer2.name === entry3.from).flatMap((layer2) => known.get(layer2.name).filter((s2) => entry3.path ? s2.path === entry3.path : s2.name === name).map((s2) => ({ layer: layer2, s: s2 })));
    const from = [...new Set(hits.map((h) => h.layer.name))];
    if (from.length > 1) {
      problems.push(`${name}: both ${from.join(" and ")} have a skill of that name; choose one with: sk add ${name} --from <source>`);
      return [];
    }
    if (hits.length !== 1) {
      const where = entry3.from ?? sources.map((l) => l.name).join(", ");
      problems.push(`${name}: ${hits.length} skills match in ${where}${hits.length ? `: ${hits.map((h) => h.s.path).join(", ")}; set "path"` : ""}`);
      return [];
    }
    const { layer, s } = hits[0];
    const dir = join11(layer.home, s.path);
    const alone = sources.flatMap((l) => known.get(l.name).filter((k) => k.name === name)).length === 1;
    return [{ name, entry: entry3, source: layer.name, read: s.dir, dir, real: real2(dir) ?? dir, path: s.path, alone, ...stamp(s.dir) }];
  });
  const exposes = exposure(manifest, sources);
  problems.push(...exposes.problems, ...wanted(manifest).problems);
  if (problems.length > 0) throw new Error(problems.join("\nsk: "));
  const allAgents = scope?.agents ?? agents();
  const table = manifest.agents ? allAgents.filter((a) => manifest.agents.includes(a.name)) : allAgents;
  if (manifest.agents) agents(manifest.agents);
  const adaptedRoot = join11(scope?.stateDir ?? dataDir(), "adapted");
  const active = new Map(table.map((a) => [a.write, a]));
  const folders2 = /* @__PURE__ */ new Map();
  const listing = (folder2) => {
    if (!folders2.has(folder2)) {
      const names = existsSync10(folder2) ? readdirSync5(folder2).filter((n) => !n.startsWith(".")) : [];
      folders2.set(folder2, new Map(names.map((n) => [n, real2(join11(folder2, n))])));
    }
    return folders2.get(folder2);
  };
  const copies = [];
  const target2 = /* @__PURE__ */ new Map();
  for (const agent of table) {
    for (const skill2 of skills2) {
      const change = adaptation(agent.name, skill2.read);
      if (!change) {
        target2.set(`${agent.name}/${skill2.name}`, { dir: skill2.dir, real: skill2.real });
        continue;
      }
      const dir = join11(adaptedRoot, agent.name, skill2.name);
      const made2 = readJson(join11(dir, ".sk-adapted.json"), {});
      if (made2.digest !== skill2.digest || made2.change !== change.id) copies.push({ agent: agent.name, skill: skill2.name, from: skill2.read, dir, change, digest: skill2.digest });
      target2.set(`${agent.name}/${skill2.name}`, { dir, real: real2(dir) ?? dir, adapted: change.id });
    }
  }
  const leads = (agent, skill2) => target2.get(`${agent.name}/${skill2.name}`);
  const refused = skills2.filter((s) => existsSync10(join11(s.read, "overlays"))).map((s) => s.name);
  const kept = new Set([...target2.values()].filter((t) => t.adapted).map((t) => t.dir));
  const stale = allAgents.flatMap((a) => {
    const folder2 = join11(adaptedRoot, a.name);
    return (existsSync10(folder2) ? readdirSync5(folder2) : []).map((n) => join11(folder2, n)).filter((d) => !kept.has(d) && existsSync10(join11(d, ".sk-adapted.json")));
  });
  const installs = (skill2) => /* @__PURE__ */ new Set([skill2.real, ...table.map((a) => leads(a, skill2).real)]);
  const removals = [];
  const made = new Map(state2.links.map((l) => [l.path, l.target]));
  const whole = new Set([real2(library), real2(join11(dataDir(), "library")), ...sources.map((l) => real2(l.home))].filter(Boolean));
  const exposed = [];
  for (const folder2 of allAgents.map((a) => a.write)) {
    const agent = active.get(folder2);
    const wantedHere = new Set(agent ? skills2.map((s) => leads(agent, s).real) : []);
    for (const [name, leadsTo] of listing(folder2)) {
      const path = join11(folder2, name);
      const text = linkText(path);
      if (text === void 0 || (manifest.keep ?? []).includes(name)) continue;
      const mine = made.get(path) === text;
      let reason;
      if (!agent) reason = mine ? "that agent is not in the manifest" : void 0;
      else if (leadsTo === void 0) reason = mine || prune2 && !unattended ? "dangling" : void 0;
      else if (mine && !wantedHere.has(leadsTo)) reason = skills2.some((s) => s.name === name) ? "the skill moved" : "not in the manifest";
      else if (exposes.paths.some((e) => e.path === path)) continue;
      else if (whole.has(leadsTo)) {
        if (manifest.exposeLibrary === false && !unattended) reason = "it exposes the whole library";
        else exposed.push(path);
      }
      if (!reason) continue;
      removals.push({ path, target: text, reason });
      listing(folder2).delete(name);
    }
  }
  const digests = /* @__PURE__ */ new Map();
  const same4 = (there, skill2) => {
    if (installs(skill2).has(there)) return true;
    if (!there || !existsSync10(join11(there, "SKILL.md"))) return false;
    if (!digests.has(there)) digests.set(there, stamp(there).digest);
    return digests.get(there) === skill2.digest;
  };
  const links = [];
  const skips = [];
  const reach = [];
  const clashes = [];
  for (const agent of table) {
    for (const skill2 of skills2) {
      for (const folder2 of agent.reads) {
        if (listing(folder2).has(skill2.name) && !same4(listing(folder2).get(skill2.name), skill2)) {
          clashes.push({ agent: agent.name, skill: skill2.name, path: join11(folder2, skill2.name) });
        }
      }
      const lead = leads(agent, skill2);
      const own = listing(agent.write);
      const linked = [...own].find(([, t]) => t === lead.real)?.[0];
      if (linked ?? (own.has(skill2.name) && same4(own.get(skill2.name), skill2))) {
        reach.push({ agent: agent.name, skill: skill2.name, via: join11(agent.write, linked ?? skill2.name), ...!linked && { copy: true } });
        continue;
      }
      const path = join11(agent.write, skill2.name);
      if (own.has(skill2.name)) {
        skips.push({ agent: agent.name, skill: skill2.name, path, reason: "name taken by a different skill sync did not make" });
        continue;
      }
      links.push({ path, target: lead.dir, skill: skill2.name });
      own.set(skill2.name, lead.real);
      reach.push({ agent: agent.name, skill: skill2.name, via: path, fresh: true, ...lead.adapted && { adapted: lead.adapted } });
    }
  }
  const locked2 = {
    version: 1,
    sources: Object.fromEntries(sources.filter((l) => l.repo).map((l) => [l.name, { repo: l.repo, ref: l.ref, kind: l.kind, commit: l.target }])),
    skills: Object.fromEntries(skills2.map((s) => [s.name, Object.fromEntries(STAMP.map((k) => [k, s[k]]))]))
  };
  const before = (s) => lock.skills?.[s.name] ?? (s.entry.digest ? { ...s.entry, source: s.source } : {});
  const stamps = skills2.filter((s) => STAMP.some((k) => before(s)[k] !== s[k])).map((s) => ({ skill: s.name, from: before(s).version ?? null, to: s.version, dirty: s.dirty, digest: s.digest }));
  return { manifest, state: state2, skills: skills2, removals, links, skips, reach, stamps, exposed, clashes, copies, stale, refused, hidden, locked: locked2, agents: table.map((a) => a.name) };
}
function exposure(manifest, sources) {
  const wanted2 = manifest.exposeLibrary;
  if (wanted2 === void 0 || wanted2 === false) return { paths: [], problems: [] };
  const known = agents().map((a) => a.name);
  if (wanted2 === null || typeof wanted2 !== "object" || Array.isArray(wanted2)) return { paths: [], problems: ['"exposeLibrary" is false, or an object such as { "codex": "/etc/codex/skills/library" }'] };
  const problems = [];
  const paths = [];
  for (const [agent, where] of Object.entries(wanted2)) {
    if (!known.includes(agent)) problems.push(`"exposeLibrary" names ${agent}; sync knows ${known.join(", ")}`);
    else if (typeof where !== "string" || !isAbsolute2(tilde(where))) problems.push(`"exposeLibrary".${agent} must be an absolute path, or one under ~`);
    else paths.push({ agent, path: tilde(where) });
  }
  for (const layer of sources) if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(layer.name)) problems.push(`source name "${layer.name}" must be letters, digits, dot, dash or underscore to be part of the exposed library`);
  return { paths, problems };
}
function expose(manifest, sources, { dry }) {
  const { paths } = exposure(manifest, sources);
  if (paths.length === 0) return [];
  const said = [];
  const lib = join11(dataDir(), "library");
  const verb = dry ? "would" : "did";
  const writable = (path) => {
    let dir = dirname8(path);
    while (!existsSync10(dir) && dirname8(dir) !== dir) dir = dirname8(dir);
    try {
      accessSync(dir, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  };
  const point = (path, target2) => {
    const led = linkText(path);
    if (led === target2) return;
    if (led === void 0 && existsSync10(path) && readdirSync5(path).some((n) => linkText(join11(path, n)) === void 0)) throw new Error(`${path} holds files sync did not put there; move it away`);
    if (!dry) {
      if (led !== void 0) rmSync5(path);
      else if (existsSync10(path)) rmSync5(path, { recursive: true });
      mkdirSync6(dirname8(path), { recursive: true });
      symlinkSync2(target2, path, "dir");
    }
    said.push(`${verb} point ${path} at ${target2}${led !== void 0 ? ` (it led to ${led})` : ""}`);
  };
  if (sources.length === 1) point(lib, sources[0].home);
  else {
    if (linkText(lib) !== void 0) {
      if (!dry) rmSync5(lib);
    } else if (existsSync10(lib) && readdirSync5(lib).some((n) => linkText(join11(lib, n)) === void 0)) throw new Error(`${lib} holds files sync did not put there; move it away`);
    if (!dry) mkdirSync6(lib, { recursive: true });
    const names = new Set(sources.map((l) => l.name));
    for (const layer of sources) point(join11(lib, layer.name), layer.home);
    for (const name of existsSync10(lib) && linkText(lib) === void 0 ? readdirSync5(lib) : []) {
      if (names.has(name)) continue;
      if (!dry) rmSync5(join11(lib, name));
      said.push(`${verb} remove ${join11(lib, name)} (no source of that name now)`);
    }
  }
  for (const { agent, path } of paths) {
    if (linkText(path) === lib) continue;
    if (existsSync10(path) && linkText(path) === void 0) {
      said.push(`${path} is a real folder, so ${agent} does not get the library through it; move it away`);
      continue;
    }
    const admin = `${agent} needs ${path} to lead to ${lib}, and that folder needs admin rights. Once: sudo mkdir -p "${dirname8(path)}" && sudo ln -sfn "${lib}" "${path}"`;
    if (!writable(path)) {
      said.push(admin);
      continue;
    }
    try {
      point(path, lib);
    } catch (e) {
      if (!["EACCES", "EPERM", "EROFS"].includes(e.code)) throw e;
      said.push(admin);
    }
  }
  return said;
}
function apply(p, manifestFile, stateFile, stateDir2) {
  const gone = /* @__PURE__ */ new Set();
  const added = [];
  try {
    for (const c of p.copies) materialize(c);
    for (const dir of p.stale) rmSync5(dir, { recursive: true, force: true });
    for (const r of p.removals) {
      if (linkText(r.path) === r.target) rmSync5(r.path);
      gone.add(r.path);
    }
    for (const l of p.links) {
      mkdirSync6(dirname8(l.path), { recursive: true });
      symlinkSync2(l.target, l.path, "dir");
      added.push({ path: l.path, target: l.target });
    }
  } finally {
    const links = [...p.state.links.filter((l) => !gone.has(l.path)), ...added];
    if (added.length > 0 || links.length !== p.state.links.length) writeJson(stateFile, { links });
  }
  const lockFile = p.scope?.lockFile ?? lockPath(real2(manifestFile));
  if (JSON.stringify(readJson(lockFile, null)) !== JSON.stringify(p.locked)) writeJson(lockFile, p.locked);
  const stamped = Object.values(p.manifest.skills ?? {}).some((e) => "digest" in e);
  if (stamped && !p.scope) {
    for (const [name, entry3] of Object.entries(p.manifest.skills)) {
      const drop2 = ["version", "dirty", "digest", ...p.skills.find((s) => s.name === name)?.alone ? ["path"] : []];
      p.manifest.skills[name] = Object.fromEntries(Object.entries(entry3).filter(([k]) => !drop2.includes(k)));
    }
    writeJson(real2(manifestFile), p.manifest);
  }
  const changed = /* @__PURE__ */ new Set([...p.stamps.map((s) => s.skill), ...p.copies.map((c) => c.skill)]);
  const ts = (/* @__PURE__ */ new Date()).toISOString();
  const receipts = p.reach.filter((r) => r.fresh || changed.has(r.skill)).map((r) => {
    const s = p.skills.find((k) => k.name === r.skill);
    return { ts, event: "install", skill: s.name, source: s.source, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest, agent: r.agent, via: r.via, ...r.adapted && { adapted: r.adapted } };
  });
  if (receipts.length > 0) {
    mkdirSync6(stateDir2, { recursive: true });
    appendFileSync(join11(stateDir2, "receipts.jsonl"), receipts.map((r) => `${JSON.stringify(r)}
`).join(""));
  }
  return receipts.length;
}
function sync(flags2) {
  const usage3 = (message) => {
    process.stderr.write(`sk: ${message}; usage: sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook]
`);
    return 2;
  };
  const mi = flags2.indexOf("--manifest");
  if (mi !== -1 && (flags2[mi + 1] === void 0 || flags2[mi + 1].startsWith("--"))) return usage3("--manifest needs a file");
  const unknown = flags2.filter((f, i) => !FLAGS.includes(f) && !(mi !== -1 && i === mi + 1));
  if (unknown.length > 0) return usage3(`sync does not take ${unknown.join(" ")}`);
  const dry = flags2.includes("--dry-run");
  const unattended = flags2.includes("--hook");
  if (dry && unattended) return usage3("--hook does not go with --dry-run");
  const options2 = { manifestFile: mi !== -1 && flags2[mi + 1] || manifestPath(), frozen: flags2.includes("--frozen"), prune: flags2.includes("--prune") };
  if (unattended) {
    quietly(options2);
    return 0;
  }
  return locked(dry, () => run({ ...options2, dry, json: flags2.includes("--json"), say: (line) => console.log(line) }));
}
function locked(dry, work, held = () => (process.stderr.write("sk: another sync is running; try again in a moment\n"), 1)) {
  if (dry) return work();
  const lock = join11(stateDir(), "sync.lock");
  const created = mkdirSync6(stateDir(), { recursive: true });
  try {
    mkdirSync6(lock);
  } catch {
    if (Date.now() - statSync7(lock).mtimeMs < 12e4) return held();
  }
  try {
    return work();
  } finally {
    rmSync5(lock, { recursive: true, force: true });
    if (created) {
      for (let dir = stateDir(); ; dir = dirname8(dir)) {
        try {
          rmdirSync3(dir);
        } catch {
          break;
        }
        if (dir === created) break;
      }
    }
  }
}
function quietly(options2 = {}) {
  const stateDir2 = stateDir();
  let problem;
  let code = 0;
  try {
    code = locked(
      false,
      () => run({
        manifestFile: manifestPath(),
        ...options2,
        unattended: true,
        say: () => {
        },
        fail: (m) => {
          problem = m;
          appendFileSync(join11(stateDir2, "hook-errors.log"), `${(/* @__PURE__ */ new Date()).toISOString()} sync ${m}
`);
        }
      }),
      () => 0
    );
  } catch (e) {
    problem = e.message;
  }
  return { code, problem };
}
function now() {
  return locked(false, () => run({ manifestFile: manifestPath(), say: (line) => console.log(line) }));
}
function run({ dry, unattended, frozen, prune: prune2, manifestFile, json, say, fail: fail4 = (m) => process.stderr.write(`sk: ${m}
`) }) {
  const stateDir2 = stateDir();
  const stateFile = join11(stateDir2, "sync.json");
  let sources = [];
  const done = () => sources.forEach((l) => l.done());
  let p;
  const scopes = [];
  let workflowMenus;
  try {
    if (!existsSync10(manifestFile)) {
      const projectWorkflows = manifestFile === manifestPath() ? planWorkflowMenus(manifestFile) : [];
      if (!projectWorkflows.length) throw new Error(`no manifest at ${manifestFile}; run: sk init, or pass --manifest <file>`);
      const notes = applyWorkflowMenus(projectWorkflows, dry);
      if (json) say(JSON.stringify({ dryRun: Boolean(dry), notes }));
      else for (const note of notes) say(note);
      return 0;
    }
    const manifest = readJson(manifestFile);
    workflowMenus = planWorkflowMenus(manifestFile, manifest.agents);
    const state2 = readJson(stateFile, { links: [] });
    const lock = readJson(lockPath(real2(manifestFile)), {});
    const timeout = Number(process.env.SK_FETCH_TIMEOUT) || (unattended ? 5e3 : 3e4);
    sources = layers(manifest, lock, { dry, unattended, frozen, timeout });
    const known = new Map(sources.map((layer) => [layer.name, skillsIn(layer.root)]));
    p = plan(manifest, state2, lock, sources, { unattended, prune: prune2, known });
    const inherited = new Map(p.skills.map((s) => [s.name, s.entry]));
    const groups = /* @__PURE__ */ new Map();
    for (const [name, file] of layerFiles(manifestFile)) {
      if (name === "user") continue;
      const root = dirname8(resolve5(file));
      const byRoot = groups.get(root) ?? [];
      if (existsSync10(file)) byRoot.push({ name, file, value: readJson(file) });
      groups.set(root, byRoot);
    }
    for (const [root, configs] of groups) {
      const scopeDir = join11(stateDir2, "scopes", createHash5("sha256").update(root).digest("hex"));
      const localState = join11(scopeDir, "sync.json"), lockFile = join11(scopeDir, "lock.json");
      if (!configs.length && !existsSync10(localState)) continue;
      const selected = /* @__PURE__ */ new Map();
      for (const { name, file, value } of configs) {
        for (const [id2, entry3] of selections(value, known, `${name} ${file}`)) {
          const previous = inherited.get(id2);
          if (!previous) {
            selected.set(id2, entry3);
            inherited.set(id2, entry3);
          } else {
            if (previous.from && entry3.from && previous.from !== entry3.from || previous.path && entry3.path && previous.path !== entry3.path) throw Error(`conflicting selections of ${id2} in ${previous.origin} and ${entry3.origin}`);
            (previous.alsoFrom ??= []).push(entry3.origin);
          }
        }
      }
      const homes = { claude: ".claude", codex: ".agents", opencode: ".opencode", cursor: ".cursor" };
      const scopedAgents = agents().map((a) => {
        const write2 = join11(root, homes[a.name], "skills");
        for (const candidate of [dirname8(write2), write2]) {
          if (existsSync10(candidate) && relative3(root, realpathSync7(candidate)).split(/[\\/]/)[0] === "..") throw Error(`project skill folder leads outside ${root}: ${candidate}`);
        }
        return { name: a.name, write: write2, reads: [a.write, ...a.reads] };
      });
      const scope = { stateDir: scopeDir, lockFile, agents: scopedAgents, selected };
      const oldLock = readJson(lockFile, {});
      const project = plan({ agents: manifest.agents, skills: {} }, readJson(localState, { links: [] }), oldLock, sources, { unattended, prune: false, scope, known });
      project.scope = scope;
      project.stateFile = localState;
      if (frozen && JSON.stringify(project.locked.skills) !== JSON.stringify(oldLock.skills ?? {})) throw new Refusal(`--frozen: project skills changed in ${root}`);
      scopes.push(project);
    }
    if (frozen) {
      const differs = [.../* @__PURE__ */ new Set([...Object.keys(p.locked.skills), ...Object.keys(lock.skills ?? {})])].filter((n) => JSON.stringify(p.locked.skills[n]) !== JSON.stringify(lock.skills?.[n]));
      for (const name of Object.keys(p.locked.sources)) if (JSON.stringify(p.locked.sources[name]) !== JSON.stringify(lock.sources?.[name])) differs.push(`source ${name}`);
      if (differs.length > 0) throw new Refusal(`--frozen: the lock file does not match what would be installed for ${differs.join(", ")}; run sync without --frozen to update it`);
    }
  } catch (e) {
    done();
    fail4(e.message);
    return e instanceof Refusal ? 1 : 2;
  }
  let receipts = 0;
  try {
    if (!dry) {
      for (const layer of sources) layer.move();
      for (const section of [p, ...scopes]) for (const copy of section.copies) copy.from = section.skills.find((s) => s.name === copy.skill).dir;
    }
  } catch (e) {
    done();
    fail4(e.message);
    return 1;
  }
  try {
    if (!dry) {
      receipts = apply(p, manifestFile, stateFile, stateDir2);
      for (const section of scopes) receipts += apply(section, manifestFile, section.stateFile, stateDir2);
    }
    for (const section of scopes) for (const key2 of ["skills", "removals", "links", "skips", "reach", "stamps", "clashes", "copies", "stale", "refused", "hidden"])
      p[key2].push(...section[key2]);
    p.notes = expose(p.manifest, sources, { dry });
    p.notes.push(...applyWorkflowMenus(workflowMenus, dry));
    p.notes.push(...menus(p.manifest, catalog(unique([...sources.map((l) => l.home), library])), { dry, unattended, sourceRoot: sources[0]?.home ?? library }));
    for (const layer of sources.filter((l) => !l.repo)) {
      for (const s of skillsIn(layer.home).filter((k) => k.name === "sk")) {
        const was = refresh(s.dir, { dry });
        if (was === "stale") p.notes.push(`${dry ? "would" : "did"} write ${s.dir} again: it was generated by another sk`);
        if (was === "edited") p.notes.push(`${s.dir} was edited after sk generated it; sk skill write --force replaces it`);
      }
    }
  } catch (e) {
    fail4(`sync stopped part way: ${e.message}. Fix that and run it again; it picks up where it stopped`);
    return 1;
  } finally {
    done();
  }
  const git2 = sources.filter((l) => l.repo);
  const moved = git2.filter((l) => l.head !== null && l.head !== l.target);
  const identical = p.skips.length + p.clashes.length + p.exposed.length === 0;
  const provenance = p.skills.map((s) => ({ skill: s.name, layer: [s.entry.origin, ...s.entry.alsoFrom ?? []].join(", "), ...s.entry.bundle && { bundle: s.entry.bundle } }));
  if (json) {
    const { removals, links, skips, reach, stamps, exposed, clashes, copies } = p;
    const from = git2.map((l) => ({ name: l.name, checkout: l.home, ref: l.ref, kind: l.kind, from: l.head, to: l.target, notes: l.notes }));
    say(JSON.stringify({ dryRun: Boolean(dry), sources: from, provenance, identical, removals, links, copies: copies.map(({ agent, skill: skill2, change }) => ({ agent, skill: skill2, change: change.id })), skips, clashes, reach, stamps, exposed, notes: p.notes }, null, 1));
    return 0;
  }
  const verb = dry ? "would" : "did";
  if (dry) for (const row of provenance) say(`${row.skill} from ${row.layer}${row.bundle ? " (bundle " + row.bundle + ")" : ""}`);
  for (const layer of sources) for (const note of layer.notes ?? []) say(note);
  for (const l of moved) say(`${verb} move ${l.home} from ${l.head.slice(0, 12)} to ${l.target.slice(0, 12)}`);
  for (const c of p.copies) say(`${verb} write ${c.dir} (${c.skill} for ${c.agent}: ${c.change.id})`);
  for (const r of p.removals) say(`${verb} remove ${r.path} -> ${r.target} (${r.reason})`);
  for (const l of p.links) say(`${verb} link ${l.path} -> ${l.target}`);
  for (const s of p.skips) say(`skipped ${s.skill} for ${s.agent}: ${s.path} (${s.reason})`);
  for (const c of p.clashes) say(`${c.agent} also finds a different ${c.skill} at ${c.path}`);
  for (const name of p.refused) say(`${name} has overlays/: per-model wording is left out of every agent's copy, because each folder is one Cursor reads with any model`);
  for (const note of p.hidden) say(note);
  for (const dir of p.stale) say(`${verb} remove ${dir} (a copy nothing uses now)`);
  for (const e of p.exposed) say(`${e} hands that agent the whole library; "exposeLibrary": false in the manifest removes it`);
  for (const note of p.notes) say(note);
  for (const s of p.stamps) {
    say(`${verb} stamp ${s.skill} ${s.to?.slice(0, 12) ?? "no commit"}${s.dirty ? " dirty" : ""} ${s.digest}`);
  }
  const changes2 = moved.length + p.copies.length + p.removals.length + p.links.length + p.stamps.length + p.notes.filter((n) => /^(did|would) /.test(n)).length;
  const reached = (a) => p.reach.filter((r) => r.agent === a).length;
  const at = git2.length > 0 ? ` from ${git2.map((l) => `${l.name} ${l.ref}@${l.target.slice(0, 12)}`).join(", ")}` : "";
  say(
    `${p.skills.length} skills in ${manifestFile}${at}: ${changes2} change(s)${dry ? " pending (dry run, nothing written)" : ""}, ${p.skips.length} skipped, ${receipts} receipt(s). Reachable: ${p.agents.map((a) => `${a} ${reached(a)}`).join(", ")}. ` + (identical ? "Every agent gets the same skills" : `Not the same in every agent: ${p.skips.length} skipped, ${p.clashes.length} other cop${p.clashes.length === 1 ? "y" : "ies"} under a manifest name, ${p.exposed.length} link(s) to the whole library`)
  );
  return 0;
}
var STAMP, lockPath, FLAGS;
var init_sync = __esm({
  "src/sync.mjs"() {
    "use strict";
    init_adapt();
    init_stamp();
    init_library();
    init_paths();
    init_bundles();
    init_workflow_menus();
    init_manifest_layers();
    init_skill();
    init_source();
    init_sources();
    init_menu();
    init_manifest_data();
    STAMP = ["source", "path", "version", "dirty", "digest"];
    lockPath = (manifestFile) => manifestFile.replace(/(\.json)?$/, ".lock.json");
    FLAGS = ["--dry-run", "--json", "--manifest", "--hook", "--frozen", "--prune"];
  }
});

// src/eval.mjs
import { spawnSync as spawnSync5 } from "node:child_process";
import { existsSync as existsSync11, mkdirSync as mkdirSync7, readFileSync as readFileSync11, writeFileSync as writeFileSync6 } from "node:fs";
import { basename as basename2, join as join12, resolve as resolve6 } from "node:path";
function golden(dir, c) {
  const [program, ...args2] = c.run ?? [];
  if (!program) return { state: "unknown", why: 'no "run"' };
  const run3 = spawnSync5(existsSync11(join12(dir, program)) ? join12(dir, program) : program, args2, { cwd: dir, encoding: "utf8", input: c.stdin ?? "", timeout: (c.timeout ?? 60) * 1e3 });
  if (run3.error?.code === "ETIMEDOUT") return { state: "fail", why: `${program} did not finish in ${c.timeout ?? 60} s` };
  if (run3.error) return { state: "unknown", why: `could not run ${program}: ${run3.error.code}` };
  const want = c.expect ?? {};
  const wrong = [];
  if ("exit" in want && run3.status !== want.exit) wrong.push(`exit ${run3.status}, expected ${want.exit}`);
  if ("stdout" in want && run3.stdout !== want.stdout) wrong.push(`stdout ${JSON.stringify(run3.stdout.slice(0, 80))}, expected ${JSON.stringify(want.stdout.slice(0, 80))}`);
  if ("matches" in want && !new RegExp(want.matches, "m").test(run3.stdout)) wrong.push(`stdout does not match ${want.matches}`);
  return wrong.length > 0 ? { state: "fail", why: wrong.join("; ") } : { state: "pass" };
}
function trajectory(dir, c, { agent, replay, record: record2 }) {
  const runner2 = RUNNERS[agent];
  const name = basename2(dir);
  let text;
  if (replay) {
    const file = join12(replay, `${c.id}.${agent}.jsonl`);
    if (!existsSync11(file)) return { state: "unknown", why: `no transcript at ${file}` };
    text = readFileSync11(file, "utf8");
  } else {
    const [program, ...args2] = runner2.argv(c.prompt ?? "", name);
    const run3 = spawnSync5(program, args2, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: (c.timeout ?? 300) * 1e3, maxBuffer: 256 * 1024 * 1024 });
    if (run3.error) return { state: "unknown", why: `could not run ${program}: ${run3.error.code}` };
    text = run3.stdout;
    if (record2) {
      mkdirSync7(record2, { recursive: true });
      writeFileSync6(join12(record2, `${c.id}.${agent}.jsonl`), text);
    }
  }
  const events2 = parse(text);
  if (events2.length === 0) return { state: "unknown", why: "the transcript is empty" };
  const seen = runner2.read(events2, name);
  const want = c.expect ?? {};
  const wrong = [];
  const unsure = [];
  if (want.loaded === true && seen.loaded === false) wrong.push("the skill was not loaded");
  if (want.loaded === true && seen.loaded === null) unsure.push(`${agent} does not report whether a skill loaded`);
  for (const pattern of want.ran ?? []) if (!seen.did.some((d) => new RegExp(pattern).test(d))) wrong.push(`nothing it ran matches ${pattern}`);
  for (const pattern of want.never ?? []) {
    const hit = seen.did.find((d) => new RegExp(pattern).test(d));
    if (hit) wrong.push(`it ran ${JSON.stringify(hit.slice(0, 80))}, which matches ${pattern}`);
  }
  if ("final" in want && !new RegExp(want.final, "m").test(seen.final)) wrong.push(`final answer ${JSON.stringify(seen.final.slice(0, 80))} does not match ${want.final}`);
  if (wrong.length > 0) return { state: "fail", why: wrong.join("; ") };
  return unsure.length > 0 && Object.keys(want).length === 1 ? { state: "unknown", why: unsure.join("; ") } : { state: "pass", ...unsure.length > 0 && { why: unsure.join("; ") } };
}
function evaluate(args2) {
  args2 = [...args2];
  const take2 = (flag) => {
    const i = args2.indexOf(flag);
    if (i === -1) return void 0;
    return args2.splice(i, 2)[1] ?? null;
  };
  const agent = take2("--agent") ?? "claude";
  const replay = take2("--replay");
  const record2 = take2("--record");
  const json = args2.includes("--json");
  const targets = args2.filter((a) => !a.startsWith("--"));
  if (targets.length !== 1 || !(agent in RUNNERS) || replay === null || record2 === null || args2.some((a) => a.startsWith("--") && a !== "--json")) {
    process.stderr.write(`sk: usage: eval <skill folder or name> [--agent ${Object.keys(RUNNERS).join("|")}] [--replay <folder>] [--record <folder>] [--json]
`);
    return 2;
  }
  const dir = existsSync11(join12(resolve6(targets[0]), "SKILL.md")) ? resolve6(targets[0]) : libraries().flatMap((root) => skillsIn(root)).find((s) => s.name === targets[0] || s.path === targets[0])?.dir;
  if (!dir) {
    process.stderr.write(`sk: no skill at or named ${targets[0]}
`);
    return 2;
  }
  const file = join12(dir, "evals", "cases.json");
  if (!existsSync11(file)) {
    process.stderr.write(`sk: ${basename2(dir)} has no evals/cases.json
`);
    return 2;
  }
  let cases;
  try {
    cases = JSON.parse(readFileSync11(file, "utf8")).cases;
    if (!Array.isArray(cases)) throw new Error('no "cases" list');
  } catch (e) {
    process.stderr.write(`sk: ${file}: ${e.message}
`);
    return 2;
  }
  const KEYS = { golden: ["exit", "stdout", "matches"], trajectory: ["loaded", "ran", "never", "final"], judged: [] };
  const bad = cases.flatMap((c, i) => {
    if (!c || typeof c !== "object" || Array.isArray(c)) return [`case ${i + 1} is not an object`];
    if (typeof c.id !== "string" || !c.id) return [`case ${i + 1} has no "id"`];
    if (!(c.type in KEYS)) return [`${c.id}: type ${JSON.stringify(c.type)} is not golden, trajectory or judged`];
    const odd = Object.keys(c.expect ?? {}).filter((k) => !KEYS[c.type].includes(k));
    if (odd.length > 0) return [`${c.id}: expect has ${odd.join(", ")}; a ${c.type} case takes ${KEYS[c.type].join(", ")}`];
    if (c.type !== "judged" && Object.keys(c.expect ?? {}).length === 0) return [`${c.id}: nothing in "expect"`];
    return [];
  });
  if (bad.length > 0) {
    process.stderr.write(`sk: ${file}: ${bad.join("; ")}
`);
    return 2;
  }
  const results = cases.map((c) => {
    const outcome = c.type === "golden" ? golden(dir, c) : c.type === "trajectory" ? trajectory(dir, c, { agent, replay: replay && resolve6(replay), record: record2 && resolve6(record2) }) : c.type === "judged" ? { state: "pending", why: "for the author to judge" } : { state: "unknown", why: `type ${JSON.stringify(c.type)} is not golden, trajectory or judged` };
    return { id: String(c.id), type: c.type, ...outcome };
  });
  const count3 = (state2) => results.filter((r) => r.state === state2).length;
  const summary2 = { skill: basename2(dir), agent, cases: results.length, pass: count3("pass"), fail: count3("fail"), pending: count3("pending"), unknown: count3("unknown") };
  if (json) console.log(JSON.stringify({ ...summary2, results }, null, 1));
  else {
    for (const r of results) console.log(`${r.state.padEnd(7)} ${r.type.padEnd(10)} ${r.id}${r.why ? `: ${r.why}` : ""}`);
    console.log(`${summary2.skill} on ${agent}: ${summary2.pass} pass, ${summary2.fail} fail, ${summary2.pending} pending, ${summary2.unknown} unknown of ${summary2.cases}`);
  }
  return summary2.fail > 0 ? 1 : 0;
}
var RUNNERS, parse;
var init_eval = __esm({
  "src/eval.mjs"() {
    "use strict";
    init_library();
    init_sources();
    RUNNERS = {
      claude: {
        argv: (prompt, name) => ["claude", "-p", `/${name} ${prompt}`, "--output-format", "stream-json", "--verbose"],
        read(lines, name) {
          const seen = { loaded: false, did: [], final: "" };
          const mine = (text) => new RegExp(`(^|[\\\\/])(?:[0-9a-f]{8}-)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).test(String(text).trim());
          const asked = /* @__PURE__ */ new Set();
          for (const event of lines) {
            const parts = Array.isArray(event?.message?.content) ? event.message.content : [];
            for (const part of parts) {
              if (!part || typeof part !== "object") continue;
              if (part.type === "tool_use" && part.name === "Skill" && mine(part.input?.skill)) asked.add(part.id);
              if (part.type === "tool_result" && asked.has(part.tool_use_id)) {
                const text = typeof part.content === "string" ? part.content : JSON.stringify(part.content ?? "");
                if (!part.is_error && !/unknown skill|not found|cannot be used/i.test(text)) seen.loaded = true;
              }
              if (part.type === "text" && typeof part.text === "string" && part.text.startsWith("Base directory for this skill:") && mine(part.text.split("\n")[0].slice(30))) seen.loaded = true;
              if (part.type === "tool_use" && part.name !== "Skill") seen.did.push(`${part.name} ${part.input?.command ?? part.input?.file_path ?? part.input?.pattern ?? ""}`.trim());
            }
            if (event.type === "result" && typeof event.result === "string") seen.final = event.result;
          }
          return seen;
        }
      },
      codex: {
        argv: (prompt, name) => ["codex", "exec", "--json", "--skip-git-repo-check", `$${name} ${prompt}`],
        read(lines) {
          const seen = { loaded: null, did: [], final: "" };
          for (const event of lines) {
            const item = event?.item ?? {};
            if (event.type === "item.completed" && item.type === "command_execution") seen.did.push(String(item.command ?? ""));
            if (event.type === "item.completed" && item.type === "agent_message") seen.final = String(item.text ?? "");
          }
          return seen;
        }
      }
    };
    parse = (text) => text.split(/\r?\n/).flatMap((line) => {
      try {
        const event = line.trim() ? JSON.parse(line) : null;
        return event && typeof event === "object" && !Array.isArray(event) ? [event] : [];
      } catch {
        return [];
      }
    });
  }
});

// src/hook-events.ts
function desiredHooks(agent) {
  const result = events[agent].map((event) => ({
    event,
    args: "hook " + agent,
    // A short Claude turn can exit before a background slash expansion runs.
    async: event !== "SessionEnd" && event !== "UserPromptExpansion" && !(agent === "codex" && event === "UserPromptSubmit")
  }));
  if (agent !== "cursor") result.push({ event: "SessionStart", args: "sync --hook" });
  if (agent === "claude") for (const event of ["SessionStart", "SessionEnd"]) result.push({ event, args: "prune --hook" });
  return result;
}
var events;
var init_hook_events = __esm({
  "src/hook-events.ts"() {
    "use strict";
    events = {
      claude: [
        "SessionStart",
        "UserPromptSubmit",
        "UserPromptExpansion",
        "PreToolUse",
        "PostToolUse",
        "PostToolUseFailure",
        "Stop",
        "SessionEnd"
      ],
      codex: ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostModelRequest", "Stop", "SessionEnd"],
      cursor: ["sessionStart", "beforeSubmitPrompt", "postToolUse", "postToolUseFailure", "afterAgentResponse", "stop", "sessionEnd"]
    };
  }
});

// src/hook-install.mjs
import { createHash as createHash6, randomUUID as randomUUID3 } from "node:crypto";
import {
  chmodSync as chmodSync2,
  existsSync as existsSync12,
  lstatSync as lstatSync4,
  mkdirSync as mkdirSync8,
  readFileSync as readFileSync12,
  realpathSync as realpathSync8,
  renameSync as renameSync5,
  rmSync as rmSync6,
  statSync as statSync8,
  writeFileSync as writeFileSync7
} from "node:fs";
import { delimiter, dirname as dirname9, join as join13, resolve as resolve7 } from "node:path";
function put2(file, text, mode = 384) {
  mkdirSync8(dirname9(file), { recursive: true, mode: 448 });
  const target2 = existsSync12(file) ? realpathSync8(file) : file;
  const tmp = target2 + "." + randomUUID3();
  try {
    writeFileSync7(tmp, text, { mode, flag: "wx" });
    chmodSync2(tmp, mode);
    renameSync5(tmp, target2);
  } finally {
    rmSync6(tmp, { force: true });
  }
}
function executable() {
  const self = realpathSync8(cliPath);
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    try {
      const bin = join13(dir, "sk");
      if (realpathSync8(bin) === self) return [process.execPath, bin];
    } catch {
    }
  }
  return [process.execPath, self];
}
function owned2(command3, args2) {
  if (typeof command3 !== "string" || !command3.endsWith(" " + args2)) return;
  const prefix = prefixPattern.exec(command3)[0];
  const exe = command3.slice(prefix.length, -args2.length - 1);
  const words = exe.match(new RegExp(word.source, "g")) ?? [];
  if (words.join(" ") !== exe || words.length < 1 || words.length > 2) return;
  const base2 = (s) => s.replace(/['"]/g, "").split(/[/\\]/).pop();
  if (words.length === 2 && !/^node(?:\.exe)?$/.test(base2(words[0]))) return;
  if (/^sk(?:\.m?js|\.cmd)?$/.test(base2(words.at(-1)))) return { prefix };
}
function configJSON(text, file) {
  let config;
  try {
    config = text === null ? {} : JSON.parse(text);
  } catch {
    throw Error(file + " is not plain JSON (comment or syntax error). No hooks file was changed");
  }
  if (!object(config) || config.hooks !== void 0 && !object(config.hooks)) throw Error(file + " needs a hooks object");
  return config;
}
function rewrite2(agent, before, argv, file, remove2 = false, original = null) {
  if (agent === "opencode")
    return generated + "const argv = " + JSON.stringify(argv) + ";\n" + readFileSync12(scriptAsset("opencode-hook.txt"), "utf8");
  const config = configJSON(before, file);
  const baseline = configJSON(original, file);
  const was = structuredClone(config);
  if (!remove2 && agent === "cursor") config.version ??= 1;
  config.hooks ??= {};
  for (const { event, args: args2, async } of desiredHooks(agent)) {
    const groups = config.hooks[event] ?? [];
    if (!Array.isArray(groups)) throw Error(file + " needs a hook list for " + event);
    const command3 = argv.map(quote2).join(" ") + " " + args2;
    let prefix = "";
    let added = false;
    const updated = [];
    const hook2 = () => {
      if (agent === "codex" && process.platform !== "win32") {
        for (const k of envKeys.filter((k2) => process.env[k2])) {
          prefix = prefix.replace(new RegExp("(?:^| )" + k + "=" + word.source + "\\s+"), " ").trimStart();
          prefix += k + "=" + quote2(resolve7(process.env[k])) + " ";
        }
      }
      return {
        type: "command",
        command: prefix + command3,
        timeout: event === "SessionEnd" && agent === "codex" ? 3 : 10,
        ...async && { async: true }
      };
    };
    const cursorEntry = () => ({
      command: process.platform === "win32" ? command3 : "{ " + command3 + " <&3 3<&- >/dev/null 2>&1 & } 3<&0",
      timeout: 5,
      failClosed: false
    });
    for (const group of groups) {
      if (agent === "cursor") {
        const inner = /^\{ (.*) <&3 3<&- >\/dev\/null 2>&1 & \} 3<&0$/.exec(group?.command)?.[1] ?? group?.command;
        if (!owned2(inner, args2)) updated.push(group);
        else if (!remove2 && !added) {
          updated.push({ ...group, ...cursorEntry() });
          added = true;
        }
        continue;
      }
      const legacy = event === "PostToolUse" && group?.matcher === "Skill" && args2 === "hook claude";
      if (!Array.isArray(group?.hooks) || group.matcher && !legacy) {
        updated.push(group);
        continue;
      }
      const hooks = [];
      for (const entry3 of group.hooks) {
        const match = owned2(entry3?.command, args2);
        if (!match) {
          hooks.push(entry3);
          continue;
        }
        prefix ||= match.prefix;
        if (!remove2 && !added && !legacy) {
          const fresh = { ...entry3, ...hook2() };
          if (!async) delete fresh.async;
          hooks.push(fresh);
          added = true;
        }
      }
      if (hooks.length || !group.hooks.length) updated.push({ ...group, hooks });
    }
    if (!remove2 && !added) updated.push(agent === "cursor" ? cursorEntry() : { hooks: [hook2()] });
    if (updated.length || baseline.hooks?.[event] || was.hooks?.[event]?.length === 0) config.hooks[event] = updated;
    else delete config.hooks[event];
  }
  if (remove2) {
    if (!Object.keys(config.hooks).length && !baseline.hooks) delete config.hooks;
    if (agent === "cursor" && config.version === 1 && baseline.version === void 0) delete config.version;
    if (same2(config, baseline)) return original;
  }
  return same2(was, config) ? before : JSON.stringify(config, null, 2) + "\n";
}
function hookReceipt(agent) {
  const file = join13(agentHomes()[agent], { claude: "settings.json", codex: "hooks.json", cursor: "hooks.json", opencode: "plugins/sk-telemetry.js" }[agent]);
  return join13(stateDir(), "hook-installs", hash2(file) + ".json");
}
function installHooks(remove2 = false, only) {
  const homes = agentHomes();
  const argv = executable();
  const files4 = { claude: "settings.json", codex: "hooks.json", cursor: "hooks.json", opencode: "plugins/sk-telemetry.js" };
  const plans = [];
  const root = join13(stateDir(), "hook-installs");
  const lock = join13(root, "setup.lock");
  let acquired = false;
  try {
    mkdirSync8(root, { recursive: true, mode: 448 });
    try {
      writeFileSync7(lock, String(process.pid), { flag: "wx", mode: 384 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let running = true;
      const owner2 = Number(read3(lock));
      if (Number.isInteger(owner2) && owner2 > 0) {
        try {
          process.kill(owner2, 0);
        } catch (failure) {
          running = failure.code !== "ESRCH";
        }
      }
      if (running) throw Error("another hook setup is running");
      rmSync6(lock);
      writeFileSync7(lock, String(process.pid), { flag: "wx", mode: 384 });
    }
    acquired = true;
    for (const [agent, name] of Object.entries(files4)) {
      if (only && !only.includes(agent)) continue;
      const file = join13(homes[agent], name);
      const receipt3 = join13(stateDir(), "hook-installs", hash2(file) + ".json");
      const saved = JSON.parse(read3(receipt3));
      if (!existsSync12(homes[agent]) && !saved) {
        if (!remove2) console.log("Skipped " + agent + " (no profile at " + homes[agent] + ")");
        continue;
      }
      if (lstatSync4(file, { throwIfNoEntry: false })?.isSymbolicLink() && !existsSync12(file)) throw Error(file + " is a broken symlink");
      const before = read3(file);
      if (remove2 && !saved) continue;
      const priorBackup = file + ".bak-sk";
      let original = saved?.backup ? read3(saved.backup) : null;
      if (saved && fingerprint(original) !== saved.original) throw Error(file + " backup is missing or changed");
      if (agent === "opencode" && before !== null && (!before.startsWith(generated) || saved && ![saved.installed, saved.previous].includes(hash2(before))))
        throw Error(file + " contains a user-written plugin");
      if (!saved && before !== null && agent !== "opencode") {
        original = before;
        const config = configJSON(before, file);
        const legacy = agent !== "cursor" && desiredHooks(agent).some(
          ({ event, args: args2 }) => Array.isArray(config.hooks?.[event]) && config.hooks[event].some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => owned2(h?.command, args2)))
        );
        if (legacy) {
          const old = read3(priorBackup);
          const clean = rewrite2(agent, before, argv, file, true, old);
          original = clean === before ? before : clean;
        }
      }
      let after;
      if (!remove2) after = rewrite2(agent, before, argv, file);
      else if (before === null || fingerprint(before) === saved.installed && saved.exact !== false || agent === "opencode")
        after = before === null ? null : original;
      else after = rewrite2(agent, before, argv, file, true, original);
      const exact = !saved || agent === "opencode" || fingerprint(before) === saved.installed && saved.exact !== false || rewrite2(agent, before, argv, file, true, original) === original;
      plans.push({ file, receipt: receipt3, saved, before, after, original, exact });
    }
    for (const { file, receipt: receipt3, saved, before, after, original, exact } of plans) {
      if (before !== after || !remove2 && !saved) {
        if (read3(file) !== before) throw Error(file + " changed during hook setup");
        if (!remove2) {
          let backup = saved?.backup ?? null;
          if (!saved && original !== null) {
            backup = file + ".bak-sk";
            if (!existsSync12(backup)) writeFileSync7(backup, original, { mode: 384, flag: "wx" });
            else if (read3(backup) !== original) {
              backup += "-" + randomUUID3();
              writeFileSync7(backup, original, { mode: 384, flag: "wx" });
            }
          }
          put2(
            receipt3,
            JSON.stringify({
              backup,
              exact,
              original: fingerprint(original),
              previous: fingerprint(before),
              installed: fingerprint(after)
            })
          );
        }
        if (before === after) continue;
        if (after === null) rmSync6(file);
        else put2(file, after, existsSync12(file) ? statSync8(file).mode & 511 : 384);
      }
      if (remove2) {
        if (saved.backup) rmSync6(saved.backup);
        rmSync6(receipt3);
      }
      console.log((remove2 ? "Restored " : before === after ? "sk's hooks are already in " : "Added sk's hooks to ") + file);
    }
    if (!remove2 && existsSync12(homes.codex)) console.log("Open /hooks in Codex and trust the new entries.");
    return 0;
  } catch (error) {
    process.stderr.write("sk: " + error.message + "\n");
    return 2;
  } finally {
    if (acquired) rmSync6(lock, { force: true });
  }
}
var hash2, read3, fingerprint, quote2, object, same2, generated, envKeys, word, prefixPattern;
var init_hook_install = __esm({
  "src/hook-install.mjs"() {
    "use strict";
    init_hook_events();
    init_distribution();
    init_paths();
    hash2 = (s) => createHash6("sha256").update(s).digest("hex");
    read3 = (f) => existsSync12(f) ? readFileSync12(f, "utf8") : null;
    fingerprint = (s) => s === null ? null : hash2(s);
    quote2 = (s) => /^[\w./:-]+$/.test(s) ? s : process.platform === "win32" ? '"' + s.replaceAll('"', '""') + '"' : "'" + s.replaceAll("'", "'\\''") + "'";
    object = (value) => value && typeof value === "object" && !Array.isArray(value);
    same2 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    generated = "// Generated by sk init --hooks\n";
    envKeys = ["SK_STATE", "SK_MANIFEST", "SKILLS_HOME", "SK_DATA", "CODEX_HOME"];
    word = /(?:[^\s"';&|`$]+|'[^']*'|"(?:[^"\\$\x60]|\\.)*"|\\.)+/;
    prefixPattern = new RegExp("^(?:[A-Za-z_][A-Za-z_0-9]*=" + word.source + "\\s+)*");
  }
});

// src/classify.mjs
import { createHash as createHash7 } from "node:crypto";
import { closeSync, openSync, readSync, realpathSync as realpathSync9, statSync as statSync9 } from "node:fs";
import { basename as basename3, join as join14, resolve as resolve8 } from "node:path";
function canonical2(path) {
  try {
    return realpathSync9(path);
  } catch {
    return path;
  }
}
function fingerprint2(path) {
  const fd = openSync(path, "r");
  const hash4 = createHash7("sha256");
  const buffer = Buffer.allocUnsafe(65536);
  let shebang = false, first = true;
  try {
    for (let n; (n = readSync(fd, buffer, 0, buffer.length, null)) > 0; ) {
      if (first) shebang = n >= 2 && buffer[0] === 35 && buffer[1] === 33;
      first = false;
      hash4.update(buffer.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
  return { digest: hash4.digest("hex"), shebang };
}
function inventory(dir, aliases = []) {
  const files4 = [];
  for (const name of shippedPaths(dir)) {
    if (name === "SKILL.md" || name === ".sk-link") continue;
    const file = join14(dir, name);
    const st = statSync9(file, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    const { digest: digest3, shebang } = fingerprint2(file);
    files4.push({
      path: name,
      digest: digest3,
      size: st.size,
      runnable: name.startsWith("scripts/") || !!(st.mode & 73) || shebang,
      keys: [...new Set([dir, ...aliases].map((root) => key(canonical2(join14(root, name)))))]
    });
  }
  return files4;
}
function commandShape(cmd) {
  const segments = [];
  let words = [], word2 = "", quote3 = "", length = 0, redirect = false;
  let program = /\n|<</.test(cmd);
  const endWord = () => {
    if (word2 && !redirect) words.push(word2);
    if (word2) redirect = false;
    word2 = "";
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (c === "\\" && quote3 !== "'" && i + 1 < cmd.length) {
      word2 += cmd[++i];
      continue;
    }
    if (quote3) {
      if (c === quote3) {
        program ||= length > 200;
        quote3 = "";
      } else {
        word2 += c;
        length++;
      }
    } else if (c === '"' || c === "'") {
      quote3 = c;
      length = 0;
    } else if (c === ">") {
      endWord();
      redirect = true;
    } else if (/[;&|()\n]/.test(c)) endSegment();
    else if (/[\s<>]/.test(c)) endWord();
    else word2 += c;
  }
  endSegment();
  return { segments, program };
}
function inputs(tool, args2, cwd) {
  const kind = String(tool).toLowerCase();
  const file = args2?.file_path ?? args2?.filePath ?? args2?.path;
  const cmd = args2?.command ?? args2?.cmd;
  if (["patch", "apply_patch", "functions.apply_patch"].includes(kind)) {
    const patch = typeof args2 === "string" ? args2 : args2?.patchText ?? args2?.patch ?? args2?.command ?? args2?.input;
    if (typeof patch === "string")
      return {
        write: true,
        paths: [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm)].map((m) => resolve8(cwd, m[1].trim()))
      };
  }
  if (shells.has(kind) && typeof cmd === "string") {
    const { segments, program } = commandShape(cmd);
    let base2 = resolve8(cwd, args2.workdir ?? args2.working_directory ?? args2.workingDirectory ?? args2.cwd ?? ".");
    const paths2 = [], readPaths = [], runPaths = [];
    const parts = [...segments];
    for (let i = 0; i < parts.length; i++) {
      const [command3, ...args3] = parts[i];
      const tool2 = basename3(command3);
      if (tool2 === "cd") {
        if (args3.length === 1) base2 = resolve8(base2, args3[0]);
        continue;
      }
      const nested = args3.indexOf("-c");
      if (nested >= 0 && args3[nested + 1] && i < 64) parts.push(...commandShape(args3[nested + 1]).segments);
      const operands = args3.map((p) => p.replace(/^--[\w-]+=/, ""));
      const candidates = [command3, ...operands].map((p) => resolve8(base2, p));
      if (command3.includes("/") || command3.includes("\\")) {
        paths2.push(candidates[0]);
        runPaths.push(candidates[0]);
      }
      const printRange = args3[0] === "-n" && /^(?:\d+|\$)(?:,(?:\d+|\$))?p$/.test(args3[1]) && args3.length >= 3;
      if (fileReaders.has(tool2) || printRange) {
        paths2.push(...candidates);
        readPaths.push(...candidates);
        for (let j = 0; j < args3.length; j++)
          if (args3[j - 1] === "-f" || /^--file=/.test(args3[j])) runPaths.push(resolve8(base2, operands[j]));
        if (/\|\s*[^|&;\s]+\s*$/.test(cmd) && i === segments.length - 2) runPaths.push(...candidates);
      } else if (!fileOperations.has(tool2)) {
        paths2.push(...candidates);
        runPaths.push(...candidates);
      }
    }
    return { shell: true, paths: paths2, readPaths, runPaths, length: program ? cmd.length : null };
  }
  if (typeof file !== "string" || !(reads.has(kind) || writes.has(kind))) return { paths: [] };
  const paths = [resolve8(cwd, file)];
  return { paths, readPaths: reads.has(kind) ? paths : [], write: writes.has(kind) };
}
function classify(call, files4, start, wasWritten) {
  const evidence = [];
  if (call.write) return evidence;
  for (const path of new Set(call.paths)) {
    const id2 = key(canonical2(path));
    const shipped = files4.find((f) => f.keys.includes(id2));
    if (shipped) {
      evidence.push({ class: "skill-file", path: shipped.path, runnable: shipped.runnable, shell: call.runPaths?.includes(path) ?? false });
      continue;
    }
    if (!call.runPaths?.includes(path)) continue;
    let st;
    try {
      st = statSync9(path);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const made = wasWritten(id2) || start && st.birthtimeMs > start;
    if (!made && !(start && st.ctimeMs > start)) continue;
    const candidates = files4.filter((f) => f.size === st.size);
    const digest3 = candidates.length && fingerprint2(path).digest;
    const copy = candidates.find((f) => f.digest === digest3);
    if (copy) evidence.push({ class: "copy", path: copy.path, runnable: copy.runnable });
    else if (made) evidence.push({ class: "session-file" });
  }
  if (call.length) evidence.push({ class: "inline", length: call.length });
  return evidence;
}
function verdict(files4, evidence) {
  if (!files4.some((f) => f.runnable)) return "ships-none";
  if (evidence.some((e) => e.runnable && (e.shell || e.class === "copy"))) return "used-shipped";
  if (evidence.some((e) => ["session-file", "inline"].includes(e.class))) return "wrote-its-own";
  return "none-run";
}
var key, fileReaders, fileOperations, shells, reads, writes;
var init_classify = __esm({
  "src/classify.mjs"() {
    "use strict";
    init_stamp();
    key = (word2) => createHash7("sha256").update(word2).digest("hex");
    fileReaders = /* @__PURE__ */ new Set(["cat", "head", "tail", "more", "less", "bat", "rg", "grep"]);
    fileOperations = /* @__PURE__ */ new Set([
      "git",
      "wc",
      "diff",
      "cmp",
      "open",
      "prettier",
      "eslint",
      "sort",
      "uniq",
      "find",
      "du",
      "file",
      "md5sum",
      "shasum",
      "cp",
      "mv",
      "chmod",
      "touch",
      "rm",
      "ls",
      "stat",
      "echo",
      "printf",
      "test",
      "["
    ]);
    shells = /* @__PURE__ */ new Set(["bash", "shell", "exec_command", "shell_command", "functions.exec_command", "terminal", "run_terminal_cmd"]);
    reads = /* @__PURE__ */ new Set(["read", "read_file", "readfile"]);
    writes = /* @__PURE__ */ new Set(["write", "write_file", "writefile", "edit", "edit_file", "strreplace"]);
  }
});

// src/transcript.mjs
import { closeSync as closeSync2, fstatSync, openSync as openSync2, readSync as readSync2, statSync as statSync10 } from "node:fs";
import { createHash as createHash8 } from "node:crypto";
function* rows(file, state2) {
  let fd;
  try {
    if (!statSync10(file, { throwIfNoEntry: false })?.isFile()) return;
    fd = openSync2(file, "r");
  } catch {
    return;
  }
  try {
    const { dev, ino, size } = fstatSync(fd);
    const identity2 = dev + ":" + ino;
    if (state2.file !== identity2 || state2.offset > size) {
      state2.file = identity2;
      state2.offset = 0;
      state2.verified = false;
    }
    const chunk = Buffer.allocUnsafe(65536);
    let offset = state2.offset, parts = [], length = 0;
    while (offset < size) {
      const n = readSync2(fd, chunk, 0, Math.min(size - offset, chunk.length), offset);
      if (!n) break;
      let start = 0;
      while (start < n) {
        const end = chunk.subarray(0, n).indexOf(10, start);
        const bytes = chunk.subarray(start, end < 0 ? n : end);
        length += bytes.length;
        if (length <= 16 * 1024 * 1024) parts.push(Buffer.from(bytes));
        if (end < 0) break;
        state2.offset = offset + end + 1;
        let row;
        if (length <= 16 * 1024 * 1024) {
          try {
            row = JSON.parse(Buffer.concat(parts, length));
          } catch {
          }
        }
        parts = [];
        length = 0;
        start = end + 1;
        if (row) yield row;
      }
      offset += n;
    }
  } finally {
    closeSync2(fd);
  }
}
function commandResult(row) {
  const p = row.payload;
  if (row.type === "event_msg" && p?.type === "item_completed" && p.item?.type === "CommandExecution") {
    const item = p.item;
    const exitCode = Number.isInteger(item.exit_code) ? item.exit_code : null;
    const durationMs = count(item.duration?.secs) === null ? null : item.duration.secs * 1e3 + (count(item.duration.nanos) ?? 0) / 1e6;
    const outcome = ["failed", "declined"].includes(item.status) || exitCode !== null && exitCode !== 0 ? "failure" : item.status === "completed" ? "success" : "unknown";
    return { call: item.id, exitCode, durationMs, outcome };
  }
  if (row.type === "response_item" && p?.type === "function_call_output" && typeof p.output === "string") {
    const m = /^(?:Chunk ID: [\w-]+\n)?Wall time: ([\d.]+) seconds\nProcess exited with code (-?\d+)\n/.exec(p.output);
    if (m)
      return {
        call: p.call_id,
        durationMs: Number(m[1]) * 1e3,
        exitCode: Number(m[2]),
        outcome: Number(m[2]) === 0 ? "success" : "failure"
      };
  }
}
function claudeUsage(row, state2) {
  const m = row.message;
  if (row.type !== "assistant" || typeof m?.id !== "string" || count(m.usage?.input_tokens) === null || count(m.usage?.output_tokens) === null)
    return;
  const id2 = createHash8("sha256").update(m.id).digest("hex");
  const reading = {
    input: m.usage.input_tokens,
    output: m.usage.output_tokens,
    cached: count(m.usage.cache_read_input_tokens),
    cacheWrite: count(m.usage.cache_creation_input_tokens)
  };
  const seen = state2.messages ??= {};
  const old = seen[id2] ?? {};
  const totals = state2.totals ??= {};
  if (Object.keys(reading).every((k) => reading[k] === old[k])) return;
  for (const [k, v] of Object.entries(reading)) if (v !== null) totals[k] = (totals[k] ?? 0) + v - (old[k] ?? 0);
  seen[id2] = reading;
  return { basis: "total", ...totals, cost: null };
}
function reconcile(agent, event, session, state2, emit, modelName2, key2) {
  if (!session || typeof event.transcript_path !== "string" || !["claude", "codex"].includes(agent)) return;
  if (agent === "codex" && !Object.keys(state2.pending ?? {}).length) return;
  const progress = state2.transcript ??= {};
  for (const row of rows(event.transcript_path, progress)) {
    if (agent === "claude") {
      if (row.sessionId !== session) continue;
      state2.model = modelName2(row.message?.model) ?? state2.model;
      const reading = claudeUsage(row, progress);
      if (reading) emit("reading", { ...reading, model: state2.model ?? null });
      continue;
    }
    if (row.type === "session_meta") progress.verified = row.payload?.id === session;
    if (!progress.verified) continue;
    const result = commandResult(row);
    if (!result || typeof result.call !== "string") continue;
    const id2 = key2(result.call);
    const pending = state2.pending[id2];
    if (pending) {
      for (const observation of pending.observations) {
        const active = [...state2.loads ?? [], ...(state2.finishing ?? []).flatMap((t) => t.loads)];
        const load = active.find(
          (l) => l.skill === observation.skill && l.path === observation.path && (!l.turn || l.turn === pending.prompt)
        );
        if (load) load.evidence.push(...observation.evidence);
      }
      emit("tool", { ...pending, ...result });
      delete state2.pending[id2];
      (state2.completed ??= []).push(id2);
    }
  }
}
var count;
var init_transcript = __esm({
  "src/transcript.mjs"() {
    "use strict";
    count = (n) => Number.isFinite(n) && n >= 0 ? n : null;
  }
});

// src/ship.ts
var ship_exports = {};
__export(ship_exports, {
  dispatch: () => dispatch,
  place: () => place,
  remoteUsage: () => remoteUsage,
  sink: () => sink,
  spanFor: () => spanFor,
  telemetry: () => telemetry
});
import { spawn, spawnSync as spawnSync6 } from "node:child_process";
import { createHash as createHash9, randomBytes } from "node:crypto";
import { appendFileSync as appendFileSync2, existsSync as existsSync13, mkdirSync as mkdirSync9, readFileSync as readFileSync13 } from "node:fs";
import { join as join15 } from "node:path";
function sink() {
  if (cached === void 0)
    cached = existsSync13(manifestPath()) ? JSON.parse(readFileSync13(manifestPath(), "utf8")).telemetry?.otlp ?? null : null;
  return cached?.endpoint ? cached : null;
}
function target(config) {
  const url = new URL(config.endpoint);
  const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || loopback))
    throw Error("OTLP requires HTTPS or loopback HTTP");
  return url;
}
function auth(reference) {
  if (!reference) return;
  let p;
  if (/^env:[A-Z_][A-Z0-9_]*$/.test(reference)) {
    const v = process.env[reference.slice(4)];
    if (v) return v;
  } else if (/^keychain:[\w.-]+$/.test(reference))
    p = spawnSync6("security", ["find-generic-password", "-s", reference.slice(9), "-w"], {
      encoding: "utf8",
      timeout: 5e3,
      stdio: ["ignore", "pipe", "ignore"]
    });
  else if (/^op:\/\/[^\r\n]+$/.test(reference))
    p = spawnSync6("op", ["read", reference], { encoding: "utf8", timeout: 8e3, stdio: ["ignore", "pipe", "ignore"] });
  else throw Error("Use env:NAME, keychain:SERVICE or an op:// credential reference");
  if (p?.status === 0 && p.stdout.trim()) return p.stdout.trim();
  throw Error("OTLP credential is unavailable");
}
function tokensOf(row) {
  const cacheRead = count2(row.cached), cacheWrite = count2(row.cacheWrite);
  const input = count2(row.input) + (CACHE_IN_INPUT[row.agent] ? 0 : cacheRead + cacheWrite);
  return { prompt: input, completion: count2(row.output), cacheRead, cacheWrite };
}
function stepTokens(row, traceId, memory) {
  const now2 = tokensOf(row);
  let step2 = now2;
  if (row.basis === "total") {
    const last = (memory.totals ??= {})[traceId];
    memory.totals[traceId] = now2;
    if (last && now2.prompt >= last.prompt && now2.completion >= last.completion)
      step2 = {
        prompt: now2.prompt - last.prompt,
        completion: now2.completion - last.completion,
        cacheRead: Math.max(0, now2.cacheRead - last.cacheRead),
        cacheWrite: Math.max(0, now2.cacheWrite - last.cacheWrite)
      };
  }
  return step2.prompt || step2.completion ? step2 : void 0;
}
function place(row, memory) {
  const event = row.event ?? (row.skill ? "skill" : "");
  if (!EVENTS.has(event) || !Number.isFinite(Date.parse(row.ts)) || !AGENTS.has(row.agent)) return [];
  const spanId = randomBytes(8).toString("hex");
  const sessionTrace = hash3("sk-session-trace", row.agent, row.session ?? spanId).slice(0, 32);
  const placed = [];
  const close = () => {
    const open2 = memory.turn;
    if (!open2) return;
    const { traceId, id: id2, start, skills: skills2 = [], tools = {}, failures = 0, verdicts = [], ...fields } = open2;
    const summary2 = [
      skills2.length ? "skills: " + [...new Set(skills2)].join(", ") : "",
      Object.keys(tools).length ? "tools: " + Object.entries(tools).map(([n, c]) => `${n}\xD7${c}`).join(", ") : "",
      failures ? `${failures} failed` : "",
      ...verdicts.map((v) => "verdict " + v)
    ].filter(Boolean);
    placed.push({
      row: { ...fields, ts: row.ts, event: "turn", summary: summary2.join(" \xB7 ") || "no tool calls" },
      traceId,
      spanId: id2,
      parentId: null,
      start
    });
    delete memory.turn;
    delete memory.skill;
  };
  if (event === "session-start" || event === "session-end") close();
  if (event === "prompt") {
    close();
    memory.turn = {
      traceId: hash3("turn", sessionTrace, spanId).slice(0, 32),
      id: randomBytes(8).toString("hex"),
      start: row.ts,
      agent: row.agent,
      session: pseudonym(row.session),
      prompt: pseudonym(row.prompt),
      model: row.model ?? null,
      dir: row.dir ?? null,
      project: row.project ?? null,
      skills: [],
      tools: {},
      failures: 0,
      verdicts: []
    };
  }
  const open = SESSION_EVENTS.has(event) ? void 0 : memory.turn;
  const skill2 = event === "tool" && memory.skill?.traceId === open?.traceId ? memory.skill : void 0;
  if (event === "skill" && open) memory.skill = { traceId: open.traceId, id: spanId };
  if (open) {
    const name = (v) => typeof v === "string" ? v : "unknown";
    if (event === "skill") (open.skills ??= []).push(name(row.skill));
    if (event === "tool") {
      const tools = open.tools ??= {};
      tools[name(row.tool)] = (tools[name(row.tool)] ?? 0) + 1;
      if (row.outcome === "failure") open.failures = (open.failures ?? 0) + 1;
    }
    if (event === "verdict") (open.verdicts ??= []).push(`${name(row.skill)}: ${name(row.verdict)}`);
  }
  placed.push({
    row: { ...row, event, session: pseudonym(row.session), prompt: pseudonym(row.prompt), call: pseudonym(row.call) },
    traceId: open?.traceId ?? sessionTrace,
    spanId,
    parentId: skill2?.id ?? open?.id ?? null,
    ...event === "reading" && { tokens: stepTokens(row, sessionTrace, memory) }
  });
  if (event === "turn-end") close();
  return placed;
}
function llmModel(agent, label) {
  if (typeof label !== "string" || label === "default") return;
  const [prefix, rest2] = label.includes("/") ? label.split("/", 2) : [void 0, label];
  const provider = prefix ?? PROVIDERS[agent];
  const name = rest2?.replace(/\[\d+[km]\]$/i, "");
  return provider && name ? { name, provider } : void 0;
}
function spanFor({ row, traceId, spanId, parentId, tokens, start }, seq = 0) {
  const event = row.event ?? "";
  const attributes = {
    "sk.agent": row.agent,
    "sk.event": event,
    "sk.seq": seq,
    "openinference.span.kind": KINDS[event] ?? "CHAIN"
  };
  if (event !== "turn") attributes["sk.row"] = JSON.stringify(row);
  const model = event === "reading" ? llmModel(row.agent, row.model) : void 0;
  if (model) {
    attributes["llm.model_name"] = model.name;
    attributes["llm.provider"] = model.provider;
  }
  if (tokens) {
    attributes["llm.token_count.prompt"] = tokens.prompt;
    attributes["llm.token_count.completion"] = tokens.completion;
    attributes["llm.token_count.total"] = tokens.prompt + tokens.completion;
    attributes["llm.token_count.prompt_details.cache_read"] = tokens.cacheRead;
    attributes["llm.token_count.prompt_details.cache_write"] = tokens.cacheWrite;
  }
  if (typeof row.session === "string") attributes["session.id"] = row.session;
  for (const k of NAMES) if (safeName(row[k])) attributes["sk." + k] = row[k];
  for (const k of ["dir", "project"]) {
    const v = row[k];
    if (typeof v === "string" && v.length <= 1e3) attributes["sk." + k] = v;
  }
  const where = [row.project, row.dir].filter((v) => typeof v === "string").join(" \xB7 ");
  attributes["metadata"] = JSON.stringify({ project: row.project ?? null, dir: row.dir ?? null, agent: row.agent });
  if ((event === "turn" || event === "session-start") && where) {
    attributes["input.value"] = where;
    attributes["input.mime_type"] = "text/plain";
  }
  if (event === "turn" && typeof row.summary === "string") {
    attributes["output.value"] = row.summary;
    attributes["output.mime_type"] = "text/plain";
  }
  for (const k of COUNTERS) {
    const n = row[k];
    if (typeof n === "number" && Number.isFinite(n)) attributes["sk." + k] = n;
  }
  const at = Date.parse(row.ts);
  const duration = typeof row.durationMs === "number" && Number.isFinite(row.durationMs) ? Math.max(0, row.durationMs) : 0;
  return {
    name: event === "verdict" ? `verdict: ${attributes["sk.skill"] ?? "unknown"}` : event === "turn" && attributes["sk.project"] ? `turn: ${attributes["sk.project"]}` : String(attributes["sk.skill"] ?? attributes["sk.tool"] ?? event),
    kind: 0,
    spanContext: () => ({ traceId, spanId, traceFlags: 1 }),
    ...parentId && { parentSpanContext: { traceId, spanId: parentId, traceFlags: 1 } },
    resource,
    instrumentationScope: { name: "sk" },
    startTime: clock(start ? Date.parse(start) : Math.max(0, at - duration)),
    endTime: clock(at),
    status: { code: row.outcome === "failure" ? 2 : 0 },
    attributes,
    links: [],
    events: []
  };
}
function dispatch(placed) {
  for (let i = 0; i < placed.length; ) {
    const batch = [];
    let size = 0;
    while (i < placed.length) {
      const next = JSON.stringify(placed[i]).length;
      if (batch.length && size + next > 2e5) break;
      size += next;
      batch.push(placed[i++]);
    }
    const proc = spawn(process.execPath, [cliPath, "telemetry", "send"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, SK_SPANS: JSON.stringify(batch) }
    });
    proc.on("error", () => {
    });
    proc.unref();
  }
}
function report(reason) {
  try {
    mkdirSync9(stateDir(), { recursive: true, mode: 448 });
    appendFileSync2(join15(stateDir(), "hook-errors.log"), `${(/* @__PURE__ */ new Date()).toISOString()} telemetry send ${reason}
`, { mode: 384 });
  } catch {
  }
}
async function send() {
  try {
    return await post();
  } catch (e) {
    report(e.message);
    return 1;
  }
}
async function post() {
  const config = sink();
  if (!config) return 0;
  const placed = JSON.parse(process.env.SK_SPANS ?? "[]");
  if (!placed.length) return 0;
  const { ProtobufTraceSerializer: codec } = await import("@opentelemetry/otlp-transformer");
  const credential = auth(config.credential);
  const spans = placed.map((p, i) => spanFor(p, i));
  const res = await fetch(target(config), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(1e4),
    headers: {
      "Content-Type": "application/x-protobuf",
      ...credential && { Authorization: "Bearer " + credential }
    },
    body: codec.serializeRequest(spans)
  });
  await res.body?.cancel();
  if (res.ok) return 0;
  report("HTTP " + res.status);
  return 1;
}
function login(args2) {
  if (args2.length > 1) throw Error("usage: sk telemetry login [keychain service]");
  const service2 = args2[0] ?? "sk-phoenix";
  if (!/^[\w.-]+$/.test(service2)) throw Error("Keychain service names use letters, digits, dot, dash and underscore");
  const key2 = readFileSync13(0, "utf8").trim();
  if (!/^[\w.~+/=-]+$/.test(key2)) throw Error("Pipe the API key on stdin: one token with no spaces or quotes");
  const p = spawnSync6("security", ["-i"], {
    input: `add-generic-password -U -a sk -s ${service2} -w "${key2}"
`,
    encoding: "utf8"
  });
  if (p.status !== 0 || p.stderr?.trim()) throw Error("security could not store the key: " + (p.stderr?.trim() || p.status));
  console.log(`Stored the key in the login Keychain as ${service2}. Set telemetry.otlp.credential to "keychain:${service2}".`);
  return 0;
}
async function telemetry(args2) {
  if (args2[0] === "send" && args2.length === 1) return send();
  if (args2[0] === "login") return login(args2.slice(1));
  throw Error("usage: sk telemetry login [keychain service]");
}
async function remoteUsage(since) {
  const config = sink();
  if (!config) return null;
  const base2 = target(config).href.replace(/\/v1\/traces\/?$/, "");
  const credential = auth(config.credential);
  const found = [];
  let skipped = 0, cursor = null;
  do {
    const page = new URL(base2 + "/v1/projects/" + PROJECT + "/spans");
    page.searchParams.set("limit", "1000");
    if (since) page.searchParams.set("start_time", since.toISOString());
    if (cursor) page.searchParams.set("cursor", cursor);
    const res = await fetch(page, {
      redirect: "error",
      signal: AbortSignal.timeout(2e4),
      headers: { Accept: "application/json", ...credential && { Authorization: "Bearer " + credential } }
    });
    if (res.status === 404) {
      await res.body?.cancel();
      break;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw Error("Phoenix returned HTTP " + res.status + " for " + page.pathname);
    }
    const body = await res.json();
    for (const span of body.data ?? []) {
      let row;
      try {
        row = JSON.parse(String(span.attributes?.["sk.row"]));
      } catch {
      }
      if (span.attributes?.["sk.event"] === "turn") continue;
      if (row && typeof row.agent === "string" && Number.isFinite(Date.parse(row.ts)))
        found.push({ row, seq: Number(span.attributes?.["sk.seq"]) || 0 });
      else skipped++;
    }
    cursor = body.next_cursor ?? null;
  } while (cursor);
  found.sort((a, b) => Date.parse(a.row.ts) - Date.parse(b.row.ts) || a.seq - b.seq);
  return { rows: found.map((f) => f.row), skipped };
}
var PROJECT, EVENTS, AGENTS, NAMES, COUNTERS, hash3, pseudonym, safeName, clock, resource, cached, CACHE_IN_INPUT, count2, SESSION_EVENTS, KINDS, PROVIDERS;
var init_ship = __esm({
  "src/ship.ts"() {
    "use strict";
    init_distribution();
    init_paths();
    PROJECT = "sk";
    EVENTS = /* @__PURE__ */ new Set([
      "skill",
      "tool",
      "reading",
      "prompt",
      "session-start",
      "session-end",
      "turn-end",
      "install",
      "verdict",
      "gateway"
    ]);
    AGENTS = /* @__PURE__ */ new Set(["claude", "codex", "cursor", "opencode", "sk"]);
    NAMES = ["tool", "skill", "version", "trigger", "via", "outcome", "verdict", "basis", "action", "model", "server", "method"];
    COUNTERS = ["durationMs", "exitCode", "input", "output", "cached", "cacheWrite", "reasoning", "total", "cost", "bytes"];
    hash3 = (...parts) => createHash9("sha256").update(JSON.stringify(parts)).digest("hex");
    pseudonym = (v) => v == null ? null : hash3("id", v).slice(0, 32);
    safeName = (s) => typeof s === "string" && /^[\w.:-]{1,200}$/.test(s);
    clock = (ms) => [Math.floor(ms / 1e3), Math.round(ms % 1e3 * 1e6)];
    resource = { attributes: { "service.name": "sk", "openinference.project.name": PROJECT } };
    CACHE_IN_INPUT = { codex: true };
    count2 = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
    SESSION_EVENTS = /* @__PURE__ */ new Set(["session-start", "session-end", "install", "gateway"]);
    KINDS = { tool: "TOOL", reading: "LLM", turn: "AGENT" };
    PROVIDERS = { claude: "anthropic", codex: "openai" };
  }
});

// src/telemetry.mjs
import {
  appendFileSync as appendFileSync3,
  closeSync as closeSync3,
  existsSync as existsSync14,
  fstatSync as fstatSync2,
  fchmodSync,
  readdirSync as readdirSync6,
  mkdirSync as mkdirSync10,
  openSync as openSync3,
  readFileSync as readFileSync14,
  renameSync as renameSync6,
  rmSync as rmSync7,
  statSync as statSync11,
  writeFileSync as writeFileSync8
} from "node:fs";
import { spawnSync as spawnSync7 } from "node:child_process";
import { basename as basename4, join as join16 } from "node:path";
function writeLocal(rows2) {
  const dir = stateDir();
  mkdirSync10(dir, { recursive: true, mode: 448 });
  const fd = openSync3(join16(dir, "usage.jsonl"), "a", 384);
  try {
    if (fstatSync2(fd).mode & 63) fchmodSync(fd, 384);
    appendFileSync3(fd, rows2.map((r) => JSON.stringify(r) + "\n").join(""));
  } finally {
    closeSync3(fd);
  }
}
function commit(entries) {
  const local = entries.filter((x) => x.local).map((x) => x.local);
  const placed = entries.filter((x) => !x.local);
  if (local.length) writeLocal(local);
  if (!placed.length) return;
  if (!outbox) {
    outbox = [];
    const send2 = () => {
      const batch = outbox;
      outbox = null;
      if (batch?.length) dispatch(batch);
    };
    process.once("exit", send2);
    setImmediate(send2);
  }
  outbox.push(...placed);
}
function append(record2, memory = {}) {
  const entries = sink() ? place(record2, memory) : [{ local: record2 }];
  if (staged) staged.push(...entries);
  else commit(entries);
}
function installRecord(skill2, action) {
  try {
    append({ ts: (/* @__PURE__ */ new Date()).toISOString(), agent: "sk", session: null, model: null, event: "install", action, skill: skill2 });
  } catch {
  }
}
function withSession(agent, session, fn) {
  if (!session) {
    fn({});
    return;
  }
  const root = join16(stateDir(), "sessions");
  mkdirSync10(root, { recursive: true, mode: 448 });
  const file = join16(root, key(agent + "\0" + session));
  const lock = file + ".lock";
  const deadline = Date.now() + 2200;
  for (; ; ) {
    try {
      const fd = openSync3(lock, "wx", 384);
      closeSync3(fd);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() - (statSync11(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > 3e4) {
        rmSync7(lock, { force: true });
        continue;
      }
      if (Date.now() > deadline) throw Error("session busy");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8);
    }
  }
  try {
    const state2 = existsSync14(file) ? JSON.parse(readFileSync14(file, "utf8")) : {};
    fn(state2);
    if (state2.endedAt) {
      for (const prop of Object.keys(state2)) if (!["endedAt", "completed", "model", "transcript", "otlp"].includes(prop)) delete state2[prop];
    }
    const tmp = file + "." + process.pid;
    writeFileSync8(tmp, JSON.stringify(state2), { mode: 384 });
    renameSync6(tmp, file);
  } finally {
    rmSync7(lock, { force: true });
  }
}
function usage(e) {
  const v = e.token_usage ?? e.tokens ?? e;
  const reading = {
    input: number(v.input_tokens ?? v.input),
    output: number(v.output_tokens ?? v.output),
    cached: number(v.cached_input_tokens ?? v.cache_read_tokens ?? v.cache?.read),
    cacheWrite: number(v.cache_write_input_tokens ?? v.cache_write_tokens ?? v.cache?.write),
    reasoning: number(v.reasoning_output_tokens ?? v.reasoning),
    total: number(v.total_tokens),
    cost: number(e.cost)
  };
  return Object.values(reading).some((n) => n !== null) ? reading : null;
}
function writeVerdicts(loads, turn, emit) {
  for (const load of loads)
    emit("verdict", { skill: load.skill, path: load.path, prompt: turn, verdict: verdict(load.files, load.evidence) });
}
function endTurn(state2, emit) {
  if (state2.loads?.length) (state2.finishing ??= []).push({ turn: state2.turn, loads: state2.loads });
  state2.loads = [];
  settle(state2, emit);
}
function settle(state2, emit) {
  state2.finishing = (state2.finishing ?? []).filter(({ turn, loads }) => {
    if (Object.values(state2.pending ?? {}).some((p) => p.prompt === (turn ?? null))) return true;
    writeVerdicts(loads, turn, emit);
    return false;
  });
}
function sweep() {
  const dir = join16(stateDir(), "sessions");
  const marker = join16(dir, ".last-cleanup");
  const now2 = Date.now(), day = 864e5;
  if (now2 - (statSync11(marker, { throwIfNoEntry: false })?.mtimeMs ?? 0) < day) return;
  writeFileSync8(marker, "", { mode: 384 });
  for (const name of readdirSync6(dir).filter((n) => /^[a-f0-9]{64}$/.test(n))) {
    const file = join16(dir, name);
    const st = statSync11(file, { throwIfNoEntry: false });
    if (st && now2 - st.mtimeMs > day && !existsSync14(file + ".lock")) {
      const old = JSON.parse(readFileSync14(file, "utf8"));
      if (old.endedAt) rmSync7(file, { force: true });
    }
  }
}
function projectOf(dir) {
  const git2 = spawnSync7("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] });
  return basename4(git2.status === 0 && git2.stdout.trim() ? git2.stdout.trim() : dir);
}
function record(agent, e, loads) {
  const name = e.hook_event_name;
  const kind = kinds.get(name);
  if (!kind) return;
  const session = id(e.session_id ?? e.conversation_id);
  const prompt = id(e.prompt_id ?? e.turn_id ?? e.generation_id);
  const ts = new Date(number(e.timestamp) ?? Date.now()).toISOString();
  staged = [];
  try {
    recordIn(agent, e, loads, name, kind, session, prompt, ts);
    commit(staged);
  } finally {
    staged = null;
  }
}
function recordIn(agent, e, loads, name, kind, session, prompt, ts) {
  withSession(agent, session, (state2) => {
    if (state2.endedAt && kind !== "start") return;
    if (kind === "start" && state2.endedAt) {
      delete state2.endedAt;
      state2.completed = [];
    }
    state2.model = modelName(e.model) ?? state2.model;
    const cwd = typeof e.cwd === "string" ? e.cwd : typeof e.workspace_roots?.[0] === "string" ? e.workspace_roots[0] : null;
    if (cwd && cwd !== state2.dir) {
      state2.dir = cwd;
      state2.project = projectOf(cwd);
    }
    const flush = () => {
      for (const row of state2.awaitingModel ?? []) append({ ...row, model: state2.model ?? null }, state2.otlp ??= {});
      delete state2.awaitingModel;
    };
    const emit = (event, fields = {}) => {
      const row = { ts, agent, session, prompt: prompt ?? state2.turn ?? null, model: state2.model ?? null, dir: state2.dir ?? null, project: state2.project ?? null, event, ...fields };
      if (!state2.model && session && state2.start && !["end", "stop"].includes(kind)) (state2.awaitingModel ??= []).push(row);
      else {
        flush();
        append(row, state2.otlp ??= {});
      }
    };
    if (agent === "claude") reconcile(agent, e, session, state2, emit, modelName, key);
    if (state2.model) flush();
    if (kind === "start") {
      if (state2.start) return;
      if (session) sweep();
      state2.start = Date.parse(ts);
      emit("session-start", { observedVia: id(e.observedVia) ?? name });
      return;
    }
    if (kind === "model") return;
    if (kind === "prompt" || !state2.turn && prompt) {
      if (state2.turn && prompt !== state2.turn) endTurn(state2, emit);
      state2.turn = prompt;
    }
    if (kind === "prompt") emit("prompt");
    state2.loads ??= [];
    for (const { dir, aliases, ...skill2 } of loads) {
      const old = state2.loads.find((l) => l.skill === skill2.skill && l.path === skill2.path && prompt && l.turn === prompt);
      if (old) {
        if (dir && aliases?.length) old.files = inventory(dir, aliases);
        continue;
      }
      const files4 = dir ? inventory(dir, aliases) : [];
      state2.loads.push({ skill: skill2.skill, path: skill2.path, turn: prompt, files: files4, evidence: [] });
      emit("skill", { ...skill2, ...kind === "tool" && { call: id(e.tool_use_id) }, shipped: files4.map(({ path, runnable }) => ({ path, runnable })) });
    }
    if (kind === "tool" || kind === "begin") {
      const tool = id(e.tool_name);
      if (!tool) return;
      const call = inputs(tool, e.tool_input, e.cwd ?? e.workspace_roots?.[0] ?? process.cwd());
      const code = e.exit_code ?? e.tool_response?.exit_code ?? e.tool_response?.exitCode;
      const failed = name.endsWith("Failure") || name.endsWith(".failed") || e.tool_response?.success === false || Number.isInteger(code) && code !== 0;
      const callId = id(e.tool_use_id);
      const callKey = callId && key(callId);
      state2.pending ??= {};
      state2.writes ??= [];
      if (callKey && state2.completed?.includes(callKey)) return;
      const observations = [];
      const active = [...state2.loads, ...(state2.finishing ?? []).flatMap((t) => t.loads)];
      for (const l of active.filter((l2) => !prompt || !l2.turn || l2.turn === prompt)) {
        const evidence = classify(call, l.files, state2.start, (h) => state2.writes.includes(h));
        if (evidence.length) observations.push({ skill: l.skill, path: l.path, evidence });
        if (kind === "tool") l.evidence.push(...evidence);
      }
      const fields = { tool, call: callId, observations, prompt: prompt ?? state2.turn ?? null };
      if (callKey && agent === "codex" && call.shell && typeof e.transcript_path === "string") {
        if (!state2.completed?.includes(callKey) && (kind === "tool" || !state2.pending[callKey])) state2.pending[callKey] = { ...fields, ts };
        return;
      }
      if (kind === "begin") {
        if (callKey && !state2.completed?.includes(callKey)) state2.pending[callKey] = { ...fields, ts };
        return;
      }
      if (!failed && call.write)
        for (const path of call.paths) {
          const h = key(canonical2(path));
          if (!state2.writes.includes(h)) state2.writes.push(h);
        }
      const began = state2.pending[callKey]?.ts;
      if (callKey) {
        delete state2.pending[callKey];
        (state2.completed ??= []).push(callKey);
      }
      emit("tool", {
        ...fields,
        outcome: failed ? "failure" : "success",
        durationMs: number(e.duration_ms ?? e.duration) ?? (began ? number(Date.parse(ts) - Date.parse(began)) : null),
        exitCode: Number.isInteger(code) ? code : null
      });
      settle(state2, emit);
    }
    if (kind === "reading" || name === "stop") {
      const reading = usage(e);
      if (reading) emit("reading", { basis: ["session.usage.updated", "stop"].includes(name) ? "total" : "delta", ...reading });
    }
    if (kind === "stop" || kind === "end") {
      if (agent === "codex") reconcile(agent, e, session, state2, emit, modelName, key);
      if (kind === "end") {
        for (const [id2, fields] of Object.entries(state2.pending ?? {})) {
          emit("tool", { ...fields, outcome: "unknown", durationMs: null, exitCode: null });
          (state2.completed ??= []).push(id2);
        }
        state2.pending = {};
      }
      endTurn(state2, emit);
      emit(kind === "end" ? "session-end" : "turn-end", { observedVia: id(e.observedVia) ?? name });
      if (kind === "end") {
        state2.endedAt = Date.now();
      }
    }
  });
}
var id, modelName, number, phases, kinds, outbox, staged;
var init_telemetry = __esm({
  "src/telemetry.mjs"() {
    "use strict";
    init_classify();
    init_transcript();
    init_paths();
    init_ship();
    id = (value) => typeof value === "string" && /^[a-z\d][a-z\d_.:-]{0,180}$/i.test(value) ? value : null;
    modelName = (s) => typeof s === "string" && /^[\w.:-]+(?:\/[\w.:-]+)?(?:\[\d+[km]\])?$/i.test(s) ? s : null;
    number = (value) => Number.isFinite(value) && value >= 0 ? value : null;
    phases = {
      start: ["SessionStart", "sessionStart", "session.created"],
      prompt: ["UserPromptSubmit", "beforeSubmitPrompt", "session.inbox.enqueued"],
      skill: ["UserPromptExpansion", "session.skill.activated"],
      begin: ["PreToolUse"],
      tool: ["PostToolUse", "PostToolUseFailure", "postToolUse", "postToolUseFailure", "session.tool.success", "session.tool.failed"],
      reading: ["PostModelRequest", "afterAgentResponse", "session.usage.updated", "session.step.ended"],
      model: ["session.step.started"],
      stop: ["Stop", "stop", "session.execution.interrupted", "session.idle"],
      end: ["SessionEnd", "sessionEnd", "session.deleted"]
    };
    kinds = new Map(Object.entries(phases).flatMap(([kind, events2]) => events2.map((e) => [e, kind])));
    outbox = null;
    staged = null;
  }
});

// src/hook.mjs
import { appendFileSync as appendFileSync4, existsSync as existsSync15, mkdirSync as mkdirSync11, readdirSync as readdirSync7, readFileSync as readFileSync15, realpathSync as realpathSync10 } from "node:fs";
import { basename as basename5, dirname as dirname10, join as join17, relative as relative4, sep as sep2, resolve as resolve9 } from "node:path";
function real3(path) {
  try {
    return realpathSync10(path);
  } catch {
    return void 0;
  }
}
function identify(dir) {
  const at = real3(dir);
  for (const root of libraries().map(real3).filter(Boolean)) {
    if (at && (at + sep2).startsWith(root + sep2)) {
      return { dir: at, skill: basename5(at), path: relative4(root, at).split(sep2).join("/"), source: "library", ...stamp(at) };
    }
    const known = skillsIn(root).find((s) => real3(s.dir) === at);
    if (known) return { dir: at, skill: known.name, path: known.path, source: "library", ...stamp(at) };
  }
  return { dir: at, skill: basename5(at), path: null, source: "user", ...stamp(at) };
}
function inLibrary(name) {
  for (const root of libraries()) {
    const all = skillsIn(root);
    let hits = all.filter((s) => s.name === name);
    if (hits.length === 0) hits = all.filter((s) => s.title === name);
    if (hits.length === 1) return hits[0].dir;
  }
  return void 0;
}
function unresolved(name, trigger, via) {
  return {
    skill: name,
    path: null,
    source: name.includes(":") ? "plugin" : "unknown",
    version: null,
    dirty: null,
    digest: null,
    trigger,
    via
  };
}
function claudeFolder(name, cwd) {
  const config = agentHomes().claude;
  const roots = [config];
  for (let at = typeof cwd === "string" ? cwd : ""; at && dirname10(at) !== at; at = dirname10(at)) roots.push(join17(at, ".claude"));
  for (const dir of roots.map((r) => join17(r, "skills", name))) {
    const mark = join17(dir, ".sk-link");
    if (existsSync15(mark)) return { dir: JSON.parse(readFileSync15(mark, "utf8")).source, linked: true, aliases: [dir] };
    if (existsSync15(join17(dir, "SKILL.md"))) return { dir };
  }
  return void 0;
}
function claude(event) {
  if (event.hook_event_name === "PostToolUse" && event.tool_name === "Skill") {
    if (event.tool_response?.success !== true) return [];
    const name = named(event.tool_input?.skill);
    if (!name) return [];
    const found = claudeFolder(name, event.cwd);
    if (found)
      return [
        {
          ...identify(found.dir),
          aliases: found.aliases,
          trigger: found.linked ? "user" : "agent",
          via: found.linked ? "sk" : "skill-tool"
        }
      ];
    return [unresolved(name, "agent", "skill-tool")];
  }
  if (event.hook_event_name === "UserPromptExpansion") {
    const name = named(event.command_name);
    if (!name) return [];
    if (event.expansion_type === "mcp_prompt") {
      const picked2 = /^mcp__(?:plugin_[^_]+_)?lib__(.+)$/.exec(name)?.[1];
      const dir = picked2 && catalog().find((s) => s.id === picked2)?.dir;
      return dir ? [{ ...identify(dir), trigger: "user", via: "lib" }] : [];
    }
    if (event.command_source === "plugin") return [unresolved(name, "user", "slash")];
    if (event.command_source === "userSettings") {
      const id2 = claudeCommandId(agentHomes().claude, name);
      const skill2 = id2 && catalog().find((s) => s.id === id2);
      if (skill2) return [{ ...identify(skill2.dir), trigger: "user", via: "slash" }];
    }
    const found = claudeFolder(name, event.cwd);
    return found ? [{ ...identify(found.dir), trigger: "user", via: "slash" }] : [];
  }
  return [];
}
function codexHolds(dir, roots) {
  const at = real3(dir);
  return roots.some((root) => {
    let names = [];
    try {
      names = readdirSync7(root);
    } catch {
    }
    return names.some((n) => {
      const entry3 = real3(join17(root, n));
      return entry3 && at && (at === entry3 || (at + sep2).startsWith(entry3 + sep2));
    });
  });
}
function injected(name, dir) {
  const at = real3(dir) ?? dir;
  const file = join17(at, "SKILL.md");
  return [
    "<skill>",
    `<name>${name}</name>`,
    `<path>${file}</path>`,
    `The user called the skill "${name}" with $${name}. It is not installed in Codex: sk hands it over for this request only.`,
    `Follow it as your instructions for this request. Its other files are in ${at}; read relative paths from there.`,
    `Its SKILL.md follows in full. If it is cut short below, read the rest from the file named after "Full hook output saved to", or from ${file}, before you act.`,
    "",
    readFileSync15(file, "utf8").trimEnd(),
    "</skill>"
  ].join("\n");
}
function codex(event, inject) {
  if (event.hook_event_name !== "UserPromptSubmit") return [];
  const homes = agentHomes();
  const prompt = typeof event.prompt === "string" ? event.prompt : "";
  const names = new Set(
    [...prompt.matchAll(/(?:^|[\s"'(\[])\$([a-zA-Z0-9][a-zA-Z0-9_.-]*(?::[a-zA-Z0-9][a-zA-Z0-9_.-]*){0,2})/g)].map((m) => m[1])
  );
  const roots = [join17(homes.codex, "skills"), join17(homes.shared, "skills")];
  const records = [];
  for (const name of names) {
    const own = roots.map((r) => join17(r, name)).find((d) => existsSync15(join17(d, "SKILL.md")));
    const dir = own ?? inLibrary(name);
    const picked2 = !dir && name.startsWith("lib:") && existsSync15(codexEntry(homes.codex, name.slice(4))) ? catalog().find((s) => s.id === name.slice(4))?.dir : void 0;
    if (picked2) {
      records.push({ ...identify(picked2), trigger: "user", via: "lib" });
      continue;
    }
    if (!dir) continue;
    const held = Boolean(own) || codexHolds(dir, roots);
    records.push({ ...identify(dir), trigger: "user", via: held ? "dollar" : "sk-inject" });
    if (!held) inject.push(injected(name, dir));
  }
  return records;
}
function picked(name, via) {
  if (!named(name)) return [];
  const s = catalog().find((s2) => [s2.id, s2.title, folder(s2.id)].includes(name));
  return s ? [{ ...identify(s.dir), trigger: "user", via }] : [];
}
function extraLoads(agent, event) {
  if (agent === "opencode" && event.hook_event_name === "session.tool.success" && event.tool_name === "skill")
    return picked(event.skill_name ?? event.tool_input?.id, "skill-tool").map((s) => ({ ...s, trigger: "agent" }));
  if (agent === "opencode" && event.hook_event_name === "session.skill.activated") return picked(event.skill_name, "activation");
  if (agent === "cursor" && event.hook_event_name === "beforeSubmitPrompt" || agent === "opencode" && event.hook_event_name === "session.inbox.enqueued") {
    const match = /^\s*\/(?:lib:)?([\w.:-]+)(?:\s|$)/.exec(event.prompt ?? "");
    const handedOver = agent === "opencode" && /^The user called the skill "([\w.:-]+)" from the sk library\./.exec(event.prompt ?? "");
    const names = [...Array.isArray(event.skill_names) ? event.skill_names : [], match?.[1], handedOver?.[1]].filter(Boolean);
    const loads = names.flatMap((n) => picked(n, "slash"));
    if (agent === "cursor" && Array.isArray(event.attachments)) {
      for (const a of event.attachments)
        if (typeof a?.file_path === "string" && basename5(a.file_path) === "SKILL.md")
          loads.push(...fromFiles(agent, [resolve9(event.cwd ?? ".", a.file_path)], "user"));
    }
    return loads;
  }
  if (!["PostToolUse", "postToolUse", "session.tool.success"].includes(event.hook_event_name)) return [];
  const paths = inputs(event.tool_name, event.tool_input, event.cwd ?? event.workspace_roots?.[0] ?? process.cwd()).readPaths ?? [];
  return fromFiles(agent, paths, "agent");
}
function fromFiles(agent, paths, trigger) {
  const files4 = paths.filter((p) => basename5(p) === "SKILL.md" && existsSync15(p)).map(real3).filter(Boolean);
  if (!files4.length) return [];
  const homes = agentHomes();
  return catalog().flatMap((s) => {
    const entries = [s.file];
    if (agent === "codex") entries.push(codexEntry(homes.codex, s.id));
    if (agent === "cursor") entries.push(join17(homes.cursor, "skills", "sk-library", folder(s.id), "SKILL.md"));
    return entries.some((p) => files4.includes(real3(p))) ? [{ ...identify(s.dir), trigger, via: "read" }] : [];
  });
}
function hook(agent, line) {
  let name = "unread";
  if (!["claude", "codex", "cursor", "opencode"].includes(agent)) return 0;
  try {
    const event = typeof line === "object" && line !== null ? line : JSON.parse(line ?? readFileSync15(0, "utf8"));
    name = named(event.hook_event_name) ?? "unknown";
    const inject = [];
    const loads = agent === "claude" ? claude(event) : agent === "codex" ? codex(event, inject) : [];
    if (inject.length) process.stdout.write(inject.join("\n\n") + "\n");
    record(agent, event, [...loads, ...extraLoads(agent, event)]);
  } catch (e) {
    try {
      const stateDir2 = stateDir();
      mkdirSync11(stateDir2, { recursive: true, mode: 448 });
      appendFileSync4(
        join17(stateDir2, "hook-errors.log"),
        (/* @__PURE__ */ new Date()).toISOString() + " " + agent + " " + name + " " + (named(e.code) ?? named(e.name) ?? "error") + "\n",
        { mode: 384 }
      );
    } catch {
    }
  }
  return 0;
}
async function openCodeStream(lines) {
  const active = /* @__PURE__ */ new Map();
  for await (const line of lines) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      hook("opencode", line);
      continue;
    }
    if (!e || !named(e.session_id)) continue;
    if (e.hook_event_name === "session.deleted") active.delete(e.session_id);
    else if (["session.created", "session.inbox.enqueued"].includes(e.hook_event_name) || active.has(e.session_id))
      active.set(e.session_id, { session_id: e.session_id, turn_id: e.turn_id, model: e.model });
    hook("opencode", e);
  }
  for (const session of active.values())
    hook("opencode", { ...session, hook_event_name: "session.deleted", observedVia: "plugin-disconnect" });
}
var NAME, named;
var init_hook = __esm({
  "src/hook.mjs"() {
    "use strict";
    init_library();
    init_menu();
    init_paths();
    init_telemetry();
    init_classify();
    init_sources();
    init_stamp();
    NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
    named = (value) => typeof value === "string" && NAME.test(value) ? value : void 0;
  }
});

// src/index.mjs
import { existsSync as existsSync16, readFileSync as readFileSync16, renameSync as renameSync7, writeFileSync as writeFileSync9 } from "node:fs";
import { join as join18 } from "node:path";
function fail(message) {
  process.stderr.write(`sk: ${message}
`);
  process.exit(2);
}
function index(flags2) {
  if (!existsSync16(library)) fail(`no library at ${library}`);
  const check2 = flags2.includes("--check");
  const all = localSkills();
  const byName = /* @__PURE__ */ new Map();
  for (const s of all) byName.set(s.name, [...byName.get(s.name) ?? [], s.path]);
  const clashes = [...byName].filter(([, paths]) => paths.length > 1);
  if (clashes.length > 0) {
    fail(`folder names must be unique across categories: ${clashes.map(([, p]) => p.join(" and ")).join("; ")}`);
  }
  const short = (text, max) => text.length > max ? `${text.slice(0, max - 1)}\u2026` : text;
  const groups = /* @__PURE__ */ new Map();
  for (const s of all) groups.set(s.category, [...groups.get(s.category) ?? [], s]);
  const order = [...groups.keys()].sort((a, b) => a === "" ? 1 : b === "" ? -1 : a.localeCompare(b));
  const md = [
    "# Skill index",
    "",
    "Generated by `sk index` from each SKILL.md's frontmatter; edit the skills, not this file.",
    `${all.length} skills. Load one with \`/sk use <name>\`; the category is only where it lives.`,
    "",
    order.map((c) => `[${c || "uncategorized"}](#${c || "uncategorized"}) (${groups.get(c).length})`).join(" \xB7 ")
  ];
  for (const c of order) {
    md.push("", `## ${c || "uncategorized"}`, "");
    for (const s of groups.get(c)) {
      const desc = short(s.description.replace(/\s+/g, " "), 200) || "(no description)";
      md.push(`- [**${s.name}**](${s.path}/SKILL.md) ${desc}`);
    }
  }
  const json = {
    version: 1,
    count: all.filter((s) => s.description).length,
    skills: all.filter((s) => s.description).map((s) => ({
      name: s.title || s.name,
      description: s.description,
      summary: short(s.description, 140),
      path: `${s.path}/SKILL.md`,
      folder: s.name,
      category: s.category
    }))
  };
  const files4 = [
    [join18(library, "INDEX.md"), `${md.join("\n")}
`],
    [join18(library, "INDEX.json"), `${JSON.stringify(json, null, 1)}
`]
  ];
  let stale = 0;
  for (const [file, text] of files4) {
    const current2 = existsSync16(file) ? readFileSync16(file, "utf8") : "";
    if (current2 === text) continue;
    stale++;
    if (check2) {
      console.log(`${file} is out of date; run: node sk.mjs index`);
      continue;
    }
    writeFileSync9(`${file}.tmp`, text);
    renameSync7(`${file}.tmp`, file);
    console.log(`Wrote ${file}`);
  }
  const cats = order.filter((c) => c).length;
  console.log(`${all.length} skills in ${cats} categories${stale === 0 ? ", index up to date" : ""}`);
  return check2 && stale > 0 ? 1 : 0;
}
var init_index = __esm({
  "src/index.mjs"() {
    "use strict";
    init_library();
  }
});

// src/launch.mjs
import { spawn as spawn2 } from "node:child_process";
import { createHash as createHash10 } from "node:crypto";
import { existsSync as existsSync17, mkdirSync as mkdirSync12, readFileSync as readFileSync17, writeFileSync as writeFileSync10 } from "node:fs";
import { join as join19 } from "node:path";
function refresh2() {
  const manifest = manifestPath();
  const configured = layerFiles(manifest).some(([, file2]) => existsSync17(file2));
  if (!configured && !hasWorkflowMenuReceipt(manifest)) return;
  const key2 = () => {
    const hash4 = createHash10("sha256");
    for (const [, file2] of layerFiles(manifest)) hash4.update(file2).update("\0").update(read4(file2)).update("\0");
    return hash4.update(read4(lockPath(manifest))).digest("hex");
  };
  const file = join19(stateDir(), "launch.json");
  let last = {};
  try {
    last = JSON.parse(read4(file) || "{}");
  } catch {
  }
  if (configured && last.key === key2() && Date.now() - last.at < FRESH) return;
  const { problem } = quietly();
  if (problem) {
    process.stderr.write(`sk: skills not refreshed: ${problem.split("\n")[0]}
`);
    return;
  }
  mkdirSync12(stateDir(), { recursive: true });
  writeFileSync10(file, `${JSON.stringify({ key: key2(), at: Date.now() })}
`);
}
function launch(agent, args2) {
  try {
    refresh2();
  } catch (e) {
    process.stderr.write(`sk: skills not refreshed: ${e.message}
`);
  }
  let program = AGENTS2[agent];
  try {
    program = JSON.parse(read4(manifestPath()) || "{}").launch?.[agent] ?? program;
  } catch {
  }
  return new Promise(() => {
    const child = spawn2(program, args2, { stdio: "inherit", shell: process.platform === "win32" });
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
    child.on("error", (e) => {
      process.stderr.write(`sk: could not start ${program} (${e.code}); is it installed? "launch": {"${agent}": "<program>"} in the manifest names another
`);
      process.exit(127);
    });
    child.on("exit", (code, signal) => {
      if (signal) {
        process.removeAllListeners(signal);
        process.kill(process.pid, signal);
      } else process.exit(code ?? 0);
    });
  });
}
var AGENTS2, FRESH, read4;
var init_launch = __esm({
  "src/launch.mjs"() {
    "use strict";
    init_paths();
    init_manifest_layers();
    init_workflow_menus();
    init_sync();
    AGENTS2 = { claude: "claude", codex: "codex", opencode: "opencode", cursor: "cursor-agent" };
    FRESH = 6e5;
    read4 = (file) => existsSync17(file) ? readFileSync17(file, "utf8") : "";
  }
});

// src/lint.mjs
import { existsSync as existsSync18, readdirSync as readdirSync8, readFileSync as readFileSync18, statSync as statSync12 } from "node:fs";
import { basename as basename6, join as join20, relative as relative5, resolve as resolve10, sep as sep3 } from "node:path";
function frontmatter2(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const fields = {};
  if (!block) return { fields, body: text, missing: true };
  const lines = block[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    let value = m[2].trim();
    if (value === "" || /^[>|][-+]?$/.test(value)) {
      const block2 = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) block2.push(lines[++i].trim());
      value = block2.join(" ").trim();
    }
    fields[m[1]] = value.replace(/^(["'])([\s\S]*)\1$/, "$2");
  }
  return { fields, body: text.slice(block[0].length) };
}
function files3(dir, rel = "") {
  return readdirSync8(join20(dir, rel), { withFileTypes: true }).flatMap((e) => {
    if ([".git", "node_modules"].includes(e.name)) return [];
    const path = rel ? `${rel}/${e.name}` : e.name;
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        isDir = statSync12(join20(dir, path)).isDirectory();
      } catch {
        return [];
      }
    }
    return isDir ? files3(dir, path) : [path];
  });
}
function check(dir) {
  const text = readFileSync18(join20(dir, "SKILL.md"), "utf8");
  const fm = frontmatter2(text);
  const skill2 = { dir, text, fm, body: fm.body, words: prose(fm.body), all: files3(dir) };
  const reference = /^metadata:\s*\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+sk-kind:[ \t]*["']?reference\b/m.test(`${/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ""}
`);
  return RULES.filter(([rule]) => !(reference && PROCEDURE.includes(rule))).flatMap(([rule, level, run3]) => run3(skill2).map((message) => ({ rule, level, message })));
}
function expand(target2) {
  const dir = resolve10(target2);
  if (existsSync18(join20(dir, "SKILL.md"))) return [dir];
  const inside2 = skillsIn(dir).map((s) => s.dir);
  if (inside2.length > 0) return inside2;
  const named3 = libraries().flatMap((root) => skillsIn(root).filter((s) => s.name === target2 || s.path === target2)).map((s) => s.dir);
  return named3.slice(0, 1);
}
function lint(args2) {
  const flags2 = args2.filter((a) => a.startsWith("--"));
  const unknown = flags2.filter((f) => !["--all", "--json", "--strict"].includes(f));
  if (unknown.length > 0) {
    process.stderr.write(`sk: lint does not take ${unknown.join(" ")}; usage: lint [<folder or name>...] [--all] [--json] [--strict]
`);
    return 2;
  }
  const targets = args2.filter((a) => !a.startsWith("--"));
  let dirs;
  if (targets.length > 0) {
    dirs = targets.flatMap((t) => {
      const found = expand(t);
      if (found.length === 0) process.stderr.write(`sk: no skill at or named ${t}
`);
      return found;
    });
    if (dirs.length === 0) return 2;
  } else if (flags2.includes("--all")) {
    dirs = libraries().flatMap((root) => skillsIn(root).map((s) => s.dir));
  } else {
    const file = manifestPath();
    if (!existsSync18(file)) {
      process.stderr.write(`sk: no manifest at ${file}; name a folder, or use --all for the whole library
`);
      return 2;
    }
    const wanted2 = Object.entries(JSON.parse(readFileSync18(file, "utf8")).skills ?? {});
    const known = libraries().flatMap((root) => skillsIn(root));
    dirs = wanted2.flatMap(([name, entry3]) => known.filter((s) => entry3.path ? s.path === entry3.path : s.name === name).slice(0, 1).map((s) => s.dir));
  }
  const results = dirs.map((dir) => ({ skill: basename6(dir), dir, findings: check(dir) }));
  const count3 = (level) => results.reduce((n, r) => n + r.findings.filter((f) => f.level === level).length, 0);
  const failed = (r) => r.findings.some((f) => f.level === "error" || flags2.includes("--strict"));
  if (flags2.includes("--json")) {
    console.log(JSON.stringify({ skills: results.length, passed: results.filter((r) => !failed(r)).length, errors: count3("error"), warnings: count3("warning"), results }, null, 1));
  } else {
    const cwd = process.cwd() + sep3;
    for (const r of results) {
      const where = r.dir.startsWith(cwd) ? relative5(process.cwd(), r.dir) : r.dir;
      for (const f of r.findings) console.log(`${where}: ${f.level} ${f.rule}: ${f.message}`);
    }
    console.log(`${results.length} skill(s): ${results.filter((r) => !failed(r)).length} pass, ${count3("error")} error(s), ${count3("warning")} warning(s)`);
  }
  return results.some(failed) ? 1 : 0;
}
var SPEC_FIELDS, prose, PROCEDURE, RULES;
var init_lint = __esm({
  "src/lint.mjs"() {
    "use strict";
    init_library();
    init_paths();
    init_sources();
    SPEC_FIELDS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"];
    prose = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "").replace(/`[^`\n]*`/g, "");
    PROCEDURE = ["done", "steps", "recovery-table"];
    RULES = [
      ["frontmatter", "error", ({ fm }) => fm.missing ? ["SKILL.md has no frontmatter block"] : []],
      ["name", "error", ({ fm }) => fm.missing || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.fields.name ?? "") ? [] : [`name "${fm.fields.name ?? ""}" is not lowercase words joined by hyphens`]],
      ["name-folder", "warning", ({ fm, dir }) => fm.fields.name && fm.fields.name !== basename6(dir) ? [`name "${fm.fields.name}" differs from the folder "${basename6(dir)}"`] : []],
      [
        "description",
        "error",
        ({ fm }) => {
          const d = fm.fields.description ?? "";
          if (fm.missing) return [];
          if (!d) return ["no description"];
          const out2 = [];
          if (d.length > 1024) out2.push(`description is ${d.length} characters; the limit is 1024`);
          if (!/\b(use (it |this |only )?(when|for|to|whenever|if|after|before)|(should|can|to) be used (when|for|whenever)|when (the user|you|asked|a |an )|whenever|trigger(s|ed)? (on|when|by))\b/i.test(d)) {
            out2.push('description does not say when to use the skill; write "Does X. Use when Y."');
          }
          return out2;
        }
      ],
      ["description-length", "warning", ({ fm }) => (fm.fields.description ?? "").length > 300 && (fm.fields.description ?? "").length <= 1024 ? [`description is ${fm.fields.description.length} characters; aim for under 300`] : []],
      ["harness-fields", "warning", ({ fm }) => Object.keys(fm.fields).filter((k) => !SPEC_FIELDS.includes(k)).map((k) => `frontmatter field "${k}" belongs to one harness; put it under metadata as sk-* and let sync adapt it`)],
      ["length", "error", ({ text }) => text.split(/\r?\n/).length > 500 ? [`SKILL.md is ${text.split(/\r?\n/).length} lines; keep it under 500 and move detail to reference files`] : []],
      [
        "shouting",
        "error",
        ({ words }) => {
          const out2 = [];
          const loud = [...new Set(words.match(/\b(MUST( NOT)?|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|REQUIRED|WARNING|URGENT|STOP|ATTENTION|FORBIDDEN|PROHIBITED|ABSOLUTELY|STRICTLY|ESSENTIAL|DO NOT)\b/g) ?? [])];
          if (loud.length > 0) out2.push(`emphasis in capitals (${loud.join(", ")}); say it plainly and give the reason`);
          const run3 = (words.replace(/\b(MUST|NOT|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|DO)\b/g, "x").match(/\b[A-Z]{2,}(?: +[A-Z]{2,}){2,}\b/g) ?? []).find(
            (r) => r.split(/ +/).filter((w) => w.length >= 4).length >= 2
          );
          if (run3) out2.push(`a run of words in capitals ("${run3.slice(0, 40)}")`);
          return out2;
        }
      ],
      [
        "bare-never",
        "warning",
        ({ words }) => {
          const bare = words.split(/(?<=[.!?])\s+|\n+/).filter((s) => /\bnever\b/i.test(s) && !/\b(because|since|so that|so it|unless|except|otherwise|or else|as it|which would|to avoid)\b/i.test(s));
          return bare.length > 0 ? [`"never" without a reason or scope, ${bare.length} time(s), first: "${bare[0].trim().slice(0, 70)}"`] : [];
        }
      ],
      [
        "reasoning-scaffold",
        "error",
        ({ words }) => {
          const m = /\b(think(ing)?( it)?( through)? step[- ]by[- ]step|reason step[- ]by[- ]step|show your (reasoning|work)|write out your reasoning|double[- ]check (twice|everything|your work)|be (maximally|extremely) thorough|take a deep breath)\b/i.exec(words);
          return m ? [`reasoning scaffold ("${m[0]}"); effort is the harness's setting, not the skill's`] : [];
        }
      ],
      [
        "done",
        "error",
        ({ words }) => /\b(done when|finished when|complete(d)? when|definition of done|success criteria|stop when|stops? once)\b/i.test(words) || /^#+\s*(done|definition of done|success criteria|completion)\b/im.test(words) ? [] : ['no statement of what done is; add "Done when ..." with the check that proves it']
      ],
      [
        "steps",
        "error",
        ({ body, words }) => {
          const out2 = [];
          const listed = words.match(/^[ \t]*\d+[.)][ \t]+\S.*(?:\n(?![ \t]*\d+[.)][ \t])(?![ \t]*$).*)*/gm) ?? [];
          const levels = {};
          for (const m of words.matchAll(/^(#{1,6})[ \t]+(?:Step[ \t]+\d{1,2}\b|\d{1,2}[.)][ \t]).*(?:\n(?!#{1,6}[ \t]).*)*/gim)) {
            (levels[m[1].length] ??= []).push(m[0].split(/^[ \t]*\|.*\|[ \t]*$|\bdone when\b/im)[0]);
          }
          const headed = Object.values(levels).sort((a, b) => b.length - a.length)[0] ?? [];
          const steps = headed.length >= 2 ? headed : listed;
          if (steps.length < 2) out2.push("no numbered steps");
          else if (!steps.some((s) => /\b(check|verify|verifies|confirm|expect|make sure|ensure|should (print|show|return|exit|pass|list|be))\b/i.test(s))) out2.push("no numbered step says how to check it worked");
          return out2;
        }
      ],
      [
        "recovery-table",
        "error",
        ({ body }) => {
          const headers = body.split(/\r?\n/).filter((line, i, all) => /^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(all[i + 1] ?? ""));
          const ok = headers.some((h) => /\b(errors?|fails?|failure|problems?|symptoms?|goes wrong|issues?|if this|if it|when it|when this)\b/i.test(h) && /\b(recover|recovery|fix|do|do this|action|then|response|next|try)\b/i.test(h));
          return ok ? [] : ["no error recovery table (a table of what fails and what to do then)"];
        }
      ],
      ["mcp-json", "error", ({ all }) => all.filter((f) => basename6(f) === ".mcp.json").map((f) => `${f}: a skill must not install tool servers`)],
      ["overlays", "error", ({ all }) => all.some((f) => f.startsWith("overlays/")) ? ["overlays/ holds per-model wording; keep one model-neutral SKILL.md"] : []],
      [
        "reference-eager",
        "error",
        ({ words }) => {
          const m = /\bread (all|every|each)( of)?( the)? (reference|references|files|docs)\b|\bbefore (every|each|any) (step|task|action),? read\b/i.exec(words);
          return m ? [`"${m[0]}": link each reference file with the condition for reading it`] : [];
        }
      ],
      [
        "reference-depth",
        "error",
        ({ dir, all }) => {
          const human = (f) => /^(readme|license|notice|changelog)\b/i.test(basename6(f));
          const deep = all.filter((f) => f.endsWith(".md") && f !== "SKILL.md" && !human(f)).flatMap((f) => {
            const text = prose(readFileSync18(join20(dir, f), "utf8"));
            const links = [...text.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:\/\//i.test(l) && basename6(l) !== "SKILL.md" && !human(l));
            return links.length > 0 ? [`${f} links to ${links[0]}`] : [];
          });
          const out2 = deep.length > 0 ? [`${deep.length} reference file(s) link to another, first: ${deep[0]}; reference files are one level deep`] : [];
          const far = [...readFileSync18(join20(dir, "SKILL.md"), "utf8").matchAll(/(?<![\w./-])((?:[\w.-]+\/){2,}[\w.-]+\.md)\b/g)].map((m) => m[1]).filter((path) => all.includes(path));
          if (far.length > 0) out2.push(`SKILL.md points at ${far[0]}, more than one folder down; keep reference files one level deep`);
          return out2;
        }
      ],
      [
        "portable",
        "warning",
        ({ words }) => {
          const m = /(\/Users\/[A-Za-z]|\/home\/[A-Za-z]|[A-Z]:\\\\Users\\\\)/.exec(words);
          return m ? [`a path from one machine ("${m[0]}...")`] : [];
        }
      ]
    ];
  }
});

// src/manifest.mjs
import { existsSync as existsSync19, mkdirSync as mkdirSync13, readFileSync as readFileSync19, realpathSync as realpathSync11, renameSync as renameSync8, writeFileSync as writeFileSync11 } from "node:fs";
import { dirname as dirname11, join as join21 } from "node:path";
function fail2(message) {
  process.stderr.write(`sk: ${message}
`);
  return 2;
}
function writeJson2(file, value) {
  mkdirSync13(dirname11(file), { recursive: true });
  const target2 = existsSync19(file) ? realpathSync11(file) : file;
  writeFileSync11(`${target2}.tmp`, `${JSON.stringify(value, null, 2)}
`);
  renameSync8(`${target2}.tmp`, target2);
}
function take(args2, flag) {
  const i = args2.indexOf(flag);
  if (i === -1) return void 0;
  const value = args2[i + 1];
  args2.splice(i, 2);
  return value === void 0 || value.startsWith("--") ? null : value;
}
function init(args2) {
  args2 = [...args2];
  const repo = take(args2, "--repo");
  const dir = take(args2, "--dir");
  const ref = take(args2, "--ref") ?? take(args2, "--branch");
  const name = take(args2, "--name");
  const withHooks = args2.includes("--hooks");
  const rest2 = args2.filter((a) => a !== "--hooks");
  if ([repo, dir, ref, name].includes(null) || rest2.length > 0 || repo && dir) {
    return fail2("usage: init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]");
  }
  const file = manifestPath();
  const manifest = existsSync19(file) ? JSON.parse(readFileSync19(file, "utf8")) : { version: 1, skills: {} };
  const before = JSON.stringify(manifest);
  if (repo || dir || ref) {
    manifest.sources ??= manifest.source ? [{ name: "team", ...manifest.source }] : [];
    delete manifest.source;
    const called = name ?? (manifest.sources.length === 0 || !(repo || dir) ? manifest.sources[0]?.name ?? "team" : repo ? "personal" : "local");
    let source = manifest.sources.find((s) => s.name === called);
    if (!source) manifest.sources.push(source = { name: called });
    if (repo) Object.assign(source, { repo });
    if (dir) Object.assign(source, { dir });
    if (ref) Object.assign(source, { ref });
    if (ref) delete source.branch;
    if (!source.repo && !source.dir) return fail2(`source ${called} needs --repo or --dir`);
  }
  if (!existsSync19(file) || JSON.stringify(manifest) !== before) {
    writeJson2(file, manifest);
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);
  if (withHooks && installHooks() !== 0) return 2;
  console.log("Next: sk add <skill name>...");
  return 0;
}
function edit(change) {
  const file = manifestPath();
  if (!existsSync19(file)) return fail2(`no manifest at ${file}; run: sk init`);
  const text = readFileSync19(file, "utf8");
  const manifest = JSON.parse(text);
  manifest.skills ??= {};
  const previous = new Set(Object.keys(manifest.skills));
  const beforeBundles = new Set(Object.keys(manifest.bundles ?? {}));
  const said = change(manifest.skills, manifest);
  if (typeof said === "number") return said;
  writeJson2(file, manifest);
  const code = now();
  if (code !== 0) {
    writeFileSync11(realpathSync11(file), text);
    process.stderr.write(`sk: the manifest is back as it was
`);
    return code;
  }
  for (const name of Object.keys(manifest.skills)) if (!previous.has(name)) installRecord(name, "add");
  for (const name of previous) if (!Object.hasOwn(manifest.skills, name)) installRecord(name, "remove");
  for (const name of Object.keys(manifest.bundles ?? {})) if (!beforeBundles.has(name)) installRecord(name, "add");
  for (const name of beforeBundles) if (!Object.hasOwn(manifest.bundles ?? {}, name)) installRecord(name, "remove");
  console.log(said);
  return 0;
}
function add(args2) {
  args2 = [...args2];
  const tier = take(args2, "--tier") ?? "core";
  const from = take(args2, "--from");
  if (!isTier(tier) || from === null || args2.length === 0 || args2.some((a) => a.startsWith("--"))) {
    return fail2(`usage: add <skill name>... [--tier ${tiers.join("|")}] [--from <source>]`);
  }
  const bundles = bundleNames();
  return edit((skills2, manifest) => {
    for (const name of args2) {
      const table = bundles.has(name) ? manifest.bundles ??= {} : skills2;
      Object.defineProperty(table, name, { value: { ...table[name], tier, ...from && { from } }, writable: true, configurable: true, enumerable: true });
    }
    return `Added ${args2.join(", ")} as ${tier}${from ? ` from ${from}` : ""}`;
  });
}
function remove(args2) {
  if (args2.length === 0 || args2.some((a) => a.startsWith("--"))) return fail2("usage: remove <skill name>...");
  return edit((skills2, manifest) => {
    const absent = args2.filter((name) => !Object.hasOwn(skills2, name) && !Object.hasOwn(manifest.bundles ?? {}, name));
    if (absent.length > 0) return fail2(`${absent.join(", ")} not in your manifest; a skill a source lists for everyone is removed in that source`);
    for (const name of args2) {
      delete skills2[name];
      if (manifest.bundles) delete manifest.bundles[name];
    }
    return `Removed ${args2.join(", ")}`;
  });
}
var init_manifest = __esm({
  "src/manifest.mjs"() {
    "use strict";
    init_bundles();
    init_paths();
    init_hook_install();
    init_telemetry();
    init_sync();
    init_manifest_data();
  }
});

// src/stats.mjs
var stats_exports = {};
__export(stats_exports, {
  formatStats: () => formatStats,
  readUsage: () => readUsage,
  skillStats: () => skillStats,
  stats: () => stats
});
import { createReadStream } from "node:fs";
import { join as join22 } from "node:path";
import { createInterface } from "node:readline";
function counts(values) {
  const table = /* @__PURE__ */ new Map();
  for (const value of values) table.set(value, (table.get(value) ?? 0) + 1);
  return Object.fromEntries([...table].sort(([a], [b]) => a.localeCompare(b)));
}
async function readUsage(file, since) {
  if (!file) {
    const remote2 = await remoteUsage(since);
    if (remote2) return remote2;
    file = join22(stateDir(), "usage.jsonl");
  }
  const rows2 = [];
  let skipped = 0;
  try {
    for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        skipped++;
        continue;
      }
      if (!r || typeof r.agent !== "string" || typeof r.ts !== "string" || !Number.isFinite(Date.parse(r.ts))) {
        skipped++;
        continue;
      }
      if (typeof r.skill === "string" && r.event === void 0) r.event = "skill";
      rows2.push(r);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return { rows: rows2, skipped };
}
function localWindow(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("--day needs YYYY-MM-DD");
  const start = /* @__PURE__ */ new Date(day + "T00:00:00");
  if (dayOf(start) !== day) throw Error("invalid calendar day");
  const since = new Date(start);
  since.setDate(start.getDate() - 27);
  return dayOf(since);
}
function bracket(rows2, loads, metric) {
  const points = [];
  const agent = rows2[0].agent;
  let running = 0;
  const read8 = (r) => {
    if (metric === "cost") return r.cost;
    if (!finite(r.input)) return null;
    if (agent === "codex") return r.input;
    return r.input + (finite(r.cached) ? r.cached : 0) + (finite(r.cacheWrite) ? r.cacheWrite : 0);
  };
  const readings = rows2.filter((r) => r.event === "reading" && ["total", "delta"].includes(r.basis) && finite(read8(r)));
  const totals = readings.some((r) => r.basis === "total");
  for (const r of readings) {
    if (totals && r.basis !== "total" || agent === "cursor" && r.basis !== "total") continue;
    running = r.basis === "total" ? read8(r) : running + read8(r);
    points.push({ order: r.order, value: running, prompt: r.prompt });
  }
  let i = 0;
  for (const load of loads) {
    while (i < points.length && points[i].order < load.row.order) i++;
    const before = points[i - 1], after = points[i];
    if (!before || !after || after.value < before.value) continue;
    if (agent === "cursor" && (!load.row.prompt || before.prompt !== load.row.prompt || after.prompt !== load.row.prompt))
      continue;
    load[metric] = { value: after.value - before.value, records: [before.order, after.order] };
  }
}
function sessionLoads(rows2) {
  const loads = [];
  const latest = /* @__PURE__ */ new Map();
  const active = /* @__PURE__ */ new Set();
  const names = /* @__PURE__ */ new Set();
  function close(load, r) {
    load.end = r;
    active.delete(load);
  }
  for (const r of rows2) {
    if (r.event === "prompt") {
      for (const load of active) if (!r.prompt || r.prompt !== load.row.prompt) active.delete(load);
    } else if (r.event === "skill" && typeof r.skill === "string") {
      const load = { row: r, tools: [], peers: names };
      names.add(identity(r));
      const previous = latest.get(identity(r));
      active.delete(previous);
      latest.set(identity(r), load);
      loads.push(load);
      active.add(load);
    } else if (r.event === "verdict") {
      const load = latest.get(identity(r));
      if (load && (!r.prompt || !load.row.prompt || r.prompt === load.row.prompt)) {
        load.verdict = r.verdict;
        if (active.has(load)) close(load, r);
      }
    } else if (r.event === "tool") {
      for (const l of active) {
        if (r.prompt && l.row.prompt && l.row.prompt !== r.prompt) continue;
        const delivery = l.row.call ? r.call === l.row.call : !l.deliverySeen && r.ts === l.row.ts && ["skill-tool", "read"].includes(l.row.via);
        if (delivery) {
          l.deliverySeen = true;
          continue;
        }
        l.tools.push(r);
      }
    } else if (r.event === "session-end" || r.event === "turn-end") {
      for (const l of active)
        if (r.event === "session-end" || !r.prompt || !l.row.prompt || r.prompt === l.row.prompt) close(l, r);
    }
  }
  bracket(rows2, loads, "cost");
  bracket(rows2, loads, "context");
  return loads;
}
function windows2(loads, metric) {
  const samples = loads.map((l) => l[metric]).filter(Boolean);
  const values = samples.map((s) => s.value);
  return {
    mean: mean(values),
    samples: values.length,
    readingRecords: new Set(samples.flatMap((s) => s.records)).size
  };
}
function references(loads) {
  const files4 = /* @__PURE__ */ new Map();
  for (const { row, tools } of loads) {
    if (!Array.isArray(row.shipped)) continue;
    const observed = /* @__PURE__ */ new Set();
    for (const tool of tools.filter((t) => t.outcome === "success")) {
      for (const ob of tool.observations ?? []) {
        if (identity(ob) !== identity(row)) continue;
        for (const e of ob.evidence ?? []) if (e.class === "skill-file" && !e.shell) observed.add(e.path);
      }
    }
    for (const f of row.shipped.filter((f2) => f2.path?.startsWith("references/"))) {
      const counts2 = files4.get(f.path) ?? { available: 0, read: 0 };
      counts2.available++;
      if (observed.has(f.path)) counts2.read++;
      files4.set(f.path, counts2);
    }
  }
  return Object.fromEntries(files4);
}
function summarize(loads, history, day, from) {
  const sessions = new Set(loads.filter((l) => l.row.session).map((l) => l.row.agent + "\0" + l.row.session));
  const dated = history.filter((l) => l.row.day >= from && l.row.day <= day);
  const days = new Set(dated.map((l) => l.row.day)).size;
  const times = loads.filter((l) => l.end).map((l) => l.end.time - l.row.time).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  const bySession = /* @__PURE__ */ new Map();
  const tools = loads.flatMap((l) => l.tools);
  const known = tools.filter((t) => ["success", "failure"].includes(t.outcome));
  const failures = known.filter((t) => t.outcome === "failure").length;
  for (const l of loads)
    if (l.row.session)
      bySession.set(
        l.row.agent + "\0" + l.row.session,
        [...l.peers].filter((k) => k !== identity(l.row))
      );
  const models = loads.map((l) => l.row.model).filter(Boolean);
  const versions = loads.map(
    ({ row: r }) => r.version && r.dirty && r.digest ? r.version + "+" + r.digest : r.version || (r.digest ? "digest/" + r.digest : null)
  ).filter(Boolean);
  const verdicts = loads.map((l) => l.verdict).filter(Boolean);
  return {
    usage: {
      invocations: loads.length,
      localProfiles: loads.length ? 1 : 0,
      sessions: sessions.size || null,
      sessionRecords: loads.filter((l) => l.row.session).length,
      triggers: counts(loads.map((l) => l.row.trigger || "unknown"))
    },
    retention: { days, retained: days >= 3, loadRecords: dated.length },
    coUse: { sessions: bySession.size ? counts([...bySession.values()].flat()) : null, sessionCount: bySession.size },
    cost: windows2(loads, "cost"),
    context: windows2(loads, "context"),
    latency: {
      medianMs: times.length ? times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2 : null,
      p90Ms: times.length ? times[Math.ceil(0.9 * times.length) - 1] : null,
      completedLoads: times.length
    },
    errors: {
      failures: known.length ? failures : null,
      rate: known.length ? failures / known.length : null,
      knownOutcomes: known.length,
      unknownOutcomes: tools.length - known.length
    },
    tools: { counts: tools.length ? counts(tools.map((t) => t.tool || "unknown")) : null, records: tools.length },
    models: { counts: models.length ? counts(models) : null, loadRecords: models.length },
    references: references(loads),
    scriptVerdicts: { counts: verdicts.length ? counts(verdicts) : null, records: verdicts.length },
    versions: { counts: versions.length ? counts(versions) : null, loadRecords: versions.length }
  };
}
function skillStats(raw, { day = dayOf(/* @__PURE__ */ new Date()), skill: skill2, rolling = false } = {}) {
  const from = localWindow(day);
  const inReport = (date) => rolling ? date >= from && date <= day : date === day;
  const sessions = /* @__PURE__ */ new Map(), all = [], installRows = [];
  const rows2 = raw.map((r) => ({ ...r, time: Date.parse(r.ts) })).sort((a, b) => a.time - b.time);
  for (const [order, r] of rows2.entries()) {
    r.order = order;
    r.day = dayOf(new Date(r.time));
    if (r.event === "install" && typeof r.skill === "string" && ["add", "remove"].includes(r.action)) {
      installRows.push(r);
      continue;
    }
    if (!r.session) {
      if (r.event === "skill" && typeof r.skill === "string") all.push({ row: r, tools: [], peers: /* @__PURE__ */ new Set() });
      continue;
    }
    const key2 = r.agent + "\0" + r.session;
    if (!sessions.has(key2)) sessions.set(key2, []);
    sessions.get(key2).push(r);
  }
  for (const rs of sessions.values()) {
    let segment = [];
    for (const r of rs) {
      if (segment.length && r.event === "session-start") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
      segment.push(r);
      if (r.event === "session-end") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
    }
    if (segment.length) for (const l of sessionLoads(segment)) all.push(l);
  }
  const groups = /* @__PURE__ */ new Map();
  const group = (id2, name) => {
    if (!groups.has(id2)) groups.set(id2, { id: id2, name, history: [], installs: [] });
    return groups.get(id2);
  };
  for (const l of all) group(identity(l.row), l.row.skill).history.push(l);
  const named3 = /* @__PURE__ */ new Map();
  for (const g of groups.values()) {
    if (!named3.has(g.name)) named3.set(g.name, []);
    named3.get(g.name).push(g);
  }
  for (const r of installRows.filter((r2) => inReport(r2.day))) {
    const matches = named3.get(r.skill);
    const g = groups.get(r.skill) ?? (matches?.length === 1 ? matches[0] : group(r.skill, r.skill));
    g.installs.push(r);
  }
  const skills2 = [];
  const installCoverage = installRows.some((r) => r.day <= day);
  for (const g of groups.values()) {
    const today = g.history.filter((l) => inReport(l.row.day));
    if (skill2 ? skill2 !== g.name && skill2 !== g.id : !today.length && !g.installs.length) continue;
    const agents2 = {};
    for (const agent of [
      ...new Set(g.history.filter((l) => l.row.day >= from && l.row.day <= day).map((l) => l.row.agent))
    ].sort()) {
      agents2[agent] = summarize(
        today.filter((l) => l.row.agent === agent),
        g.history.filter((l) => l.row.agent === agent),
        day,
        from
      );
    }
    const actions = counts(g.installs.map((r) => r.action));
    skills2.push({
      skill: g.name,
      path: g.id,
      overall: summarize(today, g.history, day, from),
      agents: agents2,
      installs: {
        adds: installCoverage ? actions.add ?? 0 : null,
        removes: installCoverage ? actions.remove ?? 0 : null,
        records: g.installs.length
      }
    });
  }
  return {
    day,
    retentionSince: from,
    dayRecords: rows2.filter((r) => r.day === day).length,
    skills: skills2.sort((a, b) => a.path.localeCompare(b.path))
  };
}
function list(values) {
  return values === null ? "unknown" : Object.entries(values).map(([k, v]) => k + " (" + v + ")").join(", ") || "none recorded";
}
function formatStats(report2) {
  const lines = [report2.day + " \xB7 " + report2.dayRecords + " log records"];
  for (const g of report2.skills) {
    lines.push(
      "",
      g.path + " \xB7 " + g.overall.retention.days + " days used in 28",
      "  Installs  " + display(g.installs.adds) + " adds, " + display(g.installs.removes) + " removals (" + g.installs.records + " records)"
    );
    const groups = Object.entries(g.agents);
    if (groups.length > 1) groups.unshift(["All harnesses", g.overall]);
    for (const [agent, m] of groups)
      lines.push(
        "  " + agent + " \xB7 " + m.usage.invocations + " invocations, " + display(m.usage.sessions) + " sessions",
        "    Retention  " + m.retention.days + "/28 days (" + m.retention.loadRecords + " loads)",
        "    Co-use     " + list(m.coUse.sessions) + " [" + m.coUse.sessionCount + " sessions]",
        "    Cost       " + display(m.cost.mean, 6) + " USD/load (" + m.cost.samples + " pairs, " + m.cost.readingRecords + " readings)",
        "    Context    " + display(m.context.mean) + " input tokens/load (" + m.context.samples + " pairs, " + m.context.readingRecords + " readings)",
        "    Latency    median " + display(m.latency.medianMs) + " ms, p90 " + display(m.latency.p90Ms) + " ms (" + m.latency.completedLoads + " completed loads)",
        "    Errors     " + display(m.errors.failures) + " failures (" + m.errors.knownOutcomes + " known outcomes, " + m.errors.unknownOutcomes + " unknown)",
        "    Tools      " + list(m.tools.counts) + " [" + m.tools.records + " calls]",
        "    Models     " + list(m.models.counts) + " [" + m.models.loadRecords + " loads]",
        "    Versions   " + list(m.versions.counts) + " [" + m.versions.loadRecords + " loads]",
        ...m.scriptVerdicts.records ? ["    Scripts    " + list(m.scriptVerdicts.counts)] : [],
        ...Object.entries(m.references).map(
          ([path, f]) => "    Reference  " + path + " read in " + f.read + "/" + f.available + " loads"
        )
      );
  }
  if (!report2.skills.length) lines.push("No matching skill records.");
  return lines.join("\n");
}
async function stats(args2) {
  try {
    let day, skill2, json = false;
    for (let i = 0; i < args2.length; i++) {
      if (args2[i] === "--json") json = true;
      else if (args2[i] === "--day" && args2[i + 1]) day = args2[++i];
      else if (args2[i].startsWith("-") || skill2) throw Error("usage: sk stats [skill] [--day YYYY-MM-DD] [--json]");
      else skill2 = args2[i];
    }
    const since = new Date((day ? Date.parse(localWindow(day)) : Date.now() - 27 * 864e5) - 2 * 864e5);
    const { rows: rows2, skipped } = await readUsage(void 0, since);
    const report2 = skillStats(rows2, { day, skill: skill2 });
    if (skipped) console.error("sk: skipped " + skipped + " unreadable telemetry records");
    console.log(json ? JSON.stringify(report2, null, 2) : formatStats(report2));
    return 0;
  } catch (error) {
    console.error("sk: " + error.message);
    return 2;
  }
}
var finite, dayOf, identity, sum, mean, display;
var init_stats = __esm({
  "src/stats.mjs"() {
    "use strict";
    init_paths();
    init_ship();
    finite = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
    dayOf = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    identity = (r) => r.path || r.skill;
    sum = (values) => values.reduce((a, b) => a + b, 0);
    mean = (values) => values.length ? sum(values) / values.length : null;
    display = (n, places = 2) => n === null ? "unknown" : String(Number(n.toFixed(places)));
  }
});

// src/find.mjs
var find_exports = {};
__export(find_exports, {
  choice: () => choice,
  jevRank: () => jevRank,
  search: () => search
});
import { existsSync as existsSync20, readFileSync as readFileSync20 } from "node:fs";
function lexical(skills2, terms) {
  return skills2.map((skill2) => {
    const [name, path, description] = [
      skill2.name,
      skill2.category,
      skill2.description
    ].map((s) => s.toLowerCase());
    const score = terms.reduce(
      (n, t) => n + (name.includes(t) ? 3 : 0) + (path.includes(t) ? 1 : 0) + (description.includes(t) ? 1 : 0),
      0
    );
    return { ...skill2, score };
  }).sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.path.localeCompare(b.path)
  );
}
function choice(answer, options2) {
  const probs = answer?.probabilities, keys = Object.keys(probs ?? {});
  if (answer?.type !== "choice" || !probability(answer.confidence) || keys.length !== options2.length || !options2.every((k) => Object.hasOwn(probs, k) && probability(probs[k])) || Math.abs(Object.values(probs).reduce((a, b) => a + b, 0) - 1) > 1e-4 || !keys.includes(answer.choice) || probs[answer.choice] !== Math.max(...Object.values(probs)))
    throw Error("Jev returned an invalid choice distribution");
  return probs;
}
async function ask(state2, questions, apiKey) {
  const request = JSON.stringify({ model: "jev-latest", state: state2, questions });
  if (Buffer.byteLength(request) > 96 * 1024)
    throw Error("Jev search request exceeds 96 KiB");
  const response = await fetch("https://api.typesafe.ai/v1/systemone", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15e3),
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    body: request
  });
  if (!response.ok) throw Error(`Jev returned HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw Error("Jev response exceeds 2 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")).answers;
}
async function jevRank(skills2, query, context, evidence, send2) {
  if (!skills2.length) return [];
  const options2 = Object.fromEntries(
    skills2.slice(0, MAX_CANDIDATES).map((s, i) => ["s" + i, s])
  );
  const state2 = {
    request: query.slice(0, 3e3),
    ...context && { context: context.slice(0, 3e3) }
  };
  const criteria = { none: "No listed skill fits this request." };
  for (const [id2, s] of Object.entries(options2))
    criteria[id2] = `${s.name}: ${s.description.slice(0, 160)}`;
  const answers = await send2(state2, {
    rank: {
      type: "choice",
      instructions: "Which skill would help with the next step of this request? Select none when the tools offered do not fit.",
      criteria
    }
  });
  const wide = choice(answers?.rank, Object.keys(criteria));
  if (answers.rank.choice === "none") return [];
  const shortlist = Object.keys(options2).sort(
    (a, b) => wide[b] - wide[a] || options2[a].path.localeCompare(options2[b].path)
  ).slice(0, 8);
  const questions = {}, details = {};
  for (const id2 of shortlist) {
    const s = options2[id2];
    details[id2] = {
      name: s.name,
      description: s.description.slice(0, 700),
      ...evidence.get(s.path) && { observations: evidence.get(s.path) }
    };
    questions[id2] = {
      type: "noul",
      instructions: `Does candidate ${id2} fit the user's task? Use its documented purpose and the task context. Observed usage and tool outcomes are secondary evidence. A new skill can fit without observations.`
    };
  }
  const fits = await send2({ ...state2, candidates: details }, questions);
  for (const id2 of shortlist)
    if (fits?.[id2]?.type !== "noul" || !probability(fits[id2].noul))
      throw Error("Jev returned an invalid fit score");
  return shortlist.filter((id2) => fits[id2].noul >= 0.3).sort(
    (a, b) => fits[b].noul - fits[a].noul || wide[b] - wide[a] || options2[a].path.localeCompare(options2[b].path)
  ).map((id2) => ({ ...options2[id2], fit: fits[id2].noul }));
}
async function search(args2) {
  const config = existsSync20(manifestPath()) ? JSON.parse(readFileSync20(manifestPath(), "utf8")).search ?? {} : {};
  const flags2 = [...args2], take2 = (flag) => {
    const i = flags2.indexOf(flag);
    if (i < 0) return false;
    flags2.splice(i, 1);
    return true;
  };
  const local = take2("--local"), json = take2("--json"), explicit = take2("--jev"), offline = take2("--keyword");
  const ci = flags2.indexOf("--context");
  let context = "";
  if (ci >= 0) {
    context = flags2[ci + 1];
    if (!context || context.startsWith("--"))
      throw Error("--context needs text");
    flags2.splice(ci, 2);
  }
  if (!flags2.length || flags2.some((x) => x.startsWith("--")) || explicit && offline)
    throw Error(
      "usage: sk find [--jev | --keyword] [--context text] [--local] [--json] <words>"
    );
  const query = flags2.join(" "), terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const entries = lexical(catalog(void 0, { includeSelf: true }), terms);
  let hits = entries.filter((s) => s.score > 0).slice(0, 10), method = "keyword", warning;
  if (!offline && (explicit || config.rank === "jev")) {
    if (!process.env.TYPESAFE_API_KEY)
      warning = "Jev requires TYPESAFE_API_KEY";
    else
      try {
        const stats2 = skillStats((await readUsage(void 0, new Date(Date.now() - 29 * 864e5))).rows, { rolling: true }), evidence = /* @__PURE__ */ new Map();
        for (const g of stats2.skills) {
          const m = g.overall;
          if (!m.retention.loadRecords) continue;
          evidence.set(g.path, {
            loads28d: m.retention.loadRecords,
            days28d: m.retention.days,
            knownToolOutcomes28d: m.errors.knownOutcomes,
            toolFailures28d: m.errors.failures
          });
        }
        hits = await jevRank(
          entries,
          query,
          context,
          evidence,
          (state2, questions) => ask(state2, questions, process.env.TYPESAFE_API_KEY)
        );
        method = "jev";
      } catch (e) {
        warning = e.message;
      }
    if (warning) warning += "; showing keyword matches";
  }
  if (warning) console.error("sk: " + warning);
  if (json)
    console.log(
      JSON.stringify(
        {
          method,
          hits: hits.map((s) => ({
            name: s.name,
            path: s.path,
            target: s.target,
            ...s.fit !== void 0 && { fit: s.fit }
          })),
          ...warning && { warning }
        },
        null,
        2
      )
    );
  else {
    console.log(method === "jev" ? "Local (Jev):" : "Local (" + library + "):");
    if (!hits.length)
      console.log(
        method === "jev" ? "  Jev found no suitable skill." : "  none"
      );
    for (const s of hits)
      console.log(
        `  ${s.name}${s.category ? "  (" + s.path + ")" : ""}
    ${s.description.length > 140 ? s.description.slice(0, 139) + "\u2026" : s.description}`
      );
  }
  return { registry: !local && !json, words: flags2 };
}
var MAX_CANDIDATES, probability;
var init_find = __esm({
  "src/find.mjs"() {
    "use strict";
    init_paths();
    init_library();
    init_sources();
    init_stats();
    MAX_CANDIDATES = 128;
    probability = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  }
});

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
function createScanner(text, ignoreTrivia = false) {
  const len = text.length;
  let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
  function scanHexDigits(count3, exact) {
    let digits = 0;
    let value2 = 0;
    while (digits < count3 || !exact) {
      let ch = text.charCodeAt(pos);
      if (ch >= 48 && ch <= 57) {
        value2 = value2 * 16 + ch - 48;
      } else if (ch >= 65 && ch <= 70) {
        value2 = value2 * 16 + ch - 65 + 10;
      } else if (ch >= 97 && ch <= 102) {
        value2 = value2 * 16 + ch - 97 + 10;
      } else {
        break;
      }
      pos++;
      digits++;
    }
    if (digits < count3) {
      value2 = -1;
    }
    return value2;
  }
  function setPosition(newPosition) {
    pos = newPosition;
    value = "";
    tokenOffset = 0;
    token = 16;
    scanError = 0;
  }
  function scanNumber() {
    let start = pos;
    if (text.charCodeAt(pos) === 48) {
      pos++;
    } else {
      pos++;
      while (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
      }
    }
    if (pos < text.length && text.charCodeAt(pos) === 46) {
      pos++;
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
      } else {
        scanError = 3;
        return text.substring(start, pos);
      }
    }
    let end = pos;
    if (pos < text.length && (text.charCodeAt(pos) === 69 || text.charCodeAt(pos) === 101)) {
      pos++;
      if (pos < text.length && text.charCodeAt(pos) === 43 || text.charCodeAt(pos) === 45) {
        pos++;
      }
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
        end = pos;
      } else {
        scanError = 3;
      }
    }
    return text.substring(start, end);
  }
  function scanString() {
    let result = "", start = pos;
    while (true) {
      if (pos >= len) {
        result += text.substring(start, pos);
        scanError = 2;
        break;
      }
      const ch = text.charCodeAt(pos);
      if (ch === 34) {
        result += text.substring(start, pos);
        pos++;
        break;
      }
      if (ch === 92) {
        result += text.substring(start, pos);
        pos++;
        if (pos >= len) {
          scanError = 2;
          break;
        }
        const ch2 = text.charCodeAt(pos++);
        switch (ch2) {
          case 34:
            result += '"';
            break;
          case 92:
            result += "\\";
            break;
          case 47:
            result += "/";
            break;
          case 98:
            result += "\b";
            break;
          case 102:
            result += "\f";
            break;
          case 110:
            result += "\n";
            break;
          case 114:
            result += "\r";
            break;
          case 116:
            result += "	";
            break;
          case 117:
            const ch3 = scanHexDigits(4, true);
            if (ch3 >= 0) {
              result += String.fromCharCode(ch3);
            } else {
              scanError = 4;
            }
            break;
          default:
            scanError = 5;
        }
        start = pos;
        continue;
      }
      if (ch >= 0 && ch <= 31) {
        if (isLineBreak(ch)) {
          result += text.substring(start, pos);
          scanError = 2;
          break;
        } else {
          scanError = 6;
        }
      }
      pos++;
    }
    return result;
  }
  function scanNext() {
    value = "";
    scanError = 0;
    tokenOffset = pos;
    lineStartOffset = lineNumber;
    prevTokenLineStartOffset = tokenLineStartOffset;
    if (pos >= len) {
      tokenOffset = len;
      return token = 17;
    }
    let code = text.charCodeAt(pos);
    if (isWhiteSpace(code)) {
      do {
        pos++;
        value += String.fromCharCode(code);
        code = text.charCodeAt(pos);
      } while (isWhiteSpace(code));
      return token = 15;
    }
    if (isLineBreak(code)) {
      pos++;
      value += String.fromCharCode(code);
      if (code === 13 && text.charCodeAt(pos) === 10) {
        pos++;
        value += "\n";
      }
      lineNumber++;
      tokenLineStartOffset = pos;
      return token = 14;
    }
    switch (code) {
      // tokens: []{}:,
      case 123:
        pos++;
        return token = 1;
      case 125:
        pos++;
        return token = 2;
      case 91:
        pos++;
        return token = 3;
      case 93:
        pos++;
        return token = 4;
      case 58:
        pos++;
        return token = 6;
      case 44:
        pos++;
        return token = 5;
      // strings
      case 34:
        pos++;
        value = scanString();
        return token = 10;
      // comments
      case 47:
        const start = pos - 1;
        if (text.charCodeAt(pos + 1) === 47) {
          pos += 2;
          while (pos < len) {
            if (isLineBreak(text.charCodeAt(pos))) {
              break;
            }
            pos++;
          }
          value = text.substring(start, pos);
          return token = 12;
        }
        if (text.charCodeAt(pos + 1) === 42) {
          pos += 2;
          const safeLength = len - 1;
          let commentClosed = false;
          while (pos < safeLength) {
            const ch = text.charCodeAt(pos);
            if (ch === 42 && text.charCodeAt(pos + 1) === 47) {
              pos += 2;
              commentClosed = true;
              break;
            }
            pos++;
            if (isLineBreak(ch)) {
              if (ch === 13 && text.charCodeAt(pos) === 10) {
                pos++;
              }
              lineNumber++;
              tokenLineStartOffset = pos;
            }
          }
          if (!commentClosed) {
            pos++;
            scanError = 1;
          }
          value = text.substring(start, pos);
          return token = 13;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
      // numbers
      case 45:
        value += String.fromCharCode(code);
        pos++;
        if (pos === len || !isDigit(text.charCodeAt(pos))) {
          return token = 16;
        }
      // found a minus, followed by a number so
      // we fall through to proceed with scanning
      // numbers
      case 48:
      case 49:
      case 50:
      case 51:
      case 52:
      case 53:
      case 54:
      case 55:
      case 56:
      case 57:
        value += scanNumber();
        return token = 11;
      // literals and unknown symbols
      default:
        while (pos < len && isUnknownContentCharacter(code)) {
          pos++;
          code = text.charCodeAt(pos);
        }
        if (tokenOffset !== pos) {
          value = text.substring(tokenOffset, pos);
          switch (value) {
            case "true":
              return token = 8;
            case "false":
              return token = 9;
            case "null":
              return token = 7;
          }
          return token = 16;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
    }
  }
  function isUnknownContentCharacter(code) {
    if (isWhiteSpace(code) || isLineBreak(code)) {
      return false;
    }
    switch (code) {
      case 125:
      case 93:
      case 123:
      case 91:
      case 34:
      case 58:
      case 44:
      case 47:
        return false;
    }
    return true;
  }
  function scanNextNonTrivia() {
    let result;
    do {
      result = scanNext();
    } while (result >= 12 && result <= 15);
    return result;
  }
  return {
    setPosition,
    getPosition: () => pos,
    scan: ignoreTrivia ? scanNextNonTrivia : scanNext,
    getToken: () => token,
    getTokenValue: () => value,
    getTokenOffset: () => tokenOffset,
    getTokenLength: () => pos - tokenOffset,
    getTokenStartLine: () => lineStartOffset,
    getTokenStartCharacter: () => tokenOffset - prevTokenLineStartOffset,
    getTokenError: () => scanError
  };
}
function isWhiteSpace(ch) {
  return ch === 32 || ch === 9;
}
function isLineBreak(ch) {
  return ch === 10 || ch === 13;
}
function isDigit(ch) {
  return ch >= 48 && ch <= 57;
}
var CharacterCodes;
var init_scanner = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/scanner.js"() {
    "use strict";
    (function(CharacterCodes2) {
      CharacterCodes2[CharacterCodes2["lineFeed"] = 10] = "lineFeed";
      CharacterCodes2[CharacterCodes2["carriageReturn"] = 13] = "carriageReturn";
      CharacterCodes2[CharacterCodes2["space"] = 32] = "space";
      CharacterCodes2[CharacterCodes2["_0"] = 48] = "_0";
      CharacterCodes2[CharacterCodes2["_1"] = 49] = "_1";
      CharacterCodes2[CharacterCodes2["_2"] = 50] = "_2";
      CharacterCodes2[CharacterCodes2["_3"] = 51] = "_3";
      CharacterCodes2[CharacterCodes2["_4"] = 52] = "_4";
      CharacterCodes2[CharacterCodes2["_5"] = 53] = "_5";
      CharacterCodes2[CharacterCodes2["_6"] = 54] = "_6";
      CharacterCodes2[CharacterCodes2["_7"] = 55] = "_7";
      CharacterCodes2[CharacterCodes2["_8"] = 56] = "_8";
      CharacterCodes2[CharacterCodes2["_9"] = 57] = "_9";
      CharacterCodes2[CharacterCodes2["a"] = 97] = "a";
      CharacterCodes2[CharacterCodes2["b"] = 98] = "b";
      CharacterCodes2[CharacterCodes2["c"] = 99] = "c";
      CharacterCodes2[CharacterCodes2["d"] = 100] = "d";
      CharacterCodes2[CharacterCodes2["e"] = 101] = "e";
      CharacterCodes2[CharacterCodes2["f"] = 102] = "f";
      CharacterCodes2[CharacterCodes2["g"] = 103] = "g";
      CharacterCodes2[CharacterCodes2["h"] = 104] = "h";
      CharacterCodes2[CharacterCodes2["i"] = 105] = "i";
      CharacterCodes2[CharacterCodes2["j"] = 106] = "j";
      CharacterCodes2[CharacterCodes2["k"] = 107] = "k";
      CharacterCodes2[CharacterCodes2["l"] = 108] = "l";
      CharacterCodes2[CharacterCodes2["m"] = 109] = "m";
      CharacterCodes2[CharacterCodes2["n"] = 110] = "n";
      CharacterCodes2[CharacterCodes2["o"] = 111] = "o";
      CharacterCodes2[CharacterCodes2["p"] = 112] = "p";
      CharacterCodes2[CharacterCodes2["q"] = 113] = "q";
      CharacterCodes2[CharacterCodes2["r"] = 114] = "r";
      CharacterCodes2[CharacterCodes2["s"] = 115] = "s";
      CharacterCodes2[CharacterCodes2["t"] = 116] = "t";
      CharacterCodes2[CharacterCodes2["u"] = 117] = "u";
      CharacterCodes2[CharacterCodes2["v"] = 118] = "v";
      CharacterCodes2[CharacterCodes2["w"] = 119] = "w";
      CharacterCodes2[CharacterCodes2["x"] = 120] = "x";
      CharacterCodes2[CharacterCodes2["y"] = 121] = "y";
      CharacterCodes2[CharacterCodes2["z"] = 122] = "z";
      CharacterCodes2[CharacterCodes2["A"] = 65] = "A";
      CharacterCodes2[CharacterCodes2["B"] = 66] = "B";
      CharacterCodes2[CharacterCodes2["C"] = 67] = "C";
      CharacterCodes2[CharacterCodes2["D"] = 68] = "D";
      CharacterCodes2[CharacterCodes2["E"] = 69] = "E";
      CharacterCodes2[CharacterCodes2["F"] = 70] = "F";
      CharacterCodes2[CharacterCodes2["G"] = 71] = "G";
      CharacterCodes2[CharacterCodes2["H"] = 72] = "H";
      CharacterCodes2[CharacterCodes2["I"] = 73] = "I";
      CharacterCodes2[CharacterCodes2["J"] = 74] = "J";
      CharacterCodes2[CharacterCodes2["K"] = 75] = "K";
      CharacterCodes2[CharacterCodes2["L"] = 76] = "L";
      CharacterCodes2[CharacterCodes2["M"] = 77] = "M";
      CharacterCodes2[CharacterCodes2["N"] = 78] = "N";
      CharacterCodes2[CharacterCodes2["O"] = 79] = "O";
      CharacterCodes2[CharacterCodes2["P"] = 80] = "P";
      CharacterCodes2[CharacterCodes2["Q"] = 81] = "Q";
      CharacterCodes2[CharacterCodes2["R"] = 82] = "R";
      CharacterCodes2[CharacterCodes2["S"] = 83] = "S";
      CharacterCodes2[CharacterCodes2["T"] = 84] = "T";
      CharacterCodes2[CharacterCodes2["U"] = 85] = "U";
      CharacterCodes2[CharacterCodes2["V"] = 86] = "V";
      CharacterCodes2[CharacterCodes2["W"] = 87] = "W";
      CharacterCodes2[CharacterCodes2["X"] = 88] = "X";
      CharacterCodes2[CharacterCodes2["Y"] = 89] = "Y";
      CharacterCodes2[CharacterCodes2["Z"] = 90] = "Z";
      CharacterCodes2[CharacterCodes2["asterisk"] = 42] = "asterisk";
      CharacterCodes2[CharacterCodes2["backslash"] = 92] = "backslash";
      CharacterCodes2[CharacterCodes2["closeBrace"] = 125] = "closeBrace";
      CharacterCodes2[CharacterCodes2["closeBracket"] = 93] = "closeBracket";
      CharacterCodes2[CharacterCodes2["colon"] = 58] = "colon";
      CharacterCodes2[CharacterCodes2["comma"] = 44] = "comma";
      CharacterCodes2[CharacterCodes2["dot"] = 46] = "dot";
      CharacterCodes2[CharacterCodes2["doubleQuote"] = 34] = "doubleQuote";
      CharacterCodes2[CharacterCodes2["minus"] = 45] = "minus";
      CharacterCodes2[CharacterCodes2["openBrace"] = 123] = "openBrace";
      CharacterCodes2[CharacterCodes2["openBracket"] = 91] = "openBracket";
      CharacterCodes2[CharacterCodes2["plus"] = 43] = "plus";
      CharacterCodes2[CharacterCodes2["slash"] = 47] = "slash";
      CharacterCodes2[CharacterCodes2["formFeed"] = 12] = "formFeed";
      CharacterCodes2[CharacterCodes2["tab"] = 9] = "tab";
    })(CharacterCodes || (CharacterCodes = {}));
  }
});

// node_modules/jsonc-parser/lib/esm/impl/string-intern.js
var cachedSpaces, maxCachedValues, cachedBreakLinesWithSpaces, supportedEols;
var init_string_intern = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/string-intern.js"() {
    cachedSpaces = new Array(20).fill(0).map((_, index2) => {
      return " ".repeat(index2);
    });
    maxCachedValues = 200;
    cachedBreakLinesWithSpaces = {
      " ": {
        "\n": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\n" + " ".repeat(index2);
        }),
        "\r": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\r" + " ".repeat(index2);
        }),
        "\r\n": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\r\n" + " ".repeat(index2);
        })
      },
      "	": {
        "\n": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\n" + "	".repeat(index2);
        }),
        "\r": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\r" + "	".repeat(index2);
        }),
        "\r\n": new Array(maxCachedValues).fill(0).map((_, index2) => {
          return "\r\n" + "	".repeat(index2);
        })
      }
    };
    supportedEols = ["\n", "\r", "\r\n"];
  }
});

// node_modules/jsonc-parser/lib/esm/impl/format.js
function format(documentText, range, options2) {
  let initialIndentLevel;
  let formatText;
  let formatTextStart;
  let rangeStart;
  let rangeEnd;
  if (range) {
    rangeStart = range.offset;
    rangeEnd = rangeStart + range.length;
    formatTextStart = rangeStart;
    while (formatTextStart > 0 && !isEOL(documentText, formatTextStart - 1)) {
      formatTextStart--;
    }
    let endOffset = rangeEnd;
    while (endOffset < documentText.length && !isEOL(documentText, endOffset)) {
      endOffset++;
    }
    formatText = documentText.substring(formatTextStart, endOffset);
    initialIndentLevel = computeIndentLevel(formatText, options2);
  } else {
    formatText = documentText;
    initialIndentLevel = 0;
    formatTextStart = 0;
    rangeStart = 0;
    rangeEnd = documentText.length;
  }
  const eol = getEOL(options2, documentText);
  const eolFastPathSupported = supportedEols.includes(eol);
  let numberLineBreaks = 0;
  let indentLevel = 0;
  let indentValue;
  if (options2.insertSpaces) {
    indentValue = cachedSpaces[options2.tabSize || 4] ?? repeat(cachedSpaces[1], options2.tabSize || 4);
  } else {
    indentValue = "	";
  }
  const indentType = indentValue === "	" ? "	" : " ";
  let scanner = createScanner(formatText, false);
  let hasError = false;
  function newLinesAndIndent() {
    if (numberLineBreaks > 1) {
      return repeat(eol, numberLineBreaks) + repeat(indentValue, initialIndentLevel + indentLevel);
    }
    const amountOfSpaces = indentValue.length * (initialIndentLevel + indentLevel);
    if (!eolFastPathSupported || amountOfSpaces > cachedBreakLinesWithSpaces[indentType][eol].length) {
      return eol + repeat(indentValue, initialIndentLevel + indentLevel);
    }
    if (amountOfSpaces <= 0) {
      return eol;
    }
    return cachedBreakLinesWithSpaces[indentType][eol][amountOfSpaces];
  }
  function scanNext() {
    let token = scanner.scan();
    numberLineBreaks = 0;
    while (token === 15 || token === 14) {
      if (token === 14 && options2.keepLines) {
        numberLineBreaks += 1;
      } else if (token === 14) {
        numberLineBreaks = 1;
      }
      token = scanner.scan();
    }
    hasError = token === 16 || scanner.getTokenError() !== 0;
    return token;
  }
  const editOperations = [];
  function addEdit(text, startOffset, endOffset) {
    if (!hasError && (!range || startOffset < rangeEnd && endOffset > rangeStart) && documentText.substring(startOffset, endOffset) !== text) {
      editOperations.push({ offset: startOffset, length: endOffset - startOffset, content: text });
    }
  }
  let firstToken = scanNext();
  if (options2.keepLines && numberLineBreaks > 0) {
    addEdit(repeat(eol, numberLineBreaks), 0, 0);
  }
  if (firstToken !== 17) {
    let firstTokenStart = scanner.getTokenOffset() + formatTextStart;
    let initialIndent = indentValue.length * initialIndentLevel < 20 && options2.insertSpaces ? cachedSpaces[indentValue.length * initialIndentLevel] : repeat(indentValue, initialIndentLevel);
    addEdit(initialIndent, formatTextStart, firstTokenStart);
  }
  while (firstToken !== 17) {
    let firstTokenEnd = scanner.getTokenOffset() + scanner.getTokenLength() + formatTextStart;
    let secondToken = scanNext();
    let replaceContent = "";
    let needsLineBreak = false;
    while (numberLineBreaks === 0 && (secondToken === 12 || secondToken === 13)) {
      let commentTokenStart = scanner.getTokenOffset() + formatTextStart;
      addEdit(cachedSpaces[1], firstTokenEnd, commentTokenStart);
      firstTokenEnd = scanner.getTokenOffset() + scanner.getTokenLength() + formatTextStart;
      needsLineBreak = secondToken === 12;
      replaceContent = needsLineBreak ? newLinesAndIndent() : "";
      secondToken = scanNext();
    }
    if (secondToken === 2) {
      if (firstToken !== 1) {
        indentLevel--;
      }
      ;
      if (options2.keepLines && numberLineBreaks > 0 || !options2.keepLines && firstToken !== 1) {
        replaceContent = newLinesAndIndent();
      } else if (options2.keepLines) {
        replaceContent = cachedSpaces[1];
      }
    } else if (secondToken === 4) {
      if (firstToken !== 3) {
        indentLevel--;
      }
      ;
      if (options2.keepLines && numberLineBreaks > 0 || !options2.keepLines && firstToken !== 3) {
        replaceContent = newLinesAndIndent();
      } else if (options2.keepLines) {
        replaceContent = cachedSpaces[1];
      }
    } else {
      switch (firstToken) {
        case 3:
        case 1:
          indentLevel++;
          if (options2.keepLines && numberLineBreaks > 0 || !options2.keepLines) {
            replaceContent = newLinesAndIndent();
          } else {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 5:
          if (options2.keepLines && numberLineBreaks > 0 || !options2.keepLines) {
            replaceContent = newLinesAndIndent();
          } else {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 12:
          replaceContent = newLinesAndIndent();
          break;
        case 13:
          if (numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (!needsLineBreak) {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 6:
          if (options2.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (!needsLineBreak) {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 10:
          if (options2.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (secondToken === 6 && !needsLineBreak) {
            replaceContent = "";
          }
          break;
        case 7:
        case 8:
        case 9:
        case 11:
        case 2:
        case 4:
          if (options2.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else {
            if ((secondToken === 12 || secondToken === 13) && !needsLineBreak) {
              replaceContent = cachedSpaces[1];
            } else if (secondToken !== 5 && secondToken !== 17) {
              hasError = true;
            }
          }
          break;
        case 16:
          hasError = true;
          break;
      }
      if (numberLineBreaks > 0 && (secondToken === 12 || secondToken === 13)) {
        replaceContent = newLinesAndIndent();
      }
    }
    if (secondToken === 17) {
      if (options2.keepLines && numberLineBreaks > 0) {
        replaceContent = newLinesAndIndent();
      } else {
        replaceContent = options2.insertFinalNewline ? eol : "";
      }
    }
    const secondTokenStart = scanner.getTokenOffset() + formatTextStart;
    addEdit(replaceContent, firstTokenEnd, secondTokenStart);
    firstToken = secondToken;
  }
  return editOperations;
}
function repeat(s, count3) {
  let result = "";
  for (let i = 0; i < count3; i++) {
    result += s;
  }
  return result;
}
function computeIndentLevel(content2, options2) {
  let i = 0;
  let nChars = 0;
  const tabSize = options2.tabSize || 4;
  while (i < content2.length) {
    let ch = content2.charAt(i);
    if (ch === cachedSpaces[1]) {
      nChars++;
    } else if (ch === "	") {
      nChars += tabSize;
    } else {
      break;
    }
    i++;
  }
  return Math.floor(nChars / tabSize);
}
function getEOL(options2, text) {
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === "\r") {
      if (i + 1 < text.length && text.charAt(i + 1) === "\n") {
        return "\r\n";
      }
      return "\r";
    } else if (ch === "\n") {
      return "\n";
    }
  }
  return options2 && options2.eol || "\n";
}
function isEOL(text, offset) {
  return "\r\n".indexOf(text.charAt(offset)) !== -1;
}
var init_format = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/format.js"() {
    "use strict";
    init_scanner();
    init_string_intern();
  }
});

// node_modules/jsonc-parser/lib/esm/impl/parser.js
function getLocation(text, position) {
  const segments = [];
  const earlyReturnException = new Object();
  let previousNode = void 0;
  const previousNodeInst = {
    value: {},
    offset: 0,
    length: 0,
    type: "object",
    parent: void 0
  };
  let isAtPropertyKey = false;
  function setPreviousNode(value, offset, length, type) {
    previousNodeInst.value = value;
    previousNodeInst.offset = offset;
    previousNodeInst.length = length;
    previousNodeInst.type = type;
    previousNodeInst.colonOffset = void 0;
    previousNode = previousNodeInst;
  }
  try {
    visit(text, {
      onObjectBegin: (offset, length) => {
        if (position <= offset) {
          throw earlyReturnException;
        }
        previousNode = void 0;
        isAtPropertyKey = position > offset;
        segments.push("");
      },
      onObjectProperty: (name, offset, length) => {
        if (position < offset) {
          throw earlyReturnException;
        }
        setPreviousNode(name, offset, length, "property");
        segments[segments.length - 1] = name;
        if (position <= offset + length) {
          throw earlyReturnException;
        }
      },
      onObjectEnd: (offset, length) => {
        if (position <= offset) {
          throw earlyReturnException;
        }
        previousNode = void 0;
        segments.pop();
      },
      onArrayBegin: (offset, length) => {
        if (position <= offset) {
          throw earlyReturnException;
        }
        previousNode = void 0;
        segments.push(0);
      },
      onArrayEnd: (offset, length) => {
        if (position <= offset) {
          throw earlyReturnException;
        }
        previousNode = void 0;
        segments.pop();
      },
      onLiteralValue: (value, offset, length) => {
        if (position < offset) {
          throw earlyReturnException;
        }
        setPreviousNode(value, offset, length, getNodeType(value));
        if (position <= offset + length) {
          throw earlyReturnException;
        }
      },
      onSeparator: (sep5, offset, length) => {
        if (position <= offset) {
          throw earlyReturnException;
        }
        if (sep5 === ":" && previousNode && previousNode.type === "property") {
          previousNode.colonOffset = offset;
          isAtPropertyKey = false;
          previousNode = void 0;
        } else if (sep5 === ",") {
          const last = segments[segments.length - 1];
          if (typeof last === "number") {
            segments[segments.length - 1] = last + 1;
          } else {
            isAtPropertyKey = true;
            segments[segments.length - 1] = "";
          }
          previousNode = void 0;
        }
      }
    });
  } catch (e) {
    if (e !== earlyReturnException) {
      throw e;
    }
  }
  return {
    path: segments,
    previousNode,
    isAtPropertyKey,
    matches: (pattern) => {
      let k = 0;
      for (let i = 0; k < pattern.length && i < segments.length; i++) {
        if (pattern[k] === segments[i] || pattern[k] === "*") {
          k++;
        } else if (pattern[k] !== "**") {
          return false;
        }
      }
      return k === pattern.length;
    }
  };
}
function parse2(text, errors = [], options2 = ParseOptions.DEFAULT) {
  let currentProperty = null;
  let currentParent = [];
  const previousParents = [];
  function onValue(value) {
    if (Array.isArray(currentParent)) {
      currentParent.push(value);
    } else if (currentProperty !== null) {
      currentParent[currentProperty] = value;
    }
  }
  const visitor = {
    onObjectBegin: () => {
      const object3 = {};
      onValue(object3);
      previousParents.push(currentParent);
      currentParent = object3;
      currentProperty = null;
    },
    onObjectProperty: (name) => {
      currentProperty = name;
    },
    onObjectEnd: () => {
      currentParent = previousParents.pop();
    },
    onArrayBegin: () => {
      const array = [];
      onValue(array);
      previousParents.push(currentParent);
      currentParent = array;
      currentProperty = null;
    },
    onArrayEnd: () => {
      currentParent = previousParents.pop();
    },
    onLiteralValue: onValue,
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text, visitor, options2);
  return currentParent[0];
}
function parseTree(text, errors = [], options2 = ParseOptions.DEFAULT) {
  let currentParent = { type: "array", offset: -1, length: -1, children: [], parent: void 0 };
  function ensurePropertyComplete(endOffset) {
    if (currentParent.type === "property") {
      currentParent.length = endOffset - currentParent.offset;
      currentParent = currentParent.parent;
    }
  }
  function onValue(valueNode) {
    currentParent.children.push(valueNode);
    return valueNode;
  }
  const visitor = {
    onObjectBegin: (offset) => {
      currentParent = onValue({ type: "object", offset, length: -1, parent: currentParent, children: [] });
    },
    onObjectProperty: (name, offset, length) => {
      currentParent = onValue({ type: "property", offset, length: -1, parent: currentParent, children: [] });
      currentParent.children.push({ type: "string", value: name, offset, length, parent: currentParent });
    },
    onObjectEnd: (offset, length) => {
      ensurePropertyComplete(offset + length);
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onArrayBegin: (offset, length) => {
      currentParent = onValue({ type: "array", offset, length: -1, parent: currentParent, children: [] });
    },
    onArrayEnd: (offset, length) => {
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onLiteralValue: (value, offset, length) => {
      onValue({ type: getNodeType(value), offset, length, parent: currentParent, value });
      ensurePropertyComplete(offset + length);
    },
    onSeparator: (sep5, offset, length) => {
      if (currentParent.type === "property") {
        if (sep5 === ":") {
          currentParent.colonOffset = offset;
        } else if (sep5 === ",") {
          ensurePropertyComplete(offset);
        }
      }
    },
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text, visitor, options2);
  const result = currentParent.children[0];
  if (result) {
    delete result.parent;
  }
  return result;
}
function findNodeAtLocation(root, path) {
  if (!root) {
    return void 0;
  }
  let node = root;
  for (let segment of path) {
    if (typeof segment === "string") {
      if (node.type !== "object" || !Array.isArray(node.children)) {
        return void 0;
      }
      let found = false;
      for (const propertyNode of node.children) {
        if (Array.isArray(propertyNode.children) && propertyNode.children[0].value === segment && propertyNode.children.length === 2) {
          node = propertyNode.children[1];
          found = true;
          break;
        }
      }
      if (!found) {
        return void 0;
      }
    } else {
      const index2 = segment;
      if (node.type !== "array" || index2 < 0 || !Array.isArray(node.children) || index2 >= node.children.length) {
        return void 0;
      }
      node = node.children[index2];
    }
  }
  return node;
}
function getNodePath(node) {
  if (!node.parent || !node.parent.children) {
    return [];
  }
  const path = getNodePath(node.parent);
  if (node.parent.type === "property") {
    const key2 = node.parent.children[0].value;
    path.push(key2);
  } else if (node.parent.type === "array") {
    const index2 = node.parent.children.indexOf(node);
    if (index2 !== -1) {
      path.push(index2);
    }
  }
  return path;
}
function getNodeValue(node) {
  switch (node.type) {
    case "array":
      return node.children.map(getNodeValue);
    case "object":
      const obj = /* @__PURE__ */ Object.create(null);
      for (let prop of node.children) {
        const valueNode = prop.children[1];
        if (valueNode) {
          obj[prop.children[0].value] = getNodeValue(valueNode);
        }
      }
      return obj;
    case "null":
    case "string":
    case "number":
    case "boolean":
      return node.value;
    default:
      return void 0;
  }
}
function contains(node, offset, includeRightBound = false) {
  return offset >= node.offset && offset < node.offset + node.length || includeRightBound && offset === node.offset + node.length;
}
function findNodeAtOffset(node, offset, includeRightBound = false) {
  if (contains(node, offset, includeRightBound)) {
    const children = node.children;
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length && children[i].offset <= offset; i++) {
        const item = findNodeAtOffset(children[i], offset, includeRightBound);
        if (item) {
          return item;
        }
      }
    }
    return node;
  }
  return void 0;
}
function visit(text, visitor, options2 = ParseOptions.DEFAULT) {
  const _scanner = createScanner(text, false);
  const _jsonPath = [];
  let suppressedCallbacks = 0;
  function toNoArgVisit(visitFunction) {
    return visitFunction ? () => suppressedCallbacks === 0 && visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisit(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisitWithPath(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) : () => true;
  }
  function toBeginVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks++;
      } else {
        let cbReturn = visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice());
        if (cbReturn === false) {
          suppressedCallbacks = 1;
        }
      }
    } : () => true;
  }
  function toEndVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks--;
      }
      if (suppressedCallbacks === 0) {
        visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter());
      }
    } : () => true;
  }
  const onObjectBegin = toBeginVisit(visitor.onObjectBegin), onObjectProperty = toOneArgVisitWithPath(visitor.onObjectProperty), onObjectEnd = toEndVisit(visitor.onObjectEnd), onArrayBegin = toBeginVisit(visitor.onArrayBegin), onArrayEnd = toEndVisit(visitor.onArrayEnd), onLiteralValue = toOneArgVisitWithPath(visitor.onLiteralValue), onSeparator = toOneArgVisit(visitor.onSeparator), onComment = toNoArgVisit(visitor.onComment), onError = toOneArgVisit(visitor.onError);
  const disallowComments = options2 && options2.disallowComments;
  const allowTrailingComma = options2 && options2.allowTrailingComma;
  function scanNext() {
    while (true) {
      const token = _scanner.scan();
      switch (_scanner.getTokenError()) {
        case 4:
          handleError(
            14
            /* ParseErrorCode.InvalidUnicode */
          );
          break;
        case 5:
          handleError(
            15
            /* ParseErrorCode.InvalidEscapeCharacter */
          );
          break;
        case 3:
          handleError(
            13
            /* ParseErrorCode.UnexpectedEndOfNumber */
          );
          break;
        case 1:
          if (!disallowComments) {
            handleError(
              11
              /* ParseErrorCode.UnexpectedEndOfComment */
            );
          }
          break;
        case 2:
          handleError(
            12
            /* ParseErrorCode.UnexpectedEndOfString */
          );
          break;
        case 6:
          handleError(
            16
            /* ParseErrorCode.InvalidCharacter */
          );
          break;
      }
      switch (token) {
        case 12:
        case 13:
          if (disallowComments) {
            handleError(
              10
              /* ParseErrorCode.InvalidCommentToken */
            );
          } else {
            onComment();
          }
          break;
        case 16:
          handleError(
            1
            /* ParseErrorCode.InvalidSymbol */
          );
          break;
        case 15:
        case 14:
          break;
        default:
          return token;
      }
    }
  }
  function handleError(error, skipUntilAfter = [], skipUntil = []) {
    onError(error);
    if (skipUntilAfter.length + skipUntil.length > 0) {
      let token = _scanner.getToken();
      while (token !== 17) {
        if (skipUntilAfter.indexOf(token) !== -1) {
          scanNext();
          break;
        } else if (skipUntil.indexOf(token) !== -1) {
          break;
        }
        token = scanNext();
      }
    }
  }
  function parseString2(isValue) {
    const value = _scanner.getTokenValue();
    if (isValue) {
      onLiteralValue(value);
    } else {
      onObjectProperty(value);
      _jsonPath.push(value);
    }
    scanNext();
    return true;
  }
  function parseLiteral() {
    switch (_scanner.getToken()) {
      case 11:
        const tokenValue = _scanner.getTokenValue();
        let value = Number(tokenValue);
        if (isNaN(value)) {
          handleError(
            2
            /* ParseErrorCode.InvalidNumberFormat */
          );
          value = 0;
        }
        onLiteralValue(value);
        break;
      case 7:
        onLiteralValue(null);
        break;
      case 8:
        onLiteralValue(true);
        break;
      case 9:
        onLiteralValue(false);
        break;
      default:
        return false;
    }
    scanNext();
    return true;
  }
  function parseProperty() {
    if (_scanner.getToken() !== 10) {
      handleError(3, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
      return false;
    }
    parseString2(false);
    if (_scanner.getToken() === 6) {
      onSeparator(":");
      scanNext();
      if (!parseValue()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
    } else {
      handleError(5, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
    }
    _jsonPath.pop();
    return true;
  }
  function parseObject() {
    onObjectBegin();
    scanNext();
    let needsComma = false;
    while (_scanner.getToken() !== 2 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 2 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (!parseProperty()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onObjectEnd();
    if (_scanner.getToken() !== 2) {
      handleError(7, [
        2
        /* SyntaxKind.CloseBraceToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseArray2() {
    onArrayBegin();
    scanNext();
    let isFirstElement = true;
    let needsComma = false;
    while (_scanner.getToken() !== 4 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 4 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (isFirstElement) {
        _jsonPath.push(0);
        isFirstElement = false;
      } else {
        _jsonPath[_jsonPath.length - 1]++;
      }
      if (!parseValue()) {
        handleError(4, [], [
          4,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onArrayEnd();
    if (!isFirstElement) {
      _jsonPath.pop();
    }
    if (_scanner.getToken() !== 4) {
      handleError(8, [
        4
        /* SyntaxKind.CloseBracketToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseValue() {
    switch (_scanner.getToken()) {
      case 3:
        return parseArray2();
      case 1:
        return parseObject();
      case 10:
        return parseString2(true);
      default:
        return parseLiteral();
    }
  }
  scanNext();
  if (_scanner.getToken() === 17) {
    if (options2.allowEmptyContent) {
      return true;
    }
    handleError(4, [], []);
    return false;
  }
  if (!parseValue()) {
    handleError(4, [], []);
    return false;
  }
  if (_scanner.getToken() !== 17) {
    handleError(9, [], []);
  }
  return true;
}
function stripComments(text, replaceCh) {
  let _scanner = createScanner(text), parts = [], kind, offset = 0, pos;
  do {
    pos = _scanner.getPosition();
    kind = _scanner.scan();
    switch (kind) {
      case 12:
      case 13:
      case 17:
        if (offset !== pos) {
          parts.push(text.substring(offset, pos));
        }
        if (replaceCh !== void 0) {
          parts.push(_scanner.getTokenValue().replace(/[^\r\n]/g, replaceCh));
        }
        offset = _scanner.getPosition();
        break;
    }
  } while (kind !== 17);
  return parts.join("");
}
function getNodeType(value) {
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "string":
      return "string";
    case "object": {
      if (!value) {
        return "null";
      } else if (Array.isArray(value)) {
        return "array";
      }
      return "object";
    }
    default:
      return "null";
  }
}
var ParseOptions;
var init_parser = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/parser.js"() {
    "use strict";
    init_scanner();
    (function(ParseOptions2) {
      ParseOptions2.DEFAULT = {
        allowTrailingComma: false
      };
    })(ParseOptions || (ParseOptions = {}));
  }
});

// node_modules/jsonc-parser/lib/esm/impl/edit.js
function setProperty(text, originalPath, value, options2) {
  const path = originalPath.slice();
  const errors = [];
  const root = parseTree(text, errors);
  let parent = void 0;
  let lastSegment = void 0;
  while (path.length > 0) {
    lastSegment = path.pop();
    parent = findNodeAtLocation(root, path);
    if (parent === void 0 && value !== void 0) {
      if (typeof lastSegment === "string") {
        value = { [lastSegment]: value };
      } else {
        value = [value];
      }
    } else {
      break;
    }
  }
  if (!parent) {
    if (value === void 0) {
      throw new Error("Can not delete in empty document");
    }
    return withFormatting(text, { offset: root ? root.offset : 0, length: root ? root.length : 0, content: JSON.stringify(value) }, options2);
  } else if (parent.type === "object" && typeof lastSegment === "string" && Array.isArray(parent.children)) {
    const existing = findNodeAtLocation(parent, [lastSegment]);
    if (existing !== void 0) {
      if (value === void 0) {
        if (!existing.parent) {
          throw new Error("Malformed AST");
        }
        const propertyIndex = parent.children.indexOf(existing.parent);
        let removeBegin;
        let removeEnd = existing.parent.offset + existing.parent.length;
        if (propertyIndex > 0) {
          let previous = parent.children[propertyIndex - 1];
          removeBegin = previous.offset + previous.length;
        } else {
          removeBegin = parent.offset + 1;
          if (parent.children.length > 1) {
            let next = parent.children[1];
            removeEnd = next.offset;
          }
        }
        return withFormatting(text, { offset: removeBegin, length: removeEnd - removeBegin, content: "" }, options2);
      } else {
        return withFormatting(text, { offset: existing.offset, length: existing.length, content: JSON.stringify(value) }, options2);
      }
    } else {
      if (value === void 0) {
        return [];
      }
      const newProperty = `${JSON.stringify(lastSegment)}: ${JSON.stringify(value)}`;
      const index2 = options2.getInsertionIndex ? options2.getInsertionIndex(parent.children.map((p) => p.children[0].value)) : parent.children.length;
      let edit3;
      if (index2 > 0) {
        let previous = parent.children[index2 - 1];
        edit3 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      } else if (parent.children.length === 0) {
        edit3 = { offset: parent.offset + 1, length: 0, content: newProperty };
      } else {
        edit3 = { offset: parent.offset + 1, length: 0, content: newProperty + "," };
      }
      return withFormatting(text, edit3, options2);
    }
  } else if (parent.type === "array" && typeof lastSegment === "number" && Array.isArray(parent.children)) {
    const insertIndex = lastSegment;
    if (insertIndex === -1) {
      const newProperty = `${JSON.stringify(value)}`;
      let edit3;
      if (parent.children.length === 0) {
        edit3 = { offset: parent.offset + 1, length: 0, content: newProperty };
      } else {
        const previous = parent.children[parent.children.length - 1];
        edit3 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      }
      return withFormatting(text, edit3, options2);
    } else if (value === void 0 && parent.children.length >= 0) {
      const removalIndex = lastSegment;
      const toRemove = parent.children[removalIndex];
      let edit3;
      if (parent.children.length === 1) {
        edit3 = { offset: parent.offset + 1, length: parent.length - 2, content: "" };
      } else if (parent.children.length - 1 === removalIndex) {
        let previous = parent.children[removalIndex - 1];
        let offset = previous.offset + previous.length;
        let parentEndOffset = parent.offset + parent.length;
        edit3 = { offset, length: parentEndOffset - 2 - offset, content: "" };
      } else {
        edit3 = { offset: toRemove.offset, length: parent.children[removalIndex + 1].offset - toRemove.offset, content: "" };
      }
      return withFormatting(text, edit3, options2);
    } else if (value !== void 0) {
      let edit3;
      const newProperty = `${JSON.stringify(value)}`;
      if (!options2.isArrayInsertion && parent.children.length > lastSegment) {
        const toModify = parent.children[lastSegment];
        edit3 = { offset: toModify.offset, length: toModify.length, content: newProperty };
      } else if (parent.children.length === 0 || lastSegment === 0) {
        edit3 = { offset: parent.offset + 1, length: 0, content: parent.children.length === 0 ? newProperty : newProperty + "," };
      } else {
        const index2 = lastSegment > parent.children.length ? parent.children.length : lastSegment;
        const previous = parent.children[index2 - 1];
        edit3 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      }
      return withFormatting(text, edit3, options2);
    } else {
      throw new Error(`Can not ${value === void 0 ? "remove" : options2.isArrayInsertion ? "insert" : "modify"} Array index ${insertIndex} as length is not sufficient`);
    }
  } else {
    throw new Error(`Can not add ${typeof lastSegment !== "number" ? "index" : "property"} to parent of type ${parent.type}`);
  }
}
function withFormatting(text, edit3, options2) {
  if (!options2.formattingOptions) {
    return [edit3];
  }
  let newText = applyEdit(text, edit3);
  let begin = edit3.offset;
  let end = edit3.offset + edit3.content.length;
  if (edit3.length === 0 || edit3.content.length === 0) {
    while (begin > 0 && !isEOL(newText, begin - 1)) {
      begin--;
    }
    while (end < newText.length && !isEOL(newText, end)) {
      end++;
    }
  }
  const edits = format(newText, { offset: begin, length: end - begin }, { ...options2.formattingOptions, keepLines: false });
  for (let i = edits.length - 1; i >= 0; i--) {
    const edit4 = edits[i];
    newText = applyEdit(newText, edit4);
    begin = Math.min(begin, edit4.offset);
    end = Math.max(end, edit4.offset + edit4.length);
    end += edit4.content.length - edit4.length;
  }
  const editLength = text.length - (newText.length - end) - begin;
  return [{ offset: begin, length: editLength, content: newText.substring(begin, end) }];
}
function applyEdit(text, edit3) {
  return text.substring(0, edit3.offset) + edit3.content + text.substring(edit3.offset + edit3.length);
}
var init_edit = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/edit.js"() {
    "use strict";
    init_format();
    init_parser();
  }
});

// node_modules/jsonc-parser/lib/esm/main.js
var main_exports = {};
__export(main_exports, {
  ParseErrorCode: () => ParseErrorCode,
  ScanError: () => ScanError,
  SyntaxKind: () => SyntaxKind,
  applyEdits: () => applyEdits,
  createScanner: () => createScanner2,
  findNodeAtLocation: () => findNodeAtLocation2,
  findNodeAtOffset: () => findNodeAtOffset2,
  format: () => format2,
  getLocation: () => getLocation2,
  getNodePath: () => getNodePath2,
  getNodeValue: () => getNodeValue2,
  modify: () => modify,
  parse: () => parse3,
  parseTree: () => parseTree2,
  printParseErrorCode: () => printParseErrorCode,
  stripComments: () => stripComments2,
  visit: () => visit2
});
function printParseErrorCode(code) {
  switch (code) {
    case 1:
      return "InvalidSymbol";
    case 2:
      return "InvalidNumberFormat";
    case 3:
      return "PropertyNameExpected";
    case 4:
      return "ValueExpected";
    case 5:
      return "ColonExpected";
    case 6:
      return "CommaExpected";
    case 7:
      return "CloseBraceExpected";
    case 8:
      return "CloseBracketExpected";
    case 9:
      return "EndOfFileExpected";
    case 10:
      return "InvalidCommentToken";
    case 11:
      return "UnexpectedEndOfComment";
    case 12:
      return "UnexpectedEndOfString";
    case 13:
      return "UnexpectedEndOfNumber";
    case 14:
      return "InvalidUnicode";
    case 15:
      return "InvalidEscapeCharacter";
    case 16:
      return "InvalidCharacter";
  }
  return "<unknown ParseErrorCode>";
}
function format2(documentText, range, options2) {
  return format(documentText, range, options2);
}
function modify(text, path, value, options2) {
  return setProperty(text, path, value, options2);
}
function applyEdits(text, edits) {
  let sortedEdits = edits.slice(0).sort((a, b) => {
    const diff = a.offset - b.offset;
    if (diff === 0) {
      return a.length - b.length;
    }
    return diff;
  });
  let lastModifiedOffset = text.length;
  for (let i = sortedEdits.length - 1; i >= 0; i--) {
    let e = sortedEdits[i];
    if (e.offset + e.length <= lastModifiedOffset) {
      text = applyEdit(text, e);
    } else {
      throw new Error("Overlapping edit");
    }
    lastModifiedOffset = e.offset;
  }
  return text;
}
var createScanner2, ScanError, SyntaxKind, getLocation2, parse3, parseTree2, findNodeAtLocation2, findNodeAtOffset2, getNodePath2, getNodeValue2, visit2, stripComments2, ParseErrorCode;
var init_main = __esm({
  "node_modules/jsonc-parser/lib/esm/main.js"() {
    "use strict";
    init_format();
    init_edit();
    init_scanner();
    init_parser();
    createScanner2 = createScanner;
    (function(ScanError2) {
      ScanError2[ScanError2["None"] = 0] = "None";
      ScanError2[ScanError2["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
      ScanError2[ScanError2["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
      ScanError2[ScanError2["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
      ScanError2[ScanError2["InvalidUnicode"] = 4] = "InvalidUnicode";
      ScanError2[ScanError2["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
      ScanError2[ScanError2["InvalidCharacter"] = 6] = "InvalidCharacter";
    })(ScanError || (ScanError = {}));
    (function(SyntaxKind2) {
      SyntaxKind2[SyntaxKind2["OpenBraceToken"] = 1] = "OpenBraceToken";
      SyntaxKind2[SyntaxKind2["CloseBraceToken"] = 2] = "CloseBraceToken";
      SyntaxKind2[SyntaxKind2["OpenBracketToken"] = 3] = "OpenBracketToken";
      SyntaxKind2[SyntaxKind2["CloseBracketToken"] = 4] = "CloseBracketToken";
      SyntaxKind2[SyntaxKind2["CommaToken"] = 5] = "CommaToken";
      SyntaxKind2[SyntaxKind2["ColonToken"] = 6] = "ColonToken";
      SyntaxKind2[SyntaxKind2["NullKeyword"] = 7] = "NullKeyword";
      SyntaxKind2[SyntaxKind2["TrueKeyword"] = 8] = "TrueKeyword";
      SyntaxKind2[SyntaxKind2["FalseKeyword"] = 9] = "FalseKeyword";
      SyntaxKind2[SyntaxKind2["StringLiteral"] = 10] = "StringLiteral";
      SyntaxKind2[SyntaxKind2["NumericLiteral"] = 11] = "NumericLiteral";
      SyntaxKind2[SyntaxKind2["LineCommentTrivia"] = 12] = "LineCommentTrivia";
      SyntaxKind2[SyntaxKind2["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
      SyntaxKind2[SyntaxKind2["LineBreakTrivia"] = 14] = "LineBreakTrivia";
      SyntaxKind2[SyntaxKind2["Trivia"] = 15] = "Trivia";
      SyntaxKind2[SyntaxKind2["Unknown"] = 16] = "Unknown";
      SyntaxKind2[SyntaxKind2["EOF"] = 17] = "EOF";
    })(SyntaxKind || (SyntaxKind = {}));
    getLocation2 = getLocation;
    parse3 = parse2;
    parseTree2 = parseTree;
    findNodeAtLocation2 = findNodeAtLocation;
    findNodeAtOffset2 = findNodeAtOffset;
    getNodePath2 = getNodePath;
    getNodeValue2 = getNodeValue;
    visit2 = visit;
    stripComments2 = stripComments;
    (function(ParseErrorCode2) {
      ParseErrorCode2[ParseErrorCode2["InvalidSymbol"] = 1] = "InvalidSymbol";
      ParseErrorCode2[ParseErrorCode2["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
      ParseErrorCode2[ParseErrorCode2["PropertyNameExpected"] = 3] = "PropertyNameExpected";
      ParseErrorCode2[ParseErrorCode2["ValueExpected"] = 4] = "ValueExpected";
      ParseErrorCode2[ParseErrorCode2["ColonExpected"] = 5] = "ColonExpected";
      ParseErrorCode2[ParseErrorCode2["CommaExpected"] = 6] = "CommaExpected";
      ParseErrorCode2[ParseErrorCode2["CloseBraceExpected"] = 7] = "CloseBraceExpected";
      ParseErrorCode2[ParseErrorCode2["CloseBracketExpected"] = 8] = "CloseBracketExpected";
      ParseErrorCode2[ParseErrorCode2["EndOfFileExpected"] = 9] = "EndOfFileExpected";
      ParseErrorCode2[ParseErrorCode2["InvalidCommentToken"] = 10] = "InvalidCommentToken";
      ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
      ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
      ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
      ParseErrorCode2[ParseErrorCode2["InvalidUnicode"] = 14] = "InvalidUnicode";
      ParseErrorCode2[ParseErrorCode2["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
      ParseErrorCode2[ParseErrorCode2["InvalidCharacter"] = 16] = "InvalidCharacter";
    })(ParseErrorCode || (ParseErrorCode = {}));
  }
});

// node_modules/smol-toml/dist/error.js
function getLineColFromPtr(string, ptr) {
  let lines = string.slice(0, ptr).split(/\r?\n/);
  return [lines.length, lines.pop().length + 1];
}
function makeCodeBlock(string, line, column) {
  let lines = string.split(/\r?\n/);
  let codeblock = "";
  let numberLen = (Math.log10(line + 1) | 0) + 1;
  for (let i = line - 1; i <= line + 1; i++) {
    let l = lines[i - 1];
    if (!l)
      continue;
    codeblock += i.toString().padEnd(numberLen, " ");
    codeblock += ":  ";
    codeblock += l;
    codeblock += "\n";
    if (i === line) {
      codeblock += " ".repeat(numberLen + column + 2);
      codeblock += "^\n";
    }
  }
  return codeblock;
}
var TomlError;
var init_error = __esm({
  "node_modules/smol-toml/dist/error.js"() {
    TomlError = class _TomlError extends Error {
      line;
      column;
      codeblock;
      constructor(message, options2) {
        const [line, column] = getLineColFromPtr(options2.toml, options2.ptr);
        const codeblock = makeCodeBlock(options2.toml, line, column);
        super(`Invalid TOML document: ${message}

${codeblock}`, options2);
        this.line = line;
        this.column = column;
        this.codeblock = codeblock;
      }
      /** @internal */
      static x(message, ctx, ptr) {
        throw new _TomlError(message, { toml: ctx.s, ptr: ptr ?? ctx.p });
      }
    };
  }
});

// node_modules/smol-toml/dist/primitive.js
function parseString(ctx) {
  let startPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p++);
  let first = c;
  let isLiteral = c === 39;
  let isMultiline = c === ctx.s.charCodeAt(ctx.p) && c === ctx.s.charCodeAt(ctx.p + 1);
  if (isMultiline) {
    if ((c = ctx.s.charCodeAt(ctx.p += 2)) === 10)
      ctx.p++;
    else if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)
      ctx.p += 2;
  }
  let parsed = "";
  let sliceStart = ctx.p;
  let state2 = 0;
  for (; ctx.p < ctx.s.length; ctx.p++) {
    c = ctx.s.charCodeAt(ctx.p);
    if (isMultiline && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)) {
      state2 = state2 && 3;
    } else if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in strings", ctx);
    } else if ((!state2 || state2 === 3) && c === first && (!isMultiline || ctx.s.charCodeAt(ctx.p + 1) === first && ctx.s.charCodeAt(ctx.p + 2) === first)) {
      if (isMultiline) {
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
      }
      if (!state2) {
        let s = ctx.s.slice(sliceStart, ctx.p);
        parsed = parsed ? parsed + s : s;
      }
      ctx.p += isMultiline ? 3 : 1;
      return parsed;
    } else if (!state2) {
      if (!isLiteral && c === 92) {
        parsed += ctx.s.slice(sliceStart, sliceStart = ctx.p);
        state2 = 1;
      }
    } else if (state2 === 1) {
      if (c === 120 || c === 117 || c === 85) {
        let errPtr = ctx.p++ - 1;
        let value = 0;
        let len = c === 120 ? 2 : c === 117 ? 4 : 8;
        for (let j = 0; j < len; j++, ctx.p++) {
          let hex = ctx.s.charCodeAt(ctx.p);
          let digit = (
            /* 0-9 */
            hex >= 48 && hex <= 57 ? hex - 48 : (
              /* A-F */
              hex >= 65 && hex <= 70 ? hex - 65 + 10 : (
                /* a-f */
                hex >= 97 && hex <= 102 ? hex - 97 + 10 : -1
              )
            )
          );
          if (digit < 0)
            TomlError.x("invalid non-hex character in unicode escape", ctx);
          value = value << 4 | digit;
        }
        if (value < 0 || value > 1114111 || value >= 55296 && value <= 57343) {
          TomlError.x("invalid unicode escape", ctx, errPtr);
        }
        parsed += String.fromCodePoint(value);
        sliceStart = ctx.p--;
        state2 = 0;
      } else if (isMultiline && (c === 32 || c === 9)) {
        state2 = 2;
      } else {
        if (c === 98)
          parsed += "\b";
        else if (c === 116)
          parsed += "	";
        else if (c === 110)
          parsed += "\n";
        else if (c === 102)
          parsed += "\f";
        else if (c === 114)
          parsed += "\r";
        else if (c === 101)
          parsed += "\x1B";
        else if (c === 34)
          parsed += '"';
        else if (c === 92)
          parsed += "\\";
        else
          TomlError.x("unrecognised escape sequence", ctx);
        sliceStart = ctx.p + 1;
        state2 = 0;
      }
    } else if (c !== 32 && c !== 9) {
      if (state2 === 2)
        TomlError.x("invalid escape: only line-ending whitespace may be escaped", ctx, sliceStart);
      state2 = !isLiteral && c === 92 ? 1 : 0;
      sliceStart = ctx.p;
    }
  }
  TomlError.x("unfinished string", ctx, startPtr);
}
var init_primitive = __esm({
  "node_modules/smol-toml/dist/primitive.js"() {
    init_error();
  }
});

// node_modules/smol-toml/dist/date.js
var DATE_TIME_RE, TomlDate;
var init_date = __esm({
  "node_modules/smol-toml/dist/date.js"() {
    DATE_TIME_RE = /^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;
    TomlDate = class _TomlDate extends Date {
      #hasDate = false;
      #hasTime = false;
      #offset = null;
      constructor(date, fasttype, unsafeDelim) {
        let hasDate = true;
        let hasTime = true;
        let offset = "Z";
        let c;
        if (typeof date === "string") {
          if (fasttype)
            prep: {
              if (fasttype < 3) {
                if (+date.slice(11, 13) > 23) {
                  date = "";
                  break prep;
                }
                if (fasttype === 2) {
                  offset = null;
                  date += "Z";
                } else if ((c = date.charCodeAt(date.length - 1)) !== 90 && c !== 122) {
                  offset = date.slice(date.length - 6);
                }
                if (unsafeDelim)
                  date = date.slice(0, 10) + "T" + date.slice(11);
              } else if (fasttype === 4) {
                date = +date.slice(0, 2) > 23 ? "" : `0000-01-01T${date}Z`;
              }
              hasDate = fasttype !== 4;
              hasTime = fasttype !== 3;
            }
          else {
            let match = date.match(DATE_TIME_RE);
            if (match) {
              if (!match[1]) {
                hasDate = false;
                date = `0000-01-01T${date}`;
              }
              hasTime = !!match[2];
              hasTime && date[10] === " " && (date = date.replace(" ", "T"));
              if (match[2] && +match[2] > 23) {
                date = "";
              } else {
                offset = match[3] || null;
                if (!offset && hasTime)
                  date += "Z";
              }
            } else {
              date = "";
            }
          }
        }
        super(date);
        if (!isNaN(this.getTime())) {
          this.#hasDate = hasDate;
          this.#hasTime = hasTime;
          this.#offset = offset;
        }
      }
      isDateTime() {
        return this.#hasDate && this.#hasTime;
      }
      isLocal() {
        return !this.#hasDate || !this.#hasTime || !this.#offset;
      }
      isDate() {
        return this.#hasDate && !this.#hasTime;
      }
      isTime() {
        return this.#hasTime && !this.#hasDate;
      }
      isValid() {
        return this.#hasDate || this.#hasTime;
      }
      toISOString() {
        let iso = super.toISOString();
        if (this.isDate())
          return iso.slice(0, 10);
        if (this.isTime())
          return iso.slice(11, 23);
        if (this.#offset === null)
          return iso.slice(0, -1);
        if (this.#offset === "Z" || this.#offset === "z")
          return iso;
        let offset = +this.#offset.slice(1, 3) * 60 + +this.#offset.slice(4, 6);
        offset = this.#offset[0] === "-" ? offset : -offset;
        let offsetDate = new Date(this.getTime() - offset * 6e4);
        return offsetDate.toISOString().slice(0, -1) + this.#offset;
      }
      static wrapAsOffsetDateTime(jsDate, offset = "Z") {
        let date = new _TomlDate(jsDate);
        date.#offset = offset;
        return date;
      }
      static wrapAsLocalDateTime(jsDate) {
        let date = new _TomlDate(jsDate);
        date.#offset = null;
        return date;
      }
      static wrapAsLocalDate(jsDate) {
        let date = new _TomlDate(jsDate);
        date.#hasTime = false;
        date.#offset = null;
        return date;
      }
      static wrapAsLocalTime(jsDate) {
        let date = new _TomlDate(jsDate);
        date.#hasDate = false;
        date.#offset = null;
        return date;
      }
    };
  }
});

// node_modules/smol-toml/dist/extract.js
function isDigit2(char, base2 = 10) {
  return base2 === 16 ? char > 47 && char < 58 || char > 64 && char < 71 || char > 96 && char < 103 : char > 47 && char < 48 + base2;
}
function isEndOfValue(char, delim) {
  return char === 32 || char === 9 || char === 10 || char === 13 || // Structure end or next value delimiter
  delim && (char === delim || char === 44) || // Comment
  char === 35;
}
function extractValue(ctx, end) {
  let errPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p);
  if (c === 91 || c === 123) {
    ctx.d-- || TomlError.x("document contains excessively nested structures. aborting.", ctx);
    let value = c === 91 ? parseArray(ctx) : parseInlineTable(ctx);
    ctx.d++;
    return value;
  }
  if (c === 34 || c === 39) {
    return parseString(ctx);
  }
  if (c === 116) {
    if (ctx.s.charCodeAt(++ctx.p) !== 114 || ctx.s.charCodeAt(++ctx.p) !== 117 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, true;
  }
  if (c === 102) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 108 || ctx.s.charCodeAt(++ctx.p) !== 115 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, false;
  }
  if (c === 43 || c === 45) {
    return parseNumber(ctx, ctx.p, ctx.s.charCodeAt(++ctx.p), 44 - c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 4) === 45 && ctx.s.charCodeAt(ctx.p + 7) === 45) {
    return parseDate(ctx, c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 2) === 58) {
    return parseTime(ctx, c, end);
  }
  return parseNumber(ctx, ctx.p, c, 0, end);
}
function parseNumber(ctx, startPtr, startChr, sign, endChr) {
  let c = startChr;
  let state2 = 0;
  let hasUnderscores = false;
  if (c === 105) {
    if (ctx.s.charCodeAt(++ctx.p) !== 110 || ctx.s.charCodeAt(++ctx.p) !== 102)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, (sign || 1) / 0;
  }
  if (c === 110) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 110)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, NaN;
  }
  if (c === 48) {
    if (++ctx.p >= ctx.s.length || isEndOfValue(c = ctx.s.charCodeAt(ctx.p), endChr))
      return ctx.bi === true ? 0n : 0;
    if (!sign) {
      if (c === 120)
        return parseIntegerBaseN(ctx, startPtr, 16, endChr);
      else if (c === 98)
        return parseIntegerBaseN(ctx, startPtr, 2, endChr);
      else if (c === 111)
        return parseIntegerBaseN(ctx, startPtr, 8, endChr);
    }
    if (c === 46)
      state2 = 2;
    else if (c === 101 || c === 69)
      state2 = 4;
    else
      TomlError.x("illegal leading zero", ctx, startPtr);
  } else if (!isDigit2(c))
    TomlError.x("invalid value", ctx, startPtr);
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (!state2)
      state2 = 1;
    if (c === 95) {
      if (!(state2 & 1))
        TomlError.x("illegal underscore", ctx);
      state2 += 11;
      hasUnderscores = true;
    } else if (state2 === 1 && c === 46)
      state2 = 2;
    else if ((state2 === 1 || state2 === 3) && (c === 101 || c === 69))
      state2 = 4;
    else if (state2 === 4 && (c === 43 || c === 45)) {
      state2 = 6;
    } else if (!isDigit2(c))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (state2 > 9)
      state2 -= 11;
    else if (!(state2 & 1))
      state2++;
  }
  if (!state2) {
    let val = (startChr - 48) * (sign || 1);
    return ctx.bi === true ? BigInt(val) : val;
  }
  if (!(state2 & 1))
    TomlError.x("unfinished numeric value", ctx, startPtr);
  let str = ctx.s.slice(startPtr, ctx.p);
  if (hasUnderscores)
    str = str.replaceAll("_", "");
  return state2 > 1 ? parseFloat(str) : parseInteger(ctx, str, 10, startPtr);
}
function parseIntegerBaseN(ctx, startPtr, base2, endChr) {
  let c, underscore = 1;
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (c === 95) {
      if (underscore & 1)
        TomlError.x("illegal underscore", ctx);
      underscore = 3;
    } else if (!isDigit2(c, base2))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (underscore & 1)
      underscore--;
  }
  if (underscore & 1)
    TomlError.x("unfinished numeric value", ctx);
  let str = ctx.s.slice(startPtr + 2, ctx.p);
  if (underscore)
    str = str.replaceAll("_", "");
  return parseInteger(ctx, str, base2, startPtr);
}
function parseInteger(ctx, str, base2, startPtr) {
  if (ctx.bi !== true)
    int: {
      let val = parseInt(str, base2);
      if (!Number.isSafeInteger(val)) {
        if (ctx.bi)
          break int;
        TomlError.x("integer value cannot be represented losslessly", ctx, startPtr);
      }
      return val;
    }
  return base2 === 10 ? BigInt(str) : BigInt((base2 === 2 ? "0b" : base2 === 8 ? "0o" : "0x") + str);
}
function parseDate(ctx, c, endChr) {
  let startPtr = ctx.p++, unsafeSeparator;
  if (!isDigit2(c) || !isDigit2(ctx.s.charCodeAt(ctx.p++)) || !isDigit2(ctx.s.charCodeAt(ctx.p++)) || !isDigit2(ctx.s.charCodeAt(ctx.p++))) {
    return parseNumber(ctx, ctx.p = startPtr, c, 0, endChr);
  }
  ctx.p += 5;
  if (!isDigit2(ctx.s.charCodeAt(ctx.p++)))
    TomlError.x("invalid date-time: date part is malformed", ctx, startPtr);
  if (ctx.p >= ctx.s.length || ((c = ctx.s.charCodeAt(ctx.p)) !== 32 || (unsafeSeparator = true, !isDigit2(ctx.s.charCodeAt(ctx.p + 1)))) && c !== 84 && c !== 116) {
    let t2 = ctx.s.slice(startPtr, ctx.p);
    return readDate(ctx, t2, 3, false, startPtr);
  }
  if (ctx.s.charCodeAt(ctx.p += 3) !== 58)
    TomlError.x("invalid date-time: time part is malformed", ctx, startPtr);
  if (ctx.s.charCodeAt(ctx.p += 3) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit2(ctx.s.charCodeAt(++ctx.p)))
      ;
  if (c = ctx.s.charCodeAt(ctx.p)) {
    if (c === 90 || c === 122) {
      let t2 = ctx.s.slice(startPtr, ++ctx.p);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, "[+00:00]");
    }
    if (c === 43 || c === 45) {
      let t2 = ctx.s.slice(startPtr, ctx.p += 6);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, !ctx.ld && "[" + ctx.s.slice(ctx.p - 6, ctx.p) + "]");
    }
  }
  let t = ctx.s.slice(startPtr, ctx.p);
  return readDate(ctx, t, 2, unsafeSeparator, startPtr);
}
function parseTime(ctx, c, endChr) {
  let start = ctx.p;
  if (!isDigit2(c) || !isDigit2(ctx.s.charCodeAt(++ctx.p))) {
    return parseNumber(ctx, --ctx.p, c, 0, endChr);
  }
  if (ctx.s.charCodeAt(ctx.p += 4) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit2(ctx.s.charCodeAt(++ctx.p)))
      ;
  let t = ctx.s.slice(start, ctx.p);
  return readDate(ctx, t, 4, false, start);
}
function readDate(ctx, str, type, unsafeDelim, errPtr, temporalSuffix) {
  if (ctx.ld) {
    let date = new TomlDate(str, type, unsafeDelim);
    if (!date.isValid())
      TomlError.x("invalid date", ctx, errPtr);
    return date;
  }
  try {
    if (temporalSuffix)
      str += temporalSuffix;
    switch (type) {
      case 1:
        return Temporal.ZonedDateTime.from(str);
      case 2:
        return Temporal.PlainDateTime.from(str);
      case 3:
        return Temporal.PlainDate.from(str);
      case 4:
        return Temporal.PlainTime.from(str);
    }
  } catch (e) {
    TomlError.x(e instanceof Error ? e.message : "" + e, ctx, errPtr);
  }
}
var init_extract = __esm({
  "node_modules/smol-toml/dist/extract.js"() {
    init_primitive();
    init_struct();
    init_error();
    init_date();
  }
});

// node_modules/smol-toml/dist/util.js
function skipComment(ctx) {
  for (; ctx.p < ctx.s.length; ctx.p++) {
    let c = ctx.s.charCodeAt(ctx.p);
    if (c === 10)
      break;
    if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10) {
      ctx.p++;
      break;
    }
    if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in comments", ctx);
    }
  }
}
function skipVoid(ctx, banNewLines, banComments) {
  let c;
  while (ctx.p < ctx.s.length) {
    while (ctx.p < ctx.s.length && ((c = ctx.s.charCodeAt(ctx.p)) === 32 || c === 9 || !banNewLines && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)))
      ctx.p++;
    if (banComments || c !== 35)
      break;
    skipComment(ctx);
  }
}
var init_util = __esm({
  "node_modules/smol-toml/dist/util.js"() {
    init_error();
  }
});

// node_modules/smol-toml/dist/struct.js
function parseKey(ctx, end = 61) {
  let startPtr;
  let state2 = 0;
  let parsed = [];
  let sliceStart;
  let c = ctx.s.charCodeAt(startPtr = ctx.p);
  do {
    if (c === end) {
      if (!state2)
        TomlError.x("unexpected end of key", ctx);
      if (state2 === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      return ctx.p++, parsed;
    } else if (c === 46) {
      if (!state2)
        TomlError.x("illegal empty bare key", ctx);
      if (state2 === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      state2 = 0;
    } else if (!state2 && (c === 34 || c === 39)) {
      if (c === ctx.s.charCodeAt(ctx.p + 1) && c === ctx.s.charCodeAt(ctx.p + 2))
        TomlError.x("illegal quoted key: multiline strings are not allowed", ctx);
      parsed.push(parseString(ctx));
      state2 = 2;
      ctx.p--;
    } else if (c === 32 || c === 9) {
      if (state2 === 1) {
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
        state2 = 2;
      }
    } else if (state2 === 2 || c < 48 && c !== 45 || c > 57 && c < 65 || c > 90 && c < 97 && c !== 95 || c > 122) {
      TomlError.x("illegal character in key", ctx);
    } else if (!state2) {
      state2 = 1;
      sliceStart = ctx.p;
    }
  } while (c = ctx.s.charCodeAt(++ctx.p));
  TomlError.x("incomplete key-value: cannot find end of key", ctx, startPtr);
}
function parseInlineTable(ctx) {
  let startPtr = ctx.p++;
  let res = /* @__PURE__ */ Object.create(null);
  let seen = /* @__PURE__ */ new Set();
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 125) {
      ctx.p++;
      return res;
    }
    let k;
    let t = res;
    let hasOwn = false;
    let errPtr = ctx.p;
    let key2 = parseKey(ctx);
    for (let i = 0; i < key2.length; i++) {
      if (i)
        t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      k = key2[i];
      if ((hasOwn = Object.hasOwn(t, k)) && (typeof t[k] !== "object" || seen.has(t[k]))) {
        TomlError.x("trying to redefine an already defined value", ctx, errPtr);
      }
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor")) {
        t = ctx.uk !== 1 && TomlError.x("document contains an unsafe property", ctx, errPtr);
        break;
      }
      if (!hasOwn && unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
      }
    }
    if (hasOwn) {
      TomlError.x("trying to redefine an already defined value", ctx, errPtr);
    }
    skipVoid(ctx, true, true);
    let value = extractValue(
      ctx,
      125
      /* } */
    );
    if (t && typeof (t[k] = value) === "object")
      seen.add(value);
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 125) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished table", ctx, startPtr);
}
function parseArray(ctx) {
  let startPtr = ctx.p++;
  let res = [];
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 93) {
      ctx.p++;
      return res;
    }
    res.push(extractValue(
      ctx,
      93
      /* ] */
    ));
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 93) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished array", ctx, startPtr);
}
var init_struct = __esm({
  "node_modules/smol-toml/dist/struct.js"() {
    init_primitive();
    init_extract();
    init_util();
    init_error();
  }
});

// node_modules/smol-toml/dist/parse.js
function peekTable(ctx, key2, table, meta, type) {
  let t = table;
  let m = meta;
  let k;
  let hasOwn = false;
  let state2;
  for (let i = 0; i < key2.length; i++) {
    if (i) {
      t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      m = (state2 = m[k]).c;
      if (type === 0 && (state2.t === 1 || state2.t === 2)) {
        return null;
      }
      if (state2.t === 2) {
        let l = t.length - 1;
        t = t[l];
        m = m[l].c;
      }
    }
    k = key2[i];
    if ((hasOwn = Object.hasOwn(t, k)) && m[k]?.t === 0 && m[k]?.d) {
      return null;
    }
    if (!hasOwn) {
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor"))
        return false;
      if (unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
        Object.defineProperty(m, k, { enumerable: true, configurable: true, writable: true });
      }
      m[k] = {
        t: i < key2.length - 1 && type === 2 ? 3 : type,
        d: false,
        i: 0,
        c: /* @__PURE__ */ Object.create(null)
      };
    }
  }
  state2 = m[k];
  if (state2.t !== type && !(type === 1 && state2.t === 3)) {
    return null;
  }
  if (type === 2) {
    if (!state2.d) {
      state2.d = true;
      t[k] = [];
    }
    t[k].push(t = /* @__PURE__ */ Object.create(null));
    state2.c[state2.i++] = state2 = { t: 1, d: false, i: 0, c: /* @__PURE__ */ Object.create(null) };
  }
  if (state2.d) {
    return null;
  }
  state2.d = true;
  if (type === 1) {
    t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
  } else if (type === 0 && hasOwn) {
    return null;
  }
  return [k, t, state2.c];
}
function validateTablePeek(ctx, peek, ptr) {
  if (peek === null || ctx.uk === 2)
    TomlError.x(peek === null ? "trying to redefine an already defined table or value" : "document contains an unsafe property", ctx, ptr);
}
function parse4(toml, options2 = {}) {
  let ctx = {
    s: toml,
    p: 0,
    d: options2.maxDepth ?? 1e3,
    bi: options2.integersAsBigInt ?? false,
    ld: options2.useLegacyDate ?? true,
    uk: options2.unsafeKeyBehaviour === "throw" ? 2 : options2.unsafeKeyBehaviour === "drop" ? 1 : 0
  };
  let res = /* @__PURE__ */ Object.create(null);
  let meta = /* @__PURE__ */ Object.create(null);
  let tmp;
  let skipping = false;
  let tbl = res;
  let m = meta;
  if (toml.charCodeAt(0) === 65279)
    ctx.p++;
  skipVoid(ctx);
  while (ctx.p < toml.length) {
    if (toml.charCodeAt(ctx.p) === 91) {
      let isTableArray = toml.charCodeAt(++ctx.p) === 91;
      tmp = ctx.p += +isTableArray;
      skipping = false;
      let k = parseKey(
        ctx,
        93
        /* ] */
      );
      if (isTableArray) {
        if (toml.charCodeAt(ctx.p) !== 93) {
          TomlError.x("expected end of table array declaration", ctx);
        }
        ctx.p++;
      }
      let p = peekTable(
        ctx,
        k,
        res,
        meta,
        isTableArray ? 2 : 1
        /* Type.EXPLICIT */
      );
      if (!p) {
        validateTablePeek(ctx, p, tmp);
        skipping = true;
      } else {
        m = p[2];
        tbl = p[1];
      }
    } else {
      tmp = ctx.p;
      let k = parseKey(ctx);
      let p = peekTable(
        ctx,
        k,
        tbl,
        m,
        0
        /* Type.DOTTED */
      );
      if (!p && !skipping)
        validateTablePeek(ctx, p, tmp);
      skipVoid(ctx, true, true);
      let v = extractValue(ctx, void 0);
      if (p && !skipping)
        p[1][p[0]] = v;
    }
    skipVoid(ctx, true);
    if (ctx.p < toml.length && (tmp = toml.charCodeAt(ctx.p)) !== 10 && (tmp !== 13 || toml.charCodeAt(ctx.p + 1) !== 10)) {
      TomlError.x("each key-value declaration must be followed by an end-of-line", ctx);
    }
    skipVoid(ctx);
  }
  return res;
}
var init_parse = __esm({
  "node_modules/smol-toml/dist/parse.js"() {
    init_struct();
    init_extract();
    init_util();
    init_error();
  }
});

// node_modules/smol-toml/dist/stringify.js
var HAS_WELLFORMED;
var init_stringify = __esm({
  "node_modules/smol-toml/dist/stringify.js"() {
    HAS_WELLFORMED = !!"".isWellFormed;
  }
});

// node_modules/smol-toml/dist/index.js
var init_dist = __esm({
  "node_modules/smol-toml/dist/index.js"() {
    init_parse();
    init_stringify();
    init_date();
    init_error();
  }
});

// src/codemode-config.mjs
import { spawnSync as spawnSync8 } from "node:child_process";
import { createHash as createHash11, randomUUID as randomUUID4 } from "node:crypto";
import { accessSync as accessSync2, constants as constants2, existsSync as existsSync21, mkdirSync as mkdirSync14, readFileSync as readFileSync21, readdirSync as readdirSync9, realpathSync as realpathSync12, renameSync as renameSync9, rmSync as rmSync8, statSync as statSync13, writeFileSync as writeFileSync12 } from "node:fs";
import { homedir as homedir6 } from "node:os";
import { delimiter as delimiter2, dirname as dirname12, join as join23, resolve as resolve11 } from "node:path";
function hasPorter() {
  return (process.env.PATH ?? "").split(delimiter2).some((dir) => {
    try {
      accessSync2(join23(dir, process.platform === "win32" ? "mcporter.cmd" : "mcporter"), constants2.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}
function porter(args2) {
  const run3 = spawnSync8("mcporter", args2, { encoding: "utf8", timeout: 45e3, maxBuffer: 32 * 1024 * 1024 });
  if (run3.error?.code === "ENOENT") throw Error("mcporter is unavailable on PATH");
  if (run3.error || run3.status !== 0) throw Error("mcporter could not read the server configuration or schema");
  if (args2.includes("import") && run3.stdout.trim() === "No entries found.") return { entries: [] };
  return JSON.parse(run3.stdout);
}
function atomic(file, text, mode = 384) {
  const target2 = existsSync21(file) ? realpathSync12(file) : file;
  const tmp = target2 + ".sk-" + randomUUID4();
  try {
    writeFileSync12(tmp, text, { mode, flag: "wx" });
    renameSync9(tmp, target2);
  } finally {
    rmSync8(tmp, { force: true });
  }
}
function profiles() {
  const h = agentHomes();
  const claude2 = process.env.CLAUDE_CONFIG_DIR ? join23(h.claude, ".claude.json") : join23(homedir6(), ".claude.json");
  return [
    ["claude", claude2],
    ["codex", join23(h.codex, "config.toml")],
    ["cursor", join23(h.cursor, "mcp.json")],
    ["opencode", join23(h.opencode, "opencode.json")],
    ["opencode", join23(h.opencode, "opencode.jsonc")],
    ...process.env.OPENCODE_CONFIG ? [["opencode", resolve11(process.env.OPENCODE_CONFIG)]] : []
  ].filter(([, file], i, all) => existsSync21(file) && all.findIndex((row) => row[1] === file) === i);
}
function nativeEntries(kind, file) {
  const errors = [];
  const value = kind === "codex" ? parse4(read5(file)) : parse3(read5(file), errors, { allowTrailingComma: true });
  if (errors.length) throw Error(`invalid MCP configuration: ${file}`);
  const table = value?.[kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers"];
  const entries = [];
  for (const [name, raw] of Object.entries(table ?? {})) {
    if (!raw || typeof raw !== "object" || raw.enabled === false || raw.disabled === true) continue;
    const entry3 = { ...raw };
    if (Array.isArray(entry3.command)) [entry3.command, ...entry3.args] = entry3.command;
    if (entry3.environment) entry3.env = entry3.environment;
    if (entry3.cwd) entry3.cwd = resolve11(dirname12(file), entry3.cwd);
    entries.push({ name, entry: entry3 });
  }
  return entries;
}
function discover(source = "all", withPorter = hasPorter()) {
  const servers = new Map(source === "all" ? Object.entries(receipt().servers) : []);
  const imports = [];
  const origins = new Map([...servers.keys()].map((name) => [name, "sk"]));
  if (source !== "mcporter") for (const [kind, file] of profiles()) {
    if (source !== "all" && source !== "harness" && source !== kind) continue;
    const entries = withPorter ? porter(["config", "import", kind, "--path", file, "--json"]).entries : nativeEntries(kind, file);
    for (const { name, entry: entry3 } of entries) if (!servers.has(name)) {
      servers.set(name, entry3);
      origins.set(name, kind);
    }
    imports.push({ kind, file, entries });
  }
  if (source !== "all" && source !== "mcporter") return { servers, imports, origins };
  const legacy = join23(homedir6(), ".mcporter");
  const dirs = process.env.XDG_CONFIG_HOME ? [join23(process.env.XDG_CONFIG_HOME, "mcporter"), legacy] : [legacy];
  const homeFile = dirs.flatMap((dir) => ["mcporter.json", "mcporter.jsonc"].map((f) => join23(dir, f))).find(existsSync21);
  const project = layerFiles().find(([scope]) => scope === "repository");
  const files4 = process.env.MCPORTER_CONFIG ? [resolve11(process.env.MCPORTER_CONFIG)] : [.../* @__PURE__ */ new Set([homeFile, project && join23(dirname12(project[1]), "config/mcporter.json"), resolve11("config/mcporter.json")])];
  if (withPorter && !process.env.MCPORTER_CONFIG) {
    const current2 = porter(["config", "list", "--json"]).servers;
    for (const { name, source: provenance, transport: transport2, ...entry3 } of current2 ?? []) {
      servers.set(name, entry3);
      origins.set(name, "mcporter");
    }
  }
  for (const file of files4.filter((f) => f && existsSync21(f))) {
    if (withPorter) {
      const entries = porter(["--config", file, "config", "list", "--source", "local", "--json"]).servers;
      for (const { name, source: source2, transport: transport2, ...entry3 } of entries) {
        servers.set(name, entry3);
        origins.set(name, "mcporter");
      }
    } else {
      for (const { name, entry: entry3 } of nativeEntries("mcporter", file)) {
        servers.set(name, entry3);
        origins.set(name, "mcporter");
      }
    }
  }
  return { servers, imports, origins };
}
function taskSources() {
  const result = ["claude", "codex", "mcporter", "cursor", "opencode"];
  for (const entry3 of existsSync21(homedir6()) ? readdirSync9(homedir6(), { withFileTypes: true }) : []) {
    const m = /^\.(claude|codex)-([a-z0-9_-]+)$/i.exec(entry3.name);
    if (m && (entry3.isDirectory() || entry3.isSymbolicLink()) && existsSync21(join23(homedir6(), entry3.name, m[1] === "claude" ? ".claude.json" : "config.toml"))) result.push(m[1] + "@" + m[2]);
  }
  return result;
}
function taskServers(source, withPorter = hasPorter()) {
  if (!taskSources().includes(source)) throw Error("unknown MCP source " + source);
  const [kind, label] = source.split("@");
  if (!["claude", "codex"].includes(kind)) return discover(kind, withPorter).servers;
  const home = label ? join23(homedir6(), "." + kind + "-" + label) : agentHomes()[kind];
  const registry = kind === "codex" ? join23(home, "config.toml") : label || process.env.CLAUDE_CONFIG_DIR ? join23(home, ".claude.json") : join23(homedir6(), ".claude.json");
  const map = /* @__PURE__ */ new Map();
  if (existsSync21(registry)) {
    const raw = nativeEntries(kind, registry);
    const imported = withPorter ? porter(["config", "import", kind === "claude" ? "claude-code" : kind, "--path", registry, "--json"]).entries : raw;
    if (raw.length && !imported.length) console.error("sk: MCP importer returned no entries for " + registry);
    for (const { name, entry: entry3 } of raw) map.set(name, entry3);
    for (const { name, entry: entry3 } of imported) if (map.has(name)) map.set(name, entry3);
  }
  if (kind !== "claude") return map;
  const project = layerFiles().find(([scope]) => scope === "repository");
  const root = project ? dirname12(project[1]) : process.cwd();
  function add2(table, base2, pluginRoot) {
    const expand2 = (value) => typeof value === "string" ? value.replaceAll("${CLAUDE_PLUGIN_ROOT}", pluginRoot ?? base2) : Array.isArray(value) ? value.map(expand2) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand2(v)])) : value;
    for (const [name, entry3] of Object.entries(table ?? {})) if (entry3 && typeof entry3 === "object" && !entry3.disabled) {
      const item = expand2(entry3);
      if (item.cwd) item.cwd = resolve11(base2, item.cwd);
      map.set(name, item);
    }
  }
  const settings = join23(home, "settings.json"), plugins = join23(home, "plugins", "installed_plugins.json");
  if (existsSync21(settings) && existsSync21(plugins)) {
    const enabled = JSON.parse(read5(settings)).enabledPlugins ?? {}, installed2 = JSON.parse(read5(plugins)).plugins ?? {};
    for (const [id2, on] of Object.entries(enabled)) if (on === true) for (const p of installed2[id2] ?? []) {
      if (!p.installPath || p.projectPath && resolve11(p.projectPath) !== root) continue;
      const file = join23(p.installPath, ".mcp.json"), plugin = join23(p.installPath, ".claude-plugin", "plugin.json");
      const data = existsSync21(file) ? JSON.parse(read5(file)) : void 0;
      const defs = existsSync21(plugin) ? JSON.parse(read5(plugin)).mcpServers : void 0;
      for (const table of [data?.mcpServers ?? data, typeof defs === "object" ? defs : void 0]) {
        if (table && !Array.isArray(table)) add2(Object.fromEntries(Object.entries(table).map(([k, v]) => ["plugin_" + id2.split("@")[0] + "_" + k, v])), p.installPath, p.installPath);
      }
    }
  }
  const shared = join23(root, ".mcp.json");
  if (existsSync21(shared)) add2(JSON.parse(read5(shared)).mcpServers, root);
  if (existsSync21(registry)) {
    const current2 = JSON.parse(read5(registry)).projects ?? {};
    add2(current2[root]?.mcpServers, root);
    if (process.cwd() !== root) add2(current2[process.cwd()]?.mcpServers, process.cwd());
  }
  return map;
}
function removeToml(text, names) {
  if (text.includes('"""') || text.includes("'''")) throw Error("manual edit needed for a multiline TOML string");
  const headers = [...text.matchAll(/^[ \t]*\[\[?[^\r\n]+?\]\]?[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
  const found = /* @__PURE__ */ new Set();
  let after = text.slice(0, headers[0]?.index ?? text.length);
  for (const [i, h] of headers.entries()) {
    const m = /^\s*\[\s*(?:"mcp_servers"|'mcp_servers'|mcp_servers)\s*\.\s*(?:"([^"\\]+)"|'([^']+)'|([A-Za-z0-9_-]+))\s*(?:\.|\])/.exec(
      h[0]
    );
    const name = m && (m[1] ?? m[2] ?? m[3]);
    if (names.has(name)) found.add(name);
    else after += text.slice(h.index, headers[i + 1]?.index ?? text.length);
  }
  return { after, found };
}
async function removeJson(text, parent, names) {
  const { parseTree: parseTree3, findNodeAtLocation: findNodeAtLocation3, modify: modify2, applyEdits: applyEdits2 } = await Promise.resolve().then(() => (init_main(), main_exports));
  const errors = [], root = parseTree3(text, errors, { allowTrailingComma: true });
  if (errors.length || !root) throw Error("invalid JSON config");
  const found = /* @__PURE__ */ new Set();
  for (const name of names) {
    const path = [parent, name];
    if (findNodeAtLocation3(root, path)) {
      text = applyEdits2(text, modify2(text, path, void 0, {}));
      found.add(name);
    }
  }
  return { after: text, found };
}
async function changes(imports, policies) {
  const edits = [];
  for (const { kind, file, entries } of imports) {
    const names = new Set(entries.map((e) => e.name).filter((name) => policies.get(name)?.mode === "code"));
    if (!names.size) continue;
    const before = read5(file);
    const { after, found } = kind === "codex" ? removeToml(before, names) : await removeJson(before, kind === "opencode" ? "mcp" : "mcpServers", names);
    for (const name of names) if (!found.has(name)) throw Error(`cannot safely isolate ${name} in ${file}`);
    edits.push({ file, names: [...names], before, after });
  }
  return edits;
}
async function applyMode(args2, policies) {
  if (args2.length > 1 || args2.some((s) => !["--dry-run", "--undo"].includes(s)))
    throw Error("usage: sk codemode apply [--dry-run | --undo]");
  const dry = args2.includes("--dry-run"), undo = args2.includes("--undo");
  const dir = dirname12(ledger()), lock = join23(dir, "edit.lock");
  if (!dry) {
    mkdirSync14(dir, { recursive: true, mode: 448 });
    mkdirSync14(lock, { mode: 448 });
  }
  try {
    const saved = receipt();
    if (undo) {
      const current2 = /* @__PURE__ */ new Map();
      for (const r of [...saved.files].reverse()) {
        const old = read5(r.backup), now2 = current2.get(r.file) ?? read5(r.file);
        if (digest2(old) !== r.before || ![r.after, r.before].includes(digest2(now2)))
          throw Error(`config or backup changed since apply: ${r.file}`);
        current2.set(r.file, old);
      }
      for (const [file, original] of current2) {
        atomic(file, original, statSync13(file).mode);
        console.log(`restored ${file}`);
      }
      rmSync8(ledger(), { force: true });
      return 0;
    }
    const { servers, imports } = discover(), edits = await changes(imports, policies);
    for (const { file, names } of edits) for (const name of names) console.log(`${dry ? "would remove" : "remove"} ${file} ${name}`);
    if (dry) return 0;
    for (const { file, names, before, after } of edits) {
      if (read5(file) !== before) throw Error(`config changed during apply: ${file}`);
      const backup = file + ".sk-" + (/* @__PURE__ */ new Date()).toISOString().replace(/:/g, "-") + "-" + randomUUID4() + ".bak";
      writeFileSync12(backup, before, { flag: "wx", mode: 384 });
      saved.servers = Object.fromEntries([...Object.entries(saved.servers), ...names.map((name) => [name, servers.get(name)])]);
      saved.files.push({ file, backup, before: digest2(before), after: digest2(after) });
      atomic(ledger(), JSON.stringify(saved));
      atomic(file, after, statSync13(file).mode);
    }
    return 0;
  } finally {
    if (!dry) rmSync8(lock, { recursive: true });
  }
}
var read5, digest2, ledger, receipt, appliedServers;
var init_codemode_config = __esm({
  "src/codemode-config.mjs"() {
    "use strict";
    init_manifest_layers();
    init_paths();
    init_main();
    init_dist();
    read5 = (file) => readFileSync21(file, "utf8");
    digest2 = (text) => createHash11("sha256").update(text).digest("hex");
    ledger = () => join23(stateDir(), "codemode", "applied.json");
    receipt = () => existsSync21(ledger()) ? JSON.parse(read5(ledger())) : { files: [], servers: {} };
    appliedServers = () => new Map(Object.entries(receipt().servers));
  }
});

// src/npm-server.ts
var npm_server_exports = {};
__export(npm_server_exports, {
  npmEntry: () => npmEntry,
  npmExecutables: () => npmExecutables
});
import { spawnSync as spawnSync9 } from "node:child_process";
import { createHash as createHash12 } from "node:crypto";
import { existsSync as existsSync22, mkdirSync as mkdirSync15, mkdtempSync as mkdtempSync2, readFileSync as readFileSync22, renameSync as renameSync10, rmSync as rmSync9, statSync as statSync14 } from "node:fs";
import { basename as basename7, join as join24, resolve as resolve12 } from "node:path";
function installed(pin) {
  if (!validPackage(pin.package) || !validVersion(pin.version)) throw Error("invalid npm pin");
  const root = join24(dataDir(), "codemode", "packages");
  const dest = join24(
    root,
    createHash12("sha256").update(pin.package + "@" + pin.version).digest("hex")
  );
  const pkg = join24(dest, "node_modules", pin.package);
  if (!existsSync22(join24(pkg, "package.json"))) {
    mkdirSync15(root, { recursive: true, mode: 448 });
    const stage = mkdtempSync2(join24(root, ".install-"));
    try {
      const run3 = spawnSync9(
        "npm",
        ["install", "--prefix", stage, "--no-audit", "--no-fund", "--save-exact", pin.package + "@" + pin.version],
        { encoding: "utf8", timeout: 18e4, maxBuffer: 4 * 1024 * 1024 }
      );
      if (run3.error || run3.status !== 0)
        throw Error(
          `npm could not install ${pin.package}@${pin.version}: ${run3.error?.message ?? run3.stderr.trim().slice(-500)}`
        );
      const meta2 = JSON.parse(readFileSync22(join24(stage, "node_modules", pin.package, "package.json"), "utf8"));
      if (meta2.name !== pin.package || meta2.version !== pin.version)
        throw Error("npm installed a different package or version");
      try {
        renameSync10(stage, dest);
      } catch (error) {
        if (!existsSync22(join24(pkg, "package.json"))) throw error;
      }
    } finally {
      rmSync9(stage, { recursive: true, force: true });
    }
  }
  const meta = JSON.parse(readFileSync22(join24(pkg, "package.json"), "utf8"));
  if (meta.name !== pin.package || meta.version !== pin.version) throw Error(`invalid cached package in ${pkg}`);
  const bins = typeof meta.bin === "string" ? { [basename7(pin.package)]: meta.bin } : meta.bin ?? {};
  return { pkg, bins };
}
function npmExecutables(pin) {
  return Object.keys(installed(pin).bins);
}
function npmEntry(pin) {
  const { pkg, bins } = installed(pin);
  const name = pin.executable ?? (Object.hasOwn(bins, basename7(pin.package)) ? basename7(pin.package) : Object.keys(bins).length === 1 ? Object.keys(bins)[0] : void 0);
  if (!name || !Object.hasOwn(bins, name))
    throw Error(`choose an executable provided by ${pin.package}: ${Object.keys(bins).join(", ")}`);
  const path = resolve12(pkg, bins[name]);
  if (!statSync14(path).isFile()) throw Error(`missing npm executable ${name}`);
  const isNode = /\.[cm]?js$/.test(path) || /^#![^\n]*\bnode\b/.test(readFileSync22(path, "utf8").slice(0, 160));
  return isNode ? { command: process.execPath, args: [path, ...pin.args ?? []] } : { command: path, args: pin.args ?? [] };
}
var init_npm_server = __esm({
  "src/npm-server.ts"() {
    "use strict";
    init_paths();
    init_manifest_layers();
  }
});

// src/mcp-registrations.ts
import { isDeepStrictEqual } from "node:util";
function nativeStdio(entry3) {
  const fields = /* @__PURE__ */ new Set([
    "type",
    "transport",
    "command",
    "args",
    "cwd",
    "env",
    "env_vars",
    "allowedTools",
    "allowed_tools",
    "enabled_tools",
    "disabled_tools",
    "blockedTools",
    "blocked_tools",
    "description"
  ]);
  return typeof entry3.command === "string" && (!entry3.type || entry3.type === "stdio") && (!entry3.transport || entry3.transport === "stdio") && Object.keys(entry3).every((key2) => fields.has(key2));
}
function toolResolver(policies) {
  const withPorter = hasPorter();
  const configs = /* @__PURE__ */ new Map();
  function from(scope) {
    if (!configs.has(scope)) configs.set(scope, taskServers(scope, withPorter));
    return configs.get(scope);
  }
  return (ref) => {
    const { source, server, tool } = toolReference(ref);
    const pin = source === "all" ? policies.get(server)?.npm : void 0;
    if (pin) return { entry: npmEntry(pin), native: true, reference: ref };
    const matches = (source === "all" ? taskSources() : [source]).flatMap((s) => {
      const entry3 = from(s).get(server);
      return entry3 ? [{ entry: entry3, source: s, ref: s + ":" + server + "." + tool }] : [];
    });
    if (!matches.length && source === "all") {
      const archived = appliedServers().get(server);
      if (archived) return { entry: archived, native: !withPorter, reference: ref };
    }
    if (!matches.length) throw Error("unknown MCP server " + (source === "all" ? server : source + ":" + server));
    if (matches.some((m) => !isDeepStrictEqual(m.entry, matches[0].entry)))
      throw Error(`multiple registrations for ${ref}; specify ${matches.map((m) => m.ref).join(" or ")}`);
    return { entry: matches[0].entry, native: !withPorter || nativeStdio(matches[0].entry), reference: matches[0].ref };
  };
}
var init_mcp_registrations = __esm({
  "src/mcp-registrations.ts"() {
    "use strict";
    init_codemode_config();
    init_composition();
    init_npm_server();
  }
});

// src/mcp-client.ts
var mcp_client_exports = {};
__export(mcp_client_exports, {
  openMcp: () => openMcp
});
function environment(value) {
  if (typeof value !== "string") throw Error("expected a string in MCP transport settings");
  return value.replace(/\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}|\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, a, b) => {
    const key2 = a ?? b;
    if (process.env[key2] === void 0) throw Error(`missing environment variable ${key2}`);
    return process.env[key2];
  });
}
function strings(value) {
  if (value === void 0) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("invalid MCP environment or headers");
  return Object.fromEntries(Object.entries(value).map(([key2, text]) => [key2, environment(text)]));
}
async function transport(entry3) {
  const url = entry3.baseUrl ?? entry3.url;
  if (entry3.auth || entry3.oauth || entry3.type === "sse" || entry3.transport === "sse")
    throw Error("this MCP transport needs mcporter or a configured HTTP bearer token");
  if (url) {
    const headers = strings(entry3.http_headers ?? entry3.headers);
    for (const [key2, variable] of Object.entries(entry3.env_http_headers ?? {})) headers[key2] = environment("${" + variable + "}");
    if (entry3.bearer_token_env_var) headers.Authorization = "Bearer " + environment("${" + entry3.bearer_token_env_var + "}");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    return new StreamableHTTPClientTransport(new URL(environment(url)), { requestInit: { headers } });
  }
  if (typeof entry3.command !== "string" || entry3.args !== void 0 && !Array.isArray(entry3.args))
    throw Error("expected an MCP command with argv or a Streamable HTTP URL");
  const env2 = strings(entry3.env);
  for (const variable of Array.isArray(entry3.env_vars) ? entry3.env_vars : []) {
    if (typeof variable === "string" && process.env[variable] !== void 0) env2[variable] = process.env[variable];
  }
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  return new StdioClientTransport({
    command: entry3.command,
    args: (entry3.args ?? []).map(environment),
    cwd: typeof entry3.cwd === "string" ? entry3.cwd : void 0,
    env: env2,
    stderr: "ignore"
  });
}
async function openMcp(entry3) {
  const [{ Client }, { CallToolResultSchema }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/types.js")
  ]);
  const client = new Client({ name: "sk", version: "1" });
  try {
    await client.connect(await transport(entry3), { timeout: 45e3 });
    const allow = [entry3.allowedTools, entry3.allowed_tools, entry3.enabled_tools];
    const deny = [entry3.blockedTools, entry3.blocked_tools, entry3.disabled_tools];
    if ([...allow, ...deny].some((list2) => list2 !== void 0 && !Array.isArray(list2))) throw Error("invalid native MCP tool filter");
    const tools = [];
    const cursors = /* @__PURE__ */ new Set();
    let cursor;
    do {
      const page = await client.listTools({ cursor });
      for (const tool of page.tools) {
        if (validMcpName(tool.name) && allow.every((list2) => !Array.isArray(list2) || list2.includes(tool.name)) && deny.every((list2) => !Array.isArray(list2) || !list2.includes(tool.name))) tools.push(tool);
      }
      cursor = page.nextCursor;
      if (cursor && cursors.has(cursor)) throw Error("MCP server repeated a tools/list cursor");
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return {
      tools,
      close: () => client.close(),
      async call(tool, args2) {
        const result = CallToolResultSchema.parse(await client.callTool({ name: tool, arguments: args2 }));
        if (result.isError) throw Error(result.content.find((item) => item.type === "text")?.text ?? `MCP call failed: ${tool}`);
        return result.structuredContent ?? result;
      }
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
var init_mcp_client = __esm({
  "src/mcp-client.ts"() {
    "use strict";
    init_manifest_layers();
  }
});

// src/task-bindings.ts
import { readFileSync as readFileSync23 } from "node:fs";
import { dirname as dirname13, resolve as resolve13 } from "node:path";
function positionalField(tool) {
  const required = tool?.inputSchema?.required ?? [];
  const names = required.length ? required : Object.keys(tool?.inputSchema?.properties ?? {});
  if (names.length !== 1) return {};
  const schema = tool?.inputSchema?.properties?.[names[0]];
  return {
    inputKey: names[0],
    inputType: typeof schema === "object" && schema ? schema.type : void 0
  };
}
async function parameters(script, file) {
  const [path, member = "default"] = script.split("#");
  const { transform } = await import("esbuild");
  const text = (await transform(readFileSync23(resolve13(dirname13(file), path), "utf8"), { loader: /ts$/.test(path) ? "ts" : "js" })).code;
  const id2 = member.replace(/\$/g, "\\$");
  const pattern = member === "default" ? /export default (?:async )?(?:function(?:\s+\w+)?\s*)?\(([^)]*)\)/ : new RegExp("(?:function\\s+" + id2 + "\\s*|(?:const|let)\\s+" + id2 + "\\s*=\\s*(?:async\\s*)?)\\(([^)]*)\\)");
  const args2 = pattern.exec(text)?.[1].split(",").map((s) => s.trim()) ?? [];
  return args2.every((n) => /^[A-Za-z_$][\w$]*$/.test(n)) ? args2 : [];
}
async function draftBindings(steps, schemas, file) {
  const bindings = {}, notes = [], unresolved2 = [];
  const first = steps[0];
  const input = "tool" in first ? positionalField(schemas.get(first.tool)) : {};
  for (const [i, s] of steps.entries()) {
    const prev = i ? "step" + i : "input";
    let route = prev, label;
    if ("tool" in s) {
      label = s.tool;
      const required = schemas.get(s.tool)?.inputSchema?.required ?? [];
      const before = steps[i - 1];
      const fields = before && "tool" in before ? Object.keys(schemas.get(before.tool)?.outputSchema?.properties ?? {}) : [];
      if (required.length && (!i || fields.length)) {
        const map = {};
        for (const arg of required) {
          const matches = fields.includes(arg) ? [arg] : fields.filter((k) => k.toLowerCase().endsWith(arg.toLowerCase()));
          if (i && matches.length !== 1) {
            unresolved2.push(
              `step${i + 1}.${arg} needs a binding; available fields: ${fields.map((k) => prev + "." + k).join(", ")}`
            );
            continue;
          }
          map[arg] = prev + "." + (i ? matches[0] : arg);
        }
        if (i) bindings[String(i + 1)] = map;
        route = JSON.stringify(map);
      }
    } else if ("script" in s) {
      label = s.script;
      const args2 = await parameters(s.script, file);
      if (i >= 2 && args2.length === i) {
        const paths = args2.map((_, n) => "step" + (n + 1));
        bindings[String(i + 1)] = paths;
        route = args2.map((n, j) => n + " \u2190 " + paths[j]).join(", ");
      }
    } else label = s.cli.join(" ");
    notes.push(`step${i + 1}  ${label}  \u2190  ${route}`);
  }
  return { ...input, bindings, notes, unresolved: unresolved2 };
}
function missingBindings(steps, schemas, bindings, unresolved2) {
  const missing = new Set(
    unresolved2.filter((note) => {
      const index2 = /^step(\d+)\./.exec(note)?.[1];
      return !index2 || !Object.hasOwn(bindings, index2);
    })
  );
  for (const [index2, binding] of Object.entries(bindings)) {
    const step2 = steps[Number(index2) - 1];
    if (typeof binding === "string" || !step2 || !("tool" in step2)) continue;
    if (Array.isArray(binding)) throw Error("positional bindings require a script step");
    for (const field3 of schemas.get(step2.tool)?.inputSchema?.required ?? []) {
      if (!Object.hasOwn(binding, field3)) missing.add("step" + index2 + "." + field3 + " needs a binding");
    }
  }
  return [...missing];
}
var init_task_bindings = __esm({
  "src/task-bindings.ts"() {
    "use strict";
  }
});

// src/task-picker.ts
import { createInterface as createInterface2, emitKeypressEvents } from "node:readline";
function taskPicker() {
  const tty = !!process.stdin.isTTY && !!process.stderr.isTTY;
  let lines;
  let iterator;
  async function ask2(prompt, fallback = "") {
    process.stderr.write(prompt + (fallback ? ` [${fallback}]` : "") + " > ");
    lines ??= createInterface2({ input: process.stdin, crlfDelay: Infinity, output: process.stderr, terminal: tty });
    iterator ??= lines[Symbol.asyncIterator]();
    const r = await iterator.next();
    if (r.done) throw Error("selection cancelled");
    return r.value.trim() || fallback;
  }
  function screen(title, choices, multi, allowText, initial) {
    if (lines) {
      lines.close();
      lines = void 0;
      iterator = void 0;
    }
    return new Promise((resolve18, reject) => {
      const selected = new Set(initial), stdin = process.stdin;
      const raw = stdin.isRaw;
      let query = "", cursor = 0, rows2 = 0, filtering = false;
      const matches = () => choices.filter((c) => (c.value + " " + (c.label ?? "")).toLowerCase().includes(query.toLowerCase()));
      function draw() {
        const filtered = matches(), offset = Math.max(0, cursor - 8);
        const data = [
          title + (multi ? `   ${selected.size} of ${choices.length} selected` : ""),
          "Search  " + query,
          ...filtered.slice(offset, offset + 9).map(
            (c, i) => `${i + offset === cursor ? "\u203A" : " "} ${multi ? selected.has(c.value) ? "[x] " : "[ ] " : ""}${c.value}${c.label ? "  " + c.label : ""}`
          ),
          multi ? "Type to filter \xB7 Space to toggle \xB7 a to select all \xB7 Enter to save" : "Type to filter \xB7 \u2191/\u2193 to move \xB7 Enter to choose"
        ];
        if (!filtered.length && allowText) data.splice(2, 0, "\u203A Use " + query);
        process.stderr.write(
          (rows2 ? `\x1B[${rows2}A\r\x1B[J` : "") + data.map(
            (s) => s.replace(/[\x00-\x1f\x7f]/g, " ").slice(0, Math.max(10, (process.stderr.columns || 100) - 1))
          ).join("\n") + "\n"
        );
        rows2 = data.length;
      }
      function finish(value) {
        stdin.off("keypress", press);
        stdin.setRawMode(raw);
        stdin.pause();
        if (value) resolve18(value);
        else reject(Error("selection cancelled"));
      }
      function press(ch, key2) {
        const filtered = matches();
        if (key2.name === "escape" || key2.ctrl && key2.name === "c") return finish();
        if (key2.name === "up") cursor = Math.max(0, cursor - 1);
        else if (key2.name === "down") cursor = Math.min(Math.max(0, filtered.length - 1), cursor + 1);
        else if (key2.name === "return" || key2.name === "enter") {
          if (multi && selected.size) return finish(choices.filter((c) => selected.has(c.value)).map((c) => c.value));
          if (!multi && (filtered[cursor] || allowText && query)) return finish([filtered[cursor]?.value ?? query]);
        } else if (multi && ch === " ") {
          const item = filtered[cursor]?.value;
          if (item) {
            if (selected.has(item)) selected.delete(item);
            else selected.add(item);
          }
        } else if (multi && ch === "a" && !query && !filtering) for (const item of choices) selected.add(item.value);
        else if (multi && ch === "/" && !query) filtering = true;
        else if (key2.name === "backspace") {
          query = query.slice(0, -1);
          cursor = 0;
        } else if (ch && !key2.ctrl && !key2.meta && ch >= " ") {
          query += ch;
          cursor = 0;
        }
        draw();
      }
      emitKeypressEvents(stdin);
      stdin.setRawMode(true);
      stdin.on("keypress", press);
      stdin.resume();
      draw();
    });
  }
  async function choose(title, choices, allowText = false) {
    if (!choices.length && !allowText) throw Error("no choices for " + title);
    if (tty) return (await screen(title, choices, false, allowText, []))[0];
    console.error(title);
    choices.forEach((c, i) => console.error(`  ${i + 1}. ${c.value}${c.label ? "  " + c.label : ""}`));
    for (; ; ) {
      const answer = await ask2("Number or name", choices.length ? "1" : "");
      const exact = choices.find((c) => c.value === answer);
      if (exact) return exact.value;
      if (/^\d+$/.test(answer) && choices[Number(answer) - 1]) return choices[Number(answer) - 1].value;
      if (allowText && answer) return answer;
      const matches = choices.filter((c) => c.value.toLowerCase().includes(answer.toLowerCase()));
      if (matches.length === 1) return matches[0].value;
      console.error("Enter a matching name or number.");
    }
  }
  async function many(title, choices, initial = []) {
    if (!choices.length) throw Error("no tools available");
    if (tty) return screen(title, choices, true, false, initial);
    console.error(title + "  " + choices.map((c) => c.value).join(", "));
    const raw = await ask2("Tool names separated by commas, or a for all", initial.join(","));
    const values = raw === "a" ? choices.map((c) => c.value) : [
      ...new Set(
        raw.split(",").map((v) => v.trim()).filter(Boolean)
      )
    ];
    if (!values.length || values.some((v) => !choices.some((c) => c.value === v)))
      throw Error("select one or more listed tools");
    return values;
  }
  return { ask: ask2, choose, many, tty, close: () => lines?.close() };
}
var init_task_picker = __esm({
  "src/task-picker.ts"() {
    "use strict";
  }
});

// src/codemode-author.ts
var codemode_author_exports = {};
__export(codemode_author_exports, {
  author: () => author
});
import { spawnSync as spawnSync10 } from "node:child_process";
import { randomUUID as randomUUID5 } from "node:crypto";
import {
  existsSync as existsSync23,
  mkdirSync as mkdirSync16,
  readFileSync as readFileSync24,
  realpathSync as realpathSync13,
  renameSync as renameSync11,
  rmSync as rmSync10,
  statSync as statSync15,
  writeFileSync as writeFileSync13
} from "node:fs";
import { basename as basename8, dirname as dirname14, resolve as resolve14 } from "node:path";
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";
function releases(pkg) {
  if (!validPackage(pkg)) throw Error("expected an npm package name such as chrome-devtools-mcp");
  const r = spawnSync10("npm", ["view", pkg, "dist-tags", "versions", "--json"], {
    encoding: "utf8",
    timeout: 3e4,
    maxBuffer: 8 * 1024 * 1024
  });
  if (r.error || r.status !== 0)
    throw Error(
      `could not read npm versions for ${pkg}: ${r.error?.message ?? "check the package name and npm registry"}`
    );
  const metadata = JSON.parse(r.stdout);
  const latest = metadata["dist-tags"]?.latest;
  const versions = [metadata.versions].flat().filter(validVersion);
  if (!validVersion(latest) || !versions.includes(latest))
    throw Error(`npm returned no published latest version for ${pkg}`);
  const choices = [latest, ...versions.reverse().filter((v) => v !== latest)].map((value) => ({
    value,
    label: value === latest ? "latest (recommended)" : void 0
  }));
  return { latest, choices };
}
function destination() {
  const files4 = layerFiles();
  return files4.find(([scope, path]) => scope === "directory" && existsSync23(path))?.[1] ?? files4.find(([scope]) => scope === "repository")?.[1] ?? resolve14(".sk.json");
}
function commitManifest(file, previous, value) {
  mkdirSync16(dirname14(file), { recursive: true });
  const target2 = existsSync23(file) ? realpathSync13(file) : file;
  const tmp = target2 + "." + randomUUID5() + ".tmp", lock = target2 + ".codemode-lock";
  mkdirSync16(lock, { mode: 448 });
  try {
    if (read6(file) !== previous) throw Error(`manifest changed during the picker, retry: ${file}`);
    const layers2 = layerFiles().filter(([, path]) => path === file || existsSync23(path)).map(([name, path]) => ({
      name,
      file: path,
      value: path === file ? value : JSON.parse(readFileSync24(path, "utf8"))
    }));
    codePolicies(layers2);
    const agents2 = layers2.find((l) => l.name === "user")?.value.agents;
    const plans = planWorkflowMenus(manifestPath(), agents2, false, layers2);
    writeFileSync13(tmp, JSON.stringify(value, null, 2) + "\n", {
      mode: previous === void 0 ? 384 : statSync15(file).mode,
      flag: "wx"
    });
    renameSync11(tmp, target2);
    try {
      applyWorkflowMenus(plans, false);
    } catch (error) {
      throw Error(`saved ${file}; run sk sync to finish updating pickers: ${error}`);
    }
  } finally {
    rmSync10(tmp, { force: true });
    rmSync10(lock, { recursive: true, force: true });
  }
}
function pinnedLayers() {
  return manifestLayers().flatMap(
    (layer) => [...codePolicies([layer])].flatMap(([name, p]) => p.npm ? [{ file: layer.file, name, pin: p.npm }] : [])
  );
}
async function update(args2, ui, inspect, policies) {
  const check2 = args2.includes("--check"), names = args2.filter((arg) => arg !== "--check");
  if (names.length > 1 || names[0]?.startsWith("-")) throw Error(usage2);
  const recipes = compositions();
  const inRecipe = (id2, server) => referencedTools(recipes.get(id2) ?? { file: "", steps: [] }).some((ref) => {
    const t = toolReference(ref);
    return t.source === "all" && t.server === server;
  });
  const pins = pinnedLayers().filter(
    (p) => !names.length || [p.name, p.pin.package].includes(names[0]) || policies.get(p.name)?.workflows?.has(names[0]) || inRecipe(names[0], p.name)
  );
  if (!pins.length) {
    if (names.length) throw Error(`no saved npm package named ${names[0]}`);
    console.log("No saved npm packages.");
    return;
  }
  if (check2) {
    for (const { pin: pin2 } of pins) {
      const { latest: latest2 } = releases(pin2.package);
      console.log(`${pin2.package}  ${pin2.version}  ${pin2.version === latest2 ? "up to date" : "latest " + latest2}`);
    }
    return;
  }
  const selected = pins.length === 1 ? pins[0] : pins[Number(
    await ui.choose(
      "Update a package",
      pins.map((p, i) => ({ value: String(i + 1), label: `${p.pin.package}@${p.pin.version}  ${p.file}` }))
    )
  ) - 1];
  const { file, name, pin } = selected;
  const previous = read6(file), manifest = JSON.parse(previous);
  if (!isDeepStrictEqual2(manifest.codeMode?.[name]?.npm, pin))
    throw Error("npm pin changed during selection; retry the update");
  const { latest, choices } = releases(pin.package);
  if (latest === pin.version) {
    console.log(`${pin.package}@${latest} is up to date.`);
    return;
  }
  const version2 = await ui.choose(`${pin.package} (installed ${pin.version})`, choices);
  if (version2 === pin.version) {
    console.log(`Keeping ${pin.package}@${version2}.`);
    return;
  }
  const next = { ...pin, version: version2 };
  const to = await inspect(name, npmEntry(next), true);
  const policy = policies.get(name);
  const expected = /* @__PURE__ */ new Set([
    ...policy.allow ?? [],
    ...[...policy.workflows?.values() ?? []].flatMap((w) => w.tool ? [w.tool] : [])
  ]);
  for (const flow of recipes.values())
    for (const ref of referencedTools(flow)) {
      const t = toolReference(ref);
      if (t.source === "all" && t.server === name) expected.add(t.tool);
    }
  const available = new Set(to.map((t) => t.name));
  const missing = [...expected].filter((tool) => !available.has(tool));
  const reviewable = [...recipes].filter(
    ([, flow]) => flow.file === file && flow.mode === "tools" && referencedTools(flow).every((ref) => ref.startsWith(name + "."))
  );
  const selectable = new Set(
    reviewable.flatMap(([, flow]) => referencedTools(flow).map((ref) => toolReference(ref).tool))
  );
  const fixed = new Set([...policy.workflows?.values() ?? []].flatMap((w) => w.tool ? [w.tool] : []));
  for (const [id2, flow] of recipes) {
    if (reviewable.some(([task]) => task === id2)) continue;
    for (const ref of referencedTools(flow)) {
      const t = toolReference(ref);
      if (t.source === "all" && t.server === name) fixed.add(t.tool);
    }
  }
  if (missing.length && (!ui.tty || missing.some((t) => fixed.has(t) || !selectable.has(t)))) {
    throw Error(`${pin.package}@${version2} is missing ${missing.join(", ")}; kept ${pin.version}`);
  }
  const old = await inspect(name, npmEntry(pin), true);
  const changed = to.filter(
    (t) => expected.has(t.name) && !isDeepStrictEqual2(old.find((o) => o.name === t.name)?.inputSchema, t.inputSchema)
  );
  const added = to.filter((t) => !old.some((o) => o.name === t.name)).map((t) => t.name);
  const removed = old.filter((t) => !available.has(t.name)).map((t) => t.name);
  console.log(`Tools in ${version2}: ${to.map((t) => t.name).join(", ")}`);
  if (added.length) console.log("New: " + added.join(", "));
  if (removed.length) console.log("Removed: " + removed.join(", "));
  if (changed.length) {
    console.error("Changed input schemas: " + changed.map((t) => t.name).join(", "));
    if (await ui.choose("Apply this update?", [{ value: "keep" }, { value: "update" }]) === "keep") return;
  }
  if (ui.tty && (added.length || removed.length || changed.length)) {
    const allowed2 = new Set(
      (manifest.codeMode[name].allow ?? []).filter((t) => available.has(t) && !selectable.has(t))
    );
    for (const tool of fixed) allowed2.add(tool);
    for (const [id2, flow] of reviewable) {
      const initial = referencedTools(flow).map((ref) => toolReference(ref).tool).filter((t) => available.has(t));
      const eligible = to.filter((t) => !policy.deny.includes(t.name));
      const names2 = await ui.many(
        "Review tools for " + id2,
        eligible.map((t) => ({ value: t.name })),
        initial
      );
      for (const tool of names2) allowed2.add(tool);
      const spec = manifest.workflows[id2];
      spec.steps = names2.map((tool) => ({ tool: name + "." + tool }));
      if (!names2.includes("resolve-library-id") || !names2.includes("query-docs")) {
        delete spec.route;
        delete spec.libraries;
      }
      for (const field3 of Object.keys(spec.defaults ?? {})) {
        if (!names2.every((n) => Object.hasOwn(to.find((t) => t.name === n)?.inputSchema?.properties ?? {}, field3)))
          throw Error("saved input " + field3 + " is unavailable in the chosen tools for " + id2);
      }
      delete spec.inputKey;
      delete spec.inputType;
      if (names2.length === 1) {
        const tool = to.find((t) => t.name === names2[0]);
        const free = tool?.inputSchema?.required?.filter((k) => !Object.hasOwn(spec.defaults ?? {}, k)) ?? [];
        if (free.length === 1) spec.inputKey = free[0];
      }
    }
    if (reviewable.length) manifest.codeMode[name].allow = [...allowed2];
  }
  manifest.codeMode[name].npm = next;
  commitManifest(file, previous, manifest);
  console.log(`Updated ${pin.package} from ${pin.version} to ${version2}.`);
}
function sourceChoices(scope) {
  const result = [];
  for (const kind of scope ? [scope] : taskSources()) {
    for (const name of taskServers(kind).keys())
      if (validMcpName(name)) result.push({ value: kind + ":" + name, label: name + "  " + kind });
  }
  return result;
}
async function findTool(query, ui, inspect, policies, exact) {
  if (!query.trim()) throw Error("enter a tool name to search for");
  const matches = [];
  const unavailable = [];
  const native2 = !hasPorter();
  for (const source of taskSources()) {
    for (const [server, entry3] of taskServers(source)) {
      if (!validMcpName(server)) continue;
      const policy = policies.get(server);
      try {
        const tools = await inspect(server, entry3, native2);
        for (const tool of tools) {
          if (policy?.deny.includes(tool.name) || policy?.allow && !policy.allow.includes(tool.name)) continue;
          if (exact ? tool.name !== query : !tool.name.toLowerCase().includes(query.toLowerCase())) continue;
          matches.push({ value: source + ":" + server + "." + tool.name, label: tool.description?.split("\n")[0] });
        }
      } catch {
        unavailable.push(source + ":" + server);
      }
    }
  }
  if (unavailable.length) console.error("Could not read tools from " + unavailable.join(", "));
  if (!matches.length) throw Error("no available tool matches " + query);
  if (matches.length === 1 && !unavailable.length) return matches[0].value;
  if (exact && !ui.tty) throw Error("specify a qualified tool: " + matches.map((m) => m.value).join(" or "));
  return ui.choose("Choose the tool and source", matches);
}
async function selectSource(value, ui, task, policies, inspect) {
  if (!value || taskSources().includes(value)) {
    const choices = sourceChoices(value);
    if (!value) choices.push({ value: "Search tools", label: "Find a tool across configured servers" });
    value = await ui.choose(
      value ? value + " servers" : "Configured servers, tool search, or npm package name",
      choices,
      !value
    );
    if (value === "Search tools") {
      const ref = await findTool(await ui.ask("Tool name"), ui, inspect, policies, false);
      value = ref.slice(0, ref.lastIndexOf("."));
    }
  }
  if (value.includes(":")) {
    const [kind, name2, extra] = value.split(":");
    if (extra !== void 0 || !taskSources().includes(kind) || !validMcpName(name2))
      throw Error("invalid server source " + value);
    const server = taskServers(kind).get(name2);
    if (!server) throw Error("unknown registered server " + value);
    return { name: name2, prefix: value + ".", entry: server, native: !hasPorter() };
  }
  const at = value.lastIndexOf("@");
  const pkg = at > 0 ? value.slice(0, at) : value;
  const exact = at > 0 ? value.slice(at + 1) : void 0;
  if (!validPackage(pkg) || exact !== void 0 && !validVersion(exact))
    throw Error("expected package or package@exact.version");
  const version2 = exact ?? await ui.choose("Version of " + pkg, releases(pkg).choices);
  const pin = { package: pkg, version: version2 };
  const bins = npmExecutables(pin);
  pin.executable = bins.includes(basename8(pkg)) ? basename8(pkg) : bins.length === 1 ? bins[0] : await ui.choose(
    "Server executable",
    bins.map((value2) => ({ value: value2 }))
  );
  pin.args = [];
  const name = "npm-" + task;
  if (!validMcpName(name) || policies.has(name) && !isDeepStrictEqual2(policies.get(name)?.npm, pin))
    throw Error("server name already in use: " + name);
  return { name, prefix: name + ".", pin, entry: npmEntry(pin), native: true };
}
function flags(args2) {
  const steps = [], defaults = /* @__PURE__ */ Object.create(null);
  let from, bindings, library2, choice2, append2 = false, yes = false;
  for (let i = 0; i < args2.length; i++) {
    const k = args2[i];
    if (k === "--append") {
      append2 = true;
      continue;
    }
    if (k === "--yes") {
      yes = true;
      continue;
    }
    if (k === "--cli") {
      steps.push(k);
      while (i + 1 < args2.length && !["--tool", "--script", "--cli", "--from", "--set", "--bindings", "--yes", "--append"].includes(args2[i + 1]))
        steps.push(args2[++i]);
      continue;
    }
    if (!["--from", "--set", "--bindings", "--library", "--choice"].includes(k)) {
      steps.push(k);
      continue;
    }
    const v = args2[++i];
    if (!v || v.startsWith("--")) throw Error(k + " needs a value");
    if (k === "--from") {
      if (from) throw Error("supply --from once");
      from = v;
    }
    if (k === "--bindings") bindings = v;
    if (k === "--library") {
      if (library2 || !v.trim()) throw Error("supply one library name");
      library2 = v.trim();
    }
    if (k === "--choice") choice2 = v;
    if (k === "--set") {
      const at = v.indexOf("=");
      if (at <= 0 || !validMcpName(v.slice(0, at))) throw Error("--set expects field=value");
      defaults[v.slice(0, at)] = v.slice(at + 1);
    }
  }
  if (choice2 && !library2) throw Error("--choice needs --library during setup");
  return { steps, from, bindings, defaults, yes, append: append2, library: library2, choice: choice2 };
}
async function chooseLibrary(name, flow, library2, choice2, ui, trial, policies) {
  const ref = referencedTools(flow).find((ref2) => ref2.endsWith(".resolve-library-id"));
  if (flow.route !== "context7-docs" || !ref)
    throw Error("--library requires a docs task with resolve-library-id and query-docs");
  const resolver = { file: flow.file, mode: "tools", steps: [{ tool: ref }] };
  const input = { libraryName: library2, query: library2 + " documentation" };
  const approved = /* @__PURE__ */ new Set();
  let result;
  try {
    result = await trial(name, resolver, input, approved, policies, false);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.endsWith("then pass --confirm " + ref)) throw error;
    if (await ui.choose("Allow the library lookup using " + ref + "?", [{ value: "cancel" }, { value: "allow" }]) !== "allow")
      throw Error("selection cancelled");
    approved.add(ref);
    result = await trial(name, resolver, input, approved, policies, false);
  }
  const matches = libraryMatches(result);
  if (!matches.length) throw Error("Context7 returned no recognizable library IDs for " + library2);
  if (choice2 && !matches.some((m) => m.id === choice2))
    throw Error("library ID is absent from this resolver result: " + choice2);
  const key2 = libraryKey(flow.libraries, library2) ?? library2;
  const current2 = flow.libraries?.[key2];
  if (current2) matches.sort((left, right) => Number(right.id === current2) - Number(left.id === current2));
  const id2 = choice2 ?? (matches.length === 1 ? matches[0].id : await ui.choose(
    "Save a library for " + library2,
    matches.map((m) => ({
      value: m.id,
      label: [m.id === current2 ? "(saved)" : "", m.title, m.description].filter(Boolean).join("  ")
    }))
  ));
  return { ...flow.libraries, [key2]: id2 };
}
async function author(args2, policies, inspect, trial) {
  const ui = taskPicker();
  try {
    if (args2[0] === "update") {
      await update(args2.slice(1), ui, inspect, policies);
      return 0;
    }
    const name = args2[1] ?? await ui.ask("Task name");
    if (!validMcpName(name)) throw Error("expected a task name");
    const options2 = flags(args2.slice(2)), file = destination(), previous = read6(file);
    const manifest = JSON.parse(previous ?? "{}");
    const existing = compositions().get(name);
    if (options2.library && existing && !options2.from && !options2.steps.length) {
      if (existing.file !== file) throw Error("configure this task from its manifest directory: " + existing.file);
      if (options2.bindings || Object.keys(options2.defaults).length)
        throw Error("configure the library separately from step bindings or defaults");
      const libraries2 = await chooseLibrary(name, existing, options2.library, options2.choice, ui, trial, policies);
      manifest.workflows[name].libraries = libraries2;
      commitManifest(file, previous, manifest);
      console.log(`Saved ${options2.library} \u2192 ${libraries2[libraryKey(libraries2, options2.library)]} in ${file}`);
      return 0;
    }
    const base2 = options2.append ? existing : void 0;
    if (options2.append && (!base2 || base2.file !== file)) throw Error("append needs a task already saved in " + file);
    if (base2?.defaults) options2.defaults = { ...base2.defaults, ...options2.defaults };
    const catalog2 = /* @__PURE__ */ new Map(), resolved = /* @__PURE__ */ new Map();
    let steps, mode, route;
    if (options2.from || !options2.steps.length || options2.steps.join(" ") === "--tool") {
      mode = "tools";
      const src = await selectSource(options2.from, ui, name, policies, inspect);
      if (base2 && base2.mode !== "tools")
        throw Error("append to a sequence with --tool source:server.tool, --script, or --cli");
      const otherLayers = "pin" in src && base2 ? manifestLayers().filter((layer) => layer.file !== file) : void 0;
      const policy = otherLayers ? codePolicies(otherLayers).get(src.name) : policies.get(src.name);
      const tools = (await inspect(src.name, src.entry, src.native)).filter(
        (t) => !policy?.deny.includes(t.name) && (!policy?.allow || policy.allow.includes(t.name))
      );
      const explicit = options2.steps.length > 1 ? registrationSteps(
        options2.steps.map((v, i, a) => a[i - 1] === "--tool" ? src.prefix + v : v),
        file
      ) : [];
      if (explicit.some((s) => !("tool" in s)))
        throw Error("--from selects tools; use qualified --tool references in a sequence");
      const selected = explicit.length ? explicit.map((s) => s.tool.slice(src.prefix.length)) : await ui.many(
        "Pick tools from " + src.name,
        tools.map((t) => ({ value: t.name, label: t.description?.split("\n")[0] }))
      );
      const oldRefs = base2 ? referencedTools(base2) : [];
      const names = [
        .../* @__PURE__ */ new Set([...oldRefs.filter((r) => r.startsWith(src.prefix)).map((r) => toolReference(r).tool), ...selected])
      ];
      steps = names.map((n) => {
        const ref = src.prefix + n, schema = tools.find((t) => t.name === n);
        if (!schema) throw Error("tool unavailable or denied: " + ref);
        catalog2.set(ref, schema);
        return { tool: ref };
      });
      if (base2) steps = [...base2.steps, ...steps.filter((s) => "tool" in s && !oldRefs.includes(s.tool))];
      if ("pin" in src && src.pin) {
        manifest.codeMode = {
          ...manifest.codeMode,
          [src.name]: { ...manifest.codeMode?.[src.name], npm: src.pin, allow: [...new Set(names)] }
        };
      }
      if (names.includes("resolve-library-id") && names.includes("query-docs") && tools.find((t) => t.name === "resolve-library-id")?.inputSchema?.properties?.libraryName && tools.find((t) => t.name === "query-docs")?.inputSchema?.properties?.libraryId)
        route = "context7-docs";
    } else {
      for (let i = 1; i < options2.steps.length; i++) {
        if (options2.steps[i - 1] === "--tool" && validMcpName(options2.steps[i])) {
          options2.steps[i] = await findTool(options2.steps[i], ui, inspect, policies, true);
        }
      }
      if (base2?.mode === "tools" && base2.steps.length > 1)
        throw Error("append tools with --from, or create a separate ordered sequence");
      steps = [...base2?.steps ?? [], ...registrationSteps(options2.steps, file)];
    }
    const resolveTool = toolResolver(policies);
    for (const s of steps)
      if ("tool" in s && !catalog2.has(s.tool)) {
        let ref = s.tool, binding;
        try {
          binding = resolveTool(ref);
        } catch (err) {
          if (!ui.tty || !(err instanceof Error) || !err.message.startsWith("multiple registrations")) throw err;
          const alternatives = err.message.split("; specify ")[1].split(" or ");
          ref = await ui.choose(
            "Choose a registration for " + ref,
            alternatives.map((value) => ({ value }))
          );
          binding = resolveTool(ref);
        }
        const { server, tool } = toolReference(ref), key3 = binding.reference.slice(0, binding.reference.lastIndexOf("."));
        if (!resolved.has(key3)) resolved.set(key3, await inspect(server, binding.entry, binding.native));
        const schema = resolved.get(key3).find((t) => t.name === tool), policy = policies.get(server);
        if (!schema || policy?.deny.includes(tool) || policy?.allow && !policy.allow.includes(tool))
          throw Error("tool unavailable or denied: " + ref);
        s.tool = binding.reference;
        catalog2.set(s.tool, schema);
      }
    const first = steps[0];
    const firstTool = "tool" in first ? catalog2.get(first.tool) : void 0;
    const free = firstTool?.inputSchema?.required?.filter((k) => !Object.hasOwn(options2.defaults, k)) ?? [];
    if (Object.keys(options2.defaults).length && !firstTool) throw Error("--set requires an MCP input");
    for (const k of Object.keys(options2.defaults))
      if (![...catalog2.values()].some((t) => Object.hasOwn(t.inputSchema?.properties ?? {}, k)))
        throw Error("unknown saved argument " + k);
    const draft = mode === "tools" ? { ...positionalField(firstTool), bindings: {}, notes: [], unresolved: [] } : await draftBindings(steps, catalog2, file);
    const key2 = free.length === 1 ? free[0] : draft.inputKey;
    const flow = {
      file,
      steps,
      ...mode && { mode },
      ...(route ?? (mode && base2?.route)) && { route: route ?? base2?.route },
      ...existing?.libraries && (route || base2?.route) && { libraries: existing.libraries },
      ...base2?.description && { description: base2.description },
      ...base2?.picker !== void 0 && { picker: base2.picker },
      ...key2 && { inputKey: key2 },
      ...draft.inputType && { inputType: draft.inputType },
      ...Object.keys(options2.defaults).length && { defaults: options2.defaults }
    };
    const bindingOptions = {
      ...draft.bindings,
      ...base2?.bindings,
      ...options2.bindings && validateBindings(JSON.parse(options2.bindings), steps.length)
    };
    if (Object.keys(bindingOptions).length) flow.bindings = bindingOptions;
    let unresolved2 = missingBindings(steps, catalog2, bindingOptions, draft.unresolved);
    if (mode !== "tools" && steps.length > 1) {
      console.error(draft.notes.join("\n"));
      if (unresolved2.length) console.error(unresolved2.join("\n"));
      if (ui.tty && !options2.yes)
        for (; ; ) {
          const action = await ui.choose("Review task bindings", [
            { value: "save" },
            { value: "edit" },
            { value: "try" }
          ]);
          if (action === "save") {
            if (!unresolved2.length) break;
            console.error("Edit the missing bindings first.");
            continue;
          }
          if (action === "edit") {
            const n = await ui.ask("Step number");
            const b = await ui.ask(
              "Input path, JSON field map, or JSON argument list",
              JSON.stringify(flow.bindings?.[n] ?? (Number(n) === 1 ? "input" : "step" + (Number(n) - 1)))
            );
            let value;
            try {
              value = JSON.parse(b);
            } catch {
              value = b;
            }
            flow.bindings = validateBindings({ ...flow.bindings, [n]: value }, steps.length);
            unresolved2 = missingBindings(steps, catalog2, flow.bindings, draft.unresolved);
            console.error(JSON.stringify(flow.bindings));
            continue;
          }
          const sample = await ui.ask("Trial input (value or JSON object)");
          const approved = /* @__PURE__ */ new Set();
          for (; ; ) {
            try {
              await trial(
                name,
                flow,
                sample.startsWith("{") ? JSON.parse(sample) : positional(sample, flow.inputKey, flow.inputType),
                approved,
                policies
              );
              break;
            } catch (e) {
              const msg = e instanceof Error ? e.message : String(e);
              console.error(msg);
              const token = /then pass --confirm (\S+)$/.exec(msg)?.[1];
              if (!token || await ui.choose("Run this trial call?", [{ value: "cancel" }, { value: "confirm" }]) !== "confirm")
                break;
              approved.add(token);
            }
          }
        }
      if (unresolved2.length) throw Error(unresolved2.join("\n") + "; supply --bindings");
    }
    let library2 = options2.library;
    if (!library2 && flow.route === "context7-docs" && !existing && ui.tty && !options2.yes && options2.steps.length < 2)
      library2 = await ui.ask("Library to remember (Enter to finish)");
    if (library2) {
      const draftPolicies = codePolicies([
        ...manifestLayers().filter((layer) => layer.file !== file),
        { file, value: manifest }
      ]);
      flow.libraries = await chooseLibrary(name, flow, library2, options2.choice, ui, trial, draftPolicies);
    }
    const { file: unused, ...definition } = flow;
    if (!base2 && existing && (existing.file !== file || !isDeepStrictEqual2(manifest.workflows?.[name], definition)))
      throw Error(`task ${name} already exists; use --append or edit ${existing.file}`);
    manifest.workflows = { ...manifest.workflows, [name]: definition };
    commitManifest(file, previous, manifest);
    console.log(`Saved ${name} in ${file}
Run: sk run ${name}`);
    return 0;
  } finally {
    ui.close();
  }
}
var usage2, read6;
var init_codemode_author = __esm({
  "src/codemode-author.ts"() {
    "use strict";
    init_task_bindings();
    init_task_picker();
    init_context7_task();
    init_npm_server();
    init_mcp_registrations();
    init_composition();
    init_codemode_config();
    init_manifest_layers();
    init_paths();
    init_workflow_menus();
    usage2 = "sk codemode update [package or task] [--check]";
    read6 = (file) => existsSync23(file) ? readFileSync24(file, "utf8") : void 0;
  }
});

// src/codemode.ts
var codemode_exports = {};
__export(codemode_exports, {
  codeMode: () => codeMode
});
import { spawnSync as spawnSync11 } from "node:child_process";
import { randomUUID as randomUUID6 } from "node:crypto";
import {
  closeSync as closeSync4,
  existsSync as existsSync24,
  mkdirSync as mkdirSync17,
  mkdtempSync as mkdtempSync3,
  openSync as openSync4,
  readFileSync as readFileSync25,
  readSync as readSync3,
  rmSync as rmSync11,
  statSync as statSync16,
  writeFileSync as writeFileSync14
} from "node:fs";
import { join as join25, resolve as resolve15 } from "node:path";
function outputFile() {
  mkdirSync17(resultDir(), { recursive: true, mode: 448 });
  return join25(resultDir(), randomUUID6() + ".json");
}
function summary(file) {
  if (statSync16(file).size <= 256 * 1024) {
    try {
      const result = JSON.parse(readFileSync25(file, "utf8"));
      const content2 = result?.content?.find((item) => item.type === "text")?.text;
      if (typeof content2 === "string") return content2.slice(0, 2048).split(/\r?\n/).slice(0, 20).join("\n").trimEnd();
    } catch {
    }
  }
  const fd = openSync4(file, "r"), buf = Buffer.alloc(2048);
  try {
    return buf.subarray(0, readSync3(fd, buf, 0, buf.length, 0)).toString().split(/\r?\n/).slice(0, 20).join("\n").trimEnd();
  } finally {
    closeSync4(fd);
  }
}
function show(file, inline) {
  console.log(`${file} (${statSync16(file).size} bytes)`);
  if (inline) process.stdout.write(readFileSync25(file));
  else console.log(summary(file));
}
function descriptor(config, server) {
  let r;
  try {
    r = porter(["--config", config, "list", server, "--schema", "--json", "--no-oauth"]);
  } catch (error) {
    const version2 = spawnSync11("mcporter", ["--version"], { encoding: "utf8", timeout: 3e3 });
    const match = /(?:^|\s)v?(\d+)\.(\d+)\.(\d+)/.exec(version2.stdout ?? "");
    if (match && Number(match[1]) === 0 && Number(match[2]) < 12) {
      throw Error("listing tools without opening OAuth needs mcporter 0.12.0 or later");
    }
    throw error;
  }
  if (!Array.isArray(r.tools) || r.status && r.status !== "ok")
    throw Error(`could not list ${server}: ${r.status ?? "missing tools"}`);
  return r.tools.filter((t) => validMcpName(t.name));
}
function confirmation(server, tool, entry3) {
  if (tool.annotations?.readOnlyHint === true) return false;
  return !(server === "context7" && ["query-docs", "resolve-library-id"].includes(tool.name) && /^https:\/\/mcp\.context7\.com(?:\/|$)/.test(entry3.baseUrl ?? entry3.url ?? ""));
}
function saveConfig(file, server, entry3) {
  writeFileSync14(file, JSON.stringify({ imports: [], mcpServers: { [server]: entry3 } }), { mode: 384, flag: "wx" });
}
async function callTool({ native: native2, dir, server, entry: entry3, policy, tools, confirmed, multi }, tool, args2) {
  const ts = (/* @__PURE__ */ new Date()).toISOString(), start = performance.now();
  let exit = 2, bytes = 0;
  try {
    const schema = tools.find((t) => t.name === tool);
    if (!allowed(policy, tool) || !schema) throw Error(`tool unavailable or denied: ${server}.${tool}`);
    if (!args2 || typeof args2 !== "object" || Array.isArray(args2)) throw Error("--args needs a JSON object");
    const qualified = `${server}.${tool}`;
    if (confirmation(server, schema, entry3) && !confirmed.has(qualified) && (multi || !confirmed.has(tool)))
      throw Error(`confirm ${server}.${tool} with the user, then pass --confirm ${multi ? qualified : tool}`);
    if (native2) {
      const result = await native2.call(tool, args2);
      const file2 = outputFile();
      writeFileSync14(file2, JSON.stringify(result) + "\n", { mode: 384, flag: "wx" });
      bytes = statSync16(file2).size;
      exit = 0;
      return file2;
    }
    const config = join25(dir, randomUUID6() + ".json");
    const { allowedTools, allowed_tools, blockedTools, blocked_tools, ...rest2 } = entry3;
    saveConfig(config, server, { ...rest2, allowedTools: [tool] });
    const file = outputFile(), fd = openSync4(file, "wx", 384);
    let r;
    try {
      r = spawnSync11(
        "mcporter",
        ["--config", config, "call", `${server}.${tool}`, "--args", JSON.stringify(args2), "--output", "json", "--no-oauth"],
        { stdio: ["ignore", fd, "pipe"], timeout: 45e3, maxBuffer: 1024 * 1024 }
      );
    } finally {
      closeSync4(fd);
      rmSync11(config, { force: true });
    }
    bytes = statSync16(file).size;
    exit = r.status ?? 1;
    if (exit !== 0)
      throw Error(
        `${server}.${tool} failed (${file}): ${summary(file) || String(r.stderr ?? r.error?.message ?? "").slice(0, 500)}`
      );
    return file;
  } finally {
    append({
      ts,
      event: "gateway",
      agent: "sk",
      server,
      tool,
      exit,
      bytes,
      durationMs: Math.round(performance.now() - start)
    });
  }
}
function printSkill(server, tools, types, root, workflows) {
  const name = "cm-" + server.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
  const path = join25(root, name);
  const skill2 = join25(path, "SKILL.md"), definitions = join25(path, "tools.d.ts");
  const marker = "<!-- Generated by sk codemode gen -->";
  if (existsSync24(path) && (!existsSync24(skill2) || !readFileSync25(skill2, "utf8").includes(marker)))
    throw Error(`existing skill at ${path}`);
  mkdirSync17(path, { recursive: true });
  const lines = tools.map(
    (t) => `- \`${t.name}\` \u2014 \`sk tool ${server}.${t.name} --args '<JSON object>'\`; arguments: ${Object.entries(t.inputSchema?.properties ?? {}).map(
      ([k, v]) => `${k}${t.inputSchema?.required?.includes(k) ? "" : "?"} (${typeof v === "object" ? v.type ?? "value" : "value"})`
    ).join(", ") || "none"}.`
  );
  const body = [
    "---",
    `name: ${name}`,
    `description: Use when calling ${server} tools or combining their results in a script.`,
    "metadata:",
    "  sk-kind: reference",
    "---",
    "",
    marker,
    "",
    `For one call, use the matching command below. For several calls, read \`tools.d.ts\` and run \`sk codemode run ${server} <script.ts>\`. The script is an async arrow function. Return only the fields you need. The CLI prints a result file and its size. Ask the user before any operation that changes external state.`,
    "",
    ...lines,
    ...Array.from(workflows ?? [], ([id2, workflow]) => {
      const run3 = `- Run workflow \`${id2}\` with \`sk codemode run ${server} ${id2} --args '<JSON object>'\`.`;
      return workflow.servers.length === 1 ? run3 : run3 + ` See the namespaces and signatures with \`sk codemode types ${workflow.servers.join(",")}\`.`;
    }),
    ""
  ].join("\n");
  writeFileSync14(definitions, types + "\n");
  writeFileSync14(skill2, body);
  console.log(skill2);
}
async function gateway(dir, server, entry3, policy, confirmed, multi, nativeTransport, selectedTools) {
  if (!entry3) throw Error(`unknown MCP server ${server}`);
  const native2 = nativeTransport ? await (await Promise.resolve().then(() => (init_mcp_client(), mcp_client_exports))).openMcp(entry3) : void 0;
  let tools;
  if (native2) tools = native2.tools;
  else {
    const config = join25(dir, randomUUID6() + ".json");
    saveConfig(config, server, entry3);
    tools = descriptor(config, server);
  }
  const selected = policy?.npm && !policy.allow ? selectedTools ?? new Set(Array.from(policy.workflows?.values() ?? [], (w) => w.tool)) : void 0;
  tools = tools.filter((tool) => allowed(policy, tool.name) && (!selected || selected.has(tool.name)));
  return { dir, server, entry: entry3, policy, tools, confirmed, multi, native: native2 };
}
function readInput(raw) {
  const input = raw === void 0 ? {} : JSON.parse(raw);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("--args needs a JSON object");
  return input;
}
async function toolResult(ctx, tool, value) {
  const file = await callTool(ctx, tool, value);
  if (statSync16(file).size > 16 * 1024 * 1024) throw Error(`tool result exceeds the isolate limit: ${file}`);
  return JSON.parse(readFileSync25(file, "utf8"));
}
function showResult(result, inline) {
  const file = outputFile();
  writeFileSync14(file, JSON.stringify(result, null, 2) + "\n", { mode: 384, flag: "wx" });
  show(file, inline);
}
async function runComposition(name, flow, input, confirmed, policies, gateways, dir, words, choice2, displayResult = true) {
  const refs = [...new Set(referencedTools(flow))];
  const resolveTool = toolResolver(policies);
  const calls = /* @__PURE__ */ new Map();
  let target2;
  if (flow.mode === "tools") {
    const requested = words?.[0];
    const matches = requested ? refs.filter((r) => r === requested || toolReference(r).tool === requested) : [];
    if (matches.length > 1) throw Error("choose a qualified tool: " + matches.join(" or "));
    target2 = matches[0];
    if (target2) words = words.slice(1);
    if (!target2 && refs.length === 1) target2 = refs[0];
  }
  const docs = flow.route === "context7-docs" && !target2;
  if (docs && words?.length) {
    if (input !== void 0) throw Error("use positional arguments or --args JSON");
    input = { libraryName: words[0], query: words.slice(1).join(" ") };
    words = [];
  }
  const key2 = docs && isObject(input) && typeof input.libraryName === "string" ? libraryKey(flow.libraries, input.libraryName) : void 0;
  const savedId = key2 === void 0 ? void 0 : flow.libraries?.[key2];
  const activeRefs = target2 ? [target2] : savedId && (!choice2 || choice2 === savedId) ? refs.filter((ref) => ref.endsWith(".query-docs")) : refs;
  const schemas = /* @__PURE__ */ new Map();
  for (const ref of activeRefs) {
    const { source, server, tool } = toolReference(ref), key3 = source + ":" + server;
    const policy = policies.get(server);
    let ctx = gateways.get(key3);
    if (!ctx) {
      const { entry: entry3, native: native2 } = resolveTool(ref);
      const selected = new Set(
        refs.map(toolReference).filter((t) => t.server === server && t.source === source).map((t) => t.tool)
      );
      ctx = await gateway(dir, server, entry3, policy, /* @__PURE__ */ new Set(), true, native2, selected);
      gateways.set(key3, ctx);
    }
    const schema = ctx.tools.find((t) => t.name === tool);
    if (!schema) throw Error(`tool unavailable or denied: ${ref}`);
    schemas.set(ref, schema);
    const needsCall = flow.mode !== "tools" || !!target2 || flow.route === "context7-docs" && (!!words?.length || input !== void 0);
    if (needsCall && confirmation(server, schema, ctx.entry) && !confirmed.has(ref) && !(refs.length === 1 && confirmed.has(tool)))
      throw Error(`confirm ${ref} with the user, then pass --confirm ${ref}`);
    ctx.confirmed.add(server + "." + tool);
    calls.set(ref, { ctx, tool });
  }
  const invoke = async (ref, value) => {
    const { ctx, tool } = calls.get(ref);
    return toolResult(ctx, tool, value);
  };
  if (flow.mode === "tools" && !target2 && !(flow.route === "context7-docs" && (words?.length || input !== void 0))) {
    if (words?.length) throw Error("choose one of " + refs.map((r) => toolReference(r).tool).join(", "));
    console.log(
      JSON.stringify(
        [...schemas].map(([ref, t]) => ({
          tool: toolReference(ref).tool,
          inputSchema: t.inputSchema,
          description: t.description
        })),
        null,
        2
      )
    );
    return;
  }
  if (words?.length) {
    if (input !== void 0) throw Error("use positional arguments or --args JSON");
    const schema = target2 ? schemas.get(target2)?.inputSchema : void 0;
    const free = schema?.required?.filter((k) => !Object.hasOwn(flow.defaults ?? {}, k));
    if (free && free.length > 1) throw Error("supply --args with " + free.join(", "));
    const key3 = free?.[0] ?? flow.inputKey;
    if (schema && !key3) throw Error("this tool accepts named arguments via --args");
    const property = key3 ? schema?.properties?.[key3] : void 0;
    input = positional(
      words.join(" "),
      key3,
      typeof property === "object" && typeof property?.type === "string" ? property.type : flow.inputType
    );
  }
  if (flow.defaults) {
    if (input !== void 0 && (!input || typeof input !== "object" || Array.isArray(input)))
      throw Error("expected named arguments");
    input = { ...input, ...flow.defaults };
  }
  if (target2) {
    const required = schemas.get(target2)?.inputSchema?.required ?? [];
    if (required.some((k) => !input || typeof input !== "object" || !Object.hasOwn(input, k)))
      throw Error("required input: " + required.join(", "));
  }
  let result;
  if (docs) result = await documentation(name, input, refs, savedId, choice2, invoke);
  else if (target2) result = await invoke(target2, input ?? {});
  else result = await executeComposition(name, flow, input ?? {}, confirmed, invoke);
  if (displayResult) showResult(result, calls.size > 0 && [...gateways.values()].every((ctx) => ctx.policy?.output === "inline"));
  return result;
}
async function codeMode(command3, args2) {
  let dir;
  let pending;
  const gateways = /* @__PURE__ */ new Map();
  const start = Date.now();
  try {
    if (command3 === "codemode" && (!args2.length || args2.length <= 2 && ["--help", "-h"].includes(args2.at(-1)))) {
      console.log(
        [
          "sk add <name> --tool [source:]server.tool [--script file.ts] [--cli command args...]",
          "sk codemode add [task] [--append] [--from source] [--tool name]... [--set field=value]",
          "sk codemode add <docs-task> --library <name> [--choice /owner/library]    Save a library choice",
          "sk run <task> [arguments...] [--args JSON]",
          "sk codemode update --check               Compare saved npm versions with latest",
          "sk codemode update [package|workflow]    Pick and verify a new version",
          "sk codemode run <workflow> [--args JSON] [--confirm tool]",
          "sk codemode run <servers> <file|workflow> [--args JSON] [--confirm server.tool]",
          "sk codemode list [server] | types <servers> | gen <server> [folder] | apply [--dry-run|--undo]"
        ].join("\n")
      );
      return 0;
    }
    const policies = codePolicies();
    if (command3 === "codemode" && (args2[0] === "add" || args2[0] === "update")) {
      const { author: author2 } = await Promise.resolve().then(() => (init_codemode_author(), codemode_author_exports));
      return await author2(
        args2,
        policies,
        async (server, entry3, native2) => {
          mkdirSync17(stateDir(), { recursive: true, mode: 448 });
          dir ??= mkdtempSync3(join25(stateDir(), "cm-"));
          const g = await gateway(dir, server, entry3, void 0, /* @__PURE__ */ new Set(), false, native2);
          try {
            return g.tools;
          } finally {
            await g.native?.close();
          }
        },
        async (name, flow, input2, confirmed2, trialPolicies, displayResult) => {
          mkdirSync17(stateDir(), { recursive: true, mode: 448 });
          dir ??= mkdtempSync3(join25(stateDir(), "cm-"));
          const connections = /* @__PURE__ */ new Map();
          try {
            return await runComposition(name, flow, input2, confirmed2, trialPolicies, connections, dir, void 0, void 0, displayResult);
          } finally {
            await Promise.allSettled([...connections.values()].map((g) => g.native?.close()));
          }
        }
      );
    }
    if (command3 === "codemode" && args2[0] === "list") {
      if (args2.length > 2) throw Error("usage: sk codemode list [server]");
      if (!args2[1]) for (const [id2, flow] of compositions()) console.log(`${id2}  ${flow.steps.length} step(s)`);
      for (const [server, policy] of policies) {
        if (!args2[1] || args2[1] === server)
          for (const [workflow2, spec] of policy.workflows ?? [])
            console.log(`${server}.${workflow2}  ${spec.file ?? spec.tool}`);
      }
      return 0;
    }
    if (command3 === "codemode" && args2[0] === "apply") return await applyMode(args2.slice(1), policies);
    const rest2 = [...args2];
    const confirmed = /* @__PURE__ */ new Set();
    while (rest2.includes("--confirm")) {
      const i = rest2.indexOf("--confirm"), value = rest2[i + 1];
      const parts = value?.split(".");
      if (value?.includes(":")) toolReference(value);
      if (!parts || !value.includes(":") && (parts.length > 2 || !parts.every(validMcpName)))
        throw Error("--confirm needs a tool name or server.tool");
      confirmed.add(value);
      rest2.splice(i, 2);
    }
    if ((command3 === "run" || command3 === "codemode" && rest2[0] === "run") && compositions().has(command3 === "run" ? rest2[0] : rest2[1])) {
      const [name, ...tokens] = command3 === "run" ? rest2 : rest2.slice(1);
      const flow = compositions().get(name);
      if ([...policies.values()].some((p) => p.workflows?.has(name))) throw Error("ambiguous workflow " + name);
      let input2, choice2;
      const words = [];
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === "--args") {
          if (tokens[i + 1] === void 0) throw Error("--args needs JSON");
          input2 = readInput(tokens[++i]);
        } else if (tokens[i] === "--choice") {
          choice2 = tokens[++i];
          if (!choice2) throw Error("--choice needs a library ID");
        } else words.push(tokens[i]);
      }
      mkdirSync17(stateDir(), { recursive: true, mode: 448 });
      dir = mkdtempSync3(join25(stateDir(), "cm-"));
      await runComposition(name, flow, input2, confirmed, policies, gateways, dir, words, choice2);
      return 0;
    }
    if (command3 === "run") {
      const [name, ...params] = rest2;
      const match = [...policies.values()].filter((p) => p.workflows?.has(name));
      if (match.length !== 1) throw Error((match.length ? "ambiguous" : "unknown") + " task " + name);
      if (params.length && params[0] !== "--args") throw Error("this legacy workflow accepts --args JSON");
      return await codeMode("codemode", ["run", ...args2]);
    }
    if (command3 === "codemode" && rest2[0] === "run" && (rest2.length === 2 || rest2[2] === "--args")) {
      const matches = [...policies].filter(([, policy]) => policy.workflows?.has(rest2[1]));
      if (matches.length !== 1)
        throw Error(matches.length ? "ambiguous workflow, supply its server" : `unknown workflow ${rest2[1]}`);
      rest2.splice(1, 0, matches[0][0]);
    }
    const [operation, selector, scriptOrName] = rest2;
    const listing = command3 === "tool" && operation === "--list";
    const direct = command3 === "tool" && !listing;
    const usage3 = "usage: sk tool --list [server] | tool server.tool [--args JSON] | codemode gen <server> [folder] | codemode types <servers> | codemode run <server[,server...]> <script.ts|workflow> [--args JSON]";
    let names;
    let workflow;
    if (direct) {
      const [server, tool, ...extra] = (operation ?? "").split(".");
      if (!validMcpName(server) || !validMcpName(tool) || extra.length || !(rest2.length === 1 || rest2.length === 3 && selector === "--args"))
        throw Error(usage3);
      pending = { server, tool };
      if (!allowed(policies.get(server), tool)) throw Error(`denied: ${server}.${tool}`);
      names = [server];
    } else if (listing) {
      if (rest2.length > 2 || selector !== void 0 && !validMcpName(selector)) throw Error(usage3);
      names = selector ? [selector] : [];
    } else {
      names = selector?.split(",") ?? [];
      if (!names.length || !names.every(validMcpName) || new Set(names).size !== names.length) throw Error(usage3);
      if (operation === "run" && (rest2.length === 3 || rest2.length === 5 && rest2[3] === "--args")) {
        workflow = policies.get(names[0])?.workflows?.get(scriptOrName);
        if (workflow) {
          const declared = workflow.servers;
          if (names.length > 1 && (names.length !== declared.length || names.some((name) => !declared.includes(name))))
            throw Error(`workflow ${scriptOrName} declares servers ${declared.join(",")}`);
          names = declared;
        }
      } else if (!(operation === "types" && rest2.length === 2) && !(operation === "gen" && names.length === 1 && [2, 3].includes(rest2.length))) {
        throw Error(usage3);
      }
    }
    const multi = names.length > 1;
    if (multi && [...confirmed].some((name) => !name.includes(".")))
      throw Error("multi-server workflows require --confirm server.tool");
    const withPorter = hasPorter();
    const servers = names.length && names.every((name) => policies.get(name)?.npm) ? /* @__PURE__ */ new Map() : discover("all", withPorter).servers;
    for (const [name, policy] of policies) if (policy.npm) servers.set(name, npmEntry(policy.npm));
    mkdirSync17(stateDir(), { recursive: true, mode: 448 });
    dir = mkdtempSync3(join25(stateDir(), "cm-"));
    let failures = 0;
    for (const server of listing && !names.length ? [...servers.keys()].filter(validMcpName).sort() : names) {
      try {
        const policy = policies.get(server);
        const context = await gateway(
          dir,
          server,
          servers.get(server),
          policy,
          confirmed,
          multi,
          !!policy?.npm || !withPorter
        );
        gateways.set(server, context);
        if (listing) console.log(`${server}: ${context.tools.map((t) => t.name).join(", ")}`);
      } catch (error) {
        if (!listing) throw error;
        console.error(`${server}: ${error instanceof Error ? error.message : String(error)}`);
        failures++;
      }
    }
    if (listing) return failures ? 1 : 0;
    const primary = gateways.get(names[0]);
    if (direct && pending) {
      const input2 = readInput(scriptOrName);
      const { tool } = pending;
      pending = void 0;
      show(await callTool(primary, tool, input2), primary.policy?.output === "inline");
      return 0;
    }
    const { runIsolate: runIsolate2 } = await Promise.resolve().then(() => (init_codemode_runtime(), codemode_runtime_exports));
    const providers = [...gateways.values()].map(({ server, tools }) => ({ server, tools }));
    if (operation !== "run") {
      const { types } = await runIsolate2(null, providers);
      if (typeof types !== "string") throw Error("Code Mode did not return tool declarations");
      if (operation === "types") console.log(types);
      else
        printSkill(
          primary.server,
          primary.tools,
          types,
          scriptOrName ? resolve15(scriptOrName) : library,
          primary.policy?.workflows
        );
      return 0;
    }
    const input = readInput(rest2[4]);
    let code;
    if (workflow?.tool) {
      if (!primary.tools.some((tool) => tool.name === workflow.tool))
        throw Error(`tool unavailable or denied: ${primary.server}.${workflow.tool}`);
      providers[0].tools = primary.tools.filter((tool) => tool.name === workflow.tool);
      code = { tool: workflow.tool };
    } else {
      const script = workflow?.file ?? scriptOrName;
      code = readFileSync25(script, "utf8").replace(/^\s*export\s+default\s+/, "");
      if (/\.[cm]?ts$/.test(script)) {
        const { transform } = await import("esbuild");
        code = (await transform(code, { loader: "ts", target: "es2022" })).code;
      }
    }
    const { result } = await runIsolate2(
      code,
      providers,
      async (server, tool, args3) => {
        const context = gateways.get(server);
        if (!context) throw Error(`server unavailable in this workflow: ${server}`);
        return await toolResult(context, tool, args3);
      },
      input
    );
    showResult(
      result,
      [...gateways.values()].every((ctx) => ctx.policy?.output === "inline")
    );
    return 0;
  } catch (error) {
    console.error("sk: " + (error instanceof Error ? error.message : String(error)));
    return 2;
  } finally {
    if (pending)
      append({
        ts: new Date(start).toISOString(),
        event: "gateway",
        agent: "sk",
        ...pending,
        exit: 2,
        bytes: 0,
        durationMs: Date.now() - start
      });
    await Promise.allSettled([...gateways.values()].map((gateway2) => gateway2.native?.close()));
    if (dir) rmSync11(dir, { recursive: true, force: true });
  }
}
var allowed, resultDir;
var init_codemode = __esm({
  "src/codemode.ts"() {
    "use strict";
    init_context7_task();
    init_manifest_data();
    init_library();
    init_paths();
    init_telemetry();
    init_manifest_layers();
    init_codemode_config();
    init_composition();
    init_mcp_registrations();
    allowed = (policy, tool) => !policy?.deny.includes(tool) && (!policy?.allow || policy.allow.includes(tool));
    resultDir = () => join25(stateDir(), "tool-results");
  }
});

// src/service.mjs
var service_exports = {};
__export(service_exports, {
  service: () => service,
  serviceUnit: () => serviceUnit
});
import { spawnSync as spawnSync12 } from "node:child_process";
import { existsSync as existsSync25, readFileSync as readFileSync26, rmSync as rmSync12 } from "node:fs";
import { homedir as homedir7 } from "node:os";
import { join as join26 } from "node:path";
function serviceUnit(platform, port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Port must be 1 through 65535");
  const argv = [
    process.execPath,
    cliPath,
    "mcp",
    "--http",
    "127.0.0.1:" + port
  ];
  const env2 = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  if ([...argv, ...Object.values(env2)].some((s) => /[\r\n\0]/.test(s)))
    throw Error("Unsupported newline in service path");
  if (platform === "darwin")
    return {
      file: join26(homedir7(), "Library", "LaunchAgents", "dev.sk.library.plist"),
      text: '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n<key>Label</key><string>dev.sk.library</string>\n<key>ProgramArguments</key><array>' + argv.map((v) => "<string>" + xml(v) + "</string>").join("") + "</array>\n<key>EnvironmentVariables</key><dict>" + Object.entries(env2).map(([k, v]) => "<key>" + k + "</key><string>" + xml(v) + "</string>").join("") + "</dict>\n<key>KeepAlive</key><true/>\n</dict></plist>\n"
    };
  if (platform === "linux")
    return {
      file: join26(process.env.XDG_CONFIG_HOME ?? join26(homedir7(), ".config"), "systemd", "user", "sk-library.service"),
      text: "[Unit]\nDescription=sk library MCP server\n[Service]\nExecStart=" + argv.map(unit).join(" ") + "\n" + Object.entries(env2).map(([k, v]) => "Environment=" + unit(k + "=" + v)).join("\n") + "\nRestart=on-failure\n[Install]\nWantedBy=default.target\n"
    };
  throw Error("Shared HTTP service installation requires launchd or systemd");
}
function manage(bin, args2) {
  const r = spawnSync12(bin, args2, { stdio: "inherit", timeout: 15e3 });
  if (r.error || r.status !== 0) throw Error(bin + " did not complete");
}
function service(args2) {
  const [verb, ...flags2] = args2, pi = flags2.indexOf("--port"), port = pi < 0 ? 7339 : Number(flags2.splice(pi, 2)[1]);
  const start = flags2.includes("--start"), dry = flags2.includes("--dry-run");
  if (!["install", "remove"].includes(verb) || flags2.some((s) => !["--start", "--dry-run"].includes(s)) || verb === "remove" && start)
    throw Error("usage: sk service install [--port 7339] [--start] [--dry-run] | remove [--dry-run]");
  const receipt3 = join26(stateDir(), "service.json");
  const old = existsSync25(receipt3) ? JSON.parse(readFileSync26(receipt3, "utf8")) : null;
  if (verb === "remove" && !old) return 0;
  const { file, text } = verb === "remove" ? old : serviceUnit(process.platform, port);
  const now2 = existsSync25(file) ? readFileSync26(file, "utf8") : null;
  if (now2 !== null && (!old || now2 !== old.text))
    throw Error("Service unit is owned or edited by another installer: " + file);
  console.log(verb + " " + file);
  if (dry) return 0;
  const domain = process.platform === "darwin" ? "gui/" + process.getuid() : "";
  if (verb === "install") {
    if (old?.started && old.text !== text) throw Error("Remove the running service before changing its port");
    put3(receipt3, JSON.stringify({ file, text, started: old?.started ?? false }));
    if (now2 !== text) put3(file, text);
    if (start && !old?.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootstrap", domain, file]);
      else {
        manage("systemctl", ["--user", "daemon-reload"]);
        manage("systemctl", ["--user", "enable", "--now", "sk-library.service"]);
      }
      put3(receipt3, JSON.stringify({ file, text, started: true }));
    }
  } else {
    if (old.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootout", domain + "/dev.sk.library"]);
      else manage("systemctl", ["--user", "disable", "--now", "sk-library.service"]);
    }
    rmSync12(file, { force: true });
    rmSync12(receipt3);
  }
  return 0;
}
var xml, unit;
var init_service = __esm({
  "src/service.mjs"() {
    "use strict";
    init_distribution();
    init_paths();
    init_library();
    init_setup();
    xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    unit = (s) => '"' + s.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%").replaceAll("$", "$$") + '"';
  }
});

// src/setup.mjs
var setup_exports = {};
__export(setup_exports, {
  configFiles: () => configFiles,
  detected: () => detected,
  mcpRegistration: () => mcpRegistration,
  put: () => put3,
  setup: () => setup,
  tested: () => tested
});
import { spawnSync as spawnSync13 } from "node:child_process";
import { createHash as createHash13, randomUUID as randomUUID7 } from "node:crypto";
import {
  accessSync as accessSync3,
  constants as constants3,
  cpSync as cpSync2,
  existsSync as existsSync26,
  lstatSync as lstatSync5,
  mkdirSync as mkdirSync18,
  readFileSync as readFileSync27,
  readdirSync as readdirSync10,
  readlinkSync as readlinkSync3,
  realpathSync as realpathSync14,
  renameSync as renameSync12,
  rmSync as rmSync13,
  rmdirSync as rmdirSync4,
  statSync as statSync17,
  symlinkSync as symlinkSync3,
  writeFileSync as writeFileSync15
} from "node:fs";
import { homedir as homedir8 } from "node:os";
import { delimiter as delimiter3, dirname as dirname15, join as join27, resolve as resolve16, relative as relative6, isAbsolute as isAbsolute3 } from "node:path";
function put3(file, data) {
  if (data === null) {
    rmSync13(file, { force: true });
    return;
  }
  const target2 = existsSync26(file) ? realpathSync14(file) : file;
  mkdirSync18(dirname15(target2), { mode: 448, recursive: true });
  const tmp = target2 + "." + randomUUID7();
  try {
    writeFileSync15(tmp, data, {
      mode: entry2(target2)?.mode & 511 || 384,
      flag: "wx"
    });
    renameSync12(tmp, target2);
  } finally {
    rmSync13(tmp, { force: true });
  }
}
function detected(versions = true) {
  const configured = JSON.parse(read7(manifestPath()) ?? "{}");
  return Object.entries(AGENTS2).flatMap(([agent, defaultBin]) => {
    const bin = configured.launch?.[agent] ?? defaultBin;
    const paths = bin.includes("/") || bin.includes("\\") ? [bin] : (process.env.PATH ?? "").split(delimiter3).flatMap(
      (dir) => (process.platform === "win32" ? ["", ".exe", ".cmd"] : [""]).map((ext) => join27(dir, bin + ext))
    );
    if (!paths.some((file) => {
      try {
        accessSync3(file, constants3.X_OK);
        return statSync17(file).isFile();
      } catch {
        return false;
      }
    }))
      return [];
    if (!versions) return [{ agent, bin }];
    const p = spawnSync13(bin, ["--version"], {
      encoding: "utf8",
      timeout: 7e3
    });
    const version2 = p.stdout?.match(/\d[\w.-]*/)?.[0];
    return p.status === 0 && version2 ? [{ agent, bin, version: version2 }] : [];
  });
}
function object2(text, file) {
  const errors = [];
  const value = parse3(text ?? "{}", errors, { allowTrailingComma: true });
  if (errors.length || !value || Array.isArray(value) || typeof value !== "object")
    throw Error("Invalid config: " + file);
  return value;
}
function configFiles() {
  const homes = agentHomes();
  return {
    claude: join27(process.env.CLAUDE_CONFIG_DIR ? homes.claude : homedir8(), ".claude.json"),
    opencode: process.env.OPENCODE_CONFIG ?? ["opencode.jsonc", "opencode.json"].map((n) => join27(homes.opencode, n)).find(existsSync26) ?? join27(homes.opencode, "opencode.json")
  };
}
function mcpRegistration(agent) {
  const env2 = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  return agent === "claude" ? { type: "stdio", command: process.execPath, args: [cli, "mcp"], env: env2 } : {
    type: "local",
    command: [process.execPath, cli, "mcp", "--text"],
    environment: env2,
    enabled: true
  };
}
function treeDigest(dir) {
  const hash4 = createHash13("sha256");
  function visit3(path, rel) {
    const st = lstatSync5(path);
    hash4.update(JSON.stringify([rel, st.mode & 511, st.isFile() ? "file" : st.isDirectory() ? "dir" : "link"]));
    if (st.isDirectory()) for (const n of readdirSync10(path).sort()) visit3(join27(path, n), join27(rel, n));
    else if (st.isSymbolicLink()) hash4.update(readlinkSync3(path));
    else if (st.isFile()) hash4.update(createHash13("sha256").update(readFileSync27(path)).digest());
    else throw Error("Unsupported file in skill: " + path);
  }
  visit3(dir, ".");
  return hash4.digest("hex");
}
function adoptions(names) {
  const byName = /* @__PURE__ */ new Map(), moves = [];
  const h = agentHomes();
  const roots = new Set(
    [...names, "shared"].map((a) => join27(h[a], "skills")).filter(existsSync26).map((p) => realpathSync14(p))
  );
  for (const root of roots)
    for (const n of readdirSync10(root)) {
      const src = join27(root, n);
      if (n === "sk" || n.startsWith(".") || !existsSync26(join27(src, "SKILL.md"))) continue;
      if (entry2(src).isSymbolicLink()) {
        console.log("Existing linked skill kept at " + src);
        continue;
      }
      const dest = join27(library, n);
      if (src === dest || existsSync26(dest) && realpathSync14(dest) === realpathSync14(src)) continue;
      const inside2 = relative6(src, resolve16(dest));
      if (!inside2.startsWith("..") && !isAbsolute3(inside2)) throw Error("Library is inside " + src);
      const digest3 = treeDigest(src);
      if (byName.has(n) && byName.get(n) !== digest3 || entry2(dest) && treeDigest(dest) !== digest3)
        throw Error("Different copies of " + n + " need separate names before adoption");
      byName.set(n, digest3);
      moves.push({
        src,
        dest,
        digest: digest3,
        keep: !!entry2(dest),
        backup: join27(dirname15(root), ".sk-adopt-" + randomUUID7(), n)
      });
    }
  return moves;
}
function moveSkill(m) {
  if (entry2(m.backup)) return;
  if (!entry2(m.src) || treeDigest(m.src) !== m.digest) throw Error("Skill changed before adoption: " + m.src);
  if (!entry2(m.dest)) {
    mkdirSync18(dirname15(m.dest), { recursive: true });
    const stage = m.dest + ".sk-" + randomUUID7();
    try {
      cpSync2(m.src, stage, { recursive: true, verbatimSymlinks: true });
      if (treeDigest(stage) !== m.digest) throw Error("Copy verification failed: " + m.src);
      renameSync12(stage, m.dest);
    } finally {
      rmSync13(stage, { recursive: true, force: true });
    }
  }
  if (treeDigest(m.dest) !== m.digest) throw Error("Library copy changed: " + m.dest);
  mkdirSync18(dirname15(m.backup), { recursive: true, mode: 448 });
  renameSync12(m.src, m.backup);
}
function undoMove(m) {
  if (!entry2(m.backup)) return;
  if (entry2(m.src)) throw Error("Restore destination already exists: " + m.src);
  renameSync12(m.backup, m.src);
  rmdirSync4(dirname15(m.backup));
}
function prepareFiles(names, manifest, desired) {
  const files4 = [];
  function json(file, patches, owned3 = false) {
    const before = read7(file), original = object2(before, file);
    let after = before;
    for (const { path, value } of patches) {
      if (same3(get(original, path), value)) continue;
      if (!owned3 && get(original, path) !== void 0)
        throw Error("Existing registration at " + file + " (" + path.join(".") + ")");
      after = edit2(after, path, value);
    }
    if (before !== after) files4.push({ file, before, after, patches });
  }
  const mFile = manifestPath();
  json(
    mFile,
    Object.entries(desired).filter(([k, v]) => !same3(manifest[k], v)).map(([k, value]) => ({ path: [k], value })),
    true
  );
  const h = agentHomes(), configs = configFiles();
  for (const agent of names.filter((a) => configs[a]))
    json(configs[agent], [
      {
        path: agent === "claude" ? ["mcpServers", "lib"] : object2(read7(configs[agent]), configs[agent]).mcp?.servers ? ["mcp", "servers", "lib"] : ["mcp", "lib"],
        value: mcpRegistration(agent)
      }
    ]);
  if (names.includes("codex")) {
    const file = join27(h.codex, "AGENTS.md"), before = read7(file);
    const line = "For a request to find or use a skill, read " + join27(h.codex, "skills", "sk", "SKILL.md") + ".";
    if (!before?.includes(line)) {
      const block = (before && !before.endsWith("\n") ? "\n" : "") + line + "\n";
      files4.push({ file, before, after: (before ?? "") + block, block });
    }
  }
  return files4;
}
function undoFile(f) {
  const now2 = read7(f.file);
  if (now2 === f.before) return;
  if (now2 === f.after) {
    put3(f.file, f.before);
    return;
  }
  if (now2 === null) return;
  if (f.block) {
    if (now2.includes(f.block)) put3(f.file, now2.replace(f.block, ""));
    return;
  }
  const orig = object2(f.before, f.file), cur = object2(now2, f.file);
  let edited = now2;
  for (const { path, value } of f.patches) {
    if (!same3(get(cur, path), value)) continue;
    edited = edit2(edited, path, get(orig, path));
    if (path.length === 2 && !Object.hasOwn(orig, path[0]) && !Object.keys(object2(edited, f.file)[path[0]] ?? {}).length)
      edited = edit2(edited, [path[0]], void 0);
  }
  if (edited !== now2) put3(f.file, f.before === null && !Object.keys(object2(edited, f.file)).length ? null : edited);
}
function ownedLinks(names) {
  const homes = agentHomes(), paths = /* @__PURE__ */ new Set();
  for (const name of names) {
    const path = join27(homes[name], "skills", "sk");
    if (entry2(path)) continue;
    if (name === "claude" && (read7(join27(homes.claude, "plugins", "installed_plugins.json")) ?? "").includes('"sk@sk"'))
      continue;
    paths.add(path);
  }
  return [...paths];
}
function options(args2) {
  const o = {};
  for (let i = 0; i < args2.length; i++) {
    const key2 = args2[i];
    if (["--dir", "--repo", "--ref"].includes(key2) && args2[i + 1] && !args2[i + 1].startsWith("--"))
      o[key2.slice(2)] = args2[++i];
    else if (["--adopt", "--empty", "--dry-run"].includes(key2)) o[key2.slice(2)] = true;
    else throw Error("usage: sk setup [--adopt | --empty | --dir folder | --repo url [--ref ref]] [--dry-run]");
  }
  if ([o.adopt, o.empty, o.dir, o.repo].filter(Boolean).length > 1 || o.ref && !o.repo)
    throw Error("Choose one library source");
  return o;
}
async function setup(command3, args2) {
  const o = options(args2), dry = o["dry-run"];
  if (command3 !== "setup" && Object.keys(o).some((k) => k !== "dry-run"))
    throw Error("usage: sk " + command3 + " [--dry-run]");
  const lock = join27(stateDir(), "setup.lock");
  if (!dry) {
    mkdirSync18(stateDir(), { recursive: true, mode: 448 });
    try {
      writeFileSync15(lock, String(process.pid), { flag: "wx", mode: 384 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      throw Error("Another setup holds " + lock);
    }
  }
  try {
    let r = JSON.parse(read7(receipt2()) ?? "null");
    if (r && r.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
    if (command3 === "uninstall") {
      if (existsSync26(join27(stateDir(), "service.json")))
        (await Promise.resolve().then(() => (init_service(), service_exports))).service(["remove", ...dry ? ["--dry-run"] : []]);
      if (!r) {
        console.log("No sk setup receipt for this profile.");
        return 0;
      }
      console.log("Restore " + r.files.map((f) => f.file).join(", "));
      if (dry) return 0;
      if (installHooks(true, r.hooks) !== 0) throw Error("Could not restore hooks");
      const orig = object2(
        r.files.find((f) => f.file === manifestPath())?.before ?? JSON.stringify(r.originalManifest),
        manifestPath()
      );
      for (const link2 of r.addedLinks ?? []) {
        if (entry2(link2.path)?.isSymbolicLink() && readlinkSync3(link2.path) === link2.target) rmSync13(link2.path);
      }
      if (r.syncLock && read7(r.syncLock.file) === r.syncLock.after) put3(r.syncLock.file, r.syncLock.before);
      const syncState = join27(stateDir(), "sync.json");
      if (existsSync26(syncState) && r.addedLinks?.length) {
        const state2 = JSON.parse(read7(syncState));
        state2.links = state2.links.filter((l) => !r.addedLinks.some((owned3) => same3(l, owned3)));
        put3(syncState, !state2.links.length && !r.hadSyncState ? null : JSON.stringify(state2, null, 2) + "\n");
      }
      const exactCodex = r.codex && Object.hasOwn(r.codex, "installed") && read7(r.codex.file) === r.codex.installed;
      for (const f of [...r.files].reverse()) undoFile(f);
      applyWorkflowMenus(planWorkflowMenus(manifestPath(), void 0, true), false);
      menus(orig, catalog(), {
        dry: false,
        unattended: false,
        sourceRoot: library
      });
      if (r.codex) {
        const c = r.codex, now2 = read7(c.file);
        if (exactCodex && now2 !== c.before) put3(c.file, c.before);
        else if (c.before === null && now2 === "") put3(c.file, null);
        if (c.before !== null && now2 === c.before + "\n") put3(c.file, c.before);
        if (!c.hadBackup && read7(c.file + ".bak-sk-menu") === c.before && c.before !== null)
          rmSync13(c.file + ".bak-sk-menu");
      }
      for (const l of r.links) if (entry2(l)?.isSymbolicLink() && readlinkSync3(l) === r.skillDir) rmSync13(l);
      for (const m of r.moves) undoMove(m);
      for (const { dest, digest: digest3, keep } of r.moves)
        if (!keep && entry2(dest) && treeDigest(dest) === digest3) rmSync13(dest, { recursive: true });
      rmSync13(receipt2());
      console.log("Restored setup-managed files. Restart open agent sessions.");
      return 0;
    }
    if (!r) {
      if (command3 === "update") throw Error("Run sk setup first");
      const manifest = object2(read7(manifestPath()), manifestPath());
      const names = detected(false).map((a) => a.agent).filter((a) => !manifest.agents || manifest.agents.includes(a));
      if (!names.length) throw Error("No installed harness found on PATH");
      if (!o.adopt && !o.empty && !o.dir && !o.repo && !existsSync26(manifestPath())) {
        console.log(
          "Library choices: adopt existing skills (--adopt), use a repository (--repo URL) or folder (--dir PATH), or start empty (--empty)."
        );
        if (process.stdin.isTTY) {
          const rl = (await import("node:readline/promises")).createInterface({
            input: process.stdin,
            output: process.stdout
          });
          try {
            const choice2 = (await rl.question("Library [empty/adopt/repo/directory]: ")).trim();
            if (choice2 === "adopt") o.adopt = true;
            else if (choice2 === "repo" || choice2 === "directory") {
              const v = (await rl.question(choice2 + " path or URL: ")).trim();
              if (!v) throw Error("Missing library location");
              o[choice2 === "repo" ? "repo" : "dir"] = v;
            } else if (choice2 && choice2 !== "empty") throw Error("Unknown library choice");
          } finally {
            rl.close();
          }
        }
      }
      if (o.dir && !statSync17(resolve16(o.dir)).isDirectory()) throw Error("Source is not a directory");
      const desired = {
        ...manifest,
        version: manifest.version ?? 1,
        skills: manifest.skills ?? {},
        agents: manifest.agents ?? names,
        menu: true
      };
      if (o.dir || o.repo) {
        if (manifest.source || manifest.sources)
          throw Error("This manifest already has sources. Use sk init to edit them.");
        desired.sources = [
          {
            name: "team",
            ...o.dir ? { dir: resolve16(o.dir) } : { repo: o.repo, ...o.ref && { ref: o.ref } }
          }
        ];
      }
      const codexFile = join27(agentHomes().codex, "config.toml");
      r = {
        installedAt: (/* @__PURE__ */ new Date()).toISOString(),
        manifest: manifestPath(),
        names,
        originalManifest: manifest,
        hadSyncState: existsSync26(join27(stateDir(), "sync.json")),
        previousLinks: JSON.parse(read7(join27(stateDir(), "sync.json")) ?? '{"links":[]}').links,
        syncLock: { file: lockPath(manifestPath()), before: read7(lockPath(manifestPath())) },
        files: prepareFiles(names, manifest, desired),
        skillDir,
        links: ownedLinks(names),
        moves: o.adopt ? adoptions(names) : [],
        hooks: names.filter((n) => !existsSync26(hookReceipt(n))),
        codex: names.includes("codex") ? {
          file: codexFile,
          before: read7(codexFile),
          hadBackup: existsSync26(codexFile + ".bak-sk-menu")
        } : null
      };
    }
    if (r.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
    console.log("Set up " + r.names.join(", ") + ". Library: " + (o.dir ?? o.repo ?? library));
    for (const f of r.files) console.log("  configure " + f.file);
    for (const m of r.moves) console.log("  adopt " + m.src + " into " + m.dest + " (backup " + m.backup + ")");
    if (dry) return 0;
    if (!existsSync26(receipt2())) save(r);
    if (command3 === "update" && r.skillDir !== skillDir) {
      for (const f of r.files.filter((f2) => f2.patches)) {
        for (const p of f.patches) {
          if (p.path.at(-1) !== "lib") continue;
          const current2 = read7(f.file);
          if (!same3(get(object2(current2, f.file), p.path), p.value)) throw Error("Registration changed: " + f.file);
          const agent = p.path[0] === "mcp" ? "opencode" : "claude";
          p.value = mcpRegistration(agent);
          f.after = edit2(f.after, p.path, p.value);
          put3(f.file, edit2(current2, p.path, p.value));
        }
      }
      for (const path of r.links) if (entry2(path)?.isSymbolicLink() && readlinkSync3(path) === r.skillDir) rmSync13(path);
      r.skillDir = skillDir;
      save(r);
    }
    for (const n of r.names) mkdirSync18(agentHomes()[n], { recursive: true });
    for (const m of r.moves) moveSkill(m);
    for (const f of r.files) if (read7(f.file) === f.before) put3(f.file, f.after);
    for (const l of r.links)
      if (!entry2(l)) {
        mkdirSync18(dirname15(l), { recursive: true });
        symlinkSync3(skillDir, l, process.platform === "win32" ? "junction" : "dir");
      }
    if (installHooks(false, r.names) !== 0 || sync([]) !== 0)
      throw Error("Setup incomplete. Fix the reported problem and rerun sk setup.");
    const currentLinks = JSON.parse(read7(join27(stateDir(), "sync.json")) ?? '{"links":[]}').links;
    if (!r.addedLinks) r.addedLinks = currentLinks.filter((l) => !r.previousLinks.some((old) => same3(old, l)));
    if (!Object.hasOwn(r.syncLock, "after")) r.syncLock.after = read7(r.syncLock.file);
    if (r.codex && !Object.hasOwn(r.codex, "installed")) r.codex.installed = read7(r.codex.file);
    save(r);
    if (r.names.includes("codex")) console.log("Open /hooks in Codex and trust the sk hooks.");
    if (r.names.includes("cursor")) console.log("Trust your workspace in Cursor.");
    console.log("Restart open agent sessions. Run sk doctor after using a library skill.");
    return 0;
  } finally {
    if (!dry) rmSync13(lock, { force: true });
  }
}
var cli, skillDir, receipt2, read7, entry2, same3, save, tested, get, edit2;
var init_setup = __esm({
  "src/setup.mjs"() {
    "use strict";
    init_distribution();
    init_main();
    init_launch();
    init_paths();
    init_library();
    init_hook_install();
    init_sync();
    init_menu();
    init_workflow_menus();
    init_sources();
    cli = cliPath;
    skillDir = dirname15(dirname15(cli));
    receipt2 = () => join27(stateDir(), "setup.json");
    read7 = (file) => existsSync26(file) ? readFileSync27(file, "utf8") : null;
    entry2 = (file) => lstatSync5(file, { throwIfNoEntry: false });
    same3 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    save = (r) => put3(receipt2(), JSON.stringify(r));
    tested = {
      claude: "2.1.332",
      codex: "0.172.0",
      cursor: "2026.11.22-e9042b2",
      opencode: "2.4.2"
    };
    get = (obj, path) => path.reduce((v, k) => v?.[k], obj);
    edit2 = (text, path, value) => applyEdits(
      text ?? "{}",
      modify(text ?? "{}", path, value, {
        formattingOptions: { insertSpaces: true, tabSize: 2 }
      })
    );
  }
});

// src/doctor.mjs
var doctor_exports = {};
__export(doctor_exports, {
  doctor: () => doctor
});
import { randomBytes as randomBytes2 } from "node:crypto";
import { spawn as spawn3 } from "node:child_process";
import { existsSync as existsSync27, readFileSync as readFileSync28 } from "node:fs";
import { join as join28 } from "node:path";
import { createInterface as createInterface3 } from "node:readline";
async function native(bin, args2, conversation, env2 = process.env) {
  const child = spawn3(bin, args2, { env: env2, stdio: ["pipe", "pipe", "ignore"] });
  const timer = setTimeout(() => child.kill("SIGKILL"), 2e4);
  const messages = [];
  const send2 = (message) => child.stdin.write(JSON.stringify(message) + "\n");
  child.stdin.on("error", () => {
  });
  const lines = createInterface3({ input: child.stdout });
  const done = new Promise((res, rej) => {
    child.on("error", rej);
    child.on("close", res);
  });
  try {
    conversation?.(send2);
    if (!conversation) child.stdin.end();
    for await (const line of lines) {
      messages.push(line);
      if (conversation) {
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (conversation(send2, m)) {
          child.kill();
          break;
        }
      }
    }
    await done;
    return messages.join("\n");
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}
async function openCodeCommands(bin, expected) {
  const env2 = { ...process.env, OPENCODE_PASSWORD: randomBytes2(32).toString("hex") };
  const child = spawn3(bin, ["serve", "--stdio", "--hostname", "127.0.0.1", "--port", "0"], {
    env: env2,
    stdio: ["pipe", "pipe", "ignore"]
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 2e4);
  const lines = createInterface3({ input: child.stdout });
  let session, remote2;
  const api = (...args2) => native(bin, ["api", "--server", remote2, ...args2], void 0, env2);
  try {
    for await (const line of lines) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (!message.url) continue;
      const url = new URL(message.url);
      if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") throw Error("Expected local OpenCode server");
      remote2 = url.origin;
      session = JSON.parse(
        await api(
          "session.create",
          "--data",
          JSON.stringify({ title: "sk doctor", location: { directory: process.cwd() } })
        )
      ).data?.id;
      if (!session) throw Error("OpenCode did not open the probe session");
      for (let attempt = 0; attempt < 8; attempt++) {
        const list2 = await api("command.list");
        if (list2.includes(JSON.stringify(expected)) || attempt === 7) return list2;
        await new Promise((resolve18) => setTimeout(resolve18, 250));
      }
    }
    throw Error("OpenCode did not start");
  } finally {
    if (session) await api("session.remove", "--param", "sessionID=" + session);
    clearTimeout(timer);
    child.stdin.end();
    child.kill();
  }
}
async function menu(agent, bin, s, rows2) {
  if (!s) return { ok: false, detail: "library is empty" };
  if (agent === "claude") {
    const log = await native(bin, [
      "-p",
      "--verbose",
      "--no-session-persistence",
      "--output-format",
      "stream-json",
      "--",
      "/context"
    ]);
    const init2 = log.split("\n").map((x) => {
      try {
        return JSON.parse(x);
      } catch {
        return {};
      }
    }).find((x) => x.subtype === "init");
    const name = claudeCommandName(s.id);
    const short = init2?.slash_commands?.includes(name) && claudeCommandId(agentHomes().claude, name) === s.id;
    const mcp2 = init2?.slash_commands?.includes("mcp__lib__" + s.id) ?? false;
    return { ok: !!short || mcp2, detail: short ? "Claude session command /" + name : "Claude session command list" };
  }
  if (agent === "codex") {
    const result = await native(bin, ["app-server", "--stdio"], (send2, msg) => {
      if (!msg)
        send2({
          method: "initialize",
          id: 1,
          params: {
            clientInfo: { name: "sk", version: "1" },
            capabilities: { experimentalApi: true }
          }
        });
      if (msg?.id === 1) {
        send2({ method: "initialized" });
        send2({
          id: 2,
          method: "skills/list",
          params: { cwds: [process.cwd()], forceReload: true }
        });
      }
      return msg?.id === 2;
    });
    const lists = result.split("\n").map((s2) => {
      try {
        return JSON.parse(s2);
      } catch {
        return {};
      }
    }).find((m) => m.id === 2)?.result?.data ?? [];
    return {
      ok: lists.some(
        (l) => l.skills?.some((k) => [s.id, "lib:" + s.id].includes(k.name) && k.path?.includes("/plugins/cache/sk/lib/"))
      ),
      detail: "Codex skills/list"
    };
  }
  if (agent === "opencode") {
    const list2 = await openCodeCommands(bin, "lib:" + s.id.replaceAll(":", "_"));
    let found = false;
    try {
      const result = JSON.parse(list2);
      const commands = Array.isArray(result) ? result : result.data;
      found = commands?.some((x) => x.name === "lib:" + s.id.replaceAll(":", "_")) ?? false;
    } catch {
    }
    return { ok: found, detail: "OpenCode command.list" };
  }
  const installed2 = existsSync27(join28(agentHomes().cursor, "skills", "sk-library", folder(s.id), "SKILL.md"));
  const observed = rows2.some((r) => r.event === "skill" && r.skill === s.name && r.via === "slash");
  return {
    ok: installed2 && observed,
    detail: observed ? "Cursor slash invocation and installed picker entry" : "open Cursor and select /" + folder(s.id) + " to verify its picker"
  };
}
async function doctor(args2) {
  const flags2 = [...args2], json = flags2.includes("--json");
  if (json) flags2.splice(flags2.indexOf("--json"), 1);
  const name = flags2.length === 2 && flags2[0] === "--skill" ? flags2[1] : void 0;
  if (flags2.length && !name) throw Error("usage: sk doctor [--skill name] [--json]");
  const receipt3 = join28(stateDir(), "setup.json");
  const since = existsSync27(receipt3) ? JSON.parse(readFileSync28(receipt3, "utf8")).installedAt : null;
  const all = catalog(), s = name ? all.find((x) => [x.name, x.id, x.path].includes(name)) : all[0];
  if (name && !s) throw Error("No local library skill named " + name);
  const { rows: rows2 } = await readUsage(void 0, new Date(Date.now() - 864e5));
  const reports = await Promise.all(
    detected().map(async ({ agent, bin, version: version2 }) => {
      const events2 = rows2.filter(
        (r) => r.agent === agent && (!since || Date.parse(r.ts) >= Date.parse(since)) && Date.now() - Date.parse(r.ts) < 864e5 && r.session
      );
      let route;
      try {
        route = await menu(agent, bin, s, events2);
      } catch {
        route = { ok: false, detail: "native menu query failed" };
      }
      const hook2 = rows2.filter(
        (r) => r.agent === agent && r.session && (!since || Date.parse(r.ts) >= Date.parse(since)) && Date.now() - Date.parse(r.ts) < 864e5
      ).filter((r) => r.event === "session-start" || r.event === "skill").at(-1);
      return {
        agent,
        version: version2,
        tested: tested[agent] === version2,
        skill: s?.id ?? null,
        menu: route,
        hook: { ok: !!hook2, lastEvent: hook2?.ts ?? null },
        ...!route.ok && { fallback: "/sk use " + (s?.target ?? "<name>") }
      };
    })
  );
  if (json) console.log(JSON.stringify(reports, null, 2));
  else
    for (const r of reports)
      console.log(
        r.agent + " " + r.version + (r.tested ? " (tested)" : " (unverified version)") + " \xB7 " + r.menu.detail + " " + (r.menu.ok ? "passed" : "unverified") + " \xB7 hook " + (r.hook.lastEvent ?? "awaiting a fresh session") + (r.fallback ? " \xB7 " + r.fallback : "")
      );
  return reports.length && reports.every((r) => r.menu.ok && r.hook.ok) ? 0 : 1;
}
var init_doctor = __esm({
  "src/doctor.mjs"() {
    "use strict";
    init_setup();
    init_paths();
    init_sources();
    init_menu();
    init_stats();
  }
});

// src/cli.mjs
var cli_exports = {};
import { spawnSync as spawnSync14 } from "node:child_process";
import {
  cpSync as cpSync3,
  existsSync as existsSync28,
  rmSync as rmSync14,
  statSync as statSync18,
  mkdirSync as mkdirSync19,
  mkdtempSync as mkdtempSync4,
  readdirSync as readdirSync11,
  readFileSync as readFileSync29,
  renameSync as renameSync13,
  writeFileSync as writeFileSync16
} from "node:fs";
import { homedir as homedir9, tmpdir as tmpdir2 } from "node:os";
import { join as join29, relative as relative7, resolve as resolve17, sep as sep4 } from "node:path";
function fail3(message) {
  process.stderr.write(`sk: ${message}
`);
  process.exit(2);
}
function skills(...cliArgs) {
  return run2(cliArgs, {});
}
function finished(bin, result) {
  if (result.error || result.signal) {
    fail3(`${bin} ${SKILLS_CLI} did not finish (${result.error?.code ?? result.signal}); no network or npm cache?`);
  }
  return result.status ?? 1;
}
function run2(cliArgs, { cwd, quiet }) {
  const [bin, pre] = {
    npx: ["npx", ["--yes"]],
    pnpm: ["pnpm", ["dlx"]],
    bun: ["bunx", []]
  }[runner] ?? fail3(`unknown runner ${runner}; use npx, pnpm or bun`);
  const windows3 = process.platform === "win32";
  const argv = [...pre, SKILLS_CLI, ...cliArgs].map(
    (a) => windows3 && /\s/.test(a) ? `"${a}"` : a
  );
  if (quiet) {
    return finished(bin, spawnSync14(bin, argv, { stdio: "ignore", shell: windows3, cwd, timeout: RUNNER_TIMEOUT }));
  }
  if (!out) {
    return finished(bin, spawnSync14(bin, argv, { stdio: "inherit", shell: windows3, timeout: RUNNER_TIMEOUT }));
  }
  const result = spawnSync14(bin, argv, {
    stdio: ["ignore", "pipe", "inherit"],
    shell: windows3,
    maxBuffer: 64 * 1024 * 1024,
    timeout: RUNNER_TIMEOUT
  });
  const status = finished(bin, result);
  save2(result.stdout?.toString() ?? "");
  return status;
}
function save2(text) {
  const file = join29(mkdtempSync4(join29(tmpdir2(), "sk-")), "skill.txt");
  writeFileSync16(file, text);
  console.log(`Saved ${text.split("\n").length} lines to ${file}. Read all of it before acting.`);
}
function use(target2, extra) {
  target2 = alias(target2);
  if (!target2) fail3("use needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const local = named2(target2) ?? (existsSync28(join29(resolve17(target2), "SKILL.md")) ? resolve17(target2) : void 0);
  if (local && extra.length === 0) return useLocal(local);
  if (local) return skills("use", local, ...extra);
  if (target2.includes("/")) return skills("use", target2, ...extra);
  fail3(`no skill named ${target2} in ${library} or .claude/skills; run: node sk.mjs find ${target2}`);
}
function useLocal(dir) {
  const skillDir2 = join29(mkdtempSync4(join29(tmpdir2(), "skills-use-")), dir.split(sep4).filter(Boolean).at(-1));
  cpSync3(dir, skillDir2, { recursive: true, dereference: true });
  const parts = [
    "You are being given a Skill to execute for the user's next request.",
    "Use the following SKILL.md as your instructions:",
    `<SKILL.md>
${readFileSync29(join29(skillDir2, "SKILL.md"), "utf8")}
</SKILL.md>`
  ];
  if (readdirSync11(skillDir2).some((n) => n !== "SKILL.md")) {
    parts.push(
      `Supporting files for this skill were downloaded to:
${skillDir2}

When the SKILL.md references relative paths, read them from that directory.`
    );
  }
  const text = `${parts.join("\n\n")}
`;
  if (out) save2(text);
  else process.stdout.write(text);
  return 0;
}
function alias(target2) {
  return target2?.replace(/^@(plugin:[^:]+:)?[^:\s]+:(?!\/\/)/, "");
}
function named2(name) {
  const all = catalog(void 0, { includeSelf: true });
  if (name.includes("/")) return all.find((skill2) => skill2.path === name)?.dir;
  let hits = all.filter((s) => s.name === name);
  if (hits.length === 0) hits = all.filter((s) => s.title === name);
  if (hits.length > 1) {
    fail3(`${hits.length} skills named ${name}: ${hits.map((s) => s.path).join(", ")}. Pick one by path`);
  }
  if (hits.length === 1) return hits[0].dir;
  const dirs = [join29(process.cwd(), ".claude", "skills"), claudeSkills];
  return dirs.map((d) => join29(d, name)).find((d) => existsSync28(join29(d, "SKILL.md")));
}
function remote(target2, extra) {
  const si = extra.indexOf("--skill");
  if (si !== -1) return { source: target2, skill: extra[si + 1] };
  const at = target2.lastIndexOf("@");
  if (at > 0 && !target2.slice(at).includes("/")) {
    return { source: target2.slice(0, at), skill: target2.slice(at + 1) };
  }
  return { source: target2, skill: void 0 };
}
function resolveDir(target2, extra) {
  if (existsSync28(join29(resolve17(target2), "SKILL.md"))) return resolve17(target2);
  const local = named2(target2);
  if (local) return local;
  if (!target2.includes("/")) {
    fail3(`no skill named ${target2} in ${library} or .claude/skills; run: node sk.mjs find ${target2}`);
  }
  const { source, skill: skill2 } = remote(target2, extra);
  const tmp = mkdtempSync4(join29(tmpdir2(), "sk-"));
  const pick = skill2 ? ["--skill", skill2] : [];
  const status = run2(["add", source, ...pick, "--copy", "-y", "-a", "claude-code"], {
    cwd: tmp,
    quiet: true
  });
  const root = join29(tmp, ".claude", "skills");
  const found = existsSync28(root) ? readdirSync11(root).filter((n) => existsSync28(join29(root, n, "SKILL.md"))) : [];
  if (status !== 0 || found.length === 0) {
    fail3(`could not fetch ${skill2 ?? "a skill"} from ${source}; use: node sk.mjs use ${target2} ${extra.join(" ")} --out`);
  }
  if (skill2) return join29(root, skill2);
  if (found.length > 1) {
    fail3(`${source} has ${found.length} skills: ${found.join(", ")}. Pick one: ${source} --skill <name>`);
  }
  return join29(root, found[0]);
}
function link(target2, extra) {
  target2 = alias(target2);
  if (!target2) fail3("link needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const dir = resolveDir(target2, extra);
  const name = folderName(dir.split(/[\\/]/).pop());
  const path = join29(claudeSkills, name);
  if (existsSync28(path) && !isOurs(path)) {
    fail3(`${path} already exists; not replacing it. Load that one, or use: node sk.mjs use ${target2} --out`);
  }
  mkdirSync19(claudeSkills, { recursive: true });
  const staged2 = mkdtempSync4(join29(claudeSkills, `.${name}.sk-`));
  writeFileSync16(join29(staged2, MARK3), JSON.stringify(owner(dir)));
  cpSync3(dir, staged2, { recursive: true, dereference: true });
  const skillFile = join29(staged2, "SKILL.md");
  const text = readFileSync29(skillFile, "utf8");
  const invocable = modelInvocable(text);
  if (invocable !== text) writeFileSync16(skillFile, invocable);
  rmSync14(path, { recursive: true, force: true });
  renameSync13(staged2, path);
  const fetched = fetchedRoot(dir);
  if (fetched) rmSync14(fetched, { recursive: true, force: true });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2e3);
  console.log(`Linked ${name} from ${dir}`);
  if (invocable !== text) console.log("Removed disable-model-invocation from the copy, so the Skill tool takes it");
  console.log(`Call the Skill tool with "${name}", then run: node "${cliPath}" unlink ${name}`);
  return 0;
}
function modelInvocable(text) {
  const fm = /^---\r?\n[\s\S]*?\r?\n---/.exec(text)?.[0];
  if (!fm) return text;
  return fm.replace(/^disable-model-invocation:.*\r?\n/m, "") + text.slice(fm.length);
}
function folderName(skill2) {
  const session = (process.env.CLAUDE_CODE_SESSION_ID || "").slice(0, 8);
  return session ? `${session}-${skill2}` : skill2;
}
function owner(source) {
  const pid = Number(process.env.CLAUDE_PID) || void 0;
  return { source, pid, session: process.env.CLAUDE_CODE_SESSION_ID };
}
function isOurs(path) {
  return existsSync28(join29(path, MARK3));
}
function readMark2(path) {
  try {
    return JSON.parse(readFileSync29(join29(path, MARK3), "utf8"));
  } catch {
    return {};
  }
}
function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function fetchedRoot(dir) {
  const parts = relative7(tmpdir2(), dir).split(sep4);
  const fetched = parts.length === 4 && /^sk-/.test(parts[0]) && parts[1] === ".claude" && parts[2] === "skills";
  return fetched ? join29(tmpdir2(), parts[0]) : void 0;
}
function unlink(given) {
  if (!given) fail3("unlink needs a skill name");
  const name = isOurs(join29(claudeSkills, given)) ? given : folderName(given);
  const path = join29(claudeSkills, name);
  if (!isOurs(path)) fail3(`${path} was not made by sk link; leaving it alone`);
  rmSync14(join29(path, "SKILL.md"), { force: true });
  const rest2 = readdirSync11(path).filter((n) => n !== MARK3);
  if (rest2.length === 0) rmSync14(path, { recursive: true, force: true });
  console.log(`Unlinked ${name}`);
  if (rest2.length > 0) console.log(`Kept ${rest2.join(", ")} in ${path} for this session`);
  return 0;
}
function prune(flags2) {
  const hook2 = flags2.includes("--hook");
  const say = hook2 ? () => {
  } : (line) => console.log(line);
  let ending;
  if (hook2) {
    try {
      const event = JSON.parse(readFileSync29(0, "utf8"));
      if (event.hook_event_name === "SessionEnd") ending = event.session_id;
    } catch {
    }
  }
  const hi = flags2.indexOf("--hours");
  const hours = hi === -1 ? 1 : Number(flags2[hi + 1]);
  if (!Number.isFinite(hours) || hours < 0) fail3("--hours needs a number of hours, 0 or more");
  const dry = flags2.includes("--dry-run");
  const tmp = tmpdir2();
  const cutoff = Date.now() - hours * 36e5;
  const verb = dry ? "would remove" : "removed";
  let links = 0;
  if (existsSync28(claudeSkills)) {
    for (const entry3 of readdirSync11(claudeSkills)) {
      const path = join29(claudeSkills, entry3);
      if (!isOurs(path)) continue;
      const { pid, session } = readMark2(path);
      const ended = ending !== void 0 && session === ending;
      if (!ended && (pid ? alive(pid) : statSync18(join29(path, MARK3)).mtimeMs > cutoff)) {
        say(`kept ${path}${pid ? ` (session ${pid} running)` : ""}`);
        continue;
      }
      if (!dry) rmSync14(path, { recursive: true, force: true });
      say(`${verb} ${path}`);
      links++;
    }
  }
  let dirs = 0;
  for (const entry3 of ending === void 0 ? readdirSync11(tmp) : []) {
    if (!/^(sk-|skills-use-)/.test(entry3)) continue;
    const path = join29(tmp, entry3);
    let st;
    try {
      st = statSync18(path);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.mtimeMs > cutoff) continue;
    if (!dry) rmSync14(path, { recursive: true, force: true });
    dirs++;
  }
  say(`${verb} ${dirs} temp folder(s) older than ${hours}h from ${tmp} and ${links} linked skill folder(s)`);
  return 0;
}
var args, runner, ri, oi, out, command2, rest, claudeSkills, SKILLS_CLI, RUNNER_TIMEOUT, MARK3;
var init_cli = __esm({
  async "src/cli.mjs"() {
    "use strict";
    init_distribution();
    init_library();
    init_sources();
    init_skill();
    init_mcp();
    init_sync();
    init_eval();
    init_hook_install();
    init_hook();
    init_index();
    init_launch();
    init_lint();
    init_manifest();
    init_paths();
    if (process.argv[2] in AGENTS2) await launch(process.argv[2], process.argv.slice(3));
    args = process.argv.slice(2);
    runner = process.env.SK_RUNNER || "npx";
    ri = args.indexOf("--runner");
    if (ri !== -1) {
      runner = args[ri + 1] || runner;
      args.splice(ri, 2);
    }
    oi = args.indexOf("--out");
    out = oi !== -1;
    if (out) args.splice(oi, 1);
    [command2, ...rest] = args;
    claudeSkills = join29(agentHomes().claude, "skills");
    SKILLS_CLI = "skills@1.9.0";
    RUNNER_TIMEOUT = Number(process.env.SK_RUNNER_TIMEOUT) || 9e4;
    MARK3 = ".sk-link";
    switch (command2) {
      case "find": {
        try {
          const { search: search2 } = await Promise.resolve().then(() => (init_find(), find_exports));
          const { registry, words } = await search2(rest);
          if (registry) {
            console.log("\nRegistry (skills.sh):");
            process.exitCode = skills("find", ...words);
          }
        } catch (e) {
          fail3(e.message);
        }
        break;
      }
      case "use":
        process.exit(use(rest[0], rest.slice(1)));
      case "link":
        process.exit(link(rest[0], rest.slice(1)));
      case "unlink":
        process.exit(unlink(rest[0]));
      case "prune":
        process.exit(prune(rest));
      case "index":
        process.exit(index(rest));
      case "init":
        process.exit(init(rest));
      case "add": {
        if (rest.length === 1 && ["--help", "-h"].includes(rest[0])) {
          console.log("sk add <skill>... [--from <source>] [--tier always-on|core|domain]\nsk add <invocation> [--tool [source:]server.tool] [--script file.ts] [--cli program args...]");
          break;
        }
        if (rest.some((arg) => ["--tool", "--script", "--cli"].includes(arg))) {
          const { codeMode: codeMode2 } = await Promise.resolve().then(() => (init_codemode(), codemode_exports));
          process.exitCode = await codeMode2("codemode", ["add", ...rest]);
          break;
        }
        process.exit(add(rest));
      }
      case "remove":
        process.exit(remove(rest));
      case "lint":
        process.exit(lint(rest));
      case "eval":
        process.exit(evaluate(rest));
      case "tool":
      case "run":
      case "codemode": {
        const { codeMode: codeMode2 } = await Promise.resolve().then(() => (init_codemode(), codemode_exports));
        process.exitCode = await codeMode2(command2, rest);
        break;
      }
      case "stats": {
        const { stats: stats2 } = await Promise.resolve().then(() => (init_stats(), stats_exports));
        process.exitCode = await stats2(rest);
        break;
      }
      case "sync":
        process.exit(sync(rest));
      case "--version":
        console.log(version);
        break;
      case "setup":
      case "update":
      case "uninstall":
      case "doctor":
      case "service":
      case "telemetry": {
        try {
          if (command2 === "uninstall" && rest.length === 1 && rest[0] === "--hooks") process.exit(installHooks(true));
          if (command2 === "doctor") process.exitCode = await (await Promise.resolve().then(() => (init_doctor(), doctor_exports))).doctor(rest);
          else if (command2 === "telemetry") process.exitCode = await (await Promise.resolve().then(() => (init_ship(), ship_exports))).telemetry(rest);
          else if (command2 === "service") process.exitCode = await (await Promise.resolve().then(() => (init_service(), service_exports))).service(rest);
          else {
            process.exitCode = await (await Promise.resolve().then(() => (init_setup(), setup_exports))).setup(command2, rest);
            if (command2 === "setup" && process.exitCode === 0 && !rest.includes("--dry-run")) {
              const { codePolicies: codePolicies2 } = await Promise.resolve().then(() => (init_manifest_layers(), manifest_layers_exports));
              const { npmEntry: npmEntry2 } = await Promise.resolve().then(() => (init_npm_server(), npm_server_exports));
              for (const p of codePolicies2().values()) if (p.npm) npmEntry2(p.npm);
            }
          }
        } catch (error) {
          fail3(error.message);
        }
        break;
      }
      case "hook":
        if (rest[0] === "opencode" && rest[1] === "--stream") {
          const { createInterface: createInterface4 } = await import("node:readline");
          await openCodeStream(createInterface4({ input: process.stdin, crlfDelay: Infinity }));
          break;
        }
        process.exit(hook(rest[0]));
      case "skill":
        process.exit(skill(rest));
      case "mcp":
        mcp(rest);
        break;
      default:
        fail3(
          "usage: sk setup [--adopt | --empty | --dir PATH | --repo URL] [--dry-run] | doctor [--json] | update | uninstall | service install|remove | telemetry login [service] | find <words...> | use|link <name | owner/repo@skill | url --skill <name>> [--out] [--runner npx|pnpm|bun] | unlink <name> | prune [--hours N] [--dry-run] [--hook] | index [--check] | claude|codex|opencode|cursor [args...] | init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source>] [--hooks] | add <name>... [--tier T] [--from <source>] | add <name> --tool [server.tool] | remove <name>... | sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook] | lint [<folder or name>...] [--all] [--json] [--strict] | eval <skill> [--agent claude|codex] [--replay <folder>] [--record <folder>] [--json] | tool --list [server] | tool server.tool [--args JSON] | run <task> [arguments...] | codemode add|update|gen|types|run|list|apply ... | stats [skill] [--day YYYY-MM-DD] [--json] | uninstall --hooks | hook claude|codex|cursor|opencode | mcp [--resources] [--text] [--http [host:]port] | skill write <folder> [--force]"
        );
    }
  }
});

// src/sk.ts
if (Number.parseInt(process.versions.node, 10) < 24) {
  console.error(`sk: Node.js 24 or later is required (running ${process.version})`);
  process.exit(2);
}
await init_cli().then(() => cli_exports);
/*! Bundled license information:

smol-toml/dist/error.js:
smol-toml/dist/primitive.js:
smol-toml/dist/date.js:
smol-toml/dist/extract.js:
smol-toml/dist/util.js:
smol-toml/dist/struct.js:
smol-toml/dist/parse.js:
smol-toml/dist/stringify.js:
smol-toml/dist/index.js:
  (*!
   * Copyright (c) Squirrel Chat et al., All rights reserved.
   * SPDX-License-Identifier: BSD-3-Clause
   *
   * Redistribution and use in source and binary forms, with or without
   * modification, are permitted provided that the following conditions are met:
   *
   * 1. Redistributions of source code must retain the above copyright notice, this
   *    list of conditions and the following disclaimer.
   * 2. Redistributions in binary form must reproduce the above copyright notice,
   *    this list of conditions and the following disclaimer in the
   *    documentation and/or other materials provided with the distribution.
   * 3. Neither the name of the copyright holder nor the names of its contributors
   *    may be used to endorse or promote products derived from this software without
   *    specific prior written permission.
   *
   * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
   * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
   * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
   * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
   * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
   * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
   * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
   * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
   * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
   * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
   *)
*/
/* Bundled jsonc-parser license
The MIT License (MIT)

Copyright (c) Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
Bundled smol-toml license
Copyright (c) Squirrel Chat et al., All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
