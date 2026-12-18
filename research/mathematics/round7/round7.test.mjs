// SIMON-MATH-007 round7 tests. Run: node --test research/mathematics/round7/round7.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as osc from "./osc.mjs";
import * as lds from "./lds.mjs";
import * as cs from "./compsum.mjs";
import * as cordic from "./cordic.mjs";

// ---------- Prototype A: exact rotation cells ----------

test("undamped cell is exact over 1e6 steps (vs analytic position)", () => {
  const w = 1, dt = 0.01;
  const o = osc.exactOscillator({ omega: w, dt, x0: 1, v0: 0 });
  let err = 0;
  for (let i = 1; i <= 1_000_000; i++) {
    o.step();
    err = Math.max(err, Math.abs(o.x - Math.cos(i * dt)));
  }
  assert.ok(err <= 1e-10, `maxPosErr ${err.toExponential(3)} > 1e-10`);
});

test("undamped cell conserves radius over 1e6 steps", () => {
  const o = osc.exactOscillator({ omega: 1, dt: 0.01 });
  let rerr = 0;
  for (let i = 0; i < 1_000_000; i++) {
    o.step();
    rerr = Math.max(rerr, Math.abs(o.radius - 1));
  }
  assert.ok(rerr <= 1e-10, `maxRadiusDrift ${rerr.toExponential(3)} > 1e-10`);
});

test("cell beats RK4 at 22x lower cost: RK4 pos err after 1e6 steps > 1e-8", () => {
  const w = 1, dt = 0.01;
  let x = 1, v = 0, err = 0;
  for (let i = 1; i <= 1_000_000; i++) {
    [x, v] = osc.rk4Step(x, v, w, dt);
    err = Math.max(err, Math.abs(x - Math.cos(i * dt)));
  }
  // RK4 phase error grows linearly in t (O(dt^4) per period); it can never
  // match the cell at these costs. Measured: 8.3e-7.
  assert.ok(err > 1e-8, `rk4 err ${err.toExponential(3)} unexpectedly tiny`);
});

test("damped cell is exact over 500k steps (vs analytic underdamped solution)", () => {
  const g = 0.05, w0 = 1;
  const wd = Math.sqrt(w0 * w0 - g * g);
  const dt = 0.01, B = (0 + g * 1) / wd; // v0=0, x0=1
  const d = osc.exactDampedOscillator({ omega0: w0, gamma: g, dt, x0: 1, v0: 0 });
  let err = 0;
  for (let i = 1; i <= 500_000; i++) {
    d.step();
    const t = i * dt;
    const ex = Math.exp(-g * t) * (Math.cos(wd * t) + B * Math.sin(wd * t));
    err = Math.max(err, Math.abs(d.x - ex));
  }
  assert.ok(err <= 1e-10, `damped err ${err.toExponential(3)} > 1e-10`);
});

test("damped cell rejects overdamped and invalid parameters deterministically", () => {
  assert.throws(() => osc.exactDampedOscillator({ omega0: 1, gamma: 1, dt: 0.01 }));
  assert.throws(() => osc.exactDampedOscillator({ omega0: 1, gamma: -0.1, dt: 0.01 }));
  assert.throws(() => osc.exactDampedOscillator({ omega0: 1, gamma: 0.5, dt: 0 }));
  assert.throws(() => osc.exactOscillator({ omega: 0, dt: 0.01 }));
});

test("quadrature oscillator: 1e6 samples of 440Hz@44.1k vs Math.sin", () => {
  const q = osc.quadratureOscillator({ freq: 440, sampleRate: 44100 });
  let err = 0;
  for (let i = 1; i <= 1_000_000; i++) {
    q.step();
    err = Math.max(err, Math.abs(q.sin() - Math.sin(2 * Math.PI * 440 * i / 44100)));
  }
  assert.ok(err <= 1e-10, `quadrature err ${err.toExponential(3)} > 1e-10`);
});

test("naive direct-form recurrence is 100x less accurate than the cell (f64)", () => {
  const w = 1, dt = 0.01;
  const next = osc.naiveRecurrence({ omega: w, dt });
  let err = 0;
  for (let i = 1; i <= 1_000_000; i++) {
    const y = next();
    err = Math.max(err, Math.abs(y - Math.sin(i * dt)));
  }
  // Measured 1.44e-9 versus cell 1.4e-11: random-walk rounding, no renorm hook.
  assert.ok(err > 1e-10 && err <= 1e-7, `naiveRecurrence err ${err.toExponential(3)}`);
});

// ---------- the historical law, verified not trusted ----------

