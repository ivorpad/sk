import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import { discover, hasPorter } from "./codemode-config.mjs";
import { codePolicies, layerFiles, manifestLayers, validMcpName, validPackage, validVersion, type CodePolicy, type NpmPin } from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { ServerEntry } from "./mcp-client.ts";
import { manifestPath } from "./paths.ts";
import { applyWorkflowMenus, planWorkflowMenus } from "./workflow-menus.ts";

type Inspect = (name: string, entry: ServerEntry, native: boolean) => Promise<McpTool[]>;
type Choice = { value: string; label?: string };
type Options = ReturnType<typeof picker>;
const usage = "sk codemode add [mcporter | discovered | [npx] <package>] or sk codemode update [package or workflow] [--check]";
const read = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : undefined;

export function npmEntry(pin: NpmPin): ServerEntry {
  return { command: "npx", args: ["--yes", `${pin.package}@${pin.version}`] };
}

function picker() {
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: !!process.stdin.isTTY });
  const lines = rl[Symbol.asyncIterator]();
  rl.on("SIGINT", () => rl.close());
  async function ask(prompt: string, fallback = "") {
    process.stderr.write(prompt + (fallback ? ` [${fallback}]` : "") + " > ");
    const line = await lines.next();
    if (line.done) throw Error("selection cancelled");
    return line.value.trim() || fallback;
  }
  async function choose(title: string, choices: Choice[]) {
    if (!choices.length) throw Error(`no available choices for ${title}`);
    let shown = choices, offset = 0;
    for (;;) {
      console.error(title);
      for (const [i, item] of shown.slice(offset, offset + 12).entries()) {
        console.error(`  ${offset + i + 1}. ${item.value}${item.label ? "  " + item.label : ""}`);
      }
      const more = shown.length > 12 ? ", + for next page" : "";
      const answer = await ask("Number, name or search" + more, String(offset + 1));
      if (answer === "+" && shown.length > 12) { offset = offset + 12 < shown.length ? offset + 12 : 0; continue; }
      const exact = choices.find(c => c.value === answer);
      if (exact) return exact.value;
      if (/^\d+$/.test(answer) && shown[Number(answer) - 1]) return shown[Number(answer) - 1].value;
      const found = choices.filter(c => c.value.toLowerCase().includes(answer.toLowerCase()));
      if (found.length === 1) return found[0].value;
      if (!found.length) console.error("No matches. Try another name.");
      shown = found.length ? found : choices;
      offset = 0;
    }
  }
  return { ask, choose, close: () => rl.close() };
}

function releases(pkg: string) {
  if (!validPackage(pkg)) throw Error("expected an npm package name such as chrome-devtools-mcp");
  const r = spawnSync("npm", ["view", pkg, "dist-tags", "versions", "--json"], {
    encoding: "utf8", timeout: 30_000, maxBuffer: 8 * 1024 * 1024,
  });
  if (r.error || r.status !== 0) throw Error(`could not read npm versions for ${pkg}: ${r.error?.message ?? "check the package name and npm registry"}`);
  const metadata = JSON.parse(r.stdout);
  const latest = metadata["dist-tags"]?.latest;
  const versions = [metadata.versions].flat().filter(validVersion) as string[];
  if (!validVersion(latest) || !versions.includes(latest)) throw Error(`npm returned no published latest version for ${pkg}`);
  const choices = [latest, ...versions.reverse().filter(v => v !== latest)].map(value => ({
    value, label: value === latest ? "latest (recommended)" : undefined,
  }));
  return { latest, choices };
}

function destination() {
  const files = layerFiles();
  return files.find(([scope, path]) => scope === "directory" && existsSync(path))?.[1]
    ?? files.find(([scope]) => scope === "repository")?.[1] ?? manifestPath();
}

