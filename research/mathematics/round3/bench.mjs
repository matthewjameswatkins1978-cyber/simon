// SIMON-MATH-003 benchmarks. Node built-ins only. Run: node research/mathematics/round3/bench.mjs
// Indicative single-machine figures (best of 3 rounds over the same grid), not lab-grade.
import * as F from "./field.mjs";

const N = 256, pts = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) pts.push([-1.5 + (3 * i) / (N - 1), -1.5 + (3 * j) / (N - 1)]);
const pts3 = pts.map((p) => [...p, 0.7]);
const time = (fn) => { let best = Infinity, sink = 0; for (let r = 0; r < 3; r++) { const t0 = performance.now(); sink += fn(); best = Math.min(best, performance.now() - t0); } if (!Number.isFinite(sink)) throw new Error("sink"); return best; };
const report = (label, ms, n, extra = "") => console.log(`${label.padEnd(46)} ${(n / (ms / 1000) / 1e6).toFixed(2)}M pts/s  (${ms.toFixed(1)} ms / ${n} pts) ${extra}`);

const sdf = F.smin(F.sdCircle(0.3, -0.2, 0.8), F.sdBox(0.5, 0.4), 0.25);
// Dimension-preserving warp over (x,y,t): point displaced by a time-varying flow, t passed through.
const animated = F.warp(
  F.sin(F.add(F.add(F.mul(F.X(0), F.C(3)), F.mul(F.X(1), F.C(2))), F.X(2))),
  F.vec(F.add(F.X(0), F.mul(F.C(0.2), F.sin(F.add(F.mul(F.X(1), F.C(3)), F.X(2))))),
        F.add(F.X(1), F.mul(F.C(0.2), F.cos(F.sub(F.mul(F.X(0), F.C(3)), F.X(2))))),
        F.X(2)));
F.validate(animated, 3);
const shared = F.sin(F.add(F.mul(F.X(0), F.X(0)), F.mul(F.X(1), F.X(1))));
const sharedField = F.mul(shared, shared);

console.log(`grid ${pts.length} points, Node ${process.version}`);
let vm = F.compileStack(sdf), tape = F.compileTape(sdf, 2);
report("SDF scene tree-walk", time(() => { let s = 0; for (const p of pts) s += F.evalTree(sdf, p); return s; }), pts.length, `nodes=${F.validate(sdf, 2).nodes}`);
report("SDF scene stack-VM", time(() => { let s = 0; for (const p of pts) s += F.evalStack(vm, p); return s; }), pts.length, `instr=${vm.code.length}`);
report("SDF scene SSA tape (CSE)", time(() => { let s = 0; for (const p of pts) s += F.evalTape(tape, p); return s; }), pts.length, `instr=${tape.instrs.length}`);

vm = F.compileStack(sharedField); tape = F.compileTape(sharedField, 2);
report("shared-subexpr tree-walk (no CSE)", time(() => { let s = 0; for (const p of pts) s += F.evalTree(sharedField, p); return s; }), pts.length, `nodes=${F.validate(sharedField, 2).nodes}`);
report("shared-subexpr SSA tape (CSE)", time(() => { let s = 0; for (const p of pts) s += F.evalTape(tape, p); return s; }), pts.length, `instr=${tape.instrs.length}`);

vm = F.compileStack(animated); const tapeA = F.compileTape(animated, 3);
report("warped animated field tree-walk (x,y,t)", time(() => { let s = 0; for (const p of pts3) s += F.evalTree(animated, p); return s; }), pts3.length, `nodes=${F.validate(animated, 3).nodes}`);
report("warped animated field stack-VM", time(() => { let s = 0; for (const p of pts3) s += F.evalStack(vm, p); return s; }), pts3.length, `instr=${vm.code.length}`);
report("warped animated field SSA tape (warp inlined)", time(() => { let s = 0; for (const p of pts3) s += F.evalTape(tapeA, p); return s; }), pts3.length, `instr=${tapeA.instrs.length}`);

// Gradient economy: dual (exact) vs central finite differences (2 evals per coordinate) on SDF.
report("SDF gradient via dual (2 passes, exact)", time(() => { let s = 0; for (const p of pts) { const g = F.gradient(sdf, p); s += g[0] + g[1]; } return s; }), pts.length);
const h = 1e-4;
report("SDF gradient via central FD (4 evals, approx)", time(() => { let s = 0; for (const p of pts) for (let i = 0; i < 2; i++) { const a = [...p], b = [...p]; a[i] += h; b[i] -= h; s += (F.evalTree(sdf, a) - F.evalTree(sdf, b)) / (2 * h); } return s; }), pts.length);

console.log(`\nserialised sizes: SDF tree JSON ${JSON.stringify(sdf).length} bytes / ${F.validate(sdf, 2).nodes} nodes; shared field ${JSON.stringify(sharedField).length} bytes / ${F.validate(sharedField, 2).nodes} nodes`);
console.log(`tape registers: SDF ${F.compileTape(sdf, 2).nRegs}, shared ${F.compileTape(sharedField, 2).nRegs} (CSE dedup visible here)`);
