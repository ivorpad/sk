import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const cli = fileURLToPath(new URL("../../skills/sk/scripts/sk.js", import.meta.url));
export const fixtureCredentials = ["SK_FIXTURE_ENV_CREDENTIAL", "SK_FIXTURE_HEADER_CREDENTIAL", "SK_FIXTURE_CODEX_CREDENTIAL"];

export function writeFile(home, path, text, { mode = 0o600 } = {}) {
  const file = join(home, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, { mode });
  return file;
}

export function writeSkill(home, path, name, body = name) {
  return writeFile(home, join(path, "SKILL.md"), `---\nname: ${name}\ndescription: ${name} fixture\n---\n${body}\n`);
}

export function snapshotTree(dir) {
  const rows = [];
  function visit(path) {
    const stat = lstatSync(path);
    const entry = { path: relative(dir, path).replaceAll("\\", "/") || ".", mode: stat.mode & 0o777 };
    if (stat.isSymbolicLink()) rows.push({ ...entry, link: readlinkSync(path) });
    else if (stat.isDirectory()) {
      rows.push({ ...entry, directory: true });
      for (const name of readdirSync(path).sort()) visit(join(path, name));
    } else rows.push({ ...entry, bytes: readFileSync(path).toString("base64") });
  }
  if (existsSync(dir)) visit(dir);
  return rows;
}

function nodeStub(file, code) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `#!${process.execPath}\n${code}\n`, { mode: 0o755 });
  return file;
}

