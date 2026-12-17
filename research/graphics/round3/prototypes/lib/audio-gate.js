/*
 * audio-gate.js — SIMON-GRAPHICS-003 audio opt-in gate
 * (research prototype, zero dependencies).
 *
 * Audio never happens by accident:
 *   - initial state is 'muted'; NO audio engine exists until the user opts in
 *     through a real trusted gesture (enable(gestureEvent) requires
 *     event.isTrusted === true; synthetic events are refused);
 *   - the engine is created by an injected factory, exactly once per enabled
 *     cycle, and disposed on disable()/dispose() (stopAll + dispose);
 *   - note scheduling is bounded: maxNotes per session, maxNotesPerTick per
 *     clock tick; muted/disabled states schedule nothing;
 *   - the shared clock is the only time source: notes are scheduled from
 *     pattern onsets crossing the tick window; cancellation stops all sound.
 *
 * The engine contract (demo implements it over Web Audio; tests use a spy):
 *   { scheduleNote({ hz, at: {n,d}, duration: {n,d}, gain }), stopAll(), dispose() }
 */

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export function createAudioGate(options) {
  const o = options || {};
  if (typeof o.createEngine !== 'function') return err('AUDIO_NO_FACTORY');
  const maxNotes = o.maxNotes === undefined ? 256 : o.maxNotes;
  const maxNotesPerTick = o.maxNotesPerTick === undefined ? 16 : o.maxNotesPerTick;
  if (!Number.isSafeInteger(maxNotes) || maxNotes < 1) return err('AUDIO_MAX_NOTES');
  if (!Number.isSafeInteger(maxNotesPerTick) || maxNotesPerTick < 1) return err('AUDIO_MAX_PER_TICK');

  let state = 'muted'; // muted | enabled | disposed
  let engine = null;
  let factoryCalls = 0;
  let notesScheduled = 0;
  let clockHandle = null;
  let clockRef = null;

  function scheduleOnset(onset, note) {
    if (state !== 'enabled' || !engine) return { ok: false, error: { code: 'AUDIO_NOT_ENABLED' } };
    if (notesScheduled >= maxNotes) return { ok: false, error: { code: 'AUDIO_NOTE_BUDGET' } };
    if (!note || typeof note !== 'object') return err('AUDIO_NOTE_SHAPE');
    if (typeof note.hz !== 'number' || !Number.isFinite(note.hz) || note.hz <= 0 || note.hz > 20000) {
      return err('AUDIO_HZ_INVALID');
    }
    engine.scheduleNote({ hz: note.hz, at: onset, duration: note.duration, gain: note.gain });
    notesScheduled += 1;
    return { ok: true, notesScheduled };
  }

  return {
    state: () => state,
    factoryCalls: () => factoryCalls,
    notesScheduled: () => notesScheduled,

    /* enable(gestureEvent): the ONLY way out of 'muted'. */
    enable(gestureEvent) {
      if (state === 'disposed') return err('AUDIO_DISPOSED');
      if (state === 'enabled') return { ok: true, state, alreadyEnabled: true };
      if (!gestureEvent || gestureEvent.isTrusted !== true) return err('AUDIO_GESTURE_NOT_TRUSTED');
      factoryCalls += 1;
      try {
        engine = o.createEngine();
      } catch (e) {
        engine = null;
        return err('AUDIO_ENGINE_FACTORY_FAILED');
      }
      if (!engine || typeof engine.scheduleNote !== 'function' || typeof engine.dispose !== 'function') {
        engine = null;
        return err('AUDIO_ENGINE_SHAPE');
      }
      state = 'enabled';
      return { ok: true, state };
    },

    /* disable(): stop all sound, dispose the engine, back to muted. */
    disable() {
      if (state === 'disposed') return err('AUDIO_DISPOSED');
      if (state === 'muted') return { ok: true, state };
      try { engine.stopAll && engine.stopAll(); } catch (e) { /* never throw */ }
      try { engine.dispose(); } catch (e) { /* never throw */ }
      engine = null;
      state = 'muted';
      return { ok: true, state };
    },

    /*
     * attachClock(clock, noteMapper): subscribe to a shared clock; for every
     * tick, noteMapper(frame) returns at most maxNotesPerTick onset notes to
     * schedule. noteMapper errors are isolated (tick dropped, never fatal).
     */
    attachClock(clock, noteMapper) {
      if (!clock || typeof clock.attach !== 'function') return err('AUDIO_CLOCK_SHAPE');
      if (typeof noteMapper !== 'function') return err('AUDIO_MAPPER_SHAPE');
      if (clockHandle) return err('AUDIO_ALREADY_ATTACHED');
      const res = clock.attach({
        id: 'audio-gate',
        onFrame(frame) {
          if (state !== 'enabled' || !engine) return;
          let notes;
          try {
            notes = noteMapper(frame) || [];
          } catch (e) {
            return; // mapper errors are isolated
          }
          if (!Array.isArray(notes)) return;
          for (const n of notes.slice(0, maxNotesPerTick)) {
            const res2 = scheduleOnset(frame.t, n);
            if (!res2.ok && res2.error.code === 'AUDIO_NOTE_BUDGET') break;
          }
        },
        onState(s) {
          if (!engine) return;
          if (s === 'cancelled' || s === 'finished') {
            try { engine.stopAll(); } catch (e) { /* never throw */ }
          }
        },
      });
      if (!res.ok) return res;
      clockHandle = res.handle;
      clockRef = clock;
      return { ok: true };
    },

    detachClock() {
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
        clockRef = null;
      }
      return { ok: true };
    },

    dispose() {
      if (state === 'disposed') return { ok: true, alreadyDisposed: true };
      if (engine) {
        try { engine.stopAll && engine.stopAll(); } catch (e) { /* never throw */ }
        try { engine.dispose(); } catch (e) { /* never throw */ }
        engine = null;
      }
      if (clockHandle) {
        clockHandle.detach();
        clockHandle = null;
      }
      state = 'disposed';
      return { ok: true };
    },
  };
}
