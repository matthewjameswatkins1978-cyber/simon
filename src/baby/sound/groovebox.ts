/**
 * Simon Baby Sound — pure groovebox model: patterns, expansion to exact-rational
 * events, structural Artificial Ears, and bounded SMF MIDI export.
 * Browser + Node pure. This module never renders audio and never mutates inputs.
 */
import { makeRat, ratToTicks, subRat, addRat, type RatValue } from "../../core/rational.js";
import type { AnalysisReport } from "../shared/contracts.js";
import { BABY_SOUND_LIMITS, BabySoundError, clamp01, type BabySemanticControls } from "./presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);


export interface BabyStep {
  readonly on?: boolean;
  readonly step?: number; // explicit tuning step (melodic); drums may omit -> 0
  readonly velocity?: number; // [0,1]
  readonly accent?: boolean;
  readonly microtiming?: RatValue; // beats offset, exact rational
  readonly ratchet?: number; // 1..8 repeats within step (reported; renderer may flam)
  readonly probability?: number; // [0,1], evaluated with explicit seed
  readonly gateBeats?: RatValue;
  readonly paramLock?: { readonly brightness?: number; readonly decay?: number };
}

export interface BabyTrack {
  readonly id: string;
  readonly presetId: string;
  readonly kind: "drums" | "synth" | "sampler";
  readonly lengthSteps: number; // independent track length (polyrhythm)
  readonly steps: readonly BabyStep[];
  readonly chokeGroup?: string;
  readonly channel?: number; // MIDI 0..15
  readonly rootStep?: number;
  readonly semantics?: BabySemanticControls;
}

export interface BabyPattern {
  readonly id: string;
  readonly bars: number;
  readonly stepsPerBar: number; // e.g. 16
  readonly subdivisionBeats: RatValue; // beats per step, e.g. 1/4 for 16ths in quarter meter
  readonly swing: number; // [0, 0.75] delays odd steps by swing * stepBeats
  readonly seed: number; // explicit seed for probability steps (safe integer)
  readonly tracks: readonly BabyTrack[];
}

export interface BabyEvent {
  readonly trackId: string;
  readonly presetId: string;
  readonly kind: "drums" | "synth" | "sampler";
  readonly onset: RatValue; // quarter beats
  readonly duration: RatValue;
  readonly step: number;
  readonly velocity: number;
  readonly accent: boolean;
  readonly ratchet: number;
  readonly sem?: BabySemanticControls;
  readonly channel: number;
}

export interface BabyScore {
  readonly id: string;
  readonly tempoBpm: RatValue;
  readonly tuning: string;
  readonly pattern: BabyPattern;
  readonly events: readonly BabyEvent[];
  readonly totalBeats: RatValue;
}

