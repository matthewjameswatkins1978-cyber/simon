import { RatValue } from "../../src/core/rational.js";
import { ClockAttachment, ClockFrame, SharedClock } from "./shared-clock.js";

export type AudioGateState = "muted" | "enabled" | "disposed";

export interface AudioNoteSpec {
  readonly hz: number;
  readonly duration: RatValue;
  readonly gain: number;
}

export interface AudioEngineLike {
  scheduleNote(note: { readonly hz: number; readonly at: RatValue; readonly duration: RatValue; readonly gain: number }): void;
  stopAll?: () => void;
  dispose(): void;
}

export type AudioGateResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

export interface AudioGate {
  readonly state: () => AudioGateState;
  readonly factoryCalls: () => number;
  readonly notesScheduled: () => number;
  readonly enable: (gestureEvent: { readonly isTrusted?: boolean } | null | undefined) => AudioGateResult<{ readonly state: AudioGateState; readonly alreadyEnabled?: boolean }>;
  readonly disable: () => AudioGateResult<{ readonly state: AudioGateState }>;
  readonly attachClock: (clock: SharedClock, noteMapper: (frame: ClockFrame) => readonly AudioNoteSpec[]) => { readonly ok: true } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };
  readonly detachClock: () => { readonly ok: true };
  readonly dispose: () => { readonly ok: true; readonly alreadyDisposed?: boolean };
}

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function createAudioGate(options: {
  readonly createEngine: () => AudioEngineLike;
  readonly maxNotes?: number;
  readonly maxNotesPerTick?: number;
}): AudioGateResult<{ readonly gate: AudioGate }> {
  if (!options || typeof options.createEngine !== "function") return err("AUDIO_NO_FACTORY");
  const maxNotes = options.maxNotes === undefined ? 256 : options.maxNotes;
  const maxNotesPerTick = options.maxNotesPerTick === undefined ? 16 : options.maxNotesPerTick;
  if (!Number.isSafeInteger(maxNotes) || maxNotes < 1) return err("AUDIO_MAX_NOTES");
  if (!Number.isSafeInteger(maxNotesPerTick) || maxNotesPerTick < 1) return err("AUDIO_MAX_PER_TICK");

  let state: AudioGateState = "muted";
  let engine: AudioEngineLike | null = null;
  let factoryCalls = 0;
  let notesScheduled = 0;
  let clockHandle: ClockAttachment | null = null;

  function scheduleOnset(onset: RatValue, note: AudioNoteSpec): AudioGateResult<{ readonly notesScheduled: number }> {
    if (state !== "enabled" || !engine) return err("AUDIO_NOT_ENABLED");
    if (notesScheduled >= maxNotes) return err("AUDIO_NOTE_BUDGET");
    if (!note || typeof note !== "object") return err("AUDIO_NOTE_SHAPE");
    if (typeof note.hz !== "number" || !Number.isFinite(note.hz) || note.hz <= 0 || note.hz > 20000) {
      return err("AUDIO_HZ_INVALID");
    }
    engine.scheduleNote({ hz: note.hz, at: onset, duration: note.duration, gain: note.gain });
    notesScheduled += 1;
    return { ok: true, notesScheduled };
  }

  const gate: AudioGate = {
    state: () => state,
    factoryCalls: () => factoryCalls,
    notesScheduled: () => notesScheduled,

    enable(gestureEvent) {
      if (state === "disposed") return err("AUDIO_DISPOSED");
      if (state === "enabled") return { ok: true, state, alreadyEnabled: true };
      if (!gestureEvent || gestureEvent.isTrusted !== true) return err("AUDIO_GESTURE_NOT_TRUSTED");
      factoryCalls += 1;
      try {
        engine = options.createEngine();
      } catch {
        engine = null;
        return err("AUDIO_ENGINE_FACTORY_FAILED");
      }
      if (!engine || typeof engine.scheduleNote !== "function" || typeof engine.dispose !== "function") {
        engine = null;
        return err("AUDIO_ENGINE_SHAPE");
      }
      state = "enabled";
      return { ok: true, state };
    },

    disable() {
      if (state === "disposed") return err("AUDIO_DISPOSED");
      if (state === "muted") return { ok: true, state };
      try {
        engine?.stopAll?.();
      } catch {
        // never throw
      }
      try {
        engine?.dispose();
      } catch {
        // never throw
      }
      engine = null;
      state = "muted";
      return { ok: true, state };
    },

    attachClock(clock, noteMapper) {
      if (!clock || typeof clock.attach !== "function") return err("AUDIO_CLOCK_SHAPE");
      if (typeof noteMapper !== "function") return err("AUDIO_MAPPER_SHAPE");
      if (clockHandle) return err("AUDIO_ALREADY_ATTACHED");
      const res = clock.attach({
        id: "audio-gate",
        onFrame(frame) {
          if (state !== "enabled" || !engine) return;
          let notes: readonly AudioNoteSpec[];
          try {
            notes = noteMapper(frame) ?? [];
          } catch {
            return;
          }
          if (!Array.isArray(notes)) return;
          for (const n of notes.slice(0, maxNotesPerTick)) {
            const sRes = scheduleOnset(frame.t, n);
            if (!sRes.ok && sRes.error.code === "AUDIO_NOTE_BUDGET") break;
          }
        },
        onState(s) {
          if (!engine) return;
          if (s === "cancelled" || s === "finished") {
            try {
              engine.stopAll?.();
            } catch {
              // never throw
            }
          }
        },
      });
      if (!res.ok) return res;
      clockHandle = res.handle;
      return { ok: true };
    },

    detachClock() {
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
      }
      return { ok: true as const };
    },

    dispose() {
      if (state === "disposed") return { ok: true as const, alreadyDisposed: true };
      if (engine) {
        try {
          engine.stopAll?.();
        } catch {
          // ignore
        }
        try {
          engine.dispose();
        } catch {
          // ignore
        }
        engine = null;
      }
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
      }
      state = "disposed";
      return { ok: true as const };
    },
  };

  return { ok: true, gate: Object.freeze(gate) };
}
