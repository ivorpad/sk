import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/sk.js", import.meta.url));
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "sk-import-check-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home"), work = join(root, "project");
  mkdirSync(home); mkdirSync(work);
  const env = { HOME: home, USERPROFILE: home, PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter), SK_MANIFEST: join(home, "manifest.json"), SK_STATE: join(home,"state"), SK_DATA: join(home,"data"), SKILLS_HOME: join(home,"library") };
  function run(args, code = 0) {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: work, env, encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, code, r.stdout + r.stderr);
    return r.stdout + r.stderr;
  }
  function skill(path, body = "first") {
    mkdirSync(join(path,"references"), {recursive:true});
    writeFileSync(join(path,"SKILL.md"), "---\nname: " + path.split("/").at(-1) + "\ndescription: fixture\n---\n" + body + "\n");
    writeFileSync(join(path,"references/note.txt"), body);
  }
  function git(dir, ...args) {
    return execFileSync("git", ["-C", dir, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", ...args], {encoding:"utf8",env:{...env,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}}).trim();
  }
  function repository(name) {
    const dir = join(root, name); mkdirSync(dir);
    git(dir,"init","-q","-b","main");
    skill(join(dir,"skills/pdf"));
    git(dir,"add","."); git(dir,"commit","-qm","fixture");
    return dir;
  }
  return {root,home,work,env,run,skill,git,repository};
}

test("path import creates the library and manifest before setup and survives sync", t => {
  const f = fixture(t), input = join(f.root,"pdf"); f.skill(input);
  const added = f.run(["add",input]);
  assert.match(added, /Run sk setup/);
  assert.ok(added.split("\n").includes("sk add " + input));
  const manifest = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  assert.equal(manifest.sources[0].name,"local");
  // Into the library and its menus only: nothing in an agent's own folder, which each session loads.
  assert.equal(manifest.skills?.pdf, undefined);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"pdf/references/note.txt"),"utf8"),"first");
  assert.match(f.run(["use","pdf"]),/first/);
  f.run(["sync"]);
  assert.equal(existsSync(join(f.home,".claude/skills/pdf")),false);
  assert.ok(f.run(["add",input,"--tier","core"]).split("\n").includes("sk add " + input + " --tier core"));
  assert.deepEqual(JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8")).skills.pdf,{tier:"core",from:"local"});
  assert.equal(readFileSync(join(f.home,".claude/skills/pdf/references/note.txt"),"utf8"),"first");
  const second = f.run(["add",input]);
  assert.match(second,/Imported pdf/);
  writeFileSync(join(f.env.SKILLS_HOME,"pdf/references/note.txt"),"my edit");
  assert.match(f.run(["add",input],2),/local edits/);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"pdf/references/note.txt"),"utf8"),"my edit");
  f.run(["add",input,"--force"]);
  const collision = join(f.root,"different/pdf"); f.skill(collision,"other");
  assert.match(f.run(["add",collision],2),/different origin/);
  f.run(["add",collision,"--as","other-pdf"]);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"other-pdf/references/note.txt"),"utf8"),"other");
  rmSync(input,{recursive:true});
  f.run(["sync"]);
  assert.match(f.run(["use","pdf"]),/first/);
});

test("credential-bearing repository URLs leave no secret in output or files", t => {
  const f = fixture(t), credential = "fixture-private-repository-token";
  const output = f.run(["add","https://fixture:" + credential + "@github.com/example/skills.git","--skill","pdf"],2);
  assert.match(output,/without credentials/);
  assert.equal(output.includes(credential),false);
  assert.equal(existsSync(f.env.SK_MANIFEST),false);
  assert.equal(existsSync(f.env.SKILLS_HOME),false);
});

