import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readCalls, runCalls, type Call } from "../src/composed-calls.ts";
import { compose } from "../src/compose-picker.ts";
import { compositions, executeComposition } from "../src/composition.ts";
import { taskPicker } from "../src/task-picker.ts";
import { discoverCli, parseCliHelp } from "../src/cli-discovery.ts";

const ids = ["/one/docs", "/two/docs", "/three/docs", "/four/docs", "/five/docs"];
function* orderings(values: string[]): Generator<string[]> {
  if (!values.length) yield [];
  for (const [i, first] of values.entries()) {
    for (const rest of orderings(values.filter((_, j) => j !== i))) yield [first, ...rest];
  }
}

for (const [name, server, resolver, query, label] of [
  ["docs", "context7", "resolve-library-id", "query-docs", "Context7-compatible library ID"],
  ["a3", "m07", "q9", "r4", "Field 07"],
]) {
  test(name + " saves a selection rule and preserves the first match in all 120 orders", async () => {
    const source = "mcporter:" + server;
    const result = (values: string[]) => ({ content: values.map(id => ({ type: "text", text: "- Title: Example\r\n- " + label + ": " + id })) });
    const picks = [source, resolver, "text", "text", "add", source, query, "first:0", label, "text", "save"];
    async function select(_message: string, choices: {value: string}[]) {
        const value = picks.shift();
        assert.ok(value && choices.some(c => c.value === value), "unexpected choice at " + _message);
        return value;
    }
    const ui = { ...taskPicker(), note() {}, async ask() { return "opensearch"; }, choose: select, suggest: select };
    const tool = (method: string, fields: string[]) => ({ name: method, inputSchema: {
      type: "object" as const, required: fields, properties: Object.fromEntries(fields.map(f => [f, {type: "string" as const}])),
    }});
    let steps: Call[] = [];
    await compose(name, ui, [{value: source}], async () => [tool(resolver, ["query", "libraryName"]), tool(query, ["libraryId", "query"])],
      async (prefix, input) => {
        assert.equal(prefix.length, 1); assert.equal(input, "opensearch");
        return result(ids);
      }, calls => { steps = calls; });
    assert.deepEqual(picks, []);
    assert.equal(steps.length, 2);
    const manifest = JSON.parse(JSON.stringify({workflows: {[name]: {steps}}}));
    const flow = compositions([{name: "directory", file: "/project/.sk.json", value: manifest}]).get(name)!;
    let total = 0;
    for (const order of [...orderings(ids), []]) {
      const events: unknown[] = [];
      const run = executeComposition(name, flow, "opensearch", new Set(), async (method, args) => {
        events.push([method, args]);
        return method === source + "." + resolver ? result(order) : args;
      });
      const expected: unknown[] = [[source + "." + resolver, {query: "opensearch", libraryName: "opensearch"}]];
      if (order.length) {
        const args = {libraryId: order[0], query: "opensearch"};
        assert.deepEqual(await run, args);
        expected.push([source + "." + query, args]);
        total++;
      } else await assert.rejects(run, /no ".+" value/);
      assert.deepEqual(events, expected);
    }
    assert.equal(total, 120);
  });
}

test("a host command keeps its argv, literal prefix, exact stdin and confirmation", async () => {
  const argv = ["orly", "ask", "-", "--json", "--reuse", "--timeout", "10"];
  const calls = readCalls([{as: "answer", cli: argv, stdin: {from: "input", afterWord: "search"}}]);
  const flow = {file: "/project/.sk.json", steps: calls, calls};
  const never = async (): Promise<never> => { throw Error("unexpected tool call"); };
  const text = "  how  does 'search' work?\nkeep spaces  ";
  await assert.rejects(executeComposition("orly", flow, "search " + text, new Set(), never), /--confirm orly.step1/);
  assert.deepEqual(await runCalls(calls, "search " + text, never, (args, stdin) => ({args, stdin})), {args: argv, stdin: text});
  for (const input of ["search", "search   ", "research something", "SEARCH something"]) {
    await assert.rejects(runCalls(calls, input, never, () => assert.fail("unexpected CLI call")), /expected search/);
  }
});

