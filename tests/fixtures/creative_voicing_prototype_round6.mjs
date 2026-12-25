// SIMON-MUSIC-006 research prototype: global bounded voice leading with
// register, leap, style (parallel perfect) and guitar-fretboard constraints.
// Original MIT-compatible research code; no production imports.

export class VoicingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "VoicingError";
    this.code = code;
  }
}

export const LIMITS = Object.freeze({
  maxVoices: 6,
  maxChords: 32,
  maxCandidatesPerChord: 2048,
  maxTransitions: 4_000_000,
});

export const DEFAULT_COST_MODEL = Object.freeze({
  motionWeight: 10,
  handWeight: 2,
  staticWeight: 1,
});

const TUNING_NAMES = new Map([
  ["12-edo", 12],
  ["19-edo", 19],
  ["31-edo", 31],
]);

const isInt = (x) => Number.isSafeInteger(x);
const mod = (a, n) => ((a % n) + n) % n;

export function normalizeTuning(tuning) {
  if (typeof tuning === "string") {
    const steps = TUNING_NAMES.get(tuning);
    if (steps === undefined) {
      throw new VoicingError("INVALID_TUNING", `Unknown explicit tuning '${tuning}'`);
    }
    return Object.freeze({ name: tuning, octaveSteps: steps });
  }
  if (
    tuning &&
    typeof tuning === "object" &&
    typeof tuning.name === "string" &&
    isInt(tuning.octaveSteps) &&
    tuning.octaveSteps > 0
  ) {
    return Object.freeze({ name: tuning.name, octaveSteps: tuning.octaveSteps });
  }
  throw new VoicingError(
    "INVALID_TUNING",
    "Explicit tuning is required: '12-edo'|'19-edo'|'31-edo' or {name, octaveSteps}",
  );
}

export function stepToHz(step, tuning, refHz = 261.6255653005986) {
  const t = normalizeTuning(tuning);
  if (!isInt(step)) throw new VoicingError("INVALID_INTEGER", `step must be a safe integer, got ${step}`);
  if (!Number.isFinite(refHz) || refHz <= 0) {
    throw new VoicingError("INVALID_ARGUMENT", `refHz must be finite and positive, got ${refHz}`);
  }
  return refHz * Math.pow(2, step / t.octaveSteps);
}

export function normalizeVoices(voices, config = {}) {
  if (!Array.isArray(voices) || voices.length < 1 || voices.length > LIMITS.maxVoices) {
    throw new VoicingError("INVALID_VOICES", `voices must be an array of 1..${LIMITS.maxVoices}`);
  }
  const seen = new Set();
  const out = voices.map((v, i) => {
    if (!v || typeof v !== "object") throw new VoicingError("INVALID_VOICES", `voice ${i} must be an object`);
    if (typeof v.id !== "string" || v.id.length === 0) {
      throw new VoicingError("INVALID_VOICES", `voice ${i} requires non-empty string id`);
    }
    if (seen.has(v.id)) throw new VoicingError("INVALID_VOICES", `duplicate voice id '${v.id}'`);
    seen.add(v.id);
    if (!isInt(v.min) || !isInt(v.max) || v.min > v.max) {
      throw new VoicingError("INVALID_VOICES", `voice ${v.id} requires integer min <= max`);
    }
    if (v.maxLeap !== undefined && (!isInt(v.maxLeap) || v.maxLeap < 0)) {
      throw new VoicingError("INVALID_VOICES", `voice ${v.id} maxLeap must be a non-negative integer`);
    }
    return Object.freeze({
      id: v.id,
      min: v.min,
      max: v.max,
      maxLeap: v.maxLeap,
    });
  });
  for (let i = 1; i < out.length; i++) {
    if (out[i].min < out[i - 1].min) {
      throw new VoicingError(
        "INVALID_VOICES",
        "voices must be ordered low-to-high (min registers non-decreasing)",
      );
    }
  }
  if (config.maxSpacing !== undefined && (!isInt(config.maxSpacing) || config.maxSpacing < 0)) {
    throw new VoicingError("INVALID_STYLE", "maxSpacing must be a non-negative integer");
  }
  return Object.freeze(out);
}

