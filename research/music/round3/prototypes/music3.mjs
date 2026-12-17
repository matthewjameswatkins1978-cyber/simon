// SIMON-MUSIC-003 — Round 3 musical combinators (research prototype, zero deps).
// Four bounded, pure layers over the existing std.pattern Segment contract:
//   1. scale-aware metric accents   (value/dynamics only; timing untouched)
//   2. phrasing                     (breath phrases + dynamic contour; timing untouched)
//   3. harmonic movement            (scales/chords in explicit S-EDO or just contexts)
//   4. economical voice leading     (exact L1 assignment + compact octave voicing)
// No function assumes 12-EDO: every scale/pitch-class operation takes explicit
// intervals plus octaveSteps S. Tunings remain rendering-time contexts.

import {
  rat, rAdd, rSub, rMul, rCmp, rEq, rDiv, rMod, rFloor, rIsMultipleOf, rToNumber,
  checkSafeInt, checkFinite, checked, assertRat, assertPositiveRat,
  noteValue, restValue, cloneValue, segment, noteSegment,
  mod,
} from './core.mjs';

export const MAX_COMPACT_VOICES = 6;

// ---------- shared validation ----------
function validateScale(rootRaw, intervalsRaw, Sraw) {
  const root = checkSafeInt(rootRaw, 'root');
  const S = checkSafeInt(Sraw, 'octaveSteps');
  if (S <= 0) throw new RangeError('octaveSteps must be a positive integer');
  if (!Array.isArray(intervalsRaw) || intervalsRaw.length === 0) {
    throw new RangeError('intervals must be a non-empty list of integer steps within one octave');
  }
  const intervals = intervalsRaw.map((x, i) => checkSafeInt(x, `intervals[${i}]`));
  for (let i = 0; i < intervals.length; i++) {
    if (intervals[i] < 0 || intervals[i] >= S) {
      throw new RangeError(`interval ${intervals[i]} outside [0, ${S})`);
    }
    if (i > 0 && intervals[i] <= intervals[i - 1]) {
      throw new RangeError('intervals must be strictly ascending and unique');
    }
  }
  return { root, intervals, S };
}

function validateShape(shapeRaw) {
  if (!Array.isArray(shapeRaw) || shapeRaw.length === 0) {
    throw new RangeError('chord shape must be a non-empty list of ascending scale-degree offsets');
  }
  const shape = shapeRaw.map((d, i) => checkSafeInt(d, `shape[${i}]`));
  for (let i = 1; i < shape.length; i++) {
    if (shape[i] <= shape[i - 1]) throw new RangeError('chord shape degrees must be strictly ascending');
  }
  if (shape.length > MAX_COMPACT_VOICES) {
    throw new RangeError(`compact voice leading is bounded to ${MAX_COMPACT_VOICES} voices, got shape size ${shape.length}`);
  }
  return shape;
}

// ---------- 1. scale-aware metric accents ----------
// Meter is explicit exact-rational data:
//   { bar: Rat (>0), phase?: Rat, levels?: [{ grid: Rat (>0), weight: num>=0 }],
//     marks?: [{ at: Rat, weight: num>=0 }] }
// A level adds its weight at every bar-relative position that is an exact
// integer multiple of grid; a mark adds its weight at one cyclic bar position.
// Onsets may be negative (pickup); position is reduced modulo bar exactly.
function validateMeter(meterRaw) {
  if (!meterRaw || typeof meterRaw !== 'object') throw new TypeError('meter must be an explicit object');
  const bar = assertPositiveRat(meterRaw.bar, 'meter.bar');
  const phase = meterRaw.phase === undefined ? rat(0) : assertRat(meterRaw.phase, 'meter.phase');
  const levelsRaw = meterRaw.levels === undefined ? [] : meterRaw.levels;
  const marksRaw = meterRaw.marks === undefined ? [] : meterRaw.marks;
  if (!Array.isArray(levelsRaw) || !Array.isArray(marksRaw)) throw new TypeError('meter.levels and meter.marks must be lists');
  const levels = levelsRaw.map((lv, i) => {
    if (!lv || typeof lv !== 'object') throw new TypeError(`meter.levels[${i}] must be an object`);
    const grid = assertPositiveRat(lv.grid, `meter.levels[${i}].grid`);
    const weight = checkFinite(lv.weight, `meter.levels[${i}].weight`);
    if (weight < 0) throw new RangeError(`meter.levels[${i}].weight must be non-negative`);
    return { grid, weight };
  });
  const marks = marksRaw.map((mk, i) => {
    if (!mk || typeof mk !== 'object') throw new TypeError(`meter.marks[${i}] must be an object`);
    const at = assertRat(mk.at, `meter.marks[${i}].at`);
    const weight = checkFinite(mk.weight, `meter.marks[${i}].weight`);
    if (weight < 0) throw new RangeError(`meter.marks[${i}].weight must be non-negative`);
    return { at, weight };
  });
  const ceiling = levels.reduce((a, l) => a + l.weight, 0) + marks.reduce((a, m) => a + m.weight, 0);
  if (!(ceiling > 0) || !Number.isFinite(ceiling)) {
    throw new RangeError('meter must have a positive finite total accent weight');
  }
  return { bar, phase, levels, marks, ceiling };
}

