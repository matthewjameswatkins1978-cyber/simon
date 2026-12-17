// Simon music research prototype (SIMON-MUSIC-001).
// Zero dependencies, no imports. Pure functions over small exact values.
// Three layers are kept distinct throughout (see FINDINGS.md):
//   STRUCTURE  — pitch steps (integers), pitch-classes (Z_n), rational time
//   PERFORMANCE— patterns queried over exact rational windows, transforms
//   RENDERING  — temperaments map steps -> cents/ratios; only there do floats appear
//
// Representation choices under test:
//   pitch   = integer step from a tonic (MIDI note number is the S=12 special case)
//   time    = reduced rational [num, den] in cycles (1 cycle = 1 bar span)
//   pc set  = sorted unique integers mod n (n = steps per octave of the context)

// ---------- exact rationals (bounded: safe-integer inputs only) ----------
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; };
export function rat(n, d = 1) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) throw new RangeError(`bad rational ${n}/${d}`);
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d); return [n / g, d / g]; // reduced, den > 0; [0,1] for zero
}
export const rAdd = (a, b) => rat(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
export const rSub = (a, b) => rat(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
export const rMul = (a, b) => rat(a[0] * b[0], a[1] * b[1]);
export const rCmp = (a, b) => Math.sign(a[0] * b[1] - b[0] * a[1]);
export const rEq = (a, b) => a[0] === b[0] && a[1] === b[1];
export const rShow = (a) => a[1] === 1 ? `${a[0]}` : `${a[0]}/${a[1]}`;

// ---------- pitch steps, pitch classes, temperaments ----------
export const mod = (x, n) => ((x % n) + n) % n;
export const pcOf = (step, n = 12) => mod(step, n);
export const transposeStep = (step, k) => step + k;
export const invertStep = (step, axisStep) => 2 * axisStep - step; // melodic inversion about an axis pitch
export const pcTranspose = (pc, k, n = 12) => mod(pc + k, n);
export const pcInvert = (pc, k, n = 12) => mod(k - pc, n); // TnI: x -> k - x

// A temperament: steps-per-octave S plus one exact ratio per step within the octave.
// Rendering boundary: ratios -> cents (float) happens only here.
export function edo(S) {
  if (!Number.isSafeInteger(S) || S < 1) throw new RangeError('steps per octave must be a positive integer');
  // Exact EDO ratios are irrational except octaves; store the EDO flag and compute cents directly.
  // (see centsOf)
  return { name: `${S}-EDO`, steps: S, edo: true, ratios: null };
}
export function temperament(name, steps, ratios) {
  if (ratios.length !== steps || !ratios.every((r) => r[0] > 0 && r[1] > 0)) throw new RangeError('temperament needs one positive ratio per step');
  return { name, steps, edo: false, ratios };
}
export const JUST_12 = temperament('just-12', 12, [
  [1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8],
]);
export const ET12 = edo(12);
export function centsOf(step, temp) {
  const S = temp.steps, oct = Math.floor(step / S), s = mod(step, S);
  if (temp.edo) return 1200 * step / S;
  const [n, d] = temp.ratios[s];
  return 1200 * oct + 1200 * Math.log2(n / d);
}
export const centsError = (stepOfJust, temp) => centsOf(stepOfJust, temp) - centsOf(stepOfJust, JUST_12);

// ---------- pitch-class sets: normal form, prime form, interval vector ----------
export function pcSet(pcs, n = 12) { return [...new Set(pcs.map((p) => mod(p, n)))].sort((a, b) => a - b); }
function rotations(sorted, n) {
  return sorted.map((_, i) => {
    const r = sorted.slice(i).concat(sorted.slice(0, i).map((x) => x + n));
    return r.map((x) => x - r[0]);
  });
}
export function normalForm(pcs, n = 12) {
  const s = pcSet(pcs, n); if (s.length <= 1) return s;
  const cands = rotations(s, n);
  const span = (r) => r[r.length - 1];
  const minSpan = Math.min(...cands.map(span));
  const best = cands.filter((r) => span(r) === minSpan);
  // tie-break (Rahn): smallest interval series read from the right
  best.sort((a, b) => {
    for (let i = 1; i <= a.length; i++) { const d = a[a.length - i] - b[b.length - i]; if (d) return d; }
    return 0;
  });
  return best[0];
}
export function primeForm(pcs, n = 12) { // Forte-style TnI canonical form for Z12-sized contexts
  const a = normalForm(pcs, n);
  const b = normalForm(a.map((x) => mod(-x, n)), n);
  const lex = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  return lex(a, b) <= 0 ? a : b;
}
export function intervalVector(pcs, n = 12) {
  const s = pcSet(pcs, n), half = Math.floor(n / 2), v = Array(half).fill(0);
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    const d = mod(s[j] - s[i], n), ic = Math.min(d, n - d); if (ic >= 1) v[ic - 1]++;
  }
  return v;
}
// Tn/TnI equivalence seed: all distinct transpositions+inversions of a set (for classification).
export function tnIOrbit(pcs, n = 12) {
  const s = pcSet(pcs, n), seen = new Set();
  for (let k = 0; k < n; k++) {
    seen.add(pcSet(s.map((x) => pcTranspose(x, k, n)), n).join(','));
    seen.add(pcSet(s.map((x) => pcInvert(x, k, n)), n).join(','));
  }
  return [...seen].sort();
}

// ---------- neo-Riemannian PLR on triads (root, 'maj'|'min') ----------
export function triadPcs(root, mode, n = 12) {
  // thirds: 4 semitones (major) / 3 semitones (minor) at n=12
  if (n !== 12) throw new RangeError('PLR prototype is Z12-specific');
  return pcSet([root, root + (mode === 'maj' ? 4 : 3), root + 7], n);
}
export function plr(root, mode, op, n = 12) {
  if (n !== 12) throw new RangeError('PLR prototype is Z12-specific');
  const flip = mode === 'maj' ? 'min' : 'maj';
  const m = mode === 'maj';
  if (op === 'P') return [mod(root, n), flip];
  if (op === 'L') return [mod(root + (m ? 4 : -4), n), flip];
  if (op === 'R') return [mod(root + (m ? 9 : 3), n), flip];
  throw new RangeError(`unknown PLR op ${op}`);
}

// ---------- Euclidean rhythms (Bjorklund) ----------
export function euclidean(k, n) {
  // Floor (Bresenham) form of the Euclidean distribution: onset i iff the
  // k-per-n grid crosses an integer boundary. Provably maximally even (gaps
  // differ by at most one pulse) and in the same rotation class as Bjorklund's
  // algorithm (Bjorklund 1997; Toussaint 2005). Returned in canonical rotation:
  // rotated so the first onset is at index 0.
  if (!Number.isSafeInteger(k) || !Number.isSafeInteger(n) || k < 0 || k > n || n < 1) throw new RangeError(`bad E(${k},${n})`);
  if (k === 0) return Array(n).fill(0);
  const pat = Array.from({ length: n }, (_, i) => Math.floor((i + 1) * k / n) - Math.floor(i * k / n));
  const first = pat.indexOf(1);
  return pat.slice(first).concat(pat.slice(0, first));
}
export const rotate = (pat, k) => pat.map((_, i) => pat[mod(i - k, pat.length)]);

// ---------- voice leading: exact minimum-movement assignment (bounded brute force) ----------
export function* permutations(arr) {
  if (arr.length <= 1) { yield arr.slice(); return; }
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of permutations(rest)) yield [arr[i], ...p];
  }
}
export function voiceLead(fromSteps, toSteps) {
  if (fromSteps.length !== toSteps.length) throw new RangeError('voiceLead needs equal voice counts');
  if (fromSteps.length > 6) throw new RangeError('exact search bounded to 6 voices in prototype');
  let best = null;
  for (const perm of permutations(toSteps.slice())) {
    const cost = fromSteps.reduce((s, f, i) => s + Math.abs(f - perm[i]), 0);
    if (!best || cost < best.cost) best = { cost, to: perm };
  }
  return best; // { cost (total semitone-steps), to (assignment aligned with fromSteps) }
}

