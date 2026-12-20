/**
 * Simon Baby Sound — native expressive event model (SIMON-BABY-MIDI2-001 §3A).
 * One internal representation: 16-bit velocity, per-note expression, microtonal
 * pitch, articulation, release velocity, poly pressure, per-note pitch bend,
 * 32-bit controllers, groups/channels, explicit rational timing. Deterministic
 * ordering. Pure, bounded, browser+Node safe.
 */
import { makeRat, type RatValue } from "../../core/rational.js";
import { BabySoundError } from "./presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

// ---------------------------------------------------------------------------
// Limits (explicit, bounded)
// ---------------------------------------------------------------------------

export const EXPR_LIMITS = Object.freeze({
  maxVelocity: 0xffff,       // 16-bit
  maxController: 0xffffffff, // 32-bit
  maxPressure: 0xffff,       // 16-bit
  maxPitchBend: 0xffffffff,  // 32-bit
  maxNote: 127,
  maxGroup: 15,
  maxChannel: 15,
  maxArticulation: 32,       // articulation ID range
  maxEvents: 4096,
  maxTimedMs: 86_400_000,    // 24 hours
});

// ---------------------------------------------------------------------------
// Articulation
// ---------------------------------------------------------------------------

export type Articulation =
  | "legato" | "staccato" | "accent" | "tenuto"
  | "marcato" | "portato" | "glissando" | "trill"
  | "mordent" | "turn" | "scoop" | "doit"
  | "fall" | "bend" | "vibrato" | "tremolo"
  | "crescendo" | "diminuendo" | "sfz" | "fp"
  | "pizzicato" | "arco" | "col-legno" | "harmonic"
  | "bowed" | "plucked" | "struck" | "blown"
  | "voice" | "reed" | "brass" | "percussive";

const ARTICULATION_LIST: readonly Articulation[] = [
  "legato","staccato","accent","tenuto","marcato","portato","glissando","trill",
  "mordent","turn","scoop","doit","fall","bend","vibrato","tremolo",
  "crescendo","diminuendo","sfz","fp","pizzicato","arco","col-legno","harmonic",
  "bowed","plucked","struck","blown","voice","reed","brass","percussive",
];

export const ARTICULATION_IDS: ReadonlyMap<Articulation, number> = new Map<Articulation, number>(
  ARTICULATION_LIST.map((a, i) => [a, i + 1] as [Articulation, number]),
);

export function articulationToId(a: Articulation): number {
  const id = ARTICULATION_IDS.get(a);
  if (id === undefined) { bad("INVALID_ARTICULATION", `unknown articulation '${String(a)}'`); throw new Error("unreachable"); }
  return id;
}

// ---------------------------------------------------------------------------
// Expressive note event
// ---------------------------------------------------------------------------

export interface ExpressiveNoteEvent {
  readonly kind: "note";
  /** Exact rational onset in quarter-beats. */
  readonly onset: RatValue;
  /** Exact rational duration in quarter-beats. */
  readonly duration: RatValue;
  readonly group: number;         // 0-15
  readonly channel: number;       // 0-15
  readonly note: number;          // 0-127 (base note; pitch bend modulates)
  /** 16-bit velocity (0-65535). MIDI 1.0 maps to 7-bit with explicit loss. */
  readonly velocity: number;
  /** 16-bit release velocity (0-65535). */
  readonly releaseVelocity: number;
  /** Per-note pitch bend as 32-bit signed offset from note. 0x80000000 = center. */
  readonly pitchBend: number;
  /** Polyphonic pressure (0-65535). */
  readonly pressure: number;
  readonly articulation: Articulation;
  /** Microtonal tuning adjustment in cents from the base note. Can be negative. */
  readonly tuningCents: number;
  /** Per-note expression controller (0-0xFFFFFFFF). */
  readonly expression: number;
  /** Explicit order key for same-onset ties (lower = earlier). */
  readonly order: number;
}

export interface ExpressiveControlEvent {
  readonly kind: "control";
  readonly onset: RatValue;
  readonly group: number;
  readonly channel: number;
  readonly controller: number;   // 0-127
  readonly value: number;        // 0-0xFFFFFFFF (32-bit)
  readonly order: number;
}

