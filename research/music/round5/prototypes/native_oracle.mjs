// SIMON-MUSIC-005 independent reference oracle for the native vocabulary and
// dogfood pieces. Deliberately does not import production code or the native
// Simon source; implements the contracts from definitions with plain JS.
// Plain objects/arrays match the JSON-safe SUT state shapes.

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a || 1; };
export const rat = (n, d = 1) => {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) throw new RangeError(`bad rational ${n}/${d}`);
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
};
export const radd = (a, b) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const rsub = (a, b) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const rmul = (a, b) => rat(a.n * b.n, a.d * b.d);
export const rnum = (r) => r.n / r.d;
export const rstr = (r) => r.d === 1 ? `${r.n}` : `${r.n}/${r.d}`;
const clampNum = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

// --- native vocabulary contracts ---
export function scaleDegreeEdo(root, intervals, S, degree) {
  const n = intervals.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return root + oct * S + intervals[idx];
}
export const scaleChordShape = (root, intervals, S, degree, shape) =>
  shape.map((off) => scaleDegreeEdo(root, intervals, S, degree + off));

export function wrapStep(step, S) {
  const octave = Math.floor(step / S);
  return { pc: step - octave * S, octave };
}
export function nearestOctaveStep(prev, target, S) {
  const pc = wrapStep(target, S).pc;
  const q = Math.floor((prev - pc) / S);
  const lo = pc + q * S;
  const hi = lo + S;
  return Math.abs(prev - lo) <= Math.abs(prev - hi) ? lo : hi;
}
export function boundedOctaveStep(prev, target, S, lo, hi, maxLeap) {
  const pc = wrapStep(target, S).pc;
  const lowLimit = Math.max(lo, prev - maxLeap);
  const highLimit = Math.min(hi, prev + maxLeap);
  const qMin = Math.ceil((lowLimit - pc) / S);
  const qMax = Math.floor((highLimit - pc) / S);
  if (qMin > qMax) throw new RangeError(`infeasible bounded candidate prev=${prev} target=${target} S=${S} [${lo},${hi}] leap=${maxLeap}`);
  const q0 = Math.floor((prev - pc) / S);
  const loC = pc + q0 * S;
  const hiC = loC + S;
  const qNear = Math.abs(prev - loC) <= Math.abs(prev - hiC) ? q0 : q0 + 1;
  return pc + clampNum(qNear, qMin, qMax) * S;
}
export function voiceLeadOctave(prev, target, S) {
  const steps = prev.map((p, i) => nearestOctaveStep(p, target[i], S));
  const cost = steps.reduce((sum, s, i) => sum + Math.abs(s - prev[i]), 0);
  return { cost, steps };
}
export function voiceLeadBounded(prev, target, S, mins, maxs, leaps) {
  const steps = prev.map((p, i) => boundedOctaveStep(p, target[i], S, mins[i], maxs[i], leaps[i]));
  const cost = steps.reduce((sum, s, i) => sum + Math.abs(s - prev[i]), 0);
  return { cost, steps };
}

// --- segments / events ---
export const noteGrid = (steps, duration, velocity) =>
  steps.map((step) => ({ value: { kind: 'note', step, value: clampNum(velocity, 0, 1) }, duration }));
