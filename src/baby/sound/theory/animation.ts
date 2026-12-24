/**
 * Simon Baby Sound — deterministic animation fold export for Graphics.
 * Contract: baby.sound.animation_fold.v1.
 * Timing is exact rational quarter-beats; Sound owns the musical values, the
 * shared transport owns wall-clock time. No section/form labels are invented:
 * `sections` is included only when supplied by the caller.
 */

import { sha256Hex } from "../../../core/hash.js";
import { makeRat } from "../../../core/rational.js";
import { analyseMelody, type MelodyNoteInput, type MelodyAnalysis } from "./melody.js";
import { parseChordSymbol, chordPitchClasses, romanNumeral, harmonicFunctionOfChord, type HarmonicFunction } from "./harmony.js";
import { analyseRhythm, type RhythmEventInput, type GrooveAnalysis } from "./rhythm.js";
import { mod12, pitchClassName } from "./tunings.js";

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export interface RationalBeat { readonly n: number; readonly d: number }

function toRationalBeats(x: number): RationalBeat {
  if (!Number.isFinite(x)) bad("INVALID_FOLD", "beat value must be finite");
  const scaled = Math.round(x * 960);
  if (Math.abs(scaled - x * 960) > 1e-6) bad("INVALID_FOLD", "beat value must resolve to 1/960-beat rational precision");
  if (scaled === 0) return Object.freeze({ n: 0, d: 1 });
  let a = Math.abs(scaled);
  let b = 960;
  let gcd = a; let y = b;
  while (y !== 0) { const t = gcd % y; gcd = y; y = t; }
  a /= gcd; b /= gcd;
  return Object.freeze({ n: scaled < 0 ? -a : a, d: b });
}

export interface AnimationChordInput {
  readonly symbol: string;
  readonly startBeat?: number;
  readonly durationBeats?: number;
}

export interface AnimationSectionInput {
  readonly label: string;
  readonly startBeat: number;
  readonly durationBeats: number;
}

export interface AnimationFoldInput {
  readonly melody?: readonly MelodyNoteInput[];
  readonly chords?: readonly AnimationChordInput[];
  readonly rhythm?: readonly RhythmEventInput[];
  readonly keyRootPc?: number;
  readonly keyMode?: string;
  readonly beatsPerBar?: number;
  readonly bpm?: number;
  readonly profileId?: string;
  readonly seed?: number;
  readonly sections?: readonly AnimationSectionInput[];
  readonly maxBars?: number;
}

export interface AnimationFoldEvent {
  readonly beat: RationalBeat;
  readonly durationBeats: RationalBeat | null;
  readonly articulation: string;
  readonly velocity01: number;
  readonly pitch: {
    readonly midi: number;
    readonly degree: number | null;
    readonly register01: number;
    readonly contourSlope: number;
  };
  readonly rhythm: {
    readonly onsetStrength01: number;
    readonly swingOffsetBeats: RationalBeat;
  };
  readonly harmony: {
    readonly symbol: string | null;
    readonly roman: string | null;
    readonly function: HarmonicFunction | null;
    readonly tension01: number;
    readonly voiceLeadingCost: number;
  };
  readonly motif: {
    readonly id: string | null;
    readonly recurrence01: number;
  };
}

export interface AnimationFold {
  readonly contract: "baby.sound.animation_fold.v1";
  readonly timing: { readonly unit: "beat"; readonly beatsPerBar: number; readonly bpm: number | null; readonly rational: "n/d" };
  readonly provenance: { readonly seed: number | null; readonly profileId: string | null; readonly deterministic: true; readonly digest: string };
  readonly bars: readonly {
    readonly index: number;
    readonly startBeat: RationalBeat;
    readonly durationBeats: RationalBeat;
    readonly harmonicTension01: number;
    readonly rootMotionSemi: number;
    readonly mode: string | null;
    readonly profileId: string | null;
  }[];
  readonly events: readonly AnimationFoldEvent[];
  readonly melody: {
    readonly contourNormalized: readonly number[];
    readonly phraseBoundaries: readonly { readonly afterIndex: number; readonly beat: RationalBeat; readonly reason: string }[];
    readonly facts: MelodyAnalysis["facts"] | null;
  };
  readonly rhythm: GrooveAnalysis | null;
  readonly sections?: readonly { readonly label: string; readonly startBeat: RationalBeat; readonly durationBeats: RationalBeat }[];
}

