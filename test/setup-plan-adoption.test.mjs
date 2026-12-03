import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import test from "node:test";
import { cli, createSetupHome, snapshotTree, writeSkill } from "./fixtures/setup-home.mjs";

function run(f,args,code=0) {
  const result=f.run(args);
  assert.equal(result.status,code,result.output);
  return result.output;
}
function revisions(home) {
  const result=new Set();
  function visit(path) {
    for(const entry of readdirSync(path,{withFileTypes:true})) {
      const file=join(path,entry.name);
      if(entry.isDirectory())visit(file);
      else if(entry.name==="SKILL.md")result.add(readFileSync(file,"utf8"));
    }
  }
  visit(home);
  return result;
}

test("built setup adopts unrelated skills, replays a skipped conflict and preserves every revision on uninstall",t=>{
  const f=createSetupHome(t,{agents:["claude","codex"],full:true});
  const before=revisions(f.home);
  const pdfA=readFileSync(join(f.home,".claude/skills/pdf/SKILL.md"),"utf8");
  const pdfB=readFileSync(join(f.home,".codex/skills/pdf/SKILL.md"),"utf8");
  const output=run(f,["setup","--adopt","--agent","claude@default,codex@default"]);
  assert.match(output,/sk setup adopt --agent claude@default,codex@default --resolve pdf=both/);
  assert.ok(existsSync(join(f.home,".skills/vault/SKILL.md")));
  assert.ok(existsSync(join(f.home,".skills/shared-one/SKILL.md")));
  assert.ok(existsSync(join(f.home,".claude/skills/pdf/SKILL.md")));
  assert.ok(existsSync(join(f.home,".codex/skills/pdf/SKILL.md")));
  run(f,["setup","--adopt","--agent","claude@default,codex@default","--resolve","pdf=both"]);
  run(f,["setup","--adopt","--agent","claude@default,codex@default","--resolve","pdf=both"]);
  assert.equal(readFileSync(join(f.home,".skills/pdf-claude-default/SKILL.md"),"utf8"),pdfA);
  assert.equal(readFileSync(join(f.home,".skills/pdf-codex-default/SKILL.md"),"utf8"),pdfB);
  assert.match(run(f,["use","pdf-codex-default"]),/codex revision/);
  run(f,["uninstall"]);
  run(f,["uninstall"]);
  const after=revisions(f.home);
  for(const revision of before)assert.ok(after.has(revision),"Lost revision " + revision);
  assert.equal(readFileSync(join(f.home,".claude/skills/pdf/SKILL.md"),"utf8"),pdfA);
  assert.equal(readFileSync(join(f.home,".codex/skills/pdf/SKILL.md"),"utf8"),pdfB);
});

const terminal="data:text/javascript,"+encodeURIComponent(`
Object.assign(process.stdin,{isTTY:true,setRawMode(raw){this.isRaw=raw;return this;}});
Object.assign(process.stdout,{isTTY:true,columns:120,rows:40});
`);
async function pick(f,args,cancel=false,prompt="Which agents and profiles") {
  const child=spawn(process.execPath,["--import",terminal,cli,...args],{cwd:f.project,env:{...f.env,TERM:"xterm-256color"},timeout:15000});
  const complete=once(child,"close");
  let output="",error="",sent=false,recorded=false,ranked=false;
  child.stderr.setEncoding("utf8").on("data",chunk=>{error+=chunk;});
  child.stdout.setEncoding("utf8").on("data",chunk=>{
    output+=stripVTControlCharacters(chunk);
    if(!sent && output.includes(prompt)){sent=true;child.stdin.write(cancel?"\x1b":"\r");}
    // Setup asks where usage records go; Enter keeps them off.
    if(sent && !cancel && !recorded && output.includes("Record which skills")){recorded=true;child.stdin.write("\r");}
    // It then asks about Jev ranking; Enter keeps keyword search.
    if(recorded && !ranked && output.includes("Rank sk find results")){ranked=true;child.stdin.write("\r");}
    if(output.includes("Restart open agent sessions")||output.includes("Setup cancelled"))child.stdin.end();
  });
  const [code]=await complete;
  assert.equal(code,0,error+output);
  return output;
}

test("built setup cancellation leaves a fresh home byte-identical",async t=>{
  const f=createSetupHome(t);
  const before=snapshotTree(f.home);
  const out=await pick(f,["setup"],true);
  assert.match(out,/Setup cancelled/);
  assert.deepEqual(snapshotTree(f.home),before);
});

test("built setup picker and its printed command produce the same native configuration",async t=>{
  const first=createSetupHome(t), second=createSetupHome(t);
  for(const f of [first,second])writeSkill(f.home,".claude/skills/sample","sample","picker fixture");
  const output=await pick(first,["setup","--adopt"]);
  const replay=output.split("\n").find(line=>line.startsWith("sk setup adopt --agent"));
  assert.equal(replay,"sk setup adopt --agent claude@default --telemetry off");
  run(second,replay.split(" ").slice(1));
  for(const file of [".claude.json",".claude/settings.json",".sk/config.json"]) {
    const normalize=(f)=>existsSync(join(f.home,file))?readFileSync(join(f.home,file),"utf8").replaceAll(f.home,"<home>").replaceAll(f.root,"<fixture>"):undefined;
    assert.equal(normalize(first),normalize(second),file);
  }
  assert.match(run(first,["use","sample"]),/picker fixture/);
  assert.match(run(second,["use","sample"]),/picker fixture/);
});


test("cancelling an adoption conflict preserves both originals and writes no setup state",async t=>{
  const f=createSetupHome(t,{agents:["claude","codex"],full:true});
  const before=snapshotTree(f.home);
  const out=await pick(f,["setup","--adopt","--agent","claude@default,codex@default"],true,"Adopt pdf?");
  assert.match(out,/Different copies of pdf/);
  assert.match(out,/Setup cancelled/);
  assert.deepEqual(snapshotTree(f.home),before);
});