export function onsets(segments, pickup = rat(0)) {
  let t = pickup;
  const out = [];
  for (const seg of segments) {
    out.push({ onset: t, duration: seg.duration, value: { kind: seg.value.kind, step: seg.value.step, value: seg.value.value } });
    t = radd(t, seg.duration);
  }
  return out;
}
export function metricAccents(events, meter, gain) {
  const ceiling = meter.levels.reduce((a, l) => a + l.weight, 0);
  return events.map((ev) => {
    if (ev.value.kind !== 'note') return { onset: ev.onset, duration: ev.duration, value: { ...ev.value } };
    const tickNum = ev.onset.n * meter.ppq;
    if (tickNum % ev.onset.d !== 0) throw new RangeError(`inexact tick conversion ${rstr(ev.onset)} at ppq=${meter.ppq}`);
    const tick = tickNum / ev.onset.d;
    const rel = ((tick % meter.bar_ticks) + meter.bar_ticks) % meter.bar_ticks;
    let w = 0;
    for (const lv of meter.levels) if (rel % lv.grid_ticks === 0) w += lv.weight;
    const factor = ceiling > 0 ? 1 + gain * (w / ceiling) : 1;
    const v = clampNum(ev.value.value * factor, 0, 1);
    return { onset: ev.onset, duration: ev.duration, value: { ...ev.value, value: v === 0 ? 0 : v } };
  });
}
export function shapeArch(events, start, end, depth) {
  const d = clampNum(depth, 0, 1);
  return events.map((ev) => {
    if (ev.value.kind !== 'note') return { onset: ev.onset, duration: ev.duration, value: { ...ev.value } };
    const t = rnum(ev.onset), s = rnum(start), e = rnum(end);
    const p = e > s ? clampNum((t - s) / (e - s), 0, 1) : 0;
    const bump = 1 - (2 * p - 1) * (2 * p - 1);
    const factor = (1 - d) + d * bump;
    const v = clampNum(ev.value.value * factor, 0, 1);
    return { onset: ev.onset, duration: ev.duration, value: { ...ev.value, value: v === 0 ? 0 : v } };
  });
}
export function articulate(events, gate) {
  return events.map((ev) => ev.value.kind === 'note'
    ? { onset: ev.onset, duration: rmul(ev.duration, gate), value: { ...ev.value } }
    : { onset: ev.onset, duration: ev.duration, value: { ...ev.value } });
}
export function degreeOfStep(root, intervals, S, step) {
  const rel = step - root;
  const oct = Math.floor(rel / S);
  const pc = ((rel % S) + S) % S;
  const idx = intervals.indexOf(pc);
  if (idx === -1) throw new RangeError(`NOT_IN_SCALE step=${step}`);
  return oct * intervals.length + idx;
}
export function motifDiatonic(segs, root, intervals, S, shift) {
  return segs.map((seg) => {
    if (seg.value.kind !== 'note') return seg;
    const deg = degreeOfStep(root, intervals, S, seg.value.step);
    return { value: { ...seg.value, step: scaleDegreeEdo(root, intervals, S, deg + shift) }, duration: seg.duration };
  });
}

// --- shared piece constants ---
export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
export const IV19 = [0, 3, 6, 8, 11, 14, 17];
export const BAR_METER = { ppq: 4, bar_ticks: 16, levels: [
  { grid_ticks: 16, weight: 3.0 }, { grid_ticks: 8, weight: 2.0 },
  { grid_ticks: 4, weight: 1.0 }, { grid_ticks: 2, weight: 0.5 },
] };
export const BEAT_METER = { ppq: 4, bar_ticks: 4, levels: [
  { grid_ticks: 4, weight: 2.0 }, { grid_ticks: 2, weight: 1.0 }, { grid_ticks: 1, weight: 0.25 },
] };
export const deg19 = (d) => scaleDegreeEdo(0, IV19, 19, d);