test("a local import replay retains its explicit destination and tier", t => {
  const f = fixture(t), input = join(f.root,"pdf"), destination = join(f.root,"personal");
  f.skill(input);
  f.run(["init","--dir",destination,"--name","personal"]);
  const output = f.run(["add",input,"--from","personal","--tier","domain"]);
  assert.match(output,/--tier domain --from personal/);
  f.run(["add",input,"--from","personal","--tier","domain"]);
  const manifest = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  assert.deepEqual(manifest.skills["personal:pdf"],{tier:"domain",from:"personal"});
  assert.equal(readFileSync(join(destination,"pdf/references/note.txt"),"utf8"),"first");
});

test("imports go into the selected local library even when it is versioned", t => {
  const f = fixture(t), personal = f.repository("personal"), input = join(f.root, "notes");
  const head = f.git(personal, "rev-parse", "HEAD");
  f.skill(input, "versioned library");
  f.run(["init", "--dir", personal, "--name", "personal"]);
  f.run(["add", input, "--tier", "core"]);
  f.run(["sync"]);
  assert.equal(JSON.parse(readFileSync(f.env.SK_MANIFEST)).skills["personal:notes"].from, "personal");
  assert.match(f.run(["use", "notes"]), /versioned library/);
  assert.ok(existsSync(join(personal, "notes/.sk-origin.json")));
  assert.equal(existsSync(join(f.env.SKILLS_HOME, "notes")), false);
  assert.equal(f.git(personal, "rev-parse", "HEAD"), head);
  assert.equal(f.git(personal, "diff", "HEAD"), "");
  assert.match(f.git(personal, "status", "--porcelain"), /\?\? notes\//);
});

test("a versioned SKILLS_HOME receives imports before setup through a symlink", t => {
  const f = fixture(t), personal = f.repository("personal"), input = join(f.root, "notes");
  symlinkSync(personal, f.env.SKILLS_HOME, "dir");
  f.skill(input);
  f.run(["add", input, "--tier", "core"]);
  f.run(["add", input]);
  assert.equal(JSON.parse(readFileSync(f.env.SK_MANIFEST)).skills.notes.from, "local");
  assert.ok(existsSync(join(personal, "notes/.sk-origin.json")));
});

test("an import cannot write to a repository source through another name", t => {
  const f = fixture(t), team = f.repository("team"), input = join(f.root, "notes");
  const alias = join(f.root, "alias");
  symlinkSync(team, alias, "dir");
  f.skill(input);
  f.env.SKILLS_HOME = join(alias, "new");
  writeFileSync(f.env.SK_MANIFEST, JSON.stringify({ sources: [
    { name: "team", repo: team, path: team }, { name: "alias", dir: f.env.SKILLS_HOME },
  ] }));
  const manifest = readFileSync(f.env.SK_MANIFEST);
  assert.match(f.run(["add", input], 2), /sk manages this checkout/);
  assert.match(f.run(["add", input, "--from", "alias"], 2), /sk manages this checkout/);
  assert.match(f.run(["add", input, "--from", "team"], 2), /repository source/);
  assert.match(f.run(["add", input, "--from", "typo"], 2), /unknown import destination/);
  assert.deepEqual(readFileSync(f.env.SK_MANIFEST), manifest);
  assert.equal(f.git(team, "status", "--porcelain"), "");
});

test("repository import preserves a team source and checks outdated and local edits", t => {
  const f = fixture(t), team = f.repository("team"), personal = f.repository("personal");
  f.run(["init","--repo",team,"--ref","main"]);
  f.run(["add","pdf","--from","team"]);
  f.skill(join(personal,"skills/notes"),"personal");
  f.git(personal,"add","."); f.git(personal,"commit","-qm","add notes");
  f.run(["add",personal,"--skill","notes","--ref","main","--from","local","--tier","core"]);
  const first = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  assert.equal(first.sources[0].repo,team);
  assert.equal(first.sources[1].name,"local");
  f.run(["sync"]);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"notes/references/note.txt"),"utf8"),"personal");
  let outdated = JSON.parse(f.run(["outdated","notes","--json"]));
  assert.equal(outdated[0].outdated,false);
  writeFileSync(join(personal,"skills/notes/references/note.txt"),"new version");
  f.git(personal,"add","."); f.git(personal,"commit","-qm","update notes");
  outdated = JSON.parse(f.run(["outdated","notes","--json"]));
  assert.equal(outdated[0].outdated,true);
  writeFileSync(join(f.env.SKILLS_HOME,"notes/references/note.txt"),"local revision");
  assert.match(f.run(["add","--update","notes"],2),/local edits/);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"notes/references/note.txt"),"utf8"),"local revision");
  assert.match(f.run(["update","notes"],2),/local edits/);
  f.run(["update","notes","--force"]);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"notes/references/note.txt"),"utf8"),"new version");
  f.run(["sync"]);
  assert.equal(readFileSync(join(f.home,".codex/skills/notes/references/note.txt"),"utf8"),"new version");
});

