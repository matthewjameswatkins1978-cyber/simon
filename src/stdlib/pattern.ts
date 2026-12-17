import { DataBoundaryError } from "../core/data.js";
import { addRat, assertCanonicalRat, assertPositiveRat, cmpRat, makeRat, mulRat, RatValue, subRat } from "../core/rational.js";
import { PureLibrary, SimonValue, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";

const TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
const TYPE_EVENT_VAL = typeRecord({ kind: TYPE_TEXT, step: TYPE_NUM, value: TYPE_NUM });
const TYPE_SEGMENT = typeRecord({ value: TYPE_EVENT_VAL, duration: TYPE_RAT });
const TYPE_TIMED_EVENT = typeRecord({ onset: TYPE_RAT, duration: TYPE_RAT, value: TYPE_EVENT_VAL });
const TYPE_TRACK = typeRecord({
  name: TYPE_TEXT,
  instrument: TYPE_TEXT,
  tuning: TYPE_TEXT,
  events: typeList(TYPE_TIMED_EVENT),
});
const TYPE_SCORE = typeRecord({
  kind: TYPE_TEXT,
  tempo: TYPE_NUM,
  tuning: TYPE_TEXT,
  tracks: typeList(TYPE_TRACK),
});
const ALLOWED_INSTRUMENTS = new Set(["sine", "triangle", "square", "sawtooth", "noise"]);

type EventVal = { readonly kind: string; readonly step: number; readonly value: number };
type Segment = { readonly value: EventVal; readonly duration: RatValue };
type TimedEvent = { readonly onset: RatValue; readonly duration: RatValue; readonly value: EventVal };

function requireSafeInt(v: number, label: string): number {
  if (!Number.isSafeInteger(v)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a safe integer, got ${v}`);
  }
  return v === 0 ? 0 : v;
}

function freezeRec<T extends Record<string, unknown>>(obj: T): T {
  return Object.freeze(Object.assign(Object.create(null), obj));
}

function mkEventVal(kind: string, step: number, value: number): EventVal {
  if (kind !== "note" && kind !== "rest") {
    throw new DataBoundaryError("INVALID_ARGUMENT", `EventVal kind must be 'note' or 'rest', got '${kind}'`);
  }
  if (!Number.isFinite(value)) {
    throw new DataBoundaryError("NON_FINITE_NUMBER", "EventVal value must be finite");
  }
  return freezeRec({ kind, step: requireSafeInt(step, "step"), value: value === 0 ? 0 : value });
}

function mkSegment(valRaw: unknown, durRaw: unknown, onStep: () => void): Segment {
  const v = valRaw as EventVal;
  const val = mkEventVal(v.kind, v.step, v.value);
  const dur = assertPositiveRat(durRaw, onStep);
  return freezeRec({ value: val, duration: freezeRec({ n: dur.n, d: dur.d }) });
}

function mkTimedEvent(onset: RatValue, duration: RatValue, val: EventVal): TimedEvent {
  return freezeRec({
    onset: freezeRec({ n: onset.n, d: onset.d }),
    duration: freezeRec({ n: duration.n, d: duration.d }),
    value: val,
  });
}

export const STD_PATTERN: PureLibrary = {
  id: "std.pattern",
  version: "1",
  functions: [
    {
      name: "pattern.note",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "step", type: TYPE_NUM },
        { name: "value", type: TYPE_NUM },
        { name: "duration", type: TYPE_RAT },
      ],
      returnType: TYPE_SEGMENT,
      summary: "Construct a note segment { value: { kind: 'note', step, value }, duration }",
      impl: ([stepRaw, valRaw, durRaw], ctx) => {
        ctx.alloc(2);
        return mkSegment(mkEventVal("note", stepRaw as number, valRaw as number), durRaw, () => ctx.burnFuel(1)) as unknown as SimonValue;
      },
    },
    {
      name: "pattern.rest",
      library: "std.pattern",
      version: "1",
      params: [{ name: "duration", type: TYPE_RAT }],
      returnType: TYPE_SEGMENT,
      summary: "Construct an explicit rest segment { value: { kind: 'rest', step: 0, value: 0 }, duration }",
      impl: ([durRaw], ctx) => {
        ctx.alloc(2);
        return mkSegment(mkEventVal("rest", 0, 0), durRaw, () => ctx.burnFuel(1)) as unknown as SimonValue;
      },
    },
    {
      name: "pattern.total_duration",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }],
      returnType: TYPE_RAT,
      summary: "Exact rational sum of all segment durations in pat",
      impl: ([patRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        let total: RatValue = { n: 0, d: 1 };
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          const dur = assertPositiveRat(pat[i]!.duration, () => ctx.burnFuel(1));
          total = addRat(total, dur, () => ctx.burnFuel(1));
        }
        ctx.alloc(1);
        return freezeRec({ n: total.n, d: total.d }) as unknown as SimonValue;
      },
    },
    {
      name: "pattern.onsets",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "pickup", type: TYPE_RAT }],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Derive exact rational prefix-sum onset trace starting at pickup (may be negative)",
      impl: ([patRaw, pickupRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        let cur = assertCanonicalRat(pickupRaw, () => ctx.burnFuel(1));
        const out: TimedEvent[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i]!;
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const val = mkEventVal(seg.value.kind, seg.value.step, seg.value.value);
          out.push(mkTimedEvent(cur, dur, val));
          cur = addRat(cur, dur, () => ctx.burnFuel(1));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.rotate",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "k", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Rotate pattern left by k (preserving each segment's value and duration)",
      impl: ([patRaw, kRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const k = requireSafeInt(kRaw as number, "k");
        if (pat.length === 0) return Object.freeze([]);
        const shift = ((k % pat.length) + pat.length) % pat.length;
        const out: Segment[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(1);
          out.push(pat[(i + shift) % pat.length]!);
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.reverse",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Retrograde pattern (preserving each segment's value and duration)",
      impl: ([patRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const out: Segment[] = [];
        for (let i = pat.length - 1; i >= 0; i--) {
          ctx.burnFuel(1);
          ctx.alloc(1);
          out.push(pat[i]!);
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.transpose",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "shift", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Transpose note steps by shift, leaving rests unchanged",
      impl: ([patRaw, shiftRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const shift = requireSafeInt(shiftRaw as number, "shift");
        const out: Segment[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i]!;
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          const nextVal = v.kind === "note" ? mkEventVal("note", requireSafeInt(v.step + shift, "step"), v.value) : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: nextVal, duration: freezeRec({ n: dur.n, d: dur.d }) }));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.invert",
      library: "std.pattern",
      version: "1",
      params: [{ name: "pat", type: typeList(TYPE_SEGMENT) }, { name: "axis", type: TYPE_NUM }],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Invert note steps around axis (2 * axis - step), leaving rests unchanged",
      impl: ([patRaw, axisRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const axis = requireSafeInt(axisRaw as number, "axis");
        const out: Segment[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i]!;
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          const nextVal = v.kind === "note" ? mkEventVal("note", requireSafeInt(2 * axis - v.step, "step"), v.value) : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: nextVal, duration: freezeRec({ n: dur.n, d: dur.d }) }));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.euclid",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "hits", type: TYPE_NUM },
        { name: "steps", type: TYPE_NUM },
        { name: "total", type: TYPE_RAT },
        { name: "pitches", type: typeList(TYPE_NUM) },
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Euclidean rhythm pattern of segments over total duration (hits == pitches.length; hits == 0 => all rests)",
      impl: ([hitsRaw, stepsRaw, totalRaw, pitchesRaw], ctx) => {
        const hits = requireSafeInt(hitsRaw as number, "hits");
        const steps = requireSafeInt(stepsRaw as number, "steps");
        const total = assertPositiveRat(totalRaw, () => ctx.burnFuel(1));
        const pitches = pitchesRaw as readonly number[];
        if (steps <= 0 || steps > ctx.limits.maxListLength) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid steps must be in [1, ${ctx.limits.maxListLength}], got ${steps}`);
        }
        if (hits < 0 || hits > steps) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid requires 0 <= hits <= steps (${hits} vs ${steps})`);
        }
        if (pitches.length !== hits) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.euclid requires pitches.length (${pitches.length}) == hits (${hits})`);
        }
        const stepDur = mulRat(total, makeRat(1, steps, () => ctx.burnFuel(1)), () => ctx.burnFuel(1));
        const out: Segment[] = [];
        let pitchIdx = 0;
        for (let i = 0; i < steps; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const b0 = Math.floor((i * hits) / steps);
          const b1 = Math.floor(((i + 1) * hits) / steps);
          const isHit = hits > 0 && b1 > b0;
          const val = isHit
            ? mkEventVal("note", requireSafeInt(pitches[pitchIdx++]!, "pitch"), 1)
            : mkEventVal("rest", 0, 0);
          out.push(freezeRec({ value: val, duration: freezeRec({ n: stepDur.n, d: stepDur.d }) }));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.query_window",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "events", type: typeList(TYPE_TIMED_EVENT) },
        { name: "start", type: TYPE_RAT },
        { name: "end", type: TYPE_RAT },
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Query events overlapping half-open window [start, end), clipping to window bounds",
      impl: ([eventsRaw, startRaw, endRaw], ctx) => {
        const events = eventsRaw as readonly TimedEvent[];
        const wStart = assertCanonicalRat(startRaw, () => ctx.burnFuel(1));
        const wEnd = assertCanonicalRat(endRaw, () => ctx.burnFuel(1));
        if (cmpRat(wStart, wEnd) >= 0) return Object.freeze([]);
        const out: TimedEvent[] = [];
        for (let i = 0; i < events.length; i++) {
          ctx.burnFuel(1);
          const ev = events[i]!;
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          const evEnd = addRat(onset, dur, () => ctx.burnFuel(1));
          if (cmpRat(evEnd, wStart) <= 0 || cmpRat(onset, wEnd) >= 0) continue;
          const clippedStart = cmpRat(onset, wStart) >= 0 ? onset : wStart;
          const clippedEnd = cmpRat(evEnd, wEnd) <= 0 ? evEnd : wEnd;
          const clippedDur = subRat(clippedEnd, clippedStart, () => ctx.burnFuel(1));
          if (clippedDur.n <= 0) continue;
          ctx.alloc(2);
          out.push(mkTimedEvent(clippedStart, clippedDur, mkEventVal(ev.value.kind, ev.value.step, ev.value.value)));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.stack",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "a", type: typeList(TYPE_TIMED_EVENT) },
        { name: "b", type: typeList(TYPE_TIMED_EVENT) },
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Merge two timed event traces sorted by exact rational onset",
      impl: ([aRaw, bRaw], ctx) => {
        const a = aRaw as readonly TimedEvent[];
        const b = bRaw as readonly TimedEvent[];
        if (a.length + b.length > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `pattern.stack output (${a.length + b.length}) exceeds maxListLength`);
        }
        const merged = [...a, ...b].map((ev) => {
          ctx.burnFuel(1);
          ctx.alloc(1);
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          return mkTimedEvent(onset, dur, mkEventVal(ev.value.kind, ev.value.step, ev.value.value));
        });
        merged.sort((x, y) => {
          ctx.burnFuel(1);
          return cmpRat(x.onset, y.onset);
        });
        return Object.freeze(merged as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.with_pitches",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "pat", type: typeList(TYPE_SEGMENT) },
        { name: "pitches", type: typeList(TYPE_NUM) },
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Replace note steps in order with pitches, leaving rests and durations unchanged",
      impl: ([patRaw, pitchesRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const pitches = pitchesRaw as readonly number[];
        let pIdx = 0;
        const out: Segment[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i]!;
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const v = seg.value;
          if (v.kind === "note") {
            if (pIdx >= pitches.length) {
              throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.with_pitches: expected more pitches than ${pitches.length}`);
            }
            const nextStep = requireSafeInt(pitches[pIdx++]!, "pitch");
            out.push(freezeRec({ value: mkEventVal("note", nextStep, v.value), duration: freezeRec({ n: dur.n, d: dur.d }) }));
          } else {
            out.push(freezeRec({ value: mkEventVal("rest", 0, 0), duration: freezeRec({ n: dur.n, d: dur.d }) }));
          }
        }
        if (pIdx !== pitches.length) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.with_pitches: expected ${pIdx} pitches for note segments, got ${pitches.length}`);
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.scale_time",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "pat", type: typeList(TYPE_SEGMENT) },
        { name: "factor", type: TYPE_RAT },
      ],
      returnType: typeList(TYPE_SEGMENT),
      summary: "Scale every segment duration by strictly positive rational factor (augmentation/diminution)",
      impl: ([patRaw, factorRaw], ctx) => {
        const pat = patRaw as readonly Segment[];
        const factor = assertPositiveRat(factorRaw, () => ctx.burnFuel(1));
        const out: Segment[] = [];
        for (let i = 0; i < pat.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          const seg = pat[i]!;
          const dur = assertPositiveRat(seg.duration, () => ctx.burnFuel(1));
          const scaled = mulRat(dur, factor, () => ctx.burnFuel(1));
          const val = mkEventVal(seg.value.kind, seg.value.step, seg.value.value);
          out.push(freezeRec({ value: val, duration: freezeRec({ n: scaled.n, d: scaled.d }) }));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.canon",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "events", type: typeList(TYPE_TIMED_EVENT) },
        { name: "shift", type: TYPE_NUM },
        { name: "delay", type: TYPE_RAT },
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Merge events with a transposed (+shift) and delayed (+delay) canonical voice sorted by onset",
      impl: ([eventsRaw, shiftRaw, delayRaw], ctx) => {
        const events = eventsRaw as readonly TimedEvent[];
        const shift = requireSafeInt(shiftRaw as number, "shift");
        const delay = assertCanonicalRat(delayRaw, () => ctx.burnFuel(1));
        if (events.length * 2 > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", `pattern.canon output (${events.length * 2}) exceeds maxListLength`);
        }
        const merged: TimedEvent[] = [];
        for (let i = 0; i < events.length; i++) {
          ctx.burnFuel(2);
          ctx.alloc(4);
          const ev = events[i]!;
          const onset = assertCanonicalRat(ev.onset, () => ctx.burnFuel(1));
          const dur = assertPositiveRat(ev.duration, () => ctx.burnFuel(1));
          const val = mkEventVal(ev.value.kind, ev.value.step, ev.value.value);
          merged.push(mkTimedEvent(onset, dur, val));
          const shiftedOnset = addRat(onset, delay, () => ctx.burnFuel(1));
          const shiftedVal =
            val.kind === "note"
              ? mkEventVal("note", requireSafeInt(val.step + shift, "step"), val.value)
              : mkEventVal("rest", 0, 0);
          merged.push(mkTimedEvent(shiftedOnset, dur, shiftedVal));
        }
        merged.sort((x, y) => {
          ctx.burnFuel(1);
          return cmpRat(x.onset, y.onset);
        });
        return Object.freeze(merged as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.chord",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "steps", type: typeList(TYPE_NUM) },
        { name: "duration", type: TYPE_RAT },
        { name: "velocity", type: TYPE_NUM },
      ],
      returnType: typeList(TYPE_TIMED_EVENT),
      summary: "Construct simultaneous chord TimedEvents at onset 0/1",
      impl: ([stepsRaw, durRaw, velRaw], ctx) => {
        const steps = stepsRaw as readonly number[];
        const dur = assertPositiveRat(durRaw, () => ctx.burnFuel(1));
        const vel = velRaw as number;
        if (!Number.isFinite(vel) || vel < 0 || vel > 1) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.chord velocity must be in [0, 1], got ${vel}`);
        }
        if (steps.length > ctx.limits.maxListLength) {
          throw new DataBoundaryError("LIST_TOO_LONG", "pattern.chord exceeds maxListLength");
        }
        const onset0: RatValue = { n: 0, d: 1 };
        const out: TimedEvent[] = [];
        for (let i = 0; i < steps.length; i++) {
          ctx.burnFuel(1);
          ctx.alloc(2);
          out.push(mkTimedEvent(onset0, dur, mkEventVal("note", requireSafeInt(steps[i]!, "step"), vel)));
        }
        return Object.freeze(out as unknown as SimonValue[]);
      },
    },
    {
      name: "pattern.track",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "name", type: TYPE_TEXT },
        { name: "instrument", type: TYPE_TEXT },
        { name: "tuning", type: TYPE_TEXT },
        { name: "events", type: typeList(TYPE_TIMED_EVENT) },
      ],
      returnType: TYPE_TRACK,
      summary: "Tag a TimedEvent trace with track name, waveform ('sine'|'triangle'|'square'|'sawtooth'|'noise'), and explicit tuning",
      impl: ([nameRaw, instRaw, tuningRaw, eventsRaw], ctx) => {
        const name = nameRaw as string;
        const instrument = instRaw as string;
        const tuning = tuningRaw as string;
        if (!ALLOWED_INSTRUMENTS.has(instrument)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `Unsupported instrument '${instrument}'; expected sine|triangle|square|sawtooth|noise`);
        }
        if (tuning.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "pattern.track requires explicit non-empty tuning");
        }
        const events = eventsRaw as readonly TimedEvent[];
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, events.length));
        return freezeRec({ name, instrument, tuning, events }) as unknown as SimonValue;
      },
    },
    {
      name: "pattern.arrange",
      library: "std.pattern",
      version: "1",
      params: [
        { name: "tempo_bpm", type: TYPE_NUM },
        { name: "tracks", type: typeList(TYPE_TRACK) },
      ],
      returnType: TYPE_SCORE,
      summary: "Combine 1..4 tracks into a tagged musical_pattern score at explicit tempo_bpm",
      impl: ([tempoRaw, tracksRaw], ctx) => {
        const tempo = tempoRaw as number;
        if (!Number.isFinite(tempo) || tempo <= 0 || tempo > 600) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.arrange tempo_bpm must be in (0, 600], got ${tempo}`);
        }
        const tracks = tracksRaw as readonly { readonly tuning: string; readonly events: readonly unknown[] }[];
        if (tracks.length === 0 || tracks.length > 4) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `pattern.arrange requires 1..4 tracks, got ${tracks.length}`);
        }
        let total = 0;
        for (const tr of tracks) {
          total += tr.events.length;
          if (total > 512) {
            throw new DataBoundaryError("LIST_TOO_LONG", "pattern.arrange total events across tracks exceeds 512");
          }
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, tracks.length));
        return freezeRec({
          kind: "musical_pattern",
          tempo,
          tuning: tracks[0]!.tuning,
          tracks,
        }) as unknown as SimonValue;
      },
    },
  ],
};
