/*
 * Simon Baby Graphics — narrow, structural music-fold adapter.
 *
 * Input is the baby.sound.animation_fold.v1 data contract, not Sound's
 * implementation. Sound owns musical analysis; Connect owns transport and
 * wall-clock time. Graphics validates and normalises the fold once, then
 * samples immutable musical values at an exact rational beat.
 *
 * No Sound imports, no clocks, no schedulers, no section invention.
 * Clean-room MIT; browser + Node pure.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { addRat, assertCanonicalRat, cmpRat, eqRat, mulRat, RatValue, subRat } from "../../core/rational.js";
import { TYPE_RAT } from "../shared/contracts.js";

export const GRAPHICS_MUSIC_FOLD_CONTRACT = "baby.graphics.music_fold.v1";
export const SOUND_ANIMATION_FOLD_CONTRACT = "baby.sound.animation_fold.v1";
export const MAX_FOLD_BARS = 512;
export const MAX_FOLD_EVENTS = 1024;
export const MAX_FOLD_CONTOUR = 1024;
export const MAX_FOLD_PHRASES = 1024;
export const MAX_FOLD_SECTIONS = 64;
export const MAX_FOLD_JSON_CHARS = 1_000_000;

const ZERO: RatValue = Object.freeze({ n: 0, d: 1 });

export interface GraphicsFoldBar {
  readonly index: number;
  readonly startBeat: RatValue;
  readonly durationBeats: RatValue;
  readonly harmonicTension01: number;
  readonly rootMotionSemi: number;
  readonly mode: string;
  readonly profileId: string;
}

export interface GraphicsFoldEvent {
  readonly beat: RatValue;
  readonly durationBeats: RatValue;
  readonly hasDuration: boolean;
  readonly articulation: string;
  readonly velocity01: number;
  readonly onsetStrength01: number;
  readonly pitchMidi: number;
  readonly degree: number;
  readonly register01: number;
  readonly contourSlope: number;
  readonly swingOffsetBeats: RatValue;
  readonly chordSymbol: string;
  readonly roman: string;
  readonly harmonicFunction: string;
  readonly tension01: number;
  readonly voiceLeadingCost: number;
  readonly motifId: string;
  readonly recurrence01: number;
}

export interface GraphicsFoldContourPoint {
  readonly beat: RatValue;
  readonly value: number;
}

export interface GraphicsFoldPhrase {
  readonly startBeat: RatValue;
  readonly endBeat: RatValue;
  readonly afterIndex: number;
  readonly reason: string;
}

export interface GraphicsFoldSection {
  readonly label: string;
  readonly startBeat: RatValue;
  readonly durationBeats: RatValue;
}

export interface GraphicsMusicFold {
  readonly kind: "graphics_music_fold";
  readonly contract: typeof GRAPHICS_MUSIC_FOLD_CONTRACT;
  readonly sourceContract: typeof SOUND_ANIMATION_FOLD_CONTRACT;
  readonly sourceDigest: string;
  readonly profileId: string;
  readonly deterministic: true;
  readonly bpm: number;
  readonly beatsPerBar: number;
  readonly extentBeats: RatValue;
  readonly bars: readonly GraphicsFoldBar[];
  readonly events: readonly GraphicsFoldEvent[];
  readonly contour: readonly GraphicsFoldContourPoint[];
  readonly phrases: readonly GraphicsFoldPhrase[];
  readonly sections: readonly GraphicsFoldSection[];
}

export interface GraphicsMusicSample {
  readonly beat: number;
  readonly extentBeats: number;
  readonly inRange: boolean;
  readonly barIndex: number;
  readonly barPhase: number;
  readonly beatInBar: number;
  readonly harmonicTension01: number;
  readonly rootMotionSemi: number;
  readonly eventIndex: number;
  readonly eventAgeBeats: number;
  readonly eventGate: number;
  readonly velocity01: number;
  readonly onsetStrength01: number;
  readonly pulse01: number;
  readonly register01: number;
  readonly contourSlope: number;
  readonly contour: number;
  readonly voiceLeadingCost: number;
  readonly recurrence01: number;
  readonly phraseIndex: number;
  readonly phrasePhase: number;
  readonly sectionIndex: number;
  readonly sectionPhase: number;
  readonly articulation: string;
  readonly chordSymbol: string;
  readonly mode: string;
}

const TYPE_FOLD_BAR = typeRecord({
  index: TYPE_NUM,
  startBeat: TYPE_RAT,
  durationBeats: TYPE_RAT,
  harmonicTension01: TYPE_NUM,
  rootMotionSemi: TYPE_NUM,
  mode: TYPE_TEXT,
  profileId: TYPE_TEXT,
});

const TYPE_FOLD_EVENT = typeRecord({
  beat: TYPE_RAT,
  durationBeats: TYPE_RAT,
  hasDuration: TYPE_BOOL,
  articulation: TYPE_TEXT,
  velocity01: TYPE_NUM,
  onsetStrength01: TYPE_NUM,
  pitchMidi: TYPE_NUM,
  degree: TYPE_NUM,
  register01: TYPE_NUM,
  contourSlope: TYPE_NUM,
  swingOffsetBeats: TYPE_RAT,
  chordSymbol: TYPE_TEXT,
  roman: TYPE_TEXT,
  harmonicFunction: TYPE_TEXT,
  tension01: TYPE_NUM,
  voiceLeadingCost: TYPE_NUM,
  motifId: TYPE_TEXT,
  recurrence01: TYPE_NUM,
});

const TYPE_FOLD_CONTOUR = typeRecord({ beat: TYPE_RAT, value: TYPE_NUM });
const TYPE_FOLD_PHRASE = typeRecord({
  startBeat: TYPE_RAT,
  endBeat: TYPE_RAT,
  afterIndex: TYPE_NUM,
  reason: TYPE_TEXT,
});
const TYPE_FOLD_SECTION = typeRecord({
  label: TYPE_TEXT,
  startBeat: TYPE_RAT,
  durationBeats: TYPE_RAT,
});

export const TYPE_GRAPHICS_MUSIC_FOLD = typeRecord({
  kind: TYPE_TEXT,
  contract: TYPE_TEXT,
  sourceContract: TYPE_TEXT,
  sourceDigest: TYPE_TEXT,
  profileId: TYPE_TEXT,
  deterministic: TYPE_BOOL,
  bpm: TYPE_NUM,
  beatsPerBar: TYPE_NUM,
  extentBeats: TYPE_RAT,
  bars: typeList(TYPE_FOLD_BAR),
  events: typeList(TYPE_FOLD_EVENT),
  contour: typeList(TYPE_FOLD_CONTOUR),
  phrases: typeList(TYPE_FOLD_PHRASE),
  sections: typeList(TYPE_FOLD_SECTION),
});

export const TYPE_GRAPHICS_MUSIC_SAMPLE = typeRecord({
  beat: TYPE_NUM,
  extentBeats: TYPE_NUM,
  inRange: TYPE_BOOL,
  barIndex: TYPE_NUM,
  barPhase: TYPE_NUM,
  beatInBar: TYPE_NUM,
  harmonicTension01: TYPE_NUM,
  rootMotionSemi: TYPE_NUM,
  eventIndex: TYPE_NUM,
  eventAgeBeats: TYPE_NUM,
  eventGate: TYPE_NUM,
  velocity01: TYPE_NUM,
  onsetStrength01: TYPE_NUM,
  pulse01: TYPE_NUM,
  register01: TYPE_NUM,
  contourSlope: TYPE_NUM,
  contour: TYPE_NUM,
  voiceLeadingCost: TYPE_NUM,
  recurrence01: TYPE_NUM,
  phraseIndex: TYPE_NUM,
  phrasePhase: TYPE_NUM,
  sectionIndex: TYPE_NUM,
  sectionPhase: TYPE_NUM,
  articulation: TYPE_TEXT,
  chordSymbol: TYPE_TEXT,
  mode: TYPE_TEXT,
});

function fail(label: string, message: string): never {
  throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: ${message}`);
}

function rec(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(label, "expected an object");
  }
  return value as Record<string, unknown>;
}

function list(value: unknown, label: string, min: number, max: number): readonly unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    fail(label, `expected ${min}..${max} entries, got ${Array.isArray(value) ? value.length : "non-list"}`);
  }
  return value;
}

function finite(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    fail(label, `expected finite number in [${min},${max}]`);
  }
  return value === 0 ? 0 : value;
}

function integer(value: unknown, label: string, min: number, max: number): number {
  const n = finite(value, label, min, max);
  if (!Number.isInteger(n)) fail(label, `expected an integer, got ${n}`);
  return n;
}

function unit(value: unknown, label: string): number {
  return finite(value, label, 0, 1);
}

function text(value: unknown, label: string, max: number, allowEmpty = true): string {
  if (typeof value !== "string" || value.length > max || (!allowEmpty && value.length === 0)) {
    fail(label, `expected string length ${allowEmpty ? 0 : 1}..${max}`);
  }
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) fail(label, "control characters are not allowed");
  }
  return value;
}

function nullableText(value: unknown, label: string, max: number): string {
  return value === null ? "" : text(value, label, max, true);
}

function rat(value: unknown, label: string, allowNegative = false): RatValue {
  try {
    const r = assertCanonicalRat(value);
    if (!allowNegative && r.n < 0) fail(label, "must be non-negative");
    if (Math.abs(r.n / r.d) > 1_000_000) fail(label, "magnitude exceeds 1,000,000 beats");
    return r;
  } catch (error) {
    if (error instanceof DataBoundaryError) throw error;
    fail(label, error instanceof Error ? error.message : "invalid rational");
  }
}

function ratNumber(value: RatValue): number {
  return value.n / value.d;
}

function maxRat(a: RatValue, b: RatValue): RatValue {
  return cmpRat(a, b) >= 0 ? a : b;
}

function scaledRat(value: RatValue, n: number, d: number): RatValue {
  return mulRat(value, { n, d });
}

function sourceDigest(value: unknown, label: string): string {
  const digest = text(value, label, 128, false);
  if (!/^sha256:[0-9a-f]{64}$/.test(digest)) {
    fail(label, "expected the Sound fold's sha256:<64 lowercase hex> provenance digest");
  }
  return digest;
}

/**
 * Validate and normalise a baby.sound.animation_fold.v1 object.
 * This is the only Sound-shaped entry point; the renderer sees only
 * GraphicsMusicFold. Input is never mutated.
 */
