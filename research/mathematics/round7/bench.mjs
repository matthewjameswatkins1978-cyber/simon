// SIMON-MATH-007 round7 — bench: accuracy, stability and cost measurements.
// Run: node research/mathematics/round7/bench.mjs
// Timings are comparative on this machine (Node v24.19.0), best of 5 reps.

import * as osc from "./osc.mjs";
import * as lds from "./lds.mjs";
import * as cs from "./compsum.mjs";
import * as cordic from "./cordic.mjs";

const out = {};
const rep = (k, v) => {
  out[k] = typeof v === "number" ? (Number.isInteger(v) ? v : Number(v.toPrecision(4))) : v;
};
function nsPerIter(fn, iters, reps = 5) {
  let best = Infinity;
  for (let r = 0; r < reps; r++) {
    const t0 = performance.now();
    fn(iters);
    const t1 = performance.now();
    const per = ((t1 - t0) * 1e6) / iters;
    if (per < best) best = per;
  }
  return best;
}

// ============ 1. oscillator accuracy over 1e6 steps (f64) ============
{
  const N = 1_000_000, w = 1, dt = 0.01;
  const c = Math.cos(w * dt), s = Math.sin(w * dt);

  const analyze = (name, stepper) => {
    let x = 1, v = 0, err = 0;
    for (let i = 1; i <= N; i++) {
      const st = stepper(x, v);
      x = st[0]; v = st[1];
      const e = Math.abs(x - Math.cos(i * dt));
      if (e > err) err = e;
    }
    let xr = 1, vr = 0, rPeaks = 0;
    for (let i = 1; i <= N; i++) {
      const st = stepper(xr, vr);
      xr = st[0]; vr = st[1];
      const r = Math.hypot(xr, vr / w);
      if (Math.abs(r - 1) > rPeaks) rPeaks = Math.abs(r - 1);
    }
    rep(`osc.f64.${name}.maxPosErr`, err);
    rep(`osc.f64.${name}.maxRadiusDrift`, rPeaks);
  };

  analyze("cell", (x, v) => [c * x + s * (v / w), w * (-s * x + c * (v / w))]);
  analyze("symplecticEuler", (x, v) => osc.symplecticEulerStep(x, v, w, dt));
  analyze("velocityVerlet", (x, v) => osc.velocityVerletStep(x, v, w, dt));
  analyze("rk4", (x, v) => osc.rk4Step(x, v, w, dt));
  analyze("euler", (x, v) => osc.eulerStep(x, v, w, dt));

  // naive direct-form sine recurrence (drift in Y only)
  const twoCos = 2 * Math.cos(w * dt);
  let y1 = 0, y2 = -Math.sin(w * dt), nerr = 0;
  for (let i = 1; i <= N; i++) {
    const y = twoCos * y1 - y2;
    y2 = y1; y1 = y;
    const e = Math.abs(y - Math.sin(i * dt));
    if (e > nerr) nerr = e;
  }
  rep("osc.f64.naiveRecurrence.maxSampleErr", nerr);

  // velocity-Verlet == rotation by theta=2 asin(w dt/2)? verify law
  const th = 2 * Math.asin((w * dt) / 2);
  const cv = Math.cos(th), sv = Math.sin(th);
  let xv = 1, vv = 0, rotv = 1, rotu = 0, lawErr = 0;
  for (let i = 1; i <= 100_000; i++) {
    [xv, vv] = osc.velocityVerletStep(xv, vv, w, dt);
    const nx = cv * rotv + sv * rotu, nu = -sv * rotv + cv * rotu;
    rotv = nx; rotu = nu;
    if (Math.abs(xv - rotv) > lawErr) lawErr = Math.abs(xv - rotv);
  }
  rep("osc.law.vvEqualsRotation2asin.maxErr", lawErr);

  // kick-drift with corrected frequency == exact lattice rotation?
  // NOTE: kick-drift velocity lives on the STAGGERED half-step lattice; the
  // exact-x trajectory cos(n*theta) requires the half-step-before velocity
  // kv = 2 sin^2(theta/2)/dt, not kv = 0.
  const wc = osc.correctedFrequency(w, dt);
  const kv0 = (2 * Math.sin((w * dt) / 2) ** 2) / dt;
  let kx = 1, kv = kv0, ex = 1, eu = 0, kerr = 0;
  for (let i = 1; i <= 100_000; i++) {
    [kx, kv] = osc.kickDriftStep(kx, kv, wc, dt);
    const nx = c * ex + s * eu, nu = -s * ex + c * eu;
    ex = nx; eu = nu;
    if (Math.abs(kx - ex) > kerr) kerr = Math.abs(kx - ex);
  }
  rep("osc.law.kickDriftCorrected.maxErr", kerr);
}

