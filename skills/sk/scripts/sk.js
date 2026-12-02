#!/usr/bin/env node
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target2, all) => {
  for (var name in all)
    __defProp(target2, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target2) => (target2 = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target2, "default", { value: mod, enumerable: true }) : target2,
  mod
));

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
        "@clack/prompts": "1.9.0",
        "@types/node": "^24.19.4",
        "jsonc-parser": "3.3.1",
        picocolors: "1.1.1",
        "smol-toml": "1.9.1",
        typescript: "~5.9.3"
      },
      type: "module",
      imports: {
        "#sk-cli": "./skills/sk/scripts/sk.js"
      },
      dependencies: {
        "node-plop": "0.32.3",
        yaml: "2.9.1"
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
  return fields.every((field4) => value[field4] == null || typeof value[field4] === "string") && Boolean(value.dir || value.repo);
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
  const names2 = list2.map((source) => source.name);
  if (new Set(names2).size !== names2.length) throw new Error(`two sources share a name: ${names2.join(", ")}`);
  return list2;
}
var tiers;
var init_manifest_data = __esm({
  "src/manifest-data.ts"() {
    "use strict";
    tiers = ["always-on", "core", "domain"];
  }
});

// src/context7-task.ts
function libraryKey(libraries2, name) {
  return Object.keys(libraries2 ?? {}).find((key2) => key2.trim().toLowerCase() === name.trim().toLowerCase());
}
function libraryMatches(result) {
  const text2 = typeof result === "string" ? result : isObject(result) && Array.isArray(result.content) ? result.content.flatMap((block2) => isObject(block2) && typeof block2.text === "string" ? [block2.text] : []).join("\n") : "";
  const unique2 = /* @__PURE__ */ new Map();
  let title = "", id2 = "";
  for (const line of text2.split(/\r?\n/)) {
    const field4 = /^- (Title|Context7-compatible library ID|Description):\s*(.+?)\s*$/i.exec(line);
    if (!field4) continue;
    switch (field4[1].toLowerCase()) {
      case "title":
        title = field4[2];
        id2 = "";
        break;
      case "context7-compatible library id":
        id2 = field4[2];
        if (validLibraryId(id2) && !unique2.has(id2)) unique2.set(id2, { id: id2, title, description: "" });
        break;
      case "description": {
        const match = unique2.get(id2);
        if (match) match.description = field4[2];
        break;
      }
    }
  }
  return [...unique2.values()];
}
function savedDocsQuery(task, libraries2 = {}, input, choice2) {
  const { libraryName, libraryId, query } = isObject(input) ? input : {};
  const name = typeof libraryName === "string" ? libraryName.trim() : void 0;
  const key2 = name ? libraryKey(libraries2, name) : Object.keys(libraries2).find((key3) => libraries2[key3] === libraryId);
  const label = name || key2;
  const arg = label && (/^[a-z0-9_@./-]+$/i.test(label) ? label : "'" + label.replaceAll("'", "'\\''") + "'");
  const add2 = `sk codemode add ${task} --library ${arg || "<name>"}`;
  if (key2 === void 0) {
    if (name) throw Error(`${name} hasn't been added to ${task}. Add it with ${add2}`);
    if (libraryId !== void 0) throw Error(`That library ID hasn't been added to ${task}. Choose it with ${add2}`);
    throw Error(`usage: sk run ${task} <saved-library> <question>`);
  }
  const savedId = libraries2[key2];
  if (choice2 !== void 0 && choice2 !== savedId || libraryId !== void 0 && libraryId !== savedId)
    throw Error(`${key2} is configured as ${savedId}. Change the saved choice with ${add2}`);
  if (typeof query !== "string" || !query.trim()) throw Error(`supply a question for ${key2}`);
  return { libraryId: savedId, query };
}
var validLibraryId;
var init_context7_task = __esm({
  "src/context7-task.ts"() {
    "use strict";
    init_manifest_data();
    validLibraryId = (id2) => typeof id2 === "string" && /^\/[^\s/]+\/[^\s]+$/.test(id2) && !/[\x00-\x1f\x7f-\x9f]/.test(id2);
  }
});

// src/paths.ts
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, realpathSync } from "node:fs";
function base(xdg, unix, win) {
  const directory2 = env[xdg];
  if (directory2) return join(directory2, "sk");
  if (windows) return join(win[0] || join(homedir(), "AppData", win[1]), "sk", win[2] ?? "");
  return join(homedir(), ...unix, "sk");
}
function physicalPath(file) {
  const absolute = resolve(file);
  let parent = absolute;
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
  return join(realpathSync(parent), relative(parent, absolute));
}
function profileDirectory(path) {
  const expanded2 = path === "~" ? homedir() : path.startsWith("~/") || path.startsWith("~\\") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(expanded2)) throw Error("agent profile directory must be absolute: " + path);
  try {
    return realpathSync(expanded2);
  } catch {
    return resolve(expanded2);
  }
}
function agentTargets(selection) {
  const homes = agentHomes();
  const input = selection ?? agentNames;
  const targets = [];
  const add2 = (agent, id2, dir) => {
    if (!agentNames.includes(agent)) throw Error('"agents" names ' + agent + "; sync knows " + agentNames.join(", "));
    if (!id2 || !/^[a-z0-9][a-z0-9_-]*$/i.test(id2)) throw Error("invalid agent profile id: " + id2);
    if (typeof dir !== "string") throw Error("agent profile directory must be a string");
    const target2 = { agent, id: id2, dir: profileDirectory(dir) };
    if (!targets.some((old) => old.agent === agent && old.dir === target2.dir)) targets.push(target2);
  };
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") add2(item, "default", homes[item]);
      else if (item && typeof item === "object") add2(item.agent, item.id, item.dir);
      else throw Error('"agents" must list agent names or physical profiles');
    }
  } else {
    for (const [agent, profiles] of Object.entries(input)) {
      if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) throw Error('"agents".' + agent + " must map profile ids to directories");
      for (const [id2, dir] of Object.entries(profiles)) add2(agent, id2, dir);
    }
  }
  return targets;
}
var env, windows, manifestPath, stateDir, dataDir, agentNames, agentHomes, selectedAgentNames;
var init_paths = __esm({
  "src/paths.ts"() {
    "use strict";
    env = process.env;
    windows = process.platform === "win32";
    manifestPath = () => env.SK_MANIFEST || join(base("XDG_CONFIG_HOME", [".config"], [env.APPDATA, "Roaming"]), "manifest.json");
    stateDir = () => env.SK_STATE || base("XDG_STATE_HOME", [".local", "state"], [env.LOCALAPPDATA, "Local", "state"]);
    dataDir = () => env.SK_DATA || base("XDG_DATA_HOME", [".local", "share"], [env.LOCALAPPDATA, "Local", "data"]);
    agentNames = ["claude", "codex", "opencode", "cursor"];
    agentHomes = (target2) => ({
      claude: env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
      codex: env.CODEX_HOME || join(homedir(), ".codex"),
      opencode: env.OPENCODE_CONFIG_DIR || join(env.XDG_CONFIG_HOME || (windows ? env.APPDATA || join(homedir(), "AppData", "Roaming") : join(homedir(), ".config")), "opencode"),
      cursor: join(homedir(), ".cursor"),
      // ~/.agents/skills, which Codex, OpenCode and Cursor all read.
      shared: join(homedir(), ".agents"),
      ...target2 && { [target2.agent]: target2.dir }
    });
    selectedAgentNames = (selection) => [...new Set(agentTargets(selection).map((target2) => target2.agent))];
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
import { existsSync as existsSync2, readFileSync, realpathSync as realpathSync2 } from "node:fs";
import { dirname as dirname2, join as join2, resolve as resolve2 } from "node:path";
function validMcpName(name) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(name);
}
function layerFiles(user = manifestPath(), cwd = process.cwd()) {
  let root = cwd;
  while (!existsSync2(join2(root, ".git")) && dirname2(root) !== root) root = dirname2(root);
  const files4 = [
    ["directory", join2(cwd, ".sk.json")],
    ["user", user],
    ["local", join2(cwd, ".sk.local.json")]
  ];
  if (existsSync2(join2(root, ".git"))) files4.unshift(["repository", join2(root, ".sk.json")]);
  const seen = /* @__PURE__ */ new Set();
  return files4.filter(([, file]) => {
    const target2 = existsSync2(file) ? realpathSync2(file) : resolve2(file);
    if (seen.has(target2)) return false;
    seen.add(target2);
    return true;
  });
}
function manifestLayers(user = manifestPath(), cwd = process.cwd()) {
  return layerFiles(user, cwd).filter(([, file]) => existsSync2(file)).map(([name, file]) => ({ name, file, value: JSON.parse(readFileSync(file, "utf8")) }));
}
function toolNames(value, field4) {
  if (value === void 0) return void 0;
  if (Array.isArray(value) && value.every((name) => typeof name === "string")) return value;
  throw Error(`${field4} must be a list of tool names`);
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
        const { executable: executable4, args: args2 } = next.npm;
        if (executable4 !== void 0 && !validMcpName(executable4) || args2 !== void 0 && (!Array.isArray(args2) || !args2.every((v) => typeof v === "string")))
          throw Error(`${file}: invalid npm launch settings for ${name}`);
        if (npm && (npm.executable !== executable4 || JSON.stringify(npm.args ?? []) !== JSON.stringify(args2 ?? []))) throw Error(`conflicting npm launch settings for ${name}`);
        npm = { package: next.npm.package, version: next.npm.version, ...executable4 && { executable: executable4 }, ...args2 && { args: args2 } };
      }
      const workflows = new Map(current2.workflows);
      if (next.workflows !== void 0 && !isObject(next.workflows))
        throw Error(`${file}: ${name}.workflows must map names to script files`);
      for (const [id2, workflow] of Object.entries(next.workflows ?? {})) {
        const path = isObject(workflow) ? workflow.file : workflow;
        const tool = isObject(workflow) ? workflow.tool : void 0;
        const script = typeof path === "string" && /\.[cm]?[jt]s$/.test(path) ? resolve2(dirname2(file), path) : void 0;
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

// src/cli-arguments.ts
function splitArguments(line) {
  const words = [];
  let word2 = "", quote3 = "", started = false;
  for (let i2 = 0; i2 < line.length; i2++) {
    const ch = line[i2];
    if (!quote3 && /\s/.test(ch)) {
      if (started) words.push(word2);
      word2 = "";
      started = false;
    } else if (quote3 && ch === quote3) quote3 = "";
    else if (!quote3 && (ch === "'" || ch === '"')) {
      quote3 = ch;
      started = true;
    } else if (ch === "\\" && quote3 !== "'" && (!quote3 || /["\\]/.test(line[i2 + 1] ?? ""))) {
      if (++i2 === line.length) throw Error("Finish the escaped argument.");
      word2 += line[i2];
      started = true;
    } else {
      word2 += ch;
      started = true;
    }
  }
  if (quote3) throw Error("Close the quoted argument.");
  if (started) words.push(word2);
  return words;
}
var init_cli_arguments = __esm({
  "src/cli-arguments.ts"() {
    "use strict";
  }
});

// src/composed-calls.ts
function callInputs(call) {
  if ("tool" in call) return Object.values(call.args);
  const args2 = (call.args ?? []).map((a2) => typeof a2 === "object" && "prefix" in a2 ? a2.value : a2);
  return call.stdin ? [...args2, call.stdin] : args2;
}
function readSource(raw, available) {
  if (isObject(raw)) {
    const keys = Object.keys(raw);
    if (keys.length === 1 && Object.hasOwn(raw, "literal")) return { literal: raw.literal };
    if (typeof raw.from === "string" && available.has(raw.from)) {
      if (keys.length === 1) return { from: raw.from };
      if (keys.length === 2 && typeof raw.firstLabel === "string" && raw.firstLabel.trim() && !/[:\r\n]/.test(raw.firstLabel))
        return { from: raw.from, firstLabel: raw.firstLabel };
      if (keys.length === 2 && typeof raw.afterWord === "string" && /^\S+$/.test(raw.afterWord))
        return { from: raw.from, afterWord: raw.afterWord };
    }
  }
  throw Error("expected a literal, the command input, or a binding to an earlier call");
}
function readCliValue(value, available) {
  if (isObject(value) && Object.keys(value).length === 1 && validMcpName(value.param)) return { param: value.param };
  return readSource(value, available);
}
function readCliArgument(value, available) {
  if (typeof value === "string" && !value.includes("\0")) return value;
  if (isObject(value) && value.rest === true && Object.keys(value).length === 1) return { rest: true };
  if (isObject(value) && typeof value.prefix === "string" && !value.prefix.includes("\0") && Object.keys(value).length === 2)
    return { prefix: value.prefix, value: readCliValue(value.value, available) };
  return readCliValue(value, available);
}
function readCalls(rows3) {
  const available = /* @__PURE__ */ new Set(["input"]);
  return rows3.map((row) => {
    if (!isObject(row) || !validMcpName(row.as) || available.has(row.as)) throw Error("invalid or duplicate call result name");
    let call;
    if (Object.keys(row).length === 3 && typeof row.tool === "string" && isObject(row.args)) {
      const args2 = Object.fromEntries(Object.entries(row.args).map(([key2, value]) => [key2, readSource(value, available)]));
      call = { as: row.as, tool: row.tool, args: args2 };
    } else if (Object.keys(row).every((k) => ["as", "cli", "args", "stdin"].includes(k)) && (row.args === void 0 || Array.isArray(row.args)) && Array.isArray(row.cli) && row.cli.length && row.cli[0] && row.cli.every((arg) => typeof arg === "string" && !arg.includes("\0"))) {
      call = { as: row.as, cli: [...row.cli] };
      if (Array.isArray(row.args)) call.args = row.args.map((v) => readCliArgument(v, available));
      if (row.stdin !== void 0) call.stdin = readSource(row.stdin, available);
    } else throw Error("a named step needs a tool with arguments or a CLI with valid arguments");
    available.add(row.as);
    return call;
  });
}
function labeledValues(result) {
  const blocks = typeof result === "string" ? [result] : isObject(result) && Array.isArray(result.content) ? result.content.flatMap((block2) => isObject(block2) && block2.type === "text" && typeof block2.text === "string" ? [block2.text] : []) : [];
  if (isObject(result) && result.isError === true) throw Error(blocks.join("\n") || "tool returned an error");
  const fields = /* @__PURE__ */ new Map();
  for (const block2 of blocks) {
    for (const line of block2.split(/\r?\n/)) {
      const match = /^(?:[-*]\s+)?([^:\n]+):\s*(.+)$/.exec(line.trim());
      if (!match) continue;
      const label = match[1].trim(), value = match[2].trim();
      if (label && value && !fields.has(label)) fields.set(label, value);
    }
  }
  return fields;
}
function argument(source, values) {
  if ("literal" in source) return source.literal;
  const value = values.get(source.from);
  if (source.afterWord !== void 0) {
    const match = typeof value === "string" && /^(\S+)\s([\s\S]*)$/.exec(value.trimStart());
    if (!match || match[1] !== source.afterWord || !match[2].trim())
      throw Error("expected " + source.afterWord + " followed by the command text");
    return match[2];
  }
  if (source.firstLabel !== void 0) {
    const found = labeledValues(value).get(source.firstLabel);
    if (found === void 0) throw Error('no "' + source.firstLabel + '" value in ' + source.from);
    return found;
  }
  if (source.from === "input") {
    if (typeof value !== "string" || !value.trim()) throw Error("supply command text");
    return value.trim();
  }
  return value;
}
function cliArgv(calls, input, words) {
  const slots = calls.flatMap(callInputs);
  const names2 = [...new Set(slots.flatMap((arg) => typeof arg === "object" && "param" in arg ? [arg.param] : []))];
  const hasRest = slots.some((arg) => typeof arg === "object" && "rest" in arg);
  const tokens = words ?? ((names2.length || hasRest) && typeof input === "string" ? splitArguments(input) : []);
  if (tokens.length < names2.length) throw Error("Supply <" + names2[tokens.length] + "> for this command");
  if (names2.length && !hasRest && tokens.length > names2.length && !slots.some((arg) => typeof arg === "object" && "from" in arg && arg.from === "input"))
    throw Error("Expected " + names2.length + " named argument(s). Quote values that contain spaces.");
  function resolveArg(arg, values) {
    if (typeof arg === "object" && "prefix" in arg) return [arg.prefix + resolveArg(arg.value, values)[0]];
    if (typeof arg === "object" && "rest" in arg) return tokens.slice(names2.length);
    if (typeof arg === "object" && "param" in arg) return [tokens[names2.indexOf(arg.param)]];
    if (!values && typeof arg === "object" && "from" in arg && arg.from !== "input")
      return ["<result of " + arg.from + ">"];
    const value = typeof arg === "string" ? arg : "from" in arg && arg.from === "input" && !arg.firstLabel && !arg.afterWord ? input : argument(arg, values ?? /* @__PURE__ */ new Map([["input", input]]));
    if (typeof value !== "string" || value.includes("\0")) throw Error("Supply text for this CLI argument");
    return [value];
  }
  return (call, values) => [...call.cli, ...(call.args ?? []).flatMap((arg) => resolveArg(arg, values))];
}
async function runCalls(calls, input, tool, cli2, words, trace) {
  const values = /* @__PURE__ */ new Map([["input", input]]);
  const resolveArgv = cliArgv(calls, input, words);
  let result;
  for (const [index2, call] of calls.entries()) {
    try {
      if ("tool" in call) {
        const args2 = Object.fromEntries(Object.entries(call.args).map(([name, source]) => [name, argument(source, values)]));
        result = await tool(call.tool, args2);
        if (isObject(result) && result.isError === true) labeledValues(result);
        trace?.(index2, call.tool, args2, result);
      } else {
        const argv3 = resolveArgv(call, values);
        const stdin2 = call.stdin && argument(call.stdin, values);
        result = await cli2(argv3, stdin2);
        trace?.(index2, call.cli[0], argv3, result);
      }
    } catch (error) {
      throw new StepError(index2, call.as, error);
    }
    values.set(call.as, result);
  }
  return result;
}
var StepError;
var init_composed_calls = __esm({
  "src/composed-calls.ts"() {
    "use strict";
    init_manifest_data();
    init_manifest_layers();
    init_cli_arguments();
    StepError = class extends Error {
      index;
      constructor(index2, name, cause) {
        super("Step " + (index2 + 1) + " (" + name + "): " + (cause instanceof Error ? cause.message : String(cause)), { cause });
        this.index = index2;
      }
    };
  }
});

// node_modules/yaml/browser/dist/nodes/identity.js
function isCollection(node) {
  if (node && typeof node === "object")
    switch (node[NODE_TYPE]) {
      case MAP:
      case SEQ:
        return true;
    }
  return false;
}
function isNode(node) {
  if (node && typeof node === "object")
    switch (node[NODE_TYPE]) {
      case ALIAS:
      case MAP:
      case SCALAR:
      case SEQ:
        return true;
    }
  return false;
}
var ALIAS, DOC, MAP, PAIR, SCALAR, SEQ, NODE_TYPE, isAlias, isDocument, isMap, isPair, isScalar, isSeq, hasAnchor;
var init_identity = __esm({
  "node_modules/yaml/browser/dist/nodes/identity.js"() {
    ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
  }
});

// node_modules/yaml/browser/dist/visit.js
function visit(node, visitor) {
  const visitor_ = initVisitor(visitor);
  if (isDocument(node)) {
    const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
    if (cd === REMOVE)
      node.contents = null;
  } else
    visit_(null, node, visitor_, Object.freeze([]));
}
function visit_(key2, node, visitor, path) {
  const ctrl = callVisitor(key2, node, visitor, path);
  if (isNode(ctrl) || isPair(ctrl)) {
    replaceNode(key2, path, ctrl);
    return visit_(key2, ctrl, visitor, path);
  }
  if (typeof ctrl !== "symbol") {
    if (isCollection(node)) {
      path = Object.freeze(path.concat(node));
      for (let i2 = 0; i2 < node.items.length; ++i2) {
        const ci = visit_(i2, node.items[i2], visitor, path);
        if (typeof ci === "number")
          i2 = ci - 1;
        else if (ci === BREAK)
          return BREAK;
        else if (ci === REMOVE) {
          node.items.splice(i2, 1);
          i2 -= 1;
        }
      }
    } else if (isPair(node)) {
      path = Object.freeze(path.concat(node));
      const ck = visit_("key", node.key, visitor, path);
      if (ck === BREAK)
        return BREAK;
      else if (ck === REMOVE)
        node.key = null;
      const cv = visit_("value", node.value, visitor, path);
      if (cv === BREAK)
        return BREAK;
      else if (cv === REMOVE)
        node.value = null;
    }
  }
  return ctrl;
}
async function visitAsync(node, visitor) {
  const visitor_ = initVisitor(visitor);
  if (isDocument(node)) {
    const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
    if (cd === REMOVE)
      node.contents = null;
  } else
    await visitAsync_(null, node, visitor_, Object.freeze([]));
}
async function visitAsync_(key2, node, visitor, path) {
  const ctrl = await callVisitor(key2, node, visitor, path);
  if (isNode(ctrl) || isPair(ctrl)) {
    replaceNode(key2, path, ctrl);
    return visitAsync_(key2, ctrl, visitor, path);
  }
  if (typeof ctrl !== "symbol") {
    if (isCollection(node)) {
      path = Object.freeze(path.concat(node));
      for (let i2 = 0; i2 < node.items.length; ++i2) {
        const ci = await visitAsync_(i2, node.items[i2], visitor, path);
        if (typeof ci === "number")
          i2 = ci - 1;
        else if (ci === BREAK)
          return BREAK;
        else if (ci === REMOVE) {
          node.items.splice(i2, 1);
          i2 -= 1;
        }
      }
    } else if (isPair(node)) {
      path = Object.freeze(path.concat(node));
      const ck = await visitAsync_("key", node.key, visitor, path);
      if (ck === BREAK)
        return BREAK;
      else if (ck === REMOVE)
        node.key = null;
      const cv = await visitAsync_("value", node.value, visitor, path);
      if (cv === BREAK)
        return BREAK;
      else if (cv === REMOVE)
        node.value = null;
    }
  }
  return ctrl;
}
function initVisitor(visitor) {
  if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
    return Object.assign({
      Alias: visitor.Node,
      Map: visitor.Node,
      Scalar: visitor.Node,
      Seq: visitor.Node
    }, visitor.Value && {
      Map: visitor.Value,
      Scalar: visitor.Value,
      Seq: visitor.Value
    }, visitor.Collection && {
      Map: visitor.Collection,
      Seq: visitor.Collection
    }, visitor);
  }
  return visitor;
}
function callVisitor(key2, node, visitor, path) {
  if (typeof visitor === "function")
    return visitor(key2, node, path);
  if (isMap(node))
    return visitor.Map?.(key2, node, path);
  if (isSeq(node))
    return visitor.Seq?.(key2, node, path);
  if (isPair(node))
    return visitor.Pair?.(key2, node, path);
  if (isScalar(node))
    return visitor.Scalar?.(key2, node, path);
  if (isAlias(node))
    return visitor.Alias?.(key2, node, path);
  return void 0;
}
function replaceNode(key2, path, node) {
  const parent = path[path.length - 1];
  if (isCollection(parent)) {
    parent.items[key2] = node;
  } else if (isPair(parent)) {
    if (key2 === "key")
      parent.key = node;
    else
      parent.value = node;
  } else if (isDocument(parent)) {
    parent.contents = node;
  } else {
    const pt = isAlias(parent) ? "alias" : "scalar";
    throw new Error(`Cannot replace node with ${pt} parent`);
  }
}
var BREAK, SKIP, REMOVE;
var init_visit = __esm({
  "node_modules/yaml/browser/dist/visit.js"() {
    init_identity();
    BREAK = /* @__PURE__ */ Symbol("break visit");
    SKIP = /* @__PURE__ */ Symbol("skip children");
    REMOVE = /* @__PURE__ */ Symbol("remove node");
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
  }
});

// node_modules/yaml/browser/dist/doc/directives.js
var escapeChars, escapeTagName, Directives;
var init_directives = __esm({
  "node_modules/yaml/browser/dist/doc/directives.js"() {
    init_identity();
    init_visit();
    escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version3] = parts;
            if (version3 === "1.1" || version3 === "1.2") {
              this.yaml.version = version3;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version3);
              onError(6, `Unsupported YAML version ${version3}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && isNode(doc.contents)) {
          const tags = {};
          visit(doc.contents, (_key, node) => {
            if (isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
  }
});

// node_modules/yaml/browser/dist/doc/anchors.js
function anchorIsValid(anchor) {
  if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
    const sa = JSON.stringify(anchor);
    const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
    throw new Error(msg);
  }
  return true;
}
function anchorNames(root) {
  const anchors = /* @__PURE__ */ new Set();
  visit(root, {
    Value(_key, node) {
      if (node.anchor)
        anchors.add(node.anchor);
    }
  });
  return anchors;
}
function findNewAnchor(prefix, exclude) {
  for (let i2 = 1; true; ++i2) {
    const name = `${prefix}${i2}`;
    if (!exclude.has(name))
      return name;
  }
}
function createNodeAnchors(doc, prefix) {
  const aliasObjects = [];
  const sourceObjects = /* @__PURE__ */ new Map();
  let prevAnchors = null;
  return {
    onAnchor: (source) => {
      aliasObjects.push(source);
      prevAnchors ?? (prevAnchors = anchorNames(doc));
      const anchor = findNewAnchor(prefix, prevAnchors);
      prevAnchors.add(anchor);
      return anchor;
    },
    /**
     * With circular references, the source node is only resolved after all
     * of its child nodes are. This is why anchors are set only after all of
     * the nodes have been created.
     */
    setAnchors: () => {
      for (const source of aliasObjects) {
        const ref = sourceObjects.get(source);
        if (typeof ref === "object" && ref.anchor && (isScalar(ref.node) || isCollection(ref.node))) {
          ref.node.anchor = ref.anchor;
        } else {
          const error = new Error("Failed to resolve repeated object (this should not happen)");
          error.source = source;
          throw error;
        }
      }
    },
    sourceObjects
  };
}
var init_anchors = __esm({
  "node_modules/yaml/browser/dist/doc/anchors.js"() {
    init_identity();
    init_visit();
  }
});

// node_modules/yaml/browser/dist/doc/applyReviver.js
function applyReviver(reviver, obj, key2, val) {
  if (val && typeof val === "object") {
    if (Array.isArray(val)) {
      for (let i2 = 0, len = val.length; i2 < len; ++i2) {
        const v0 = val[i2];
        const v1 = applyReviver(reviver, val, String(i2), v0);
        if (v1 === void 0)
          delete val[i2];
        else if (v1 !== v0)
          val[i2] = v1;
      }
    } else if (val instanceof Map) {
      for (const k of Array.from(val.keys())) {
        const v0 = val.get(k);
        const v1 = applyReviver(reviver, val, k, v0);
        if (v1 === void 0)
          val.delete(k);
        else if (v1 !== v0)
          val.set(k, v1);
      }
    } else if (val instanceof Set) {
      for (const v0 of Array.from(val)) {
        const v1 = applyReviver(reviver, val, v0, v0);
        if (v1 === void 0)
          val.delete(v0);
        else if (v1 !== v0) {
          val.delete(v0);
          val.add(v1);
        }
      }
    } else {
      for (const [k, v0] of Object.entries(val)) {
        const v1 = applyReviver(reviver, val, k, v0);
        if (v1 === void 0)
          delete val[k];
        else if (v1 !== v0)
          val[k] = v1;
      }
    }
  }
  return reviver.call(obj, key2, val);
}
var init_applyReviver = __esm({
  "node_modules/yaml/browser/dist/doc/applyReviver.js"() {
  }
});

// node_modules/yaml/browser/dist/nodes/toJS.js
function toJS(value, arg, ctx) {
  if (Array.isArray(value))
    return value.map((v, i2) => toJS(v, String(i2), ctx));
  if (value && typeof value.toJSON === "function") {
    if (!ctx || !hasAnchor(value))
      return value.toJSON(arg, ctx);
    const data = { aliasCount: 0, count: 1, res: void 0 };
    ctx.anchors.set(value, data);
    ctx.onCreate = (res2) => {
      data.res = res2;
      delete ctx.onCreate;
    };
    const res = value.toJSON(arg, ctx);
    if (ctx.onCreate)
      ctx.onCreate(res);
    return res;
  }
  if (typeof value === "bigint" && !ctx?.keep)
    return Number(value);
  return value;
}
var init_toJS = __esm({
  "node_modules/yaml/browser/dist/nodes/toJS.js"() {
    init_identity();
  }
});

// node_modules/yaml/browser/dist/nodes/Node.js
var NodeBase;
var init_Node = __esm({
  "node_modules/yaml/browser/dist/nodes/Node.js"() {
    init_applyReviver();
    init_identity();
    init_toJS();
    NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count: count3, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count3);
        return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
  }
});

// node_modules/yaml/browser/dist/nodes/Alias.js
function getAliasCount(doc, node, anchors) {
  if (isAlias(node)) {
    const source = node.resolve(doc);
    const anchor = anchors && source && anchors.get(source);
    return anchor ? anchor.count * anchor.aliasCount : 0;
  } else if (isCollection(node)) {
    let count3 = 0;
    for (const item of node.items) {
      const c3 = getAliasCount(doc, item, anchors);
      if (c3 > count3)
        count3 = c3;
    }
    return count3;
  } else if (isPair(node)) {
    const kc = getAliasCount(doc, node.key, anchors);
    const vc = getAliasCount(doc, node.value, anchors);
    return Math.max(kc, vc);
  }
  return 1;
}
var Alias;
var init_Alias = __esm({
  "node_modules/yaml/browser/dist/nodes/Alias.js"() {
    init_anchors();
    init_visit();
    init_identity();
    init_Node();
    init_toJS();
    Alias = class extends NodeBase {
      constructor(source) {
        super(ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit(doc, {
            Node: (_key, node) => {
              if (isAlias(node) || hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors, doc: doc2, maxAliasCount } = ctx;
          let data = anchors.get(found);
          if (!data) {
            toJS(found, null, ctx);
            data = anchors.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
  }
});

// node_modules/yaml/browser/dist/nodes/Scalar.js
var isScalarValue, Scalar;
var init_Scalar = __esm({
  "node_modules/yaml/browser/dist/nodes/Scalar.js"() {
    init_identity();
    init_Node();
    init_toJS();
    isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    Scalar = class extends NodeBase {
      constructor(value) {
        super(SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
  }
});

// node_modules/yaml/browser/dist/doc/createNode.js
function findTagObject(value, tagName, tags) {
  if (tagName) {
    const match = tags.filter((t2) => t2.tag === tagName);
    const tagObj = match.find((t2) => !t2.format) ?? match[0];
    if (!tagObj)
      throw new Error(`Tag ${tagName} not found`);
    return tagObj;
  }
  return tags.find((t2) => t2.identify?.(value) && !t2.format);
}
function createNode(value, tagName, ctx) {
  if (isDocument(value))
    value = value.contents;
  if (isNode(value))
    return value;
  if (isPair(value)) {
    const map2 = ctx.schema[MAP].createNode?.(ctx.schema, null, ctx);
    map2.items.push(value);
    return map2;
  }
  if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
    value = value.valueOf();
  }
  const { aliasDuplicateObjects, onAnchor, onTagObj, schema: schema4, sourceObjects } = ctx;
  let ref = void 0;
  if (aliasDuplicateObjects && value && typeof value === "object") {
    ref = sourceObjects.get(value);
    if (ref) {
      ref.anchor ?? (ref.anchor = onAnchor(value));
      return new Alias(ref.anchor);
    } else {
      ref = { anchor: null, node: null };
      sourceObjects.set(value, ref);
    }
  }
  if (tagName?.startsWith("!!"))
    tagName = defaultTagPrefix + tagName.slice(2);
  let tagObj = findTagObject(value, tagName, schema4.tags);
  if (!tagObj) {
    if (value && typeof value.toJSON === "function") {
      value = value.toJSON();
    }
    if (!value || typeof value !== "object") {
      const node2 = new Scalar(value);
      if (ref)
        ref.node = node2;
      return node2;
    }
    tagObj = value instanceof Map ? schema4[MAP] : Symbol.iterator in Object(value) ? schema4[SEQ] : schema4[MAP];
  }
  if (onTagObj) {
    onTagObj(tagObj);
    delete ctx.onTagObj;
  }
  const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar(value);
  if (tagName)
    node.tag = tagName;
  else if (!tagObj.default)
    node.tag = tagObj.tag;
  if (ref)
    ref.node = node;
  return node;
}
var defaultTagPrefix;
var init_createNode = __esm({
  "node_modules/yaml/browser/dist/doc/createNode.js"() {
    init_Alias();
    init_identity();
    init_Scalar();
    defaultTagPrefix = "tag:yaml.org,2002:";
  }
});

// node_modules/yaml/browser/dist/nodes/Collection.js
function collectionFromPath(schema4, path, value) {
  let v = value;
  for (let i2 = path.length - 1; i2 >= 0; --i2) {
    const k = path[i2];
    if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
      const a2 = [];
      a2[k] = v;
      v = a2;
    } else {
      v = /* @__PURE__ */ new Map([[k, v]]);
    }
  }
  return createNode(v, void 0, {
    aliasDuplicateObjects: false,
    keepUndefined: false,
    onAnchor: () => {
      throw new Error("This should not happen, please report a bug.");
    },
    schema: schema4,
    sourceObjects: /* @__PURE__ */ new Map()
  });
}
var isEmptyPath, Collection;
var init_Collection = __esm({
  "node_modules/yaml/browser/dist/nodes/Collection.js"() {
    init_createNode();
    init_identity();
    init_Node();
    isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    Collection = class extends NodeBase {
      constructor(type, schema4) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema4,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema4) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema4)
          copy.schema = schema4;
        copy.items = copy.items.map((it) => isNode(it) || isPair(it) ? it.clone(schema4) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key2, ...rest2] = path;
          const node = this.get(key2, true);
          if (isCollection(node))
            node.addIn(rest2, value);
          else if (node === void 0 && this.schema)
            this.set(key2, collectionFromPath(this.schema, rest2, value));
          else
            throw new Error(`Expected YAML collection at ${key2}. Remaining path: ${rest2}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key2, ...rest2] = path;
        if (rest2.length === 0)
          return this.delete(key2);
        const node = this.get(key2, true);
        if (isCollection(node))
          return node.deleteIn(rest2);
        else
          throw new Error(`Expected YAML collection at ${key2}. Remaining path: ${rest2}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key2, ...rest2] = path;
        const node = this.get(key2, true);
        if (rest2.length === 0)
          return !keepScalar && isScalar(node) ? node.value : node;
        else
          return isCollection(node) ? node.getIn(rest2, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!isPair(node))
            return false;
          const n3 = node.value;
          return n3 == null || allowScalar && isScalar(n3) && n3.value == null && !n3.commentBefore && !n3.comment && !n3.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key2, ...rest2] = path;
        if (rest2.length === 0)
          return this.has(key2);
        const node = this.get(key2, true);
        return isCollection(node) ? node.hasIn(rest2) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key2, ...rest2] = path;
        if (rest2.length === 0) {
          this.set(key2, value);
        } else {
          const node = this.get(key2, true);
          if (isCollection(node))
            node.setIn(rest2, value);
          else if (node === void 0 && this.schema)
            this.set(key2, collectionFromPath(this.schema, rest2, value));
          else
            throw new Error(`Expected YAML collection at ${key2}. Remaining path: ${rest2}`);
        }
      }
    };
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyComment.js
function indentComment(comment, indent) {
  if (/^\n+$/.test(comment))
    return comment.substring(1);
  return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
}
var stringifyComment, lineComment;
var init_stringifyComment = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyComment.js"() {
    stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
  }
});

// node_modules/yaml/browser/dist/stringify/foldFlowLines.js
function foldFlowLines(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
  if (!lineWidth || lineWidth < 0)
    return text2;
  if (lineWidth < minContentWidth)
    minContentWidth = 0;
  const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
  if (text2.length <= endStep)
    return text2;
  const folds = [];
  const escapedFolds = {};
  let end = lineWidth - indent.length;
  if (typeof indentAtStart === "number") {
    if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
      folds.push(0);
    else
      end = lineWidth - indentAtStart;
  }
  let split = void 0;
  let prev = void 0;
  let overflow = false;
  let i2 = -1;
  let escStart = -1;
  let escEnd = -1;
  if (mode === FOLD_BLOCK) {
    i2 = consumeMoreIndentedLines(text2, i2, indent.length);
    if (i2 !== -1)
      end = i2 + endStep;
  }
  for (let ch; ch = text2[i2 += 1]; ) {
    if (mode === FOLD_QUOTED && ch === "\\") {
      escStart = i2;
      switch (text2[i2 + 1]) {
        case "x":
          i2 += 3;
          break;
        case "u":
          i2 += 5;
          break;
        case "U":
          i2 += 9;
          break;
        default:
          i2 += 1;
      }
      escEnd = i2;
    }
    if (ch === "\n") {
      if (mode === FOLD_BLOCK)
        i2 = consumeMoreIndentedLines(text2, i2, indent.length);
      end = i2 + indent.length + endStep;
      split = void 0;
    } else {
      if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
        const next = text2[i2 + 1];
        if (next && next !== " " && next !== "\n" && next !== "	")
          split = i2;
      }
      if (i2 >= end) {
        if (split) {
          folds.push(split);
          end = split + endStep;
          split = void 0;
        } else if (mode === FOLD_QUOTED) {
          while (prev === " " || prev === "	") {
            prev = ch;
            ch = text2[i2 += 1];
            overflow = true;
          }
          const j2 = i2 > escEnd + 1 ? i2 - 2 : escStart - 1;
          if (escapedFolds[j2])
            return text2;
          folds.push(j2);
          escapedFolds[j2] = true;
          end = j2 + endStep;
          split = void 0;
        } else {
          overflow = true;
        }
      }
    }
    prev = ch;
  }
  if (overflow && onOverflow)
    onOverflow();
  if (folds.length === 0)
    return text2;
  if (onFold)
    onFold();
  let res = text2.slice(0, folds[0]);
  for (let i3 = 0; i3 < folds.length; ++i3) {
    const fold2 = folds[i3];
    const end2 = folds[i3 + 1] || text2.length;
    if (fold2 === 0)
      res = `
${indent}${text2.slice(0, end2)}`;
    else {
      if (mode === FOLD_QUOTED && escapedFolds[fold2])
        res += `${text2[fold2]}\\`;
      res += `
${indent}${text2.slice(fold2 + 1, end2)}`;
    }
  }
  return res;
}
function consumeMoreIndentedLines(text2, i2, indent) {
  let end = i2;
  let start = i2 + 1;
  let ch = text2[start];
  while (ch === " " || ch === "	") {
    if (i2 < start + indent) {
      ch = text2[++i2];
    } else {
      do {
        ch = text2[++i2];
      } while (ch && ch !== "\n");
      end = i2;
      start = i2 + 1;
      ch = text2[start];
    }
  }
  return end;
}
var FOLD_FLOW, FOLD_BLOCK, FOLD_QUOTED;
var init_foldFlowLines = __esm({
  "node_modules/yaml/browser/dist/stringify/foldFlowLines.js"() {
    FOLD_FLOW = "flow";
    FOLD_BLOCK = "block";
    FOLD_QUOTED = "quoted";
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyString.js
function lineLengthOverLimit(str, lineWidth, indentLength) {
  if (!lineWidth || lineWidth < 0)
    return false;
  const limit = lineWidth - indentLength;
  const strLen = str.length;
  if (strLen <= limit)
    return false;
  for (let i2 = 0, start = 0; i2 < strLen; ++i2) {
    if (str[i2] === "\n") {
      if (i2 - start > limit)
        return true;
      start = i2 + 1;
      if (strLen - start <= limit)
        return false;
    }
  }
  return true;
}
function doubleQuotedString(value, ctx) {
  const json = JSON.stringify(value);
  if (ctx.options.doubleQuotedAsJSON)
    return json;
  const { implicitKey } = ctx;
  const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
  const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
  let str = "";
  let start = 0;
  for (let i2 = 0, ch = json[i2]; ch; ch = json[++i2]) {
    if (ch === " " && json[i2 + 1] === "\\" && json[i2 + 2] === "n") {
      str += json.slice(start, i2) + "\\ ";
      i2 += 1;
      start = i2;
      ch = "\\";
    }
    if (ch === "\\")
      switch (json[i2 + 1]) {
        case "u":
          {
            str += json.slice(start, i2);
            const code = json.substr(i2 + 2, 4);
            switch (code) {
              case "0000":
                str += "\\0";
                break;
              case "0007":
                str += "\\a";
                break;
              case "000b":
                str += "\\v";
                break;
              case "001b":
                str += "\\e";
                break;
              case "0085":
                str += "\\N";
                break;
              case "00a0":
                str += "\\_";
                break;
              case "2028":
                str += "\\L";
                break;
              case "2029":
                str += "\\P";
                break;
              default:
                if (code.substr(0, 2) === "00")
                  str += "\\x" + code.substr(2);
                else
                  str += json.substr(i2, 6);
            }
            i2 += 5;
            start = i2 + 1;
          }
          break;
        case "n":
          if (implicitKey || json[i2 + 2] === '"' || json.length < minMultiLineLength) {
            i2 += 1;
          } else {
            str += json.slice(start, i2) + "\n\n";
            while (json[i2 + 2] === "\\" && json[i2 + 3] === "n" && json[i2 + 4] !== '"') {
              str += "\n";
              i2 += 2;
            }
            str += indent;
            if (json[i2 + 2] === " ")
              str += "\\";
            i2 += 1;
            start = i2 + 1;
          }
          break;
        default:
          i2 += 1;
      }
  }
  str = start ? str + json.slice(start) : json;
  return implicitKey ? str : foldFlowLines(str, indent, FOLD_QUOTED, getFoldOptions(ctx, false));
}
function singleQuotedString(value, ctx) {
  if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
    return doubleQuotedString(value, ctx);
  const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
  const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
  return ctx.implicitKey ? res : foldFlowLines(res, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function quotedString(value, ctx) {
  const { singleQuote } = ctx.options;
  let qs;
  if (singleQuote === false)
    qs = doubleQuotedString;
  else {
    const hasDouble = value.includes('"');
    const hasSingle = value.includes("'");
    if (hasDouble && !hasSingle)
      qs = singleQuotedString;
    else if (hasSingle && !hasDouble)
      qs = doubleQuotedString;
    else
      qs = singleQuote ? singleQuotedString : doubleQuotedString;
  }
  return qs(value, ctx);
}
function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
  const { blockQuote, commentString, lineWidth } = ctx.options;
  if (!blockQuote || /\n[\t ]+$/.test(value)) {
    return quotedString(value, ctx);
  }
  const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
  const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.BLOCK_FOLDED ? false : type === Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
  if (!value)
    return literal ? "|\n" : ">\n";
  let chomp;
  let endStart;
  for (endStart = value.length; endStart > 0; --endStart) {
    const ch = value[endStart - 1];
    if (ch !== "\n" && ch !== "	" && ch !== " ")
      break;
  }
  let end = value.substring(endStart);
  const endNlPos = end.indexOf("\n");
  if (endNlPos === -1) {
    chomp = "-";
  } else if (value === end || endNlPos !== end.length - 1) {
    chomp = "+";
    if (onChompKeep)
      onChompKeep();
  } else {
    chomp = "";
  }
  if (end) {
    value = value.slice(0, -end.length);
    if (end[end.length - 1] === "\n")
      end = end.slice(0, -1);
    end = end.replace(blockEndNewlines, `$&${indent}`);
  }
  let startWithSpace = false;
  let startEnd;
  let startNlPos = -1;
  for (startEnd = 0; startEnd < value.length; ++startEnd) {
    const ch = value[startEnd];
    if (ch === " ")
      startWithSpace = true;
    else if (ch === "\n")
      startNlPos = startEnd;
    else
      break;
  }
  let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
  if (start) {
    value = value.substring(start.length);
    start = start.replace(/\n+/g, `$&${indent}`);
  }
  const indentSize = indent ? "2" : "1";
  let header = (startWithSpace ? indentSize : "") + chomp;
  if (comment) {
    header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
    if (onComment)
      onComment();
  }
  if (!literal) {
    const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
    let literalFallback = false;
    const foldOptions = getFoldOptions(ctx, true);
    if (blockQuote !== "folded" && type !== Scalar.BLOCK_FOLDED) {
      foldOptions.onOverflow = () => {
        literalFallback = true;
      };
    }
    const body = foldFlowLines(`${start}${foldedValue}${end}`, indent, FOLD_BLOCK, foldOptions);
    if (!literalFallback)
      return `>${header}
${indent}${body}`;
  }
  value = value.replace(/\n+/g, `$&${indent}`);
  return `|${header}
${indent}${start}${value}${end}`;
}
function plainString(item, ctx, onComment, onChompKeep) {
  const { type, value } = item;
  const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
  if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
    return quotedString(value, ctx);
  }
  if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
    return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
  }
  if (!implicitKey && !inFlow && type !== Scalar.PLAIN && value.includes("\n")) {
    return blockString(item, ctx, onComment, onChompKeep);
  }
  if (containsDocumentMarker(value)) {
    if (indent === "") {
      ctx.forceBlockIndent = true;
      return blockString(item, ctx, onComment, onChompKeep);
    } else if (implicitKey && indent === indentStep) {
      return quotedString(value, ctx);
    }
  }
  const str = value.replace(/\n+/g, `$&
${indent}`);
  if (actualString) {
    const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
    const { compat, tags } = ctx.doc.schema;
    if (tags.some(test) || compat?.some(test))
      return quotedString(value, ctx);
  }
  return implicitKey ? str : foldFlowLines(str, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function stringifyString(item, ctx, onComment, onChompKeep) {
  const { implicitKey, inFlow } = ctx;
  const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
  let { type } = item;
  if (type !== Scalar.QUOTE_DOUBLE) {
    if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
      type = Scalar.QUOTE_DOUBLE;
  }
  const _stringify = (_type) => {
    switch (_type) {
      case Scalar.BLOCK_FOLDED:
      case Scalar.BLOCK_LITERAL:
        return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
      case Scalar.QUOTE_DOUBLE:
        return doubleQuotedString(ss.value, ctx);
      case Scalar.QUOTE_SINGLE:
        return singleQuotedString(ss.value, ctx);
      case Scalar.PLAIN:
        return plainString(ss, ctx, onComment, onChompKeep);
      default:
        return null;
    }
  };
  let res = _stringify(type);
  if (res === null) {
    const { defaultKeyType, defaultStringType } = ctx.options;
    const t2 = implicitKey && defaultKeyType || defaultStringType;
    res = _stringify(t2);
    if (res === null)
      throw new Error(`Unsupported default string type ${t2}`);
  }
  return res;
}
var getFoldOptions, containsDocumentMarker, blockEndNewlines;
var init_stringifyString = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyString.js"() {
    init_Scalar();
    init_foldFlowLines();
    getFoldOptions = (ctx, isBlock2) => ({
      indentAtStart: isBlock2 ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
  }
});

// node_modules/yaml/browser/dist/stringify/stringify.js
function createStringifyContext(doc, options2) {
  const opt = Object.assign({
    blockQuote: true,
    commentString: stringifyComment,
    defaultKeyType: null,
    defaultStringType: "PLAIN",
    directives: null,
    doubleQuotedAsJSON: false,
    doubleQuotedMinMultiLineLength: 40,
    falseStr: "false",
    flowCollectionPadding: true,
    indentSeq: true,
    lineWidth: 80,
    minContentWidth: 20,
    nullStr: "null",
    simpleKeys: false,
    singleQuote: null,
    trailingComma: false,
    trueStr: "true",
    verifyAliasOrder: true
  }, doc.schema.toStringOptions, options2);
  let inFlow;
  switch (opt.collectionStyle) {
    case "block":
      inFlow = false;
      break;
    case "flow":
      inFlow = true;
      break;
    default:
      inFlow = null;
  }
  return {
    anchors: /* @__PURE__ */ new Set(),
    doc,
    flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
    indent: "",
    indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
    inFlow,
    options: opt
  };
}
function getTagObject(tags, item) {
  if (item.tag) {
    const match = tags.filter((t2) => t2.tag === item.tag);
    if (match.length > 0)
      return match.find((t2) => t2.format === item.format) ?? match[0];
  }
  let tagObj = void 0;
  let obj;
  if (isScalar(item)) {
    obj = item.value;
    let match = tags.filter((t2) => t2.identify?.(obj));
    if (match.length > 1) {
      const testMatch = match.filter((t2) => t2.test);
      if (testMatch.length > 0)
        match = testMatch;
    }
    tagObj = match.find((t2) => t2.format === item.format) ?? match.find((t2) => !t2.format);
  } else {
    obj = item;
    tagObj = tags.find((t2) => t2.nodeClass && obj instanceof t2.nodeClass);
  }
  if (!tagObj) {
    const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
    throw new Error(`Tag not resolved for ${name} value`);
  }
  return tagObj;
}
function stringifyProps(node, tagObj, { anchors, doc }) {
  if (!doc.directives)
    return "";
  const props = [];
  const anchor = (isScalar(node) || isCollection(node)) && node.anchor;
  if (anchor && anchorIsValid(anchor)) {
    anchors.add(anchor);
    props.push(`&${anchor}`);
  }
  const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
  if (tag)
    props.push(doc.directives.tagString(tag));
  return props.join(" ");
}
function stringify(item, ctx, onComment, onChompKeep) {
  if (isPair(item))
    return item.toString(ctx, onComment, onChompKeep);
  if (isAlias(item)) {
    if (ctx.doc.directives)
      return item.toString(ctx);
    if (ctx.resolvedAliases?.has(item)) {
      throw new TypeError(`Cannot stringify circular structure without alias nodes`);
    } else {
      if (ctx.resolvedAliases)
        ctx.resolvedAliases.add(item);
      else
        ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
      item = item.resolve(ctx.doc);
    }
  }
  let tagObj = void 0;
  const node = isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
  tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
  const props = stringifyProps(node, tagObj, ctx);
  if (props.length > 0)
    ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
  const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : isScalar(node) ? stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
  if (!props)
    return str;
  return isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
}
var init_stringify = __esm({
  "node_modules/yaml/browser/dist/stringify/stringify.js"() {
    init_anchors();
    init_identity();
    init_stringifyComment();
    init_stringifyString();
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyPair.js
function stringifyPair({ key: key2, value }, ctx, onComment, onChompKeep) {
  const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
  let keyComment = isNode(key2) && key2.comment || null;
  if (simpleKeys) {
    if (keyComment) {
      throw new Error("With simple keys, key nodes cannot have comments");
    }
    if (isCollection(key2) || !isNode(key2) && typeof key2 === "object") {
      const msg = "With simple keys, collection cannot be used as a key value";
      throw new Error(msg);
    }
  }
  let explicitKey = !simpleKeys && (!key2 || keyComment && value == null && !ctx.inFlow || isCollection(key2) || (isScalar(key2) ? key2.type === Scalar.BLOCK_FOLDED || key2.type === Scalar.BLOCK_LITERAL : typeof key2 === "object"));
  ctx = Object.assign({}, ctx, {
    allNullValues: false,
    implicitKey: !explicitKey && (simpleKeys || !allNullValues),
    indent: indent + indentStep
  });
  let keyCommentDone = false;
  let chompKeep = false;
  let str = stringify(key2, ctx, () => keyCommentDone = true, () => chompKeep = true);
  if (!explicitKey && !ctx.inFlow && str.length > 1024) {
    if (simpleKeys)
      throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
    explicitKey = true;
  }
  if (ctx.inFlow) {
    if (allNullValues || value == null) {
      if (keyCommentDone && onComment)
        onComment();
      return str === "" ? "?" : explicitKey ? `? ${str}` : str;
    }
  } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
    str = `? ${str}`;
    if (keyComment && !keyCommentDone) {
      str += lineComment(str, ctx.indent, commentString(keyComment));
    } else if (chompKeep && onChompKeep)
      onChompKeep();
    return str;
  }
  if (keyCommentDone)
    keyComment = null;
  if (explicitKey) {
    if (keyComment)
      str += lineComment(str, ctx.indent, commentString(keyComment));
    str = `? ${str}
${indent}:`;
  } else {
    str = `${str}:`;
    if (keyComment)
      str += lineComment(str, ctx.indent, commentString(keyComment));
  }
  let vsb, vcb, valueComment;
  if (isNode(value)) {
    vsb = !!value.spaceBefore;
    vcb = value.commentBefore;
    valueComment = value.comment;
  } else {
    vsb = false;
    vcb = null;
    valueComment = null;
    if (value && typeof value === "object")
      value = doc.createNode(value);
  }
  ctx.implicitKey = false;
  if (!explicitKey && !keyComment && isScalar(value))
    ctx.indentAtStart = str.length + 1;
  chompKeep = false;
  if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && isSeq(value) && !value.flow && !value.tag && !value.anchor) {
    ctx.indent = ctx.indent.substring(2);
  }
  let valueCommentDone = false;
  const valueStr = stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
  let ws = " ";
  if (keyComment || vsb || vcb) {
    ws = vsb ? "\n" : "";
    if (vcb) {
      const cs = commentString(vcb);
      ws += `
${indentComment(cs, ctx.indent)}`;
    }
    if (valueStr === "" && !ctx.inFlow) {
      if (ws === "\n" && valueComment)
        ws = "\n\n";
    } else {
      ws += `
${ctx.indent}`;
    }
  } else if (!explicitKey && isCollection(value)) {
    const vs0 = valueStr[0];
    const nl0 = valueStr.indexOf("\n");
    const hasNewline = nl0 !== -1;
    const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
    if (hasNewline || !flow) {
      let hasPropsLine = false;
      if (hasNewline && (vs0 === "&" || vs0 === "!")) {
        let sp0 = valueStr.indexOf(" ");
        if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
          sp0 = valueStr.indexOf(" ", sp0 + 1);
        }
        if (sp0 === -1 || nl0 < sp0)
          hasPropsLine = true;
      }
      if (!hasPropsLine)
        ws = `
${ctx.indent}`;
    }
  } else if (valueStr === "" || valueStr[0] === "\n") {
    ws = "";
  }
  str += ws + valueStr;
  if (ctx.inFlow) {
    if (valueCommentDone && onComment)
      onComment();
  } else if (valueComment && !valueCommentDone) {
    str += lineComment(str, ctx.indent, commentString(valueComment));
  } else if (chompKeep && onChompKeep) {
    onChompKeep();
  }
  return str;
}
var init_stringifyPair = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyPair.js"() {
    init_identity();
    init_Scalar();
    init_stringify();
    init_stringifyComment();
  }
});

// node_modules/yaml/browser/dist/log.js
function warn(logLevel, warning) {
  if (logLevel === "debug" || logLevel === "warn") {
    console.warn(warning);
  }
}
var init_log = __esm({
  "node_modules/yaml/browser/dist/log.js"() {
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/merge.js
function addMergeToJSMap(ctx, map2, value) {
  const source = resolveAliasValue(ctx, value);
  if (isSeq(source))
    for (const it of source.items)
      mergeValue(ctx, map2, it);
  else if (Array.isArray(source))
    for (const it of source)
      mergeValue(ctx, map2, it);
  else
    mergeValue(ctx, map2, source);
}
function mergeValue(ctx, map2, value) {
  const source = resolveAliasValue(ctx, value);
  if (!isMap(source))
    throw new Error("Merge sources must be maps or map aliases");
  const srcMap = source.toJSON(null, ctx, Map);
  for (const [key2, value2] of srcMap) {
    if (map2 instanceof Map) {
      if (!map2.has(key2))
        map2.set(key2, value2);
    } else if (map2 instanceof Set) {
      map2.add(key2);
    } else if (!Object.prototype.hasOwnProperty.call(map2, key2)) {
      Object.defineProperty(map2, key2, {
        value: value2,
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
  }
  return map2;
}
function resolveAliasValue(ctx, value) {
  return ctx && isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
}
var MERGE_KEY, merge, isMergeKey;
var init_merge = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/merge.js"() {
    init_identity();
    init_Scalar();
    MERGE_KEY = "<<";
    merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    isMergeKey = (ctx, key2) => (merge.identify(key2) || isScalar(key2) && (!key2.type || key2.type === Scalar.PLAIN) && merge.identify(key2.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
  }
});

// node_modules/yaml/browser/dist/nodes/addPairToJSMap.js
function addPairToJSMap(ctx, map2, { key: key2, value }) {
  if (isNode(key2) && key2.addToJSMap)
    key2.addToJSMap(ctx, map2, value);
  else if (isMergeKey(ctx, key2))
    addMergeToJSMap(ctx, map2, value);
  else {
    const jsKey = toJS(key2, "", ctx);
    if (map2 instanceof Map) {
      map2.set(jsKey, toJS(value, jsKey, ctx));
    } else if (map2 instanceof Set) {
      map2.add(jsKey);
    } else {
      const stringKey = stringifyKey(key2, jsKey, ctx);
      const jsValue = toJS(value, stringKey, ctx);
      if (stringKey in map2)
        Object.defineProperty(map2, stringKey, {
          value: jsValue,
          writable: true,
          enumerable: true,
          configurable: true
        });
      else
        map2[stringKey] = jsValue;
    }
  }
  return map2;
}
function stringifyKey(key2, jsKey, ctx) {
  if (jsKey === null)
    return "";
  if (typeof jsKey !== "object")
    return String(jsKey);
  if (isNode(key2) && ctx?.doc) {
    const strCtx = createStringifyContext(ctx.doc, {});
    strCtx.anchors = /* @__PURE__ */ new Set();
    for (const node of ctx.anchors.keys())
      strCtx.anchors.add(node.anchor);
    strCtx.inFlow = true;
    strCtx.inStringifyKey = true;
    const strKey = key2.toString(strCtx);
    if (!ctx.mapKeyWarned) {
      let jsonStr = JSON.stringify(strKey);
      if (jsonStr.length > 40)
        jsonStr = jsonStr.substring(0, 36) + '..."';
      warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
      ctx.mapKeyWarned = true;
    }
    return strKey;
  }
  return JSON.stringify(jsKey);
}
var init_addPairToJSMap = __esm({
  "node_modules/yaml/browser/dist/nodes/addPairToJSMap.js"() {
    init_log();
    init_merge();
    init_stringify();
    init_identity();
    init_toJS();
  }
});

// node_modules/yaml/browser/dist/nodes/Pair.js
function createPair(key2, value, ctx) {
  const k = createNode(key2, void 0, ctx);
  const v = createNode(value, void 0, ctx);
  return new Pair(k, v);
}
var Pair;
var init_Pair = __esm({
  "node_modules/yaml/browser/dist/nodes/Pair.js"() {
    init_createNode();
    init_stringifyPair();
    init_addPairToJSMap();
    init_identity();
    Pair = class _Pair {
      constructor(key2, value = null) {
        Object.defineProperty(this, NODE_TYPE, { value: PAIR });
        this.key = key2;
        this.value = value;
      }
      clone(schema4) {
        let { key: key2, value } = this;
        if (isNode(key2))
          key2 = key2.clone(schema4);
        if (isNode(value))
          value = value.clone(schema4);
        return new _Pair(key2, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyCollection.js
function stringifyCollection(collection, ctx, options2) {
  const flow = ctx.inFlow ?? collection.flow;
  const stringify5 = flow ? stringifyFlowCollection : stringifyBlockCollection;
  return stringify5(collection, ctx, options2);
}
function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
  const { indent, options: { commentString } } = ctx;
  const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
  let chompKeep = false;
  const lines = [];
  for (let i2 = 0; i2 < items.length; ++i2) {
    const item = items[i2];
    let comment2 = null;
    if (isNode(item)) {
      if (!chompKeep && item.spaceBefore)
        lines.push("");
      addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
      if (item.comment)
        comment2 = item.comment;
    } else if (isPair(item)) {
      const ik = isNode(item.key) ? item.key : null;
      if (ik) {
        if (!chompKeep && ik.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
      }
    }
    chompKeep = false;
    let str2 = stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
    if (comment2)
      str2 += lineComment(str2, itemIndent, commentString(comment2));
    if (chompKeep && comment2)
      chompKeep = false;
    lines.push(blockItemPrefix + str2);
  }
  let str;
  if (lines.length === 0) {
    str = flowChars.start + flowChars.end;
  } else {
    str = lines[0];
    for (let i2 = 1; i2 < lines.length; ++i2) {
      const line = lines[i2];
      str += line ? `
${indent}${line}` : "\n";
    }
  }
  if (comment) {
    str += "\n" + indentComment(commentString(comment), indent);
    if (onComment)
      onComment();
  } else if (chompKeep && onChompKeep)
    onChompKeep();
  return str;
}
function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
  const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
  itemIndent += indentStep;
  const itemCtx = Object.assign({}, ctx, {
    indent: itemIndent,
    inFlow: true,
    type: null
  });
  let reqNewline = false;
  let linesAtValue = 0;
  const lines = [];
  for (let i2 = 0; i2 < items.length; ++i2) {
    const item = items[i2];
    let comment = null;
    if (isNode(item)) {
      if (item.spaceBefore)
        lines.push("");
      addCommentBefore(ctx, lines, item.commentBefore, false);
      if (item.comment)
        comment = item.comment;
    } else if (isPair(item)) {
      const ik = isNode(item.key) ? item.key : null;
      if (ik) {
        if (ik.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, ik.commentBefore, false);
        if (ik.comment)
          reqNewline = true;
      }
      const iv = isNode(item.value) ? item.value : null;
      if (iv) {
        if (iv.comment)
          comment = iv.comment;
        if (iv.commentBefore)
          reqNewline = true;
      } else if (item.value == null && ik?.comment) {
        comment = ik.comment;
      }
    }
    if (comment)
      reqNewline = true;
    let str = stringify(item, itemCtx, () => comment = null);
    reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
    if (i2 < items.length - 1) {
      str += ",";
    } else if (ctx.options.trailingComma) {
      if (ctx.options.lineWidth > 0) {
        reqNewline || (reqNewline = lines.reduce((sum2, line) => sum2 + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
      }
      if (reqNewline) {
        str += ",";
      }
    }
    if (comment)
      str += lineComment(str, itemIndent, commentString(comment));
    lines.push(str);
    linesAtValue = lines.length;
  }
  const { start, end } = flowChars;
  if (lines.length === 0) {
    return start + end;
  } else {
    if (!reqNewline) {
      const len = lines.reduce((sum2, line) => sum2 + line.length + 2, 2);
      reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
    }
    if (reqNewline) {
      let str = start;
      for (const line of lines)
        str += line ? `
${indentStep}${indent}${line}` : "\n";
      return `${str}
${indent}${end}`;
    } else {
      return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
    }
  }
}
function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
  if (comment && chompKeep)
    comment = comment.replace(/^\n+/, "");
  if (comment) {
    const ic = indentComment(commentString(comment), indent);
    lines.push(ic.trimStart());
  }
}
var init_stringifyCollection = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyCollection.js"() {
    init_identity();
    init_stringify();
    init_stringifyComment();
  }
});

// node_modules/yaml/browser/dist/nodes/YAMLMap.js
function findPair(items, key2) {
  const k = isScalar(key2) ? key2.value : key2;
  for (const it of items) {
    if (isPair(it)) {
      if (it.key === key2 || it.key === k)
        return it;
      if (isScalar(it.key) && it.key.value === k)
        return it;
    }
  }
  return void 0;
}
var YAMLMap;
var init_YAMLMap = __esm({
  "node_modules/yaml/browser/dist/nodes/YAMLMap.js"() {
    init_stringifyCollection();
    init_addPairToJSMap();
    init_Collection();
    init_identity();
    init_Pair();
    init_Scalar();
    YAMLMap = class extends Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema4) {
        super(MAP, schema4);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema4, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map2 = new this(schema4);
        const add2 = (key2, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key2, value);
          else if (Array.isArray(replacer) && !replacer.includes(key2))
            return;
          if (value !== void 0 || keepUndefined)
            map2.items.push(createPair(key2, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key2, value] of obj)
            add2(key2, value);
        } else if (obj && typeof obj === "object") {
          for (const key2 of Object.keys(obj))
            add2(key2, obj[key2]);
        }
        if (typeof schema4.sortMapEntries === "function") {
          map2.items.sort(schema4.sortMapEntries);
        }
        return map2;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair(pair, pair?.value);
        } else
          _pair = new Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (isScalar(prev.value) && isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i2 = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i2 === -1)
            this.items.push(_pair);
          else
            this.items.splice(i2, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key2) {
        const it = findPair(this.items, key2);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key2, keepScalar) {
        const it = findPair(this.items, key2);
        const node = it?.value;
        return (!keepScalar && isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key2) {
        return !!findPair(this.items, key2);
      }
      set(key2, value) {
        this.add(new Pair(key2, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map2 = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map2);
        for (const item of this.items)
          addPairToJSMap(ctx, map2, item);
        return map2;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
  }
});

// node_modules/yaml/browser/dist/schema/common/map.js
var map;
var init_map = __esm({
  "node_modules/yaml/browser/dist/schema/common/map.js"() {
    init_identity();
    init_YAMLMap();
    map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema4, obj, ctx) => YAMLMap.from(schema4, obj, ctx)
    };
  }
});

// node_modules/yaml/browser/dist/nodes/YAMLSeq.js
function asItemIndex(key2) {
  let idx = isScalar(key2) ? key2.value : key2;
  if (idx && typeof idx === "string")
    idx = Number(idx);
  return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
}
var YAMLSeq;
var init_YAMLSeq = __esm({
  "node_modules/yaml/browser/dist/nodes/YAMLSeq.js"() {
    init_createNode();
    init_stringifyCollection();
    init_Collection();
    init_identity();
    init_Scalar();
    init_toJS();
    YAMLSeq = class extends Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema4) {
        super(SEQ, schema4);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key2) {
        const idx = asItemIndex(key2);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key2, keepScalar) {
        const idx = asItemIndex(key2);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key2) {
        const idx = asItemIndex(key2);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key2, value) {
        const idx = asItemIndex(key2);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key2}.`);
        const prev = this.items[idx];
        if (isScalar(prev) && isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq2 = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq2);
        let i2 = 0;
        for (const item of this.items)
          seq2.push(toJS(item, String(i2++), ctx));
        return seq2;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema4, obj, ctx) {
        const { replacer } = ctx;
        const seq2 = new this(schema4);
        if (obj && Symbol.iterator in Object(obj)) {
          let i2 = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key2 = obj instanceof Set ? it : String(i2++);
              it = replacer.call(obj, key2, it);
            }
            seq2.items.push(createNode(it, void 0, ctx));
          }
        }
        return seq2;
      }
    };
  }
});

// node_modules/yaml/browser/dist/schema/common/seq.js
var seq;
var init_seq = __esm({
  "node_modules/yaml/browser/dist/schema/common/seq.js"() {
    init_identity();
    init_YAMLSeq();
    seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema4, obj, ctx) => YAMLSeq.from(schema4, obj, ctx)
    };
  }
});

// node_modules/yaml/browser/dist/schema/common/string.js
var string;
var init_string = __esm({
  "node_modules/yaml/browser/dist/schema/common/string.js"() {
    init_stringifyString();
    string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
  }
});

// node_modules/yaml/browser/dist/schema/common/null.js
var nullTag;
var init_null = __esm({
  "node_modules/yaml/browser/dist/schema/common/null.js"() {
    init_Scalar();
    nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
  }
});

// node_modules/yaml/browser/dist/schema/core/bool.js
var boolTag;
var init_bool = __esm({
  "node_modules/yaml/browser/dist/schema/core/bool.js"() {
    init_Scalar();
    boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyNumber.js
function stringifyNumber({ format: format2, minFractionDigits, tag, value }) {
  if (typeof value === "bigint")
    return String(value);
  const num = typeof value === "number" ? value : Number(value);
  if (!isFinite(num))
    return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
  let n3 = Object.is(value, -0) ? "-0" : JSON.stringify(value);
  if (!format2 && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n3) && !n3.includes("e")) {
    let i2 = n3.indexOf(".");
    if (i2 < 0) {
      i2 = n3.length;
      n3 += ".";
    }
    let d = minFractionDigits - (n3.length - i2 - 1);
    while (d-- > 0)
      n3 += "0";
  }
  return n3;
}
var init_stringifyNumber = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyNumber.js"() {
  }
});

// node_modules/yaml/browser/dist/schema/core/float.js
var floatNaN, floatExp, float;
var init_float = __esm({
  "node_modules/yaml/browser/dist/schema/core/float.js"() {
    init_Scalar();
    init_stringifyNumber();
    floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber
    };
    floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber(node);
      }
    };
    float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber
    };
  }
});

// node_modules/yaml/browser/dist/schema/core/int.js
function intStringify(node, radix, prefix) {
  const { value } = node;
  if (intIdentify(value) && value >= 0)
    return prefix + value.toString(radix);
  return stringifyNumber(node);
}
var intIdentify, intResolve, intOct, int, intHex;
var init_int = __esm({
  "node_modules/yaml/browser/dist/schema/core/int.js"() {
    init_stringifyNumber();
    intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber
    };
    intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
  }
});

// node_modules/yaml/browser/dist/schema/core/schema.js
var schema;
var init_schema = __esm({
  "node_modules/yaml/browser/dist/schema/core/schema.js"() {
    init_map();
    init_null();
    init_seq();
    init_string();
    init_bool();
    init_float();
    init_int();
    schema = [
      map,
      seq,
      string,
      nullTag,
      boolTag,
      intOct,
      int,
      intHex,
      floatNaN,
      floatExp,
      float
    ];
  }
});

// node_modules/yaml/browser/dist/schema/json/schema.js
function intIdentify2(value) {
  return typeof value === "bigint" || Number.isInteger(value);
}
var stringifyJSON, jsonScalars, jsonError, schema2;
var init_schema2 = __esm({
  "node_modules/yaml/browser/dist/schema/json/schema.js"() {
    init_Scalar();
    init_map();
    init_seq();
    stringifyJSON = ({ value }) => JSON.stringify(value);
    jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify2,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify2(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    schema2 = [map, seq].concat(jsonScalars, jsonError);
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/binary.js
var binary;
var init_binary = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/binary.js"() {
    init_Scalar();
    init_stringifyString();
    binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i2 = 0; i2 < str.length; ++i2)
            buffer[i2] = str.charCodeAt(i2);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof btoa === "function") {
          let s = "";
          for (let i2 = 0; i2 < buf.length; ++i2)
            s += String.fromCharCode(buf[i2]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.BLOCK_LITERAL);
        if (type !== Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n3 = Math.ceil(str.length / lineWidth);
          const lines = new Array(n3);
          for (let i2 = 0, o = 0; i2 < n3; ++i2, o += lineWidth) {
            lines[i2] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/pairs.js
function resolvePairs(seq2, onError) {
  if (isSeq(seq2)) {
    for (let i2 = 0; i2 < seq2.items.length; ++i2) {
      let item = seq2.items[i2];
      if (isPair(item))
        continue;
      else if (isMap(item)) {
        if (item.items.length > 1)
          onError("Each pair must have its own sequence indicator");
        const pair = item.items[0] || new Pair(new Scalar(null));
        if (item.commentBefore)
          pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
        if (item.comment) {
          const cn = pair.value ?? pair.key;
          cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
        }
        item = pair;
      }
      seq2.items[i2] = isPair(item) ? item : new Pair(item);
    }
  } else
    onError("Expected a sequence for this tag");
  return seq2;
}
function createPairs(schema4, iterable, ctx) {
  const { replacer } = ctx;
  const pairs2 = new YAMLSeq(schema4);
  pairs2.tag = "tag:yaml.org,2002:pairs";
  let i2 = 0;
  if (iterable && Symbol.iterator in Object(iterable))
    for (let it of iterable) {
      if (typeof replacer === "function")
        it = replacer.call(iterable, String(i2++), it);
      let key2, value;
      if (Array.isArray(it)) {
        if (it.length === 2) {
          key2 = it[0];
          value = it[1];
        } else
          throw new TypeError(`Expected [key, value] tuple: ${it}`);
      } else if (it && it instanceof Object) {
        const keys = Object.keys(it);
        if (keys.length === 1) {
          key2 = keys[0];
          value = it[key2];
        } else {
          throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
        }
      } else {
        key2 = it;
      }
      pairs2.items.push(createPair(key2, value, ctx));
    }
  return pairs2;
}
var pairs;
var init_pairs = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/pairs.js"() {
    init_identity();
    init_Pair();
    init_Scalar();
    init_YAMLSeq();
    pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/omap.js
var YAMLOMap, omap;
var init_omap = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/omap.js"() {
    init_identity();
    init_toJS();
    init_YAMLMap();
    init_YAMLSeq();
    init_pairs();
    YAMLOMap = class _YAMLOMap extends YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map2 = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map2);
        for (const pair of this.items) {
          let key2, value;
          if (isPair(pair)) {
            key2 = toJS(pair.key, "", ctx);
            value = toJS(pair.value, key2, ctx);
          } else {
            key2 = toJS(pair, "", ctx);
          }
          if (map2.has(key2))
            throw new Error("Ordered maps must not include duplicate keys");
          map2.set(key2, value);
        }
        return map2;
      }
      static from(schema4, iterable, ctx) {
        const pairs2 = createPairs(schema4, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs2.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq2, onError) {
        const pairs2 = resolvePairs(seq2, onError);
        const seenKeys = [];
        for (const { key: key2 } of pairs2.items) {
          if (isScalar(key2)) {
            if (seenKeys.includes(key2.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key2.value}`);
            } else {
              seenKeys.push(key2.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs2);
      },
      createNode: (schema4, iterable, ctx) => YAMLOMap.from(schema4, iterable, ctx)
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/bool.js
function boolStringify({ value, source }, ctx) {
  const boolObj = value ? trueTag : falseTag;
  if (source && boolObj.test.test(source))
    return source;
  return value ? ctx.options.trueStr : ctx.options.falseStr;
}
var trueTag, falseTag;
var init_bool2 = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/bool.js"() {
    init_Scalar();
    trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar(true),
      stringify: boolStringify
    };
    falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar(false),
      stringify: boolStringify
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/float.js
var floatNaN2, floatExp2, float2;
var init_float2 = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/float.js"() {
    init_Scalar();
    init_stringifyNumber();
    floatNaN2 = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber
    };
    floatExp2 = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber(node);
      }
    };
    float2 = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/int.js
function intResolve2(str, offset, radix, { intAsBigInt }) {
  const sign = str[0];
  if (sign === "-" || sign === "+")
    offset += 1;
  str = str.substring(offset).replace(/_/g, "");
  if (intAsBigInt) {
    switch (radix) {
      case 2:
        str = `0b${str}`;
        break;
      case 8:
        str = `0o${str}`;
        break;
      case 16:
        str = `0x${str}`;
        break;
    }
    const n4 = BigInt(str);
    return sign === "-" ? BigInt(-1) * n4 : n4;
  }
  const n3 = parseInt(str, radix);
  return sign === "-" ? -1 * n3 : n3;
}
function intStringify2(node, radix, prefix) {
  const { value } = node;
  if (intIdentify3(value)) {
    const str = value.toString(radix);
    return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
  }
  return stringifyNumber(node);
}
var intIdentify3, intBin, intOct2, int2, intHex2;
var init_int2 = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/int.js"() {
    init_stringifyNumber();
    intIdentify3 = (value) => typeof value === "bigint" || Number.isInteger(value);
    intBin = {
      identify: intIdentify3,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve2(str, 2, 2, opt),
      stringify: (node) => intStringify2(node, 2, "0b")
    };
    intOct2 = {
      identify: intIdentify3,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve2(str, 1, 8, opt),
      stringify: (node) => intStringify2(node, 8, "0")
    };
    int2 = {
      identify: intIdentify3,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve2(str, 0, 10, opt),
      stringify: stringifyNumber
    };
    intHex2 = {
      identify: intIdentify3,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve2(str, 2, 16, opt),
      stringify: (node) => intStringify2(node, 16, "0x")
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/set.js
var YAMLSet, set;
var init_set = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/set.js"() {
    init_identity();
    init_Pair();
    init_YAMLMap();
    YAMLSet = class _YAMLSet extends YAMLMap {
      constructor(schema4) {
        super(schema4);
        this.tag = _YAMLSet.tag;
      }
      add(key2) {
        let pair;
        if (isPair(key2))
          pair = key2;
        else if (key2 && typeof key2 === "object" && "key" in key2 && "value" in key2 && key2.value === null)
          pair = new Pair(key2.key, null);
        else
          pair = new Pair(key2, null);
        const prev = findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key2, keepPair) {
        const pair = findPair(this.items, key2);
        return !keepPair && isPair(pair) ? isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key2, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = findPair(this.items, key2);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair(key2));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema4, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema4);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema4, iterable, ctx) => YAMLSet.from(schema4, iterable, ctx),
      resolve(map2, onError) {
        if (isMap(map2)) {
          if (map2.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map2);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map2;
      }
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/timestamp.js
function parseSexagesimal(str, asBigInt) {
  const sign = str[0];
  const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
  const num = (n3) => asBigInt ? BigInt(n3) : Number(n3);
  const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
  return sign === "-" ? num(-1) * res : res;
}
function stringifySexagesimal(node) {
  let { value } = node;
  let num = (n3) => n3;
  if (typeof value === "bigint")
    num = (n3) => BigInt(n3);
  else if (isNaN(value) || !isFinite(value))
    return stringifyNumber(node);
  let sign = "";
  if (value < 0) {
    sign = "-";
    value *= num(-1);
  }
  const _60 = num(60);
  const parts = [value % _60];
  if (value < 60) {
    parts.unshift(0);
  } else {
    value = (value - parts[0]) / _60;
    parts.unshift(value % _60);
    if (value >= 60) {
      value = (value - parts[0]) / _60;
      parts.unshift(value);
    }
  }
  return sign + parts.map((n3) => String(n3).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
}
var intTime, floatTime, timestamp;
var init_timestamp = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/timestamp.js"() {
    init_stringifyNumber();
    intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
  }
});

// node_modules/yaml/browser/dist/schema/yaml-1.1/schema.js
var schema3;
var init_schema3 = __esm({
  "node_modules/yaml/browser/dist/schema/yaml-1.1/schema.js"() {
    init_map();
    init_null();
    init_seq();
    init_string();
    init_binary();
    init_bool2();
    init_float2();
    init_int2();
    init_merge();
    init_omap();
    init_pairs();
    init_set();
    init_timestamp();
    schema3 = [
      map,
      seq,
      string,
      nullTag,
      trueTag,
      falseTag,
      intBin,
      intOct2,
      int2,
      intHex2,
      floatNaN2,
      floatExp2,
      float2,
      binary,
      merge,
      omap,
      pairs,
      set,
      intTime,
      floatTime,
      timestamp
    ];
  }
});

// node_modules/yaml/browser/dist/schema/tags.js
function getTags(customTags, schemaName, addMergeTag) {
  const schemaTags = schemas.get(schemaName);
  if (schemaTags && !customTags) {
    return addMergeTag && !schemaTags.includes(merge) ? schemaTags.concat(merge) : schemaTags.slice();
  }
  let tags = schemaTags;
  if (!tags) {
    if (Array.isArray(customTags))
      tags = [];
    else {
      const keys = Array.from(schemas.keys()).filter((key2) => key2 !== "yaml11").map((key2) => JSON.stringify(key2)).join(", ");
      throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
    }
  }
  if (Array.isArray(customTags)) {
    for (const tag of customTags)
      tags = tags.concat(tag);
  } else if (typeof customTags === "function") {
    tags = customTags(tags.slice());
  }
  if (addMergeTag)
    tags = tags.concat(merge);
  return tags.reduce((tags2, tag) => {
    const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
    if (!tagObj) {
      const tagName = JSON.stringify(tag);
      const keys = Object.keys(tagsByName).map((key2) => JSON.stringify(key2)).join(", ");
      throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
    }
    if (!tags2.includes(tagObj))
      tags2.push(tagObj);
    return tags2;
  }, []);
}
var schemas, tagsByName, coreKnownTags;
var init_tags = __esm({
  "node_modules/yaml/browser/dist/schema/tags.js"() {
    init_map();
    init_null();
    init_seq();
    init_string();
    init_bool();
    init_float();
    init_int();
    init_schema();
    init_schema2();
    init_binary();
    init_merge();
    init_omap();
    init_pairs();
    init_schema3();
    init_set();
    init_timestamp();
    schemas = /* @__PURE__ */ new Map([
      ["core", schema],
      ["failsafe", [map, seq, string]],
      ["json", schema2],
      ["yaml11", schema3],
      ["yaml-1.1", schema3]
    ]);
    tagsByName = {
      binary,
      bool: boolTag,
      float,
      floatExp,
      floatNaN,
      floatTime,
      int,
      intHex,
      intOct,
      intTime,
      map,
      merge,
      null: nullTag,
      omap,
      pairs,
      seq,
      set,
      timestamp
    };
    coreKnownTags = {
      "tag:yaml.org,2002:binary": binary,
      "tag:yaml.org,2002:merge": merge,
      "tag:yaml.org,2002:omap": omap,
      "tag:yaml.org,2002:pairs": pairs,
      "tag:yaml.org,2002:set": set,
      "tag:yaml.org,2002:timestamp": timestamp
    };
  }
});

// node_modules/yaml/browser/dist/schema/Schema.js
var sortMapEntriesByKey, Schema;
var init_Schema = __esm({
  "node_modules/yaml/browser/dist/schema/Schema.js"() {
    init_identity();
    init_map();
    init_seq();
    init_string();
    init_tags();
    sortMapEntriesByKey = (a2, b) => a2.key < b.key ? -1 : a2.key > b.key ? 1 : 0;
    Schema = class _Schema {
      constructor({ compat, customTags, merge: merge2, resolveKnownTags, schema: schema4, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? getTags(compat, "compat") : compat ? getTags(null, compat) : null;
        this.name = typeof schema4 === "string" && schema4 || "core";
        this.knownTags = resolveKnownTags ? coreKnownTags : {};
        this.tags = getTags(customTags, this.name, merge2);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, MAP, { value: map });
        Object.defineProperty(this, SCALAR, { value: string });
        Object.defineProperty(this, SEQ, { value: seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
  }
});

// node_modules/yaml/browser/dist/stringify/stringifyDocument.js
function stringifyDocument(doc, options2) {
  const lines = [];
  let hasDirectives = options2.directives === true;
  if (options2.directives !== false && doc.directives) {
    const dir = doc.directives.toString(doc);
    if (dir) {
      lines.push(dir);
      hasDirectives = true;
    } else if (doc.directives.docStart)
      hasDirectives = true;
  }
  if (hasDirectives)
    lines.push("---");
  const ctx = createStringifyContext(doc, options2);
  const { commentString } = ctx.options;
  if (doc.commentBefore) {
    if (lines.length !== 1)
      lines.unshift("");
    const cs = commentString(doc.commentBefore);
    lines.unshift(indentComment(cs, ""));
  }
  let chompKeep = false;
  let contentComment = null;
  if (doc.contents) {
    if (isNode(doc.contents)) {
      if (doc.contents.spaceBefore && hasDirectives)
        lines.push("");
      if (doc.contents.commentBefore) {
        const cs = commentString(doc.contents.commentBefore);
        lines.push(indentComment(cs, ""));
      }
      ctx.forceBlockIndent = !!doc.comment;
      contentComment = doc.contents.comment;
    }
    const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
    let body = stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
    if (contentComment)
      body += lineComment(body, "", commentString(contentComment));
    if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
      lines[lines.length - 1] = `--- ${body}`;
    } else
      lines.push(body);
  } else {
    lines.push(stringify(doc.contents, ctx));
  }
  if (doc.directives?.docEnd) {
    if (doc.comment) {
      const cs = commentString(doc.comment);
      if (cs.includes("\n")) {
        lines.push("...");
        lines.push(indentComment(cs, ""));
      } else {
        lines.push(`... ${cs}`);
      }
    } else {
      lines.push("...");
    }
  } else {
    let dc = doc.comment;
    if (dc && chompKeep)
      dc = dc.replace(/^\n+/, "");
    if (dc) {
      if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
        lines.push("");
      lines.push(indentComment(commentString(dc), ""));
    }
  }
  return lines.join("\n") + "\n";
}
var init_stringifyDocument = __esm({
  "node_modules/yaml/browser/dist/stringify/stringifyDocument.js"() {
    init_identity();
    init_stringify();
    init_stringifyComment();
  }
});

// node_modules/yaml/browser/dist/doc/Document.js
function assertCollection(contents) {
  if (isCollection(contents))
    return true;
  throw new Error("Expected a YAML collection as document contents");
}
var Document;
var init_Document = __esm({
  "node_modules/yaml/browser/dist/doc/Document.js"() {
    init_Alias();
    init_Collection();
    init_identity();
    init_Pair();
    init_toJS();
    init_Schema();
    init_stringifyDocument();
    init_anchors();
    init_applyReviver();
    init_createNode();
    init_directives();
    Document = class _Document {
      constructor(value, replacer, options2) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, NODE_TYPE, { value: DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options2 === void 0 && replacer) {
          options2 = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options2);
        this.options = opt;
        let { version: version3 } = opt;
        if (options2?._directives) {
          this.directives = options2._directives.atDocument();
          if (this.directives.yaml.explicit)
            version3 = this.directives.yaml.version;
        } else
          this.directives = new Directives({ version: version3 });
        this.setSchema(version3, options2);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options2);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [NODE_TYPE]: { value: DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? findNewAnchor(name || "a", prev) : name;
        }
        return new Alias(node.anchor);
      }
      createNode(value, replacer, options2) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options2 === void 0 && replacer) {
          options2 = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options2 ?? {};
        const { onAnchor, setAnchors, sourceObjects } = createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode(value, tag, ctx);
        if (flow && isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key2, value, options2 = {}) {
        const k = this.createNode(key2, null, options2);
        const v = this.createNode(value, null, options2);
        return new Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key2) {
        return assertCollection(this.contents) ? this.contents.delete(key2) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key2, keepScalar) {
        return isCollection(this.contents) ? this.contents.get(key2, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (isEmptyPath(path))
          return !keepScalar && isScalar(this.contents) ? this.contents.value : this.contents;
        return isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key2) {
        return isCollection(this.contents) ? this.contents.has(key2) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (isEmptyPath(path))
          return this.contents !== void 0;
        return isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key2, value) {
        if (this.contents == null) {
          this.contents = collectionFromPath(this.schema, [key2], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key2, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version3, options2 = {}) {
        if (typeof version3 === "number")
          version3 = String(version3);
        let opt;
        switch (version3) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version3;
            else
              this.directives = new Directives({ version: version3 });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version3);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options2.schema instanceof Object)
          this.schema = options2.schema;
        else if (opt)
          this.schema = new Schema(Object.assign(opt, options2));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count: count3, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count3);
        return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options2 = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options2 && (!Number.isInteger(options2.indent) || Number(options2.indent) <= 0)) {
          const s = JSON.stringify(options2.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument(this, options2);
      }
    };
  }
});

// node_modules/yaml/browser/dist/errors.js
var YAMLError, YAMLParseError, YAMLWarning, prettifyError;
var init_errors = __esm({
  "node_modules/yaml/browser/dist/errors.js"() {
    YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count3 = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count3 = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer2 = " ".repeat(ci) + "^".repeat(count3);
        error.message += `:

${lineStr}
${pointer2}
`;
      }
    };
  }
});

// node_modules/yaml/browser/dist/compose/resolve-props.js
function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
  let spaceBefore = false;
  let atNewline = startOnNewline;
  let hasSpace = startOnNewline;
  let comment = "";
  let commentSep = "";
  let hasNewline = false;
  let reqSpace = false;
  let tab = null;
  let anchor = null;
  let tag = null;
  let newlineAfterProp = null;
  let comma = null;
  let found = null;
  let start = null;
  for (const token of tokens) {
    if (reqSpace) {
      if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
        onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      reqSpace = false;
    }
    if (tab) {
      if (atNewline && token.type !== "comment" && token.type !== "newline") {
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      }
      tab = null;
    }
    switch (token.type) {
      case "space":
        if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
          tab = token;
        }
        hasSpace = true;
        break;
      case "comment": {
        if (!hasSpace)
          onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
        const cb = token.source.substring(1) || " ";
        if (!comment)
          comment = cb;
        else
          comment += commentSep + cb;
        commentSep = "";
        atNewline = false;
        break;
      }
      case "newline":
        if (atNewline) {
          if (comment)
            comment += token.source;
          else if (!found || indicator !== "seq-item-ind")
            spaceBefore = true;
        } else
          commentSep += token.source;
        atNewline = true;
        hasNewline = true;
        if (anchor || tag)
          newlineAfterProp = token;
        hasSpace = true;
        break;
      case "anchor":
        if (anchor)
          onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
        if (token.source.endsWith(":"))
          onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
        anchor = token;
        start ?? (start = token.offset);
        atNewline = false;
        hasSpace = false;
        reqSpace = true;
        break;
      case "tag": {
        if (tag)
          onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
        tag = token;
        start ?? (start = token.offset);
        atNewline = false;
        hasSpace = false;
        reqSpace = true;
        break;
      }
      case indicator:
        if (anchor || tag)
          onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
        if (found)
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
        found = token;
        atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
        hasSpace = false;
        break;
      case "comma":
        if (flow) {
          if (comma)
            onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
          comma = token;
          atNewline = false;
          hasSpace = false;
          break;
        }
      // else fallthrough
      default:
        onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
        atNewline = false;
        hasSpace = false;
    }
  }
  const last = tokens[tokens.length - 1];
  const end = last ? last.offset + last.source.length : offset;
  if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
    onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
  }
  if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
    onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
  return {
    comma,
    found,
    spaceBefore,
    comment,
    hasNewline,
    anchor,
    tag,
    newlineAfterProp,
    end,
    start: start ?? end
  };
}
var init_resolve_props = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-props.js"() {
  }
});

// node_modules/yaml/browser/dist/compose/util-contains-newline.js
function containsNewline(key2) {
  if (!key2)
    return null;
  switch (key2.type) {
    case "alias":
    case "scalar":
    case "double-quoted-scalar":
    case "single-quoted-scalar":
      if (key2.source.includes("\n"))
        return true;
      if (key2.end) {
        for (const st of key2.end)
          if (st.type === "newline")
            return true;
      }
      return false;
    case "flow-collection":
      for (const it of key2.items) {
        for (const st of it.start)
          if (st.type === "newline")
            return true;
        if (it.sep) {
          for (const st of it.sep)
            if (st.type === "newline")
              return true;
        }
        if (containsNewline(it.key) || containsNewline(it.value))
          return true;
      }
      return false;
    default:
      return true;
  }
}
var init_util_contains_newline = __esm({
  "node_modules/yaml/browser/dist/compose/util-contains-newline.js"() {
  }
});

// node_modules/yaml/browser/dist/compose/util-flow-indent-check.js
function flowIndentCheck(indent, fc, onError) {
  if (fc?.type === "flow-collection") {
    const end = fc.end[0];
    if (end.indent === indent && (end.source === "]" || end.source === "}") && containsNewline(fc)) {
      const msg = "Flow end indicator should be more indented than parent";
      onError(end, "BAD_INDENT", msg, true);
    }
  }
}
var init_util_flow_indent_check = __esm({
  "node_modules/yaml/browser/dist/compose/util-flow-indent-check.js"() {
    init_util_contains_newline();
  }
});

// node_modules/yaml/browser/dist/compose/util-map-includes.js
function mapIncludes(ctx, items, search2) {
  const { uniqueKeys } = ctx.options;
  if (uniqueKeys === false)
    return false;
  const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a2, b) => a2 === b || isScalar(a2) && isScalar(b) && a2.value === b.value;
  return items.some((pair) => isEqual(pair.key, search2));
}
var init_util_map_includes = __esm({
  "node_modules/yaml/browser/dist/compose/util-map-includes.js"() {
    init_identity();
  }
});

// node_modules/yaml/browser/dist/compose/resolve-block-map.js
function resolveBlockMap({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, bm, onError, tag) {
  const NodeClass = tag?.nodeClass ?? YAMLMap;
  const map2 = new NodeClass(ctx.schema);
  if (ctx.atRoot)
    ctx.atRoot = false;
  let offset = bm.offset;
  let commentEnd = null;
  for (const collItem of bm.items) {
    const { start, key: key2, sep: sep9, value } = collItem;
    const keyProps = resolveProps(start, {
      indicator: "explicit-key-ind",
      next: key2 ?? sep9?.[0],
      offset,
      onError,
      parentIndent: bm.indent,
      startOnNewline: true
    });
    const implicitKey = !keyProps.found;
    if (implicitKey) {
      if (key2) {
        if (key2.type === "block-seq")
          onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
        else if ("indent" in key2 && key2.indent !== bm.indent)
          onError(offset, "BAD_INDENT", startColMsg);
      }
      if (!keyProps.anchor && !keyProps.tag && !sep9) {
        commentEnd = keyProps.end;
        if (keyProps.comment) {
          if (map2.comment)
            map2.comment += "\n" + keyProps.comment;
          else
            map2.comment = keyProps.comment;
        }
        continue;
      }
      if (keyProps.newlineAfterProp || containsNewline(key2)) {
        onError(key2 ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
      }
    } else if (keyProps.found?.indent !== bm.indent) {
      onError(offset, "BAD_INDENT", startColMsg);
    }
    ctx.atKey = true;
    const keyStart = keyProps.end;
    const keyNode = key2 ? composeNode2(ctx, key2, keyProps, onError) : composeEmptyNode2(ctx, keyStart, start, null, keyProps, onError);
    if (ctx.schema.compat)
      flowIndentCheck(bm.indent, key2, onError);
    ctx.atKey = false;
    if (mapIncludes(ctx, map2.items, keyNode))
      onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
    const valueProps = resolveProps(sep9 ?? [], {
      indicator: "map-value-ind",
      next: value,
      offset: keyNode.range[2],
      onError,
      parentIndent: bm.indent,
      startOnNewline: !key2 || key2.type === "block-scalar"
    });
    offset = valueProps.end;
    if (valueProps.found) {
      if (implicitKey) {
        if (value?.type === "block-map" && !valueProps.hasNewline)
          onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
        if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
          onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
      }
      const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : composeEmptyNode2(ctx, offset, sep9, null, valueProps, onError);
      if (ctx.schema.compat)
        flowIndentCheck(bm.indent, value, onError);
      offset = valueNode.range[2];
      const pair = new Pair(keyNode, valueNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      map2.items.push(pair);
    } else {
      if (implicitKey)
        onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
      if (valueProps.comment) {
        if (keyNode.comment)
          keyNode.comment += "\n" + valueProps.comment;
        else
          keyNode.comment = valueProps.comment;
      }
      const pair = new Pair(keyNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      map2.items.push(pair);
    }
  }
  if (commentEnd && commentEnd < offset)
    onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
  map2.range = [bm.offset, offset, commentEnd ?? offset];
  return map2;
}
var startColMsg;
var init_resolve_block_map = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-block-map.js"() {
    init_Pair();
    init_YAMLMap();
    init_resolve_props();
    init_util_contains_newline();
    init_util_flow_indent_check();
    init_util_map_includes();
    startColMsg = "All mapping items must start at the same column";
  }
});

// node_modules/yaml/browser/dist/compose/resolve-block-seq.js
function resolveBlockSeq({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, bs, onError, tag) {
  const NodeClass = tag?.nodeClass ?? YAMLSeq;
  const seq2 = new NodeClass(ctx.schema);
  if (ctx.atRoot)
    ctx.atRoot = false;
  if (ctx.atKey)
    ctx.atKey = false;
  let offset = bs.offset;
  let commentEnd = null;
  for (const { start, value } of bs.items) {
    const props = resolveProps(start, {
      indicator: "seq-item-ind",
      next: value,
      offset,
      onError,
      parentIndent: bs.indent,
      startOnNewline: true
    });
    if (!props.found) {
      if (props.anchor || props.tag || value) {
        if (value?.type === "block-seq")
          onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
        else
          onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
      } else {
        commentEnd = props.end;
        if (props.comment)
          seq2.comment = props.comment;
        continue;
      }
    }
    const node = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode2(ctx, props.end, start, null, props, onError);
    if (ctx.schema.compat)
      flowIndentCheck(bs.indent, value, onError);
    offset = node.range[2];
    seq2.items.push(node);
  }
  seq2.range = [bs.offset, offset, commentEnd ?? offset];
  return seq2;
}
var init_resolve_block_seq = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-block-seq.js"() {
    init_YAMLSeq();
    init_resolve_props();
    init_util_flow_indent_check();
  }
});

// node_modules/yaml/browser/dist/compose/resolve-end.js
function resolveEnd(end, offset, reqSpace, onError) {
  let comment = "";
  if (end) {
    let hasSpace = false;
    let sep9 = "";
    for (const token of end) {
      const { source, type } = token;
      switch (type) {
        case "space":
          hasSpace = true;
          break;
        case "comment": {
          if (reqSpace && !hasSpace)
            onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
          const cb = source.substring(1) || " ";
          if (!comment)
            comment = cb;
          else
            comment += sep9 + cb;
          sep9 = "";
          break;
        }
        case "newline":
          if (comment)
            sep9 += source;
          hasSpace = true;
          break;
        default:
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
      }
      offset += source.length;
    }
  }
  return { comment, offset };
}
var init_resolve_end = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-end.js"() {
  }
});

// node_modules/yaml/browser/dist/compose/resolve-flow-collection.js
function resolveFlowCollection({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, fc, onError, tag) {
  const isMap2 = fc.start.source === "{";
  const fcName = isMap2 ? "flow map" : "flow sequence";
  const NodeClass = tag?.nodeClass ?? (isMap2 ? YAMLMap : YAMLSeq);
  const coll = new NodeClass(ctx.schema);
  coll.flow = true;
  const atRoot = ctx.atRoot;
  if (atRoot)
    ctx.atRoot = false;
  if (ctx.atKey)
    ctx.atKey = false;
  let offset = fc.offset + fc.start.source.length;
  for (let i2 = 0; i2 < fc.items.length; ++i2) {
    const collItem = fc.items[i2];
    const { start, key: key2, sep: sep9, value } = collItem;
    const props = resolveProps(start, {
      flow: fcName,
      indicator: "explicit-key-ind",
      next: key2 ?? sep9?.[0],
      offset,
      onError,
      parentIndent: fc.indent,
      startOnNewline: false
    });
    if (!props.found) {
      if (!props.anchor && !props.tag && !sep9 && !value) {
        if (i2 === 0 && props.comma)
          onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        else if (i2 < fc.items.length - 1)
          onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
        if (props.comment) {
          if (coll.comment)
            coll.comment += "\n" + props.comment;
          else
            coll.comment = props.comment;
        }
        offset = props.end;
        continue;
      }
      if (!isMap2 && ctx.options.strict && containsNewline(key2))
        onError(
          key2,
          // checked by containsNewline()
          "MULTILINE_IMPLICIT_KEY",
          "Implicit keys of flow sequence pairs need to be on a single line"
        );
    }
    if (i2 === 0) {
      if (props.comma)
        onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
    } else {
      if (!props.comma)
        onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
      if (props.comment) {
        let prevItemComment = "";
        loop: for (const st of start) {
          switch (st.type) {
            case "comma":
            case "space":
              break;
            case "comment":
              prevItemComment = st.source.substring(1);
              break loop;
            default:
              break loop;
          }
        }
        if (prevItemComment) {
          let prev = coll.items[coll.items.length - 1];
          if (isPair(prev))
            prev = prev.value ?? prev.key;
          if (prev.comment)
            prev.comment += "\n" + prevItemComment;
          else
            prev.comment = prevItemComment;
          props.comment = props.comment.substring(prevItemComment.length + 1);
        }
      }
    }
    if (!isMap2 && !sep9 && !props.found) {
      const valueNode = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode2(ctx, props.end, sep9, null, props, onError);
      coll.items.push(valueNode);
      offset = valueNode.range[2];
      if (isBlock(value))
        onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
    } else {
      ctx.atKey = true;
      const keyStart = props.end;
      const keyNode = key2 ? composeNode2(ctx, key2, props, onError) : composeEmptyNode2(ctx, keyStart, start, null, props, onError);
      if (isBlock(key2))
        onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
      ctx.atKey = false;
      const valueProps = resolveProps(sep9 ?? [], {
        flow: fcName,
        indicator: "map-value-ind",
        next: value,
        offset: keyNode.range[2],
        onError,
        parentIndent: fc.indent,
        startOnNewline: false
      });
      if (valueProps.found) {
        if (!isMap2 && !props.found && ctx.options.strict) {
          if (sep9)
            for (const st of sep9) {
              if (st === valueProps.found)
                break;
              if (st.type === "newline") {
                onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                break;
              }
            }
          if (props.start < valueProps.found.offset - 1024)
            onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
        }
      } else if (value) {
        if ("source" in value && value.source?.[0] === ":")
          onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
        else
          onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
      }
      const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode2(ctx, valueProps.end, sep9, null, valueProps, onError) : null;
      if (valueNode) {
        if (isBlock(value))
          onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
      } else if (valueProps.comment) {
        if (keyNode.comment)
          keyNode.comment += "\n" + valueProps.comment;
        else
          keyNode.comment = valueProps.comment;
      }
      const pair = new Pair(keyNode, valueNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      if (isMap2) {
        const map2 = coll;
        if (mapIncludes(ctx, map2.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        map2.items.push(pair);
      } else {
        const map2 = new YAMLMap(ctx.schema);
        map2.flow = true;
        map2.items.push(pair);
        const endRange = (valueNode ?? keyNode).range;
        map2.range = [keyNode.range[0], endRange[1], endRange[2]];
        coll.items.push(map2);
      }
      offset = valueNode ? valueNode.range[2] : valueProps.end;
    }
  }
  const expectedEnd = isMap2 ? "}" : "]";
  const [ce, ...ee] = fc.end;
  let cePos = offset;
  if (ce?.source === expectedEnd)
    cePos = ce.offset + ce.source.length;
  else {
    const name = fcName[0].toUpperCase() + fcName.substring(1);
    const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
    onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
    if (ce && ce.source.length !== 1)
      ee.unshift(ce);
  }
  if (ee.length > 0) {
    const end = resolveEnd(ee, cePos, ctx.options.strict, onError);
    if (end.comment) {
      if (coll.comment)
        coll.comment += "\n" + end.comment;
      else
        coll.comment = end.comment;
    }
    coll.range = [fc.offset, cePos, end.offset];
  } else {
    coll.range = [fc.offset, cePos, cePos];
  }
  return coll;
}
var blockMsg, isBlock;
var init_resolve_flow_collection = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-flow-collection.js"() {
    init_identity();
    init_Pair();
    init_YAMLMap();
    init_YAMLSeq();
    init_resolve_end();
    init_resolve_props();
    init_util_contains_newline();
    init_util_map_includes();
    blockMsg = "Block collections are not allowed within flow collections";
    isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
  }
});

// node_modules/yaml/browser/dist/compose/compose-collection.js
function resolveCollection(CN2, ctx, token, onError, tagName, tag) {
  const coll = token.type === "block-map" ? resolveBlockMap(CN2, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq(CN2, ctx, token, onError, tag) : resolveFlowCollection(CN2, ctx, token, onError, tag);
  const Coll = coll.constructor;
  if (tagName === "!" || tagName === Coll.tagName) {
    coll.tag = Coll.tagName;
    return coll;
  }
  if (tagName)
    coll.tag = tagName;
  return coll;
}
function composeCollection(CN2, ctx, token, props, onError) {
  const tagToken = props.tag;
  const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
  if (token.type === "block-seq") {
    const { anchor, newlineAfterProp: nl } = props;
    const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
    if (lastProp && (!nl || nl.offset < lastProp.offset)) {
      const message = "Missing newline after block sequence props";
      onError(lastProp, "MISSING_CHAR", message);
    }
  }
  const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
  if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.tagName && expType === "seq") {
    return resolveCollection(CN2, ctx, token, onError, tagName);
  }
  let tag = ctx.schema.tags.find((t2) => t2.tag === tagName && t2.collection === expType);
  if (!tag) {
    const kt = ctx.schema.knownTags[tagName];
    if (kt?.collection === expType) {
      ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
      tag = kt;
    } else {
      if (kt) {
        onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
      } else {
        onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
      }
      return resolveCollection(CN2, ctx, token, onError, tagName);
    }
  }
  const coll = resolveCollection(CN2, ctx, token, onError, tagName, tag);
  const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
  const node = isNode(res) ? res : new Scalar(res);
  node.range = coll.range;
  node.tag = tagName;
  if (tag?.format)
    node.format = tag.format;
  return node;
}
var init_compose_collection = __esm({
  "node_modules/yaml/browser/dist/compose/compose-collection.js"() {
    init_identity();
    init_Scalar();
    init_YAMLMap();
    init_YAMLSeq();
    init_resolve_block_map();
    init_resolve_block_seq();
    init_resolve_flow_collection();
  }
});

// node_modules/yaml/browser/dist/compose/resolve-block-scalar.js
function resolveBlockScalar(ctx, scalar, onError) {
  const start = scalar.offset;
  const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
  if (!header)
    return { value: "", type: null, comment: "", range: [start, start, start] };
  const type = header.mode === ">" ? Scalar.BLOCK_FOLDED : Scalar.BLOCK_LITERAL;
  const lines = scalar.source ? splitLines(scalar.source) : [];
  let chompStart = lines.length;
  for (let i2 = lines.length - 1; i2 >= 0; --i2) {
    const content2 = lines[i2][1];
    if (content2 === "" || content2 === "\r")
      chompStart = i2;
    else
      break;
  }
  if (chompStart === 0) {
    const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
    let end2 = start + header.length;
    if (scalar.source)
      end2 += scalar.source.length;
    return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
  }
  let trimIndent = scalar.indent + header.indent;
  let offset = scalar.offset + header.length;
  let contentStart = 0;
  for (let i2 = 0; i2 < chompStart; ++i2) {
    const [indent, content2] = lines[i2];
    if (content2 === "" || content2 === "\r") {
      if (header.indent === 0 && indent.length > trimIndent)
        trimIndent = indent.length;
    } else {
      if (indent.length < trimIndent) {
        const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
        onError(offset + indent.length, "MISSING_CHAR", message);
      }
      if (header.indent === 0)
        trimIndent = indent.length;
      contentStart = i2;
      if (trimIndent === 0 && !ctx.atRoot) {
        const message = "Block scalar values in collections must be indented";
        onError(offset, "BAD_INDENT", message);
      }
      break;
    }
    offset += indent.length + content2.length + 1;
  }
  for (let i2 = lines.length - 1; i2 >= chompStart; --i2) {
    if (lines[i2][0].length > trimIndent)
      chompStart = i2 + 1;
  }
  let value = "";
  let sep9 = "";
  let prevMoreIndented = false;
  for (let i2 = 0; i2 < contentStart; ++i2)
    value += lines[i2][0].slice(trimIndent) + "\n";
  for (let i2 = contentStart; i2 < chompStart; ++i2) {
    let [indent, content2] = lines[i2];
    offset += indent.length + content2.length + 1;
    const crlf = content2[content2.length - 1] === "\r";
    if (crlf)
      content2 = content2.slice(0, -1);
    if (content2 && indent.length < trimIndent) {
      const src = header.indent ? "explicit indentation indicator" : "first line";
      const message = `Block scalar lines must not be less indented than their ${src}`;
      onError(offset - content2.length - (crlf ? 2 : 1), "BAD_INDENT", message);
      indent = "";
    }
    if (type === Scalar.BLOCK_LITERAL) {
      value += sep9 + indent.slice(trimIndent) + content2;
      sep9 = "\n";
    } else if (indent.length > trimIndent || content2[0] === "	") {
      if (sep9 === " ")
        sep9 = "\n";
      else if (!prevMoreIndented && sep9 === "\n")
        sep9 = "\n\n";
      value += sep9 + indent.slice(trimIndent) + content2;
      sep9 = "\n";
      prevMoreIndented = true;
    } else if (content2 === "") {
      if (sep9 === "\n")
        value += "\n";
      else
        sep9 = "\n";
    } else {
      value += sep9 + content2;
      sep9 = " ";
      prevMoreIndented = false;
    }
  }
  switch (header.chomp) {
    case "-":
      break;
    case "+":
      for (let i2 = chompStart; i2 < lines.length; ++i2)
        value += "\n" + lines[i2][0].slice(trimIndent);
      if (value[value.length - 1] !== "\n")
        value += "\n";
      break;
    default:
      value += "\n";
  }
  const end = start + header.length + scalar.source.length;
  return { value, type, comment: header.comment, range: [start, end, end] };
}
function parseBlockScalarHeader({ offset, props }, strict, onError) {
  if (props[0].type !== "block-scalar-header") {
    onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
    return null;
  }
  const { source } = props[0];
  const mode = source[0];
  let indent = 0;
  let chomp = "";
  let error = -1;
  for (let i2 = 1; i2 < source.length; ++i2) {
    const ch = source[i2];
    if (!chomp && (ch === "-" || ch === "+"))
      chomp = ch;
    else {
      const n3 = Number(ch);
      if (!indent && n3)
        indent = n3;
      else if (error === -1)
        error = offset + i2;
    }
  }
  if (error !== -1)
    onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
  let hasSpace = false;
  let comment = "";
  let length = source.length;
  for (let i2 = 1; i2 < props.length; ++i2) {
    const token = props[i2];
    switch (token.type) {
      case "space":
        hasSpace = true;
      // fallthrough
      case "newline":
        length += token.source.length;
        break;
      case "comment":
        if (strict && !hasSpace) {
          const message = "Comments must be separated from other tokens by white space characters";
          onError(token, "MISSING_CHAR", message);
        }
        length += token.source.length;
        comment = token.source.substring(1);
        break;
      case "error":
        onError(token, "UNEXPECTED_TOKEN", token.message);
        length += token.source.length;
        break;
      /* istanbul ignore next should not happen */
      default: {
        const message = `Unexpected token in block scalar header: ${token.type}`;
        onError(token, "UNEXPECTED_TOKEN", message);
        const ts = token.source;
        if (ts && typeof ts === "string")
          length += ts.length;
      }
    }
  }
  return { mode, indent, chomp, comment, length };
}
function splitLines(source) {
  const split = source.split(/\n( *)/);
  const first = split[0];
  const m2 = first.match(/^( *)/);
  const line0 = m2?.[1] ? [m2[1], first.slice(m2[1].length)] : ["", first];
  const lines = [line0];
  for (let i2 = 1; i2 < split.length; i2 += 2)
    lines.push([split[i2], split[i2 + 1]]);
  return lines;
}
var init_resolve_block_scalar = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-block-scalar.js"() {
    init_Scalar();
  }
});

// node_modules/yaml/browser/dist/compose/resolve-flow-scalar.js
function resolveFlowScalar(scalar, strict, onError) {
  const { offset, type, source, end } = scalar;
  let _type;
  let value;
  const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
  switch (type) {
    case "scalar":
      _type = Scalar.PLAIN;
      value = plainValue(source, _onError);
      break;
    case "single-quoted-scalar":
      _type = Scalar.QUOTE_SINGLE;
      value = singleQuotedValue(source, _onError);
      break;
    case "double-quoted-scalar":
      _type = Scalar.QUOTE_DOUBLE;
      value = doubleQuotedValue(source, _onError);
      break;
    /* istanbul ignore next should not happen */
    default:
      onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
      return {
        value: "",
        type: null,
        comment: "",
        range: [offset, offset + source.length, offset + source.length]
      };
  }
  const valueEnd = offset + source.length;
  const re = resolveEnd(end, valueEnd, strict, onError);
  return {
    value,
    type: _type,
    comment: re.comment,
    range: [offset, valueEnd, re.offset]
  };
}
function plainValue(source, onError) {
  let badChar = "";
  switch (source[0]) {
    /* istanbul ignore next should not happen */
    case "	":
      badChar = "a tab character";
      break;
    case ",":
      badChar = "flow indicator character ,";
      break;
    case "%":
      badChar = "directive indicator character %";
      break;
    case "|":
    case ">": {
      badChar = `block scalar indicator ${source[0]}`;
      break;
    }
    case "@":
    case "`": {
      badChar = `reserved character ${source[0]}`;
      break;
    }
  }
  if (badChar)
    onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
  return unfoldLines(source);
}
function singleQuotedValue(source, onError) {
  if (source[source.length - 1] !== "'" || source.length === 1)
    onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
  return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
}
function unfoldLines(source) {
  const line = /(.*?)\r?\n/sy;
  let match = line.exec(source);
  if (!match)
    return source;
  let trimEnd, trimBoth;
  try {
    trimEnd = new RegExp("(?<![ 	])[ 	]+$");
    trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
  } catch {
    trimEnd = /[ \t]+$/;
    trimBoth = /^[ \t]+|[ \t]+$/g;
  }
  let res = match[1].replace(trimEnd, "");
  let sep9 = " ";
  let pos = line.lastIndex;
  while (match = line.exec(source)) {
    const lm = match[1].replace(trimBoth, "");
    if (lm === "") {
      if (sep9 === "\n")
        res += sep9;
      else
        sep9 = "\n";
    } else {
      res += sep9 + lm;
      sep9 = " ";
    }
    pos = line.lastIndex;
  }
  const last = /[ \t]*(.*)/sy;
  last.lastIndex = pos;
  match = last.exec(source);
  return res + sep9 + (match?.[1] ?? "");
}
function doubleQuotedValue(source, onError) {
  let res = "";
  for (let i2 = 1; i2 < source.length - 1; ++i2) {
    const ch = source[i2];
    if (ch === "\r" && source[i2 + 1] === "\n")
      continue;
    if (ch === "\n") {
      const { fold: fold2, offset } = foldNewline(source, i2);
      res += fold2;
      i2 = offset;
    } else if (ch === "\\") {
      let next = source[++i2];
      const cc = escapeCodes[next];
      if (cc)
        res += cc;
      else if (next === "\n") {
        next = source[i2 + 1];
        while (next === " " || next === "	")
          next = source[++i2 + 1];
      } else if (next === "\r" && source[i2 + 1] === "\n") {
        next = source[++i2 + 1];
        while (next === " " || next === "	")
          next = source[++i2 + 1];
      } else if (next === "x" || next === "u" || next === "U") {
        const length = next === "x" ? 2 : next === "u" ? 4 : 8;
        res += parseCharCode(source, i2 + 1, length, onError);
        i2 += length;
      } else {
        const raw = source.substr(i2 - 1, 2);
        onError(i2 - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        res += raw;
      }
    } else if (ch === " " || ch === "	") {
      const wsStart = i2;
      let next = source[i2 + 1];
      while (next === " " || next === "	")
        next = source[++i2 + 1];
      if (next !== "\n" && !(next === "\r" && source[i2 + 2] === "\n"))
        res += i2 > wsStart ? source.slice(wsStart, i2 + 1) : ch;
    } else {
      res += ch;
    }
  }
  if (source[source.length - 1] !== '"' || source.length === 1)
    onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
  return res;
}
function foldNewline(source, offset) {
  let fold2 = "";
  let ch = source[offset + 1];
  while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
    if (ch === "\r" && source[offset + 2] !== "\n")
      break;
    if (ch === "\n")
      fold2 += "\n";
    offset += 1;
    ch = source[offset + 1];
  }
  if (!fold2)
    fold2 = " ";
  return { fold: fold2, offset };
}
function parseCharCode(source, offset, length, onError) {
  const cc = source.substr(offset, length);
  const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
  const code = ok ? parseInt(cc, 16) : NaN;
  try {
    return String.fromCodePoint(code);
  } catch {
    const raw = source.substr(offset - 2, length + 2);
    onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
    return raw;
  }
}
var escapeCodes;
var init_resolve_flow_scalar = __esm({
  "node_modules/yaml/browser/dist/compose/resolve-flow-scalar.js"() {
    init_Scalar();
    init_resolve_end();
    escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
  }
});

// node_modules/yaml/browser/dist/compose/compose-scalar.js
function composeScalar(ctx, token, tagToken, onError) {
  const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar(ctx, token, onError) : resolveFlowScalar(token, ctx.options.strict, onError);
  const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
  let tag;
  if (ctx.options.stringKeys && ctx.atKey) {
    tag = ctx.schema[SCALAR];
  } else if (tagName)
    tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
  else if (token.type === "scalar")
    tag = findScalarTagByTest(ctx, value, token, onError);
  else
    tag = ctx.schema[SCALAR];
  let scalar;
  try {
    const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
    scalar = isScalar(res) ? res : new Scalar(res);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
    scalar = new Scalar(value);
  }
  scalar.range = range;
  scalar.source = value;
  if (type)
    scalar.type = type;
  if (tagName)
    scalar.tag = tagName;
  if (tag.format)
    scalar.format = tag.format;
  if (comment)
    scalar.comment = comment;
  return scalar;
}
function findScalarTagByName(schema4, value, tagName, tagToken, onError) {
  if (tagName === "!")
    return schema4[SCALAR];
  const matchWithTest = [];
  for (const tag of schema4.tags) {
    if (!tag.collection && tag.tag === tagName) {
      if (tag.default && tag.test)
        matchWithTest.push(tag);
      else
        return tag;
    }
  }
  for (const tag of matchWithTest)
    if (tag.test?.test(value))
      return tag;
  const kt = schema4.knownTags[tagName];
  if (kt && !kt.collection) {
    schema4.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
    return kt;
  }
  onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
  return schema4[SCALAR];
}
function findScalarTagByTest({ atKey, directives, schema: schema4 }, value, token, onError) {
  const tag = schema4.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema4[SCALAR];
  if (schema4.compat) {
    const compat = schema4.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema4[SCALAR];
    if (tag.tag !== compat.tag) {
      const ts = directives.tagString(tag.tag);
      const cs = directives.tagString(compat.tag);
      const msg = `Value may be parsed as either ${ts} or ${cs}`;
      onError(token, "TAG_RESOLVE_FAILED", msg, true);
    }
  }
  return tag;
}
var init_compose_scalar = __esm({
  "node_modules/yaml/browser/dist/compose/compose-scalar.js"() {
    init_identity();
    init_Scalar();
    init_resolve_block_scalar();
    init_resolve_flow_scalar();
  }
});

// node_modules/yaml/browser/dist/compose/util-empty-scalar-position.js
function emptyScalarPosition(offset, before, pos) {
  if (before) {
    pos ?? (pos = before.length);
    for (let i2 = pos - 1; i2 >= 0; --i2) {
      let st = before[i2];
      switch (st.type) {
        case "space":
        case "comment":
        case "newline":
          offset -= st.source.length;
          continue;
      }
      st = before[++i2];
      while (st?.type === "space") {
        offset += st.source.length;
        st = before[++i2];
      }
      break;
    }
  }
  return offset;
}
var init_util_empty_scalar_position = __esm({
  "node_modules/yaml/browser/dist/compose/util-empty-scalar-position.js"() {
  }
});

// node_modules/yaml/browser/dist/compose/compose-node.js
function composeNode(ctx, token, props, onError) {
  const atKey = ctx.atKey;
  const { spaceBefore, comment, anchor, tag } = props;
  let node;
  let isSrcToken = true;
  switch (token.type) {
    case "alias":
      node = composeAlias(ctx, token, onError);
      if (anchor || tag)
        onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
      break;
    case "scalar":
    case "single-quoted-scalar":
    case "double-quoted-scalar":
    case "block-scalar":
      node = composeScalar(ctx, token, tag, onError);
      if (anchor)
        node.anchor = anchor.source.substring(1);
      break;
    case "block-map":
    case "block-seq":
    case "flow-collection":
      try {
        node = composeCollection(CN, ctx, token, props, onError);
        if (anchor)
          node.anchor = anchor.source.substring(1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        onError(token, "RESOURCE_EXHAUSTION", message);
      }
      break;
    default: {
      const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
      onError(token, "UNEXPECTED_TOKEN", message);
      isSrcToken = false;
    }
  }
  node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
  if (anchor && node.anchor === "")
    onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
  if (atKey && ctx.options.stringKeys && (!isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
    const msg = "With stringKeys, all keys must be strings";
    onError(tag ?? token, "NON_STRING_KEY", msg);
  }
  if (spaceBefore)
    node.spaceBefore = true;
  if (comment) {
    if (token.type === "scalar" && token.source === "")
      node.comment = comment;
    else
      node.commentBefore = comment;
  }
  if (ctx.options.keepSourceTokens && isSrcToken)
    node.srcToken = token;
  return node;
}
function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
  const token = {
    type: "scalar",
    offset: emptyScalarPosition(offset, before, pos),
    indent: -1,
    source: ""
  };
  const node = composeScalar(ctx, token, tag, onError);
  if (anchor) {
    node.anchor = anchor.source.substring(1);
    if (node.anchor === "")
      onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
  }
  if (spaceBefore)
    node.spaceBefore = true;
  if (comment) {
    node.comment = comment;
    node.range[2] = end;
  }
  return node;
}
function composeAlias({ options: options2 }, { offset, source, end }, onError) {
  const alias2 = new Alias(source.substring(1));
  if (alias2.source === "")
    onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
  if (alias2.source.endsWith(":"))
    onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
  const valueEnd = offset + source.length;
  const re = resolveEnd(end, valueEnd, options2.strict, onError);
  alias2.range = [offset, valueEnd, re.offset];
  if (re.comment)
    alias2.comment = re.comment;
  return alias2;
}
var CN;
var init_compose_node = __esm({
  "node_modules/yaml/browser/dist/compose/compose-node.js"() {
    init_Alias();
    init_identity();
    init_compose_collection();
    init_compose_scalar();
    init_resolve_end();
    init_util_empty_scalar_position();
    CN = { composeNode, composeEmptyNode };
  }
});

// node_modules/yaml/browser/dist/compose/compose-doc.js
function composeDoc(options2, directives, { offset, start, value, end }, onError) {
  const opts = Object.assign({ _directives: directives }, options2);
  const doc = new Document(void 0, opts);
  const ctx = {
    atKey: false,
    atRoot: true,
    directives: doc.directives,
    options: doc.options,
    schema: doc.schema
  };
  const props = resolveProps(start, {
    indicator: "doc-start",
    next: value ?? end?.[0],
    offset,
    onError,
    parentIndent: 0,
    startOnNewline: true
  });
  if (props.found) {
    doc.directives.docStart = true;
    if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
      onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
  }
  doc.contents = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
  const contentEnd = doc.contents.range[2];
  const re = resolveEnd(end, contentEnd, false, onError);
  if (re.comment)
    doc.comment = re.comment;
  doc.range = [offset, contentEnd, re.offset];
  return doc;
}
var init_compose_doc = __esm({
  "node_modules/yaml/browser/dist/compose/compose-doc.js"() {
    init_Document();
    init_compose_node();
    init_resolve_end();
    init_resolve_props();
  }
});

// node_modules/yaml/browser/dist/compose/composer.js
function getErrorPos(src) {
  if (typeof src === "number")
    return [src, src + 1];
  if (Array.isArray(src))
    return src.length === 2 ? src : [src[0], src[1]];
  const { offset, source } = src;
  return [offset, offset + (typeof source === "string" ? source.length : 1)];
}
function parsePrelude(prelude) {
  let comment = "";
  let atComment = false;
  let afterEmptyLine = false;
  for (let i2 = 0; i2 < prelude.length; ++i2) {
    const source = prelude[i2];
    switch (source[0]) {
      case "#":
        comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
        atComment = true;
        afterEmptyLine = false;
        break;
      case "%":
        if (prelude[i2 + 1]?.[0] !== "#")
          i2 += 1;
        atComment = false;
        break;
      default:
        if (!atComment)
          afterEmptyLine = true;
        atComment = false;
    }
  }
  return { comment, afterEmptyLine };
}
var Composer;
var init_composer = __esm({
  "node_modules/yaml/browser/dist/compose/composer.js"() {
    init_directives();
    init_Document();
    init_errors();
    init_identity();
    init_compose_doc();
    init_resolve_end();
    Composer = class {
      constructor(options2 = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new YAMLWarning(pos, code, message));
          else
            this.errors.push(new YAMLParseError(pos, code, message));
        };
        this.directives = new Directives({ version: options2.version || "1.2" });
        this.options = options2;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i2 = 0; i2 < this.errors.length; ++i2)
            doc.errors.push(this.errors[i2]);
          for (let i2 = 0; i2 < this.warnings.length; ++i2)
            doc.warnings.push(this.warnings[i2]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
  }
});

// node_modules/yaml/browser/dist/parse/cst-scalar.js
var init_cst_scalar = __esm({
  "node_modules/yaml/browser/dist/parse/cst-scalar.js"() {
    init_resolve_block_scalar();
    init_resolve_flow_scalar();
    init_errors();
    init_stringifyString();
  }
});

// node_modules/yaml/browser/dist/parse/cst-stringify.js
var init_cst_stringify = __esm({
  "node_modules/yaml/browser/dist/parse/cst-stringify.js"() {
  }
});

// node_modules/yaml/browser/dist/parse/cst-visit.js
function visit2(cst, visitor) {
  if ("type" in cst && cst.type === "document")
    cst = { start: cst.start, value: cst.value };
  _visit(Object.freeze([]), cst, visitor);
}
function _visit(path, item, visitor) {
  let ctrl = visitor(item, path);
  if (typeof ctrl === "symbol")
    return ctrl;
  for (const field4 of ["key", "value"]) {
    const token = item[field4];
    if (token && "items" in token) {
      for (let i2 = 0; i2 < token.items.length; ++i2) {
        const ci = _visit(Object.freeze(path.concat([[field4, i2]])), token.items[i2], visitor);
        if (typeof ci === "number")
          i2 = ci - 1;
        else if (ci === BREAK2)
          return BREAK2;
        else if (ci === REMOVE2) {
          token.items.splice(i2, 1);
          i2 -= 1;
        }
      }
      if (typeof ctrl === "function" && field4 === "key")
        ctrl = ctrl(item, path);
    }
  }
  return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
}
var BREAK2, SKIP2, REMOVE2;
var init_cst_visit = __esm({
  "node_modules/yaml/browser/dist/parse/cst-visit.js"() {
    BREAK2 = /* @__PURE__ */ Symbol("break visit");
    SKIP2 = /* @__PURE__ */ Symbol("skip children");
    REMOVE2 = /* @__PURE__ */ Symbol("remove item");
    visit2.BREAK = BREAK2;
    visit2.SKIP = SKIP2;
    visit2.REMOVE = REMOVE2;
    visit2.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field4, index2] of path) {
        const tok = item?.[field4];
        if (tok && "items" in tok) {
          item = tok.items[index2];
        } else
          return void 0;
      }
      return item;
    };
    visit2.parentCollection = (cst, path) => {
      const parent = visit2.itemAtPath(cst, path.slice(0, -1));
      const field4 = path[path.length - 1][0];
      const coll = parent?.[field4];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
  }
});

// node_modules/yaml/browser/dist/parse/cst.js
function tokenType(source) {
  switch (source) {
    case BOM:
      return "byte-order-mark";
    case DOCUMENT:
      return "doc-mode";
    case FLOW_END:
      return "flow-error-end";
    case SCALAR2:
      return "scalar";
    case "---":
      return "doc-start";
    case "...":
      return "doc-end";
    case "":
    case "\n":
    case "\r\n":
      return "newline";
    case "-":
      return "seq-item-ind";
    case "?":
      return "explicit-key-ind";
    case ":":
      return "map-value-ind";
    case "{":
      return "flow-map-start";
    case "}":
      return "flow-map-end";
    case "[":
      return "flow-seq-start";
    case "]":
      return "flow-seq-end";
    case ",":
      return "comma";
  }
  switch (source[0]) {
    case " ":
    case "	":
      return "space";
    case "#":
      return "comment";
    case "%":
      return "directive-line";
    case "*":
      return "alias";
    case "&":
      return "anchor";
    case "!":
      return "tag";
    case "'":
      return "single-quoted-scalar";
    case '"':
      return "double-quoted-scalar";
    case "|":
    case ">":
      return "block-scalar-header";
  }
  return null;
}
var BOM, DOCUMENT, FLOW_END, SCALAR2;
var init_cst = __esm({
  "node_modules/yaml/browser/dist/parse/cst.js"() {
    init_cst_scalar();
    init_cst_stringify();
    init_cst_visit();
    BOM = "\uFEFF";
    DOCUMENT = "";
    FLOW_END = "";
    SCALAR2 = "";
  }
});

// node_modules/yaml/browser/dist/parse/lexer.js
function isEmpty(ch) {
  switch (ch) {
    case void 0:
    case " ":
    case "\n":
    case "\r":
    case "	":
      return true;
    default:
      return false;
  }
}
var hexDigits, tagChars, flowIndicatorChars, invalidAnchorChars, isNotAnchorChar, Lexer;
var init_lexer = __esm({
  "node_modules/yaml/browser/dist/parse/lexer.js"() {
    init_cst();
    hexDigits = new Set("0123456789ABCDEFabcdef");
    tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    flowIndicatorChars = new Set(",[]{}");
    invalidAnchorChars = new Set(" ,[]{}\n\r	");
    isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i2 = this.pos;
        let ch = this.buffer[i2];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i2];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i2 + 1] === "\n";
        return false;
      }
      charAt(n3) {
        return this.buffer[this.pos + n3];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n3) {
        return this.pos + n3 <= this.buffer.length;
      }
      setNext(state2) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state2;
        return null;
      }
      peek(n3) {
        return this.buffer.substr(this.pos, n3);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n3 = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n3);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n3 = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n3;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n3 = yield* this.pushIndicators();
        switch (line[n3]) {
          case "#":
            yield* this.pushCount(line.length - n3);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n3 += yield* this.parseBlockScalarHeader();
            n3 += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n3);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n3 = 0;
        while (line[n3] === ",") {
          n3 += yield* this.pushCount(1);
          n3 += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n3 += yield* this.pushIndicators();
        switch (line[n3]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n3);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote3 = this.charAt(0);
        let end = this.buffer.indexOf(quote3, this.pos + 1);
        if (quote3 === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n3 = 0;
            while (this.buffer[end - 1 - n3] === "\\")
              n3 += 1;
            if (n3 % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i2 = this.pos;
        while (true) {
          const ch = this.buffer[++i2];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i3 = this.pos; ch = this.buffer[i3]; ++i3) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i3;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i3 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i2 = nl + 1;
        ch = this.buffer[i2];
        while (ch === " ")
          ch = this.buffer[++i2];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i2];
          nl = i2 - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i3 = nl - 1;
            let ch2 = this.buffer[i3];
            if (ch2 === "\r")
              ch2 = this.buffer[--i3];
            const lastChar = i3;
            while (ch2 === " ")
              ch2 = this.buffer[--i3];
            if (ch2 === "\n" && i3 >= this.pos && i3 + 1 + indent > lastChar)
              nl = i3;
            else
              break;
          } while (true);
        }
        yield SCALAR2;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i2 = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i2]) {
          if (ch === ":") {
            const next = this.buffer[i2 + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i2;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i2 + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i2 += 1;
                ch = "\n";
                next = this.buffer[i2 + 1];
              } else
                end = i2;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i2 + 1);
              if (cs === -1)
                break;
              i2 = Math.max(i2, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i2;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield SCALAR2;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n3) {
        if (n3 > 0) {
          yield this.buffer.substr(this.pos, n3);
          this.pos += n3;
          return n3;
        }
        return 0;
      }
      *pushToIndex(i2, allowEmpty) {
        const s = this.buffer.slice(this.pos, i2);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n3 = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n3 += yield* this.pushTag();
              n3 += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n3 += yield* this.pushUntil(isNotAnchorChar);
              n3 += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n3 += yield* this.pushCount(1);
                n3 += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n3;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i2 = this.pos + 2;
          let ch = this.buffer[i2];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i2];
          return yield* this.pushToIndex(ch === ">" ? i2 + 1 : i2, false);
        } else {
          let i2 = this.pos + 1;
          let ch = this.buffer[i2];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i2];
            else if (ch === "%" && hexDigits.has(this.buffer[i2 + 1]) && hexDigits.has(this.buffer[i2 + 2])) {
              ch = this.buffer[i2 += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i2, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i2 = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i2];
        } while (ch === " " || allowTabs && ch === "	");
        const n3 = i2 - this.pos;
        if (n3 > 0) {
          yield this.buffer.substr(this.pos, n3);
          this.pos = i2;
        }
        return n3;
      }
      *pushUntil(test) {
        let i2 = this.pos;
        let ch = this.buffer[i2];
        while (!test(ch))
          ch = this.buffer[++i2];
        return yield* this.pushToIndex(i2, false);
      }
    };
  }
});

// node_modules/yaml/browser/dist/parse/line-counter.js
var LineCounter;
var init_line_counter = __esm({
  "node_modules/yaml/browser/dist/parse/line-counter.js"() {
    LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
  }
});

// node_modules/yaml/browser/dist/parse/parser.js
function includesToken(list2, type) {
  for (let i2 = 0; i2 < list2.length; ++i2)
    if (list2[i2].type === type)
      return true;
  return false;
}
function findNonEmptyIndex(list2) {
  for (let i2 = 0; i2 < list2.length; ++i2) {
    switch (list2[i2].type) {
      case "space":
      case "comment":
      case "newline":
        break;
      default:
        return i2;
    }
  }
  return -1;
}
function isFlowToken(token) {
  switch (token?.type) {
    case "alias":
    case "scalar":
    case "single-quoted-scalar":
    case "double-quoted-scalar":
    case "flow-collection":
      return true;
    default:
      return false;
  }
}
function getPrevProps(parent) {
  switch (parent.type) {
    case "document":
      return parent.start;
    case "block-map": {
      const it = parent.items[parent.items.length - 1];
      return it.sep ?? it.start;
    }
    case "block-seq":
      return parent.items[parent.items.length - 1].start;
    /* istanbul ignore next should not happen */
    default:
      return [];
  }
}
function getFirstKeyStartProps(prev) {
  if (prev.length === 0)
    return [];
  let i2 = prev.length;
  loop: while (--i2 >= 0) {
    switch (prev[i2].type) {
      case "doc-start":
      case "explicit-key-ind":
      case "map-value-ind":
      case "seq-item-ind":
      case "newline":
        break loop;
    }
  }
  while (prev[++i2]?.type === "space") {
  }
  return prev.splice(i2, prev.length);
}
function arrayPushArray(target2, source) {
  if (source.length < 1e5)
    Array.prototype.push.apply(target2, source);
  else
    for (let i2 = 0; i2 < source.length; ++i2)
      target2.push(source[i2]);
}
function fixFlowSeqItems(fc) {
  if (fc.start.type === "flow-seq-start") {
    for (const it of fc.items) {
      if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
        if (it.key)
          it.value = it.key;
        delete it.key;
        if (isFlowToken(it.value)) {
          if (it.value.end)
            arrayPushArray(it.value.end, it.sep);
          else
            it.value.end = it.sep;
        } else
          arrayPushArray(it.start, it.sep);
        delete it.sep;
      }
    }
  }
}
var Parser;
var init_parser = __esm({
  "node_modules/yaml/browser/dist/parse/parser.js"() {
    init_cst();
    init_lexer();
    Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n3) {
        return this.stack[this.stack.length - n3];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep9;
          if (scalar.end) {
            sep9 = scalar.end;
            sep9.push(this.sourceToken);
            delete scalar.end;
          } else
            sep9 = [this.sourceToken];
          const map2 = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep: sep9 }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map2;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map2) {
        const it = map2.items[map2.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map2.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map2.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map2.indent)) {
                const prev = map2.items[map2.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map2.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map2.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map2.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i2 = 0; i2 < it.sep.length; ++i2) {
              const st = it.sep[i2];
              switch (st.type) {
                case "newline":
                  nl.push(i2);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map2.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map2.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map2.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map2.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key2 = it.key;
                  const sep9 = it.sep;
                  sep9.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key: key2, sep: sep9 }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map2.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map2.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map2);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map2.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq2) {
        const it = seq2.items[seq2.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq2.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq2.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq2.indent)) {
                const prev = seq2.items[seq2.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq2.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq2.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq2.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq2.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq2.indent) {
          const bv = this.startBlockValue(seq2);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep9 = fc.end.splice(1, fc.end.length);
            sep9.push(this.sourceToken);
            const map2 = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep: sep9 }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map2;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
  }
});

// node_modules/yaml/browser/dist/public-api.js
function parseOptions(options2) {
  const prettyErrors = options2.prettyErrors !== false;
  const lineCounter = options2.lineCounter || prettyErrors && new LineCounter() || null;
  return { lineCounter, prettyErrors };
}
function parseDocument(source, options2 = {}) {
  const { lineCounter, prettyErrors } = parseOptions(options2);
  const parser = new Parser(lineCounter?.addNewLine);
  const composer = new Composer(options2);
  let doc = null;
  for (const _doc of composer.compose(parser.parse(source), true, source.length)) {
    if (!doc)
      doc = _doc;
    else if (doc.options.logLevel !== "silent") {
      doc.errors.push(new YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
      break;
    }
  }
  if (prettyErrors && lineCounter) {
    doc.errors.forEach(prettifyError(source, lineCounter));
    doc.warnings.forEach(prettifyError(source, lineCounter));
  }
  return doc;
}
function parse(src, reviver, options2) {
  let _reviver = void 0;
  if (typeof reviver === "function") {
    _reviver = reviver;
  } else if (options2 === void 0 && reviver && typeof reviver === "object") {
    options2 = reviver;
  }
  const doc = parseDocument(src, options2);
  if (!doc)
    return null;
  doc.warnings.forEach((warning) => warn(doc.options.logLevel, warning));
  if (doc.errors.length > 0) {
    if (doc.options.logLevel !== "silent")
      throw doc.errors[0];
    else
      doc.errors = [];
  }
  return doc.toJS(Object.assign({ reviver: _reviver }, options2));
}
var init_public_api = __esm({
  "node_modules/yaml/browser/dist/public-api.js"() {
    init_composer();
    init_Document();
    init_errors();
    init_log();
    init_identity();
    init_line_counter();
    init_parser();
  }
});

// node_modules/yaml/browser/dist/index.js
var init_dist = __esm({
  "node_modules/yaml/browser/dist/index.js"() {
    init_composer();
    init_Document();
    init_Schema();
    init_errors();
    init_Alias();
    init_identity();
    init_Pair();
    init_Scalar();
    init_YAMLMap();
    init_YAMLSeq();
    init_cst();
    init_lexer();
    init_line_counter();
    init_parser();
    init_public_api();
    init_visit();
  }
});

// node_modules/yaml/browser/index.js
var init_browser = __esm({
  "node_modules/yaml/browser/index.js"() {
    init_dist();
    init_dist();
  }
});

// src/skill-frontmatter.mjs
function contractPointer(content2) {
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content2);
  return header && parse(header[1])?.metadata?.["sk-contract"];
}
var init_skill_frontmatter = __esm({
  "src/skill-frontmatter.mjs"() {
    "use strict";
    init_browser();
  }
});

// src/library.ts
import { existsSync as existsSync3, readdirSync, readFileSync as readFileSync2, realpathSync as realpathSync3, statSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { basename, join as join3 } from "node:path";
function field(file, key2) {
  const text2 = readFileSync2(file, "utf8");
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text2)?.[1] ?? "";
  const lines = fm.split(/\r?\n/);
  const i2 = lines.findIndex((l) => l.startsWith(`${key2}:`));
  if (i2 === -1) return "";
  let value = lines[i2].slice(key2.length + 1).trim();
  const block2 = /^[>|][-+]?$/.test(value);
  if (value === "" || block2) {
    const lines2 = [];
    for (let j2 = i2 + 1; j2 < lines.length && /^(\s+\S|\s*$)/.test(lines[j2]); j2++) {
      lines2.push(lines[j2].trim());
    }
    value = lines2.join(" ");
  }
  return (block2 ? value : unquote(value)).trim();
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
  if (!existsSync3(library2)) return [];
  const found = [];
  const visited = /* @__PURE__ */ new Set();
  const walk = (dir, path, category, bundle) => {
    const real4 = realpathSync3(dir);
    if (visited.has(real4)) return;
    visited.add(real4);
    if (existsSync3(join3(dir, "SKILL.md"))) {
      found.push({ name: basename(dir), category, dir, path, bundle });
      return;
    }
    for (const sub of folders(dir)) walk(join3(dir, sub), `${path}/${sub}`, category, bundle);
  };
  const rootBundle = bundleAt(library2, basename(library2));
  for (const top of folders(library2)) {
    const dir = join3(library2, top);
    if (rootBundle && top === "skills") {
      walk(dir, top, "", rootBundle);
      continue;
    }
    if (existsSync3(join3(dir, "SKILL.md"))) {
      found.push({ name: top, category: "", dir, path: top });
      continue;
    }
    const topBundle = bundleAt(dir, top);
    if (topBundle) {
      walk(dir, top, "", topBundle);
      continue;
    }
    for (const sub of folders(dir)) {
      const inner = join3(dir, sub);
      if (existsSync3(join3(inner, "SKILL.md"))) found.push({ name: sub, category: top, dir: inner, path: `${top}/${sub}` });
      else {
        const bundle = bundleAt(inner, sub);
        if (bundle) walk(inner, `${top}/${sub}`, top, bundle);
      }
    }
  }
  return found.map((s) => {
    const file = join3(s.dir, "SKILL.md");
    const title = field(file, "name");
    return { ...s, name: title.includes(":") ? title : s.name, file, title, description: field(file, "description") };
  });
}
function bundleAt(dir, fallback) {
  for (const marker of [".claude-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"]) {
    const file = join3(dir, marker);
    if (existsSync3(file)) {
      if (marker === "plugin.json" && !existsSync3(join3(dir, "skills"))) continue;
      try {
        const name = JSON.parse(readFileSync2(file, "utf8"))?.name;
        return typeof name === "string" && name ? name : fallback;
      } catch {
        return fallback;
      }
    }
  }
}
function folders(dir) {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && e.name !== "node_modules").filter((e) => e.isDirectory() || e.isSymbolicLink() && isFolder(join3(dir, e.name))).map((e) => e.name).sort();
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
    library = process.env.SKILLS_HOME || join3(homedir2(), ".skills");
    ESCAPES = { 0: "\0", a: "\x07", b: "\b", t: "	", "	": "	", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1B", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\x85", _: "\xA0", L: "\u2028", P: "\u2029" };
  }
});

// src/source.mjs
import { spawnSync } from "node:child_process";
import { existsSync as existsSync4, mkdirSync, mkdtempSync, readdirSync as readdirSync2, rmSync, statSync as statSync2 } from "node:fs";
import { homedir as homedir3, tmpdir } from "node:os";
import { dirname as dirname3, join as join4 } from "node:path";
function requireRepositoryGit() {
  if (!git(void 0, ["--version"], 5e3).ok)
    throw new Refusal("git is required for a repository library");
}
function canonical(repo) {
  return String(repo).trim().replace(/^[^@/\s]+@([^:/]+):/, "https://$1/").replace(/^[a-z+]+:\/\/(?:[^/@\s]+@)?/i, "https://").replace(/\/+$/, "").replace(/\.git$/, "").toLowerCase();
}
function checkoutPath(source) {
  if (source.path) return source.path.replace(/^~(?=$|\/)/, homedir3());
  const slug = canonical(source.repo).split(/[/:]/).filter(Boolean).slice(-2).join("-").replace(/[^a-z0-9._-]/g, "-");
  const before = join4(dataDir(), "checkouts", slug);
  return existsSync4(before) ? before : join4(dataDir(), "sources", slug);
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
  const pick = (at2) => {
    const find = (name) => git(at2, ["rev-parse", "--verify", "--quiet", name]).out;
    if (source.commit) return find(`${source.commit}^{commit}`);
    const tip = find(`refs/remotes/origin/${branch}`);
    const tag = find(`refs/tags/${branch}^{commit}`);
    if (tip && tag) throw new Refusal(`${plain(source.repo)} has both a branch and a tag named ${branch}; pin "commit", or rename one`);
    result.kind = tag ? "tag" : "branch";
    return tip || tag;
  };
  const missing = (at2) => new Refusal(`${plain(source.repo)} has no ${source.commit ? `commit ${source.commit}` : `branch or tag ${branch}`} that ${at2} knows of`);
  if (!existsSync4(join4(dir, ".git"))) {
    if (!managed) throw new Refusal(`${dir} is not a git checkout; clone ${plain(source.repo)} there, or drop "path" to let sync keep its own`);
    if (existsSync4(dir) && readdirSync2(dir).length > 0) throw new Refusal(`${dir} exists and is not a git checkout; move it away`);
    if (unattended) throw new Refusal(`no checkout of ${plain(source.repo)} yet; run sync once by hand`);
    const into = dry ? join4(mkdtempSync(join4(tmpdir(), "sk-preview-")), "clone") : dir;
    mkdirSync(dirname3(into), { recursive: true });
    const clone = git(void 0, ["clone", "--quiet", "--branch", branch, source.repo, into], Math.max(timeout, 3e5));
    if (!clone.ok) throw new Refusal(`could not clone ${plain(source.repo)}: ${clone.why}`);
    if (dry) {
      result.done = () => rmSync(dirname3(into), { recursive: true, force: true });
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
    const old = join4(tmpdir(), name);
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
    fetched = statSync2(join4(dir, ".git", "FETCH_HEAD")).mtimeMs;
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
  const preview = mkdtempSync(join4(tmpdir(), "sk-preview-"));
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
    plain = (text2) => String(text2).replace(/\/\/[^/@\s]+@/g, "//");
  }
});

// src/sources.mjs
import { existsSync as existsSync5, readFileSync as readFileSync3, realpathSync as realpathSync4 } from "node:fs";
import { homedir as homedir4 } from "node:os";
function libraries() {
  let roots = [];
  try {
    roots = manifestSources(JSON.parse(readFileSync3(manifestPath(), "utf8")), library).map((s) => s.dir ? tilde(s.dir) : checkoutPath(s));
  } catch {
  }
  return unique([...roots, library]);
}
function unique(roots) {
  const seen = /* @__PURE__ */ new Set();
  return roots.filter((root) => {
    let key2 = root;
    try {
      key2 = realpathSync4(root);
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
        opened.push({ name: source.name, root: dir, home: dir, notes: existsSync5(dir) ? [] : [`${dir} does not exist`], done: () => {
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

// src/portable-skill.ts
var portable_skill_exports = {};
__export(portable_skill_exports, {
  exportTask: () => exportTask,
  inside: () => inside,
  libraryTask: () => libraryTask
});
import { copyFileSync, existsSync as existsSync6, mkdirSync as mkdirSync2, readFileSync as readFileSync4, realpathSync as realpathSync5, rmSync as rmSync2, statSync as statSync3, writeFileSync } from "node:fs";
import { basename as basename2, dirname as dirname4, isAbsolute as isAbsolute2, join as join5, relative as relative2, resolve as resolve3, sep } from "node:path";
function inside(root, file) {
  const path = relative2(realpathSync5(root), realpathSync5(file));
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute2(path);
}
function libraryTask(name, hasTask) {
  const matches = catalog(void 0, { includeSelf: true }).filter((s) => s.id === name);
  if (!matches.length) return;
  if (hasTask || matches.length > 1) throw Error(`ambiguous task or skill: ${name}`);
  const skill2 = matches[0];
  const content2 = readFileSync4(skill2.file, "utf8");
  const entry4 = contractPointer(content2);
  if (entry4 == null) throw Error(`${name} has no executable entrypoint`);
  if (entry4 !== pointer) throw Error(`invalid contract pointer in ${skill2.file}`);
  try {
    const file = join5(skill2.dir, pointer);
    if (!inside(skill2.dir, file)) throw Error("contract escapes skill folder");
    const { schemaVersion, timeoutMs, task } = JSON.parse(readFileSync4(file, "utf8"));
    if (schemaVersion !== 1) throw Error("unsupported schemaVersion");
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw Error("invalid timeoutMs");
    const flow = compositions([{ file, name: "directory", value: { workflows: { [name]: task } } }]).get(name);
    for (const step2 of flow.steps) {
      if (!("script" in step2)) continue;
      const module = step2.script.split("#")[0];
      const path = resolve3(skill2.dir, module);
      if (isAbsolute2(module) || !inside(skill2.dir, path) || !statSync3(path).isFile())
        throw Error(`invalid skill script: ${module}`);
    }
    flow.skillRoot = skill2.dir;
    return { flow, timeoutMs };
  } catch (error) {
    throw Error(`invalid contract for ${name}: ${error instanceof Error ? error.message : error}`);
  }
}
async function exportTask(name, dest, flow) {
  const task = JSON.parse(readFileSync4(flow.file, "utf8")).workflows[name];
  const root = resolve3(dest, name);
  mkdirSync2(resolve3(dest), { recursive: true });
  mkdirSync2(root);
  try {
    mkdirSync2(join5(root, "references"));
    const copies = /* @__PURE__ */ new Map();
    for (const step2 of task.steps) {
      if (!("script" in step2)) continue;
      const [module, member] = step2.script.split("#");
      const source = realpathSync5(resolve3(dirname4(flow.file), module));
      let target2 = copies.get(source);
      if (!target2) {
        const members = /* @__PURE__ */ new Set();
        for (const other of flow.steps) {
          if (!("script" in other)) continue;
          const [path, name2 = "default"] = other.script.split("#");
          if (realpathSync5(resolve3(dirname4(flow.file), path)) === source) members.add(name2);
        }
        const { build: build2 } = await import("esbuild");
        const bundle = await build2({
          stdin: { contents: `export { ${[...members].join(", ")} } from ${JSON.stringify(source)};`, resolveDir: dirname4(source) },
          bundle: true,
          write: false,
          metafile: true,
          format: "esm",
          platform: "browser",
          target: "es2022",
          logLevel: "silent"
        });
        const standalone = Object.keys(bundle.metafile.inputs).length === 2;
        const filename = standalone ? basename2(source) : basename2(source) + ".mjs";
        target2 = join5("scripts", filename);
        let n3 = 1;
        while (existsSync6(join5(root, target2))) target2 = join5("scripts", String(++n3), filename);
        mkdirSync2(dirname4(join5(root, target2)), { recursive: true });
        if (standalone) copyFileSync(source, join5(root, target2));
        else writeFileSync(join5(root, target2), bundle.outputFiles[0].contents);
        copies.set(source, target2);
      }
      step2.script = target2.split(sep).join("/") + (member ? "#" + member : "");
    }
    writeFileSync(join5(root, pointer), JSON.stringify({ schemaVersion: 1, timeoutMs: 3e4, task }, null, 2) + "\n");
    const description = JSON.stringify(flow.description ?? `Run the ${name} task.`);
    writeFileSync(join5(root, "SKILL.md"), `---
name: ${name}
description: ${description}
metadata:
  sk-contract: "${pointer}"
---

Run \`sk run ${name}\` with the user's arguments.
`);
    return root;
  } catch (error) {
    rmSync2(root, { recursive: true, force: true });
    throw error;
  }
}
var pointer;
var init_portable_skill = __esm({
  "src/portable-skill.ts"() {
    "use strict";
    init_skill_frontmatter();
    init_composition();
    init_sources();
    pointer = "references/sk.json";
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
      GATEWAY: async (request2) => {
        try {
          const { server, tool, args: args2 } = await request2.json();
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
import { execFile } from "node:child_process";
import { statSync as statSync4 } from "node:fs";
import { dirname as dirname5, relative as relative3, resolve as resolve4 } from "node:path";
function workflowMetadata(spec) {
  const metadata = { ...spec };
  delete metadata.steps;
  for (const key2 of legacySettings) delete metadata[key2];
  return metadata;
}
function toolReference(ref) {
  const match = /^(?:(mcporter|(?:claude|codex|cursor|opencode)(?:@[a-zA-Z0-9_-]+)?):)?([\w-]+)\.([\w-]+)$/.exec(ref);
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
      const named3 = spec.steps.some((s) => isObject(s) && Object.hasOwn(s, "as"));
      const calls = named3 ? readCalls(spec.steps) : void 0;
      if (calls && legacySettings.some((key2) => spec[key2] !== void 0))
        throw Error("named calls specify their arguments beside each call");
      const steps = calls ? calls.map((call) => step("tool" in call ? { tool: call.tool } : { cli: call.cli })) : spec.steps.map(step);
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
        ...calls && { calls },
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
  for (let i2 = 0; i2 < args2.length; ) {
    const flag = args2[i2++];
    if (!flags2.includes(flag)) throw Error(`unexpected step ${flag}; use --tool, --script or --cli`);
    let end = i2;
    while (end < args2.length && !flags2.includes(args2[end])) end++;
    const values = args2.slice(i2, end);
    if (flag !== "--cli" && values.length !== 1) throw Error(`${flag} needs one argument`);
    if (flag === "--script") {
      const [part, member, extra] = values[0].split("#");
      if (extra !== void 0 || member === "") throw Error("use path.ts#exportName");
      const path = resolve4(part);
      if (!statSync4(path, { throwIfNoEntry: false })?.isFile()) throw Error(`script not found: ${path}`);
      steps.push(step({ script: relative3(dirname5(file), path) + (member ? "#" + member : "") }));
    } else steps.push(step(flag === "--cli" ? { cli: values } : { tool: values[0] }));
    i2 = end;
  }
  if (!steps.length) throw Error("a workflow needs at least one step");
  return steps;
}
function validateBindings(value, count3) {
  if (!isObject(value)) throw Error("bindings must map step numbers to input paths");
  for (const [index2, binding] of Object.entries(value)) {
    const n3 = Number(index2);
    if (!Number.isInteger(n3) || n3 < 1 || n3 > count3) throw Error(`unknown step ${index2}`);
    const refs = typeof binding === "string" ? [binding] : Array.isArray(binding) ? binding : isObject(binding) ? Object.values(binding) : [null];
    for (const path of refs) {
      if (isObject(path) && Object.keys(path).length === 1 && Object.hasOwn(path, "literal")) continue;
      if (typeof path !== "string" || !/^(input|step[1-9]\d*)(?:\.[A-Za-z0-9_-]+)*$/.test(path))
        throw Error(`invalid binding ${path}`);
      const src = path.split(".")[0];
      if (src !== "input" && Number(src.slice(4)) >= n3) throw Error(`step ${n3} can only bind earlier results`);
    }
  }
  return value;
}
function bindingCode(path) {
  if (typeof path !== "string") return `JSON.parse(${JSON.stringify(JSON.stringify(path.literal))})`;
  const [root, ...keys] = path.split(".");
  return (root === "input" ? "input" : "results[" + (Number(root.slice(4)) - 1) + "]") + keys.map((k) => "[" + JSON.stringify(k) + "]").join("");
}
function positional(value, key2, kind) {
  if (kind === "number" || kind === "integer") {
    const n3 = Number(value);
    if (!Number.isFinite(n3) || kind === "integer" && !Number.isInteger(n3)) throw Error("expected a numeric argument");
    return key2 ? { [key2]: n3 } : n3;
  }
  if (kind === "boolean") {
    if (!["true", "false"].includes(value)) throw Error("expected true or false");
    return key2 ? { [key2]: value === "true" } : value === "true";
  }
  if (kind === "array" || kind === "object" || kind === "null") {
    const parsed = JSON.parse(value);
    if (kind === "array" ? !Array.isArray(parsed) : kind === "object" ? !isObject(parsed) : parsed !== null)
      throw Error("expected a JSON " + kind);
    return key2 ? { [key2]: parsed } : parsed;
  }
  return key2 ? { [key2]: value } : value;
}
function referencedTools(flow) {
  return flow.steps.flatMap((s) => "tool" in s ? [s.tool] : []);
}
function command(argv3, cwd, input, budget) {
  return new Promise((done, reject) => {
    budget?.remaining();
    const child = execFile(
      argv3[0],
      argv3.slice(1),
      { cwd, signal: budget?.signal, timeout: budget ? 0 : 25e3, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout2, stderr) => {
        if (error) return reject(Error(argv3[0] + " failed: " + (stderr.trim().slice(0, 500) || error.message)));
        try {
          done(JSON.parse(stdout2));
        } catch {
          done(stdout2);
        }
      }
    );
    child.stdin?.on("error", (error) => {
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin?.end(input === void 0 || typeof input === "string" ? input : JSON.stringify(input) + "\n");
  });
}
async function executeComposition(name, flow, input, confirmed, call, words, trace, approveHost, budget) {
  const scriptRoot = flow.skillRoot ?? dirname5(flow.file);
  const cwd = flow.skillRoot ? process.cwd() : scriptRoot;
  if (flow.calls) {
    for (const [i2, step2] of flow.calls.entries()) {
      const token = name + ".step" + (i2 + 1);
      if ("cli" in step2 && !confirmed.has(token)) {
        const argv3 = cliArgv(flow.calls, input, words)(step2);
        if (!approveHost) throw Error(`confirm host command ${JSON.stringify(argv3)} in ${name}, then pass --confirm ${token}`);
        if (!await approveHost(argv3)) throw Error("Run cancelled");
      }
    }
    return runCalls(flow.calls, input, call, (argv3, stdin2) => command(argv3, cwd, stdin2, budget), words, trace);
  }
  const methods = [];
  const lines = ["async (input) => { let value = input; const results = [];"];
  const handlers = /* @__PURE__ */ new Map();
  for (const [i2, s] of flow.steps.entries()) {
    const key2 = "step" + (i2 + 1);
    const binding = flow.bindings?.[String(i2 + 1)];
    let values = "value, input, results";
    if (Array.isArray(binding)) {
      if ("script" in s) values = binding.map(bindingCode).join(",");
      else if ("cli" in s && binding.length === 1) lines.push("value = " + bindingCode(binding[0]) + ";");
      else throw Error("use positional bindings for script arguments or a single CLI stdin value");
    } else if (typeof binding === "string") lines.push("value = " + bindingCode(binding) + ";");
    else if (binding)
      lines.push(
        "value = {" + Object.entries(binding).map(([k, v]) => "[" + JSON.stringify(k) + "]:" + bindingCode(v)).join(",") + "};"
      );
    if ("script" in s) {
      const [module, member = "default"] = s.script.split("#");
      const path = resolve4(scriptRoot, module);
      const { build: build2 } = await import("esbuild");
      const result2 = await build2({
        stdin: {
          contents: `import { ${member} as fn } from ${JSON.stringify(path)}; export default fn;`,
          resolveDir: scriptRoot
        },
        metafile: !!flow.skillRoot,
        bundle: true,
        write: false,
        format: "iife",
        globalName: "transformStep",
        platform: "browser",
        target: "es2022",
        logLevel: "silent",
        legalComments: "none"
      });
      if (flow.skillRoot) {
        const { inside: inside3 } = await Promise.resolve().then(() => (init_portable_skill(), portable_skill_exports));
        for (const file of Object.keys(result2.metafile.inputs)) {
          if (file !== "<stdin>" && !inside3(flow.skillRoot, resolve4(file))) throw Error(`script import escapes skill: ${file}`);
        }
      }
      lines.push(`{ ${result2.outputFiles[0].text}
value = await transformStep.default(${values}); }`);
    } else {
      if ("cli" in s && !confirmed.has(name + "." + key2))
        throw Error(`confirm host command ${JSON.stringify(s.cli)} in ${name}, then pass --confirm ${name}.${key2}`);
      handlers.set(key2, "tool" in s ? (value) => call(s.tool, value) : (value) => command(s.cli, cwd, value, budget));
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
      budget?.remaining();
      const handler = handlers.get(method);
      if (!handler || !isObject(args2)) throw Error(`unknown step in ${name}`);
      return handler(args2.value);
    },
    input
  );
  return result;
}
var legacySettings;
var init_composition = __esm({
  "src/composition.ts"() {
    "use strict";
    init_context7_task();
    init_composed_calls();
    init_manifest_data();
    init_manifest_layers();
    legacySettings = ["mode", "bindings", "defaults", "route", "libraries", "inputKey", "inputType"];
  }
});

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
function createScanner(text2, ignoreTrivia = false) {
  const len = text2.length;
  let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
  function scanHexDigits(count3, exact) {
    let digits = 0;
    let value2 = 0;
    while (digits < count3 || !exact) {
      let ch = text2.charCodeAt(pos);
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
    if (text2.charCodeAt(pos) === 48) {
      pos++;
    } else {
      pos++;
      while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
      }
    }
    if (pos < text2.length && text2.charCodeAt(pos) === 46) {
      pos++;
      if (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
        while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
          pos++;
        }
      } else {
        scanError = 3;
        return text2.substring(start, pos);
      }
    }
    let end = pos;
    if (pos < text2.length && (text2.charCodeAt(pos) === 69 || text2.charCodeAt(pos) === 101)) {
      pos++;
      if (pos < text2.length && text2.charCodeAt(pos) === 43 || text2.charCodeAt(pos) === 45) {
        pos++;
      }
      if (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
        while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
          pos++;
        }
        end = pos;
      } else {
        scanError = 3;
      }
    }
    return text2.substring(start, end);
  }
  function scanString() {
    let result = "", start = pos;
    while (true) {
      if (pos >= len) {
        result += text2.substring(start, pos);
        scanError = 2;
        break;
      }
      const ch = text2.charCodeAt(pos);
      if (ch === 34) {
        result += text2.substring(start, pos);
        pos++;
        break;
      }
      if (ch === 92) {
        result += text2.substring(start, pos);
        pos++;
        if (pos >= len) {
          scanError = 2;
          break;
        }
        const ch2 = text2.charCodeAt(pos++);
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
          result += text2.substring(start, pos);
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
    let code = text2.charCodeAt(pos);
    if (isWhiteSpace(code)) {
      do {
        pos++;
        value += String.fromCharCode(code);
        code = text2.charCodeAt(pos);
      } while (isWhiteSpace(code));
      return token = 15;
    }
    if (isLineBreak(code)) {
      pos++;
      value += String.fromCharCode(code);
      if (code === 13 && text2.charCodeAt(pos) === 10) {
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
        if (text2.charCodeAt(pos + 1) === 47) {
          pos += 2;
          while (pos < len) {
            if (isLineBreak(text2.charCodeAt(pos))) {
              break;
            }
            pos++;
          }
          value = text2.substring(start, pos);
          return token = 12;
        }
        if (text2.charCodeAt(pos + 1) === 42) {
          pos += 2;
          const safeLength = len - 1;
          let commentClosed = false;
          while (pos < safeLength) {
            const ch = text2.charCodeAt(pos);
            if (ch === 42 && text2.charCodeAt(pos + 1) === 47) {
              pos += 2;
              commentClosed = true;
              break;
            }
            pos++;
            if (isLineBreak(ch)) {
              if (ch === 13 && text2.charCodeAt(pos) === 10) {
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
          value = text2.substring(start, pos);
          return token = 13;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
      // numbers
      case 45:
        value += String.fromCharCode(code);
        pos++;
        if (pos === len || !isDigit(text2.charCodeAt(pos))) {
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
          code = text2.charCodeAt(pos);
        }
        if (tokenOffset !== pos) {
          value = text2.substring(tokenOffset, pos);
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
  function addEdit(text2, startOffset, endOffset) {
    if (!hasError && (!range || startOffset < rangeEnd && endOffset > rangeStart) && documentText.substring(startOffset, endOffset) !== text2) {
      editOperations.push({ offset: startOffset, length: endOffset - startOffset, content: text2 });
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
  for (let i2 = 0; i2 < count3; i2++) {
    result += s;
  }
  return result;
}
function computeIndentLevel(content2, options2) {
  let i2 = 0;
  let nChars = 0;
  const tabSize = options2.tabSize || 4;
  while (i2 < content2.length) {
    let ch = content2.charAt(i2);
    if (ch === cachedSpaces[1]) {
      nChars++;
    } else if (ch === "	") {
      nChars += tabSize;
    } else {
      break;
    }
    i2++;
  }
  return Math.floor(nChars / tabSize);
}
function getEOL(options2, text2) {
  for (let i2 = 0; i2 < text2.length; i2++) {
    const ch = text2.charAt(i2);
    if (ch === "\r") {
      if (i2 + 1 < text2.length && text2.charAt(i2 + 1) === "\n") {
        return "\r\n";
      }
      return "\r";
    } else if (ch === "\n") {
      return "\n";
    }
  }
  return options2 && options2.eol || "\n";
}
function isEOL(text2, offset) {
  return "\r\n".indexOf(text2.charAt(offset)) !== -1;
}
var init_format = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/format.js"() {
    "use strict";
    init_scanner();
    init_string_intern();
  }
});

// node_modules/jsonc-parser/lib/esm/impl/parser.js
function parse2(text2, errors = [], options2 = ParseOptions.DEFAULT) {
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
      const object4 = {};
      onValue(object4);
      previousParents.push(currentParent);
      currentParent = object4;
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
  visit3(text2, visitor, options2);
  return currentParent[0];
}
function parseTree(text2, errors = [], options2 = ParseOptions.DEFAULT) {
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
    onSeparator: (sep9, offset, length) => {
      if (currentParent.type === "property") {
        if (sep9 === ":") {
          currentParent.colonOffset = offset;
        } else if (sep9 === ",") {
          ensurePropertyComplete(offset);
        }
      }
    },
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit3(text2, visitor, options2);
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
function visit3(text2, visitor, options2 = ParseOptions.DEFAULT) {
  const _scanner = createScanner(text2, false);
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
var init_parser2 = __esm({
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
function setProperty(text2, originalPath, value, options2) {
  const path = originalPath.slice();
  const errors = [];
  const root = parseTree(text2, errors);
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
    return withFormatting(text2, { offset: root ? root.offset : 0, length: root ? root.length : 0, content: JSON.stringify(value) }, options2);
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
        return withFormatting(text2, { offset: removeBegin, length: removeEnd - removeBegin, content: "" }, options2);
      } else {
        return withFormatting(text2, { offset: existing.offset, length: existing.length, content: JSON.stringify(value) }, options2);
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
      return withFormatting(text2, edit3, options2);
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
      return withFormatting(text2, edit3, options2);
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
      return withFormatting(text2, edit3, options2);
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
      return withFormatting(text2, edit3, options2);
    } else {
      throw new Error(`Can not ${value === void 0 ? "remove" : options2.isArrayInsertion ? "insert" : "modify"} Array index ${insertIndex} as length is not sufficient`);
    }
  } else {
    throw new Error(`Can not add ${typeof lastSegment !== "number" ? "index" : "property"} to parent of type ${parent.type}`);
  }
}
function withFormatting(text2, edit3, options2) {
  if (!options2.formattingOptions) {
    return [edit3];
  }
  let newText = applyEdit(text2, edit3);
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
  for (let i2 = edits.length - 1; i2 >= 0; i2--) {
    const edit4 = edits[i2];
    newText = applyEdit(newText, edit4);
    begin = Math.min(begin, edit4.offset);
    end = Math.max(end, edit4.offset + edit4.length);
    end += edit4.content.length - edit4.length;
  }
  const editLength = text2.length - (newText.length - end) - begin;
  return [{ offset: begin, length: editLength, content: newText.substring(begin, end) }];
}
function applyEdit(text2, edit3) {
  return text2.substring(0, edit3.offset) + edit3.content + text2.substring(edit3.offset + edit3.length);
}
var init_edit = __esm({
  "node_modules/jsonc-parser/lib/esm/impl/edit.js"() {
    "use strict";
    init_format();
    init_parser2();
  }
});

// node_modules/jsonc-parser/lib/esm/main.js
function modify(text2, path, value, options2) {
  return setProperty(text2, path, value, options2);
}
function applyEdits(text2, edits) {
  let sortedEdits = edits.slice(0).sort((a2, b) => {
    const diff = a2.offset - b.offset;
    if (diff === 0) {
      return a2.length - b.length;
    }
    return diff;
  });
  let lastModifiedOffset = text2.length;
  for (let i2 = sortedEdits.length - 1; i2 >= 0; i2--) {
    let e = sortedEdits[i2];
    if (e.offset + e.length <= lastModifiedOffset) {
      text2 = applyEdit(text2, e);
    } else {
      throw new Error("Overlapping edit");
    }
    lastModifiedOffset = e.offset;
  }
  return text2;
}
var ScanError, SyntaxKind, parse3, ParseErrorCode;
var init_main = __esm({
  "node_modules/jsonc-parser/lib/esm/main.js"() {
    "use strict";
    init_format();
    init_edit();
    init_scanner();
    init_parser2();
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
    parse3 = parse2;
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
function getLineColFromPtr(string2, ptr) {
  let lines = string2.slice(0, ptr).split(/\r?\n/);
  return [lines.length, lines.pop().length + 1];
}
function makeCodeBlock(string2, line, column) {
  let lines = string2.split(/\r?\n/);
  let codeblock = "";
  let numberLen = (Math.log10(line + 1) | 0) + 1;
  for (let i2 = line - 1; i2 <= line + 1; i2++) {
    let l = lines[i2 - 1];
    if (!l)
      continue;
    codeblock += i2.toString().padEnd(numberLen, " ");
    codeblock += ":  ";
    codeblock += l;
    codeblock += "\n";
    if (i2 === line) {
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
  let c3 = ctx.s.charCodeAt(ctx.p++);
  let first = c3;
  let isLiteral = c3 === 39;
  let isMultiline = c3 === ctx.s.charCodeAt(ctx.p) && c3 === ctx.s.charCodeAt(ctx.p + 1);
  if (isMultiline) {
    if ((c3 = ctx.s.charCodeAt(ctx.p += 2)) === 10)
      ctx.p++;
    else if (c3 === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)
      ctx.p += 2;
  }
  let parsed = "";
  let sliceStart = ctx.p;
  let state2 = 0;
  for (; ctx.p < ctx.s.length; ctx.p++) {
    c3 = ctx.s.charCodeAt(ctx.p);
    if (isMultiline && (c3 === 10 || c3 === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)) {
      state2 = state2 && 3;
    } else if (c3 < 32 && c3 !== 9 || c3 === 127) {
      TomlError.x("control characters are not allowed in strings", ctx);
    } else if ((!state2 || state2 === 3) && c3 === first && (!isMultiline || ctx.s.charCodeAt(ctx.p + 1) === first && ctx.s.charCodeAt(ctx.p + 2) === first)) {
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
      if (!isLiteral && c3 === 92) {
        parsed += ctx.s.slice(sliceStart, sliceStart = ctx.p);
        state2 = 1;
      }
    } else if (state2 === 1) {
      if (c3 === 120 || c3 === 117 || c3 === 85) {
        let errPtr = ctx.p++ - 1;
        let value = 0;
        let len = c3 === 120 ? 2 : c3 === 117 ? 4 : 8;
        for (let j2 = 0; j2 < len; j2++, ctx.p++) {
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
      } else if (isMultiline && (c3 === 32 || c3 === 9)) {
        state2 = 2;
      } else {
        if (c3 === 98)
          parsed += "\b";
        else if (c3 === 116)
          parsed += "	";
        else if (c3 === 110)
          parsed += "\n";
        else if (c3 === 102)
          parsed += "\f";
        else if (c3 === 114)
          parsed += "\r";
        else if (c3 === 101)
          parsed += "\x1B";
        else if (c3 === 34)
          parsed += '"';
        else if (c3 === 92)
          parsed += "\\";
        else
          TomlError.x("unrecognised escape sequence", ctx);
        sliceStart = ctx.p + 1;
        state2 = 0;
      }
    } else if (c3 !== 32 && c3 !== 9) {
      if (state2 === 2)
        TomlError.x("invalid escape: only line-ending whitespace may be escaped", ctx, sliceStart);
      state2 = !isLiteral && c3 === 92 ? 1 : 0;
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
        let c3;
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
                } else if ((c3 = date.charCodeAt(date.length - 1)) !== 90 && c3 !== 122) {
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
  let c3 = ctx.s.charCodeAt(ctx.p);
  if (c3 === 91 || c3 === 123) {
    ctx.d-- || TomlError.x("document contains excessively nested structures. aborting.", ctx);
    let value = c3 === 91 ? parseArray(ctx) : parseInlineTable(ctx);
    ctx.d++;
    return value;
  }
  if (c3 === 34 || c3 === 39) {
    return parseString(ctx);
  }
  if (c3 === 116) {
    if (ctx.s.charCodeAt(++ctx.p) !== 114 || ctx.s.charCodeAt(++ctx.p) !== 117 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, true;
  }
  if (c3 === 102) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 108 || ctx.s.charCodeAt(++ctx.p) !== 115 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, false;
  }
  if (c3 === 43 || c3 === 45) {
    return parseNumber(ctx, ctx.p, ctx.s.charCodeAt(++ctx.p), 44 - c3, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 4) === 45 && ctx.s.charCodeAt(ctx.p + 7) === 45) {
    return parseDate(ctx, c3, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 2) === 58) {
    return parseTime(ctx, c3, end);
  }
  return parseNumber(ctx, ctx.p, c3, 0, end);
}
function parseNumber(ctx, startPtr, startChr, sign, endChr) {
  let c3 = startChr;
  let state2 = 0;
  let hasUnderscores = false;
  if (c3 === 105) {
    if (ctx.s.charCodeAt(++ctx.p) !== 110 || ctx.s.charCodeAt(++ctx.p) !== 102)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, (sign || 1) / 0;
  }
  if (c3 === 110) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 110)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, NaN;
  }
  if (c3 === 48) {
    if (++ctx.p >= ctx.s.length || isEndOfValue(c3 = ctx.s.charCodeAt(ctx.p), endChr))
      return ctx.bi === true ? 0n : 0;
    if (!sign) {
      if (c3 === 120)
        return parseIntegerBaseN(ctx, startPtr, 16, endChr);
      else if (c3 === 98)
        return parseIntegerBaseN(ctx, startPtr, 2, endChr);
      else if (c3 === 111)
        return parseIntegerBaseN(ctx, startPtr, 8, endChr);
    }
    if (c3 === 46)
      state2 = 2;
    else if (c3 === 101 || c3 === 69)
      state2 = 4;
    else
      TomlError.x("illegal leading zero", ctx, startPtr);
  } else if (!isDigit2(c3))
    TomlError.x("invalid value", ctx, startPtr);
  while (++ctx.p < ctx.s.length && (c3 = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c3, endChr))) {
    if (!state2)
      state2 = 1;
    if (c3 === 95) {
      if (!(state2 & 1))
        TomlError.x("illegal underscore", ctx);
      state2 += 11;
      hasUnderscores = true;
    } else if (state2 === 1 && c3 === 46)
      state2 = 2;
    else if ((state2 === 1 || state2 === 3) && (c3 === 101 || c3 === 69))
      state2 = 4;
    else if (state2 === 4 && (c3 === 43 || c3 === 45)) {
      state2 = 6;
    } else if (!isDigit2(c3))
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
  let c3, underscore = 1;
  while (++ctx.p < ctx.s.length && (c3 = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c3, endChr))) {
    if (c3 === 95) {
      if (underscore & 1)
        TomlError.x("illegal underscore", ctx);
      underscore = 3;
    } else if (!isDigit2(c3, base2))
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
function parseDate(ctx, c3, endChr) {
  let startPtr = ctx.p++, unsafeSeparator;
  if (!isDigit2(c3) || !isDigit2(ctx.s.charCodeAt(ctx.p++)) || !isDigit2(ctx.s.charCodeAt(ctx.p++)) || !isDigit2(ctx.s.charCodeAt(ctx.p++))) {
    return parseNumber(ctx, ctx.p = startPtr, c3, 0, endChr);
  }
  ctx.p += 5;
  if (!isDigit2(ctx.s.charCodeAt(ctx.p++)))
    TomlError.x("invalid date-time: date part is malformed", ctx, startPtr);
  if (ctx.p >= ctx.s.length || ((c3 = ctx.s.charCodeAt(ctx.p)) !== 32 || (unsafeSeparator = true, !isDigit2(ctx.s.charCodeAt(ctx.p + 1)))) && c3 !== 84 && c3 !== 116) {
    let t3 = ctx.s.slice(startPtr, ctx.p);
    return readDate(ctx, t3, 3, false, startPtr);
  }
  if (ctx.s.charCodeAt(ctx.p += 3) !== 58)
    TomlError.x("invalid date-time: time part is malformed", ctx, startPtr);
  if (ctx.s.charCodeAt(ctx.p += 3) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit2(ctx.s.charCodeAt(++ctx.p)))
      ;
  if (c3 = ctx.s.charCodeAt(ctx.p)) {
    if (c3 === 90 || c3 === 122) {
      let t3 = ctx.s.slice(startPtr, ++ctx.p);
      return readDate(ctx, t3, 1, unsafeSeparator, startPtr, "[+00:00]");
    }
    if (c3 === 43 || c3 === 45) {
      let t3 = ctx.s.slice(startPtr, ctx.p += 6);
      return readDate(ctx, t3, 1, unsafeSeparator, startPtr, !ctx.ld && "[" + ctx.s.slice(ctx.p - 6, ctx.p) + "]");
    }
  }
  let t2 = ctx.s.slice(startPtr, ctx.p);
  return readDate(ctx, t2, 2, unsafeSeparator, startPtr);
}
function parseTime(ctx, c3, endChr) {
  let start = ctx.p;
  if (!isDigit2(c3) || !isDigit2(ctx.s.charCodeAt(++ctx.p))) {
    return parseNumber(ctx, --ctx.p, c3, 0, endChr);
  }
  if (ctx.s.charCodeAt(ctx.p += 4) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit2(ctx.s.charCodeAt(++ctx.p)))
      ;
  let t2 = ctx.s.slice(start, ctx.p);
  return readDate(ctx, t2, 4, false, start);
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
    let c3 = ctx.s.charCodeAt(ctx.p);
    if (c3 === 10)
      break;
    if (c3 === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10) {
      ctx.p++;
      break;
    }
    if (c3 < 32 && c3 !== 9 || c3 === 127) {
      TomlError.x("control characters are not allowed in comments", ctx);
    }
  }
}
function skipVoid(ctx, banNewLines, banComments) {
  let c3;
  while (ctx.p < ctx.s.length) {
    while (ctx.p < ctx.s.length && ((c3 = ctx.s.charCodeAt(ctx.p)) === 32 || c3 === 9 || !banNewLines && (c3 === 10 || c3 === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)))
      ctx.p++;
    if (banComments || c3 !== 35)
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
  let c3 = ctx.s.charCodeAt(startPtr = ctx.p);
  do {
    if (c3 === end) {
      if (!state2)
        TomlError.x("unexpected end of key", ctx);
      if (state2 === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      return ctx.p++, parsed;
    } else if (c3 === 46) {
      if (!state2)
        TomlError.x("illegal empty bare key", ctx);
      if (state2 === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      state2 = 0;
    } else if (!state2 && (c3 === 34 || c3 === 39)) {
      if (c3 === ctx.s.charCodeAt(ctx.p + 1) && c3 === ctx.s.charCodeAt(ctx.p + 2))
        TomlError.x("illegal quoted key: multiline strings are not allowed", ctx);
      parsed.push(parseString(ctx));
      state2 = 2;
      ctx.p--;
    } else if (c3 === 32 || c3 === 9) {
      if (state2 === 1) {
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
        state2 = 2;
      }
    } else if (state2 === 2 || c3 < 48 && c3 !== 45 || c3 > 57 && c3 < 65 || c3 > 90 && c3 < 97 && c3 !== 95 || c3 > 122) {
      TomlError.x("illegal character in key", ctx);
    } else if (!state2) {
      state2 = 1;
      sliceStart = ctx.p;
    }
  } while (c3 = ctx.s.charCodeAt(++ctx.p));
  TomlError.x("incomplete key-value: cannot find end of key", ctx, startPtr);
}
function parseInlineTable(ctx) {
  let startPtr = ctx.p++;
  let res = /* @__PURE__ */ Object.create(null);
  let seen = /* @__PURE__ */ new Set();
  let c3;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c3 = ctx.s.charCodeAt(ctx.p)) === 125) {
      ctx.p++;
      return res;
    }
    let k;
    let t2 = res;
    let hasOwn = false;
    let errPtr = ctx.p;
    let key2 = parseKey(ctx);
    for (let i2 = 0; i2 < key2.length; i2++) {
      if (i2)
        t2 = hasOwn ? t2[k] : t2[k] = /* @__PURE__ */ Object.create(null);
      k = key2[i2];
      if ((hasOwn = Object.hasOwn(t2, k)) && (typeof t2[k] !== "object" || seen.has(t2[k]))) {
        TomlError.x("trying to redefine an already defined value", ctx, errPtr);
      }
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor")) {
        t2 = ctx.uk !== 1 && TomlError.x("document contains an unsafe property", ctx, errPtr);
        break;
      }
      if (!hasOwn && unsafe) {
        Object.defineProperty(t2, k, { enumerable: true, configurable: true, writable: true });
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
    if (t2 && typeof (t2[k] = value) === "object")
      seen.add(value);
    skipVoid(ctx);
    if ((c3 = ctx.s.charCodeAt(ctx.p++)) === 125) {
      return res;
    }
    if (c3 !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished table", ctx, startPtr);
}
function parseArray(ctx) {
  let startPtr = ctx.p++;
  let res = [];
  let c3;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c3 = ctx.s.charCodeAt(ctx.p)) === 93) {
      ctx.p++;
      return res;
    }
    res.push(extractValue(
      ctx,
      93
      /* ] */
    ));
    skipVoid(ctx);
    if ((c3 = ctx.s.charCodeAt(ctx.p++)) === 93) {
      return res;
    }
    if (c3 !== 44)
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
  let t2 = table;
  let m2 = meta;
  let k;
  let hasOwn = false;
  let state2;
  for (let i2 = 0; i2 < key2.length; i2++) {
    if (i2) {
      t2 = hasOwn ? t2[k] : t2[k] = /* @__PURE__ */ Object.create(null);
      m2 = (state2 = m2[k]).c;
      if (type === 0 && (state2.t === 1 || state2.t === 2)) {
        return null;
      }
      if (state2.t === 2) {
        let l = t2.length - 1;
        t2 = t2[l];
        m2 = m2[l].c;
      }
    }
    k = key2[i2];
    if ((hasOwn = Object.hasOwn(t2, k)) && m2[k]?.t === 0 && m2[k]?.d) {
      return null;
    }
    if (!hasOwn) {
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor"))
        return false;
      if (unsafe) {
        Object.defineProperty(t2, k, { enumerable: true, configurable: true, writable: true });
        Object.defineProperty(m2, k, { enumerable: true, configurable: true, writable: true });
      }
      m2[k] = {
        t: i2 < key2.length - 1 && type === 2 ? 3 : type,
        d: false,
        i: 0,
        c: /* @__PURE__ */ Object.create(null)
      };
    }
  }
  state2 = m2[k];
  if (state2.t !== type && !(type === 1 && state2.t === 3)) {
    return null;
  }
  if (type === 2) {
    if (!state2.d) {
      state2.d = true;
      t2[k] = [];
    }
    t2[k].push(t2 = /* @__PURE__ */ Object.create(null));
    state2.c[state2.i++] = state2 = { t: 1, d: false, i: 0, c: /* @__PURE__ */ Object.create(null) };
  }
  if (state2.d) {
    return null;
  }
  state2.d = true;
  if (type === 1) {
    t2 = hasOwn ? t2[k] : t2[k] = /* @__PURE__ */ Object.create(null);
  } else if (type === 0 && hasOwn) {
    return null;
  }
  return [k, t2, state2.c];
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
  let m2 = meta;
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
        m2 = p[2];
        tbl = p[1];
      }
    } else {
      tmp = ctx.p;
      let k = parseKey(ctx);
      let p = peekTable(
        ctx,
        k,
        tbl,
        m2,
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
var init_stringify2 = __esm({
  "node_modules/smol-toml/dist/stringify.js"() {
    HAS_WELLFORMED = !!"".isWellFormed;
  }
});

// node_modules/smol-toml/dist/index.js
var init_dist2 = __esm({
  "node_modules/smol-toml/dist/index.js"() {
    init_parse();
    init_stringify2();
    init_date();
    init_error();
  }
});

// src/profiles.ts
import { spawnSync as spawnSync2 } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, existsSync as existsSync7, lstatSync, mkdirSync as mkdirSync3, mkdtempSync as mkdtempSync2, readFileSync as readFileSync5, readdirSync as readdirSync3, realpathSync as realpathSync6, rmSync as rmSync3, statSync as statSync5 } from "node:fs";
import { homedir as homedir5, release, tmpdir as tmpdir2 } from "node:os";
import { basename as basename3, delimiter, dirname as dirname6, isAbsolute as isAbsolute3, join as join6, resolve as resolve5 } from "node:path";
function isWindowsProfilePath(path) {
  if (process.platform !== "linux") return false;
  let current2 = resolve5(path);
  while (!existsSync7(current2) && dirname6(current2) !== current2) current2 = dirname6(current2);
  return /^\/mnt\/[a-z](?:\/|$)/i.test(normalized(current2));
}
function agentProfileHome(agent) {
  return resolve5(agentHomes()[agent]);
}
function defaultHome(agent) {
  if (agent === "opencode") return join6(process.env.XDG_CONFIG_HOME || (windows2 ? process.env.APPDATA || join6(home(), "AppData", "Roaming") : join6(home(), ".config")), "opencode");
  return join6(home(), "." + agent);
}
function profileId(agent, dir) {
  if (normalized(dir) === normalized(defaultHome(agent))) return "default";
  const prefix = agent === "opencode" ? "opencode" : "." + agent;
  const name = basename3(dir);
  if (!name.startsWith(prefix + "-") && !name.startsWith(prefix + "_")) return "env";
  const suffix = name.slice(prefix.length + 1);
  const id2 = /^[a-z0-9][a-z0-9_-]*$/i.test(suffix) ? suffix : suffix.replace(/[^a-z0-9_-]+/gi, "-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, "");
  if (!id2) return "profile-" + createHash("sha256").update(normalized(dir)).digest("hex").slice(0, 8);
  return id2 === "default" || id2 === "project" ? "profile-" + id2 : id2;
}
function binaryNames(name) {
  return windows2 && !/\.(?:cmd|exe|bat)$/i.test(name) ? [name + ".exe", name + ".cmd", name] : [name];
}
function executable(path) {
  try {
    accessSync(path, windows2 ? constants.F_OK : constants.X_OK);
    return statSync5(path).isFile();
  } catch {
    return false;
  }
}
function knownBins(npmPrefix) {
  const h2 = home();
  const dirs = [join6(h2, ".local", "bin"), join6(h2, ".bun", "bin"), join6(h2, ".volta", "bin"), join6(h2, ".asdf", "shims"), join6(h2, ".local", "share", "mise", "shims")];
  const prefix = process.env.npm_config_prefix || process.env.NPM_CONFIG_PREFIX || npmPrefix;
  if (prefix) dirs.push(windows2 ? prefix : join6(prefix, "bin"));
  if (windows2 && process.env.APPDATA) dirs.push(join6(process.env.APPDATA, "npm"));
  if (systemLocations()) dirs.push(dirname6(process.execPath), "/opt/homebrew/bin", "/usr/local/bin");
  return [...new Set(dirs)];
}
function candidates(names2, extra, npmPrefix) {
  const pathDirs2 = (process.env.PATH || "").split(delimiter).filter(Boolean);
  const onPath = pathDirs2.flatMap((dir) => names2.flatMap((name) => binaryNames(name).map((bin) => resolve5(dir, bin))));
  const known = knownBins(npmPrefix).flatMap((dir) => names2.flatMap((name) => binaryNames(name).map((bin) => join6(dir, bin))));
  return [.../* @__PURE__ */ new Set([...onPath, ...extra, ...known])].map((path) => ({ path, onPath: onPath.includes(path) }));
}
function version2(path) {
  const probe = mkdtempSync2(join6(tmpdir2(), "sk-version-"));
  const config = join6(probe, "config"), data = join6(probe, "data"), state2 = join6(probe, "state"), cache = join6(probe, "cache"), temporary = join6(probe, "tmp");
  for (const dir of [config, data, state2, cache, temporary]) mkdirSync3(dir);
  try {
    const result = spawnSync2(path, ["--version"], {
      encoding: "utf8",
      timeout: 5e3,
      maxBuffer: 128 * 1024,
      windowsHide: true,
      cwd: probe,
      env: {
        ...process.env,
        HOME: probe,
        USERPROFILE: probe,
        XDG_CONFIG_HOME: config,
        XDG_DATA_HOME: data,
        XDG_STATE_HOME: state2,
        XDG_CACHE_HOME: cache,
        CLAUDE_CONFIG_DIR: join6(probe, ".claude"),
        CODEX_HOME: join6(probe, ".codex"),
        OPENCODE_CONFIG_DIR: join6(config, "opencode"),
        OPENCODE_CONFIG: join6(config, "opencode.json"),
        CURSOR_CONFIG_DIR: join6(probe, ".cursor"),
        APPDATA: config,
        LOCALAPPDATA: data,
        TMPDIR: temporary,
        TMP: temporary,
        TEMP: temporary,
        npm_config_cache: cache,
        npm_config_logs_max: "0",
        npm_config_update_notifier: "false"
      }
    });
    const output = result.stdout || "";
    const parsed = output.match(/(?:^|\s)v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/)?.[1] ?? null;
    return { result, parsed };
  } finally {
    rmSync3(probe, { recursive: true, force: true });
  }
}
function npmGlobalPrefix() {
  const npm = candidates(["npm"], []).find((item) => executable(item.path));
  if (!npm) return void 0;
  const st = statSync5(npm.path);
  const key2 = [home(), process.env.PATH, process.env.SK_DISCOVERY_SYSTEM_PATHS, npm.path, st.dev, st.ino, st.size, st.mtimeMs].join("\n");
  if (npmPrefixes.has(key2)) return npmPrefixes.get(key2);
  const cache = mkdtempSync2(join6(tmpdir2(), "sk-npm-prefix-"));
  try {
    const result = spawnSync2(npm.path, ["prefix", "-g"], {
      encoding: "utf8",
      timeout: 5e3,
      maxBuffer: 128 * 1024,
      windowsHide: true,
      env: { ...process.env, npm_config_cache: cache, npm_config_logs_max: "0", npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" }
    });
    const output = result.stdout?.trim();
    const prefix = result.status === 0 && output && isAbsolute3(output) && !output.includes("\n") ? output : void 0;
    npmPrefixes.set(key2, prefix);
    return prefix;
  } finally {
    rmSync3(cache, { recursive: true, force: true });
  }
}
function launchNames() {
  try {
    const data = JSON.parse(readFileSync5(manifestPath(), "utf8"));
    if (data && typeof data === "object" && "launch" in data && data.launch && typeof data.launch === "object") return data.launch;
  } catch {
  }
  return {};
}
function installedBinary(agent, probe, launch2, npmPrefix) {
  const h2 = home();
  const extra = {
    claude: [join6(h2, ".claude", "local", windows2 ? "claude.exe" : "claude")],
    codex: [],
    cursor: systemLocations() && process.platform === "darwin" ? ["/Applications/Cursor.app/Contents/Resources/app/bin/cursor"] : windows2 && process.env.LOCALAPPDATA ? [join6(process.env.LOCALAPPDATA, "Programs", "cursor", "resources", "app", "bin", "cursor.cmd")] : [],
    opencode: [join6(h2, ".opencode", "bin", windows2 ? "opencode.exe" : "opencode")]
  };
  const names2 = typeof launch2 === "string" && launch2 ? [launch2] : programs[agent];
  const choices = typeof launch2 === "string" && /[/\\]/.test(launch2) ? [{ path: resolve5(launch2.replace(/^~(?=[/\\])/, h2)), onPath: false }] : candidates(names2, typeof launch2 === "string" ? [] : extra[agent], npmPrefix);
  const found = choices.find((item) => executable(item.path));
  const probed = found && probe ? version2(found.path) : null;
  const bin = found ? { ...found, version: probed?.result.status === 0 ? probed.parsed : null } : null;
  return { bin, searched: choices.map((item) => item.path) };
}
function findAgentBinary(agent, versions = false) {
  return installedBinary(agent, versions, launchNames()[agent], npmGlobalPrefix()).bin;
}
function profileMarker(agent, dir, id2) {
  if (agent === "claude") return existsSync7(id2 === "default" ? join6(home(), ".claude.json") : join6(dir, ".claude.json"));
  if (agent === "codex") return ["config.toml", "auth.json"].some((name) => existsSync7(join6(dir, name)));
  if (agent === "cursor") return ["cli-config.json", "mcp.json"].some((name) => existsSync7(join6(dir, name)));
  return ["opencode.json", "opencode.jsonc"].some((name) => existsSync7(join6(dir, name)));
}
function namesIn(dir) {
  try {
    return readdirSync3(dir).sort();
  } catch {
    return [];
  }
}
function discoverProfiles(agent, installed2 = false, now3 = Date.now()) {
  const base2 = defaultHome(agent);
  const active = agentProfileHome(agent);
  const prefix = agent === "opencode" ? "opencode" : "." + agent;
  const siblings = agent === "cursor" ? [] : namesIn(dirname6(base2)).filter((name) => name.startsWith(prefix + "-") || name.startsWith(prefix + "_")).map((name) => join6(dirname6(base2), name));
  const isLink = (path) => {
    try {
      return Number(lstatSync(path).isSymbolicLink());
    } catch {
      return 1;
    }
  };
  siblings.sort((a2, b) => isLink(a2) - isLink(b));
  const paths = [.../* @__PURE__ */ new Set([base2, active, ...siblings])];
  const seen = /* @__PURE__ */ new Set();
  const profiles = paths.flatMap((dir) => {
    const real4 = normalized(dir);
    if (seen.has(real4)) return [];
    seen.add(real4);
    const id2 = profileId(agent, dir);
    const marker = profileMarker(agent, dir, id2);
    const isActive = real4 === normalized(active);
    if (!marker && !(installed2 && (id2 === "default" || isActive))) return [];
    if (!marker && directory(dir) && id2 !== "default" && !isActive) return [];
    const files4 = ["history.jsonl", "sessions", "projects", "auth.json", ".claude.json", "mcp.json", "cli-config.json", "config.toml", "opencode.json", "opencode.jsonc"];
    const timestamps = files4.flatMap((file) => {
      const path = agent === "claude" && id2 === "default" && file === ".claude.json" ? join6(home(), file) : join6(dir, file);
      try {
        return [statSync5(path).mtimeMs];
      } catch {
        return [];
      }
    });
    const last = timestamps.length ? Math.max(...timestamps) : null;
    const used = agent === "claude" ? ["projects", "history.jsonl"].some((name) => existsSync7(join6(dir, name))) : agent === "codex" ? ["sessions", "auth.json"].some((name) => existsSync7(join6(dir, name))) : true;
    const tier = !marker ? "new" : used ? "active" : "stub";
    const readOnly = isWindowsProfilePath(dir);
    const ticked = installed2 && !readOnly && (id2 === "default" || tier === "active" && last !== null && now3 - last < 90 * 864e5);
    const skills2 = namesIn(join6(dir, "skills")).filter((name) => !name.startsWith(".") && existsSync7(join6(dir, "skills", name, "SKILL.md")));
    return [{ agent, id: id2, dir, tier, ticked, lastUsed: last === null ? null : new Date(last).toISOString(), skills: skills2, ...readOnly && { readOnly: true } }];
  });
  for (const [id2, matches] of Map.groupBy(profiles, (profile) => profile.id)) {
    const rank = (profile) => basename3(profile.dir) === prefix + "-" + id2 ? 0 : basename3(profile.dir) === prefix + "_" + id2 ? 1 : 2;
    matches.sort((a2, b) => rank(a2) - rank(b) || a2.dir.localeCompare(b.dir));
    for (const profile of matches.slice(1)) profile.id = id2 + "-" + createHash("sha256").update(normalized(profile.dir)).digest("hex").slice(0, 8);
  }
  return profiles;
}
function discoverAgents(options2 = {}) {
  const probe = options2.versions !== false;
  const launch2 = launchNames();
  const prefix = npmGlobalPrefix();
  return agentNames.map((agent) => {
    const found = installedBinary(agent, probe, launch2[agent], prefix);
    return { agent, ...found, profiles: discoverProfiles(agent, found.bin !== null, options2.now) };
  });
}
function mcporterState() {
  const environment2 = [home(), process.env.PATH, process.env.APPDATA, process.env.npm_config_prefix, process.env.NPM_CONFIG_PREFIX, process.env.SK_DISCOVERY_SYSTEM_PATHS].join("\n");
  if (cachedPorter?.environment === environment2 && cachedPorter.value.path) {
    try {
      const st2 = statSync5(cachedPorter.value.path);
      if (cachedPorter.fingerprint === [st2.dev, st2.ino, st2.size, st2.mtimeMs].join(":")) return cachedPorter.value;
    } catch {
    }
  }
  const found = candidates(["mcporter"], [], npmGlobalPrefix()).find((item) => executable(item.path));
  const empty = { path: null, version: null, canImport: false, noOAuth: false };
  if (!found) return { state: "missing", ...empty, reason: "mcporter is missing; install with npm i -g mcporter" };
  const { result, parsed } = version2(found.path);
  if (result.error || result.status !== 0 || !parsed || !/^\d+\.\d+\.\d+/.test(parsed)) return {
    state: "broken",
    ...empty,
    path: found.path,
    version: parsed,
    reason: result.error?.code === "ETIMEDOUT" ? "mcporter --version timed out" : result.status === 0 ? "mcporter --version did not report a version" : "mcporter --version exited " + (result.status ?? result.signal ?? "with an error")
  };
  const [major, minor] = parsed.split(".").map(Number);
  const canImport = major > 0 || minor >= 4;
  const noOAuth = major > 0 || minor >= 12;
  const value = {
    state: noOAuth ? "ok" : "old",
    path: found.path,
    version: parsed,
    canImport,
    noOAuth,
    reason: noOAuth ? "discovery and --no-oauth supported" : canImport ? "mcporter needs 0.12.0 for --no-oauth; upgrade with npm i -g mcporter" : "mcporter needs 0.4.0 for import; upgrade with npm i -g mcporter"
  };
  const st = statSync5(found.path);
  cachedPorter = { environment: environment2, fingerprint: [st.dev, st.ino, st.size, st.mtimeMs].join(":"), value };
  return value;
}
function windowsProfilesInWsl() {
  if (process.platform !== "linux" || !/microsoft/i.test(release()) && !process.env.WSL_DISTRO_NAME) return [];
  return namesIn("/mnt/c/Users").filter((name) => !["Public", "Default", "Default User", "All Users"].includes(name)).flatMap((name) => {
    const dir = join6("/mnt/c/Users", name);
    return directory(dir) && [".claude", ".codex", ".cursor", ".config/opencode", "AppData/Roaming/opencode", "AppData/Local/opencode"].some((folder2) => directory(join6(dir, folder2))) ? [{ dir, readOnly: true, reason: "Windows agents, set up from Windows" }] : [];
  });
}
var programs, home, windows2, normalized, directory, systemLocations, npmPrefixes, cachedPorter;
var init_profiles = __esm({
  "src/profiles.ts"() {
    "use strict";
    init_paths();
    programs = {
      claude: ["claude"],
      codex: ["codex"],
      cursor: ["cursor-agent", "cursor"],
      opencode: ["opencode"]
    };
    home = () => homedir5();
    windows2 = process.platform === "win32";
    normalized = (path) => {
      try {
        return realpathSync6(path);
      } catch {
        return resolve5(path);
      }
    };
    directory = (path) => {
      try {
        return statSync5(path).isDirectory();
      } catch {
        return false;
      }
    };
    systemLocations = () => process.env.SK_DISCOVERY_SYSTEM_PATHS !== "0";
    npmPrefixes = /* @__PURE__ */ new Map();
  }
});

// src/mcp-inventory.ts
var mcp_inventory_exports = {};
__export(mcp_inventory_exports, {
  configurationInventory: () => configurationInventory,
  discoveryReport: () => discoveryReport,
  fingerprint: () => fingerprint,
  normalizedEntry: () => normalizedEntry
});
import { spawnSync as spawnSync3 } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { existsSync as existsSync8, readFileSync as readFileSync6, realpathSync as realpathSync7, statSync as statSync6 } from "node:fs";
import { homedir as homedir6 } from "node:os";
import { basename as basename4, dirname as dirname7, join as join7, resolve as resolve6 } from "node:path";
function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map((key2) => [key2, ordered(value[key2])]));
  return value;
}
function fingerprint(entry4) {
  return "sha256:" + createHash2("sha256").update(JSON.stringify(ordered(entry4))).digest("hex");
}
function normalizedEntry(raw, file, pluginRoot) {
  function expand2(value) {
    if (typeof value === "string" && pluginRoot) return value.replaceAll("${CLAUDE_PLUGIN_ROOT}", pluginRoot);
    if (Array.isArray(value)) return value.map(expand2);
    if (object(value)) return Object.fromEntries(Object.entries(value).map(([key2, item]) => [key2, expand2(item)]));
    return value;
  }
  const entry4 = expand2(raw);
  if (Array.isArray(entry4.command)) [entry4.command, ...entry4.args] = entry4.command;
  if (entry4.environment) {
    entry4.env = entry4.environment;
    delete entry4.environment;
  }
  if (typeof entry4.cwd === "string") entry4.cwd = resolve6(dirname7(file), entry4.cwd);
  return entry4;
}
function stamp(file) {
  try {
    const stat = statSync6(file);
    return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return "missing";
  }
}
function configurationInventory(options2 = {}) {
  const key2 = JSON.stringify([
    options2.project ?? false,
    options2.versions ?? false,
    process.cwd(),
    homedir6(),
    process.env.PATH,
    process.env.CLAUDE_CONFIG_DIR,
    process.env.CODEX_HOME,
    process.env.OPENCODE_CONFIG_DIR,
    process.env.OPENCODE_CONFIG,
    process.env.XDG_CONFIG_HOME,
    process.env.MCPORTER_CONFIG,
    process.env.SK_MANIFEST
  ]);
  const cached2 = inventories.get(key2);
  if (cached2 && [...cached2.watched].every(([file, value2]) => stamp(file) === value2)) return cached2.value;
  const watched = /* @__PURE__ */ new Map();
  const watch = (file) => watched.set(file, stamp(file));
  watch(homedir6());
  watch(manifestPath());
  const value = readInventory(options2, watch);
  inventories.set(key2, { value, watched });
  return value;
}
function readInventory(options2, watch) {
  const agents2 = discoverAgents({ versions: options2.versions ?? false });
  const warnings = [];
  const registrations = [];
  const mcporter = mcporterState();
  const files4 = /* @__PURE__ */ new Map();
  const withProject = options2.project ?? false;
  const cwd = physical(process.cwd());
  const repository = layerFiles().find(([scope]) => scope === "repository");
  const projectRoot = repository ? dirname7(repository[1]) : cwd;
  const projectDirs = [.../* @__PURE__ */ new Set([physical(projectRoot), cwd])];
  const homes = agentHomes();
  function read9(file, toml = false) {
    watch(file);
    const key2 = physical(file);
    if (files4.has(key2)) return files4.get(key2);
    if (!existsSync8(file)) return void 0;
    let value;
    try {
      const text2 = readFileSync6(file, "utf8");
      if (toml) value = parse4(text2);
      else {
        const errors = [];
        value = parse3(text2, errors, { allowTrailingComma: true });
        if (errors.length) {
          const offset = errors[0].offset;
          const prefix = text2.slice(0, offset);
          const line = prefix.split("\n").length;
          const column = offset - prefix.lastIndexOf("\n");
          warnings.push({ file, problem: `invalid JSON at line ${line}, column ${column}` });
          files4.set(key2, void 0);
          return void 0;
        }
      }
      if (!object(value)) {
        warnings.push({ file, problem: "configuration must contain an object" });
        files4.set(key2, void 0);
        return void 0;
      }
    } catch (error) {
      const position = error instanceof TomlError ? ` at line ${error.line}, column ${error.column}` : "";
      warnings.push({ file, problem: toml ? "invalid TOML" + position : "could not read configuration" });
      files4.set(key2, void 0);
      return void 0;
    }
    files4.set(key2, value);
    return value;
  }
  function addTable(table, fields, pluginRoot, prefix = "") {
    if (!object(table)) return;
    for (const [server, raw] of Object.entries(table)) {
      if (!object(raw) || raw.enabled === false || raw.disabled === true) continue;
      const entry4 = normalizedEntry(raw, fields.file, pluginRoot);
      const name = prefix + server;
      const registration = { ...fields, name, path: [...fields.path, server], entry: entry4, fingerprint: fingerprint(entry4) };
      if (!registrations.some((item) => item.source === registration.source && item.scope === registration.scope && item.name === name && physical(item.file) === physical(fields.file) && JSON.stringify(item.path) === JSON.stringify(registration.path))) registrations.push(registration);
    }
  }
  function fileTable(file, kind, source, profile, scope = "user", project) {
    const config = read9(file, kind === "codex");
    const parent = kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers";
    let table = config?.[parent];
    let path = [parent];
    if (kind === "opencode" && object(table) && object(table.servers)) {
      table = table.servers;
      path.push("servers");
    }
    const native2 = object(table) ? table : {};
    if (config && mcporter.canImport && mcporter.path && Object.keys(native2).length) {
      const args2 = kind === "mcporter" ? ["--config", file, "config", "list", "--source", "local", "--json"] : ["config", "import", kind === "claude" ? "claude-code" : kind, "--path", file, "--json"];
      const imported = spawnSync3(mcporter.path, args2, { encoding: "utf8", timeout: 5e3, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
      try {
        if (imported.error || imported.status !== 0) throw Error();
        const parsed = imported.stdout.trim() === "No entries found." ? { entries: [] } : JSON.parse(imported.stdout);
        const rows3 = object(parsed) ? kind === "mcporter" ? parsed.servers : parsed.entries : void 0;
        if (!Array.isArray(rows3)) throw Error();
        const normalized2 = /* @__PURE__ */ new Map();
        for (const row of rows3) {
          if (!object(row) || typeof row.name !== "string") continue;
          if (kind === "mcporter") {
            const { name: _name, source: _source, transport: _transport, ...entry4 } = row;
            normalized2.set(row.name, entry4);
          } else if (object(row.entry)) normalized2.set(row.name, row.entry);
        }
        const missing = Object.keys(native2).filter((name) => !normalized2.has(name));
        if (missing.length) warnings.push({ file, problem: "MCP importer returned no entries for " + missing.length + " parsed registrations; using parsed definitions" });
        table = Object.fromEntries(Object.entries(native2).map(([name, entry4]) => [
          name,
          object(entry4) && entry4.enabled !== false && entry4.disabled !== true ? { ...entry4, ...normalized2.get(name) } : entry4
        ]));
      } catch {
        warnings.push({ file, problem: "MCP importer could not read configuration; using parsed definitions" });
      }
    }
    addTable(table, { kind, source, profile, scope, file, path, managed: false, ...project && { project } });
    return config;
  }
  for (const agent of agents2) {
    for (const profile of agent.profiles) {
      watch(profile.dir);
      if (profile.readOnly) continue;
      const active = physical(profile.dir) === physical(homes[agent.agent]);
      const source = active ? agent.agent : agent.agent + "@" + profile.id;
      const label = agent.agent + "@" + profile.id;
      if (agent.agent === "codex") fileTable(join7(profile.dir, "config.toml"), "codex", source, label);
      if (agent.agent === "cursor") fileTable(join7(profile.dir, "mcp.json"), "cursor", source, label);
      if (agent.agent === "opencode") {
        for (const name of ["opencode.json", "opencode.jsonc"]) fileTable(join7(profile.dir, name), "opencode", source, label);
        if (active && process.env.OPENCODE_CONFIG) fileTable(resolve6(process.env.OPENCODE_CONFIG), "opencode", source, label);
      }
      if (agent.agent !== "claude") continue;
      const defaultHome2 = physical(profile.dir) === physical(join7(homedir6(), ".claude"));
      const registry = defaultHome2 ? join7(homedir6(), ".claude.json") : join7(profile.dir, ".claude.json");
      const config = fileTable(registry, "claude", source, label);
      if (object(config?.projects)) {
        for (const [project, settings3] of Object.entries(config.projects)) {
          if (!object(settings3) || withProject && !projectDirs.includes(physical(project))) continue;
          addTable(settings3.mcpServers, { kind: "claude", source, profile: label, scope: "local", file: registry, path: ["projects", project, "mcpServers"], managed: false, project });
        }
      }
      const settings2 = read9(join7(profile.dir, "settings.json"));
      const installed2 = read9(join7(profile.dir, "plugins", "installed_plugins.json"));
      const enabled = object(settings2?.enabledPlugins) ? settings2.enabledPlugins : {};
      const plugins = object(installed2?.plugins) ? installed2.plugins : {};
      for (const [id2, on] of Object.entries(enabled)) {
        if (on !== true || !Array.isArray(plugins[id2])) continue;
        for (const plugin of plugins[id2]) {
          if (!object(plugin) || typeof plugin.installPath !== "string") continue;
          const project = typeof plugin.projectPath === "string" ? physical(plugin.projectPath) : void 0;
          if (project && withProject && !projectDirs.includes(project)) continue;
          const folder2 = plugin.installPath;
          const file = join7(folder2, ".mcp.json");
          const data = read9(file);
          const prefix = "plugin_" + id2.split("@")[0] + "_";
          if (data) addTable(data.mcpServers ?? data, { kind: "claude", source, profile: label, scope: "plugin", file, path: data.mcpServers ? ["mcpServers"] : [], managed: true, ...project && { project } }, folder2, prefix);
          for (const manifest of [join7(folder2, ".claude-plugin", "plugin.json"), join7(folder2, "plugin.json")]) {
            const definition = read9(manifest)?.mcpServers;
            if (typeof definition === "string") {
              const serverFile = resolve6(folder2, definition);
              const table = read9(serverFile);
              if (table) addTable(table.mcpServers ?? table, { kind: "claude", source, profile: label, scope: "plugin", file: serverFile, path: table.mcpServers ? ["mcpServers"] : [], managed: true, ...project && { project } }, folder2, prefix);
            } else addTable(definition, { kind: "claude", source, profile: label, scope: "plugin", file: manifest, path: ["mcpServers"], managed: true, ...project && { project } }, folder2, prefix);
          }
        }
      }
    }
  }
  const managedFile = process.platform === "darwin" ? "/Library/Application Support/ClaudeCode/managed-mcp.json" : process.platform === "win32" ? join7(process.env.ProgramFiles || "C:\\Program Files", "ClaudeCode", "managed-mcp.json") : "/etc/claude-code/managed-mcp.json";
  if (existsSync8(managedFile)) {
    const managed = read9(managedFile);
    for (const profile of agents2.find((agent) => agent.agent === "claude")?.profiles ?? []) {
      const source = physical(profile.dir) === physical(homes.claude) ? "claude" : "claude@" + profile.id;
      addTable(managed?.mcpServers, { kind: "claude", source, profile: "claude@" + profile.id, scope: "managed", file: managedFile, path: ["mcpServers"], managed: true });
    }
  }
  const projectMcporterFiles = withProject ? projectDirs.flatMap((folder2) => ["mcporter.json", "mcporter.jsonc"].map((name) => join7(folder2, "config", name))) : [];
  const mcporterFiles = process.env.MCPORTER_CONFIG ? [resolve6(process.env.MCPORTER_CONFIG)] : [
    ...[join7(process.env.XDG_CONFIG_HOME || join7(homedir6(), ".config"), "mcporter"), join7(homedir6(), ".mcporter")].flatMap((folder2) => ["mcporter.json", "mcporter.jsonc"].map((name) => join7(folder2, name))),
    ...projectMcporterFiles
  ];
  const projectMcporterOwners = new Map(projectDirs.flatMap((folder2) => ["mcporter.json", "mcporter.jsonc"].map((name) => [physical(join7(folder2, "config", name)), folder2])));
  for (const file of [...new Set(mcporterFiles.map(physical))]) {
    const project = withProject ? projectMcporterOwners.get(file) : void 0;
    fileTable(file, "mcporter", "mcporter", "mcporter", project ? "project" : "user", project);
  }
  if (withProject) {
    for (const project of projectDirs) {
      fileTable(join7(project, ".mcp.json"), "claude", "claude", "claude@project", "project", project);
      fileTable(join7(project, ".cursor", "mcp.json"), "cursor", "cursor", "cursor@project", "project", project);
      fileTable(join7(project, ".codex", "config.toml"), "codex", "codex", "codex@project", "project", project);
      for (const name of ["opencode.json", "opencode.jsonc"]) fileTable(join7(project, name), "opencode", "opencode", "opencode@project", "project", project);
    }
  }
  return { agents: agents2, registrations, warnings, mcporter };
}
function discoveryReport(options2 = {}) {
  const inventory2 = configurationInventory({ ...options2, versions: options2.versions ?? true });
  const groups2 = /* @__PURE__ */ new Map();
  for (const registration of inventory2.registrations) {
    const rows3 = groups2.get(registration.name) ?? [];
    rows3.push(registration);
    groups2.set(registration.name, rows3);
  }
  const agents2 = inventory2.agents.map((agent) => ({
    ...agent,
    profiles: agent.profiles.map((profile) => ({
      ...profile,
      mcp: [...new Set(inventory2.registrations.filter((registration) => registration.profile === agent.agent + "@" + profile.id).map((registration) => registration.name))]
    }))
  }));
  const mcp2 = [...groups2].map(([name, rows3]) => ({
    name,
    conflict: new Set(rows3.map((row) => row.fingerprint)).size > 1,
    defs: rows3.map(({ entry: entry4, ...registration }) => {
      const url = entry4.baseUrl ?? entry4.url;
      let host;
      if (typeof url === "string") {
        try {
          host = new URL(url).hostname;
        } catch {
        }
      }
      return {
        ...registration,
        source: registration.scope,
        registration: registration.source,
        transport: url ? "http" : "stdio",
        ...host && { host },
        ...typeof entry4.command === "string" && { command: basename4(entry4.command) }
      };
    })
  }));
  return { agents: agents2, mcporter: inventory2.mcporter, mcp: mcp2, warnings: inventory2.warnings, windowsProfiles: windowsProfilesInWsl() };
}
var object, physical, inventories;
var init_mcp_inventory = __esm({
  "src/mcp-inventory.ts"() {
    "use strict";
    init_main();
    init_dist2();
    init_profiles();
    init_paths();
    init_manifest_layers();
    object = (value) => !!value && typeof value === "object" && !Array.isArray(value);
    physical = (file) => existsSync8(file) ? realpathSync7(file) : resolve6(file);
    inventories = /* @__PURE__ */ new Map();
  }
});

// src/codemode-apply.mjs
import { createHash as createHash3, randomUUID as randomUUID2 } from "node:crypto";
import { chmodSync, existsSync as existsSync9, mkdirSync as mkdirSync4, readFileSync as readFileSync7, realpathSync as realpathSync8, renameSync, rmSync as rmSync4, statSync as statSync7, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname8, basename as basename5, join as join8, resolve as resolve7, relative as relative4, isAbsolute as isAbsolute4 } from "node:path";
import { homedir as homedir7 } from "node:os";
import { isDeepStrictEqual } from "node:util";
function atomic(file, text2, mode = 384) {
  const target2 = existsSync9(file) ? realpathSync8(file) : file;
  const tmp = target2 + ".sk-" + randomUUID2();
  try {
    writeFileSync2(tmp, text2, { mode, flag: "wx" });
    chmodSync(tmp, mode & 511);
    renameSync(tmp, target2);
  } finally {
    rmSync4(tmp, { force: true });
  }
}
function parse5(text2, kind, file) {
  try {
    if (kind === "codex") return parse4(text2);
    const errors = [];
    const value = parse3(text2, errors, { allowTrailingComma: true });
    if (errors.length || !value || typeof value !== "object") throw Error();
    return value;
  } catch {
    throw Error("invalid MCP configuration: " + file);
  }
}
function legacyKind(file) {
  if (basename5(file) === "config.toml") return "codex";
  if (basename5(file).startsWith("opencode.") || process.env.OPENCODE_CONFIG && resolve7(process.env.OPENCODE_CONFIG) === resolve7(file)) return "opencode";
  if (basename5(file) === ".claude.json") return "claude";
  if (basename5(file) === "mcp.json" && dirname8(file).endsWith(".cursor")) return "cursor";
  return "mcporter";
}
function legacySource(kind, file) {
  const home2 = dirname8(file);
  const match = new RegExp("^\\." + kind + "[-_](.+)$").exec(basename5(home2));
  const active = agentHomes()[kind];
  return match && active && resolve7(active) !== resolve7(home2) ? kind + "@" + match[1] : kind;
}
function readReceipt() {
  if (!existsSync9(ledger())) return { version: 2, files: [] };
  let saved;
  try {
    saved = JSON.parse(read(ledger()));
  } catch {
    throw Error("invalid MCP apply receipt: " + ledger());
  }
  if (saved.version === 2) return saved;
  const files4 = (saved.files ?? []).map((row) => {
    const kind = legacyKind(row.file), source = legacySource(kind, row.file);
    const original = parse5(read(row.backup), kind, row.file);
    const parent = kind === "codex" ? "mcp_servers" : kind === "opencode" ? "mcp" : "mcpServers";
    const registrations = Object.entries(original[parent] ?? {}).filter(([name]) => Object.hasOwn(saved.servers ?? {}, name)).map(([name, value]) => ({ name, source, profile: source, kind, path: [parent, name], fingerprint: fingerprint2(value) }));
    return { ...row, registrations };
  });
  return { version: 2, files: files4 };
}
function backup(row) {
  let original;
  try {
    original = read(row.backup);
  } catch {
    throw Error("MCP backup is missing: " + row.backup);
  }
  if (digest(original) !== row.before) throw Error("MCP backup changed: " + row.backup);
  return original;
}
function archivedRows() {
  return readReceipt().files.flatMap((row) => {
    const original = backup(row);
    return row.registrations.flatMap((registration) => {
      const value = at(parse5(original, registration.kind, row.file), registration.path);
      if (value === void 0 || fingerprint2(value) !== registration.fingerprint) throw Error("MCP backup registration changed: " + row.backup);
      return (registration.aliases ?? [{ source: registration.source, profile: registration.profile }]).map((alias2) => ({ ...registration, ...alias2, file: row.file, entry: normalizedEntry(value, row.file) }));
    });
  });
}
function archivedSources({ aliases = true } = {}) {
  return [...new Set(archivedRows().flatMap((row) => aliases ? [row.source, row.profile] : [row.source]).filter(Boolean))];
}
function activeProfileMatches(row, source) {
  if (row.scope === "project") return true;
  if (source.includes("@") || !["claude", "codex", "cursor", "opencode"].includes(source)) return true;
  const home2 = agentHomes()[source];
  const file = source === "claude" ? join8(physical2(home2) === physical2(join8(homedir7(), ".claude")) ? homedir7() : home2, ".claude.json") : source === "codex" ? join8(home2, "config.toml") : source === "cursor" ? join8(home2, "mcp.json") : process.env.OPENCODE_CONFIG;
  if (file) return existsSync9(file) && realpathSync8(file) === realpathSync8(row.file);
  return existsSync9(home2) && realpathSync8(home2) === realpathSync8(dirname8(row.file));
}
function appliedRegistrations(source = "all") {
  const result = /* @__PURE__ */ new Map(), choices = /* @__PURE__ */ new Map();
  for (const row of archivedRows()) {
    const projectPath = row.project && relative4(physical2(row.project), physical2(process.cwd()));
    if (projectPath && (projectPath === ".." || projectPath.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) || isAbsolute4(projectPath))) continue;
    if (source !== "all" && (source !== row.source && source !== row.profile && source !== row.kind || !activeProfileMatches(row, source))) continue;
    const key2 = row.source + ":" + row.name;
    const previous = choices.get(key2);
    const priority = row.scope === "local" || row.scope === "project" ? 2 : 1;
    if (!previous || priority >= previous.priority) choices.set(key2, { ...row, priority });
  }
  for (const row of choices.values()) {
    const conflicting = [...choices.values()].some((other) => other.name === row.name && !isDeepStrictEqual(other.entry, row.entry));
    result.set(source === "all" && conflicting ? row.source + ":" + row.name : row.name, row);
  }
  return result;
}
function tomlSections(text2) {
  const headers = [...text2.matchAll(/^[ \t]*\[\[?[^\r\n]+?\]\]?[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
  return headers.map((header, index2) => {
    let path;
    try {
      let value = parse4(header[0] + "\n__sk_probe__ = 1\n");
      path = [];
      while (value && typeof value === "object" && !Object.hasOwn(value, "__sk_probe__")) {
        const keys = Object.keys(value);
        if (keys.length !== 1 || Array.isArray(value)) throw Error();
        path.push(keys[0]);
        value = value[keys[0]];
      }
    } catch {
      path = [];
    }
    return { path, start: header.index, end: headers[index2 + 1]?.index ?? text2.length };
  });
}
function remove(text2, registrations, file) {
  const kind = registrations[0].kind;
  const before = parse5(text2, kind, file);
  if (kind === "codex") {
    const names2 = new Set(registrations.map((row) => row.name));
    const sections = tomlSections(text2).filter((section) => section.path[0] === "mcp_servers" && names2.has(section.path[1]));
    for (const name of names2) if (!sections.some((section) => section.path[1] === name))
      throw Error("cannot safely isolate " + name + " in " + file);
    let after2 = text2;
    for (const section of sections.reverse()) after2 = after2.slice(0, section.start) + after2.slice(section.end);
    const expected = structuredClone(before);
    for (const name of names2) delete expected.mcp_servers[name];
    if (expected.mcp_servers && !Object.keys(expected.mcp_servers).length) delete expected.mcp_servers;
    const actual = parse5(after2, kind, file);
    if (actual.mcp_servers && !Object.keys(actual.mcp_servers).length) delete actual.mcp_servers;
    if (!isDeepStrictEqual(canonical2(actual), canonical2(expected))) throw Error("cannot safely isolate MCP tables in " + file);
    return after2;
  }
  let after = text2;
  for (const row of registrations) after = applyEdits(after, modify(after, row.path, void 0, {}));
  const value = parse5(after, kind, file);
  for (const row of registrations) if (at(value, row.path) !== void 0)
    throw Error("cannot safely isolate " + row.name + " in " + file);
  return after;
}
function restore(row, now3, partial = false) {
  const original = backup(row);
  if (!partial && !row.preserveEdits && [row.after, row.before].includes(digest(now3))) return original;
  const kind = row.registrations[0]?.kind ?? legacyKind(row.file);
  const before = parse5(original, kind, row.file);
  let after = now3;
  for (const registration of row.registrations) {
    const value = at(before, registration.path), present = at(parse5(after, kind, row.file), registration.path);
    if (present !== void 0) {
      if (!isDeepStrictEqual(value, present)) throw Error("MCP registration changed since apply: " + row.file + " (" + registration.name + ")");
      continue;
    }
    if (kind === "codex") {
      const blocks = tomlSections(original).filter((section) => section.path[0] === "mcp_servers" && section.path[1] === registration.name).map((section) => original.slice(section.start, section.end)).join("");
      if (!blocks) throw Error("cannot restore MCP table in " + row.file);
      after += (after.endsWith("\n") ? "" : "\n") + blocks;
    } else after = applyEdits(after, modify(after, registration.path, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  }
  parse5(after, kind, row.file);
  return after;
}
function lockDirectory(dir) {
  try {
    mkdirSync4(dir, { mode: 448 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const owner2 = join8(dir, "owner.json");
    if (!existsSync9(owner2)) throw Error("Another MCP edit holds " + dir);
    const { pid } = JSON.parse(read(owner2));
    try {
      process.kill(pid, 0);
      throw Error("Another MCP edit holds " + dir);
    } catch (failure) {
      if (failure.code !== "ESRCH") throw failure;
    }
    rmSync4(dir, { recursive: true });
    mkdirSync4(dir, { mode: 448 });
  }
  writeFileSync2(join8(dir, "owner.json"), JSON.stringify({ pid: process.pid }), { mode: 384 });
}
function applyOptions(args2) {
  const flags2 = [...args2], profileIndex = flags2.indexOf("--profile");
  let profile;
  if (profileIndex !== -1) {
    profile = flags2[profileIndex + 1];
    if (!profile || profile.startsWith("--")) throw Error("--profile requires a profile name");
    flags2.splice(profileIndex, 2);
  }
  if (flags2.some((flag) => !["--dry-run", "--undo"].includes(flag)) || new Set(flags2).size !== flags2.length)
    throw Error("usage: sk codemode apply [--dry-run] [--undo] [--profile name]");
  return { dry: flags2.includes("--dry-run"), undo: flags2.includes("--undo"), profile };
}
async function applyMode(args2, policies) {
  const { dry, undo, profile } = applyOptions(args2);
  const dir = dirname8(ledger()), lock = join8(dir, "edit.lock");
  if (!dry) {
    mkdirSync4(dir, { recursive: true, mode: 448 });
    lockDirectory(lock);
  }
  try {
    const saved = readReceipt();
    if (undo) {
      const selected3 = saved.files.filter((row) => row.registrations.some((registration) => matchesProfile(registration, profile)) || !profile);
      const originals = /* @__PURE__ */ new Map();
      const edited = /* @__PURE__ */ new Map();
      for (const row of [...selected3].reverse()) {
        const now3 = originals.get(row.file) ?? read(row.file);
        edited.set(row, row.preserveEdits || digest(now3) !== row.after);
        const registrations = row.registrations.filter((registration) => matchesProfile(registration, profile));
        originals.set(row.file, restore({ ...row, registrations }, now3, registrations.length !== row.registrations.length));
      }
      for (const [file, text2] of originals) {
        console.log((dry ? "would restore " : "restored ") + file);
        if (!dry) atomic(file, text2, statSync7(file).mode);
      }
      if (!dry) {
        saved.files = saved.files.flatMap((row) => {
          if (!selected3.includes(row)) return [row];
          const registrations = row.registrations.filter((registration) => !matchesProfile(registration, profile));
          return registrations.length ? [{ ...row, registrations, preserveEdits: edited.get(row), after: digest(originals.get(row.file)) }] : [];
        });
        if (saved.files.length) atomic(ledger(), JSON.stringify(saved));
        else rmSync4(ledger(), { force: true });
      }
      return 0;
    }
    if (!dry) for (const row of saved.files) {
      const original = backup(row), now3 = read(row.file);
      if (digest(now3) === row.before) atomic(row.file, remove(original, row.registrations, row.file), statSync7(row.file).mode);
    }
    const inventory2 = configurationInventory({ project: false, versions: false });
    const selected2 = inventory2.registrations.filter((row) => !row.managed && row.scope !== "plugin" && matchesProfile(row, profile) && (policies.get(row.source + ":" + row.name) ?? policies.get(row.name))?.mode === "code");
    const groups2 = /* @__PURE__ */ new Map();
    for (const registration of selected2) {
      const physical5 = realpathSync8(registration.file);
      if (inventory2.registrations.some((row) => row.managed && realpathSync8(row.file) === physical5)) continue;
      if (!groups2.has(physical5)) groups2.set(physical5, []);
      const rows3 = groups2.get(physical5);
      const same4 = rows3.find((row) => JSON.stringify(row.path) === JSON.stringify(registration.path));
      if (same4) same4.aliases.push({ source: registration.source, profile: registration.profile });
      else {
        const aliases = inventory2.registrations.filter((row) => realpathSync8(row.file) === physical5 && JSON.stringify(row.path) === JSON.stringify(registration.path)).map((row) => ({ source: row.source, profile: row.profile }));
        rows3.push({ ...registration, aliases });
      }
    }
    const edits = [];
    for (const [file, registrations] of groups2) {
      const before = read(file), after = remove(before, registrations, file);
      const raw = parse5(before, registrations[0].kind, file);
      const records = registrations.map(({ name, source, profile: owner2, kind, scope, path, aliases, project }) => ({ name, source, profile: owner2, kind, scope, path, aliases, ...project && { project }, fingerprint: fingerprint2(at(raw, path)) }));
      edits.push({ file, before, after, registrations: records });
    }
    for (const edit3 of edits) for (const registration of edit3.registrations)
      console.log((dry ? "would remove " : "remove ") + edit3.file + " " + registration.name);
    if (dry) return 0;
    atomic(ledger(), JSON.stringify(saved));
    for (const edit3 of edits) {
      if (read(edit3.file) !== edit3.before) throw Error("config changed during apply: " + edit3.file);
      const backupFile = edit3.file + ".sk-" + randomUUID2() + ".bak";
      writeFileSync2(backupFile, edit3.before, { flag: "wx", mode: 384 });
      chmodSync(backupFile, 384);
      saved.files.push({ file: edit3.file, backup: backupFile, before: digest(edit3.before), after: digest(edit3.after), registrations: edit3.registrations });
      atomic(ledger(), JSON.stringify(saved));
      atomic(edit3.file, edit3.after, statSync7(edit3.file).mode);
    }
    return 0;
  } finally {
    if (!dry) rmSync4(lock, { recursive: true, force: true });
  }
}
var ledger, read, digest, at, canonical2, fingerprint2, physical2, matchesProfile;
var init_codemode_apply = __esm({
  "src/codemode-apply.mjs"() {
    "use strict";
    init_main();
    init_dist2();
    init_mcp_inventory();
    init_paths();
    ledger = () => join8(stateDir(), "codemode", "applied.json");
    read = (file) => readFileSync7(file, "utf8");
    digest = (value) => createHash3("sha256").update(value).digest("hex");
    at = (value, path) => path.reduce((parent, key2) => parent?.[key2], value);
    canonical2 = (value) => Array.isArray(value) ? value.map(canonical2) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key2) => [key2, canonical2(value[key2])])) : value;
    fingerprint2 = (value) => digest(JSON.stringify(canonical2(value)));
    physical2 = (file) => existsSync9(file) ? realpathSync8(file) : resolve7(file);
    matchesProfile = (row, selected2) => !selected2 || [row.source, row.profile, row.profile?.split("@")[1] ?? row.source.split("@")[1] ?? "default"].includes(selected2) || row.aliases?.some((alias2) => matchesProfile(alias2, selected2));
  }
});

// src/codemode-config.mjs
import { spawnSync as spawnSync4 } from "node:child_process";
function porterPath() {
  const state2 = mcporterState();
  if (state2.state !== "ok" || !state2.path) throw Error(`mcporter ${state2.state}: ${state2.reason}; install or upgrade with npm i -g mcporter`);
  return state2.path;
}
function hasPorter() {
  return mcporterState().state === "ok";
}
function porter(args2, timeout = 45e3) {
  const path = porterPath();
  const run3 = spawnSync4(path, args2, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 });
  if (run3.error || run3.status !== 0) throw Error("mcporter could not read the server configuration or schema");
  if (args2.includes("import") && run3.stdout.trim() === "No entries found.") return { entries: [] };
  try {
    return JSON.parse(run3.stdout);
  } catch {
    throw Error("mcporter returned invalid configuration or schema JSON");
  }
}
function usable(registrations) {
  const values = /* @__PURE__ */ new Map();
  const managed = new Set(registrations.filter((row) => row.scope === "managed").map((row) => row.source));
  for (const row of registrations) {
    if (managed.has(row.source) && row.scope !== "managed") continue;
    values.set(row.name, row);
  }
  return values;
}
function taskSources({ aliases = true } = {}) {
  const { registrations } = configurationInventory({ project: true });
  return [.../* @__PURE__ */ new Set(["claude", "codex", "mcporter", "cursor", "opencode", ...registrations.map((row) => row.source), ...aliases ? registrations.filter((row) => !row.profile.endsWith("@project")).map((row) => row.profile) : [], ...archivedSources({ aliases })])];
}
function taskRegistrations(source) {
  const { registrations } = configurationInventory({ project: true });
  const rows3 = registrations.filter((row) => row.source === source || row.profile === source);
  const map2 = appliedRegistrations(source);
  for (const [name, row] of usable(rows3)) map2.set(name, row);
  return map2;
}
function taskServers(source, _withPorter = hasPorter()) {
  return new Map([...taskRegistrations(source)].map(([name, row]) => [name, row.entry]));
}
function discover(source = "all", _withPorter = hasPorter()) {
  const { registrations, warnings } = configurationInventory({ project: true });
  const selected2 = registrations.filter((row) => source === "all" || source === "harness" && row.kind !== "mcporter" || row.source === source || row.profile === source);
  const bindings = source === "all" ? appliedRegistrations() : /* @__PURE__ */ new Map();
  const origins = new Map([...bindings.keys()].map((name) => [name, "sk"]));
  const byName = /* @__PURE__ */ new Map();
  const managedSources = new Set(selected2.filter((row) => row.scope === "managed").map((row) => row.source));
  for (const row of selected2) {
    if (managedSources.has(row.source) && row.scope !== "managed") continue;
    const found = byName.get(row.name) ?? [];
    found.push(row);
    byName.set(row.name, found);
  }
  for (const [name, rows3] of byName) {
    const perSource = /* @__PURE__ */ new Map();
    for (const row2 of rows3) {
      if (rows3.some((other) => other.source === row2.source && other.scope === "managed") && row2.scope !== "managed") continue;
      perSource.set(row2.source, row2);
    }
    const active = [...perSource.values()];
    const fingerprints = new Set(active.map((row2) => row2.fingerprint));
    if (fingerprints.size > 1) {
      for (const row2 of active) {
        bindings.set(row2.source + ":" + name, row2);
        origins.set(row2.source + ":" + name, row2.source);
      }
      continue;
    }
    const row = active.at(-1);
    if (row) {
      bindings.set(name, row);
      origins.set(name, row.source);
    }
  }
  const files4 = /* @__PURE__ */ new Map();
  for (const row of selected2) {
    const key2 = row.kind + ":" + row.file;
    const group = files4.get(key2) ?? { kind: row.kind, file: row.file, entries: [] };
    group.entries.push({ name: row.name, entry: row.entry });
    files4.set(key2, group);
  }
  const servers = new Map([...bindings].map(([name, row]) => [name, row.entry]));
  return { bindings, servers, imports: [...files4.values()], origins, registrations: selected2, warnings };
}
var init_codemode_config = __esm({
  "src/codemode-config.mjs"() {
    "use strict";
    init_mcp_inventory();
    init_profiles();
    init_codemode_apply();
    init_codemode_apply();
  }
});

// src/npm-server.ts
var npm_server_exports = {};
__export(npm_server_exports, {
  npmEntry: () => npmEntry,
  npmExecutables: () => npmExecutables
});
import { spawnSync as spawnSync5 } from "node:child_process";
import { createHash as createHash4 } from "node:crypto";
import { existsSync as existsSync10, mkdirSync as mkdirSync5, mkdtempSync as mkdtempSync3, readFileSync as readFileSync8, renameSync as renameSync2, rmSync as rmSync5, statSync as statSync8 } from "node:fs";
import { basename as basename6, join as join9, resolve as resolve8 } from "node:path";
function installed(pin) {
  if (!validPackage(pin.package) || !validVersion(pin.version)) throw Error("invalid npm pin");
  const root = join9(dataDir(), "codemode", "packages");
  const dest = join9(
    root,
    createHash4("sha256").update(pin.package + "@" + pin.version).digest("hex")
  );
  const pkg = join9(dest, "node_modules", pin.package);
  if (!existsSync10(join9(pkg, "package.json"))) {
    mkdirSync5(root, { recursive: true, mode: 448 });
    const stage = mkdtempSync3(join9(root, ".install-"));
    try {
      const run3 = spawnSync5(
        "npm",
        ["install", "--prefix", stage, "--no-audit", "--no-fund", "--save-exact", pin.package + "@" + pin.version],
        { encoding: "utf8", timeout: 18e4, maxBuffer: 4 * 1024 * 1024 }
      );
      if (run3.error || run3.status !== 0)
        throw Error(
          `npm could not install ${pin.package}@${pin.version}: ${run3.error?.message ?? run3.stderr.trim().slice(-500)}`
        );
      const meta2 = JSON.parse(readFileSync8(join9(stage, "node_modules", pin.package, "package.json"), "utf8"));
      if (meta2.name !== pin.package || meta2.version !== pin.version)
        throw Error("npm installed a different package or version");
      try {
        renameSync2(stage, dest);
      } catch (error) {
        if (!existsSync10(join9(pkg, "package.json"))) throw error;
      }
    } finally {
      rmSync5(stage, { recursive: true, force: true });
    }
  }
  const meta = JSON.parse(readFileSync8(join9(pkg, "package.json"), "utf8"));
  if (meta.name !== pin.package || meta.version !== pin.version) throw Error(`invalid cached package in ${pkg}`);
  const bins = typeof meta.bin === "string" ? { [basename6(pin.package)]: meta.bin } : meta.bin ?? {};
  return { pkg, bins };
}
function npmExecutables(pin) {
  return Object.keys(installed(pin).bins);
}
function npmEntry(pin) {
  const { pkg, bins } = installed(pin);
  const name = pin.executable ?? (Object.hasOwn(bins, basename6(pin.package)) ? basename6(pin.package) : Object.keys(bins).length === 1 ? Object.keys(bins)[0] : void 0);
  if (!name || !Object.hasOwn(bins, name))
    throw Error(`choose an executable provided by ${pin.package}: ${Object.keys(bins).join(", ")}`);
  const path = resolve8(pkg, bins[name]);
  if (!statSync8(path).isFile()) throw Error(`missing npm executable ${name}`);
  const isNode2 = /\.[cm]?js$/.test(path) || /^#![^\n]*\bnode\b/.test(readFileSync8(path, "utf8").slice(0, 160));
  return isNode2 ? { command: process.execPath, args: [path, ...pin.args ?? []] } : { command: path, args: pin.args ?? [] };
}
var init_npm_server = __esm({
  "src/npm-server.ts"() {
    "use strict";
    init_paths();
    init_manifest_layers();
  }
});

// src/mcp-registrations.ts
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";
function nativeStdio(entry4) {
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
  return typeof entry4.command === "string" && (!entry4.type || entry4.type === "stdio") && (!entry4.transport || entry4.transport === "stdio") && Object.keys(entry4).every((key2) => fields.has(key2));
}
function registrationPolicy(policies, row) {
  const base2 = policies.get(row.name);
  let allow = base2?.allow;
  const deny = new Set(base2?.deny);
  let restricted = false;
  for (const source of /* @__PURE__ */ new Set([row.source, row.profile])) {
    const policy = source && policies.get(source + ":" + row.name);
    if (!policy) continue;
    restricted = true;
    const permitted = policy.allow;
    if (permitted) allow = allow?.filter((tool) => permitted.includes(tool)) ?? permitted;
    for (const tool of policy.deny) deny.add(tool);
  }
  return restricted ? { output: "file", ...base2, allow, deny: [...deny] } : base2;
}
function toolResolver(policies) {
  const withPorter = hasPorter();
  const configs = /* @__PURE__ */ new Map();
  function from(scope) {
    if (!configs.has(scope)) configs.set(scope, taskRegistrations(scope));
    return configs.get(scope);
  }
  return (ref) => {
    const { source, server, tool } = toolReference(ref);
    const pin = source === "all" ? policies.get(server)?.npm : void 0;
    if (pin) return { entry: npmEntry(pin), native: true, reference: ref, policy: policies.get(server) };
    const matches = (source === "all" ? taskSources() : [source]).flatMap((s) => {
      const row2 = from(s).get(server);
      return row2 ? [{ row: row2, ref: s + ":" + server + "." + tool }] : [];
    });
    if (!matches.length) {
      const archived = appliedRegistrations(source).get(server);
      if (archived) return { entry: archived.entry, native: !withPorter || nativeStdio(archived.entry), reference: ref, policy: registrationPolicy(policies, archived) };
    }
    if (!matches.length) throw Error("unknown MCP server " + (source === "all" ? server : source + ":" + server));
    if (matches.some((m2) => !isDeepStrictEqual2(m2.row.entry, matches[0].row.entry)))
      throw Error(`multiple registrations for ${ref}; specify ${matches.map((m2) => m2.ref).join(" or ")}`);
    const { row, ref: reference } = matches[0];
    return { entry: row.entry, native: !withPorter || nativeStdio(row.entry), reference, policy: registrationPolicy(policies, row) };
  };
}
var allowed;
var init_mcp_registrations = __esm({
  "src/mcp-registrations.ts"() {
    "use strict";
    init_codemode_config();
    init_codemode_apply();
    init_composition();
    init_npm_server();
    allowed = (policy, tool) => !policy?.deny.includes(tool) && (!policy?.allow || policy.allow.includes(tool));
  }
});

// src/stamp.mjs
import { spawnSync as spawnSync6 } from "node:child_process";
import { createHash as createHash5 } from "node:crypto";
import { readdirSync as readdirSync4, readFileSync as readFileSync9, realpathSync as realpathSync9, statSync as statSync9 } from "node:fs";
import { join as join10 } from "node:path";
function stamp2(dir) {
  const git3 = (...a2) => spawnSync6("git", ["-C", dir, ...a2], { encoding: "utf8", timeout: 3e4 });
  const version3 = git3("log", "-1", "--format=%H", "--", ".").stdout?.trim() || null;
  const dirty = version3 === null || git3("status", "--porcelain", "--", ".").stdout.trim() !== "";
  const hash4 = createHash5("sha256");
  for (const name of shippedPaths(dir)) {
    hash4.update(`${name}\0`).update(readFileSync9(join10(dir, name))).update("\0");
  }
  return { version: version3, dirty, digest: hash4.digest("hex").slice(0, 16) };
}
function shippedPaths(dir) {
  const listed = spawnSync6("git", ["-C", dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."], {
    encoding: "utf8",
    timeout: 3e4,
    maxBuffer: 64 * 1024 * 1024
  });
  const parents = /* @__PURE__ */ new Set();
  function visit4(rel) {
    const file = join10(dir, rel);
    const st = statSync9(file, { throwIfNoEntry: false });
    if (!st) return [];
    if (st.isFile()) return [rel];
    if (!st.isDirectory()) return [];
    const target2 = realpathSync9(file);
    if (parents.has(target2)) return [];
    parents.add(target2);
    try {
      return readdirSync4(file).filter((n3) => ![".git", "node_modules", ".DS_Store"].includes(n3)).flatMap((n3) => visit4(rel ? rel + "/" + n3 : n3));
    } finally {
      parents.delete(target2);
    }
  }
  const paths = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean).flatMap(visit4) : visit4("");
  return [...new Set(paths)].sort();
}
var init_stamp = __esm({
  "src/stamp.mjs"() {
    "use strict";
  }
});

// src/classify.mjs
import { createHash as createHash6 } from "node:crypto";
import { closeSync, openSync, readSync, realpathSync as realpathSync10, statSync as statSync10 } from "node:fs";
import { basename as basename7, join as join11, resolve as resolve9 } from "node:path";
function canonical3(path) {
  try {
    return realpathSync10(path);
  } catch {
    return path;
  }
}
function fingerprint3(path) {
  const fd = openSync(path, "r");
  const hash4 = createHash6("sha256");
  const buffer = Buffer.allocUnsafe(65536);
  let shebang = false, first = true;
  try {
    for (let n3; (n3 = readSync(fd, buffer, 0, buffer.length, null)) > 0; ) {
      if (first) shebang = n3 >= 2 && buffer[0] === 35 && buffer[1] === 33;
      first = false;
      hash4.update(buffer.subarray(0, n3));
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
    const file = join11(dir, name);
    const st = statSync10(file, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    const { digest: digest3, shebang } = fingerprint3(file);
    files4.push({
      path: name,
      digest: digest3,
      size: st.size,
      runnable: name.startsWith("scripts/") || !!(st.mode & 73) || shebang,
      keys: [...new Set([dir, ...aliases].map((root) => key(canonical3(join11(root, name)))))]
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
  for (let i2 = 0; i2 < cmd.length; i2++) {
    const c3 = cmd[i2];
    if (c3 === "\\" && quote3 !== "'" && i2 + 1 < cmd.length) {
      word2 += cmd[++i2];
      continue;
    }
    if (quote3) {
      if (c3 === quote3) {
        program ||= length > 200;
        quote3 = "";
      } else {
        word2 += c3;
        length++;
      }
    } else if (c3 === '"' || c3 === "'") {
      quote3 = c3;
      length = 0;
    } else if (c3 === ">") {
      endWord();
      redirect = true;
    } else if (/[;&|()\n]/.test(c3)) endSegment();
    else if (/[\s<>]/.test(c3)) endWord();
    else word2 += c3;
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
        paths: [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm)].map((m2) => resolve9(cwd, m2[1].trim()))
      };
  }
  if (shells.has(kind) && typeof cmd === "string") {
    const { segments, program } = commandShape(cmd);
    let base2 = resolve9(cwd, args2.workdir ?? args2.working_directory ?? args2.workingDirectory ?? args2.cwd ?? ".");
    const paths2 = [], readPaths = [], runPaths = [];
    const parts = [...segments];
    for (let i2 = 0; i2 < parts.length; i2++) {
      const [command3, ...args3] = parts[i2];
      const tool2 = basename7(command3);
      if (tool2 === "cd") {
        if (args3.length === 1) base2 = resolve9(base2, args3[0]);
        continue;
      }
      const nested = args3.indexOf("-c");
      if (nested >= 0 && args3[nested + 1] && i2 < 64) parts.push(...commandShape(args3[nested + 1]).segments);
      const operands = args3.map((p) => p.replace(/^--[\w-]+=/, ""));
      const candidates2 = [command3, ...operands].map((p) => resolve9(base2, p));
      if (command3.includes("/") || command3.includes("\\")) {
        paths2.push(candidates2[0]);
        runPaths.push(candidates2[0]);
      }
      const printRange = args3[0] === "-n" && /^(?:\d+|\$)(?:,(?:\d+|\$))?p$/.test(args3[1]) && args3.length >= 3;
      if (fileReaders.has(tool2) || printRange) {
        paths2.push(...candidates2);
        readPaths.push(...candidates2);
        for (let j2 = 0; j2 < args3.length; j2++)
          if (args3[j2 - 1] === "-f" || /^--file=/.test(args3[j2])) runPaths.push(resolve9(base2, operands[j2]));
        if (/\|\s*[^|&;\s]+\s*$/.test(cmd) && i2 === segments.length - 2) runPaths.push(...candidates2);
      } else if (!fileOperations.has(tool2)) {
        paths2.push(...candidates2);
        runPaths.push(...candidates2);
      }
    }
    return { shell: true, paths: paths2, readPaths, runPaths, length: program ? cmd.length : null };
  }
  if (typeof file !== "string" || !(reads.has(kind) || writes.has(kind))) return { paths: [] };
  const paths = [resolve9(cwd, file)];
  return { paths, readPaths: reads.has(kind) ? paths : [], write: writes.has(kind) };
}
function classify(call, files4, start, wasWritten) {
  const evidence = [];
  if (call.write) return evidence;
  for (const path of new Set(call.paths)) {
    const id2 = key(canonical3(path));
    const shipped = files4.find((f) => f.keys.includes(id2));
    if (shipped) {
      evidence.push({ class: "skill-file", path: shipped.path, runnable: shipped.runnable, shell: call.runPaths?.includes(path) ?? false });
      continue;
    }
    if (!call.runPaths?.includes(path)) continue;
    let st;
    try {
      st = statSync10(path);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const made = wasWritten(id2) || start && st.birthtimeMs > start;
    if (!made && !(start && st.ctimeMs > start)) continue;
    const candidates2 = files4.filter((f) => f.size === st.size);
    const digest3 = candidates2.length && fingerprint3(path).digest;
    const copy = candidates2.find((f) => f.digest === digest3);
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
    key = (word2) => createHash6("sha256").update(word2).digest("hex");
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
import { closeSync as closeSync2, fstatSync, openSync as openSync2, readSync as readSync2, statSync as statSync11 } from "node:fs";
import { createHash as createHash7 } from "node:crypto";
function* rows(file, state2) {
  let fd;
  try {
    if (!statSync11(file, { throwIfNoEntry: false })?.isFile()) return;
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
      const n3 = readSync2(fd, chunk, 0, Math.min(size - offset, chunk.length), offset);
      if (!n3) break;
      let start = 0;
      while (start < n3) {
        const end = chunk.subarray(0, n3).indexOf(10, start);
        const bytes = chunk.subarray(start, end < 0 ? n3 : end);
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
      offset += n3;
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
    const m2 = /^(?:Chunk ID: [\w-]+\n)?Wall time: ([\d.]+) seconds\nProcess exited with code (-?\d+)\n/.exec(p.output);
    if (m2)
      return {
        call: p.call_id,
        durationMs: Number(m2[1]) * 1e3,
        exitCode: Number(m2[2]),
        outcome: Number(m2[2]) === 0 ? "success" : "failure"
      };
  }
}
function claudeUsage(row, state2) {
  const m2 = row.message;
  if (row.type !== "assistant" || typeof m2?.id !== "string" || count(m2.usage?.input_tokens) === null || count(m2.usage?.output_tokens) === null)
    return;
  const id2 = createHash7("sha256").update(m2.id).digest("hex");
  const reading = {
    input: m2.usage.input_tokens,
    output: m2.usage.output_tokens,
    cached: count(m2.usage.cache_read_input_tokens),
    cacheWrite: count(m2.usage.cache_creation_input_tokens)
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
        const active = [...state2.loads ?? [], ...(state2.finishing ?? []).flatMap((t2) => t2.loads)];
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
    count = (n3) => Number.isFinite(n3) && n3 >= 0 ? n3 : null;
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
import { spawn, spawnSync as spawnSync7 } from "node:child_process";
import { createHash as createHash8, randomBytes } from "node:crypto";
import { appendFileSync, existsSync as existsSync11, mkdirSync as mkdirSync6, readFileSync as readFileSync10 } from "node:fs";
import { join as join12 } from "node:path";
function sink() {
  if (cached === void 0)
    cached = existsSync11(manifestPath()) ? JSON.parse(readFileSync10(manifestPath(), "utf8")).telemetry?.otlp ?? null : null;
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
    p = spawnSync7("security", ["find-generic-password", "-s", reference.slice(9), "-w"], {
      encoding: "utf8",
      timeout: 5e3,
      stdio: ["ignore", "pipe", "ignore"]
    });
  else if (/^op:\/\/[^\r\n]+$/.test(reference))
    p = spawnSync7("op", ["read", reference], { encoding: "utf8", timeout: 8e3, stdio: ["ignore", "pipe", "ignore"] });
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
  const now3 = tokensOf(row);
  let step2 = now3;
  if (row.basis === "total") {
    const last = (memory.totals ??= {})[traceId];
    memory.totals[traceId] = now3;
    if (last && now3.prompt >= last.prompt && now3.completion >= last.completion)
      step2 = {
        prompt: now3.prompt - last.prompt,
        completion: now3.completion - last.completion,
        cacheRead: Math.max(0, now3.cacheRead - last.cacheRead),
        cacheWrite: Math.max(0, now3.cacheWrite - last.cacheWrite)
      };
  }
  return step2.prompt || step2.completion ? step2 : void 0;
}
function place(row, memory) {
  const event = row.event ?? (row.skill ? "skill" : "");
  if (!EVENTS.has(event) || !Number.isFinite(Date.parse(row.ts)) || !AGENTS.has(row.agent)) return [];
  const spanId = randomBytes(8).toString("hex");
  const sessionTrace = hash("sk-session-trace", row.agent, row.session ?? spanId).slice(0, 32);
  const placed = [];
  const close = () => {
    const open2 = memory.turn;
    if (!open2) return;
    const { traceId, id: id2, start, skills: skills2 = [], tools = {}, failures = 0, verdicts = [], ...fields } = open2;
    const summary3 = [
      skills2.length ? "skills: " + [...new Set(skills2)].join(", ") : "",
      Object.keys(tools).length ? "tools: " + Object.entries(tools).map(([n3, c3]) => `${n3}\xD7${c3}`).join(", ") : "",
      failures ? `${failures} failed` : "",
      ...verdicts.map((v) => "verdict " + v)
    ].filter(Boolean);
    placed.push({
      row: { ...fields, ts: row.ts, event: "turn", summary: summary3.join(" \xB7 ") || "no tool calls" },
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
      traceId: hash("turn", sessionTrace, spanId).slice(0, 32),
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
function spanFor({ row, traceId, spanId, parentId, tokens, start }, seq2 = 0) {
  const event = row.event ?? "";
  const attributes = {
    "sk.agent": row.agent,
    "sk.event": event,
    "sk.seq": seq2,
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
    const n3 = row[k];
    if (typeof n3 === "number" && Number.isFinite(n3)) attributes["sk." + k] = n3;
  }
  const at2 = Date.parse(row.ts);
  const duration = typeof row.durationMs === "number" && Number.isFinite(row.durationMs) ? Math.max(0, row.durationMs) : 0;
  return {
    name: event === "verdict" ? `verdict: ${attributes["sk.skill"] ?? "unknown"}` : event === "turn" && attributes["sk.project"] ? `turn: ${attributes["sk.project"]}` : String(attributes["sk.skill"] ?? attributes["sk.tool"] ?? event),
    kind: 0,
    spanContext: () => ({ traceId, spanId, traceFlags: 1 }),
    ...parentId && { parentSpanContext: { traceId, spanId: parentId, traceFlags: 1 } },
    resource,
    instrumentationScope: { name: "sk" },
    startTime: clock(start ? Date.parse(start) : Math.max(0, at2 - duration)),
    endTime: clock(at2),
    status: { code: row.outcome === "failure" ? 2 : 0 },
    attributes,
    links: [],
    events: []
  };
}
function dispatch(placed) {
  for (let i2 = 0; i2 < placed.length; ) {
    const batch2 = [];
    let size = 0;
    while (i2 < placed.length) {
      const next = JSON.stringify(placed[i2]).length;
      if (batch2.length && size + next > 2e5) break;
      size += next;
      batch2.push(placed[i2++]);
    }
    const proc = spawn(process.execPath, [cliPath, "telemetry", "send"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, SK_SPANS: JSON.stringify(batch2) }
    });
    proc.on("error", () => {
    });
    proc.unref();
  }
}
function report(reason) {
  try {
    mkdirSync6(stateDir(), { recursive: true, mode: 448 });
    appendFileSync(join12(stateDir(), "hook-errors.log"), `${(/* @__PURE__ */ new Date()).toISOString()} telemetry send ${reason}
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
  const spans = placed.map((p, i2) => spanFor(p, i2));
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
  const key2 = readFileSync10(0, "utf8").trim();
  if (!/^[\w.~+/=-]+$/.test(key2)) throw Error("Pipe the API key on stdin: one token with no spaces or quotes");
  const p = spawnSync7("security", ["-i"], {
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
  let skipped = 0, cursor2 = null;
  do {
    const page = new URL(base2 + "/v1/projects/" + PROJECT + "/spans");
    page.searchParams.set("limit", "1000");
    if (since) page.searchParams.set("start_time", since.toISOString());
    if (cursor2) page.searchParams.set("cursor", cursor2);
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
    cursor2 = body.next_cursor ?? null;
  } while (cursor2);
  found.sort((a2, b) => Date.parse(a2.row.ts) - Date.parse(b.row.ts) || a2.seq - b.seq);
  return { rows: found.map((f) => f.row), skipped };
}
var PROJECT, EVENTS, AGENTS, NAMES, COUNTERS, hash, pseudonym, safeName, clock, resource, cached, CACHE_IN_INPUT, count2, SESSION_EVENTS, KINDS, PROVIDERS;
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
    hash = (...parts) => createHash8("sha256").update(JSON.stringify(parts)).digest("hex");
    pseudonym = (v) => v == null ? null : hash("id", v).slice(0, 32);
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
  appendFileSync as appendFileSync2,
  closeSync as closeSync3,
  existsSync as existsSync12,
  fstatSync as fstatSync2,
  fchmodSync,
  readdirSync as readdirSync5,
  mkdirSync as mkdirSync7,
  openSync as openSync3,
  readFileSync as readFileSync11,
  renameSync as renameSync3,
  rmSync as rmSync6,
  statSync as statSync12,
  writeFileSync as writeFileSync3
} from "node:fs";
import { spawnSync as spawnSync8 } from "node:child_process";
import { basename as basename8, join as join13 } from "node:path";
function writeLocal(rows3) {
  const dir = stateDir();
  mkdirSync7(dir, { recursive: true, mode: 448 });
  const fd = openSync3(join13(dir, "usage.jsonl"), "a", 384);
  try {
    if (fstatSync2(fd).mode & 63) fchmodSync(fd, 384);
    appendFileSync2(fd, rows3.map((r2) => JSON.stringify(r2) + "\n").join(""));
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
      const batch2 = outbox;
      outbox = null;
      if (batch2?.length) dispatch(batch2);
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
  const root = join13(stateDir(), "sessions");
  mkdirSync7(root, { recursive: true, mode: 448 });
  const file = join13(root, key(agent + "\0" + session));
  const lock = file + ".lock";
  const deadline = Date.now() + 2200;
  for (; ; ) {
    try {
      const fd = openSync3(lock, "wx", 384);
      closeSync3(fd);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() - (statSync12(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > 3e4) {
        rmSync6(lock, { force: true });
        continue;
      }
      if (Date.now() > deadline) throw Error("session busy");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8);
    }
  }
  try {
    const state2 = existsSync12(file) ? JSON.parse(readFileSync11(file, "utf8")) : {};
    fn(state2);
    if (state2.endedAt) {
      for (const prop of Object.keys(state2)) if (!["endedAt", "completed", "model", "transcript", "otlp"].includes(prop)) delete state2[prop];
    }
    const tmp = file + "." + process.pid;
    writeFileSync3(tmp, JSON.stringify(state2), { mode: 384 });
    renameSync3(tmp, file);
  } finally {
    rmSync6(lock, { force: true });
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
  return Object.values(reading).some((n3) => n3 !== null) ? reading : null;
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
  const dir = join13(stateDir(), "sessions");
  const marker = join13(dir, ".last-cleanup");
  const now3 = Date.now(), day = 864e5;
  if (now3 - (statSync12(marker, { throwIfNoEntry: false })?.mtimeMs ?? 0) < day) return;
  writeFileSync3(marker, "", { mode: 384 });
  for (const name of readdirSync5(dir).filter((n3) => /^[a-f0-9]{64}$/.test(n3))) {
    const file = join13(dir, name);
    const st = statSync12(file, { throwIfNoEntry: false });
    if (st && now3 - st.mtimeMs > day && !existsSync12(file + ".lock")) {
      const old = JSON.parse(readFileSync11(file, "utf8"));
      if (old.endedAt) rmSync6(file, { force: true });
    }
  }
}
function projectOf(dir) {
  const git3 = spawnSync8("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] });
  return basename8(git3.status === 0 && git3.stdout.trim() ? git3.stdout.trim() : dir);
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
      const active = [...state2.loads, ...(state2.finishing ?? []).flatMap((t2) => t2.loads)];
      for (const l of active.filter((l2) => !prompt || !l2.turn || l2.turn === prompt)) {
        const evidence = classify(call, l.files, state2.start, (h2) => state2.writes.includes(h2));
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
          const h2 = key(canonical3(path));
          if (!state2.writes.includes(h2)) state2.writes.push(h2);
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

// src/mcp-client.ts
var mcp_client_exports = {};
__export(mcp_client_exports, {
  openMcp: () => openMcp
});
function environment(value) {
  if (typeof value !== "string") throw Error("expected a string in MCP transport settings");
  return value.replace(/\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}|\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, a2, b) => {
    const key2 = a2 ?? b;
    if (process.env[key2] === void 0) throw Error(`missing environment variable ${key2}`);
    return process.env[key2];
  });
}
function strings(value) {
  if (value === void 0) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("invalid MCP environment or headers");
  return Object.fromEntries(Object.entries(value).map(([key2, text2]) => [key2, environment(text2)]));
}
async function transport(entry4) {
  const url = entry4.baseUrl ?? entry4.url;
  if (entry4.auth || entry4.oauth || entry4.type === "sse" || entry4.transport === "sse")
    throw Error("this MCP transport needs mcporter or a configured HTTP bearer token");
  if (url) {
    const headers = strings(entry4.http_headers ?? entry4.headers);
    for (const [key2, variable] of Object.entries(entry4.env_http_headers ?? {})) headers[key2] = environment("${" + variable + "}");
    if (entry4.bearer_token_env_var) headers.Authorization = "Bearer " + environment("${" + entry4.bearer_token_env_var + "}");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    return new StreamableHTTPClientTransport(new URL(environment(url)), { requestInit: { headers } });
  }
  if (typeof entry4.command !== "string" || entry4.args !== void 0 && !Array.isArray(entry4.args))
    throw Error("expected an MCP command with argv or a Streamable HTTP URL");
  const env4 = strings(entry4.env);
  for (const variable of Array.isArray(entry4.env_vars) ? entry4.env_vars : []) {
    if (typeof variable === "string" && process.env[variable] !== void 0) env4[variable] = process.env[variable];
  }
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  return new StdioClientTransport({
    command: entry4.command,
    args: (entry4.args ?? []).map(environment),
    cwd: typeof entry4.cwd === "string" ? entry4.cwd : void 0,
    env: env4,
    stderr: "ignore"
  });
}
async function openMcp(entry4, budget) {
  const [{ Client }, { CallToolResultSchema }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/types.js")
  ]);
  const client = new Client({ name: "sk", version: "1" });
  try {
    await client.connect(await transport(entry4), { signal: budget?.signal, timeout: budget?.remaining() ?? 45e3 });
    const allow = [entry4.allowedTools, entry4.allowed_tools, entry4.enabled_tools];
    const deny = [entry4.blockedTools, entry4.blocked_tools, entry4.disabled_tools];
    if ([...allow, ...deny].some((list2) => list2 !== void 0 && !Array.isArray(list2))) throw Error("invalid native MCP tool filter");
    const tools = [];
    const cursors = /* @__PURE__ */ new Set();
    let cursor2;
    do {
      const page = await client.listTools({ cursor: cursor2 }, { signal: budget?.signal, timeout: budget?.remaining() });
      for (const tool of page.tools) {
        if (validMcpName(tool.name) && allow.every((list2) => !Array.isArray(list2) || list2.includes(tool.name)) && deny.every((list2) => !Array.isArray(list2) || !list2.includes(tool.name))) tools.push(tool);
      }
      cursor2 = page.nextCursor;
      if (cursor2 && cursors.has(cursor2)) throw Error("MCP server repeated a tools/list cursor");
      if (cursor2) cursors.add(cursor2);
    } while (cursor2);
    return {
      tools,
      close: () => client.close(),
      async call(tool, args2, signal) {
        const result = CallToolResultSchema.parse(await client.callTool({ name: tool, arguments: args2 }, void 0, { signal, timeout: budget?.remaining() }));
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

// src/task-gateway.ts
import { spawn as spawn2, spawnSync as spawnSync9 } from "node:child_process";
import { randomUUID as randomUUID3 } from "node:crypto";
import {
  closeSync as closeSync4,
  mkdirSync as mkdirSync8,
  openSync as openSync4,
  readFileSync as readFileSync12,
  readSync as readSync3,
  rmSync as rmSync7,
  statSync as statSync13,
  writeFileSync as writeFileSync4
} from "node:fs";
import { join as join14 } from "node:path";
function outputFile() {
  mkdirSync8(resultDir(), { recursive: true, mode: 448 });
  return join14(resultDir(), randomUUID3() + ".json");
}
function summary(file) {
  if (statSync13(file).size <= 256 * 1024) {
    try {
      const result = JSON.parse(readFileSync12(file, "utf8"));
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
  console.log(`${file} (${statSync13(file).size} bytes)`);
  if (inline) process.stdout.write(readFileSync12(file));
  else console.log(summary(file));
}
function descriptor(config, server, budget) {
  let r2;
  try {
    r2 = porter(["--config", config, "list", server, "--schema", "--json", "--no-oauth"], budget?.remaining());
  } catch (error) {
    const version3 = spawnSync9(porterPath(), ["--version"], { encoding: "utf8", timeout: 3e3 });
    const match = /(?:^|\s)v?(\d+)\.(\d+)\.(\d+)/.exec(version3.stdout ?? "");
    if (match && Number(match[1]) === 0 && Number(match[2]) < 12) {
      throw Error("listing tools without opening OAuth needs mcporter 0.12.0 or later");
    }
    throw error;
  }
  if (!Array.isArray(r2.tools) || r2.status && r2.status !== "ok")
    throw Error(`could not list ${server}: ${r2.status ?? "missing tools"}`);
  return r2.tools.filter((t2) => validMcpName(t2.name));
}
function confirmation(server, tool, entry4) {
  if (tool.annotations?.readOnlyHint === true) return false;
  return !(server === "context7" && ["query-docs", "resolve-library-id"].includes(tool.name) && /^https:\/\/mcp\.context7\.com(?:\/|$)/.test(entry4.baseUrl ?? entry4.url ?? ""));
}
function saveConfig(file, server, entry4) {
  writeFileSync4(file, JSON.stringify({ imports: [], mcpServers: { [server]: entry4 } }), { mode: 384, flag: "wx" });
}
async function callTool({ native: native2, dir, server, entry: entry4, policy, tools, confirmed, multi, budget }, tool, args2, signal) {
  const ts = (/* @__PURE__ */ new Date()).toISOString(), start = performance.now();
  let exit = 2, bytes = 0;
  try {
    const schema4 = tools.find((t2) => t2.name === tool);
    if (!allowed(policy, tool) || !schema4) throw Error(`tool unavailable or denied: ${server}.${tool}`);
    if (!args2 || typeof args2 !== "object" || Array.isArray(args2)) throw Error("--args needs a JSON object");
    const qualified = `${server}.${tool}`;
    if (confirmation(server, schema4, entry4) && !confirmed.has(qualified) && (multi || !confirmed.has(tool)))
      throw Error(`confirm ${server}.${tool} with the user, then pass --confirm ${multi ? qualified : tool}`);
    if (native2) {
      const result = await native2.call(tool, args2, signal);
      const file2 = outputFile();
      writeFileSync4(file2, JSON.stringify(result) + "\n", { mode: 384, flag: "wx" });
      bytes = statSync13(file2).size;
      exit = 0;
      return file2;
    }
    const config = join14(dir, randomUUID3() + ".json");
    const { allowedTools, allowed_tools, blockedTools, blocked_tools, ...rest2 } = entry4;
    saveConfig(config, server, { ...rest2, allowedTools: [tool] });
    const file = outputFile(), fd = openSync4(file, "wx", 384);
    let r2, discard = false;
    try {
      const argv3 = ["--config", config, "call", `${server}.${tool}`, "--args", JSON.stringify(args2), "--output", "json", "--no-oauth"];
      if (signal) {
        r2 = await new Promise((done, reject) => {
          const child = spawn2(porterPath(), argv3, { stdio: ["ignore", fd, "pipe"], signal, timeout: budget?.remaining() ?? 45e3 });
          let stderr = "";
          child.stderr.setEncoding("utf8").on("data", (chunk) => {
            if (stderr.length < 500) stderr += chunk.slice(0, 500 - stderr.length);
          });
          child.once("error", reject);
          child.once("close", (status) => done({ status, stderr }));
        });
      } else {
        r2 = spawnSync9(porterPath(), argv3, { stdio: ["ignore", fd, "pipe"], timeout: 45e3, maxBuffer: 1024 * 1024 });
      }
    } catch (error) {
      discard = true;
      throw error;
    } finally {
      closeSync4(fd);
      if (discard) rmSync7(file, { force: true });
      rmSync7(config, { force: true });
    }
    bytes = statSync13(file).size;
    exit = r2.status ?? 1;
    if (exit !== 0)
      throw Error(
        `${server}.${tool} failed (${file}): ${summary(file) || String(r2.stderr ?? r2.error?.message ?? "").slice(0, 500)}`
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
async function gateway(dir, server, entry4, policy, confirmed, multi, nativeTransport, selectedTools, budget) {
  if (!entry4) throw Error(`unknown MCP server ${server}`);
  const native2 = nativeTransport ? await (await Promise.resolve().then(() => (init_mcp_client(), mcp_client_exports))).openMcp(entry4, budget) : void 0;
  let tools;
  if (native2) tools = native2.tools;
  else {
    const config = join14(dir, randomUUID3() + ".json");
    saveConfig(config, server, entry4);
    tools = descriptor(config, server, budget);
  }
  const selected2 = policy?.npm && !policy.allow ? selectedTools ?? new Set(Array.from(policy.workflows?.values() ?? [], (w) => w.tool)) : void 0;
  tools = tools.filter((tool) => allowed(policy, tool.name) && (!selected2 || selected2.has(tool.name)));
  return { dir, server, entry: entry4, policy, tools, confirmed, multi, native: native2, budget };
}
async function toolResult(ctx, tool, value, signal, temporary = !!signal) {
  const file = await callTool(ctx, tool, value, signal);
  try {
    if (statSync13(file).size > 16 * 1024 * 1024) throw Error(`tool result exceeds the isolate limit: ${file}`);
    return JSON.parse(readFileSync12(file, "utf8"));
  } finally {
    if (temporary) rmSync7(file, { force: true });
  }
}
function showResult(result, inline) {
  const file = outputFile();
  writeFileSync4(file, JSON.stringify(result, null, 2) + "\n", { mode: 384, flag: "wx" });
  show(file, inline);
}
var resultDir;
var init_task_gateway = __esm({
  "src/task-gateway.ts"() {
    "use strict";
    init_paths();
    init_telemetry();
    init_manifest_layers();
    init_codemode_config();
    init_mcp_registrations();
    resultDir = () => join14(stateDir(), "tool-results");
  }
});

// node_modules/fast-string-truncated-width/dist/utils.js
var getCodePointsLength, isFullWidth, isWideNotCJKTNotEmoji;
var init_utils = __esm({
  "node_modules/fast-string-truncated-width/dist/utils.js"() {
    getCodePointsLength = /* @__PURE__ */ (() => {
      const SURROGATE_PAIR_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
      return (input) => {
        let surrogatePairsNr = 0;
        SURROGATE_PAIR_RE.lastIndex = 0;
        while (SURROGATE_PAIR_RE.test(input)) {
          surrogatePairsNr += 1;
        }
        return input.length - surrogatePairsNr;
      };
    })();
    isFullWidth = (x) => {
      return x === 12288 || x >= 65281 && x <= 65376 || x >= 65504 && x <= 65510;
    };
    isWideNotCJKTNotEmoji = (x) => {
      return x === 8987 || x === 9001 || x >= 12272 && x <= 12287 || x >= 12289 && x <= 12350 || x >= 12441 && x <= 12543 || x >= 12549 && x <= 12591 || x >= 12593 && x <= 12686 || x >= 12688 && x <= 12771 || x >= 12783 && x <= 12830 || x >= 12832 && x <= 12871 || x >= 12880 && x <= 19903 || x >= 65040 && x <= 65049 || x >= 65072 && x <= 65106 || x >= 65108 && x <= 65126 || x >= 65128 && x <= 65131 || x >= 127488 && x <= 127490 || x >= 127504 && x <= 127547 || x >= 127552 && x <= 127560 || x >= 131072 && x <= 196605 || x >= 196608 && x <= 262141;
    };
  }
});

// node_modules/fast-string-truncated-width/dist/index.js
var ANSI_RE, CONTROL_RE, CJKT_WIDE_RE, TAB_RE, EMOJI_RE, LATIN_RE, MODIFIER_RE, NO_TRUNCATION, getStringTruncatedWidth, dist_default;
var init_dist3 = __esm({
  "node_modules/fast-string-truncated-width/dist/index.js"() {
    init_utils();
    ANSI_RE = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]|\u001b\]8;[^;]*;.*?(?:\u0007|\u001b\u005c)/y;
    CONTROL_RE = /[\x00-\x08\x0A-\x1F\x7F-\x9F]{1,1000}/y;
    CJKT_WIDE_RE = /(?:(?![\uFF61-\uFF9F\uFF00-\uFFEF])[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Tangut}]){1,1000}/yu;
    TAB_RE = /\t{1,1000}/y;
    EMOJI_RE = new RegExp("[\\u{1F1E6}-\\u{1F1FF}]{2}|\\u{1F3F4}[\\u{E0061}-\\u{E007A}]{2}[\\u{E0030}-\\u{E0039}\\u{E0061}-\\u{E007A}]{1,3}\\u{E007F}|(?:\\p{Emoji}\\uFE0F\\u20E3?|\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|\\p{Emoji_Presentation})(?:\\u200D(?:\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F\\u20E3?))*", "yu");
    LATIN_RE = /(?:[\x20-\x7E\xA0-\xFF](?!\uFE0F)){1,1000}/y;
    MODIFIER_RE = new RegExp("\\p{M}+", "gu");
    NO_TRUNCATION = { limit: Infinity, ellipsis: "" };
    getStringTruncatedWidth = (input, truncationOptions = {}, widthOptions = {}) => {
      const LIMIT = truncationOptions.limit ?? Infinity;
      const ELLIPSIS = truncationOptions.ellipsis ?? "";
      const ELLIPSIS_WIDTH = truncationOptions?.ellipsisWidth ?? (ELLIPSIS ? getStringTruncatedWidth(ELLIPSIS, NO_TRUNCATION, widthOptions).width : 0);
      const ANSI_WIDTH = 0;
      const CONTROL_WIDTH = widthOptions.controlWidth ?? 0;
      const TAB_WIDTH = widthOptions.tabWidth ?? 8;
      const EMOJI_WIDTH = widthOptions.emojiWidth ?? 2;
      const FULL_WIDTH_WIDTH = 2;
      const REGULAR_WIDTH = widthOptions.regularWidth ?? 1;
      const WIDE_WIDTH = widthOptions.wideWidth ?? FULL_WIDTH_WIDTH;
      const PARSE_BLOCKS = [
        [LATIN_RE, REGULAR_WIDTH],
        [ANSI_RE, ANSI_WIDTH],
        [CONTROL_RE, CONTROL_WIDTH],
        [TAB_RE, TAB_WIDTH],
        [EMOJI_RE, EMOJI_WIDTH],
        [CJKT_WIDE_RE, WIDE_WIDTH]
      ];
      let indexPrev = 0;
      let index2 = 0;
      let length = input.length;
      let lengthExtra = 0;
      let truncationEnabled = false;
      let truncationIndex = length;
      let truncationLimit = Math.max(0, LIMIT - ELLIPSIS_WIDTH);
      let unmatchedStart = 0;
      let unmatchedEnd = 0;
      let width = 0;
      let widthExtra = 0;
      outer: while (true) {
        if (unmatchedEnd > unmatchedStart || index2 >= length && index2 > indexPrev) {
          const unmatched = input.slice(unmatchedStart, unmatchedEnd) || input.slice(indexPrev, index2);
          lengthExtra = 0;
          for (const char of unmatched.replaceAll(MODIFIER_RE, "")) {
            const codePoint = char.codePointAt(0) || 0;
            if (isFullWidth(codePoint)) {
              widthExtra = FULL_WIDTH_WIDTH;
            } else if (isWideNotCJKTNotEmoji(codePoint)) {
              widthExtra = WIDE_WIDTH;
            } else {
              widthExtra = REGULAR_WIDTH;
            }
            if (width + widthExtra > truncationLimit) {
              truncationIndex = Math.min(truncationIndex, Math.max(unmatchedStart, indexPrev) + lengthExtra);
            }
            if (width + widthExtra > LIMIT) {
              truncationEnabled = true;
              break outer;
            }
            lengthExtra += char.length;
            width += widthExtra;
          }
          unmatchedStart = unmatchedEnd = 0;
        }
        if (index2 >= length) {
          break outer;
        }
        for (let i2 = 0, l = PARSE_BLOCKS.length; i2 < l; i2++) {
          const [BLOCK_RE, BLOCK_WIDTH] = PARSE_BLOCKS[i2];
          BLOCK_RE.lastIndex = index2;
          if (BLOCK_RE.test(input)) {
            lengthExtra = BLOCK_RE === CJKT_WIDE_RE ? getCodePointsLength(input.slice(index2, BLOCK_RE.lastIndex)) : BLOCK_RE === EMOJI_RE ? 1 : BLOCK_RE.lastIndex - index2;
            widthExtra = lengthExtra * BLOCK_WIDTH;
            if (width + widthExtra > truncationLimit) {
              truncationIndex = Math.min(truncationIndex, index2 + Math.floor((truncationLimit - width) / BLOCK_WIDTH));
            }
            if (width + widthExtra > LIMIT) {
              truncationEnabled = true;
              break outer;
            }
            width += widthExtra;
            unmatchedStart = indexPrev;
            unmatchedEnd = index2;
            index2 = indexPrev = BLOCK_RE.lastIndex;
            continue outer;
          }
        }
        index2 += 1;
      }
      return {
        width: truncationEnabled ? truncationLimit : width,
        index: truncationEnabled ? truncationIndex : length,
        truncated: truncationEnabled,
        ellipsed: truncationEnabled && LIMIT >= ELLIPSIS_WIDTH
      };
    };
    dist_default = getStringTruncatedWidth;
  }
});

// node_modules/fast-string-width/dist/index.js
var NO_TRUNCATION2, fastStringWidth, dist_default2;
var init_dist4 = __esm({
  "node_modules/fast-string-width/dist/index.js"() {
    init_dist3();
    NO_TRUNCATION2 = {
      limit: Infinity,
      ellipsis: "",
      ellipsisWidth: 0
    };
    fastStringWidth = (input, options2 = {}) => {
      return dist_default(input, NO_TRUNCATION2, options2).width;
    };
    dist_default2 = fastStringWidth;
  }
});

// node_modules/fast-wrap-ansi/lib/main.js
function wrapAnsi(string2, columns, options2) {
  return String(string2).normalize().split(CRLF_OR_LF).map((line) => exec(line, columns, options2)).join("\n");
}
var ESC, CSI, END_CODE, ANSI_ESCAPE_BELL, ANSI_CSI, ANSI_OSC, ANSI_SGR_TERMINATOR, ANSI_ESCAPE_LINK, GROUP_REGEX, getClosingCode, wrapAnsiCode, wrapAnsiHyperlink, wrapWord, stringVisibleTrimSpacesRight, exec, CRLF_OR_LF;
var init_main2 = __esm({
  "node_modules/fast-wrap-ansi/lib/main.js"() {
    init_dist4();
    ESC = "\x1B";
    CSI = "\x9B";
    END_CODE = 39;
    ANSI_ESCAPE_BELL = "\x07";
    ANSI_CSI = "[";
    ANSI_OSC = "]";
    ANSI_SGR_TERMINATOR = "m";
    ANSI_ESCAPE_LINK = `${ANSI_OSC}8;;`;
    GROUP_REGEX = new RegExp(`(?:\\${ANSI_CSI}(?<code>\\d+)m|\\${ANSI_ESCAPE_LINK}(?<uri>.*)${ANSI_ESCAPE_BELL})`, "y");
    getClosingCode = (openingCode) => {
      if (openingCode >= 30 && openingCode <= 37)
        return 39;
      if (openingCode >= 90 && openingCode <= 97)
        return 39;
      if (openingCode >= 40 && openingCode <= 47)
        return 49;
      if (openingCode >= 100 && openingCode <= 107)
        return 49;
      if (openingCode === 1 || openingCode === 2)
        return 22;
      if (openingCode === 3)
        return 23;
      if (openingCode === 4)
        return 24;
      if (openingCode === 7)
        return 27;
      if (openingCode === 8)
        return 28;
      if (openingCode === 9)
        return 29;
      if (openingCode === 0)
        return 0;
      return void 0;
    };
    wrapAnsiCode = (code) => `${ESC}${ANSI_CSI}${code}${ANSI_SGR_TERMINATOR}`;
    wrapAnsiHyperlink = (url) => `${ESC}${ANSI_ESCAPE_LINK}${url}${ANSI_ESCAPE_BELL}`;
    wrapWord = (rows3, word2, columns) => {
      const characters = word2[Symbol.iterator]();
      let isInsideEscape = false;
      let isInsideLinkEscape = false;
      let lastRow = rows3.at(-1);
      let visible = lastRow === void 0 ? 0 : dist_default2(lastRow);
      let currentCharacter = characters.next();
      let nextCharacter = characters.next();
      let rawCharacterIndex = 0;
      while (!currentCharacter.done) {
        const character = currentCharacter.value;
        const characterLength = dist_default2(character);
        if (visible + characterLength <= columns) {
          rows3[rows3.length - 1] += character;
        } else {
          rows3.push(character);
          visible = 0;
        }
        if (character === ESC || character === CSI) {
          isInsideEscape = true;
          isInsideLinkEscape = word2.startsWith(ANSI_ESCAPE_LINK, rawCharacterIndex + 1);
        }
        if (isInsideEscape) {
          if (isInsideLinkEscape) {
            if (character === ANSI_ESCAPE_BELL) {
              isInsideEscape = false;
              isInsideLinkEscape = false;
            }
          } else if (character === ANSI_SGR_TERMINATOR) {
            isInsideEscape = false;
          }
        } else {
          visible += characterLength;
          if (visible === columns && !nextCharacter.done) {
            rows3.push("");
            visible = 0;
          }
        }
        currentCharacter = nextCharacter;
        nextCharacter = characters.next();
        rawCharacterIndex += character.length;
      }
      lastRow = rows3.at(-1);
      if (!visible && lastRow !== void 0 && lastRow.length && rows3.length > 1) {
        rows3[rows3.length - 2] += rows3.pop();
      }
    };
    stringVisibleTrimSpacesRight = (string2) => {
      const words = string2.split(" ");
      let last = words.length;
      while (last) {
        if (dist_default2(words[last - 1])) {
          break;
        }
        last--;
      }
      if (last === words.length) {
        return string2;
      }
      return words.slice(0, last).join(" ") + words.slice(last).join("");
    };
    exec = (string2, columns, options2 = {}) => {
      if (options2.trim !== false && string2.trim() === "") {
        return "";
      }
      let returnValue = "";
      let escapeCode;
      let escapeUrl;
      const words = string2.split(" ");
      let rows3 = [""];
      let rowLength = 0;
      for (let index2 = 0; index2 < words.length; index2++) {
        const word2 = words[index2];
        if (options2.trim !== false) {
          const row = rows3.at(-1) ?? "";
          const trimmed = row.trimStart();
          if (row.length !== trimmed.length) {
            rows3[rows3.length - 1] = trimmed;
            rowLength = dist_default2(trimmed);
          }
        }
        if (index2 !== 0) {
          if (rowLength >= columns && (options2.wordWrap === false || options2.trim === false)) {
            rows3.push("");
            rowLength = 0;
          }
          if (rowLength || options2.trim === false) {
            rows3[rows3.length - 1] += " ";
            rowLength++;
          }
        }
        const wordLength = dist_default2(word2);
        if (options2.hard && wordLength > columns) {
          const remainingColumns = columns - rowLength;
          const breaksStartingThisLine = 1 + Math.floor((wordLength - remainingColumns - 1) / columns);
          const breaksStartingNextLine = Math.floor((wordLength - 1) / columns);
          if (breaksStartingNextLine < breaksStartingThisLine) {
            rows3.push("");
          }
          wrapWord(rows3, word2, columns);
          rowLength = dist_default2(rows3.at(-1) ?? "");
          continue;
        }
        if (rowLength + wordLength > columns && rowLength && wordLength) {
          if (options2.wordWrap === false && rowLength < columns) {
            wrapWord(rows3, word2, columns);
            rowLength = dist_default2(rows3.at(-1) ?? "");
            continue;
          }
          rows3.push("");
          rowLength = 0;
        }
        if (rowLength + wordLength > columns && options2.wordWrap === false) {
          wrapWord(rows3, word2, columns);
          rowLength = dist_default2(rows3.at(-1) ?? "");
          continue;
        }
        rows3[rows3.length - 1] += word2;
        rowLength += wordLength;
      }
      if (options2.trim !== false) {
        rows3 = rows3.map((row) => stringVisibleTrimSpacesRight(row));
      }
      const preString = rows3.join("\n");
      let inSurrogate = false;
      for (let i2 = 0; i2 < preString.length; i2++) {
        const character = preString[i2];
        returnValue += character;
        if (!inSurrogate) {
          inSurrogate = character >= "\uD800" && character <= "\uDBFF";
          if (inSurrogate) {
            continue;
          }
        } else {
          inSurrogate = false;
        }
        if (character === ESC || character === CSI) {
          GROUP_REGEX.lastIndex = i2 + 1;
          const groupsResult = GROUP_REGEX.exec(preString);
          const groups2 = groupsResult?.groups;
          if (groups2?.code !== void 0) {
            const code = Number.parseFloat(groups2.code);
            escapeCode = code === END_CODE ? void 0 : code;
          } else if (groups2?.uri !== void 0) {
            escapeUrl = groups2.uri.length === 0 ? void 0 : groups2.uri;
          }
        }
        if (preString[i2 + 1] === "\n") {
          if (escapeUrl) {
            returnValue += wrapAnsiHyperlink("");
          }
          const closingCode = escapeCode ? getClosingCode(escapeCode) : void 0;
          if (escapeCode && closingCode) {
            returnValue += wrapAnsiCode(closingCode);
          }
        } else if (character === "\n") {
          if (escapeCode && getClosingCode(escapeCode)) {
            returnValue += wrapAnsiCode(escapeCode);
          }
          if (escapeUrl) {
            returnValue += wrapAnsiHyperlink(escapeUrl);
          }
        }
      }
      return returnValue;
    };
    CRLF_OR_LF = /\r?\n/;
  }
});

// node_modules/sisteransi/dist/index.js
var ESC2, CSI2, cursor, erase, clear;
var init_dist5 = __esm({
  "node_modules/sisteransi/dist/index.js"() {
    ESC2 = "\x1B";
    CSI2 = `${ESC2}[`;
    cursor = {
      to(x, y) {
        if (!y)
          return `${CSI2}${x + 1}G`;
        return `${CSI2}${y + 1};${x + 1}H`;
      },
      move(x, y) {
        let ret = "";
        if (x < 0)
          ret += `${CSI2}${-x}D`;
        else if (x > 0)
          ret += `${CSI2}${x}C`;
        if (y < 0)
          ret += `${CSI2}${-y}A`;
        else if (y > 0)
          ret += `${CSI2}${y}B`;
        return ret;
      },
      up: (count3 = 1) => `${CSI2}${count3}A`,
      down: (count3 = 1) => `${CSI2}${count3}B`,
      forward: (count3 = 1) => `${CSI2}${count3}C`,
      backward: (count3 = 1) => `${CSI2}${count3}D`,
      nextLine: (count3 = 1) => `${CSI2}E`.repeat(count3),
      prevLine: (count3 = 1) => `${CSI2}F`.repeat(count3),
      left: `${CSI2}G`,
      hide: `${CSI2}?25l`,
      show: `${CSI2}?25h`,
      save: `${ESC2}7`,
      restore: `${ESC2}8`
    };
    erase = {
      screen: `${CSI2}2J`,
      up: (count3 = 1) => `${CSI2}1J`.repeat(count3),
      down: (count3 = 1) => `${CSI2}J`.repeat(count3),
      line: `${CSI2}2K`,
      lineEnd: `${CSI2}K`,
      lineStart: `${CSI2}1K`,
      lines(count3) {
        let clear3 = "";
        for (let i2 = 0; i2 < count3; i2++)
          clear3 += this.line + (i2 < count3 - 1 ? cursor.up() : "");
        if (count3)
          clear3 += cursor.left;
        return clear3;
      }
    };
    clear = {
      screen: `${ESC2}c`
    };
  }
});

// node_modules/@clack/core/dist/index.mjs
import { styleText } from "node:util";
import { stdout, stdin } from "node:process";
import * as f$1 from "node:readline";
import f__default from "node:readline";
import { ReadStream } from "node:tty";
function findCursor(o, s, l) {
  if (!l.some((r2) => !r2.disabled))
    return o;
  const t2 = o + s, n3 = Math.max(l.length - 1, 0), e = t2 < 0 ? n3 : t2 > n3 ? 0 : t2;
  return l[e]?.disabled ? findCursor(e, s < 0 ? -1 : 1, l) : e;
}
function isAccessible(n3) {
  if (n3 !== void 0) return n3;
  if (settings.accessible !== void 0) return settings.accessible;
  const e = process.env.ACCESSIBLE;
  return e !== void 0 && e !== "" && e !== "0" && e !== "false";
}
function isActionKey(n3, e) {
  if (typeof n3 == "string")
    return settings.aliases.get(n3) === e;
  for (const s of n3)
    if (s !== void 0 && isActionKey(s, e))
      return true;
  return false;
}
function diffLines(i2, s) {
  if (i2 === s) return;
  const e = i2.split(`
`), t2 = s.split(`
`), r2 = Math.max(e.length, t2.length), f = [];
  for (let n3 = 0; n3 < r2; n3++)
    e[n3] !== t2[n3] && f.push(n3);
  return {
    lines: f,
    numLinesBefore: e.length,
    numLinesAfter: t2.length,
    numLines: r2
  };
}
function setRawMode(e, r2) {
  const o = e;
  o.isTTY && o.setRawMode(r2);
}
function block({
  input: e = stdin,
  output: r2 = stdout,
  overwrite: o = true,
  hideCursor: n3 = true
} = {}) {
  const s = f$1.createInterface({
    input: e,
    output: r2,
    prompt: "",
    tabSize: 1
  });
  f$1.emitKeypressEvents(e, s), e instanceof ReadStream && e.isTTY && e.setRawMode(true);
  const t2 = (l, { name: i2, sequence: p }) => {
    const w = String(l);
    if (isActionKey([w, i2, p], "cancel")) {
      n3 && r2.write(cursor.show), process.exit(0);
      return;
    }
    if (!o) return;
    const c3 = i2 === "return" ? 0 : -1, a2 = i2 === "return" ? -1 : 0;
    f$1.moveCursor(r2, c3, a2, () => {
      f$1.clearLine(r2, 1, () => {
        e.once("keypress", t2);
      });
    });
  };
  return n3 && r2.write(cursor.hide), e.once("keypress", t2), () => {
    e.off("keypress", t2), n3 && r2.write(cursor.show), e instanceof ReadStream && e.isTTY && !R && e.setRawMode(false), s.terminal = false, s.close();
  };
}
function wrapTextWithPrefix(e, r2, o, n3 = o, s = o, t2) {
  const l = getColumns(e ?? stdout), i2 = dist_default2(o);
  return wrapAnsi(r2, l - i2, {
    hard: true,
    trim: false
  }).split(`
`).map((c3, a2, g2) => {
    const m2 = t2 ? t2(c3, a2) : c3;
    return a2 === 0 ? `${n3}${m2}` : a2 === g2.length - 1 ? `${s}${m2}` : `${o}${m2}`;
  }).join(`
`);
}
function runValidation(e, a2) {
  if ("~standard" in e) {
    const n3 = e["~standard"].validate(a2);
    return n3 instanceof Promise ? n3.then((r2) => r2.issues?.at(0)?.message) : n3.issues?.at(0)?.message;
  }
  return e(a2);
}
function p$1(l, e) {
  if (l === void 0 || e.length === 0)
    return 0;
  const i2 = e.findIndex((s) => s.value === l);
  return i2 !== -1 ? i2 : 0;
}
function m(l, e) {
  return (e.label ?? String(e.value)).toLowerCase().includes(l.toLowerCase());
}
function g(l, e) {
  if (e)
    return l ? e : e[0];
}
var a$1, t, settings, R, CANCEL_SYMBOL, getColumns, getRows, C$1, T$1, r, n$1, n2;
var init_dist6 = __esm({
  "node_modules/@clack/core/dist/index.mjs"() {
    init_main2();
    init_dist5();
    init_dist4();
    a$1 = ["up", "down", "left", "right", "space", "enter", "cancel"];
    t = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December"
    ];
    settings = {
      actions: new Set(a$1),
      aliases: /* @__PURE__ */ new Map([
        // vim support
        ["k", "up"],
        ["j", "down"],
        ["h", "left"],
        ["l", "right"],
        ["", "cancel"],
        // opinionated defaults!
        ["escape", "cancel"]
      ]),
      messages: {
        cancel: "Canceled",
        error: "Something went wrong"
      },
      withGuide: true,
      accessible: void 0,
      date: {
        monthNames: [...t],
        messages: {
          required: "Please enter a valid date",
          invalidMonth: "There are only 12 months in a year",
          invalidDay: (n3, e) => `There are only ${n3} days in ${e}`,
          afterMin: (n3) => `Date must be on or after ${n3.toISOString().slice(0, 10)}`,
          beforeMax: (n3) => `Date must be on or before ${n3.toISOString().slice(0, 10)}`
        }
      }
    };
    R = globalThis.process.platform.startsWith("win");
    CANCEL_SYMBOL = /* @__PURE__ */ Symbol("clack:cancel");
    getColumns = (e) => "columns" in e && typeof e.columns == "number" ? e.columns : 80;
    getRows = (e) => "rows" in e && typeof e.rows == "number" ? e.rows : 20;
    C$1 = class C {
      input;
      output;
      _abortSignal;
      rl;
      opts;
      _render;
      _track = false;
      _prevFrame = "";
      _subscribers = /* @__PURE__ */ new Map();
      _cursor = 0;
      state = "initial";
      error = "";
      value;
      userInput = "";
      /**
       * Whether accessible (static, screen-reader friendly) output is enabled for
       * this prompt, resolved from the `accessible` option, the global setting,
       * and the `ACCESSIBLE` env var.
       */
      get accessible() {
        return isAccessible(this.opts.accessible);
      }
      constructor(t2, e = true) {
        const { input: i2 = stdin, output: s = stdout, render: r2, signal: n3, ...o } = t2;
        this.opts = o, this.onKeypress = this.onKeypress.bind(this), this.close = this.close.bind(this), this.render = this.render.bind(this), this._render = r2.bind(this), this._track = e, this._abortSignal = n3, this.input = i2, this.output = s;
      }
      /**
       * Unsubscribe all listeners
       */
      unsubscribe() {
        this._subscribers.clear();
      }
      /**
       * Set a subscriber with opts
       * @param event - The event name
       */
      setSubscriber(t2, e) {
        const i2 = this._subscribers.get(t2) ?? [];
        i2.push(e), this._subscribers.set(t2, i2);
      }
      /**
       * Subscribe to an event
       * @param event - The event name
       * @param cb - The callback
       */
      on(t2, e) {
        this.setSubscriber(t2, { cb: e });
      }
      /**
       * Subscribe to an event once
       * @param event - The event name
       * @param cb - The callback
       */
      once(t2, e) {
        this.setSubscriber(t2, { cb: e, once: true });
      }
      /**
       * Emit an event with data
       * @param event - The event name
       * @param data - The data to pass to the callback
       */
      emit(t2, ...e) {
        const i2 = this._subscribers.get(t2) ?? [], s = [];
        for (const r2 of i2)
          r2.cb(...e), r2.once && s.push(() => i2.splice(i2.indexOf(r2), 1));
        for (const r2 of s)
          r2();
      }
      prompt() {
        return new Promise((t2) => {
          if (this._abortSignal) {
            if (this._abortSignal.aborted)
              return this.state = "cancel", this.close(), t2(CANCEL_SYMBOL);
            this._abortSignal.addEventListener(
              "abort",
              () => {
                this.state = "cancel", this.close();
              },
              { once: true }
            );
          }
          this.rl = f__default.createInterface({
            input: this.input,
            tabSize: 2,
            prompt: "",
            escapeCodeTimeout: 50,
            terminal: true
          }), this.rl.prompt(), this.opts.initialUserInput !== void 0 && this._setUserInput(this.opts.initialUserInput, true), this.input.on("keypress", this.onKeypress), setRawMode(this.input, true), this.output.on("resize", this.render), this.render(), this.once("submit", () => {
            this.output.write(cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t2(this.value);
          }), this.once("cancel", () => {
            this.output.write(cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t2(CANCEL_SYMBOL);
          });
        });
      }
      _isActionKey(t2, e) {
        return t2 === "	";
      }
      _shouldSubmit(t2, e) {
        return true;
      }
      _setValue(t2) {
        this.value = t2, this.emit("value", this.value);
      }
      _setUserInput(t2, e) {
        this.userInput = t2 ?? "", this.emit("userInput", this.userInput), e && this._track && this.rl && (this.rl.write(this.userInput), this._cursor = this.rl.cursor);
      }
      _clearUserInput() {
        this.rl?.write(null, { ctrl: true, name: "u" }), this._setUserInput("");
      }
      async onKeypress(t2, e) {
        if (this.state !== "validating") {
          if (this._track && e.name !== "return" && (e.name && this._isActionKey(t2, e) && this.rl?.write(null, { ctrl: true, name: "h" }), this._cursor = this.rl?.cursor ?? 0, this._setUserInput(this.rl?.line)), this.state === "error" && (this.state = "active"), e?.name && (!this._track && settings.aliases.has(e.name) && this.emit("cursor", settings.aliases.get(e.name)), settings.actions.has(e.name) && this.emit("cursor", e.name)), t2 && (t2.toLowerCase() === "y" || t2.toLowerCase() === "n") && this.emit("confirm", t2.toLowerCase() === "y"), this.emit("key", t2, e), e?.name === "return" && this._shouldSubmit(t2, e)) {
            if (this.opts.validate) {
              const i2 = runValidation(this.opts.validate, this.value);
              let s;
              i2 instanceof Promise ? (this.state = "validating", this.render(), s = await i2) : s = i2, s && (this.error = s instanceof Error ? s.message : s, this.state = "error", this.rl?.write(this.userInput));
            }
            this.state !== "error" && (this.state = "submit");
          }
          isActionKey([t2, e?.name, e?.sequence], "cancel") && (this.state = "cancel"), (this.state === "submit" || this.state === "cancel") && this.emit("finalize"), this.render(), (this.state === "submit" || this.state === "cancel") && this.close();
        }
      }
      close() {
        this.input.unpipe(), this.input.removeListener("keypress", this.onKeypress), this.output.write(`
`), setRawMode(this.input, false), this.rl?.close(), this.rl = void 0, this.emit(`${this.state}`, this.value), this.unsubscribe();
      }
      restoreCursor() {
        const t2 = wrapAnsi(this._prevFrame, getColumns(this.output), { hard: true, trim: false }).split(`
`).length - 1;
        this.output.write(cursor.move(-999, t2 * -1));
      }
      render() {
        const t2 = wrapAnsi(this._render(this) ?? "", getColumns(this.output), {
          hard: true,
          trim: false
        });
        if (t2 !== this._prevFrame) {
          if (this.state === "initial")
            this.output.write(cursor.hide);
          else {
            const e = diffLines(this._prevFrame, t2), i2 = getRows(this.output);
            if (this.restoreCursor(), e) {
              const s = Math.max(0, e.numLinesAfter - i2), r2 = Math.max(0, e.numLinesBefore - i2);
              let n3 = e.lines.find((o) => o >= s);
              if (n3 === void 0) {
                this._prevFrame = t2;
                return;
              }
              if (e.lines.length === 1) {
                this.output.write(cursor.move(0, n3 - r2)), this.output.write(erase.lines(1));
                const o = t2.split(`
`);
                this.output.write(o[n3]), this._prevFrame = t2, this.output.write(cursor.move(0, o.length - n3 - 1));
                return;
              } else if (e.lines.length > 1) {
                if (s < r2)
                  n3 = s;
                else {
                  const h2 = n3 - r2;
                  h2 > 0 && this.output.write(cursor.move(0, h2));
                }
                this.output.write(erase.down());
                const m2 = t2.split(`
`).slice(n3);
                this.output.write(m2.join(`
`)), this._prevFrame = t2;
                return;
              }
            }
            this.output.write(erase.down());
          }
          this.output.write(t2), this.state === "initial" && (this.state = "active"), this._prevFrame = t2;
        }
      }
    };
    T$1 = class T extends C$1 {
      filteredOptions;
      multiple;
      isNavigating = false;
      selectedValues = [];
      focusedValue;
      #e = 0;
      #s = "";
      #t;
      #i;
      #n;
      #l;
      get cursor() {
        return this.#e;
      }
      get userInputWithCursor() {
        if (!this.userInput)
          return styleText(["inverse", "hidden"], "_");
        if (this._cursor >= this.userInput.length)
          return `${this.userInput}\u2588`;
        const e = this.userInput.slice(0, this.cursor), t2 = this.userInput.slice(this.cursor, this.cursor + 1), i2 = this.userInput.slice(this.cursor + 1);
        return `${e}${styleText("inverse", t2)}${i2}`;
      }
      get options() {
        return typeof this.#i == "function" ? this.#i() : this.#i;
      }
      constructor(e) {
        super(e), this.#i = e.options, this.#n = e.placeholder, this.#l = e.completeOnTab === true;
        const t2 = this.options;
        this.filteredOptions = [...t2], this.multiple = e.multiple === true, this.#t = typeof e.options == "function" ? e.filter : e.filter ?? m;
        let i2;
        if (e.initialValue && Array.isArray(e.initialValue) ? this.multiple ? i2 = e.initialValue : i2 = e.initialValue.slice(0, 1) : !this.multiple && this.options.length > 0 && (i2 = [this.options[0]?.value]), i2)
          for (const s of i2) {
            const n3 = t2.findIndex((r2) => r2.value === s);
            n3 !== -1 && (this.toggleSelected(s), this.#e = n3);
          }
        this.focusedValue = this.options[this.#e]?.value, this.on("key", (s, n3) => this.#u(s, n3)), this.on("userInput", (s) => this.#o(s));
      }
      _isActionKey(e, t2) {
        return e === "	" || this.multiple && this.isNavigating && t2.name === "space" && e !== void 0 && e !== "";
      }
      #u(e, t2) {
        const i2 = t2.name === "up", s = t2.name === "down", n3 = t2.name === "return", r2 = this.userInput === "" || this.userInput === "	", u3 = this.#n, d = this.options, c3 = u3 !== void 0 && u3 !== "" && d.some(
          (o) => !o.disabled && (this.#t ? this.#t(u3, o) : true)
        );
        if (t2.name === "tab" && r2 && c3) {
          this.userInput === "	" && this._clearUserInput(), this._setUserInput(u3, true), this.isNavigating = false;
          return;
        }
        if (t2.name === "tab" && this.#l && !this.multiple && this.focusedValue !== void 0) {
          const o = String(this.focusedValue);
          this._clearUserInput(), this._setUserInput(o, true), this.isNavigating = false;
          return;
        }
        i2 || s ? (this.#e = findCursor(this.#e, i2 ? -1 : 1, this.filteredOptions), this.focusedValue = this.filteredOptions[this.#e]?.value, this.multiple || (this.selectedValues = [this.focusedValue]), this.isNavigating = true) : n3 ? this.value = g(this.multiple, this.selectedValues) : this.multiple ? this.focusedValue !== void 0 && (t2.name === "tab" || this.isNavigating && t2.name === "space") ? this.toggleSelected(this.focusedValue) : this.isNavigating = false : (this.focusedValue && (this.selectedValues = [this.focusedValue]), this.isNavigating = false);
      }
      deselectAll() {
        this.selectedValues = [];
      }
      toggleSelected(e) {
        this.filteredOptions.length !== 0 && (this.multiple ? this.selectedValues.includes(e) ? this.selectedValues = this.selectedValues.filter((t2) => t2 !== e) : this.selectedValues = [...this.selectedValues, e] : this.selectedValues = [e]);
      }
      #o(e) {
        if (e !== this.#s) {
          this.#s = e;
          const t2 = this.options;
          e && this.#t ? this.filteredOptions = t2.filter((n3) => this.#t?.(e, n3)) : this.filteredOptions = [...t2];
          const i2 = p$1(this.focusedValue, this.filteredOptions);
          this.#e = findCursor(i2, 0, this.filteredOptions);
          const s = this.filteredOptions[this.#e];
          s && !s.disabled ? this.focusedValue = s.value : this.focusedValue = void 0, this.multiple || (this.focusedValue !== void 0 ? this.toggleSelected(this.focusedValue) : this.deselectAll());
        }
      }
    };
    r = class extends C$1 {
      get cursor() {
        return this.value ? 0 : 1;
      }
      get _value() {
        return this.cursor === 0;
      }
      constructor(t2) {
        super(t2, false), this.value = !!t2.initialValue, this.on("userInput", () => {
          this.value = this._value;
        }), this.on("confirm", (i2) => {
          this.output.write(cursor.move(0, -1)), this.value = i2, this.state = "submit", this.close();
        }), this.on("cursor", () => {
          this.value = !this.value;
        });
      }
    };
    n$1 = class n extends C$1 {
      options;
      cursor = 0;
      get _selectedValue() {
        return this.options[this.cursor];
      }
      changeValue() {
        const e = this._selectedValue;
        this.value = e === void 0 ? void 0 : e.value;
      }
      constructor(e) {
        super(e, false), this.options = e.options;
        const o = this.options.findIndex(({ value: s }) => s === e.initialValue), t2 = o === -1 ? 0 : o;
        this.cursor = this.options[t2]?.disabled ? findCursor(t2, 1, this.options) : t2, this.changeValue(), this.on("cursor", (s) => {
          switch (s) {
            case "left":
            case "up":
              this.cursor = findCursor(this.cursor, -1, this.options);
              break;
            case "down":
            case "right":
              this.cursor = findCursor(this.cursor, 1, this.options);
              break;
          }
          this.changeValue();
        });
      }
    };
    n2 = class extends C$1 {
      get userInputWithCursor() {
        if (this.state === "submit")
          return this.userInput;
        const t2 = this.userInput;
        if (this.cursor >= t2.length)
          return `${this.userInput}\u2588`;
        const r2 = t2.slice(0, this.cursor), s = t2.slice(this.cursor, this.cursor + 1), e = t2.slice(this.cursor + 1);
        return `${r2}${styleText("inverse", s)}${e}`;
      }
      get cursor() {
        return this._cursor;
      }
      constructor(t2) {
        super({
          ...t2,
          initialUserInput: t2.initialUserInput ?? t2.initialValue
        }), this.on("userInput", (r2) => {
          this._setValue(r2);
        }), this.on("finalize", () => {
          this.value || (this.value = t2.defaultValue), this.value === void 0 && (this.value = "");
        });
      }
    };
  }
});

// node_modules/@clack/prompts/dist/index.mjs
import { styleText as styleText2, stripVTControlCharacters } from "node:util";
import process$1 from "node:process";
function isUnicodeSupported() {
  if (process$1.platform !== "win32") {
    return process$1.env.TERM !== "linux";
  }
  return Boolean(process$1.env.CI) || Boolean(process$1.env.WT_SESSION) || Boolean(process$1.env.TERMINUS_SUBLIME) || process$1.env.ConEmuTask === "{cmd::Cmder}" || process$1.env.TERM_PROGRAM === "Terminus-Sublime" || process$1.env.TERM_PROGRAM === "vscode" || process$1.env.TERM === "xterm-256color" || process$1.env.TERM === "alacritty" || process$1.env.TERMINAL_EMULATOR === "JetBrains-JediTerm";
}
function formatInstructionFooter(e, o, r2) {
  const s = r2 ? `${styleText2("cyan", S_BAR)}  ` : "", n3 = wrapTextWithPrefix(e, o.join(" \u2022 "), s).split(`
`);
  return r2 && n3.push(styleText2("cyan", S_BAR_END)), n3;
}
function E(t2) {
  return t2.label ?? String(t2.value ?? "");
}
function P(t2, c3) {
  if (!t2)
    return true;
  const n3 = (c3.label ?? String(c3.value ?? "")).toLowerCase(), i2 = (c3.hint ?? "").toLowerCase(), r2 = String(c3.value).toLowerCase(), o = t2.toLowerCase();
  return n3.includes(o) || i2.includes(o) || r2.includes(o);
}
function j(t2, c3) {
  const n3 = [];
  for (const i2 of c3)
    t2.includes(i2.value) && n3.push(i2);
  return n3;
}
var unicode, isCI, unicodeOr, S_STEP_ACTIVE, S_STEP_CANCEL, S_STEP_ERROR, S_STEP_SUBMIT, S_BAR_START, S_BAR, S_BAR_END, S_BAR_START_RIGHT, S_BAR_END_RIGHT, S_RADIO_ACTIVE, S_RADIO_INACTIVE, S_CHECKBOX_ACTIVE, S_CHECKBOX_SELECTED, S_CHECKBOX_INACTIVE, S_PASSWORD_MASK, S_BAR_H, S_CORNER_TOP_RIGHT, S_CONNECT_LEFT, S_CORNER_BOTTOM_RIGHT, S_CORNER_BOTTOM_LEFT, S_CORNER_TOP_LEFT, S_INFO, S_SUCCESS, S_WARN, S_ERROR, symbol, symbolBar, E$1, limitOptions, autocomplete, confirm, MULTISELECT_INSTRUCTIONS, log, cancel, intro, outro, W, C2, note, Y, Z, spinner, u2, SELECT_INSTRUCTIONS, c2, select, i, text;
var init_dist7 = __esm({
  "node_modules/@clack/prompts/dist/index.mjs"() {
    init_dist6();
    init_dist6();
    init_main2();
    init_dist4();
    init_dist5();
    unicode = isUnicodeSupported();
    isCI = () => process.env.CI === "true";
    unicodeOr = (e, o) => unicode ? e : o;
    S_STEP_ACTIVE = unicodeOr("\u25C6", "*");
    S_STEP_CANCEL = unicodeOr("\u25A0", "x");
    S_STEP_ERROR = unicodeOr("\u25B2", "x");
    S_STEP_SUBMIT = unicodeOr("\u25C7", "o");
    S_BAR_START = unicodeOr("\u250C", "T");
    S_BAR = unicodeOr("\u2502", "|");
    S_BAR_END = unicodeOr("\u2514", "\u2014");
    S_BAR_START_RIGHT = unicodeOr("\u2510", "T");
    S_BAR_END_RIGHT = unicodeOr("\u2518", "\u2014");
    S_RADIO_ACTIVE = unicodeOr("\u25CF", ">");
    S_RADIO_INACTIVE = unicodeOr("\u25CB", " ");
    S_CHECKBOX_ACTIVE = unicodeOr("\u25FB", "[\u2022]");
    S_CHECKBOX_SELECTED = unicodeOr("\u25FC", "[+]");
    S_CHECKBOX_INACTIVE = unicodeOr("\u25FB", "[ ]");
    S_PASSWORD_MASK = unicodeOr("\u25AA", "\u2022");
    S_BAR_H = unicodeOr("\u2500", "-");
    S_CORNER_TOP_RIGHT = unicodeOr("\u256E", "+");
    S_CONNECT_LEFT = unicodeOr("\u251C", "+");
    S_CORNER_BOTTOM_RIGHT = unicodeOr("\u256F", "+");
    S_CORNER_BOTTOM_LEFT = unicodeOr("\u2570", "+");
    S_CORNER_TOP_LEFT = unicodeOr("\u256D", "+");
    S_INFO = unicodeOr("\u25CF", "\u2022");
    S_SUCCESS = unicodeOr("\u25C6", "*");
    S_WARN = unicodeOr("\u25B2", "!");
    S_ERROR = unicodeOr("\u25A0", "x");
    symbol = (e) => {
      switch (e) {
        case "initial":
        case "active":
          return styleText2("cyan", S_STEP_ACTIVE);
        case "cancel":
          return styleText2("red", S_STEP_CANCEL);
        case "error":
          return styleText2("yellow", S_STEP_ERROR);
        case "submit":
          return styleText2("green", S_STEP_SUBMIT);
        case "validating":
          return styleText2("dim", S_STEP_ACTIVE);
      }
    };
    symbolBar = (e) => {
      switch (e) {
        case "initial":
        case "active":
          return styleText2("cyan", S_BAR);
        case "cancel":
          return styleText2("red", S_BAR);
        case "error":
          return styleText2("yellow", S_BAR);
        case "submit":
          return styleText2("green", S_BAR);
      }
    };
    E$1 = (l, e, w, p, b, C3 = false) => {
      let r2 = e, O = 0;
      if (C3)
        for (let i2 = p - 1; i2 >= w; i2--) {
          const m2 = l[i2];
          if (m2 && (r2 -= m2.length), O++, r2 <= b) break;
        }
      else
        for (let i2 = w; i2 < p; i2++) {
          const m2 = l[i2];
          if (m2 && (r2 -= m2.length), O++, r2 <= b) break;
        }
      return { lineCount: r2, removals: O };
    };
    limitOptions = ({
      cursor: l,
      options: e,
      style: w,
      output: p = process.stdout,
      maxItems: b = Number.POSITIVE_INFINITY,
      columnPadding: C3 = 0,
      rowPadding: r2 = 4
    }) => {
      const i2 = getColumns(p) - C3, m2 = getRows(p), M = styleText2("dim", "..."), v = Math.max(m2 - r2, 0), a2 = Math.max(Math.min(b, v), 5);
      let f = 0;
      l >= a2 - 3 && (f = Math.max(
        Math.min(l - a2 + 3, e.length - a2),
        0
      ));
      let d = a2 < e.length && f > 0, c3 = a2 < e.length && f + a2 < e.length;
      const I = Math.min(
        f + a2,
        e.length
      ), s = [];
      let g2 = 0;
      d && g2++, c3 && g2++;
      const T2 = f + (d ? 1 : 0), W2 = I - (c3 ? 1 : 0);
      for (let t2 = T2; t2 < W2; t2++) {
        const n3 = e[t2], o = n3 !== void 0 ? w(n3, t2 === l) : "", h2 = wrapAnsi(o, i2, {
          hard: true,
          trim: false
        }).split(`
`);
        s.push(h2), g2 += h2.length;
      }
      if (g2 > v) {
        let t2 = 0, n3 = 0, o = g2;
        const h2 = l - T2;
        let u3 = v;
        const L = () => E$1(s, o, 0, h2, u3), y = () => E$1(
          s,
          o,
          h2 + 1,
          s.length,
          u3,
          true
        );
        d ? ({ lineCount: o, removals: t2 } = L(), o > u3 && (c3 || (u3 -= 1), { lineCount: o, removals: n3 } = y())) : (c3 || (u3 -= 1), { lineCount: o, removals: n3 } = y(), o > u3 && (u3 -= 1, { lineCount: o, removals: t2 } = L())), t2 > 0 && (d = true, s.splice(0, t2)), n3 > 0 && (c3 = true, s.splice(s.length - n3, n3));
      }
      const x = [];
      d && x.push(M);
      for (const t2 of s)
        for (const n3 of t2)
          x.push(n3);
      return c3 && x.push(M), x;
    };
    autocomplete = (t2) => new T$1({
      options: t2.options,
      initialValue: t2.initialValue !== void 0 ? [t2.initialValue] : void 0,
      initialUserInput: t2.initialUserInput,
      placeholder: t2.placeholder,
      completeOnTab: t2.completeOnTab,
      filter: t2.filter ?? ((n3, i2) => P(n3, i2)),
      signal: t2.signal,
      input: t2.input,
      output: t2.output,
      validate: t2.validate,
      render() {
        const n3 = t2.withGuide ?? settings.withGuide, i2 = n3 ? [`${styleText2("gray", S_BAR)}`, `${symbol(this.state)}  ${t2.message}`] : [`${symbol(this.state)}  ${t2.message}`], r2 = this.userInput, o = this.options, m2 = t2.placeholder, p = r2 === "" && m2 !== void 0, $ = (l, s) => {
          const a2 = E(l), u3 = l.hint && l.value === this.focusedValue ? styleText2("dim", ` (${l.hint})`) : "";
          switch (s) {
            case "active":
              return `${styleText2("green", S_RADIO_ACTIVE)} ${a2}${u3}`;
            case "inactive":
              return `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", a2)}`;
            case "disabled":
              return `${styleText2("gray", S_RADIO_INACTIVE)} ${styleText2(["strikethrough", "gray"], a2)}`;
          }
        };
        switch (this.state) {
          case "submit": {
            const l = j(this.selectedValues, o), s = l.length > 0 ? `  ${styleText2("dim", l.map(E).join(", "))}` : "", a2 = n3 ? styleText2("gray", S_BAR) : "";
            return `${i2.join(`
`)}
${a2}${s}`;
          }
          case "cancel": {
            const l = r2 ? `  ${styleText2(["strikethrough", "dim"], r2)}` : "", s = n3 ? styleText2("gray", S_BAR) : "";
            return `${i2.join(`
`)}
${s}${l}`;
          }
          default: {
            const l = this.state === "error" ? "yellow" : "cyan", s = n3 ? `${styleText2(l, S_BAR)}  ` : "", a2 = n3 ? styleText2(l, S_BAR_END) : "";
            let u3 = "";
            if (this.isNavigating || p) {
              const d = p ? m2 : r2;
              u3 = d !== "" ? ` ${styleText2("dim", d)}` : "";
            } else
              u3 = ` ${this.userInputWithCursor}`;
            const V = this.filteredOptions.length !== o.length ? styleText2(
              "dim",
              ` (${this.filteredOptions.length} match${this.filteredOptions.length === 1 ? "" : "es"})`
            ) : "", b = this.filteredOptions.length === 0 && r2 ? [`${s}${styleText2("yellow", "No matches found")}`] : [], y = this.state === "error" ? [`${s}${styleText2("yellow", this.error)}`] : [];
            n3 && i2.push(`${s.trimEnd()}`), i2.push(
              `${s}${styleText2("dim", "Search:")}${u3}${V}`,
              ...b,
              ...y
            );
            const S = [
              `${styleText2("dim", "\u2191/\u2193")} to select`,
              ...t2.completeOnTab ? [`${styleText2("dim", "Tab:")} complete`] : [],
              `${styleText2("dim", "Enter:")} confirm`,
              `${styleText2("dim", "Type:")} to search`
            ], g2 = [`${s}${S.join(" \u2022 ")}`, a2], O = this.filteredOptions.length === 0 ? [] : limitOptions({
              cursor: this.cursor,
              options: this.filteredOptions,
              columnPadding: n3 ? 3 : 0,
              // for `|  ` when guide is shown
              rowPadding: i2.length + g2.length,
              style: (d, f) => $(
                d,
                d.disabled ? "disabled" : f ? "active" : "inactive"
              ),
              maxItems: t2.maxItems,
              output: t2.output
            });
            return [
              ...i2,
              ...O.map((d) => `${s}${d}`),
              ...g2
            ].join(`
`);
          }
        }
      }
    }).prompt();
    confirm = (e) => {
      const a2 = e.active ?? "Yes", o = e.inactive ?? "No";
      return new r({
        active: a2,
        inactive: o,
        signal: e.signal,
        input: e.input,
        output: e.output,
        initialValue: e.initialValue ?? true,
        render() {
          const i2 = e.withGuide ?? settings.withGuide, u3 = `${symbol(this.state)}  `, l = i2 ? `${styleText2("gray", S_BAR)}  ` : "", f = wrapTextWithPrefix(
            e.output,
            e.message,
            l,
            u3
          ), s = `${i2 ? `${styleText2("gray", S_BAR)}
` : ""}${f}
`, c3 = this.value ? a2 : o;
          switch (this.state) {
            case "submit": {
              const r2 = i2 ? `${styleText2("gray", S_BAR)}  ` : "";
              return `${s}${r2}${styleText2("dim", c3)}`;
            }
            case "cancel": {
              const r2 = i2 ? `${styleText2("gray", S_BAR)}  ` : "";
              return `${s}${r2}${styleText2(["strikethrough", "dim"], c3)}${i2 ? `
${styleText2("gray", S_BAR)}` : ""}`;
            }
            default: {
              const r2 = i2 ? `${styleText2("cyan", S_BAR)}  ` : "", g2 = i2 ? styleText2("cyan", S_BAR_END) : "";
              return `${s}${r2}${this.value ? `${styleText2("green", S_RADIO_ACTIVE)} ${a2}` : `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", a2)}`}${e.vertical ? i2 ? `
${styleText2("cyan", S_BAR)}  ` : `
` : ` ${styleText2("dim", "/")} `}${this.value ? `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", o)}` : `${styleText2("green", S_RADIO_ACTIVE)} ${o}`}
${g2}
`;
            }
          }
        }
      }).prompt();
    };
    MULTISELECT_INSTRUCTIONS = [
      `${styleText2("dim", "\u2191/\u2193")} to navigate`,
      `${styleText2("dim", "Space:")} select`,
      `${styleText2("dim", "Enter:")} confirm`
    ];
    log = {
      message: (s = [], {
        symbol: e = styleText2("gray", S_BAR),
        secondarySymbol: r2 = styleText2("gray", S_BAR),
        output: m2 = process.stdout,
        spacing: l = 1,
        withGuide: c3
      } = {}) => {
        const t2 = [], o = c3 ?? settings.withGuide, f = o ? r2 : "", O = o ? `${e}  ` : "", u3 = o ? `${r2}  ` : "";
        for (let i2 = 0; i2 < l; i2++)
          t2.push(f);
        const g2 = Array.isArray(s) ? s : s.split(`
`);
        if (g2.length > 0) {
          const [i2, ...y] = g2;
          i2.length > 0 ? t2.push(`${O}${i2}`) : t2.push(o ? e : "");
          for (const p of y)
            p.length > 0 ? t2.push(`${u3}${p}`) : t2.push(o ? r2 : "");
        }
        m2.write(`${t2.join(`
`)}
`);
      },
      info: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("blue", S_INFO) });
      },
      success: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("green", S_SUCCESS) });
      },
      step: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("green", S_STEP_SUBMIT) });
      },
      warn: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("yellow", S_WARN) });
      },
      /** alias for `log.warn()`. */
      warning: (s, e) => {
        log.warn(s, e);
      },
      error: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("red", S_ERROR) });
      }
    };
    cancel = (o = "", t2) => {
      const i2 = t2?.output ?? process.stdout, e = t2?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR_END)}  ` : "";
      i2.write(`${e}${styleText2("red", o)}

`);
    };
    intro = (o = "", t2) => {
      const i2 = t2?.output ?? process.stdout, e = t2?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR_START)}  ` : "";
      i2.write(`${e}${o}
`);
    };
    outro = (o = "", t2) => {
      const i2 = t2?.output ?? process.stdout, e = t2?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR)}
${styleText2("gray", S_BAR_END)}  ` : "";
      i2.write(`${e}${o}

`);
    };
    W = (o) => o;
    C2 = (o, e, s) => {
      const a2 = {
        hard: true,
        trim: false
      }, i2 = wrapAnsi(o, e, a2).split(`
`), c3 = i2.reduce((n3, t2) => Math.max(dist_default2(t2), n3), 0), u3 = i2.map(s).reduce((n3, t2) => Math.max(dist_default2(t2), n3), 0), g2 = e - (u3 - c3);
      return wrapAnsi(o, g2, a2);
    };
    note = (o = "", e = "", s) => {
      const a2 = s?.output ?? process$1.stdout, i2 = s?.withGuide ?? settings.withGuide, c3 = s?.format ?? W, g2 = ["", ...C2(o, getColumns(a2) - 6, c3).split(`
`).map(c3), ""], n3 = dist_default2(e), t2 = Math.max(
        g2.reduce((m2, F) => {
          const O = dist_default2(F);
          return O > m2 ? O : m2;
        }, 0),
        n3
      ) + 2, h2 = g2.map(
        (m2) => `${styleText2("gray", S_BAR)}  ${m2}${" ".repeat(t2 - dist_default2(m2))}${styleText2("gray", S_BAR)}`
      ).join(`
`), T2 = i2 ? `${styleText2("gray", S_BAR)}
` : "", l$1 = i2 ? S_CONNECT_LEFT : S_CORNER_BOTTOM_LEFT;
      a2.write(
        `${T2}${styleText2("green", S_STEP_SUBMIT)}  ${styleText2("reset", e)} ${styleText2(
          "gray",
          S_BAR_H.repeat(Math.max(t2 - n3 - 1, 1)) + S_CORNER_TOP_RIGHT
        )}
${h2}
${styleText2("gray", l$1 + S_BAR_H.repeat(t2 + 2) + S_CORNER_BOTTOM_RIGHT)}
`
      );
    };
    Y = 3e4;
    Z = (c3) => styleText2("magenta", c3);
    spinner = ({
      indicator: c3 = "dots",
      onCancel: b,
      output: n3 = process.stdout,
      cancelMessage: _,
      errorMessage: C3,
      frames: M = unicode ? ["\u25D2", "\u25D0", "\u25D3", "\u25D1"] : ["\u2022", "o", "O", "0"],
      delay: O = unicode ? 80 : 120,
      signal: g2,
      ...E2
    } = {}) => {
      const u3 = isCI(), h2 = isAccessible(E2.accessible);
      let x, I, p = false, l = false, r2 = "", v, w = performance.now();
      const y = getColumns(n3), F = E2?.styleFrame ?? Z, S = (e) => {
        const s = e > 1 ? C3 ?? settings.messages.error : _ ?? settings.messages.cancel;
        l = e === 1, p && (m2(s, e), l && typeof b == "function" && b());
      }, $ = () => S(2), a2 = () => S(1), H = () => {
        process.on("uncaughtExceptionMonitor", $), process.on("unhandledRejection", $), process.on("SIGINT", a2), process.on("SIGTERM", a2), process.on("exit", S), g2 && g2.addEventListener("abort", a2);
      }, B = () => {
        process.removeListener("uncaughtExceptionMonitor", $), process.removeListener("unhandledRejection", $), process.removeListener("SIGINT", a2), process.removeListener("SIGTERM", a2), process.removeListener("exit", S), g2 && g2.removeEventListener("abort", a2);
      }, R2 = () => {
        if (v === void 0) return;
        u3 && n3.write(`
`);
        const s = wrapAnsi(v, y, {
          hard: true,
          trim: false
        }).split(`
`);
        s.length > 1 && n3.write(cursor.up(s.length - 1)), n3.write(cursor.to(0)), n3.write(erase.down());
      }, L = (e) => e.replace(/\.+$/, ""), T2 = (e) => {
        const s = (performance.now() - e) / 1e3, i2 = Math.floor(s / 60), t2 = Math.floor(s % 60);
        return i2 > 0 ? `[${i2}m ${t2}s]` : `[${t2}s]`;
      }, N = E2.withGuide ?? settings.withGuide, P2 = (e = "") => {
        if (p = true, l = false, r2 = L(e), w = performance.now(), H(), h2) {
          r2 !== "" && n3.write(`${r2}
`), I = setInterval(() => {
            n3.write(r2 === "" ? `still working
` : `still working: ${r2}
`);
          }, Y);
          return;
        }
        x = block({ output: n3 }), N && n3.write(`${styleText2("gray", S_BAR)}
`);
        let s = 0, i2 = 0;
        I = setInterval(() => {
          if (u3 && r2 === v)
            return;
          R2(), v = r2;
          const t2 = F(M[s]);
          let o;
          if (u3)
            o = `${t2}  ${r2}...`;
          else if (c3 === "timer")
            o = `${t2}  ${r2} ${T2(w)}`;
          else {
            const j2 = ".".repeat(Math.floor(i2)).slice(0, 3);
            o = `${t2}  ${r2}${j2}`;
          }
          const D = wrapAnsi(o, y, {
            hard: true,
            trim: false
          });
          n3.write(D), s = s + 1 < M.length ? s + 1 : 0, i2 = i2 < 4 ? i2 + 0.125 : 0;
        }, O);
      }, m2 = (e = "", s = 0, i2 = false) => {
        if (p) {
          if (p = false, l = s === 1, clearInterval(I), h2 || R2(), r2 = e ?? r2, !i2)
            if (h2) {
              const t2 = s === 1 ? _ ?? settings.messages.cancel : s === 2 ? C3 ?? settings.messages.error : "Done", o = r2 || t2;
              c3 === "timer" ? n3.write(`${o} ${T2(w)}
`) : n3.write(`${o}
`);
            } else {
              const t2 = s === 0 ? styleText2("green", S_STEP_SUBMIT) : s === 1 ? styleText2("red", S_STEP_CANCEL) : styleText2("red", S_STEP_ERROR);
              c3 === "timer" ? n3.write(`${t2}  ${r2} ${T2(w)}
`) : n3.write(`${t2}  ${r2}
`);
            }
          B(), x?.();
        }
      };
      return {
        start: P2,
        stop: (e = "") => m2(e, 0),
        message: (e = "") => {
          r2 = L(e ?? r2);
        },
        cancel: (e = "") => m2(e, 1),
        error: (e = "") => m2(e, 2),
        clear: () => m2("", 0, true),
        get isCancelled() {
          return l;
        }
      };
    };
    u2 = {
      light: unicodeOr("\u2500", "-"),
      heavy: unicodeOr("\u2501", "="),
      block: unicodeOr("\u2588", "#")
    };
    SELECT_INSTRUCTIONS = [
      `${styleText2("dim", "\u2191/\u2193")} to navigate`,
      `${styleText2("dim", "Enter:")} confirm`
    ];
    c2 = (t2, o) => t2.includes(`
`) ? t2.split(`
`).map((d) => o(d)).join(`
`) : o(t2);
    select = (t2) => {
      const o = (n3, m2) => {
        if (n3 === void 0)
          return "";
        const s = n3.label ?? String(n3.value);
        switch (m2) {
          case "disabled":
            return `${styleText2("gray", S_RADIO_INACTIVE)} ${c2(s, (i2) => styleText2("gray", i2))}${n3.hint ? ` ${styleText2("dim", `(${n3.hint ?? "disabled"})`)}` : ""}`;
          case "selected":
            return `${c2(s, (i2) => styleText2("dim", i2))}`;
          case "active":
            return `${styleText2("green", S_RADIO_ACTIVE)} ${s}${n3.hint ? ` ${styleText2("dim", `(${n3.hint})`)}` : ""}`;
          case "cancelled":
            return `${c2(s, (i2) => styleText2(["strikethrough", "dim"], i2))}`;
          default:
            return `${styleText2("dim", S_RADIO_INACTIVE)} ${c2(s, (i2) => styleText2("dim", i2))}`;
        }
      }, d = t2.showInstructions ?? true;
      return new n$1({
        options: t2.options,
        signal: t2.signal,
        input: t2.input,
        output: t2.output,
        initialValue: t2.initialValue,
        render() {
          const n3 = t2.withGuide ?? settings.withGuide, m2 = `${symbol(this.state)}  `, s = `${symbolBar(this.state)}  `, i2 = wrapTextWithPrefix(
            t2.output,
            t2.message,
            s,
            m2
          ), u3 = `${n3 ? `${styleText2("gray", S_BAR)}
` : ""}${i2}
`;
          switch (this.state) {
            case "submit": {
              const r2 = n3 ? `${styleText2("gray", S_BAR)}  ` : "", a2 = wrapTextWithPrefix(
                t2.output,
                o(this.options[this.cursor], "selected"),
                r2
              );
              return `${u3}${a2}`;
            }
            case "cancel": {
              const r2 = n3 ? `${styleText2("gray", S_BAR)}  ` : "", a2 = wrapTextWithPrefix(
                t2.output,
                o(this.options[this.cursor], "cancelled"),
                r2
              );
              return `${u3}${a2}${n3 ? `
${styleText2("gray", S_BAR)}` : ""}`;
            }
            default: {
              const r2 = n3 ? `${styleText2("cyan", S_BAR)}  ` : "", a2 = u3.split(`
`).length, p = d ? formatInstructionFooter(t2.output, SELECT_INSTRUCTIONS, n3) : n3 ? [styleText2("cyan", S_BAR_END)] : [], f = p.join(`
`), b = p.length + 1;
              return `${u3}${r2}${limitOptions({
                output: t2.output,
                cursor: this.cursor,
                options: this.options,
                maxItems: t2.maxItems,
                columnPadding: r2.length,
                rowPadding: a2 + b,
                style: (g2, x) => o(g2, g2.disabled ? "disabled" : x ? "active" : "inactive")
              }).join(`
${r2}`)}
${f}
`;
            }
          }
        }
      }).prompt();
    };
    i = `${styleText2("gray", S_BAR)}  `;
    text = (t2) => new n2({
      validate: t2.validate,
      placeholder: t2.placeholder,
      defaultValue: t2.defaultValue,
      initialValue: t2.initialValue,
      output: t2.output,
      signal: t2.signal,
      input: t2.input,
      render() {
        const r2 = t2?.withGuide ?? settings.withGuide, l = `${`${r2 ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  `}${t2.message}
`, d = t2.placeholder && t2.placeholder.length > 0 ? (
          // biome-ignore lint/style/noNonNullAssertion: guarded by placeholder.length > 0
          styleText2("inverse", t2.placeholder[0]) + styleText2("dim", t2.placeholder.slice(1))
        ) : styleText2(["inverse", "hidden"], "_"), o = this.userInput ? this.userInputWithCursor : d, s = this.value ?? "";
        switch (this.state) {
          case "validating": {
            const n3 = r2 ? `${styleText2("cyan", S_BAR)}  ` : "", i2 = r2 ? styleText2("cyan", S_BAR_END) : "", c3 = styleText2("dim", o), $ = styleText2("dim", "Validating...");
            return `${l}${n3}${c3}
${i2}  ${$}
`;
          }
          case "error": {
            const n3 = this.error ? `  ${styleText2("yellow", this.error)}` : "", i2 = r2 ? `${styleText2("yellow", S_BAR)}  ` : "", c3 = r2 ? styleText2("yellow", S_BAR_END) : "";
            return `${l.trim()}
${i2}${o}
${c3}${n3}
`;
          }
          case "submit": {
            const n3 = s ? `${r2 ? "  " : ""}${styleText2("dim", s)}` : "", i2 = r2 ? styleText2("gray", S_BAR) : "";
            return `${l}${i2}${n3}`;
          }
          case "cancel": {
            const n3 = s ? `  ${styleText2(["strikethrough", "dim"], s)}` : "", i2 = r2 ? styleText2("gray", S_BAR) : "";
            return `${l}${i2}${n3}${s.trim() ? `
${i2}` : ""}`;
          }
          default: {
            const n3 = r2 ? `${styleText2("cyan", S_BAR)}  ` : "", i2 = r2 ? styleText2("cyan", S_BAR_END) : "";
            return `${l}${n3}${o}
${i2}
`;
          }
        }
      }
    }).prompt();
  }
});

// node_modules/picocolors/picocolors.js
var require_picocolors = __commonJS({
  "node_modules/picocolors/picocolors.js"(exports, module) {
    var p = process || {};
    var argv3 = p.argv || [];
    var env4 = p.env || {};
    var isColorSupported = !(!!env4.NO_COLOR || argv3.includes("--no-color")) && (!!env4.FORCE_COLOR || argv3.includes("--color") || p.platform === "win32" || (p.stdout || {}).isTTY && env4.TERM !== "dumb" || !!env4.CI);
    var formatter = (open, close, replace2 = open) => (input) => {
      let string2 = "" + input, index2 = string2.indexOf(close, open.length);
      return ~index2 ? open + replaceClose(string2, close, replace2, index2) + close : open + string2 + close;
    };
    var replaceClose = (string2, close, replace2, index2) => {
      let result = "", cursor2 = 0;
      do {
        result += string2.substring(cursor2, index2) + replace2;
        cursor2 = index2 + close.length;
        index2 = string2.indexOf(close, cursor2);
      } while (~index2);
      return result + string2.substring(cursor2);
    };
    var createColors = (enabled = isColorSupported) => {
      let f = enabled ? formatter : () => String;
      return {
        isColorSupported: enabled,
        reset: f("\x1B[0m", "\x1B[0m"),
        bold: f("\x1B[1m", "\x1B[22m", "\x1B[22m\x1B[1m"),
        dim: f("\x1B[2m", "\x1B[22m", "\x1B[22m\x1B[2m"),
        italic: f("\x1B[3m", "\x1B[23m"),
        underline: f("\x1B[4m", "\x1B[24m"),
        inverse: f("\x1B[7m", "\x1B[27m"),
        hidden: f("\x1B[8m", "\x1B[28m"),
        strikethrough: f("\x1B[9m", "\x1B[29m"),
        black: f("\x1B[30m", "\x1B[39m"),
        red: f("\x1B[31m", "\x1B[39m"),
        green: f("\x1B[32m", "\x1B[39m"),
        yellow: f("\x1B[33m", "\x1B[39m"),
        blue: f("\x1B[34m", "\x1B[39m"),
        magenta: f("\x1B[35m", "\x1B[39m"),
        cyan: f("\x1B[36m", "\x1B[39m"),
        white: f("\x1B[37m", "\x1B[39m"),
        gray: f("\x1B[90m", "\x1B[39m"),
        bgBlack: f("\x1B[40m", "\x1B[49m"),
        bgRed: f("\x1B[41m", "\x1B[49m"),
        bgGreen: f("\x1B[42m", "\x1B[49m"),
        bgYellow: f("\x1B[43m", "\x1B[49m"),
        bgBlue: f("\x1B[44m", "\x1B[49m"),
        bgMagenta: f("\x1B[45m", "\x1B[49m"),
        bgCyan: f("\x1B[46m", "\x1B[49m"),
        bgWhite: f("\x1B[47m", "\x1B[49m"),
        blackBright: f("\x1B[90m", "\x1B[39m"),
        redBright: f("\x1B[91m", "\x1B[39m"),
        greenBright: f("\x1B[92m", "\x1B[39m"),
        yellowBright: f("\x1B[93m", "\x1B[39m"),
        blueBright: f("\x1B[94m", "\x1B[39m"),
        magentaBright: f("\x1B[95m", "\x1B[39m"),
        cyanBright: f("\x1B[96m", "\x1B[39m"),
        whiteBright: f("\x1B[97m", "\x1B[39m"),
        bgBlackBright: f("\x1B[100m", "\x1B[49m"),
        bgRedBright: f("\x1B[101m", "\x1B[49m"),
        bgGreenBright: f("\x1B[102m", "\x1B[49m"),
        bgYellowBright: f("\x1B[103m", "\x1B[49m"),
        bgBlueBright: f("\x1B[104m", "\x1B[49m"),
        bgMagentaBright: f("\x1B[105m", "\x1B[49m"),
        bgCyanBright: f("\x1B[106m", "\x1B[49m"),
        bgWhiteBright: f("\x1B[107m", "\x1B[49m")
      };
    };
    module.exports = createColors();
    module.exports.createColors = createColors;
  }
});

// src/vendor/skills-ui.mjs
import * as readline from "readline";
import { Writable } from "stream";
import { stripVTControlCharacters as stripVTControlCharacters2 } from "node:util";
function approxStringWidth(plain3) {
  let width = 0;
  for (const ch of plain3) {
    const code = ch.codePointAt(0);
    if (code === 0) continue;
    width += code >= 4352 && code <= 4447 || code >= 8986 && code <= 8987 || code >= 9001 && code <= 9002 || code >= 9193 && code <= 9196 || code === 9200 || code === 9203 || code >= 9725 && code <= 9726 || code >= 9748 && code <= 9749 || code >= 9800 && code <= 9811 || code >= 9855 && code <= 9855 || code >= 9875 && code <= 9875 || code >= 9889 && code <= 9889 || code >= 9898 && code <= 9899 || code >= 9917 && code <= 9918 || code >= 9924 && code <= 9925 || code >= 9934 && code <= 9934 || code >= 9940 && code <= 9940 || code >= 9962 && code <= 9962 || code >= 9970 && code <= 9971 || code >= 9973 && code <= 9973 || code >= 9978 && code <= 9978 || code >= 9981 && code <= 9981 || code >= 9989 && code <= 9989 || code >= 9994 && code <= 9995 || code >= 10024 && code <= 10024 || code >= 10060 && code <= 10060 || code >= 10062 && code <= 10062 || code >= 10067 && code <= 10069 || code >= 10071 && code <= 10071 || code >= 10133 && code <= 10135 || code >= 10160 && code <= 10160 || code >= 10175 && code <= 10175 || code >= 11035 && code <= 11036 || code >= 11088 && code <= 11088 || code >= 11093 && code <= 11093 || code >= 11904 && code <= 42191 && code !== 12351 || code >= 43360 && code <= 43388 || code >= 44032 && code <= 55203 || code >= 63744 && code <= 64255 || code >= 65040 && code <= 65049 || code >= 65072 && code <= 65135 || code >= 65280 && code <= 65376 || code >= 65504 && code <= 65510 || code >= 126976 && code <= 129535 ? 2 : 1;
  }
  return width;
}
function visualRowsForLine(line, columns) {
  const plain3 = stripVTControlCharacters2(line);
  const cols = Math.max(1, columns);
  const w = approxStringWidth(plain3);
  return Math.max(1, Math.ceil(w / cols));
}
function countVisualRowsForLines(lines, columns) {
  const cols = columns !== void 0 && columns > 0 ? columns : process.stdout.columns && process.stdout.columns > 0 ? process.stdout.columns : 80;
  return lines.reduce((sum2, line) => sum2 + visualRowsForLine(line, cols), 0);
}
function truncateToWidth(text2, width) {
  let truncated = "";
  for (const char of text2) {
    if (approxStringWidth(truncated + char) > width) break;
    truncated += char;
  }
  return truncated;
}
function formatDetailLines(detail, width, maxLines) {
  const safeWidth = Math.max(1, width);
  const normalized2 = detail?.replace(/\s+/g, " ").trim() ?? "";
  const lines = [];
  let remaining = normalized2;
  while (remaining && lines.length < maxLines) {
    if (approxStringWidth(remaining) <= safeWidth) {
      lines.push(remaining);
      remaining = "";
      break;
    }
    const candidate = truncateToWidth(remaining, safeWidth);
    const breakAt = candidate.lastIndexOf(" ");
    if (breakAt > 0) {
      lines.push(candidate.slice(0, breakAt).trimEnd());
      remaining = remaining.slice(breakAt).trimStart();
    } else {
      lines.push(candidate);
      remaining = remaining.slice(candidate.length).trimStart();
    }
  }
  if (remaining && lines.length > 0) {
    const last = lines.length - 1;
    lines[last] = `${truncateToWidth(lines[last], Math.max(0, safeWidth - 1)).trimEnd()}\u2026`;
  }
  while (lines.length < maxLines) lines.push("");
  return lines;
}
function buildSearchEntries(items, selectGroups, collapsedGroups = /* @__PURE__ */ new Set()) {
  if (!selectGroups) return items.map((item) => ({
    type: "item",
    item
  }));
  const entries = [];
  let index2 = 0;
  while (index2 < items.length) {
    const item = items[index2];
    if (!item.group) {
      entries.push({
        type: "item",
        item
      });
      index2 += 1;
      continue;
    }
    const groupItems = [];
    while (index2 < items.length && items[index2].group === item.group) {
      groupItems.push(items[index2]);
      index2 += 1;
    }
    const collapsed = collapsedGroups.has(item.group);
    entries.push({
      type: "group",
      group: item.group,
      items: groupItems,
      collapsed
    });
    if (!collapsed) entries.push(...groupItems.map((groupItem) => ({
      type: "item",
      item: groupItem
    })));
  }
  return entries;
}
function toggleSearchEntry(selected2, entry4) {
  if (entry4?.type === "group") {
    const allSelected = entry4.items.every((item) => selected2.has(item.value));
    for (const item of entry4.items) if (allSelected) selected2.delete(item.value);
    else selected2.add(item.value);
  } else if (entry4?.type === "item") {
    if (selected2.has(entry4.item.value)) selected2.delete(entry4.item.value);
    else selected2.add(entry4.item.value);
  }
}
function getSelectAllState(selected2, items) {
  const selectedCount = items.filter((item) => selected2.has(item.value)).length;
  if (selectedCount === 0) return "none";
  if (selectedCount === items.length) return "all";
  return "partial";
}
function toggleAllItems(selected2, items) {
  const shouldClear = getSelectAllState(selected2, items) === "all";
  for (const item of items) if (shouldClear) selected2.delete(item.value);
  else selected2.add(item.value);
}
async function searchMultiselect(options2) {
  const { message, items, maxVisible = 8, initialSelected = [], required = false, lockedSection, searchable = true, showDetail = false, detailLines = 2, showSelectedSummary = true, selectGroups = false, selectAll = false } = options2;
  return new Promise((resolve27) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: silentOutput,
      terminal: false
    });
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    readline.emitKeypressEvents(process.stdin, rl);
    let query = "";
    let cursor2 = 0;
    const selected2 = new Set(initialSelected);
    const collapsedGroups = /* @__PURE__ */ new Set();
    let lastRenderHeight = 0;
    const lockedValues = lockedSection ? lockedSection.items.map((i2) => i2.value) : [];
    const filter = (item, q) => {
      if (!q) return true;
      const lowerQ = q.toLowerCase();
      return item.label.toLowerCase().includes(lowerQ) || String(item.value).toLowerCase().includes(lowerQ);
    };
    const getFiltered = () => {
      return items.filter((item) => filter(item, query));
    };
    const render = (state2 = "active") => {
      const lines = [];
      const filtered = getFiltered();
      const entries = buildSearchEntries(filtered, selectGroups, collapsedGroups);
      const hasSelectAll = selectAll && items.length > 0;
      const entryCursor = cursor2 - (hasSelectAll ? 1 : 0);
      const icon = state2 === "active" ? S_STEP_ACTIVE2 : state2 === "cancel" ? S_STEP_CANCEL2 : S_STEP_SUBMIT2;
      lines.push(`${icon}  ${pc.bold(message)}`);
      if (state2 === "active") {
        if (lockedSection && lockedSection.items.length > 0) {
          lines.push(`${S_BAR2}`);
          const lockedTitle = `${pc.bold(lockedSection.title)} ${pc.dim("\u2500\u2500 always included")}`;
          lines.push(`${S_BAR2}  ${S_BAR_H2}${S_BAR_H2} ${lockedTitle} ${S_BAR_H2.repeat(12)}`);
          for (const item of lockedSection.items) lines.push(`${S_BAR2}    ${S_BULLET} ${pc.bold(item.label)}`);
          if (lockedSection.hiddenCount && lockedSection.hiddenCount > 0) lines.push(`${S_BAR2}    ${pc.dim(`\u2026and ${lockedSection.hiddenCount} more`)}`);
          lines.push(`${S_BAR2}`);
          lines.push(`${S_BAR2}  ${S_BAR_H2}${S_BAR_H2} ${pc.bold("Additional agents")} ${S_BAR_H2.repeat(29)}`);
        }
        if (searchable) {
          const searchLine = `${S_BAR2}  ${pc.dim("Search:")} ${query}${pc.inverse(" ")}`;
          lines.push(searchLine);
          lines.push(`${S_BAR2}  ${pc.dim("\u2191\u2193 move, space select, ctrl+a select all, enter confirm")}`);
          lines.push(`${S_BAR2}`);
        }
        if (hasSelectAll) {
          const selectedCount = items.filter((item) => selected2.has(item.value)).length;
          const selectAllState = getSelectAllState(selected2, items);
          const radio = selectAllState === "all" ? S_RADIO_ACTIVE2 : selectAllState === "partial" ? pc.yellow("\u25D0") : S_RADIO_INACTIVE2;
          const isCursor = cursor2 === 0;
          const prefix = isCursor ? pc.cyan("\u276F") : " ";
          const label = isCursor ? pc.underline(pc.bold("Select All")) : pc.bold("Select All");
          lines.push(`${S_BAR2} ${prefix} ${radio} ${label} ${pc.dim(`(${selectedCount}/${items.length})`)}`);
          lines.push(`${S_BAR2}   ${S_BAR_H2.repeat(36)}`);
        }
        const columns = process.stdout.columns && process.stdout.columns > 0 ? process.stdout.columns : 80;
        const buildFooterLines = (includeDetail2, includeSelectedSummary2) => {
          const footerLines = [];
          if (includeDetail2) {
            const entry4 = entries[entryCursor];
            const detail = hasSelectAll && cursor2 === 0 ? `Select or clear all ${items.length} ${options2.unit ?? "skills"}.` : entry4?.type === "group" ? `Select all ${entry4.items.length} ${options2.unit ?? "skills"} in ${entry4.group}.` : entry4?.item.detail;
            const detailWidth = Math.max(1, columns - 5);
            footerLines.push(`${S_BAR2}`);
            footerLines.push(`${S_BAR2}  ${pc.dim("Description")}`);
            for (const line of formatDetailLines(detail, detailWidth, detailLines)) footerLines.push(`${S_BAR2}  ${pc.dim(line)}`);
          }
          if (includeSelectedSummary2) {
            footerLines.push(`${S_BAR2}`);
            const allSelectedLabels = [...lockedSection ? lockedSection.items.map((i2) => i2.label) : [], ...items.filter((item) => selected2.has(item.value)).map((item) => item.label)];
            if (allSelectedLabels.length === 0) footerLines.push(`${S_BAR2}  ${pc.dim("Selected: (none)")}`);
            else {
              const summary3 = allSelectedLabels.length <= 3 ? allSelectedLabels.join(", ") : `${allSelectedLabels.slice(0, 3).join(", ")} +${allSelectedLabels.length - 3} more`;
              footerLines.push(`${S_BAR2}  ${pc.green("Selected:")} ${summary3}`);
            }
          }
          if (!searchable) {
            footerLines.push(`${S_BAR2}`);
            footerLines.push(`${S_BAR2}  ${pc.dim("\u2191\u2193 move, \u2190\u2192 collapse/expand, space select, enter confirm")}`);
          }
          footerLines.push(`${pc.dim("\u2514")}`);
          return footerLines;
        };
        const buildItemLines = (visibleLimit) => {
          if (filtered.length === 0) return [`${S_BAR2}  ${pc.dim("No matches found")}`];
          const itemLines = [];
          const visibleStart = Math.max(0, Math.min(entryCursor - Math.floor(visibleLimit / 2), entries.length - visibleLimit));
          const visibleEnd = Math.min(entries.length, visibleStart + visibleLimit);
          const visibleEntries = entries.slice(visibleStart, visibleEnd);
          for (let i2 = 0; i2 < visibleEntries.length; i2++) {
            const entry4 = visibleEntries[i2];
            const isCursor = visibleStart + i2 === entryCursor;
            if (entry4.type === "group") {
              const selectedCount = entry4.items.filter((item2) => selected2.has(item2.value)).length;
              const radio2 = selectedCount === entry4.items.length ? S_RADIO_ACTIVE2 : selectedCount > 0 ? pc.yellow("\u25D0") : S_RADIO_INACTIVE2;
              const label2 = isCursor ? pc.underline(pc.bold(entry4.group)) : pc.bold(entry4.group);
              const prefix2 = isCursor ? pc.cyan("\u276F") : " ";
              const disclosure = pc.dim(entry4.collapsed ? "\u25B8" : "\u25BE");
              itemLines.push(`${S_BAR2} ${prefix2} ${disclosure} ${radio2} ${label2}`);
              continue;
            }
            const item = entry4.item;
            const radio = selected2.has(item.value) ? S_RADIO_ACTIVE2 : S_RADIO_INACTIVE2;
            const label = isCursor ? pc.underline(item.label) : item.label;
            const hint = item.hint ? pc.dim(` (${item.hint})`) : "";
            const prefix = isCursor ? pc.cyan("\u276F") : " ";
            const groupItems = selectGroups && item.group ? filtered.filter((i3) => i3.group === item.group) : [];
            const isLastInGroup = groupItems.at(-1) === item;
            const tree = groupItems.length > 0 ? `${pc.dim(isLastInGroup ? "\u2514\u2500" : "\u251C\u2500")} ` : "";
            itemLines.push(`${S_BAR2} ${prefix} ${tree}${radio} ${label}${hint}`);
          }
          const hiddenBefore = visibleStart;
          const hiddenAfter = entries.length - visibleEnd;
          if (hiddenBefore > 0 || hiddenAfter > 0) {
            const parts = [];
            if (hiddenBefore > 0) parts.push(`\u2191 ${hiddenBefore} more`);
            if (hiddenAfter > 0) parts.push(`\u2193 ${hiddenAfter} more`);
            itemLines.push(`${S_BAR2}  ${pc.dim(parts.join("  "))}`);
          }
          return itemLines;
        };
        const terminalRows = process.stdout.rows && process.stdout.rows > 0 ? process.stdout.rows : void 0;
        const maxFrameRows = terminalRows ? Math.max(1, terminalRows - 1) : void 0;
        const fitFrame = (includeDetail2, includeSelectedSummary2) => {
          const footerLines = buildFooterLines(includeDetail2, includeSelectedSummary2);
          let visibleLimit = Math.max(1, maxVisible);
          let itemLines = buildItemLines(visibleLimit);
          let frameRows = countVisualRowsForLines([
            ...lines,
            ...itemLines,
            ...footerLines
          ], columns);
          while (maxFrameRows && frameRows > maxFrameRows && visibleLimit > 1) {
            visibleLimit -= 1;
            itemLines = buildItemLines(visibleLimit);
            frameRows = countVisualRowsForLines([
              ...lines,
              ...itemLines,
              ...footerLines
            ], columns);
          }
          return {
            itemLines,
            footerLines,
            frameRows
          };
        };
        let includeDetail = showDetail;
        let includeSelectedSummary = showSelectedSummary;
        let fitted = fitFrame(includeDetail, includeSelectedSummary);
        if (maxFrameRows && fitted.frameRows > maxFrameRows && includeDetail) {
          includeDetail = false;
          fitted = fitFrame(includeDetail, includeSelectedSummary);
        }
        if (maxFrameRows && fitted.frameRows > maxFrameRows && includeSelectedSummary) {
          includeSelectedSummary = false;
          fitted = fitFrame(includeDetail, includeSelectedSummary);
        }
        lines.push(...fitted.itemLines, ...fitted.footerLines);
      } else if (state2 === "submit") {
        const allSelectedLabels = [...lockedSection ? lockedSection.items.map((i2) => i2.label) : [], ...items.filter((item) => selected2.has(item.value)).map((item) => item.label)];
        lines.push(`${S_BAR2}  ${pc.dim(allSelectedLabels.join(", "))}`);
      } else if (state2 === "cancel") lines.push(`${S_BAR2}  ${pc.strikethrough(pc.dim("Cancelled"))}`);
      const clearPreviousFrame = lastRenderHeight > 0 ? `\x1B[${lastRenderHeight}A\x1B[J` : "";
      process.stdout.write(clearPreviousFrame + lines.join("\n") + "\n");
      lastRenderHeight = countVisualRowsForLines(lines, process.stdout.columns);
    };
    const cleanup = () => {
      rl.removeListener("close", closeHandler);
      process.stdin.removeListener("keypress", keypressHandler);
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      rl.close();
    };
    let settled = false;
    const submit = () => {
      if (settled) return;
      if (required && selected2.size === 0 && lockedValues.length === 0) return;
      settled = true;
      render("submit");
      cleanup();
      resolve27([...lockedValues, ...Array.from(selected2)]);
    };
    const cancel2 = () => {
      if (settled) return;
      settled = true;
      render("cancel");
      cleanup();
      resolve27(cancelSymbol);
    };
    const closeHandler = () => {
      cancel2();
    };
    const keypressHandler = (_str, key2) => {
      if (!key2) return;
      const entries = buildSearchEntries(getFiltered(), selectGroups, collapsedGroups);
      const hasSelectAll = selectAll && items.length > 0;
      const cursorOffset = hasSelectAll ? 1 : 0;
      const entry4 = entries[cursor2 - cursorOffset];
      if (key2.name === "return") {
        submit();
        return;
      }
      if (key2.name === "escape" || key2.ctrl && key2.name === "c") {
        cancel2();
        return;
      }
      if (key2.name === "up") {
        cursor2 = Math.max(0, cursor2 - 1);
        render();
        return;
      }
      if (key2.name === "down") {
        cursor2 = Math.min(entries.length + cursorOffset - 1, cursor2 + 1);
        render();
        return;
      }
      if (selectGroups && key2.name === "right") {
        if (entry4?.type === "group" && entry4.collapsed) {
          collapsedGroups.delete(entry4.group);
          render();
        }
        return;
      }
      if (selectGroups && key2.name === "left") {
        const group = entry4?.type === "group" ? entry4.group : entry4?.item.group;
        if (group) {
          collapsedGroups.add(group);
          cursor2 = buildSearchEntries(getFiltered(), selectGroups, collapsedGroups).findIndex((collapsedEntry) => collapsedEntry.type === "group" && collapsedEntry.group === group) + cursorOffset;
          render();
        }
        return;
      }
      if (key2.name === "space") {
        if (hasSelectAll && cursor2 === 0) toggleAllItems(selected2, items);
        else toggleSearchEntry(selected2, entry4);
        render();
        return;
      }
      if (key2.ctrl && key2.name === "a") {
        const filtered = getFiltered();
        const allSelected = filtered.every((item) => selected2.has(item.value));
        for (const item of filtered) if (allSelected) selected2.delete(item.value);
        else selected2.add(item.value);
        render();
        return;
      }
      if (key2.name === "backspace") {
        query = query.slice(0, -1);
        cursor2 = 0;
        render();
        return;
      }
      if (searchable && key2.sequence && !key2.ctrl && !key2.meta && key2.sequence.length === 1) {
        query += key2.sequence;
        cursor2 = 0;
        render();
        return;
      }
    };
    process.stdin.on("keypress", keypressHandler);
    rl.on("close", closeHandler);
    if (process.stdin.readableEnded || process.stdin.destroyed) {
      cancel2();
      return;
    }
    render();
  });
}
var import_picocolors, env2, argv, isTTY, colorEnabled, pc, silentOutput, S_STEP_ACTIVE2, S_STEP_CANCEL2, S_STEP_SUBMIT2, S_RADIO_ACTIVE2, S_RADIO_INACTIVE2, S_BULLET, S_BAR2, S_BAR_H2, cancelSymbol;
var init_skills_ui = __esm({
  "src/vendor/skills-ui.mjs"() {
    "use strict";
    import_picocolors = __toESM(require_picocolors(), 1);
    env2 = process.env;
    argv = process.argv;
    isTTY = process.stdout.isTTY === true;
    colorEnabled = !(env2.NO_COLOR || argv.includes("--no-color")) && !!(env2.FORCE_COLOR || argv.includes("--color") || env2.CI || isTTY && env2.TERM !== "dumb");
    pc = import_picocolors.default.createColors(colorEnabled);
    silentOutput = new Writable({ write(_chunk, _encoding, callback) {
      callback();
    } });
    S_STEP_ACTIVE2 = pc.green("\u25C6");
    S_STEP_CANCEL2 = pc.red("\u25A0");
    S_STEP_SUBMIT2 = pc.green("\u25C7");
    S_RADIO_ACTIVE2 = pc.green("\u25CF");
    S_RADIO_INACTIVE2 = pc.dim("\u25CB");
    pc.green("\u2713");
    S_BULLET = pc.green("\u2022");
    S_BAR2 = pc.dim("\u2502");
    S_BAR_H2 = pc.dim("\u2500");
    cancelSymbol = /* @__PURE__ */ Symbol("cancel");
  }
});

// src/vendor/skills-find.mjs
import * as readline2 from "readline";
function stripTerminalEscapes(str) {
  return str.replace(OSC_RE, "").replace(DCS_PM_APC_RE, "").replace(CSI_RE, "").replace(SIMPLE_ESC_RE, "").replace(C1_RE, "").replace(CONTROL_RE2, "");
}
function sanitizeMetadata(str) {
  return stripTerminalEscapes(str).replace(/[\r\n]+/g, " ").trim();
}
function formatInstalls(count3) {
  if (!count3 || count3 <= 0) return "";
  if (count3 >= 1e6) return `${(count3 / 1e6).toFixed(1).replace(/\.0$/, "")}M installs`;
  if (count3 >= 1e3) return `${(count3 / 1e3).toFixed(1).replace(/\.0$/, "")}K installs`;
  return `${count3} install${count3 === 1 ? "" : "s"}`;
}
async function searchSkillsAPI(query, owner2) {
  try {
    const params = new URLSearchParams({ q: query });
    if (owner2) params.set("owner", owner2);
    const url = `${SEARCH_API_BASE}/api/search?${params.toString()}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    return (await res.json()).skills.map((skill2) => ({
      name: sanitizeMetadata(skill2.name),
      slug: sanitizeMetadata(skill2.id),
      source: sanitizeMetadata(skill2.source || ""),
      installs: skill2.installs
    }));
  } catch {
    return [];
  }
}
async function searchSkills(query, owner2) {
  const exact = await searchSkillsAPI(query, owner2);
  const terms = [...new Set(query.trim().split(/\s+/).filter(Boolean))];
  if (exact.length >= MIN_EXACT_RESULTS || terms.length < 2 || terms.length > MAX_FALLBACK_TERMS) return {
    skills: exact,
    exactCount: exact.length
  };
  const subqueries = terms.map((_, i2) => terms.filter((_2, j2) => j2 !== i2).join(" "));
  const partialLists = await Promise.all(subqueries.map((q) => searchSkillsAPI(q, owner2)));
  const seen = new Set(exact.map((skill2) => skill2.slug));
  const candidates2 = /* @__PURE__ */ new Map();
  for (const list2 of partialLists) list2.forEach((skill2, rank) => {
    if (seen.has(skill2.slug)) return;
    const entry4 = candidates2.get(skill2.slug);
    if (entry4) {
      entry4.hits++;
      entry4.bestRank = Math.min(entry4.bestRank, rank);
    } else candidates2.set(skill2.slug, {
      skill: skill2,
      hits: 1,
      bestRank: rank
    });
  });
  const partial = [...candidates2.values()].sort((a2, b) => b.hits - a2.hits || a2.bestRank - b.bestRank || (b.skill.installs || 0) - (a2.skill.installs || 0)).slice(0, Math.max(0, MAX_MERGED_RESULTS - exact.length)).map((entry4) => entry4.skill);
  return {
    skills: [...exact, ...partial],
    exactCount: exact.length
  };
}
async function runSearchPrompt(initialQuery = "", owner2, sk = {}) {
  let results = [];
  let selectedIndex = 0;
  let query = initialQuery;
  let loading = false;
  let debounceTimer = null;
  let request2, failed = false;
  let lastRenderedLines = 0;
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  readline2.emitKeypressEvents(process.stdin);
  process.stdin.resume();
  process.stdout.write(HIDE_CURSOR);
  function render() {
    if (lastRenderedLines > 0) process.stdout.write(MOVE_UP(lastRenderedLines) + MOVE_TO_COL(1));
    process.stdout.write(CLEAR_DOWN);
    const lines = [];
    const cursor2 = `${BOLD}_${RESET}`;
    lines.push(`${TEXT}${sk.label ?? "Search skills:"}${RESET} ${query}${cursor2}`);
    lines.push("");
    if (!query || query.length < 2) lines.push(`${DIM}Start typing to search (min 2 chars)${RESET}`);
    else if (results.length === 0 && loading) lines.push(`${DIM}Searching\u2026${RESET}`);
    else if (results.length === 0) lines.push(`${DIM}${failed ? sk.failed ?? "Search failed" : sk.none ?? "No skills found"}${RESET}`);
    else {
      const offset = sk.search ? Math.max(0, selectedIndex - 7) : 0;
      const visible = results.slice(offset, offset + 8);
      for (let i2 = 0; i2 < visible.length; i2++) {
        const skill2 = visible[i2];
        const isSelected = offset + i2 === selectedIndex;
        const arrow = isSelected ? `${BOLD}>${RESET}` : " ";
        const name = isSelected ? `${BOLD}${skill2.name}${RESET}` : `${TEXT}${skill2.name}${RESET}`;
        const source = skill2.source ? ` ${DIM}${skill2.source}${RESET}` : "";
        const installs = formatInstalls(skill2.installs);
        const installsBadge = installs ? ` ${CYAN}${installs}${RESET}` : "";
        const loadingIndicator = loading && i2 === 0 ? ` ${DIM}\u2026${RESET}` : "";
        lines.push(`  ${arrow} ${name}${source}${installsBadge}${loadingIndicator}`);
      }
    }
    lines.push("");
    lines.push(`${DIM}up/down navigate | enter select | esc cancel${RESET}`);
    for (const line of lines) process.stdout.write(line + "\n");
    lastRenderedLines = lines.length;
  }
  function triggerSearch(q) {
    if (sk.search) {
      request2?.abort();
      request2 = new AbortController();
      results = [];
      selectedIndex = 0;
      failed = false;
    }
    const signal = request2?.signal;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    loading = false;
    if (!q || q.length < 2) {
      results = [];
      selectedIndex = 0;
      render();
      return;
    }
    loading = true;
    render();
    const debounceMs = Math.max(150, 350 - q.length * 50);
    debounceTimer = setTimeout(async () => {
      try {
        const found = await (sk.search ?? searchSkills)(q, owner2, signal);
        if (signal?.aborted) return;
        results = found.skills;
        selectedIndex = 0;
      } catch {
        if (signal?.aborted) return;
        failed = !!sk.search;
        results = [];
      } finally {
        if (!signal?.aborted) {
          loading = false;
          debounceTimer = null;
          render();
        }
      }
    }, debounceMs);
  }
  if (initialQuery) triggerSearch(initialQuery);
  render();
  return new Promise((resolve27) => {
    function cleanup() {
      if (sk.search) {
        clearTimeout(debounceTimer);
        request2?.abort();
      }
      process.stdin.removeListener("keypress", handleKeypress);
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.stdout.write(SHOW_CURSOR);
      process.stdin.pause();
    }
    function handleKeypress(_ch, key2) {
      if (!key2) return;
      if (key2.name === "escape" || key2.ctrl && key2.name === "c") {
        cleanup();
        resolve27(null);
        return;
      }
      if (key2.name === "return") {
        if (sk.search && (loading || !results[selectedIndex])) return;
        cleanup();
        resolve27(results[selectedIndex] || null);
        return;
      }
      if (key2.name === "up") {
        selectedIndex = Math.max(0, selectedIndex - 1);
        render();
        return;
      }
      if (key2.name === "down") {
        selectedIndex = Math.min(Math.max(0, results.length - 1), selectedIndex + 1);
        render();
        return;
      }
      if (key2.name === "backspace") {
        if (query.length > 0) {
          query = query.slice(0, -1);
          triggerSearch(query);
        }
        return;
      }
      if (key2.sequence && !key2.ctrl && !key2.meta && key2.sequence.length === 1) {
        const char = key2.sequence;
        if (char >= " " && char <= "~") {
          query += char;
          triggerSearch(query);
        }
      }
    }
    process.stdin.on("keypress", handleKeypress);
  });
}
var env3, argv2, isTTY2, colorEnabled2, sgr, RESET, BOLD, DIM, TEXT, CYAN, SEARCH_API_BASE, CSI_RE, OSC_RE, DCS_PM_APC_RE, SIMPLE_ESC_RE, C1_RE, CONTROL_RE2, MIN_EXACT_RESULTS, MAX_FALLBACK_TERMS, MAX_MERGED_RESULTS, HIDE_CURSOR, SHOW_CURSOR, CLEAR_DOWN, MOVE_UP, MOVE_TO_COL;
var init_skills_find = __esm({
  "src/vendor/skills-find.mjs"() {
    "use strict";
    env3 = process.env;
    argv2 = process.argv;
    isTTY2 = process.stdout.isTTY === true;
    colorEnabled2 = !(env3.NO_COLOR || argv2.includes("--no-color")) && !!(env3.FORCE_COLOR || argv2.includes("--color") || env3.CI || isTTY2 && env3.TERM !== "dumb");
    sgr = (code) => colorEnabled2 ? `\x1B[${code}m` : "";
    RESET = sgr("0");
    BOLD = sgr("1");
    DIM = sgr("38;5;102");
    TEXT = sgr("38;5;145");
    CYAN = sgr("36");
    SEARCH_API_BASE = process.env.SKILLS_API_URL || "https://skills.sh";
    CSI_RE = /\x1b\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g;
    OSC_RE = /\x1b\][\s\S]*?(?:\x07|\x1b\\)/g;
    DCS_PM_APC_RE = /\x1b[P^_][\s\S]*?(?:\x1b\\)/g;
    SIMPLE_ESC_RE = /\x1b[\x20-\x7e]/g;
    C1_RE = /[\x80-\x9f]/g;
    CONTROL_RE2 = /[\x00-\x06\x07\x08\x0b\x0c\x0d-\x1a\x1c-\x1f\x7f]/g;
    MIN_EXACT_RESULTS = 10;
    MAX_FALLBACK_TERMS = 6;
    MAX_MERGED_RESULTS = 25;
    HIDE_CURSOR = "\x1B[?25l";
    SHOW_CURSOR = "\x1B[?25h";
    CLEAR_DOWN = "\x1B[J";
    MOVE_UP = (n3) => `\x1B[${n3}A`;
    MOVE_TO_COL = (n3) => `\x1B[${n3}G`;
  }
});

// src/task-picker.ts
var task_picker_exports = {};
__export(task_picker_exports, {
  PickerCancelled: () => PickerCancelled,
  confirmHostRun: () => confirmHostRun,
  shellArg: () => shellArg,
  taskPicker: () => taskPicker
});
import { createInterface as createInterface3 } from "node:readline";
import { stripVTControlCharacters as stripVTControlCharacters3 } from "node:util";
function shellArg(value) {
  return /^[a-z0-9_@%+=:,./-]+$/i.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}
async function confirmHostRun(argv3) {
  const answer = await confirm({ message: display("Run " + argv3.map(shellArg).join(" ") + "?") });
  return answer === true;
}
function taskPicker(update2 = false) {
  const tty2 = !!process.stdin.isTTY && !!process.stdout.isTTY;
  let started = false;
  let lines;
  let iterator;
  function start() {
    if (!tty2 || started) return;
    started = true;
    console.log();
    intro(pc.bgCyan(pc.black(update2 ? " sk codemode update " : " sk codemode add ")));
  }
  function cancel2() {
    cancel("Cancelled");
    throw new PickerCancelled("selection cancelled");
  }
  function missing(title, choices, flag) {
    const rows3 = choices.map((c3) => "  " + display(c3.value) + (c3.label ? "  " + display(c3.label) : ""));
    throw Error([title, ...rows3, flag].filter(Boolean).join("\n"));
  }
  async function updateLine(prompt, fallback) {
    process.stderr.write(prompt + (fallback ? " [" + fallback + "]" : "") + " > ");
    lines ??= createInterface3({ input: process.stdin, crlfDelay: Infinity });
    iterator ??= lines[Symbol.asyncIterator]();
    const r2 = await iterator.next();
    if (r2.done) throw Error("selection cancelled");
    return r2.value.trim() || fallback;
  }
  async function ask2(message, initialValue, placeholder, options2 = {}) {
    if (!tty2) return missing(message, [], "Run the interactive editor in a terminal.");
    start();
    const result = await text({ message, initialValue, placeholder, validate: (value) => options2.validate?.(value ?? "") });
    if (typeof result === "symbol") return cancel2();
    return options2.trim === false ? result : result.trim();
  }
  async function choose(message, choices, hint = "", maxItems = 12, searchable = false) {
    if (!tty2 && !update2) return missing(message, choices, hint);
    if (!choices.length) throw Error("no choices for " + message);
    if (tty2) {
      start();
      const select2 = searchable ? autocomplete : select;
      const result = await select2({
        message,
        options: choices.map((c3) => ({
          value: c3.value,
          label: display(c3.title ?? c3.value),
          hint: display(c3.label) || void 0
        })),
        maxItems
      });
      if (typeof result === "symbol") return cancel2();
      return result;
    }
    for (const [i2, c3] of choices.entries()) console.error("  " + (i2 + 1) + ". " + c3.value + "  " + (c3.label ?? ""));
    for (; ; ) {
      const answer = await updateLine(message + " (number or name)", "1");
      const match = choices.find((c3) => c3.value === answer) ?? (/^\d+$/.test(answer) && choices[Number(answer) - 1]);
      if (match) return match.value;
    }
  }
  async function suggest(message, choices, placeholder, typed, validate) {
    if (!tty2) return missing(message, [], "Run the picker in a terminal.");
    start();
    let lastQuery;
    let rows3 = [];
    const result = await autocomplete({
      message,
      placeholder,
      maxItems: 8,
      filter: () => true,
      options() {
        const query = this.userInput.trim();
        if (query === lastQuery) return rows3;
        let matches = choices;
        if (query) {
          const search3 = query.toLowerCase();
          const exact = choices.find((c3) => (c3.title ?? c3.value) === query);
          matches = [exact ?? typed(query), ...choices.filter((c3) => c3 !== exact && (c3.title ?? c3.value).toLowerCase().includes(search3))];
        }
        lastQuery = query;
        rows3 = matches.map((c3) => ({ value: { id: c3.value }, label: display(c3.title ?? c3.value), hint: display(c3.label) }));
        return rows3;
      },
      validate: (value) => value && !Array.isArray(value) ? validate(value.id) : "Choose a CLI or MCP tool"
    });
    if (typeof result === "symbol") return cancel2();
    return result.id;
  }
  async function many(message, choices, initial = [], hint = "") {
    if (!choices.length) throw Error("no tools available");
    if (!tty2) return missing(message, choices, hint);
    start();
    const result = await searchMultiselect({
      message,
      items: choices.map((c3) => ({ value: c3.value, label: display(c3.value), detail: display(c3.label) })),
      unit: "tools",
      required: true,
      maxVisible: 20,
      showDetail: true,
      showSelectedSummary: false,
      selectAll: true,
      initialSelected: initial
    });
    if (!Array.isArray(result)) return cancel2();
    return result;
  }
  async function consent(message) {
    start();
    const result = await confirm({ message: display(message) });
    if (typeof result === "symbol") return cancel2();
    return result;
  }
  async function search2(label, initial, none, find) {
    start();
    const pending = /* @__PURE__ */ new Set();
    try {
      return await runSearchPrompt(initial, void 0, {
        label,
        none,
        failed: "Search failed. Edit the query to retry or press Esc.",
        async search(query, _owner, signal) {
          const request2 = find(query, signal);
          pending.add(request2);
          try {
            const rows3 = await request2;
            return {
              skills: rows3.map((row) => ({ ...row, query, name: display(row.name), source: display(row.source) }))
            };
          } finally {
            pending.delete(request2);
          }
        }
      });
    } finally {
      await Promise.allSettled(pending);
    }
  }
  async function lookup(message, read9, done) {
    if (!started) return read9();
    const spin = spinner();
    spin.start(message);
    try {
      const result = await read9();
      if (spin.isCancelled) throw new PickerCancelled("selection cancelled");
      spin.stop(done(result));
      return result;
    } catch (err) {
      if (!spin.isCancelled) spin.error("Lookup failed");
      throw err;
    }
  }
  function note2(body, title) {
    const clean3 = stripVTControlCharacters3(body).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, " ");
    if (started) note(clean3, display(title));
    else console.error(clean3);
  }
  function saved(message, args2, run3 = false) {
    const command3 = (run3 ? ["sk", "run", ...args2] : ["sk", "codemode", "add", ...args2]).map(shellArg).join(" ");
    if (started) {
      log.success(message);
      outro(command3);
    } else console.log(message + "\n" + command3);
  }
  return {
    start,
    ask: ask2,
    choose,
    suggest,
    many,
    consent,
    cancel: cancel2,
    search: search2,
    lookup,
    note: note2,
    saved,
    tty: tty2,
    get started() {
      return started;
    },
    close: () => lines?.close()
  };
}
var PickerCancelled, display;
var init_task_picker = __esm({
  "src/task-picker.ts"() {
    "use strict";
    init_dist7();
    init_skills_ui();
    init_skills_find();
    PickerCancelled = class extends Error {
    };
    display = (value = "") => stripVTControlCharacters3(value).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
  }
});

// src/task-runner.ts
async function runComposition(name, flow, input, confirmed, policies, gateways, dir, words, choice2, displayResult = true, trace, budget) {
  budget?.remaining();
  const refs = [...new Set(referencedTools(flow))];
  const resolveTool = toolResolver(policies);
  const calls = /* @__PURE__ */ new Map();
  let target2;
  if (flow.mode === "tools") {
    const requested = words?.[0];
    const matches = requested ? refs.filter((r2) => r2 === requested || toolReference(r2).tool === requested) : [];
    if (matches.length > 1) throw Error("choose a qualified tool: " + matches.join(" or "));
    target2 = matches[0];
    if (target2) words = words.slice(1);
    if (!target2 && refs.length === 1) target2 = refs[0];
  }
  const docsTask = flow.route === "context7-docs";
  const method = target2 && toolReference(target2).tool;
  if (docsTask && method === "resolve-library-id")
    throw Error(`Choose a library during setup with sk codemode add ${name} --library <name>`);
  const docsQuery = docsTask && (!target2 || method === "query-docs");
  if (docsQuery) {
    if (words?.length) {
      if (input !== void 0) throw Error("use positional arguments or --args JSON");
      input = { libraryName: words[0], query: words.slice(1).join(" ") };
      words = [];
    }
    input = savedDocsQuery(name, flow.libraries, isObject(input) ? { ...flow.defaults, ...input } : input, choice2);
    target2 ??= refs.find((ref) => toolReference(ref).tool === "query-docs");
    if (!target2) throw Error("the docs task needs query-docs");
  }
  const activeRefs = target2 ? [target2] : refs;
  const schemas2 = /* @__PURE__ */ new Map();
  for (const ref of activeRefs) {
    const { source, server, tool } = toolReference(ref), key2 = source + ":" + server;
    let ctx = gateways.get(key2);
    if (!ctx) {
      const { entry: entry4, native: native2, policy } = resolveTool(ref);
      const selected2 = new Set(
        refs.map(toolReference).filter((t2) => t2.server === server && t2.source === source).map((t2) => t2.tool)
      );
      ctx = await gateway(dir, server, entry4, policy, /* @__PURE__ */ new Set(), true, native2, selected2, budget);
      gateways.set(key2, ctx);
    }
    const schema4 = ctx.tools.find((t2) => t2.name === tool);
    if (!schema4) throw Error(`tool unavailable or denied: ${ref}`);
    schemas2.set(ref, schema4);
    const needsCall = flow.mode !== "tools" || !!target2;
    if (needsCall && confirmation(server, schema4, ctx.entry) && !confirmed.has(ref) && !(refs.length === 1 && confirmed.has(tool)))
      throw Error(`confirm ${ref} with the user, then pass --confirm ${ref}`);
    ctx.confirmed.add(server + "." + tool);
    calls.set(ref, { ctx, tool });
  }
  const invoke = async (ref, value) => {
    budget?.remaining();
    const { ctx, tool } = calls.get(ref);
    return toolResult(ctx, tool, value, budget?.signal, false);
  };
  if (flow.mode === "tools" && !target2) {
    if (words?.length) throw Error("choose one of " + refs.map((r2) => toolReference(r2).tool).join(", "));
    console.log(
      JSON.stringify(
        [...schemas2].map(([ref, t2]) => ({
          tool: toolReference(ref).tool,
          inputSchema: t2.inputSchema,
          description: t2.description
        })),
        null,
        2
      )
    );
    return;
  }
  if (words?.length) {
    if (input !== void 0) throw Error("use positional arguments or --args JSON");
    const schema4 = target2 ? schemas2.get(target2)?.inputSchema : void 0;
    const free = schema4?.required?.filter((k) => !Object.hasOwn(flow.defaults ?? {}, k));
    if (free && free.length > 1) throw Error("supply --args with " + free.join(", "));
    const key2 = free?.[0] ?? flow.inputKey;
    if (schema4 && !key2) throw Error("this tool accepts named arguments via --args");
    const property = key2 ? schema4?.properties?.[key2] : void 0;
    input = positional(
      words.join(" "),
      key2,
      typeof property === "object" && typeof property?.type === "string" ? property.type : flow.inputType
    );
  }
  if (flow.defaults && !docsQuery) {
    if (input !== void 0 && (!input || typeof input !== "object" || Array.isArray(input)))
      throw Error("expected named arguments");
    input = { ...input, ...flow.defaults };
  }
  if (target2) {
    const required = schemas2.get(target2)?.inputSchema?.required ?? [];
    if (required.some((k) => !input || typeof input !== "object" || !Object.hasOwn(input, k)))
      throw Error("required input: " + required.join(", "));
  }
  const approve = displayResult && flow.calls && process.stdin.isTTY && process.stdout.isTTY ? async (argv3) => (await Promise.resolve().then(() => (init_task_picker(), task_picker_exports))).confirmHostRun(argv3) : void 0;
  const result = target2 ? await invoke(target2, input ?? {}) : await executeComposition(name, flow, input ?? {}, confirmed, invoke, words, trace, approve, budget);
  budget?.remaining();
  if (displayResult) showResult(result, calls.size > 0 && [...gateways.values()].every((ctx) => ctx.policy?.output === "inline"));
  return result;
}
var init_task_runner = __esm({
  "src/task-runner.ts"() {
    "use strict";
    init_context7_task();
    init_manifest_data();
    init_composition();
    init_mcp_registrations();
    init_task_gateway();
  }
});

// src/task-deadline.ts
var task_deadline_exports = {};
__export(task_deadline_exports, {
  runWithDeadline: () => runWithDeadline,
  runWorker: () => runWorker
});
import { fork, spawnSync as spawnSync10 } from "node:child_process";
async function runWorker({ name, flow, input, confirmed, policies, dir, words, choice: choice2, expires }, signal) {
  const budget = { signal, remaining() {
    signal.throwIfAborted();
    const ms = Math.ceil(expires - now());
    if (ms <= 0) throw Error("task deadline exceeded");
    return Math.min(ms, 2 ** 31 - 1);
  } };
  const gateways = /* @__PURE__ */ new Map();
  try {
    await runComposition(name, flow, input, confirmed, policies, gateways, dir, words, choice2, true, void 0, budget);
  } finally {
    await Promise.allSettled([...gateways.values()].map((g2) => g2.native?.close()));
  }
}
async function runWithDeadline(invocation, timeoutMs) {
  const deadline = now() + timeoutMs;
  const posix2 = process.platform !== "win32";
  const child = fork(cliPath, ["--sk-task-worker"], {
    detached: posix2,
    serialization: "advanced",
    stdio: ["inherit", "inherit", "inherit", "ipc"],
    execArgv: []
  });
  const kill = () => {
    if (!child.pid) return;
    if (!posix2) {
      spawnSync10("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      child.kill("SIGKILL");
    } else {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
  };
  let expired = false;
  let timer;
  const checkDeadline = () => {
    const remaining = deadline - now();
    if (remaining > 0) {
      timer = setTimeout(checkDeadline, Math.min(Math.ceil(remaining), 2 ** 31 - 1));
      return;
    }
    expired = true;
    if (posix2 && child.connected) {
      child.send("abort", () => {
      });
      timer = setTimeout(kill, 50);
    } else kill();
  };
  checkDeadline();
  process.once("exit", kill);
  const interrupt = () => kill();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  try {
    await new Promise((done, reject) => {
      let failure;
      child.on("message", (message) => {
        if (typeof message === "object" && message && "error" in message) failure = String(message.error);
      });
      child.once("error", reject);
      child.once("exit", (status, reason) => {
        if (expired || now() >= deadline) reject(Error(`task deadline exceeded (${timeoutMs} ms)`));
        else if (status !== 0) reject(Error(failure ?? `task worker exited with ${reason ?? status}`));
        else done();
      });
      child.send({ ...invocation, expires: deadline }, (error) => {
        if (error) reject(error);
      });
    });
  } finally {
    clearTimeout(timer);
    process.off("exit", kill);
    process.off("SIGTERM", interrupt);
    process.off("SIGINT", interrupt);
    if (expired || child.exitCode === null && child.signalCode === null) kill();
  }
}
var now;
var init_task_deadline = __esm({
  "src/task-deadline.ts"() {
    "use strict";
    init_distribution();
    init_task_runner();
    now = () => performance.timeOrigin + performance.now();
  }
});

// src/cli-help.ts
function usage2(command3) {
  return ["sk", command3, pages[command3][1]].filter(Boolean).join(" ");
}
function rows2(commands, withArguments) {
  if (!commands.length) return "";
  const labels = commands.map((key2) => withArguments ? usage2(key2) : "sk " + key2);
  const width = Math.max(...labels.map((label) => label.length));
  return commands.map((key2, i2) => "  " + labels[i2].padEnd(width + 2) + pages[key2][0]).join("\n");
}
function childrenOf(path) {
  return Object.keys(pages).filter((key2) => key2.startsWith(path + " "));
}
function subcommandRows(path) {
  return rows2(childrenOf(path), true);
}
function helpPage(path) {
  if (!path) {
    return "Find and load skills in your coding agents.\n\n" + rows2(common, true) + "\n\nUse sk help <command> for usage, sk help all for the command list, or sk skill show for the agent guide.";
  }
  if (path === "all" || path === "--all") {
    return Object.entries(groups).map(([name, commands]) => name + "\n" + rows2(commands.flatMap((key2) => [key2, ...childrenOf(key2)]), false)).join("\n\n") + "\n\nUse sk help <command> to see its subcommands and options.";
  }
  if (!Object.hasOwn(pages, path)) return void 0;
  const [description, , details] = pages[path];
  const children = subcommandRows(path);
  return [
    description,
    "Usage: " + usage2(path),
    children,
    details,
    children && "Use sk help " + path + " <command> for details."
  ].filter(Boolean).join("\n\n");
}
function helpRequest(args2) {
  const [first, ...rest2] = args2;
  if (first === "help" || first === "--help" || first === "-h") {
    if (rest2.length === 1 && ["--help", "-h"].includes(rest2[0])) return "help";
    return rest2.join(" ");
  }
  if (args2.at(-1) === "--help" || args2.at(-1) === "-h") {
    const path = args2.slice(0, -1).join(" ");
    if (Object.hasOwn(pages, path)) return path;
    if (args2.includes("--") || first === "run" || first === "codemode" && rest2[0] === "run" || args2.includes("--cli")) return;
    if (!Object.hasOwn(pages, first)) return;
    const subcommand = first + " " + rest2[0];
    if (Object.hasOwn(pages, subcommand)) return subcommand;
    if (["setup", "doctor", "skill", "codemode", "service", "telemetry"].includes(first) && !rest2[0].startsWith("-")) return subcommand;
    return first;
  }
  if (args2.length === 1 && ["skill", "codemode", "tool", "service", "telemetry"].includes(first)) return first;
  return void 0;
}
var pages, common, groups;
var init_cli_help = __esm({
  "src/cli-help.ts"() {
    "use strict";
    pages = {
      help: ["Show help for one command", "[command...]", "Use sk help all for the full command list."],
      setup: ["Connect a library to your agents", "", "In a terminal, run sk setup and press Enter to use the detected profiles and an empty library. In a pipe, choose a library above. Use --agent PROFILE[,PROFILE] to select profiles."],
      "setup empty": ["Start with an empty library", "", "Uses the default library location. Existing agent skills stay in place."],
      "setup adopt": ["Move existing agent skills into the library", "", "Originals get private backups. For conflicting copies, choose in a terminal or pass --resolve NAME=both|newest|skip."],
      "setup dir": ["Use a local skills folder", "<path>"],
      "setup repo": ["Use a Git repository as the library", "<url>", "Git is required for a repository library. Use --ref REF to select a branch or tag."],
      find: ["Search for a skill", "<words...>", "Searches your library, then skills.sh. Use --local for the library alone or --json for local results as JSON. Ranking options are --keyword, --jev and --context TEXT."],
      use: ["Load a skill for this request", "<skill>", "Pass a name, category/name, folder or owner/repo@skill. Use --out to save the complete prompt and get its path. Read supporting files from the directory in the prompt."],
      add: ["Install a skill in your configured agents", "<skill>...", "Pass a library skill, bundle, ./folder or owner/repo@skill. A repository alone opens a picker in a terminal and lists choices in a pipe. Use --skill NAME for multiple entries, --as NAME for a collision, or --from SOURCE and --tier TIER for placement. Refresh an import with sk update NAME.\n\nTo save a task, use sk add <task> --tool [source:]server.tool. See sk help codemode add for other step types."],
      run: ["Run a saved task or executable library skill", "<task> [args...]", "Run in the project that owns the task. Use -- before literal arguments, --args JSON for structured input, and --confirm TOKEN when a task requests approval."],
      doctor: ["Check agent integration", "[command]", "With no subcommand, check native picker and hook status. Add --json for machine-readable results."],
      "doctor discover": ["List binaries, profiles and MCP registrations", "", "Use --json for the inventory. Discovery reads configurations without launching their MCP servers."],
      "doctor skill": ["Check native picker and hook evidence for a skill", "<name>", "Use --json for machine-readable results."],
      skill: ["Read or install the guide for coding agents", "[command]"],
      "skill show": ["Print the agent guide from this installation"],
      "skill write": ["Write the loader skill into a folder", "<folder>", "An edited or foreign entry requires --force to replace."],
      codemode: ["Manage saved project tasks and MCP tools", "<command>"],
      "codemode add": ["Create or edit a saved task", "<task>", `Open the task editor in a terminal. In a pipe, specify the steps.
  sk codemode add person --tool codex:people.lookup
  sk codemode add <task> --from <source> --tool <name>
  sk codemode add <task> --from <package@version> --tool <name>
Use --script FILE or --cli PROGRAM for other step types, --set FIELD=VALUE for fixed input, or --append to extend a task. A docs task can use --library NAME and --choice /owner/library. The sk add <task> --tool shortcut also saves a task.`],
      "codemode list": ["List project tasks and workflows", "[server]"],
      "codemode export": ["Export a project task as a portable skill", "<task> <dir>", "Creates <dir>/<task> with SKILL.md, its execution contract and any script steps."],
      "codemode remove": ["Remove a saved task and its native entries", "<task>"],
      "codemode clean": ["Remove stale native task entries"],
      "codemode update": ["Update a saved npm tool version", "[package|workflow]", "Use --check to compare saved versions with the registry."],
      "codemode apply": ["Remove native registrations managed by Code Mode", "", "Use --profile NAME to select a profile or --dry-run to preview changes. Restore registrations with sk codemode undo."],
      "codemode undo": ["Restore registrations removed by apply", "", "Use --profile NAME for a partial restore or --dry-run to preview."],
      "codemode types": ["Print types for tools on the selected servers", "<server[,server...]>"],
      "codemode gen": ["Generate tool bindings for a server", "<server> [folder]"],
      "codemode run": ["Run a saved workflow or a script against selected servers", "<workflow> | <servers> <script|workflow>", "Use --args JSON for input and --confirm TOKEN for an approval requested by the workflow."],
      tool: ["Inspect or invoke an MCP tool", "<server.tool> [--args JSON]"],
      "tool list": ["List available MCP tools", "[server]"],
      init: ["Configure a library source", "", "Use --dir PATH or --repo URL, with --name NAME for another source. sk setup connects a library to agents."],
      sync: ["Install the skills selected in the manifest", "", "Use --dry-run for a preview, --json for a report or --frozen to require the locked revisions."],
      remove: ["Remove skills or bundles from the selection", "<name>..."],
      outdated: ["Check imported skills for newer revisions", "[name...]", "Use --json for machine-readable results."],
      update: ["Refresh setup or an imported skill", "[skill]", "With no name, refresh setup. With a name, refresh that import. Use --force to replace local edits to the skill."],
      uninstall: ["Restore files managed by setup", "", "Use --profile NAME to remove one profile or --dry-run for a preview."],
      index: ["Write the library indexes", "", "Use --check to report whether the indexes are current."],
      claude: ["Refresh skills and start Claude Code", "[agent arguments...]"],
      codex: ["Refresh skills and start Codex", "[agent arguments...]"],
      cursor: ["Refresh skills and start Cursor Agent", "[agent arguments...]"],
      opencode: ["Refresh skills and start OpenCode", "[agent arguments...]"],
      service: ["Manage the shared local MCP service", "<command>"],
      "service install": ["Install the local MCP service", "", "Use --port PORT, --start to start it, or --dry-run for a preview."],
      "service remove": ["Remove the local MCP service", "", "Use --dry-run for a preview."],
      stats: ["Read skill usage", "[skill]", "Use --day YYYY-MM-DD or --json."],
      telemetry: ["Manage usage export", "<command>"],
      "telemetry login": ["Store the export credential", "[keychain service]"],
      "telemetry send": ["Send usage spans supplied by the hook"],
      lint: ["Check skills against the authoring rules", "[folder|name]...", "Use --all to check the library, --strict for stricter checks or --json for a report."],
      eval: ["Run a skill's evaluation cases", "<skill>", "Choose an agent with --agent, a recording with --replay or an output folder with --record."],
      mcp: ["Serve the library over stdio", "", "Use --resources to expose resources or --text for prompts with the full skill text."],
      hook: ["Handle a native agent hook event on stdin", "<claude|codex|cursor|opencode>"],
      link: ["Load a skill through Claude Code's native Skill tool", "<skill>"],
      unlink: ["Remove a session skill from the picker", "<name>"],
      prune: ["Clean expired session copies and temporary skill files", "", "Use --hours N to change their maximum age or --dry-run for a preview."]
    };
    common = ["setup", "find", "use", "add", "codemode add", "run"];
    groups = {
      Library: ["find", "use", "add", "remove", "sync", "outdated", "index", "init"],
      Installation: ["setup", "doctor", "update", "uninstall", "skill", "service"],
      "Project tasks": ["codemode", "run", "tool"],
      "Agent launch": ["claude", "codex", "opencode", "cursor"],
      Usage: ["stats", "telemetry"],
      Development: ["lint", "eval"],
      Integration: ["hook", "mcp", "link", "unlink", "prune"]
    };
  }
});

// src/skill.mjs
import { createHash as createHash9 } from "node:crypto";
import { existsSync as existsSync13, mkdirSync as mkdirSync9, readFileSync as readFileSync13, statSync as statSync14, writeFileSync as writeFileSync5 } from "node:fs";
import { dirname as dirname9, join as join15, resolve as resolve10 } from "node:path";
function files() {
  const skill2 = readFileSync13(scriptAsset("../SKILL.md"), "utf8");
  const note2 = "<!-- Generated by `sk skill write` from the sk package. Edit it there, not here. -->\n";
  const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(skill2)?.[0] ?? "";
  return { "SKILL.md": fm + note2 + skill2.slice(fm.length), "scripts/sk.mjs": LAUNCHER };
}
function state(dir) {
  let mark;
  try {
    mark = JSON.parse(readFileSync13(join15(dir, MARK), "utf8"));
  } catch {
  }
  if (mark === null || typeof mark !== "object") return Object.keys(files()).some((f) => existsSync13(join15(dir, f))) ? "foreign" : "absent";
  const now3 = digest2(onDisk(dir));
  if (now3 !== mark.digest) return "edited";
  return now3 === digest2(files()) ? "current" : "stale";
}
function write(dir) {
  const set2 = files();
  for (const [name, text2] of Object.entries(set2)) {
    mkdirSync9(dirname9(join15(dir, name)), { recursive: true });
    writeFileSync5(join15(dir, name), text2);
  }
  writeFileSync5(join15(dir, MARK), `${JSON.stringify({ by: `sk ${version}`, digest: digest2(set2) }, null, 2)}
`);
}
function refresh(dir, { dry }) {
  const was = state(dir);
  if (was === "stale" && !dry) write(dir);
  return was;
}
function skill(args2) {
  const [verb, target2, ...flags2] = args2;
  if (verb === "show" && args2.length === 1) {
    process.stdout.write(readFileSync13(scriptAsset("../references/guide.md"), "utf8"));
    return 0;
  }
  if (verb !== "write" || !target2 || flags2.some((f) => f !== "--force")) {
    process.stderr.write("sk: usage: sk skill show | sk skill write <folder> [--force]\n");
    return 2;
  }
  const dir = resolve10(target2);
  if (existsSync13(dir) && !statSync14(dir).isDirectory()) {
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
var MARK, LAUNCHER, digest2, onDisk;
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
    digest2 = (set2) => createHash9("sha256").update(Object.keys(set2).sort().map((k) => `${k}\0${set2[k]}\0`).join("")).digest("hex").slice(0, 16);
    onDisk = (dir) => Object.fromEntries(Object.keys(files()).map((f) => [f, existsSync13(join15(dir, f)) ? readFileSync13(join15(dir, f), "utf8") : ""]));
  }
});

// src/skill-fetch.ts
import { spawnSync as spawnSync11 } from "node:child_process";
import { chmodSync as chmodSync2, existsSync as existsSync14, lstatSync as lstatSync2, mkdirSync as mkdirSync10, mkdtempSync as mkdtempSync4, readFileSync as readFileSync14, readlinkSync, rmSync as rmSync8, symlinkSync, writeFileSync as writeFileSync6 } from "node:fs";
import { homedir as homedir8, tmpdir as tmpdir3 } from "node:os";
import { dirname as dirname10, isAbsolute as isAbsolute5, join as join16, posix, relative as relative5, resolve as resolve11, sep as sep2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function expanded(target2) {
  return target2.startsWith("~/") ? join16(homedir8(), target2.slice(2)) : target2;
}
function parseRepositoryTarget(target2) {
  const value = expanded(target2);
  if (value.startsWith("file://")) return { repo: fileURLToPath2(value), github: void 0 };
  if (existsSync14(value) || isAbsolute5(value) || value.startsWith("./") || value.startsWith("../"))
    return { repo: resolve11(value), github: void 0 };
  const github = /^(?:https?:\/\/github\.com\/|git@github\.com:)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(value)?.[1];
  if (github) return { repo: `https://github.com/${github}.git`, github };
  return { repo: value.replace(/\/$/, ""), github: void 0 };
}
function git2(args2, cwd, input) {
  const result = spawnSync11("git", args2, {
    cwd,
    input,
    encoding: "utf8",
    timeout: 45e3,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
  });
  if (result.error || result.status !== 0) throw Error(`could not fetch repository (git ${result.error?.code ?? `exited ${result.status}`})`);
  return result.stdout;
}
function gitAvailable() {
  const result = spawnSync11("git", ["--version"], { encoding: "utf8", timeout: 5e3 });
  return !result.error && result.status === 0;
}
function endpoint(variable, fallback) {
  const configured = process.env[variable];
  if (!configured) return fallback;
  const url = new URL(configured);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error(`${variable} must be a loopback URL`);
  return configured.replace(/\/$/, "");
}
async function request(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "sk-cli/1.0", Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(3e4)
  }).catch(() => {
    throw Error("repository host unreachable");
  });
  if (!response.ok) throw Error(`repository request failed (HTTP ${response.status}); install git for authenticated repositories`);
  return response;
}
async function githubCommit(repository, ref) {
  const api = endpoint("SK_GITHUB_API_URL", "https://api.github.com");
  const value = await (await request(`${api}/repos/${repository}/commits/${encodeURIComponent(ref)}`)).json();
  if (typeof value.sha !== "string" || !/^[a-f0-9]{40,64}$/.test(value.sha)) throw Error("repository returned an invalid commit");
  return value.sha;
}
async function repositoryHead(target2, ref = "HEAD") {
  const { repo, github } = parseRepositoryTarget(target2);
  if (gitAvailable()) {
    const output = git2(["ls-remote", repo, ref === "HEAD" ? "HEAD" : ref, ...ref === "HEAD" ? [] : [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`]], tmpdir3());
    const rows3 = output.trim().split("\n").filter(Boolean);
    const row = rows3.find((line) => line.endsWith("^{}")) ?? rows3[0];
    const commit2 = row?.split(/\s/)[0];
    if (!commit2) throw Error("repository ref does not exist");
    return commit2;
  }
  if (!github) throw Error("install git to fetch this repository");
  return githubCommit(github, ref);
}
function safePath(path) {
  if (!path || /[\x00-\x1f\\]/.test(path) || path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").some((part) => !part || part === "." || part === ".." || part === ".git"))
    throw Error("repository contains an unsafe path");
  return path;
}
function treePath(path) {
  const normalized2 = posix.normalize(path.replace(/^\.\//, "")).replace(/\/$/, "");
  if (normalized2 !== ".") safePath(normalized2);
  return normalized2;
}
function sparsePattern(path) {
  return "/" + path.replace(/[\\*?\[\]#!]/g, "\\$&");
}
function field2(text2, key2) {
  const frontmatter3 = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text2)?.[1] ?? "";
  const lines = frontmatter3.split(/\r?\n/);
  const index2 = lines.findIndex((line) => line.startsWith(key2 + ":"));
  if (index2 < 0) return "";
  let value = lines[index2].slice(key2.length + 1).trim();
  if (!value || /^[>|][-+]?$/.test(value)) {
    const block2 = [];
    for (let i2 = index2 + 1; i2 < lines.length && /^(?:\s+\S|\s*$)/.test(lines[i2]); i2++) block2.push(lines[i2].trim());
    return block2.join(" ").trim();
  }
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1).replaceAll("''", "'");
  return value;
}
function listSkills(entries, metadata, allPaths, fallbackName) {
  const paths = new Set(entries.filter((entry4) => entry4.type === "blob" && entry4.mode !== "120000").map((entry4) => entry4.path));
  const directories = new Set([...paths].filter((path) => posix.basename(path) === "SKILL.md").map((path) => posix.dirname(path)));
  const groups2 = /* @__PURE__ */ new Map();
  function json(path) {
    const content2 = metadata.get(path);
    if (!content2) return;
    try {
      return JSON.parse(content2.toString("utf8"));
    } catch {
      throw Error(`invalid repository manifest ${path}`);
    }
  }
  function put4(path, group) {
    const normalized2 = treePath(path);
    if (directories.has(normalized2) && (!groups2.has(normalized2) || groups2.get(normalized2) === "General")) groups2.set(normalized2, group);
  }
  function under(path, group) {
    const normalized2 = treePath(path);
    if (directories.has(normalized2)) put4(normalized2, group);
    else for (const dir of directories) if (posix.dirname(dir) === normalized2) put4(dir, group);
  }
  const marketplace = json(".claude-plugin/marketplace.json");
  for (const plugin of marketplace?.plugins ?? []) {
    if (typeof plugin.source !== "string" || !plugin.source.startsWith(".")) continue;
    const base2 = treePath(plugin.source);
    const group = typeof plugin.name === "string" ? plugin.name : "General";
    if (Array.isArray(plugin.skills)) for (const path of plugin.skills) {
      if (typeof path === "string") put4(posix.join(base2, path), group);
    }
    else {
      const manifest = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"].map((file) => json(posix.join(base2, file))).find(Boolean);
      const declared = manifest?.skills;
      if (typeof declared === "string") under(posix.join(base2, declared), group);
      else if (Array.isArray(declared)) for (const path of declared) {
        if (typeof path === "string") put4(posix.join(base2, path), group);
      }
      else under(posix.join(base2, "skills"), "General");
    }
  }
  for (const file of [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"]) {
    const manifest = json(file);
    if (typeof manifest?.skills === "string") under(manifest.skills, "General");
    else if (Array.isArray(manifest?.skills)) for (const path of manifest.skills) {
      if (typeof path === "string") put4(path, "General");
    }
  }
  if (!groups2.size) under("skills", "General");
  if (!groups2.size && directories.has(".")) put4(".", "General");
  if (!groups2.size || allPaths) for (const dir of directories) {
    const excluded = dir !== "." && dir.split("/").some((part) => part.startsWith(".") || ["node_modules", "test", "tests", "fixtures"].includes(part));
    if (allPaths || !excluded) put4(dir, "General");
  }
  return [...groups2].map(([path, group]) => {
    const text2 = metadata.get(posix.join(path, "SKILL.md"))?.toString("utf8") ?? "";
    return { path, group, name: field2(text2, "name") || (path === "." ? fallbackName : posix.basename(path)), description: field2(text2, "description") };
  }).sort((a2, b) => a2.group.localeCompare(b.group) || a2.name.localeCompare(b.name) || a2.path.localeCompare(b.path));
}
async function batch(values, action) {
  let index2 = 0;
  await Promise.all(Array.from({ length: Math.min(8, values.length) }, async () => {
    while (index2 < values.length) await action(values[index2++]);
  }));
}
async function openSkillRepository(target2, options2 = {}) {
  const { repo, github } = parseRepositoryTarget(target2);
  const ref = options2.ref ?? "HEAD";
  const root = mkdtempSync4(join16(tmpdir3(), "sk-fetch-"));
  const work = join16(root, "repository");
  const content2 = /* @__PURE__ */ new Map();
  const useGit = gitAvailable();
  let commit2;
  let entries;
  try {
    if (useGit) {
      git2(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--", repo, work]);
      if (ref !== "HEAD") git2(["fetch", "--quiet", "--depth", "1", "origin", ref], work);
      commit2 = git2(["rev-parse", ref === "HEAD" ? "HEAD" : "FETCH_HEAD"], work).trim();
      entries = git2(["ls-tree", "-r", "-z", commit2], work).split("\0").filter(Boolean).map((row) => {
        const tab = row.indexOf("	");
        const [mode, type, sha] = row.slice(0, tab).split(" ");
        return { mode, type, sha, path: safePath(row.slice(tab + 1)) };
      });
    } else {
      if (!github) throw Error("install git to fetch this repository");
      commit2 = await githubCommit(github, ref);
      const api = endpoint("SK_GITHUB_API_URL", "https://api.github.com");
      const tree = await (await request(`${api}/repos/${github}/git/trees/${commit2}?recursive=1`)).json();
      if (tree.truncated) throw Error("repository tree is truncated; install git to fetch it");
      if (!Array.isArray(tree.tree)) throw Error("repository returned an invalid tree");
      entries = tree.tree.filter((entry4) => entry4.type !== "tree").map((entry4) => ({ ...entry4, path: safePath(entry4.path) }));
    }
    const metadata = entries.filter((entry4) => entry4.type === "blob" && entry4.mode !== "120000" && /(?:^|\/)(?:SKILL\.md|plugin\.json|marketplace\.json)$/.test(entry4.path));
    if (useGit && metadata.length) {
      git2(["sparse-checkout", "set", "--no-cone", "--stdin"], work, metadata.map((entry4) => sparsePattern(entry4.path)).join("\n") + "\n");
      git2(["checkout", "--quiet", "--detach", commit2], work);
    }
    async function read9(entry4) {
      if (content2.has(entry4.path)) return content2.get(entry4.path);
      const data = useGit ? entry4.mode === "120000" ? Buffer.from(readlinkSync(join16(work, entry4.path))) : readFileSync14(join16(work, entry4.path)) : Buffer.from(await (await request(`${endpoint("SK_GITHUB_RAW_URL", "https://raw.githubusercontent.com")}/${github}/${commit2}/${entry4.path.split("/").map(encodeURIComponent).join("/")}`)).arrayBuffer());
      content2.set(entry4.path, data);
      return data;
    }
    await batch(metadata, async (entry4) => {
      await read9(entry4);
    });
    const skills2 = listSkills(entries, content2, options2.allPaths ?? false, posix.basename(repo.replace(/\.git$/, "")));
    async function checkout(paths) {
      const selected2 = paths.map((path) => {
        const skill2 = skills2.find((item) => item.path === path);
        if (!skill2) throw Error("unknown skill path " + path);
        return skill2;
      });
      const wanted2 = entries.filter((entry4) => selected2.some((skill2) => skill2.path === "." || entry4.path.startsWith(skill2.path + "/")));
      if (wanted2.some((entry4) => entry4.type !== "blob")) throw Error("skill contains a submodule; fetch its contents before importing");
      if (useGit && wanted2.length) {
        const patterns = /* @__PURE__ */ new Set([...metadata.map((entry4) => sparsePattern(entry4.path)), ...selected2.map((skill2) => skill2.path === "." ? "/*" : sparsePattern(skill2.path) + "/")]);
        git2(["sparse-checkout", "set", "--no-cone", "--stdin"], work, [...patterns].join("\n") + "\n");
        git2(["checkout", "--quiet", "--force", "--detach", commit2], work);
      }
      await batch(wanted2, async (entry4) => {
        await read9(entry4);
      });
      return selected2.map((skill2, index2) => {
        const destination3 = join16(root, "selected", String(index2));
        rmSync8(destination3, { force: true, recursive: true });
        mkdirSync10(destination3, { recursive: true });
        const members = wanted2.filter((entry4) => skill2.path === "." || entry4.path.startsWith(skill2.path + "/"));
        for (const entry4 of [...members.filter((entry5) => entry5.mode !== "120000"), ...members.filter((entry5) => entry5.mode === "120000")]) {
          const local = skill2.path === "." ? entry4.path : entry4.path.slice(skill2.path.length + 1);
          const file = join16(destination3, local);
          mkdirSync10(dirname10(file), { recursive: true });
          const bytes = content2.get(entry4.path);
          if (entry4.mode === "120000") {
            const link2 = bytes.toString("utf8");
            const resolved = resolve11(dirname10(file), link2);
            const inside3 = relative5(destination3, resolved);
            if (isAbsolute5(link2) || inside3 === ".." || inside3.startsWith(".." + sep2)) throw Error("skill contains a link outside its folder");
            symlinkSync(link2, file);
          } else {
            const mode = entry4.mode === "100755" ? 493 : 420;
            writeFileSync6(file, bytes, { mode });
            chmodSync2(file, mode);
          }
        }
        for (const entry4 of members.filter((entry5) => entry5.mode === "120000")) {
          const local = skill2.path === "." ? entry4.path : entry4.path.slice(skill2.path.length + 1);
          const file = join16(destination3, local);
          if (!existsSync14(file) || !lstatSync2(file).isSymbolicLink()) throw Error("skill contains a broken or cyclic link");
        }
        return { ...skill2, dir: destination3 };
      });
    }
    return { repo, ref, commit: commit2, skills: skills2, checkout, cleanup: () => rmSync8(root, { force: true, recursive: true }) };
  } catch (error) {
    rmSync8(root, { force: true, recursive: true });
    throw error;
  }
}
var init_skill_fetch = __esm({
  "src/skill-fetch.ts"() {
    "use strict";
  }
});

// src/mcp.mjs
import { existsSync as existsSync15, readFileSync as readFileSync15, realpathSync as realpathSync11 } from "node:fs";
import { createServer } from "node:http";
import { join as join17 } from "node:path";
function mcp(flags2) {
  const brief = (s) => s.description.length > 200 ? `${s.description.slice(0, 199)}\u2026` : s.description;
  const listed = () => catalog();
  const find = (id2) => listed().find((s) => s.id === id2);
  const handedOver = (s) => {
    let dir = s.dir;
    try {
      dir = realpathSync11(s.dir);
    } catch {
    }
    return [
      `The user called the skill "${s.id}" from the sk library. It is not installed in this agent: sk hands it over for this request.`,
      `Follow the SKILL.md below as your instructions. Its other files are in ${dir}; read relative paths from there.`,
      "The user's request for it is what they typed with this command, or their next message. With no request yet, say the skill is loaded and wait for one.",
      "",
      `<SKILL.md path="${join17(dir, "SKILL.md")}">`,
      readFileSync15(join17(dir, "SKILL.md"), "utf8").trimEnd(),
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
        const text2 = `Load the library skill "${s.target}". Step 1: call the Skill tool with skill "sk" (or "sk:sk" if it is listed that way) and args "link ${s.target}". Step 2: do what sk's instructions say for an agent with a Skill tool, which Claude Code has: run its link command for "${s.target}", call the Skill tool with the name that command prints, then run the unlink command it prints. Only an agent with no Skill tool, or a link that fails, takes the text path (use ${s.target} --out). Text typed after this command (the <command-args> tag) is the user's request for the loaded skill; act on it after these steps.`;
        return { description: brief(s), messages: [{ role: "user", content: { type: "text", text: text2 } }] };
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
          const text2 = `Library skill ${s.target} (${s.path}). The user picked it; load it with: node <sk> use ${s.target}`;
          return { contents: [{ uri: s.id, mimeType: "text/plain", text: text2 }] };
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
  const names2 = () => libraries().filter((root) => existsSync15(root)).flatMap((root) => folders(root).flatMap((top) => existsSync15(join17(root, top, "SKILL.md")) ? [`${root}/${top}`] : folders(join17(root, top)).map((sub) => `${root}/${top}/${sub}`))).join("\n");
  const scan = () => {
    try {
      return names2();
    } catch {
      return null;
    }
  };
  const watch = (onChange) => {
    let seen = scan() ?? "";
    setInterval(() => {
      const now3 = scan();
      if (now3 === null || now3 === seen) return;
      seen = now3;
      onChange();
    }, 5e3).unref();
  };
  const at2 = flags2.indexOf("--http");
  if (at2 !== -1) return serveHttp(flags2[at2 + 1], makeHandlers, answer, watch);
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
      const replies = (Array.isArray(msg) ? msg : [msg]).map((m2) => answer(handlers, m2)).filter(Boolean);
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
import { cpSync, existsSync as existsSync16, mkdirSync as mkdirSync11, readFileSync as readFileSync16, renameSync as renameSync4, rmSync as rmSync9, writeFileSync as writeFileSync7 } from "node:fs";
import { dirname as dirname11, join as join18 } from "node:path";
function requests(text2) {
  const fm = frontmatter(text2);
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
function codexPolicy(dir, explicit) {
  const file = policyFile(dir);
  const text2 = existsSync16(file) ? readFileSync16(file, "utf8") : "";
  const doc = parseDocument(text2);
  try {
    if (doc.errors.length) throw doc.errors[0];
    const root = doc.toJS({ mapAsMap: true });
    const empty = !doc.contents || root === null && doc.contents.source === "";
    if (!empty && !(root instanceof Map)) throw Error("expected a root mapping");
    const flag = "allow_implicit_invocation";
    const policy = root?.get("policy");
    if (root?.has("policy") && !(policy instanceof Map)) throw Error("policy must be a mapping");
    const misplaced = () => Error(flag + " belongs at policy." + flag);
    if (root?.has(flag)) throw misplaced();
    const nested = [...root ?? []].filter(([key2]) => key2 !== "policy").map(([, value]) => value);
    for (const [key2, value] of policy ?? []) {
      if (key2 !== flag) nested.push(value);
    }
    const seen = /* @__PURE__ */ new Set();
    while (nested.length) {
      const node2 = nested.pop();
      if (!(node2 instanceof Map || Array.isArray(node2)) || seen.has(node2)) continue;
      seen.add(node2);
      if (node2 instanceof Map && node2.has(flag)) throw misplaced();
      for (const child of node2.values()) nested.push(child);
    }
    if (policy?.has(flag)) {
      if (typeof policy.get(flag) !== "boolean") throw Error("policy." + flag + " must be a boolean");
      return;
    }
    if (!explicit) return;
    const node = doc.get("policy", true);
    if (isAlias(node) || node?.anchor || policy && !node) {
      const updated = new Map([[flag, false], ...policy]);
      doc.contents = doc.createNode(new Map(root).set("policy", updated));
    } else if (node) {
      node.items.unshift(doc.createPair(flag, false));
    } else {
      if (empty && doc.contents) doc.contents = doc.createNode({});
      doc.setIn(["policy", flag], false);
    }
    return doc.toString();
  } catch (error) {
    throw Error(file + ": " + error.message, { cause: error });
  }
}
function adaptation(agent, dir) {
  const file = join18(dir, "SKILL.md");
  if (!existsSync16(file)) return void 0;
  const asks = requests(readFileSync16(file, "utf8"));
  const table = SPELLINGS[agent] ?? {};
  const steps = [];
  if (existsSync16(join18(dir, "overlays"))) steps.push(["base-only", (copy) => rmSync9(join18(copy, "overlays"), { recursive: true, force: true })]);
  let current2;
  if (agent === "codex") {
    const next = codexPolicy(dir, asks.explicit);
    if (asks.explicit) steps.push(["explicit", (copy) => {
      if (next === void 0) return;
      mkdirSync11(dirname11(policyFile(copy)), { recursive: true });
      writeFileSync7(policyFile(copy), next);
    }]);
    if (next !== void 0) current2 = (copy) => existsSync16(policyFile(copy)) && readFileSync16(policyFile(copy), "utf8") === next;
  }
  if (asks.explicit && table.explicit) steps.push(["explicit", table.explicit]);
  if (asks.paths && table.paths) steps.push(["paths", table.paths(asks.paths)]);
  return steps.length > 0 ? { id: steps.map(([name]) => name).join("+"), steps: steps.map(([, run3]) => run3), current: current2 } : void 0;
}
function materialize({ from, dir, change, digest: digest3, skill: skill2, agent }) {
  const staged2 = `${dir}.tmp-${process.pid}`;
  rmSync9(staged2, { recursive: true, force: true });
  mkdirSync11(dirname11(dir), { recursive: true });
  cpSync(from, staged2, { recursive: true, dereference: true, filter: (path) => !/[\\/]\.git$/.test(path) });
  for (const step2 of change.steps) step2(staged2);
  writeFileSync7(join18(staged2, ".sk-adapted.json"), `${JSON.stringify({ skill: skill2, agent, change: change.id, digest: digest3 })}
`);
  rmSync9(dir, { recursive: true, force: true });
  renameSync4(staged2, dir);
}
var frontmatter, field3, policyFile, noModel, SPELLINGS;
var init_adapt = __esm({
  "src/adapt.mjs"() {
    "use strict";
    init_browser();
    frontmatter = (text2) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text2)?.[1] ?? "";
    field3 = (name, value) => (dir) => {
      const file = join18(dir, "SKILL.md");
      const text2 = readFileSync16(file, "utf8");
      if (new RegExp(`^${name}:`, "m").test(frontmatter(text2))) return;
      writeFileSync7(file, text2.replace(/^---\r?\n/, (open) => `${open}${name}: ${value}
`));
    };
    policyFile = (dir) => join18(dir, "agents", "openai.yaml");
    noModel = field3("disable-model-invocation", "true");
    SPELLINGS = {
      claude: { explicit: noModel },
      cursor: { explicit: noModel, paths: (value) => field3("paths", JSON.stringify(value)) },
      opencode: { explicit: noModel }
    };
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
  for (const [name, entry4] of Object.entries(manifest.skills ?? {})) {
    if (!available.some((s) => s.name === name) && available.some((s) => s.bundle === name || s.name.startsWith(name + ":")))
      bundles.set(name, entry4);
    else picked2.set(name, { ...entry4, origin, tier: entry4.tier ?? "core" });
  }
  for (const [bundle, entry4] of bundles) {
    let members = 0;
    for (const [source, skills2] of known) {
      if (entry4.from && source !== entry4.from) continue;
      for (const skill2 of skills2) {
        if (skill2.bundle !== bundle && !skill2.name.startsWith(bundle + ":")) continue;
        members++;
        const previous = picked2.get(skill2.name);
        if (previous?.bundle && (previous.from !== source || previous.path !== skill2.path))
          throw Error(`multiple bundle members named ${skill2.name}; choose a source with --from`);
        if (!previous) picked2.set(skill2.name, { ...entry4, origin, bundle, from: source, path: skill2.path, tier: entry4.tier ?? "core" });
      }
    }
    if (!members) throw Error(`no skills in bundle ${bundle}${entry4.from ? " from " + entry4.from : ""}`);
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
import { createHash as createHash10 } from "node:crypto";
import { spawnSync as spawnSync12 } from "node:child_process";
import { chmodSync as chmodSync3, copyFileSync as copyFileSync2, existsSync as existsSync17, lstatSync as lstatSync3, mkdirSync as mkdirSync12, readdirSync as readdirSync6, readFileSync as readFileSync17, realpathSync as realpathSync12, renameSync as renameSync5, rmdirSync, rmSync as rmSync10, statSync as statSync15, writeFileSync as writeFileSync8 } from "node:fs";
import { dirname as dirname12, join as join19, sep as sep3 } from "node:path";
function wanted(manifest) {
  const menu2 = manifest.menu;
  if (menu2 === void 0 || menu2 === false) return { agents: [], problems: [] };
  const allowed2 = manifest.agents ? selectedAgentNames(manifest.agents) : [...menuAgents(), ...SERVED];
  if (menu2 === true) return { agents: menuAgents().filter((a2) => allowed2.includes(a2)), problems: [] };
  if (!Array.isArray(menu2) || menu2.some((a2) => typeof a2 !== "string")) return { agents: [], problems: ['"menu" is true, false, or a list of agents such as ["codex", "cursor"]'] };
  const problems = [];
  for (const a2 of menu2) {
    if (SERVED.includes(a2)) problems.push(`"menu" names ${a2}, which lists the library from the lib MCP server (sk mcp), not from files; leave it out`);
    else if (!menuAgents().includes(a2)) problems.push(`"menu" names ${a2}; sync writes a menu for ${menuAgents().join(" and ")}`);
  }
  return { agents: menu2.filter((a2) => menuAgents().includes(a2)), problems };
}
function entry(s, set2) {
  const text2 = readFileSync17(join19(s.dir, "SKILL.md"), "utf8");
  const found = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(text2);
  const body = found ? text2.slice(found[0].length) : text2;
  const { name, ...rest2 } = set2;
  const lines = [`name: ${quote(name)}`, `description: ${quote(s.description || `Library skill ${s.id}`)}`, ...Object.entries(rest2).map(([key2, value]) => `${key2}: ${value}`)];
  const dir = real(s.dir);
  const note2 = `This is "${s.id}" from the sk skill library, loaded because the user called it. Its other files are in ${dir}: read relative paths from that folder.`;
  return `---
${lines.join("\n")}
---

${note2}

${body.replace(/^\s*\n/, "")}`;
}
function readMark(root) {
  try {
    const mark = JSON.parse(readFileSync17(join19(root, MARK2), "utf8"));
    return mark !== null && typeof mark === "object" && Array.isArray(mark.entries) ? { ...mark, entries: mark.entries.filter(plain2) } : void 0;
  } catch {
    return void 0;
  }
}
function put(file, text2, dry) {
  if (read2(file) === text2) return false;
  if (!dry) {
    mkdirSync12(dirname12(file), { recursive: true });
    writeFileSync8(file, text2);
  }
  return true;
}
function fold(dir, stop) {
  for (let at2 = dir; at2.startsWith(stop) && at2.length >= stop.length; at2 = dirname12(at2)) {
    try {
      rmdirSync(at2);
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) return;
    }
    if (at2 === stop) return;
  }
}
function drop(root, path, files4) {
  for (const file of files4) {
    rmSync10(join19(root, path, file), { force: true });
    fold(dirname12(join19(root, path, file)), join19(root, path));
  }
  fold(join19(root, path), join19(root, path.split(/[\\/]/)[0]));
}
function rewrite(link2, text2) {
  const file = existsSync17(link2) ? real(link2) : link2;
  let mode = 384;
  try {
    mode = statSync15(file).mode & 511;
  } catch {
  }
  mkdirSync12(dirname12(file), { recursive: true });
  const staged2 = `${file}.sk-${process.pid}`;
  writeFileSync8(staged2, text2, { mode });
  chmodSync3(staged2, mode);
  renameSync5(staged2, file);
}
function build(agent, target2, skills2, { dry, unattended, sourceRoot }) {
  const said = [];
  const verb = dry ? "would" : "did";
  const { root } = target2;
  const mark = readMark(root);
  if (!mark && existsSync17(root) && readdirSync6(root).length > 0) return [`${root} holds files sync did not put there, so ${agent} gets no library menu; move it away`];
  if (skills2.length === 0 && mark && mark.entries.length > 0) return [`the library reads as empty, so ${agent}'s menu of ${mark.entries.length} entries is left as it is`];
  const names2 = /* @__PURE__ */ new Map();
  const taken = /* @__PURE__ */ new Map();
  for (const s of skills2) {
    const name = folder(s.id);
    const key2 = name.toLowerCase();
    if (taken.has(key2)) said.push(`${s.id} and ${taken.get(key2).id} would share the menu entry ${name}; ${s.id} is left out of ${agent}'s menu`);
    else {
      taken.set(key2, s);
      names2.set(name, s);
    }
  }
  const over = target2.limit?.([...names2.keys()]);
  if (over) said.push(over);
  let written = 0;
  const files4 = /* @__PURE__ */ new Set();
  for (const [file, text2] of Object.entries(target2.extra([...names2.keys()], sourceRoot))) if (put(join19(root, file), text2, dry)) written++;
  for (const [name, s] of names2) {
    let changed = false;
    for (const [file, text2] of Object.entries(target2.entry(s))) {
      files4.add(file);
      changed = put(join19(root, target2.place(name), file), text2, dry) || changed;
    }
    if (changed) written++;
  }
  const entries = [...names2.keys()].map((name) => target2.place(name).split(sep3).join("/")).sort();
  const gone = (mark?.entries ?? []).filter((path) => !entries.includes(path));
  if (!dry) for (const path of gone) drop(root, path, target2.files);
  if (!dry && (written > 0 || gone.length > 0 || !mark || mark.entries.join("\n") !== entries.join("\n"))) put(join19(root, MARK2), `${JSON.stringify({ by: `sk ${version}`, agent, entries })}
`, dry);
  if (written > 0 || gone.length > 0) said.push(`${verb} bring ${agent}'s library menu up to date: ${written} written, ${gone.length} removed, ${names2.size} skills in ${root}`);
  if (target2.config) {
    const { file, table, named: named3, header, block: block2 } = target2.config;
    const text2 = read2(file) ?? "";
    if (!named3.test(text2)) {
      if (unattended) said.push(`${agent} lists the library once ${file} has ${table} with enabled = true; run sk sync by hand to add it`);
      else {
        const backup3 = `${file}.bak-sk-menu`;
        const kept = text2 && !existsSync17(backup3);
        if (!dry) {
          if (kept) {
            copyFileSync2(file, backup3);
            chmodSync3(backup3, 384);
          }
          rewrite(file, `${text2}${text2 && !text2.endsWith("\n") ? "\n" : ""}${block2}`);
        }
        said.push(`${verb} add ${table} to ${file}${kept ? ` (the file as it was: ${backup3})` : ""}`);
      }
    } else {
      const at2 = header.exec(text2);
      if (!at2) said.push(`${file} names lib@sk in its own way, so sync adds nothing there; ${agent} lists the library when that entry has enabled = true`);
      else if (/^[ \t]*enabled[ \t]*=[ \t]*false/m.test(text2.slice(at2.index + at2[0].length).split(/^[ \t]*\[/m)[0])) said.push(`${table} is switched off in ${file}, so ${agent} does not list the library`);
    }
  }
  return said;
}
function clear2(agent, target2, { dry, unattended }) {
  const mark = readMark(target2.root);
  if (!mark || unattended) return [];
  const said = [];
  const verb = dry ? "would" : "did";
  if (!dry) {
    for (const path of mark.entries) drop(target2.root, path, target2.files);
    for (const file of [...target2.own, MARK2]) {
      rmSync10(join19(target2.root, file), { force: true });
      fold(dirname12(join19(target2.root, file)), target2.root);
    }
    fold(target2.root, target2.top);
  }
  said.push(`${verb} remove ${agent}'s library menu at ${target2.root} ("menu" no longer asks for it)`);
  if (!dry && existsSync17(target2.root)) said.push(`${target2.root} still holds files sync did not write; they are left there`);
  if (target2.config) {
    const { file, table, header, written } = target2.config;
    const text2 = read2(file) ?? "";
    if (written.test(text2)) {
      if (!dry) rewrite(file, text2.replace(written, ""));
      said.push(`${verb} take ${table} out of ${file}`);
    } else if (header.test(text2)) said.push(`${table} in ${file} is not as sync wrote it, so it is left there; remove it by hand`);
  }
  return said;
}
function claudeCommandName(id2) {
  const short = folder(id2);
  return claudeReserved.has(short.toLowerCase()) ? "sk-" + short : short;
}
function ownedCommand(text2) {
  const mark = claudeMarker.exec(text2 ?? "");
  return !!text2 && !!mark && commandHash("---\n" + text2.slice(mark[0].length)) === mark[1];
}
function hasClaudeSubcommands(dir) {
  if (!lstatSync3(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
  try {
    return readdirSync6(dir, { withFileTypes: true }).some((entry4) => entry4.name !== "SKILL.md" && (entry4.isDirectory() || /\.md$/i.test(entry4.name)));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}
function claudeCommands(home2, skills2, enabled, { dry, unattended }) {
  if (!enabled && unattended || enabled && !skills2.length) return [];
  const root = join19(home2, "commands");
  const skillsRoot = join19(home2, "skills");
  const owned3 = /* @__PURE__ */ new Map(), folders2 = /* @__PURE__ */ new Map();
  const occupied = /* @__PURE__ */ new Set(), namespaces = /* @__PURE__ */ new Set();
  for (const dir of [root, skillsRoot]) {
    if (!existsSync17(dir)) continue;
    for (const item of readdirSync6(dir, { withFileTypes: true })) {
      const path = join19(dir, item.name);
      const flat = dir === root && !item.isDirectory() && /\.md$/i.test(item.name);
      const key2 = (flat ? item.name.slice(0, -3) : item.name).toLowerCase();
      const file = flat ? path : join19(path, "SKILL.md");
      const regular = flat ? item.isFile() : item.isDirectory() && lstatSync3(file, { throwIfNoEntry: false })?.isFile();
      const text2 = regular ? read2(file) : void 0;
      if (item.isDirectory()) folders2.set(join19(dir, key2), item.name);
      if (dir === root && item.isDirectory() && hasClaudeSubcommands(path)) namespaces.add(key2);
      if (text2 && ownedCommand(text2)) owned3.set(file, text2);
      else if (!item.isDirectory() || lstatSync3(file, { throwIfNoEntry: false }) || dir === skillsRoot) occupied.add(key2);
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
    const file = join19(dir, folders2.get(join19(dir, key2)) ?? name, "SKILL.md");
    keep.add(file);
    const body = entry(s, { name, "disable-model-invocation": "true", "sk-library-id": quote(s.id) });
    const text2 = body.replace(/^---\n/, "---\nsk-menu-sha256: " + commandHash(body) + "\n");
    if (owned3.get(file) === text2) continue;
    written++;
    if (dry) continue;
    mkdirSync12(dirname12(file), { recursive: true, mode: 448 });
    if (owned3.has(file)) rewrite(file, text2);
    else {
      try {
        writeFileSync8(file, text2, { flag: "wx", mode: 384 });
      } catch (error) {
        if (error.code !== "EEXIST" || read2(file) !== text2) throw error;
      }
    }
  }
  for (const [file, before] of owned3) {
    if (keep.has(file) || !lstatSync3(file, { throwIfNoEntry: false })?.isFile() || read2(file) !== before) continue;
    if (!dry) {
      rmSync10(file, { force: true });
      if (dirname12(file) !== root) fold(dirname12(file), dirname12(file));
    }
    removed++;
  }
  if (written || removed) notes.push((dry ? "would" : "did") + " update Claude short commands: " + written + " written, " + removed + " removed");
  return notes;
}
function claudeCommandId(home2, name) {
  if (!/^[a-z0-9_-][a-z0-9._-]*$/i.test(name)) return;
  const dir = join19(home2, "commands", name);
  const files4 = lstatSync3(dir, { throwIfNoEntry: false })?.isDirectory() ? [join19(dir, "SKILL.md"), dir + ".md"] : [dir + ".md"];
  const skill2 = join19(home2, "skills", name);
  if (lstatSync3(skill2, { throwIfNoEntry: false })?.isDirectory()) files4.push(join19(skill2, "SKILL.md"));
  for (const file of files4) {
    if (!lstatSync3(file, { throwIfNoEntry: false })?.isFile()) continue;
    const text2 = read2(file);
    if (text2 && ownedCommand(text2)) {
      const id2 = /^sk-library-id: (".*")$/m.exec(text2)?.[1];
      if (id2) return JSON.parse(id2);
    }
  }
}
function menus(manifest, skills2, { dry, unattended, sourceRoot, targets }) {
  const { agents: agents2 } = wanted(manifest);
  const selected2 = targets ?? (manifest.agents && !Array.isArray(manifest.agents) ? manifest.agents : void 0);
  return agentTargets(selected2).filter((target2) => menuAgents().includes(target2.agent)).flatMap((profile) => {
    const agent = profile.agent;
    const homes = agentHomes(profile);
    if (agent === "claude") return claudeCommands(homes.claude, skills2, agents2.includes(agent), { dry, unattended });
    const target2 = TARGETS[agent](homes);
    return agents2.includes(agent) ? build(agent, target2, skills2, { dry, unattended, sourceRoot }) : clear2(agent, target2, { dry, unattended });
  });
}
var MARK2, CODEX_FOLDERS, shard, codexEntry, real, TARGETS, SERVED, menuAgents, folder, wellFormed, quote, plain2, read2, claudeReserved, commandHash, claudeMarker;
var init_menu = __esm({
  "src/menu.ts"() {
    "use strict";
    init_distribution();
    init_paths();
    MARK2 = ".sk-menu.json";
    CODEX_FOLDERS = 2e3;
    shard = (name) => /^[a-z0-9]/i.test(name) ? name[0].toLowerCase() : "_";
    codexEntry = (codexHome, id2) => join19(codexHome, "plugins", "cache", "sk", "lib", "local", "skills", shard(folder(id2)), folder(id2), "SKILL.md");
    real = (path) => {
      try {
        return realpathSync12(path);
      } catch {
        return path;
      }
    };
    TARGETS = {
      codex: (homes) => ({
        root: join19(homes.codex, "plugins", "cache", "sk", "lib", "local"),
        place: (name) => join19("skills", shard(name), name),
        extra: (names2, sourceRoot) => {
          const commit2 = sourceRoot ? spawnSync12("git", ["-C", sourceRoot, "rev-parse", "--verify", "HEAD"], { encoding: "utf8", timeout: 3e3 }) : void 0;
          const manifest = {
            name: "lib",
            version: commit2?.status === 0 ? commit2.stdout.trim() : "unversioned",
            description: "The sk skill library: one entry per skill, loaded when called by name.",
            skills: [...new Set(names2.map(shard))].sort().map((c3) => `./skills/${c3}`)
          };
          return { ".codex-plugin/plugin.json": JSON.stringify(manifest, null, 2) + "\n" };
        },
        entry: (s) => ({ "SKILL.md": entry(s, { name: s.id }), "agents/openai.yaml": "policy:\n  allow_implicit_invocation: false\n" }),
        files: ["SKILL.md", "agents/openai.yaml"],
        own: [".codex-plugin/plugin.json"],
        // The folders sync made above the plugin's own, removed with it when empty: plugins/cache/sk.
        top: join19(homes.codex, "plugins", "cache", "sk"),
        config: {
          file: join19(homes.codex, "config.toml"),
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
        limit: (names2) => {
          const count3 = /* @__PURE__ */ new Map();
          for (const n3 of names2) count3.set(shard(n3), (count3.get(shard(n3)) ?? 0) + 1);
          const over = [...count3].filter(([, n3]) => n3 * 2 + 1 > CODEX_FOLDERS).map(([c3]) => c3);
          return over.length > 0 ? `Codex lists at most ${CODEX_FOLDERS} folders from one skills root, and the skills that start with ${over.join(", ")} need more: some will be missing from its $ picker` : void 0;
        }
      }),
      cursor: (homes) => ({
        root: join19(homes.cursor, "skills", "sk-library"),
        place: (name) => name,
        extra: () => ({}),
        files: ["SKILL.md"],
        own: [],
        top: join19(homes.cursor, "skills", "sk-library"),
        entry: (s) => ({ "SKILL.md": entry(s, { name: folder(s.id), "disable-model-invocation": "true" }) })
      })
    };
    SERVED = ["opencode"];
    menuAgents = () => [...Object.keys(TARGETS), "claude"];
    folder = (id2) => id2.replace(/[^A-Za-z0-9._-]/g, "-");
    wellFormed = (value) => String(value).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\uFFFD");
    quote = (value) => JSON.stringify(wellFormed(value)).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c3) => `\\u${c3.charCodeAt(0).toString(16).padStart(4, "0")}`);
    plain2 = (path) => typeof path === "string" && path.length > 0 && path.split(/[\\/]/).every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== "." && part !== "..");
    read2 = (file) => {
      try {
        return readFileSync17(file, "utf8");
      } catch {
        return void 0;
      }
    };
    claudeReserved = new Set(
      "skill help exit quit __remote-workflow agents auto-mode-setup autocompact batch claude-api clear code-review color compact config context dataviz debug deep-research design design-consent design-revoke design-sync doctor effort fast fewer-permission-prompts focus goal heapdump init insights list-agents loop mcp model output-style plugin-authoring recap reload-plugins reload-skills rename run run-skill-generator security-review simplify team-onboarding update-config usage verify workflow-authoring workflow-launch-exec".split(" ")
    );
    commandHash = (text2) => createHash10("sha256").update(text2).digest("hex");
    claudeMarker = /^---\nsk-menu-sha256: ([a-f0-9]{64})\n/;
  }
});

// src/workflow-menus.ts
import { createHash as createHash11, randomUUID as randomUUID4 } from "node:crypto";
import {
  existsSync as existsSync18,
  linkSync,
  lstatSync as lstatSync4,
  mkdirSync as mkdirSync13,
  readFileSync as readFileSync18,
  readlinkSync as readlinkSync2,
  realpathSync as realpathSync13,
  renameSync as renameSync6,
  rmSync as rmSync11,
  rmdirSync as rmdirSync2,
  symlinkSync as symlinkSync2,
  writeFileSync as writeFileSync9
} from "node:fs";
import { homedir as homedir9 } from "node:os";
import { dirname as dirname13, isAbsolute as isAbsolute6, join as join20, relative as relative6, resolve as resolve12 } from "node:path";
function signed(body, yaml = false) {
  return body + (yaml ? "# sk-workflow " + hash2(body) : "<!-- sk-workflow " + hash2(body) + " -->") + "\n";
}
function owned(text2) {
  const body = text2.slice(0, text2.lastIndexOf("\n", text2.length - 2) + 1);
  return text2 === signed(body) || text2 === signed(body, true);
}
function claudePaths(home2, name) {
  const alias2 = claudeCommandName(name);
  const dir = join20(home2, "commands", alias2);
  const command3 = join20(dir, "SKILL.md");
  const skill2 = join20(home2, "skills", alias2, "SKILL.md");
  const namespace = hasClaudeSubcommands(dir);
  return { selected: namespace ? skill2 : command3, alternate: namespace ? command3 : skill2, legacy: dir + ".md" };
}
function files2(home2, name) {
  return [
    { client: "codex", file: join20(home2.codex, "skills", name, "SKILL.md") },
    { client: "codex", file: join20(home2.codex, "skills", name, "agents", "openai.yaml") },
    { client: "cursor", file: join20(home2.cursor, "skills", name, "SKILL.md") },
    { client: "claude", file: claudePaths(home2.claude, name).selected },
    { client: "opencode", file: join20(home2.opencode, "commands", name + ".md") }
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
function replace(file, entry4, existing) {
  mkdirSync13(dirname13(file), { recursive: true });
  const tmp = file + "." + randomUUID4() + ".tmp";
  try {
    if (entry4.kind === "link") {
      if (!existing) {
        symlinkSync2(entry4.value, file, "file");
        return;
      }
      symlinkSync2(entry4.value, tmp, "file");
    } else writeFileSync9(tmp, entry4.value, { mode: 384, flag: "wx" });
    if (existing) renameSync6(tmp, file);
    else linkSync(tmp, file);
  } catch (error) {
    if (error.code !== "EEXIST" || !same(current(file), entry4)) throw error;
  } finally {
    rmSync11(tmp, { force: true });
  }
}
function inside2(root, file) {
  let parent = dirname13(file);
  while (!lstatSync4(parent, { throwIfNoEntry: false })) parent = dirname13(parent);
  const path = relative6(realpathSync13(root), realpathSync13(parent));
  if (isAbsolute6(path) || path.split(/[\\/]/)[0] === "..") throw Error(`workflow picker path leads outside ${root}: ${file}`);
}
function current(file) {
  const info = lstatSync4(file, { throwIfNoEntry: false });
  if (info?.isSymbolicLink()) return { kind: "link", value: readlinkSync2(file) };
  if (!info) return void 0;
  if (!info.isFile()) throw Error(`existing workflow picker path is not a regular file: ${file}`);
  return asFile(read3(file));
}
function workflowScopes(manifest, selection, personalOnly = false) {
  const roots = /* @__PURE__ */ new Set([void 0]);
  for (const [level, file] of layerFiles(manifest)) {
    if (level !== "user" && !personalOnly) roots.add(resolve12(dirname13(file)));
  }
  const explicit = selection !== void 0 && (!Array.isArray(selection) || selection.some((item) => typeof item !== "string"));
  return [...roots].flatMap((root) => {
    const key2 = root ?? "user";
    const homes = root ? { claude: join20(root, ".claude"), codex: join20(root, ".agents"), cursor: join20(root, ".cursor"), opencode: join20(root, ".opencode") } : agentHomes();
    if (!root && explicit) return agentTargets(selection).map((target2) => ({
      key: key2,
      root,
      h: agentHomes(target2),
      clients: [target2.agent],
      receipt: join20(stateDir(), "workflow-menus", hash2(JSON.stringify([key2, target2.agent, target2.dir])) + ".json")
    }));
    const receipt2 = join20(stateDir(), "workflow-menus", hash2(JSON.stringify([key2, ...clients.map((c3) => homes[c3])])) + ".json");
    return [{ key: key2, root, h: homes, clients: [...clients], receipt: receipt2 }];
  });
}
function configuredAgents(manifest) {
  for (const file of /* @__PURE__ */ new Set([manifest, manifestPath()])) {
    if (existsSync18(file)) {
      const value = JSON.parse(read3(file));
      if (value.agents !== void 0) return value.agents;
    }
  }
}
function hasWorkflowMenuReceipt(manifest) {
  return workflowScopes(manifest, configuredAgents(manifest)).some(({ receipt: receipt2 }) => existsSync18(receipt2));
}
function planWorkflowMenus(manifest, selection = configuredAgents(manifest) ?? clients, remove3 = false, layers2 = remove3 ? [] : manifestLayers(manifest), cleanup) {
  const allowed2 = selectedAgentNames(selection);
  const merged = codePolicies(layers2);
  const byScope = /* @__PURE__ */ new Map();
  const names2 = /* @__PURE__ */ new Map();
  for (const layer of layers2) {
    const root = layer.name === "user" ? "user" : resolve12(dirname13(layer.file));
    const selected2 = byScope.get(root) ?? /* @__PURE__ */ new Map();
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
      byScope.set(root, selected2);
      if (picker === false) continue;
      const { id: id2, spec, server } = workflow;
      const name = (picker ?? id2).toLowerCase();
      const other = names2.get(name);
      if (other && (other.server !== server || other.id !== id2 || other.spec.file !== spec.file || other.spec.tool !== spec.tool))
        throw Error(`workflow picker "${name}" is claimed by ${other.server ? other.server + "." : ""}${other.id} and ${server ? server + "." : ""}${id2}; choose a different picker name`);
      selected2.set(name, workflow);
      names2.set(name, workflow);
    }
  }
  const plans = [];
  const explicit = !Array.isArray(selection) || selection.some((item) => typeof item !== "string");
  for (const { key: key2, root, h: h2, receipt: receipt2, clients: scopeClients } of workflowScopes(manifest, selection, remove3 && explicit)) {
    if (cleanup && root !== cleanup.root) continue;
    const before = existsSync18(receipt2) ? JSON.parse(read3(receipt2)) : [];
    if (!Array.isArray(before) || !before.every((n3) => typeof n3 === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(n3)))
      throw Error(`invalid workflow picker receipt: ${receipt2}`);
    const selected2 = byScope.get(key2) ?? /* @__PURE__ */ new Map();
    const active = [...selected2.keys()].sort();
    const candidates2 = new Set(cleanup ? cleanup.names ?? before : [...before, ...active]);
    const after = cleanup ? before.filter((name) => !candidates2.has(name) || selected2.has(name)) : active;
    const actions = [];
    if (!before.length && !byScope.has(key2) && !cleanup?.names?.length) continue;
    const destinations = /* @__PURE__ */ new Map();
    for (const name of active) {
      for (const { client, file } of files2(h2, name).filter((path) => scopeClients.includes(path.client))) {
        if (!allowed2.includes(client)) continue;
        const other = destinations.get(file);
        if (other) throw Error(`workflow pickers ${other} and ${name} both use ${file}; choose a different picker name`);
        destinations.set(file, name);
      }
    }
    for (const name of candidates2) {
      const workflow = selected2.get(name);
      if (cleanup && workflow) continue;
      const tracked = before.includes(name) || !!cleanup?.names?.includes(name);
      const paths = files2(h2, name).filter((path) => scopeClients.includes(path.client));
      const primary = paths.find(({ client }) => allowed2.includes(client))?.file;
      const cursorReadsCodex = allowed2.includes("codex") && scopeClients.includes("codex") && (root !== void 0 || resolve12(h2.codex) === join20(homedir9(), ".codex"));
      const { legacy, alternate } = claudePaths(h2.claude, name);
      const knownPaths = [...paths, ...scopeClients.includes("claude") ? [legacy, alternate].map((file) => ({ client: "claude", file })) : []];
      for (const { client, file } of knownPaths) {
        if (file === alternate && (!tracked || !lstatSync4(dirname13(file), { throwIfNoEntry: false })?.isDirectory())) continue;
        const install = workflow && allowed2.includes(client) && primary !== void 0 && file !== alternate;
        const redundant = client === "cursor" && cursorReadsCodex;
        if (root) inside2(root, file);
        else if (existsSync18(h2[client])) inside2(h2[client], file);
        const info = lstatSync4(file, { throwIfNoEntry: false });
        if (!install && info && !info.isFile() && !info.isSymbolicLink()) continue;
        if (!install && destinations.has(file)) continue;
        const old = current(file);
        let next;
        if (install && !redundant && file !== legacy) {
          if (file === primary) next = asFile(content(name, workflow));
          else if (file.endsWith("openai.yaml")) next = asFile(signed("policy:\n  allow_implicit_invocation: false\n", true));
          else next = { kind: "link", value: relative6(dirname13(file), primary) };
        }
        if (same(old, next)) continue;
        const managed = old?.kind === "link" ? tracked && knownPaths.some((p) => p.file !== file && !p.file.endsWith(".yaml") && old.value === relative6(dirname13(file), p.file)) : old && owned(old.value);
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
    plans.push({ receipt: receipt2, before, after, actions, pruneRoot: cleanup?.root });
  }
  return plans;
}
function applyWorkflowMenus(plans, dry) {
  const notes = [];
  for (const { receipt: receipt2, before, after, actions, pruneRoot } of plans) {
    if (actions.length)
      notes.push(
        `${dry ? "would update" : "updated"} ${actions.length} workflow picker file(s) for ${[.../* @__PURE__ */ new Set([...before, ...after])].join(", ")}`
      );
    if (dry) continue;
    const combined = [.../* @__PURE__ */ new Set([...before, ...after])].sort();
    if (JSON.stringify(combined) !== JSON.stringify(before))
      replace(receipt2, asFile(JSON.stringify(combined) + "\n"), existsSync18(receipt2));
    for (const { file, before: old, after: next } of actions) {
      const observed = current(file);
      if (same(observed, next)) continue;
      if (!same(observed, old)) throw Error(`workflow picker changed during sync: ${file}`);
      if (next !== void 0) replace(file, next, old !== void 0);
      else {
        rmSync11(file, { force: true });
        const parent = dirname13(file);
        const stop = pruneRoot ?? (file.endsWith("openai.yaml") ? dirname13(dirname13(parent)) : file.endsWith("SKILL.md") ? dirname13(parent) : parent);
        for (let dir = parent; dir !== stop; dir = dirname13(dir)) {
          try {
            rmdirSync2(dir);
          } catch {
            break;
          }
        }
      }
    }
    if (!after.length) rmSync11(receipt2, { force: true });
    else if (combined.length !== after.length) replace(receipt2, asFile(JSON.stringify(after) + "\n"), true);
  }
  return notes;
}
var clients, hash2, read3, asFile, same;
var init_workflow_menus = __esm({
  "src/workflow-menus.ts"() {
    "use strict";
    init_menu();
    init_paths();
    init_composition();
    init_manifest_layers();
    clients = ["claude", "codex", "cursor", "opencode"];
    hash2 = (s) => createHash11("sha256").update(s).digest("hex");
    read3 = (file) => readFileSync18(file, "utf8");
    asFile = (value) => ({ kind: "file", value });
    same = (a2, b) => a2?.kind === b?.kind && a2?.value === b?.value;
  }
});

// src/manifest-file.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import { existsSync as existsSync19, mkdirSync as mkdirSync14, realpathSync as realpathSync14, renameSync as renameSync7, rmdirSync as rmdirSync3, rmSync as rmSync12, statSync as statSync16, writeFileSync as writeFileSync10 } from "node:fs";
import { dirname as dirname14 } from "node:path";
function withManifestLock(file, work) {
  mkdirSync14(dirname14(file), { recursive: true });
  const target2 = existsSync19(file) ? realpathSync14(file) : file;
  const lock = target2 + ".codemode-lock";
  const deadline = Date.now() + 5e3;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (; ; ) {
    try {
      mkdirSync14(lock, { mode: 448 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw Error("Manifest is busy. Retry the command for " + file);
      Atomics.wait(wait, 0, 0, 20);
    }
  }
  try {
    return work(target2);
  } finally {
    rmdirSync3(lock);
  }
}
function writeManifest(target2, value, options2 = {}) {
  const tmp = target2 + "." + randomUUID5() + ".tmp";
  try {
    writeFileSync10(tmp, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx",
      mode: statSync16(target2, { throwIfNoEntry: false })?.mode ?? options2.createMode ?? 384
    });
    options2.beforeRename?.();
    renameSync7(tmp, target2);
  } finally {
    rmSync12(tmp, { force: true });
  }
}
var init_manifest_file = __esm({
  "src/manifest-file.ts"() {
    "use strict";
  }
});

// src/sync.mjs
import {
  accessSync as accessSync2,
  appendFileSync as appendFileSync3,
  constants as constants2,
  existsSync as existsSync20,
  lstatSync as lstatSync5,
  mkdirSync as mkdirSync15,
  readdirSync as readdirSync7,
  readFileSync as readFileSync19,
  readlinkSync as readlinkSync3,
  realpathSync as realpathSync15,
  renameSync as renameSync8,
  rmdirSync as rmdirSync4,
  rmSync as rmSync13,
  statSync as statSync17,
  symlinkSync as symlinkSync3,
  writeFileSync as writeFileSync11
} from "node:fs";
import { createHash as createHash12 } from "node:crypto";
import { dirname as dirname15, isAbsolute as isAbsolute7, join as join21, relative as relative7, resolve as resolve13 } from "node:path";
import { isDeepStrictEqual as isDeepStrictEqual3 } from "node:util";
function agents(only) {
  const homes = agentHomes();
  const at2 = (name) => canonicalFolder(join21(homes[name], "skills"));
  const reads2 = { claude: [], codex: [at2("shared")], opencode: [at2("claude"), at2("shared")], cursor: [at2("shared"), at2("claude"), at2("codex")] };
  return agentTargets(only).map((target2) => ({
    name: target2.agent,
    id: target2.id,
    home: target2.dir,
    write: canonicalFolder(join21(target2.dir, "skills")),
    reads: reads2[target2.agent]
  }));
}
function real2(path) {
  try {
    return realpathSync15(path);
  } catch {
    return void 0;
  }
}
function canonicalFolder(path) {
  const resolved = real2(path);
  if (resolved || dirname15(path) === path) return resolved ?? path;
  return resolve13(canonicalFolder(dirname15(path)), relative7(dirname15(path), path));
}
function linkText(path) {
  try {
    return lstatSync5(path).isSymbolicLink() ? readlinkSync3(path) : void 0;
  } catch {
    return void 0;
  }
}
function readJson(file, fallback) {
  if (!existsSync20(file)) return fallback;
  return JSON.parse(readFileSync19(file, "utf8"));
}
function writeJson(file, value) {
  mkdirSync15(dirname15(file), { recursive: true });
  writeFileSync11(`${file}.tmp`, `${JSON.stringify(value, null, 2)}
`);
  renameSync8(`${file}.tmp`, file);
}
function plan(manifest, state2, lock, sources2, { unattended, prune: prune2, scope, known = new Map(sources2.map((layer) => [layer.name, skillsIn(layer.root)])) }) {
  const problems = [];
  const wanted2 = /* @__PURE__ */ new Map();
  for (const layer of scope ? [] : sources2) {
    const defaults = readJson(join21(layer.root, "sk.json"), {});
    const listed = defaults.skills ?? {};
    for (const [name, entry4] of Object.entries(listed)) {
      if (wanted2.has(name)) problems.push(`${name}: listed by both ${wanted2.get(name).from} and ${layer.name}`);
      else wanted2.set(name, { ...entry4, tier: entry4.tier ?? "always-on", from: layer.name, listed: layer.name, origin: "source " + layer.name });
    }
  }
  for (const [name, entry4] of scope?.selected ?? selections(manifest, known, "user")) {
    const team = wanted2.get(name);
    if (team && entry4.from && entry4.from !== team.from) {
      problems.push(`${name}: ${team.from} lists it for everyone, so the one in ${entry4.from} cannot take its name; rename yours`);
    } else if (!team) wanted2.set(name, entry4);
  }
  const hidden = [...wanted2].filter(([, e]) => e.listed).flatMap(([name, e]) => sources2.filter((l) => l.name !== e.listed && known.get(l.name).some((s) => s.name === name)).map((l) => `${name}: ${e.listed} lists it for everyone, so the ${name} in ${l.name} is not installed; rename it to use it`));
  const skills2 = [...wanted2].flatMap(([name, entry4]) => {
    if ([".", ".."].includes(name) || /[\\/]/.test(name)) {
      problems.push(`invalid skill name: ${name}`);
      return [];
    }
    if (!isTier(entry4.tier)) problems.push(`${name}: tier must be one of ${tiers.join(", ")}`);
    if (entry4.from && !known.has(entry4.from)) {
      problems.push(`${name}: no source named ${entry4.from}; sources are ${[...known.keys()].join(", ")}`);
      return [];
    }
    const hits = sources2.filter((layer2) => !entry4.from || layer2.name === entry4.from).flatMap((layer2) => known.get(layer2.name).filter((s2) => entry4.path ? s2.path === entry4.path : s2.name === name).map((s2) => ({ layer: layer2, s: s2 })));
    const from = [...new Set(hits.map((h2) => h2.layer.name))];
    if (from.length > 1) {
      problems.push(`${name}: both ${from.join(" and ")} have a skill of that name; choose one with: sk add ${name} --from <source>`);
      return [];
    }
    if (hits.length !== 1) {
      const where = entry4.from ?? sources2.map((l) => l.name).join(", ");
      problems.push(`${name}: ${hits.length} skills match in ${where}${hits.length ? `: ${hits.map((h2) => h2.s.path).join(", ")}; set "path"` : ""}`);
      return [];
    }
    const { layer, s } = hits[0];
    const dir = join21(layer.home, s.path);
    const alone = sources2.flatMap((l) => known.get(l.name).filter((k) => k.name === name)).length === 1;
    return [{ name, entry: entry4, source: layer.name, read: s.dir, dir, real: real2(dir) ?? dir, path: s.path, alone, ...stamp2(s.dir) }];
  });
  const exposes = exposure(manifest, sources2);
  problems.push(...exposes.problems, ...wanted(manifest).problems);
  if (problems.length > 0) throw new Error(problems.join("\nsk: "));
  const allAgents = scope?.agents ?? [...agents(), ...agents(manifest.agents)];
  const allowed2 = selectedAgentNames(manifest.agents);
  const table = scope?.agents ? allAgents.filter((a2) => allowed2.includes(a2.name)) : agents(manifest.agents);
  const adaptedRoot = join21(scope?.stateDir ?? dataDir(), "adapted");
  const active = new Map(table.map((a2) => [a2.write, a2]));
  const folders2 = /* @__PURE__ */ new Map();
  const listing = (folder2) => {
    if (!folders2.has(folder2)) {
      const names2 = existsSync20(folder2) ? readdirSync7(folder2).filter((n3) => !n3.startsWith(".")) : [];
      folders2.set(folder2, new Map(names2.map((n3) => [n3, real2(join21(folder2, n3))])));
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
      const dir = join21(adaptedRoot, agent.name, skill2.name);
      const made2 = readJson(join21(dir, ".sk-adapted.json"), {});
      if (made2.digest !== skill2.digest || made2.change !== change.id || change.current?.(dir) === false) copies.push({ agent: agent.name, skill: skill2.name, from: skill2.read, dir, change, digest: skill2.digest });
      target2.set(`${agent.name}/${skill2.name}`, { dir, real: real2(dir) ?? dir, adapted: change.id });
    }
  }
  const leads = (agent, skill2) => target2.get(`${agent.name}/${skill2.name}`);
  const refused = skills2.filter((s) => existsSync20(join21(s.read, "overlays"))).map((s) => s.name);
  const kept = new Set([...target2.values()].filter((t2) => t2.adapted).map((t2) => t2.dir));
  const stale = allAgents.flatMap((a2) => {
    const folder2 = join21(adaptedRoot, a2.name);
    return (existsSync20(folder2) ? readdirSync7(folder2) : []).map((n3) => join21(folder2, n3)).filter((d) => !kept.has(d) && existsSync20(join21(d, ".sk-adapted.json")));
  });
  const installs = (skill2) => /* @__PURE__ */ new Set([skill2.real, ...table.map((a2) => leads(a2, skill2).real)]);
  const removals = [];
  const made = new Map(state2.links.map((l) => [l.path, l.target]));
  const whole = new Set([real2(library), real2(join21(dataDir(), "library")), ...sources2.map((l) => real2(l.home))].filter(Boolean));
  const exposed = [];
  for (const folder2 of /* @__PURE__ */ new Set([...allAgents.map((a2) => a2.write), ...state2.links.map((l) => dirname15(l.path))])) {
    const agent = active.get(folder2);
    const wantedHere = new Set(agent ? skills2.map((s) => leads(agent, s).real) : []);
    for (const [name, leadsTo] of listing(folder2)) {
      const path = join21(folder2, name);
      const text2 = linkText(path);
      if (text2 === void 0 || (manifest.keep ?? []).includes(name)) continue;
      const mine = made.get(path) === text2;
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
      removals.push({ path, target: text2, reason });
      listing(folder2).delete(name);
    }
  }
  const digests = /* @__PURE__ */ new Map();
  const same4 = (there, skill2) => {
    if (installs(skill2).has(there)) return true;
    if (!there || !existsSync20(join21(there, "SKILL.md"))) return false;
    if (!digests.has(there)) digests.set(there, stamp2(there).digest);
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
          clashes.push({ agent: agent.name, skill: skill2.name, path: join21(folder2, skill2.name) });
        }
      }
      const lead = leads(agent, skill2);
      const own = listing(agent.write);
      const linked = [...own].find(([, t2]) => t2 === lead.real)?.[0];
      if (linked ?? (own.has(skill2.name) && same4(own.get(skill2.name), skill2))) {
        reach.push({ agent: agent.name, skill: skill2.name, via: join21(agent.write, linked ?? skill2.name), ...!linked && { copy: true } });
        continue;
      }
      const path = join21(agent.write, skill2.name);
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
    sources: Object.fromEntries(sources2.filter((l) => l.repo).map((l) => [l.name, { repo: l.repo, ref: l.ref, kind: l.kind, commit: l.target }])),
    skills: Object.fromEntries(skills2.map((s) => [s.name, Object.fromEntries(STAMP.map((k) => [k, s[k]]))]))
  };
  const before = (s) => lock.skills?.[s.name] ?? (s.entry.digest ? { ...s.entry, source: s.source } : {});
  const stamps = skills2.filter((s) => STAMP.some((k) => before(s)[k] !== s[k])).map((s) => ({ skill: s.name, from: before(s).version ?? null, to: s.version, dirty: s.dirty, digest: s.digest }));
  return { manifest, state: state2, skills: skills2, removals, links, skips, reach, stamps, exposed, clashes, copies, stale, refused, hidden, locked: locked2, agents: table.map((a2) => a2.name) };
}
function exposure(manifest, sources2) {
  const wanted2 = manifest.exposeLibrary;
  if (wanted2 === void 0 || wanted2 === false) return { paths: [], problems: [] };
  const known = agents().map((a2) => a2.name);
  if (wanted2 === null || typeof wanted2 !== "object" || Array.isArray(wanted2)) return { paths: [], problems: ['"exposeLibrary" is false, or an object such as { "codex": "/etc/codex/skills/library" }'] };
  const problems = [];
  const paths = [];
  for (const [agent, where] of Object.entries(wanted2)) {
    if (!known.includes(agent)) problems.push(`"exposeLibrary" names ${agent}; sync knows ${known.join(", ")}`);
    else if (typeof where !== "string" || !isAbsolute7(tilde(where))) problems.push(`"exposeLibrary".${agent} must be an absolute path, or one under ~`);
    else paths.push({ agent, path: tilde(where) });
  }
  for (const layer of sources2) if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(layer.name)) problems.push(`source name "${layer.name}" must be letters, digits, dot, dash or underscore to be part of the exposed library`);
  return { paths, problems };
}
function expose(manifest, sources2, { dry }) {
  const { paths } = exposure(manifest, sources2);
  if (paths.length === 0) return [];
  const said = [];
  const lib = join21(dataDir(), "library");
  const verb = dry ? "would" : "did";
  const writable = (path) => {
    let dir = dirname15(path);
    while (!existsSync20(dir) && dirname15(dir) !== dir) dir = dirname15(dir);
    try {
      accessSync2(dir, constants2.W_OK);
      return true;
    } catch {
      return false;
    }
  };
  const point = (path, target2) => {
    const led = linkText(path);
    if (led === target2) return;
    if (led === void 0 && existsSync20(path) && readdirSync7(path).some((n3) => linkText(join21(path, n3)) === void 0)) throw new Error(`${path} holds files sync did not put there; move it away`);
    if (!dry) {
      if (led !== void 0) rmSync13(path);
      else if (existsSync20(path)) rmSync13(path, { recursive: true });
      mkdirSync15(dirname15(path), { recursive: true });
      symlinkSync3(target2, path, "dir");
    }
    said.push(`${verb} point ${path} at ${target2}${led !== void 0 ? ` (it led to ${led})` : ""}`);
  };
  if (sources2.length === 1) point(lib, sources2[0].home);
  else {
    if (linkText(lib) !== void 0) {
      if (!dry) rmSync13(lib);
    } else if (existsSync20(lib) && readdirSync7(lib).some((n3) => linkText(join21(lib, n3)) === void 0)) throw new Error(`${lib} holds files sync did not put there; move it away`);
    if (!dry) mkdirSync15(lib, { recursive: true });
    const names2 = new Set(sources2.map((l) => l.name));
    for (const layer of sources2) point(join21(lib, layer.name), layer.home);
    for (const name of existsSync20(lib) && linkText(lib) === void 0 ? readdirSync7(lib) : []) {
      if (names2.has(name)) continue;
      if (!dry) rmSync13(join21(lib, name));
      said.push(`${verb} remove ${join21(lib, name)} (no source of that name now)`);
    }
  }
  for (const { agent, path } of paths) {
    if (linkText(path) === lib) continue;
    if (existsSync20(path) && linkText(path) === void 0) {
      said.push(`${path} is a real folder, so ${agent} does not get the library through it; move it away`);
      continue;
    }
    const admin = `${agent} needs ${path} to lead to ${lib}, and that folder needs admin rights. Once: sudo mkdir -p "${dirname15(path)}" && sudo ln -sfn "${lib}" "${path}"`;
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
function mergeSelections(current2, before = {}, after) {
  let merged = current2;
  for (const key2 of ["version", "skills", "bundles", "source", "sources"]) {
    if (isDeepStrictEqual3(before[key2], after[key2]) || isDeepStrictEqual3(current2[key2], after[key2])) continue;
    if (!isDeepStrictEqual3(current2[key2], before[key2]))
      throw Error("The " + key2 + " selection changed during sync. Retry the command.");
    if (merged === current2) merged = { ...current2 };
    if (after[key2] === void 0) delete merged[key2];
    else merged[key2] = after[key2];
  }
  return merged;
}
function commitSelections(p, file, original, workflowMenus, install) {
  let desired = p.manifest;
  if (Object.values(desired.skills ?? {}).some((entry4) => "digest" in entry4)) {
    const skills2 = Object.fromEntries(Object.entries(desired.skills).map(([name, entry4]) => {
      const drop2 = ["version", "dirty", "digest"];
      if (p.skills.find((s) => s.name === name)?.alone) drop2.push("path");
      return [name, Object.fromEntries(Object.entries(entry4).filter(([key2]) => !drop2.includes(key2)))];
    }));
    desired = { ...desired, skills: skills2 };
  }
  if (desired === original) return install(workflowMenus);
  return withManifestLock(file, (target2) => {
    const current2 = readJson(target2, {});
    const merged = mergeSelections(current2, original, desired);
    const plans = planWorkflowMenus(file, current2.agents);
    if (merged === current2) install(plans);
    else writeManifest(target2, merged, { beforeRename: () => install(plans) });
  });
}
function apply(p, manifestFile, stateFile, stateDir2) {
  const gone = /* @__PURE__ */ new Set();
  const added = [];
  try {
    for (const c3 of p.copies) materialize(c3);
    for (const dir of p.stale) rmSync13(dir, { recursive: true, force: true });
    for (const r2 of p.removals) {
      if (linkText(r2.path) === r2.target) rmSync13(r2.path);
      gone.add(r2.path);
    }
    for (const l of p.links) {
      mkdirSync15(dirname15(l.path), { recursive: true });
      symlinkSync3(l.target, l.path, "dir");
      added.push({ path: l.path, target: l.target });
    }
  } finally {
    const links = [...p.state.links.filter((l) => !gone.has(l.path)), ...added];
    if (added.length > 0 || links.length !== p.state.links.length) writeJson(stateFile, { links });
  }
  const lockFile = p.scope?.lockFile ?? lockPath(real2(manifestFile) ?? manifestFile);
  if (JSON.stringify(readJson(lockFile, null)) !== JSON.stringify(p.locked)) writeJson(lockFile, p.locked);
  const changed = /* @__PURE__ */ new Set([...p.stamps.map((s) => s.skill), ...p.copies.map((c3) => c3.skill)]);
  const ts = (/* @__PURE__ */ new Date()).toISOString();
  const receipts = p.reach.filter((r2) => r2.fresh || changed.has(r2.skill)).map((r2) => {
    const s = p.skills.find((k) => k.name === r2.skill);
    return { ts, event: "install", skill: s.name, source: s.source, path: s.path, version: s.version, dirty: s.dirty, digest: s.digest, agent: r2.agent, via: r2.via, ...r2.adapted && { adapted: r2.adapted } };
  });
  if (receipts.length > 0) {
    mkdirSync15(stateDir2, { recursive: true });
    appendFileSync3(join21(stateDir2, "receipts.jsonl"), receipts.map((r2) => `${JSON.stringify(r2)}
`).join(""));
  }
  return receipts.length;
}
function sync(flags2) {
  const usage4 = (message) => {
    process.stderr.write(`sk: ${message}; usage: sync [--dry-run] [--manifest <file>] [--json] [--frozen] [--prune] [--hook]
`);
    return 2;
  };
  const mi = flags2.indexOf("--manifest");
  if (mi !== -1 && (flags2[mi + 1] === void 0 || flags2[mi + 1].startsWith("--"))) return usage4("--manifest needs a file");
  const unknown = flags2.filter((f, i2) => !FLAGS.includes(f) && !(mi !== -1 && i2 === mi + 1));
  if (unknown.length > 0) return usage4(`sync does not take ${unknown.join(" ")}`);
  const dry = flags2.includes("--dry-run");
  const unattended = flags2.includes("--hook");
  if (dry && unattended) return usage4("--hook does not go with --dry-run");
  const options2 = { manifestFile: mi !== -1 && flags2[mi + 1] || manifestPath(), frozen: flags2.includes("--frozen"), prune: flags2.includes("--prune") };
  if (unattended) {
    quietly(options2);
    return 0;
  }
  return locked(dry, () => run({ ...options2, dry, json: flags2.includes("--json"), say: (line) => console.log(line) }));
}
function locked(dry, work, held = () => (process.stderr.write("sk: another sync is running; try again in a moment\n"), 1)) {
  if (dry) return work();
  const lock = join21(stateDir(), "sync.lock");
  const created = mkdirSync15(stateDir(), { recursive: true });
  try {
    mkdirSync15(lock);
  } catch {
    if (Date.now() - statSync17(lock).mtimeMs < 12e4) return held();
  }
  try {
    return work();
  } finally {
    rmSync13(lock, { recursive: true, force: true });
    if (created) {
      for (let dir = stateDir(); ; dir = dirname15(dir)) {
        try {
          rmdirSync4(dir);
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
        fail: (m2) => {
          problem = m2;
          appendFileSync3(join21(stateDir2, "hook-errors.log"), `${(/* @__PURE__ */ new Date()).toISOString()} sync ${m2}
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
function now2(selection) {
  return locked(false, () => run({ manifestFile: manifestPath(), selection, say: (line) => console.log(line) }));
}
function run({ dry, unattended, frozen, prune: prune2, manifestFile, selection, json, say, fail: fail4 = (m2) => process.stderr.write(`sk: ${m2}
`) }) {
  const stateDir2 = stateDir();
  const stateFile = join21(stateDir2, "sync.json");
  let sources2 = [];
  const done = () => sources2.forEach((l) => l.done());
  let p, original;
  const scopes = [];
  let workflowMenus;
  try {
    if (!existsSync20(manifestFile) && !selection) {
      const projectWorkflows = !selection && manifestFile === manifestPath() ? planWorkflowMenus(manifestFile) : [];
      if (!projectWorkflows.length) throw new Error(`no manifest at ${manifestFile}; run: sk init, or pass --manifest <file>`);
      const notes = applyWorkflowMenus(projectWorkflows, dry);
      if (json) say(JSON.stringify({ dryRun: Boolean(dry), notes }));
      else for (const note2 of notes) say(note2);
      return 0;
    }
    original = readJson(manifestFile, {});
    const manifest = selection ? mergeSelections(original, selection.before, selection.after) : original;
    const target2 = real2(manifestFile) ?? manifestFile;
    workflowMenus = planWorkflowMenus(manifestFile, manifest.agents);
    const state2 = readJson(stateFile, { links: [] });
    const lock = readJson(lockPath(target2), {});
    const timeout = Number(process.env.SK_FETCH_TIMEOUT) || (unattended ? 5e3 : 3e4);
    sources2 = layers(manifest, lock, { dry, unattended, frozen, timeout });
    const known = new Map(sources2.map((layer) => [layer.name, skillsIn(layer.root)]));
    p = plan(manifest, state2, lock, sources2, { unattended, prune: prune2, known });
    const inherited = new Map(p.skills.map((s) => [s.name, s.entry]));
    const groups2 = /* @__PURE__ */ new Map();
    for (const [name, file] of layerFiles(manifestFile)) {
      if (name === "user") continue;
      const root = dirname15(resolve13(file));
      const byRoot = groups2.get(root) ?? [];
      if (existsSync20(file)) {
        const value = selection && real2(file) === target2 ? manifest : readJson(file);
        byRoot.push({ name, file, value });
      }
      groups2.set(root, byRoot);
    }
    for (const [root, configs] of groups2) {
      const scopeDir = join21(stateDir2, "scopes", createHash12("sha256").update(root).digest("hex"));
      const localState = join21(scopeDir, "sync.json"), lockFile = join21(scopeDir, "lock.json");
      if (!configs.length && !existsSync20(localState)) continue;
      const selected2 = /* @__PURE__ */ new Map();
      for (const { name, file, value } of configs) {
        for (const [id2, entry4] of selections(value, known, `${name} ${file}`)) {
          const previous = inherited.get(id2);
          if (!previous) {
            selected2.set(id2, entry4);
            inherited.set(id2, entry4);
          } else {
            if (previous.from && entry4.from && previous.from !== entry4.from || previous.path && entry4.path && previous.path !== entry4.path) throw Error(`conflicting selections of ${id2} in ${previous.origin} and ${entry4.origin}`);
            (previous.alsoFrom ??= []).push(entry4.origin);
          }
        }
      }
      const homes = { claude: ".claude", codex: ".agents", opencode: ".opencode", cursor: ".cursor" };
      const scopedAgents = agents().map((a2) => {
        const write2 = join21(root, homes[a2.name], "skills");
        for (const candidate of [dirname15(write2), write2]) {
          if (existsSync20(candidate) && relative7(root, realpathSync15(candidate)).split(/[\\/]/)[0] === "..") throw Error(`project skill folder leads outside ${root}: ${candidate}`);
        }
        return { name: a2.name, write: write2, reads: [a2.write, ...a2.reads] };
      });
      const scope = { stateDir: scopeDir, lockFile, agents: scopedAgents, selected: selected2 };
      const oldLock = readJson(lockFile, {});
      const project = plan({ agents: manifest.agents, skills: {} }, readJson(localState, { links: [] }), oldLock, sources2, { unattended, prune: false, scope, known });
      project.scope = scope;
      project.stateFile = localState;
      if (frozen && JSON.stringify(project.locked.skills) !== JSON.stringify(oldLock.skills ?? {})) throw new Refusal(`--frozen: project skills changed in ${root}`);
      scopes.push(project);
    }
    if (frozen) {
      const differs = [.../* @__PURE__ */ new Set([...Object.keys(p.locked.skills), ...Object.keys(lock.skills ?? {})])].filter((n3) => JSON.stringify(p.locked.skills[n3]) !== JSON.stringify(lock.skills?.[n3]));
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
      for (const layer of sources2) layer.move();
      for (const section of [p, ...scopes]) for (const copy of section.copies) copy.from = section.skills.find((s) => s.name === copy.skill).dir;
    }
  } catch (e) {
    done();
    fail4(e.message);
    return 1;
  }
  function install(plans) {
    if (!dry) {
      receipts = apply(p, manifestFile, stateFile, stateDir2);
      for (const section of scopes) receipts += apply(section, manifestFile, section.stateFile, stateDir2);
    }
    for (const section of scopes) for (const key2 of ["skills", "removals", "links", "skips", "reach", "stamps", "clashes", "copies", "stale", "refused", "hidden"])
      p[key2].push(...section[key2]);
    p.notes = expose(p.manifest, sources2, { dry });
    p.notes.push(...applyWorkflowMenus(plans, dry));
    p.notes.push(...menus(p.manifest, catalog(unique([...sources2.map((l) => l.home), library])), { dry, unattended, sourceRoot: sources2[0]?.home ?? library }));
    for (const layer of sources2.filter((l) => !l.repo)) {
      for (const s of skillsIn(layer.home).filter((k) => k.name === "sk")) {
        const was = refresh(s.dir, { dry });
        if (was === "stale") p.notes.push(`${dry ? "would" : "did"} write ${s.dir} again: it was generated by another sk`);
        if (was === "edited") p.notes.push(`${s.dir} was edited after sk generated it; sk skill write --force replaces it`);
      }
    }
  }
  try {
    if (dry) install(workflowMenus);
    else commitSelections(p, manifestFile, original, workflowMenus, install);
  } catch (e) {
    fail4(`sync stopped part way: ${e.message}. Fix that and run it again; it picks up where it stopped`);
    return 1;
  } finally {
    done();
  }
  const git3 = sources2.filter((l) => l.repo);
  const moved = git3.filter((l) => l.head !== null && l.head !== l.target);
  const identical = p.skips.length + p.clashes.length + p.exposed.length === 0;
  const provenance = p.skills.map((s) => ({ skill: s.name, layer: [s.entry.origin, ...s.entry.alsoFrom ?? []].join(", "), ...s.entry.bundle && { bundle: s.entry.bundle } }));
  if (json) {
    const { removals, links, skips, reach, stamps, exposed, clashes, copies } = p;
    const from = git3.map((l) => ({ name: l.name, checkout: l.home, ref: l.ref, kind: l.kind, from: l.head, to: l.target, notes: l.notes }));
    say(JSON.stringify({ dryRun: Boolean(dry), sources: from, provenance, identical, removals, links, copies: copies.map(({ agent, skill: skill2, change }) => ({ agent, skill: skill2, change: change.id })), skips, clashes, reach, stamps, exposed, notes: p.notes }, null, 1));
    return 0;
  }
  const verb = dry ? "would" : "did";
  if (dry) for (const row of provenance) say(`${row.skill} from ${row.layer}${row.bundle ? " (bundle " + row.bundle + ")" : ""}`);
  for (const layer of sources2) for (const note2 of layer.notes ?? []) say(note2);
  for (const l of moved) say(`${verb} move ${l.home} from ${l.head.slice(0, 12)} to ${l.target.slice(0, 12)}`);
  for (const c3 of p.copies) say(`${verb} write ${c3.dir} (${c3.skill} for ${c3.agent}: ${c3.change.id})`);
  for (const r2 of p.removals) say(`${verb} remove ${r2.path} -> ${r2.target} (${r2.reason})`);
  for (const l of p.links) say(`${verb} link ${l.path} -> ${l.target}`);
  for (const s of p.skips) say(`skipped ${s.skill} for ${s.agent}: ${s.path} (${s.reason})`);
  for (const c3 of p.clashes) say(`${c3.agent} also finds a different ${c3.skill} at ${c3.path}`);
  for (const name of p.refused) say(`${name} has overlays/: per-model wording is left out of every agent's copy, because each folder is one Cursor reads with any model`);
  for (const note2 of p.hidden) say(note2);
  for (const dir of p.stale) say(`${verb} remove ${dir} (a copy nothing uses now)`);
  for (const e of p.exposed) say(`${e} hands that agent the whole library; "exposeLibrary": false in the manifest removes it`);
  for (const note2 of p.notes) say(note2);
  for (const s of p.stamps) {
    say(`${verb} stamp ${s.skill} ${s.to?.slice(0, 12) ?? "no commit"}${s.dirty ? " dirty" : ""} ${s.digest}`);
  }
  const changes = moved.length + p.copies.length + p.removals.length + p.links.length + p.stamps.length + p.notes.filter((n3) => /^(did|would) /.test(n3)).length;
  const reached = (a2) => p.reach.filter((r2) => r2.agent === a2).length;
  const at2 = git3.length > 0 ? ` from ${git3.map((l) => `${l.name} ${l.ref}@${l.target.slice(0, 12)}`).join(", ")}` : "";
  say(
    `${p.skills.length} skills in ${manifestFile}${at2}: ${changes} change(s)${dry ? " pending (dry run, nothing written)" : ""}, ${p.skips.length} skipped, ${receipts} receipt(s). Reachable: ${p.agents.map((a2) => `${a2} ${reached(a2)}`).join(", ")}. ` + (identical ? "Every agent gets the same skills" : `Not the same in every agent: ${p.skips.length} skipped, ${p.clashes.length} other cop${p.clashes.length === 1 ? "y" : "ies"} under a manifest name, ${p.exposed.length} link(s) to the whole library`)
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
    init_manifest_file();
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
import { spawnSync as spawnSync13 } from "node:child_process";
import { existsSync as existsSync21, mkdirSync as mkdirSync16, readFileSync as readFileSync20, writeFileSync as writeFileSync12 } from "node:fs";
import { basename as basename9, join as join22, resolve as resolve14 } from "node:path";
function golden(dir, c3) {
  const [program, ...args2] = c3.run ?? [];
  if (!program) return { state: "unknown", why: 'no "run"' };
  const run3 = spawnSync13(existsSync21(join22(dir, program)) ? join22(dir, program) : program, args2, { cwd: dir, encoding: "utf8", input: c3.stdin ?? "", timeout: (c3.timeout ?? 60) * 1e3 });
  if (run3.error?.code === "ETIMEDOUT") return { state: "fail", why: `${program} did not finish in ${c3.timeout ?? 60} s` };
  if (run3.error) return { state: "unknown", why: `could not run ${program}: ${run3.error.code}` };
  const want = c3.expect ?? {};
  const wrong = [];
  if ("exit" in want && run3.status !== want.exit) wrong.push(`exit ${run3.status}, expected ${want.exit}`);
  if ("stdout" in want && run3.stdout !== want.stdout) wrong.push(`stdout ${JSON.stringify(run3.stdout.slice(0, 80))}, expected ${JSON.stringify(want.stdout.slice(0, 80))}`);
  if ("matches" in want && !new RegExp(want.matches, "m").test(run3.stdout)) wrong.push(`stdout does not match ${want.matches}`);
  return wrong.length > 0 ? { state: "fail", why: wrong.join("; ") } : { state: "pass" };
}
function trajectory(dir, c3, { agent, replay, record: record2 }) {
  const runner2 = RUNNERS[agent];
  const name = basename9(dir);
  let text2;
  if (replay) {
    const file = join22(replay, `${c3.id}.${agent}.jsonl`);
    if (!existsSync21(file)) return { state: "unknown", why: `no transcript at ${file}` };
    text2 = readFileSync20(file, "utf8");
  } else {
    const [program, ...args2] = runner2.argv(c3.prompt ?? "", name);
    const run3 = spawnSync13(program, args2, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: (c3.timeout ?? 300) * 1e3, maxBuffer: 256 * 1024 * 1024 });
    if (run3.error) return { state: "unknown", why: `could not run ${program}: ${run3.error.code}` };
    text2 = run3.stdout;
    if (record2) {
      mkdirSync16(record2, { recursive: true });
      writeFileSync12(join22(record2, `${c3.id}.${agent}.jsonl`), text2);
    }
  }
  const events2 = parse6(text2);
  if (events2.length === 0) return { state: "unknown", why: "the transcript is empty" };
  const seen = runner2.read(events2, name);
  const want = c3.expect ?? {};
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
    const i2 = args2.indexOf(flag);
    if (i2 === -1) return void 0;
    return args2.splice(i2, 2)[1] ?? null;
  };
  const agent = take2("--agent") ?? "claude";
  const replay = take2("--replay");
  const record2 = take2("--record");
  const json = args2.includes("--json");
  const targets = args2.filter((a2) => !a2.startsWith("--"));
  if (targets.length !== 1 || !(agent in RUNNERS) || replay === null || record2 === null || args2.some((a2) => a2.startsWith("--") && a2 !== "--json")) {
    process.stderr.write(`sk: usage: eval <skill folder or name> [--agent ${Object.keys(RUNNERS).join("|")}] [--replay <folder>] [--record <folder>] [--json]
`);
    return 2;
  }
  const dir = existsSync21(join22(resolve14(targets[0]), "SKILL.md")) ? resolve14(targets[0]) : libraries().flatMap((root) => skillsIn(root)).find((s) => s.name === targets[0] || s.path === targets[0])?.dir;
  if (!dir) {
    process.stderr.write(`sk: no skill at or named ${targets[0]}
`);
    return 2;
  }
  const file = join22(dir, "evals", "cases.json");
  if (!existsSync21(file)) {
    process.stderr.write(`sk: ${basename9(dir)} has no evals/cases.json
`);
    return 2;
  }
  let cases;
  try {
    cases = JSON.parse(readFileSync20(file, "utf8")).cases;
    if (!Array.isArray(cases)) throw new Error('no "cases" list');
  } catch (e) {
    process.stderr.write(`sk: ${file}: ${e.message}
`);
    return 2;
  }
  const KEYS = { golden: ["exit", "stdout", "matches"], trajectory: ["loaded", "ran", "never", "final"], judged: [] };
  const bad = cases.flatMap((c3, i2) => {
    if (!c3 || typeof c3 !== "object" || Array.isArray(c3)) return [`case ${i2 + 1} is not an object`];
    if (typeof c3.id !== "string" || !c3.id) return [`case ${i2 + 1} has no "id"`];
    if (!(c3.type in KEYS)) return [`${c3.id}: type ${JSON.stringify(c3.type)} is not golden, trajectory or judged`];
    const odd = Object.keys(c3.expect ?? {}).filter((k) => !KEYS[c3.type].includes(k));
    if (odd.length > 0) return [`${c3.id}: expect has ${odd.join(", ")}; a ${c3.type} case takes ${KEYS[c3.type].join(", ")}`];
    if (c3.type !== "judged" && Object.keys(c3.expect ?? {}).length === 0) return [`${c3.id}: nothing in "expect"`];
    return [];
  });
  if (bad.length > 0) {
    process.stderr.write(`sk: ${file}: ${bad.join("; ")}
`);
    return 2;
  }
  const results = cases.map((c3) => {
    const outcome = c3.type === "golden" ? golden(dir, c3) : c3.type === "trajectory" ? trajectory(dir, c3, { agent, replay: replay && resolve14(replay), record: record2 && resolve14(record2) }) : c3.type === "judged" ? { state: "pending", why: "for the author to judge" } : { state: "unknown", why: `type ${JSON.stringify(c3.type)} is not golden, trajectory or judged` };
    return { id: String(c3.id), type: c3.type, ...outcome };
  });
  const count3 = (state2) => results.filter((r2) => r2.state === state2).length;
  const summary3 = { skill: basename9(dir), agent, cases: results.length, pass: count3("pass"), fail: count3("fail"), pending: count3("pending"), unknown: count3("unknown") };
  if (json) console.log(JSON.stringify({ ...summary3, results }, null, 1));
  else {
    for (const r2 of results) console.log(`${r2.state.padEnd(7)} ${r2.type.padEnd(10)} ${r2.id}${r2.why ? `: ${r2.why}` : ""}`);
    console.log(`${summary3.skill} on ${agent}: ${summary3.pass} pass, ${summary3.fail} fail, ${summary3.pending} pending, ${summary3.unknown} unknown of ${summary3.cases}`);
  }
  return summary3.fail > 0 ? 1 : 0;
}
var RUNNERS, parse6;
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
          const mine = (text2) => new RegExp(`(^|[\\\\/])(?:[0-9a-f]{8}-)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).test(String(text2).trim());
          const asked = /* @__PURE__ */ new Set();
          for (const event of lines) {
            const parts = Array.isArray(event?.message?.content) ? event.message.content : [];
            for (const part of parts) {
              if (!part || typeof part !== "object") continue;
              if (part.type === "tool_use" && part.name === "Skill" && mine(part.input?.skill)) asked.add(part.id);
              if (part.type === "tool_result" && asked.has(part.tool_use_id)) {
                const text2 = typeof part.content === "string" ? part.content : JSON.stringify(part.content ?? "");
                if (!part.is_error && !/unknown skill|not found|cannot be used/i.test(text2)) seen.loaded = true;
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
    parse6 = (text2) => text2.split(/\r?\n/).flatMap((line) => {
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
import { createHash as createHash13, randomUUID as randomUUID6 } from "node:crypto";
import {
  chmodSync as chmodSync4,
  existsSync as existsSync22,
  lstatSync as lstatSync6,
  mkdirSync as mkdirSync17,
  readdirSync as readdirSync8,
  readFileSync as readFileSync21,
  realpathSync as realpathSync16,
  renameSync as renameSync9,
  rmSync as rmSync14,
  statSync as statSync18,
  writeFileSync as writeFileSync13
} from "node:fs";
import { basename as basename10, delimiter as delimiter2, dirname as dirname16, join as join23, resolve as resolve15 } from "node:path";
function put2(file, text2, mode = 384) {
  mkdirSync17(dirname16(file), { recursive: true, mode: 448 });
  const target2 = existsSync22(file) ? realpathSync16(file) : file;
  const tmp = target2 + "." + randomUUID6();
  try {
    writeFileSync13(tmp, text2, { mode, flag: "wx" });
    chmodSync4(tmp, mode);
    renameSync9(tmp, target2);
  } finally {
    rmSync14(tmp, { force: true });
  }
}
function executable2() {
  const self = realpathSync16(cliPath);
  for (const dir of (process.env.PATH || "").split(delimiter2)) {
    try {
      const bin = join23(dir, "sk");
      if (realpathSync16(bin) === self) return [process.execPath, bin];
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
function configJSON(text2, file) {
  let config;
  try {
    config = text2 === null ? {} : JSON.parse(text2);
  } catch {
    throw Error(file + " is not plain JSON (comment or syntax error). No hooks file was changed");
  }
  if (!object2(config) || config.hooks !== void 0 && !object2(config.hooks)) throw Error(file + " needs a hooks object");
  return config;
}
function rewrite2(agent, before, argv3, file, remove3 = false, original = null) {
  if (agent === "opencode")
    return generated + "const argv = " + JSON.stringify(argv3) + ";\n" + readFileSync21(scriptAsset("opencode-hook.txt"), "utf8");
  const config = configJSON(before, file);
  const baseline = configJSON(original, file);
  const was = structuredClone(config);
  if (!remove3 && agent === "cursor") config.version ??= 1;
  config.hooks ??= {};
  for (const { event, args: args2, async } of desiredHooks(agent)) {
    const groups2 = config.hooks[event] ?? [];
    if (!Array.isArray(groups2)) throw Error(file + " needs a hook list for " + event);
    const command3 = argv3.map(quote2).join(" ") + " " + args2;
    let prefix = "";
    let added = false;
    const updated = [];
    const hook2 = () => {
      if (agent === "codex" && process.platform !== "win32") {
        for (const k of envKeys.filter((k2) => process.env[k2])) {
          prefix = prefix.replace(new RegExp("(?:^| )" + k + "=" + word.source + "\\s+"), " ").trimStart();
          prefix += k + "=" + quote2(resolve15(process.env[k])) + " ";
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
    for (const group of groups2) {
      if (agent === "cursor") {
        const inner = /^\{ (.*) <&3 3<&- >\/dev\/null 2>&1 & \} 3<&0$/.exec(group?.command)?.[1] ?? group?.command;
        if (!owned2(inner, args2)) updated.push(group);
        else if (!remove3 && !added) {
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
      for (const entry4 of group.hooks) {
        const match = owned2(entry4?.command, args2);
        if (!match) {
          hooks.push(entry4);
          continue;
        }
        prefix ||= match.prefix;
        if (!remove3 && !added && !legacy) {
          const fresh = { ...entry4, ...hook2() };
          if (!async) delete fresh.async;
          hooks.push(fresh);
          added = true;
        }
      }
      if (hooks.length || !group.hooks.length) updated.push({ ...group, hooks });
    }
    if (!remove3 && !added) updated.push(agent === "cursor" ? cursorEntry() : { hooks: [hook2()] });
    if (updated.length || baseline.hooks?.[event] || was.hooks?.[event]?.length === 0) config.hooks[event] = updated;
    else delete config.hooks[event];
  }
  if (remove3) {
    if (!Object.keys(config.hooks).length && !baseline.hooks) delete config.hooks;
    if (agent === "cursor" && config.version === 1 && baseline.version === void 0) delete config.version;
    if (same2(config, baseline)) return original;
  }
  return same2(was, config) ? before : JSON.stringify(config, null, 2) + "\n";
}
function physical3(file) {
  try {
    return realpathSync16(file);
  } catch {
    const parent = dirname16(file);
    return parent === file ? file : join23(physical3(parent), basename10(file));
  }
}
function hookReceipt(agent, dir = agentHomes()[agent]) {
  return join23(stateDir(), "hook-installs", hash3(physical3(join23(dir, hookFiles[agent]))) + ".json");
}
function installHooks(remove3 = false, only) {
  const targets = agentTargets(only ?? JSON.parse(read4(manifestPath()) ?? "{}").agents);
  const argv3 = executable2();
  const plans = [];
  const root = join23(stateDir(), "hook-installs");
  const lock = join23(root, "setup.lock");
  let acquired = false;
  try {
    mkdirSync17(root, { recursive: true, mode: 448 });
    try {
      writeFileSync13(lock, String(process.pid), { flag: "wx", mode: 384 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let running = true;
      const owner2 = Number(read4(lock));
      if (Number.isInteger(owner2) && owner2 > 0) {
        try {
          process.kill(owner2, 0);
        } catch (failure) {
          running = failure.code !== "ESRCH";
        }
      }
      if (running) throw Error("another hook setup is running");
      rmSync14(lock);
      writeFileSync13(lock, String(process.pid), { flag: "wx", mode: 384 });
    }
    acquired = true;
    const seen = /* @__PURE__ */ new Set();
    for (const { agent, dir } of targets) {
      const lexical2 = join23(dir, hookFiles[agent]);
      if (lstatSync6(lexical2, { throwIfNoEntry: false })?.isSymbolicLink() && !existsSync22(lexical2)) throw Error(lexical2 + " is a broken symlink");
      const file = physical3(lexical2);
      if (seen.has(file)) continue;
      seen.add(file);
      const receipt2 = hookReceipt(agent, dir);
      const oldReceipts = [join23(root, hash3(lexical2) + ".json"), ...readdirSync8(root).filter((name) => name.endsWith(".json")).map((name) => join23(root, name))].filter((path) => path !== receipt2 && existsSync22(path)).filter((path) => {
        if (path === join23(root, hash3(lexical2) + ".json")) return true;
        const value = JSON.parse(read4(path));
        const source = value.file ?? value.backup?.replace(/\.bak-sk(?:-[a-f0-9-]+)?$/, "");
        return source && physical3(source) === file;
      });
      const candidates2 = [receipt2, ...oldReceipts].filter((path) => existsSync22(path)).map((path) => JSON.parse(read4(path)));
      const installed2 = new Set(candidates2.map((value) => value.installed));
      const saved = candidates2.find((value) => !installed2.has(value.original)) ?? candidates2[0] ?? null;
      if (!existsSync22(dir) && !saved) {
        if (!remove3) console.log("Skipped " + agent + " (no profile at " + dir + ")");
        continue;
      }
      const before = read4(file);
      if (remove3 && !saved) continue;
      const priorBackup = file + ".bak-sk";
      let original = saved?.backup ? read4(saved.backup) : null;
      if (saved && fingerprint4(original) !== saved.original) throw Error(file + " backup is missing or changed");
      if (agent === "opencode" && before !== null && (!before.startsWith(generated) || saved && ![saved.installed, saved.previous].includes(hash3(before))))
        throw Error(file + " contains a user-written plugin");
      if (!saved && before !== null && agent !== "opencode") {
        original = before;
        const config = configJSON(before, file);
        const legacy = agent !== "cursor" && desiredHooks(agent).some(
          ({ event, args: args2 }) => Array.isArray(config.hooks?.[event]) && config.hooks[event].some((g2) => Array.isArray(g2?.hooks) && g2.hooks.some((h2) => owned2(h2?.command, args2)))
        );
        if (legacy) {
          const old = read4(priorBackup);
          const clean3 = rewrite2(agent, before, argv3, file, true, old);
          original = clean3 === before ? before : clean3;
        }
      }
      let after;
      if (!remove3) after = rewrite2(agent, before, argv3, file);
      else if (before === null || fingerprint4(before) === saved.installed && saved.exact !== false || agent === "opencode")
        after = before === null ? null : original;
      else after = rewrite2(agent, before, argv3, file, true, original);
      const exact = !saved || agent === "opencode" || fingerprint4(before) === saved.installed && saved.exact !== false || rewrite2(agent, before, argv3, file, true, original) === original;
      plans.push({ file, receipt: receipt2, oldReceipts, saved, before, after, original, exact });
    }
    for (const { file, receipt: receipt2, oldReceipts, saved, before, after, original, exact } of plans) {
      if (before !== after || !remove3 && (!saved || oldReceipts.length)) {
        if (read4(file) !== before) throw Error(file + " changed during hook setup");
        if (!remove3) {
          let backup3 = saved?.backup ?? null;
          if (!saved && original !== null) {
            backup3 = file + ".bak-sk";
            if (!existsSync22(backup3)) writeFileSync13(backup3, original, { mode: 384, flag: "wx" });
            else if (read4(backup3) !== original) {
              backup3 += "-" + randomUUID6();
              writeFileSync13(backup3, original, { mode: 384, flag: "wx" });
            }
          }
          if (backup3) chmodSync4(backup3, 384);
          put2(
            receipt2,
            JSON.stringify({
              file,
              backup: backup3,
              exact,
              original: fingerprint4(original),
              previous: fingerprint4(before),
              installed: fingerprint4(after)
            })
          );
          for (const old of oldReceipts) rmSync14(old, { force: true });
        }
        if (before === after) continue;
        if (after === null) rmSync14(file);
        else put2(file, after, existsSync22(file) ? statSync18(file).mode & 511 : 384);
      }
      if (remove3) {
        if (saved.backup) rmSync14(saved.backup);
        rmSync14(receipt2);
        for (const old of oldReceipts) rmSync14(old, { force: true });
      }
      console.log((remove3 ? "Restored " : before === after ? "sk's hooks are already in " : "Added sk's hooks to ") + file);
    }
    if (!remove3 && targets.some((t2) => t2.agent === "codex" && existsSync22(t2.dir))) console.log("Open /hooks in Codex and trust the new entries.");
    return 0;
  } catch (error) {
    process.stderr.write("sk: " + error.message + "\n");
    return 2;
  } finally {
    if (acquired) rmSync14(lock, { force: true });
  }
}
var hash3, read4, fingerprint4, quote2, object2, same2, generated, envKeys, word, prefixPattern, hookFiles;
var init_hook_install = __esm({
  "src/hook-install.mjs"() {
    "use strict";
    init_hook_events();
    init_distribution();
    init_paths();
    hash3 = (s) => createHash13("sha256").update(s).digest("hex");
    read4 = (f) => existsSync22(f) ? readFileSync21(f, "utf8") : null;
    fingerprint4 = (s) => s === null ? null : hash3(s);
    quote2 = (s) => /^[\w./:-]+$/.test(s) ? s : process.platform === "win32" ? '"' + s.replaceAll('"', '""') + '"' : "'" + s.replaceAll("'", "'\\''") + "'";
    object2 = (value) => value && typeof value === "object" && !Array.isArray(value);
    same2 = (a2, b) => JSON.stringify(a2) === JSON.stringify(b);
    generated = "// Generated by sk init --hooks\n";
    envKeys = ["SK_STATE", "SK_MANIFEST", "SKILLS_HOME", "SK_DATA", "CODEX_HOME"];
    word = /(?:[^\s"';&|`$]+|'[^']*'|"(?:[^"\\$\x60]|\\.)*"|\\.)+/;
    prefixPattern = new RegExp("^(?:[A-Za-z_][A-Za-z_0-9]*=" + word.source + "\\s+)*");
    hookFiles = { claude: "settings.json", codex: "hooks.json", cursor: "hooks.json", opencode: "plugins/sk-telemetry.js" };
  }
});

// src/hook.mjs
import { appendFileSync as appendFileSync4, existsSync as existsSync23, mkdirSync as mkdirSync18, readdirSync as readdirSync9, readFileSync as readFileSync22, realpathSync as realpathSync17 } from "node:fs";
import { basename as basename11, dirname as dirname17, join as join24, relative as relative8, sep as sep4, resolve as resolve16 } from "node:path";
function real3(path) {
  try {
    return realpathSync17(path);
  } catch {
    return void 0;
  }
}
function identify(dir) {
  const at2 = real3(dir);
  for (const root of libraries().map(real3).filter(Boolean)) {
    if (at2 && (at2 + sep4).startsWith(root + sep4)) {
      return { dir: at2, skill: basename11(at2), path: relative8(root, at2).split(sep4).join("/"), source: "library", ...stamp2(at2) };
    }
    const known = skillsIn(root).find((s) => real3(s.dir) === at2);
    if (known) return { dir: at2, skill: known.name, path: known.path, source: "library", ...stamp2(at2) };
  }
  return { dir: at2, skill: basename11(at2), path: null, source: "user", ...stamp2(at2) };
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
  for (let at2 = typeof cwd === "string" ? cwd : ""; at2 && dirname17(at2) !== at2; at2 = dirname17(at2)) roots.push(join24(at2, ".claude"));
  for (const dir of roots.map((r2) => join24(r2, "skills", name))) {
    const mark = join24(dir, ".sk-link");
    if (existsSync23(mark)) return { dir: JSON.parse(readFileSync22(mark, "utf8")).source, linked: true, aliases: [dir] };
    if (existsSync23(join24(dir, "SKILL.md"))) return { dir };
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
  const at2 = real3(dir);
  return roots.some((root) => {
    let names2 = [];
    try {
      names2 = readdirSync9(root);
    } catch {
    }
    return names2.some((n3) => {
      const entry4 = real3(join24(root, n3));
      return entry4 && at2 && (at2 === entry4 || (at2 + sep4).startsWith(entry4 + sep4));
    });
  });
}
function injected(name, dir) {
  const at2 = real3(dir) ?? dir;
  const file = join24(at2, "SKILL.md");
  return [
    "<skill>",
    `<name>${name}</name>`,
    `<path>${file}</path>`,
    `The user called the skill "${name}" with $${name}. It is not installed in Codex: sk hands it over for this request only.`,
    `Follow it as your instructions for this request. Its other files are in ${at2}; read relative paths from there.`,
    `Its SKILL.md follows in full. If it is cut short below, read the rest from the file named after "Full hook output saved to", or from ${file}, before you act.`,
    "",
    readFileSync22(file, "utf8").trimEnd(),
    "</skill>"
  ].join("\n");
}
function codex(event, inject) {
  if (event.hook_event_name !== "UserPromptSubmit") return [];
  const homes = agentHomes();
  const prompt = typeof event.prompt === "string" ? event.prompt : "";
  const names2 = new Set(
    [...prompt.matchAll(/(?:^|[\s"'(\[])\$([a-zA-Z0-9][a-zA-Z0-9_.-]*(?::[a-zA-Z0-9][a-zA-Z0-9_.-]*){0,2})/g)].map((m2) => m2[1])
  );
  const roots = [join24(homes.codex, "skills"), join24(homes.shared, "skills")];
  const records = [];
  for (const name of names2) {
    const own = roots.map((r2) => join24(r2, name)).find((d) => existsSync23(join24(d, "SKILL.md")));
    const dir = own ?? inLibrary(name);
    const picked2 = !dir && name.startsWith("lib:") && existsSync23(codexEntry(homes.codex, name.slice(4))) ? catalog().find((s) => s.id === name.slice(4))?.dir : void 0;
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
    const names2 = [...Array.isArray(event.skill_names) ? event.skill_names : [], match?.[1], handedOver?.[1]].filter(Boolean);
    const loads = names2.flatMap((n3) => picked(n3, "slash"));
    if (agent === "cursor" && Array.isArray(event.attachments)) {
      for (const a2 of event.attachments)
        if (typeof a2?.file_path === "string" && basename11(a2.file_path) === "SKILL.md")
          loads.push(...fromFiles(agent, [resolve16(event.cwd ?? ".", a2.file_path)], "user"));
    }
    return loads;
  }
  if (!["PostToolUse", "postToolUse", "session.tool.success"].includes(event.hook_event_name)) return [];
  const paths = inputs(event.tool_name, event.tool_input, event.cwd ?? event.workspace_roots?.[0] ?? process.cwd()).readPaths ?? [];
  return fromFiles(agent, paths, "agent");
}
function fromFiles(agent, paths, trigger) {
  const files4 = paths.filter((p) => basename11(p) === "SKILL.md" && existsSync23(p)).map(real3).filter(Boolean);
  if (!files4.length) return [];
  const homes = agentHomes();
  return catalog().flatMap((s) => {
    const entries = [s.file];
    if (agent === "codex") entries.push(codexEntry(homes.codex, s.id));
    if (agent === "cursor") entries.push(join24(homes.cursor, "skills", "sk-library", folder(s.id), "SKILL.md"));
    return entries.some((p) => files4.includes(real3(p))) ? [{ ...identify(s.dir), trigger, via: "read" }] : [];
  });
}
function hook(agent, line) {
  let name = "unread";
  if (!["claude", "codex", "cursor", "opencode"].includes(agent)) return 0;
  try {
    const event = typeof line === "object" && line !== null ? line : JSON.parse(line ?? readFileSync22(0, "utf8"));
    name = named(event.hook_event_name) ?? "unknown";
    const inject = [];
    const loads = agent === "claude" ? claude(event) : agent === "codex" ? codex(event, inject) : [];
    if (inject.length) process.stdout.write(inject.join("\n\n") + "\n");
    record(agent, event, [...loads, ...extraLoads(agent, event)]);
  } catch (e) {
    try {
      const stateDir2 = stateDir();
      mkdirSync18(stateDir2, { recursive: true, mode: 448 });
      appendFileSync4(
        join24(stateDir2, "hook-errors.log"),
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
import { existsSync as existsSync24, readFileSync as readFileSync23, renameSync as renameSync10, writeFileSync as writeFileSync14 } from "node:fs";
import { join as join25 } from "node:path";
function fail(message) {
  process.stderr.write(`sk: ${message}
`);
  process.exit(2);
}
function index(flags2) {
  if (!existsSync24(library)) fail(`no library at ${library}`);
  const check2 = flags2.includes("--check");
  const all = localSkills();
  const byName = /* @__PURE__ */ new Map();
  for (const s of all) byName.set(s.name, [...byName.get(s.name) ?? [], s.path]);
  const clashes = [...byName].filter(([, paths]) => paths.length > 1);
  if (clashes.length > 0) {
    fail(`folder names must be unique across categories: ${clashes.map(([, p]) => p.join(" and ")).join("; ")}`);
  }
  const short = (text2, max) => text2.length > max ? `${text2.slice(0, max - 1)}\u2026` : text2;
  const groups2 = /* @__PURE__ */ new Map();
  for (const s of all) groups2.set(s.category, [...groups2.get(s.category) ?? [], s]);
  const order = [...groups2.keys()].sort((a2, b) => a2 === "" ? 1 : b === "" ? -1 : a2.localeCompare(b));
  const md = [
    "# Skill index",
    "",
    "Generated by `sk index` from each SKILL.md's frontmatter; edit the skills, not this file.",
    `${all.length} skills. Load one with \`/sk use <name>\`; the category is only where it lives.`,
    "",
    order.map((c3) => `[${c3 || "uncategorized"}](#${c3 || "uncategorized"}) (${groups2.get(c3).length})`).join(" \xB7 ")
  ];
  for (const c3 of order) {
    md.push("", `## ${c3 || "uncategorized"}`, "");
    for (const s of groups2.get(c3)) {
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
    [join25(library, "INDEX.md"), `${md.join("\n")}
`],
    [join25(library, "INDEX.json"), `${JSON.stringify(json, null, 1)}
`]
  ];
  let stale = 0;
  for (const [file, text2] of files4) {
    const current2 = existsSync24(file) ? readFileSync23(file, "utf8") : "";
    if (current2 === text2) continue;
    stale++;
    if (check2) {
      console.log(`${file} is out of date; run: node sk.mjs index`);
      continue;
    }
    writeFileSync14(`${file}.tmp`, text2);
    renameSync10(`${file}.tmp`, file);
    console.log(`Wrote ${file}`);
  }
  const cats = order.filter((c3) => c3).length;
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
import { spawn as spawn3 } from "node:child_process";
import { createHash as createHash14 } from "node:crypto";
import { existsSync as existsSync25, mkdirSync as mkdirSync19, readFileSync as readFileSync24, writeFileSync as writeFileSync15 } from "node:fs";
import { join as join26 } from "node:path";
function refresh2() {
  const manifest = manifestPath();
  const configured = layerFiles(manifest).some(([, file2]) => existsSync25(file2));
  if (!configured && !hasWorkflowMenuReceipt(manifest)) return;
  const key2 = () => {
    const hash4 = createHash14("sha256");
    for (const [, file2] of layerFiles(manifest)) hash4.update(file2).update("\0").update(read5(file2)).update("\0");
    return hash4.update(read5(lockPath(manifest))).digest("hex");
  };
  const file = join26(stateDir(), "launch.json");
  let last = {};
  try {
    last = JSON.parse(read5(file) || "{}");
  } catch {
  }
  if (configured && last.key === key2() && Date.now() - last.at < FRESH) return;
  const { problem } = quietly();
  if (problem) {
    process.stderr.write(`sk: skills not refreshed: ${problem.split("\n")[0]}
`);
    return;
  }
  mkdirSync19(stateDir(), { recursive: true });
  writeFileSync15(file, `${JSON.stringify({ key: key2(), at: Date.now() })}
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
    program = findAgentBinary(agent, false)?.path ?? JSON.parse(read5(manifestPath()) || "{}").launch?.[agent] ?? program;
  } catch {
  }
  return new Promise(() => {
    const child = spawn3(program, args2, { stdio: "inherit", shell: process.platform === "win32" });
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
var AGENTS2, FRESH, read5;
var init_launch = __esm({
  "src/launch.mjs"() {
    "use strict";
    init_paths();
    init_manifest_layers();
    init_workflow_menus();
    init_sync();
    init_profiles();
    AGENTS2 = { claude: "claude", codex: "codex", opencode: "opencode", cursor: "cursor-agent" };
    FRESH = 6e5;
    read5 = (file) => existsSync25(file) ? readFileSync24(file, "utf8") : "";
  }
});

// src/lint.mjs
import { existsSync as existsSync26, readdirSync as readdirSync10, readFileSync as readFileSync25, statSync as statSync19 } from "node:fs";
import { basename as basename12, join as join27, relative as relative9, resolve as resolve17, sep as sep5 } from "node:path";
function frontmatter2(text2) {
  const block2 = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text2);
  const fields = {};
  if (!block2) return { fields, body: text2, missing: true };
  const lines = block2[1].split(/\r?\n/);
  for (let i2 = 0; i2 < lines.length; i2++) {
    const m2 = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i2]);
    if (!m2) continue;
    let value = m2[2].trim();
    if (value === "" || /^[>|][-+]?$/.test(value)) {
      const block3 = [];
      while (i2 + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i2 + 1])) block3.push(lines[++i2].trim());
      value = block3.join(" ").trim();
    }
    fields[m2[1]] = value.replace(/^(["'])([\s\S]*)\1$/, "$2");
  }
  return { fields, body: text2.slice(block2[0].length) };
}
function files3(dir, rel = "") {
  return readdirSync10(join27(dir, rel), { withFileTypes: true }).flatMap((e) => {
    if ([".git", "node_modules"].includes(e.name)) return [];
    const path = rel ? `${rel}/${e.name}` : e.name;
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        isDir = statSync19(join27(dir, path)).isDirectory();
      } catch {
        return [];
      }
    }
    return isDir ? files3(dir, path) : [path];
  });
}
function check(dir) {
  const text2 = readFileSync25(join27(dir, "SKILL.md"), "utf8");
  const fm = frontmatter2(text2);
  const skill2 = { dir, text: text2, fm, body: fm.body, words: prose(fm.body), all: files3(dir) };
  const reference = /^metadata:\s*\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+sk-kind:[ \t]*["']?reference\b/m.test(`${/^---\r?\n([\s\S]*?)\r?\n---/.exec(text2)?.[1] ?? ""}
`);
  return RULES.filter(([rule]) => !(reference && PROCEDURE.includes(rule))).flatMap(([rule, level, run3]) => run3(skill2).map((message) => ({ rule, level, message })));
}
function expand(target2) {
  const dir = resolve17(target2);
  if (existsSync26(join27(dir, "SKILL.md"))) return [dir];
  const inside3 = skillsIn(dir).map((s) => s.dir);
  if (inside3.length > 0) return inside3;
  const named3 = libraries().flatMap((root) => skillsIn(root).filter((s) => s.name === target2 || s.path === target2)).map((s) => s.dir);
  return named3.slice(0, 1);
}
function lint(args2) {
  const flags2 = args2.filter((a2) => a2.startsWith("--"));
  const unknown = flags2.filter((f) => !["--all", "--json", "--strict"].includes(f));
  if (unknown.length > 0) {
    process.stderr.write(`sk: lint does not take ${unknown.join(" ")}; usage: lint [<folder or name>...] [--all] [--json] [--strict]
`);
    return 2;
  }
  const targets = args2.filter((a2) => !a2.startsWith("--"));
  let dirs;
  if (targets.length > 0) {
    dirs = targets.flatMap((t2) => {
      const found = expand(t2);
      if (found.length === 0) process.stderr.write(`sk: no skill at or named ${t2}
`);
      return found;
    });
    if (dirs.length === 0) return 2;
  } else if (flags2.includes("--all")) {
    dirs = libraries().flatMap((root) => skillsIn(root).map((s) => s.dir));
  } else {
    const file = manifestPath();
    if (!existsSync26(file)) {
      process.stderr.write(`sk: no manifest at ${file}; name a folder, or use --all for the whole library
`);
      return 2;
    }
    const wanted2 = Object.entries(JSON.parse(readFileSync25(file, "utf8")).skills ?? {});
    const known = libraries().flatMap((root) => skillsIn(root));
    dirs = wanted2.flatMap(([name, entry4]) => known.filter((s) => entry4.path ? s.path === entry4.path : s.name === name).slice(0, 1).map((s) => s.dir));
  }
  const results = dirs.map((dir) => ({ skill: basename12(dir), dir, findings: check(dir) }));
  const count3 = (level) => results.reduce((n3, r2) => n3 + r2.findings.filter((f) => f.level === level).length, 0);
  const failed = (r2) => r2.findings.some((f) => f.level === "error" || flags2.includes("--strict"));
  if (flags2.includes("--json")) {
    console.log(JSON.stringify({ skills: results.length, passed: results.filter((r2) => !failed(r2)).length, errors: count3("error"), warnings: count3("warning"), results }, null, 1));
  } else {
    const cwd = process.cwd() + sep5;
    for (const r2 of results) {
      const where = r2.dir.startsWith(cwd) ? relative9(process.cwd(), r2.dir) : r2.dir;
      for (const f of r2.findings) console.log(`${where}: ${f.level} ${f.rule}: ${f.message}`);
    }
    console.log(`${results.length} skill(s): ${results.filter((r2) => !failed(r2)).length} pass, ${count3("error")} error(s), ${count3("warning")} warning(s)`);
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
    prose = (text2) => text2.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "").replace(/`[^`\n]*`/g, "");
    PROCEDURE = ["done", "steps", "recovery-table"];
    RULES = [
      ["frontmatter", "error", ({ fm }) => fm.missing ? ["SKILL.md has no frontmatter block"] : []],
      ["name", "error", ({ fm }) => fm.missing || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.fields.name ?? "") ? [] : [`name "${fm.fields.name ?? ""}" is not lowercase words joined by hyphens`]],
      ["name-folder", "warning", ({ fm, dir }) => fm.fields.name && fm.fields.name !== basename12(dir) ? [`name "${fm.fields.name}" differs from the folder "${basename12(dir)}"`] : []],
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
      ["length", "error", ({ text: text2 }) => text2.split(/\r?\n/).length > 500 ? [`SKILL.md is ${text2.split(/\r?\n/).length} lines; keep it under 500 and move detail to reference files`] : []],
      [
        "shouting",
        "error",
        ({ words }) => {
          const out2 = [];
          const loud = [...new Set(words.match(/\b(MUST( NOT)?|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|REQUIRED|WARNING|URGENT|STOP|ATTENTION|FORBIDDEN|PROHIBITED|ABSOLUTELY|STRICTLY|ESSENTIAL|DO NOT)\b/g) ?? [])];
          if (loud.length > 0) out2.push(`emphasis in capitals (${loud.join(", ")}); say it plainly and give the reason`);
          const run3 = (words.replace(/\b(MUST|NOT|NEVER|ALWAYS|CRITICAL|IMPORTANT|MANDATORY|DO)\b/g, "x").match(/\b[A-Z]{2,}(?: +[A-Z]{2,}){2,}\b/g) ?? []).find(
            (r2) => r2.split(/ +/).filter((w) => w.length >= 4).length >= 2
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
          const m2 = /\b(think(ing)?( it)?( through)? step[- ]by[- ]step|reason step[- ]by[- ]step|show your (reasoning|work)|write out your reasoning|double[- ]check (twice|everything|your work)|be (maximally|extremely) thorough|take a deep breath)\b/i.exec(words);
          return m2 ? [`reasoning scaffold ("${m2[0]}"); effort is the harness's setting, not the skill's`] : [];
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
          for (const m2 of words.matchAll(/^(#{1,6})[ \t]+(?:Step[ \t]+\d{1,2}\b|\d{1,2}[.)][ \t]).*(?:\n(?!#{1,6}[ \t]).*)*/gim)) {
            (levels[m2[1].length] ??= []).push(m2[0].split(/^[ \t]*\|.*\|[ \t]*$|\bdone when\b/im)[0]);
          }
          const headed = Object.values(levels).sort((a2, b) => b.length - a2.length)[0] ?? [];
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
          const headers = body.split(/\r?\n/).filter((line, i2, all) => /^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(all[i2 + 1] ?? ""));
          const ok = headers.some((h2) => /\b(errors?|fails?|failure|problems?|symptoms?|goes wrong|issues?|if this|if it|when it|when this)\b/i.test(h2) && /\b(recover|recovery|fix|do|do this|action|then|response|next|try)\b/i.test(h2));
          return ok ? [] : ["no error recovery table (a table of what fails and what to do then)"];
        }
      ],
      ["mcp-json", "error", ({ all }) => all.filter((f) => basename12(f) === ".mcp.json").map((f) => `${f}: a skill must not install tool servers`)],
      ["overlays", "error", ({ all }) => all.some((f) => f.startsWith("overlays/")) ? ["overlays/ holds per-model wording; keep one model-neutral SKILL.md"] : []],
      [
        "reference-eager",
        "error",
        ({ words }) => {
          const m2 = /\bread (all|every|each)( of)?( the)? (reference|references|files|docs)\b|\bbefore (every|each|any) (step|task|action),? read\b/i.exec(words);
          return m2 ? [`"${m2[0]}": link each reference file with the condition for reading it`] : [];
        }
      ],
      [
        "reference-depth",
        "error",
        ({ dir, all }) => {
          const human = (f) => /^(readme|license|notice|changelog)\b/i.test(basename12(f));
          const deep = all.filter((f) => f.endsWith(".md") && f !== "SKILL.md" && !human(f)).flatMap((f) => {
            const text2 = prose(readFileSync25(join27(dir, f), "utf8"));
            const links = [...text2.matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)].map((m2) => m2[1]).filter((l) => !/^[a-z]+:\/\//i.test(l) && basename12(l) !== "SKILL.md" && !human(l));
            return links.length > 0 ? [`${f} links to ${links[0]}`] : [];
          });
          const out2 = deep.length > 0 ? [`${deep.length} reference file(s) link to another, first: ${deep[0]}; reference files are one level deep`] : [];
          const far = [...readFileSync25(join27(dir, "SKILL.md"), "utf8").matchAll(/(?<![\w./-])((?:[\w.-]+\/){2,}[\w.-]+\.md)\b/g)].map((m2) => m2[1]).filter((path) => all.includes(path));
          if (far.length > 0) out2.push(`SKILL.md points at ${far[0]}, more than one folder down; keep reference files one level deep`);
          return out2;
        }
      ],
      [
        "portable",
        "warning",
        ({ words }) => {
          const m2 = /(\/Users\/[A-Za-z]|\/home\/[A-Za-z]|[A-Z]:\\\\Users\\\\)/.exec(words);
          return m2 ? [`a path from one machine ("${m2[0]}...")`] : [];
        }
      ]
    ];
  }
});

// src/skill-import.mjs
import { createHash as createHash15 } from "node:crypto";
import { accessSync as accessSync3, constants as constants3, cpSync as cpSync2, existsSync as existsSync27, lstatSync as lstatSync7, mkdirSync as mkdirSync20, readFileSync as readFileSync26, readdirSync as readdirSync11, readlinkSync as readlinkSync4, realpathSync as realpathSync18, renameSync as renameSync11, rmSync as rmSync15, statSync as statSync20, writeFileSync as writeFileSync16 } from "node:fs";
import { basename as basename13, dirname as dirname18, isAbsolute as isAbsolute8, join as join28, relative as relative10, resolve as resolve18, sep as sep6 } from "node:path";
import { stripVTControlCharacters as stripVTControlCharacters4 } from "node:util";
function recoverImport(transaction) {
  const file = join28(transaction, "journal.json");
  if (!existsSync27(file)) return;
  const journal = readJSON(file);
  if (!Array.isArray(journal.items) || !journal.items.every((item) => typeof item.name === "string" && skillName.test(item.name) && /^[a-f0-9]{64}$/.test(item.digest) && typeof item.hadOriginal === "boolean")) throw Error("Invalid skill import journal at " + file);
  if (journal.committed) return;
  for (const [index2, item] of journal.items.entries()) {
    const backup3 = join28(transaction, "backup-" + index2);
    const dest = join28(dirname18(transaction), item.name);
    if (!existsSync27(backup3) && item.hadOriginal) continue;
    if (existsSync27(dest)) {
      if (existingOrigin(dest)?.digest !== item.digest || importedDigest(dest) !== item.digest)
        throw Error("interrupted import has local edits at " + dest + (existsSync27(backup3) ? "; original at " + backup3 : ""));
      rmSync15(dest, { recursive: true });
    }
    if (existsSync27(backup3)) renameSync11(backup3, dest);
  }
}
function withImportTransaction(directory2, work) {
  const transaction = join28(directory2, ".sk-import-transaction");
  const deadline = Date.now() + 5e3;
  for (; ; ) {
    try {
      mkdirSync20(transaction, { mode: 448 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (!lstatSync7(transaction).isDirectory()) throw Error("Expected an import transaction directory at " + transaction);
      const ownerFile = join28(transaction, "owner.json");
      if (existsSync27(ownerFile)) {
        const owner2 = readJSON(ownerFile);
        let alive2 = true;
        try {
          process.kill(owner2.pid, 0);
        } catch (error2) {
          if (error2.code === "ESRCH") alive2 = false;
        }
        if (!alive2) {
          recoverImport(transaction);
          rmSync15(transaction, { recursive: true });
          continue;
        }
      }
      if (Date.now() >= deadline) throw Error("Skill import is busy. Retry the command.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  writeFileSync16(join28(transaction, "owner.json"), JSON.stringify({ pid: process.pid }), { mode: 384 });
  try {
    return work(transaction);
  } finally {
    if (!readdirSync11(transaction).some((name) => name.startsWith("backup-"))) rmSync15(transaction, { recursive: true, force: true });
  }
}
function safeTarget(target2) {
  if (/^(?:https?|ssh):\/\//i.test(target2)) {
    const url = new URL(target2);
    if (url.protocol !== "ssh:" && url.username || url.password || url.search || url.hash) throw Error("use a repository URL without credentials, query parameters, or fragments; configure Git authentication separately");
  }
  return target2;
}
function importedDigest(dir) {
  const hash4 = createHash15("sha256");
  function visit4(path, name) {
    const st = lstatSync7(path);
    hash4.update(JSON.stringify([name, st.mode & 511, st.isDirectory() ? "directory" : st.isSymbolicLink() ? "link" : "file"]));
    if (st.isDirectory()) {
      for (const child of readdirSync11(path).sort()) if (child !== originFile && child !== ".git") visit4(join28(path, child), name ? name + "/" + child : child);
    } else if (st.isSymbolicLink()) hash4.update(readlinkSync4(path));
    else if (st.isFile()) hash4.update(readFileSync26(path));
    else throw Error("unsupported file in skill: " + path);
  }
  visit4(dir, "");
  return hash4.digest("hex");
}
function writableDirectory(path) {
  let parent = path;
  while (!existsSync27(parent) && parent !== dirname18(parent)) parent = dirname18(parent);
  try {
    accessSync3(parent, constants3.W_OK);
    return statSync20(parent).isDirectory();
  } catch {
    return false;
  }
}
function destination(manifest, preferred) {
  const explicit = manifest ? manifestSources(manifest, library) : [];
  const checkouts = [
    join28(dataDir(), "sources"),
    join28(dataDir(), "checkouts"),
    ...explicit.filter((item) => item.repo).map(checkoutPath)
  ].map(physicalPath);
  function managed(directory3) {
    const path = physicalPath(directory3);
    return checkouts.some((root) => {
      const suffix = relative10(root, path);
      return suffix !== ".." && !suffix.startsWith(".." + sep6) && !isAbsolute8(suffix);
    });
  }
  const source = preferred ? explicit.find((item) => item.name === preferred) : explicit.find((item) => item.dir && !item.repo && writableDirectory(tilde(item.dir)) && !managed(tilde(item.dir)));
  if (source?.repo) throw Error(preferred + " is a repository source; choose a local library folder for imports");
  if (preferred && !source && preferred !== "local" && (manifest || preferred !== "library"))
    throw Error("unknown import destination: " + preferred);
  const directory2 = resolve18(source ? tilde(source.dir) : library);
  if (!writableDirectory(directory2)) throw Error("skill library is not writable: " + directory2);
  if (managed(directory2)) throw Error("sk manages this checkout; choose a local library folder for imports: " + directory2);
  if (source) return { directory: directory2, source: source.name, sources: explicit };
  let name = preferred ?? "local";
  for (let suffix = 2; explicit.some((item) => item.name === name); suffix++) name = "local-" + suffix;
  return { directory: directory2, source: name, sources: [...explicit, { name, dir: directory2 }] };
}
function selectionArgs(source, names2) {
  if (names2.length === 1 && /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i.test(source) && skillName.test(names2[0]))
    return [source + "@" + names2[0]];
  return [source, ...names2.flatMap((name) => ["--skill", name])];
}
async function selectSkills(skills2, names2, source, options2) {
  const valid = [...new Set(skills2.map((skill2) => skill2.name))];
  if (names2.length) {
    const missing = names2.filter((name) => !valid.includes(name));
    if (missing.length) throw Error("unknown --skill " + missing.join(", ") + "; valid skills: " + valid.join(", "));
    return skills2.filter((skill2) => names2.includes(skill2.name));
  }
  if (skills2.length <= 1) return skills2;
  if (!tty()) {
    const choices = valid.map((name) => ["sk", "add", ...selectionArgs(source, [name]), ...importFlags(options2)].map(shellArg).join(" "));
    throw Error("Select a skill from " + clean(source) + "\n" + choices.join("\n"));
  }
  const picked2 = await searchMultiselect({
    message: "Select skills to install",
    items: skills2.map((skill2) => ({ value: skill2.path, label: clean(skill2.name), detail: clean(skill2.description ?? ""), group: clean(skill2.group ?? "General") })),
    required: true,
    maxVisible: 20,
    showDetail: true,
    showSelectedSummary: false,
    selectAll: true,
    selectGroups: true
  });
  return Array.isArray(picked2) ? skills2.filter((skill2) => picked2.includes(skill2.path)) : null;
}
function parse7(args2) {
  const options2 = { targets: [], skills: [], allPaths: false, force: false, update: false };
  const valueFlags = /* @__PURE__ */ new Map([["--skill", "skills"], ["--as", "as"], ["--ref", "ref"], ["--tier", "tier"], ["--from", "from"]]);
  for (let i2 = 0; i2 < args2.length; i2++) {
    const arg = args2[i2];
    if (valueFlags.has(arg)) {
      const value = args2[++i2];
      if (!value || value.startsWith("--")) throw Error(arg + " needs a value");
      const key2 = valueFlags.get(arg);
      if (key2 === "skills") options2.skills.push(...value.split(",").filter(Boolean));
      else options2[key2] = value;
    } else if (arg === "--all-paths") options2.allPaths = true;
    else if (arg === "--force") options2.force = true;
    else if (arg === "--update") options2.update = true;
    else if (arg === "--yes" || arg === "-y") options2.yes = true;
    else if (arg.startsWith("--")) throw Error("unknown add option " + arg);
    else options2.targets.push(arg);
  }
  if (options2.targets.length !== 1) throw Error("add an import with one path, repository, or search query");
  if (options2.tier && !["always-on", "core", "domain"].includes(options2.tier)) throw Error("invalid skill tier " + options2.tier);
  if (options2.as && !/^[a-z0-9][a-z0-9._:-]*$/i.test(options2.as)) throw Error("invalid skill name " + options2.as);
  return options2;
}
function importFlags({ as, ref, allPaths, tier, from, force }) {
  const flags2 = [];
  if (as) flags2.push("--as", as);
  if (ref) flags2.push("--ref", ref);
  if (allPaths) flags2.push("--all-paths");
  if (tier) flags2.push("--tier", tier);
  if (from) flags2.push("--from", from);
  if (force) flags2.push("--force");
  return flags2;
}
async function registryTarget(query, options2) {
  if (tty()) {
    const picked2 = await runSearchPrompt(query);
    return picked2 ? { target: safeTarget(picked2.source || picked2.slug), skill: picked2.name } : null;
  }
  const { skills: skills2 } = await searchSkills(query);
  const commands = skills2.map((skill2) => ["sk", "add", ...selectionArgs(safeTarget(skill2.source || skill2.slug), [skill2.name]), ...importFlags(options2)].map(shellArg).join(" "));
  throw Error("Choose a registry skill" + (commands.length ? "\n" + commands.join("\n") : ": no matches for " + clean(query)) + "\nRun sk add " + shellArg(query) + " in a terminal to search.");
}
function sameOrigin(a2, b) {
  return a2.kind === b.kind && a2.repo === b.repo && a2.subpath === b.subpath;
}
function existingOrigin(dir) {
  return existsSync27(join28(dir, originFile)) ? readJSON(join28(dir, originFile)) : null;
}
function needsImport(args2, bundles, available = catalog(void 0, { includeSelf: true })) {
  if (args2.some((arg) => ["--skill", "--as", "--ref", "--all-paths", "--force", "--update"].includes(arg))) return true;
  const flags2 = [...args2];
  for (const flag of ["--tier", "--from"]) {
    const i2 = flags2.indexOf(flag);
    if (i2 !== -1) flags2.splice(i2, 2);
  }
  if (flags2.length !== 1) return false;
  const target2 = flags2[0];
  if (bundles.has(target2) || available.some((skill2) => [skill2.name, skill2.title, skill2.path].includes(target2))) return false;
  if (!localPath(target2) && !/^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(target2) && existsSync27(manifestPath())) {
    const manifest = readJSON(manifestPath());
    if (manifestSources(manifest, library).some((source) => source.repo)) {
      const opened = layers(manifest, {}, { dry: true, unattended: false, timeout: 3e4 });
      try {
        const found = catalog(opened.map((source) => source.root), { includeSelf: true });
        available.push(...found);
        for (const skill2 of found) if (skill2.bundle) bundles.add(skill2.bundle);
        if (bundles.has(target2) || found.some((skill2) => [skill2.name, skill2.title, skill2.path].includes(target2))) return false;
      } finally {
        for (const source of opened) source.done();
      }
    }
  }
  if (args2.includes("--from") && !localPath(target2) && !repoTarget(target2)) return false;
  return localPath(target2) || repoTarget(target2) || !existsSync27(manifestPath()) || !available.some((skill2) => skill2.name === target2);
}
async function importSkill(args2) {
  const options2 = parse7(args2);
  const file = manifestPath();
  const before = existsSync27(file) ? readJSON(file) : void 0;
  let target2 = safeTarget(options2.targets[0]);
  let previousSelection;
  if (options2.update) {
    const skill2 = catalog(void 0, { includeSelf: true }).find((item) => [item.name, item.path].includes(target2));
    if (!skill2) throw Error("no imported skill named " + target2);
    const origin2 = existingOrigin(skill2.dir);
    if (!origin2) throw Error(target2 + " has no import origin");
    previousSelection = before?.skills?.[skill2.name];
    options2.tier ??= previousSelection?.tier;
    options2.from ??= previousSelection?.from;
    target2 = safeTarget(origin2.repo);
    options2.ref ??= origin2.ref;
    options2.skills = [origin2.skill ?? skill2.name];
    options2.as ??= skill2.name;
  }
  let repository;
  let selected2;
  let origin;
  try {
    const disk = resolve18(tilde(target2));
    if (localPath(target2) && existsSync27(join28(disk, "SKILL.md"))) {
      selected2 = [{ name: basename13(disk), path: ".", dir: disk }];
      if (options2.skills.length && !options2.skills.includes(selected2[0].name)) throw Error("unknown --skill " + options2.skills.join(", ") + "; valid skills: " + selected2[0].name);
      origin = { version: 1, kind: "local", repo: realpathSync18(disk), ref: null, commit: null };
    } else {
      if (!localPath(target2) && !repoTarget(target2)) {
        const found = await registryTarget(target2, options2);
        if (!found) return 0;
        target2 = found.target;
        options2.skills = [found.skill];
      }
      const at2 = /^([^\s/@]+\/[^\s/@]+)@([^\s]+)$/.exec(target2);
      if (at2) {
        target2 = at2[1];
        if (!options2.skills.length) options2.skills = [at2[2]];
      }
      repository = await openSkillRepository(target2, { ref: options2.ref, allPaths: options2.allPaths });
      const choices = await selectSkills(repository.skills, options2.skills, target2, options2);
      if (!choices) return 0;
      if (!choices.length) throw Error("no published skills in " + clean(target2));
      selected2 = await repository.checkout(choices.map((skill2) => skill2.path));
      origin = { version: 1, kind: "repo", repo: repository.repo, ref: repository.ref, commit: repository.commit };
    }
    if (options2.as && selected2.length !== 1) throw Error("--as requires one selected skill");
    const into = destination(before, options2.from ?? previousSelection?.from);
    const names2 = /* @__PURE__ */ new Set();
    const planned = selected2.map((skill2) => {
      const name = options2.as ?? skill2.name;
      if (!skillName.test(name)) throw Error("invalid imported skill name " + clean(name));
      if (names2.has(name)) throw Error("two selected skills share " + name + "; add one with --as");
      names2.add(name);
      const dest = join28(into.directory, name);
      const elsewhere = catalog(void 0, { includeSelf: true }).find((existing) => existing.name === name && physicalPath(existing.dir) !== physicalPath(dest));
      if (elsewhere) throw Error(name + " already exists in another source; choose --as <name>");
      const next = { ...origin, skill: skill2.name, subpath: skill2.path };
      if (existsSync27(dest)) {
        const old = existingOrigin(dest);
        if (!old || !sameOrigin(old, next)) throw Error(name + " already exists from a different origin; choose --as <name>");
        if (old.digest !== importedDigest(dest) && !options2.force) throw Error(name + " has local edits; keep them or pass --force to replace them");
      }
      return { skill: skill2, name, dest, origin: next, stage: null, backup: null, written: false };
    });
    mkdirSync20(into.directory, { recursive: true });
    return withImportTransaction(into.directory, (transaction) => {
      let installed2 = false;
      try {
        for (const [index2, item] of planned.entries()) {
          item.stage = join28(transaction, "stage-" + index2);
          if (existsSync27(item.dest)) {
            const old = existingOrigin(item.dest);
            if (!old || !sameOrigin(old, item.origin)) throw Error(item.name + " already exists from a different origin; choose --as <name>");
            if (old.digest !== importedDigest(item.dest) && !options2.force) throw Error(item.name + " has local edits; keep them or pass --force to replace them");
          }
          cpSync2(item.skill.dir, item.stage, { recursive: true, verbatimSymlinks: true, filter: (path) => basename13(path) !== ".git" && basename13(path) !== originFile });
          item.origin.digest = importedDigest(item.stage);
          writeFileSync16(join28(item.stage, originFile), JSON.stringify(item.origin, null, 2) + "\n", { mode: 384 });
        }
        const journal = { items: planned.map((item) => ({ name: item.name, digest: item.origin.digest, hadOriginal: existsSync27(item.dest) })) };
        const saveJournal = () => {
          writeFileSync16(join28(transaction, "journal.tmp"), JSON.stringify(journal), { mode: 384 });
          renameSync11(join28(transaction, "journal.tmp"), join28(transaction, "journal.json"));
        };
        saveJournal();
        for (const [index2, item] of planned.entries()) {
          if (existsSync27(item.dest)) {
            item.backup = join28(transaction, "backup-" + index2);
            renameSync11(item.dest, item.backup);
          }
          renameSync11(item.stage, item.dest);
          item.written = true;
        }
        const after = structuredClone(before ?? { version: 1, skills: {} });
        after.sources = into.sources;
        delete after.source;
        after.skills ??= {};
        for (const item of planned) after.skills[item.name] = { ...after.skills[item.name], tier: options2.tier ?? after.skills[item.name]?.tier ?? "core", from: into.source };
        const code = now2({ before, after });
        if (code !== 0) return code;
        installed2 = true;
        journal.committed = true;
        saveJournal();
        console.log("Imported " + planned.map((item) => item.name).join(", ") + " into " + into.directory);
        const tiers2 = new Set(planned.map((item) => after.skills[item.name].tier));
        for (const group of tiers2.size === 1 ? [planned] : planned.map((item) => [item])) {
          const names3 = origin.kind === "repo" ? group.map((item) => item.skill.name) : [];
          const tier = after.skills[group[0].name].tier;
          const replay = ["sk", "add", ...selectionArgs(target2, names3), ...importFlags({
            ...options2,
            tier: options2.tier ?? (tier === "core" ? void 0 : tier),
            from: options2.from && into.source
          })];
          console.log(replay.map(shellArg).join(" "));
        }
        if (!before) console.log("Run sk setup to put the library in your agents.");
        return 0;
      } finally {
        for (const item of planned) {
          if (item.stage) rmSync15(item.stage, { recursive: true, force: true });
          if (installed2) {
            if (item.backup) rmSync15(item.backup, { recursive: true, force: true });
          } else {
            if (item.written) rmSync15(item.dest, { recursive: true, force: true });
            if (item.backup) renameSync11(item.backup, item.dest);
          }
        }
      }
    });
  } finally {
    repository?.cleanup();
  }
}
async function outdated(args2) {
  const json = args2.includes("--json");
  const names2 = args2.filter((arg) => arg !== "--json");
  if (names2.some((arg) => arg.startsWith("--"))) throw Error("usage: sk outdated [name...] [--json]");
  const found = catalog(void 0, { includeSelf: true }).flatMap((skill2) => {
    const origin = existingOrigin(skill2.dir);
    return origin?.kind === "repo" && (!names2.length || names2.includes(skill2.name)) ? [{ skill: skill2, origin }] : [];
  });
  const missing = names2.filter((name) => !found.some((item) => item.skill.name === name));
  if (missing.length) throw Error("no repository import named " + missing.join(", "));
  const rows3 = [];
  for (const { skill: skill2, origin } of found) {
    const latest = await repositoryHead(origin.repo, origin.ref);
    rows3.push({ name: skill2.name, current: origin.commit, latest, outdated: latest !== origin.commit, edited: importedDigest(skill2.dir) !== origin.digest });
  }
  if (json) console.log(JSON.stringify(rows3, null, 2));
  else for (const row of rows3) console.log(row.name + " " + (row.outdated ? "outdated" : "up to date") + (row.edited ? " (local edits)" : ""));
  return 0;
}
var originFile, skillName, readJSON, tty, clean, localPath, repoTarget;
var init_skill_import = __esm({
  "src/skill-import.mjs"() {
    "use strict";
    init_library();
    init_manifest_data();
    init_paths();
    init_source();
    init_sync();
    init_sources();
    init_skills_ui();
    init_skills_find();
    init_task_picker();
    init_skill_fetch();
    originFile = ".sk-origin.json";
    skillName = /^[a-z0-9][a-z0-9._:-]*$/i;
    readJSON = (file) => JSON.parse(readFileSync26(file, "utf8"));
    tty = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
    clean = (value) => stripVTControlCharacters4(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
    localPath = (value) => value.startsWith("./") || value.startsWith("../") || value.startsWith("~") || isAbsolute8(value);
    repoTarget = (value) => /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/.test(value) || /^[^\s/@]+\/[^\s/@]+(?:@[^\s]+)?$/.test(value);
  }
});

// src/manifest.mjs
import { existsSync as existsSync28, readFileSync as readFileSync27 } from "node:fs";
function fail2(message) {
  process.stderr.write(`sk: ${message}
`);
  return 2;
}
function take(args2, flag) {
  const i2 = args2.indexOf(flag);
  if (i2 === -1) return void 0;
  const value = args2[i2 + 1];
  args2.splice(i2, 2);
  return value === void 0 || value.startsWith("--") ? null : value;
}
function init(args2) {
  args2 = [...args2];
  const repo = take(args2, "--repo");
  const dir = take(args2, "--dir");
  const ref = take(args2, "--ref") ?? take(args2, "--branch");
  const name = take(args2, "--name");
  const withHooks = args2.includes("--hooks");
  const rest2 = args2.filter((a2) => a2 !== "--hooks");
  if ([repo, dir, ref, name].includes(null) || rest2.length > 0 || repo && dir) {
    return fail2("usage: init [--repo <git url> | --dir <folder>] [--ref <branch or tag>] [--name <source name>] [--hooks]");
  }
  if (repo) requireRepositoryGit();
  const file = manifestPath();
  const text2 = read6(file);
  const manifest = text2 === void 0 ? { version: 1, skills: {} } : JSON.parse(text2);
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
  if (text2 === void 0 || JSON.stringify(manifest) !== before) {
    withManifestLock(file, (target2) => {
      if (read6(target2) !== text2) throw Error("Manifest changed during init. Retry sk init for " + file);
      writeManifest(target2, manifest, { createMode: 438 });
    });
    console.log(`Wrote ${file}`);
  } else console.log(`${file} is already set up`);
  if (withHooks && installHooks() !== 0) return 2;
  console.log("Next: sk add <skill name>...");
  return 0;
}
function edit(change, { create = false } = {}) {
  const file = manifestPath();
  if (!existsSync28(file) && !create) return fail2(`no manifest at ${file}; run: sk init`);
  const text2 = read6(file);
  const before = text2 === void 0 ? void 0 : JSON.parse(text2);
  const manifest = structuredClone(before ?? { version: 1, skills: {} });
  manifest.skills ??= {};
  const previous = new Set(Object.keys(manifest.skills));
  const beforeBundles = new Set(Object.keys(manifest.bundles ?? {}));
  const said = change(manifest.skills, manifest);
  if (typeof said === "number") return said;
  const code = now2({ before, after: manifest });
  if (code !== 0) {
    process.stderr.write(read6(file) === text2 ? "sk: the manifest is back as it was\n" : "sk: the requested skill changes were not saved\n");
    return code;
  }
  for (const name of Object.keys(manifest.skills)) if (!previous.has(name)) installRecord(name, "add");
  for (const name of previous) if (!Object.hasOwn(manifest.skills, name)) installRecord(name, "remove");
  for (const name of Object.keys(manifest.bundles ?? {})) if (!beforeBundles.has(name)) installRecord(name, "add");
  for (const name of beforeBundles) if (!Object.hasOwn(manifest.bundles ?? {}, name)) installRecord(name, "remove");
  console.log(said);
  if (!before) console.log("Run sk setup to put the library in your agents.");
  return 0;
}
async function add(args2) {
  const bundles = bundleNames();
  const available = catalog(void 0, { includeSelf: true });
  if (needsImport(args2, bundles, available)) return importSkill(args2);
  args2 = [...args2];
  const tier = take(args2, "--tier") ?? "core";
  const from = take(args2, "--from");
  if (!isTier(tier) || from === null || args2.length === 0 || args2.some((a2) => a2.startsWith("--"))) {
    return fail2(`usage: add <skill name>... [--tier ${tiers.join("|")}] [--from <source>]`);
  }
  return edit((skills2, manifest) => {
    for (const target2 of args2) {
      const local = target2.includes("/") ? available.find((skill2) => skill2.path === target2) : void 0;
      const name = local?.name ?? target2;
      const table = bundles.has(name) ? manifest.bundles ??= {} : skills2;
      Object.defineProperty(table, name, { value: { ...table[name], tier, ...local && { path: local.path }, ...from && { from } }, writable: true, configurable: true, enumerable: true });
      if (local) console.log("Using local " + target2 + "; for the repository use https://github.com/" + target2);
    }
    return `Added ${args2.join(", ")} as ${tier}${from ? ` from ${from}` : ""}`;
  }, { create: true });
}
function remove2(args2) {
  if (args2.length === 0 || args2.some((a2) => a2.startsWith("--"))) return fail2("usage: remove <skill name>...");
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
var read6;
var init_manifest = __esm({
  "src/manifest.mjs"() {
    "use strict";
    init_bundles();
    init_sources();
    init_paths();
    init_manifest_file();
    init_hook_install();
    init_telemetry();
    init_sync();
    init_source();
    init_skill_import();
    init_skill_import();
    init_manifest_data();
    read6 = (file) => existsSync28(file) ? readFileSync27(file, "utf8") : void 0;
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
import { join as join29 } from "node:path";
import { createInterface as createInterface4 } from "node:readline";
function counts(values) {
  const table = /* @__PURE__ */ new Map();
  for (const value of values) table.set(value, (table.get(value) ?? 0) + 1);
  return Object.fromEntries([...table].sort(([a2], [b]) => a2.localeCompare(b)));
}
async function readUsage(file, since) {
  if (!file) {
    const remote2 = await remoteUsage(since);
    if (remote2) return remote2;
    file = join29(stateDir(), "usage.jsonl");
  }
  const rows3 = [];
  let skipped = 0;
  try {
    for await (const line of createInterface4({ input: createReadStream(file), crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      let r2;
      try {
        r2 = JSON.parse(line);
      } catch {
        skipped++;
        continue;
      }
      if (!r2 || typeof r2.agent !== "string" || typeof r2.ts !== "string" || !Number.isFinite(Date.parse(r2.ts))) {
        skipped++;
        continue;
      }
      if (typeof r2.skill === "string" && r2.event === void 0) r2.event = "skill";
      rows3.push(r2);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return { rows: rows3, skipped };
}
function localWindow(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("--day needs YYYY-MM-DD");
  const start = /* @__PURE__ */ new Date(day + "T00:00:00");
  if (dayOf(start) !== day) throw Error("invalid calendar day");
  const since = new Date(start);
  since.setDate(start.getDate() - 27);
  return dayOf(since);
}
function bracket(rows3, loads, metric) {
  const points = [];
  const agent = rows3[0].agent;
  let running = 0;
  const read9 = (r2) => {
    if (metric === "cost") return r2.cost;
    if (!finite(r2.input)) return null;
    if (agent === "codex") return r2.input;
    return r2.input + (finite(r2.cached) ? r2.cached : 0) + (finite(r2.cacheWrite) ? r2.cacheWrite : 0);
  };
  const readings = rows3.filter((r2) => r2.event === "reading" && ["total", "delta"].includes(r2.basis) && finite(read9(r2)));
  const totals = readings.some((r2) => r2.basis === "total");
  for (const r2 of readings) {
    if (totals && r2.basis !== "total" || agent === "cursor" && r2.basis !== "total") continue;
    running = r2.basis === "total" ? read9(r2) : running + read9(r2);
    points.push({ order: r2.order, value: running, prompt: r2.prompt });
  }
  let i2 = 0;
  for (const load of loads) {
    while (i2 < points.length && points[i2].order < load.row.order) i2++;
    const before = points[i2 - 1], after = points[i2];
    if (!before || !after || after.value < before.value) continue;
    if (agent === "cursor" && (!load.row.prompt || before.prompt !== load.row.prompt || after.prompt !== load.row.prompt))
      continue;
    load[metric] = { value: after.value - before.value, records: [before.order, after.order] };
  }
}
function sessionLoads(rows3) {
  const loads = [];
  const latest = /* @__PURE__ */ new Map();
  const active = /* @__PURE__ */ new Set();
  const names2 = /* @__PURE__ */ new Set();
  function close(load, r2) {
    load.end = r2;
    active.delete(load);
  }
  for (const r2 of rows3) {
    if (r2.event === "prompt") {
      for (const load of active) if (!r2.prompt || r2.prompt !== load.row.prompt) active.delete(load);
    } else if (r2.event === "skill" && typeof r2.skill === "string") {
      const load = { row: r2, tools: [], peers: names2 };
      names2.add(identity(r2));
      const previous = latest.get(identity(r2));
      active.delete(previous);
      latest.set(identity(r2), load);
      loads.push(load);
      active.add(load);
    } else if (r2.event === "verdict") {
      const load = latest.get(identity(r2));
      if (load && (!r2.prompt || !load.row.prompt || r2.prompt === load.row.prompt)) {
        load.verdict = r2.verdict;
        if (active.has(load)) close(load, r2);
      }
    } else if (r2.event === "tool") {
      for (const l of active) {
        if (r2.prompt && l.row.prompt && l.row.prompt !== r2.prompt) continue;
        const delivery = l.row.call ? r2.call === l.row.call : !l.deliverySeen && r2.ts === l.row.ts && ["skill-tool", "read"].includes(l.row.via);
        if (delivery) {
          l.deliverySeen = true;
          continue;
        }
        l.tools.push(r2);
      }
    } else if (r2.event === "session-end" || r2.event === "turn-end") {
      for (const l of active)
        if (r2.event === "session-end" || !r2.prompt || !l.row.prompt || r2.prompt === l.row.prompt) close(l, r2);
    }
  }
  bracket(rows3, loads, "cost");
  bracket(rows3, loads, "context");
  return loads;
}
function windows3(loads, metric) {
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
    for (const tool of tools.filter((t2) => t2.outcome === "success")) {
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
  const times = loads.filter((l) => l.end).map((l) => l.end.time - l.row.time).sort((a2, b) => a2 - b);
  const mid = Math.floor(times.length / 2);
  const bySession = /* @__PURE__ */ new Map();
  const tools = loads.flatMap((l) => l.tools);
  const known = tools.filter((t2) => ["success", "failure"].includes(t2.outcome));
  const failures = known.filter((t2) => t2.outcome === "failure").length;
  for (const l of loads)
    if (l.row.session)
      bySession.set(
        l.row.agent + "\0" + l.row.session,
        [...l.peers].filter((k) => k !== identity(l.row))
      );
  const models = loads.map((l) => l.row.model).filter(Boolean);
  const versions = loads.map(
    ({ row: r2 }) => r2.version && r2.dirty && r2.digest ? r2.version + "+" + r2.digest : r2.version || (r2.digest ? "digest/" + r2.digest : null)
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
    cost: windows3(loads, "cost"),
    context: windows3(loads, "context"),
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
    tools: { counts: tools.length ? counts(tools.map((t2) => t2.tool || "unknown")) : null, records: tools.length },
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
  const rows3 = raw.map((r2) => ({ ...r2, time: Date.parse(r2.ts) })).sort((a2, b) => a2.time - b.time);
  for (const [order, r2] of rows3.entries()) {
    r2.order = order;
    r2.day = dayOf(new Date(r2.time));
    if (r2.event === "install" && typeof r2.skill === "string" && ["add", "remove"].includes(r2.action)) {
      installRows.push(r2);
      continue;
    }
    if (!r2.session) {
      if (r2.event === "skill" && typeof r2.skill === "string") all.push({ row: r2, tools: [], peers: /* @__PURE__ */ new Set() });
      continue;
    }
    const key2 = r2.agent + "\0" + r2.session;
    if (!sessions.has(key2)) sessions.set(key2, []);
    sessions.get(key2).push(r2);
  }
  for (const rs of sessions.values()) {
    let segment = [];
    for (const r2 of rs) {
      if (segment.length && r2.event === "session-start") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
      segment.push(r2);
      if (r2.event === "session-end") {
        for (const l of sessionLoads(segment)) all.push(l);
        segment = [];
      }
    }
    if (segment.length) for (const l of sessionLoads(segment)) all.push(l);
  }
  const groups2 = /* @__PURE__ */ new Map();
  const group = (id2, name) => {
    if (!groups2.has(id2)) groups2.set(id2, { id: id2, name, history: [], installs: [] });
    return groups2.get(id2);
  };
  for (const l of all) group(identity(l.row), l.row.skill).history.push(l);
  const named3 = /* @__PURE__ */ new Map();
  for (const g2 of groups2.values()) {
    if (!named3.has(g2.name)) named3.set(g2.name, []);
    named3.get(g2.name).push(g2);
  }
  for (const r2 of installRows.filter((r3) => inReport(r3.day))) {
    const matches = named3.get(r2.skill);
    const g2 = groups2.get(r2.skill) ?? (matches?.length === 1 ? matches[0] : group(r2.skill, r2.skill));
    g2.installs.push(r2);
  }
  const skills2 = [];
  const installCoverage = installRows.some((r2) => r2.day <= day);
  for (const g2 of groups2.values()) {
    const today = g2.history.filter((l) => inReport(l.row.day));
    if (skill2 ? skill2 !== g2.name && skill2 !== g2.id : !today.length && !g2.installs.length) continue;
    const agents2 = {};
    for (const agent of [
      ...new Set(g2.history.filter((l) => l.row.day >= from && l.row.day <= day).map((l) => l.row.agent))
    ].sort()) {
      agents2[agent] = summarize(
        today.filter((l) => l.row.agent === agent),
        g2.history.filter((l) => l.row.agent === agent),
        day,
        from
      );
    }
    const actions = counts(g2.installs.map((r2) => r2.action));
    skills2.push({
      skill: g2.name,
      path: g2.id,
      overall: summarize(today, g2.history, day, from),
      agents: agents2,
      installs: {
        adds: installCoverage ? actions.add ?? 0 : null,
        removes: installCoverage ? actions.remove ?? 0 : null,
        records: g2.installs.length
      }
    });
  }
  return {
    day,
    retentionSince: from,
    dayRecords: rows3.filter((r2) => r2.day === day).length,
    skills: skills2.sort((a2, b) => a2.path.localeCompare(b.path))
  };
}
function list(values) {
  return values === null ? "unknown" : Object.entries(values).map(([k, v]) => k + " (" + v + ")").join(", ") || "none recorded";
}
function formatStats(report2) {
  const lines = [report2.day + " \xB7 " + report2.dayRecords + " log records"];
  for (const g2 of report2.skills) {
    lines.push(
      "",
      g2.path + " \xB7 " + g2.overall.retention.days + " days used in 28",
      "  Installs  " + display2(g2.installs.adds) + " adds, " + display2(g2.installs.removes) + " removals (" + g2.installs.records + " records)"
    );
    const groups2 = Object.entries(g2.agents);
    if (groups2.length > 1) groups2.unshift(["All harnesses", g2.overall]);
    for (const [agent, m2] of groups2)
      lines.push(
        "  " + agent + " \xB7 " + m2.usage.invocations + " invocations, " + display2(m2.usage.sessions) + " sessions",
        "    Retention  " + m2.retention.days + "/28 days (" + m2.retention.loadRecords + " loads)",
        "    Co-use     " + list(m2.coUse.sessions) + " [" + m2.coUse.sessionCount + " sessions]",
        "    Cost       " + display2(m2.cost.mean, 6) + " USD/load (" + m2.cost.samples + " pairs, " + m2.cost.readingRecords + " readings)",
        "    Context    " + display2(m2.context.mean) + " input tokens/load (" + m2.context.samples + " pairs, " + m2.context.readingRecords + " readings)",
        "    Latency    median " + display2(m2.latency.medianMs) + " ms, p90 " + display2(m2.latency.p90Ms) + " ms (" + m2.latency.completedLoads + " completed loads)",
        "    Errors     " + display2(m2.errors.failures) + " failures (" + m2.errors.knownOutcomes + " known outcomes, " + m2.errors.unknownOutcomes + " unknown)",
        "    Tools      " + list(m2.tools.counts) + " [" + m2.tools.records + " calls]",
        "    Models     " + list(m2.models.counts) + " [" + m2.models.loadRecords + " loads]",
        "    Versions   " + list(m2.versions.counts) + " [" + m2.versions.loadRecords + " loads]",
        ...m2.scriptVerdicts.records ? ["    Scripts    " + list(m2.scriptVerdicts.counts)] : [],
        ...Object.entries(m2.references).map(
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
    for (let i2 = 0; i2 < args2.length; i2++) {
      if (args2[i2] === "--json") json = true;
      else if (args2[i2] === "--day" && args2[i2 + 1]) day = args2[++i2];
      else if (args2[i2].startsWith("-") || skill2) throw Error("usage: sk stats [skill] [--day YYYY-MM-DD] [--json]");
      else skill2 = args2[i2];
    }
    const since = new Date((day ? Date.parse(localWindow(day)) : Date.now() - 27 * 864e5) - 2 * 864e5);
    const { rows: rows3, skipped } = await readUsage(void 0, since);
    const report2 = skillStats(rows3, { day, skill: skill2 });
    if (skipped) console.error("sk: skipped " + skipped + " unreadable telemetry records");
    console.log(json ? JSON.stringify(report2, null, 2) : formatStats(report2));
    return 0;
  } catch (error) {
    console.error("sk: " + error.message);
    return 2;
  }
}
var finite, dayOf, identity, sum, mean, display2;
var init_stats = __esm({
  "src/stats.mjs"() {
    "use strict";
    init_paths();
    init_ship();
    finite = (n3) => typeof n3 === "number" && Number.isFinite(n3) && n3 >= 0;
    dayOf = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    identity = (r2) => r2.path || r2.skill;
    sum = (values) => values.reduce((a2, b) => a2 + b, 0);
    mean = (values) => values.length ? sum(values) / values.length : null;
    display2 = (n3, places = 2) => n3 === null ? "unknown" : String(Number(n3.toFixed(places)));
  }
});

// src/find.mjs
var find_exports = {};
__export(find_exports, {
  choice: () => choice,
  jevRank: () => jevRank,
  search: () => search
});
import { existsSync as existsSync29, readFileSync as readFileSync28 } from "node:fs";
function lexical(skills2, terms) {
  return skills2.map((skill2) => {
    const [name, path, description] = [
      skill2.name,
      skill2.category,
      skill2.description
    ].map((s) => s.toLowerCase());
    const score = terms.reduce(
      (n3, t2) => n3 + (name.includes(t2) ? 3 : 0) + (path.includes(t2) ? 1 : 0) + (description.includes(t2) ? 1 : 0),
      0
    );
    return { ...skill2, score };
  }).sort(
    (a2, b) => b.score - a2.score || a2.name.localeCompare(b.name) || a2.path.localeCompare(b.path)
  );
}
function choice(answer, options2) {
  const probs = answer?.probabilities, keys = Object.keys(probs ?? {});
  if (answer?.type !== "choice" || !probability(answer.confidence) || keys.length !== options2.length || !options2.every((k) => Object.hasOwn(probs, k) && probability(probs[k])) || Math.abs(Object.values(probs).reduce((a2, b) => a2 + b, 0) - 1) > 1e-4 || !keys.includes(answer.choice) || probs[answer.choice] !== Math.max(...Object.values(probs)))
    throw Error("Jev returned an invalid choice distribution");
  return probs;
}
async function ask(state2, questions, apiKey) {
  const request2 = JSON.stringify({ model: "jev-latest", state: state2, questions });
  if (Buffer.byteLength(request2) > 96 * 1024)
    throw Error("Jev search request exceeds 96 KiB");
  const response = await fetch("https://api.typesafe.ai/v1/systemone", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15e3),
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    body: request2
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
    skills2.slice(0, MAX_CANDIDATES).map((s, i2) => ["s" + i2, s])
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
    (a2, b) => wide[b] - wide[a2] || options2[a2].path.localeCompare(options2[b].path)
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
    (a2, b) => fits[b].noul - fits[a2].noul || wide[b] - wide[a2] || options2[a2].path.localeCompare(options2[b].path)
  ).map((id2) => ({ ...options2[id2], fit: fits[id2].noul }));
}
async function search(args2) {
  const config = existsSync29(manifestPath()) ? JSON.parse(readFileSync28(manifestPath(), "utf8")).search ?? {} : {};
  const flags2 = [...args2], take2 = (flag) => {
    const i2 = flags2.indexOf(flag);
    if (i2 < 0) return false;
    flags2.splice(i2, 1);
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
        for (const g2 of stats2.skills) {
          const m2 = g2.overall;
          if (!m2.retention.loadRecords) continue;
          evidence.set(g2.path, {
            loads28d: m2.retention.loadRecords,
            days28d: m2.retention.days,
            knownToolOutcomes28d: m2.errors.knownOutcomes,
            toolFailures28d: m2.errors.failures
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
    probability = (n3) => Number.isFinite(n3) && n3 >= 0 && n3 <= 1;
  }
});

// src/task-bindings.ts
import { readFileSync as readFileSync29 } from "node:fs";
import { dirname as dirname19, resolve as resolve19 } from "node:path";
function positionalField(tool) {
  const required = tool?.inputSchema?.required ?? [];
  const names2 = required.length ? required : Object.keys(tool?.inputSchema?.properties ?? {});
  if (names2.length !== 1) return {};
  const schema4 = tool?.inputSchema?.properties?.[names2[0]];
  return {
    inputKey: names2[0],
    inputType: typeof schema4 === "object" && schema4 ? schema4.type : void 0
  };
}
async function parameters(script, file) {
  const [path, member = "default"] = script.split("#");
  const { transform } = await import("esbuild");
  const text2 = (await transform(readFileSync29(resolve19(dirname19(file), path), "utf8"), { loader: /ts$/.test(path) ? "ts" : "js" })).code;
  const id2 = member.replace(/\$/g, "\\$");
  const pattern = member === "default" ? /export default (?:async )?(?:function(?:\s+\w+)?\s*)?\(([^)]*)\)/ : new RegExp("(?:function\\s+" + id2 + "\\s*|(?:const|let)\\s+" + id2 + "\\s*=\\s*(?:async\\s*)?)\\(([^)]*)\\)");
  const args2 = pattern.exec(text2)?.[1].split(",").map((s) => s.trim()) ?? [];
  return args2.every((n3) => /^[A-Za-z_$][\w$]*$/.test(n3)) ? args2 : [];
}
async function draftBindings(steps, schemas2, file) {
  const bindings = {}, notes = [], unresolved2 = [];
  const scriptParams = /* @__PURE__ */ new Map();
  const first = steps[0];
  const input = "tool" in first ? positionalField(schemas2.get(first.tool)) : {};
  for (const [i2, s] of steps.entries()) {
    const prev = i2 ? "step" + i2 : "input";
    let route = prev, label;
    if ("tool" in s) {
      label = s.tool;
      const required = schemas2.get(s.tool)?.inputSchema?.required ?? [];
      const before = steps[i2 - 1];
      const fields = before && "tool" in before ? Object.keys(schemas2.get(before.tool)?.outputSchema?.properties ?? {}) : [];
      if (required.length && (!i2 || fields.length)) {
        const map2 = {};
        for (const arg of required) {
          const matches = fields.includes(arg) ? [arg] : fields.filter((k) => k.toLowerCase().endsWith(arg.toLowerCase()));
          if (i2 && matches.length !== 1) {
            unresolved2.push(
              `step${i2 + 1}.${arg} needs a binding; available fields: ${fields.map((k) => prev + "." + k).join(", ")}`
            );
            continue;
          }
          map2[arg] = prev + "." + (i2 ? matches[0] : arg);
        }
        if (i2) bindings[String(i2 + 1)] = map2;
        route = JSON.stringify(map2);
      }
    } else if ("script" in s) {
      label = s.script;
      const args2 = await parameters(s.script, file);
      scriptParams.set(i2, args2);
      if (i2 >= 2 && args2.length === i2) {
        const paths = args2.map((_, n3) => "step" + (n3 + 1));
        bindings[String(i2 + 1)] = paths;
        route = args2.map((n3, j2) => n3 + " \u2190 " + paths[j2]).join(", ");
      }
    } else label = s.cli.join(" ");
    notes.push(`step${i2 + 1}  ${label}  \u2190  ${route}`);
  }
  return { ...input, bindings, notes, unresolved: unresolved2, scriptParams };
}
function missingBindings(steps, schemas2, bindings, unresolved2) {
  const missing = new Set(
    unresolved2.filter((note2) => {
      const index2 = /^step(\d+)\./.exec(note2)?.[1];
      return !index2 || !Object.hasOwn(bindings, index2);
    })
  );
  for (const [index2, binding] of Object.entries(bindings)) {
    const step2 = steps[Number(index2) - 1];
    if (typeof binding === "string" || !step2) continue;
    if (Array.isArray(binding)) {
      if ("cli" in step2 && binding.length !== 1) missing.add("step" + index2 + ": a CLI step takes one stdin value");
      if ("tool" in step2) missing.add("step" + index2 + ": an MCP tool takes named arguments");
      continue;
    }
    if (!("tool" in step2)) continue;
    for (const field4 of schemas2.get(step2.tool)?.inputSchema?.required ?? []) {
      if (!Object.hasOwn(binding, field4)) missing.add("step" + index2 + "." + field4 + " needs a binding");
    }
  }
  return [...missing];
}
var init_task_bindings = __esm({
  "src/task-bindings.ts"() {
    "use strict";
  }
});

// src/cli-discovery.ts
import { accessSync as accessSync4, constants as constants4, readdirSync as readdirSync12, statSync as statSync21 } from "node:fs";
import { delimiter as delimiter3, resolve as resolve20, sep as sep7 } from "node:path";
function executable3(file) {
  try {
    accessSync4(file, constants4.X_OK);
    return statSync21(file).isFile() && (!windows4 || /\.(exe|com)$/i.test(file));
  } catch {
    return false;
  }
}
function pathDirs(cwd) {
  const path = process.env.PATH ?? (windows4 ? "" : "/usr/bin:/bin");
  return new Set(path.split(delimiter3).map((dir) => resolve20(cwd, dir)));
}
function installedClis(cwd) {
  const names2 = /* @__PURE__ */ new Set();
  for (const dir of pathDirs(cwd)) {
    let entries;
    try {
      entries = readdirSync12(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const item of entries) {
      if (item.isDirectory() || /[\x00-\x1f\x7f]/.test(item.name)) continue;
      const name = windows4 ? item.name.replace(/\.(exe|com)$/i, "") : item.name;
      if (!names2.has(name) && executable3(resolve20(dir, item.name))) names2.add(name);
    }
  }
  return [...names2].sort((a2, b) => a2.localeCompare(b));
}
function cliPath2(name, cwd) {
  if (!name || name.includes("\0")) return;
  const dirs = name.includes("/") || name.includes(sep7) ? [cwd] : pathDirs(cwd);
  const names2 = windows4 && !/\.(exe|com)$/i.test(name) ? [name + ".exe", name + ".com"] : [name];
  for (const dir of dirs) {
    for (const entry4 of names2) {
      const file = resolve20(dir, entry4);
      if (executable3(file)) return file;
    }
  }
}
var windows4;
var init_cli_discovery = __esm({
  "src/cli-discovery.ts"() {
    "use strict";
    windows4 = process.platform === "win32";
  }
});

// src/cli-picker.ts
import { basename as basename14 } from "node:path";
function describeSource(source) {
  if ("literal" in source) return JSON.stringify(source.literal);
  if (source.firstLabel) return 'first "' + source.firstLabel + '" in ' + source.from;
  if (source.afterWord) return 'text after "' + source.afterWord + '"';
  return source.from === "input" ? "command text" : source.from;
}
function showArg(arg) {
  if (typeof arg === "string") return shellArg(arg);
  if ("prefix" in arg) return arg.prefix + showArg(arg.value);
  if ("param" in arg) return "<" + arg.param + ">";
  if ("rest" in arg) return "<args...>";
  if ("from" in arg && arg.from === "input" && !arg.afterWord && !arg.firstLabel) return "<text>";
  return "<" + describeSource(arg) + ">";
}
function showCli(call) {
  return [...call.cli.map(shellArg), ...(call.args ?? []).map(showArg)].join(" ") + (call.stdin ? "  \u2190 stdin: " + describeSource(call.stdin) : "");
}
async function fixedArguments(ui, message, initial = []) {
  const line = await ui.ask(
    message,
    initial.map(shellArg).join(" ") || void 0,
    "For example, -w for wc. Press Enter to skip.",
    {
      trim: false,
      validate(value) {
        try {
          splitArguments(value);
        } catch (error) {
          return error.message;
        }
      }
    }
  );
  return splitArguments(line);
}
async function pickCli(name, bin, ui, before, bind, edit3) {
  const args2 = [...edit3?.args ?? []];
  const leading = edit3?.cli.slice(1) ?? [];
  while (typeof args2[0] === "string") leading.push(args2.shift());
  const fixed = await fixedArguments(ui, "Enter arguments for " + bin + " (optional)", leading);
  const cli2 = [bin, ...fixed];
  let stdin2 = edit3?.stdin;
  const build2 = () => ({
    as: edit3?.as ?? basename14(bin),
    cli: cli2,
    ...args2.length && { args: args2 },
    ...stdin2 && { stdin: stdin2 }
  });
  for (; ; ) {
    const text2 = { value: "text", title: "Use the text after /" + name, label: "Pass it as one argument" };
    const done = { value: "done", title: args2.length || stdin2 ? "Keep these inputs" : "Skip input" };
    const choices = edit3 || args2.length || stdin2 ? [done, text2] : [text2, done];
    choices.push(
      { value: "stdin", title: "Connect standard input\u2026", label: stdin2 ? describeSource(stdin2) : "Send text or a result to stdin" },
      { value: "rest", title: "Pass remaining arguments separately", label: "Keep each flag and quoted path" },
      { value: "param", title: "Insert one named value\u2026", label: "For example, a file" },
      { value: "fixed", title: "Add more fixed arguments\u2026" },
      { value: "prefix", title: "Attach a value to a prefix\u2026", label: "For example, --filter=<text>" }
    );
    if (before.length) choices.push({ value: "bind", title: "Insert a value from another step\u2026" });
    if (args2.length) choices.push({ value: "undo", title: "Remove the last argument" });
    if (stdin2) choices.push({ value: "disconnect", title: "Disconnect standard input" });
    const selected2 = await ui.choose("Choose input for " + showCli(build2()), choices, "", 12, true);
    if (selected2 === "done") return build2();
    if (selected2 === "text") {
      args2.push({ from: "input" });
      return build2();
    }
    if (selected2 === "rest") {
      args2.push({ rest: true });
      return build2();
    }
    if (selected2 === "stdin") {
      stdin2 = await bind("stdin", before);
      return build2();
    }
    if (selected2 === "bind") args2.push(await bind("argument", before));
    if (selected2 === "disconnect") stdin2 = void 0;
    if (selected2 === "undo") args2.pop();
    if (selected2 === "fixed") args2.push(...await fixedArguments(ui, "Enter more fixed arguments"));
    if (selected2 === "prefix") {
      const prefix = await ui.ask("Enter the prefix", void 0, "--filter=");
      if (prefix) args2.push({ prefix, value: await bind(prefix, before) });
    }
    if (selected2 === "param") {
      const param = await ui.ask("Name this argument", void 0, "file");
      if (validMcpName(param)) args2.push({ param });
      else ui.note("Use letters, numbers, hyphens or underscores.", "Argument name");
    }
  }
}
var init_cli_picker = __esm({
  "src/cli-picker.ts"() {
    "use strict";
    init_cli_arguments();
    init_manifest_layers();
    init_task_picker();
  }
});

// src/compose-picker.ts
var compose_picker_exports = {};
__export(compose_picker_exports, {
  compose: () => compose
});
function summary2(call) {
  if ("cli" in call) return showCli(call);
  const args2 = Object.entries(call.args).map(([k, v]) => k + "=" + describeSource(v)).join(", ");
  return call.as + " = " + call.tool + "(" + args2 + ")";
}
function resultText(value, limit) {
  const text2 = typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "";
  return text2.length > limit ? text2.slice(0, limit) + "\u2026" : text2 || "(no output)";
}
async function compose(name, ui, sources2, inspect, preview, save3, existing, cwd = process.cwd()) {
  const cliChoice = (bin) => ({ value: "cli:" + bin, title: bin, label: "CLI" });
  const rows3 = installedClis(cwd).map(cliChoice);
  const preferred = rows3.find((row) => row.title === name);
  const options2 = [...preferred ? [preferred] : [], ...sources2, ...rows3.filter((row) => row !== preferred)];
  const calls = [...existing?.calls ?? []];
  const replacing = existing !== void 0 && !existing.calls;
  if (replacing) {
    ui.start();
    const current2 = existing.steps.map((step2) => "tool" in step2 ? step2.tool : "script" in step2 ? step2.script : step2.cli.map(shellArg).join(" "));
    ui.note([...current2, "", "Choose an action below. Press Esc to keep the current command."].join("\n"), "Current /" + name);
  }
  const pick = (first) => ui.suggest(
    "Choose a CLI or MCP tool for /" + name,
    first ? [
      ...options2,
      { value: "collection", title: "Add an MCP tool collection\u2026" },
      { value: "script", title: "Script function\u2026" },
      ...replacing && existing.mode !== "tools" ? [{ value: "edit-bindings", title: "Edit existing step bindings\u2026" }] : []
    ] : options2,
    "Type a name, for example wc",
    cliChoice,
    (value) => {
      if (value.startsWith("cli:") && !cliPath2(value.slice(4), cwd)) return "Command not found: " + value.slice(4);
    }
  );
  const initial = calls.length ? void 0 : await pick(true);
  if (initial === "collection") return false;
  if (initial === "edit-bindings" || initial === "script") return initial;
  const tools = /* @__PURE__ */ new Map();
  let sampleText = "";
  async function sample(prefix, trace) {
    const needsText = prefix.flatMap(callInputs).some((b) => typeof b === "object" && ("param" in b || "rest" in b || "from" in b && b.from === "input"));
    if (needsText) sampleText = await ui.ask("Type an example after /" + name, sampleText || void 0);
    const approved = /* @__PURE__ */ new Set();
    for (; ; ) {
      try {
        return await preview(prefix, sampleText, approved, trace);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const token = /then pass --confirm (\S+)$/.exec(message)?.[1];
        if (error instanceof StepError || !token || approved.has(token)) throw error;
        const host = /^confirm host command (\[.*\]) in \S+, then pass/.exec(message);
        const prompt = host ? "Run " + JSON.parse(host[1]).map(shellArg).join(" ") + "?" : "Run this example? " + message.split(", then pass")[0];
        if (!await ui.consent(prompt)) throw new TrialDeclined("Example skipped");
        approved.add(token);
      }
    }
  }
  async function bind(field4, before, schema4) {
    const choices = [{ value: "text", title: "Command text" }, { value: "after", title: "Command text after a word\u2026" }];
    before.forEach((call, index2) => {
      choices.push({ value: "first:" + index2, title: "First labeled value in " + call.as + "\u2026" });
      choices.push({ value: "result:" + index2, title: "Whole result of " + call.as });
    });
    choices.push({ value: "fixed", title: "Fixed value\u2026" });
    for (; ; ) {
      const choice2 = await ui.choose("Value for " + field4, choices);
      if (choice2 === "text") return { from: "input" };
      if (choice2 === "after") {
        const word2 = await ui.ask("Leading command word");
        if (/^\S+$/.test(word2)) return { from: "input", afterWord: word2 };
        ui.note("Enter one word.", field4);
        continue;
      }
      if (choice2 === "fixed") {
        const value = await ui.ask("Fixed value for " + field4);
        if (!isObject(schema4) || !schema4.type || schema4.type === "string") return { literal: value };
        try {
          return { literal: JSON.parse(value) };
        } catch {
          ui.note("Enter a JSON value for this argument.", field4);
          continue;
        }
      }
      const index2 = Number(choice2.split(":")[1]);
      const from = before[index2].as;
      if (choice2.startsWith("result:")) return { from };
      try {
        const result2 = await sample(before.slice(0, index2 + 1));
        const fields = [...labeledValues(result2)].map(([value, label]) => ({ value, label }));
        if (fields.length) return { from, firstLabel: await ui.choose("Take the first value labeled", fields, "", 10, true) };
        ui.note("This sample contains no labeled values. Try different command text or choose another source.", from);
      } catch (error) {
        if (error instanceof PickerCancelled) throw error;
        ui.note(String(error), "Sample failed");
      }
    }
  }
  async function makeStep(source, index2) {
    const before = calls.slice(0, index2);
    let call;
    if (source.startsWith("cli:")) {
      call = await pickCli(name, source.slice(4), ui, before, bind);
    } else {
      if (!tools.has(source)) tools.set(source, await ui.lookup("Reading " + source, () => inspect(source), (rows4) => rows4.length + " tools"));
      const catalog2 = tools.get(source);
      const method = await ui.choose("Tool from " + source, catalog2.map((t2) => ({ value: t2.name, label: t2.description?.split("\n")[0] })), "", 12, true);
      const schema4 = catalog2.find((t2) => t2.name === method).inputSchema;
      const fields = [...schema4.required ?? []];
      const optional = Object.keys(schema4.properties ?? {}).filter((k) => !fields.includes(k));
      if (optional.length) {
        const include = await ui.choose("Optional arguments for " + method, [{ value: "skip", title: "Use tool defaults" }, { value: "select", title: "Choose arguments\u2026" }]);
        if (include === "select") fields.push(...await ui.many("Include arguments", optional.map((value) => ({ value })), [], ""));
      }
      const args2 = /* @__PURE__ */ Object.create(null);
      for (const field4 of fields) args2[field4] = await bind(field4, before, schema4.properties?.[field4]);
      call = { as: method, tool: source + "." + method, args: args2 };
    }
    if (calls[index2]) return { ...call, as: calls[index2].as };
    const base2 = call.as.replace(/[^a-z0-9_-]/gi, "-").replace(/^[^a-z0-9]+/i, "").slice(0, 120) || "result";
    call.as = base2;
    for (let n3 = 2; call.as === "input" || calls.some((c3) => c3.as === call.as); n3++) call.as = base2 + "-" + n3;
    return call;
  }
  const { default: nodePlop } = await import("node-plop");
  const plop = await nodePlop();
  const generator = plop.setGenerator("compose", {
    prompts: async () => {
      if (initial) calls.push(await makeStep(initial, calls.length));
      let tried = false, failed;
      for (; ; ) {
        ui.note(calls.map(summary2).join("\n"), "/" + name);
        const save4 = { value: "save", title: (replacing ? "Replace /" : "Save /") + name };
        const trial = { value: "try", title: "Try /" + name, label: "Run an example now" };
        const edit3 = { value: "edit", title: failed !== void 0 ? "Edit the failed step" : "Edit a step" };
        const action = await ui.choose("Choose what to do", [
          ...failed !== void 0 ? [edit3, trial, save4] : tried ? [save4, trial, edit3] : [trial, save4, edit3],
          { value: "add", title: "Add another step" }
        ]);
        if (action === "save") return { calls };
        if (action === "try") {
          try {
            const result2 = await sample(calls, (i2, ref, args2, value) => {
              if (calls.length > 1) ui.note(resultText(args2, 350) + "\n\u2192 " + resultText(value, 350), "Step " + (i2 + 1) + " \xB7 " + ref);
            });
            ui.note(resultText(result2, 1500), "Result from /" + name);
            tried = true;
            failed = void 0;
          } catch (error) {
            if (error instanceof PickerCancelled) throw error;
            if (error instanceof TrialDeclined) continue;
            failed = error instanceof StepError ? error.index : calls.length - 1;
            tried = false;
            ui.note(error instanceof Error ? error.message : String(error), "Example failed");
          }
          continue;
        }
        if (action === "add") calls.push(await makeStep(await pick(false), calls.length));
        else {
          const index2 = failed ?? (calls.length === 1 ? 0 : Number(await ui.choose(
            "Choose a step to edit",
            calls.map((step2, i2) => ({ value: String(i2), title: summary2(step2) }))
          )));
          const current2 = calls[index2];
          if ("cli" in current2 && cliPath2(current2.cli[0], cwd)) {
            const bin = current2.cli[0];
            const mode = await ui.choose("Edit " + current2.as, [
              { value: "args", title: "Edit arguments" },
              { value: "replace", title: "Set up this step again", label: "Choose the CLI or MCP tool and its inputs" }
            ]);
            if (mode === "replace") calls[index2] = await makeStep(await pick(false), index2);
            else calls[index2] = await pickCli(name, bin, ui, calls.slice(0, index2), bind, current2);
          } else calls[index2] = await makeStep(await pick(false), index2);
        }
        tried = false;
        failed = void 0;
      }
    },
    actions: [(answers) => {
      save3(readCalls(answers.calls));
      return "Saved " + name;
    }]
  });
  const result = await generator.runActions(await generator.runPrompts());
  if (result.failures.length) throw Error(result.failures.map((f) => f.error ?? f.message).join("\n"));
  return true;
}
var TrialDeclined;
var init_compose_picker = __esm({
  "src/compose-picker.ts"() {
    "use strict";
    init_manifest_data();
    init_composed_calls();
    init_cli_discovery();
    init_cli_picker();
    init_task_picker();
    TrialDeclined = class extends Error {
    };
  }
});

// src/task-editor.ts
var task_editor_exports = {};
__export(task_editor_exports, {
  reviewBindings: () => reviewBindings
});
import { basename as basename15, extname } from "node:path";
function fieldType(tool, key2) {
  const property = tool?.inputSchema?.properties?.[key2];
  return isObject(property) && typeof property.type === "string" ? property.type : void 0;
}
function defaultName(step2) {
  if ("tool" in step2) return toolReference(step2.tool).server;
  if ("cli" in step2) return basename15(step2.cli[0]);
  const path = step2.script.split("#")[0];
  return basename15(path, extname(path));
}
function resultNames(flow, scriptParams, taken) {
  const proposals = flow.steps.map(defaultName);
  for (const [i2, params] of scriptParams) {
    const args2 = flow.bindings?.[i2 + 1];
    if (!Array.isArray(args2)) continue;
    args2.forEach((arg, j2) => {
      const match = typeof arg === "string" && /^step(\d+)$/.exec(arg);
      if (match && params[j2]) proposals[Number(match[1]) - 1] = params[j2];
    });
  }
  return proposals.map((proposal) => {
    const base2 = ident(proposal);
    let name = base2;
    for (let n3 = 2; taken.has(name); n3++) name = base2 + n3;
    taken.add(name);
    return name;
  });
}
function sourceLabel(source, names2, flow) {
  if (source === void 0) return "\u2039choose value\u203A";
  if (typeof source !== "string") return JSON.stringify(source.literal);
  const [root, ...fields] = source.split(".");
  if (root === "input") {
    if (fields.length === 1 && Object.hasOwn(flow.defaults ?? {}, fields[0])) return JSON.stringify(flow.defaults[fields[0]]);
    return fields.join(".") || "input";
  }
  return [names2[Number(root.slice(4)) - 1], ...fields].join(".");
}
function objectSlots(binding, tool) {
  const required = tool?.inputSchema?.required ?? [];
  return [.../* @__PURE__ */ new Set([...required, ...Object.keys(binding), ...Object.keys(tool?.inputSchema?.properties ?? {})])].map((name) => ({
    name,
    source: Object.hasOwn(binding, name) ? binding[name] : void 0,
    type: fieldType(tool, name),
    optional: !required.includes(name)
  }));
}
function taskView(name, flow, schemas2, scriptParams) {
  const inputs2 = /* @__PURE__ */ new Map();
  let wholeInput = false;
  function noteInput(arg, type) {
    if (typeof arg !== "string") return;
    if (arg === "input") wholeInput = true;
    if (!arg.startsWith("input.")) return;
    const [, field4, next] = arg.split(".");
    if (!Object.hasOwn(flow.defaults ?? {}, field4)) inputs2.set(field4, next ? "object" : type ?? inputs2.get(field4));
  }
  const methods = flow.steps.map((step2) => {
    if ("tool" in step2) {
      const { server, tool } = toolReference(step2.tool);
      return server + "." + tool;
    }
    if ("cli" in step2) return "cli";
    return step2.script.split("#")[1] ?? ident(defaultName(step2));
  });
  const rows3 = flow.steps.map((step2, i2) => {
    const prev = i2 ? "step" + i2 : "input";
    const binding = flow.bindings?.[i2 + 1];
    const tool = "tool" in step2 ? schemas2.get(step2.tool) : void 0;
    let method = methods[i2];
    if ("tool" in step2 && flow.steps.some((other, j2) => "tool" in other && other.tool !== step2.tool && methods[j2] === method))
      method = step2.tool;
    let style, slots;
    if ("tool" in step2 && binding === void 0 && i2 === 0 && Object.keys(tool?.inputSchema?.properties ?? {}).length) {
      const fields = [.../* @__PURE__ */ new Set([...tool?.inputSchema?.required ?? [], ...Object.keys(flow.defaults ?? {})])];
      if (!fields.length && flow.inputKey) fields.push(flow.inputKey);
      slots = objectSlots(Object.fromEntries(fields.map((key2) => [key2, "input." + key2])), tool);
      style = "named";
    } else if (isObject(binding)) {
      slots = objectSlots(binding, tool);
      style = "named";
    } else if ("script" in step2) {
      const params = scriptParams.get(i2) ?? [];
      const args2 = Array.isArray(binding) ? binding : [binding ?? prev, ...["input", "results"].slice(0, Math.max(0, params.length - 1))];
      slots = args2.map((source, j2) => ({ name: params[j2] ?? "arg" + (j2 + 1), source }));
      style = "positional";
    } else {
      style = "cli" in step2 ? "stdin" : "whole";
      slots = [{
        name: style === "stdin" ? "stdin" : "arguments",
        type: style === "whole" ? "object" : void 0,
        source: Array.isArray(binding) ? binding[0] : binding ?? prev
      }];
    }
    for (const slot of slots) noteInput(slot.source, slot.type);
    return { method, result: "", slots, style, line: "" };
  });
  const names2 = resultNames(flow, scriptParams, /* @__PURE__ */ new Set(["input", "results", ...inputs2.keys()]));
  for (const [i2, row] of rows3.entries()) {
    row.result = names2[i2];
    const step2 = flow.steps[i2];
    const args2 = row.slots.filter((s) => s.source !== void 0 || !s.optional).map((slot) => {
      const value = slot.source === "results" ? "[" + names2.slice(0, i2).join(", ") + "]" : sourceLabel(slot.source, names2, flow);
      return row.style === "named" || row.style === "stdin" ? slot.name + "=" + value : value;
    });
    if ("cli" in step2) {
      if (row.style === "named") args2.splice(0, args2.length, "stdin={" + args2.join(", ") + "}");
      args2.unshift(...step2.cli.map((s) => JSON.stringify(s)));
    } else if ("script" in step2 && row.style === "named") {
      args2.splice(0, args2.length, "{" + args2.join(", ") + "}");
    }
    row.line = row.result + " = " + row.method + "(" + args2.join(", ") + ")";
  }
  const signature = [...inputs2.keys()];
  if (!signature.length && wholeInput) signature.push("input");
  const lines = [name + "(" + signature.join(", ") + ")", ...rows3.map((r2) => "  " + r2.line)];
  if (rows3.length) lines.push("  return " + rows3.at(-1).result);
  return { rows: rows3, inputs: inputs2, wholeInput, text: lines.join("\n") };
}
function updatePositionalInput(flow, view) {
  delete flow.inputKey;
  delete flow.inputType;
  if (view.inputs.size === 1) {
    const [key2, type] = [...view.inputs][0];
    flow.inputKey = key2;
    if (type) flow.inputType = type;
  }
}
function fixedValue(text2, type) {
  if (!type || type === "string") return text2;
  const value = JSON.parse(text2);
  if (type === "integer" ? !Number.isInteger(value) : type === "array" ? !Array.isArray(value) : type === "object" ? !isObject(value) : type === "null" ? value !== null : typeof value !== type)
    throw Error("Expected a value of type " + type + ".");
  return value;
}
async function trialInput(ui, view) {
  if (!view.inputs.size) {
    if (!view.wholeInput) return {};
    const raw = await ui.ask("Input to try");
    return raw.startsWith("{") || raw.startsWith("[") ? JSON.parse(raw) : raw;
  }
  const input = /* @__PURE__ */ Object.create(null);
  for (const [key2, type] of view.inputs) input[key2] = fixedValue(await ui.ask(key2), type);
  return input;
}
async function editArgument(ui, flow, schemas2, view, index2, field4) {
  const row = view.rows[index2];
  const slot = row.slots[field4];
  const choices = [
    { value: "argument", title: "Command argument" },
    { value: "literal", title: "Fixed value" }
  ];
  for (let i2 = 0; i2 < index2; i2++) {
    const root = "step" + (i2 + 1), label = view.rows[i2].result;
    choices.push({ value: root, title: label });
    const step2 = flow.steps[i2];
    if ("tool" in step2) for (const key2 of Object.keys(schemas2.get(step2.tool)?.outputSchema?.properties ?? {})) {
      if (/^[\w-]+$/.test(key2)) choices.push({ value: root + "." + key2, title: label + "." + key2 });
    }
    choices.push({ value: "field:" + root, title: "Another field of " + label + "\u2026" });
  }
  if (slot.optional && row.style === "named") choices.push({ value: "omit", title: "Omit this argument" });
  const picked2 = await ui.choose(row.method + " \xB7 " + slot.name, choices);
  let source = picked2;
  if (picked2 === "argument") {
    const key2 = await ui.ask("Command argument name", slot.name);
    if (!/^[A-Za-z_][\w-]*$/.test(key2)) throw Error("Use a name such as id or question.");
    source = "input." + key2;
  } else if (picked2 === "literal") {
    source = { literal: fixedValue(await ui.ask("Value for " + slot.name), slot.type) };
  } else if (picked2.startsWith("field:")) {
    const path = await ui.ask("Field path");
    if (!/^[\w-]+(?:\.[\w-]+)*$/.test(path)) throw Error("Enter a field such as owner.id.");
    source = picked2.slice(6) + "." + path;
  } else if (picked2 === "omit") source = void 0;
  let binding;
  if (row.style === "named") {
    const entries = row.slots.map((s, j2) => [s.name, j2 === field4 ? source : s.source]);
    binding = Object.fromEntries(entries.filter((e) => e[1] !== void 0));
  } else if (row.style === "positional") {
    const args2 = row.slots.map((s, j2) => j2 === field4 ? source : s.source);
    if (args2.includes("results")) {
      if (field4 === 0 && typeof source === "string" && args2[1] === "input") binding = source;
      else throw Error("This script uses the runner's implicit results argument. Bind it to a specific result first.");
    } else binding = args2;
  } else if (typeof source === "string") binding = source;
  else if (row.style === "stdin") binding = [source];
  else {
    if (!isObject(source?.literal)) throw Error("A tool takes an object. Supply its named arguments.");
    binding = Object.fromEntries(Object.entries(source.literal).map(([k, v]) => [k, { literal: v }]));
  }
  (flow.bindings ??= {})[index2 + 1] = binding;
  if (picked2 === "argument" && typeof source === "string" && flow.defaults) {
    delete flow.defaults[source.slice("input.".length)];
    if (!Object.keys(flow.defaults).length) delete flow.defaults;
  }
}
async function reviewBindings(name, ui, flow, schemas2, scriptParams, problems, trial) {
  for (; ; ) {
    const view = taskView(name, flow, schemas2, scriptParams);
    ui.note(view.text, "Current /" + name);
    const missing = problems();
    if (missing.length) ui.note(missing.join("\n"), "Missing arguments");
    const action = await ui.choose("Review task bindings", [
      { value: "save", title: "Save" },
      { value: "edit", title: "Edit an argument" },
      { value: "try", title: "Try the task" }
    ]);
    if (action === "save") {
      if (!missing.length) return;
      continue;
    }
    try {
      if (action === "try") {
        const input = await trialInput(ui, view);
        const approved = /* @__PURE__ */ new Set();
        for (; ; ) {
          try {
            await trial(input, approved);
            break;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const token = /then pass --confirm (\S+)$/.exec(message)?.[1];
            if (!token || approved.has(token)) throw error;
            ui.note(message, "Trial");
            if (!await ui.consent("Run this trial call?")) break;
            approved.add(token);
          }
        }
        continue;
      }
      const index2 = Number(await ui.choose("Choose a step to edit", view.rows.map((row, i2) => ({
        value: String(i2),
        title: row.line
      }))));
      const fields = view.rows[index2].slots.map((slot, i2) => ({ value: String(i2), title: slot.name }));
      const field4 = await ui.choose("Choose an argument", [...fields, { value: "raw", title: "Enter a binding as JSON or a path" }]);
      if (field4 === "raw") {
        const fallback = index2 === 0 ? "input" : "step" + index2;
        const text2 = await ui.ask("Input path, JSON field map, or JSON argument list", JSON.stringify(flow.bindings?.[index2 + 1] ?? fallback));
        let value;
        try {
          value = JSON.parse(text2);
        } catch {
          value = text2;
        }
        flow.bindings = validateBindings({ ...flow.bindings, [index2 + 1]: value }, flow.steps.length);
      } else {
        await editArgument(ui, flow, schemas2, view, index2, Number(field4));
      }
      updatePositionalInput(flow, taskView(name, flow, schemas2, scriptParams));
    } catch (error) {
      if (error instanceof PickerCancelled) throw error;
      ui.note(error instanceof Error ? error.message : String(error), name);
    }
  }
}
var ident;
var init_task_editor = __esm({
  "src/task-editor.ts"() {
    "use strict";
    init_manifest_data();
    init_composition();
    init_task_picker();
    ident = (s) => s.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1") || "result";
  }
});

// src/codemode-author.ts
var codemode_author_exports = {};
__export(codemode_author_exports, {
  author: () => author
});
import { spawnSync as spawnSync14 } from "node:child_process";
import { existsSync as existsSync30, lstatSync as lstatSync8, readFileSync as readFileSync30, rmSync as rmSync16 } from "node:fs";
import { basename as basename16, dirname as dirname20, relative as relative11, resolve as resolve21 } from "node:path";
import { isDeepStrictEqual as isDeepStrictEqual4 } from "node:util";
function releases(pkg) {
  if (!validPackage(pkg)) throw Error("expected an npm package name such as chrome-devtools-mcp");
  const r2 = spawnSync14("npm", ["view", pkg, "dist-tags", "versions", "--json"], {
    encoding: "utf8",
    timeout: 3e4,
    maxBuffer: 8 * 1024 * 1024
  });
  if (r2.error || r2.status !== 0)
    throw Error(
      `could not read npm versions for ${pkg}: ${r2.error?.message ?? "check the package name and npm registry"}`
    );
  const metadata = JSON.parse(r2.stdout);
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
function destination2() {
  const files4 = layerFiles();
  return files4.find(([scope, path]) => scope === "directory" && existsSync30(path))?.[1] ?? files4.find(([scope]) => scope === "repository")?.[1] ?? resolve21(".sk.json");
}
function commitManifest(file, previous, value, cleanup) {
  return withManifestLock(file, (target2) => {
    if (read7(file) !== previous) throw Error(`manifest changed during the picker, retry: ${file}`);
    const layers2 = layerFiles().filter(([, path]) => path === file && value !== void 0 || existsSync30(path)).map(([name, path]) => ({
      name,
      file: path,
      value: path === file && value !== void 0 ? value : JSON.parse(readFileSync30(path, "utf8"))
    }));
    codePolicies(layers2);
    const agents2 = layers2.find((l) => l.name === "user")?.value.agents;
    const plans = planWorkflowMenus(manifestPath(), agents2, false, layers2, cleanup);
    const dropEmpty = cleanup && value && !Object.keys(value).length && !lstatSync8(file).isSymbolicLink();
    const prune2 = cleanup ? () => applyWorkflowMenus(plans, false) : void 0;
    if (value && !dropEmpty) writeManifest(target2, value, { beforeRename: prune2 });
    else {
      prune2?.();
      if (dropEmpty) rmSync16(target2);
    }
    if (!cleanup) {
      try {
        applyWorkflowMenus(plans, false);
      } catch (error) {
        throw Error(`saved ${file}; run sk sync to finish updating pickers: ${error}`);
      }
    }
    return plans.reduce((total, plan2) => total + plan2.actions.length, 0);
  });
}
function removeTask(id2) {
  const parts = id2.split(".");
  if (parts.length > 2 || !parts.every(validMcpName)) throw Error("usage: sk codemode remove <task>");
  const name = parts.at(-1);
  const matches = layerFiles().filter(([scope]) => scope !== "user").flatMap(([, file2]) => {
    const previous2 = read7(file2);
    if (previous2 === void 0) return [];
    const manifest2 = JSON.parse(previous2);
    const owner3 = parts.length === 2 ? manifest2.codeMode?.[parts[0]] : manifest2;
    if (!isObject(owner3?.workflows) || !Object.hasOwn(owner3.workflows, name)) return [];
    return [{ file: file2, previous: previous2, manifest: manifest2, owner: owner3 }];
  });
  if (!matches.length) throw Error(`no saved task ${id2} in this project`);
  if (matches.length > 1) throw Error(`task ${id2} is declared in multiple manifests: ${matches.map((m2) => m2.file).join(", ")}`);
  const { file, previous, manifest, owner: owner2 } = matches[0];
  const alias2 = owner2.workflows[name]?.picker ?? name;
  if (alias2 !== false && !validMcpName(alias2)) throw Error(`invalid picker name for ${id2}`);
  delete owner2.workflows[name];
  if (!Object.keys(owner2.workflows).length) delete owner2.workflows;
  commitManifest(file, previous, manifest, { root: dirname20(file), names: alias2 === false ? [] : [alias2.toLowerCase()] });
  console.log(`Removed ${id2} from ${file}`);
}
function cleanTasks() {
  let removed = 0;
  for (const [scope, file] of layerFiles()) {
    if (scope === "directory" || scope === "repository")
      removed += commitManifest(file, read7(file), void 0, { root: dirname20(file) });
  }
  console.log(removed ? `Cleaned ${removed} stale workflow picker file(s).` : "No stale workflow picker files.");
}
function pinnedLayers() {
  return manifestLayers().flatMap(
    (layer) => [...codePolicies([layer])].flatMap(([name, p]) => p.npm ? [{ file: layer.file, name, pin: p.npm }] : [])
  );
}
async function update(args2, ui, inspect, policies) {
  const check2 = args2.includes("--check"), names2 = args2.filter((arg) => arg !== "--check");
  if (names2.length > 1 || names2[0]?.startsWith("-")) throw Error(usage3);
  const recipes = compositions();
  const inRecipe = (id2, server) => referencedTools(recipes.get(id2) ?? { file: "", steps: [] }).some((ref) => {
    const t2 = toolReference(ref);
    return t2.source === "all" && t2.server === server;
  });
  const pins = pinnedLayers().filter(
    (p) => !names2.length || [p.name, p.pin.package].includes(names2[0]) || policies.get(p.name)?.workflows?.has(names2[0]) || inRecipe(names2[0], p.name)
  );
  if (!pins.length) {
    if (names2.length) throw Error(`no saved npm package named ${names2[0]}`);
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
  const selected2 = pins.length === 1 ? pins[0] : pins[Number(
    await ui.choose(
      "Update a package",
      pins.map((p, i2) => ({ value: String(i2 + 1), label: `${p.pin.package}@${p.pin.version}  ${p.file}` }))
    )
  ) - 1];
  const { file, name, pin } = selected2;
  const previous = read7(file), manifest = JSON.parse(previous);
  if (!isDeepStrictEqual4(manifest.codeMode?.[name]?.npm, pin))
    throw Error("npm pin changed during selection; retry the update");
  const { latest, choices } = releases(pin.package);
  if (latest === pin.version) {
    console.log(`${pin.package}@${latest} is up to date.`);
    return;
  }
  const version3 = await ui.choose(`${pin.package} (installed ${pin.version})`, choices);
  if (version3 === pin.version) {
    console.log(`Keeping ${pin.package}@${version3}.`);
    return;
  }
  const next = { ...pin, version: version3 };
  const to = await inspect(name, npmEntry(next), true);
  const policy = policies.get(name);
  const expected = /* @__PURE__ */ new Set([
    ...policy.allow ?? [],
    ...[...policy.workflows?.values() ?? []].flatMap((w) => w.tool ? [w.tool] : [])
  ]);
  for (const flow of recipes.values())
    for (const ref of referencedTools(flow)) {
      const t2 = toolReference(ref);
      if (t2.source === "all" && t2.server === name) expected.add(t2.tool);
    }
  const available = new Set(to.map((t2) => t2.name));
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
      const t2 = toolReference(ref);
      if (t2.source === "all" && t2.server === name) fixed.add(t2.tool);
    }
  }
  if (missing.length && (!ui.tty || missing.some((t2) => fixed.has(t2) || !selectable.has(t2)))) {
    throw Error(`${pin.package}@${version3} is missing ${missing.join(", ")}; kept ${pin.version}`);
  }
  const old = await inspect(name, npmEntry(pin), true);
  const changed = to.filter(
    (t2) => expected.has(t2.name) && !isDeepStrictEqual4(old.find((o) => o.name === t2.name)?.inputSchema, t2.inputSchema)
  );
  const added = to.filter((t2) => !old.some((o) => o.name === t2.name)).map((t2) => t2.name);
  const removed = old.filter((t2) => !available.has(t2.name)).map((t2) => t2.name);
  console.log(`Tools in ${version3}: ${to.map((t2) => t2.name).join(", ")}`);
  if (added.length) console.log("New: " + added.join(", "));
  if (removed.length) console.log("Removed: " + removed.join(", "));
  if (changed.length) {
    console.error("Changed input schemas: " + changed.map((t2) => t2.name).join(", "));
    if (await ui.choose("Apply this update?", [{ value: "keep" }, { value: "update" }]) === "keep") return;
  }
  if (ui.tty && (added.length || removed.length || changed.length)) {
    const allowed2 = new Set(
      (manifest.codeMode[name].allow ?? []).filter((t2) => available.has(t2) && !selectable.has(t2))
    );
    for (const tool of fixed) allowed2.add(tool);
    for (const [id2, flow] of reviewable) {
      const initial = referencedTools(flow).map((ref) => toolReference(ref).tool).filter((t2) => available.has(t2));
      const eligible = to.filter((t2) => !policy.deny.includes(t2.name));
      const names3 = await ui.many(
        "Review tools for " + id2,
        eligible.map((t2) => ({ value: t2.name })),
        initial
      );
      for (const tool of names3) allowed2.add(tool);
      const spec = manifest.workflows[id2];
      spec.steps = names3.map((tool) => ({ tool: name + "." + tool }));
      if (!names3.includes("resolve-library-id") || !names3.includes("query-docs")) {
        delete spec.route;
        delete spec.libraries;
      }
      for (const field4 of Object.keys(spec.defaults ?? {})) {
        if (!names3.every((n3) => Object.hasOwn(to.find((t2) => t2.name === n3)?.inputSchema?.properties ?? {}, field4)))
          throw Error("saved input " + field4 + " is unavailable in the chosen tools for " + id2);
      }
      delete spec.inputKey;
      delete spec.inputType;
      if (names3.length === 1) {
        const tool = to.find((t2) => t2.name === names3[0]);
        const free = tool?.inputSchema?.required?.filter((k) => !Object.hasOwn(spec.defaults ?? {}, k)) ?? [];
        if (free.length === 1) spec.inputKey = free[0];
      }
    }
    if (reviewable.length) manifest.codeMode[name].allow = [...allowed2];
  }
  manifest.codeMode[name].npm = next;
  commitManifest(file, previous, manifest);
  console.log(`Updated ${pin.package} from ${pin.version} to ${version3}.`);
}
function sourceChoices(scope) {
  const rows3 = (scope ? [scope] : taskSources({ aliases: false })).flatMap(
    (kind) => [...taskServers(kind)].filter(([name]) => validMcpName(name)).map(([name, entry4]) => ({ kind, name, entry: entry4 }))
  );
  return rows3.map(({ kind, name, entry: entry4 }) => ({
    value: kind + ":" + name,
    label: rows3.some((row) => row.name === name && !isDeepStrictEqual4(row.entry, entry4)) ? "another " + name + " registration differs" : void 0
  }));
}
async function findTool(query, ui, inspect, policies, exact) {
  if (!query.trim()) throw Error("enter a tool name to search for");
  const matches = [];
  const unavailable = [];
  const native2 = !hasPorter();
  for (const source of taskSources({ aliases: false })) {
    for (const [server, row] of taskRegistrations(source)) {
      if (!validMcpName(server)) continue;
      const policy = registrationPolicy(policies, row);
      try {
        const tools = await inspect(server, row.entry, native2);
        for (const tool of tools) {
          if (!allowed(policy, tool.name)) continue;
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
  if (exact && !ui.tty) throw Error("specify a qualified tool: " + matches.map((m2) => m2.value).join(" or "));
  return ui.choose("Choose the tool and source", matches, "Use --tool with a qualified name from this list.");
}
async function searchNpm(query, signal) {
  const url = new URL("https://registry.npmjs.org/-/v1/search");
  url.search = new URLSearchParams({ text: query, size: "20" }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15e3)]) });
  if (!response.ok) throw Error("npm search failed with HTTP " + response.status);
  const { objects } = await response.json();
  return objects.filter((row) => validPackage(row.package.name)).map((row) => ({
    name: row.package.name,
    source: row.package.version,
    installs: row.downloads?.monthly
  }));
}
async function selectSource(value, ui, task, policies, inspect, executable4) {
  let searchedTool;
  if (!value || taskSources().includes(value)) {
    ui.start();
    const scope = value;
    const choices = await ui.lookup(
      "Reading MCP servers\u2026",
      async () => sourceChoices(scope),
      (rows3) => "Found " + rows3.length + " MCP servers"
    );
    if (!value)
      choices.push(
        { value: "Search tools", label: "Find a tool across configured servers" },
        { value: "npm package\u2026", label: "Pin a package to an exact version" }
      );
    value = await ui.choose(
      value ? value + " servers" : "Where do " + task + "'s tools come from?",
      choices,
      "Supply --from <source:server> or --from <package@version>."
    );
    if (value === "npm package\u2026") {
      const selected2 = await ui.search("Search npm:", "mcp", "No packages found", searchNpm);
      if (!selected2) return ui.cancel();
      value = selected2.name;
    }
    if (value === "Search tools") {
      const ref = await findTool(await ui.ask("Tool name"), ui, inspect, policies, false);
      value = ref.slice(0, ref.lastIndexOf("."));
      searchedTool = toolReference(ref).tool;
    }
  }
  if (value.includes(":")) {
    if (executable4) throw Error("--executable requires an npm package");
    const [kind, name2, extra] = value.split(":");
    if (extra !== void 0 || !taskSources().includes(kind) || !validMcpName(name2))
      throw Error("invalid server source " + value);
    const registration = taskRegistrations(kind).get(name2);
    if (!registration) throw Error("unknown registered server " + value);
    return { name: name2, prefix: value + ".", entry: registration.entry, registration, native: !hasPorter(), searchedTool };
  }
  const at2 = value.lastIndexOf("@");
  const pkg = at2 > 0 ? value.slice(0, at2) : value;
  const exact = at2 > 0 ? value.slice(at2 + 1) : void 0;
  if (!validPackage(pkg) || exact !== void 0 && !validVersion(exact))
    throw Error("expected package or package@exact.version");
  const version3 = exact ?? await ui.choose("Version of " + pkg, releases(pkg).choices, "Supply --from " + pkg + "@<version>.");
  const pin = { package: pkg, version: version3 };
  const bins = npmExecutables(pin);
  if (!bins.length) throw Error(pkg + "@" + version3 + " does not publish a server executable");
  if (executable4 && !bins.includes(executable4))
    throw Error("unknown executable " + executable4 + "; choose from " + bins.join(", "));
  pin.executable = executable4 ?? (bins.includes(basename16(pkg)) ? basename16(pkg) : bins.length === 1 ? bins[0] : await ui.choose(
    "Server executable",
    bins.map((value2) => ({ value: value2 })),
    "Supply --executable <name>."
  ));
  pin.args = [];
  const name = "npm-" + task;
  if (!validMcpName(name) || policies.has(name) && !isDeepStrictEqual4(policies.get(name)?.npm, pin))
    throw Error("server name already in use: " + name);
  return { name, prefix: name + ".", pin, entry: npmEntry(pin), native: true };
}
function flags(args2) {
  const steps = [], defaults = /* @__PURE__ */ Object.create(null);
  let from, bindings, library2, choice2, executable4, confirm2, append2 = false, yes = false;
  for (let i2 = 0; i2 < args2.length; i2++) {
    const k = args2[i2];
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
      while (i2 + 1 < args2.length && !["--tool", "--script", "--cli", "--from", "--set", "--bindings", "--yes", "--append"].includes(args2[i2 + 1]))
        steps.push(args2[++i2]);
      continue;
    }
    if (!["--from", "--set", "--bindings", "--library", "--choice", "--executable", "--confirm"].includes(k)) {
      steps.push(k);
      continue;
    }
    const v = args2[++i2];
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
    if (k === "--executable") executable4 = v;
    if (k === "--confirm") confirm2 = v;
    if (k === "--set") {
      const at2 = v.indexOf("=");
      if (at2 <= 0 || !validMcpName(v.slice(0, at2))) throw Error("--set expects field=value");
      defaults[v.slice(0, at2)] = v.slice(at2 + 1);
    }
  }
  if (choice2 && !library2) throw Error("--choice needs --library during setup");
  if (confirm2 && !library2) throw Error("--confirm requires --library");
  if (executable4 && !from) throw Error("--executable requires --from <package@version>");
  return { steps, from, bindings, defaults, yes, append: append2, library: library2, choice: choice2, executable: executable4, confirm: confirm2 };
}
async function chooseLibrary(flow, library2, choice2, ui, openResolver, policies, confirm2) {
  const ref = referencedTools(flow).find((ref2) => ref2.endsWith(".resolve-library-id"));
  if (flow.route !== "context7-docs" || !ref)
    throw Error("--library requires a docs task with resolve-library-id and query-docs");
  if (confirm2 && confirm2 !== ref) throw Error("--confirm expects " + ref);
  const live = ui.tty && !choice2;
  let approved = confirm2 === ref;
  if (live && !approved) {
    approved = await ui.consent("Allow library lookups using " + ref + " while you type?");
    if (!approved) return;
  }
  const resolver = await ui.lookup(
    "Connecting to " + ref + "\u2026",
    () => openResolver(ref, policies),
    () => "Connected to " + ref
  );
  if (resolver.requiresConfirmation && !approved) {
    if (!ui.tty) throw Error("confirm " + ref + " with the user, then pass --confirm " + ref);
    approved = await ui.consent("Allow the library lookup using " + ref + "?");
    if (!approved) return;
  }
  const matches = async (query, signal) => libraryMatches(await resolver.lookup(query, approved, signal));
  if (live) {
    const row = await ui.search(
      "Library to remember:",
      library2 ?? "",
      "No libraries found",
      async (query, signal) => query.trim() ? (await matches(query.trim(), signal)).map((m2) => ({ name: m2.id, source: m2.title })) : []
    );
    if (!row) return;
    library2 = row.query.trim();
    choice2 = row.name;
  } else {
    if (!library2) throw Error("supply --library <name>");
    const rows3 = await matches(library2);
    if (!rows3.length) throw Error("Context7 returned no recognizable library IDs for " + library2);
    if (choice2 && !rows3.some((row) => row.id === choice2))
      throw Error("library ID is absent from this resolver result: " + choice2);
    choice2 ??= await ui.choose(
      "Save a library for " + library2,
      rows3.map((m2) => ({ value: m2.id, label: m2.title })),
      "Supply --choice <library-id> from this list."
    );
  }
  const key2 = libraryKey(flow.libraries, library2) ?? library2;
  return {
    key: key2,
    id: choice2,
    libraries: { ...flow.libraries, [key2]: choice2 },
    flags: ["--library", key2, "--choice", choice2, ...resolver.requiresConfirmation ? ["--confirm", ref] : []]
  };
}
async function author(args2, policies, inspect, trial, openResolver) {
  if (args2[0] === "remove") {
    if (args2.length !== 2) throw Error("usage: sk codemode remove <task>");
    removeTask(args2[1]);
    return 0;
  }
  if (args2[0] === "clean") {
    if (args2.length !== 1) throw Error("usage: sk codemode clean");
    cleanTasks();
    return 0;
  }
  const ui = taskPicker(args2[0] === "update");
  try {
    if (args2[0] === "update") {
      await update(args2.slice(1), ui, inspect, policies);
      return 0;
    }
    const name = args2[1] ?? (ui.tty ? await ui.ask("Name this command") : void 0);
    if (!validMcpName(name))
      throw Error("Usage: sk codemode add <task> [--from <source:server> | <package@version>] [--tool <name>]...");
    const options2 = flags(args2.slice(2)), file = destination2(), previous = read7(file);
    const manifest = JSON.parse(previous ?? "{}");
    const existing = compositions().get(name);
    if (existing && existing.file !== file) throw Error(`edit ${name} from its manifest directory: ${existing.file}`);
    if (existing && !ui.tty && args2.length === 2)
      throw Error(`task ${name} is saved in ${file}. Run sk codemode add ${name} in a terminal to edit it.`);
    let editExisting = false, pickedScript = false;
    if (ui.tty && args2.length <= 2) {
      const { compose: compose2 } = await Promise.resolve().then(() => (init_compose_picker(), compose_picker_exports));
      const saved2 = await compose2(name, ui, sourceChoices(), async (source) => {
        const [scope, server] = source.split(":");
        const row = taskRegistrations(scope).get(server);
        if (!row) throw Error("unknown registered server " + source);
        const policy = registrationPolicy(policies, row);
        return (await inspect(server, row.entry, !hasPorter())).filter((tool) => allowed(policy, tool.name));
      }, (calls, input, confirmed, trace) => trial(name, { file, steps: calls, calls }, input, confirmed, policies, false, trace), (calls) => {
        manifest.workflows = { ...manifest.workflows, [name]: { ...workflowMetadata(manifest.workflows?.[name]), steps: calls } };
        commitManifest(file, previous, manifest);
      }, existing, dirname20(file));
      if (saved2 === true) {
        ui.saved(`Saved ${name} in ${file}`, [name], true);
        return 0;
      }
      editExisting = saved2 === "edit-bindings";
      pickedScript = saved2 === "script";
      if (pickedScript) options2.steps.push("--script", await ui.ask("Script path, optionally followed by #exportName"));
    }
    if (existing?.calls && options2.append) throw Error("add a call in the picker with sk codemode add " + name);
    if (options2.library && existing && !options2.from && !options2.steps.length) {
      if (options2.bindings || Object.keys(options2.defaults).length)
        throw Error("configure the library separately from step bindings or defaults");
      const methods = referencedTools(existing);
      const resolver = methods.find((ref) => toolReference(ref).tool === "resolve-library-id");
      const sameServer = resolver && methods.includes(resolver.replace(/\.resolve-library-id$/, ".query-docs"));
      const docs = existing.mode === "tools" && sameServer ? { ...existing, route: "context7-docs" } : existing;
      const selection = await chooseLibrary(
        docs,
        options2.library,
        options2.choice,
        ui,
        openResolver,
        policies,
        options2.confirm
      );
      if (!selection) return 0;
      Object.assign(manifest.workflows[name], { route: docs.route, libraries: selection.libraries });
      commitManifest(file, previous, manifest);
      ui.saved(`Saved ${selection.key} \u2192 ${selection.id} in ${file}`, [name, ...selection.flags]);
      return 0;
    }
    const base2 = options2.append || editExisting ? existing : void 0;
    if (options2.append && (!base2 || base2.file !== file)) throw Error("append needs a task already saved in " + file);
    if (base2?.defaults) options2.defaults = { ...base2.defaults, ...options2.defaults };
    const catalog2 = /* @__PURE__ */ new Map(), resolved = /* @__PURE__ */ new Map();
    const replay = [name, ...options2.append ? ["--append"] : []];
    let steps, mode, route;
    if (editExisting && base2) {
      steps = base2.steps;
    } else if (options2.from || !options2.steps.length || options2.steps.join(" ") === "--tool") {
      mode = "tools";
      const src = await selectSource(options2.from, ui, name, policies, inspect, options2.executable);
      const source = src.pin ? src.pin.package + "@" + src.pin.version : src.prefix.slice(0, -1);
      if (base2 && base2.mode !== "tools")
        throw Error("append to a sequence with --tool source:server.tool, --script, or --cli");
      const otherLayers = "pin" in src && base2 ? manifestLayers().filter((layer) => layer.file !== file) : void 0;
      const applicable = otherLayers ? codePolicies(otherLayers) : policies;
      const policy = src.registration ? registrationPolicy(applicable, src.registration) : applicable.get(src.name);
      if (options2.steps.length < 2) ui.start();
      const tools = await ui.lookup(
        "Reading tools from " + source + "\u2026",
        async () => (await inspect(src.name, src.entry, src.native)).filter(
          (t2) => allowed(policy, t2.name)
        ),
        (rows3) => "Found " + rows3.length + (rows3.length === 1 ? " tool" : " tools")
      );
      const explicit = options2.steps.length > 1 ? registrationSteps(
        options2.steps.map((v, i2, a2) => a2[i2 - 1] === "--tool" ? src.prefix + v : v),
        file
      ) : [];
      if (explicit.some((s) => !("tool" in s)))
        throw Error("--from selects tools; use qualified --tool references in a sequence");
      const selected2 = explicit.length ? explicit.map((s) => s.tool.slice(src.prefix.length)) : src.searchedTool ? [src.searchedTool] : await ui.many(
        "Select tools from " + source,
        tools.map((t2) => ({ value: t2.name, label: t2.description })),
        [],
        "Use sk codemode add " + name + " --from " + shellArg(source) + " --tool <name>. Repeat --tool to select several."
      );
      replay.push("--from", source);
      if (src.pin?.executable && src.pin.executable !== basename16(src.pin.package))
        replay.push("--executable", src.pin.executable);
      for (const tool of selected2) replay.push("--tool", tool);
      const oldRefs = base2 ? referencedTools(base2) : [];
      const names2 = [
        .../* @__PURE__ */ new Set([...oldRefs.filter((r2) => r2.startsWith(src.prefix)).map((r2) => toolReference(r2).tool), ...selected2])
      ];
      steps = names2.map((n3) => {
        const ref = src.prefix + n3, schema4 = tools.find((t2) => t2.name === n3);
        if (!schema4) throw Error("tool unavailable or denied: " + ref);
        catalog2.set(ref, schema4);
        return { tool: ref };
      });
      if (base2) steps = [...base2.steps, ...steps.filter((s) => "tool" in s && !oldRefs.includes(s.tool))];
      if ("pin" in src && src.pin) {
        manifest.codeMode = {
          ...manifest.codeMode,
          [src.name]: { ...manifest.codeMode?.[src.name], npm: src.pin, allow: [...new Set(names2)] }
        };
      }
      if (names2.includes("resolve-library-id") && names2.includes("query-docs") && tools.find((t2) => t2.name === "resolve-library-id")?.inputSchema?.properties?.libraryName && tools.find((t2) => t2.name === "query-docs")?.inputSchema?.properties?.libraryId)
        route = "context7-docs";
    } else {
      for (let i2 = 1; i2 < options2.steps.length; i2++) {
        if (options2.steps[i2 - 1] === "--tool" && validMcpName(options2.steps[i2])) {
          options2.steps[i2] = await findTool(options2.steps[i2], ui, inspect, policies, true);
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
        const schema4 = resolved.get(key3).find((t2) => t2.name === tool);
        if (!schema4 || !allowed(binding.policy, tool))
          throw Error("tool unavailable or denied: " + ref);
        s.tool = binding.reference;
        catalog2.set(s.tool, schema4);
      }
    const first = steps[0];
    const firstTool = "tool" in first ? catalog2.get(first.tool) : void 0;
    const free = firstTool?.inputSchema?.required?.filter((k) => !Object.hasOwn(options2.defaults, k)) ?? [];
    if (Object.keys(options2.defaults).length && !firstTool) throw Error("--set requires an MCP input");
    for (const k of Object.keys(options2.defaults))
      if (![...catalog2.values()].some((t2) => Object.hasOwn(t2.inputSchema?.properties ?? {}, k)))
        throw Error("unknown saved argument " + k);
    const draft = mode === "tools" ? { ...positionalField(firstTool), bindings: {}, notes: [], unresolved: [], scriptParams: /* @__PURE__ */ new Map() } : await draftBindings(steps, catalog2, file);
    const key2 = editExisting ? base2?.inputKey : free.length === 1 ? free[0] : draft.inputKey;
    const inputType = editExisting ? base2?.inputType : draft.inputType;
    const flow = {
      file,
      steps,
      ...mode && { mode },
      ...(route ?? (mode && base2?.route)) && { route: route ?? base2?.route },
      ...existing?.libraries && (route || base2?.route) && { libraries: existing.libraries },
      ...base2?.description && { description: base2.description },
      ...base2?.picker !== void 0 && { picker: base2.picker },
      ...key2 && { inputKey: key2 },
      ...inputType && { inputType },
      ...Object.keys(options2.defaults).length && { defaults: options2.defaults }
    };
    const bindingOptions = {
      ...!editExisting && draft.bindings,
      ...base2?.bindings,
      ...options2.bindings && validateBindings(JSON.parse(options2.bindings), steps.length)
    };
    if (Object.keys(bindingOptions).length) flow.bindings = bindingOptions;
    const problems = () => missingBindings(steps, catalog2, flow.bindings ?? {}, editExisting ? [] : draft.unresolved);
    let unresolved2 = problems();
    if (mode !== "tools" && (steps.length > 1 || editExisting || pickedScript)) {
      if (ui.tty && !options2.yes) {
        const { reviewBindings: reviewBindings2 } = await Promise.resolve().then(() => (init_task_editor(), task_editor_exports));
        await reviewBindings2(
          name,
          ui,
          flow,
          catalog2,
          draft.scriptParams,
          problems,
          (sample, approved) => trial(name, flow, sample, approved, policies)
        );
        unresolved2 = problems();
      } else {
        ui.note(draft.notes.join("\n"), "How " + name + " chains its steps");
      }
    }
    if (unresolved2.length) throw Error(unresolved2.join("\n") + "; supply --bindings");
    if (mode === "tools" && steps.length > 1 && ui.started) {
      const summary3 = flow.route === "context7-docs" ? "At setup: resolve-library-id finds libraries to save.\nAt run: query-docs receives the saved library ID and the question." : referencedTools(flow).join("\n");
      ui.note(summary3, flow.route ? "How " + name + " looks up docs" : "Tools available to " + name);
    }
    if (!mode) {
      for (const step2 of steps.slice(base2?.steps.length ?? 0)) {
        if ("tool" in step2) replay.push("--tool", step2.tool);
        else if ("script" in step2) {
          const [path, member] = step2.script.split("#");
          replay.push("--script", relative11(process.cwd(), resolve21(dirname20(file), path)) + (member ? "#" + member : ""));
        } else replay.push("--cli", ...step2.cli);
      }
      if (flow.bindings) replay.push("--bindings", JSON.stringify(flow.bindings));
      if (steps.length > 1) replay.push("--yes");
    } else if (options2.bindings) replay.push("--bindings", options2.bindings);
    for (const [field4, value] of Object.entries(options2.defaults)) replay.push("--set", field4 + "=" + value);
    if (options2.library || flow.route === "context7-docs" && ui.started && !options2.yes) {
      const draftPolicies = codePolicies([
        ...manifestLayers().filter((layer) => layer.file !== file),
        { file, value: manifest }
      ]);
      const selection = await chooseLibrary(
        flow,
        options2.library,
        options2.choice,
        ui,
        openResolver,
        draftPolicies,
        options2.confirm
      );
      if (selection) {
        flow.libraries = selection.libraries;
        replay.push(...selection.flags);
      }
    }
    const { file: unused, ...settings2 } = flow;
    const saved = manifest.workflows?.[name];
    const definition = { ...workflowMetadata(saved), ...settings2 };
    const comparable = saved?.route === "context7-docs" && definition.libraries ? { ...saved, libraries: definition.libraries } : saved;
    if (!base2 && existing && !isDeepStrictEqual4(comparable, definition)) {
      if (!ui.tty) throw Error(`task ${name} already exists in ${file}. Run sk codemode add ${name} in a terminal to replace it.`);
      const action = await ui.choose(`Replace the saved /${name} command?`, [
        { value: "keep", title: "Keep current command" },
        { value: "replace", title: "Replace /" + name }
      ]);
      if (action === "keep") return 0;
    }
    manifest.workflows = { ...manifest.workflows, [name]: definition };
    commitManifest(file, previous, manifest);
    ui.saved(`Saved ${name} in ${file}. Run with sk run ${name}`, editExisting ? [name] : replay, editExisting);
    return 0;
  } catch (err) {
    if (err instanceof PickerCancelled) return 0;
    throw err;
  } finally {
    ui.close();
  }
}
var usage3, read7;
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
    init_manifest_file();
    init_manifest_data();
    init_workflow_menus();
    usage3 = "sk codemode update [package or task] [--check]";
    read7 = (file) => existsSync30(file) ? readFileSync30(file, "utf8") : void 0;
  }
});

// src/codemode.ts
var codemode_exports = {};
__export(codemode_exports, {
  codeMode: () => codeMode
});
import { existsSync as existsSync31, mkdirSync as mkdirSync21, mkdtempSync as mkdtempSync5, readFileSync as readFileSync31, rmSync as rmSync17, writeFileSync as writeFileSync17 } from "node:fs";
import { join as join30, resolve as resolve22 } from "node:path";
function printSkill(server, tools, types, root, workflows) {
  const name = "cm-" + server.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
  const path = join30(root, name);
  const skill2 = join30(path, "SKILL.md"), definitions = join30(path, "tools.d.ts");
  const marker = "<!-- Generated by sk codemode gen -->";
  if (existsSync31(path) && (!existsSync31(skill2) || !readFileSync31(skill2, "utf8").includes(marker)))
    throw Error(`existing skill at ${path}`);
  mkdirSync21(path, { recursive: true });
  const lines = tools.map(
    (t2) => `- \`${t2.name}\` \u2014 \`sk tool ${server}.${t2.name} --args '<JSON object>'\`; arguments: ${Object.entries(t2.inputSchema?.properties ?? {}).map(
      ([k, v]) => `${k}${t2.inputSchema?.required?.includes(k) ? "" : "?"} (${typeof v === "object" ? v.type ?? "value" : "value"})`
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
  writeFileSync17(definitions, types + "\n");
  writeFileSync17(skill2, body);
  console.log(skill2);
}
function readInput(raw) {
  const input = raw === void 0 ? {} : JSON.parse(raw);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("--args needs a JSON object");
  return input;
}
async function codeMode(command3, args2) {
  let dir;
  let pending;
  const gateways = /* @__PURE__ */ new Map();
  const start = Date.now();
  try {
    const policies = codePolicies();
    if (command3 === "codemode" && ["add", "update", "remove", "clean"].includes(args2[0])) {
      const { author: author2 } = await Promise.resolve().then(() => (init_codemode_author(), codemode_author_exports));
      return await author2(
        args2,
        policies,
        async (server, entry4, native2) => {
          mkdirSync21(stateDir(), { recursive: true, mode: 448 });
          dir ??= mkdtempSync5(join30(stateDir(), "cm-"));
          const g2 = await gateway(dir, server, entry4, void 0, /* @__PURE__ */ new Set(), false, native2);
          try {
            return g2.tools;
          } finally {
            await g2.native?.close();
          }
        },
        async (name, flow, input2, confirmed2, trialPolicies, displayResult, trace) => {
          mkdirSync21(stateDir(), { recursive: true, mode: 448 });
          dir ??= mkdtempSync5(join30(stateDir(), "cm-"));
          const connections = /* @__PURE__ */ new Map();
          try {
            return await runComposition(name, flow, input2, confirmed2, trialPolicies, connections, dir, void 0, void 0, displayResult, trace);
          } finally {
            await Promise.allSettled([...connections.values()].map((g2) => g2.native?.close()));
          }
        },
        async (ref, lookupPolicies) => {
          const { server, tool } = toolReference(ref);
          const { entry: entry4, native: native2, policy } = toolResolver(lookupPolicies)(ref);
          mkdirSync21(stateDir(), { recursive: true, mode: 448 });
          dir ??= mkdtempSync5(join30(stateDir(), "cm-"));
          const ctx = await gateway(dir, server, entry4, policy, /* @__PURE__ */ new Set(), true, native2, /* @__PURE__ */ new Set([tool]));
          gateways.set(ref, ctx);
          const schema4 = ctx.tools.find((t2) => t2.name === tool);
          if (!schema4) throw Error("tool unavailable or denied: " + ref);
          return {
            requiresConfirmation: confirmation(server, schema4, entry4),
            async lookup(library2, approved, signal) {
              if (approved) ctx.confirmed.add(server + "." + tool);
              return toolResult(ctx, tool, { libraryName: library2, query: library2 + " documentation" }, signal);
            }
          };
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
    if (command3 === "codemode" && args2[0] === "undo") return await applyMode(["--undo", ...args2.slice(1)], policies);
    if (command3 === "codemode" && args2[0] === "export") {
      if (args2.length !== 3) throw Error("usage: sk codemode export <task> <dir>");
      const flow = compositions().get(args2[1]);
      if (!flow) throw Error(`unknown task ${args2[1]}`);
      console.log(await exportTask(args2[1], args2[2], flow));
      return 0;
    }
    const route = command3 === "run" ? args2 : command3 === "codemode" && args2[0] === "run" ? args2.slice(1) : [];
    let first = 0;
    while (route[first] === "--confirm") first += 2;
    const taskName = route[first];
    const savedTasks = command3 === "run" || command3 === "codemode" && args2.includes("run") ? compositions() : void 0;
    const skill2 = command3 === "run" && taskName ? libraryTask(taskName, !!savedTasks?.has(taskName) || [...policies.values()].some((p) => p.workflows?.has(taskName))) : void 0;
    if (skill2) savedTasks.set(taskName, skill2.flow);
    const separator = taskName && savedTasks?.get(taskName)?.calls?.some((c3) => "cli" in c3 && c3.args?.length) ? args2.indexOf("--") : -1;
    const rest2 = separator < 0 ? [...args2] : args2.slice(0, separator);
    const confirmed = /* @__PURE__ */ new Set();
    while (rest2.includes("--confirm")) {
      const i2 = rest2.indexOf("--confirm"), value = rest2[i2 + 1];
      const parts = value?.split(".");
      if (value?.includes(":")) toolReference(value);
      if (!parts || !value.includes(":") && (parts.length > 2 || !parts.every(validMcpName)))
        throw Error("--confirm needs a tool name or server.tool");
      confirmed.add(value);
      rest2.splice(i2, 2);
    }
    if ((command3 === "run" || command3 === "codemode" && rest2[0] === "run") && savedTasks?.has(command3 === "run" ? rest2[0] : rest2[1])) {
      const [name, ...tokens] = command3 === "run" ? rest2 : rest2.slice(1);
      const flow = savedTasks.get(name);
      if ([...policies.values()].some((p) => p.workflows?.has(name))) throw Error("ambiguous workflow " + name);
      let input2, choice2;
      const words = [];
      for (let i2 = 0; i2 < tokens.length; i2++) {
        if (tokens[i2] === "--args") {
          if (tokens[i2 + 1] === void 0) throw Error("--args needs JSON");
          input2 = readInput(tokens[++i2]);
        } else if (tokens[i2] === "--choice") {
          choice2 = tokens[++i2];
          if (!choice2) throw Error("--choice needs a library ID");
        } else words.push(tokens[i2]);
      }
      mkdirSync21(stateDir(), { recursive: true, mode: 448 });
      dir = mkdtempSync5(join30(stateDir(), "cm-"));
      if (separator >= 0) words.push(...args2.slice(separator + 1));
      if (skill2) await runWithDeadline({ name, flow, input: input2, confirmed, policies, dir, words, choice: choice2 }, skill2.timeoutMs);
      else await runComposition(name, flow, input2, confirmed, policies, gateways, dir, words, choice2);
      return 0;
    }
    if (command3 === "run") {
      const [name, ...params] = rest2;
      const match = [...policies.values()].filter((p) => p.workflows?.has(name));
      if (!name) throw Error("usage: sk run <task> [arguments...]");
      if (!match.length) throw Error(`unknown task ${name}` + (validMcpName(name) ? `. Add it first with sk codemode add ${name}` : ""));
      if (match.length > 1) throw Error("ambiguous task " + name);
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
    const listing = command3 === "tool" && ["list", "--list"].includes(operation);
    const direct = command3 === "tool" && !listing;
    const usage4 = "Use sk help tool or sk help codemode for commands and usage.";
    let names2;
    let workflow;
    if (direct) {
      const [server, tool, ...extra] = (operation ?? "").split(".");
      if (!validMcpName(server) || !validMcpName(tool) || extra.length || !(rest2.length === 1 || rest2.length === 3 && selector === "--args"))
        throw Error(usage4);
      pending = { server, tool };
      if (!allowed(policies.get(server), tool)) throw Error(`denied: ${server}.${tool}`);
      names2 = [server];
    } else if (listing) {
      if (rest2.length > 2 || selector !== void 0 && !validMcpName(selector)) throw Error(usage4);
      names2 = selector ? [selector] : [];
    } else {
      names2 = selector?.split(",") ?? [];
      if (!names2.length || !names2.every(validMcpName) || new Set(names2).size !== names2.length) throw Error(usage4);
      if (operation === "run" && (rest2.length === 3 || rest2.length === 5 && rest2[3] === "--args")) {
        workflow = policies.get(names2[0])?.workflows?.get(scriptOrName);
        if (workflow) {
          const declared = workflow.servers;
          if (names2.length > 1 && (names2.length !== declared.length || names2.some((name) => !declared.includes(name))))
            throw Error(`workflow ${scriptOrName} declares servers ${declared.join(",")}`);
          names2 = declared;
        }
      } else if (!(operation === "types" && rest2.length === 2) && !(operation === "gen" && names2.length === 1 && [2, 3].includes(rest2.length))) {
        throw Error(usage4);
      }
    }
    const multi = names2.length > 1;
    if (multi && [...confirmed].some((name) => !name.includes(".")))
      throw Error("multi-server workflows require --confirm server.tool");
    const withPorter = hasPorter();
    const inventory2 = names2.length && names2.every((name) => policies.get(name)?.npm) ? void 0 : discover("all", withPorter);
    const servers = inventory2?.servers ?? /* @__PURE__ */ new Map();
    for (const [name, policy] of policies) if (policy.npm) servers.set(name, npmEntry(policy.npm));
    mkdirSync21(stateDir(), { recursive: true, mode: 448 });
    dir = mkdtempSync5(join30(stateDir(), "cm-"));
    let failures = 0;
    for (const server of listing && !names2.length ? [...servers.keys()].filter((name) => validMcpName(name) || /^[\w@-]+:[\w-]+$/.test(name)).sort() : names2) {
      try {
        const binding = inventory2?.bindings.get(server);
        const policy = binding && !policies.get(server)?.npm ? registrationPolicy(policies, binding) : policies.get(server);
        const context = await gateway(
          dir,
          server,
          servers.get(server),
          policy,
          confirmed,
          multi,
          !!policy?.npm || !withPorter || server.includes(":")
        );
        gateways.set(server, context);
        if (listing) console.log(`${server}: ${context.tools.map((t2) => t2.name).join(", ")}`);
      } catch (error) {
        if (!listing) throw error;
        console.error(`${server}: ${error instanceof Error ? error.message : String(error)}`);
        failures++;
      }
    }
    if (listing) return failures ? 1 : 0;
    const primary = gateways.get(names2[0]);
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
          scriptOrName ? resolve22(scriptOrName) : library,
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
      code = readFileSync31(script, "utf8").replace(/^\s*export\s+default\s+/, "");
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
    if (dir) rmSync17(dir, { recursive: true, force: true });
  }
}
var init_codemode = __esm({
  "src/codemode.ts"() {
    "use strict";
    init_composition();
    init_library();
    init_paths();
    init_telemetry();
    init_manifest_layers();
    init_codemode_config();
    init_mcp_registrations();
    init_task_gateway();
    init_task_runner();
    init_portable_skill();
    init_task_deadline();
  }
});

// src/setup-adoption.mjs
import { createHash as createHash16, randomUUID as randomUUID7 } from "node:crypto";
import { cpSync as cpSync3, existsSync as existsSync32, lstatSync as lstatSync9, mkdirSync as mkdirSync22, readFileSync as readFileSync32, readdirSync as readdirSync13, readlinkSync as readlinkSync5, realpathSync as realpathSync19, renameSync as renameSync12, rmSync as rmSync18, rmdirSync as rmdirSync5, statSync as statSync22 } from "node:fs";
import { homedir as homedir10 } from "node:os";
import { dirname as dirname21, isAbsolute as isAbsolute9, join as join31, relative as relative12, resolve as resolve23 } from "node:path";
function treeDigest(dir) {
  const hash4 = createHash16("sha256");
  function visit4(path, rel) {
    const st = lstatSync9(path);
    hash4.update(JSON.stringify([rel, st.mode & 511, st.isFile() ? "file" : st.isDirectory() ? "dir" : "link"]));
    if (st.isDirectory()) for (const name of readdirSync13(path).sort()) visit4(join31(path, name), join31(rel, name));
    else if (st.isSymbolicLink()) hash4.update(readlinkSync5(path));
    else if (st.isFile()) hash4.update(createHash16("sha256").update(readFileSync32(path)).digest());
    else throw Error("Unsupported file in skill: " + path);
  }
  visit4(dir, ".");
  return hash4.digest("hex");
}
function planAdoptions(targets, library2, options2 = {}) {
  const resolutions = options2.resolve instanceof Map ? options2.resolve : new Map(Object.entries(options2.resolve ?? {}));
  const sources2 = [...targets, { agent: "shared", id: "default", dir: options2.sharedDir ?? join31(homedir10(), ".agents") }];
  const roots = /* @__PURE__ */ new Map();
  for (const target2 of sources2) {
    const folder2 = join31(target2.dir, "skills");
    if (!existsSync32(folder2)) continue;
    const root = realpathSync19(folder2);
    if (!roots.has(root)) roots.set(root, { ...target2, root, profiles: [] });
    roots.get(root).profiles.push(profileName(target2));
  }
  const groups2 = /* @__PURE__ */ new Map();
  for (const target2 of roots.values()) for (const name of readdirSync13(target2.root).sort()) {
    const src = join31(target2.root, name);
    if (name === "sk" || name.startsWith(".") || !existsSync32(join31(src, "SKILL.md")) || entry2(src).isSymbolicLink()) continue;
    if (options2.only && !options2.only.includes(name)) continue;
    const dest = join31(library2, name);
    if (existsSync32(dest) && realpathSync19(dest) === realpathSync19(src)) continue;
    const inside3 = relative12(src, resolve23(dest));
    if (!inside3.startsWith("..") && !isAbsolute9(inside3)) throw Error("Library is inside " + src);
    const item = { name, src, digest: treeDigest(src), mtime: statSync22(src).mtimeMs, profile: profileName(target2), profiles: target2.profiles };
    if (!groups2.has(name)) groups2.set(name, []);
    groups2.get(name).push(item);
  }
  const moves = [], conflicts = [], skipped = [];
  for (const [name, copies] of groups2) {
    const base2 = join31(library2, name), current2 = entry2(base2);
    const existing = current2 ? { src: base2, digest: treeDigest(base2), mtime: statSync22(base2).mtimeMs, profile: "library", profiles: [] } : null;
    const variants = new Set([...copies, ...existing ? [existing] : []].map((copy) => copy.digest));
    const conflict = variants.size > 1;
    if (conflict) conflicts.push({ name, copies: [...copies, ...existing ? [existing] : []] });
    const choice2 = resolutions.get(name) ?? "skip";
    if (conflict && choice2 === "skip") {
      skipped.push(name);
      continue;
    }
    if (!["skip", "newest", "both"].includes(choice2)) throw Error("Unknown adoption resolution for " + name);
    const newest = [...copies, ...existing ? [existing] : []].sort((a2, b) => b.mtime - a2.mtime || a2.src.localeCompare(b.src))[0];
    const destinations = /* @__PURE__ */ new Map();
    let replacementAssigned = false;
    for (const copy of copies) {
      let dest = base2;
      if (conflict && choice2 === "both") {
        if (existing?.digest === copy.digest) dest = base2;
        else if (destinations.has(copy.digest)) dest = destinations.get(copy.digest);
        else {
          const suffix = copy.profile.replaceAll("@", "-");
          dest = join31(library2, name + "-" + suffix);
          let index2 = 2;
          while (entry2(dest) && treeDigest(dest) !== copy.digest || [...destinations].some(([digest3, path]) => path === dest && digest3 !== copy.digest)) dest = join31(library2, name + "-" + suffix + "-" + index2++);
        }
      }
      destinations.set(copy.digest, dest);
      const writes2 = !conflict || choice2 === "both" || copy.digest === newest.digest;
      const move = {
        profile: copy.profile,
        profiles: copy.profiles,
        name,
        src: copy.src,
        dest,
        digest: copy.digest,
        keep: !!entry2(dest) && !(conflict && choice2 === "newest" && existing?.digest !== newest.digest),
        writes: writes2,
        backup: join31(dirname21(dirname21(copy.src)), ".sk-adopt-" + randomUUID7(), name)
      };
      if (conflict && choice2 === "newest" && writes2 && existing && existing.digest !== newest.digest && !replacementAssigned) {
        replacementAssigned = true;
        move.replaced = { digest: existing.digest, backup: join31(library2, ".sk-adopt-" + randomUUID7(), name) };
      }
      moves.push(move);
    }
  }
  return { moves, conflicts, skipped };
}
function moveSkill(move) {
  if (entry2(move.backup)) return;
  if (!entry2(move.src) || treeDigest(move.src) !== move.digest) throw Error("Skill changed before adoption: " + move.src);
  if (move.writes !== false) {
    if (move.replaced && !entry2(move.replaced.backup) && entry2(move.dest)) {
      if (treeDigest(move.dest) !== move.replaced.digest) throw Error("Library copy changed: " + move.dest);
      mkdirSync22(dirname21(move.replaced.backup), { recursive: true, mode: 448 });
      renameSync12(move.dest, move.replaced.backup);
    }
    if (!entry2(move.dest)) {
      mkdirSync22(dirname21(move.dest), { recursive: true });
      const stage = move.dest + ".sk-" + randomUUID7();
      try {
        cpSync3(move.src, stage, { recursive: true, verbatimSymlinks: true });
        if (treeDigest(stage) !== move.digest) throw Error("Copy verification failed: " + move.src);
        renameSync12(stage, move.dest);
      } finally {
        rmSync18(stage, { recursive: true, force: true });
      }
    }
    if (treeDigest(move.dest) !== move.digest) throw Error("Library copy changed: " + move.dest);
  }
  mkdirSync22(dirname21(move.backup), { recursive: true, mode: 448 });
  renameSync12(move.src, move.backup);
}
function restoreAdoptions(moves, options2 = {}) {
  for (const move of moves) {
    if (!entry2(move.backup)) continue;
    if (entry2(move.src)) throw Error("Restore destination already exists: " + move.src);
    mkdirSync22(dirname21(move.src), { recursive: true });
    renameSync12(move.backup, move.src);
    rmdirSync5(dirname21(move.backup));
  }
  for (const [dest, owners] of Map.groupBy(moves, (move) => move.dest)) {
    if (options2.retainedMoves?.some((move) => move.dest === dest)) continue;
    const libraryCopy = entry2(dest);
    const writers = owners.filter((move) => move.writes !== false);
    if (libraryCopy?.isDirectory() && writers.length && !writers.some((move) => move.keep && !move.replaced)) {
      const digest3 = treeDigest(dest);
      const restored = writers.some((move) => {
        const copy = entry2(move.src);
        return copy?.isDirectory() && (copy.dev !== libraryCopy.dev || copy.ino !== libraryCopy.ino) && move.digest === digest3 && treeDigest(move.src) === digest3;
      });
      if (restored) rmSync18(dest, { recursive: true });
      else console.log("Kept adopted skill at " + dest);
    } else if (libraryCopy) console.log("Kept adopted skill at " + dest);
    for (const move of owners) if (move.replaced && entry2(move.replaced.backup)) {
      if (!entry2(dest)) {
        renameSync12(move.replaced.backup, dest);
        rmdirSync5(dirname21(move.replaced.backup));
      } else console.log("Kept previous library skill at " + move.replaced.backup);
    }
  }
}
var entry2, profileName;
var init_setup_adoption = __esm({
  "src/setup-adoption.mjs"() {
    "use strict";
    entry2 = (path) => lstatSync9(path, { throwIfNoEntry: false });
    profileName = (target2) => target2.agent === "shared" ? "shared" : target2.agent + "@" + target2.id;
  }
});

// src/setup-picker.mjs
import { stripVTControlCharacters as stripVTControlCharacters5 } from "node:util";
import { realpathSync as realpathSync20 } from "node:fs";
import { isAbsolute as isAbsolute10, relative as relative13, resolve as resolve24 } from "node:path";
function selected(value) {
  if (typeof value !== "symbol") return value;
  cancel("Setup cancelled");
  throw new SetupCancelled("Setup cancelled");
}
function noAgentMessage(agents2) {
  const paths = agents2.filter((agent) => !agent.bin && agent.searched?.length).map((agent) => agent.agent + " was not found. Searched " + agent.searched.join(", "));
  return [...paths, "Install a supported agent, for example npm i -g @openai/codex, then run sk setup."].join("\n");
}
async function chooseSetup({ agents: agents2, options: options2, existing = false, windowsProfiles = [] }) {
  const result = { ...options2 };
  if (!process.stdin.isTTY || !process.stdout.isTTY || result.yes) return result;
  console.log();
  intro(pc.bgCyan(pc.black(" sk setup ")));
  const readOnlyProfiles = [
    ...windowsProfiles,
    ...agents2.flatMap((agent) => agent.profiles.filter((profile) => profile.readOnly))
  ];
  if (readOnlyProfiles.length) {
    const rows3 = [...new Set(readOnlyProfiles.map((profile) => clean2(profile.dir + " \xB7 " + (profile.reason ?? "Windows agents, set up from Windows"))))];
    note(rows3.join("\n"), "Windows profiles (read only)");
  }
  if (!result.agent) {
    const profiles = agents2.flatMap((agent) => agent.profiles.filter((profile) => !profile.readOnly).map((profile) => ({ ...profile, installed: !!agent.bin })));
    if (!profiles.length) throw Error(noAgentMessage(agents2));
    const choices = selected(await searchMultiselect({
      message: "Which agents and profiles should sk set up?",
      items: profiles.map((profile) => ({
        value: profile.agent + "@" + profile.id,
        label: clean2(names[profile.agent] + (profile.id === "default" ? "" : " \xB7 " + profile.id)),
        hint: clean2(profile.dir + (!profile.installed ? ", config only" : profile.tier === "stub" ? ", unused" : ""))
      })),
      initialSelected: profiles.filter((profile) => profile.ticked).map((profile) => profile.agent + "@" + profile.id),
      required: true,
      maxVisible: 20,
      unit: "profiles"
    }));
    if (!Array.isArray(choices)) throw new SetupCancelled("Setup cancelled");
    result.agent = choices.join(",");
  }
  if (!existing && !result.adopt && !result.empty && !result.dir && !result.repo) {
    const kind = selected(await select({
      message: "Where should your skills live?",
      options: [
        { value: "empty", label: "Empty", hint: "Start a fresh library" },
        { value: "adopt", label: "Adopt", hint: "Move the selected profiles' skills into the library" },
        { value: "repo", label: "Repository", hint: "A team library from Git" },
        { value: "dir", label: "Folder", hint: "A library you already have" }
      ]
    }));
    if (kind === "repo" || kind === "dir") {
      result[kind] = selected(await text({
        message: kind === "repo" ? "Repository URL" : "Library folder",
        validate: (value) => value?.trim() ? void 0 : "Enter the library location"
      })).trim();
    } else result[kind] = true;
  }
  return result;
}
async function chooseAdoptionConflicts(plan2, { resolve: resolve27 = /* @__PURE__ */ new Map() } = {}) {
  const result = resolve27 instanceof Map ? new Map(resolve27) : new Map(Object.entries(resolve27));
  if (!process.stdin.isTTY || !process.stdout.isTTY) return result;
  for (const conflict of plan2.conflicts) {
    if (result.has(conflict.name)) continue;
    note(conflict.copies.map((copy) => clean2(copy.profile + "  " + copy.src)).join("\n"), "Different copies of " + clean2(conflict.name));
    result.set(conflict.name, selected(await select({
      message: "Adopt " + clean2(conflict.name) + "?",
      options: [
        { value: "newest", label: "Keep newest", hint: "Keep the other copies in their private adoption backups" },
        { value: "both", label: "Keep both", hint: "Give each distinct copy a profile-qualified name" },
        { value: "skip", label: "Skip", hint: "Keep these copies where they are" }
      ]
    })));
  }
  return result;
}
function setupCommand(options2) {
  const args2 = ["sk", "setup"];
  if (options2.adopt) args2.push("adopt");
  else if (options2.dir) args2.push("dir", options2.dir);
  else if (options2.repo) {
    args2.push("repo", options2.repo);
    if (options2.ref) args2.push("--ref", options2.ref);
  } else args2.push("empty");
  if (options2.agent) args2.push("--agent", Array.isArray(options2.agent) ? options2.agent.join(",") : options2.agent);
  const resolutions = options2.resolve instanceof Map ? options2.resolve : new Map(Object.entries(options2.resolve ?? {}));
  for (const [name, resolution] of resolutions) args2.push("--resolve", name + "=" + resolution);
  return args2.map(shellArg).join(" ");
}
function printSetupCommand(options2) {
  const command3 = setupCommand(options2);
  console.log(command3);
  return command3;
}
function adoptionResolutionCommands(plan2, targets, options2 = {}) {
  return plan2.skipped.map((name) => setupCommand({ ...options2, agent: targets.map((target2) => target2.agent + "@" + target2.id).join(","), adopt: true, resolve: /* @__PURE__ */ new Map([[name, "both"]]) }));
}
function summarizeSources(report2, { targets, hint = true } = {}) {
  for (const warning of report2.warnings ?? []) console.log("MCP discovery: " + clean2(warning.file + " \xB7 " + warning.problem));
  for (const profile of report2.windowsProfiles ?? []) console.log(clean2(profile.dir + " \xB7 " + (profile.reason ?? "Windows agents, set up from Windows")));
  const selectedProfiles = targets && new Set(targets.map((target2) => target2.agent + "@" + target2.id));
  const physical5 = (path) => {
    try {
      return realpathSync20(path);
    } catch {
      return resolve24(path);
    }
  };
  const cwd = physical5(process.cwd());
  const sources2 = [];
  for (const server of report2.mcp ?? []) {
    if (server.name === "lib") continue;
    const registrations = /* @__PURE__ */ new Map();
    for (const def of server.defs ?? []) {
      if (selectedProfiles && !selectedProfiles.has(def.profile)) continue;
      if (def.project) {
        const path = relative13(physical5(def.project), cwd);
        if (path === ".." || path.startsWith("../") || path.startsWith("..\\") || isAbsolute10(path)) continue;
      }
      const profile = def.registration ?? (def.profile?.endsWith("@default") ? def.profile.slice(0, -8) : def.profile);
      if (!profile) continue;
      if (!registrations.has(profile)) registrations.set(profile, /* @__PURE__ */ new Set());
      registrations.get(profile).add(def.fingerprint);
    }
    for (const [profile, fingerprints] of registrations) if (fingerprints.size === 1) sources2.push(profile + ":" + server.name);
  }
  if (!sources2.length) return null;
  console.log("MCP sources found");
  for (const source of sources2) console.log("  " + clean2(source));
  const command3 = ["sk", "codemode", "add", "my-tools", "--from", sources2[0]].map(shellArg).join(" ");
  if (hint) console.log(command3);
  return command3;
}
var SetupCancelled, names, clean2;
var init_setup_picker = __esm({
  "src/setup-picker.mjs"() {
    "use strict";
    init_dist7();
    init_skills_ui();
    init_task_picker();
    SetupCancelled = class extends Error {
    };
    names = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", opencode: "OpenCode" };
    clean2 = (value) => stripVTControlCharacters5(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
  }
});

// src/setup-receipt.mjs
import { createHash as createHash17, randomUUID as randomUUID8 } from "node:crypto";
import {
  chmodSync as chmodSync5,
  existsSync as existsSync33,
  linkSync as linkSync2,
  lstatSync as lstatSync10,
  mkdirSync as mkdirSync23,
  readFileSync as readFileSync33,
  readdirSync as readdirSync14,
  realpathSync as realpathSync21,
  renameSync as renameSync13,
  rmSync as rmSync19,
  writeFileSync as writeFileSync18
} from "node:fs";
import { basename as basename17, dirname as dirname22, join as join32 } from "node:path";
function atomic2(file, text2) {
  mkdirSync23(dirname22(file), { recursive: true, mode: 448 });
  const target2 = existsSync33(file) ? realpathSync21(file) : file;
  const temporary = target2 + ".sk-" + randomUUID8();
  try {
    writeFileSync18(temporary, text2, { flag: "wx", mode: 384 });
    chmodSync5(temporary, 384);
    renameSync13(temporary, target2);
  } finally {
    rmSync19(temporary, { force: true });
  }
}
function backup2(anchor, value, owner2) {
  if (value === null) return null;
  const encoding = typeof value === "string" ? "text" : "json";
  const text2 = encoding === "text" ? value : JSON.stringify(value);
  const sha256 = fingerprint5(text2);
  const file = physicalPath(anchor) + ".sk-setup-" + owner2 + "-" + sha256 + ".bak";
  mkdirSync23(dirname22(file), { recursive: true, mode: 448 });
  const prefix = basename17(physicalPath(anchor)) + ".sk-setup-" + owner2 + "-";
  for (const name of readdirSync14(dirname22(file)).filter((name2) => name2.startsWith(prefix))) {
    const processId = /\.bak\.sk-(\d+)-/.exec(name)?.[1];
    if (!processId) continue;
    try {
      process.kill(Number(processId), 0);
    } catch (error) {
      if (error.code === "ESRCH") rmSync19(join32(dirname22(file), name), { force: true });
    }
  }
  if (existsSync33(file)) {
    checkedText({ backup: file, sha256 });
    chmodSync5(file, 384);
  } else {
    const temporary = file + ".sk-" + process.pid + "-" + randomUUID8();
    try {
      writeFileSync18(temporary, text2, { flag: "wx", mode: 384 });
      chmodSync5(temporary, 384);
      linkSync2(temporary, file);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      checkedText({ backup: file, sha256 });
    } finally {
      rmSync19(temporary, { force: true });
    }
    chmodSync5(file, 384);
  }
  return { backup: file, sha256, encoding };
}
function checkedText(reference) {
  if (!reference || typeof reference.backup !== "string" || typeof reference.sha256 !== "string")
    throw Error("Invalid setup backup reference");
  let text2;
  try {
    if (!lstatSync10(reference.backup).isFile()) throw Error("not a file");
    text2 = readFileSync33(reference.backup, "utf8");
  } catch {
    throw Error("Setup backup is missing or changed: " + reference.backup);
  }
  if (fingerprint5(text2) !== reference.sha256)
    throw Error("Setup backup is missing or changed: " + reference.backup);
  return text2;
}
function restore2(reference) {
  if (reference === null) return null;
  const text2 = checkedText(reference);
  if (reference.encoding === "text") return text2;
  if (reference.encoding === "json") return JSON.parse(text2);
  throw Error("Invalid setup backup encoding: " + reference.backup);
}
function snapshots(record2, fields, transform) {
  const next = { ...record2 };
  for (const field4 of fields) if (has(record2, field4)) next[field4] = transform(record2.file, record2[field4]);
  return next;
}
function fileSnapshot(record2, transform, storing) {
  const next = snapshots(record2, ["before", "after"], transform);
  if (record2.patches) {
    if (storing) {
      next.patches = record2.patches.map(({ path }) => ({ path }));
      next.patchValuesFromAfter = true;
    } else if (record2.patchValuesFromAfter) {
      const after = parse3(next.after ?? "{}");
      next.patches = record2.patches.map(({ path }) => ({
        path,
        value: path.reduce((value, key2) => value?.[key2], after)
      }));
      delete next.patchValuesFromAfter;
    } else next.patches = transform(record2.file, record2.patches);
  }
  if (has(record2, "block")) {
    if (storing && typeof record2.after === "string" && record2.after.endsWith(record2.block)) {
      next.block = record2.block.length;
      next.blockFromAfter = true;
    } else if (record2.blockFromAfter) {
      next.block = next.after.substring(next.after.length - record2.block);
      delete next.blockFromAfter;
    } else next.block = transform(record2.file, record2.block);
  }
  return next;
}
function transformReceipt(receipt2, transform, storing = false) {
  const next = { ...receipt2 };
  if (has(receipt2, "originalManifest")) next.originalManifest = transform(receipt2.manifest, receipt2.originalManifest);
  next.files = (receipt2.files ?? []).map((file) => fileSnapshot(file, transform, storing));
  if (receipt2.syncLock) next.syncLock = snapshots(receipt2.syncLock, ["before", "after"], transform);
  if (receipt2.codex) next.codex = snapshots(receipt2.codex, ["before", "installed"], transform);
  if (receipt2.codexes) {
    const codex2 = (value) => snapshots(value, ["before", "installed"], transform);
    next.codexes = Array.isArray(receipt2.codexes) ? receipt2.codexes.map(codex2) : Object.fromEntries(Object.entries(receipt2.codexes).map(([key2, value]) => [key2, codex2(value)]));
  }
  return next;
}
function references2(value) {
  if (!value || typeof value !== "object") return [];
  if (typeof value.backup === "string" && typeof value.sha256 === "string" && value.encoding)
    return [value];
  return Object.values(value).flatMap(references2);
}
function loadSetupReceipt(file) {
  if (!existsSync33(file)) return null;
  const receipt2 = JSON.parse(readFileSync33(file, "utf8"));
  if (receipt2.receiptVersion === void 0) return receipt2;
  if (receipt2.receiptVersion !== 2) throw Error("Unsupported setup receipt version in " + file);
  const restored = transformReceipt(receipt2, (_anchor, value) => restore2(value));
  delete restored.receiptVersion;
  delete restored.backupOwner;
  delete restored.snapshotBackups;
  return restored;
}
function saveSetupReceipt(file, receipt2) {
  const previous = existsSync33(file) ? JSON.parse(readFileSync33(file, "utf8")) : null;
  const owner2 = /^[a-f\d-]{32,36}$/.test(previous?.backupOwner ?? "") ? previous.backupOwner : fingerprint5(physicalPath(file)).slice(0, 32);
  const backups = new Map(references2(previous).map((reference) => [reference.backup, reference]));
  const stored = transformReceipt(receipt2, (anchor, value) => {
    const reference = backup2(anchor, value, owner2);
    if (reference) backups.set(reference.backup, reference);
    return reference;
  }, true);
  stored.receiptVersion = 2;
  stored.backupOwner = owner2;
  stored.snapshotBackups = [...backups.values()];
  atomic2(file, JSON.stringify(stored));
}
function removeSetupReceipt(file) {
  if (!existsSync33(file)) return;
  const receipt2 = JSON.parse(readFileSync33(file, "utf8"));
  if (receipt2.receiptVersion === 2) {
    const backups = new Map((receipt2.snapshotBackups ?? []).map((reference) => [reference.backup, reference]));
    const current2 = { ...receipt2 };
    delete current2.snapshotBackups;
    for (const reference of references2(current2)) {
      checkedText(reference);
      backups.set(reference.backup, reference);
    }
    rmSync19(file);
    for (const reference of backups.values()) {
      const suffix = ".sk-setup-" + receipt2.backupOwner + "-" + reference.sha256 + ".bak";
      if (!reference.backup.endsWith(suffix)) continue;
      try {
        checkedText(reference);
        rmSync19(reference.backup, { force: true });
      } catch {
        if (existsSync33(reference.backup)) console.log("Kept changed setup backup at " + reference.backup);
      }
    }
  } else rmSync19(file);
}
var fingerprint5, has;
var init_setup_receipt = __esm({
  "src/setup-receipt.mjs"() {
    "use strict";
    init_main();
    init_paths();
    fingerprint5 = (text2) => createHash17("sha256").update(text2).digest("hex");
    has = (value, key2) => Object.hasOwn(value, key2);
  }
});

// src/service.mjs
var service_exports = {};
__export(service_exports, {
  service: () => service,
  serviceUnit: () => serviceUnit
});
import { spawnSync as spawnSync15 } from "node:child_process";
import { existsSync as existsSync34, readFileSync as readFileSync34, rmSync as rmSync20 } from "node:fs";
import { homedir as homedir11 } from "node:os";
import { join as join33 } from "node:path";
function serviceUnit(platform, port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Port must be 1 through 65535");
  const argv3 = [
    process.execPath,
    cliPath,
    "mcp",
    "--http",
    "127.0.0.1:" + port
  ];
  const env4 = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  if ([...argv3, ...Object.values(env4)].some((s) => /[\r\n\0]/.test(s)))
    throw Error("Unsupported newline in service path");
  if (platform === "darwin")
    return {
      file: join33(homedir11(), "Library", "LaunchAgents", "dev.sk.library.plist"),
      text: '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n<key>Label</key><string>dev.sk.library</string>\n<key>ProgramArguments</key><array>' + argv3.map((v) => "<string>" + xml(v) + "</string>").join("") + "</array>\n<key>EnvironmentVariables</key><dict>" + Object.entries(env4).map(([k, v]) => "<key>" + k + "</key><string>" + xml(v) + "</string>").join("") + "</dict>\n<key>KeepAlive</key><true/>\n</dict></plist>\n"
    };
  if (platform === "linux")
    return {
      file: join33(process.env.XDG_CONFIG_HOME ?? join33(homedir11(), ".config"), "systemd", "user", "sk-library.service"),
      text: "[Unit]\nDescription=sk library MCP server\n[Service]\nExecStart=" + argv3.map(unit).join(" ") + "\n" + Object.entries(env4).map(([k, v]) => "Environment=" + unit(k + "=" + v)).join("\n") + "\nRestart=on-failure\n[Install]\nWantedBy=default.target\n"
    };
  throw Error("Shared HTTP service installation requires launchd or systemd");
}
function manage(bin, args2) {
  const r2 = spawnSync15(bin, args2, { stdio: "inherit", timeout: 15e3 });
  if (r2.error || r2.status !== 0) throw Error(bin + " did not complete");
}
function service(args2) {
  const [verb, ...flags2] = args2, pi = flags2.indexOf("--port"), port = pi < 0 ? 7339 : Number(flags2.splice(pi, 2)[1]);
  const start = flags2.includes("--start"), dry = flags2.includes("--dry-run");
  if (!["install", "remove"].includes(verb) || flags2.some((s) => !["--start", "--dry-run"].includes(s)) || verb === "remove" && start)
    throw Error("usage: sk service install [--port 7339] [--start] [--dry-run] | remove [--dry-run]");
  const receipt2 = join33(stateDir(), "service.json");
  const old = existsSync34(receipt2) ? JSON.parse(readFileSync34(receipt2, "utf8")) : null;
  if (verb === "remove" && !old) return 0;
  const { file, text: text2 } = verb === "remove" ? old : serviceUnit(process.platform, port);
  const now3 = existsSync34(file) ? readFileSync34(file, "utf8") : null;
  if (now3 !== null && (!old || now3 !== old.text))
    throw Error("Service unit is owned or edited by another installer: " + file);
  console.log(verb + " " + file);
  if (dry) return 0;
  const domain = process.platform === "darwin" ? "gui/" + process.getuid() : "";
  if (verb === "install") {
    if (old?.started && old.text !== text2) throw Error("Remove the running service before changing its port");
    put3(receipt2, JSON.stringify({ file, text: text2, started: old?.started ?? false }));
    if (now3 !== text2) put3(file, text2);
    if (start && !old?.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootstrap", domain, file]);
      else {
        manage("systemctl", ["--user", "daemon-reload"]);
        manage("systemctl", ["--user", "enable", "--now", "sk-library.service"]);
      }
      put3(receipt2, JSON.stringify({ file, text: text2, started: true }));
    }
  } else {
    if (old.started) {
      if (process.platform === "darwin") manage("launchctl", ["bootout", domain + "/dev.sk.library"]);
      else manage("systemctl", ["--user", "disable", "--now", "sk-library.service"]);
    }
    rmSync20(file, { force: true });
    rmSync20(receipt2);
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
import { randomUUID as randomUUID9 } from "node:crypto";
import {
  existsSync as existsSync35,
  lstatSync as lstatSync11,
  mkdirSync as mkdirSync24,
  readFileSync as readFileSync35,
  readlinkSync as readlinkSync6,
  realpathSync as realpathSync22,
  renameSync as renameSync14,
  rmSync as rmSync21,
  statSync as statSync23,
  symlinkSync as symlinkSync4,
  writeFileSync as writeFileSync19
} from "node:fs";
import { homedir as homedir12 } from "node:os";
import { dirname as dirname23, join as join34, resolve as resolve25, relative as relative14, isAbsolute as isAbsolute11 } from "node:path";
function put3(file, data) {
  if (data === null) {
    rmSync21(file, { force: true });
    return;
  }
  const target2 = existsSync35(file) ? realpathSync22(file) : file;
  mkdirSync24(dirname23(target2), { mode: 448, recursive: true });
  const tmp = target2 + "." + randomUUID9();
  try {
    writeFileSync19(tmp, data, {
      mode: entry3(target2)?.mode & 511 || 384,
      flag: "wx"
    });
    renameSync14(tmp, target2);
  } finally {
    rmSync21(tmp, { force: true });
  }
}
function detected(versions = true) {
  return discoverAgents({ versions }).flatMap(({ agent, bin }) => bin ? [{ agent, bin: bin.path, version: bin.version ?? void 0 }] : []);
}
function object3(text2, file) {
  const errors = [];
  const value = parse3(text2 ?? "{}", errors, { allowTrailingComma: true });
  if (errors.length || !value || Array.isArray(value) || typeof value !== "object")
    throw Error("Invalid config: " + file);
  return value;
}
function configFiles(target2) {
  const homes = agentHomes(target2);
  return {
    claude: join34(physical4(homes.claude) === physical4(join34(homedir12(), ".claude")) ? homedir12() : homes.claude, ".claude.json"),
    opencode: (!target2 || resolve25(target2.dir) === resolve25(agentHomes().opencode)) && process.env.OPENCODE_CONFIG || ["opencode.jsonc", "opencode.json"].map((n3) => join34(homes.opencode, n3)).find(existsSync35) || join34(homes.opencode, "opencode.json")
  };
}
function mcpRegistration(agent) {
  const env4 = { SK_MANIFEST: manifestPath(), SKILLS_HOME: library };
  return agent === "claude" ? { type: "stdio", command: process.execPath, args: [cli, "mcp"], env: env4 } : {
    type: "local",
    command: [process.execPath, cli, "mcp", "--text"],
    environment: env4,
    enabled: true
  };
}
function physical4(file) {
  const path = resolve25(file);
  let parent = path;
  while (!existsSync35(parent) && parent !== dirname23(parent)) parent = dirname23(parent);
  return join34(realpathSync22(parent), relative14(parent, path));
}
function profileManifest(targets) {
  const agents2 = {};
  for (const { agent, id: id2, dir } of targets) (agents2[agent] ??= {})[id2] = dir;
  return agents2;
}
function prepareFiles(targets, manifest, desired) {
  const files4 = [];
  function json(file, patches, owners = []) {
    file = physical4(file);
    const existing = files4.find((item) => item.file === file);
    if (existing) {
      existing.owners = [.../* @__PURE__ */ new Set([...existing.owners, ...owners])];
      return;
    }
    const before = read8(file), original = object3(before, file);
    let after = before;
    for (const { path, value } of patches) {
      if (same3(get(original, path), value)) continue;
      if (owners.length && get(original, path) !== void 0)
        throw Error("Existing registration at " + file + " (" + path.join(".") + ")");
      after = edit2(after, path, value);
    }
    if (before !== after || owners.length) files4.push({ file, before, after, patches, owners });
  }
  json(manifestPath(), Object.entries(desired).filter(([key2, value]) => !same3(manifest[key2], value)).map(([key2, value]) => ({ path: [key2], value })));
  for (const target2 of targets) {
    const { agent, dir } = target2, owner2 = profileKey(target2), configs = configFiles(target2);
    if (configs[agent]) json(configs[agent], [{
      path: agent === "claude" ? ["mcpServers", "lib"] : object3(read8(configs[agent]), configs[agent]).mcp?.servers ? ["mcp", "servers", "lib"] : ["mcp", "lib"],
      value: mcpRegistration(agent)
    }], [owner2]);
    if (agent !== "codex") continue;
    const file = physical4(join34(dir, "AGENTS.md")), before = read8(file);
    const existing = files4.find((item) => item.file === file);
    if (existing) {
      existing.owners.push(owner2);
      continue;
    }
    const line = "For a request to find or use a skill, read " + join34(dir, "skills", "sk", "SKILL.md") + ".";
    if (!before?.includes(line)) {
      const block2 = (before && !before.endsWith("\n") ? "\n" : "") + line + "\n";
      files4.push({ file, before, after: (before ?? "") + block2, block: block2, owners: [owner2] });
    }
  }
  return files4;
}
function changeSetupFiles(files4, change) {
  for (const f of files4) {
    if (f.file === physical4(manifestPath())) withManifestLock(f.file, () => change(f));
    else change(f);
  }
}
function undoFile(f) {
  const now3 = read8(f.file);
  if (now3 === f.before) return;
  if (now3 === f.after) {
    put3(f.file, f.before);
    return;
  }
  if (now3 === null) return;
  if (f.block) {
    if (now3.includes(f.block)) put3(f.file, now3.replace(f.block, ""));
    return;
  }
  const orig = object3(f.before, f.file), cur = object3(now3, f.file);
  let edited = now3;
  for (const { path, value } of f.patches) {
    if (!same3(get(cur, path), value)) continue;
    edited = edit2(edited, path, get(orig, path));
    if (path.length === 2 && !Object.hasOwn(orig, path[0]) && !Object.keys(object3(edited, f.file)[path[0]] ?? {}).length)
      edited = edit2(edited, [path[0]], void 0);
  }
  if (edited !== now3) put3(f.file, f.before === null && !Object.keys(object3(edited, f.file)).length ? null : edited);
}
function ownedLinks(targets) {
  const links = [];
  for (const target2 of targets) {
    const path = join34(target2.dir, "skills", "sk");
    if (entry3(path)) continue;
    if (target2.agent === "claude" && (read8(join34(target2.dir, "plugins", "installed_plugins.json")) ?? "").includes('"sk@sk"')) continue;
    const previous = links.find((link2) => physical4(dirname23(link2.path)) === physical4(dirname23(path)));
    if (previous) previous.owners.push(profileKey(target2));
    else links.push({ path, owners: [profileKey(target2)] });
  }
  return links;
}
function options(command3, args2) {
  if (command3 === "setup" && args2[0] && !args2[0].startsWith("-")) {
    if (!sources.includes(args2[0])) throw Error("Unknown setup command " + args2[0] + ". Run sk help setup.");
    if (["dir", "repo"].includes(args2[0]) && (!args2[1] || args2[1].startsWith("--")))
      throw Error("Usage: sk setup " + (args2[0] === "dir" ? "dir <path>" : "repo <url>"));
    args2 = ["--" + args2[0], ...args2.slice(1)];
  }
  const result = { resolve: /* @__PURE__ */ new Map() };
  for (let index2 = 0; index2 < args2.length; index2++) {
    const key2 = args2[index2];
    if (key2.startsWith("--") && sources.includes(key2.slice(2)) && sources.some((source) => result[source]))
      throw Error("Choose one library source. Run sk help setup.");
    if (["--dir", "--repo", "--ref", "--agent", "--profile", "--resolve"].includes(key2)) {
      const value = args2[++index2];
      if (!value || value.startsWith("--")) throw Error(key2 + " requires a value");
      if (key2 === "--resolve") {
        const [name, choice2, ...rest2] = value.split("=");
        if (!name || rest2.length || !["newest", "both", "skip"].includes(choice2))
          throw Error("--resolve expects skill=newest|both|skip");
        result.resolve.set(name, choice2);
      } else result[key2.slice(2)] = value;
    } else if (["--adopt", "--empty", "--dry-run", "--yes"].includes(key2)) result[key2.slice(2)] = true;
    else throw Error("Unknown argument " + key2 + ". Run sk help " + command3 + ".");
  }
  if (result.ref && !result.repo) throw Error("--ref requires a repository library");
  if (result.resolve.size && !result.adopt) throw Error("--resolve requires sk setup adopt");
  return result;
}
function selectedTargets(o, manifest, discovered) {
  const all = discovered.flatMap((agent) => agent.profiles.map((profile) => ({ ...profile, installed: !!agent.bin })));
  let selected2;
  if (o.agent) {
    const selectors = Array.isArray(o.agent) ? o.agent : o.agent.split(",");
    selected2 = selectors.map((selector) => {
      if (selector.split("@").length > 2) throw Error("Invalid agent profile " + selector);
      const [agent, id2] = selector.split("@");
      const match = id2 ? all.find((profile) => profile.agent === agent && profile.id === id2) : all.find((profile) => profile.agent === agent && resolve25(profile.dir) === resolve25(agentHomes()[agent] ?? "."));
      if (!match) throw Error(all.length ? "Unknown agent profile " + selector + ". Choose " + all.map(profileKey).join(", ") : noAgentMessage(discovered));
      if (match.readOnly) throw Error("Windows agents must be set up from Windows: " + selector);
      return match;
    });
  } else if (manifest.agents) selected2 = agentTargets(manifest.agents);
  else selected2 = all.filter((profile) => profile.installed && profile.ticked && !profile.readOnly);
  if (!selected2.length) throw Error(noAgentMessage(discovered));
  return agentTargets(selected2);
}
function assertWritableProfiles(targets, extra = []) {
  const paths = [...extra];
  for (const target2 of targets) {
    paths.push(target2.dir, configFiles(target2)[target2.agent], ...["skills", "commands", "settings.json", "hooks.json", "config.toml", "AGENTS.md", "plugins/sk-telemetry.js"].map((path2) => join34(target2.dir, path2)));
  }
  const path = paths.find((path2) => path2 && isWindowsProfilePath(path2));
  if (path) throw Error("Windows agents must be set up from Windows: " + path);
}
function storedTargets(r2) {
  if (r2.targets) return agentTargets(r2.targets);
  return agentTargets(r2.names).map((target2) => {
    const hook2 = r2.hooks?.find((item) => typeof item === "object" && item.agent === target2.agent);
    return hook2 ?? target2;
  });
}
function normalizeReceipt(r2) {
  r2.targets = storedTargets(r2);
  r2.names = [...new Set(r2.targets.map((target2) => target2.agent))];
  r2.hooks = (r2.hooks ?? []).map((hook2) => typeof hook2 === "string" ? r2.targets.find((target2) => target2.agent === hook2) : hook2).filter(Boolean);
  r2.codexes ??= r2.codex ? [{ ...r2.codex, profile: profileKey(r2.targets.find((target2) => target2.agent === "codex")) }] : [];
  for (const config of r2.codexes) config.profiles ??= [config.profile];
  r2.links = (r2.links ?? []).map((link2) => typeof link2 === "string" ? {
    path: link2,
    owners: r2.targets.filter((target2) => link2 === join34(target2.dir, "skills", "sk")).map(profileKey)
  } : link2);
  for (const file of r2.files) file.owners ??= r2.targets.filter((target2) => {
    const config = configFiles(target2)[target2.agent];
    return config && physical4(config) === file.file || file.file === physical4(join34(target2.dir, "AGENTS.md"));
  }).map(profileKey);
  return r2;
}
function addPlan(r2, targets, manifest, desired) {
  const newTargets = targets.filter((target2) => !r2.targets.some((old) => old.agent === target2.agent && old.dir === target2.dir));
  const files4 = prepareFiles(newTargets, manifest, desired);
  for (const file of files4) {
    const saved = r2.files.find((old) => old.file === file.file);
    if (!saved) r2.files.push(file);
    else {
      saved.owners = [.../* @__PURE__ */ new Set([...saved.owners, ...file.owners])];
      for (const patch of file.patches ?? []) {
        const previous = saved.patches?.find((old) => same3(old.path, patch.path));
        if (previous) previous.value = patch.value;
        else (saved.patches ??= []).push(patch);
      }
      for (const patch of file.patches ?? []) saved.after = edit2(saved.after, patch.path, patch.value);
      if (!file.patches && file.block && !saved.after?.includes(file.block)) saved.after = (saved.after ?? "") + file.block;
    }
  }
  for (const target2 of newTargets) {
    const path = join34(target2.dir, "skills", "sk");
    const previous = r2.links.find((link2) => join34(physical4(dirname23(link2.path)), "sk") === join34(physical4(dirname23(path)), "sk"));
    if (previous) previous.owners = [.../* @__PURE__ */ new Set([...previous.owners, profileKey(target2)])];
  }
  r2.links.push(...ownedLinks(newTargets).filter((link2) => !r2.links.some((old) => join34(physical4(dirname23(old.path)), "sk") === join34(physical4(dirname23(link2.path)), "sk"))));
  r2.hooks.push(...newTargets.filter((target2) => !existsSync35(hookReceipt(target2.agent, target2.dir))));
  for (const target2 of newTargets.filter((target3) => target3.agent === "codex")) {
    const file = physical4(join34(target2.dir, "config.toml"));
    const config = r2.codexes.find((config2) => config2.file === file);
    if (config) config.profiles = [.../* @__PURE__ */ new Set([...config.profiles ?? [config.profile], profileKey(target2)])];
    else r2.codexes.push({ file, profile: profileKey(target2), profiles: [profileKey(target2)], before: read8(file), hadBackup: existsSync35(file + ".bak-sk-menu") });
  }
  r2.targets.push(...newTargets);
  r2.names = [...new Set(r2.targets.map((target2) => target2.agent))];
}
function underProfile(path, target2) {
  const rel = relative14(target2.dir, resolve25(path));
  return !rel.startsWith("..") && !isAbsolute11(rel);
}
function removeTrackedLinks(r2, removed, remaining) {
  const chosen = (r2.addedLinks ?? []).filter((link2) => removed.some((target2) => underProfile(link2.path, target2)) && !remaining.some((target2) => underProfile(link2.path, target2)));
  if (!remaining.length) chosen.push(...(r2.addedLinks ?? []).filter((link2) => !chosen.includes(link2)));
  for (const link2 of chosen) if (entry3(link2.path)?.isSymbolicLink() && readlinkSync6(link2.path) === link2.target) rmSync21(link2.path);
  const syncState = join34(stateDir(), "sync.json");
  if (existsSync35(syncState) && chosen.length) {
    const state2 = JSON.parse(read8(syncState));
    state2.links = state2.links.filter((link2) => !chosen.some((owned3) => same3(link2, owned3)));
    put3(syncState, !state2.links.length && !r2.hadSyncState && !remaining.length ? null : JSON.stringify(state2, null, 2) + "\n");
  }
  r2.addedLinks = (r2.addedLinks ?? []).filter((link2) => !chosen.includes(link2));
}
async function uninstall(r2, o) {
  if (!r2) {
    console.log("No sk setup receipt for this profile.");
    return 0;
  }
  const requested = o.profile?.split(",");
  const removed = requested ? r2.targets.filter((target2) => requested.includes(target2.id) || requested.includes(profileKey(target2))) : r2.targets;
  if (requested && !removed.length) {
    if (requested.every((name) => (r2.removedProfiles ?? []).includes(name))) {
      console.log("Profiles already restored: " + o.profile);
      return 0;
    }
    throw Error("No configured profile matches " + o.profile);
  }
  const keys = new Set(removed.map(profileKey)), remaining = r2.targets.filter((target2) => !keys.has(profileKey(target2)));
  const files4 = r2.files.filter((file) => file.owners.length ? file.owners.some((owner2) => keys.has(owner2)) && !file.owners.some((owner2) => !keys.has(owner2)) : !remaining.length);
  console.log("Restore " + files4.map((file) => file.file).join(", "));
  if (o["dry-run"]) return 0;
  if (!remaining.length && existsSync35(join34(stateDir(), "service.json"))) await (await Promise.resolve().then(() => (init_service(), service_exports))).service(["remove"]);
  const hookId = (target2) => hookReceipt(target2.agent, target2.dir);
  const hooks = r2.hooks.filter((target2) => keys.has(profileKey(target2)) && !remaining.some((other) => hookId(other) === hookId(target2)));
  if (installHooks(true, hooks) !== 0) throw Error("Could not restore hooks");
  const removedCodex = r2.codexes.filter((config) => config.profiles.every((owner2) => keys.has(owner2)));
  const exactCodex = new Set(removedCodex.filter((config) => Object.hasOwn(config, "installed") && read8(config.file) === config.installed).map((config) => config.file));
  removeTrackedLinks(r2, removed, remaining);
  applyWorkflowMenus(planWorkflowMenus(manifestPath(), removed, true), false);
  menus({ ...r2.originalManifest, menu: false }, catalog(), { dry: false, unattended: false, sourceRoot: library, targets: removed });
  changeSetupFiles([...files4].reverse(), undoFile);
  for (const config of removedCodex) {
    const now3 = read8(config.file);
    if (exactCodex.has(config.file) && now3 !== config.before) put3(config.file, config.before);
    else if (config.before === null && now3 === "") put3(config.file, null);
    if (config.before !== null && read8(config.file) === config.before + "\n") put3(config.file, config.before);
    if (!config.hadBackup && config.before !== null && read8(config.file + ".bak-sk-menu") === config.before) rmSync21(config.file + ".bak-sk-menu");
  }
  for (const link2 of r2.links.filter((link3) => link3.owners.some((owner2) => keys.has(owner2)) && !link3.owners.some((owner2) => !keys.has(owner2))))
    if (entry3(link2.path)?.isSymbolicLink() && readlinkSync6(link2.path) === r2.skillDir) rmSync21(link2.path);
  const moves = r2.moves.filter((move) => !remaining.length || (move.profiles ?? [move.profile]).every((owner2) => keys.has(owner2)));
  const retainedMoves = r2.moves.filter((move) => !moves.includes(move));
  if (remaining.length) {
    withManifestLock(manifestPath(), () => {
      const after = edit2(read8(manifestPath()), ["agents"], profileManifest(remaining));
      put3(manifestPath(), after);
      const manifestFile = r2.files.find((file) => file.file === physical4(manifestPath()));
      const patch = manifestFile?.patches?.find((item) => same3(item.path, ["agents"]));
      if (patch) patch.value = profileManifest(remaining);
      if (manifestFile) manifestFile.after = edit2(manifestFile.after, ["agents"], profileManifest(remaining));
    });
    r2.removedProfiles = [.../* @__PURE__ */ new Set([...r2.removedProfiles ?? [], ...removed.flatMap((target2) => [target2.id, profileKey(target2)])])];
    r2.targets = remaining;
    r2.names = [...new Set(remaining.map((target2) => target2.agent))];
    r2.files = r2.files.filter((file) => !files4.includes(file));
    for (const file of r2.files) file.owners = file.owners.filter((owner2) => !keys.has(owner2));
    r2.hooks = r2.hooks.flatMap((target2) => keys.has(profileKey(target2)) ? remaining.filter((other) => hookId(other) === hookId(target2)).slice(0, 1) : [target2]);
    r2.hooks = r2.hooks.filter((target2, index2, targets) => targets.findIndex((other) => hookId(other) === hookId(target2)) === index2);
    r2.codexes = r2.codexes.filter((config) => !removedCodex.includes(config));
    for (const config of r2.codexes) {
      config.profiles = config.profiles.filter((owner2) => !keys.has(owner2));
      config.profile = config.profiles[0];
    }
    r2.links = r2.links.filter((link2) => link2.owners.some((owner2) => !keys.has(owner2)));
    for (const link2 of r2.links) link2.owners = link2.owners.filter((owner2) => !keys.has(owner2));
    r2.moves = retainedMoves;
    if (sync([]) !== 0) throw Error("Profile removed. Fix the remaining sync problem and rerun sk sync.");
  } else if (r2.syncLock && read8(r2.syncLock.file) === r2.syncLock.after) put3(r2.syncLock.file, r2.syncLock.before);
  restoreAdoptions(moves, { retainedMoves });
  if (remaining.length) save(r2);
  if (!remaining.length) removeSetupReceipt(receipt());
  console.log("Restored setup-managed files. Restart open agent sessions.");
  return 0;
}
async function setupWork(command3, args2, onInstalled) {
  let o = options(command3, args2);
  const dry = !!o["dry-run"];
  if (o.profile && command3 !== "uninstall") throw Error("--profile is used with sk uninstall");
  if (command3 !== "setup" && Object.keys(o).some((key2) => key2 !== "dry-run" && key2 !== "resolve" && !(command3 === "uninstall" && key2 === "profile")))
    throw Error("usage: sk " + command3 + " [--dry-run]" + (command3 === "uninstall" ? " [--profile name]" : ""));
  let r2 = loadSetupReceipt(receipt());
  if (r2 && r2.manifest !== manifestPath()) throw Error("This state directory belongs to another manifest");
  if (r2) r2 = normalizeReceipt(r2);
  if (r2) assertWritableProfiles(r2.targets, [r2.manifest, ...r2.files.map((file) => file.file), ...r2.links.map((link2) => link2.path), ...r2.moves.flatMap((move) => [move.src, move.dest, move.backup])]);
  const manifest = object3(read8(manifestPath()), manifestPath());
  if (command3 === "update" && !r2) throw Error("Run sk setup first");
  const fresh = command3 === "setup" && !r2;
  if (fresh && !libraryChoice(o) && !existsSync35(manifestPath()) && !dry && !o.yes && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    console.log("Library choices\n" + subcommandRows("setup"));
    const agents2 = discoverAgents({ versions: false });
    if (!agents2.some((agent) => agent.bin)) console.log(noAgentMessage(agents2));
    return 2;
  }
  let targets;
  let report2;
  if (command3 !== "uninstall") {
    const agents2 = discoverAgents({ versions: false });
    if (fresh && process.stdin.isTTY && process.stdout.isTTY && !dry && !o.yes) {
      const chosen = await chooseSetup({ agents: agents2, options: o, existing: existsSync35(manifestPath()) ? manifest : void 0, windowsProfiles: windowsProfilesInWsl() });
      if (!chosen) return 0;
      o = chosen;
    }
    if (fresh && !libraryChoice(o) && o.yes) o.empty = true;
    if (o.dir) o.dir = tilde(o.dir);
    if (o.repo) requireRepositoryGit();
    if (o.dir && !statSync23(resolve25(o.dir)).isDirectory()) throw Error("Source is not a directory");
    const savedSource = manifest.source || manifest.sources?.length ? manifestSources(manifest, library)[0] : null;
    if (r2 && (o.dir || o.repo) && !savedSource) throw Error("This manifest uses a different library source. Use sk init to edit it.");
    if ((o.dir || o.repo) && savedSource) {
      const equal = o.dir ? savedSource.dir && physical4(tilde(savedSource.dir)) === physical4(o.dir) : savedSource.repo === o.repo && (savedSource.ref ?? null) === (o.ref ?? null);
      if (!equal) throw Error("This manifest uses a different library source. Use sk init to edit it.");
    }
    const effectiveChoice = savedSource ? savedSource.dir ? { dir: tilde(savedSource.dir) } : { repo: savedSource.repo, ...savedSource.ref && { ref: savedSource.ref } } : r2?.choice;
    targets = r2 && !o.agent ? r2.targets : selectedTargets(o, manifest, agents2);
    assertWritableProfiles(targets, [manifestPath(), stateDir(), library]);
    if (fresh || o.agent) {
      const allTargets = [...r2?.targets ?? [], ...targets.filter((target2) => !(r2?.targets ?? []).some((old) => old.agent === target2.agent && old.dir === target2.dir))];
      const desired = {
        ...manifest,
        version: manifest.version ?? 1,
        skills: manifest.skills ?? {},
        agents: o.agent || allTargets.some((target2) => target2.id !== "default") || !Array.isArray(manifest.agents ?? []) ? profileManifest(allTargets) : manifest.agents ?? [...new Set(allTargets.map((target2) => target2.agent))],
        menu: true
      };
      if (o.dir || o.repo) {
        if (!savedSource) desired.sources = [{ name: "team", ...o.dir ? { dir: resolve25(o.dir) } : { repo: o.repo, ...o.ref && { ref: o.ref } } }];
      }
      r2 ??= {
        installedAt: (/* @__PURE__ */ new Date()).toISOString(),
        manifest: manifestPath(),
        names: [],
        targets: [],
        originalManifest: manifest,
        hadSyncState: existsSync35(join34(stateDir(), "sync.json")),
        previousLinks: JSON.parse(read8(join34(stateDir(), "sync.json")) ?? '{"links":[]}').links,
        syncLock: { file: lockPath(manifestPath()), before: read8(lockPath(manifestPath())) },
        files: [],
        skillDir,
        links: [],
        moves: [],
        hooks: [],
        codexes: []
      };
      addPlan(r2, targets, manifest, desired);
      r2.choice ??= effectiveChoice ?? Object.fromEntries(["adopt", "empty", "dir", "repo", "ref"].filter((key2) => o[key2]).map((key2) => [key2, o[key2]]));
    }
    if (o.adopt) {
      let plan2 = planAdoptions(targets, library, { resolve: o.resolve });
      if (process.stdin.isTTY && process.stdout.isTTY && plan2.conflicts.length && !dry && !o.yes) {
        const choices = await chooseAdoptionConflicts(plan2, { resolve: o.resolve });
        if (!choices) return 0;
        o.resolve = choices;
        plan2 = planAdoptions(targets, library, { resolve: choices });
      }
      for (const line of adoptionResolutionCommands(plan2, targets, o)) console.log(line);
      for (const move of plan2.moves) if (!r2.moves.some((old) => old.src === move.src && old.digest === move.digest)) r2.moves.push(move);
    }
    report2 = (await Promise.resolve().then(() => (init_mcp_inventory(), mcp_inventory_exports))).discoveryReport({ project: false, versions: false });
    console.log("Set up " + r2.targets.map(profileKey).join(", ") + ". Library: " + (o.dir ?? o.repo ?? effectiveChoice?.dir ?? effectiveChoice?.repo ?? library));
    for (const file of r2.files) console.log("  configure " + file.file);
    for (const move of r2.moves) console.log("  adopt " + move.src + " into " + move.dest + " (backup " + move.backup + ")");
    if (dry) return 0;
  }
  if (command3 === "uninstall" && (dry || !r2)) return await uninstall(r2, o);
  const lock = join34(stateDir(), "setup.lock");
  mkdirSync24(stateDir(), { recursive: true, mode: 448 });
  try {
    writeFileSync19(lock, String(process.pid), { flag: "wx", mode: 384 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(read8(lock));
    try {
      if (!pid) throw Error();
      process.kill(pid, 0);
    } catch (problem) {
      if (problem.code && problem.code !== "ESRCH") throw Error("Another setup holds " + lock);
      rmSync21(lock, { force: true });
      writeFileSync19(lock, String(process.pid), { flag: "wx", mode: 384 });
    }
    if (Number(read8(lock)) !== process.pid) throw Error("Another setup holds " + lock);
  }
  try {
    if (command3 === "uninstall") return await uninstall(r2, o);
    save(r2);
    if (command3 === "update" && r2.skillDir !== skillDir) {
      for (const file of r2.files.filter((file2) => file2.patches)) for (const patch of file.patches) {
        if (patch.path.at(-1) !== "lib") continue;
        const current2 = read8(file.file);
        if (!same3(get(object3(current2, file.file), patch.path), patch.value)) throw Error("Registration changed: " + file.file);
        const agent = patch.path[0] === "mcp" ? "opencode" : "claude";
        patch.value = mcpRegistration(agent);
        file.after = edit2(file.after, patch.path, patch.value);
        put3(file.file, edit2(current2, patch.path, patch.value));
      }
      for (const link2 of r2.links) if (entry3(link2.path)?.isSymbolicLink() && readlinkSync6(link2.path) === r2.skillDir) rmSync21(link2.path);
      r2.skillDir = skillDir;
      save(r2);
    }
    for (const target2 of r2.targets) mkdirSync24(target2.dir, { recursive: true });
    for (const move of r2.moves) moveSkill(move);
    changeSetupFiles(r2.files, (file) => {
      if (read8(file.file) === file.before) put3(file.file, file.after);
    });
    for (const link2 of r2.links) if (!entry3(link2.path)) {
      mkdirSync24(dirname23(link2.path), { recursive: true });
      symlinkSync4(skillDir, link2.path, process.platform === "win32" ? "junction" : "dir");
    }
    if (installHooks(false, r2.targets) !== 0 || sync([]) !== 0) throw Error("Setup incomplete. Fix the reported problem and rerun sk setup.");
    const currentLinks = JSON.parse(read8(join34(stateDir(), "sync.json")) ?? '{"links":[]}').links;
    r2.addedLinks = currentLinks.filter((link2) => !r2.previousLinks.some((old) => same3(old, link2)));
    r2.syncLock.after = read8(r2.syncLock.file);
    for (const config of r2.codexes) config.installed = read8(config.file);
    save(r2);
    printSetupCommand({ ...r2.choice, ...o, agent: r2.targets.map(profileKey).join(",") });
    const nextCommand = summarizeSources(report2, { targets: r2.targets, hint: false });
    if (r2.names.includes("cursor")) console.log("Trust your workspace in Cursor.");
    if (command3 === "setup") await onInstalled?.();
    console.log("Restart open agent sessions.");
    console.log(nextCommand ?? "Try sk find pdf to search for your first skill.");
    return 0;
  } finally {
    rmSync21(lock, { force: true });
  }
}
async function setup(command3, args2, onInstalled) {
  try {
    return await setupWork(command3, args2, onInstalled);
  } catch (error) {
    if (error instanceof SetupCancelled) return 0;
    throw error;
  }
}
var cli, skillDir, receipt, read8, entry3, same3, save, tested, get, edit2, profileKey, sources, libraryChoice;
var init_setup = __esm({
  "src/setup.mjs"() {
    "use strict";
    init_distribution();
    init_main();
    init_paths();
    init_profiles();
    init_setup_adoption();
    init_cli_help();
    init_setup_picker();
    init_setup_receipt();
    init_source();
    init_manifest_file();
    init_manifest_data();
    init_library();
    init_hook_install();
    init_sync();
    init_menu();
    init_workflow_menus();
    init_sources();
    cli = cliPath;
    skillDir = dirname23(dirname23(cli));
    receipt = () => join34(stateDir(), "setup.json");
    read8 = (file) => existsSync35(file) ? readFileSync35(file, "utf8") : null;
    entry3 = (file) => lstatSync11(file, { throwIfNoEntry: false });
    same3 = (a2, b) => JSON.stringify(a2) === JSON.stringify(b);
    save = (r2) => saveSetupReceipt(receipt(), r2);
    tested = {
      claude: "2.1.332",
      codex: "0.172.0",
      cursor: "2026.11.22-e9042b2",
      opencode: "2.4.2"
    };
    get = (obj, path) => path.reduce((v, k) => v?.[k], obj);
    edit2 = (text2, path, value) => applyEdits(
      text2 ?? "{}",
      modify(text2 ?? "{}", path, value, {
        formattingOptions: { insertSpaces: true, tabSize: 2 }
      })
    );
    profileKey = (target2) => target2.agent + "@" + target2.id;
    sources = ["empty", "adopt", "dir", "repo"];
    libraryChoice = (o) => o.adopt || o.empty || o.dir || o.repo;
  }
});

// src/doctor.mjs
var doctor_exports = {};
__export(doctor_exports, {
  doctor: () => doctor
});
import { randomBytes as randomBytes2 } from "node:crypto";
import { spawn as spawn4 } from "node:child_process";
import { existsSync as existsSync36, readFileSync as readFileSync36 } from "node:fs";
import { join as join35 } from "node:path";
import { createInterface as createInterface5 } from "node:readline";
async function native(bin, args2, conversation, env4 = process.env) {
  const child = spawn4(bin, args2, { env: env4, stdio: ["pipe", "pipe", "ignore"] });
  const timer = setTimeout(() => child.kill("SIGKILL"), 2e4);
  const messages = [];
  const send2 = (message) => child.stdin.write(JSON.stringify(message) + "\n");
  child.stdin.on("error", () => {
  });
  const lines = createInterface5({ input: child.stdout });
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
        let m2;
        try {
          m2 = JSON.parse(line);
        } catch {
          continue;
        }
        if (conversation(send2, m2)) {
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
  const env4 = { ...process.env, OPENCODE_PASSWORD: randomBytes2(32).toString("hex") };
  const child = spawn4(bin, ["serve", "--stdio", "--hostname", "127.0.0.1", "--port", "0"], {
    env: env4,
    stdio: ["pipe", "pipe", "ignore"]
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 2e4);
  const lines = createInterface5({ input: child.stdout });
  let session, remote2;
  const api = (...args2) => native(bin, ["api", "--server", remote2, ...args2], void 0, env4);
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
        await new Promise((resolve27) => setTimeout(resolve27, 250));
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
async function menu(agent, bin, s, rows3) {
  if (!s) return { ok: false, detail: "library is empty" };
  if (agent === "claude") {
    const log2 = await native(bin, [
      "-p",
      "--verbose",
      "--no-session-persistence",
      "--output-format",
      "stream-json",
      "--",
      "/context"
    ]);
    const init2 = log2.split("\n").map((x) => {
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
    }).find((m2) => m2.id === 2)?.result?.data ?? [];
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
  const installed2 = existsSync36(join35(agentHomes().cursor, "skills", "sk-library", folder(s.id), "SKILL.md"));
  const observed = rows3.some((r2) => r2.event === "skill" && r2.skill === s.name && r2.via === "slash");
  return {
    ok: installed2 && observed,
    detail: observed ? "Cursor slash invocation and installed picker entry" : "open Cursor and select /" + folder(s.id) + " to verify its picker"
  };
}
async function doctor(args2) {
  const flags2 = [...args2], json = flags2.includes("--json");
  if (json) flags2.splice(flags2.indexOf("--json"), 1);
  const discover2 = flags2.length === 1 && ["discover", "--discover"].includes(flags2[0]);
  const name = flags2.length === 2 && ["skill", "--skill"].includes(flags2[0]) && !flags2[1].startsWith("-") ? flags2[1] : void 0;
  if (flags2.length && !discover2 && !name) throw Error("Usage: sk doctor [discover | skill <name>] [--json]");
  if (discover2 || !name && !detected(false).length) {
    const report2 = discoveryReport();
    if (json) console.log(JSON.stringify(report2, null, 2));
    else {
      for (const agent of report2.agents) {
        console.log(agent.bin ? agent.agent + " " + agent.bin.path + (agent.bin.onPath ? "" : " (off PATH)") : agent.agent + " was not found. Searched " + agent.searched.join(", "));
        for (const profile of agent.profiles) console.log("  " + profile.id + " " + profile.dir + " (" + (agent.bin ? profile.tier : "config only") + ")");
      }
      if (!report2.agents.some((agent) => agent.bin)) console.log("Install a supported agent, for example npm i -g @openai/codex, then run sk setup.");
      console.log("mcporter " + report2.mcporter.state + ": " + report2.mcporter.reason);
      for (const server of report2.mcp) console.log(server.name + " " + server.defs.map((def) => def.registration + ":" + server.name).join(", ") + (server.conflict ? " (conflicting definitions)" : ""));
      for (const profile of report2.windowsProfiles) console.log(profile.dir + ": " + profile.reason + " (read-only)");
      for (const warning of report2.warnings) console.log(warning.file + ": " + warning.problem);
    }
    return discover2 ? 0 : 1;
  }
  const receipt2 = join35(stateDir(), "setup.json");
  const since = existsSync36(receipt2) ? JSON.parse(readFileSync36(receipt2, "utf8")).installedAt : null;
  const all = catalog(), s = name ? all.find((x) => [x.name, x.id, x.path].includes(name)) : all[0];
  if (name && !s) throw Error("No local library skill named " + name);
  const { rows: rows3 } = await readUsage(void 0, new Date(Date.now() - 864e5));
  const reports = await Promise.all(
    detected().map(async ({ agent, bin, version: version3 }) => {
      const events2 = rows3.filter(
        (r2) => r2.agent === agent && (!since || Date.parse(r2.ts) >= Date.parse(since)) && Date.now() - Date.parse(r2.ts) < 864e5 && r2.session
      );
      let route;
      try {
        route = await menu(agent, bin, s, events2);
      } catch {
        route = { ok: false, detail: "native menu query failed" };
      }
      const hook2 = rows3.filter(
        (r2) => r2.agent === agent && r2.session && (!since || Date.parse(r2.ts) >= Date.parse(since)) && Date.now() - Date.parse(r2.ts) < 864e5
      ).filter((r2) => r2.event === "session-start" || r2.event === "skill").at(-1);
      return {
        agent,
        version: version3,
        tested: tested[agent] === version3,
        skill: s?.id ?? null,
        menu: route,
        hook: { ok: !!hook2, lastEvent: hook2?.ts ?? null },
        ...!route.ok && s && { fallback: "/sk use " + s.target }
      };
    })
  );
  if (json) console.log(JSON.stringify(reports, null, 2));
  else {
    if (!s && since) console.log("Setup is installed. Add a skill with sk add, then use it in a fresh agent session to check the picker and hooks.");
    for (const r2 of reports)
      console.log(
        r2.agent + " " + r2.version + (r2.tested ? " (tested)" : " (unverified version)") + " \xB7 " + r2.menu.detail + " " + (r2.menu.ok ? "passed" : "unverified") + " \xB7 hook " + (r2.hook.lastEvent ?? "awaiting a fresh session") + (r2.fallback ? " \xB7 " + r2.fallback : "")
      );
  }
  return reports.length && reports.every((r2) => r2.menu.ok && r2.hook.ok) ? 0 : 1;
}
var init_doctor = __esm({
  "src/doctor.mjs"() {
    "use strict";
    init_setup();
    init_paths();
    init_sources();
    init_menu();
    init_stats();
    init_mcp_inventory();
  }
});

// src/cli.mjs
var cli_exports = {};
import { spawnSync as spawnSync16 } from "node:child_process";
import {
  cpSync as cpSync4,
  existsSync as existsSync37,
  rmSync as rmSync22,
  statSync as statSync24,
  mkdirSync as mkdirSync25,
  mkdtempSync as mkdtempSync6,
  readdirSync as readdirSync15,
  readFileSync as readFileSync37,
  renameSync as renameSync15,
  writeFileSync as writeFileSync20
} from "node:fs";
import { homedir as homedir13, tmpdir as tmpdir4 } from "node:os";
import { join as join36, relative as relative15, resolve as resolve26, sep as sep8 } from "node:path";
import { stripVTControlCharacters as stripVTControlCharacters6 } from "node:util";
function fail3(message, status = 2) {
  process.stderr.write(`sk: ${message}
`);
  process.exit(status);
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
async function findResult(bin, result, words) {
  const errors = result.stderr?.toString() ?? "";
  let printed = result.stdout?.toString() ?? "";
  const networkError = /\b(?:EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT)\b|fetch failed|network is unreachable/i;
  let unreachable = result.error?.code === "ETIMEDOUT" || networkError.test(errors) || result.status !== 0 && networkError.test(printed);
  if (!unreachable && result.status === 0 && /^No skills found for /m.test(stripVTControlCharacters6(printed))) {
    const url = new URL("/api/search", process.env.SKILLS_API_URL || "https://skills.sh");
    url.searchParams.set("q", words.join(" "));
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(RUNNER_TIMEOUT, 5e3)) });
      unreachable = !response.ok;
      await response.body?.cancel();
    } catch {
      unreachable = true;
    }
  }
  if (unreachable) {
    console.error("sk: skills.sh unreachable");
    return 0;
  }
  if (errors) process.stderr.write(errors);
  const status = finished(bin, result);
  const first = /^\s*([\w][\w.-]*\/[\w][\w.-]*@[\w][\w.:-]*)(?=\s|$)/m.exec(stripVTControlCharacters6(printed));
  if (status === 0 && first) printed = printed.trimEnd() + "\n\nLoad with sk use " + first[1] + "\n";
  if (!out) process.stdout.write(printed);
  else if (status === 0) save2(printed);
  else process.stderr.write(printed);
  return status;
}
function run2(cliArgs, { cwd, quiet }) {
  const [bin, pre] = {
    npx: ["npx", ["--yes"]],
    pnpm: ["pnpm", ["dlx"]],
    bun: ["bunx", []]
  }[runner] ?? fail3(`unknown runner ${runner}; use npx, pnpm or bun`);
  const windows5 = process.platform === "win32";
  const argv3 = [...pre, SKILLS_CLI, ...cliArgs].map(
    (a2) => windows5 && /\s/.test(a2) ? `"${a2}"` : a2
  );
  if (quiet) {
    return finished(bin, spawnSync16(bin, argv3, { stdio: "ignore", shell: windows5, cwd, timeout: RUNNER_TIMEOUT }));
  }
  const search2 = cliArgs[0] === "find";
  if (!out && !search2) {
    return finished(bin, spawnSync16(bin, argv3, { stdio: "inherit", shell: windows5, timeout: RUNNER_TIMEOUT }));
  }
  const result = spawnSync16(bin, argv3, {
    stdio: ["ignore", "pipe", search2 ? "pipe" : "inherit"],
    shell: windows5,
    maxBuffer: 64 * 1024 * 1024,
    timeout: RUNNER_TIMEOUT
  });
  if (search2) return findResult(bin, result, cliArgs.slice(1));
  const status = finished(bin, result);
  const printed = result.stdout?.toString() ?? "";
  if (status === 0) save2(printed);
  else process.stderr.write(printed);
  return status;
}
function save2(text2) {
  const file = join36(mkdtempSync6(join36(tmpdir4(), "sk-")), "skill.txt");
  writeFileSync20(file, text2);
  console.log(`Saved ${text2.split("\n").length} lines to ${file}. Read all of it before acting.`);
}
async function use(target2, extra) {
  target2 = alias(target2);
  if (!target2) fail3("use needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const dir = resolve26(target2.replace(/^~(?=$|[\/\\])/, homedir13()));
  const fromLibrary = named2(target2);
  if (fromLibrary && /^[\w.-]+\/[\w.-]+$/.test(target2) && !target2.startsWith(".")) {
    console.error(`Using the library skill ${target2}. For the repository, use https://github.com/${target2}.`);
  }
  const local = fromLibrary ?? (existsSync37(join36(dir, "SKILL.md")) ? dir : void 0);
  if (local && extra.length === 0) return useLocal(local);
  if (local) return skills("use", local, ...extra);
  if (target2.includes("/")) {
    const { source, skill: skill2 } = remote(target2, extra);
    if ((!extra.length || extra.length === 2 && extra[0] === "--skill") && parseRepositoryTarget(source).github && !gitAvailable()) {
      const repo = await openSkillRepository(source);
      try {
        const matches = repo.skills.filter((entry4) => !skill2 || entry4.name === skill2);
        if (matches.length !== 1)
          throw Error("Choose one skill from " + source + ": " + (repo.skills.map((entry4) => entry4.name).join(", ") || "no published skills"));
        const [picked2] = await repo.checkout([matches[0].path]);
        return useLocal(picked2.dir);
      } finally {
        repo.cleanup();
      }
    }
    return skills("use", target2, ...extra);
  }
  fail3(`no skill named ${target2} in ${library} or .claude/skills; run: node sk.mjs find ${target2}`);
}
function useLocal(dir) {
  const skillDir2 = join36(mkdtempSync6(join36(tmpdir4(), "skills-use-")), dir.split(sep8).filter(Boolean).at(-1));
  cpSync4(dir, skillDir2, { recursive: true, dereference: true });
  const parts = [
    "You are being given a Skill to execute for the user's next request.",
    "Use the following SKILL.md as your instructions:",
    `<SKILL.md>
${readFileSync37(join36(skillDir2, "SKILL.md"), "utf8")}
</SKILL.md>`
  ];
  if (readdirSync15(skillDir2).some((n3) => n3 !== "SKILL.md")) {
    parts.push(
      `Supporting files for this skill were downloaded to:
${skillDir2}

When the SKILL.md references relative paths, read them from that directory.`
    );
  }
  const text2 = `${parts.join("\n\n")}
`;
  if (out) save2(text2);
  else process.stdout.write(text2);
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
  const dirs = [join36(process.cwd(), ".claude", "skills"), claudeSkills];
  return dirs.map((d) => join36(d, name)).find((d) => existsSync37(join36(d, "SKILL.md")));
}
function remote(target2, extra) {
  const si = extra.indexOf("--skill");
  if (si !== -1) return { source: target2, skill: extra[si + 1] };
  const at2 = target2.lastIndexOf("@");
  if (at2 > 0 && !target2.slice(at2).includes("/")) {
    return { source: target2.slice(0, at2), skill: target2.slice(at2 + 1) };
  }
  return { source: target2, skill: void 0 };
}
function resolveDir(target2, extra) {
  if (existsSync37(join36(resolve26(target2), "SKILL.md"))) return resolve26(target2);
  const local = named2(target2);
  if (local) return local;
  if (!target2.includes("/")) {
    fail3(`no skill named ${target2} in ${library} or .claude/skills; run: node sk.mjs find ${target2}`);
  }
  const { source, skill: skill2 } = remote(target2, extra);
  const tmp = mkdtempSync6(join36(tmpdir4(), "sk-"));
  const pick = skill2 ? ["--skill", skill2] : [];
  const status = run2(["add", source, ...pick, "--copy", "-y", "-a", "claude-code"], {
    cwd: tmp,
    quiet: true
  });
  const root = join36(tmp, ".claude", "skills");
  const found = existsSync37(root) ? readdirSync15(root).filter((n3) => existsSync37(join36(root, n3, "SKILL.md"))) : [];
  if (status !== 0 || found.length === 0) {
    fail3(`could not fetch ${skill2 ?? "a skill"} from ${source}; use: node sk.mjs use ${target2} ${extra.join(" ")} --out`);
  }
  if (skill2) return join36(root, skill2);
  if (found.length > 1) {
    fail3(`${source} has ${found.length} skills: ${found.join(", ")}. Pick one: ${source} --skill <name>`);
  }
  return join36(root, found[0]);
}
function link(target2, extra) {
  target2 = alias(target2);
  if (!target2) fail3("link needs a skill name, owner/repo@skill, or a repo URL with --skill");
  const dir = resolveDir(target2, extra);
  const name = folderName(dir.split(/[\\/]/).pop());
  const path = join36(claudeSkills, name);
  if (existsSync37(path) && !isOurs(path)) {
    fail3(`${path} already exists; not replacing it. Load that one, or use: node sk.mjs use ${target2} --out`);
  }
  mkdirSync25(claudeSkills, { recursive: true });
  const staged2 = mkdtempSync6(join36(claudeSkills, `.${name}.sk-`));
  writeFileSync20(join36(staged2, MARK3), JSON.stringify(owner(dir)));
  cpSync4(dir, staged2, { recursive: true, dereference: true });
  const skillFile = join36(staged2, "SKILL.md");
  const text2 = readFileSync37(skillFile, "utf8");
  const invocable = modelInvocable(text2);
  if (invocable !== text2) writeFileSync20(skillFile, invocable);
  rmSync22(path, { recursive: true, force: true });
  renameSync15(staged2, path);
  const fetched = fetchedRoot(dir);
  if (fetched) rmSync22(fetched, { recursive: true, force: true });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2e3);
  console.log(`Linked ${name} from ${dir}`);
  if (invocable !== text2) console.log("Removed disable-model-invocation from the copy, so the Skill tool takes it");
  console.log(`Call the Skill tool with "${name}", then run: node "${cliPath}" unlink ${name}`);
  return 0;
}
function modelInvocable(text2) {
  const fm = /^---\r?\n[\s\S]*?\r?\n---/.exec(text2)?.[0];
  if (!fm) return text2;
  return fm.replace(/^disable-model-invocation:.*\r?\n/m, "") + text2.slice(fm.length);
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
  return existsSync37(join36(path, MARK3));
}
function readMark2(path) {
  try {
    return JSON.parse(readFileSync37(join36(path, MARK3), "utf8"));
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
  const parts = relative15(tmpdir4(), dir).split(sep8);
  const fetched = parts.length === 4 && /^sk-/.test(parts[0]) && parts[1] === ".claude" && parts[2] === "skills";
  return fetched ? join36(tmpdir4(), parts[0]) : void 0;
}
function unlink(given) {
  if (!given) fail3("unlink needs a skill name");
  const name = isOurs(join36(claudeSkills, given)) ? given : folderName(given);
  const path = join36(claudeSkills, name);
  if (!isOurs(path)) fail3(`${path} was not made by sk link; leaving it alone`);
  rmSync22(join36(path, "SKILL.md"), { force: true });
  const rest2 = readdirSync15(path).filter((n3) => n3 !== MARK3);
  if (rest2.length === 0) rmSync22(path, { recursive: true, force: true });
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
      const event = JSON.parse(readFileSync37(0, "utf8"));
      if (event.hook_event_name === "SessionEnd") ending = event.session_id;
    } catch {
    }
  }
  const hi = flags2.indexOf("--hours");
  const hours = hi === -1 ? 1 : Number(flags2[hi + 1]);
  if (!Number.isFinite(hours) || hours < 0) fail3("--hours needs a number of hours, 0 or more");
  const dry = flags2.includes("--dry-run");
  const tmp = tmpdir4();
  const cutoff = Date.now() - hours * 36e5;
  const verb = dry ? "would remove" : "removed";
  let links = 0;
  if (existsSync37(claudeSkills)) {
    for (const entry4 of readdirSync15(claudeSkills)) {
      const path = join36(claudeSkills, entry4);
      if (!isOurs(path)) continue;
      const { pid, session } = readMark2(path);
      const ended = ending !== void 0 && session === ending;
      if (!ended && (pid ? alive(pid) : statSync24(join36(path, MARK3)).mtimeMs > cutoff)) {
        say(`kept ${path}${pid ? ` (session ${pid} running)` : ""}`);
        continue;
      }
      if (!dry) rmSync22(path, { recursive: true, force: true });
      say(`${verb} ${path}`);
      links++;
    }
  }
  let dirs = 0;
  for (const entry4 of ending === void 0 ? readdirSync15(tmp) : []) {
    if (!/^(sk-|skills-use-)/.test(entry4)) continue;
    const path = join36(tmp, entry4);
    let st;
    try {
      st = statSync24(path);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.mtimeMs > cutoff) continue;
    if (!dry) rmSync22(path, { recursive: true, force: true });
    dirs++;
  }
  say(`${verb} ${dirs} temp folder(s) older than ${hours}h from ${tmp} and ${links} linked skill folder(s)`);
  return 0;
}
var args, helpTopic, forwarded, optionIndex, runner, ri, oi, out, command2, rest, claudeSkills, SKILLS_CLI, RUNNER_TIMEOUT, MARK3;
var init_cli = __esm({
  async "src/cli.mjs"() {
    "use strict";
    init_cli_help();
    init_distribution();
    init_library();
    init_sources();
    init_source();
    init_skill();
    init_skill_fetch();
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
    if (Object.hasOwn(AGENTS2, process.argv[2])) await launch(process.argv[2], process.argv.slice(3));
    args = process.argv.slice(2);
    helpTopic = helpRequest(args);
    forwarded = args[0] === "run" || args[0] === "codemode" && args[1] === "run";
    optionIndex = (flag) => {
      const at2 = args.indexOf(flag), end = forwarded ? args.indexOf("--") : -1;
      return end >= 0 && at2 > end ? -1 : at2;
    };
    runner = process.env.SK_RUNNER || "npx";
    ri = optionIndex("--runner");
    if (ri !== -1) {
      runner = args[ri + 1] || runner;
      args.splice(ri, 2);
    }
    oi = optionIndex("--out");
    out = oi !== -1;
    if (out) args.splice(oi, 1);
    [command2, ...rest] = args;
    claudeSkills = join36(agentHomes().claude, "skills");
    SKILLS_CLI = "skills@1.9.0";
    RUNNER_TIMEOUT = Number(process.env.SK_RUNNER_TIMEOUT) || 9e4;
    MARK3 = ".sk-link";
    switch (helpTopic === void 0 ? command2 : "help") {
      case "help": {
        const page = helpPage(helpTopic);
        if (!page) fail3("unknown help topic " + helpTopic + ". Run sk help all for the command list.");
        console.log(page);
        break;
      }
      case "find": {
        try {
          const { search: search2 } = await Promise.resolve().then(() => (init_find(), find_exports));
          const { registry, words } = await search2(rest);
          if (registry) {
            console.log("\nRegistry (skills.sh):");
            process.exitCode = await skills("find", ...words);
          }
        } catch (e) {
          fail3(e.message);
        }
        break;
      }
      case "use":
        try {
          process.exitCode = await use(rest[0], rest.slice(1));
        } catch (error) {
          fail3(error.message);
        }
        break;
      case "link":
        process.exit(link(rest[0], rest.slice(1)));
      case "unlink":
        process.exit(unlink(rest[0]));
      case "prune":
        process.exit(prune(rest));
      case "index":
        process.exit(index(rest));
      case "init":
        try {
          process.exitCode = init(rest);
        } catch (error) {
          fail3(error.message);
        }
        break;
      case "add": {
        if (rest.some((arg) => ["--tool", "--script", "--cli"].includes(arg))) {
          const { codeMode: codeMode2 } = await Promise.resolve().then(() => (init_codemode(), codemode_exports));
          process.exitCode = await codeMode2("codemode", ["add", ...rest]);
          break;
        }
        try {
          process.exitCode = await add(rest);
        } catch (error) {
          fail3(error.message, error instanceof Refusal ? 1 : 2);
        }
        break;
      }
      case "outdated":
        try {
          process.exitCode = await outdated(rest);
        } catch (error) {
          fail3(error.message);
        }
        break;
      case "remove":
        process.exit(remove2(rest));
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
      case "update":
        if (rest[0] && !rest[0].startsWith("-")) {
          try {
            process.exitCode = await add(["--update", ...rest]);
          } catch (error) {
            fail3(error.message, error instanceof Refusal ? 1 : 2);
          }
          break;
        }
      // With no skill name, update refreshes the installed setup.
      case "setup":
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
            const { setup: setup2 } = await Promise.resolve().then(() => (init_setup(), setup_exports));
            process.exitCode = await setup2(command2, rest, async () => {
              const { codePolicies: codePolicies2 } = await Promise.resolve().then(() => (init_manifest_layers(), manifest_layers_exports));
              const { npmEntry: npmEntry2 } = await Promise.resolve().then(() => (init_npm_server(), npm_server_exports));
              for (const policy of codePolicies2().values()) if (policy.npm) npmEntry2(policy.npm);
            });
          }
        } catch (error) {
          fail3(error.message);
        }
        break;
      }
      case "hook":
        if (rest[0] === "opencode" && rest[1] === "--stream") {
          const { createInterface: createInterface6 } = await import("node:readline");
          await openCodeStream(createInterface6({ input: process.stdin, crlfDelay: Infinity }));
          break;
        }
        process.exit(hook(rest[0]));
      case "skill":
        process.exitCode = skill(rest);
        break;
      case "mcp":
        mcp(rest);
        break;
      default:
        if (command2) fail3(`unknown command ${command2}. Run sk help all for the command list.`);
        fail3(helpPage(""));
    }
  }
});

// src/sk.ts
if (Number.parseInt(process.versions.node, 10) < 24) {
  console.error(`sk: Node.js 24 or later is required (running ${process.version})`);
  process.exit(2);
}
if (process.send && process.argv[2] === "--sk-task-worker") {
  const { runWorker: runWorker2 } = await Promise.resolve().then(() => (init_task_deadline(), task_deadline_exports));
  process.once("message", async (invocation) => {
    const controller = new AbortController();
    process.once("message", () => controller.abort(Error("task deadline exceeded")));
    try {
      await runWorker2(invocation, controller.signal);
    } catch (error) {
      process.send({ error: error instanceof Error ? error.message : String(error) });
      process.exitCode = 2;
    } finally {
      process.disconnect();
    }
  });
} else await init_cli().then(() => cli_exports);
/*! Bundled yaml license
Copyright Eemeli Aro <eemeli@gmail.com>

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/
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
src/vendor/skills-LICENSE
MIT License

Copyright (c) 2026 Vercel, Inc.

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
node_modules/@clack/prompts/LICENSE
MIT License

MIT License Copyright (c) 2025-Present [Bombshell contributors](https://bomb.sh/team)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
node_modules/@clack/core/LICENSE
MIT License

MIT License Copyright (c) 2025-Present [Bombshell contributors](https://bomb.sh/team)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
node_modules/sisteransi/license
MIT License

Copyright (c) 2018 Terkel Gjervig Nielsen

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
node_modules/fast-string-width/license
The MIT License (MIT)

Copyright (c) 2024-present Fabio Spampinato

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
node_modules/fast-string-truncated-width/license
The MIT License (MIT)

Copyright (c) 2024-present Fabio Spampinato

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
node_modules/fast-wrap-ansi/LICENSE
MIT License

Copyright (c) 2025 James Garbutt

Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com)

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
node_modules/picocolors/LICENSE
ISC License

Copyright (c) 2021-2024 Oleksii Raspopov, Kostiantyn Denysov, Anton Verinov

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/