/** Deterministic mulberry32 — explicit seed, no Math.random. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function validatePattern(p: BabyPattern): void {
  if (!p || typeof p !== "object") bad("INVALID_PATTERN", "pattern object required");
  if (typeof p.id !== "string" || !p.id) bad("INVALID_PATTERN", "pattern.id required");
  if (!isInt(p.bars) || p.bars < 1 || p.bars > BABY_SOUND_LIMITS.maxBars) bad("INVALID_PATTERN", `bars must be integer in [1, ${BABY_SOUND_LIMITS.maxBars}]`);
  if (!isInt(p.stepsPerBar) || p.stepsPerBar < 1 || p.stepsPerBar > BABY_SOUND_LIMITS.maxStepsPerPattern) bad("INVALID_PATTERN", `stepsPerBar must be integer in [1, 64]`);
  if (!isInt(p.seed)) bad("INVALID_PATTERN", "seed must be a safe integer (explicit)");
  if (typeof p.swing !== "number" || !Number.isFinite(p.swing) || p.swing < 0 || p.swing > 0.75) bad("INVALID_PATTERN", "swing must be finite in [0, 0.75]");
  if (!p.subdivisionBeats || p.subdivisionBeats.n <= 0) bad("INVALID_PATTERN", "subdivisionBeats must be positive rational");
  if (!Array.isArray(p.tracks) || p.tracks.length === 0 || p.tracks.length > BABY_SOUND_LIMITS.maxTracks) bad("INVALID_PATTERN", `tracks must be 1..${BABY_SOUND_LIMITS.maxTracks}`);
  for (const t of p.tracks) {
    if (!t.id || !t.presetId) bad("INVALID_PATTERN", "track id/presetId required");
    if (!isInt(t.lengthSteps) || t.lengthSteps < 1 || t.lengthSteps > BABY_SOUND_LIMITS.maxStepsPerPattern) bad("INVALID_PATTERN", `track ${t.id}: lengthSteps must be integer in [1, 64]`);
    if (!Array.isArray(t.steps) || t.steps.length !== t.lengthSteps) bad("INVALID_PATTERN", `track ${t.id}: steps.length must equal lengthSteps`);
    if (t.channel !== undefined && (!isInt(t.channel) || t.channel < 0 || t.channel > 15)) bad("INVALID_PATTERN", `track ${t.id}: channel must be integer in [0,15]`);
    for (const s of t.steps) {
      if (s.velocity !== undefined && (typeof s.velocity !== "number" || !Number.isFinite(s.velocity) || s.velocity < 0 || s.velocity > 1)) bad("INVALID_PATTERN", `track ${t.id}: velocity must be finite in [0, 1]`);
      if (s.probability !== undefined && (typeof s.probability !== "number" || !Number.isFinite(s.probability) || s.probability < 0 || s.probability > 1)) bad("INVALID_PATTERN", `track ${t.id}: probability must be finite in [0, 1]`);
      if (s.ratchet !== undefined && (!isInt(s.ratchet) || s.ratchet < 1 || s.ratchet > 8)) bad("INVALID_PATTERN", `track ${t.id}: ratchet must be integer in [1,8]`);
      if (s.step !== undefined && !isInt(s.step)) bad("INVALID_PATTERN", `track ${t.id}: step must be safe integer`);
    }
  }
}

/**
 * Expand a pattern to exact-rational events. Track length repeats independently
 * of bar grid (polyrhythm): step index = globalStep % lengthSteps.
 * Swing delays odd steps by swing*subdivisionBeats (kept rational when swing is
 * a dyadic-friendly decimal via makeRat of n/1000 approximation is avoided —
 * swing must be expressed so swing*subdivision is rational-representable:
 * we compute swingRat = makeRat(round(swing*1000),1000) exactly).
 */
export function expandPattern(p: BabyPattern): BabyEvent[] {
  validatePattern(p);
  const rand = seededRandom(p.seed);
  const swingRat = makeRat(Math.round(p.swing * 1000), 1000, undefined, "DIVISION_BY_ZERO");
  const events: BabyEvent[] = [];
  const totalSteps = p.bars * p.stepsPerBar;
  if (totalSteps > BABY_SOUND_LIMITS.maxEvents) bad("PATTERN_LIMIT", `total steps ${totalSteps} would exceed event bound context`);
  for (const track of p.tracks) {
    for (let g = 0; g < totalSteps; g++) {
      const si = g % track.lengthSteps;
      const st = track.steps[si]!;
      if (st.on === false) continue;
      const bar = Math.floor(g / p.stepsPerBar);
      const posInBar = g % p.stepsPerBar;
      void bar;
      // onsetBeats = g * subdivision + (odd ? swing*subdivision : 0) + microtiming
      let onset: RatValue = makeRat(g * p.subdivisionBeats.n, p.subdivisionBeats.d, undefined, "DIVISION_BY_ZERO");
      if (posInBar % 2 === 1 && p.swing > 0) {
        const sw = makeRat(swingRat.n * p.subdivisionBeats.n, swingRat.d * p.subdivisionBeats.d, undefined, "DIVISION_BY_ZERO");
        onset = addRat(onset, sw, undefined);
      }
      if (st.microtiming) onset = addRat(onset, st.microtiming, undefined);
      if (st.probability !== undefined && st.probability < 1) {
        if (rand() >= st.probability) continue;
      }
      const velBase = st.velocity ?? 0.8;
      const velocity = st.accent ? Math.min(1, velBase * 1.25) : velBase;
      const duration = st.gateBeats ?? p.subdivisionBeats;
      events.push(Object.freeze({
        trackId: track.id, presetId: track.presetId, kind: track.kind,
        onset, duration,
        step: st.step ?? track.rootStep ?? 0,
        velocity, accent: st.accent ?? false, ratchet: st.ratchet ?? 1,
        channel: track.channel ?? 0,
        ...(track.semantics ? {sem:track.semantics} : {}),
      }));
    }
  }
  events.sort((a, b) => {
    const c = a.onset.n * b.onset.d - b.onset.n * a.onset.d;
    if (c !== 0) return c < 0 ? -1 : 1;
    return a.trackId < b.trackId ? -1 : a.trackId > b.trackId ? 1 : 0;
  });
  // Choke: within a choke group, a later onset truncates an earlier event's duration.
  const byGroup = new Map<string, BabyEvent[]>();
  for (const e of events) {
    const t = p.tracks.find((x) => x.id === e.trackId);
    if (t?.chokeGroup) { const arr = byGroup.get(t.chokeGroup) ?? []; arr.push(e); byGroup.set(t.chokeGroup, arr); }
  }
  const truncated = new Map<BabyEvent, RatValue>();
  for (const arr of byGroup.values()) {
    for (let i = 0; i + 1 < arr.length; i++) {
      const cur = arr[i]!, nxt = arr[i + 1]!;
      const gap = subRat(nxt.onset, cur.onset, undefined);
      if (gap.n > 0) truncated.set(cur, gap);
    }
  }
  return events.map((e) => truncated.has(e) ? Object.freeze({ ...e, duration: truncated.get(e)! }) : e);
}