// ============ 2. oscillator per-step cost (ns/step, 1e6 steps) ============
{
  const w = 1, dt = 0.01;
  const c = Math.cos(w * dt), s = Math.sin(w * dt);
  rep("cost.perStep.cell.ns", nsPerIter((n) => {
    let x = 1, u = 0;
    for (let i = 0; i < n; i++) { const nx = c * x + s * u; u = -s * x + c * u; x = nx; }
  }, 1_000_000));
  rep("cost.perStep.symplecticEuler.ns", nsPerIter((n) => {
    let x = 1, v = 0;
    for (let i = 0; i < n; i++) { v -= w * w * x * dt; x += v * dt; }
  }, 1_000_000));
  rep("cost.perStep.phaseAccumMathSin.ns", nsPerIter((n) => {
    let phi = 0; const inc = w * dt, T = 2 * Math.PI;
    for (let i = 0; i < n; i++) { phi += inc; if (phi >= T) phi -= T; Math.sin(phi); }
  }, 1_000_000));
  rep("cost.perStep.rk4.ns", nsPerIter((n) => {
    let x = 1, v = 0;
    for (let i = 0; i < n; i++) { [x, v] = osc.rk4Step(x, v, w, dt); }
  }, 200_000));
  // naive recurrence cost
  const twoCos = 2 * Math.cos(w * dt), s0 = Math.sin(w * dt);
  rep("cost.perStep.naiveRecurrence.ns", nsPerIter((n) => {
    let y1 = 0, y2 = -s0;
    for (let i = 0; i < n; i++) { const y = twoCos * y1 - y2; y2 = y1; y1 = y; }
  }, 1_000_000));
}

// ============ 3. float32-style pipeline behaviour ============
{
  const w = 1, dt = 0.01, N = 100_000;
  const cf = osc.f32(Math.cos(w * dt)), sf = osc.f32(Math.sin(w * dt));
  // "baked matrix" repeated application with f32 rounding
  let x = osc.f32(1), u = osc.f32(0), rBaked = 0;
  for (let i = 0; i < N; i++) {
    const nx = osc.f32(cf * x + sf * u);
    u = osc.f32(-sf * x + cf * u);
    x = nx;
    const r = Math.abs(Math.hypot(x, u) - 1);
    if (r > rBaked) rBaked = r;
  }
  rep("osc.f32.bakedMatrix.maxRadiusDrift", rBaked);
  // cell style: same but renormalize every 1024 steps toward radius 1
  x = osc.f32(1); u = osc.f32(0);
  let rCell = 0, renorms = 0;
  // same trend at 1e6 steps (audio-length stream)
  {
    const N2 = 1_000_000;
    let x2 = osc.f32(1), u2 = osc.f32(0), rB2 = 0;
    for (let i = 0; i < N2; i++) {
      const nx = osc.f32(cf * x2 + sf * u2);
      u2 = osc.f32(-sf * x2 + cf * u2);
      x2 = nx;
      const r = Math.abs(Math.hypot(x2, u2) - 1);
      if (r > rB2) rB2 = r;
    }
    rep("osc.f32.bakedMatrix.N1e6.maxRadiusDrift", rB2);
    x2 = osc.f32(1); u2 = osc.f32(0);
    let rC2 = 0;
    for (let i = 0; i < N2; i++) {
      const nx = osc.f32(cf * x2 + sf * u2);
      u2 = osc.f32(-sf * x2 + cf * u2);
      x2 = nx;
      if ((i + 1) % 1024 === 0) {
        const r = Math.hypot(x2, u2);
        if (isFinite(r) && r > 0) { const sc = osc.f32(1 / osc.f32(r)); x2 = osc.f32(x2 * sc); u2 = osc.f32(u2 * sc); }
      }
      const r = Math.abs(Math.hypot(x2, u2) - 1);
      if (r > rC2) rC2 = r;
    }
    rep("osc.f32.cellRenorm1024.N1e6.maxRadiusDrift", rC2);
  }
  x = osc.f32(1); u = osc.f32(0);
  rCell = 0; renorms = 0;
  for (let i = 0; i < N; i++) {
    const nx = osc.f32(cf * x + sf * u);
    u = osc.f32(-sf * x + cf * u);
    x = nx;
    if ((i + 1) % 1024 === 0) {
      const r = Math.hypot(x, u);
      if (isFinite(r) && r > 0) { const sc = osc.f32(1 / osc.f32(r)); x = osc.f32(x * sc); u = osc.f32(u * sc); renorms++; }
    }
    const r = Math.abs(Math.hypot(x, u) - 1);
    if (r > rCell) rCell = r;
  }
  rep("osc.f32.cellRenorm1024.maxRadiusDrift", rCell);
  rep("osc.f32.cellRenorm1024.renorms", renorms);
}

