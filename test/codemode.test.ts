import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { codePolicies } from "../src/manifest-layers.ts";
import type { McpTool } from "../src/codemode-worker.ts";
import { runIsolate } from "../src/codemode-runtime.ts";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
test("Cloudflare executes two tool calls and keeps intermediate data inside workerd", async () => {
  const tools: McpTool[] = [
    { name: "read-one", inputSchema: { type: "object" } },
    { name: "count", inputSchema: { type: "object" } },
  ];
  const calls: string[] = [];
  const { result } = await runIsolate(
    "async () => codemode.count({text:await codemode.read_one({})})",
    [{ server: "fixture", tools }],
    (_server, tool, args) => {
      calls.push(tool);
      return tool === "read-one" ? "intermediate" : (args as { text: string }).text.length;
    },
  );
  assert.deepEqual(calls, ["read-one", "count"]);
  assert.equal(result, 12);
  const { result: access } = await runIsolate("async () => [Object.keys(process.env),typeof require,typeof env]", [], () => {
    throw Error("unexpected tool call");
  });
  assert.deepEqual(access, [[], "undefined", "undefined"]);
});

test("ambiguous namespaces fail before running the script", async () => {
  const providers = ["data-api", "data_api"].map((server) => ({ server, tools: [] }));
  await assert.rejects(runIsolate("async () => 5", providers), /same JavaScript namespace/);
});

test("Code Mode intersects permissions across all manifest layers", () => {
  const layers = [
    { s: { mode: "code", allow: ["a", "b"], deny: ["a"] } },
    { s: { allow: ["b", "c"], deny: ["d"] }, newServer: { mode: "mcp" } },
  ];
  const p = codePolicies(layers.map((codeMode) => ({ file: "fixture", value: { codeMode } })));
  assert.deepEqual(p.get("s"), { mode: "code", output: "file", allow: ["b"], deny: ["a", "d"] });
  assert.equal(p.get("newServer")?.mode, "mcp");
  assert.throws(() => codePolicies([{ file: "fixture", value: { codeMode: { s: { allow: "foo" } } } }]), /list/);
});