export function beatsToSeconds(beats: RatValue, tempoBpm: RatValue): RatValue {
  // sec = beats * 60 / bpm
  return makeRat(beats.n * 60 * tempoBpm.d, beats.d * tempoBpm.n, undefined, "DIVISION_BY_ZERO");
}

export function buildScore(p: BabyPattern, tuning: string, tempoBpm: RatValue): BabyScore {
  validatePattern(p);
  if (!tuning) bad("INVALID_TUNING", "explicit tuning required");
  const events = expandPattern(p);
  const totalBeats = makeRat(p.bars * p.stepsPerBar * p.subdivisionBeats.n, p.subdivisionBeats.d, undefined, "DIVISION_BY_ZERO");
  return Object.freeze({ id: p.id, tempoBpm, tuning, pattern: p, events: Object.freeze(events), totalBeats });
}

/**
 * Groove templates: structured per-16th microtiming/velocity shapes.
 * Offsets are exact rational beats (multiples of 1/96 beat = 1/4 of a 16th at
 * subdivision 1/4). Amount scales offsets linearly and is kept rational via
 * an integer numerator over 1000, so expansion remains exact and MIDI-exact
 * whenever the unscaled template is.
 */
export interface GrooveTemplate {
  readonly id: string;
  readonly label: string;
  readonly offsets96: readonly number[]; // length 16, units of 1/96 beat
  readonly velocityCurve: readonly number[]; // length 16, multipliers 0.6..1.15
}

export const GROOVE_TEMPLATES: readonly GrooveTemplate[] = Object.freeze([
  Object.freeze({ id: "house_push", label: "House Push", offsets96: Object.freeze([2, 0, 3, 0, 2, 0, 3, 1, 2, 0, 3, 0, 2, 1, 4, 0]), velocityCurve: Object.freeze([1.1, 0.75, 1.0, 0.8, 1.12, 0.75, 1.0, 0.82, 1.1, 0.76, 1.02, 0.8, 1.12, 0.78, 1.05, 0.8]) }),
  Object.freeze({ id: "laid_back", label: "Laid Back", offsets96: Object.freeze([4, 6, 5, 7, 4, 6, 5, 8, 4, 6, 5, 7, 5, 6, 5, 7]), velocityCurve: Object.freeze([1.05, 0.8, 0.95, 0.78, 1.06, 0.8, 0.95, 0.8, 1.05, 0.8, 0.96, 0.78, 1.04, 0.8, 0.95, 0.8]) }),
  Object.freeze({ id: "broken_neutral", label: "Broken (Neutral)", offsets96: Object.freeze([0, 3, -2, 0, 0, 4, -3, 1, 0, 2, -2, 0, 1, 3, -1, 0]), velocityCurve: Object.freeze([1.08, 0.72, 0.98, 0.85, 1.1, 0.7, 0.95, 0.84, 1.06, 0.74, 0.97, 0.85, 1.09, 0.73, 0.96, 0.83]) }),
]);

