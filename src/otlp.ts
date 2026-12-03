// OTLP/HTTP protobuf for the spans sk sends: an ExportTraceServiceRequest with
// one resource and one scope, written field by field. It produces the same
// bytes as @opentelemetry/otlp-transformer's ProtobufTraceSerializer for these
// spans (test/otlp.test.ts compares them), without its protobufjs dependency.

type Value = string | number | boolean;
export type OtlpSpan = {
  name: string;
  kind: number;
  spanContext: () => { traceId: string; spanId: string; traceFlags: number };
  parentSpanContext?: { spanId: string };
  resource: { attributes: Record<string, Value> };
  instrumentationScope: { name: string; version?: string };
  startTime: [number, number];
  endTime: [number, number];
  status: { code: number; message?: string };
  attributes: Record<string, Value>;
};

class Writer {
  parts: Uint8Array[] = [];
  size = 0;
  push(b: Uint8Array) { this.parts.push(b); this.size += b.length; }
  varint(n: bigint) {
    const out: number[] = [];
    n = BigInt.asUintN(64, n);
    while (n > 0x7fn) { out.push(Number(n & 0x7fn) | 0x80); n >>= 7n; }
    out.push(Number(n));
    this.push(Uint8Array.from(out));
  }
  tag(field: number, wire: number) { this.varint(BigInt((field << 3) | wire)); }
  uint(field: number, n: number | bigint) { if (n) { this.tag(field, 0); this.varint(BigInt(n)); } }
  bytes(field: number, b: Uint8Array) { if (b.length) { this.tag(field, 2); this.varint(BigInt(b.length)); this.push(b); } }
  string(field: number, s: string | undefined) { if (s) this.bytes(field, new TextEncoder().encode(s)); }
  message(field: number, write: (w: Writer) => void) {
    const w = new Writer();
    write(w);
    this.tag(field, 2);
    this.varint(BigInt(w.size));
    for (const p of w.parts) this.push(p);
  }
  fixed64(field: number, n: bigint) {
    if (!n) return;
    this.tag(field, 1);
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, n, true);
    this.push(b);
  }
  fixed32(field: number, n: number) {
    if (!n) return;
    this.tag(field, 5);
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n, true);
    this.push(b);
  }
  double(field: number, n: number) {
    this.tag(field, 1);
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, n, true);
    this.push(b);
  }
  done() {
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const p of this.parts) { out.set(p, at); at += p.length; }
    return out;
  }
}

const hex = (s: string) => Uint8Array.from(Buffer.from(s, "hex"));
const nanos = ([s, ns]: [number, number]) => BigInt(s) * 1_000_000_000n + BigInt(ns);

// KeyValue { key = 1; AnyValue value = 2 }, AnyValue { string = 1; bool = 2; int64 = 3; double = 4 }.
function attributes(w: Writer, field: number, attrs: Record<string, Value>) {
  for (const [key, v] of Object.entries(attrs)) {
    w.message(field, kv => {
      kv.string(1, key);
      kv.message(2, any => {
        if (typeof v === "string") { any.tag(1, 2); any.varint(BigInt(Buffer.byteLength(v))); any.push(new TextEncoder().encode(v)); }
        else if (typeof v === "boolean") { any.tag(2, 0); any.varint(v ? 1n : 0n); }
        else if (Number.isInteger(v)) { any.tag(3, 0); any.varint(BigInt(v)); }
        else any.double(4, v);
      });
    });
  }
}

export function encodeTraces(spans: OtlpSpan[]): Uint8Array {
  const w = new Writer();
  if (!spans.length) return w.done();
  const [first] = spans;
  w.message(1, rs => {
    // dropped_attributes_count is written even at 0, as otlp-transformer does.
    rs.message(1, r => { attributes(r, 1, first.resource.attributes); r.tag(2, 0); r.varint(0n); });
    rs.message(2, ss => {
      ss.message(1, scope => { scope.string(1, first.instrumentationScope.name); scope.string(2, first.instrumentationScope.version); });
      for (const span of spans) {
        const ctx = span.spanContext();
        ss.message(2, s => {
          s.bytes(1, hex(ctx.traceId));
          s.bytes(2, hex(ctx.spanId));
          if (span.parentSpanContext) s.bytes(4, hex(span.parentSpanContext.spanId));
          s.string(5, span.name);
          // The API's INTERNAL (0) is OTLP's SPAN_KIND_INTERNAL (1).
          s.uint(6, span.kind + 1);
          s.fixed64(7, nanos(span.startTime));
          s.fixed64(8, nanos(span.endTime));
          attributes(s, 9, span.attributes);
          // The status code is written even when it is UNSET (0).
          s.message(15, st => { st.string(2, span.status.message); st.tag(3, 0); st.varint(BigInt(span.status.code)); });
          // Trace flags, and 0x100: the parent's remoteness is known (local).
          s.fixed32(16, ctx.traceFlags | 0x100);
        });
      }
    });
  });
  return w.done();
}
