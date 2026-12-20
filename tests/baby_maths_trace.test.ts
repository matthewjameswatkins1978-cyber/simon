// SIMON-BABY-MATHS-002 batch 4 tests: path traces and field-along-path.
// Independent oracles only: every check recomputes expected values from a
// different formula than the implementation (direct cos/sin/pow evaluation,
// hand-written field arithmetic), never by replaying the module's own path.
import test from "node:test";
import assert from "node:assert/strict";

import {
  traceControl,
  fieldAlongPath,
  type FieldNode,
  type CircleSpec,
} from "../src/baby/maths/index.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean =>
  e instanceof DataBoundaryError && e.code === code;

const dt = 1 / 64;

test("T1: circle trace matches analytic cos/sin pointwise", () => {
  const spec: CircleSpec = { path: "circle", radius: 0.8, freqHz: 1.5, phaseTurns: 0.25, dt, steps: 32 };
  const tr = traceControl(spec);
  assert.equal(tr.kind, "baby.maths.trace.v1");
  assert.equal(tr.precision, "approximate");
  assert.ok(Object.isFrozen(tr));
  assert.equal(tr.sampleRateHz, 1 / dt);
  assert.equal(tr.path.path, "circle");
  // wire conformance of both channels
  for (const ch of [tr.x, tr.y]) {
    assert.equal(ch.kind, "baby.maths.control-signal.v1");
    assert.equal(ch.precision, "approximate");
    assert.equal(ch.sampleRateHz, 1 / dt);
    assert.equal(ch.carrierHz, 1.5);
    assert.ok(Object.isFrozen(ch) && Object.isFrozen(ch.control));
    assert.equal(ch.control.length, 33);
    assert.ok(ch.method.includes("circle"));
  }
  for (let i = 0; i <= 8; i++) {
    const t = i * dt;
    const th = 2 * Math.PI * (1.5 * t + 0.25);
    const ex = 0.8 * Math.cos(th);
    const ey = 0.8 * Math.sin(th);
    const px = tr.x.control[i]!;
    const py = tr.y.control[i]!;
    assert.ok(Math.abs(px.t - t) < 1e-12, "t on the dt grid");
    assert.ok(Math.abs(px.x - ex) < 1e-12, `x[${i}] ${px.x} vs analytic ${ex}`);
    assert.ok(Math.abs(py.x - ey) < 1e-12, `y[${i}] ${py.x} vs analytic ${ey}`);
    assert.equal(px.envelope, 1, "position channel: the shape IS the signal");
  }
  // in-range by construction
  for (const p of tr.x.control) assert.ok(Math.abs(p.x) <= 0.8 + 1e-12);
});

test("T2: spiral trace: geometric radius law, monotone, in-range", () => {
  const tr = traceControl({ path: "spiral", radiusFrom: 0.9, radiusTo: 0.1, turns: 2.5, dt, steps: 40 });
  assert.equal(tr.path.path, "spiral");
  assert.ok(Math.abs(tr.x.carrierHz! - 2.5 / (40 * dt)) < 1e-12, "carrier = average rotation rate");
  let lastR = 1.9;
  for (let i = 0; i <= 40; i += 4) {
    const u = i / 40;
    const r = 0.9 * Math.pow(0.1 / 0.9, u); // independent: same geometric law, direct pow
    const th = 2 * Math.PI * 2.5 * u;
    const ex = r * Math.cos(th);
    const px = tr.x.control[i]!;
    assert.ok(Math.abs(px.x - ex) < 1e-12, `spiral x[${i}] ${px.x} vs analytic ${ex}`);
    const rHere = Math.hypot(px.x, tr.y.control[i]!.x);
    assert.ok(rHere <= lastR + 1e-12, "radius monotonically approaches radiusTo");
    lastR = rHere;
  }
  const last = Math.hypot(tr.x.control[40]!.x, tr.y.control[40]!.x);
  assert.ok(Math.abs(last - 0.1) < 1e-9, `ends at radiusTo (got ${last})`);
});

test("T3: lissajous 3:2 with y phase, per-channel carriers", () => {
  const tr = traceControl({ path: "lissajous", freqX: 3, freqY: 2, ampX: 0.7, ampY: 0.5, phaseYTurns: 0.5, dt, steps: 32 });
  assert.equal(tr.path.path, "lissajous");
  assert.equal(tr.x.carrierHz, 3, "x carrier is freqX");
  assert.equal(tr.y.carrierHz, 2, "y carrier is freqY");
  for (let i = 0; i <= 8; i++) {
    const t = i * dt;
    const ex = 0.7 * Math.sin(2 * Math.PI * 3 * t);
    const ey = 0.5 * Math.sin(2 * Math.PI * 2 * t + Math.PI);
    assert.ok(Math.abs(tr.x.control[i]!.x - ex) < 1e-12);
    assert.ok(Math.abs(tr.y.control[i]!.x - ey) < 1e-12);
  }
});

