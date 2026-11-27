import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { runSearchPrompt } from "../src/vendor/skills-find.mjs";

test(
  "live search selects a visible result for the current query and stays closed after Esc",
  { timeout: 5_000 },
  async (t) => {
    let output = "";
    t.mock.method(process.stdout, "write", (chunk: string) => {
      output += chunk;
      return true;
    });
    const press = (name: string, sequence?: string) => process.stdin.emit("keypress", sequence, { name, sequence });
    t.after(() => {
      press("escape");
      process.stdin.pause();
    });
    const first = Promise.withResolvers<void>(),
      second = Promise.withResolvers<void>();
    const lateResponse = Promise.withResolvers<void>();
    let firstSignal: AbortSignal | undefined;
    const prompt = runSearchPrompt("ab", undefined, {
      async search(query: string, _owner: unknown, signal: AbortSignal) {
        if (query === "ab") {
          firstSignal = signal;
          first.resolve();
          await lateResponse.promise;
          return { skills: [{ name: "stale" }] };
        }
        second.resolve();
        return { skills: Array.from({ length: 10 }, (_, index) => ({ name: "current-" + index })) };
      },
    });
    await first.promise;
    press("c", "c");
    press("return");
    assert.equal(firstSignal?.aborted, true);
    await second.promise;
    await setImmediate();
    lateResponse.resolve();
    await setImmediate();
    assert.ok(!output.includes("stale"));
    for (let i = 0; i < 9; i++) press("down");
    const frame = output.slice(output.lastIndexOf("\x1b[J"));
    assert.match(frame.replace(/\x1b\[[0-9;]*m/g, ""), /> current-9/);
    press("return");
    assert.deepEqual(await prompt, { name: "current-9" });

    const started = Promise.withResolvers<void>(),
      finish = Promise.withResolvers<void>();
    const cancel = runSearchPrompt("xy", undefined, {
      async search() {
        started.resolve();
        await finish.promise;
        return { skills: [{ name: "too late" }] };
      },
    });
    await started.promise;
    press("escape");
    assert.equal(await cancel, null);
    const closed = output;
    finish.resolve();
    await setImmediate();
    assert.equal(output, closed);
  },
);
