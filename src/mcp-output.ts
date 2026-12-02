import { createReadStream } from "node:fs";

// Match complete credential tokens in values and dynamic keys. This keeps short
// fixture tokens such as "owner" distinct from ordinary values like "owner-42".
function tokenPattern(secrets: Set<string>, first = true, last = true) {
  const escaped = [...secrets].filter(Boolean).map(secret => secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const left = first ? "(?<![A-Za-z0-9_-])" : "(?<=[^A-Za-z0-9_-])";
  const right = last ? "(?![A-Za-z0-9_-])" : "(?=[^A-Za-z0-9_-])";
  return new RegExp(left + "(?:" + escaped.join("|") + ")" + right);
}

export function checkToolOutput(value: unknown, secrets: Set<string>) {
  if (!secrets.size) return;
  const tokens = tokenPattern(secrets);
  function contains(data: unknown): boolean {
    if (typeof data === "string") return tokens.test(data);
    return !!data && typeof data === "object" && Object.entries(data).some(([k, v]) => tokens.test(k) || contains(v));
  }
  if (contains(value)) throw Error("MCP tool returned a connection credential");
}

// Large mcporter results stay on disk. Decode JSON escapes incrementally, then
// keep enough decoded text to check matches crossing the next read boundary.
export async function checkLargeToolOutput(file: string, secrets: Set<string>) {
  const overlap = Math.max(...[...secrets].map(s => s.length)) + 1;
  let pending = "", tail = "", first = true;
  function scan(chunk: string, last: boolean) {
    const input = pending + chunk;
    pending = "";
    const decoded = input.replace(/\\(u[0-9a-f]{4}|u[0-9a-f]{0,3}$|[\s\S]|$)/gi, (whole, escape: string) => {
      if (!last && (!escape || /^u[0-9a-f]{0,3}$/i.test(escape))) {
        pending = whole;
        return "";
      }
      if (/^(?:u[0-9a-fA-F]{4}|["\\/bfnrt])$/.test(escape)) return JSON.parse('"' + whole + '"') as string;
      return whole;
    });
    const text = tail + decoded;
    if (tokenPattern(secrets, first, last).test(text)) throw Error("MCP tool returned a connection credential");
    if (text.length > overlap) first = false;
    tail = text.slice(-overlap);
  }
  for await (const chunk of createReadStream(file, { encoding: "utf8" })) scan(String(chunk), false);
  scan("", true);
}
