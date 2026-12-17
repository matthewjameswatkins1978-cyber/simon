// SIMON-MATH-003 tests: differential vs independent oracles, bounds, stability, gradient.
// Run: node --test research/mathematics/round3/field.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "./field.mjs";

const approx = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const throwsCode = (fn, code) => assert.throws(fn, (e) => e.code === code, `expected ${code}`);

// Independent oracles written directly, not via the tree.
const sdfOracle = (x, y) => { // smin(sdCircle(0.3,-0.2,r=0.8), sdBox(0.5,0.4), k=0.25)
  const circ = Math.hypot(x - 0.3, y + 0.2) - 0.8;
  const dx = Math.abs(x) - 0.5, dy = Math.abs(y) - 0.4;
  const box = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
  const h = Math.min(Math.max(0.5 + 0.5 * (box - circ) / 0.25, 0), 1);
  return box * (1 - h) + circ * h - 0.25 * h * (1 - h);
};
const sdfTree = F.smin(F.sdCircle(0.3, -0.2, 0.8), F.sdBox(0.5, 0.4), 0.25);

test("SDF tree matches direct oracle on a grid; all three evaluators agree", () => {
  F.validate(sdfTree, 2);
  const vm = F.compileStack(sdfTree), tape = F.compileTape(sdfTree, 2);
  for (let i = 0; i < 21; i++) for (let j = 0; j < 21; j++) {
    const p = [-1.5 + i * 0.15, -1.5 + j * 0.15], want = sdfOracle(...p);
    approx(F.evalTree(sdfTree, p), want); approx(F.evalStack(vm, p), want); approx(F.evalTape(tape, p), want);
  }
});

test("vector flow field: tree/VM/tape agree with oracle", () => {
  // flow(x,y,t) = [ sin(y*2 + t) - 0.3x , cos(x*1.5 - t) + 0.2y ]  (signals/animation/simulation share)
  const flow = F.vec(
    F.sub(F.sin(F.add(F.mul(F.X(1), F.C(2)), F.X(2))), F.mul(F.C(0.3), F.X(0))),
    F.add(F.cos(F.sub(F.mul(F.X(0), F.C(1.5)), F.X(2))), F.mul(F.C(0.2), F.X(1))));
  F.validate(flow, 3);
  const vm = F.compileStack(flow), tape = F.compileTape(flow, 3);
  for (const p of [[0.4, -0.7, 1.1], [2, 0.5, -0.3], [-1, -1, 0]]) {
    const want = [Math.sin(p[1] * 2 + p[2]) - 0.3 * p[0], Math.cos(p[0] * 1.5 - p[2]) + 0.2 * p[1]];
    for (const got of [F.evalTree(flow, p), F.evalStack(vm, p), F.evalTape(tape, p)]) got.forEach((v, i) => approx(v, want[i]));
  }
});

test("warp composes fields: warped circle = circle at displaced centre, all evaluators", () => {
  const shift = F.vec(F.add(F.X(0), F.C(0.5)), F.sub(F.X(1), F.C(0.25)));
  const warped = F.warp(F.sdCircle(0, 0, 1), shift);
  F.validate(warped, 2);
  const vm = F.compileStack(warped), tape = F.compileTape(warped, 2);
  for (const p of [[0, 0], [1, 1], [-0.5, 0.25], [0.3, -2]]) {
    const want = Math.hypot(p[0] + 0.5, p[1] - 0.25) - 1;
    approx(F.evalTree(warped, p), want); approx(F.evalStack(vm, p), want); approx(F.evalTape(tape, p), want);
  }
});

test("1-D envelope (music/visual control) matches piecewise oracle", () => {
  const env = F.envelope(0.5, 1.5, 2.5); F.validate(env, 1);
  const oracle = (t) => Math.min(Math.min(Math.max(t / 0.5, 0), 1), Math.min(Math.max((2.5 - t) / 1.0, 0), 1));
  for (const t of [0, 0.25, 0.5, 1, 2, 2.25, 2.5, 3]) approx(F.evalTree(env, [t]), oracle(t));
});

test("dual gradient matches analytic gradient; finite differences are visibly worse", () => {
  // f = x^2*y + sin(x) - y^3/3 ; grad = [2xy + cos(x), x^2 - y^2]
  const f = F.sub(F.add(F.mul(F.mul(F.X(0), F.X(0)), F.X(1)), F.sin(F.X(0))), F.div(F.mul(F.mul(F.X(1), F.X(1)), F.X(1)), F.C(3)));
  const p = [1.3, -0.7], want = [2 * p[0] * p[1] + Math.cos(p[0]), p[0] ** 2 - p[1] ** 2];
  F.gradient(f, p).forEach((v, i) => approx(v, want[i], 1e-12));
  const h = 1e-3, fd = p.map((_, i) => { const a = [...p], b = [...p]; a[i] += h; b[i] -= h; return (F.evalTree(f, a) - F.evalTree(f, b)) / (2 * h); });
  const dualErr = Math.max(...F.gradient(f, p).map((v, i) => Math.abs(v - want[i])));
  const fdErr = Math.max(...fd.map((v, i) => Math.abs(v - want[i])));
  assert.ok(fdErr > dualErr * 100, `fd ${fdErr} vs dual ${dualErr}`);
});

test("SDF gradient is a unit normal away from centre (justifies dual for normals)", () => {
  const g = F.gradient(F.sdCircle(0.3, -0.2, 0.8), [1.3, -0.2]);
  approx(g[0], 1, 1e-12); approx(g[1], 0, 1e-12); approx(Math.hypot(...g), 1, 1e-12);
});