function validateAccentScale(scaleRaw) {
  if (!scaleRaw || typeof scaleRaw !== 'object') throw new TypeError('scale context must be an object');
  const { root, intervals, S } = validateScale(scaleRaw.root, scaleRaw.intervals, scaleRaw.octaveSteps);
  const weightsRaw = scaleRaw.degreeWeights;
  if (!Array.isArray(weightsRaw) || weightsRaw.length !== intervals.length) {
    throw new RangeError('scale.degreeWeights must be a list with one finite non-negative weight per interval');
  }
  const degreeWeights = weightsRaw.map((w, i) => {
    const v = checkFinite(w, `scale.degreeWeights[${i}]`);
    if (v < 0) throw new RangeError(`scale.degreeWeights[${i}] must be non-negative`);
    return v;
  });
  const ceiling = Math.max(...degreeWeights);
  return { root, intervals, S, degreeWeights, ceiling };
}

function metricWeightValidated(onset, meter) {
  const rel = rMod(rSub(onset, meter.phase), meter.bar);
  let w = 0;
  for (const lv of meter.levels) {
    if (rIsMultipleOf(rel, lv.grid)) w += lv.weight;
  }
  for (const mk of meter.marks) {
    if (rEq(rel, rMod(mk.at, meter.bar))) w += mk.weight;
  }
  return w;
}

// Validate all options once per call; no identity cache, so mutating a meter
// or scale object between calls is always observed (pure data semantics).
function prepareAccentOptions(options) {
  if (!options || typeof options !== 'object') throw new TypeError('accent options must be an object');
  const meter = validateMeter(options.meter);
  const gain = options.gain === undefined ? 0.25 : checkFinite(options.gain, 'gain');
  if (gain < 0) throw new RangeError('gain must be non-negative');
  let scale = null;
  let scaleGain = 0;
  if (options.scale !== undefined) {
    scale = validateAccentScale(options.scale);
    scaleGain = options.scaleGain === undefined ? 0.1 : checkFinite(options.scaleGain, 'scaleGain');
    if (scaleGain < 0) throw new RangeError('scaleGain must be non-negative');
  }
  const pickup = options.pickup === undefined ? rat(0) : assertRat(options.pickup, 'pickup');
  return { meter, gain, scale, scaleGain, pickup };
}

function accentFactorValidated(onset, stepOrNull, prepared) {
  const w = metricWeightValidated(onset, prepared.meter);
  const metricNorm = w / prepared.meter.ceiling;
  let scaleNorm = 0;
  if (prepared.scale) {
    const sc = prepared.scale;
    if (stepOrNull !== null && stepOrNull !== undefined) {
      const step = checkSafeInt(stepOrNull, 'step');
      const rel = mod(step - sc.root, sc.S);
      const idx = sc.intervals.indexOf(rel);
      if (idx !== -1 && sc.ceiling > 0) scaleNorm = sc.degreeWeights[idx] / sc.ceiling;
    }
  }
  const factor = 1 + prepared.gain * metricNorm + prepared.scaleGain * scaleNorm;
  if (!Number.isFinite(factor) || factor < 0) throw new RangeError('accent factor out of finite non-negative range');
  return { metricWeight: w, metricNorm, scaleNorm, factor };
}