// ---------- patterns: exact-time event lists queried over rational windows ----------
// Event: { onset: Rat, dur: Rat, pitch: integer step | null } within one cycle.
// Pattern: { cycle: Rat, events: [...] } — cycle may differ from 1 (polymeter).
export const ev = (onset, dur, pitch) => ({ onset, dur, pitch });
export function makePattern(cycle, events) {
  for (const e of events) if (rCmp(e.onset, rat(0)) < 0 || rCmp(rAdd(e.onset, e.dur), cycle) > 0) throw new RangeError('event outside pattern cycle');
  return { cycle, events: events.slice().sort((a, b) => rCmp(a.onset, b.onset)) };
}
export function euclidPattern(k, n, pitch = 0, cycle = rat(1)) {
  const pat = euclidean(k, n), events = [];
  pat.forEach((hit, i) => { if (hit) events.push(ev(rat(i, n), rat(1, n), pitch)); });
  return makePattern(cycle, events.map((e) => ev(rMul(e.onset, cycle), rMul(e.dur, cycle), e.pitch)));
}
export const pCat = (a, b) => makePattern(rat(1), [ // halves each pattern into one cycle
  ...a.events.map((e) => ev(rMul(e.onset, rat(1, 2)), rMul(e.dur, rat(1, 2)), e.pitch)),
  ...b.events.map((e) => ev(rAdd(rat(1, 2), rMul(e.onset, rat(1, 2))), rMul(e.dur, rat(1, 2)), e.pitch))]);
