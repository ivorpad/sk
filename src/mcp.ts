// `sk mcp`: the library as an MCP server, for autocomplete in Claude Code.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { skCommand, version } from "./distribution.ts";
import { join } from "node:path";
import { folders } from "./library.ts";
import { menuLabel } from "./menu-files.ts";
import { agentHomes } from "./paths.ts";
import { catalog, libraries } from "./sources.ts";
import type { CatalogSkill } from "./sources.ts";

type RpcParams = { protocolVersion?: unknown; name?: unknown; uri?: unknown };
/** A JSON-RPC message as a client sent it. Only the fields read here are named. */
type RpcMessage = { id?: unknown; method?: string; params?: RpcParams };
type Handlers = Record<string, (p: RpcParams | undefined) => unknown>;
type MakeHandlers = (withResources: boolean, whole?: boolean) => Handlers;
type Answer = (handlers: Handlers, msg: RpcMessage | null) => object | null;
type Watch = (onChange: () => void) => void;

// A minimal MCP server (JSON-RPC 2.0) that lists each library skill as a prompt
// named <group>:<name>, the name it has in every agent's menu. Claude Code
// shows prompts in its / menu as /<server>:<name> (MCP) and matches what you
// type anywhere in that name, so /vau finds /sk:security:vault. Setup
// registers it in Claude Code as sk, so typing /sk also lists the library.
// --resources also lists each skill as an @ resource. Claude Code ranks files
// above resources, so the query has to start with the server name (@lib:vau),
// and it adds two resource tools to every session while the server is connected.
// The library is every source the manifest names, else $SKILLS_HOME (sources.mjs).
// It is checked every few seconds; a change sends list_changed so
// Claude Code fetches the list again mid-session.
//
// Two kinds of pick. Claude Code has a Skill tool, so its pick is two steps:
// link the skill, then load it with that tool. An agent whose / menu also
// lists MCP prompts but which loads no skill that way (OpenCode) gets the
// skill itself: --text over stdio, or the /mcp/text endpoint, answers a pick
// with the SKILL.md in full and the folder its other files are in.
//
// Two transports:
// - stdio (default), one message per line: every agent session starts its own
//   copy. Added with: claude mcp add -s user lib -- node <sk> mcp
// - --http [host:]port, Streamable HTTP: one shared copy for every session.
//   /mcp serves prompts, /mcp/resources serves prompts and resources, /mcp/text
//   serves prompts that carry the skill, so clients that want different
//   listings still share the process. Stateless (no session
//   IDs); list_changed goes out on each client's GET event stream. Binds
//   127.0.0.1 unless a host is given, and refuses browser requests whose Origin
//   is not localhost. Added with:
//   claude mcp add -s user --transport http lib http://127.0.0.1:<port>/mcp
export function mcp(flags: string[]) {
  const brief = (s: CatalogSkill) => (s.description.length > 200 ? `${s.description.slice(0, 199)}…` : s.description);
  // A skill Claude already has in its own skills folder (the manifest's
  // "skills" links it there) is listed there, not again here; and one menu
  // name is one prompt, the first skill to take it, as in the file menus.
  const real = (path: string) => {
    try {
      return realpathSync(path);
    } catch {
      return path;
    }
  };
  const listed = () => {
    const root = join(agentHomes().claude, "skills");
    let installed = new Set();
    try {
      installed = new Set(readdirSync(root).map((name) => real(join(root, name))));
    } catch {}
    const seen = new Set();
    // The name is taken by the first skill to have it, installed or not, as
    // sync and link resolve it, so a second copy never shows under it.
    return catalog().filter((s) => {
      const key = menuLabel(s).toLowerCase();
      const first = !seen.has(key);
      seen.add(key);
      return first && !installed.has(real(s.dir));
    });
  };
  // A prompt is the skill's menu name; a client holding an older list may still ask by id.
  // A pick from a list a session fetched earlier may name a skill the list now leaves out: the whole catalog answers it.
  const find = (name: unknown) => {
    const all = catalog();
    return all.find((s) => menuLabel(s) === name) ?? all.find((s) => s.id === name);
  };

  // The skill as the message a pick puts in front of the model.
  const handedOver = (s: CatalogSkill) => {
    let dir = s.dir;
    try {
      dir = realpathSync(s.dir);
    } catch {}
    return [
      `The user called the skill "${s.id}" from the sk library. It is not installed in this agent: sk hands it over for this request.`,
      `Follow the SKILL.md below as your instructions. Its other files are in ${dir}; read relative paths from there.`,
      "The user's request for it is what they typed with this command, or their next message. With no request yet, say the skill is loaded and wait for one.",
      "",
      `<SKILL.md path="${join(dir, "SKILL.md")}">`,
      readFileSync(join(dir, "SKILL.md"), "utf8").trimEnd(),
      "</SKILL.md>",
    ].join("\n");
  };

  const makeHandlers: MakeHandlers = (withResources, whole = false) => {
    const handlers: Handlers = {
      initialize: (p) => ({
        protocolVersion: p?.protocolVersion ?? "2025-06-18",
        capabilities: {
          prompts: { listChanged: true },
          tools: {},
          ...(withResources && { resources: { listChanged: true } }),
        },
        serverInfo: { name: "sk", version: version },
      }),
      ping: () => ({}),
      "tools/list": () => ({ tools: [] }),
      "prompts/list": () => ({
        prompts: listed().map((s) => ({
          name: menuLabel(s),
          title: s.title || s.name,
          description: brief(s) || `Library skill ${s.path}`,
        })),
      }),
      // No arguments: Claude Code splits what follows the command at spaces and
      // hands the server one word per declared argument. The model still gets
      // the whole text in a <command-args> tag next to this prompt (Claude Code
      // 2.1.317), so the prompt points the model there.
      "prompts/get": (p) => {
        const s = find(p?.name);
        if (!s) throw { code: -32602, message: `no skill named ${p?.name} in ${libraries().join(", ")}` };
        if (whole) return { description: brief(s), messages: [{ role: "user", content: { type: "text", text: handedOver(s) } }] };
        // "link", not "use": a model that follows the word would otherwise run
        // `use --out` and read the skill as a file, which is not a loaded skill.
        const text =
          `Load the library skill "${s.target}". ` +
          `Step 1: call the Skill tool with skill "sk" (or "sk:sk" if it is listed that way) and args "link ${s.target}". ` +
          `Step 2: do what sk's instructions say for an agent with a Skill tool, which Claude Code has: run its link command for "${s.target}" (\`${skCommand()} link ${s.target}\`), call the Skill tool with the name that command prints, then run the unlink command it prints. ` +
          `Only an agent with no Skill tool, or a link that fails, takes the text path (use ${s.target} --out). ` +
          `Text typed after this command (the <command-args> tag) is the user's request for the loaded skill; act on it after these steps.`;
        return { description: brief(s), messages: [{ role: "user", content: { type: "text", text } }] };
      },
    };
    if (withResources) {
      Object.assign(handlers, {
        "resources/list": () => ({
          resources: listed().map((s) => ({
            uri: s.id,
            name: s.id,
            title: s.title || s.name,
            description: brief(s),
            mimeType: "text/plain",
          })),
        }),
        "resources/templates/list": () => ({ resourceTemplates: [] }),
        "resources/read": (p: RpcParams | undefined) => {
          const s = find(p?.uri);
          if (!s) throw { code: -32002, message: `no skill named ${p?.uri} in ${libraries().join(", ")}` };
          const text = `Library skill ${s.target} (${s.path}). The user picked it; load it with: node <sk> use ${s.target}`;
          return { contents: [{ uri: s.id, mimeType: "text/plain", text }] };
        },
      });
    }
    return handlers;
  };

  // One JSON-RPC message in, its reply out; null for notifications and client replies.
  const answer: Answer = (handlers, msg) => {
    if (msg === null || typeof msg !== "object" || msg.id === undefined || msg.method === undefined) return null;
    // Only a method this server defines: "constructor" and "toString" are not methods.
    const handler = Object.hasOwn(handlers, msg.method) ? handlers[msg.method] : undefined;
    if (!handler) return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `unknown method ${msg.method}` } };
    try {
      return { jsonrpc: "2.0", id: msg.id, result: handler(msg.params) };
    } catch (e) {
      const failure = e as { code?: unknown; message?: unknown };
      return { jsonrpc: "2.0", id: msg.id, error: { code: failure.code ?? -32603, message: failure.message ?? String(e) } };
    }
  };

  // Folder names only: reading 600 SKILL.md files every 5 seconds is wasteful.
  const names = () =>
    libraries()
      .filter((root) => existsSync(root))
      .flatMap((root) => folders(root).flatMap((top) => (existsSync(join(root, top, "SKILL.md")) ? [`${root}/${top}`] : folders(join(root, top)).map((sub) => `${root}/${top}/${sub}`))))
      .join("\n");
  // A folder that can't be read for a moment (a checkout, a sync, a permission change) would
  // otherwise throw out of the timer and end the server, which Claude Code doesn't restart.
  const scan = () => {
    try {
      return names();
    } catch {
      return null;
    }
  };
  const watch: Watch = (onChange) => {
    let seen = scan() ?? "";
    setInterval(() => {
      const now = scan();
      if (now === null || now === seen) return;
      seen = now;
      onChange();
    }, 5000).unref();
  };

  const at = flags.indexOf("--http");
  if (at !== -1) return serveHttp(flags[at + 1], makeHandlers, answer, watch);

  const withResources = flags.includes("--resources");
  const handlers = makeHandlers(withResources, flags.includes("--text"));
  const send = (msg: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg: RpcMessage | null;
      try {
        msg = JSON.parse(line);
      } catch {
        send({ id: null, error: { code: -32700, message: "parse error" } });
        continue;
      }
      const reply = answer(handlers, msg);
      if (reply) send(reply);
    }
  });
  // Let a queued reply flush before exiting: a pipe holds about 64 KB and a big library's prompt list is larger.
  process.stdin.on("end", () => {
    setTimeout(() => process.exit(0), 2000).unref();
    process.stdout.write("", () => process.exit(0));
  });
  watch(() => {
    send({ method: "notifications/prompts/list_changed" });
    if (withResources) send({ method: "notifications/resources/list_changed" });
  });
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const MAX_BODY = 1 << 20;