interface NormalizedChord {
  readonly symbol: string;
  readonly rootPc: number;
  readonly pcs: readonly number[];
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly tension01: number;
  readonly roman: string | null;
  readonly function: HarmonicFunction | null;
}

function chordTension(pcs: readonly number[]): number {
  if (pcs.length < 2) return 0;
  let pairs = 0; let dissonant = 0;
  for (let i = 0; i < pcs.length; i++) {
    for (let j = i + 1; j < pcs.length; j++) {
      const d = Math.abs(pcs[i]! - pcs[j]!);
      const ic = Math.min(d, 12 - d);
      pairs++;
      if (ic === 1 || ic === 2 || ic === 6) dissonant += 1;
      else if (ic === 5) dissonant += 0.25;
    }
  }
  return pairs === 0 ? 0 : Math.round(Math.min(1, dissonant / pairs) * 10000) / 10000;
}

function voiceLeadingCost(fromPcs: readonly number[], toPcs: readonly number[]): number {
  if (fromPcs.length === 0 || toPcs.length === 0) return 0;
  let total = 0;
  for (const b of toPcs) {
    let best = 12;
    for (const a of fromPcs) {
      const d = Math.abs(a - b);
      const dist = Math.min(d, 12 - d);
      if (dist < best) best = dist;
    }
    total += best;
  }
  return Math.round((total / toPcs.length) * 10000) / 10000;
}