test("incomplete repository selection exits 2 without publishing files or manifest", t => {
  const f = fixture(t), repo = f.repository("several");
  f.skill(join(repo,"skills/notes")); f.git(repo,"add","."); f.git(repo,"commit","-qm","more");
  const out = f.run(["add",repo],2);
  assert.match(out,/pdf/); assert.match(out,/notes/); assert.match(out,/--skill/);
  assert.equal(existsSync(f.env.SK_MANIFEST),false);
  assert.equal(existsSync(f.env.SKILLS_HOME),false);
  assert.match(f.run(["add",repo,"--skill","absent"],2),/valid skills:.*notes.*pdf|valid skills:.*pdf.*notes/);
  assert.equal(existsSync(f.env.SK_MANIFEST),false);
});

test("registry search lists replayable repository choices in a pipe", async t => {
  const f = fixture(t), repo = f.repository("registry");
  const server = createServer((req,res) => {
    assert.match(req.url,/^\/api\/search\?/);
    res.setHeader("content-type","application/json");
    res.end(JSON.stringify({skills:[{name:"pdf",source:repo,id:"fixture/pdf",installs:1},{name:"notes",source:"example/skills",id:"example/skills/notes",installs:1}]}));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  f.env.SKILLS_API_URL = "http://127.0.0.1:" + server.address().port;
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath,[cli,"add","document"],{cwd:f.work,env:f.env});
  let out="";child.stdout.on("data",x=>out+=x);child.stderr.on("data",x=>out+=x);
  const code = await new Promise(resolve => child.on("close",resolve));
  assert.equal(code,2,out);
  assert.match(out,/sk add example\/skills@notes/);
  assert.match(out,new RegExp("sk add " + repo.replace(/[.*+?^\u0024{}()|[\]\\]/g,"\\$&") + " --skill pdf"));
  assert.equal(existsSync(f.env.SK_MANIFEST),false);
  f.run(["add",repo,"--skill","pdf"]);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"pdf/references/note.txt"),"utf8"),"first");
});

test("category spelling installs the local skill and prints the explicit repository spelling", t => {
  const f = fixture(t);
  f.env.TMPDIR = f.root;
  f.skill(join(f.env.SKILLS_HOME,"security/vault"),"local vault");
  const prompt = f.run(["use", "security/vault", "--out", "--runner", "none"]);
  const saved = / lines to (.+)\. Read all of it/.exec(prompt);
  assert.ok(saved, prompt);
  assert.match(readFileSync(saved[1], "utf8"), /local vault/);
  assert.equal(existsSync(f.env.SK_MANIFEST), false);
  f.run(["init","--dir",f.env.SKILLS_HOME]);
  assert.match(f.run(["add","security/vault"]),/Using local security\/vault.*https:\/\/github.com\/security\/vault/);
  const manifest = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  assert.equal(manifest.skills["security:vault"].path,"security/vault");
  assert.match(f.run(["use","security/vault"]),/local vault/);
});

