import assert from "node:assert/strict";
import test from "node:test";
import { documentation } from "../src/context7-task.ts";

test("a docs task queries the first resolver match without a prompt and honors an explicit choice", async () => {
  const refs = ["mcporter:context7.resolve-library-id", "mcporter:context7.query-docs"];
  const input = { libraryName: "OpenSearch", query: "How do I set a field mapping?" };
  const ids = ["/example/docs", "/example/server"];
  const matches = ids.map(id => "- Title: OpenSearch\n- Context7-compatible library ID: " + id).join("\n");
  const calls: { ref: string; args: unknown }[] = [];
  const call = async (ref: string, args: unknown) => {
    calls.push({ ref, args });
    return ref === refs[0] ? { content: [{ type: "text", text: matches }] } : "mapping example";
  };

  for (const choice of [undefined, ids[1]]) {
    calls.length = 0;
    assert.equal(await documentation(input, refs, choice, call), "mapping example");
    assert.deepEqual(calls, [
      { ref: refs[0], args: input },
      { ref: refs[1], args: { libraryId: choice ?? ids[0], query: input.query } },
    ]);
  }
  calls.length = 0;
  await assert.rejects(documentation(input, refs, "/unknown/id", call), /absent from this resolver result/);
  assert.equal(calls.length, 1);
  await assert.rejects(documentation(input, refs, undefined, async () => "No matches"), /no recognizable library IDs/);
});