export function normalizeChords(chords, tuning) {
  const t = normalizeTuning(tuning);
  if (!Array.isArray(chords) || chords.length < 1 || chords.length > LIMITS.maxChords) {
    throw new VoicingError("INVALID_CHORDS", `chords must be an array of 1..${LIMITS.maxChords}`);
  }
  return chords.map((ch, ci) => {
    if (!ch || typeof ch !== "object") throw new VoicingError("INVALID_CHORDS", `chord ${ci} must be an object`);
    const pcsRaw = ch.pcs;
    if (!Array.isArray(pcsRaw) || pcsRaw.length === 0) {
      throw new VoicingError("INVALID_CHORDS", `chord ${ci} requires non-empty pcs`);
    }
    const set = new Set();
    for (const pcRaw of pcsRaw) {
      if (!isInt(pcRaw)) throw new VoicingError("INVALID_CHORDS", `chord ${ci} pc must be integer steps`);
      set.add(mod(pcRaw, t.octaveSteps));
    }
    const pcs = Object.freeze([...set].sort((a, b) => a - b));
    return Object.freeze({
      name: typeof ch.name === "string" && ch.name.length > 0 ? ch.name : `chord_${ci}`,
      pcs,
    });
  });
}

function normalizeGuitar(guitar, voices, tuning, config) {
  if (guitar === undefined) return undefined;
  if (!guitar || typeof guitar !== "object") {
    throw new VoicingError("INVALID_GUITAR", "guitar must be an object with explicit openSteps/maxFret/maxSpan");
  }
  const openSteps = guitar.openSteps;
  if (!Array.isArray(openSteps) || openSteps.length !== voices.length || !openSteps.every(isInt)) {
    throw new VoicingError("INVALID_GUITAR", "guitar.openSteps must be an integer array matching voice count");
  }
  if (!isInt(guitar.maxFret) || guitar.maxFret < 0) {
    throw new VoicingError("INVALID_GUITAR", "guitar.maxFret must be a non-negative integer");
  }
  if (!isInt(guitar.maxSpan) || guitar.maxSpan < 0) {
    throw new VoicingError("INVALID_GUITAR", "guitar.maxSpan must be a non-negative integer");
  }
  if (config.maxSpacing !== undefined && !isInt(config.maxSpacing)) {
    throw new VoicingError("INVALID_STYLE", "maxSpacing must be an integer");
  }
  // Validate explicit open steps are within a compatible order; fretboard order
  // low-to-high strings is required to match low-to-high voices.
  for (let i = 1; i < openSteps.length; i++) {
    if (openSteps[i] < openSteps[i - 1]) {
      throw new VoicingError("INVALID_GUITAR", "guitar.openSteps must be ordered low-to-high");
    }
  }
  return Object.freeze({
    openSteps: Object.freeze(openSteps.slice()),
    maxFret: guitar.maxFret,
    maxSpan: guitar.maxSpan,
  });
}

function normalizeStyle(style, tuning) {
  if (style === undefined) return Object.freeze({ forbidParallelIntervals: Object.freeze([]) });
  if (!style || typeof style !== "object") {
    throw new VoicingError("INVALID_STYLE", "style must be an object when supplied");
  }
  const intervals = style.forbidParallelIntervals ?? [];
  if (!Array.isArray(intervals) || !intervals.every(isInt)) {
    throw new VoicingError("INVALID_STYLE", "forbidParallelIntervals must be an integer array");
  }
  for (const iv of intervals) {
    if (!isInt(iv) || iv < 0 || iv >= tuning.octaveSteps) {
      throw new VoicingError("INVALID_STYLE", `forbidParallelIntervals entry ${iv} outside [0,${tuning.octaveSteps})`);
    }
  }
  return Object.freeze({
    forbidParallelIntervals: Object.freeze([...new Set(intervals.map((x) => mod(x, tuning.octaveSteps)))].sort((a, b) => a - b)),
  });
}