/** Build the baby.sound.animation_fold.v1 object. Deterministic; bounded. */
export function buildAnimationFold(input: AnimationFoldInput): AnimationFold {
  if (!input || typeof input !== "object") bad("INVALID_FOLD", "animation fold input must be an object");
  const beatsPerBar = input.beatsPerBar ?? 4;
  if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0) bad("INVALID_FOLD", "beatsPerBar must be positive");
  const melodyInput = input.melody ?? [];
  if (melodyInput.length > 1024) bad("INVALID_FOLD", "melody limited to 1024 notes");
  if ((input.chords ?? []).length > 256) bad("INVALID_FOLD", "chords limited to 256 entries");
  const maxBars = Math.max(1, Math.min(512, Math.floor(input.maxBars ?? 64)));
  const melody = melodyInput.length > 0 ? analyseMelody(melodyInput) : null;
  const rhythm = input.rhythm && input.rhythm.length > 0 ? analyseRhythm(input.rhythm, { beatsPerBar }) : null;

  // Normalize chord timeline. If startBeat omitted, chords are laid end-to-end at one bar each.
  const chords: NormalizedChord[] = [];
  {
    let cursor = 0;
    for (const c of input.chords ?? []) {
      if (typeof c.symbol !== "string" || c.symbol.length === 0) bad("INVALID_FOLD", "chord entries require a non-empty symbol");
      const parsed = parseChordSymbol(c.symbol);
      const start = c.startBeat ?? cursor;
      if (!Number.isFinite(start) || start < 0) bad("INVALID_FOLD", "chord startBeat must be finite non-negative");
      const dur = c.durationBeats ?? beatsPerBar;
      if (!Number.isFinite(dur) || dur <= 0) bad("INVALID_FOLD", "chord durationBeats must be finite positive");
      cursor = start + dur;
      const pcs = chordPitchClasses(c.symbol);
      let roman: string | null = null;
      let fn: HarmonicFunction | null = null;
      if (input.keyRootPc !== undefined) {
        const rn = romanNumeral(c.symbol, input.keyRootPc, input.keyMode ?? "major");
        roman = rn.roman;
        fn = harmonicFunctionOfChord(parsed.rootPc, parsed.qualityId, input.keyRootPc, input.keyMode ?? "major");
      }
      chords.push(Object.freeze({
        symbol: parsed.symbol,
        rootPc: parsed.rootPc,
        pcs,
        startBeat: start,
        durationBeats: dur,
        tension01: chordTension(pcs),
        roman,
        function: fn,
      }));
    }
  }
  const chordAt = (beat: number): NormalizedChord | null => {
    let active: NormalizedChord | null = null;
    for (const c of chords) {
      if (beat >= c.startBeat - 1e-9 && beat < c.startBeat + c.durationBeats - 1e-9) { active = c; break; }
      if (c.startBeat <= beat + 1e-9) active = c;
    }
    return active;
  };

  // Event list: melody notes if supplied, else rhythm events, else one synthetic event per chord is NOT invented.
  const events: AnimationFoldEvent[] = [];
  const lo = melody ? melody.facts.lowestPitch : 0;
  const hi = melody ? melody.facts.highestPitch : 0;
  const span = hi - lo;
  const rhythmByBeat = new Map<number, { velocity: number; deviation: number }>();
  if (input.rhythm) {
    for (const e of input.rhythm) {
      if (typeof e.onsetBeat === "number" && Number.isFinite(e.onsetBeat)) {
        rhythmByBeat.set(Math.round(e.onsetBeat * 960), { velocity: e.velocity ?? 0.7, deviation: 0 });
      }
    }
  }
  const motifByIdx = new Map<number, { id: string; count: number }>();
  if (melody) {
    for (const motif of melody.facts.motifs) {
      for (const occ of motif.occurrences) {
        for (let k = occ.startIndex; k <= occ.endIndex; k++) {
          if (!motifByIdx.has(k)) motifByIdx.set(k, { id: motif.motifId, count: motif.occurrences.length });
        }
      }
    }
  }
  const noteEvents: readonly MelodyNoteInput[] = melodyInput.length > 0
    ? melodyInput
    : (input.rhythm ?? []).map((r, i) => ({ pitch: 60, onsetBeat: r.onsetBeat, durationBeats: r.durationBeats ?? 0.25, velocity: r.velocity ?? 0.7 }));

  // Sort melody notes deterministically by onset then original order (same as analyseMelody)
  const ordered = noteEvents.map((n, i) => ({ n, i })).sort((a, b) => (a.n.onsetBeat ?? a.i) - (b.n.onsetBeat ?? b.i) || a.i - b.i);

  let prevChord: NormalizedChord | null = null;
  for (let idx = 0; idx < ordered.length; idx++) {
    const { n } = ordered[idx]!;
    const beat = n.onsetBeat ?? idx;
    const chord = chordAt(beat);
    const pcs = chord ? chord.pcs : [];
    const vlCost = chord && prevChord ? voiceLeadingCost(prevChord.pcs, pcs) : 0;
    if (chord !== prevChord) prevChord = chord;
    const notePitch = n.pitch;
    const prevNote = idx > 0 ? ordered[idx - 1]!.n : null;
    const contourSlope = prevNote ? Math.max(-1, Math.min(1, (notePitch - prevNote.pitch) / 12)) : 0;
    const vel = n.velocity ?? 0.7;
    const rh = rhythmByBeat.get(Math.round(beat * 960));
    const motif = motifByIdx.get(idx);
    const degree = (() => {
      if (input.keyRootPc === undefined) return null;
      const pc = mod12(Math.round(notePitch));
      return mod12(pc - Math.round(input.keyRootPc));
    })();
    events.push(Object.freeze({
      beat: toRationalBeats(beat),
      durationBeats: n.durationBeats !== undefined ? toRationalBeats(n.durationBeats) : null,
      articulation: "normal",
      velocity01: Math.round(vel * 10000) / 10000,
      pitch: Object.freeze({
        midi: notePitch,
        degree,
        register01: span === 0 ? 0 : Math.round(((notePitch - lo) / span) * 10000) / 10000,
        contourSlope: Math.round(contourSlope * 10000) / 10000,
      }),
      rhythm: Object.freeze({
        onsetStrength01: Math.round((rh ? rh.velocity : vel) * 10000) / 10000,
        swingOffsetBeats: toRationalBeats(rh ? rh.deviation : 0),
      }),
      harmony: Object.freeze({
        symbol: chord ? chord.symbol : null,
        roman: chord ? chord.roman : null,
        function: chord ? chord.function : null,
        tension01: chord ? chord.tension01 : 0,
        voiceLeadingCost: vlCost,
      }),
      motif: Object.freeze({
        id: motif ? motif.id : null,
        recurrence01: motif ? Math.min(1, Math.round((motif.count / 3) * 10000) / 10000) : 0,
      }),
    }));
  }

  // Total length from supplied durations only (never invented).
  let totalBeats = 0;
  for (const e of events) {
    const b = Number(e.beat.n) / Number(e.beat.d);
    const d = e.durationBeats ? Number(e.durationBeats.n) / Number(e.durationBeats.d) : 0;
    totalBeats = Math.max(totalBeats, b + d);
  }
  for (const c of chords) totalBeats = Math.max(totalBeats, c.startBeat + c.durationBeats);
  if (input.sections) for (const s of input.sections) totalBeats = Math.max(totalBeats, s.startBeat + s.durationBeats);
  const barCount = Math.min(maxBars, Math.max(0, Math.ceil(totalBeats / beatsPerBar - 1e-9)));
  const bars: { index: number; startBeat: RationalBeat; durationBeats: RationalBeat; harmonicTension01: number; rootMotionSemi: number; mode: string | null; profileId: string | null }[] = [];
  for (let i = 0; i < barCount; i++) {
    const barStart = i * beatsPerBar;
    const barEnd = barStart + beatsPerBar;
    // Chord active at bar start (or first chord in bar)
    const chord = chordAt(barStart) ?? chordAt((barStart + barEnd) / 2);
    const prevBarChord = i > 0 ? (chordAt((i - 1) * beatsPerBar) ?? null) : null;
    const rootMotion = chord && prevBarChord ? mod12(chord.rootPc - prevBarChord.rootPc) : 0;
    bars.push(Object.freeze({
      index: i,
      startBeat: toRationalBeats(barStart),
      durationBeats: toRationalBeats(beatsPerBar),
      harmonicTension01: chord ? chord.tension01 : 0,
      rootMotionSemi: rootMotion,
      mode: input.keyMode ?? null,
      profileId: input.profileId ?? null,
    }));
  }

  const sections = input.sections
    ? Object.freeze(input.sections.map((s) => Object.freeze({
      label: String(s.label),
      startBeat: toRationalBeats(s.startBeat),
      durationBeats: toRationalBeats(s.durationBeats),
    })))
    : undefined;

  const preDigest = {
    contract: "baby.sound.animation_fold.v1" as const,
    beatsPerBar,
    bpm: input.bpm ?? null,
    profileId: input.profileId ?? null,
    seed: input.seed ?? null,
    events,
    bars,
    melody: melody ? { contourNormalized: melody.facts.contourNormalized, phraseBoundaries: melody.facts.phraseBoundaries } : null,
  };
  const digest = `sha256:${sha256Hex(JSON.stringify(preDigest))}`;

  const out: AnimationFold = {
    contract: "baby.sound.animation_fold.v1",
    timing: Object.freeze({ unit: "beat" as const, beatsPerBar, bpm: input.bpm ?? null, rational: "n/d" as const }),
    provenance: Object.freeze({
      seed: input.seed !== undefined && Number.isFinite(input.seed) ? input.seed : null,
      profileId: input.profileId ?? null,
      deterministic: true as const,
      digest,
    }),
    bars: Object.freeze(bars),
    events: Object.freeze(events),
    melody: Object.freeze({
      contourNormalized: melody ? melody.facts.contourNormalized : Object.freeze([]),
      phraseBoundaries: Object.freeze((melody ? melody.facts.phraseBoundaries : []).map((b) => {
        const idx = b.afterIndex;
        const noteBeat = idx < ordered.length ? (ordered[idx]!.n.onsetBeat ?? idx) + (ordered[idx]!.n.durationBeats ?? 1) : totalBeats;
        return Object.freeze({ afterIndex: b.afterIndex, beat: toRationalBeats(noteBeat), reason: b.reason });
      })),
      facts: melody ? melody.facts : null,
    }),
    rhythm,
    ...(sections !== undefined ? { sections } : {}),
  };
  return Object.freeze(out);
}

export { pitchClassName };
