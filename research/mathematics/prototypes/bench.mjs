// Run: node research/mathematics/prototypes/bench.mjs  (prints JSON lines; no deps)
import { performance } from "node:perf_hooks";
import { mul, sin, variable } from "./dual.mjs";
import { product, rotor, reverse, vec } from "./rotor.mjs";
import { rat, radd } from "./rational.mjs";
import { velocityVerlet, rk4 } from "./integrators.mjs";
import { euclidean } from "./patterns.mjs";

function bench(name, fn, n = 200000) {
  fn(); // warmup
  const t0 = performance.now(); let acc = 0;
  for (let i = 0; i < n; i++) acc += fn(i);
  const ms = performance.now() - t0;
  console.log(JSON.stringify({ op: name, ops: n, ms: +ms.toFixed(1), opsPerSec: Math.round(n / (ms / 1000)), checksum: +acc.toFixed(6) }));
}
bench("dual mul+sin derivative eval", () => mul(variable(1.3), sin(variable(1.3)))[1]);
bench("rotor rotate (2 products)", () => { const r = product(product(rotor(0.7), vec(1, 2)), reverse(rotor(0.7))); return r[1] + r[2]; });
bench("float rotate (matrix, baseline)", (i) => Math.cos(0.7) * 1 - Math.sin(0.7) * 2 + i * 0);
bench("rational add (BigInt)", () => Number(radd(rat(355, 113), rat(22, 7))[0] % 97n));
bench("float add (baseline)", () => 355 / 113 + 22 / 7);
bench("velocityVerlet step", () => velocityVerlet([1, 0], 0.05, 1)[0]);
bench("rk4 step", () => rk4([1, 0], 0.05, 1)[0]);
bench("euclidean(13,32) build /1000", () => euclidean(13, 32).reduce((a, b) => a + b, 0), 200);
import("./integrators.mjs").then(({ run, explicitEuler, symplecticEuler, velocityVerlet: vv, rk4: r }) => {
  for (const [name, s] of [["explicitEuler", explicitEuler], ["symplecticEuler(W4)", symplecticEuler], ["velocityVerlet", vv], ["rk4", r]]) {
    const out = run(s, 100000, 0.05, 1);
    console.log(JSON.stringify({ integrator: name, steps: 100000, finalRelEnergyError: +out.relEnergyError.toExponential(3), maxRelEnergyError: +out.maxRelEnergyError.toExponential(3) }));
  }
  // Rational vs float timing accumulation: 3600 steps of 1/3 beat
  let rf = 0; for (let i = 0; i < 3600; i++) rf += 1 / 3;
  let rr = rat(0); const third = rat(1, 3); for (let i = 0; i < 3600; i++) rr = radd(rr, third);
  console.log(JSON.stringify({ accumulation: "3600 x 1/3", float: rf, floatError: Math.abs(rf - 1200), rationalExact: `${rr[0]}/${rr[1]}` }));
});