export function importSoundAnimationFold(raw: unknown): GraphicsMusicFold {
  const root = rec(raw, "soundFold");
  if (root.contract !== SOUND_ANIMATION_FOLD_CONTRACT) {
    fail("soundFold.contract", `expected ${SOUND_ANIMATION_FOLD_CONTRACT}`);
  }
  const timing = rec(root.timing, "soundFold.timing");
  if (timing.unit !== "beat" || timing.rational !== "n/d") {
    fail("soundFold.timing", "expected exact rational quarter-beat timing");
  }
  const beatsPerBar = finite(timing.beatsPerBar, "soundFold.timing.beatsPerBar", 0.001, 64);
  const bpm = timing.bpm === null ? 0 : finite(timing.bpm, "soundFold.timing.bpm", 1, 1000);
  const provenance = rec(root.provenance, "soundFold.provenance");
  if (provenance.deterministic !== true) {
    fail("soundFold.provenance.deterministic", "only deterministic folds are accepted");
  }
  const digest = sourceDigest(provenance.digest, "soundFold.provenance.digest");
  const profileId = nullableText(provenance.profileId, "soundFold.provenance.profileId", 128);

  const barsRaw = list(root.bars, "soundFold.bars", 0, MAX_FOLD_BARS);
  const bars: GraphicsFoldBar[] = barsRaw.map((rawBar, i) => {
    const bar = rec(rawBar, `soundFold.bars[${i}]`);
    return Object.freeze({
      index: integer(bar.index, `soundFold.bars[${i}].index`, 0, 1_000_000),
      startBeat: rat(bar.startBeat, `soundFold.bars[${i}].startBeat`),
      durationBeats: (() => {
        const duration = rat(bar.durationBeats, `soundFold.bars[${i}].durationBeats`);
        if (duration.n <= 0) fail(`soundFold.bars[${i}].durationBeats`, "must be positive");
        return duration;
      })(),
      harmonicTension01: unit(bar.harmonicTension01, `soundFold.bars[${i}].harmonicTension01`),
      rootMotionSemi: finite(bar.rootMotionSemi, `soundFold.bars[${i}].rootMotionSemi`, -127, 127),
      mode: nullableText(bar.mode, `soundFold.bars[${i}].mode`, 64),
      profileId: nullableText(bar.profileId, `soundFold.bars[${i}].profileId`, 128),
    });
  });

  const eventsRaw = list(root.events, "soundFold.events", 0, MAX_FOLD_EVENTS);
  const events: GraphicsFoldEvent[] = eventsRaw.map((rawEvent, i) => {
    const label = `soundFold.events[${i}]`;
    const event = rec(rawEvent, label);
    const pitch = rec(event.pitch, `${label}.pitch`);
    const rhythm = rec(event.rhythm, `${label}.rhythm`);
    const harmony = rec(event.harmony, `${label}.harmony`);
    const motif = rec(event.motif, `${label}.motif`);
    const hasDuration = event.durationBeats !== null;
    const durationBeats = hasDuration ? rat(event.durationBeats, `${label}.durationBeats`) : ZERO;
    if (hasDuration && durationBeats.n <= 0) fail(`${label}.durationBeats`, "must be positive when present");
    return Object.freeze({
      beat: rat(event.beat, `${label}.beat`),
      durationBeats,
      hasDuration,
      articulation: text(event.articulation, `${label}.articulation`, 32, false),
      velocity01: unit(event.velocity01, `${label}.velocity01`),
      onsetStrength01: unit(rhythm.onsetStrength01, `${label}.rhythm.onsetStrength01`),
      pitchMidi: finite(pitch.midi, `${label}.pitch.midi`, -128, 256),
      degree: pitch.degree === null ? -1 : integer(pitch.degree, `${label}.pitch.degree`, 0, 127),
      register01: unit(pitch.register01, `${label}.pitch.register01`),
      contourSlope: finite(pitch.contourSlope, `${label}.pitch.contourSlope`, -1, 1),
      swingOffsetBeats: rat(rhythm.swingOffsetBeats, `${label}.rhythm.swingOffsetBeats`, true),
      chordSymbol: nullableText(harmony.symbol, `${label}.harmony.symbol`, 64),
      roman: nullableText(harmony.roman, `${label}.harmony.roman`, 64),
      harmonicFunction: nullableText(harmony.function, `${label}.harmony.function`, 64),
      tension01: unit(harmony.tension01, `${label}.harmony.tension01`),
      voiceLeadingCost: finite(harmony.voiceLeadingCost, `${label}.harmony.voiceLeadingCost`, 0, 128),
      motifId: nullableText(motif.id, `${label}.motif.id`, 128),
      recurrence01: unit(motif.recurrence01, `${label}.motif.recurrence01`),
    });
  });

  const melody = rec(root.melody, "soundFold.melody");
  const contourRaw = list(melody.contourNormalized, "soundFold.melody.contourNormalized", 0, MAX_FOLD_CONTOUR);
  const contourValues = contourRaw.map((value, i) => finite(value, `soundFold.melody.contourNormalized[${i}]`, -1, 1));
  const contour: GraphicsFoldContourPoint[] = contourValues.map((value, i) => {
    let beat: RatValue;
    if (events.length === contourValues.length) {
      beat = events[i]!.beat;
    } else if (events.length > 0) {
      const first = events[0]!.beat;
      const last = events[events.length - 1]!.beat;
      beat = contourValues.length === 1
        ? first
        : addRat(first, scaledRat(subRat(last, first), i, contourValues.length - 1));
    } else {
      beat = { n: 0, d: 1 };
    }
    return Object.freeze({ beat, value });
  });

  const boundariesRaw = list(
    melody.phraseBoundaries,
    "soundFold.melody.phraseBoundaries",
    0,
    MAX_FOLD_PHRASES,
  );
  const boundaries = boundariesRaw.map((rawBoundary, i) => {
    const boundary = rec(rawBoundary, `soundFold.melody.phraseBoundaries[${i}]`);
    return {
      afterIndex: integer(boundary.afterIndex, `soundFold.melody.phraseBoundaries[${i}].afterIndex`, 0, 1_000_000),
      beat: rat(boundary.beat, `soundFold.melody.phraseBoundaries[${i}].beat`),
      reason: text(boundary.reason, `soundFold.melody.phraseBoundaries[${i}].reason`, 64, false),
    };
  }).sort((a, b) => cmpRat(a.beat, b.beat) || a.afterIndex - b.afterIndex);

  let extentBeats: RatValue = ZERO;
  for (const bar of bars) extentBeats = maxRat(extentBeats, addRat(bar.startBeat, bar.durationBeats));
  for (const event of events) extentBeats = maxRat(extentBeats, addRat(event.beat, event.durationBeats));
  for (const boundary of boundaries) extentBeats = maxRat(extentBeats, boundary.beat);

  const sections: GraphicsFoldSection[] = [];
  if (root.sections !== undefined) {
    const sectionsRaw = list(root.sections, "soundFold.sections", 0, MAX_FOLD_SECTIONS);
    sectionsRaw.forEach((rawSection, i) => {
      const section = rec(rawSection, `soundFold.sections[${i}]`);
      const startBeat = rat(section.startBeat, `soundFold.sections[${i}].startBeat`);
      const durationBeats = rat(section.durationBeats, `soundFold.sections[${i}].durationBeats`);
      if (durationBeats.n <= 0) fail(`soundFold.sections[${i}].durationBeats`, "must be positive");
      sections.push(Object.freeze({
        label: text(section.label, `soundFold.sections[${i}].label`, 128, false),
        startBeat,
        durationBeats,
      }));
      extentBeats = maxRat(extentBeats, addRat(startBeat, durationBeats));
    });
  }

  // Re-derive contour positions that had no event data now that extent exists.
  const contourWithExtent = contour.map((point, i) => {
    if (events.length > 0 || contourValues.length <= 1) return point;
    return Object.freeze({
      beat: scaledRat(extentBeats, i, contourValues.length - 1),
      value: point.value,
    });
  });

  const phrases: GraphicsFoldPhrase[] = [];
  let phraseStart: RatValue = events.length > 0 ? events[0]!.beat : ZERO;
  for (const boundary of boundaries) {
    if (cmpRat(boundary.beat, phraseStart) < 0) continue;
    phrases.push(Object.freeze({
      startBeat: phraseStart,
      endBeat: boundary.beat,
      afterIndex: boundary.afterIndex,
      reason: boundary.reason,
    }));
    phraseStart = boundary.beat;
  }
  if (cmpRat(extentBeats, phraseStart) > 0 || (phrases.length === 0 && events.length > 0)) {
    phrases.push(Object.freeze({
      startBeat: phraseStart,
      endBeat: extentBeats,
      afterIndex: -1,
      reason: boundaries.length > 0 ? "tail" : "full",
    }));
  }

  return Object.freeze({
    kind: "graphics_music_fold",
    contract: GRAPHICS_MUSIC_FOLD_CONTRACT,
    sourceContract: SOUND_ANIMATION_FOLD_CONTRACT,
    sourceDigest: digest,
    profileId,
    deterministic: true,
    bpm,
    beatsPerBar,
    extentBeats,
    bars: Object.freeze(bars),
    events: Object.freeze(events),
    contour: Object.freeze(contourWithExtent),
    phrases: Object.freeze(phrases),
    sections: Object.freeze(sections),
  });
}