export function expectedSelftest() {
  const chord4 = scaleChordShape(0, MAJOR, 12, 0, [0, 2, 4, 6]);
  const nearest = [
    nearestOctaveStep(60, 69, 12),
    nearestOctaveStep(6, 0, 12),
    nearestOctaveStep(7, 0, 19),
    nearestOctaveStep(-3, 19, 19),
  ];
  const target = scaleChordShape(0, MAJOR, 12, 5, [0, 2, 4]);
  const vlOct = voiceLeadOctave([60, 64, 67], target, 12);
  const vlBound = voiceLeadBounded([60, 64, 67], target, 12, [55, 56, 64], [60, 66, 68], [3, 4, 3]);
  const target19 = scaleChordShape(0, IV19, 19, 5, [0, 2, 4]);
  const vl19 = voiceLeadBounded([0, 6, 11], target19, 19, [-12, -8, 0], [4, 8, 12], [7, 7, 7]);
  const vlPlainSteps = target.slice().sort((a, b) => a - b);
  const vlPlainCost = vlPlainSteps.reduce((s, v, i) => s + Math.abs(v - [60, 64, 67][i]), 0);
  const evs = onsets(noteGrid([72, 76, 79, 76], rat(1, 2), 0.8), rat(0));
  const acc = metricAccents(evs, BAR_METER, 0.25);
  const arch = shapeArch(acc, rat(0), rat(4), 0.2);
  const artic = articulate(evs, rat(1, 2));
  const motif = motifDiatonic(noteGrid([0, 4, 7], rat(1), 0.8), 0, MAJOR, 12, 1);
  const motifEv = onsets(motif, rat(0));
  const gridEv = onsets(noteGrid([60, 64, 67], rat(1, 4), 0.9), rat(0));
  return {
    chord4,
    nearest,
    vl_oct: vlOct,
    vl_bound: vlBound,
    vl_19: vl19,
    vl_plain: { cost: vlPlainCost, steps: vlPlainSteps },
    accent: acc.map((e) => e.value.value),
    arch: arch.map((e) => e.value.value),
    artic: artic.map((e) => e.duration),
    diatonic: motifEv.map((e) => e.value.step),
    grid_steps: gridEv.map((e) => e.value.step),
    grid_onsets: gridEv.map((e) => e.onset),
  };
}

function expectedEventsScore(tempo, tuning, tracks) {
  return {
    kind: 'musical_pattern', tempo, tuning,
    tracks: tracks.map((tr) => ({ name: tr.name, instrument: tr.instrument, tuning, events: tr.events })),
  };
}

export function expectedPiece1() {
  const iv = MAJOR;
  const c1 = scaleChordShape(-12, iv, 12, 0, [0, 2, 4]);
  const c2 = scaleChordShape(-12, iv, 12, 5, [0, 2, 4]);
  const c3 = scaleChordShape(-12, iv, 12, 3, [0, 2, 4]);
  const c4 = scaleChordShape(-12, iv, 12, 4, [0, 2, 4]);
  const mins = [-24, -16, -8], maxs = [0, 0, 4], leaps = [12, 12, 12];
  const v1 = voiceLeadBounded(c1, c2, 12, mins, maxs, leaps).steps;
  const v2 = voiceLeadBounded(v1, c3, 12, mins, maxs, leaps).steps;
  const v3 = voiceLeadBounded(v2, c4, 12, mins, maxs, leaps).steps;
  const voiceSteps = [0, 1, 2].map((i) => [c1[i], v1[i], v2[i], v3[i]]);
  const leadSegs = [...noteGrid([72, 76, 79, 76], rat(1, 2), 0.8), ...noteGrid([74, 72], rat(1), 0.85)];
  let lead = onsets(leadSegs, rat(0));
  lead = metricAccents(lead, BAR_METER, 0.25);
  lead = shapeArch(lead, rat(0), rat(4), 0.2);
  lead = articulate(lead, rat(3, 4));
  const voiceEvents = (steps, gain) => {
    let e = onsets(noteGrid(steps, rat(1), 0.7), rat(0));
    e = metricAccents(e, BEAT_METER, gain);
    return articulate(e, rat(7, 8));
  };
  return expectedEventsScore(104, '12-edo', [
    { name: 'lead', instrument: 'sawtooth', events: lead },
    { name: 'bass', instrument: 'triangle', events: voiceEvents(voiceSteps[0], 0.12) },
    { name: 'alto', instrument: 'square', events: voiceEvents(voiceSteps[1], 0.1) },
    { name: 'soprano', instrument: 'sine', events: voiceEvents(voiceSteps[2], 0.08) },
  ]);
}