function serveHttp(spec: string | undefined, makeHandlers: MakeHandlers, answer: Answer, watch: Watch) {
  const [given, port] = spec?.includes(":") ? [spec.slice(0, spec.lastIndexOf(":")), spec.slice(spec.lastIndexOf(":") + 1)] : ["127.0.0.1", spec];
  const host = given.replace(/^\[(.*)\]$/, "$1");
  if (!/^\d+$/.test(port ?? "") || Number(port) > 65535) {
    console.error(`usage: ${skCommand()} mcp --http [host:]port`);
    process.exit(2);
  }
  const endpoints: Record<string, Handlers | undefined> = { "/mcp": makeHandlers(false), "/mcp/resources": makeHandlers(true), "/mcp/text": makeHandlers(false, true) };
  const streams = new Set<{ res: ServerResponse; withResources: boolean }>();
  const json = (res: ServerResponse, status: number, body?: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    // The path as text: a request target such as "//" is not a URL, and must not end the server.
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
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) return void chunks.push(chunk);
      if (!res.headersSent) json(res, 413, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "request body over 1 MiB" } });
      req.destroy();
    });
    req.on("end", () => {
      if (size > MAX_BODY) return;
      let msg: RpcMessage | RpcMessage[] | null;
      try {
        msg = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
      }
      if (msg === null || typeof msg !== "object" || (Array.isArray(msg) && msg.length === 0)) {
        return json(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "not a JSON-RPC message" } });
      }
      // Batches came from the 2025-03-26 revision; answer them the same way.
      const replies = (Array.isArray(msg) ? msg : [msg]).map((m) => answer(handlers, m)).filter(Boolean);
      if (replies.length === 0) {
        res.writeHead(202);
        return res.end();
      }
      json(res, 200, Array.isArray(msg) ? replies : replies[0]);
    });
  });

  // Keep idle event streams open through proxies and sleep.
  setInterval(() => {
    for (const { res } of streams) res.write(": ping\n\n");
  }, 25000).unref();
  watch(() => {
    for (const { res, withResources } of streams) {
      res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/prompts/list_changed" })}\n\n`);
      if (withResources) {
        res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/resources/list_changed" })}\n\n`);
      }
    }
  });
  // Port 0 asks the system for a free one; the line below says which it gave.
  server.listen(Number(port), host, () => console.error(`sk mcp: http://${host}:${(server.address() as AddressInfo).port}/mcp, /mcp/resources and /mcp/text`));
}
