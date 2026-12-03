import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
const fixture = fileURLToPath(new URL("../examples/codemode/server.ts", import.meta.url));

test("pick, run and update an npm tool without mcporter, preserving its pin when it disappears or changes", t => {
  const root = mkdtempSync(join(tmpdir(), "sk-picker-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), project = join(root, "project"), home = join(root, "home");
  mkdirSync(bin); mkdirSync(join(project, ".git"), { recursive: true }); mkdirSync(home);
  symlinkSync(process.execPath, join(bin, "node"));
  const latest = join(root, "latest");
  writeFileSync(latest, "1.1.0");
  const program = (name: string, code: string) => writeFileSync(join(bin, name), "#!" + process.execPath + "\n" + code, { mode: 0o755 });
  program("npm", `const fs=require('node:fs'), path=require('node:path');
    if (process.argv[2]==='prefix') { console.log('/nonexistent-sk-fixture-prefix'); } else if (process.argv[2]==='view') {
      const latest=fs.readFileSync(${JSON.stringify(latest)},'utf8');
      console.log(JSON.stringify({"dist-tags": {latest},versions:["1.0.0","1.1.0","2.0.0","3.0.0"]}));
    } else {
      const [name, version]=process.argv.at(-1).split('@');
      const dir=path.join(process.argv[process.argv.indexOf('--prefix')+1],'node_modules',name);
      const bin=name==='two-bins'?{client:'bin.cjs',server:'bin.cjs'}:{[name]:'bin.cjs'};
      fs.mkdirSync(dir,{recursive:true}); fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name,version,bin}));
      fs.copyFileSync(${JSON.stringify(join(bin,"server"))},path.join(dir,'bin.cjs'));
    }`);
  program("server", `const spec = 'example-mcp@'+require('./package.json').version;
    const name = spec.includes('@3.') ? 'renamed' : 'find-item';
    const schema = spec.includes('@2.') ? {type:'object',required:['id'],properties:{id:{type:'string'}}} : {type:'object'};
    require('readline').createInterface({input:process.stdin}).on('line', line => {
      const {id,method,params} = JSON.parse(line);
      if(id===undefined) return;
      let result = {};
      if(method==='initialize') result={protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'example',version:'1'}};
      if(method==='tools/list') result={tools:[{name,inputSchema:schema}]};
      if(method==='tools/call') result={content:[{type:'text',text:spec}],structuredContent:{spec}};
      console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
    });`);
  const env = { PATH: bin, SK_DISCOVERY_SYSTEM_PATHS: "0", HOME: home, USERPROFILE: home, SK_MANIFEST: join(home, "manifest.json"), SK_STATE: join(root, "state") };
  const cliRun = (args: string[], input = "", success = true, cwd = project) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd, env, input, encoding: "utf8", timeout: 30_000 });
    assert.equal(r.status, success ? 0 : 2, String(r.error ?? "") + r.stdout + r.stderr);
    return r.stdout + r.stderr;
  };
  const run = (args: string[], input = "", success = true) => cliRun(["codemode", ...args], input, success);
  const manifest = join(project, ".sk.json");
  assert.match(run(["add", "example-mcp"], "", false), /--from <source:server>/);
  assert.equal(existsSync(manifest), false);
  assert.match(
    run(["add", "find-item", "--from", "example-mcp"], "1.0.0\nfind-item\n", false),
    /1\.1\.0  latest \(recommended\)/,
  );
  assert.match(run(["add", "find-item", "--from", "example-mcp@1.0.0"], "find-item\n", false), /--from example-mcp@1.0.0 --tool <name>/);
  assert.equal(existsSync(manifest), false);
  assert.match(run(["add", "find-item", "--from", "example-mcp@1.0.0", "--tool", "find-item"]), /sk codemode add find-item --from example-mcp@1.0.0 --tool find-item/);
  assert.equal(existsSync(join(project, ".agents", "skills", "find-item", "SKILL.md")), true);
  const saved = () => readFileSync(manifest, "utf8");
  const pin = () => JSON.parse(saved()).codeMode["npm-find-item"].npm.version;
  const initial = saved();
  assert.equal(pin(), "1.0.0");
  assert.match(run(["run", "find-item"], "", false), /--confirm npm-find-item.find-item/);
  assert.match(run(["run", "find-item", "--confirm", "find-item"]), /example-mcp@1.0.0/);
  assert.match(run(["update", "--check"]), /1\.0\.0  latest 1\.1\.0/);
  assert.equal(saved(), initial);
  run(["update", "find-item"], "\n");
  assert.equal(pin(), "1.1.0");
  writeFileSync(latest, "2.0.0");
  assert.match(run(["update", "example-mcp"], "\n\n"), /Changed input schemas: find-item/);
  assert.equal(pin(), "1.1.0");
  run(["update"], "\nupdate\n");
  assert.equal(pin(), "2.0.0");
  writeFileSync(latest, "3.0.0");
  assert.match(run(["update"], "\n", false), /missing find-item/);
  assert.equal(pin(), "2.0.0");
  const twoBins = ["add", "dual", "--from", "two-bins@1.0.0", "--tool", "find-item"];
  assert.match(run(twoBins, "", false), /client[\s\S]*server[\s\S]*--executable/);
  assert.match(run([...twoBins, "--executable", "server"]), /--from two-bins@1.0.0 --executable server --tool find-item/);
  assert.equal(JSON.parse(saved()).codeMode["npm-dual"].npm.executable, "server");

  mkdirSync(join(project, "config"));
  writeFileSync(
    join(project, "config", "mcporter.json"),
    JSON.stringify({ mcpServers: { tickets: { command: process.execPath, args: [fixture, "tickets"] } } }),
  );
  assert.match(run(["add", "ticket-lookup", "--from", "mcporter"], "mcporter:tickets\nlookup\n", false), /mcporter servers[\s\S]+mcporter:tickets/);
  run(["add", "ticket-lookup", "--from", "mcporter:tickets", "--tool", "lookup"]);
  assert.match(run(["run", "ticket-lookup", "--args", '{"id":"T-17"}']), /owner-42/);
  mkdirSync(join(home, ".codex"));
  writeFileSync(
    join(home, ".codex", "config.toml"),
    `[mcp_servers.people]\ncommand=${JSON.stringify(process.execPath)}\nargs=[${JSON.stringify(fixture)},"directory"]\n`,
  );
  assert.match(run(["add"], "person\ncodex:people\nlookup\n", false), /sk codemode add <task>/);
  assert.match(run(["add", "person"], "", false), /codex:people/);
  run(["add", "person", "--from", "codex:people", "--tool", "lookup"]);
  assert.match(run(["run", "person", "--args", '{"id":"owner-42"}']), /Ada/);
  cliRun(["add", "ticket-id", "--tool", "tickets.lookup"]);
  assert.equal(JSON.parse(saved()).workflows["ticket-id"].steps[0].tool, "mcporter:tickets.lookup");
  assert.match(run(["run", "ticket-id", "--args", '{"id":"T-18"}']), /owner-81/);
  for (const path of [
    ".claude/commands/ticket-id/SKILL.md",
    ".agents/skills/ticket-id/SKILL.md",
    ".opencode/commands/ticket-id.md",
  ]) {
    assert.match(readFileSync(join(project, path), "utf8"), /sk run ticket-id/);
  }
  const registered = saved();
  assert.match(cliRun(["add", "unknown-lookup", "--tool", "tickets.absent"], "", false), /unavailable or denied/);
  assert.equal(saved(), registered);
  assert.match(cliRun(["add", "contact", "--tool"], "", false), /--from/);
  run(["add", "contact", "--from", "codex:people", "--tool", "lookup"]);
  assert.match(run(["run", "contact", "--args", '{"id":"owner-42"}']), /Ada/);

  assert.match(
    run(["add", "ambiguous-tool", "--tool", "lookup"], "", false),
    /codex:people.lookup.*mcporter:tickets.lookup/,
  );
  run(["add", "tool-search", "--tool", "mcporter:tickets.lookup"]);
  assert.equal(JSON.parse(saved()).workflows["tool-search"].steps[0].tool, "mcporter:tickets.lookup");
  mkdirSync(join(home, ".codex-alt"));
  writeFileSync(join(home, ".codex-alt", "config.toml"), readFileSync(join(home, ".codex", "config.toml")));
  run(["add", "named-profile", "--from", "codex@alt:people", "--tool", "lookup"]);
  assert.match(cliRun(["run", "named-profile", "owner-42"]), /Ada/);

  // The two registries intentionally use the same server and tool names.
  writeFileSync(
    join(home, ".codex", "config.toml"),
    readFileSync(join(home, ".codex-alt", "config.toml"), "utf8") +
      `[mcp_servers.tickets]\ncommand=${JSON.stringify(process.execPath)}\nargs=[${JSON.stringify(fixture)},"directory"]\n`,
  );
  writeFileSync(join(project, "normalize.ts"), "export const clean = (id: string) => id.trim();");
  writeFileSync(
    join(project, "owner.ts"),
    'import { clean } from "./normalize.ts"; export default (row: {ownerId:string}) => ({id:clean(row.ownerId)});',
  );
  assert.match(
    cliRun(["add", "bad-source", "--tool", "tickets.lookup"], "", false),
    /multiple registrations.*codex:tickets.lookup.*mcporter:tickets.lookup/,
  );
  const register = [
    "add",
    "ticket-report",
    "--tool",
    "mcporter:tickets.lookup",
    "--script",
    "./owner.ts",
    "--tool",
    "codex:tickets.lookup",
    "--cli",
    process.execPath,
    "-e",
    'let s="";process.stdin.on("data", x=>s+=x).on("end",()=>console.log(JSON.stringify({owner:JSON.parse(s).name})))',
    "--confirmation", "ask",
  ];
  cliRun(register);
  const registeredFlow = JSON.parse(saved()).workflows["ticket-report"];
  assert.deepEqual(registeredFlow.steps.slice(0, 3), [
    { tool: "mcporter:tickets.lookup" },
    { script: "owner.ts" },
    { tool: "codex:tickets.lookup" },
  ]);
  const once = saved();
  cliRun(register);
  assert.equal(saved(), once);
  assert.match(run(["run", "ticket-report", "--args", '{"id":"T-17"}'], "", false), /confirm ticket-report.step4/);
  assert.match(
    run(["run", "ticket-report", "--args", '{"id":"T-17"}', "--confirm", "ticket-report.step4"]),
    /"owner": "Ada"/,
  );
  assert.match(
    run(["run", "ticket-report", "--args", '{"id":"T-18"}', "--confirm", "ticket-report.step4"]),
    /"owner": "Sam"/,
  );
  run(["add", "append-owner", "--tool", "mcporter:tickets.lookup"]);
  run(["add", "append-owner", "--append", "--tool", "codex:tickets.lookup"]);
  assert.match(cliRun(["run", "append-owner", "T-18"]), /Sam/);
  run(["add", "contact", "--append", "--from", "mcporter:tickets", "--tool", "lookup"]);
  assert.match(cliRun(["run", "contact", "lookup"], "", false), /qualified tool/);
  assert.match(cliRun(["run", "contact", "mcporter:tickets.lookup", "T-17"]), /owner-42/);
  cliRun(["add", "pure", "--script", "owner.ts"]);
  assert.match(run(["run", "pure", "--args", '{"ownerId":" x "}']), /"id": "x"/);
  writeFileSync(
    join(project, "format.ts"),
    'import { clean } from "./normalize.ts"; export const format=(ticket:{ownerId:string}, person:{name:string}) => clean(ticket.ownerId)+"/"+person.name;',
  );
  run([
    "add",
    "standup",
    "--tool",
    "mcporter:tickets.lookup",
    "--tool",
    "codex:tickets.lookup",
    "--script",
    "./format.ts#format",
  ]);
  assert.match(cliRun(["run", "standup", "T-17"]), /owner-42\/Ada/);

  const modules = join(project, "modules"),
    dep = join(modules, "node_modules", "person-label");
  mkdirSync(dep, { recursive: true });
  writeFileSync(
    join(dep, "package.json"),
    JSON.stringify({ name: "person-label", type: "module", exports: "./label.js" }),
  );
  writeFileSync(join(dep, "label.js"), "export default id => 'person ' + id;");
  writeFileSync(
    join(modules, "report.ts"),
    'import label from "person-label"; export const render = (id: string) => label(id);',
  );
  run(["add", "render-person", "--script", "./modules/report.ts#render"]);
  const nested = join(project, "nested");
  mkdirSync(nested);
  assert.match(cliRun(["run", "render-person", "42"], "", true, nested), /person 42/);
  if (process.platform !== "win32") {
    symlinkSync(cli, join(bin, "sk"));
    const result = cliRun(["codemode", "add", "quoted", "--script", "../modules/report.ts#render", "--cli",
      process.execPath, "-p", "process.argv[1]", "owner's $HOME costs `five`", "--confirmation", "ask"], "", true, nested);
    const command = result.split("\n").find(line => line.startsWith("sk codemode add quoted "))!;
    const shadow = join(root, "shadow"), subdir = join(shadow, "nested");
    mkdirSync(subdir, { recursive: true });
    mkdirSync(join(shadow, ".git"));
    symlinkSync(modules, join(shadow, "modules"));
    const replay = spawnSync("/bin/sh", ["-c", command], { cwd: subdir, env, input: "", encoding: "utf8" });
    assert.equal(replay.status, 0, replay.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(shadow, ".sk.json"), "utf8")).workflows.quoted, JSON.parse(saved()).workflows.quoted);
  }
  assert.match(cliRun(["add", "absent", "--tool", "cursor:tickets.lookup"], "", false), /unknown MCP server/);

});
