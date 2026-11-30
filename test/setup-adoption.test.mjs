import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, utimesSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { planAdoptions, moveSkill, restoreAdoptions } from "../src/setup-adoption.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "sk-adoption-planner-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const library = join(root, "library"), sharedDir = join(root, ".agents");
  const targets = [{agent:"claude",id:"default",dir:join(root,".claude")}, {agent:"codex",id:"alt",dir:join(root,".codex-alt")}];
  function put(dir, name, revision, date = "2026-01-01") {
    const path = join(dir, name);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path,"SKILL.md"), "---\nname: " + name + "\ndescription: adoption fixture\n---\n");
    writeFileSync(join(path,"notes.txt"),revision);
    utimesSync(path, new Date(date), new Date(date));
    return path;
  }
  function revisions() {
    const found = new Set();
    function walk(dir) {
      for (const entry of readdirSync(dir,{withFileTypes:true})) {
        const path = join(dir,entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name === "notes.txt") found.add(readFileSync(path,"utf8"));
      }
    }
    walk(root);
    return found;
  }
  return {root,library,sharedDir,targets,put,revisions, plan(resolve={}) {return planAdoptions(targets,library,{sharedDir,resolve});}};
}

test("adoption skips differing names and still takes unrelated shared skills", t => {
  const f=fixture(t);
  f.put(join(f.targets[0].dir,"skills"),"pdf","first");
  f.put(join(f.targets[1].dir,"skills"),"pdf","second");
  f.put(join(f.sharedDir,"skills"),"vault","third");
  const plan=f.plan();
  assert.deepEqual(plan.skipped,["pdf"]);
  assert.deepEqual(plan.moves.map(move=>[move.name,move.profile]),[["vault","shared"]]);
  for(const move of plan.moves) moveSkill(move);
  assert.deepEqual(f.revisions(),new Set(["first","second","third"]));
  restoreAdoptions(plan.moves);
  assert.deepEqual(f.revisions(),new Set(["first","second","third"]));
});

test("keep both merges identical variants and restores every original through retries", t => {
  const f=fixture(t);
  f.put(join(f.targets[0].dir,"skills"),"pdf","first");
  f.put(join(f.targets[1].dir,"skills"),"pdf","second");
  f.put(join(f.sharedDir,"skills"),"pdf","first");
  const plan=f.plan({pdf:"both"});
  for(let attempt=0;attempt<2;attempt++) for(const move of plan.moves) moveSkill(move);
  const destinations = [...new Set(plan.moves.map(move=>move.dest))];
  assert.equal(destinations.length,2);
  assert.deepEqual(new Set(destinations.map(dest=>readFileSync(join(dest,"notes.txt"),"utf8"))),new Set(["first","second"]));
  restoreAdoptions(plan.moves);
  restoreAdoptions(plan.moves);
  assert.equal(readFileSync(join(f.targets[0].dir,"skills/pdf/notes.txt"),"utf8"),"first");
  assert.equal(readFileSync(join(f.targets[1].dir,"skills/pdf/notes.txt"),"utf8"),"second");
  assert.deepEqual(f.revisions(),new Set(["first","second"]));
});

test("keep newest parks earlier revisions and preserves an existing library revision", t => {
  const f=fixture(t);
  f.put(join(f.targets[0].dir,"skills"),"pdf","first","2026-01-01");
  f.put(join(f.targets[1].dir,"skills"),"pdf","second","2026-11-01");
  f.put(f.library,"pdf","library","2026-02-01");
  const plan=f.plan({pdf:"newest"});
  for(const move of plan.moves) moveSkill(move);
  assert.equal(readFileSync(join(f.library,"pdf/notes.txt"),"utf8"),"second");
  assert.deepEqual(f.revisions(),new Set(["first","second","library"]));
  restoreAdoptions(plan.moves);
  assert.equal(readFileSync(join(f.library,"pdf/notes.txt"),"utf8"),"library");
  assert.deepEqual(f.revisions(),new Set(["first","second","library"]));
});

test("partial restore keeps a library copy still owned by another profile", t => {
  const f=fixture(t);
  f.put(join(f.targets[0].dir,"skills"),"pdf","same");
  f.put(join(f.targets[1].dir,"skills"),"pdf","same");
  const plan=f.plan();
  for(const move of plan.moves) moveSkill(move);
  restoreAdoptions([plan.moves[0]],{retainedMoves:[plan.moves[1]]});
  assert.ok(existsSync(join(f.library,"pdf/SKILL.md")));
  restoreAdoptions([plan.moves[1]]);
  assert.equal(readFileSync(join(f.targets[0].dir,"skills/pdf/notes.txt"),"utf8"),"same");
  assert.equal(readFileSync(join(f.targets[1].dir,"skills/pdf/notes.txt"),"utf8"),"same");
});
