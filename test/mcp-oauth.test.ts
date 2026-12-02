import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