function normalizeConfig(config, tuning) {
  if (!config || typeof config !== "object") {
    throw new VoicingError("INVALID_CONFIG", "config object with explicit tuning/voices is required");
  }
  const tuningNorm = normalizeTuning(config.tuning ?? tuning);
  const voices = normalizeVoices(config.voices, config);
  const guitar = normalizeGuitar(config.guitar, voices, tuningNorm, config);
  const style = normalizeStyle(config.style, tuningNorm);
  const allowUnison = config.allowUnison === true;
  if (config.allowUnison !== undefined && typeof config.allowUnison !== "boolean") {
    throw new VoicingError("INVALID_CONFIG", "allowUnison must be boolean when supplied");
  }
  const maxSpacing = config.maxSpacing;
  if (maxSpacing !== undefined && (!isInt(maxSpacing) || maxSpacing < 0)) {
    throw new VoicingError("INVALID_STYLE", "maxSpacing must be a non-negative integer");
  }
  const costSource = config.costModel ?? {};
  const costModel = {
    motionWeight: costSource.motionWeight ?? DEFAULT_COST_MODEL.motionWeight,
    handWeight: costSource.handWeight ?? DEFAULT_COST_MODEL.handWeight,
    staticWeight: costSource.staticWeight ?? DEFAULT_COST_MODEL.staticWeight,
  };
  for (const [key, val] of Object.entries(costModel)) {
    if (!Number.isFinite(val) || val < 0) {
      throw new VoicingError("INVALID_CONFIG", `costModel.${key} must be finite and non-negative`);
    }
  }
  return Object.freeze({
    tuning: tuningNorm,
    voices,
    guitar,
    style,
    allowUnison,
    maxSpacing,
    costModel: Object.freeze(costModel),
  });
}

function pitchOptionsForVoice(voice, pcs, tuning) {
  const out = [];
  const first = Math.ceil(voice.min / tuning.octaveSteps);
  const last = Math.floor(voice.max / tuning.octaveSteps);
  for (let oct = first; oct <= last; oct++) {
    for (const pc of pcs) {
      const s = oct * tuning.octaveSteps + pc;
      if (s >= voice.min && s <= voice.max) out.push(s);
    }
  }
  out.sort((a, b) => a - b);
  return out;
}

function guitarOptionsForVoice(i, voice, pcs, tuning, guitar) {
  const out = [];
  const open = guitar.openSteps[i];
  for (let fret = 0; fret <= guitar.maxFret; fret++) {
    const step = open + fret;
    if (step < voice.min || step > voice.max) continue;
    if (pcs.includes(mod(step, tuning.octaveSteps))) out.push({ step, fret });
  }
  return out;
}

function candidateStaticCost(guitar, span, sumFrets, costModel) {
  return guitar ? costModel.staticWeight * (span + sumFrets) : 0;
}

export function enumerateCandidates(norm, chord) {
  const { tuning, voices, guitar, allowUnison, costModel } = norm;
  const options = [];
  for (let i = 0; i < voices.length; i++) {
    const voice = voices[i];
    const opts = guitar
      ? guitarOptionsForVoice(i, voice, chord.pcs, tuning, guitar)
      : pitchOptionsForVoice(voice, chord.pcs, tuning).map((step) => ({ step, fret: undefined }));
    if (opts.length === 0) {
      throw new VoicingError(
        "EMPTY_CANDIDATE_SET",
        `No pitch options for voice '${voice.id}' in chord '${chord.name}' under explicit tuning ${tuning.name}`,
      );
    }
    options.push(opts);
  }
  const candidates = [];
  const steps = new Array(voices.length);
  const frets = new Array(voices.length);
  let examined = 0;

  const visit = (idx, prevStep) => {
    if (idx === voices.length) {
      examined++;
      if (examined > LIMITS.maxCandidatesPerChord) {
        throw new VoicingError(
          "CANDIDATE_LIMIT",
          `Candidate set exceeded ${LIMITS.maxCandidatesPerChord} for chord '${chord.name}'; narrow registers/guitar range`,
        );
      }
      let span = 0;
      let position = 0;
      let sumFrets = 0;
      let fretsOut;
      if (guitar) {
        fretsOut = Object.freeze(frets.slice());
        const fretted = frets.filter((f) => f > 0);
        if (fretted.length > 0) {
          const minF = Math.min(...fretted);
          const maxF = Math.max(...fretted);
          span = maxF - minF;
          position = minF;
          if (span > guitar.maxSpan) return;
        }
        sumFrets = frets.reduce((a, b) => a + b, 0);
      }
      candidates.push(
        Object.freeze({
          steps: Object.freeze(steps.slice()),
          ...(guitar ? { frets: fretsOut, span, position, sumFrets } : {}),
          staticCost: candidateStaticCost(guitar, span, sumFrets, costModel),
        }),
      );
      return;
    }
    for (const opt of options[idx]) {
      if (idx > 0) {
        if (allowUnison ? opt.step < prevStep : opt.step <= prevStep) continue;
        if (norm.maxSpacing !== undefined && opt.step - prevStep > norm.maxSpacing) continue;
      }
      steps[idx] = opt.step;
      frets[idx] = opt.fret;
      visit(idx + 1, opt.step);
    }
  };
  if (norm.maxSpacing !== undefined && !isInt(norm.maxSpacing)) {
    throw new VoicingError("INVALID_STYLE", "maxSpacing must be an integer");
  }
  visit(0, 0);
  if (candidates.length === 0) {
    throw new VoicingError("EMPTY_CANDIDATE_SET", `No ordered candidates for chord '${chord.name}'`);
  }
  return Object.freeze(candidates);
}