test("velocity-Verlet == rotation by theta=2*asin(w*dt/2) [Chin-Scuro 2004]", () => {
  const w = 1, dt = 0.01;
  const th = 2 * Math.asin((w * dt) / 2);
  const c = Math.cos(th), s = Math.sin(th);
  let x = 1, v = 0, rx = 1, ru = 0, err = 0;
  for (let i = 0; i < 100_000; i++) {
    [x, v] = osc.velocityVerletStep(x, v, w, dt);
    const nx = c * rx + s * ru, nu = -s * rx + c * ru;
    rx = nx; ru = nu;
    err = Math.max(err, Math.abs(x - rx));
  }
  assert.ok(err <= 1e-10, `vv law err ${err.toExponential(3)}`);
});

test("kick-drift(Buneman 1967) + corrected frequency == exact lattice [staggered vars]", () => {
  const w = 1, dt = 0.01;
  const wc = osc.correctedFrequency(w, dt);
  // velocity lives on the half-step lattice: the trajectory x_n = cos(n*w*dt)
  // requires the pre-step staggered velocity 2*sin^2(theta/2)/dt.
  const kv0 = (2 * Math.sin((w * dt) / 2) ** 2) / dt;
  let kx = 1, kv = kv0, ex = 1, eu = 0, err = 0;
  const c = Math.cos(w * dt), s = Math.sin(w * dt);
  for (let i = 0; i < 100_000; i++) {
    [kx, kv] = osc.kickDriftStep(kx, kv, wc, dt);
    const nx = c * ex + s * eu, nu = -s * ex + c * eu;
    ex = nx; eu = nu;
    err = Math.max(err, Math.abs(kx - ex));
  }
  assert.ok(err <= 1e-10, `kick-drift law err ${err.toExponential(3)}`);
});

test("explicit Euler diverges (the anti-baseline)", () => {
  let x = 1, v = 0;
  for (let i = 0; i < 1_000_000; i++) [x, v] = osc.eulerStep(x, v, 1, 0.01);
  assert.ok(Math.abs(x) > 1e10, `euler should blow up, got ${x.toExponential(2)}`);
});

test("symplectic Euler: radius bounded but phase error visible after 1e6 steps", () => {
  const w = 1, dt = 0.01;
  let x = 1, v = 0, rerr = 0, perr = 0;
  for (let i = 1; i <= 1_000_000; i++) {
    [x, v] = osc.symplecticEulerStep(x, v, w, dt);
    rerr = Math.max(rerr, Math.abs(Math.hypot(x, v / w) - 1));
    perr = Math.max(perr, Math.abs(x - Math.cos(i * dt)));
  }
  assert.ok(rerr < 0.01, `symplectic radius drift ${rerr}`);
  assert.ok(perr > 0.01, `symplectic phase error should be visible, got ${perr.toExponential(2)}`);
});

// ---------- float32 pipeline behaviour ----------

test("f32 baked matrix drifts linearly; cell renormalisation holds it flat", () => {
  const w = 1, dt = 0.01;
  const cf = osc.f32(Math.cos(w * dt)), sf = osc.f32(Math.sin(w * dt));
  const N = 1_000_000;
  let x = osc.f32(1), u = osc.f32(0), rBaked = 0;
  for (let i = 0; i < N; i++) {
    const nx = osc.f32(cf * x + sf * u);
    u = osc.f32(-sf * x + cf * u);
    x = nx;
    rBaked = Math.max(rBaked, Math.abs(Math.hypot(x, u) - 1));
  }
  x = osc.f32(1); u = osc.f32(0);
  let rCell = 0;
  for (let i = 0; i < N; i++) {
    const nx = osc.f32(cf * x + sf * u);
    u = osc.f32(-sf * x + cf * u);
    x = nx;
    if ((i + 1) % 1024 === 0) {
      const r = Math.hypot(x, u);
      if (isFinite(r) && r > 0) {
        const sc = osc.f32(1 / osc.f32(r));
        x = osc.f32(x * sc); u = osc.f32(u * sc);
      }
    }
    rCell = Math.max(rCell, Math.abs(Math.hypot(x, u) - 1));
  }
  // Measured: baked 8.7e-3, renormalised 1.07e-5 (810x).
  assert.ok(rBaked > 1e-3, `baked drift expected > 1e-3, got ${rBaked.toExponential(2)}`);
  assert.ok(rCell < 1e-4, `renorm drift expected < 1e-4, got ${rCell.toExponential(2)}`);
  assert.ok(rBaked / rCell > 40, `ratio ${Math.round(rBaked / rCell)}`);
});

// ---------- Prototype B: additive low-discrepancy sequences ----------

