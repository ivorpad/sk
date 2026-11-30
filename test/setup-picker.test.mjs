import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import test from "node:test";
import { setupCommand, adoptionResolutionCommands } from "../src/setup-picker.mjs";

const cwd = fileURLToPath(new URL("../",import.meta.url));
const module = fileURLToPath(new URL("../src/setup-picker.mjs",import.meta.url));
const terminal = "data:text/javascript," + encodeURIComponent(`
  Object.assign(process.stdin, { isTTY:true, setRawMode(raw) {this.isRaw=raw;return this;} });
  Object.assign(process.stdout, {isTTY:true,columns:120,rows:40});
`);
const args = ["--import",terminal,"--input-type=module","-e"];

test("setup replay spells the selected profiles, source and conflict choices",()=>{
  const command = setupCommand({agent:"claude@work,codex@alt",dir:"./my skills",resolve:new Map([["pdf","both"]])});
  assert.equal(command,"sk setup --agent claude@work,codex@alt --dir './my skills' --resolve pdf=both");
  assert.deepEqual(adoptionResolutionCommands({skipped:["pdf"]},[{agent:"codex",id:"alt"}],{}),["sk setup --agent codex@alt --adopt --resolve pdf=both"]);
});

test("setup picker cancels before any filesystem change",async t=>{
  const home=mkdtempSync(join(tmpdir(),"sk-picker-cancel-"));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const script = `
    const {chooseSetup,SetupCancelled}=await import(${JSON.stringify(module)});
    try { await chooseSetup({agents:[{bin:{path:'/bin/agent'},profiles:[{agent:'claude',id:'work',dir:process.env.HOME,tier:'active',ticked:true}]}],options:{}}); }
    catch(e) {if (!(e instanceof SetupCancelled)) throw e; console.log('CANCELLED');}
  `;
  const child=spawn(process.execPath,[...args,script],{cwd,env:{HOME:home,PATH:"",TERM:"xterm-256color"},timeout:5000});
  const complete=once(child,"close");
  let out="",err="",sent=false;
  child.stderr.setEncoding("utf8").on("data",chunk=>{err+=chunk;});
  child.stdout.setEncoding("utf8").on("data",chunk=>{
    out+=stripVTControlCharacters(chunk);
    if(!sent && out.includes("Which agents and profiles")){sent=true;child.stdin.write("\x1b");}
    if(out.includes("CANCELLED"))child.stdin.end();
  });
  const [code]=await complete;
  assert.equal(code,0,err+out);
  assert.match(out,/CANCELLED/);
  assert.deepEqual(readdirSync(home),[]);
});

test("setup picker honors complete flags without reading terminal input",()=>{
  const script = `const {chooseSetup}=await import(${JSON.stringify(module)}); console.log(JSON.stringify(await chooseSetup({agents:[],options:{agent:'claude@work',empty:true}})));`;
  const child=spawnSync(process.execPath,[...args,script],{cwd,env:{HOME:tmpdir(),PATH:"",TERM:"xterm-256color"},input:"",encoding:"utf8",timeout:5000});
  assert.equal(child.status,0,child.stderr+child.stdout);
  assert.match(child.stdout,/"agent":"claude@work","empty":true/);
  assert.ok(!child.stdout.includes("Which agents"));
});

test("Windows profiles appear as diagnostics and cannot be selected", () => {
  const script = `
    const {chooseSetup}=await import(${JSON.stringify(module)});
    try {
      await chooseSetup({
        agents:[{profiles:[{agent:'claude',id:'windows',dir:'/mnt/c/Users/test/.claude',readOnly:true}]}],
        windowsProfiles:[{dir:'/mnt/c/Users/test/.codex',reason:'Windows agents, set up from Windows'}],
        options:{empty:true}
      });
      process.exitCode=1;
    } catch (error) {
      if (error.message !== 'No agent profiles available') throw error;
    }
  `;
  const child = spawnSync(process.execPath, [...args, script], {
    cwd, env: { HOME: tmpdir(), PATH: "", TERM: "xterm-256color" },
    input: "", encoding: "utf8", timeout: 5000,
  });
  assert.equal(child.status, 0, child.stderr + child.stdout);
  const output = stripVTControlCharacters(child.stdout);
  assert.match(output, /Windows profiles \(read only\)/);
  assert.match(output, /\/mnt\/c\/Users\/test\/\.claude/);
  assert.match(output, /\/mnt\/c\/Users\/test\/\.codex/);
  assert.match(output, /Windows agents, set up from Windows/);
  assert.ok(!output.includes("Which agents and profiles"));
});

test("MCP summaries print the active registration selector for every agent", () => {
  const script = `
    const {summarizeSources}=await import(${JSON.stringify(module)});
    summarizeSources({mcp:[{name:'people',defs:[
      {profile:'cursor@default'}, {profile:'opencode@default'},
      {profile:'codex@work',registration:'codex'}
    ]}]});
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /sk codemode add my-tools --from cursor:people/);
  assert.match(child.stdout, /  opencode:people/);
  assert.match(child.stdout, /  codex:people/);
  assert.ok(!child.stdout.includes("@default"));
});

test("MCP next-command hints use a usable selected profile and can print last", () => {
  const script = `
    const {summarizeSources}=await import(${JSON.stringify(module)});
    const def={profile:'codex@work',registration:'codex@work',fingerprint:'a'};
    const next=summarizeSources({
      warnings:[{file:'/config/broken.json',problem:'could not read configuration'}],
      windowsProfiles:[{dir:'/mnt/c/Users/test/.claude',reason:'Windows agents, set up from Windows'}],
      mcp:[
        {name:'lib',defs:[def]},
        {name:'unselected',defs:[{...def,profile:'claude@default',registration:'claude'}]},
        {name:'other-project',defs:[{...def,project:'/unrelated/project'}]},
        {name:'conflict',defs:[def,{...def,fingerprint:'b'}]},
        {name:'people',defs:[{...def,env:{TOKEN:'fixture-credential'}}]}
      ]
    },{targets:[{agent:'codex',id:'work'}],hint:false});
    console.log('Restart your agent; run sk doctor');
    if(next) console.log(next);
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /MCP discovery: \/config\/broken.json/);
  assert.match(child.stdout, /Windows agents, set up from Windows/);
  assert.match(child.stdout, /Restart your agent; run sk doctor\nsk codemode add my-tools --from codex@work:people\n$/);
  assert.equal(child.stdout.match(/sk codemode add/g)?.length, 1);
  for (const excluded of ["codex@work:lib", "unselected", "other-project", "conflict", "fixture-credential"]) assert.ok(!child.stdout.includes(excluded));
});