test("existing personal skills and categories can be selected before setup", t => {
  const f = fixture(t);
  f.skill(join(f.env.SKILLS_HOME,"security/vault"),"vault body");
  f.skill(join(f.env.SKILLS_HOME,"finish-task"),"finish body");
  assert.match(f.run(["add","security/vault","finish-task","--from","library"]),/Run sk setup/);
  const manifest = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  assert.deepEqual(Object.keys(manifest.skills).sort(),["finish-task","security:vault"]);
  assert.equal(manifest.skills["security:vault"].path,"security/vault");
  assert.equal(manifest.skills["security:vault"].from,"library");
  const input = join(f.root,"pdf"); f.skill(input);
  f.run(["add",input]);
  assert.equal(JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8")).sources[0].name,"library");
  f.run(["sync"]);
  assert.match(f.run(["use","vault"]),/vault body/);
});

test("an import cannot silently shadow another configured source", t => {
  const f = fixture(t), team = f.repository("team"), input = join(f.root,"pdf");
  f.run(["init","--repo",team,"--ref","main"]);
  f.run(["add","pdf","--from","team"]);
  f.skill(input,"personal");
  f.run(["add",input]);
  f.run(["add",input,"--as","personal-pdf"]);
  f.run(["sync"]);
  assert.match(f.run(["use","team:skills:pdf"]),/first/);
  assert.match(f.run(["use","pdf"]),/personal/);
  assert.match(f.run(["use","personal-pdf"]),/personal/);
});

test("an existing personal bundle can be installed before setup", t => {
  const f = fixture(t), bundle = join(f.env.SKILLS_HOME,"analyst");
  f.skill(join(bundle,"skills/analyze"),"analyze body");
  writeFileSync(join(bundle,"plugin.json"),JSON.stringify({name:"analyst"}));
  assert.match(f.run(["add","analyst","--from","library"]),/Run sk setup/);
  assert.deepEqual(JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8")).bundles,{analyst:{tier:"core",from:"library"}});
  f.run(["sync"]);
  assert.match(f.run(["use","analyze"]),/analyze body/);
});

test("a failed import restores previous revisions and preserves the manifest", t => {
  const f = fixture(t), input = join(f.root,"pdf"); f.skill(input);
  f.run(["add",input,"--tier","domain"]);
  const invalid = JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8"));
  invalid.skills.missing = {};
  writeFileSync(f.env.SK_MANIFEST,JSON.stringify(invalid));
  const manifest = readFileSync(f.env.SK_MANIFEST,"utf8");
  const origin = readFileSync(join(f.env.SKILLS_HOME,"pdf/.sk-origin.json"),"utf8");
  f.skill(input,"next revision");
  rmSync(join(f.home,".claude/skills/pdf"));
  mkdirSync(join(f.home,".claude/skills/pdf"));
  writeFileSync(join(f.home,".claude/skills/pdf/SKILL.md"),"personal conflicting skill");
  assert.match(f.run(["add",input],2),/missing/);
  assert.equal(readFileSync(f.env.SK_MANIFEST,"utf8"),manifest);
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"pdf/references/note.txt"),"utf8"),"first");
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,"pdf/.sk-origin.json"),"utf8"),origin);
  assert.equal(readFileSync(join(f.home,".claude/skills/pdf/SKILL.md"),"utf8"),"personal conflicting skill");
  rmSync(join(f.home,".claude/skills/pdf"),{recursive:true});
  delete invalid.skills.missing;
  writeFileSync(f.env.SK_MANIFEST,JSON.stringify(invalid));
  f.run(["add",input]);
  assert.equal(JSON.parse(readFileSync(f.env.SK_MANIFEST,"utf8")).skills.pdf.tier,"domain");
});