export const pStack = (a, b) => { // superpose; requires same cycle
  if (!rEq(a.cycle, b.cycle)) throw new RangeError('pStack needs equal cycles (use query() across polymeter)');
  return makePattern(a.cycle, [...a.events, ...b.events]); };
export const pTranspose = (p, k) => makePattern(p.cycle, p.events.map((e) => ev(e.onset, e.dur, e.pitch === null ? null : e.pitch + k)));
export const pRetrograde = (p) => makePattern(p.cycle, p.events.map((e) => ev(rSub(p.cycle, rAdd(e.onset, e.dur)), e.dur, e.pitch)));
export const pInvert = (p, axisStep) => makePattern(p.cycle, p.events.map((e) => ev(e.onset, e.dur, e.pitch === null ? null : 2 * axisStep - e.pitch)));
export function pQuery(p, start, end) { // tile p.cycle over [start,end); exact rational arithmetic only
  const out = []; const span = p.cycle;
  for (let base = rat(0); rCmp(base, end) < 0; base = rAdd(base, span)) {
    for (const e of p.events) {
      const on = rAdd(base, e.onset), off = rAdd(on, e.dur);
      if (rCmp(on, end) < 0 && rCmp(off, start) > 0) out.push({ onset: on, dur: e.dur, pitch: e.pitch, clipped: rCmp(on, start) < 0 || rCmp(off, end) > 0 });
    }
  }
  return out.sort((x, y) => rCmp(x.onset, y.onset));
}
export function canon(events, intervalSteps, delay) { // events: absolute-time list; returns [original, delayed+transposed]
  const shifted = events.map((e) => ({ onset: rAdd(e.onset, delay), dur: e.dur, pitch: e.pitch === null ? null : e.pitch + intervalSteps }));
  return [...events, ...shifted].sort((a, b) => rCmp(a.onset, b.onset));
}

// ---------- graphics duality: same affine map on pitch circle and on the plane ----------
export const pitchCirclePoint = (pc, n = 12, r = 1) => { const a = 2 * Math.PI * pc / n; return [r * Math.cos(a), r * Math.sin(a)]; };
// Affine x -> a*x + b (a = ±1 units for Z_n) acts on plane angles identically: rotation / reflection.
export function affinePlane(angle, a, b, n = 12) { return a * angle + 2 * Math.PI * b / n; }
export function turtleStar(steps, startHeading = 0) { // minimal turtle walk for duality demonstration
  let x = 0, y = 0, h = startHeading; const pts = [[0, 0]];
  for (const s of steps) { const a = h * Math.PI / 180; x += Math.cos(a); y += Math.sin(a); pts.push([x, y]); h += s; }
  return pts;
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const stepName = (step) => `${NOTE_NAMES[pcOf(step)]}${Math.floor(step / 12) - 1}`;
