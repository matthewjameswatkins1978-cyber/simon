// SIMON-MUSIC-004 — register-aware voice leading with explicit identities.
// Voices keep stable ids across chord transitions; constraints are explicit
// integer-step bounds: per-voice register [min,max], optional maxLeap, and
// optional strictly ascending order across voices. All pitch math is in
// integer steps of an explicit S-EDO scale (tuning-independent).
// Exact bounded DP over target-tone assignments; worst-case bound is exposed.
import {
  C, M3, rat, rAdd, rCmp, checkSafeInt, checked, noteSegment,
} from './common.mjs';

export const MAX_VOICES = 6;
export const MAX_CANDIDATES_PER_PAIR = 8;

export function validateVoices(voicesRaw, allowOutside = false) {
  if (!Array.isArray(voicesRaw)) throw new TypeError('voices must be a list');
  if (voicesRaw.length > MAX_VOICES) throw new RangeError(`voice leading bounded to ${MAX_VOICES} voices, got ${voicesRaw.length}`);
  const seen = new Set();
  return voicesRaw.map((v, i) => {
    if (!v || typeof v !== 'object') throw new TypeError(`voices[${i}] must be an object`);
    if (typeof v.id !== 'string' || v.id.trim() === '') throw new TypeError(`voices[${i}].id must be a non-empty string`);
    if (seen.has(v.id)) throw new RangeError(`duplicate voice id '${v.id}'`);
    seen.add(v.id);
    const step = checkSafeInt(v.step, `voices[${i}].step`);
    const min = checkSafeInt(v.min, `voices[${i}].min`);
    const max = checkSafeInt(v.max, `voices[${i}].max`);
    if (min > max) throw new RangeError(`voice '${v.id}' register min ${min} > max ${max}`);
    if (!allowOutside && (step < min || step > max)) throw new RangeError(`voice '${v.id}' initial step ${step} outside register [${min}, ${max}]`);
    let maxLeap = null;
    if (v.maxLeap !== undefined && v.maxLeap !== null) {
      maxLeap = checkSafeInt(v.maxLeap, `voices[${i}].maxLeap`);
      if (maxLeap < 0) throw new RangeError(`voice '${v.id}' maxLeap must be non-negative`);
    }
    return Object.freeze({ id: v.id, step, min, max, maxLeap });
  });
}

export function withSteps(voices, steps) {
  return voices.map((v, i) => Object.freeze({ ...v, step: checkSafeInt(steps[i], `steps[${i}]`) }));
}

function candidateSteps(voice, pc, S) {
  const lo = voice.maxLeap === null ? voice.min : Math.max(voice.min, checked(voice.step - voice.maxLeap, 'leap low'));
  const hi = voice.maxLeap === null ? voice.max : Math.min(voice.max, checked(voice.step + voice.maxLeap, 'leap high'));
  if (lo > hi) return [];
  const kMin = Math.ceil((lo - pc) / S);
  const kMax = Math.floor((hi - pc) / S);
  if (kMax < kMin) return [];
  const out = [];
  for (let k = kMin; k <= kMax; k++) {
    const step = checked(pc + k * S, 'voice candidate step');
    if (step >= lo && step <= hi) out.push(step);
  }
  if (out.length > MAX_CANDIDATES_PER_PAIR) {
    throw new RangeError(`voice '${voice.id}' pc ${pc}: ${out.length} candidates exceeds bound ${MAX_CANDIDATES_PER_PAIR}`);
  }
  return out;
}

function prepare(voicesRaw, targetStepsRaw, Sraw, options) {
  const voices = validateVoices(voicesRaw);
  const S = checkSafeInt(Sraw, 'S');
  if (S <= 0) throw new RangeError('S (octaveSteps) must be positive');
  if (!Array.isArray(targetStepsRaw)) throw new TypeError('targetSteps must be a list of integer steps');
  if (targetStepsRaw.length !== voices.length) throw new RangeError('target chord must have exactly one tone slot per voice');
  const targetSteps = targetStepsRaw.map((x, i) => checkSafeInt(x, `targetSteps[${i}]`));
  const enforceOrder = options.enforceOrder === undefined ? false : options.enforceOrder;
  if (typeof enforceOrder !== 'boolean') throw new TypeError('enforceOrder must be boolean');
  const v = voices.length;
  const pcs = targetSteps.map((s) => ((s % S) + S) % S);
  const cands = voices.map((voice) => pcs.map((pc) => candidateSteps(voice, pc, S)));
  const maxCands = cands.length === 0 ? 0 : Math.max(...cands.flat().map((c) => c.length));
  const candidatePairs = cands.flat().filter((c) => c.length > 0).length;
  const pow2 = 2 ** Math.max(0, v - 1);
  const worstStates = enforceOrder ? (2 ** v) * Math.max(1, v * maxCands) : 2 ** v;
  const worstTransitions = enforceOrder
    ? v * v * maxCands * maxCands * pow2
    : v * maxCands * pow2;
  let worstCostPerTransition = 0;
  for (const voice of voices) {
    const span = Math.max(Math.abs(voice.min - voice.step), Math.abs(voice.max - voice.step));
    const motion = voice.maxLeap === null ? span : Math.min(voice.maxLeap, span);
    worstCostPerTransition = checked(worstCostPerTransition + motion, 'worst cost bound');
  }
  return {
    voices, S, targetSteps, pcs, cands, enforceOrder, v,
    bound: Object.freeze({
      voices: v,
      enforceOrder,
      maxCandidatesPerPair: maxCands,
      candidatePairs,
      worstStates,
      worstTransitions,
      worstCostPerTransition,
    }),
  };
}