function checkTransitionViolations(a, b, norm) {
  const violations = [];
  const { voices, style, tuning } = norm;
  for (let i = 0; i < voices.length; i++) {
    const maxLeap = voices[i].maxLeap;
    if (maxLeap !== undefined) {
      const delta = Math.abs(b.steps[i] - a.steps[i]);
      if (delta > maxLeap) violations.push({ type: "leap", voice: i, delta, maxLeap });
    }
  }
  const forbidden = style.forbidParallelIntervals;
  if (forbidden.length > 0) {
    for (let i = 0; i < voices.length; i++) {
      for (let j = i + 1; j < voices.length; j++) {
        const da = b.steps[i] - a.steps[i];
        const db = b.steps[j] - a.steps[j];
        if (da === 0 || db === 0 || Math.sign(da) !== Math.sign(db)) continue;
        const intervalA = mod(a.steps[j] - a.steps[i], tuning.octaveSteps);
        const intervalB = mod(b.steps[j] - b.steps[i], tuning.octaveSteps);
        if (intervalA === intervalB && forbidden.includes(intervalA)) {
          violations.push({ type: "parallel", pair: [i, j], interval: intervalA });
        }
      }
    }
  }
  return violations;
}

export function transitionInfo(a, b, norm) {
  const motion = a.steps.reduce((sum, s, i) => sum + Math.abs(b.steps[i] - s), 0);
  const hand = norm.guitar ? Math.abs((b.position ?? 0) - (a.position ?? 0)) : 0;
  const cost =
    norm.costModel.motionWeight * motion +
    norm.costModel.handWeight * hand +
    norm.costModel.staticWeight * (b.staticCost ?? 0);
  const violations = checkTransitionViolations(a, b, norm);
  return { cost, motion, hand, staticCost: b.staticCost ?? 0, violations };
}

function prepare(config, chords) {
  const norm = normalizeConfig(config);
  const normChords = normalizeChords(chords, norm.tuning);
  const candidateLists = normChords.map((ch) => enumerateCandidates(norm, ch));
  return { norm, normChords, candidateLists };
}

