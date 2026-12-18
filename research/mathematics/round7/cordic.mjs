// SIMON-MATH-007 round7 — side experiment: CORDIC (expected negative result).
//
// Historical mechanism: CORDIC (Volder 1959; Walther 1971) computes sin/cos/
// atan/exp/log/mul/div using only shifts, adds and a small table. It made
// trig possible on pre-FPU hardware (Apollo guidance, calculators, and still
// shipping as coprocessor blocks in STM32 etc.).
//
// The question this round answers with a measurement: does CORDIC earn a place
// in a modern JS/WASM interpreter kernel? Prediction (to be tested honestly):
// NO on speed — hardware-transcendental Math.sin is a few ns; CORDIC needs
// ~50 sequential micro-rotations with branches. This file exists to measure,
// not to be useful.
//
// All code is original (textbook algorithm). Zero dependencies. MIT.

const ATAN_TABLE = [];
const TWO_POW = [];
// CUMK[i] = combined scale factor after i micro-rotations.
const CUMK = [1];
let k = 1;
for (let i = 0; i < 64; i++) {
  const a = Math.atan(Math.pow(2, -i));
  ATAN_TABLE.push(a);
  TWO_POW.push(Math.pow(2, -i));
  k *= Math.sqrt(1 + Math.pow(2, -2 * i));
  CUMK.push(k);
}

// Rotation-mode CORDIC for sin/cos of z in [-pi/2, pi/2] (caller range-reduces).
function cordicSinCosCore(z, iters) {
  let x = 1, y = 0;
  for (let i = 0; i < iters; i++) {
    const d = z >= 0 ? 1 : -1;
    const p = TWO_POW[i];
    const xdy = d * y * p;
    const ydx = d * x * p;
    const xn = x - xdy;
    y = y + ydx;
    x = xn;
    z -= d * ATAN_TABLE[i];
  }
  const kk = CUMK[iters];
  return [x / kk, y / kk];
}

// Range-reduce by multiples of pi/2, then CORDIC.
export function cordicSinCos(z, iters = 52) {
  const HALF_PI = Math.PI / 2;
  let q = Math.round(z / HALF_PI); // nearest quadrant
  let r = z - q * HALF_PI;
  q = ((q % 4) + 4) % 4;
  // fold into [-pi/4, pi/4] is the usual trick; here [-pi/2,pi/2] half-vec
  // converges fine because CORDIC convergence range is ~1.74 > pi/2.
  const [x, y] = cordicSinCosCore(r, iters);
  switch (q) {
    case 0: return [x, y];
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
  }
}
export function cordicSin(z, iters) { return cordicSinCos(z, iters)[1]; }