export function metricWeight(onsetRaw, meterRaw) {
  const onset = assertRat(onsetRaw, 'onset');
  const meter = validateMeter(meterRaw);
  return metricWeightValidated(onset, meter);
}

export function accentFactorAt(onsetRaw, stepOrNull, options) {
  const prepared = prepareAccentOptions(options);
  const onset = assertRat(onsetRaw, 'onset');
  return accentFactorValidated(onset, stepOrNull, prepared);
}

export function accentSegments(pattern, options) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of segments');
  const prepared = prepareAccentOptions(options);
  let t = prepared.pickup;
  const out = [];
  for (const s of pattern) {
    const dur = assertPositiveRat(s.duration, 'segment duration');
    const val = cloneValue(s.value);
    if (val.kind === 'rest') {
      out.push(segment(restValue(), dur));
    } else {
      const { factor } = accentFactorValidated(t, val.step, prepared);
      const nextValue = val.value * factor;
      if (!Number.isFinite(nextValue)) throw new RangeError('accented note value overflowed finite range');
      out.push(segment(noteValue(val.step, nextValue), dur));
    }
    t = rAdd(t, dur);
  }
  return Object.freeze(out);
}

// ---------- 2. phrasing ----------
// A breath rest (rest with duration >= breath) separates phrases. Phrase
// events keep exact rational onsets/durations; phrase start/end are exact.
export function splitPhrases(pattern, options) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of segments');
  if (!options || typeof options !== 'object') throw new TypeError('phrase options with explicit breath threshold required');
  const breath = assertPositiveRat(options.breath, 'breath');
  const pickup = options.pickup === undefined ? rat(0) : assertRat(options.pickup, 'pickup');
  let t = pickup;
  let currentEvents = [];
  let currentIndices = [];
  const phrases = [];
  const flush = () => {
    if (currentEvents.length === 0) return;
    const hasNote = currentEvents.some((e) => e.value.kind === 'note');
    if (hasNote) {
      const start = currentEvents[0].onset;
      const last = currentEvents[currentEvents.length - 1];
      const end = rAdd(last.onset, last.duration);
      phrases.push(Object.freeze({
        index: phrases.length,
        start,
        end,
        duration: rSub(end, start),
        events: Object.freeze(currentEvents),
        indices: Object.freeze(currentIndices),
      }));
    }
    currentEvents = [];
    currentIndices = [];
  };
  for (let i = 0; i < pattern.length; i++) {
    const s = pattern[i];
    const dur = assertPositiveRat(s.duration, 'segment duration');
    const val = cloneValue(s.value);
    const boundaryRest = val.kind === 'rest' && rCmp(dur, breath) >= 0;
    if (boundaryRest) {
      flush();
    } else {
      currentEvents.push(Object.freeze({
        onset: Object.freeze({ n: t.n, d: t.d }),
        duration: Object.freeze({ n: dur.n, d: dur.d }),
        value: val,
      }));
      currentIndices.push(i);
    }
    t = rAdd(t, dur);
  }
  flush();
  return Object.freeze(phrases);
}

