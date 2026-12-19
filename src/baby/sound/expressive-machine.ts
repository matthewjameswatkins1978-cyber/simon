/**
 * The Expressive Machine — SIMON-BABY-MIDI2-001 §7 demonstration.
 * An original musical piece exercising the full expressive event model:
 * expressive lead with per-note pitch bend and articulation, independently
 * articulated polyphonic chords, microtonal pitch movement, dynamic bass,
 * drum-machine groove, and per-note modulation. Pure data construction.
 */
import { makeRat, type RatValue } from "../../core/rational.js";
import {
  makeNoteEvent, makeControlEvent, sortExpressiveEvents,
  type ExpressiveEvent,
} from "./expressive.js";
import { BabySoundError } from "./presets.js";

const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

export const EXPRESSIVE_MACHINE_BPM = 108;
export const EXPRESSIVE_MACHINE_SEED = 2026;
export const EXPRESSIVE_MACHINE_TUNING = "12-edo";

export interface ExpressiveMachinePiece {
  readonly id: string;
  readonly tempoBpm: RatValue;
  readonly tuning: string;
  readonly events: readonly ExpressiveEvent[];
  readonly totalBeats: RatValue;
  readonly description: string;
}

/**
 * 8 bars @108bpm. A (1-4): groove + bass + chords. B (5-8): lead with
 * microtonal bends + chord articulation variation + dynamic bass.
 */
