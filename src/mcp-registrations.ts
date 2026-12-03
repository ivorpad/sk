import { isDeepStrictEqual } from "node:util";
import { configurationInventory, porterChosen, taskSources, taskRegistrations } from "./codemode-config.ts";
import { appliedRegistrations } from "./codemode-apply.ts";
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

type Registration = { name: string; entry: ServerEntry; source: string; profile?: string };

export function registrationPolicy(policies: Map<string, CodePolicy>, row: Registration) {
  const base = policies.get(row.name);
  let allow = base?.allow;
  const deny = new Set(base?.deny);
  let restricted = false;
  let tokenCommand = base?.tokenCommand;
  for (const source of new Set([row.source, row.profile])) {
    const policy = source && policies.get(source + ":" + row.name);
    if (!policy) continue;
    restricted = true;
    if (policy.tokenCommand) tokenCommand = policy.tokenCommand;
    const permitted = policy.allow;
    if (permitted) allow = allow?.filter(tool => permitted.includes(tool)) ?? permitted;
    for (const tool of policy.deny) deny.add(tool);
  }
  return restricted ? { output: "file" as const, ...base, allow, deny: [...deny], ...(tokenCommand && { tokenCommand }) } : base;
}

export const allowed = (policy: CodePolicy | undefined, tool: string) =>
  !policy?.deny.includes(tool) && (!policy?.allow || policy.allow.includes(tool));

// Resolve an exact reference again at run time, keeping transport details in the source config.
export function toolResolver(policies: Map<string, CodePolicy>, localBindings = false) {
  const withPorter = porterChosen();
  const configs = new Map<string, Map<string, Registration>>();
  function from(scope: string) {
    if (!configs.has(scope)) configs.set(scope, taskRegistrations(scope));
    return configs.get(scope) ?? new Map<string, Registration>();
  }
  return (ref: string) => {
    const { source, server, tool } = toolReference(ref);
    const pin = source === "all" ? policies.get(server)?.npm : undefined;
    if (pin) return { entry: npmEntry(pin), native: true, reference: ref, policy: policies.get(server) };
    let matches: {row: Registration; ref: string}[];
    if (localBindings) {
      const inventory = configurationInventory({ project: true, nativeOnly: true });
      const rows = inventory.registrations.filter(row => row.name === server &&
        (source === "all" || row.source === source || row.profile === source));
      const managed = new Set(rows.filter(row => row.scope === "managed").map(row => row.source));
      const active: Registration[] = rows.filter(row => row.scope === "managed" || !managed.has(row.source));
      for (const archived of appliedRegistrations(source).values()) {
        if (archived.name === server && !active.some(row => row.source === archived.source)) active.push(archived);
      }
      matches = active.map(row => ({ row, ref: row.profile + ":" + server + "." + tool }));
      if (!matches.length && inventory.warnings.length) throw Error("could not verify MCP registration " + server);
    } else matches = (source === "all" ? taskSources() : [source]).flatMap((s) => {
      const row = from(s).get(server);
      return row ? [{ row, ref: s + ":" + server + "." + tool }] : [];
    });
    if (!matches.length) {
      const archived = appliedRegistrations(source).get(server);
      if (archived) return { entry: archived.entry, native: !withPorter || nativeStdio(archived.entry), reference: ref, policy: registrationPolicy(policies, archived) };
    }
    if (!matches.length) throw Error("unknown MCP server " + (source === "all" ? server : source + ":" + server));
    if (matches.some((m) => !isDeepStrictEqual(m.row.entry, matches[0].row.entry)))
      throw Error(`multiple registrations for ${ref}; specify ${matches.map((m) => m.ref).join(" or ")}`);
    const { row, ref: reference } = matches[0];
    return { entry: row.entry, native: !withPorter || nativeStdio(row.entry), reference, policy: registrationPolicy(policies, row) };
  };
}
