// Independent brute-force oracle for Round 6 voice-leading prototype.
// Deliberately imports nothing from voicing.mjs; re-derives candidates,
// constraints, and cost from the raw scenario contract.

function fail(msg) { throw new Error(`oracle: ${msg}`); }
const isInt = (x) => Number.isSafeInteger(x);
const mod = (a, n) => ((a % n) + n) % n;

function tuningOf(config) {
  if (typeof config.tuning === "string") {
    const map = { "12-edo": 12, "19-edo": 19, "31-edo": 31 };
    if (!(config.tuning in map)) fail(`unknown tuning ${config.tuning}`);
    return { name: config.tuning, octaveSteps: map[config.tuning] };
  }
  if (config.tuning && typeof config.tuning === "object" && isInt(config.tuning.octaveSteps) && config.tuning.octaveSteps > 0) {
    return { name: String(config.tuning.name ?? "explicit"), octaveSteps: config.tuning.octaveSteps };
  }
  fail("explicit tuning required");
}

function chordPcs(chord, S) {
  if (!Array.isArray(chord.pcs) || chord.pcs.length === 0) fail("chord requires pcs");
  return [...new Set(chord.pcs.map((pc) => mod(pc, S)))].sort((a, b) => a - b);
}

function candidateSet(config, chord) {
  const tuning = tuningOf(config);
  const S = tuning.octaveSteps;
  const voices = config.voices;
  const pcs = chordPcs(chord, S);
  const guitar = config.guitar;
  const allowUnison = config.allowUnison === true;
  const maxSpacing = config.maxSpacing;
  const perVoice = [];
  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const list = [];
    if (guitar) {
      const open = guitar.openSteps[i];
      for (let fret = 0; fret <= guitar.maxFret; fret++) {
        const step = open + fret;
        if (step < v.min || step > v.max) continue;
        if (pcs.includes(mod(step, S))) list.push({ step, fret });
      }
    } else {
      for (let s = v.min; s <= v.max; s++) {
        if (pcs.includes(mod(s, S))) list.push({ step: s, fret: null });
      }
    }
    list.sort((a, b) => a.step - b.step || (a.fret ?? 0) - (b.fret ?? 0));
    if (list.length === 0) fail("empty per-voice options");
    perVoice.push(list);
  }
  const out = [];
  const chosen = new Array(voices.length);
  const walk = (idx, prev) => {
    if (idx === voices.length) {
      const steps = chosen.map((c) => c.step);
      const frets = guitar ? chosen.map((c) => c.fret) : undefined;
      let span = 0;
      let position = 0;
      let sumFrets = 0;
      if (guitar) {
        const fretted = frets.filter((f) => f > 0);
        if (fretted.length) {
          span = Math.max(...fretted) - Math.min(...fretted);
          if (span > guitar.maxSpan) return;
          position = Math.min(...fretted);
        }
        sumFrets = frets.reduce((a, b) => a + b, 0);
      }
      const staticCost = guitar ? span + sumFrets : 0;
      out.push({ steps, frets, span, position, sumFrets, staticCost });
      return;
    }
    for (const opt of perVoice[idx]) {
      if (idx > 0) {
        if (allowUnison ? opt.step < prev : opt.step <= prev) continue;
        if (maxSpacing !== undefined && opt.step - prev > maxSpacing) continue;
      }
      chosen[idx] = opt;
      walk(idx + 1, opt.step);
    }
  };
  walk(0, 0);
  if (out.length === 0) fail("empty candidates");
  return out;
}

function violationsBetween(a, b, config, tuning) {
  const out = [];
  for (let i = 0; i < config.voices.length; i++) {
    const maxLeap = config.voices[i].maxLeap;
    if (maxLeap !== undefined && Math.abs(b.steps[i] - a.steps[i]) > maxLeap) {
      out.push({ type: "leap", voice: i });
    }
  }
  const forb = config.style?.forbidParallelIntervals ?? [];
  if (forb.length > 0) {
    for (let i = 0; i < config.voices.length; i++) {
      for (let j = i + 1; j < config.voices.length; j++) {
        const da = b.steps[i] - a.steps[i];
        const db = b.steps[j] - a.steps[j];
        if (da * db <= 0) continue;
        const ia = mod(a.steps[j] - a.steps[i], tuning.octaveSteps);
        const ib = mod(b.steps[j] - b.steps[i], tuning.octaveSteps);
        if (ia === ib && forb.includes(ia)) out.push({ type: "parallel", pair: [i, j], interval: ia });
      }
    }
  }
  return out;
}

function edgeCost(a, b, config, tuning) {
  const mw = config.costModel?.motionWeight ?? 10;
  const hw = config.costModel?.handWeight ?? 2;
  const sw = config.costModel?.staticWeight ?? 1;
  let motion = 0;
  for (let i = 0; i < a.steps.length; i++) motion += Math.abs(b.steps[i] - a.steps[i]);
  const hand = config.guitar ? Math.abs((b.position ?? 0) - (a.position ?? 0)) : 0;
  return mw * motion + hw * hand + sw * (b.staticCost ?? 0);
}