export function buildExpressiveMachine(): ExpressiveMachinePiece {
  const events: ExpressiveEvent[] = [];
  const bpm = EXPRESSIVE_MACHINE_BPM;
  const spb = 60 / bpm; // seconds per beat (for reference)

  // --- Drums: kick/snare/hat groove (16th grid) ---
  for (let bar = 0; bar < 8; bar++) {
    const barStart = rat(bar * 4, 1);
    for (let step = 0; step < 16; step++) {
      const onset = rat(bar * 4 * 16 + step, 16); // 16th grid
      // Kick on 1 and 3
      if (step % 8 === 0) {
        events.push(makeNoteEvent({
          onset, duration: rat(1, 8), note: 36,
          velocity: 0xE000, releaseVelocity: 0,
          articulation: "percussive", channel: 9,
        }));
      }
      // Snare on 2 and 4
      if (step % 8 === 4) {
        events.push(makeNoteEvent({
          onset, duration: rat(1, 8), note: 38,
          velocity: 0xD000, releaseVelocity: 0x2000,
          articulation: "percussive", channel: 9,
        }));
      }
      // Hat on offbeats with swing feel (velocity varies)
      if (step % 2 === 1) {
        events.push(makeNoteEvent({
          onset, duration: rat(1, 16), note: 42,
          velocity: step % 4 === 1 ? 0x6000 : 0x4000,
          releaseVelocity: 0,
          articulation: "percussive", channel: 9,
        }));
      }
    }
  }

  // --- Bass: dynamic line with expression ---
  // Am7 → Dm7 → G7 → Cmaj7 progression (2 bars each)
  const bassNotes = [
    { bar: 0, step: 0, note: 45, vel: 0xC000, bend: 0x80000000 },  // A2
    { bar: 0, step: 6, note: 45, vel: 0xA000, bend: 0x80000000 },
    { bar: 0, step: 10, note: 48, vel: 0xB000, bend: 0x81000000 }, // C3 (slight bend up)
    { bar: 1, step: 0, note: 50, vel: 0xC000, bend: 0x80000000 },  // D3
    { bar: 1, step: 6, note: 50, vel: 0xA000, bend: 0x80000000 },
    { bar: 1, step: 10, note: 53, vel: 0xB000, bend: 0x7F000000 }, // F3 (slight bend down)
    { bar: 2, step: 0, note: 43, vel: 0xC000, bend: 0x80000000 },  // G2
    { bar: 2, step: 6, note: 43, vel: 0xA000, bend: 0x80000000 },
    { bar: 2, step: 10, note: 47, vel: 0xB000, bend: 0x82000000 }, // B2 (bend up)
    { bar: 3, step: 0, note: 48, vel: 0xC000, bend: 0x80000000 },  // C3
    { bar: 3, step: 6, note: 48, vel: 0xA000, bend: 0x80000000 },
    { bar: 3, step: 10, note: 55, vel: 0xB000, bend: 0x7E000000 }, // G3 (bend down)
  ];
  for (const b of bassNotes) {
    events.push(makeNoteEvent({
      onset: rat(b.bar * 4 * 16 + b.step, 16),
      duration: rat(3, 16),
      note: b.note,
      velocity: b.vel,
      releaseVelocity: 0x1000,
      pitchBend: b.bend,
      articulation: b.step === 0 ? "accent" : "legato",
      channel: 0,
      expression: 0x80000000,
    }));
  }

  // --- Chords: independently articulated polyphonic chords ---
  // Each chord: 3 voices with different articulations and release velocities
  const chordDefs = [
    { bar: 0, pcs: [57, 60, 64], artic: ["legato", "tenuto", "staccato"] as const }, // Am
    { bar: 1, pcs: [50, 53, 57], artic: ["marcato", "legato", "portato"] as const },  // Dm
    { bar: 2, pcs: [55, 59, 62], artic: ["staccato", "accent", "legato"] as const },   // G
    { bar: 3, pcs: [48, 52, 55], artic: ["legato", "legato", "tenuto"] as const },     // C
    // B section: 19-EDO microtonal chords (cents offsets)
    { bar: 4, pcs: [57, 60, 64], artic: ["vibrato", "legato", "tremolo"] as const, cents: [0, -25, 15] },
    { bar: 5, pcs: [50, 53, 57], artic: ["legato", "bend", "legato"] as const, cents: [10, -15, 0] },
    { bar: 6, pcs: [55, 59, 62], artic: ["tremolo", "legato", "vibrato"] as const, cents: [-20, 0, 25] },
    { bar: 7, pcs: [48, 52, 55], artic: ["legato", "legato", "legato"] as const, cents: [0, 0, 0] },
  ];
  for (const ch of chordDefs) {
    const onset = rat(ch.bar * 4, 1);
    for (let v = 0; v < ch.pcs.length; v++) {
      events.push(makeNoteEvent({
        onset, duration: rat(7, 2), note: ch.pcs[v]!,
        velocity: 0x8000 + v * 0x1000,
        releaseVelocity: v === 0 ? 0x3000 : 0x1000,
        articulation: ch.artic[v]!,
        tuningCents: ch.cents?.[v] ?? 0,
        channel: 1,
        expression: 0x80000000 + v * 0x1000000,
        order: v,
      }));
    }
  }

  // --- Lead: microtonal pitch movement in B section (bars 5-8) ---
  const leadPhrase = [
    { bar: 4, step: 0, note: 72, bend: 0x80000000, vel: 0xC000, artic: "legato" as const },
    { bar: 4, step: 4, note: 74, bend: 0x83000000, vel: 0xB000, artic: "bend" as const }, // microtonal up
    { bar: 4, step: 8, note: 76, bend: 0x7D000000, vel: 0xA000, artic: "vibrato" as const }, // microtonal down
    { bar: 4, step: 12, note: 72, bend: 0x80000000, vel: 0xC000, artic: "staccato" as const },
    { bar: 5, step: 0, note: 71, bend: 0x82000000, vel: 0xB000, artic: "bend" as const },
    { bar: 5, step: 6, note: 74, bend: 0x7E000000, vel: 0xA000, artic: "vibrato" as const },
    { bar: 5, step: 12, note: 72, bend: 0x80000000, vel: 0xC000, artic: "marcato" as const },
    { bar: 6, step: 0, note: 76, bend: 0x81000000, vel: 0xD000, artic: "accent" as const },
    { bar: 6, step: 4, note: 74, bend: 0x7F000000, vel: 0xB000, artic: "bend" as const },
    { bar: 6, step: 8, note: 72, bend: 0x80000000, vel: 0xA000, artic: "legato" as const },
    { bar: 7, step: 0, note: 67, bend: 0x80000000, vel: 0xC000, artic: "tenuto" as const },
    { bar: 7, step: 8, note: 72, bend: 0x80000000, vel: 0xE000, artic: "sfz" as const },
  ];
  for (const l of leadPhrase) {
    events.push(makeNoteEvent({
      onset: rat(l.bar * 4 * 16 + l.step, 16),
      duration: rat(l.step === 12 || l.step === 8 ? 2 : 3, 16),
      note: l.note,
      velocity: l.vel,
      releaseVelocity: 0x2000,
      pitchBend: l.bend,
      articulation: l.artic,
      channel: 2,
      expression: 0x90000000,
    }));
  }

  // --- Per-note modulation: expression curves ---
  // CC 74 (brightness) sweeping across bars 5-8
  for (let bar = 4; bar < 8; bar++) {
    for (let q = 0; q < 4; q++) {
      const value = Math.floor(0x40000000 + (bar - 4) * 0x10000000 + q * 0x04000000);
      events.push(makeControlEvent({
        onset: rat(bar * 4 + q, 1),
        controller: 74,
        value: Math.min(0xFFFFFFFF, value),
        channel: 2,
        order: 100,
      }));
    }
  }

  // Apply groove push (quarter-beat offsets from applyGroove convention):
  // bars 1-4: +1/80, bars 5-6: +1/30, bars 7-8: +1/60
  const pushForBar = (bar: number): RatValue => {
    if (bar < 4) return rat(1, 80);
    if (bar < 6) return rat(1, 30);
    return rat(1, 60);
  };
  const pushedEvents = events.map((e) => {
    const beat = e.onset.n / e.onset.d;
    const bar = Math.floor(beat / 4);
    const push = pushForBar(bar);
    const newOnset = makeRat(e.onset.n * push.d + push.n * e.onset.d, e.onset.d * push.d, undefined, "DIVISION_BY_ZERO");
    return { ...e, onset: newOnset };
  });
  return {
    id: "the_expressive_machine",
    tempoBpm: rat(bpm, 1),
    tuning: EXPRESSIVE_MACHINE_TUNING,
    events: sortExpressiveEvents(pushedEvents),
    totalBeats: rat(32, 1),
    description: "8-bar expressive demonstration: articulated chords, microtonal lead, dynamic bass, per-note modulation, groove push applied",
  };
}

