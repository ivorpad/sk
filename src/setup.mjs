import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve, relative, isAbsolute } from "node:path";
import { cliPath } from "./distribution.ts";
import { parse, modify, applyEdits } from "jsonc-parser";
import { AGENTS } from "./launch.mjs";
import { agentHomes, stateDir, manifestPath } from "./paths.ts";
import { withManifestLock } from "./manifest-file.ts";
import { library } from "./library.ts";
import { installHooks, hookReceipt } from "./hook-install.mjs";
import { sync, lockPath } from "./sync.mjs";
import { menus } from "./menu.ts";
import { planWorkflowMenus, applyWorkflowMenus } from "./workflow-menus.ts";
import { catalog } from "./sources.mjs";

const cli = cliPath;
const skillDir = dirname(dirname(cli));
const receipt = () => join(stateDir(), "setup.json");
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);
const entry = (file) => lstatSync(file, { throwIfNoEntry: false });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function put(file, data) {
  if (data === null) {
    rmSync(file, { force: true });
    return;
  }
  const target = existsSync(file) ? realpathSync(file) : file;
  mkdirSync(dirname(target), { mode: 0o700, recursive: true });
  const tmp = target + "." + randomUUID();
  try {
    writeFileSync(tmp, data, {
      mode: entry(target)?.mode & 0o777 || 0o600,
      flag: "wx",
    });
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}
const save = (r) => put(receipt(), JSON.stringify(r));
export const tested = {
  claude: "2.1.332",
  codex: "0.172.0",
  cursor: "2026.11.22-e9042b2",
  opencode: "2.4.2",
};
export function detected(versions = true) {
  const configured = JSON.parse(read(manifestPath()) ?? "{}");
  return Object.entries(AGENTS).flatMap(([agent, defaultBin]) => {
    const bin = configured.launch?.[agent] ?? defaultBin;
    const paths =
      bin.includes("/") || bin.includes("\\")
        ? [bin]
        : (process.env.PATH ?? "")
            .split(delimiter)
            .flatMap((dir) =>
              (process.platform === "win32" ? ["", ".exe", ".cmd"] : [""]).map((ext) => join(dir, bin + ext)),
            );
    if (
      !paths.some((file) => {
        try {
          accessSync(file, constants.X_OK);
          return statSync(file).isFile();
        } catch {
          return false;
        }
      })
    )
      return [];
    if (!versions) return [{ agent, bin }];
    const p = spawnSync(bin, ["--version"], {
      encoding: "utf8",
      timeout: 7000,
    });
    const version = p.stdout?.match(/\d[\w.-]*/)?.[0];
    return p.status === 0 && version ? [{ agent, bin, version }] : [];
  });
}
function object(text, file) {
  const errors = [];
  const value = parse(text ?? "{}", errors, { allowTrailingComma: true });
  if (errors.length || !value || Array.isArray(value) || typeof value !== "object")
    throw Error("Invalid config: " + file);
  return value;
}
const get = (obj, path) => path.reduce((v, k) => v?.[k], obj);
const edit = (text, path, value) =>
  applyEdits(
    text ?? "{}",
    modify(text ?? "{}", path, value, {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    }),
  );
export function configFiles() {
  const homes = agentHomes();
  return {
    claude: join(process.env.CLAUDE_CONFIG_DIR ? homes.claude : homedir(), ".claude.json"),
    opencode:
      process.env.OPENCODE_CONFIG ??
      ["opencode.jsonc", "opencode.json"].map((n) => join(homes.opencode, n)).find(existsSync) ??
      join(homes.opencode, "opencode.json"),
  };
}
export function mcpRegistration(agent) {
  const env = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  return agent === "claude"
    ? { type: "stdio", command: process.execPath, args: [cli, "mcp"], env }
    : {
        type: "local",
        command: [process.execPath, cli, "mcp", "--text"],
        environment: env,
        enabled: true,
      };
}
function treeDigest(dir) {
  const hash = createHash("sha256");
  function visit(path, rel) {
    const st = lstatSync(path);
    hash.update(JSON.stringify([rel, st.mode & 0o777, st.isFile() ? "file" : st.isDirectory() ? "dir" : "link"]));
    if (st.isDirectory()) for (const n of readdirSync(path).sort()) visit(join(path, n), join(rel, n));
    else if (st.isSymbolicLink()) hash.update(readlinkSync(path));
    else if (st.isFile()) hash.update(createHash("sha256").update(readFileSync(path)).digest());
    else throw Error("Unsupported file in skill: " + path);
  }
  visit(dir, ".");
  return hash.digest("hex");
}
function adoptions(names) {
  const byName = new Map(),
    moves = [];
  const h = agentHomes();
  const roots = new Set(
    [...names, "shared"]
      .map((a) => join(h[a], "skills"))
      .filter(existsSync)
      .map((p) => realpathSync(p)),
  );
  for (const root of roots)
    for (const n of readdirSync(root)) {
      const src = join(root, n);
      if (n === "sk" || n.startsWith(".") || !existsSync(join(src, "SKILL.md"))) continue;
      if (entry(src).isSymbolicLink()) {
        console.log("Existing linked skill kept at " + src);
        continue;
      }
      const dest = join(library, n);
      if (src === dest || (existsSync(dest) && realpathSync(dest) === realpathSync(src))) continue;
      const inside = relative(src, resolve(dest));
      if (!inside.startsWith("..") && !isAbsolute(inside)) throw Error("Library is inside " + src);
      const digest = treeDigest(src);
      if ((byName.has(n) && byName.get(n) !== digest) || (entry(dest) && treeDigest(dest) !== digest))
        throw Error("Different copies of " + n + " need separate names before adoption");
      byName.set(n, digest);
      moves.push({
        src,
        dest,
        digest,
        keep: !!entry(dest),
        backup: join(dirname(root), ".sk-adopt-" + randomUUID(), n),
      });
    }
  return moves;
}
function moveSkill(m) {
  if (entry(m.backup)) return;
  if (!entry(m.src) || treeDigest(m.src) !== m.digest) throw Error("Skill changed before adoption: " + m.src);
  if (!entry(m.dest)) {
    mkdirSync(dirname(m.dest), { recursive: true });
    const stage = m.dest + ".sk-" + randomUUID();
    try {
      cpSync(m.src, stage, { recursive: true, verbatimSymlinks: true });
      if (treeDigest(stage) !== m.digest) throw Error("Copy verification failed: " + m.src);
      renameSync(stage, m.dest);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  if (treeDigest(m.dest) !== m.digest) throw Error("Library copy changed: " + m.dest);
  mkdirSync(dirname(m.backup), { recursive: true, mode: 0o700 });
  renameSync(m.src, m.backup);
}
function undoMove(m) {
  if (!entry(m.backup)) return;
  if (entry(m.src)) throw Error("Restore destination already exists: " + m.src);
  renameSync(m.backup, m.src);
  rmdirSync(dirname(m.backup));
}
function restoreAdoptions(moves) {
  for (const move of moves) undoMove(move);
  // Several harnesses can share one library copy. Finish every restore before cleaning it up.
  for (const [dest, owners] of Map.groupBy(moves, (move) => move.dest)) {
    const libraryCopy = entry(dest);
    if (!libraryCopy) continue;
    const { digest } = owners[0];
    if (libraryCopy.isDirectory() && !owners.some((move) => move.keep) && treeDigest(dest) === digest) {
      const restored = owners.some(({ src }) => {
        const copy = entry(src);
        return copy?.isDirectory() && (copy.dev !== libraryCopy.dev || copy.ino !== libraryCopy.ino)
          && treeDigest(src) === digest;
      });
      if (restored) {
        rmSync(dest, { recursive: true });
        continue;
      }
    }
    console.log("Kept adopted skill at " + dest);
  }
}
function prepareFiles(names, manifest, desired) {
  const files = [];
  function json(file, patches, owned = false) {
    const before = read(file),
      original = object(before, file);
    let after = before;
    for (const { path, value } of patches) {
      if (same(get(original, path), value)) continue;
      if (!owned && get(original, path) !== undefined)
        throw Error("Existing registration at " + file + " (" + path.join(".") + ")");
      after = edit(after, path, value);
    }
    if (before !== after) files.push({ file, before, after, patches });
  }
  const mFile = manifestPath();
  json(
    mFile,
    Object.entries(desired)
      .filter(([k, v]) => !same(manifest[k], v))
      .map(([k, value]) => ({ path: [k], value })),
    true,
  );
  const h = agentHomes(),
    configs = configFiles();
  for (const agent of names.filter((a) => configs[a]))
    json(configs[agent], [
      {
        path:
          agent === "claude"
            ? ["mcpServers", "lib"]
            : object(read(configs[agent]), configs[agent]).mcp?.servers
              ? ["mcp", "servers", "lib"]
              : ["mcp", "lib"],
        value: mcpRegistration(agent),
      },
    ]);
  if (names.includes("codex")) {
    const file = join(h.codex, "AGENTS.md"),
      before = read(file);
    const line = "For a request to find or use a skill, read " + join(h.codex, "skills", "sk", "SKILL.md") + ".";
    if (!before?.includes(line)) {
      const block = (before && !before.endsWith("\n") ? "\n" : "") + line + "\n";
      files.push({ file, before, after: (before ?? "") + block, block });
    }
  }
  return files;
}
function changeSetupFiles(files, change) {
  for (const f of files) {
    if (f.file === manifestPath()) withManifestLock(f.file, () => change(f));
    else change(f);
  }
}
function undoFile(f) {
  const now = read(f.file);
  if (now === f.before) return;
  if (now === f.after) {
    put(f.file, f.before);
    return;
  }
  if (now === null) return;
  if (f.block) {
    if (now.includes(f.block)) put(f.file, now.replace(f.block, ""));
    return;
  }
  const orig = object(f.before, f.file),
    cur = object(now, f.file);
  let edited = now;
  for (const { path, value } of f.patches) {
    if (!same(get(cur, path), value)) continue;
    edited = edit(edited, path, get(orig, path));
    if (
      path.length === 2 &&
      !Object.hasOwn(orig, path[0]) &&
      !Object.keys(object(edited, f.file)[path[0]] ?? {}).length
    )
      edited = edit(edited, [path[0]], undefined);
  }
  if (edited !== now) put(f.file, f.before === null && !Object.keys(object(edited, f.file)).length ? null : edited);
}
function ownedLinks(names) {
  const homes = agentHomes(),
    paths = new Set();
  for (const name of names) {
    const path = join(homes[name], "skills", "sk");
    if (entry(path)) continue;
    if (name === "claude" && (read(join(homes.claude, "plugins", "installed_plugins.json")) ?? "").includes('"sk@sk"'))
      continue;
    paths.add(path);
  }
  return [...paths];
}
function options(args) {
  const o = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (["--dir", "--repo", "--ref"].includes(key) && args[i + 1] && !args[i + 1].startsWith("--"))
      o[key.slice(2)] = args[++i];
    else if (["--adopt", "--empty", "--dry-run"].includes(key)) o[key.slice(2)] = true;
    else throw Error("usage: sk setup [--adopt | --empty | --dir folder | --repo url [--ref ref]] [--dry-run]");
  }
  if ([o.adopt, o.empty, o.dir, o.repo].filter(Boolean).length > 1 || (o.ref && !o.repo))
    throw Error("Choose one library source");
  return o;
}
export async function setup(command, args) {
  const o = options(args),
    dry = o["dry-run"];
  if (command !== "setup" && Object.keys(o).some((k) => k !== "dry-run"))
    throw Error("usage: sk " + command + " [--dry-run]");
  const lock = join(stateDir(), "setup.lock");
  if (!dry) {
    mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      throw Error("Another setup holds " + lock);
    }
  }
  try {
    let r = JSON.parse(read(receipt()) ?? "null");
    if (r && r.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
    if (command === "uninstall") {
      if (existsSync(join(stateDir(), "service.json")))
        (await import("./service.mjs")).service(["remove", ...(dry ? ["--dry-run"] : [])]);
      if (!r) {
        console.log("No sk setup receipt for this profile.");
        return 0;
      }
      console.log("Restore " + r.files.map((f) => f.file).join(", "));
      if (dry) return 0;
      if (installHooks(true, r.hooks) !== 0) throw Error("Could not restore hooks");
      const orig = object(
        r.files.find((f) => f.file === manifestPath())?.before ?? JSON.stringify(r.originalManifest),
        manifestPath(),
      );
      for (const link of r.addedLinks ?? []) {
        if (entry(link.path)?.isSymbolicLink() && readlinkSync(link.path) === link.target) rmSync(link.path);
      }
      if (r.syncLock && read(r.syncLock.file) === r.syncLock.after) put(r.syncLock.file, r.syncLock.before);
      const syncState = join(stateDir(), "sync.json");
      if (existsSync(syncState) && r.addedLinks?.length) {
        const state = JSON.parse(read(syncState));
        state.links = state.links.filter((l) => !r.addedLinks.some((owned) => same(l, owned)));
        put(syncState, !state.links.length && !r.hadSyncState ? null : JSON.stringify(state, null, 2) + "\n");
      }
      const exactCodex = r.codex && Object.hasOwn(r.codex, "installed") && read(r.codex.file) === r.codex.installed;
      changeSetupFiles([...r.files].reverse(), undoFile);
      applyWorkflowMenus(planWorkflowMenus(manifestPath(), undefined, true), false);
      menus(orig, catalog(), {
        dry: false,
        unattended: false,
        sourceRoot: library,
      });
      if (r.codex) {
        const c = r.codex,
          now = read(c.file);
        if (exactCodex && now !== c.before) put(c.file, c.before);
        else if (c.before === null && now === "") put(c.file, null);
        if (c.before !== null && now === c.before + "\n") put(c.file, c.before);
        if (!c.hadBackup && read(c.file + ".bak-sk-menu") === c.before && c.before !== null)
          rmSync(c.file + ".bak-sk-menu");
      }
      for (const l of r.links) if (entry(l)?.isSymbolicLink() && readlinkSync(l) === r.skillDir) rmSync(l);
      restoreAdoptions(r.moves);
      rmSync(receipt());
      console.log("Restored setup-managed files. Restart open agent sessions.");
      return 0;
    }
    if (!r) {
      if (command === "update") throw Error("Run sk setup first");
      const manifest = object(read(manifestPath()), manifestPath());
      const names = detected(false)
        .map((a) => a.agent)
        .filter((a) => !manifest.agents || manifest.agents.includes(a));
      if (!names.length) throw Error("No installed harness found on PATH");
      if (!o.adopt && !o.empty && !o.dir && !o.repo && !existsSync(manifestPath())) {
        console.log(
          "Library choices: adopt existing skills (--adopt), use a repository (--repo URL) or folder (--dir PATH), or start empty (--empty).",
        );
        if (process.stdin.isTTY) {
          const rl = (await import("node:readline/promises")).createInterface({
            input: process.stdin,
            output: process.stdout,
          });
          try {
            const choice = (await rl.question("Library [empty/adopt/repo/directory]: ")).trim();
            if (choice === "adopt") o.adopt = true;
            else if (choice === "repo" || choice === "directory") {
              const v = (await rl.question(choice + " path or URL: ")).trim();
              if (!v) throw Error("Missing library location");
              o[choice === "repo" ? "repo" : "dir"] = v;
            } else if (choice && choice !== "empty") throw Error("Unknown library choice");
          } finally {
            rl.close();
          }
        }
      }
      if (o.dir && !statSync(resolve(o.dir)).isDirectory()) throw Error("Source is not a directory");
      const desired = {
        ...manifest,
        version: manifest.version ?? 1,
        skills: manifest.skills ?? {},
        agents: manifest.agents ?? names,
        menu: true,
      };
      if (o.dir || o.repo) {
        if (manifest.source || manifest.sources)
          throw Error("This manifest already has sources. Use sk init to edit them.");
        desired.sources = [
          {
            name: "team",
            ...(o.dir ? { dir: resolve(o.dir) } : { repo: o.repo, ...(o.ref && { ref: o.ref }) }),
          },
        ];
      }
      const codexFile = join(agentHomes().codex, "config.toml");
      r = {
        installedAt: new Date().toISOString(),
        manifest: manifestPath(),
        names,
        originalManifest: manifest,
        hadSyncState: existsSync(join(stateDir(), "sync.json")),
        previousLinks: JSON.parse(read(join(stateDir(), "sync.json")) ?? '{"links":[]}').links,
        syncLock: { file: lockPath(manifestPath()), before: read(lockPath(manifestPath())) },
        files: prepareFiles(names, manifest, desired),
        skillDir,
        links: ownedLinks(names),
        moves: o.adopt ? adoptions(names) : [],
        hooks: names.filter((n) => !existsSync(hookReceipt(n))),
        codex: names.includes("codex")
          ? {
              file: codexFile,
              before: read(codexFile),
              hadBackup: existsSync(codexFile + ".bak-sk-menu"),
            }
          : null,
      };
    }
    if (r.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
    console.log("Set up " + r.names.join(", ") + ". Library: " + (o.dir ?? o.repo ?? library));
    for (const f of r.files) console.log("  configure " + f.file);
    for (const m of r.moves) console.log("  adopt " + m.src + " into " + m.dest + " (backup " + m.backup + ")");
    if (dry) return 0;
    if (!existsSync(receipt())) save(r);
    if (command === "update" && r.skillDir !== skillDir) {
      for (const f of r.files.filter((f) => f.patches)) {
        for (const p of f.patches) {
          if (p.path.at(-1) !== "lib") continue;
          const current = read(f.file);
          if (!same(get(object(current, f.file), p.path), p.value)) throw Error("Registration changed: " + f.file);
          const agent = p.path[0] === "mcp" ? "opencode" : "claude";
          p.value = mcpRegistration(agent);
          f.after = edit(f.after, p.path, p.value);
          put(f.file, edit(current, p.path, p.value));
        }
      }
      for (const path of r.links) if (entry(path)?.isSymbolicLink() && readlinkSync(path) === r.skillDir) rmSync(path);
      r.skillDir = skillDir;
      save(r);
    }
    for (const n of r.names) mkdirSync(agentHomes()[n], { recursive: true });
    for (const m of r.moves) moveSkill(m);
    changeSetupFiles(r.files, (f) => {
      if (read(f.file) === f.before) put(f.file, f.after);
    });
    for (const l of r.links)
      if (!entry(l)) {
        mkdirSync(dirname(l), { recursive: true });
        symlinkSync(skillDir, l, process.platform === "win32" ? "junction" : "dir");
      }
    if (installHooks(false, r.names) !== 0 || sync([]) !== 0)
      throw Error("Setup incomplete. Fix the reported problem and rerun sk setup.");
    const currentLinks = JSON.parse(read(join(stateDir(), "sync.json")) ?? '{"links":[]}').links;
    if (!r.addedLinks) r.addedLinks = currentLinks.filter((l) => !r.previousLinks.some((old) => same(old, l)));
    if (!Object.hasOwn(r.syncLock, "after")) r.syncLock.after = read(r.syncLock.file);
    if (r.codex && !Object.hasOwn(r.codex, "installed")) r.codex.installed = read(r.codex.file);
    save(r);
    if (r.names.includes("codex")) console.log("Open /hooks in Codex and trust the sk hooks.");
    if (r.names.includes("cursor")) console.log("Trust your workspace in Cursor.");
    console.log("Restart open agent sessions. Run sk doctor after using a library skill.");
    return 0;
  } finally {
    if (!dry) rmSync(lock, { force: true });
  }
}
