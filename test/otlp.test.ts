import assert from "node:assert/strict";
import test from "node:test";
import { ProtobufTraceSerializer } from "@opentelemetry/otlp-transformer";
import { encodeTraces } from "../src/otlp.ts";
import { spanFor } from "../src/ship.ts";

// otlp-transformer is only a devDependency: it is the reference sk's own encoder must match.
const same = (spans: ReturnType<typeof spanFor>[]) =>
  assert.deepEqual(Buffer.from(encodeTraces(spans)), Buffer.from(ProtobufTraceSerializer.serializeRequest(spans as never)!));

test("sk's OTLP encoder writes the same bytes as otlp-transformer", () => {
  const traceId = "0af7651916cd43dd8448eb211c80319c";
  const row = (extra: Record<string, unknown>) => ({ ts: "2026-12-03T10:00:01.250Z", agent: "claude", session: "s1", project: "sk ✓", dir: "/home/u/sk", ...extra });
  same([
    spanFor({ row: row({ event: "turn", summary: "did a thing" }), traceId, spanId: "b7ad6b7169203331" } as never, 0),
    spanFor({ row: row({ event: "reading", skill: "pdf", model: "claude-opus-5-5", outcome: "failure", durationMs: 1500 }), traceId, spanId: "00f067aa0ba902b7",
      parentId: "b7ad6b7169203331", tokens: { prompt: 1200, completion: 30, cacheRead: 0, cacheWrite: 2 ** 40 } } as never, 1),
    spanFor({ row: row({ event: "tool", tool: "Bash", durationMs: 0.5 }), traceId, spanId: "1111111111111111", parentId: "b7ad6b7169203331", start: "2026-12-03T10:00:00.999Z" } as never, 2),
  ]);
  same([]);
});
