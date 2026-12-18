// SIMON-MATH-007 round7 — Prototype A: exact rotation cells.
//
// One primitive, many media: a 2x2 (rotation | spiral) cell steps a linear
// second-order system EXACTLY (to rounding) with a few flops per step and no
// per-step trig. It serves:
//   - simulation:  x'' = -w^2 x           (undamped oscillator)
//   - animation:   x'' = -w0^2 x - 2g x'  (damped spring)
//   - music/audio: quadrature sine oscillator, damped resonator (plucks)
//   - graphics:    repeated planar rotation of vertices
//
// Undamped: state (x, u = v/w) rotates by theta = w*dt each step:
//   x' = cos(th) x + sin(th) u ; u' = -sin(th) x + cos(th) u
// Damped (underdamped g < w0): coordinates y = (v + g x)/wd, wd = sqrt(w0^2-g^2):
//   dx/dt = wd y - g x ; dy/dt = -wd x - g y   =>  spiral flow in (x,y):
//   (x,y)' = m [cos th, sin th; -sin th, cos th] (x,y),  m = exp(-g dt), th = wd dt
//   v = wd y - g x
//
// Legacy connection (Buneman 1967; Chin & Scuro, math-ph/0408004): the
// staggered kick-drift leapfrog,
//   v' = v - w^2 x dt ; x' = x + v' dt
// is the SAME rotation with angle th = 2 asin(w dt / 2), so feeding it the
// corrected frequency w' = 2 sin(th/2) / dt reproduces the exact lattice.
// We verify this law numerically in the tests rather than trusting it blindly.
//
// All code is original. Zero dependencies. MIT (per lane licence).

export function makeRotation(theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  // step a state {x,u} in place; returns nothing (allocation-free)
  return function step(st) {
    const x = st.x, u = st.u;
    st.x = c * x + s * u;
    st.u = -s * x + c * u;
  };
}

// Exact undamped oscillator cell. opts.renormEvery: every K steps rescale the
// state toward its initial radius (6 flops amortized over K steps) so float
// amplitude drift cannot accumulate on 32-bit-style pipelines.
export function exactOscillator({ omega, dt, x0 = 1, v0 = 0, renormEvery = 0 }) {
  if (!(omega > 0)) throw new Error("omega must be > 0");
  if (!(dt > 0)) throw new Error("dt must be > 0");
  const st = { x: x0, u: v0 / omega };
  const u0 = v0 / omega;
  const r0 = Math.hypot(x0, u0) || 1;
  const step = makeRotation(omega * dt);
  let n = 0;
  return {
    omega, dt, theta: omega * dt,
    get x() { return st.x; },
    get v() { return st.u * omega; },
    get u() { return st.u; },
    get radius() { return Math.hypot(st.x, st.u); },
    step() {
      step(st);
      n++;
      if (renormEvery > 0 && n % renormEvery === 0) {
        const r = Math.hypot(st.x, st.u);
        if (isFinite(r) && r > 0) {
          const sc = r0 / r;
          st.x *= sc;
          st.u *= sc;
        }
      }
    },
  };
}

// Exact damped oscillator cell (underdamped: 0 <= g < omega0).
// x'' = -omega0^2 x - 2 g x'  (g = damping rate; envelope exp(-g t))
export function exactDampedOscillator({ omega0, gamma, dt, x0 = 1, v0 = 0 }) {
  if (!(omega0 > 0)) throw new Error("omega0 must be > 0");
  if (!(gamma >= 0 && gamma < omega0)) throw new Error("require 0 <= gamma < omega0");
  if (!(dt > 0)) throw new Error("dt must be > 0");
  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  const th = wd * dt;
  const m = Math.exp(-gamma * dt);
  const a = m * Math.cos(th);
  const b = m * Math.sin(th);
  const st = { x: x0, y: (v0 + gamma * x0) / wd };
  return {
    omega0, gamma, dt, wd, theta: th,
    get x() { return st.x; },
    get v() { return wd * st.y - gamma * st.x; },
    step() {
      const x = st.x, y = st.y;
      st.x = a * x + b * y;
      st.y = -b * x + a * y;
    },
  };
}