test("numerical stability: len uses hypot (naive sqrt(x*x+y*y) overflows, field does not)", () => {
  assert.equal(Math.sqrt(1e200 ** 2 + 1e200 ** 2), Infinity); // the failure being avoided
  approx(F.evalTree(F.len(F.vconst([1e200, 1e200])), [0, 0]) / Math.SQRT2, 1e200, 1e-12);
});

test("non-finite results and domain errors are rejected, never returned silently", () => {
  throwsCode(() => F.evalTree(F.exp(F.X(0)), [1000]), "NON_FINITE");
  throwsCode(() => F.evalTree(F.div(F.C(1), F.X(0)), [0, 0]), "NON_FINITE");
  throwsCode(() => F.evalTree(F.sqrt(F.X(0)), [-1, 0]), "DOMAIN");
  throwsCode(() => F.evalTape(F.compileTape(F.exp(F.X(0)), 2), [1000, 0]), "NON_FINITE");
  throwsCode(() => F.C(Infinity), "NON_FINITE_CONST");
  throwsCode(() => F.smin(F.X(0), F.X(1), 0), "BAD_SMIN");
});

test("representation bounds: depth, nodes, fuel, coord, sort, unknown op, bad JSON", () => {
  let deep = F.X(0); for (let i = 0; i < 60; i++) deep = F.sin(deep);
  throwsCode(() => F.validate(deep, 2), "TOO_DEEP");
  let layer = Array.from({ length: 300 }, () => F.C(1)); while (layer.length > 1) { const nx = []; for (let i = 0; i < layer.length; i += 2) nx.push(i + 1 < layer.length ? F.add(layer[i], layer[i + 1]) : layer[i]); layer = nx; } const wide = layer[0]; // 300 leaves + 299 adds = 599 nodes, depth ~9
  throwsCode(() => F.validate(wide, 2), "TOO_MANY_NODES");
  throwsCode(() => F.evalTree(sdfTree, [0, 0], 3), "FUEL");
  throwsCode(() => F.validate(F.X(2), 2), "BAD_COORD");
  throwsCode(() => F.validate(F.add(F.vec(F.X(0), F.X(1)), F.X(0)), 2), "SORT");
  throwsCode(() => F.parseField('[["frobnicate",1]]', 2), "BAD_NODE");
  throwsCode(() => F.parseField('["frobnicate",1]', 2), "UNKNOWN_OP");
  throwsCode(() => F.parseField('["const",1e999]', 2), "NON_FINITE_CONST"); // JSON parses 1e999 to Infinity
  throwsCode(() => F.parseField('["warp",["const",1],["vec",["coord",0]]]', 2), "BAD_ARITY");
  throwsCode(() => F.evalTree(sdfTree, [0, NaN]), "BAD_POINT");
});

test("trees are plain JSON data: canonical round-trip preserves evaluation", () => {
  const parsed = F.parseField(JSON.stringify(sdfTree), 2);
  assert.equal(parsed.sort, "S");
  for (const p of [[0.2, 0.9], [-1, 0.4]]) approx(F.evalTree(parsed.tree, p), sdfOracle(...p));
  assert.ok(Object.isFrozen(sdfTree));
});

test("CSE tape: shared subexpressions computed once, result unchanged", () => {
  const shared = F.sin(F.add(F.mul(F.X(0), F.X(0)), F.mul(F.X(1), F.X(1)))); // 8 nodes
  const f = F.mul(shared, shared); // tree: 17 nodes evaluated naively; tape: shared once
  const info = F.validate(f, 2), tape = F.compileTape(f, 2);
  assert.equal(info.nodes, 17);
  assert.ok(tape.instrs.length < info.nodes + 2, `tape ${tape.instrs.length} vs nodes ${info.nodes}`); // +input regs
  for (const p of [[0.7, -0.2], [1.5, 1.5]]) approx(F.evalTape(tape, p), F.evalTree(f, p));
});

test("seeded random scalar trees: tree, VM and tape agree (differential)", () => {
  let s = 20261217 >>> 0;
  const rnd = () => { s = (s + 0x9e3779b9) >>> 0; let z = s; z = Math.imul(z ^ (z >>> 16), 0x21f0aaad); z = Math.imul(z ^ (z >>> 15), 0x735a2d97); return ((z ^ (z >>> 15)) >>> 0) / 4294967296; };
  const gen = (d) => {
    if (d === 0 || rnd() < 0.3) return rnd() < 0.5 ? F.X(rnd() < 0.5 ? 0 : 1) : F.C(rnd() * 2 - 1);
    const a = gen(d - 1), b = gen(d - 1), pick = rnd();
    return pick < 0.25 ? F.add(a, b) : pick < 0.45 ? F.mul(a, b) : pick < 0.6 ? F.sin(a) : pick < 0.75 ? F.cos(a) : pick < 0.9 ? F.min(a, b) : F.max(a, b);
  };
  let checked = 0;
  for (let n = 0; n < 60; n++) {
    const f = gen(4); F.validate(f, 2);
    const vm = F.compileStack(f), tape = F.compileTape(f, 2);
    for (const p of [[0.3, -0.8], [1.2, 0.4]]) { const w = F.evalTree(f, p); approx(F.evalStack(vm, p), w); approx(F.evalTape(tape, p), w); checked++; }
  }
  assert.equal(checked, 120);
});