function assertFoldShape(raw: unknown, label: string): GraphicsMusicFold {
  const fold = raw as GraphicsMusicFold;
  if (!fold || fold.kind !== "graphics_music_fold" || fold.contract !== GRAPHICS_MUSIC_FOLD_CONTRACT) {
    fail(label, "expected a normalised graphics music fold (import Sound data first)");
  }
  if (fold.deterministic !== true || fold.sourceContract !== SOUND_ANIMATION_FOLD_CONTRACT) {
    fail(label, "invalid provenance");
  }
  if (!Array.isArray(fold.bars) || fold.bars.length > MAX_FOLD_BARS) fail(label, "invalid bars");
  if (!Array.isArray(fold.events) || fold.events.length > MAX_FOLD_EVENTS) fail(label, "invalid events");
  if (!Array.isArray(fold.contour) || fold.contour.length > MAX_FOLD_CONTOUR) fail(label, "invalid contour");
  if (!Array.isArray(fold.phrases) || fold.phrases.length > MAX_FOLD_PHRASES) fail(label, "invalid phrases");
  if (!Array.isArray(fold.sections) || fold.sections.length > MAX_FOLD_SECTIONS) fail(label, "invalid sections");
  rat(fold.extentBeats, `${label}.extentBeats`);
  return fold;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function contourAt(fold: GraphicsMusicFold, beat: RatValue): number {
  if (fold.contour.length === 0) return 0;
  if (fold.contour.length === 1) return fold.contour[0]!.value;
  const x = ratNumber(beat);
  const first = fold.contour[0]!;
  if (cmpRat(beat, first.beat) <= 0) return first.value;
  for (let i = 1; i < fold.contour.length; i++) {
    const right = fold.contour[i]!;
    if (cmpRat(beat, right.beat) <= 0) {
      const left = fold.contour[i - 1]!;
      const span = ratNumber(right.beat) - ratNumber(left.beat);
      const t = span <= 0 ? 0 : (x - ratNumber(left.beat)) / span;
      return left.value + (right.value - left.value) * clamp01(t);
    }
  }
  return fold.contour[fold.contour.length - 1]!.value;
}

/** Deterministic pulse envelope over the fold's event onsets. */
export function musicPulse(
  fold: GraphicsMusicFold,
  beat: RatValue,
  attackBeats: RatValue,
  releaseBeats: RatValue,
): number {
  const attack = ratNumber(attackBeats);
  const release = ratNumber(releaseBeats);
  const x = ratNumber(beat);
  let pulse = 0;
  for (const event of fold.events) {
    const onset = ratNumber(event.beat);
    const age = x - onset;
    if (age < 0) continue;
    const duration = event.hasDuration ? ratNumber(event.durationBeats) : 0;
    let envelope = 0;
    if (attack > 0 && age < attack) {
      envelope = 0.25 + 0.75 * (age / attack);
    } else if (age <= duration) {
      envelope = 1;
    } else if (release > 0 && age <= duration + release) {
      envelope = 1 - (age - duration) / release;
    }
    if (envelope > 0) pulse = Math.max(pulse, event.onsetStrength01 * envelope);
  }
  return clamp01(pulse);
}

/** Sample all visual control values at an exact rational quarter-beat. */
export function sampleMusicFold(fold: GraphicsMusicFold, beat: RatValue): GraphicsMusicSample {
  const query = rat(beat, "gfx.music_fold_sample.beat");
  const extent = fold.extentBeats;
  const x = ratNumber(query);
  const inRange = cmpRat(query, extent) <= 0;

  let bar: GraphicsFoldBar | null = null;
  for (const candidate of fold.bars) {
    if (cmpRat(query, candidate.startBeat) >= 0) bar = candidate;
    if (cmpRat(query, candidate.startBeat) >= 0 && cmpRat(query, addRat(candidate.startBeat, candidate.durationBeats)) < 0) {
      bar = candidate;
      break;
    }
  }
  if (inRange && cmpRat(query, extent) === 0 && fold.bars.length > 0) bar = fold.bars[fold.bars.length - 1]!;
  const barIndex = bar ? bar.index : -1;
  const barPhase = bar
    ? clamp01((x - ratNumber(bar.startBeat)) / ratNumber(bar.durationBeats))
    : 0;
  const beatInBar = bar ? barPhase * ratNumber(bar.durationBeats) : 0;

  let latest = -1;
  let active = -1;
  for (let i = 0; i < fold.events.length; i++) {
    const event = fold.events[i]!;
    if (cmpRat(query, event.beat) >= 0) latest = i;
    const end = addRat(event.beat, event.durationBeats);
    const gate = event.hasDuration
      ? cmpRat(query, event.beat) >= 0 && cmpRat(query, end) < 0
      : eqRat(query, event.beat);
    if (gate) active = i;
  }
  const event = latest >= 0 ? fold.events[latest]! : null;
  const eventAgeBeats = event ? Math.max(0, x - ratNumber(event.beat)) : 0;

  let phrase: GraphicsFoldPhrase | null = null;
  let phraseIndex = -1;
  for (let i = 0; i < fold.phrases.length; i++) {
    const candidate = fold.phrases[i]!;
    if (cmpRat(query, candidate.startBeat) >= 0 && cmpRat(query, candidate.endBeat) < 0) {
      phrase = candidate;
      phraseIndex = i;
      break;
    }
  }
  if (!phrase && inRange && cmpRat(query, extent) === 0 && fold.phrases.length > 0) {
    phraseIndex = fold.phrases.length - 1;
    phrase = fold.phrases[phraseIndex]!;
  }
  const phrasePhase = phrase
    ? clamp01((x - ratNumber(phrase.startBeat)) / Math.max(1e-12, ratNumber(phrase.endBeat) - ratNumber(phrase.startBeat)))
    : 0;

  let section: GraphicsFoldSection | null = null;
  let sectionIndex = -1;
  for (let i = 0; i < fold.sections.length; i++) {
    const candidate = fold.sections[i]!;
    if (cmpRat(query, candidate.startBeat) >= 0 && cmpRat(query, addRat(candidate.startBeat, candidate.durationBeats)) < 0) {
      section = candidate;
      sectionIndex = i;
      break;
    }
  }
  const sectionPhase = section
    ? clamp01((x - ratNumber(section.startBeat)) / ratNumber(section.durationBeats))
    : 0;

  return Object.freeze({
    beat: x,
    extentBeats: ratNumber(extent),
    inRange,
    barIndex,
    barPhase,
    beatInBar,
    harmonicTension01: bar ? bar.harmonicTension01 : 0,
    rootMotionSemi: bar ? bar.rootMotionSemi : 0,
    eventIndex: latest,
    eventAgeBeats,
    eventGate: active >= 0 ? 1 : 0,
    velocity01: event ? event.velocity01 : 0,
    onsetStrength01: event ? event.onsetStrength01 : 0,
    pulse01: musicPulse(fold, query, { n: 1, d: 32 }, { n: 1, d: 4 }),
    register01: event ? event.register01 : 0,
    contourSlope: event ? event.contourSlope : 0,
    contour: contourAt(fold, query),
    voiceLeadingCost: event ? event.voiceLeadingCost : 0,
    recurrence01: event ? event.recurrence01 : 0,
    phraseIndex,
    phrasePhase,
    sectionIndex,
    sectionPhase,
    articulation: event ? event.articulation : "",
    chordSymbol: event ? event.chordSymbol : "",
    mode: bar ? bar.mode : "",
  });
}

function pulseArgs(args: readonly SimonValue[]): { fold: GraphicsMusicFold; beat: RatValue; attack: RatValue; release: RatValue } {
  const fold = assertFoldShape(args[0], "gfx.music_pulse.fold");
  const beat = rat(args[1], "gfx.music_pulse.beat");
  const attack = rat(args[2], "gfx.music_pulse.attackBeats");
  const release = rat(args[3], "gfx.music_pulse.releaseBeats");
  if (ratNumber(attack) > 64 || ratNumber(release) > 64) {
    fail("gfx.music_pulse", "attack and release must be <=64 beats");
  }
  return { fold, beat, attack, release };
}

export const MUSIC_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.music_fold_import_json",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "json", type: TYPE_TEXT }],
    returnType: TYPE_GRAPHICS_MUSIC_FOLD,
    summary:
      "Parse and validate a captured baby.sound.animation_fold.v1 JSON object into Graphics' narrow immutable sampling fold; <=1,000,000 chars",
    impl: (args: readonly SimonValue[]): SimonValue => {
      if (typeof args[0] !== "string" || args[0].length === 0 || args[0].length > MAX_FOLD_JSON_CHARS) {
        fail("gfx.music_fold_import_json.json", `expected 1..${MAX_FOLD_JSON_CHARS} characters`);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(args[0]);
      } catch (error) {
        fail("gfx.music_fold_import_json.json", error instanceof Error ? error.message : "invalid JSON");
      }
      return importSoundAnimationFold(parsed) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.music_fold_sample",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "fold", type: TYPE_GRAPHICS_MUSIC_FOLD },
      { name: "beat", type: TYPE_RAT },
    ],
    returnType: TYPE_GRAPHICS_MUSIC_SAMPLE,
    summary:
      "Sample bar phase, harmony, event gate/velocity, onset pulse, contour, phrase and supplied section at an exact rational quarter-beat; no transport or clock",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const fold = assertFoldShape(args[0], "gfx.music_fold_sample.fold");
      return sampleMusicFold(fold, args[1] as unknown as RatValue) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.music_pulse",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "fold", type: TYPE_GRAPHICS_MUSIC_FOLD },
      { name: "beat", type: TYPE_RAT },
      { name: "attackBeats", type: TYPE_RAT },
      { name: "releaseBeats", type: TYPE_RAT },
    ],
    returnType: TYPE_NUM,
    summary:
      "Bounded deterministic onset envelope at a rational beat; explicit attack/release <=64 beats, velocity-weighted, no wall-clock state",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const { fold, beat, attack, release } = pulseArgs(args);
      return musicPulse(fold, beat, attack, release);
    },
  },
  {
    name: "gfx.music_fold_extent",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "fold", type: TYPE_GRAPHICS_MUSIC_FOLD }],
    returnType: TYPE_RAT,
    summary:
      "Exact rational extent derived only from supplied bars, event durations, sections and phrase boundaries; not an invented musical duration",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const fold = assertFoldShape(args[0], "gfx.music_fold_extent.fold");
      return Object.freeze({ n: fold.extentBeats.n, d: fold.extentBeats.d }) as SimonValue;
    },
  },
  {
    name: "gfx.music_fold_frames",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "fold", type: TYPE_GRAPHICS_MUSIC_FOLD },
      { name: "fps", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary:
      "Whole frame count covering the fold extent at integer fps (1..240), rounded up and capped at 100,000 for bounded rendering",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const fold = assertFoldShape(args[0], "gfx.music_fold_frames.fold");
      const fps = integer(args[1], "gfx.music_fold_frames.fps", 1, 240);
      const frames = Math.ceil((fold.extentBeats.n * fps) / fold.extentBeats.d);
      if (!Number.isSafeInteger(frames) || frames > 100_000) {
        fail("gfx.music_fold_frames", "frame count exceeds the 100,000-frame render bound");
      }
      return frames;
    },
  },
]);

export function isNormalizedMusicFold(value: unknown): value is GraphicsMusicFold {
  try {
    assertFoldShape(value, "fold");
    return true;
  } catch {
    return false;
  }
}

// Keep the sample shape discoverable alongside the adapter.
export const MUSIC_FOLD_TYPES = Object.freeze({
  fold: TYPE_GRAPHICS_MUSIC_FOLD,
  sample: TYPE_GRAPHICS_MUSIC_SAMPLE,
});

export type { RatValue };
export { TYPE_RAT };