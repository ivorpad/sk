import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { jevRank, choice } from "../src/find.ts";

const candidates = ["one", "two"].map(name=>({name,description:"Public description",path:"private/"+name}));
const answer = (probabilities,choice) => ({type:"choice",confidence:probabilities[choice],choice,probabilities});

test("rank asks over skill names, keeps paths local and lets the fit pass reorder", async ()=>{
  let calls=0;
  const ranked = await jevRank(candidates,"request","constraint", async(state,questions)=>{
    calls++;
    assert.equal(state.context,"constraint");
    assert.doesNotMatch(JSON.stringify([state,questions]),/private\//);
    if(questions.best){
      assert.deepEqual(Object.keys(questions.best.criteria),["one","two"]);
      assert.deepEqual(Object.keys(state.skills),["one","two"]);
      return {anyFits:{type:"noul",noul:0.9},best:answer({one:0.6,two:0.4},"one")};
    }
    assert.equal(state.skills,undefined);
    assert.deepEqual(Object.values(questions).map(q=>q.instructions.skill.name),["one","two"]);
    return {fit0:{type:"noul",noul:0.75},fit1:{type:"noul",noul:0.9}};
  });
  assert.equal(calls,2);
  assert.deepEqual(ranked.map(s=>s.name),["two","one"]);
});
test("unsettled fits show only when no skill clearly fits", async ()=>{
  const run=(fit0,fit1)=>jevRank(candidates,"request","",async(state,questions)=>questions.best
    ?{anyFits:{type:"noul",noul:0.9},best:answer({one:0.6,two:0.4},"one")}
    :{fit0:{type:"noul",noul:fit0},fit1:{type:"noul",noul:fit1}});
  assert.deepEqual((await run(0.5,0.9)).map(s=>s.name),["two"]);
  assert.deepEqual((await run(0.5,0.4)).map(s=>s.name),["one","two"]);
  assert.deepEqual((await run(0.2,0.1)).map(s=>s.name),[]);
});
test("a skill name two sources share gets a suffix", async ()=>{
  const twins=[{name:"one",description:"a",path:"x/one"},{name:"one",description:"b",path:"y/one"}];
  let options;
  await jevRank(twins,"request","",async(_state,questions)=>{ options=Object.keys(questions.best.criteria); return {anyFits:{type:"noul",noul:0.1}}; });
  assert.deepEqual(options,["one","one-2"]);
});
test("a large library goes to Jev in groups, and a group with nothing that fits drops out", async ()=>{
  const many=Array.from({length:200},(_,i)=>({name:"s"+i,description:"d",path:"p/"+i}));
  const groups=[];
  const ranked=await jevRank(many,"request","",async(state,questions)=>{
    if(!questions.best) return Object.fromEntries(Object.keys(questions).map(id=>[id,{type:"noul",noul:0.8}]));
    const names=Object.keys(state.skills); groups.push(names.length);
    const probabilities=Object.fromEntries(names.map(n=>[n,n===names[0]?1:0]));
    return {anyFits:{type:"noul",noul:names.includes("s0")?0.1:0.9},best:answer(probabilities,names[0])};
  });
  assert.deepEqual(groups.sort(),[150,50]);
  assert.deepEqual(ranked.map(s=>s.name),["s150"]);
});
test("a low any-fits answer ends the search and an invented candidate fails validation", async ()=>{
  const hits=await jevRank(candidates,"request","",async()=>({anyFits:{type:"noul",noul:0.2},best:answer({one:1,two:0},"one")}));
  assert.deepEqual(hits,[]);
  assert.throws(()=>choice(answer({one:0,unknown:1},"unknown"),["one","two"]),/invalid/);
});

function library(t){
  const root=mkdtempSync(join(tmpdir(),"sk-find-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,"skills","sk"),{recursive:true});
  writeFileSync(join(root,"skills","sk","SKILL.md"),"---\nname: sk\ndescription: Synthetic search tool\n---\n");
  const cli=fileURLToPath(new URL("../dist/sk.js",import.meta.url));
  const env={PATH:process.env.PATH,HOME:root,SKILLS_HOME:join(root,"skills"),SK_MANIFEST:join(root,"manifest.json")};
  const sk=(args,extra={})=>spawnSync(process.execPath,[cli,...args],{encoding:"utf8",cwd:root,env:{...env,...extra}});
  return {root,sk};
}

test("keyword search ranks the named task first in a whole request and keeps the branch control", t => {
  const { root, sk } = library(t);
  const skills = {
    "ledger-sync": "Push the weekly finance ledger export to reporting.",
    "git-push": "Push the current branch to the remote.",
    "command-runner": "How do I run this command? Give it the exact command and run it myself.",
    "command-guide": "Give me the command and I'll run it myself.",
  };
  for (const [name, description] of Object.entries(skills)) {
    const dir = join(root, "skills", name);
    mkdirSync(dir);
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n`);
  }
  function find(query) {
    const result = sk(["find", "--keyword", "--local", "--json", query]);
    assert.equal(result.status, 0, result.stderr);
    const { method, hits } = JSON.parse(result.stdout);
    assert.equal(method, "keyword");
    return hits.map(hit => hit.name);
  }
  assert.equal(find("How do I push this week's finance ledger export to reporting? Give me the exact command. I'll run it myself.")[0], "ledger-sync");
  const branch = find("push my branch to the remote");
  assert.equal(branch[0], "git-push");
  assert.ok(!branch.includes("ledger-sync"));
});

test("keyword search finds a skill typed as a slash command, a $mention or a pack/name path", t => {
  const { root, sk } = library(t);
  const skills = {
    interrogate: "Adversaries try to break a change.",
    tdd: "Write a failing test first.",
    "git-pull": "Pull the latest main into my branch.",
  };
  for (const [name, description] of Object.entries(skills)) {
    const dir = join(root, "skills", name);
    mkdirSync(dir);
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n`);
  }
  const first = query => {
    const result = sk(["find", "--keyword", "--json", query]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).hits[0]?.name;
  };
  assert.equal(first("/interrogate"), "interrogate");
  assert.equal(first("/interrogate my branch"), "interrogate");
  assert.equal(first("run /tdd on this bug"), "tdd");
  assert.equal(first("$tdd"), "tdd");
  assert.equal(first("pstack/interrogate"), "interrogate");
});

test("sk use takes a library skill typed as /name, $name or pack/name before any path or repository", t => {
  const { root, sk } = library(t);
  const pack = join(root, "skills", "eng", "pstack");
  mkdirSync(join(pack, "skills", "interrogate"), { recursive: true });
  writeFileSync(join(pack, "plugin.json"), '{"name":"pstack"}');
  writeFileSync(join(pack, "skills", "interrogate", "SKILL.md"), "---\nname: interrogate\ndescription: Adversaries break a change.\n---\nBODY-INTERROGATE\n");
  mkdirSync(join(root, "skills", "tdd"));
  writeFileSync(join(root, "skills", "tdd", "SKILL.md"), "---\nname: tdd\ndescription: Failing test first.\n---\nBODY-TDD\n");
  const use = target => {
    const result = sk(["use", target], { CI: "1" });
    assert.equal(result.status, 0, target + ": " + result.stderr);
    return result.stdout;
  };
  for (const target of ["/interrogate", "$interrogate", "pstack/interrogate", "/pstack:interrogate"])
    assert.match(use(target), /BODY-INTERROGATE/, target);
  assert.match(use("/tdd"), /BODY-TDD/);
  // A real folder at the typed path still wins over the library.
  const folder = join(root, "own", "tdd");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "SKILL.md"), "---\nname: tdd\ndescription: Mine.\n---\nBODY-OWN\n");
  assert.match(use(folder), /BODY-OWN/);
});