function euclidEvents(hits, steps, total, pitches) {
  const stepDur = rmul(total, rat(1, steps));
  const out = [];
  let pi = 0;
  for (let i = 0; i < steps; i++) {
    const hit = Math.floor(((i + 1) * hits) / steps) - Math.floor((i * hits) / steps);
    out.push({
      onset: rmul(stepDur, rat(i)),
      duration: stepDur,
      value: hit ? { kind: 'note', step: pitches[pi++], value: 1 } : { kind: 'rest', step: 0, value: 0 },
    });
  }
  return out;
}
export function expectedPiece2() {
  const iv = MAJOR;
  let lead = onsets(noteGrid([72, 76, 79, 76, 74, 72, 74, 79], rat(1, 2), 0.78), rat(0));
  lead = metricAccents(lead, BAR_METER, 0.22);
  lead = shapeArch(lead, rat(0), rat(8), 0.25);
  lead = articulate(lead, rat(2, 3));
  let bass = onsets(noteGrid([-24, -17, -15, -19], rat(2), 0.82), rat(0));
  bass = metricAccents(bass, BAR_METER, 0.12);
  bass = articulate(bass, rat(7, 8));
  const chordDefs = [
    scaleChordShape(-12, iv, 12, 0, [0, 2, 4]),
    scaleChordShape(-12, iv, 12, 5, [0, 2, 4]),
    scaleChordShape(-12, iv, 12, 3, [0, 2, 4]),
    scaleChordShape(-12, iv, 12, 4, [0, 2, 4]),
  ];
  const arpSegs = [];
  for (const ch of chordDefs) {
    arpSegs.push(...noteGrid([ch[0], ch[1], ch[2], ch[1]], rat(1, 2), 0.55));
  }
  let arp = onsets(arpSegs, rat(0));
  arp = metricAccents(arp, BAR_METER, 0.18);
  arp = articulate(arp, rat(1, 2));
  // two concatenated Euclid bars: onsets of bar2 shifted by 4/1
  const b1 = euclidEvents(5, 8, rat(4), [60, 62, 64, 62, 60]);
  const b2 = euclidEvents(6, 8, rat(4), [62, 64, 64, 60, 62, 64])
    .map((e) => ({ onset: radd(e.onset, rat(4)), duration: e.duration, value: e.value }));
  let perc = articulate([...b1, ...b2], rat(1, 2));
  return expectedEventsScore(128, '12-edo', [
    { name: 'lead', instrument: 'square', events: lead },
    { name: 'bass', instrument: 'triangle', events: bass },
    { name: 'arp', instrument: 'sawtooth', events: arp },
    { name: 'perc', instrument: 'noise', events: perc },
  ]);
}

export function expectedPiece3() {
  const base = noteGrid([deg19(5), deg19(7), deg19(9), deg19(8)], rat(1, 2), 0.78);
  const lift = motifDiatonic(base, 0, IV19, 19, 2);
  let lead = onsets([...lift, ...base], rat(0));
  lead = metricAccents(lead, BAR_METER, 0.22);
  lead = shapeArch(lead, rat(0), rat(4), 0.22);
  lead = articulate(lead, rat(3, 4));
  const c1 = scaleChordShape(0, IV19, 19, 0, [0, 2, 4]);
  const c2 = scaleChordShape(0, IV19, 19, 5, [0, 2, 4]);
  const c3 = scaleChordShape(0, IV19, 19, 3, [0, 2, 4]);
  const c4 = scaleChordShape(0, IV19, 19, 4, [0, 2, 4]);
  const mins = [-12, -8, 0], maxs = [4, 8, 12], leaps = [7, 7, 7];
  const v1 = voiceLeadBounded(c1, c2, 19, mins, maxs, leaps).steps;
  const v2 = voiceLeadBounded(v1, c3, 19, mins, maxs, leaps).steps;
  const v3 = voiceLeadBounded(v2, c4, 19, mins, maxs, leaps).steps;
  const voiceSteps = [0, 1, 2].map((i) => [c1[i], v1[i], v2[i], v3[i]]);
  const voiceEvents = (steps, gain) => {
    let e = onsets(noteGrid(steps, rat(1), 0.68), rat(0));
    e = metricAccents(e, BEAT_METER, gain);
    return articulate(e, rat(7, 8));
  };
  return expectedEventsScore(76, '19-edo', [
    { name: 'lead', instrument: 'sine', events: lead },
    { name: 'bass', instrument: 'triangle', events: voiceEvents(voiceSteps[0], 0.1) },
    { name: 'alto', instrument: 'square', events: voiceEvents(voiceSteps[1], 0.08) },
    { name: 'soprano', instrument: 'sawtooth', events: voiceEvents(voiceSteps[2], 0.06) },
  ]);
}