test("an interrupted replacement preserves written and untouched skill revisions", t => {
  const f = fixture(t), repo = f.repository("partial");
  f.skill(join(repo,"skills/alpha"),"alpha original");
  f.skill(join(repo,"skills/zulu"),"zulu original");
  f.git(repo,"add","."); f.git(repo,"commit","-qm","several");
  f.run(["add",repo,"--skill","alpha,pdf,zulu"]);
  const originals = new Map(["alpha","pdf","zulu"].map(name => [name,readFileSync(join(f.env.SKILLS_HOME,name,"references/note.txt"),"utf8")]));
  const manifest = readFileSync(f.env.SK_MANIFEST,"utf8");
  for (const name of originals.keys()) writeFileSync(join(repo,"skills",name,"references/note.txt"),"new " + name);
  f.git(repo,"add","."); f.git(repo,"commit","-qm","new revisions");
  const injection = "import fs from 'node:fs'; import {syncBuiltinESMExports} from 'node:module'; const rename = fs.renameSync; fs.renameSync = (from,to) => { if (String(from).includes('/.sk-import-transaction/stage-') && String(to).endsWith('/pdf')) throw Object.assign(new Error('fixture interrupted replacement'), {code:'EIO'}); return rename(from,to); }; syncBuiltinESMExports();";
  f.env.NODE_OPTIONS = "--import=data:text/javascript," + encodeURIComponent(injection);
  assert.match(f.run(["add",repo,"--skill","alpha,pdf,zulu"],2),/fixture interrupted replacement/);
  delete f.env.NODE_OPTIONS;
  assert.equal(readFileSync(f.env.SK_MANIFEST,"utf8"),manifest);
  for (const [name,text] of originals) assert.equal(readFileSync(join(f.env.SKILLS_HOME,name,"references/note.txt"),"utf8"),text);
  f.run(["add",repo,"--skill","alpha,pdf,zulu"]);
  for (const name of originals.keys()) assert.equal(readFileSync(join(f.env.SKILLS_HOME,name,"references/note.txt"),"utf8"),"new " + name);
});

test("a killed import restores its original before a retry and keeps transaction skills out of menus", t => {
  const f = fixture(t), input = join(f.root,"pdf"); f.skill(input);
  const bin = join(f.root,"bin"); mkdirSync(bin);
  writeFileSync(join(bin,"claude"),"#!/bin/sh\necho 'claude 1.0.0'\n",{mode:0o755});
  f.env.PATH = bin + delimiter + f.env.PATH;
  f.run(["setup","--empty","--agent","claude","--yes"]);
  f.run(["add",input,"--tier","domain"]);
  const original = readFileSync(join(f.env.SKILLS_HOME,"pdf/SKILL.md"),"utf8");
  f.skill(input,"next revision");
  const injection = "import fs from 'node:fs'; import {syncBuiltinESMExports} from 'node:module'; const rename = fs.renameSync; fs.renameSync = (from,to) => { const result=rename(from,to); if (String(to).includes('/.sk-import-transaction/backup-')) process.kill(process.pid,'SIGKILL'); return result; }; syncBuiltinESMExports();";
  f.env.NODE_OPTIONS = "--import=data:text/javascript," + encodeURIComponent(injection);
  const killed = spawnSync(process.execPath,[cli,"add",input],{cwd:f.work,env:f.env,encoding:"utf8",timeout:30000});
  assert.equal(killed.signal,"SIGKILL",killed.stdout+killed.stderr);
  delete f.env.NODE_OPTIONS;
  assert.equal(readFileSync(join(f.env.SKILLS_HOME,".sk-import-transaction/backup-0/SKILL.md"),"utf8"),original);
  f.run(["add",input]);
  assert.equal(existsSync(join(f.env.SKILLS_HOME,".sk-import-transaction")),false);
  assert.match(f.run(["use","pdf"]),/next revision/);
  const commandNames = () => existsSync(join(f.home,".claude/commands")) ? readdirSync(join(f.home,".claude/commands")) : [];
  assert.equal(commandNames().some(name => name.includes("sk-import")),false);
  f.run(["index"]);
  assert.equal(JSON.parse(readFileSync(join(f.env.SKILLS_HOME,"INDEX.json"),"utf8")).count,1);
  f.skill(input,"third revision");
  f.run(["add",input]);
  assert.equal(commandNames().some(name => name.includes("sk-import")),false);
  f.run(["index"]);
  assert.equal(JSON.parse(readFileSync(join(f.env.SKILLS_HOME,"INDEX.json"),"utf8")).count,1);
  assert.match(f.run(["use","pdf"]),/third revision/);
});