test("keyword search keeps a slash the library has as written, and reads pack/name as the id pack:name", t => {
  const { root, sk } = library(t);
  const write = (dir, name, description) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n`);
  };
  write(join(root, "skills", "pipeline"), "pipeline", "Set up CI/CD for a repository.");
  write(join(root, "skills", "compact"), "compact", "CI CI CD CD");
  const pack = join(root, "skills", "eng", "pstack");
  mkdirSync(pack, { recursive: true });
  writeFileSync(join(pack, "plugin.json"), '{"name":"pstack"}');
  write(join(pack, "skills", "review"), "review", "Look at code");
  write(join(pack, "skills", "review-extra"), "review-extra", "Review a document");
  const names = query => {
    const result = sk(["find", "--keyword", "--json", query]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).hits.map(hit => hit.name);
  };
  assert.deepEqual(names("CI/CD"), ["pipeline"]);
  assert.equal(names("pstack/review")[0], "pstack:review");
  assert.deepEqual(names("pstack/review"), names("pstack:review"));
});

test("owner/repo with --skill is a repository even when the library has owner:repo", t => {
  const { root, sk } = library(t);
  const pack = join(root, "skills", "eng", "pstack");
  mkdirSync(join(pack, "skills", "review"), { recursive: true });
  writeFileSync(join(pack, "plugin.json"), '{"name":"pstack"}');
  writeFileSync(join(pack, "skills", "review", "SKILL.md"), "---\nname: review\ndescription: Look at code.\n---\nBODY-REVIEW\n");
  // A runner that records its arguments and fetches nothing.
  const log = join(root, "runner.log");
  const runner = join(root, "npx");
  writeFileSync(runner, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nexit 1\n`, { mode: 0o755 });
  const env = { CI: "1", SK_RUNNER: "npx", PATH: root + ":" + process.env.PATH };
  for (const verb of ["use", "link"]) {
    writeFileSync(log, "");
    const result = sk([verb, "pstack/review", "--skill", "other"], env);
    assert.doesNotMatch(result.stdout + result.stderr, /BODY-REVIEW|skills\/review/, verb);
    assert.match(readFileSync(log, "utf8"), /pstack\/review( .*)? --skill other/, verb);
  }
  writeFileSync(log, "");
  assert.match(sk(["use", "pstack/review"], env).stdout, /BODY-REVIEW/);
  assert.equal(readFileSync(log, "utf8"), "");
});