function commitManifest(file: string, previous: string | undefined, value: object) {
  mkdirSync(dirname(file), { recursive: true });
  const target = existsSync(file) ? realpathSync(file) : file;
  const tmp = target + "." + randomUUID() + ".tmp", lock = target + ".codemode-lock";
  mkdirSync(lock, { mode: 0o700 });
  try {
    if (read(file) !== previous) throw Error(`manifest changed during the picker, retry: ${file}`);
    const layers = layerFiles().filter(([, path]) => path === file || existsSync(path))
      .map(([name, path]) => ({ name, file: path, value: path === file ? value : JSON.parse(readFileSync(path, "utf8")) }));
    codePolicies(layers);
    const agents = layers.find(l => l.name === "user")?.value.agents;
    const plans = planWorkflowMenus(manifestPath(), agents, false, layers);
    writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", { mode: previous === undefined ? 0o600 : statSync(file).mode, flag: "wx" });
    renameSync(tmp, target);
    try { applyWorkflowMenus(plans, false); }
    catch (error) { throw Error(`saved ${file}; run sk sync to finish updating pickers: ${error}`); }
  } finally {
    rmSync(tmp, { force: true });
    rmSync(lock, { recursive: true, force: true });
  }
}

function pinnedLayers() {
  return manifestLayers().flatMap(layer => [...codePolicies([layer])].flatMap(([name, p]) =>
    p.npm ? [{ file: layer.file, name, pin: p.npm }] : []));
}

async function update(args: string[], ui: Options, inspect: Inspect, policies: Map<string, CodePolicy>) {
  const check = args.includes("--check"), names = args.filter(arg => arg !== "--check");
  if (names.length > 1 || names[0]?.startsWith("-")) throw Error(usage);
  const pins = pinnedLayers().filter(p => !names.length || [p.name, p.pin.package].includes(names[0]) || policies.get(p.name)?.workflows?.has(names[0]));
  if (!pins.length) {
    if (names.length) throw Error(`no saved npm package named ${names[0]}`);
    console.log("No saved npm packages."); return;
  }
  if (check) {
    for (const { pin } of pins) {
      const { latest } = releases(pin.package);
      console.log(`${pin.package}  ${pin.version}  ${pin.version === latest ? "up to date" : "latest " + latest}`);
    }
    return;
  }
  const selected = pins.length === 1 ? pins[0] : pins[Number(await ui.choose("Update a package", pins.map((p, i) =>
    ({ value: String(i + 1), label: `${p.pin.package}@${p.pin.version}  ${p.file}` })))) - 1];
  const { file, name, pin } = selected;
  const previous = read(file), manifest = JSON.parse(previous!);
  if (!isDeepStrictEqual(manifest.codeMode?.[name]?.npm, pin)) throw Error("npm pin changed during selection; retry the update");
  const { latest, choices } = releases(pin.package);
  if (latest === pin.version) { console.log(`${pin.package}@${latest} is up to date.`); return; }
  const version = await ui.choose(`${pin.package} (installed ${pin.version})`, choices);
  if (version === pin.version) { console.log(`Keeping ${pin.package}@${version}.`); return; }
  const next = { package: pin.package, version };
  const to = await inspect(name, npmEntry(next), true);
  const policy = policies.get(name)!;
  const expected = new Set([...(policy.allow ?? []), ...[...policy.workflows?.values() ?? []].flatMap(w => w.tool ? [w.tool] : [])]);
  const missing = [...expected].filter(tool => !to.some(t => t.name === tool));
  if (missing.length) throw Error(`${pin.package}@${version} is missing ${missing.join(", ")}; kept ${pin.version}`);
  const old = await inspect(name, npmEntry(pin), true);
  const changed = to.filter(t => expected.has(t.name) && !isDeepStrictEqual(
    old.find(o => o.name === t.name)?.inputSchema, t.inputSchema));
  if (changed.length) {
    console.error("Changed input schemas: " + changed.map(t => t.name).join(", "));
    if ((await ui.choose("Apply this update?", [{ value: "keep" }, { value: "update" }])) === "keep") return;
  }
  manifest.codeMode[name].npm = next;
  commitManifest(file, previous, manifest);
  console.log(`Updated ${pin.package} from ${pin.version} to ${version}.`);
}

