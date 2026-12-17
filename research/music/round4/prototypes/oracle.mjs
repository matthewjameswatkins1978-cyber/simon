// SIMON-MUSIC-004 — independent reference oracles (slow, deliberately naive).
// These implementations deliberately avoid importing the prototype modules
// they check (only node-independent plain JS), so tests are differential
// rather than correlated copies.

// ---------- own rational helpers (small integers only) ----------
const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a || 1; };
const rnorm = (r) => {
  let n = r.n, d = r.d;
  if (d < 0) { n = -n; d = -d; }
  const g = gcd2(n, d);
  return { n: n / g, d: d / g };
};
const rcmp = (a, b) => a.n * b.d - b.n * a.d;
const radd = (a, b) => rnorm({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const rsub = (a, b) => rnorm({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });
const rmul = (a, b) => rnorm({ n: a.n * b.n, d: a.d * b.d });
const rnum = (r) => r.n / r.d;
const deepClone = (x) => JSON.parse(JSON.stringify(x));

// ---------- 1. voice leading exhaustive DFS oracle ----------
export function oracleVoiceLead(voices, targetSteps, S, options = {}) {
  const n = voices.length;
  if (n === 0) return { ok: true, cost: 0, to: [] };
  const enforceOrder = options.enforceOrder === true;
  const pcs = targetSteps.map((s) => ((s % S) + S) % S);
  const cands = voices.map((v) => pcs.map((pc) => {
    const lo = v.maxLeap === null || v.maxLeap === undefined ? v.min : Math.max(v.min, v.step - v.maxLeap);
    const hi = v.maxLeap === null || v.maxLeap === undefined ? v.max : Math.min(v.max, v.step + v.maxLeap);
    const out = [];
    const kMin = Math.ceil((lo - pc) / S);
    const kMax = Math.floor((hi - pc) / S);
    for (let k = kMin; k <= kMax; k++) {
      const st = pc + k * S;
      if (st >= lo && st <= hi) out.push(st);
    }
    return out;
  }));
  let best = null;
  let statesEvaluated = 0;
  const steps = [];
  const used = new Array(n).fill(false);
  const lexLess = (a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };
  const dfs = (i, cost) => {
    if (i === n) {
      if (!best || cost < best.cost || (cost === best.cost && lexLess(steps, best.to))) {
        best = { ok: true, cost, to: steps.slice() };
      }
      return;
    }
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      used[j] = true;
      for (const st of cands[i][j]) {
        statesEvaluated++;
        if (enforceOrder && i > 0 && st <= steps[i - 1]) continue;
        steps[i] = st;
        dfs(i + 1, cost + Math.abs(st - voices[i].step));
      }
      used[j] = false;
    }
  };
  dfs(0, 0);
  return { ...(best || { ok: false, cost: null, to: null }), statesEvaluated };
}

// ---------- 2. naive full-recompute window replacement oracle ----------
function copyEventPlain(e, over) {
  const base = {
    track: e.track,
    onset: { n: e.onset.n, d: e.onset.d },
    duration: { n: e.duration.n, d: e.duration.d },
    gate: { n: e.gate.n, d: e.gate.d },
    step: e.step,
    velocity: e.velocity,
    instrument: e.instrument === undefined ? null : e.instrument,
    tuning: e.tuning === undefined || e.tuning === null ? null : deepClone(e.tuning),
  };
  if (over) Object.assign(base, over);
  return base;
}
function eventSort(e) {
  return (
    rcmp(e.onset, e.onset) || // placeholder replaced below by comparator closure
    0
  );
}
export function oracleReplaceWindow(events, edit) {
  const { start, end } = edit;
  const tracks = edit.tracks === undefined || edit.tracks === null ? null : new Set(edit.tracks);
  const replacement = edit.replacement;
  const keep = [];
  for (const e of events) {
    const selected = tracks === null || tracks.has(e.track);
    if (!selected) { keep.push(copyEventPlain(e)); continue; }
    const eEnd = radd(e.onset, e.duration);
    if (rcmp(eEnd, start) <= 0 || rcmp(e.onset, end) >= 0) { keep.push(copyEventPlain(e)); continue; }
    if (rcmp(e.onset, start) < 0) {
      const nd = rsub(start, e.onset);
      if (nd.n > 0) {
        const ng = rcmp(e.gate, nd) <= 0 ? e.gate : nd;
        keep.push(copyEventPlain(e, { duration: nd, gate: ng }));
      }
    }
  }
  for (const r of replacement) {
    const on = radd(start, r.onset);
    if (rcmp(on, end) >= 0) continue;
    const rem = rsub(end, on);
    const nd = rcmp(r.duration, rem) <= 0 ? r.duration : rem;
    if (nd.n <= 0) continue;
    const ng = rcmp(r.gate, nd) <= 0 ? r.gate : nd;
    if (ng.n <= 0) continue;
    keep.push(copyEventPlain(r, { onset: on, duration: nd, gate: ng }));
  }
  return keep.sort((a, b) => (
    rcmp(a.onset, b.onset) ||
    (a.track < b.track ? -1 : a.track > b.track ? 1 : 0) ||
    a.step - b.step ||
    rcmp(a.duration, b.duration) ||
    rcmp(a.gate, b.gate) ||
    a.velocity - b.velocity
  ));
}

// ---------- 3. naive motif op oracle ----------
function oracleDegreeOf(step, root, intervals, S) {
  const rel = step - root;
  const oct = Math.floor(rel / S);
  const pc = ((rel % S) + S) % S;
  const idx = intervals.indexOf(pc);
  return idx === -1 ? null : oct * intervals.length + idx;
}
function oracleDegreeStep(deg, root, intervals, S) {
  const len = intervals.length;
  const oct = Math.floor(deg / len);
  const idx = ((deg % len) + len) % len;
  return root + oct * S + intervals[idx];
}
function oracleSegClone(s) {
  return { value: { kind: s.value.kind, step: s.value.step, value: s.value.value }, duration: { n: s.duration.n, d: s.duration.d } };
}
export function oracleMotif(motif, ops = []) {
  let cur = motif.map(oracleSegClone);
  for (const op of ops) {
    let next;
    if (op.kind === 'transpose') {
      next = cur.map((s) => {
        const c = oracleSegClone(s);
        if (c.value.kind === 'note') c.value.step += op.steps;
        return c;
      });
    } else if (op.kind === 'invert') {
      next = cur.map((s) => {
        const c = oracleSegClone(s);
        if (c.value.kind === 'note') c.value.step = 2 * op.axis - c.value.step;
        return c;
      });
    } else if (op.kind === 'retrograde') {
      next = cur.slice().reverse().map(oracleSegClone);
    } else if (op.kind === 'augment') {
      next = cur.map((s) => {
        const c = oracleSegClone(s);
        c.duration = rmul(c.duration, op.factor);
        return c;
      });
    } else if (op.kind === 'rotate') {
      const len = cur.length;
      const k = ((op.by % len) + len) % len;
      next = cur.slice(k).concat(cur.slice(0, k)).map(oracleSegClone);
    } else if (op.kind === 'diatonic') {
      next = cur.map((s) => {
        const c = oracleSegClone(s);
        if (c.value.kind === 'note') {
          const deg = oracleDegreeOf(c.value.step, op.root, op.intervals, op.octaveSteps);
          if (deg === null) throw new Error('NOT_IN_SCALE');
          c.value.step = oracleDegreeStep(deg + op.degreeShift, op.root, op.intervals, op.octaveSteps);
        }
        return c;
      });
    } else {
      throw new Error(`oracle unknown op ${op.kind}`);
    }
    cur = next;
  }
  return cur;
}

// ---------- 4. independent ADSR envelope oracle ----------
function oracleHeld(env, t) {
  const a = env.attack, d = env.decay;
  if (rcmp(t, a) < 0) return rnum(t) / rnum(a);
  if (rcmp(t, radd(a, d)) < 0) {
    const u = rnum(rsub(t, a));
    return 1 - (1 - env.sustain) * (u / rnum(d));
  }
  return env.sustain;
}
export function oracleEnvelope(env, t, gate) {
  if (rcmp(t, gate) < 0) return oracleHeld(env, t);
  const lvl = oracleHeld(env, gate);
  const elapsed = rsub(t, gate);
  if (rcmp(elapsed, env.release) >= 0) return 0;
  if (env.release.n === 0) return 0;
  return lvl * (1 - rnum(elapsed) / rnum(env.release));
}

// ---------- 5. naive tracker row expansion oracle ----------
export function oracleTrackerEvents(pattern) {
  const out = [];
  for (let row = 0; row < pattern.rows; row++) {
    for (const tr of pattern.tracks) {
      const cell = tr.cells[row];
      if (!cell) continue;
      out.push({
        track: tr.id,
        onset: rmul(pattern.rowDuration, { n: row, d: 1 }),
        duration: { n: cell.duration.n, d: cell.duration.d },
        gate: { n: cell.gate.n, d: cell.gate.d },
        step: cell.step,
        velocity: cell.velocity,
        instrument: tr.instrument,
        tuning: deepClone(tr.tuning),
      });
    }
  }
  return out.sort((a, b) => (
    rcmp(a.onset, b.onset) ||
    (a.track < b.track ? -1 : a.track > b.track ? 1 : 0) ||
    a.step - b.step ||
    rcmp(a.duration, b.duration) ||
    rcmp(a.gate, b.gate) ||
    a.velocity - b.velocity
  ));
}
