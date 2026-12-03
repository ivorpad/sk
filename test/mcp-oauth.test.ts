import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { endpointFetch, oauthCommand, usesNativeOAuth } from "../src/mcp-oauth.ts";

test("overlapping 401 responses share one refresh and logout keeps the native adapter for a rebound name", async t => {
  const state = mkdtempSync(join(tmpdir(), "sk-oauth-"));
  const previous = process.env.SK_STATE;
  process.env.SK_STATE = state;
  t.after(() => {
    if (previous === undefined) delete process.env.SK_STATE;
    else process.env.SK_STATE = previous;
    rmSync(state, { recursive: true, force: true });
  });
  let refreshes = 0, rejected = 0;
  const overlap = Promise.withResolvers<void>();
  const server = createServer(async (req, res) => {
    if (req.url === "/token") {
      refreshes++;
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        access_token: "fixture-new", refresh_token: "fixture-rotated", token_type: "Bearer",
      }));
    } else if (req.headers.authorization === "Bearer fixture-new") res.end("allowed");
    else {
      if (++rejected === 2) overlap.resolve();
      await overlap.promise;
      res.writeHead(401).end();
    }
  });
  await new Promise<void>(ok => server.listen(0, "127.0.0.1", ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const issuer = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const url = new URL("/mcp", issuer);
  const key = JSON.stringify(["directory", url.href]);
  const file = join(state, "credentials.json");
  writeFileSync(file, JSON.stringify({ nativeServers: ["directory"], entries: {
    [key]: { metadata: { issuer, token_endpoint: issuer + "/token", token_endpoint_auth_methods_supported: ["none"] },
      client: {client_id:"fixture"}, tokens: {access_token:"fixture-old", refresh_token:"fixture-refresh"} },
  } }), {mode:0o600});
  const send = endpointFetch("directory", url, false, AbortSignal.timeout(5000));
  const responses = await Promise.all([send(url), send(url)]);
  assert.deepEqual(await Promise.all(responses.map(r => r.text())), ["allowed", "allowed"]);
  assert.equal(refreshes, 1);
  await oauthCommand("logout", "directory", url);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).entries, {});
  assert.equal(usesNativeOAuth("directory"), true);
  assert.equal(usesNativeOAuth("unrelated"), false);
});

// TLC path (oauth/Refresh.tla): a connection refreshes once, the new token expires later, and the
// next 401 on that connection reused the finished refresh and asked for a new login.
test("a connection refreshes again when the token from its last refresh, or another connection's, expires", async t => {
  const state = mkdtempSync(join(tmpdir(), "sk-oauth-"));
  const previous = process.env.SK_STATE;
  process.env.SK_STATE = state;
  t.after(() => {
    if (previous === undefined) delete process.env.SK_STATE;
    else process.env.SK_STATE = previous;
    rmSync(state, { recursive: true, force: true });
  });
  let issued = 0, current = "";
  const server = createServer((req, res) => {
    if (req.url === "/token") {
      current = "fixture-access-" + ++issued;
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        access_token: current, refresh_token: "fixture-refresh-" + issued, token_type: "Bearer",
      }));
    } else if (current && req.headers.authorization === "Bearer " + current) res.end("allowed");
    else res.writeHead(401).end();
  });
  await new Promise<void>(ok => server.listen(0, "127.0.0.1", ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const issuer = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const url = new URL("/mcp", issuer);
  writeFileSync(join(state, "credentials.json"), JSON.stringify({ nativeServers: ["directory"], entries: {
    [JSON.stringify(["directory", url.href])]: { metadata: { issuer, token_endpoint: issuer + "/token", token_endpoint_auth_methods_supported: ["none"] },
      client: { client_id: "fixture" }, tokens: { access_token: "fixture-expired", refresh_token: "fixture-refresh-0" } },
  } }), { mode: 0o600 });
  const stale = endpointFetch("directory", url, false, AbortSignal.timeout(5000)); // still holds the first token
  const send = endpointFetch("directory", url, false, AbortSignal.timeout(5000));
  assert.equal(await (await send(url)).text(), "allowed");
  current = ""; // the token from that refresh expires
  assert.equal(await (await send(url)).text(), "allowed");
  assert.equal(issued, 2);
  // TLC path 2: another connection refreshed, and the token it stored has expired since.
  current = "";
  assert.equal(await (await stale(url)).text(), "allowed");
  assert.equal(issued, 3);
});

test("large tool outputs check escaped credentials across reads and preserve longer tokens", async t => {
  const { checkLargeToolOutput } = await import("../src/mcp-output.ts");
  const dir = mkdtempSync(join(tmpdir(), "sk-tool-result-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const file = join(dir, "result.json");
  const tokens = new Set(["fixture-token"]);
  const boundary = 64 * 1024;
  const prefix = '["' + " ".repeat(boundary - 2 - "fixture-token".length);
  writeFileSync(file, prefix + 'fixture-token-extra"]');
  await checkLargeToolOutput(file, tokens);
  writeFileSync(file, prefix + 'fixture-\\u0074oken"]');
  await assert.rejects(checkLargeToolOutput(file, tokens), /credential/);
});

// A server that sends iss on the callback (RFC 9207) gets it checked against its issuer.
for (const sent of ["right", "wrong"] as const) {
  test("login passes the callback's iss to the token exchange (" + sent + " issuer)", async t => {
    const dir = mkdtempSync(join(tmpdir(), "sk-login-"));
    const previous = { state: process.env.SK_STATE, browser: process.env.BROWSER };
    process.env.SK_STATE = join(dir, "state");
    let base = "";
    const server = createServer(async (req, res) => {
      const at = new URL(req.url!, base);
      const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
      if (at.pathname === "/mcp") res.writeHead(401, { "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` }).end();
      else if (at.pathname === "/.well-known/oauth-protected-resource/mcp") json({ resource: base + "/mcp", authorization_servers: [base] });
      else if (at.pathname === "/.well-known/oauth-authorization-server") json({ issuer: base, authorization_endpoint: base + "/authorize",
        token_endpoint: base + "/token", registration_endpoint: base + "/register", response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
        authorization_response_iss_parameter_supported: true });
      else if (at.pathname === "/register") { for await (const _ of req); res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ client_id: "fixture", redirect_uris: [] })); }
      else if (at.pathname === "/authorize") {
        const back = new URL(at.searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "fixture-code");
        back.searchParams.set("state", at.searchParams.get("state")!);
        back.searchParams.set("iss", sent === "right" ? base : "https://elsewhere.invalid");
        res.writeHead(302, { location: back.href }).end();
      } else if (at.pathname === "/token") { for await (const _ of req); json({ access_token: "fixture-access", token_type: "Bearer" }); }
      else res.writeHead(404).end();
    });
    await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
    base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    // The "browser" follows the authorization URL, which redirects to sk's loopback callback.
    const browser = join(dir, "browser");
    writeFileSync(browser, "#!/usr/bin/env node\nfetch(process.argv[2]).catch(() => process.exit(1));\n");
    chmodSync(browser, 0o755);
    process.env.BROWSER = browser;
    t.after(() => {
      for (const [key, value] of [["SK_STATE", previous.state], ["BROWSER", previous.browser]] as const) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
      server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true });
    });
    const login = oauthCommand("login", "fixture", new URL(base + "/mcp"));
    if (sent === "right") {
      await login;
      assert.match(readFileSync(join(dir, "state", "credentials.json"), "utf8"), /fixture-access/);
    } else await assert.rejects(login, /issuer|RFC 9207/i);
  });
}