export function getGrooveTemplate(id: string): GrooveTemplate {
  const t = GROOVE_TEMPLATES.find((x) => x.id === id);
  if (!t) bad("UNKNOWN_GROOVE", `unknown groove template '${id}'`);
  return t as GrooveTemplate;
}

/** Return a new pattern with template microtiming/velocity applied per absolute step index. Inputs are never mutated. */
export function applyGroove(p: BabyPattern, templateId: string, amount: number): BabyPattern {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 1) bad("INVALID_GROOVE", "amount must be finite in [0, 1]");
  const t = getGrooveTemplate(templateId);
  validatePattern(p);
  const amtN = Math.round(amount * 1000);
  const tracks = p.tracks.map((track) => {
    const steps = track.steps.map((st, i) => {
      const idx = i % 16;
      const off96 = t.offsets96[idx]!;
      const offRat = makeRat(off96 * amtN, 96 * 1000, undefined, "DIVISION_BY_ZERO");
      const micro = st.microtiming ? addRat(st.microtiming, offRat, undefined) : offRat;
      const velBase = st.velocity ?? 0.8;
      const velocity = Math.min(1, Math.max(0, velBase * (1 + (t.velocityCurve[idx]! - 1) * amount)));
      return Object.freeze({ ...st, microtiming: micro, velocity });
    });
    return Object.freeze({ ...track, steps: Object.freeze(steps) });
  });
  return Object.freeze({ ...p, tracks: Object.freeze(tracks) });
}

/**
 * Arrangement helpers: section chaining, generated fill bars, track variation.
 * All pure and non-mutating; onsets stay exact rational throughout.
 */
export interface ChainedScore {
  readonly id: string;
  readonly tempoBpm: RatValue;
  readonly tuning: string;
  readonly events: readonly BabyEvent[];
  readonly totalBeats: RatValue;
  readonly sections: readonly string[];
  readonly seed: number;
}

/** Chain patterns sequentially (AABA form etc.). Sections must share stepsPerBar/subdivisionBeats. */
export function chainSections(sections: readonly BabyPattern[], tuning: string, tempoBpm: RatValue): ChainedScore {
  if (!Array.isArray(sections) || sections.length === 0 || sections.length > 64) bad("INVALID_CHAIN", "sections must be 1..64 patterns");
  if (!tuning) bad("INVALID_TUNING", "explicit tuning required");
  for (const s of sections) validatePattern(s);
  const first = sections[0]!;
  for (const s of sections) {
    if (s.stepsPerBar !== first.stepsPerBar || s.subdivisionBeats.n !== first.subdivisionBeats.n || s.subdivisionBeats.d !== first.subdivisionBeats.d) {
      bad("INVALID_CHAIN", `section '${s.id}' grid differs from first section '${first.id}'`);
    }
  }
  const events: BabyEvent[] = [];
  let offset: RatValue = makeRat(0, 1, undefined, "DIVISION_BY_ZERO");
  for (const s of sections) {
    for (const e of expandPattern(s)) {
      events.push(Object.freeze({ ...e, onset: addRat(offset, e.onset, undefined) }));
    }
    offset = addRat(offset, makeRat(s.bars * s.stepsPerBar * s.subdivisionBeats.n, s.subdivisionBeats.d, undefined, "DIVISION_BY_ZERO"), undefined);
  }
  if (events.length > BABY_SOUND_LIMITS.maxEvents) bad("CHAIN_LIMIT", "chained events exceed bound");
  events.sort((a, b) => {
    const c = a.onset.n * b.onset.d - b.onset.n * a.onset.d;
    if (c !== 0) return c < 0 ? -1 : 1;
    return a.trackId < b.trackId ? -1 : a.trackId > b.trackId ? 1 : 0;
  });
  return Object.freeze({ id: sections.map((s) => s.id).join("+"), tempoBpm, tuning, events: Object.freeze(events), totalBeats: offset, sections: Object.freeze(sections.map((s) => s.id)), seed: first.seed });
}