export async function author(args: string[], policies: Map<string, CodePolicy>, inspect: Inspect) {
  const ui = picker();
  try {
    if (args[0] === "update") { await update(args.slice(1), ui, inspect, policies); return 0; }
    if (args.length > 3 || args.length === 3 && args[1] !== "npx") throw Error(usage);
    const source = args[1] ?? await ui.choose("Add from", [
      { value: "npx", label: "npm package" }, { value: "mcporter", label: "configured servers" },
      { value: "discovered", label: "harness registrations" },
    ]);
    let name: string, pin: NpmPin | undefined, entry: ServerEntry, native = true, file = destination();
    if (source === "mcporter" || source === "discovered") {
      const withPorter = hasPorter();
      const { servers } = discover(source === "mcporter" ? source : "harness", withPorter);
      name = await ui.choose(source === "mcporter" ? "mcporter servers" : "Discovered servers",
        [...servers.keys()].filter(validMcpName).sort().map(value => ({ value })));
      entry = servers.get(name);
      const effective = discover("all", withPorter).servers.get(name);
      if (policies.get(name)?.npm || !isDeepStrictEqual(entry, effective))
        throw Error(`another registration shadows ${name}; give the servers distinct names`);
      native = !withPorter;
    } else {
      const pkg = source === "npx" ? args[2] ?? await ui.ask("npm package") : source;
      if (!validPackage(pkg)) throw Error(usage);
      const existing = pinnedLayers().filter(p => p.pin.package === pkg);
      if (existing.length > 1) throw Error(`${pkg} is declared in multiple manifests; select a single scope first`);
      name = existing[0]?.name ?? "npm-" + pkg.replace(/[^a-z0-9-]+/g, "-").replace(/^-/, "");
      if (!validMcpName(name)) throw Error(`package name is too long for an MCP server id: ${pkg}`);
      if (!existing.length && policies.has(name)) throw Error(`server ${name} is already configured`);
      pin = existing[0]?.pin ?? { package: pkg, version: await ui.choose(`Version of ${pkg}`, releases(pkg).choices) };
      file = existing[0]?.file ?? file;
      entry = npmEntry(pin);
      console.error(`Reading tools from ${pkg}@${pin.version}…`);
    }
    const previous = read(file);
    const manifest = JSON.parse(previous ?? "{}");
    const saved = manifest.codeMode?.[name]?.npm;
    if (saved && !isDeepStrictEqual(saved, pin)) throw Error("npm pin changed during selection; retry the add");
    const policy = policies.get(name);
    const tools = (await inspect(name, entry, native)).filter(t => !policy?.deny.includes(t.name)
      && (!policy?.allow || policy.allow.includes(t.name)));
    const tool = await ui.choose("Choose a tool", tools.map(t => ({ value: t.name, label: t.description?.split("\n")[0]?.slice(0, 84) })));
    const id = await ui.ask("Workflow name", tool.toLowerCase().replaceAll("_", "-"));
    if (!validMcpName(id)) throw Error("invalid workflow name");
    const prior = policy?.workflows?.get(id);
    if (prior && prior.tool !== tool) throw Error(`workflow ${name}.${id} already exists`);
    const config = Object.hasOwn(manifest.codeMode ?? {}, name) ? manifest.codeMode[name] : {};
    if (pin) config.npm = pin;
    if (!Object.hasOwn(config.workflows ?? {}, id)) {
      const description = tools.find(t => t.name === tool)?.description?.split("\n")[0] || `Run ${name}.${tool}.`;
      config.workflows = { ...config.workflows, [id]: { tool, description } };
    }
    manifest.codeMode = { ...manifest.codeMode, [name]: config };
    commitManifest(file, previous, manifest);
    const sameName = [...policies].some(([server, p]) => server !== name && p.workflows?.has(id));
    console.log(`Saved ${name}.${id} in ${file}\nRun: sk codemode run ${sameName ? name + " " : ""}${id}`);
    return 0;
  } finally { ui.close(); }
}