function summarizeResult(prefix, prepared, chosen, totalCost, stats, violations) {
  const { norm, normChords } = prepared;
  let motionCost = 0;
  let handCost = 0;
  let staticCost = 0;
  const voicings = chosen.map((c, idx) => {
    if (idx > 0) {
      const info = transitionInfo(chosen[idx - 1], c, norm);
      motionCost += info.motion;
      handCost += info.hand;
      staticCost += info.staticCost;
    } else {
      staticCost += c.staticCost ?? 0;
    }
    return Object.freeze({
      chord: normChords[idx].name,
      steps: c.steps,
      ...(norm.guitar ? { frets: c.frets, span: c.span, position: c.position, sumFrets: c.sumFrets } : {}),
    });
  });
  return Object.freeze({
    algorithm: prefix,
    tuning: norm.tuning,
    voices: norm.voices,
    chords: normChords,
    voicings: Object.freeze(voicings),
    cost: totalCost,
    motionCost,
    handCost,
    staticCost,
    violations: Object.freeze(violations),
    costModel: norm.costModel,
    stats: Object.freeze(stats),
    bounds: Object.freeze({
      maxVoices: LIMITS.maxVoices,
      maxChords: LIMITS.maxChords,
      maxCandidatesPerChord: LIMITS.maxCandidatesPerChord,
      maxTransitions: LIMITS.maxTransitions,
    }),
  });
}

function validateResult(prepared, result, { requireNoViolations = true } = {}) {
  const { norm, normChords, candidateLists } = prepared;
  const violations = [];
  if (result.voicings.length !== normChords.length) {
    violations.push({ type: "length" });
    return violations;
  }
  for (let t = 0; t < result.voicings.length; t++) {
    const v = result.voicings[t];
    const steps = v.steps;
    const match = candidateLists[t].some((c) => c.steps.every((s, i) => s === steps[i]));
    if (!match) violations.push({ type: "not_candidate", chord: normChords[t].name });
    for (let i = 1; i < steps.length; i++) {
      if (norm.allowUnison ? steps[i] < steps[i - 1] : steps[i] <= steps[i - 1]) {
        violations.push({ type: "order", chord: normChords[t].name, index: i });
      }
      if (norm.maxSpacing !== undefined && steps[i] - steps[i - 1] > norm.maxSpacing) {
        violations.push({ type: "spacing", chord: normChords[t].name, index: i });
      }
    }
    for (let i = 0; i < steps.length; i++) {
      const voice = norm.voices[i];
      if (steps[i] < voice.min || steps[i] > voice.max) {
        violations.push({ type: "range", chord: normChords[t].name, voice: i });
      }
      if (!normChords[t].pcs.includes(mod(steps[i], norm.tuning.octaveSteps))) {
        violations.push({ type: "pitch_class", chord: normChords[t].name, voice: i });
      }
    }
    if (norm.guitar) {
      const frets = norm.guitar.openSteps.map((open, i) => steps[i] - open);
      for (let i = 0; i < frets.length; i++) {
        if (!isInt(frets[i]) || frets[i] < 0 || frets[i] > norm.guitar.maxFret) {
          violations.push({ type: "fret_range", chord: normChords[t].name, voice: i });
        }
      }
      const fretted = frets.filter((f) => f > 0);
      if (fretted.length > 0 && Math.max(...fretted) - Math.min(...fretted) > norm.guitar.maxSpan) {
        violations.push({ type: "fret_span", chord: normChords[t].name });
      }
    }
    if (t > 0) {
      const a = candidateLists[t - 1].find((c) => c.steps.every((s, i) => s === result.voicings[t - 1].steps[i])) ?? { steps: result.voicings[t - 1].steps, position: result.voicings[t - 1].position ?? 0, staticCost: 0 };
      const b = candidateLists[t].find((c) => c.steps.every((s, i) => s === steps[i])) ?? { steps, position: v.position ?? 0, staticCost: 0 };
      violations.push(...checkTransitionViolations(a, b, norm));
    }
  }
  if (requireNoViolations && violations.length > 0) return violations;
  return violations;
}

function recomputeCost(prepared, voicingSteps) {
  const { norm } = prepared;
  let cost = 0;
  for (let t = 0; t < voicingSteps.length; t++) {
    const steps = voicingSteps[t].steps;
    const cand = (prepared.candidateLists[t] ?? []).find((c) => c.steps.every((s, i) => s === steps[i]));
    if (!cand) throw new VoicingError("INVALID_RESULT", `voicing at ${t} is not in candidate set`);
    if (t === 0) {
      cost += norm.costModel.staticWeight * (cand.staticCost ?? 0);
    } else {
      const prevSteps = voicingSteps[t - 1].steps;
      const prev = prepared.candidateLists[t - 1].find((c) => c.steps.every((s, i) => s === prevSteps[i]));
      cost += transitionInfo(prev, cand, norm).cost;
    }
  }
  return cost;
}