/** Generate a one-bar fill pattern for a drum preset: accelerating hits, accented landing. */
export function makeFillBar(fillTrackId: string, presetId: string, stepsPerBar = 16, subdivisionBeats: RatValue = makeRat(1, 4, undefined, "DIVISION_BY_ZERO"), seed = 1): BabyPattern {
  if (!isInt(stepsPerBar) || stepsPerBar < 4 || stepsPerBar > 64) bad("INVALID_FILL", "stepsPerBar must be integer in [4, 64]");
  const steps: BabyStep[] = [];
  for (let i = 0; i < stepsPerBar; i++) {
    const frac = i / stepsPerBar;
    const onStep = (i >= stepsPerBar / 2 && i % 2 === 0) || i >= stepsPerBar * 0.75;
    steps.push(onStep ? Object.freeze({ on: true, velocity: 0.45 + frac * 0.5, accent: i === stepsPerBar - 1 }) : Object.freeze({ on: false }));
  }
  return Object.freeze({
    id: `${fillTrackId}_fill`, bars: 1, stepsPerBar, subdivisionBeats, swing: 0, seed,
    tracks: Object.freeze([Object.freeze({ id: fillTrackId, presetId, kind: "drums" as const, lengthSteps: stepsPerBar, steps: Object.freeze(steps), channel: 9 })]),
  });
}

/**
 * Vary one melodic track: rotate steps, shift explicit steps by `shiftSteps`
 * (e.g. one octave in the score tuning), scale velocities. Returns a new pattern.
 */
export function varyTrack(p: BabyPattern, trackId: string, opts: { readonly rotate?: number; readonly shiftSteps?: number; readonly velocityScale?: number } = {}): BabyPattern {
  validatePattern(p);
  const rotate = opts.rotate ?? 0;
  const shift = opts.shiftSteps ?? 0;
  const vScale = opts.velocityScale ?? 1;
  if (!isInt(rotate) || !isInt(shift)) bad("INVALID_VARIATION", "rotate/shiftSteps must be safe integers");
  if (typeof vScale !== "number" || !Number.isFinite(vScale) || vScale <= 0 || vScale > 2) bad("INVALID_VARIATION", "velocityScale must be finite in (0, 2]");
  let found = false;
  const tracks = p.tracks.map((t) => {
    if (t.id !== trackId) return t;
    found = true;
    const n = t.steps.length;
    const r = ((rotate % n) + n) % n;
    const rotated = t.steps.map((_, i) => t.steps[(i + r) % n]!);
    const steps = rotated.map((st) => Object.freeze({
      ...st,
      step: st.step === undefined ? undefined : st.step + shift,
      velocity: Math.min(1, Math.max(0, (st.velocity ?? 0.8) * vScale)),
    }));
    return Object.freeze({ ...t, steps: Object.freeze(steps) });
  });
  if (!found) bad("UNKNOWN_TRACK", `unknown track '${trackId}'`);
  return Object.freeze({ ...p, tracks: Object.freeze(tracks) });
}

/**
 * Graphics interop: lift score events into the baby.graphics event-fold shape
 * ({beat: RatValue, value} list for gfx.event_fold_value). Mode "velocity"
 * folds dynamics; "accent" folds 1 for accented events (0 otherwise events
 * are omitted, so the fold holds the last accent). Output is stably sorted
 * by (beat, original order) so same-beat ties resolve to the later event,
 * matching the graphics step-fold semantics. Beats stay canonical rationals.
 */
export interface GraphicsFoldEvent {
  readonly beat: RatValue;
  readonly value: number;
}

export function eventsForGraphicsFold(events: readonly BabyEvent[], mode: "velocity" | "accent" = "velocity"): GraphicsFoldEvent[] {
  if (mode !== "velocity" && mode !== "accent") bad("INVALID_FOLD", `unknown fold mode '${String(mode)}'`);
  if (!Array.isArray(events) || events.length > 1024) bad("FOLD_LIMIT", "fold input must be an array of at most 1024 events");
  const out: GraphicsFoldEvent[] = [];
  for (const e of events) {
    if (mode === "accent" && !e.accent) continue;
    out.push(Object.freeze({ beat: e.onset, value: mode === "accent" ? 1 : e.velocity }));
  }
  out.sort((a, b) => {
    const c = a.beat.n * b.beat.d - b.beat.n * a.beat.d;
    return c; // Array.sort is stable: ties keep original (later-event-wins) order
  });
  return out;
}