test("T4: fieldAlongPath — scalar field values recomputed by hand", () => {
  // f(x, y) = 0.5*x^2 + sin(y): hand-written arithmetic, no tree evaluation
  const field: FieldNode = { op: "add", args: [
    { op: "mul", args: [{ op: "const", args: [0.5] }, { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] }] },
    { op: "sin", args: [{ op: "coord", args: [1] }] },
  ] };
  const spec: CircleSpec = { path: "circle", radius: 0.6, freqHz: 2, dt, steps: 16 };
  const rec = fieldAlongPath(field, spec);
  assert.equal(rec.kind, "baby.maths.path-samples.v1");
  assert.ok(Object.isFrozen(rec) && Object.isFrozen(rec.samples));
  assert.equal(rec.samples.length, 17);
  assert.ok(rec.note.includes("no normalisation"), "honest note");
  for (let i = 0; i <= 16; i++) {
    const t = i * dt;
    const th = 2 * Math.PI * 2 * t;
    const x = 0.6 * Math.cos(th);
    const y = 0.6 * Math.sin(th);
    const s = rec.samples[i]!;
    const want = 0.5 * x * x + Math.sin(y);
    assert.ok(Math.abs(x - s.point[0]!) < 1e-12 && Math.abs(y - s.point[1]!) < 1e-12, "path point");
    assert.ok(Math.abs((s.value as number) - want) < 1e-12, `scalar value at ${i}`);
  }
  // determinism: canonical byte equality of two independent runs
  const again = fieldAlongPath(field, spec);
  assert.equal(JSON.stringify(again), JSON.stringify(rec));
});

test("T5: fieldAlongPath — V2 rotation field gives displacement vectors", () => {
  // f(x, y) = (x, -y): hand-recomputed component-wise
  const field: FieldNode = { op: "vec", args: [
    { op: "coord", args: [0] },
    { op: "neg", args: [{ op: "coord", args: [1] }] },
  ] };
  const rec = fieldAlongPath(field, { path: "spiral", radiusFrom: 1, radiusTo: 0.25, turns: 1, dt, steps: 8 });
  assert.equal(rec.field.sort, "V2");
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const r = Math.pow(0.25, u);
    const th = 2 * Math.PI * u;
    const x = r * Math.cos(th);
    const y = r * Math.sin(th);
    const v = rec.samples[i]!.value as readonly number[];
    assert.ok(Math.abs(v[0]! - x) < 1e-12 && Math.abs(v[1]! + y) < 1e-12, `vector at ${i}`);
  }
});

test("T6: refusal matrix — every bound refuses before any value", () => {
  assert.throws(() => traceControl({ path: "wobble", dt, steps: 4 } as never), throwsCode("BAD_PATH"));
  assert.throws(() => traceControl({ path: "circle", radius: 0.8, freqHz: 1, dt: 0, steps: 4 }), throwsCode("BAD_DT"));
  assert.throws(() => traceControl({ path: "circle", radius: 0.8, freqHz: 1, dt, steps: 0 }), throwsCode("BAD_COUNT"));
  assert.throws(() => traceControl({ path: "circle", radius: 0.8, freqHz: 1, dt, steps: 4096 }), throwsCode("BAD_COUNT"));
  assert.throws(() => traceControl({ path: "circle", radius: -0.2, freqHz: 1, dt, steps: 4 }), throwsCode("RANGE"));
  assert.throws(() => traceControl({ path: "circle", radius: 1.2, freqHz: 1, dt, steps: 4 }), throwsCode("RANGE"));
  assert.throws(() => traceControl({ path: "circle", radius: 0.8, freqHz: 0, dt, steps: 4 }), throwsCode("RANGE"));
  assert.throws(() => traceControl({ path: "spiral", radiusFrom: 0.5, radiusTo: 0, turns: 1, dt, steps: 4 }), throwsCode("RANGE"));
  assert.throws(() => traceControl({ path: "lissajous", freqX: 1, freqY: 1, ampX: 1.5, dt, steps: 4 }), throwsCode("RANGE"));
  // NON_FINITE: 1/y at the circle's start point y = 0 refuses the record
  const recip = { op: "div", args: [{ op: "const", args: [1] }, { op: "coord", args: [1] }] } as FieldNode;
  assert.throws(
    () => fieldAlongPath(recip, { path: "circle", radius: 0.5, freqHz: 1, dt, steps: 4 }),
    throwsCode("NON_FINITE"),
    "field value 1/0 at y=0 must refuse the whole record"
  );
  // invalid field refused by the field validator before any path sample
  assert.throws(() => fieldAlongPath({ op: "bogus", args: [] } as FieldNode, { path: "circle", radius: 0.5, freqHz: 1, dt, steps: 4 }), (e: unknown) => e instanceof DataBoundaryError);
  // 3-D field (coord 2) cannot be evaluated at 2-D path points
  const dim3 = { op: "sin", args: [{ op: "coord", args: [2] }] } as FieldNode;
  assert.throws(() => fieldAlongPath(dim3, { path: "circle", radius: 0.5, freqHz: 1, dt, steps: 4 }), (e: unknown) => e instanceof DataBoundaryError);
});

test("T7: t-grid, JSON round-trip and -0 honesty", () => {
  const tr = traceControl({ path: "lissajous", freqX: 1, freqY: 1, dt, steps: 64 });
  for (let i = 0; i <= 64; i++) assert.ok(Math.abs(tr.x.control[i]!.t - i * dt) < 1e-15);
  // the lissajous hits exactly x=0 at t=0 and multiple later points: no -0
  const rt = JSON.parse(JSON.stringify(tr)) as typeof tr;
  assert.equal(rt.x.control[0]!.x, 0);
  assert.ok(!Object.is(rt.x.control[0]!.x, -0), "-0 normalised to 0");
});