/** Render-ready score wrapper for the existing renderer. */
export function expressiveMachineScore(): {
  score: {
    id: string; tempoBpm: RatValue; tuning: string;
    pattern: { id: string; bars: number; stepsPerBar: number; subdivisionBeats: RatValue; swing: number; seed: number; tracks: [] };
    events: { trackId: string; presetId: string; kind: "drums" | "synth"; onset: RatValue; duration: RatValue; step: number; velocity: number; accent: boolean; ratchet: number; channel: number }[];
    totalBeats: RatValue;
  };
} {
  const piece = buildExpressiveMachine();
  // Map expressive events to the renderer's BabyEvent shape.
  const channelToTrack: Record<number, string> = { 0: "bass", 1: "keys", 2: "lead", 9: "drums" };
  const channelToPreset: Record<number, string> = { 0: "bass_finger_pluck", 1: "keys_tine_fm", 2: "lead_saw_cry", 9: "drum_kick" };
  const events = piece.events
    .filter((e) => e.kind === "note")
    .map((e) => ({
      trackId: channelToTrack[e.channel] ?? "lead",
      presetId: channelToPreset[e.channel] ?? "lead_saw_cry",
      kind: (e.channel === 9 ? "drums" : "synth") as "drums" | "synth",
      onset: e.onset,
      duration: e.duration,
      step: e.note,
      velocity: e.velocity / 0xFFFF,
      accent: e.articulation === "accent" || e.articulation === "sfz",
      ratchet: 1,
      channel: e.channel,
    }));
  return {
    score: {
      id: piece.id,
      tempoBpm: piece.tempoBpm,
      tuning: piece.tuning,
      pattern: { id: piece.id, bars: 8, stepsPerBar: 16, subdivisionBeats: rat(1, 4), swing: 0, seed: EXPRESSIVE_MACHINE_SEED, tracks: [] },
      events,
      totalBeats: piece.totalBeats,
    },
  };
}


/**
 * Rich fold export for Graphics visualisation (MIDI2-001 §7 cross-lane).
 * Extends the basic velocity/accent fold with bends and articulations.
 */
export interface ExpressiveFoldExport {
  readonly id: string;
  readonly tempoBpm: { readonly n: number; readonly d: number };
  readonly totalBeats: { readonly n: number; readonly d: number };
  readonly velocity: readonly { readonly beat: { readonly n: number; readonly d: number }; readonly value: number }[];
  readonly accent: readonly { readonly beat: { readonly n: number; readonly d: number }; readonly value: number }[];
  readonly bends: readonly { readonly beat: { readonly n: number; readonly d: number }; readonly semitones: number }[];
  readonly articulations: readonly { readonly beat: { readonly n: number; readonly d: number }; readonly kind: string }[];
  readonly groove: readonly { readonly fromBar: number; readonly toBar: number; readonly push: string }[];
}

export function expressiveMachineFold(): ExpressiveFoldExport {
  const piece = buildExpressiveMachine();
  const velocity: { beat: { n: number; d: number }; value: number }[] = [];
  const accent: { beat: { n: number; d: number }; value: number }[] = [];
  const bends: { beat: { n: number; d: number }; semitones: number }[] = [];
  const articulations: { beat: { n: number; d: number }; kind: string }[] = [];
  for (const e of piece.events) {
    if (e.kind !== "note") continue;
    const beat = { n: e.onset.n, d: e.onset.d };
    velocity.push({ beat, value: e.velocity / 0xFFFF });
    if (e.articulation === "accent" || e.articulation === "sfz" || e.articulation === "marcato") {
      accent.push({ beat, value: 1 });
    }
    // Pitch bend: convert 32-bit center-based to semitones
    if (e.pitchBend !== 0x80000000) {
      const offset = (e.pitchBend - 0x80000000) / 0x80000000; // -1..1
      const semitones = offset * 2; // ±2 semitones max
      bends.push({ beat, semitones: Math.round(semitones * 100) / 100 });
    }
    // Microtonal tuning as semitone offset
    if (e.tuningCents !== 0) {
      bends.push({ beat, semitones: Math.round((e.tuningCents / 100) * 100) / 100 });
    }
    articulations.push({ beat, kind: e.articulation });
  }
  return {
    id: piece.id,
    tempoBpm: { n: piece.tempoBpm.n, d: piece.tempoBpm.d },
    totalBeats: { n: piece.totalBeats.n, d: piece.totalBeats.d },
    velocity,
    accent,
    bends,
    articulations,
    groove: [
      { fromBar: 1, toBar: 4, push: "1/80" },
      { fromBar: 5, toBar: 6, push: "1/30" },
      { fromBar: 7, toBar: 8, push: "1/60" },
    ],
  };
}