// ============ 4. CORDIC vs hardware transcendental ============
{
  let maxErr = 0;
  const zs = [];
  for (let i = 0; i < 5000; i++) zs.push(Math.sin(i * 0.001) * 1.5);
  for (const z of zs) maxErr = Math.max(maxErr, Math.abs(cordic.cordicSin(z) - Math.sin(z)));
  rep("cordic.maxErrOver5000Angles", maxErr);
  rep("cordic.nsPerCall", nsPerIter((n) => {
    for (let i = 0; i < n; i++) cordic.cordicSin(zs[i % 5000]);
  }, 100_000));
  rep("cordic.mathSinNsPerCall", nsPerIter((n) => {
    for (let i = 0; i < n; i++) Math.sin(zs[i % 5000]);
  }, 1_000_000));
}

// ============ 5. low-discrepancy sequences ============
{
  for (const N of [100, 1000]) {
    const r2pts = [], hpts = [], ppts = [];
    const g = lds.makePRNG2(12345);
    for (let i = 0; i < N; i++) { r2pts.push(lds.r2(i)); hpts.push(lds.halton2(i)); ppts.push(g()); }
    rep(`lds.starD.N${N}.r2`, lds.starDiscrepancy2D(r2pts));
    rep(`lds.starD.N${N}.halton23`, lds.starDiscrepancy2D(hpts));
    rep(`lds.starD.N${N}.prng`, lds.starDiscrepancy2D(ppts));
  }
  // MC integration on f = 1/((x+2)(y+2)), exact = ln(1.5)^2
  for (const N of [100, 1000, 10000]) {
    const r2v = lds.mcSample((i) => lds.r2(i), N);
    const hv = lds.mcSample((i) => lds.halton2(i), N);
    const g = lds.makePRNG2(12345);
    const pv = lds.mcSample(() => g(), N);
    const g2 = lds.makePRNG2(12345); // same seed, same stream as pv
    const da = Math.abs, ex = lds.MC_EXACT;
    rep(`lds.mcErr.N${N}.r2`, Math.abs(r2v - ex));
    rep(`lds.mcErr.N${N}.halton23`, Math.abs(hv - ex));
    rep(`lds.mcErr.N${N}.prng`, Math.abs(pv - ex));
  }
  // generation cost ns/sample
  rep("lds.nsPerSample.r2index", nsPerIter((n) => {
    for (let i = 0; i < n; i++) lds.r2(i);
  }, 500_000));
  const inc = lds.makeR2();
  rep("lds.nsPerSample.r2incremental", nsPerIter((n) => {
    for (let i = 0; i < n; i++) inc();
  }, 1_000_000));
  rep("lds.nsPerSample.halton23", nsPerIter((n) => {
    for (let i = 0; i < n; i++) lds.halton2(i);
  }, 200_000));
  const pr = lds.makePRNG2(12345);
  rep("lds.nsPerSample.prng", nsPerIter((n) => {
    for (let i = 0; i < n; i++) pr();
  }, 1_000_000));
}

// ============ 6. compensated summation ============
{
  // catastrophic scalar case
  const a = [1e16, 1, -1e16, 1];
  rep("sum.catastrophic.naive", cs.naiveSum(a));
  rep("sum.catastrophic.neumaier", cs.neumaierSum(a));
  rep("sum.catastrophic.kahan", cs.kahanSum(a));
  // adversarial anchored stream: a large anchor term plus tiny randoms;
  // naive accumulation must lose the tiny contributions.
  const n = 1_000_000;
  const g = lds.makePRNG(42);
  const stream = [3.0];
  for (let i = 1; i < n; i++) stream.push((2 * g() - 1) * 1e-9);
  const naive = cs.naiveSum(stream);
  const neum = cs.neumaierSum(stream);
  const pair = cs.pairwiseSum(stream);
  rep("sum.stream.naive", naive);
  rep("sum.stream.neumaier", neum);
  rep("sum.stream.pairwiseOracle", pair);
  rep("sum.stream.neumaierVsOracle", Math.abs(neum - pair));
  rep("sum.stream.naiveVsOracle", Math.abs(naive - pair));
  // cost
  rep("sum.nsPerElem.naive", nsPerIter((n2) => {
    let s = 0; for (let i = 0; i < n2; i++) s += stream[i % n];
  }, 1_000_000));
  rep("sum.nsPerElem.neumaier", nsPerIter((n2) => {
    let s = 0, c2 = 0;
    for (let i = 0; i < n2; i++) {
      const v = stream[i % n];
      const t = s + v;
      if (Math.abs(s) >= Math.abs(v)) c2 += (s - t) + v; else c2 += (v - t) + s;
      s = t;
    }
  }, 1_000_000));
}

console.log(JSON.stringify(out, null, 2));
