// Computational cost measurements for SIMON-MUSIC-001. Run: node bench.mjs
// Method: median wall time over repeated batches (performance.now), plus exact
// asymptotic operation counts. Timings are machine-local evidence, not guarantees.
import * as M from './music.mjs';
const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
function timeit(label, fn, reps = 2000) {
  fn(); // warm
  const samples = [];
  for (let s = 0; s < 7; s++) {
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) fn();
    samples.push((performance.now() - t0) / reps * 1000);
  }
  console.log(`${label}: ${median(samples).toFixed(3)} us/op (median of 7 x ${reps})`);
}
let sink = 0;
timeit('rational add 1/3+1/7            ', () => { sink += M.rAdd(M.rat(1, 3), M.rat(1, 7))[0]; });
timeit('float add 1/3+1/7 (contrast)     ', () => { sink += (1 / 3 + 1 / 7); });
timeit('euclidean E(5,16)                ', () => { sink += M.euclidean(5, 16)[0]; });
timeit('euclidean E(12,64)               ', () => { sink += M.euclidean(12, 64)[0]; });
timeit('normalForm 4 pcs                 ', () => { sink += M.normalForm([0, 4, 7, 10])[0]; });
timeit('primeForm 5 pcs                  ', () => { sink += M.primeForm([0, 2, 4, 7, 9])[0]; });
timeit('tnIOrbit 4 pcs (24 lookups)      ', () => { sink += M.tnIOrbit([0, 4, 7, 10]).length; });
for (const v of [2, 3, 4, 5, 6]) {
  const from = Array.from({ length: v }, (_, i) => 60 + i * 3);
  const to = Array.from({ length: v }, (_, i) => 57 + i * 4);
  timeit(`voiceLead ${v} voices (${v}! perms)   `, () => { sink += M.voiceLead(from, to).cost; }, v <= 4 ? 2000 : 200);
}
const pat = M.pStack(M.euclidPattern(3, 3, 60), M.euclidPattern(4, 4, 67));
timeit('pQuery 8 cycles, 7 hits/cycle    ', () => { sink += M.pQuery(pat, M.rat(0), M.rat(8)).length; }, 500);
timeit('centsOf just-12 step 37          ', () => { sink += M.centsOf(37, M.JUST_12); });
console.log('sink (prevents dead-code elimination):', sink);
console.log('\nAsymptotics: rational ops O(1) with gcd on small ints; euclidean O(n);');
console.log('normalForm O(n^2) rotations; tnIOrbit O(24n log n); voiceLead O(v! * v) exact (bounded v<=6 here);');
console.log('pQuery O(cycles x events). All well inside Simon fuel-style limits for musical sizes.');