function validateContour(contourRaw) {
  if (!Array.isArray(contourRaw) || contourRaw.length < 2) {
    throw new RangeError('contour must be a list of at least two { at: Rat, value: num } breakpoints');
  }
  const pts = contourRaw.map((p, i) => {
    if (!p || typeof p !== 'object') throw new TypeError(`contour[${i}] must be an object`);
    const at = assertRat(p.at, `contour[${i}].at`);
    if (rCmp(at, rat(0)) < 0 || rCmp(at, rat(1)) > 0) throw new RangeError(`contour[${i}].at must lie in [0, 1]`);
    const value = checkFinite(p.value, `contour[${i}].value`);
    if (value < 0) throw new RangeError(`contour[${i}].value must be non-negative`);
    return { at, value, atNum: rToNumber(at) };
  });
  if (!rEq(pts[0].at, rat(0))) throw new RangeError('contour must start at exact 0/1');
  if (!rEq(pts[pts.length - 1].at, rat(1))) throw new RangeError('contour must end at exact 1/1');
  for (let i = 1; i < pts.length; i++) {
    if (rCmp(pts[i].at, pts[i - 1].at) <= 0) throw new RangeError('contour breakpoints must be strictly increasing');
  }
  return pts;
}
function contourAt(pts, progressNum) {
  for (let i = 1; i < pts.length; i++) {
    if (progressNum <= pts[i].atNum) {
      const a = pts[i - 1], b = pts[i];
      const span = b.atNum - a.atNum;
      const u = span === 0 ? 0 : (progressNum - a.atNum) / span;
      return a.value + (b.value - a.value) * u;
    }
  }
  return pts[pts.length - 1].value;
}

export function shapePhrases(pattern, options) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of segments');
  if (!options || typeof options !== 'object') throw new TypeError('phrase shaping options required');
  const breath = assertPositiveRat(options.breath, 'breath');
  const contour = validateContour(options.contour);
  const amount = options.amount === undefined ? 1 : checkFinite(options.amount, 'amount');
  if (amount < 0 || amount > 1) throw new RangeError('amount must lie in [0, 1]');
  // Validate all segments before returning; preserve original shape on rest.
  const phrases = splitPhrases(pattern, { breath, pickup: options.pickup });
  const assignment = new Map(); // segment index -> { phrase, event }
  for (const ph of phrases) {
    for (let j = 0; j < ph.events.length; j++) {
      assignment.set(ph.indices[j], { phrase: ph, event: ph.events[j] });
    }
  }
  const out = [];
  for (let i = 0; i < pattern.length; i++) {
    const s = pattern[i];
    const dur = assertPositiveRat(s.duration, 'segment duration');
    const val = cloneValue(s.value);
    const a = assignment.get(i);
    if (!a || val.kind === 'rest') {
      out.push(segment(val.kind === 'rest' ? restValue() : val, dur));
      continue;
    }
    const ph = a.phrase;
    if (ph.duration.n <= 0) throw new RangeError('phrase duration must be positive');
    const offset = rSub(a.event.onset, ph.start);
    const progress = rDiv(offset, ph.duration);
    const progressNum = Math.max(0, Math.min(1, rToNumber(progress)));
    const c = contourAt(contour, progressNum);
    const factor = (1 - amount) + amount * c;
    if (!Number.isFinite(factor) || factor < 0) throw new RangeError('phrase contour produced invalid factor');
    const nextValue = val.value * factor;
    if (!Number.isFinite(nextValue)) throw new RangeError('phrase-shaped note value overflowed finite range');
    out.push(segment(noteValue(val.step, nextValue), dur));
  }
  return Object.freeze(out);
}

// ---------- 3. harmonic movement (explicit scale + S) ----------
export function scaleDegreeStep(rootRaw, intervalsRaw, Sraw, degreeRaw) {
  const { root, intervals, S } = validateScale(rootRaw, intervalsRaw, Sraw);
  const degree = checkSafeInt(degreeRaw, 'degree');
  const len = intervals.length;
  const octave = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return checked(root + octave * S + intervals[idx], 'scale degree step');
}

export function degreeOfStep(rootRaw, intervalsRaw, Sraw, stepRaw) {
  const { root, intervals, S } = validateScale(rootRaw, intervalsRaw, Sraw);
  const step = checkSafeInt(stepRaw, 'step');
  const rel = step - root;
  const octave = Math.floor(rel / S);
  const pc = ((rel % S) + S) % S;
  const idx = intervals.indexOf(pc);
  if (idx === -1) return null;
  return { degree: octave * intervals.length + idx, degreeClass: idx, octave, interval: pc };
}

