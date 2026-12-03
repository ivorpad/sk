// Where usage records go, as "telemetry" in the user manifest says. Off unless
// the user chose a destination:
//
//   absent or false                 nothing is recorded (the hooks still sync and dispatch)
//   { "local": true }               usage.jsonl in sk's state folder
//   { "otlp": { "endpoint": "https://…/v1/traces", "credential": "env:NAME", "auth": "bearer" } }
//
// Any OTLP/HTTP trace backend takes the records. "auth" says how the
// credential is sent: "bearer" (the default, Phoenix), "basic" (the
// credential is user:secret, as Langfuse's public and secret key), or
// "header:NAME" (the credential as it is, in that header). "read": "phoenix"
// lets sk stats and sk doctor read the records back through Phoenix's API,
// the one backend sk can read. "local": true beside "otlp" keeps a local copy too.
// SK_TELEMETRY=off or SK_TELEMETRY=local overrides the manifest for one shell (CI, a test run).
import { existsSync, readFileSync } from "node:fs";
import { manifestPath } from "./paths.ts";
import { withManifestLock, writeManifest } from "./manifest-file.ts";

export type Otlp = { endpoint: string; credential?: string; auth?: string; read?: string };
export type Telemetry = { local: boolean; otlp: Otlp | null };

let cached: Telemetry | undefined;
export function telemetryConfig(): Telemetry {
  if (cached) return cached;
  let value: unknown;
  try { value = existsSync(manifestPath()) ? JSON.parse(readFileSync(manifestPath(), "utf8")).telemetry : undefined; } catch {}
  const t = value && typeof value === "object" ? (value as { local?: unknown; otlp?: Otlp }) : {};
  const force = process.env.SK_TELEMETRY;
  if (force === "off") return (cached = { local: false, otlp: null });
  if (force === "local") return (cached = { local: true, otlp: null });
  return (cached = { local: t.local === true, otlp: t.otlp && typeof t.otlp.endpoint === "string" ? t.otlp : null });
}
export const recording = () => { const t = telemetryConfig(); return t.local || !!t.otlp; };

// The header that carries the credential.
export function authHeader(config: Otlp, credential: string | undefined): Record<string, string> {
  if (!credential) return {};
  const auth = config.auth ?? "bearer";
  if (auth === "bearer") return { Authorization: "Bearer " + credential };
  if (auth === "basic") return { Authorization: "Basic " + Buffer.from(credential).toString("base64") };
  const named = /^header:([A-Za-z0-9-]+)$/.exec(auth);
  if (named) return { [named[1]]: credential };
  throw Error(`telemetry.otlp.auth is "bearer", "basic" or "header:NAME", not ${JSON.stringify(auth)}`);
}

// The manifest's "telemetry" for a choice: off, local, or an endpoint and its flags.
export function telemetryValue(choice: string, flags: Record<string, string | undefined> = {}): false | Record<string, unknown> {
  if (choice === "off") return false;
  if (choice === "local") return { local: true };
  let url: URL;
  try { url = new URL(choice); } catch { throw Error(`telemetry is off, local or an https:// OTLP endpoint, not ${JSON.stringify(choice)}`); }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    throw Error("an OTLP endpoint is https://, or http:// on this machine");
  if (flags.credential && !/^(env:[A-Z_][A-Z0-9_]*|keychain:[\w.-]+|op:\/\/\S+)$/.test(flags.credential))
    throw Error("--credential is env:NAME, keychain:SERVICE or an op:// reference, never the key itself");
  if (flags.auth) authHeader({ endpoint: choice, auth: flags.auth }, "x");
  if (flags.read && flags.read !== "phoenix") throw Error("--read is phoenix, the one backend sk reads records back from");
  const otlp = { endpoint: choice, ...(flags.credential && { credential: flags.credential }), ...(flags.auth && flags.auth !== "bearer" && { auth: flags.auth }), ...(flags.read && { read: flags.read }) };
  return { otlp, ...(flags.local === "true" && { local: true }) };
}

export function describe(t: Telemetry = telemetryConfig()) {
  const where = [t.local && "the local log (usage.jsonl in sk's state folder)", t.otlp && `${t.otlp.endpoint} (${t.otlp.auth ?? "bearer"}${t.otlp.read ? ", read back by sk stats" : ""})`].filter(Boolean);
  return where.length ? "Usage records go to " + where.join(" and ") + "." : "Usage recording is off. sk telemetry local or sk telemetry otlp <endpoint> turns it on.";
}

const USAGE = "usage: sk telemetry [off | local | otlp <endpoint> [--credential env:NAME|keychain:SERVICE|op://…] [--auth bearer|basic|header:NAME] [--read phoenix] [--local]]";
export function setTelemetry(args: string[]) {
  if (!args.length) return console.log(describe()), 0;
  const [choice, ...rest] = args;
  const endpoint = choice === "otlp" ? rest.shift() : undefined;
  if (choice === "otlp" ? !endpoint || endpoint.startsWith("--") : !["off", "local"].includes(choice) || rest.length) throw Error(USAGE);
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const key = rest[i];
    if (key === "--local") flags.local = "true";
    else if (["--credential", "--auth", "--read"].includes(key) && rest[i + 1] && !rest[i + 1].startsWith("--")) flags[key.slice(2)] = rest[++i];
    else throw Error(USAGE);
  }
  const value = endpoint ? telemetryValue(endpoint, flags) : telemetryValue(choice);
  withManifestLock(manifestPath(), target => {
    const manifest = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : { version: 1, skills: {} };
    if (value === false) delete manifest.telemetry;
    else manifest.telemetry = value;
    writeManifest(target, manifest);
  });
  cached = undefined;
  console.log(describe());
  return 0;
}