// ---- Structural Artificial Ears ----
export function analyseScore(score: BabyScore): AnalysisReport {
  const ev = score.events;
  const totalSec = Number(score.totalBeats.n * 60) / Number(score.totalBeats.d) / (Number(score.tempoBpm.n) / Number(score.tempoBpm.d));
  const density = totalSec > 0 ? ev.length / totalSec : 0;
  const stepsUsed = new Set(ev.map((e) => `${e.onset.n}/${e.onset.d}`));
  const evenness = ev.length ? stepsUsed.size / Math.max(1, ev.length) : 1;
  const stepsVals = ev.map((e) => e.step);
  const pitchMin = stepsVals.length ? Math.min(...stepsVals) : 0;
  const pitchMax = stepsVals.length ? Math.max(...stepsVals) : 0;
  const avgVel = ev.length ? ev.reduce((s, e) => s + e.velocity, 0) / ev.length : 0;
  const accents = ev.filter((e) => e.accent).length;
  const ratchets = ev.filter((e) => e.ratchet > 1).length;
  const warnings: string[] = [];
  if (density > 40) warnings.push("high note density: check masking/clutter");
  if (ev.length === 0) warnings.push("score is empty");
  return {
    subjectId: score.id, framework: "sound", kind: "structure",
    metrics: {
      eventCount: { value: ev.length, unit: "count", precision: "exact" },
      densityPerSec: { value: density, unit: "count", precision: "approximate" },
      distinctOnsets: { value: stepsUsed.size, unit: "count", precision: "exact" },
      onsetEvenness: { value: evenness, unit: "norm", precision: "approximate" },
      pitchMinStep: { value: pitchMin, unit: "step", precision: "exact" },
      pitchMaxStep: { value: pitchMax, unit: "step", precision: "exact" },
      averageVelocity: { value: avgVel, unit: "norm", precision: "approximate" },
      accentCount: { value: accents, unit: "count", precision: "exact" },
      ratchetCount: { value: ratchets, unit: "count", precision: "exact" },
      durationSec: { value: totalSec, unit: "sec", precision: "exact" },
    },
    descriptors: [`tuning:${score.tuning}`, `tracks:${score.pattern.tracks.length}`, `tempo:${score.tempoBpm.n}/${score.tempoBpm.d}`],
    warnings,
    uncertainty: ["structural measurements only; not a perceptual judgement", "syncopation is not scored here; harmonic tension via analyseHarmony (interval-class heuristic)"],
  };
}

// ---- Harmonic tension (Forte-lite set-class interval vector) ----
export interface HarmonyAnalysis {
  /** Steps per octave parsed from the explicit tuning. */
  readonly octaveSteps: number;
  /** Distinct pitch classes present, ascending. */
  readonly pitchClasses: readonly number[];
  /** Interval-class counts over the distinct pc set (index 0..floor(octave/2)). */
  readonly intervalClasses: readonly number[];
  readonly totalPairs: number;
  /** (ic1 + icTritone) / totalPairs, 0 when fewer than 2 distinct pcs. Heuristic, not perception. */
  readonly tensionIndex: number;
  readonly note: string;
}

/**
 * Interval-class content of the score'"'"'s distinct pitch-class set with a
 * tension heuristic (semitone + tritone share). Tritone class is
 * round(octaveSteps / 2): exact for even divisions, nearest for odd (19-EDO).
 * Bounded: pairs scale with distinct pcs (<= octaveSteps), never events.
 */