export function scaleChordSteps(rootRaw, intervalsRaw, Sraw, degreeRaw, shapeRaw = [0, 2, 4]) {
  const base = validateScale(rootRaw, intervalsRaw, Sraw);
  const degree = checkSafeInt(degreeRaw, 'degree');
  const shape = validateShape(shapeRaw);
  return Object.freeze(shape.map((d) => scaleDegreeStep(base.root, base.intervals, base.S, checked(degree + d, 'chord degree'))));
}

// Progression entries: [{ degree: int, duration: Rat (>0), shape?: int[] }].
export function buildProgression(entries, options) {
  if (!Array.isArray(entries)) throw new TypeError('progression entries must be a list');
  if (!options || typeof options !== 'object') throw new TypeError('progression options with explicit scale required');
  const { root, intervals, S } = validateScale(options.root, options.intervals, options.octaveSteps);
  const defaultShape = validateShape(options.shape === undefined ? [0, 2, 4] : options.shape);
  let t = rat(0);
  const spans = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e || typeof e !== 'object') throw new TypeError(`progression[${i}] must be an object`);
    const degree = checkSafeInt(e.degree, `progression[${i}].degree`);
    const dur = assertPositiveRat(e.duration, `progression[${i}].duration`);
    const shape = e.shape === undefined ? defaultShape : validateShape(e.shape);
    const chord = scaleChordSteps(root, intervals, S, degree, shape);
    const pcs = Object.freeze(chord.map((s) => mod(s, S)));
    spans.push(Object.freeze({
      index: i, degree, onset: t, duration: Object.freeze({ n: dur.n, d: dur.d }),
      chord, pcs, shape,
    }));
    t = rAdd(t, dur);
  }
  return Object.freeze({ spans: Object.freeze(spans), total: t });
}

// ---------- 4. economical voice leading ----------
// Exact minimum L1 assignment on integer steps. For absolute distance on a
// line, order-preserving matching is optimal (uncrossing/rearrangement); we
// verify this against brute-force permutations in tests. Works in any S-EDO.
export function voiceLead(fromStepsRaw, toStepsRaw) {
  if (!Array.isArray(fromStepsRaw) || !Array.isArray(toStepsRaw)) throw new TypeError('chords must be lists of integer steps');
  if (fromStepsRaw.length !== toStepsRaw.length) throw new RangeError('voiceLead requires equal voice counts');
  const from = fromStepsRaw.map((x, i) => checkSafeInt(x, `from[${i}]`));
  const toVals = toStepsRaw.map((x, i) => checkSafeInt(x, `to[${i}]`));
  const n = from.length;
  if (n === 0) return { cost: 0, to: [] };
  const order = from.map((v, i) => i).sort((i, j) => from[i] - from[j] || i - j);
  const sortedTo = toVals.slice().sort((a, b) => a - b);
  const to = new Array(n);
  for (let rank = 0; rank < n; rank++) to[order[rank]] = sortedTo[rank];
  let cost = 0;
  for (let i = 0; i < n; i++) {
    cost = checked(cost + Math.abs(from[i] - to[i]), 'voiceLead cost');
  }
  return { cost, to };
}

function nearestStepWithPc(target, pc, S) {
  // Minimise |candidate - target| over candidate = pc + k*S; ties prefer lower.
  const diff = target - pc;
  const q = Math.floor(diff / S);
  const lo = checked(pc + q * S, 'nearest pc step');
  const hi = checked(lo + S, 'nearest pc step');
  return Math.abs(target - lo) <= Math.abs(target - hi) ? lo : hi;
}

function* uniquePermutations(sortedArr) {
  const n = sortedArr.length;
  const used = new Array(n).fill(false);
  const cur = new Array(n);
  function* rec(depth) {
    if (depth === n) { yield cur.slice(); return; }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      if (i > 0 && sortedArr[i] === sortedArr[i - 1] && !used[i - 1]) continue;
      used[i] = true;
      cur[depth] = sortedArr[i];
      yield* rec(depth + 1);
      used[i] = false;
    }
  }
  yield* rec(0);
}

function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

