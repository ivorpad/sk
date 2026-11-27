import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { documentation, libraryMatches } from "../src/context7-task.ts";

test("docs uses the saved ID even when resolver order changes or the resolver is offline", async () => {
  const refs = ["context7.resolve-library-id", "context7.query-docs"];
  const input = { libraryName: "OpenSearch", query: "How do I set a field mapping?" };
  const ids = ["/example/client", "/example/docs"];
  let matches = ids.map((id) => "- Title: OpenSearch\n- Context7-compatible library ID: " + id).join("\n");
  const calls: { ref: string; args: unknown }[] = [];
  const call = async (ref: string, args: unknown) => {
    calls.push({ ref, args });
    return ref === refs[0] ? { content: [{ type: "text", text: matches }] } : "mapping example";
  };
  const run = (pin?: string, choice?: string) => documentation("manuals", input, refs, pin, choice, call);

  await assert.rejects(run(), /sk codemode add manuals --library OpenSearch/);
  assert.deepEqual(calls, [{ ref: refs[0], args: input }]);
  calls.length = 0;
  assert.equal(await run(ids[1]), "mapping example");
  assert.deepEqual(calls, [{ ref: refs[1], args: { libraryId: ids[1], query: input.query } }]);

  calls.length = 0;
  assert.equal(await run(ids[1], ids[0]), "mapping example");
  assert.deepEqual(calls, [
    { ref: refs[0], args: input },
    { ref: refs[1], args: { libraryId: ids[0], query: input.query } },
  ]);
  await assert.rejects(run(undefined, "/missing/id"), /absent from this resolver result/);

  matches = "- Title: OpenSearch\n- Context7-compatible library ID: /example/docs\n- Description: Documentation";
  assert.equal(await run(), "mapping example");
  assert.deepEqual(libraryMatches(matches + "\n" + matches), [
    { id: ids[1], title: "OpenSearch", description: "Documentation" },
  ]);
  matches = "No matches";
  await assert.rejects(run(), /no recognizable library IDs/);
  assert.equal(await run(ids[1]), "mapping example");
});

test("add remembers a non-first choice in the project; run needs only the saved query tool", (t) => {
  const root = mkdtempSync(join(tmpdir(), "sk-docs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"),
    bin = join(root, "bin");
  for (const dir of [home, bin, join(root, ".git"), join(root, "config")]) mkdirSync(dir);
  const server = join(root, "server.cjs"),
    calls = join(root, "calls");
  writeFileSync(
    server,
    `
    const fs = require("node:fs");
    const [log, offline] = process.argv.slice(2);
    const tool = (name, required) => ({name, annotations:{readOnlyHint:true}, inputSchema:{
      type:"object", required, properties:Object.fromEntries(required.map(key=>[key,{type:"string"}]))}});
    require("node:readline").createInterface({input:process.stdin}).on("line", line => {
      const {id, method, params} = JSON.parse(line);
      if (id === undefined) return;
      let result = {};
      if (method === "initialize") result={protocolVersion:params.protocolVersion, capabilities:{tools:{}}, serverInfo:{name:"fixture",version:"1"}};
      if (method === "tools/list") result={tools:[
        ...(fs.existsSync(offline) ? [] : [tool("resolve-library-id",["libraryName","query"])]),
        tool("query-docs",["libraryId","query"])]};
      if (method === "tools/call") {
        fs.appendFileSync(log, params.name+"\\n");
        const text = params.name === "resolve-library-id"
          ? ["/example/client","/example/docs"].map(id=>"- Title: Foo\\n- Context7-compatible library ID: "+id).join("\\n")
          : params.arguments.libraryId + " " + params.arguments.query;
        result={content:[{type:"text",text}]};
      }
      console.log(JSON.stringify({jsonrpc:"2.0",id,result}));
    });`,
  );
  const offline = join(root, "remove-resolver");
  writeFileSync(
    join(root, "config", "mcporter.json"),
    JSON.stringify({ mcpServers: { manuals: { command: process.execPath, args: [server, calls, offline] } } }),
  );
  const cli = fileURLToPath(new URL("../skills/sk/scripts/sk.js", import.meta.url));
  function run(args: string[], stdin = "", status = 0) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      input: stdin,
      encoding: "utf8",
      timeout: 15_000,
      env: {
        HOME: home,
        USERPROFILE: home,
        PATH: bin,
        SK_STATE: join(root, "state"),
        SK_MANIFEST: join(home, "manifest.json"),
      },
    });
    assert.equal(r.status, status, r.stdout + r.stderr);
    return r.stdout + r.stderr;
  }
  const register = [
    "codemode",
    "add",
    "manual",
    "--from",
    "mcporter:manuals",
    "--tool",
    "resolve-library-id",
    "--tool",
    "query-docs",
  ];
  run(register);
  const manifest = () => readFileSync(join(root, ".sk.json"), "utf8");
  const before = manifest();
  assert.match(run(["run", "manual", "Foo", "question"], "", 2), /sk codemode add manual --library Foo/);
  assert.match(run(["codemode", "add", "manual", "--library", "Foo"], "", 2), /cancelled/);
  assert.equal(manifest(), before);
  run(["codemode", "add", "manual", "--library", "Foo"], "2\n");
  assert.deepEqual(JSON.parse(manifest()).workflows.manual.libraries, { Foo: "/example/docs" });
  run(register); // Repeating the original setup preserves the user's choice.
  const configured = manifest();
  assert.match(run(["codemode", "add", "manual", "--library", "foo", "--choice", "/example/missing"], "", 2), /absent/);
  assert.equal(manifest(), configured);
  writeFileSync(offline, "");
  writeFileSync(calls, "");
  assert.match(run(["run", "manual", "foo", "second question"]), /\/example\/docs second question/);
  assert.equal(readFileSync(calls, "utf8"), "query-docs\n");
  assert.equal(manifest(), configured);
});