function validVoicings(prepared, result) {
  return result.voicings.map((v, idx) => {
    const match = prepared.candidateLists[idx].find((c) => c.steps.every((s, i) => s === v.steps[i]));
    if (!match) throw new VoicingError("INVALID_RESULT", `missing candidate at ${idx}`);
    return match;
  });
}

export function solveConstrained(config, chords) {
  const prepared = prepare(config, chords);
  const { candidateLists, norm } = prepared;
  const list0 = candidateLists[0];
  let dp = list0.map((c) => norm.costModel.staticWeight * (c.staticCost ?? 0));
  const back = [];
  let transitionsTested = 0;
  let transitionsAccepted = 0;
  let statesEvaluated = 0;
  for (let t = 1; t < candidateLists.length; t++) {
    const prevList = candidateLists[t - 1];
    const curList = candidateLists[t];
    const nextDp = new Array(curList.length).fill(Infinity);
    const parent = new Array(curList.length).fill(-1);
    for (let j = 0; j < curList.length; j++) {
      statesEvaluated++;
      for (let i = 0; i < prevList.length; i++) {
        if (!Number.isFinite(dp[i])) continue;
        transitionsTested++;
        if (transitionsTested > LIMITS.maxTransitions) {
          throw new VoicingError(
            "TRANSITION_LIMIT",
            `Transition budget exceeded ${LIMITS.maxTransitions}; reduce chords/candidates`,
          );
        }
        const info = transitionInfo(prevList[i], curList[j], norm);
        if (info.violations.length > 0) continue;
        transitionsAccepted++;
        const total = dp[i] + info.cost;
        if (total < nextDp[j]) {
          nextDp[j] = total;
          parent[j] = i;
        }
      }
    }
    if (!nextDp.some((x) => Number.isFinite(x))) {
      throw new VoicingError(
        "INFEASIBLE",
        `No feasible constrained transition at chord '${prepared.normChords[t].name}'`,
      );
    }
    dp = nextDp;
    back.push(parent);
  }
  let bestEnd = 0;
  for (let j = 1; j < dp.length; j++) {
    if (dp[j] < dp[bestEnd]) bestEnd = j;
  }
  if (!Number.isFinite(dp[bestEnd])) {
    throw new VoicingError("INFEASIBLE", "No feasible constrained progression");
  }
  const chosenIdx = new Array(candidateLists.length);
  chosenIdx[candidateLists.length - 1] = bestEnd;
  for (let t = candidateLists.length - 1; t > 0; t--) {
    chosenIdx[t - 1] = back[t - 1][chosenIdx[t]];
    if (chosenIdx[t - 1] < 0) throw new VoicingError("INFEASIBLE", "Broken DP backpointer");
  }
  const chosen = chosenIdx.map((ci, t) => candidateLists[t][ci]);
  const stats = {
    candidateCounts: candidateLists.map((l) => l.length),
    statesEvaluated,
    transitionsTested,
    transitionsAccepted,
    enforceConstraints: true,
  };
  const result = summarizeResult("constrained-dp", prepared, chosen, dp[bestEnd], stats, []);
  const violations = validateResult(prepared, result);
  if (violations.length > 0) {
    throw new VoicingError("INTERNAL_CONSTRAINT_FAILURE", `Constrained result has violations: ${JSON.stringify(violations.slice(0, 2))}`);
  }
  return result;
}

