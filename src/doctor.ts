import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import { detected, tested } from "./setup.ts";
import { stateDir, agentHomes, type AgentTarget } from "./paths.ts";
import { readState } from "./state.ts";
import { nativeName, real } from "./menu-files.ts";
import { matches } from "./skill-names.ts";
import { catalog, type CatalogSkill } from "./sources.ts";
import { codexLabel, folder, menuLabel, openCodeKey, openCodeMenu, piPromptId } from "./menu.ts";
import { readUsage } from "./stats.ts";
import { discoveryReport } from "./mcp-inventory.ts";
import { recording } from "./telemetry-config.ts";
import { hasHooks, hookInstalled } from "./hook-install.ts";
import type { AgentName } from "./paths.ts";

type UsageRow = { event?: string; skill?: string; via?: string };
type Send = (message: object) => boolean;
type Conversation = (send: Send, msg?: { id?: unknown }) => boolean;

async function native(bin: string, args: string[], conversation?: Conversation, env = process.env) {
  const child = spawn(bin, args, { env, stdio: ["pipe", "pipe", "ignore"] });
  const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
  const messages: string[] = [];
  const send = (message: object) => child.stdin.write(JSON.stringify(message) + "\n");
  child.stdin.on("error", () => {});
  const lines = createInterface({ input: child.stdout });
  const done = new Promise((res, rej) => {
    child.on("error", rej);
    child.on("close", res);
  });
  try {
    conversation?.(send);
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
        if (conversation(send, m)) {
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
// A standalone command-list request can arrive before OpenCode has loaded a
// location's plugins. Create a probe session and query the same private server.
const realOf = (path: string) => {
  try { return realpathSync(path); } catch { return path; }
};
// `copilot skill list --json`: what Copilot loaded, without starting a session.
async function copilotSkills(bin: string) {
  const child = spawn(bin, ["skill", "list", "--json"], { env: { ...process.env, COPILOT_AUTO_UPDATE: "false" }, stdio: ["ignore", "pipe", "ignore"] });
  const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  try {
    await new Promise((res, rej) => { child.on("error", rej); child.on("close", res); });
  } finally {
    clearTimeout(timer);
  }
  return out;
}
// OpenCode's own list of skills, which feeds its @ menu, from a private server.
async function openCodeSkills(bin: string, expected: string) {
  const env = { ...process.env, OPENCODE_PASSWORD: randomBytes(32).toString("hex") };
  const child = spawn(bin, ["serve", "--stdio", "--hostname", "127.0.0.1", "--port", "0"], {
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
  const lines = createInterface({ input: child.stdout });
  let session: string | undefined, remote: string | undefined;
  const api = (...args: string[]) => remote === undefined ? Promise.reject(Error("OpenCode server address unknown")) : native(bin, ["api", "--server", remote, ...args], undefined, env);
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
      remote = url.origin;
      session = JSON.parse(
        await api(
          "session.create",
          "--data",
          JSON.stringify({ title: "sk doctor", location: { directory: process.cwd() } }),
        ),
      ).data?.id;
      if (!session) throw Error("OpenCode did not open the probe session");
      for (let attempt = 0; attempt < 8; attempt++) {
        const list = await api("skill.list");
        if (list.includes(JSON.stringify(expected)) || attempt === 7) return list;
        await new Promise((resolve) => setTimeout(resolve, 250));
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
// Paths a hook or Claude's sk server runs that are gone (a Node upgrade, sk
// reinstalled at another prefix): every agent calling them fails quietly.
function deadCommands(targets: { agent: string; id: string; dir: string }[] | undefined) {
  const files = (targets ?? []).flatMap(({ agent, id, dir }) =>
    agent === "claude" ? [join(dir, "settings.json"), id === "default" ? join(homedir(), ".claude.json") : join(dir, ".claude.json")]
      : agent === "opencode" ? [join(dir, "plugins", "sk-telemetry.js")]
      : agent === "copilot" || agent === "grok" ? [join(dir, "hooks", "sk.json")]
      : [join(dir, "hooks.json")]);
  const gone = new Set<string>();
  for (const file of files) {
    let text: string;
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    for (const m of text.matchAll(/(\/[^\s"'\\]*?\/(?:sk\.js|bin\/node))(?=["'\s\\])/g)) if (!existsSync(m[1])) gone.add(m[1]);
  }
  return [...gone];
}
async function menu(agent: string, bin: string, s: CatalogSkill | undefined, rows: UsageRow[]): Promise<{ ok: boolean; detail: string; pending?: boolean }> {
  if (!s) return { ok: false, detail: "library is empty" };
  if (agent === "claude") {
    const log = await native(bin, [
      "-p",
      "--verbose",
      "--no-session-persistence",
      "--output-format",
      "stream-json",
      "--",
      "/context",
    ]);
    const init = log
      .split("\n")
      .map((x) => {
        try {
          return JSON.parse(x);
        } catch {
          return {};
        }
      })
      .find((x) => x.subtype === "init");
    // sk's MCP server, registered as sk: the prompt is mcp__sk__<group>:<name>, shown as /sk:<group>:<name>.
    const name = menuLabel(s);
    const listed = init?.slash_commands?.includes("mcp__sk__" + name);
    return { ok: !!listed, detail: listed ? "Claude session command /sk:" + name + " (MCP)" : "Claude session command list" };
  }
  if (agent === "codex") {
    const result = await native(bin, ["app-server", "--stdio"], (send, msg) => {
      if (!msg)
        send({
          method: "initialize",
          id: 1,
          params: {
            clientInfo: { name: "sk", version: "1" },
            capabilities: { experimentalApi: true },
          },
        });
      if (msg?.id === 1) {
        send({ method: "initialized" });
        send({
          id: 2,
          method: "skills/list",
          params: { cwds: [process.cwd()], forceReload: true },
        });
      }
      return msg?.id === 2;
    });
    const lists =
      result
        .split("\n")
        .map((s) => {
          try {
            return JSON.parse(s);
          } catch {
            return {};
          }
        })
        .find((m) => m.id === 2)?.result?.data ?? [];
    const name = codexLabel(agentHomes().codex, s);
    const entries: { name: string; path?: string }[] = lists.flatMap((list: { skills?: { name: string; path?: string }[] }) => list.skills ?? []);
    const plugin = name.split(":")[0];
    const inPlugin = entries.some(k => [name, name.slice(plugin.length + 1)].includes(k.name) && k.path?.includes("/plugins/cache/sk/" + plugin + "/"));
    if (inPlugin) return { ok: true, detail: "Codex skills/list $" + name };
    const installed = nativeName("codex", s);
    const file = real(join(agentHomes().codex, "skills", installed, "SKILL.md"));
    const expected = s.personal ? s.title || installed : installed;
    const found = entries.some(k => k.name === expected && k.path && real(k.path) === file);
    return { ok: found, detail: "Codex skills/list $" + (found ? expected : name) };
  }
  if (agent === "opencode") {
    const name = openCodeKey(s);
    const entry = join(openCodeMenu(agentHomes()).root, name, "SKILL.md");
    let found = false;
    try {
      const result = JSON.parse(await openCodeSkills(bin, name));
      const skills: { id?: string; path?: string }[] = (Array.isArray(result) ? result : result.data) ?? [];
      found = skills.some((k) => k.id === name && !!k.path && realOf(k.path) === realOf(entry));
    } catch {}
    return { ok: found, detail: "OpenCode skill.list @" + name };
  }
  if (agent === "copilot") {
    // Copilot's own list of skills, which feeds its / menu, from the folder sync wrote.
    const entry = join(agentHomes().copilot, "skills", "sk-library", folder(menuLabel(s)));
    let found = false;
    try {
      const listed: { name?: string; path?: string; enabled?: boolean }[] = JSON.parse(await copilotSkills(bin));
      found = listed.some((k) => k.name === menuLabel(s) && k.enabled !== false && !!k.path && realOf(k.path) === realOf(entry));
    } catch {}
    return { ok: found, detail: "Copilot skill list /" + menuLabel(s) };
  }
  if (agent === "grok") {
    const name = folder(menuLabel(s));
    const entry = join(agentHomes().cursor, "skills", "sk-library", name, "SKILL.md");
    const sources = [entry, s.file, join(agentHomes().grok, "skills", nativeName("grok", s), "SKILL.md")].filter(existsSync).map(realOf);
    let found: string | undefined;
    try {
      const report = JSON.parse(await native(bin, ["inspect", "--json"], undefined, { ...process.env, GROK_DISABLE_AUTOUPDATER: "1" }));
      found = report.skills?.find((skill: { name?: string; source?: { path?: string }; userInvocable?: boolean; disabled?: boolean; compatibilityStatus?: string }) => {
        const source = skill.source?.path;
        return !skill.disabled && skill.userInvocable !== false && (!skill.compatibilityStatus || skill.compatibilityStatus === "enabled") && !!source && sources.includes(realOf(source));
      })?.name;
    } catch {}
    return { ok: !!found, detail: "Grok inspect /" + (found ?? name) + (found ? " available" : " unavailable in Grok's discovered skills") };
  }
  if (agent === "pi") {
    // Pi lists the prompt templates in its folder; sync writes one per library skill.
    const name = process.platform === "win32" ? folder(menuLabel(s)) : menuLabel(s);
    const found = piPromptId(agentHomes().pi, name) === s.id;
    return { ok: found, detail: "Pi prompt template /" + name + (found ? "" : " missing; run sk sync with pi in \"agents\"") };
  }
  const installed = existsSync(join(agentHomes().cursor, "skills", "sk-library", folder(menuLabel(s)), "SKILL.md"));
  const observed = rows.some((r: UsageRow) => r.event === "skill" && r.skill === s.id && r.via === "slash");
  return {
    ok: installed && observed,
    // Written and waiting for its first pick: not a fault.
    pending: installed && !observed,
    detail: observed
      ? "Cursor slash invocation and installed picker entry"
      : !recording()
        ? "Cursor picker entry /" + folder(menuLabel(s)) + " installed; recording is off, so a pick can't be seen"
        : "open Cursor and select /" + folder(menuLabel(s)) + " to verify its picker",
  };
}
export async function doctor(args: string[]) {
  const flags = [...args],
    json = flags.includes("--json");
  if (json) flags.splice(flags.indexOf("--json"), 1);
  const discover = flags.length === 1 && ["discover", "--discover"].includes(flags[0]);
  const name = flags.length === 2 && ["skill", "--skill"].includes(flags[0]) && !flags[1].startsWith("-") ? flags[1] : undefined;
  if (flags.length && !discover && !name) throw Error("Usage: sk doctor [discover | skill <name>] [--json]");
  if (discover || (!name && !detected(false).length)) {
    const report = discoveryReport();
    if (json) console.log(JSON.stringify(report, null, 2));
    else {
      for (const agent of report.agents) {
        console.log(agent.bin ? agent.agent + " " + agent.bin.path + (agent.bin.onPath ? "" : " (off PATH)") : agent.agent + " was not found. Searched " + agent.searched.join(", "));
        for (const profile of agent.profiles) console.log("  " + profile.id + " " + profile.dir + " (" + (agent.bin ? profile.tier : "config only") + ")");
      }
      if (!report.agents.some(agent => agent.bin)) console.log("Install a supported agent, for example npm i -g @openai/codex, then run sk setup.");
      console.log("mcporter " + report.mcporter.state + ": " + report.mcporter.reason);
      for (const server of report.mcp) console.log(server.name + " " + server.defs.map(def => def.registration + ":" + server.name).join(", ") + (server.conflict ? " (conflicting definitions)" : ""));
      for (const profile of report.windowsProfiles) console.log(profile.dir + ": " + profile.reason + " (read-only)");
      for (const warning of report.warnings) console.log(warning.file + ": " + warning.problem);
    }
    return discover ? 0 : 1;
  }
  const stored = readState("setup");
  const setupReceipt: { installedAt?: string; names?: unknown; targets?: AgentTarget[] } | null = stored && typeof stored === "object" ? stored : null;
  const since = setupReceipt?.installedAt ?? null;
  // The agents setup was given; an agent installed but left out has no menu to check.
  const setUp = Array.isArray(setupReceipt?.names) ? setupReceipt.names : null;
  const all = catalog(),
    s = name ? matches(all, name, undefined, undefined, false)[0]?.skill : all[0];
  if (name && !s) throw Error("No local library skill named " + name);
  const { rows } = await readUsage(undefined, new Date(Date.now() - 86400000));
  const reports = await Promise.all(
    detected().filter(({ agent }) => !setUp || setUp.includes(agent)).map(async ({ agent, bin, version }) => {
      const events = rows.filter(
        (r) =>
          r.agent === agent &&
          (!since || Date.parse(r.ts) >= Date.parse(since)) &&
          Date.now() - Date.parse(r.ts) < 86400000 &&
          r.session,
      );
      let route;
      try {
        route = await menu(agent, bin, s, events);
      } catch {
        route = { ok: false, detail: "native menu query failed" };
      }
      const hook = rows
        .filter(
          (r) =>
            r.agent === agent &&
            r.session &&
            (!since || Date.parse(r.ts) >= Date.parse(since)) &&
            Date.now() - Date.parse(r.ts) < 86400000,
        )
        .filter((r) => r.event === "session-start" || r.event === "skill")
        .at(-1);
      return {
        agent,
        version,
        tested: tested[agent] === version,
        skill: s?.id ?? null,
        menu: route,
        // With recording off no hook run leaves a record: what can be checked is that sk's hook is in place.
        hook: { ok: !!hook, lastEvent: hook?.ts ?? null, ...(!recording() && { installed: hasHooks(agent as AgentName) && hookInstalled(agent as AgentName, agentHomes()[agent as AgentName]) }) },
        ...(!route.ok && s && { fallback: "/sk use " + s.target }),
      };
    }),
  );
  const dead = deadCommands(setupReceipt?.targets);
  if (dead.length && !json) console.log(`Hooks or sk's MCP server run ${dead.join(", ")}, which no longer exist${dead.length > 1 ? "" : "s"}; run sk update to point them at the installed sk.`);
  if (dead.length) return 1;
  // An empty library has nothing to check yet: say what to do, and nothing failed.
  if (!s && since && !json) {
    console.log("Setup is installed and the library is empty. Add a skill with sk add, or put a folder with a SKILL.md in the library and run sk sync, then use it in a fresh agent session.");
    return 0;
  }
  if (json) console.log(JSON.stringify(reports, null, 2));
  else {
    for (const r of reports)
      console.log(
        r.agent +
          " " +
          r.version +
          (r.tested ? " (tested)" : " (a version sk was not tested with)") +
          " · " +
          r.menu.detail +
          " " +
          (r.menu.ok ? "passed" : r.menu.pending ? "waiting for a pick" : "failed") +
          " · hook " +
          ("installed" in r.hook ? (r.hook.installed ? "installed" : "not installed") : r.hook.lastEvent ?? "waiting for a new session") +
          (r.fallback && !r.menu.pending ? " · " + r.fallback : ""),
      );
    const waiting = reports.filter((r) => (r.menu.ok || r.menu.pending) && !(r.menu.ok && r.hook.ok));
    if (!recording() && s && reports.every((r) => r.menu.ok || r.menu.pending))
      console.log("Nothing failed. Usage recording is off, so doctor can't watch the hooks run or see a Cursor pick; it checked that they are installed. sk telemetry local lets it watch.");
    else if (s && waiting.length && reports.every((r) => r.menu.ok || r.menu.pending))
      console.log(`Nothing failed. Next: open a new session in ${waiting.map((r) => r.agent).join(", ")}, pick ${s.name} from its menu, then run sk doctor skill ${s.name} again.`);
  }
  // Exit 1 only for a failure: a menu or hook that has not had its first session yet is waiting, not broken.
  return s && reports.length && reports.every((r) => r.menu.ok || r.menu.pending) ? 0 : 1;
}
