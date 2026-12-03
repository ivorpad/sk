// Where a Code Mode task's tools come from: a registered MCP server, a tool
// found across them, or an npm package pinned to an exact version.
import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Choice, taskPicker } from "./task-picker.ts";
import { npmExecutables } from "./npm-server.ts";
import { allowed, npmEntry, registrationPolicy } from "./mcp-registrations.ts";
import { toolReference } from "./composition.ts";
import { taskRegistrations, taskServers, taskSources, porterChosen } from "./codemode-config.ts";
import { validMcpName, validPackage, validVersion, type CodePolicy, type NpmPin } from "./manifest-layers.ts";
import type { McpTool } from "./codemode-worker.ts";
import type { ServerEntry } from "./mcp-client.ts";

export type Inspect = (name: string, entry: ServerEntry, native: boolean, policy?: CodePolicy) => Promise<McpTool[]>;
type Options = ReturnType<typeof taskPicker>;

export function releases(pkg: string) {
  if (!validPackage(pkg)) throw Error("expected an npm package name such as chrome-devtools-mcp");
  const r = spawnSync("npm", ["view", pkg, "dist-tags", "versions", "--json"], {
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (r.error || r.status !== 0)
    throw Error(
      `could not read npm versions for ${pkg}: ${r.error?.message ?? "check the package name and npm registry"}`,
    );
  const metadata = JSON.parse(r.stdout);
  const latest = metadata["dist-tags"]?.latest;
  const versions = [metadata.versions].flat().filter(validVersion) as string[];
  if (!validVersion(latest) || !versions.includes(latest))
    throw Error(`npm returned no published latest version for ${pkg}`);
  const choices = [latest, ...versions.reverse().filter((v) => v !== latest)].map((value) => ({
    value,
    label: value === latest ? "latest (recommended)" : undefined,
  }));
  return { latest, choices };
}

export function sourceChoices(scope?: string): Choice[] {
  const rows = (scope ? [scope] : taskSources({ aliases: false })).flatMap((kind) =>
    [...taskServers(kind)].filter(([name]) => validMcpName(name)).map(([name, entry]) => ({ kind, name, entry })),
  );
  return rows.map(({ kind, name, entry }) => ({
    value: kind + ":" + name,
    label: rows.some((row) => row.name === name && !isDeepStrictEqual(row.entry, entry))
      ? "another " + name + " registration differs"
      : undefined,
  }));
}

// List schemas only when the user asks to search by tool. Opening the server
// picker alone must not start every installed stdio server.
export async function findTool(
  query: string,
  ui: Options,
  inspect: Inspect,
  policies: Map<string, CodePolicy>,
  exact: boolean,
) {
  if (!query.trim()) throw Error("enter a tool name to search for");
  const matches: Choice[] = [];
  const unavailable: string[] = [];
  const native = !porterChosen();
  for (const source of taskSources({ aliases: false })) {
    for (const [server, row] of taskRegistrations(source)) {
      if (!validMcpName(server)) continue;
      const policy = registrationPolicy(policies, row);
      try {
        const tools = await inspect(server, row.entry, native, policy);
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
  if (exact && !ui.tty) throw Error("specify a qualified tool: " + matches.map((m) => m.value).join(" or "));
  return ui.choose("Choose the tool and source", matches, "Use --tool with a qualified name from this list.");
}

async function searchNpm(query: string, signal: AbortSignal) {
  const url = new URL("https://registry.npmjs.org/-/v1/search");
  url.search = new URLSearchParams({ text: query, size: "20" }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
  if (!response.ok) throw Error("npm search failed with HTTP " + response.status);
  const { objects } = (await response.json()) as {
    objects: { package: { name: string; version: string }; downloads?: { monthly?: number } }[];
  };
  return objects
    .filter((row) => validPackage(row.package.name))
    .map((row) => ({
      name: row.package.name,
      source: row.package.version,
      installs: row.downloads?.monthly,
    }));
}

export async function selectSource(
  value: string | undefined,
  ui: Options,
  task: string,
  policies: Map<string, CodePolicy>,
  inspect: Inspect,
  executable?: string,
) {
  let searchedTool: string | undefined;
  if (!value || taskSources().includes(value)) {
    ui.start();
    const scope = value;
    const choices = await ui.lookup(
      "Reading MCP servers…",
      async () => sourceChoices(scope),
      (rows) => "Found " + rows.length + " MCP servers",
    );
    if (!value)
      choices.push(
        { value: "Search tools", label: "Find a tool across configured servers" },
        { value: "npm package…", label: "Pin a package to an exact version" },
      );
    value = await ui.choose(
      value ? value + " servers" : "Where do " + task + "'s tools come from?",
      choices,
      "Supply --from <source:server> or --from <package@version>.",
    );
    if (value === "npm package…") {
      const selected = await ui.search("Search npm:", "mcp", "No packages found", searchNpm);
      if (!selected) return ui.cancel();
      value = selected.name;
    }
    if (value === "Search tools") {
      const ref = await findTool(await ui.ask("Tool name"), ui, inspect, policies, false);
      value = ref.slice(0, ref.lastIndexOf("."));
      searchedTool = toolReference(ref).tool;
    }
  }
  if (value.includes(":")) {
    if (executable) throw Error("--executable requires an npm package");
    const [kind, name, extra] = value.split(":");
    if (extra !== undefined || !taskSources().includes(kind) || !validMcpName(name))
      throw Error("invalid server source " + value);
    const registration = taskRegistrations(kind).get(name);
    if (!registration) throw Error("unknown registered server " + value);
    return { name, prefix: value + ".", entry: registration.entry as ServerEntry, registration, native: !porterChosen(), searchedTool };
  }
  const at = value.lastIndexOf("@");
  const pkg = at > 0 ? value.slice(0, at) : value;
  const exact = at > 0 ? value.slice(at + 1) : undefined;
  if (!validPackage(pkg) || (exact !== undefined && !validVersion(exact)))
    throw Error("expected package or package@exact.version");
  const version =
    exact ?? (await ui.choose("Version of " + pkg, releases(pkg).choices, "Supply --from " + pkg + "@<version>."));
  const pin: NpmPin = { package: pkg, version };
  const bins = npmExecutables(pin);
  if (!bins.length) throw Error(pkg + "@" + version + " does not publish a server executable");
  if (executable && !bins.includes(executable))
    throw Error("unknown executable " + executable + "; choose from " + bins.join(", "));
  pin.executable =
    executable ??
    (bins.includes(basename(pkg))
      ? basename(pkg)
      : bins.length === 1
        ? bins[0]
        : await ui.choose(
            "Server executable",
            bins.map((value) => ({ value })),
            "Supply --executable <name>.",
          ));
  pin.args = [];
  const name = "npm-" + task;
  if (!validMcpName(name) || (policies.has(name) && !isDeepStrictEqual(policies.get(name)?.npm, pin)))
    throw Error("server name already in use: " + name);
  return { name, prefix: name + ".", pin, entry: npmEntry(pin), native: true };
}