export function analyseHarmony(score: BabyScore): HarmonyAnalysis {
  const tuneMatch = /^(\d+)-edo$/.exec(score.tuning);
  const octaveRaw = tuneMatch === null ? undefined : tuneMatch[1];
  if (octaveRaw === undefined) {
    throw new BabySoundError(
      "INVALID_TUNING",
      "analyseHarmony requires an explicit <steps>-edo tuning, got " + String(score.tuning),
    );
  }
  const octave = Number.parseInt(octaveRaw, 10);
  if (!isInt(octave) || octave < 1 || octave > 120) bad("INVALID_TUNING", "octave steps must be integer in [1, 120]");
  const pcs = [...new Set(score.events.map((e) => ((e.step % octave) + octave) % octave))].sort((x, y) => x - y);
  const maxIc = Math.floor(octave / 2);
  const ics = new Array<number>(maxIc + 1).fill(0);
  for (let i = 0; i < pcs.length; i++) {
    for (let j = i + 1; j < pcs.length; j++) {
      const d = Math.abs(pcs[j]! - pcs[i]!);
      ics[Math.min(d, octave - d)]!++;
    }
  }
  const totalPairs = ics.reduce((s, v) => s + v, 0);
  const tritone = Math.round(octave / 2);
  const tension = totalPairs > 0 ? ((ics[1] ?? 0) + (ics[tritone] ?? 0)) / totalPairs : 0;
  const note = pcs.length < 2
    ? "fewer than 2 distinct pitch classes: no interval content"
    : `${pcs.length} distinct pcs, ic1+ic${tritone} share ${tension.toFixed(2)} (heuristic; voice leading and register ignored)`;
  return {
    octaveSteps: octave, pitchClasses: Object.freeze(pcs), intervalClasses: Object.freeze(ics),
    totalPairs, tensionIndex: tension, note,
  };
}

// ---- Arrangement contrast (section density dynamics) ----
export interface SectionDensity {
  readonly id: string;
  readonly bars: number;
  readonly beats: number;
  readonly events: number;
  readonly densityPerBeat: number;
  readonly silent: boolean;
}
export interface ArrangementContrast {
  readonly sections: readonly SectionDensity[];
  readonly maxDensity: number;
  readonly minDensity: number;
  /** max/min section density; -1 when a section is fully silent (maximum contrast). */
  readonly contrastRatio: number;
  readonly sparsestId: string;
  readonly densestId: string;
  readonly note: string;
}
/**
 * Per-section event density across an arrangement's section patterns.
 * Turns deliberate silence/space into a number: a breakdown section with
 * zero events yields contrastRatio -1 (documented sentinel, JSON-safe).
 * Probabilistic steps resolve via each pattern's explicit seed, so results
 * are deterministic per seed. Bounded: one expansion per section.
 */
export function analyseContrast(sections: readonly BabyPattern[]): ArrangementContrast {
  if (!Array.isArray(sections) || sections.length === 0 || sections.length > 64) {
    bad("INVALID_SECTIONS", "sections must be 1..64 patterns");
  }
  const rows = sections.map((s) => {
    const events = expandPattern(s).length;
    const beats = (s.bars * s.stepsPerBar * s.subdivisionBeats.n) / s.subdivisionBeats.d;
    const density = beats > 0 ? events / beats : 0;
    return Object.freeze({ id: s.id, bars: s.bars, beats, events, densityPerBeat: density, silent: events === 0 });
  });
  let max = rows[0]!;
  let min = rows[0]!;
  for (const r of rows) {
    if (r.densityPerBeat > max.densityPerBeat) max = r;
    if (r.densityPerBeat < min.densityPerBeat) min = r;
  }
  const ratio = min.densityPerBeat > 0 ? max.densityPerBeat / min.densityPerBeat : -1;
  return {
    sections: Object.freeze(rows),
    maxDensity: max.densityPerBeat,
    minDensity: min.densityPerBeat,
    contrastRatio: ratio,
    sparsestId: min.id,
    densestId: max.id,
    note: min.densityPerBeat === 0
      ? `section ${min.id} is silent: maximum dynamic contrast by arrangement (not by mixing)`
      : `densest/sparsest density ratio ${ratio.toFixed(2)} across ${rows.length} sections`,
  };
}