export function createSetupHome(t, { agents = ["claude"], full = false, mcporter = "missing" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "sk-setup-plan-"));
  t?.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), bin = join(root, "bin"), project = join(root, "project");
  for (const dir of [home, bin, project, join(root, "tmp")]) mkdirSync(dir);
  const agentLog = join(root, "agent-invocations.jsonl");
  const porterLog = join(root, "mcporter-invocations.jsonl");
  const serverLog = join(root, "mcp-launches.jsonl");
  symlinkSync(process.execPath, join(bin, process.platform === "win32" ? "node.exe" : "node"));
  const env = {
    HOME: home, USERPROFILE: home, PATH: bin, TERM: "dumb", NO_COLOR: "1", SK_DISCOVERY_SYSTEM_PATHS: "0",
    XDG_CONFIG_HOME: join(home, ".config"), XDG_DATA_HOME: join(home, ".local", "share"), XDG_STATE_HOME: join(home, ".local", "state"),
    SK_MANIFEST: join(home, ".config", "sk", "manifest.json"), SK_STATE: join(home, ".local", "state", "sk"), SKILLS_HOME: join(home, ".skills"),
    TMPDIR: join(root, "tmp"), TMP: join(root, "tmp"), TEMP: join(root, "tmp"),
    SK_FIXTURE_AGENT_LOG: agentLog, SK_FIXTURE_PORTER_LOG: porterLog, SK_FIXTURE_SERVER_LOG: serverLog,
  };
  const versions = { claude: "2.1.332 (Claude Code)", codex: "codex-cli 0.172.0", "cursor-agent": "2026.11.22-e9042b2", cursor: "2.2.0", opencode: "2.4.2" };
  function installAgent(agent, location = bin) {
    const name = agent === "cursor" ? "cursor-agent" : agent === "cursor-ide" ? "cursor" : agent;
    // claude mcp add-json and claude mcp remove change the profile's .claude.json as Claude's CLI does.
    const mcp = name !== "claude" ? "" : `const a=process.argv.slice(2); if(a[0]==='mcp'){const p=require('node:path'); const f=process.env.CLAUDE_CONFIG_DIR?p.join(process.env.CLAUDE_CONFIG_DIR,'.claude.json'):p.join(process.env.HOME,'.claude.json'); const c=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{}; c.mcpServers??={}; if(a[1]==='add-json'){if(c.mcpServers[a[4]]){console.error('already exists');process.exit(1);} c.mcpServers[a[4]]=JSON.parse(a[5]);} else if(a[1]==='remove'){if(!c.mcpServers[a[2]])process.exit(1); delete c.mcpServers[a[2]];} fs.writeFileSync(f,JSON.stringify(c,null,2)+'\\n'); process.exit(0);} `;
    return nodeStub(join(location, name), `const fs=require('node:fs'); fs.appendFileSync(process.env.SK_FIXTURE_AGENT_LOG,JSON.stringify({name:${JSON.stringify(name)},args:process.argv.slice(2)})+'\\n'); ${mcp}console.log(${JSON.stringify(versions[name] ?? "1.0.0")});`);
  }
  function installMcporter(state, location = bin) {
    const version = state === "old" ? "0.7.0" : state === "ancient" ? "0.3.6" : "0.17.1";
    return nodeStub(join(location, "mcporter"), `
const fs=require('node:fs');
const args=process.argv.slice(2);
fs.appendFileSync(process.env.SK_FIXTURE_PORTER_LOG,JSON.stringify(args)+'\\n');
if (${JSON.stringify(state)}==='broken') { console.error('fixture mcporter crash'); process.exit(1); }
if (args.includes('--version')) { console.log(${JSON.stringify(version)}); process.exit(0); }
const pathIndex=args.indexOf('--path');
if (args.includes('import') && pathIndex>=0) {
  const file=args[pathIndex+1];
  try { const data=JSON.parse(fs.readFileSync(file,'utf8')); console.log(JSON.stringify({entries:Object.entries(data.mcpServers??{}).map(([name,entry])=>({name,entry}))})); }
  catch { console.log(JSON.stringify({entries:[]})); }
} else if (args.includes('config') && args.includes('list')) console.log(JSON.stringify({servers:[]}));
else { console.error('unexpected fixture mcporter operation'); process.exit(1); }
`);
  }
  const server = nodeStub(join(bin, "fixture-mcp"), `
const fs=require('node:fs'); const readline=require('node:readline');
fs.appendFileSync(${JSON.stringify(serverLog)},JSON.stringify(process.argv.slice(2))+'\\n');
readline.createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params}=JSON.parse(line); if(id===undefined)return;
 const tool={name:'lookup',description:'Look up a person',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}};
 let result;
 if(method==='initialize')result={protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fixture-people',version:'1'}};
 else if(method==='tools/list')result={tools:[tool]};
 else if(method==='tools/call')result={structuredContent:{name:params.arguments.id==='owner-42'?'Ada':'Sam'},content:[{type:'text',text:JSON.stringify({name:params.arguments.id==='owner-42'?'Ada':'Sam'})}]};
 else result={};
 console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
});
`);
  for (const agent of agents) installAgent(agent);
  if (mcporter !== "missing") installMcporter(mcporter);
  if (full) {
    for (const dir of [".claude/projects", ".claude-work/projects", ".claude-worktrees", ".claude-monitor", ".codex", ".codex-alt", ".codex-chatgpt-web", ".cursor", ".cursor-tools", ".config/opencode"]) mkdirSync(join(home, dir), { recursive: true });
    const entry = { command: server, env: { TOKEN: fixtureCredentials[0] } };
    writeFile(home, ".claude.json", JSON.stringify({ mcpServers: { "c-user": entry }, projects: { [project]: { mcpServers: { "c-local": { command: server } } } } }));
    writeFile(home, ".claude-work/.claude.json", JSON.stringify({ mcpServers: { "c-work": { type: "http", url: "https://example.invalid/mcp", headers: { Authorization: fixtureCredentials[1] } } } }));
    writeFile(home, ".claude/settings.json", '{"enabledPlugins":{"fixture@market":true}}');
    writeFile(home, ".claude-work/settings.json", "{}");
    writeFile(home, ".claude-monitor/.claude.json", "{}");
    const plugin = join(home, ".claude/plugins/cache/market/fixture/1.0");
    writeFile(home, ".claude/plugins/cache/market/fixture/1.0/.mcp.json", JSON.stringify({mcpServers:{"c-plugin":{command:server,args:["${CLAUDE_PLUGIN_ROOT}"]}}}));
    writeFile(home, ".claude/plugins/installed_plugins.json", JSON.stringify({ version: 2, plugins: { "fixture@market": [{ installPath: plugin }] } }));
    writeFile(home, ".claude/mcp.json", JSON.stringify({ mcpServers: { "c-not-loaded": { command: server } } }));
    writeFile(home, ".codex/config.toml", `[mcp_servers.people]\ncommand = ${JSON.stringify(server)}\n[mcp_servers.people.env]\nKEY = ${JSON.stringify(fixtureCredentials[2])}\n`);
    writeFile(home, ".codex-alt/config.toml", `[mcp_servers.people]\ncommand = ${JSON.stringify(server)}\nargs = ["alternate"]\n`);
    writeFile(home, ".codex-alt/auth.json", "{}");
    writeFile(home, ".cursor/mcp.json", JSON.stringify({ mcpServers: { cur: { command: server } } }));
    writeFile(home, ".cursor/cli-config.json", "{}");
    writeFile(home, ".config/opencode/opencode.jsonc", `{\n // fixture\n "mcp": {"oc": {"type":"local","command":[${JSON.stringify(server)}]}}\n}\n`);
    writeFile(home, ".mcporter/mcporter.json", JSON.stringify({ mcpServers: { "mp-own": { command: server } } }));
    for (const [path, name, body] of [[".claude/skills/vault","vault"],[".claude/skills/pdf","pdf","claude revision"],[".claude-work/skills/vault","vault"],[".claude-work/skills/work-only","work-only"],[".codex/skills/vault","vault"],[".codex/skills/pdf","pdf","codex revision"],[".cursor/skills/cur-skill","cur-skill"],[".config/opencode/skills/oc-skill","oc-skill"],[".agents/skills/shared-one","shared-one"]]) writeSkill(home,path,name,body);
    const recent = new Date(Date.now() - 86400000);
    for (const path of [".claude-work/projects", ".codex-alt/auth.json"]) utimesSync(join(home,path),recent,recent);
  }
  function run(args, { env: extraEnv, cwd = project, input = "", timeout = 30000 } = {}) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, env: { ...env, ...extraEnv }, input, encoding: "utf8", timeout });
    if (result.error) throw result.error;
    return { ...result, output: result.stdout + result.stderr };
  }
  function records(file) {
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
  }
  return { root, home, bin, project, env, server, agentLog, porterLog, serverLog, installAgent, installMcporter, run, records, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
