// SIMON-MUSIC-002 — finite timed-segment algebra prototype (research only).
// Independent implementation; no external code. Zero imports, pure functions.
//
// Contract aligned with Simon-P proposals (docs at pinned SHAs, see RECEIPT.md):
//   Rat     = { n, d }  canonical: safe integers, d > 0, gcd-normalised, zero = 0/1
//   Segment = { value, duration }  duration strictly positive rational
//   value   = { kind:'rest' } | { kind:'note', step:<integer> }  (explicit; no magic pitch/rest)
// Onsets are derived by exact prefix sum. Transforms act on segments BEFORE
// onsets are calculated. Tuning is an explicit context at rendering/trace time;
// segments themselves carry tuning-independent integer steps.

const MAX = Number.MAX_SAFE_INTEGER;
function checkInt(x, what) {
  if (!Number.isSafeInteger(x)) throw new TypeError(`${what} must be a safe integer, got ${x}`);
  return x;
}
function checked(x, what) {
  if (!Number.isSafeInteger(x)) throw new RangeError(`overflow (conservative rejection) in ${what}`);
  return x;
}
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; };

// ---------- Rat {n,d} (canonical record form, cf. Simon-P `rat(n,d)`) ----------
export function rat(n, d = 1) {
  checkInt(n, 'rat numerator'); checkInt(d, 'rat denominator');
  if (d === 0) throw new RangeError('rat denominator must be non-zero');
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export const rAdd = (a, b) => rat(checked(checked(a.n * b.d, 'rAdd') + checked(b.n * a.d, 'rAdd'), 'rAdd'), checked(a.d * b.d, 'rAdd'));
export const rSub = (a, b) => rat(checked(checked(a.n * b.d, 'rSub') - checked(b.n * a.d, 'rSub'), 'rSub'), checked(a.d * b.d, 'rSub'));
export const rMul = (a, b) => rat(checked(a.n * b.n, 'rMul'), checked(a.d * b.d, 'rMul'));
export const rCmp = (a, b) => Math.sign(checked(a.n * b.d, 'rCmp') - checked(b.n * a.d, 'rCmp'));
export const rEq = (a, b) => a.n === b.n && a.d === b.d;
export const rIsPositive = (a) => a.n > 0;
export const rShow = (a) => a.d === 1 ? `${a.n}` : `${a.n}/${a.d}`;
export const rPair = (a) => [a.n, a.d]; // JSON-safe pair for traces

// ---------- Values & segments ----------
export const rest = () => ({ kind: 'rest' });
export function note(step) { checkInt(step, 'note step'); return { kind: 'note', step }; }
export function segment(value, duration) {
  if (!value || (value.kind !== 'rest' && value.kind !== 'note')) throw new TypeError('segment value must be rest() or note(step)');
  if (value.kind === 'note') checkInt(value.step, 'note step');
  if (!duration || !rIsPositive(duration)) throw new RangeError('segment duration must be a strictly positive Rat');
  return { value, duration };
}
export const segKey = (s) => `${s.value.kind === 'rest' ? 'R' : 'N' + s.value.step}@${rShow(s.duration)}`;

// ---------- Pattern operations (list of segments; transforms precede onsets) ----------
export function totalDuration(p) { return p.reduce((acc, s) => rAdd(acc, s.duration), rat(0)); }
export function onsets(p, start = rat(0)) { // exact prefix sums; start may be negative (pickup)
  let t = start; const out = [];
  for (const s of p) { out.push({ onset: t, dur: s.duration, value: s.value }); t = rAdd(t, s.duration); }
  return out;
}
export const rotateSegs = (p, k) => { // duration travels with its value
  if (p.length === 0) return []; const kk = ((k % p.length) + p.length) % p.length;
  return p.slice(kk).concat(p.slice(0, kk));
};
export const reverseSegs = (p) => p.slice().reverse(); // segment order reversed; durations travel
export const transposeSegs = (p, k) => { checkInt(k, 'transpose'); return p.map((s) => segment(s.value.kind === 'note' ? note(s.value.step + k) : rest(), s.duration)); };
export const invertSegs = (p, axisStep) => { checkInt(axisStep, 'invert axis'); return p.map((s) => segment(s.value.kind === 'note' ? note(2 * axisStep - s.value.step) : rest(), s.duration)); };
export function withPitches(p, steps) { // fill note placeholders in order; rests untouched; count must match
  let i = 0;
  const out = p.map((s) => {
    if (s.value.kind !== 'note') return s;
    if (i >= steps.length) throw new RangeError('withPitches: not enough steps');
    return segment(note(steps[i++]), s.duration);
  });
  if (i !== steps.length) throw new RangeError('withPitches: step count mismatch');
  return out;
}

// ---------- Euclidean rhythm as segments (floor form; phase convention documented) ----------
// Hit at pulse i iff floor((i+1)k/n) > floor(i*k/n). Maximally even (gaps differ <=1).
export function euclidHits(k, n) {
  checkInt(k, 'euclid k'); checkInt(n, 'euclid n');
  if (n < 1 || k < 0 || k > n) throw new RangeError(`bad E(${k},${n})`);
  return Array.from({ length: n }, (_, i) => Math.floor((i + 1) * k / n) - Math.floor(i * k / n));
}
export function euclidSegments(k, n, total, steps = []) { // steps.length must equal k (0 allowed -> silence)
  const hits = euclidHits(k, n);
  if (steps.length !== k) throw new RangeError(`euclidSegments: need ${k} steps, got ${steps.length}`);
  let hi = 0;
  const dur = rMul(total, rat(1, n));
  return hits.map((h) => h ? segment(note(steps[hi++]), dur) : segment(rest(), dur));
}
export const rotateHits = (hits, k) => hits.map((_, i) => hits[(((i - k) % hits.length) + hits.length) % hits.length]);

// ---------- Window query (half-open [start,end); pickup/clipping explicit) ----------
export function queryWindow(events, start, end) {
  if (rCmp(start, end) >= 0) throw new RangeError('window start must be < end');
  return events
    .filter((e) => rCmp(e.onset, end) < 0 && rCmp(rAdd(e.onset, e.dur), start) > 0)
    .map((e) => ({ ...e, clipped: rCmp(e.onset, start) < 0 || rCmp(rAdd(e.onset, e.dur), end) > 0 }));
}
export function stackEvents(...eventLists) { // merge traces, onset then step order; rests keep list order after notes at same onset
  return eventLists.flat().sort((a, b) => rCmp(a.onset, b.onset) || ((a.value.step ?? -Infinity) - (b.value.step ?? -Infinity)));
}

// ---------- Scales & degrees, tuning-parameterised (no hardcoded 12) ----------
export function wrapStep(step, S) { // -> {pc, octave} for steps-per-octave S
  checkInt(step, 'step'); checkInt(S, 'S');
  const octave = Math.floor(step / S);
  return { pc: step - octave * S, octave };
}
export function stepFromDegree(degree, scaleSteps, S) { // scaleSteps: offsets within one octave, 0-based ascending
  checkInt(degree, 'degree'); checkInt(S, 'S');
  if (!Array.isArray(scaleSteps) || scaleSteps.length === 0) throw new RangeError('scaleSteps must be a non-empty list');
  const len = scaleSteps.length, octave = Math.floor(degree / len), idx = degree - octave * len;
  return octave * S + scaleSteps[idx];
}
export function degreeOfStep(step, scaleSteps, S) { // -> degree or null if chromatic to this scale
  const { pc, octave } = wrapStep(step, S);
  const idx = scaleSteps.indexOf(pc);
  return idx === -1 ? null : octave * scaleSteps.length + idx;
}

// ---------- Tunings (explicit contexts; rendering boundary) ----------
export const edoTuning = (S) => { checkInt(S, 'S'); if (S < 1) throw new RangeError('S must be positive'); return { name: `${S}-EDO`, steps: S, kind: 'edo' }; };
export const JUST_12 = { name: 'just-12', steps: 12, kind: 'just', ratios: [[1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8]] };
export function centsOf(step, tuning) {
  const { pc, octave } = wrapStep(step, tuning.steps);
  if (tuning.kind === 'edo') return 1200 * step / tuning.steps;
  const [n, d] = tuning.ratios[pc];
  return 1200 * octave + 1200 * Math.log2(n / d);
}
export function ratioOf(step, tuning) { // exact [num,den] for just/octave steps; null for irrational EDO steps
  const { pc, octave } = wrapStep(step, tuning.steps);
  if (tuning.kind === 'edo') return pc === 0 ? [2 ** octave, 1] : null;
  const [n0, d0] = tuning.ratios[pc], p2 = 2 ** octave; const g = gcd(n0 * p2, d0); const n = n0 * p2 / g, d = d0 / g;
  return [n, d];
}

// ---------- Serialisable trace for cross-lane consumption (e.g. graphics) ----------
export function toTrace(events, tuning) {
  return events.map((e) => {
    const base = { onset: rPair(e.onset), dur: rPair(e.dur), kind: e.value.kind };
    if (e.value.kind !== 'note') return base;
    const { pc, octave } = wrapStep(e.value.step, tuning.steps);
    return { ...base, step: e.value.step, pc, octave, cents: Math.round(centsOf(e.value.step, tuning) * 1000) / 1000 };
  });
}
export const mod = (x, n) => ((x % n) + n) % n;
