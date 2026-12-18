// SIMON-MATH-007 round7 — side experiment: compensated summation.
//
// Historical mechanism: Kahan (1965) and Neumaier (1974) compensated
// summation — carry the low-order rounding residue in a second variable
// ("error-free transformation" school: Rump/Ogita/Oishi 2007).
//
// Where it matters for Simon: long accumulations over media streams —
// mixing/downsampling audio, integrating signals/RMS, summing long pattern
// lists, measuring energies. Naive floating-point sum loses low-order terms
// catastrophically when magnitudes mix; compensation restores ~exactness for
// 3 extra flops per element.
//
// All code is original. Zero dependencies. MIT (per lane licence).

export function naiveSum(a) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
}

// Neumaier variant (1974): works even when the new term dominates the running
// sum (Kahan's original fails there).
export function neumaierSum(a) {
  let s = 0, c = 0;
  for (let i = 0; i < a.length; i++) {
    const t = s + a[i];
    if (Math.abs(s) >= Math.abs(a[i])) c += (s - t) + a[i];
    else c += (a[i] - t) + s;
    s = t;
  }
  return s + c;
}

export function kahanSum(a) {
  let s = 0, c = 0;
  for (let i = 0; i < a.length; i++) {
    const y = a[i] - c;
    const t = s + y;
    c = (t - s) - y;
    s = t;
  }
  return s;
}

// Oracle: pairwise (tree) summation — error grows as O(log n) eps rather than
// O(n) eps; used here only as an independent check on specially-constructed
// inputs where the true sum is known exactly.
export function pairwiseSum(a, lo = 0, hi = a.length) {
  const n = hi - lo;
  if (n <= 1) return n ? a[lo] : 0;
  const mid = lo + (n >> 1);
  return pairwiseSum(a, lo, mid) + pairwiseSum(a, mid, hi);
}

// Long-run accumulator class (the practical Simon shape): feed values one at
// a time into an audio/simulation accumulator.
export function makeAccumulator({ compensated = true } = {}) {
  let s = 0, c = 0;
  return {
    add(v) {
      if (compensated) {
        const t = s + v;
        if (Math.abs(s) >= Math.abs(v)) c += (s - t) + v;
        else c += (v - t) + s;
        s = t;
      } else {
        s += v;
      }
    },
    value() { return compensated ? s + c : s; },
  };
}