test("a name as each agent's menu shows it loads that skill, loose or grouped, in use, link and find", t => {
  const { root, sk } = library(t);
  const write = (dir, name, body) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${body} skill.\n---\n${body}\n`);
  };
  write(join(root, "skills", "vault"), "vault", "BODY-LOOSE");
  write(join(root, "skills", "security", "vault"), "vault", "BODY-GROUP");
  write(join(root, "skills", "tdd"), "tdd", "BODY-TDD");
  write(join(root, ".claude", "skills", "solo"), "solo", "BODY-SOLO");
  const shown = {
    "@vault": "BODY-LOOSE", "/sk:vault": "BODY-LOOSE", "$skills:vault": "BODY-LOOSE", "@lib:vault": "BODY-LOOSE",
    "@security:vault": "BODY-GROUP", "/sk:security:vault": "BODY-GROUP", "$security:vault": "BODY-GROUP",
    "@sk:security:vault": "BODY-GROUP", "@plugin:sk:lib:security:vault": "BODY-GROUP", "security:vault": "BODY-GROUP",
    "$skills:tdd": "BODY-TDD", "$sk-skills:tdd": "BODY-TDD", "@tdd": "BODY-TDD",
    "solo": "BODY-SOLO", "/solo": "BODY-SOLO", "$solo": "BODY-SOLO",
  };
  for (const [typed, body] of Object.entries(shown)) {
    const used = sk(["use", typed], { CI: "1" });
    assert.equal(used.status, 0, typed + ": " + used.stderr);
    assert.match(used.stdout, new RegExp(body), typed);
  }
  const folders = { "@vault": "skills/vault", "@security:vault": "skills/security/vault", "$skills:tdd": "skills/tdd", "/sk:security:vault": "skills/security/vault" };
  for (const [typed, folder] of Object.entries(folders)) {
    const linked = sk(["link", typed], { PI_CODING_AGENT: "1" });
    assert.equal(linked.status, 0, typed + ": " + linked.stderr);
    assert.match(linked.stdout, new RegExp("Read \\S*/" + folder + "/SKILL\\.md "), typed);
  }
  const first = query => JSON.parse(sk(["find", "--keyword", "--json", query]).stdout).hits[0]?.name;
  assert.equal(first("$skills:tdd"), "tdd");
  assert.equal(first("/sk:security:vault"), "security:vault");
});

test("a real folder at the typed path wins over the library in use and link", t => {
  const { root, sk } = library(t);
  const write = (dir, body) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${dir.split("/").at(-1)}\ndescription: x\n---\n${body}\n`);
  };
  // The library's literal path security/vault, and the nested plugin id pstack:review.
  write(join(root, "skills", "security", "vault"), "BODY-LIBRARY");
  writeFileSync(join(root, "skills", "plugin.json"), "{}");
  mkdirSync(join(root, "skills", "eng", "pstack"), { recursive: true });
  writeFileSync(join(root, "skills", "eng", "pstack", "plugin.json"), '{"name":"pstack"}');
  write(join(root, "skills", "eng", "pstack", "skills", "review"), "BODY-LIBRARY");
  const use = target => sk(["use", target], { CI: "1" }).stdout;
  const link = target => sk(["link", target], { PI_CODING_AGENT: "1" }).stdout;
  for (const target of ["security/vault", "pstack/review"]) {
    assert.match(use(target), /BODY-LIBRARY/, target);
    write(join(root, target), "BODY-CWD");
    assert.match(use(target), /BODY-CWD/, target);
    assert.match(use("./" + target), /BODY-CWD/, target);
    assert.match(link(target), /not in the library/, target);
  }
  assert.match(use("security:vault"), /BODY-LIBRARY/);
  assert.match(use("pstack:review"), /BODY-LIBRARY/);
});