export function solveRelaxedDP(config, chords) {
  const prepared = prepare(config, chords);
  const { candidateLists, norm } = prepared;
  let dp = candidateLists[0].map((c) => norm.costModel.staticWeight * (c.staticCost ?? 0));
  const back = [];
  let transitionsTested = 0;
  let statesEvaluated = 0;
  for (let t = 1; t < candidateLists.length; t++) {
    const prevList = candidateLists[t - 1];
    const curList = candidateLists[t];
    const nextDp = new Array(curList.length).fill(Infinity);
    const parent = new Array(curList.length).fill(-1);
    for (let j = 0; j < curList.length; j++) {
      statesEvaluated++;
      for (let i = 0; i < prevList.length; i++) {
        if (!Number.isFinite(dp[i])) continue;
        transitionsTested++;
        if (transitionsTested > LIMITS.maxTransitions) {
          throw new VoicingError("TRANSITION_LIMIT", `Transition budget exceeded ${LIMITS.maxTransitions}`);
        }
        const info = transitionInfo(prevList[i], curList[j], norm);
        const total = dp[i] + info.cost;
        if (total < nextDp[j]) {
          nextDp[j] = total;
          parent[j] = i;
        }
      }
    }
    dp = nextDp;
    back.push(parent);
  }
  let bestEnd = 0;
  for (let j = 1; j < dp.length; j++) if (dp[j] < dp[bestEnd]) bestEnd = j;
  const chosenIdx = new Array(candidateLists.length);
  chosenIdx[candidateLists.length - 1] = bestEnd;
  for (let t = candidateLists.length - 1; t > 0; t--) chosenIdx[t - 1] = back[t - 1][chosenIdx[t]];
  const chosen = chosenIdx.map((ci, t) => candidateLists[t][ci]);
  const violations = [];
  for (let t = 1; t < chosen.length; t++) {
    violations.push(...checkTransitionViolations(chosen[t - 1], chosen[t], norm).map((v) => ({ ...v, chordIndex: t })));
  }
  const stats = {
    candidateCounts: candidateLists.map((l) => l.length),
    statesEvaluated,
    transitionsTested,
    transitionsAccepted: transitionsTested,
    enforceConstraints: false,
  };
  const result = summarizeResult("relaxed-dp", prepared, chosen, dp[bestEnd], stats, violations);
  const fullViolations = validateResult(prepared, result, { requireNoViolations: false });
  return Object.freeze({ ...result, violations: Object.freeze(fullViolations) });
}

export function solveGreedy(config, chords) {
  const prepared = prepare(config, chords);
  const { candidateLists, norm } = prepared;
  let chosen = [candidateLists[0].reduce((best, c) => {
    if (!best) return c;
    if (c.staticCost < best.staticCost) return c;
    if (c.staticCost === best.staticCost && c.steps.join(",") < best.steps.join(",")) return c;
    return best;
  }, null)];
  let cost = norm.costModel.staticWeight * (chosen[0].staticCost ?? 0);
  let transitionsTested = 0;
  for (let t = 1; t < candidateLists.length; t++) {
    let best = null;
    let bestInfo = null;
    for (const c of candidateLists[t]) {
      transitionsTested++;
      if (transitionsTested > LIMITS.maxTransitions) {
        throw new VoicingError("TRANSITION_LIMIT", `Transition budget exceeded ${LIMITS.maxTransitions}`);
      }
      const info = transitionInfo(chosen[t - 1], c, norm);
      if (!best) {
        best = c;
        bestInfo = info;
        continue;
      }
      if (info.motion < bestInfo.motion || (info.motion === bestInfo.motion && c.steps.join(",") < best.steps.join(","))) {
        best = c;
        bestInfo = info;
      }
    }
    chosen.push(best);
    cost += bestInfo.cost;
  }
  const violations = [];
  for (let t = 1; t < chosen.length; t++) {
    violations.push(...checkTransitionViolations(chosen[t - 1], chosen[t], norm).map((v) => ({ ...v, chordIndex: t })));
  }
  const stats = {
    candidateCounts: candidateLists.map((l) => l.length),
    statesEvaluated: 0,
    transitionsTested,
    transitionsAccepted: transitionsTested,
    enforceConstraints: false,
  };
  const result = summarizeResult("greedy-nearest", prepared, chosen, cost, stats, violations);
  const fullViolations = validateResult(prepared, result, { requireNoViolations: false });
  return Object.freeze({ ...result, violations: Object.freeze(fullViolations) });
}

export function validateConfig(config) {
  const norm = normalizeConfig(config);
  return Object.freeze({ tuning: norm.tuning, voices: norm.voices, guitar: norm.guitar, style: norm.style, costModel: norm.costModel, allowUnison: norm.allowUnison });
}

export { mod as positiveMod };