test("native discovery, filtered generation, bounded result files, apply and byte-exact undo", (t) => {
  const h = mkdtempSync(join(tmpdir(), "sk-cm-"));
  t.after(() => rmSync(h, { recursive: true, force: true }));
  const write = (f: string, s: string) => {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, s);
  };
  const state = join(h, "state"),
    manifest = join(h, "manifest.json");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SK_TELEMETRY: "local",
    HOME: h,
    USERPROFILE: h,
    SK_STATE: state,
    SK_MANIFEST: manifest,
    SKILLS_HOME: join(h, "library"),
    CLAUDE_CONFIG_DIR: join(h, "claude"),
    CODEX_HOME: join(h, "codex"),
    XDG_CONFIG_HOME: join(h, "xdg"),
    MCPORTER_CONFIG: join(h, "mcporter.json"),
    PATH: h + ":" + process.env.PATH,
    // The calls below go through the mock mcporter, so this run opts into it.
    SK_MCP_ADAPTER: "mcporter",
  };
  delete env.OPENCODE_CONFIG;
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: h, env, encoding: "utf8" });
  const ok = (...args: string[]) => {
    const r = run(...args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const native = [
    ["claude/.claude.json", "claude"],
    ["codex/config.toml", "codex"],
    [".cursor/mcp.json", "cursor"],
    ["xdg/opencode/opencode.jsonc", "opencode"],
    ["mcporter.json", "own"],
  ];
  const original = new Map();
  for (const [path, name] of native) {
    const txt =
      name === "codex"
        ? '[mcp_servers.codex]\ncommand="test"\n[mcp_servers.codex.env]\nDUMMY="ok"\n[profile.other]\nx=3\n'
        : (name === "opencode" ? "// retained comment\n" : "") +
          JSON.stringify({ [name === "opencode" ? "mcp" : "mcpServers"]: { [name]: { command: "test" } } }, null, 2) +
          "\n";
    write(join(h, path), txt);
    original.set(path, txt);
  }
  const mock = join(h, "mcporter");
  write(
    mock,
    `#!/usr/bin/env node
const fs=require("node:fs"), a=process.argv.slice(2), config=a.includes("--config")?a[a.indexOf("--config")+1]:null;
const emit=value=>console.log(JSON.stringify(value));
if(a.includes("--version")){ console.log("0.17.1");process.exit(0) }
else if(a.includes("import")){
  const kind=a[a.indexOf("import")+1],txt=fs.readFileSync(a[a.indexOf("--path")+1],"utf8");
  const present=kind==="codex"?txt.includes("[mcp_servers.codex]"):txt.includes('"'+kind+'":');
  emit({entries:present?[{name:kind,entry:{command:"test"}}]:[]});
}else if(a.includes("config"))emit({servers:[{name:"own",command:"test"}]});
else if(a.includes("list"))emit({status:"ok",tools:["lookup","excluded","fail","change"].map(name=>({name,inputSchema:{type:"object",properties:{needle:{type:"string"}}},annotations:{readOnlyHint:name!=="change"}}))});
else {
  fs.appendFileSync(process.env.HOME+"/calls","call\\n");
  const s=a[a.indexOf("call")+1];
  if(s==="codex.lookup") { emit({received:JSON.parse(a[a.indexOf("--args")+1]).needle});process.exit(0) }
  if(s.endsWith(".fail")){console.error("fixture error");process.exit(7)}
  console.log(JSON.stringify({lines:Array(100).fill("RESULT-CANARY")},null,2));
}`,
  );
  chmodSync(mock, 0o755);
  for (const [, name] of native) assert.match(ok("tool", "--list"), new RegExp(name + ": lookup"));
  write(
    manifest,
    JSON.stringify({
      codeMode: {
        claude: {
          mode: "code",
          allow: ["lookup", "excluded", "fail"],
          deny: ["excluded"],
          workflows: { count: "work/count.ts", transfer: { file: "work/transfer.ts", servers: ["codex"] } },
        },
        codex: { mode: "code" },
        opencode: { mode: "code" },
        cursor: { mode: "mcp" },
      },
    }),
  );
  assert.match(run("tool", "claude.excluded", "--args", "{}").stderr, /denied/);
  assert.equal(existsSync(join(h, "calls")), false);
  const dir = join(h, "library");
  ok("codemode", "gen", "claude", dir);
  const skill = readFileSync(join(dir, "cm-claude/SKILL.md"), "utf8");
  assert.match(skill, /lookup/);
  assert.doesNotMatch(skill, /excluded/);
  assert.match(ok("lint", join(dir, "cm-claude")), /0 error/);
  const out = ok("tool", "claude.lookup", "--args", '{"needle":"ARG-CANARY"}');
  assert.ok(out.trimEnd().split("\n").length <= 21);
  const file = out.split(" (")[0];
  assert.ok(statSync(file).size > out.length);
  assert.equal(statSync(file).mode & 0o077, 0);
  assert.match(run("tool", "claude.fail").stderr, /fixture error/);
  const log = readFileSync(join(state, "usage.jsonl"), "utf8");
  assert.doesNotMatch(log, /CANARY/);
  assert.deepEqual(
    log
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s).exit),
    [2, 0, 7],
  );
  write(
    join(h, "work/count.ts"),
    "export default async ({ value }: { value: string }) => ({ value, rows: (await codemode.lookup({})).lines.length });",
  );
  assert.match(ok("codemode", "list"), /claude.count/);
  assert.match(skill, /codemode run claude count/);
  const named = ok("codemode", "run", "claude", "count", "--args", JSON.stringify({ value: "custom-input" }));
  assert.deepEqual(JSON.parse(readFileSync(named.split(" (")[0], "utf8")), { value: "custom-input", rows: 100 });
  write(
    join(h, "work/transfer.ts"),
    `export default async ({ tag }: { tag: string }) => {
    const first = await claude.lookup({});
    const second = await codex.lookup({needle: tag + first.lines.length});
    return second.received;
  };`,
  );
  for (const [servers, script] of [
    ["claude", "transfer"],
    ["claude,codex", "work/transfer.ts"],
  ]) {
    const response = ok("codemode", "run", servers, script, "--args", '{"tag":"v"}');
    assert.equal(JSON.parse(readFileSync(response.split(" (")[0], "utf8")), "v100");
    assert.doesNotMatch(response, /RESULT-CANARY/);
  }
  const calls = () => readFileSync(join(h, "calls"), "utf8");
  const beforeApproval = calls();
  write(join(h, "work/change.ts"), "async () => codex.change({})");
  assert.match(run("codemode", "run", "claude,codex", "work/change.ts", "--confirm", "change").stderr, /server.tool/);
  assert.match(
    run("codemode", "run", "claude,codex", "work/change.ts", "--confirm", "claude.change").stderr,
    /--confirm codex.change/,
  );
  write(join(h, "work/deny.ts"), "async () => claude.excluded({})");
  assert.notEqual(run("codemode", "run", "claude,codex", "work/deny.ts").status, 0);
  assert.equal(calls(), beforeApproval);
  ok("codemode", "run", "claude,codex", "work/change.ts", "--confirm", "codex.change");
  const declarations = ok("codemode", "types", "claude,codex");
  assert.match(declarations, /declare const claude:/);
  assert.match(declarations, /declare const codex:/);
  assert.equal(declarations.match(/type LookupInput/g)?.length, 2);
  const dry = ok("codemode", "apply", "--dry-run");
  assert.match(dry, /config.toml codex/);
  assert.doesNotMatch(dry, /mcp.json cursor/);
  for (const [path, txt] of original) assert.equal(readFileSync(join(h, path), "utf8"), txt);
  ok("codemode", "apply");
  ok("codemode", "apply");
  assert.match(ok("tool", "--list", "codex"), /lookup/);
  assert.match(readFileSync(join(h, "codex/config.toml"), "utf8"), /profile.other/);
  assert.match(readFileSync(join(h, "xdg/opencode/opencode.jsonc"), "utf8"), /retained comment/);
  assert.equal(readdirSync(join(h, "codex")).filter((s) => s.endsWith(".bak")).length, 1);
  ok("codemode", "apply", "--undo");
  for (const [path, txt] of original) assert.equal(readFileSync(join(h, path), "utf8"), txt);
});