export type ExpressiveEvent = ExpressiveNoteEvent | ExpressiveControlEvent;

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export function makeNoteEvent(props: Partial<ExpressiveNoteEvent> & {
  readonly onset: RatValue;
  readonly duration: RatValue;
  readonly note: number;
}): ExpressiveNoteEvent {
  const n = props as ExpressiveNoteEvent;
  if (!n.onset || n.onset.d === 0) bad("INVALID_EVENT", "onset must be a canonical rational");
  if (!n.duration || n.duration.d === 0 || n.duration.n <= 0) bad("INVALID_EVENT", "duration must be positive rational");
  if (!isInt(n.note) || n.note < 0 || n.note > 127) bad("INVALID_EVENT", "note must be integer 0-127");
  const velocity = props.velocity ?? 32768;
  if (!isInt(velocity) || velocity < 0 || velocity > 0xffff) bad("INVALID_EVENT", "velocity must be integer 0-65535");
  const releaseVelocity = props.releaseVelocity ?? 0;
  if (!isInt(releaseVelocity) || releaseVelocity < 0 || releaseVelocity > 0xffff) bad("INVALID_EVENT", "releaseVelocity must be integer 0-65535");
  const pitchBend = props.pitchBend ?? 0x80000000;
  if (!isInt(pitchBend) || pitchBend < 0 || pitchBend > 0xffffffff) bad("INVALID_EVENT", "pitchBend must be integer 0-0xFFFFFFFF");
  const pressure = props.pressure ?? 0;
  if (!isInt(pressure) || pressure < 0 || pressure > 0xffff) bad("INVALID_EVENT", "pressure must be integer 0-65535");
  const expression = props.expression ?? 0x80000000;
  if (!isInt(expression) || expression < 0 || expression > 0xffffffff) bad("INVALID_EVENT", "expression must be integer 0-0xFFFFFFFF");
  const group = props.group ?? 0;
  if (!isInt(group) || group < 0 || group > 15) bad("INVALID_EVENT", "group must be integer 0-15");
  const channel = props.channel ?? 0;
  if (!isInt(channel) || channel < 0 || channel > 15) bad("INVALID_EVENT", "channel must be integer 0-15");
  const articulation = props.articulation ?? "legato";
  articulationToId(articulation);
  const tuningCents = props.tuningCents ?? 0;
  if (!Number.isFinite(tuningCents) || tuningCents < -2400 || tuningCents > 2400) bad("INVALID_EVENT", "tuningCents must be finite in [-2400, 2400]");
  return Object.freeze({
    kind: "note" as const,
    onset: n.onset, duration: n.duration,
    group, channel, note: n.note,
    velocity, releaseVelocity, pitchBend, pressure,
    articulation, tuningCents, expression,
    order: props.order ?? 0,
  });
}

export function makeControlEvent(props: Partial<ExpressiveControlEvent> & {
  readonly onset: RatValue;
  readonly controller: number;
  readonly value: number;
}): ExpressiveControlEvent {
  const n = props as ExpressiveControlEvent;
  if (!n.onset || n.onset.d === 0) bad("INVALID_EVENT", "onset must be a canonical rational");
  if (!isInt(n.controller) || n.controller < 0 || n.controller > 127) bad("INVALID_EVENT", "controller must be integer 0-127");
  if (!isInt(n.value) || n.value < 0 || n.value > 0xffffffff) bad("INVALID_EVENT", "value must be integer 0-0xFFFFFFFF");
  return Object.freeze({
    kind: "control" as const,
    onset: n.onset,
    group: props.group ?? 0,
    channel: props.channel ?? 0,
    controller: n.controller,
    value: n.value,
    order: props.order ?? 0,
  });
}

// ---------------------------------------------------------------------------
// Deterministic ordering and overlap handling
// ---------------------------------------------------------------------------