// Choose an octave placement of target chord pitch classes near prevSteps,
// minimising total integer-step motion. Exact bounded search <= 6 voices.
export function compactVoiceLead(prevStepsRaw, targetStepsRaw, Sraw) {
  if (!Array.isArray(prevStepsRaw) || !Array.isArray(targetStepsRaw)) throw new TypeError('chords must be lists of integer steps');
  if (prevStepsRaw.length !== targetStepsRaw.length) throw new RangeError('compactVoiceLead requires equal voice counts');
  const S = checkSafeInt(Sraw, 'S');
  if (S <= 0) throw new RangeError('S must be positive');
  const prev = prevStepsRaw.map((x, i) => checkSafeInt(x, `prev[${i}]`));
  const target = targetStepsRaw.map((x, i) => checkSafeInt(x, `target[${i}]`));
  const n = prev.length;
  if (n === 0) return { cost: 0, to: [], evaluated: 1 };
  if (n > MAX_COMPACT_VOICES) {
    throw new RangeError(`compactVoiceLead exact search bounded to ${MAX_COMPACT_VOICES} voices, got ${n}`);
  }
  const pcs = target.map((s) => mod(s, S)).sort((a, b) => a - b);
  let best = null;
  let evaluated = 0;
  for (const perm of uniquePermutations(pcs)) {
    evaluated += 1;
    const to = new Array(n);
    let cost = 0;
    for (let i = 0; i < n; i++) {
      to[i] = nearestStepWithPc(prev[i], perm[i], S);
      cost = checked(cost + Math.abs(to[i] - prev[i]), 'compactVoiceLead cost');
    }
    if (best === null || cost < best.cost || (cost === best.cost && lexLess(to, best.to))) {
      best = { cost, to: to.slice(), evaluated: 0 };
    }
  }
  best.evaluated = evaluated;
  return best;
}

// Realise a progression as economical voice-led patterns plus exact spans.
export function voiceLeadProgression(entries, options) {
  if (!options || typeof options !== 'object') throw new TypeError('voice-leading options required');
  // buildProgression validates scale/shape/entries; S is re-derived below.
  const prog = buildProgression(entries, options);
  const S = checkSafeInt(options.octaveSteps, 'octaveSteps');
  const spans = prog.spans;
  if (spans.length === 0) {
    return Object.freeze({
      spans, voices: Object.freeze([]), movements: Object.freeze([]),
      totalCost: 0, totalDuration: prog.total,
    });
  }
  const voiceCount = spans[0].chord.length;
  for (const sp of spans) {
    if (sp.chord.length !== voiceCount) throw new RangeError('all progression chords must have the same voice count');
  }
  if (voiceCount > MAX_COMPACT_VOICES) {
    throw new RangeError(`voiceLeadProgression is bounded to ${MAX_COMPACT_VOICES} voices, got ${voiceCount}`);
  }
  let voicing = spans[0].chord.slice().sort((a, b) => a - b);
  const voiceSteps = Array.from({ length: voiceCount }, (_, v) => [voicing[v]]);
  const movements = [Object.freeze({ index: 0, cost: 0, evaluated: 0, from: null, to: Object.freeze(voicing.slice()) })];
  let totalCost = 0;
  for (let j = 1; j < spans.length; j++) {
    const res = compactVoiceLead(voicing, spans[j].chord, S);
    totalCost = checked(totalCost + res.cost, 'progression total cost');
    movements.push(Object.freeze({
      index: j, cost: res.cost, evaluated: res.evaluated,
      from: Object.freeze(voicing.slice()), to: Object.freeze(res.to.slice()),
    }));
    for (let v = 0; v < voiceCount; v++) voiceSteps[v].push(res.to[v]);
    voicing = res.to;
  }
  const voices = voiceSteps.map((steps, v) => Object.freeze({
    index: v,
    steps: Object.freeze(steps.slice()),
    pattern: Object.freeze(steps.map((step, j) => noteSegment(step, 1, spans[j].duration))),
  }));
  return Object.freeze({
    spans,
    voices: Object.freeze(voices),
    movements: Object.freeze(movements),
    totalCost,
    totalDuration: prog.total,
  });
}
