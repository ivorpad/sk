import { isDeepStrictEqual } from "node:util";
import { appliedServers, hasPorter, taskSources, taskServers } from "./codemode-config.mjs";
import type { CodePolicy } from "./manifest-layers.ts";
import type { ServerEntry } from "./mcp-client.ts";
import { toolReference } from "./composition.ts";

import { npmEntry } from "./npm-server.ts";
export { npmEntry };

// A plain stdio registration can use one SDK connection for the task. Reading
// the original MCP schema also preserves the server's readOnlyHint annotation.
function nativeStdio(entry: ServerEntry) {
  const fields = new Set([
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
    "description",
  ]);
  return (
    typeof entry.command === "string" &&
    (!entry.type || entry.type === "stdio") &&
    (!entry.transport || entry.transport === "stdio") &&
    Object.keys(entry).every((key) => fields.has(key))
  );
}

// Resolve an exact reference again at run time, keeping transport details in the source config.
export function toolResolver(policies: Map<string, CodePolicy>) {
  const withPorter = hasPorter();
  const configs = new Map<string, Map<string, ServerEntry>>();
  function from(scope: string) {
    if (!configs.has(scope)) configs.set(scope, taskServers(scope, withPorter));
    return configs.get(scope)!;
  }
  return (ref: string) => {
    const { source, server, tool } = toolReference(ref);
    const pin = source === "all" ? policies.get(server)?.npm : undefined;
    if (pin) return { entry: npmEntry(pin), native: true, reference: ref };
    const matches = (source === "all" ? taskSources() : [source]).flatMap((s) => {
      const entry = from(s).get(server);
      return entry ? [{ entry, source: s, ref: s + ":" + server + "." + tool }] : [];
    });
    if (!matches.length) {
      const archived = appliedServers(source).get(server);
      if (archived) return { entry: archived as ServerEntry, native: !withPorter || nativeStdio(archived as ServerEntry), reference: ref };
    }
    if (!matches.length) throw Error("unknown MCP server " + (source === "all" ? server : source + ":" + server));
    if (matches.some((m) => !isDeepStrictEqual(m.entry, matches[0].entry)))
      throw Error(`multiple registrations for ${ref}; specify ${matches.map((m) => m.ref).join(" or ")}`);
    return { entry: matches[0].entry, native: !withPorter || nativeStdio(matches[0].entry), reference: matches[0].ref };
  };
}