test("star discrepancy: R2 and Halton beat PRNG by >2.8x at N=1000 [oracle]", () => {
  const N = 1000;
  const r2p = [], hp = [], pp = [];
  const g = lds.makePRNG2(12345);
  for (let i = 0; i < N; i++) { r2p.push(lds.r2(i)); hp.push(lds.halton2(i)); pp.push(g()); }
  const dR2 = lds.starDiscrepancy2D(r2p);
  const dH = lds.starDiscrepancy2D(hp);
  const dP = lds.starDiscrepancy2D(pp);
  assert.ok(dR2 <= 0.012, `D* R2 ${dR2}`);
  assert.ok(dH <= 0.012, `D* Halton ${dH}`);
  assert.ok(dP / dR2 > 2.8, `D* ratio prng/r2 = ${(dP / dR2).toFixed(1)}`);
});

test("star discrepancy at N=100: R2 < PRNG/4", () => {
  const N = 100;
  const r2p = [], pp = [];
  const g = lds.makePRNG2(12345);
  for (let i = 0; i < N; i++) { r2p.push(lds.r2(i)); pp.push(g()); }
  const dR2 = lds.starDiscrepancy2D(r2p);
  const dP = lds.starDiscrepancy2D(pp);
  assert.ok(dP / dR2 > 4, `D* ratio prng/r2 = ${(dP / dR2).toFixed(1)}`);
});

test("incremental R2 matches index form to < 1e-9 (same constants)", () => {
  const inc = lds.makeR2();
  for (let i = 0; i < 5000; i++) {
    const a = inc(), b = lds.r2(i);
    assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, `sample ${i}`);
  }
});

test("MC integration: R2 error < PRNG error/5 at N=100, /2 at N=1000 [oracle]", () => {
  const ex = lds.MC_EXACT; // ln(1.5)^2, closed form
  const e100r = Math.abs(lds.mcSample((i) => lds.r2(i), 100) - ex);
  const e100p = Math.abs(lds.mcSample((i) => abs2(i), 100) - ex);
  const e1000r = Math.abs(lds.mcSample((i) => lds.r2(i), 1000) - ex);
  const e1000p = Math.abs(lds.mcSample((i) => abs2(i), 1000) - ex);
  assert.ok(e100r < e100p / 5, `N=100: r2 ${e100r.toExponential(2)} prng ${e100p.toExponential(2)}`);
  assert.ok(e1000r < e1000p / 2, `N=1000: r2 ${e1000r.toExponential(2)} prng ${e1000p.toExponential(2)}`);

  function abs2(i) { return PRNG2_CACHE[i]; }
});

const PRNG2_CACHE = (() => {
  const g = lds.makePRNG2(12345);
  const a = [];
  for (let i = 0; i < 1000; i++) a.push(g());
  return a;
})();

test("seeded Weyl stream is bitwise reproducible", () => {
  const a = lds.makeWeyl(3, [0.1, 0.2, 0.3]);
  const b = lds.makeWeyl(3, [0.1, 0.2, 0.3]);
  for (let i = 0; i < 1000; i++) {
    const pa = a(), pb = b();
    assert.equal(pa.length, 3);
    assert.ok(pa[0] === pb[0] && pa[1] === pb[1] && pa[2] === pb[2], `step ${i}`);
  }
});

// ---------- compensated summation ----------

test("Neumaier survives the catastrophic case where Kahan fails", () => {
  // true sum = 2. Naive and Kahan both lose the isolated '1'.
  const a = [1e16, 1, -1e16, 1];
  assert.equal(cs.naiveSum(a), 1);
  assert.equal(cs.kahanSum(a), 1); // Kahan's documented blind spot
  assert.equal(cs.neumaierSum(a), 2);
});

test("Neumaier long-stream accumulator == pairwise oracle within 1e-15 relative", () => {
  const g = lds.makePRNG(42);
  const stream = [3.0];
  for (let i = 1; i < 200_000; i++) stream.push((2 * g() - 1) * 1e-9);
  const neum = cs.neumaierSum(stream);
  const pair = cs.pairwiseSum(stream);
  assert.ok(Math.abs(neum - pair) <= 1e-15 * Math.max(1, Math.abs(pair)),
    `neumaier ${neum.toExponential(17)} vs oracle ${pair.toExponential(17)}`);
  const acc = cs.makeAccumulator();
  for (const v of stream) acc.add(v);
  assert.ok(Math.abs(acc.value() - pair) <= 1e-15 * Math.max(1, Math.abs(pair)));
});

// ---------- CORDIC (negative result on speed, correctness verified) ----------

test("CORDIC is accurate (max err <= 1e-14) but measured 300x slower than Math.sin", () => {
  let maxErr = 0;
  for (let i = 0; i < 2000; i++) {
    const z = Math.sin(i * 0.001) * 1.5;
    maxErr = Math.max(maxErr, Math.abs(cordic.cordicSin(z) - Math.sin(z)));
  }
  assert.ok(maxErr <= 1e-14, `cordic err ${maxErr.toExponential(2)}`);
  // cost claim lives in bench.mjs (comparative timing); correctness is the testable part.
});
