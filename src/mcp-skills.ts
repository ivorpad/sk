// `sk mcp --skills`: the library through MCP's skills extension
// (io.modelcontextprotocol/skills, SEP-2640), for Copilot CLI. Copilot's skill
// tool loads an MCP skill by server and URI, and resolves a URI the server
// never listed. So skills/list is empty, which keeps the library out of the
// model's context, and skills/get answers for every library skill: the model
// finds one with sk find, and sk link prints its URI.
//
// A skill is skill://<group>/<name>/SKILL.md (skill://<source>/<group>/<name>/...
// for a source's skill). The extension wants the last segment to equal the
// frontmatter name, so the SKILL.md served is the library's with `name:` set
// to that segment and without disable-model-invocation, which Copilot honors
// for MCP skills too: sk serves a skill only when asked for it by name.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { parse } from "yaml";
import { version } from "./distribution.ts";
import { menuLabel, skillFiles, type MenuSkill } from "./menu-files.ts";
import { catalog } from "./sources.ts";

type Params = { uri?: unknown } | undefined;
type Handlers = Record<string, (p: Params) => unknown>;

export const skillRoot = (s: MenuSkill) => "skill://" + menuLabel(s).split(":").map(encodeURIComponent).join("/");
export const skillUri = (s: MenuSkill) => skillRoot(s) + "/SKILL.md";
const leaf = (s: MenuSkill) => menuLabel(s).split(":").pop() ?? s.name;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/;
// The SKILL.md as served: named for its URI, invocable by the model.
function served(s: MenuSkill) {
  const text = readFileSync(join(s.dir, "SKILL.md"), "utf8");
  const head = FRONTMATTER.exec(text);
  const lines = (head?.[1] ?? "").split(/\r?\n/).filter((l) => !/^(name|disable-model-invocation)\s*:/.test(l));
  return `---\n${[`name: ${JSON.stringify(leaf(s))}`, ...lines].join("\n")}\n---\n${head ? text.slice(head[0].length) : text}`;
}
const frontmatter = (text: string) => JSON.parse(JSON.stringify(parse(FRONTMATTER.exec(text)?.[1] ?? "") ?? {}));

// Every file of the skill by its path in the folder, SKILL.md as served.
function files(s: MenuSkill) {
  const out = new Map<string, Buffer>([["SKILL.md", Buffer.from(served(s))]]);
  for (const [path, file] of Object.entries(skillFiles(s))) if (typeof file === "object") out.set(path, readFileSync(file.link));
  return out;
}
const fileUri = (s: MenuSkill, path: string) => skillRoot(s) + "/" + path.split("/").map(encodeURIComponent).join("/");
const entry = (s: MenuSkill, all = files(s)) => ({
  uri: skillUri(s),
  frontmatter: frontmatter(all.get("SKILL.md")!.toString("utf8")),
  resources: [...all].map(([path, bytes]) => ({ uri: fileUri(s, path), digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"), size: bytes.length })),
});

const unknown = (uri: unknown) => ({ code: -32602, message: `no library skill at ${String(uri)}; run sk find, then sk link <name> for its URI` });
const owner = (uri: unknown) => (typeof uri === "string" ? catalog().find((s) => uri === skillUri(s) || uri.startsWith(skillRoot(s) + "/")) : undefined);
const text = (bytes: Buffer) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
};

export function skillsHandlers(): Handlers {
  const capabilities = { resources: {}, extensions: { "io.modelcontextprotocol/skills": {} } };
  const serverInfo = { name: "sk", version };
  const cache = { ttlMs: 60000, cacheScope: "private" };
  return {
    // The stateless protocol Copilot speaks (2026-07-28), and the older handshake.
    "server/discover": () => ({ resultType: "complete", supportedVersions: ["2026-07-28"], capabilities, serverInfo, ...cache }),
    initialize: (p) => ({ protocolVersion: (p as { protocolVersion?: unknown })?.protocolVersion ?? "2025-06-18", capabilities, serverInfo }),
    ping: () => ({}),
    "subscriptions/listen": () => ({}),
    "tools/list": () => ({ tools: [] }),
    "resources/list": () => ({ resources: [] }),
    "resources/templates/list": () => ({ resourceTemplates: [] }),
    "skills/list": () => ({ resultType: "complete", skills: [], ...cache }),
    "skills/get": (p) => {
      const s = owner(p?.uri);
      if (!s || p?.uri !== skillUri(s)) throw unknown(p?.uri);
      return { resultType: "complete", skill: entry(s), ...cache };
    },
    "resources/read": (p) => {
      const s = owner(p?.uri);
      const all = s && files(s);
      const path = s && all && [...all.keys()].find((f) => fileUri(s, f) === p?.uri);
      if (!s || !all || !path) throw unknown(p?.uri);
      const bytes = all.get(path)!;
      const body = text(bytes);
      const mimeType = path.endsWith(".md") ? "text/markdown" : body === undefined ? "application/octet-stream" : "text/plain";
      return { contents: [body === undefined ? { uri: p?.uri, mimeType, blob: bytes.toString("base64") } : { uri: p?.uri, mimeType, text: body }] };
    },
  };
}