// Quadrature sine/cosine oscillator for audio: state is a unit rotor.
// sin = -u? With x=cos(phi), u=-sin(phi) stepping forward phi += w dt:
// out.sin() = st.u * (1/flips sign as written)! Check: x'=c x + s u with
// x=1,u=0 -> x=cos, u=-sin: u' = -s x + c u = -sin(phi + th). Yes: u = -sin.
export function quadratureOscillator({ freq, sampleRate, renormEvery = 4096, phase = 0 }) {
  if (!(freq > 0 && sampleRate > 0)) throw new Error("freq and sampleRate must be > 0");
  const theta = (2 * Math.PI * freq) / sampleRate;
  const st = { x: Math.cos(phase), u: -Math.sin(phase) };
  const step = makeRotation(theta);
  let n = 0;
  return {
    theta,
    sin() { return -st.u; },
    cos() { return st.x; },
    step() {
      step(st);
      n++;
      if (n % renormEvery === 0) {
        const r = Math.hypot(st.x, st.u);
        if (isFinite(r) && r > 0) {
          const sc = 1 / r;
          st.x *= sc;
          st.u *= sc;
        }
      }
    },
  };
}

// ---------------- baselines (for honest comparison) ----------------

// Explicit Euler (textbook naive). Known: energy grows.
export function eulerStep(x, v, w, dt) {
  const nx = x + v * dt;
  const nv = v - w * w * x * dt;
  return [nx, nv];
}

// Symplectic Euler (kick-drift). Simon W4's accidental method (Round 1).
export function symplecticEulerStep(x, v, w, dt) {
  const nv = v - w * w * x * dt;
  const nx = x + nv * dt;
  return [nx, nv];
}

// Staggered kick-drift leapfrog (Buneman form, 3 flops): v at half steps.
// With corrected w' = 2 sin(w dt / 2) / dt it reproduces the exact x lattice.
export function kickDriftStep(x, v, w, dt) {
  const nv = v - w * w * x * dt;
  const nx = x + nv * dt;
  return [nx, nv];
}
export function correctedFrequency(w, dt) {
  return (2 * Math.sin((w * dt) / 2)) / dt;
}

// Velocity Verlet (centered / Strang), 2 half-kicks per step.
export function velocityVerletStep(x, v, w, dt) {
  const w2dt2 = w * w * dt;
  const v1 = v - (w2dt2 * x) / 2;
  const nx = x + v1 * dt;
  const nv = v1 - (w2dt2 * nx) / 2;
  return [nx, nv];
}

// Classical RK4 on the (x,v) system x'=v, v'=-w^2 x.
export function rk4Step(x, v, w, dt) {
  const f = (x, v) => [v, -w * w * x];
  const [k1x, k1v] = f(x, v);
  const [k2x, k2v] = f(x + (dt / 2) * k1x, v + (dt / 2) * k1v);
  const [k3x, k3v] = f(x + (dt / 2) * k2x, v + (dt / 2) * k2v);
  const [k4x, k4v] = f(x + dt * k3x, v + dt * k3v);
  return [
    x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x),
    v + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v),
  ];
}

// Naive second-order recurrence y[n] = 2 cos th * y[n-1] - y[n-2]
// (the "wave oscillator" direct form; poles sit on the unit circle only in
// exact arithmetic). Watch fixed-precision behaviour.
export function naiveRecurrence({ omega, dt }) {
  const th = omega * dt;
  const twoCos = 2 * Math.cos(th);
  const sin0 = Math.sin(th);
  let y1 = 0;
  let y2 = -sin0; // y[0]=0, y[-1] would give y[n]=sin(n th)
  return function next() {
    const y = twoCos * y1 - y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

// Phase accumulator + Math.sin per sample (the ordinary audio approach).
export function phaseAccumSin({ omega, dt }) {
  let phi = 0;
  const inc = omega * dt;
  const TWO_PI = 2 * Math.PI;
  return function next() {
    phi += inc;
    if (phi >= TWO_PI) phi -= TWO_PI;
    return Math.sin(phi);
  };
}

// ---- 32-bit-style wrapper: emulate a float32 pipeline via Math.fround ----
export function f32(v) { return Math.fround(v); }
