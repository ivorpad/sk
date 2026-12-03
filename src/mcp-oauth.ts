import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { discoverAuthorizationServerMetadata, exchangeAuthorization } from "@modelcontextprotocol/client";
import { stateDir } from "./paths.ts";

type Credential = {
  metadata: NonNullable<Awaited<ReturnType<typeof discoverAuthorizationServerMetadata>>>;
  client: { client_id: string };
  tokens: Awaited<ReturnType<typeof exchangeAuthorization>>;
};
const file = () => join(stateDir(), "credentials.json");
const keyOf = (server: string, url: URL) => JSON.stringify([server, url.href]);
type Store = { nativeServers: string[]; entries: Record<string, Credential> };
function readStore(): Store {
  try { return JSON.parse(readFileSync(file(), "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { nativeServers: [], entries: {} };
    throw Error("cannot read credentials.json");
  }
}

// When the stored sign-ins last changed, for caches that must not outlive a login or refresh.
export function credentialStamp() {
  try { return statSync(file()).mtimeMs; } catch { return 0; }
}

export function usesNativeOAuth(server: string) {
  return readStore().nativeServers.includes(server);
}

// A SQLite transaction locks the JSON read-modify-rename across processes.
// The OS releases it even when the run deadline kills a writer.
async function update(server: string, key: string, change: (previous?: Credential) => Promise<Credential | undefined>, signal?: AbortSignal) {
  mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
  chmodSync(stateDir(), 0o700);
  const { DatabaseSync } = await import("node:sqlite");
  const lock = join(stateDir(), "credentials.lock");
  try { closeSync(openSync(lock, "wx", 0o600)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  chmodSync(lock, 0o600);
  const db = new DatabaseSync(lock);
  const end = Date.now() + 30_000;
  try {
    for (;;) {
      signal?.throwIfAborted();
      try { db.exec("BEGIN IMMEDIATE"); break; }
      catch (error) {
        if ((error as { errcode?: number }).errcode !== 5 || Date.now() >= end) throw error;
        await delay(25, undefined, { signal });
      }
    }
    const store = readStore();
    const next = await change(store.entries[key]);
    if (next) {
      store.entries[key] = next;
      if (!store.nativeServers.includes(server)) store.nativeServers.push(server);
    } else delete store.entries[key];

    const tmp = file() + "." + randomUUID();
    try {
      writeFileSync(tmp, JSON.stringify(store) + "\n", { mode: 0o600, flag: "wx" });
      chmodSync(tmp, 0o600);
      renameSync(tmp, file());
    } finally { rmSync(tmp, { force: true }); }
    return next;
  } finally { db.close(); }
}

function secure(url: URL) {
  if (url.username || url.password || url.hash || !(url.protocol === "https:" ||
    url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    throw Error("OAuth requires HTTPS or a loopback HTTP endpoint");
}
function oauthFetch(signal: AbortSignal) {
  return (input: string | URL, init?: RequestInit) => {
    secure(new URL(input));
    return fetch(input, { ...init, signal, redirect: "error" });
  };
}

export async function oauthCommand(action: string, server: string, url: URL) {
  secure(url);
  const key = keyOf(server, url);
  if (action === "logout") { await update(server, key, async () => undefined); return; }
  const { extractResourceMetadataUrl, discoverOAuthProtectedResourceMetadata, discoverAuthorizationServerMetadata,
    registerClient, startAuthorization, exchangeAuthorization } = await import("@modelcontextprotocol/client");
  const signal = AbortSignal.timeout(180_000);
  const fetchFn = oauthFetch(signal);
  const challenge = await fetchFn(url);
  const resourceMetadataUrl = extractResourceMetadataUrl(challenge);
  await challenge.body?.cancel();
  if (challenge.status !== 401 || !resourceMetadataUrl) throw Error("server did not advertise OAuth protected-resource metadata");
  const resource = await discoverOAuthProtectedResourceMetadata(url, { resourceMetadataUrl }, fetchFn);
  if (new URL(resource.resource).href !== url.href) throw Error("OAuth resource does not match the registration");
  const issuer = resource.authorization_servers?.[0];
  if (!issuer) throw Error("missing OAuth authorization server");
  const metadata = await discoverAuthorizationServerMetadata(issuer, { fetchFn });
  if (!metadata || new URL(metadata.issuer).href !== new URL(issuer).href || !metadata.registration_endpoint ||
      !metadata.token_endpoint || !metadata.authorization_endpoint || !metadata.code_challenge_methods_supported?.includes("S256"))
    throw Error("server does not support the native OAuth flow");
  for (const endpoint of [metadata.token_endpoint, metadata.authorization_endpoint, metadata.registration_endpoint]) secure(new URL(endpoint));

  const state = randomUUID();
  const callback = createServer();
  const code = Promise.withResolvers<{ value: string; iss?: string }>();
  void code.promise.catch(() => {});
  const expired = () => code.reject(Error("OAuth login timed out"));
  signal.addEventListener("abort", expired, { once: true });
  try {
    await new Promise<void>((ok, fail) => callback.once("error", fail).listen(0, "127.0.0.1", ok));
    const host = "127.0.0.1:" + (callback.address() as AddressInfo).port;
    const redirectUri = "http://" + host + "/callback";
    callback.on("request", (req, res) => {
      const target = new URL(redirectUri);
      const query = new URLSearchParams(req.url?.split("?")[1]);
      if (req.method !== "GET" || req.headers.host !== host || req.url?.split("?")[0] !== target.pathname ||
          query.get("state") !== state) { res.writeHead(400).end(); return; }
      res.end("Return to sk.");
      const value = query.get("code");
      if (query.has("error") || !value) code.reject(Error("OAuth authorization denied"));
      else code.resolve({ value, iss: query.get("iss") ?? undefined });
    });
    const registration = await registerClient(issuer, { metadata, fetchFn, clientMetadata: {
      redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"], token_endpoint_auth_method: "none", client_name: "sk",
    } });
    const client = { client_id: registration.client_id };
    const { authorizationUrl, codeVerifier } = await startAuthorization(issuer, {
      metadata, clientInformation: client, redirectUrl: redirectUri, resource: url, state,
    });
    if (process.env.BROWSER) {
      const browser = spawn(process.env.BROWSER, [authorizationUrl.href], { stdio: "ignore" });
      browser.once("error", () => code.reject(Error("could not launch BROWSER")));
      browser.once("exit", status => { if (status) code.reject(Error("BROWSER failed")); });
      browser.unref();
    } else console.log(authorizationUrl.href);
    // iss goes back to the SDK, which checks it against the issuer (RFC 9207) when the server sends one.
    const reply = await code.promise;
    const tokens = await exchangeAuthorization(issuer, { metadata, clientInformation: client,
      authorizationCode: reply.value, iss: reply.iss, codeVerifier, redirectUri, resource: url, fetchFn });
    await update(server, key, async () => ({ metadata, client, tokens }), signal);
  } finally {
    signal.removeEventListener("abort", expired);
    callback.close();
    callback.closeAllConnections();
  }
}

// sameOrigin: an SSE server names its own message endpoint, which the SDK requires to share the
// registered origin; credentials still never leave that origin.
export function endpointFetch(server: string, url: URL, configured: boolean, signal?: AbortSignal, secrets?: Set<string>, sameOrigin = false) {
  const key = keyOf(server, url);
  let credential = configured ? undefined : readStore().entries[key];
  if (credential) secure(url);
  // 401s that sent the same access token share one refresh. A 401 on a newer token starts its own.
  let refresh: { refused: string; renewed: Promise<Credential | undefined> } | undefined;
  async function renew(stale: Credential) {
    return update(server, key, async current => {
      if (!current || current.tokens.access_token !== stale.tokens.access_token) return current;
      if (!current.tokens.refresh_token) throw Error("missing refresh token");
      const { refreshAuthorization } = await import("@modelcontextprotocol/client");
      const tokens = await refreshAuthorization(current.metadata.issuer, {
        metadata: current.metadata, clientInformation: current.client, resource: url,
        refreshToken: current.tokens.refresh_token, fetchFn: oauthFetch(signal ?? AbortSignal.timeout(30_000)),
      });
      return { ...current, tokens };
    }, signal);
  }
  return async (input: string | URL, init?: RequestInit) => {
    const target = new URL(input);
    if (sameOrigin ? target.origin !== url.origin : target.href !== url.href) throw Error("unexpected MCP endpoint");
    const headers = new Headers(init?.headers);
    const signals = [init?.signal, signal].filter((s): s is AbortSignal => !!s);
    const request = () => fetch(input, { ...init, headers, redirect: "error", signal: AbortSignal.any(signals) });
    const sent = credential;
    function authorize(current: Credential) {
      headers.set("Authorization", "Bearer " + current.tokens.access_token);
      secrets?.add(current.tokens.access_token);
      if (current.tokens.refresh_token) secrets?.add(current.tokens.refresh_token);
    }
    if (sent) authorize(sent);
    let response = await request();
    if (response.status !== 401) return response;
    await response.body?.cancel();
    // renew() hands back the stored credential as it is when another process
    // changed it, and that one may have expired too: a second 401 renews from it.
    for (let refused = sent, round = 0; refused && round < 2; round++) {
      const token = refused.tokens.access_token;
      if (refresh?.refused !== token) refresh = { refused: token, renewed: renew(refused) };
      try { credential = await refresh.renewed; }
      catch { throw Error("authentication failed; run sk codemode login " + server); }
      if (!credential || credential.tokens.access_token === token) break;
      authorize(credential);
      response = await request();
      if (response.status !== 401) return response;
      await response.body?.cancel();
      refused = credential;
    }
    throw Error(configured ? "configured MCP credentials rejected for " + server : "authentication required; run sk codemode login " + server);
  };
}