export function oracleBrute(config, chords, { enforceConstraints = true, maxSequences = 500000 } = {}) {
  const tuning = tuningOf(config);
  const lists = chords.map((ch) => candidateSet(config, ch));
  let examined = 0;
  let best = null;
  const seq = [];
  const walk = (t, cost) => {
    if (t === chords.length) {
      examined++;
      if (examined > maxSequences) fail(`sequence cap ${maxSequences} exceeded`);
      if (!best || cost < best.cost) best = { cost, voicings: seq.map((c) => ({ steps: c.steps.slice(), ...(c.frets ? { frets: c.frets.slice(), span: c.span, position: c.position, sumFrets: c.sumFrets, staticCost: c.staticCost } : { staticCost: c.staticCost }) })) };
      return;
    }
    for (const cand of lists[t]) {
      if (t === 0) {
        seq.push(cand);
        walk(1, (config.costModel?.staticWeight ?? 1) * cand.staticCost);
        seq.pop();
      } else {
        const prev = seq[t - 1];
        if (enforceConstraints && violationsBetween(prev, cand, config, tuning).length > 0) continue;
        seq.push(cand);
        walk(t + 1, cost + edgeCost(prev, cand, config, tuning));
        seq.pop();
      }
    }
  };
  walk(0, 0);
  if (!best) return { cost: null, voicings: [], examined, feasible: false };
  return { cost: best.cost, voicings: best.voicings, examined, feasible: true };
}

export function oracleValidate(config, chords, voicings) {
  const tuning = tuningOf(config);
  const violations = [];
  const lists = chords.map((ch) => candidateSet(config, ch));
  if (!Array.isArray(voicings) || voicings.length !== chords.length) {
    return { ok: false, cost: null, violations: [{ type: "length" }] };
  }
  let cost = 0;
  for (let t = 0; t < chords.length; t++) {
    const steps = voicings[t].steps;
    const cand = lists[t].find((c) => c.steps.every((s, i) => s === steps[i]));
    if (!cand) {
      violations.push({ type: "not_candidate", chord: chords[t].name ?? t });
      continue;
    }
    if (t === 0) {
      cost += (config.costModel?.staticWeight ?? 1) * cand.staticCost;
    } else {
      const prev = lists[t - 1].find((c) => c.steps.every((s, i) => s === voicings[t - 1].steps[i]));
      if (!prev) continue;
      violations.push(...violationsBetween(prev, cand, config, tuning).map((v) => ({ ...v, chord: chords[t].name ?? t })));
      cost += edgeCost(prev, cand, config, tuning);
    }
  }
  return { ok: violations.length === 0, cost, violations };
}

export function oracleDP(config, chords, { enforceConstraints = true } = {}) {
  const tuning = tuningOf(config);
  const lists = chords.map((ch) => candidateSet(config, ch));
  const memo = new Map();
  const costFrom = (t, idx) => {
    if (t === chords.length - 1) return 0;
    const key = `${t}:${idx}`;
    if (memo.has(key)) return memo.get(key);
    let best = Infinity;
    const prevOrCur = lists[t][idx];
    for (let j = 0; j < lists[t + 1].length; j++) {
      if (enforceConstraints && violationsBetween(prevOrCur, lists[t + 1][j], config, tuning).length > 0) continue;
      const rest = costFrom(t + 1, j);
      if (!Number.isFinite(rest)) continue;
      const edge = edgeCost(prevOrCur, lists[t + 1][j], config, tuning);
      if (edge + rest < best) best = edge + rest;
    }
    memo.set(key, best);
    return best;
  };
  let bestTotal = Infinity;
  let bestFirst = -1;
  for (let i = 0; i < lists[0].length; i++) {
    const rest = costFrom(0, i);
    if (!Number.isFinite(rest)) continue;
    const total = (config.costModel?.staticWeight ?? 1) * lists[0][i].staticCost + (chords.length === 1 ? 0 : rest);
    if (total < bestTotal) {
      bestTotal = total;
      bestFirst = i;
    }
  }
  if (bestFirst < 0) return { cost: null, voicings: [], feasible: false };
  const voicings = [lists[0][bestFirst]];
  let idx = bestFirst;
  for (let t = 0; t < chords.length - 1; t++) {
    let nextIdx = -1;
    let best = Infinity;
    for (let j = 0; j < lists[t + 1].length; j++) {
      const cand = lists[t + 1][j];
      if (enforceConstraints && violationsBetween(lists[t][idx], cand, config, tuning).length > 0) continue;
      const rest = costFrom(t + 1, j);
      if (!Number.isFinite(rest)) continue;
      const edge = edgeCost(lists[t][idx], cand, config, tuning);
      if (edge + rest < best) {
        best = edge + rest;
        nextIdx = j;
      }
    }
    idx = nextIdx;
    voicings.push(lists[t + 1][idx]);
  }
  return { cost: bestTotal, voicings, feasible: true };
}

export function oracleCostModelMatches(config) {
  return {
    motionWeight: config.costModel?.motionWeight ?? 10,
    handWeight: config.costModel?.handWeight ?? 2,
    staticWeight: config.costModel?.staticWeight ?? 1,
  };
}
