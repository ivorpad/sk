import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { jevRank, choice } from "../skills/sk/scripts/find.mjs";

const candidates = ["one", "two"].map(name=>({name,description:"Public description",path:"private/"+name}));
const answer = (probabilities,choice) => ({type:"choice",confidence:probabilities[choice],choice,probabilities});

test("rank grounds both passes, includes observed quality and can change the lexical order", async ()=>{
  let calls=0;
  const ranked = await jevRank(candidates,"request","constraint",new Map([["private/two",{days28d:2}]]), async(state,questions)=>{
    calls++;
    assert.equal(state.context,"constraint");
    assert.doesNotMatch(JSON.stringify([state,questions]),/private\//);
    if(questions.rank) return {rank:answer({none:0.05,s0:0.6,s1:0.35},"s0")};
    assert.deepEqual(state.candidates.s1.observations,{days28d:2});
    assert.equal(state.candidates.s0.observations,undefined);
    return {s0:{type:"noul",noul:0.6},s1:{type:"noul",noul:0.9}};
  });
  assert.equal(calls,2);
  assert.deepEqual(ranked.map(s=>s.name),["two","one"]);
});
test("a wide abstention ends the search and an invented candidate fails validation", async ()=>{
  const hits=await jevRank(candidates,"request","",new Map(),async()=>({rank:answer({none:1,s0:0,s1:0},"none")}));
  assert.deepEqual(hits,[]);
  assert.throws(()=>choice(answer({none:0,unknown:1},"unknown"),["none","s0"]),/invalid/);
});
test("missing key falls back to offline search including sk itself", t=>{
  const root=mkdtempSync(join(tmpdir(),"sk-find-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,"skills","sk"),{recursive:true});
  writeFileSync(join(root,"skills","sk","SKILL.md"),"---\nname: sk\ndescription: Synthetic search tool\n---\n");
  const cli=fileURLToPath(new URL("../skills/sk/scripts/sk.mjs",import.meta.url));
  const result=spawnSync(process.execPath,[cli,"find","--jev","--json","--local","search"],{encoding:"utf8",cwd:root,env:{PATH:process.env.PATH,HOME:root,SKILLS_HOME:join(root,"skills"),SK_MANIFEST:join(root,"manifest.json")}});
  assert.equal(result.status,0,result.stderr);
  const output=JSON.parse(result.stdout);
  assert.equal(output.method,"keyword");
  assert.equal(output.hits[0].name,"sk");
  assert.match(output.warning,/TYPESAFE_API_KEY/);
});