const EPS = 1e-12;
function approx(a, b) { return Math.abs(a - b) <= EPS; }
function ratApprox(a, b) { return a && b && approx(a.n, b.n) && approx(a.d, b.d); }
export function compareScores(actual, expected) {
  const diffs = [];
  const fail = (msg) => diffs.push(msg);
  if (actual.kind !== expected.kind) fail(`kind ${actual.kind} != ${expected.kind}`);
  if (!approx(actual.tempo, expected.tempo)) fail(`tempo ${actual.tempo} != ${expected.tempo}`);
  if (actual.tuning !== expected.tuning) fail(`tuning ${actual.tuning} != ${expected.tuning}`);
  if (!Array.isArray(actual.tracks) || actual.tracks.length !== expected.tracks.length) {
    fail(`track count ${actual.tracks?.length} != ${expected.tracks.length}`);
    return diffs;
  }
  for (let t = 0; t < expected.tracks.length; t++) {
    const at = actual.tracks[t], et = expected.tracks[t];
    if (at.name !== et.name) fail(`track[${t}] name ${at.name} != ${et.name}`);
    if (at.instrument !== et.instrument) fail(`track[${t}] instrument ${at.instrument} != ${et.instrument}`);
    if (at.tuning !== et.tuning) fail(`track[${t}] tuning ${at.tuning} != ${et.tuning}`);
    if (at.events.length !== et.events.length) { fail(`track[${t}] event count ${at.events.length} != ${et.events.length}`); continue; }
    for (let i = 0; i < et.events.length; i++) {
      const ae = at.events[i], ee = et.events[i];
      if (!ratApprox(ae.onset, ee.onset)) fail(`track[${t}] ev[${i}] onset ${rstr(ae.onset)} != ${rstr(ee.onset)}`);
      if (!ratApprox(ae.duration, ee.duration)) fail(`track[${t}] ev[${i}] duration ${rstr(ae.duration)} != ${rstr(ee.duration)}`);
      if (ae.value.kind !== ee.value.kind) fail(`track[${t}] ev[${i}] kind ${ae.value.kind} != ${ee.value.kind}`);
      if (ae.value.step !== ee.value.step) fail(`track[${t}] ev[${i}] step ${ae.value.step} != ${ee.value.step}`);
      if (!approx(ae.value.value, ee.value.value)) fail(`track[${t}] ev[${i}] velocity ${ae.value.value} != ${ee.value.value}`);
    }
  }
  return diffs;
}
export function compareSelftest(actual, expected) {
  const diffs = [];
  const fail = (m) => diffs.push(m);
  const cmpArr = (path, a, b) => {
    if (!Array.isArray(a) || a.length !== b.length) { fail(`${path} length`); return; }
    for (let i = 0; i < b.length; i++) {
      if (typeof b[i] === 'number') { if (!approx(a[i], b[i])) fail(`${path}[${i}] ${a[i]} != ${b[i]}`); }
      else if (b[i] && typeof b[i] === 'object' && 'n' in b[i]) { if (!ratApprox(a[i], b[i])) fail(`${path}[${i}] rat`); }
      else if (a[i] !== b[i]) fail(`${path}[${i}] ${a[i]} != ${b[i]}`);
    }
  };
  cmpArr('chord4', actual.chord4, expected.chord4);
  cmpArr('nearest', actual.nearest, expected.nearest);
  for (const key of ['vl_oct', 'vl_bound', 'vl_19', 'vl_plain']) {
    if (actual[key].cost !== expected[key].cost) fail(`${key}.cost ${actual[key].cost} != ${expected[key].cost}`);
    cmpArr(`${key}.steps`, actual[key].steps, expected[key].steps);
  }
  cmpArr('accent', actual.accent, expected.accent);
  cmpArr('arch', actual.arch, expected.arch);
  cmpArr('artic', actual.artic, expected.artic);
  cmpArr('diatonic', actual.diatonic, expected.diatonic);
  cmpArr('grid_steps', actual.grid_steps, expected.grid_steps);
  cmpArr('grid_onsets', actual.grid_onsets, expected.grid_onsets);
  return diffs;
}
