import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { savedDocsQuery, libraryMatches } from "../src/context7-task.ts";

test("docs binds only IDs saved in the task, by library name or explicit ID", () => {
  const libraryId = "/example/docs",
    query = "How do I set a field mapping?";
  const pins = { OpenSearch: libraryId };
  const args = { libraryName: "opensearch", query };
  assert.deepEqual(savedDocsQuery("manuals", pins, args), { libraryId, query });
  assert.deepEqual(savedDocsQuery("manuals", pins, { libraryId, query }, libraryId), { libraryId, query });
  assert.throws(() => savedDocsQuery("manuals", {}, args), /sk codemode add manuals --library opensearch/);
  assert.throws(() => savedDocsQuery("manuals", pins, { ...args, libraryId: "/other/id" }), /Change the saved choice/);
  assert.throws(() => savedDocsQuery("manuals", pins, args, "/other/id"), /Change the saved choice/);
  assert.throws(() => savedDocsQuery("manuals", pins, { ...args, query: "  " }), /supply a question/);
  const match = "- Title: OpenSearch\n- Context7-compatible library ID: /example/docs\n- Description: Documentation";
  assert.deepEqual(libraryMatches(match + "\n" + match), [
    { id: libraryId, title: "OpenSearch", description: "Documentation" },
  ]);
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
    const tool = (name, required) => ({name, annotations:{readOnlyHint:name !== "resolve-library-id" || !fs.existsSync(log+".confirm")}, inputSchema:{
      type:"object", required, properties:Object.fromEntries(required.map(key=>[key,{type:"string"}]))}});
    require("node:readline").createInterface({input:process.stdin}).on("line", line => {
      const {id, method, params} = JSON.parse(line);
      if (id === undefined) return;
      if (method === "initialize") fs.appendFileSync(log, "connect\\n");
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
        PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0",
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
  assert.match(run(["run", "manual", "Foo", "question"], "", 2), /unknown task manual.*sk codemode add manual/);
  assert.equal(existsSync(calls), false);
  assert.equal(existsSync(join(root, ".sk.json")), false);
  run(register);
  const manifest = () => readFileSync(join(root, ".sk.json"), "utf8");
  const before = manifest();
  writeFileSync(calls, "");
  assert.match(run(["run", "manual", "Foo", "question"], "", 2), /sk codemode add manual --library Foo/);
  assert.match(run(["run", "manual", "Foo", "question", "--choice", "/example/docs"], "", 2), /hasn.t been added/);
  assert.match(
    run(["run", "manual", "query-docs", "--args", JSON.stringify({ libraryId: "/example/docs", query: "q" })], "", 2),
    /hasn.t been added/,
  );
  assert.match(
    run(["run", "manual", "resolve-library-id", "--args", JSON.stringify({ libraryName: "Foo", query: "q" })], "", 2),
    /during setup/,
  );
  assert.equal(readFileSync(calls, "utf8"), "");
  const choices = run(["codemode", "add", "manual", "--library", "Foo"], "2\n", 2);
  assert.match(choices, /\/example\/client[\s\S]*\/example\/docs[\s\S]*--choice/);
  assert.ok(!choices.includes("\x1b"));
  assert.equal(manifest(), before);
  assert.match(run(["codemode", "add", "manual", "--library", "Foo", "--choice", "/example/docs"]), /sk codemode add manual --library Foo --choice \/example\/docs/);
  assert.deepEqual(JSON.parse(manifest()).workflows.manual.libraries, { Foo: "/example/docs" });
  run(register); // Repeating the original setup preserves the user's choice.
  const configured = manifest();
  run([...register, "--library", "Foo", "--choice", "/example/client"]);
  assert.equal(JSON.parse(manifest()).workflows.manual.libraries.Foo, "/example/client");
  run([...register, "--library", "Foo", "--choice", "/example/docs"]);
  assert.equal(manifest(), configured);
  assert.match(run(["codemode", "add", "manual", "--library", "foo", "--choice", "/example/missing"], "", 2), /absent/);
  assert.equal(manifest(), configured);
  writeFileSync(calls + ".confirm", "");
  writeFileSync(calls, "");
  const args = ["codemode", "add", "manual", "--library", "Foo", "--choice", "/example/docs"];
  const ref = "mcporter:manuals.resolve-library-id";
  assert.match(run(args, "", 2), /then pass --confirm mcporter:manuals.resolve-library-id/);
  assert.equal(readFileSync(calls, "utf8"), "connect\n");
  assert.ok(run([...args, "--confirm", ref]).includes("--confirm " + ref));
  assert.equal(readFileSync(calls, "utf8"), "connect\nconnect\nresolve-library-id\n");
  writeFileSync(offline, "");
  writeFileSync(calls, "");
  assert.match(run(["run", "manual", "foo", "second question"]), /\/example\/docs second question/);
  assert.equal(readFileSync(calls, "utf8"), "connect\nquery-docs\n");
  writeFileSync(calls, "");
  assert.match(run(["run", "manual", "Other", "question"], "", 2), /sk codemode add manual --library Other/);
  assert.match(
    run(["run", "manual", "Foo", "question", "--choice", "/example/client"], "", 2),
    /Change the saved choice/,
  );
  assert.equal(readFileSync(calls, "utf8"), "");
  assert.equal(manifest(), configured);
});