export function voiceLeadingBound(voices, targetSteps, S, options = {}) {
  if (!options || typeof options !== 'object') throw new TypeError('options must be an object');
  return prepare(voices, targetSteps, S, options).bound;
}

function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

export function constrainedVoiceLead(voicesRaw, targetStepsRaw, Sraw, options = {}) {
  if (!options || typeof options !== 'object') throw new TypeError('options must be an object');
  const prep = prepare(voicesRaw, targetStepsRaw, Sraw, options);
  const { voices, cands, enforceOrder, v, bound } = prep;
  if (v === 0) {
    return Object.freeze({ ok: true, cost: 0, to: Object.freeze([]), voices: Object.freeze([]), statesEvaluated: 0, bound });
  }
  let made = 0;
  for (let i = 0; i < v; i++) {
    if (cands[i].every((list) => list.length === 0)) made++;
  }
  if (made > 0) {
    return Object.freeze({
      ok: false, reason: 'NO_FEASIBLE_REGISTER_CANDIDATE', cost: null, to: null,
      voices: Object.freeze([]), statesEvaluated: 0, bound,
    });
  }
  let states = new Map();
  states.set(enforceOrder ? '0|start' : '0', { mask: 0, lastStep: null, cost: 0, steps: [] });
  let transitions = 0;
  for (let i = 0; i < v; i++) {
    const next = new Map();
    for (const st of states.values()) {
      for (let j = 0; j < v; j++) {
        if (st.mask & (1 << j)) continue;
        const list = cands[i][j];
        for (const step of list) {
          transitions++;
          if (enforceOrder && st.lastStep !== null && step <= st.lastStep) continue;
          const newMask = st.mask | (1 << j);
          const newCost = checked(st.cost + Math.abs(step - voices[i].step), 'constrained voice-leading cost');
          const newSteps = st.steps.concat(step);
          const key = enforceOrder ? `${newMask}|${step}` : `${newMask}`;
          const prev = next.get(key);
          if (!prev || newCost < prev.cost || (newCost === prev.cost && lexLess(newSteps, prev.steps))) {
            next.set(key, { mask: newMask, lastStep: enforceOrder ? step : null, cost: newCost, steps: newSteps });
          }
        }
      }
    }
    states = next;
    if (states.size === 0) break;
  }
  const fullMask = (1 << v) - 1;
  let best = null;
  for (const st of states.values()) {
    if (st.mask !== fullMask) continue;
    if (!best || st.cost < best.cost || (st.cost === best.cost && lexLess(st.steps, best.steps))) best = st;
  }
  if (!best) {
    return Object.freeze({
      ok: false, reason: 'INFEASIBLE', cost: null, to: null,
      voices: Object.freeze([]), statesEvaluated: transitions, bound,
    });
  }
  const to = Object.freeze(best.steps.slice());
  return Object.freeze({
    ok: true,
    cost: best.cost,
    to,
    voices: Object.freeze(voices.map((voice, i) => Object.freeze({
      id: voice.id, from: voice.step, to: to[i], motion: to[i] - voice.step,
    }))),
    statesEvaluated: transitions,
    bound,
  });
}

export function countViolations(voicesRaw, toRaw, options = {}) {
  const voices = validateVoices(voicesRaw, true);
  if (!Array.isArray(toRaw) || toRaw.length !== voices.length) throw new RangeError('to must align with voices');
  const enforceOrder = options.enforceOrder === true;
  const violations = [];
  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const step = checkSafeInt(toRaw[i], `to[${i}]`);
    if (step < v.min || step > v.max) {
      violations.push({ voice: v.id, kind: 'register', step, min: v.min, max: v.max });
    }
    if (v.maxLeap !== null && Math.abs(step - v.step) > v.maxLeap) {
      violations.push({ voice: v.id, kind: 'maxLeap', step, from: v.step, maxLeap: v.maxLeap });
    }
    if (enforceOrder && i > 0 && step <= toRaw[i - 1]) {
      violations.push({ voice: v.id, kind: 'order', step, previous: toRaw[i - 1] });
    }
  }
  return violations;
}