export function sortExpressiveEvents(events: readonly ExpressiveEvent[]): readonly ExpressiveEvent[] {
  return [...events].sort((a, b) => {
    const c = a.onset.n * b.onset.d - b.onset.n * a.onset.d;
    if (c !== 0) return c < 0 ? -1 : 1;
    // Same onset: controls before notes (MIDI convention), then order key
    if (a.kind !== b.kind) return a.kind === "control" ? -1 : 1;
    return a.order - b.order;
  });
}

/**
 * Handle overlapping same-note cases explicitly: if two note events share
 * (group, channel, note) and their time ranges overlap, the later event's
 * onset is treated as the earlier event's note-off (like a monophonic
 * legato voice stealing). Returns the non-overlapping event list.
 */
export function resolveOverlaps(events: readonly ExpressiveEvent[]): readonly ExpressiveEvent[] {
  const sorted = sortExpressiveEvents(events);
  const out: ExpressiveEvent[] = [];
  const active = new Map<string, ExpressiveNoteEvent>();
  for (const e of sorted) {
    if (e.kind !== "note") { out.push(e); continue; }
    const key = `${e.group}/${e.channel}/${e.note}`;
    const prev = active.get(key);
    if (prev) {
      // Truncate previous note's duration to end at this note's onset
      const gap = e.onset.n * prev.duration.d - prev.onset.n * e.onset.d;
      if (gap >= 0) {
        // Overlap or adjacent: truncate prev
        const newDur = { n: e.onset.n * prev.duration.d - prev.onset.n * e.onset.d, d: prev.duration.d * e.onset.d };
        if (newDur.n > 0) {
          out.push({ ...prev, duration: makeRat(newDur.n, newDur.d, undefined, "DIVISION_BY_ZERO") });
        }
        // else: same onset, drop prev (later wins)
      } else {
        out.push(prev); // no overlap
      }
    }
    active.set(key, e);
  }
  // Flush remaining active notes
  for (const e of active.values()) out.push(e);
  return sortExpressiveEvents(out);
}

// ---------------------------------------------------------------------------
// MIDI 2.0 UMP conversion (ties into baby-sound-midi2)
// ---------------------------------------------------------------------------

export interface UmpNoteOn {
  readonly kind: "noteOn";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
  readonly attributeType: number;
  readonly attribute: number;
}
export interface UmpNoteOff {
  readonly kind: "noteOff";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
  readonly attributeType: number;
  readonly attribute: number;
}
export interface UmpPolyPressure {
  readonly kind: "polyPressure";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly pressure: number;
}
export interface UmpControlChange {
  readonly kind: "controlChange";
  readonly group: number;
  readonly channel: number;
  readonly controller: number;
  readonly data: number;
}
export interface UmpPitchBend {
  readonly kind: "pitchBend";
  readonly group: number;
  readonly channel: number;
  readonly value: number;
}
export type UmpVoiceMessage = UmpNoteOn | UmpNoteOff | UmpPolyPressure | UmpControlChange | UmpPitchBend;

/**
 * Convert expressive events to UMP Channel Voice messages with explicit
 * timing (tick-based). Returns messages sorted by onset, then order.
 */
