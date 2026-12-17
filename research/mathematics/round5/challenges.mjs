// SIMON-MATH-005 claim challenges against Rounds 2-4 (test bench, not rhetoric).
// Each exported measurement quantifies where an earlier phrasing was imprecise.
import * as DEC from "../round4/dec.mjs";

/** Challenge 1: DEC heat "mass conserved exactly" — true in exact arithmetic; floating
 *  drift is formulation-dependent. Vertex form recomputes a Laplacian per vertex;
 *  edge-flux form moves one flux value across each edge (antisymmetric by construction).
 *  Returns absolute mass drift for both after the same run. */
export function heatMassDrift({ nx = 16, ny = 16, steps = 2000, dt = 0.1 } = {}) {
  const g = DEC.buildGrid(nx, ny);
  const u0 = new Float64Array(g.nV); u0[137 % g.nV] = 100; u0[55 % g.nV] = 40;
  const mass = (u) => u.reduce((s, v) => s + v, 0), m0 = mass(u0);
  const uv = DEC.heat(g, u0, dt, steps);
  let ue = Float64Array.from(u0);
  for (let s = 0; s < steps; s++) {
    const next = Float64Array.from(ue);
    for (const [a, b] of g.edges) { const flux = dt * (ue[a] - ue[b]); next[a] -= flux; next[b] += flux; }
    ue = next;
  }
  return { vertexForm: Math.abs(mass(uv) - m0), edgeForm: Math.abs(mass(ue) - m0), maxDiff: Math.max(...uv.map((v, i) => Math.abs(v - ue[i]))) };
}

/** Challenge 2: "phase wrap is exact group integration" (Round 4 phrasing) conflated the
 *  group operation with the ODE integrator. wrap() is exact; Euler stepping of theta-dot
 *  is first-order. Measured against an RK4 reference at dt=1e-4 on two coupled oscillators. */
export function phaseIntegrationError({ T = 10, dts = [0.05, 0.025, 0.0125], w1 = 1.0, w2 = 2.5, K = 0.5 } = {}) { // drifting (non-locking) regime: no attractor to hide integrator order
  const deriv = ([t1, t2], w1, w2, K) => [w1 + (K / 2) * Math.sin(t2 - t1), w2 + (K / 2) * Math.sin(t1 - t2)];
  const rk4 = (y, h, ...a) => { const k1 = deriv(y, ...a), k2 = deriv(y.map((v, i) => v + h / 2 * k1[i]), ...a), k3 = deriv(y.map((v, i) => v + h / 2 * k2[i]), ...a), k4 = deriv(y.map((v, i) => v + h * k3[i]), ...a); return y.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); };
  const args = [w1, w2, K], y0 = [0.3, 2.1];
  let ref = [...y0]; const nRef = Math.round(T / 1e-4); for (let i = 0; i < nRef; i++) ref = rk4(ref, 1e-4, ...args);
  return dts.map((dt) => {
    let y = [...y0]; const nSteps = Math.round(T / dt); for (let i = 0; i < nSteps; i++) { const d = deriv(y, ...args); y = y.map((v, i) => v + dt * d[i]); }
    const err = Math.max(...y.map((v, i) => Math.abs(Math.atan2(Math.sin(v - ref[i]), Math.cos(v - ref[i])))));
    return { dt, err };
  });
}