// ---- Syncopation (off-grid share, exact-rational step quantisation) ----
export interface SyncopationReport {
  /** Steps per beat of the pattern grid; -1 when the grid is not integral. */
  readonly stepsPerBeat: number;
  readonly totalEvents: number;
  readonly onBeatEvents: number;
  readonly offBeatEvents: number;
  /** Share of events landing off the quarter-note grid. Heuristic, not perception. */
  readonly offBeatShare: number;
  readonly note: string;
}
/**
 * Syncopation heuristic: each event onset is quantised to the nearest grid
 * step (exact rational round-half-up) and classified by its within-beat
 * position. Groove push and microtiming that stay within half a step do not
 * count as syncopation; deliberate off-grid placement does. Non-integral
 * grids (steps per beat not an integer) fail closed rather than guessing.
 */
export function analyseSyncopation(score: BabyScore): SyncopationReport {
  const sub = score.pattern.subdivisionBeats;
  if (sub.d === 0 || (sub.d % sub.n) !== 0) {
    bad("INVALID_METER", "subdivision must divide one beat evenly, got " + sub.n + "/" + sub.d);
  }
  const stepsPerBeat = sub.d / sub.n;
  let on = 0;
  let off = 0;
  for (const e of score.events) {
    const q = Math.floor(((e.onset.n * sub.d) / (e.onset.d * sub.n)) + 0.5);
    if ((((q % stepsPerBeat) + stepsPerBeat) % stepsPerBeat) === 0) on++;
    else off++;
  }
  const total = on + off;
  return {
    stepsPerBeat,
    totalEvents: total,
    onBeatEvents: on,
    offBeatEvents: off,
    offBeatShare: total > 0 ? off / total : 0,
    note:
      total === 0
        ? "no events: nothing to classify"
        : "off-grid share " + (total > 0 ? (off / total).toFixed(2) : "0.00") + " over " + total + " events (heuristic; push within half a step stays on-beat)",
  };
}

// ---- Bounded SMF MIDI (format 0) ----
function vlq(n: number): number[] {
  if (!Number.isSafeInteger(n) || n < 0) bad("INVALID_MIDI", `VLQ requires nonnegative safe integer, got ${n}`);
  const bytes: number[] = [n & 0x7f];
  let v = n >> 7;
  while (v > 0) { bytes.push((v & 0x7f) | 0x80); v >>= 7; }
  return bytes.reverse();
}

export function encodeMidi(score: BabyScore, ppq = 480): Uint8Array {
  if (!isInt(ppq) || ppq < 1 || ppq > 9600) bad("INVALID_MIDI", "ppq must be integer in [1, 9600]");
  if (score.events.length > BABY_SOUND_LIMITS.maxEvents) bad("MIDI_LIMIT", "event count exceeds MIDI bound");
  interface Msg { tick: number; bytes: number[]; ord: number }
  const msgs: Msg[] = [];
  let ord = 0;
  const tempoUs = Math.round(60_000_000 * Number(score.tempoBpm.d) / Number(score.tempoBpm.n));
  msgs.push({ tick: 0, bytes: [0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff], ord: ord++ });
  for (const e of score.events) {
    const ch = e.channel & 0x0f;
    const note = Math.max(0, Math.min(127, 60 + e.step));
    const vel = Math.max(1, Math.min(127, Math.round(e.velocity * 127)));
    const onTick = ratToTicks(e.onset, ppq);
    const offTick = ratToTicks(addRat(e.onset, e.duration, undefined), ppq);
    msgs.push({ tick: onTick, bytes: [0x90 | ch, note, vel], ord: ord++ });
    msgs.push({ tick: offTick, bytes: [0x80 | ch, note, 0], ord: ord++ });
  }
  msgs.sort((a, b) => a.tick - b.tick || a.ord - b.ord);
  const track: number[] = [];
  let last = 0;
  for (const m of msgs) { track.push(...vlq(m.tick - last), ...m.bytes); last = m.tick; }
  track.push(0x00, 0xff, 0x2f, 0x00);
  const out: number[] = [];
  const pushStr = (s: string) => { for (const c of s) out.push(c.charCodeAt(0)); };
  const push32 = (v: number) => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const push16 = (v: number) => out.push((v >>> 8) & 255, v & 255);
  pushStr("MThd"); push32(6); push16(0); push16(1); push16(ppq);
  pushStr("MTrk"); push32(track.length); out.push(...track);
  if (out.length > 1_048_576) bad("MIDI_LIMIT", "MIDI output exceeds 1 MiB bound");
  return Uint8Array.from(out);
}