export function expressiveToUmp(events: readonly ExpressiveEvent[], ppq = 480): readonly UmpVoiceMessage[] {
  if (!isInt(ppq) || ppq < 1 || ppq > 9600) bad("INVALID_MIDI", "ppq must be integer 1-9600");
  if (events.length > EXPR_LIMITS.maxEvents) bad("EVENT_LIMIT", `expressive events exceed ${EXPR_LIMITS.maxEvents}`);
  const sorted = sortExpressiveEvents(events);
  const msgs: UmpVoiceMessage[] = [];
  for (const e of sorted) {
    if (e.kind === "control") {
      msgs.push({ kind: "controlChange", group: e.group, channel: e.channel, controller: e.controller, data: e.value });
      continue;
    }
    // Note event → Note On + optional Poly Pressure + Note Off + optional Channel Pitch Bend
    // Microtonal tuningCents uses M2-104-UM Attribute Type 0x03 (Pitch 7.9: 7-bit semitone + 9-bit fraction)
    let attrType = 0;
    let attr = 0;
    if (e.tuningCents !== 0) {
      attrType = 0x03;
      const pitchSemis = Math.min(127.998046875, Math.max(0, e.note + e.tuningCents / 100));
      attr = Math.min(0xffff, Math.max(0, Math.round(pitchSemis * 512)));
    }
    msgs.push({
      kind: "noteOn", group: e.group, channel: e.channel,
      note: e.note, velocity: e.velocity,
      attributeType: attrType, attribute: attr,
    });
    if (e.pressure > 0) {
      const pressure32 = (((e.pressure & 0xffff) << 16) | (e.pressure & 0xffff)) >>> 0;
      msgs.push({ kind: "polyPressure", group: e.group, channel: e.channel, note: e.note, pressure: pressure32 });
    }
    msgs.push({
      kind: "noteOff", group: e.group, channel: e.channel,
      note: e.note, velocity: e.releaseVelocity,
      attributeType: 0, attribute: 0,
    });
    if (e.pitchBend !== 0x80000000) {
      msgs.push({ kind: "pitchBend", group: e.group, channel: e.channel, value: e.pitchBend });
    }
  }
  return msgs;
}


/**
 * Expression analysis for Artificial Ears (MIDI2-001 §4).
 * Describes expressive characteristics of a note event stream.
 */
export interface ExpressionReport {
  readonly totalNotes: number;
  readonly articulationCounts: Record<string, number>;
  readonly pitchBendCount: number;
  readonly microtonalCount: number;
  readonly pressureCount: number;
  readonly velocityRange: { readonly min: number; readonly max: number; readonly mean: number };
  readonly releaseVelocityRange: { readonly min: number; readonly max: number };
  readonly tuningCentsRange: { readonly min: number; readonly max: number };
  readonly expressionRange: { readonly min: number; readonly max: number };
  readonly note: string;
}

export function analyseExpression(events: readonly ExpressiveEvent[]): ExpressionReport {
  const notes = events.filter((e) => e.kind === "note") as Extract<ExpressiveEvent, { kind: "note" }>[];
  const articCounts: Record<string, number> = {};
  let bendCount = 0, microCount = 0, pressCount = 0;
  let velMin = 0xFFFF, velMax = 0, velSum = 0;
  let relMin = 0xFFFF, relMax = 0;
  let tuneMin = 2400, tuneMax = -2400;
  let exprMin = 0xFFFFFFFF, exprMax = 0;
  for (const e of notes) {
    articCounts[e.articulation] = (articCounts[e.articulation] ?? 0) + 1;
    if (e.pitchBend !== 0x80000000) bendCount++;
    if (e.tuningCents !== 0) microCount++;
    if (e.pressure > 0) pressCount++;
    velMin = Math.min(velMin, e.velocity); velMax = Math.max(velMax, e.velocity); velSum += e.velocity;
    relMin = Math.min(relMin, e.releaseVelocity); relMax = Math.max(relMax, e.releaseVelocity);
    tuneMin = Math.min(tuneMin, e.tuningCents); tuneMax = Math.max(tuneMax, e.tuningCents);
    exprMin = Math.min(exprMin, e.expression); exprMax = Math.max(exprMax, e.expression);
  }
  const velMean = notes.length > 0 ? velSum / notes.length : 0;
  const parts: string[] = [];
  if (bendCount > 0) parts.push(`${bendCount} pitch-bend events`);
  if (microCount > 0) parts.push(`${microCount} microtonal`);
  if (pressCount > 0) parts.push(`${pressCount} with pressure`);
  const articKinds = Object.keys(articCounts).length;
  parts.push(`${articKinds} articulation types`);
  return {
    totalNotes: notes.length,
    articulationCounts: articCounts,
    pitchBendCount: bendCount,
    microtonalCount: microCount,
    pressureCount: pressCount,
    velocityRange: { min: velMin, max: velMax, mean: Math.round(velMean) },
    releaseVelocityRange: { min: relMin, max: relMax },
    tuningCentsRange: { min: tuneMin, max: tuneMax },
    expressionRange: { min: exprMin, max: exprMax },
    note: parts.join(", "),
  };
}