test("sk find keeps Jev's first pick and adds up to three missing keyword hits", t => {
  const { root, sk } = library(t);
  for (const name of ["ledger", "ledger-export", "ledger-import", "ledger-report", "ledger-sync"]) {
    const dir = join(root, "skills", name);
    mkdirSync(dir);
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: A local procedure\n---\n`);
  }
  // Stub the transport in the CLI subprocess, leaving both ranking passes intact.
  const mock = join(root, "jev.mjs");
  writeFileSync(mock, `
    globalThis.fetch = async (_url, { body }) => {
      const { state, questions } = JSON.parse(body);
      const pick = "ledger-export";
      const answers = questions.best ? {
        anyFits: { type: "noul", noul: 1 },
        best: { type: "choice", choice: pick, confidence: 1,
          probabilities: Object.fromEntries(Object.keys(state.skills).map(name => [name, Number(name === pick)])) },
      } : { fit0: { type: "noul", noul: 0.9 } };
      return Response.json({ answers });
    };
  `);
  const result = sk(["find", "--jev", "--local", "--json", "ledger"], {
    TYPESAFE_API_KEY: "test",
    NODE_OPTIONS: `--import=${pathToFileURL(mock).href}`,
  });
  assert.equal(result.status, 0, result.stderr);
  const { method, hits } = JSON.parse(result.stdout);
  assert.equal(method, "jev");
  assert.deepEqual(hits.map(hit => [hit.path, hit.fit]), [
    ["ledger-export", 0.9], ["ledger", undefined], ["ledger-import", undefined], ["ledger-report", undefined],
  ]);
});

test("--jev without a key warns and falls back to keyword search including sk itself", t=>{
  const {sk}=library(t);
  const result=sk(["find","--jev","--json","--local","search"]);
  assert.equal(result.status,0,result.stderr);
  const output=JSON.parse(result.stdout);
  assert.equal(output.method,"keyword");
  assert.equal(output.hits[0].name,"sk");
  assert.match(output.warning,/TYPESAFE_API_KEY/);
});
test("by default find ranks by keyword without calling Jev, even with a key", t=>{
  const {sk}=library(t);
  const result=sk(["find","--json","--local","search"],{TYPESAFE_API_KEY:"x"});
  assert.equal(result.status,0,result.stderr);
  const output=JSON.parse(result.stdout);
  assert.equal(output.method,"keyword");
  assert.equal(output.warning,undefined);
});
test("sk ranking stores the choice and the key reference, and find follows it", t=>{
  const {root,sk}=library(t);
  assert.match(sk(["ranking"]).stdout,/ranks by keyword/);
  const raw=sk(["ranking","jev","--credential","sk-raw-key"]);
  assert.notEqual(raw.status,0);
  assert.match(raw.stderr,/never the key itself/);
  let result=sk(["ranking","jev","--credential","env:MY_TYPESAFE"]);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(root,"manifest.json"),"utf8")).search,{rank:"jev",credential:"env:MY_TYPESAFE"});
  assert.match(sk(["ranking"],{MY_TYPESAFE:"x"}).stdout,/ranks with Jev, using the key from env:MY_TYPESAFE/);
  // Chosen Jev warns about a missing key.
  assert.match(JSON.parse(sk(["find","--json","--local","search"]).stdout).warning,/env:MY_TYPESAFE/);
  result=sk(["ranking","keyword"]);
  assert.match(result.stdout,/ranks by keyword/);
  assert.deepEqual(JSON.parse(readFileSync(join(root,"manifest.json"),"utf8")).search,{rank:"keyword",credential:"env:MY_TYPESAFE"});
  // keyword never calls Jev, even with a key present.
  const output=JSON.parse(sk(["find","--json","--local","search"],{MY_TYPESAFE:"x"}).stdout);
  assert.equal(output.method,"keyword");
  assert.equal(output.warning,undefined);
});