test("a missing label stops downstream calls; invalid and forward bindings cannot be saved", async () => {
  const first = {as: "read", tool: "mcporter:one.list", args: {}};
  const last = {as: "finish", tool: "mcporter:two.find", args: {id:{from:"read",firstLabel:"ID"}}};
  assert.throws(() => readCalls([last, first]), /earlier call/);
  assert.throws(() => readCalls([first, first]), /duplicate/);
  assert.throws(() => readCalls([{...last, args:{x:{from:"input",afterWord:"search",firstLabel:"ID"}}}]), /binding/);
  const seen: string[] = [];
  await assert.rejects(runCalls(readCalls([first, last]), "x", async ref => {
    seen.push(ref); return {content:[{type:"text",text:"- Other ID: /wrong/result"}]};
  }, () => assert.fail("unexpected CLI call")), /no "ID" value/);
  assert.deepEqual(seen, [first.tool]);
});

test("CLI inputs preserve named positions, the remaining argv, and an independent previous result on stdin", async () => {
  const steps = readCalls([
    {as:"lookup",tool:"mcporter:m.q",args:{}},
    {as:"format",cli:["report"],args:["--title",{param:"title"},"--",{rest:true}],stdin:{from:"lookup"}},
  ]);
  const events: unknown[] = [];
  const args = ["a title", "a file.txt", "", "--tag", "$HOME"];
  const invoke = (words?: string[]) => runCalls(steps, '"a title" "a file.txt" "" --tag $HOME',
    async () => ({title:"done"}), (argv, stdin) => events.push({argv,stdin}), words);
  await invoke(args);
  await invoke();
  const expected = {argv:["report","--title","a title","--","a file.txt","","--tag","$HOME"],stdin:{title:"done"}};
  assert.deepEqual(events, [expected, expected]);
  await assert.rejects(invoke([]), /Supply <title>/);
  assert.throws(() => readCalls([{as:"x",cli:["run"],args:[{rest:false}]}]));
  const errorResult = {isError:true, content:[{type:"text",text:"read failed"}]};
  await assert.rejects(runCalls(steps, "x", async () => errorResult, () => assert.fail("downstream ran")), /Step 1.*read failed/);
});

test("help suggestions handle commands, plain flags and system manuals without guessing verbs from prose", () => {
  const commands = parseCliHelp("Usage: a [opts]\nAvailable Commands:\n  read    Read a page\n  serve   Start serving\nExamples:\n  fake    Never a command");
  assert.deepEqual(commands.actions.map(a => a.name), ["read", "serve"]);
  const flags = parseCliHelp("SYNOPSIS\n     b [-w] [file ...]\nDESCRIPTION\n     -w      Count words\n", true);
  assert.deepEqual(flags.actions, []);
  assert.deepEqual(flags.flags.map(f => [f.name,f.detail]), [["-w","Count words"]]);
  const man = parseCliHelp("VERBS\n     list [device]\n             List disks.\n     info device\n             Describe a disk.", true);
  assert.deepEqual(man.actions.map(a => a.name), ["list","info"]);
});

test("an equals-style flag and its multiword value stay in one argument", async () => {
  const help = parseCliHelp("Options:\n  --filter=QUERY   Search by query");
  assert.equal(help.flags[0].joined, true);
  assert.equal(help.flags[0].value, "QUERY");
  const calls = readCalls([{as:"read", cli:["tool"], args:[{prefix:"--filter=",value:{from:"input"}}]}]);
  assert.deepEqual(await runCalls(calls, "a b", async () => {}, argv => argv), ["tool","--filter=a b"]);
});

test("a CLI can advertise literal actions in installed Fish completions", async t => {
  const root = mkdtempSync(join(tmpdir(), "sk-completions-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root,"bin"), share = join(root,"share/fish/vendor_completions.d");
  mkdirSync(bin); mkdirSync(share,{recursive:true});
  const file = join(bin,"fixture-picker-z17");
  writeFileSync(file,"#!/bin/sh\nexit 1\n",{mode:0o755});
  writeFileSync(join(share,"fixture-picker-z17.fish"), [
    "complete -c fixture-picker-z17 -n '__fish_use_subcommand' -a lookup -d 'Look up an item'",
    "complete -c fixture-picker-z17 -n '__fish_seen_subcommand_from lookup' -l wide -d 'Print all fields'",
    "complete -c fixture-picker-z17 -n '__fish_use_subcommand' -a '(touch file)'",
  ].join("\n"));
  assert.deepEqual((await discoverCli(file, [], root)).actions, [{name:"lookup",detail:"Look up an item"}]);
  assert.deepEqual((await discoverCli(file, ["lookup"], root)).flags.map(f => f.name), ["--wide"]);
});