// Compare the simple unconstrained L1 baseline (Round 3 compactVoiceLead)
// with the register/leap/order constrained solver.
export function compareConstrained(voicesRaw, targetStepsRaw, Sraw, options = {}) {
  const voices = validateVoices(voicesRaw);
  const S = checkSafeInt(Sraw, 'S');
  const base = M3.compactVoiceLead(voices.map((v) => v.step), targetStepsRaw, S);
  const baselineViolations = countViolations(voices, base.to, options);
  const constrained = constrainedVoiceLead(voices, targetStepsRaw, S, options);
  return Object.freeze({
    baseline: Object.freeze({
      cost: base.cost, to: Object.freeze(base.to.slice()), evaluated: base.evaluated,
      violations: Object.freeze(baselineViolations),
      feasibleUnderConstraints: baselineViolations.length === 0,
    }),
    constrained,
    costDelta: constrained.ok ? constrained.cost - base.cost : null,
    baselineWasWorse: constrained.ok ? constrained.cost > base.cost : null,
  });
}

// Progression helper: combinational with Round 3 buildProgression spans.
export function constrainedProgression(entries, options) {
  if (!options || typeof options !== 'object') throw new TypeError('options required');
  const voices = validateVoices(options.voices);
  const S = checkSafeInt(options.octaveSteps, 'octaveSteps');
  const enforceOrder = options.enforceOrder === undefined ? false : options.enforceOrder;
  if (typeof enforceOrder !== 'boolean') throw new TypeError('enforceOrder must be boolean');
  const prog = M3.buildProgression(entries, options);
  const spans = prog.spans;
  if (spans.length === 0) {
    return Object.freeze({
      ok: true, spans, voices: Object.freeze([]), movements: Object.freeze([]),
      totalCost: 0, totalStates: 0,
      bound: Object.freeze({ worstTransitionsTotal: 0, worstCostTotal: 0 }),
      baseline: Object.freeze({ movements: Object.freeze([]), totalCost: 0, violations: Object.freeze([]), feasibleEverywhere: true }),
    });
  }
  for (const sp of spans) {
    if (sp.chord.length !== voices.length) throw new RangeError('every chord must have one tone slot per voice');
  }
  // Baseline chain: unconstrained compactVoiceLead at every chord.
  let baseVoices = voices;
  const baseMovements = [];
  const baseViolations = [];
  let baseTotal = 0;
  for (let j = 0; j < spans.length; j++) {
    const b = M3.compactVoiceLead(baseVoices.map((v) => v.step), spans[j].chord, S);
    const violations = countViolations(baseVoices, b.to, { enforceOrder });
    baseTotal = checked(baseTotal + b.cost, 'baseline total cost');
    baseMovements.push(Object.freeze({
      index: j, cost: b.cost, evaluated: b.evaluated, to: Object.freeze(b.to.slice()),
      violations: Object.freeze(violations),
    }));
    for (const v of violations) baseViolations.push(Object.freeze({ index: j, ...v }));
    baseVoices = baseVoices.map((v, i) => Object.freeze({ ...v, step: b.to[i] }));
  }
  const baseline = Object.freeze({
    movements: Object.freeze(baseMovements),
    totalCost: baseTotal,
    violations: Object.freeze(baseViolations),
    feasibleEverywhere: baseViolations.length === 0,
  });

  let current = voices;
  const movements = [];
  const voiceSteps = voices.map(() => []);
  let totalCost = 0;
  let totalStates = 0;
  let worstTransitionsTotal = 0;
  let worstCostTotal = 0;
  for (let j = 0; j < spans.length; j++) {
    const res = constrainedVoiceLead(current, spans[j].chord, S, { enforceOrder });
    if (!res.ok) {
      return Object.freeze({
        ok: false, failedAt: j, reason: res.reason, spans,
        movements: Object.freeze(movements), baseline,
      });
    }
    totalCost = checked(totalCost + res.cost, 'constrained progression total cost');
    totalStates = checked(totalStates + res.statesEvaluated, 'constrained progression states');
    worstTransitionsTotal = checked(worstTransitionsTotal + res.bound.worstTransitions, 'worst transition bound');
    worstCostTotal = checked(worstCostTotal + res.bound.worstCostPerTransition, 'worst cost bound');
    const byId = Object.freeze(Object.fromEntries(res.voices.map((v) => [v.id, v.to])));
    movements.push(Object.freeze({
      index: j, cost: res.cost, statesEvaluated: res.statesEvaluated,
      to: res.to, byId, bound: res.bound,
    }));
    for (let i = 0; i < voices.length; i++) voiceSteps[i].push(res.to[i]);
    current = withSteps(current, res.to);
  }
  const voicePatterns = voices.map((v, i) => Object.freeze({
    id: v.id,
    steps: Object.freeze(voiceSteps[i].slice()),
    pattern: Object.freeze(voiceSteps[i].map((step, j) => noteSegment(step, 1, spans[j].duration))),
  }));
  return Object.freeze({
    ok: true,
    spans,
    voices: Object.freeze(voicePatterns),
    movements: Object.freeze(movements),
    totalCost,
    totalStates,
    bound: Object.freeze({
      worstTransitionsTotal,
      worstCostTotal,
    }),
    baseline,
  });
}
