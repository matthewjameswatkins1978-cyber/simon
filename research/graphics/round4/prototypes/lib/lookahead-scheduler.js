/*
 * lookahead-scheduler.js — SIMON-GRAPHICS-004 bounded lookahead AV scheduler
 * (research prototype, zero dependencies).
 *
 * The scheduling problem (Chris Wilson, "A tale of two clocks", web.dev 2013):
 * the audio clock (AudioContext.currentTime) is the hardware clock; JS timers
 * jitter; so schedule audio events AHEAD OF TIME in audio-clock coordinates,
 * with a bounded lookahead window. This module makes that pattern exact:
 *
 *   - note onsets are exact rational BEATS; map-seconds come from an exact
 *     tempo map (tempo-map.js); audio-clock seconds enter only through the
 *     injected anchor and tick(audioNow) values (deterministic testability —
 *     no ambient clock, no background timers inside the scheduler);
 *   - one monotonic half-open window cursor [cursorBeat, windowToBeat): a note
 *     is scheduled EXACTLY ONCE no matter how ticks overlap;
 *   - everything is bounded: lookahead ∈ [0.02, 1.0] s, notes per tick, notes
 *     per session; the note stream is queried per window, never materialised;
 *   - transport: start/pause/resume/seek/stop. pause/seek/tempo-change
 *     CANCEL all scheduled-future sound (engine.stopAll()) and re-anchor at the
 *     current musical position; stop() leaves zero active engine nodes;
 *   - tempo changes are data: setTempoMap swaps the map and re-anchors; the
 *     musical position is preserved exactly (the audible seam is documented:
 *     already-sounding notes are cut).
 *
 * Engine contract (float64 at the audio boundary — where the measured
 * rational→float conversion error lives):
 *   scheduleNote({ hz, atBeat, atSeconds, duration, durationSeconds, gain })
 *   stopAll()  activeCount()
 * `atBeat`/`duration` are the exact rationals (carried for engines that map
 * musical time themselves, matching the exhibit AudioEngineLike contract);
 * `atSeconds`/`durationSeconds` are the converted absolute audio-clock times.
 */
import { createTempoMap } from './tempo-map.js';

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const LOOKAHEAD_MIN = 0.02;
const LOOKAHEAD_MAX = 1.0;
const MAX_NOTES_PER_TICK = 64;
const MAX_NOTES_PER_SESSION = 4096;
const RAT_SCALE = 1000000; // µs resolution when float seconds enter rational maths

const numToRat = (x) => ({ n: Math.round(x * RAT_SCALE), d: RAT_SCALE });

export function createLookaheadScheduler(options) {
  const o = options || {};
  if (typeof o.noteStream !== 'function') return err('SCHED_NO_STREAM');
  if (!o.engine || typeof o.engine.scheduleNote !== 'function' || typeof o.engine.stopAll !== 'function') {
    return err('SCHED_NO_ENGINE');
  }
  const initial = o.tempoMap || createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }]);
  const map0 = initial.map ? initial.map : initial;
  if (!map0 || typeof map0.beatToSeconds !== 'function') return err('SCHED_NO_TEMPO_MAP');
  const lookaheadSec = o.lookaheadSec === undefined ? 0.15 : o.lookaheadSec;
  if (!(typeof lookaheadSec === 'number' && lookaheadSec >= LOOKAHEAD_MIN && lookaheadSec <= LOOKAHEAD_MAX)) {
    return err('SCHED_LOOKAHEAD_RANGE');
  }
  const maxNotesPerTick = o.maxNotesPerTick === undefined ? MAX_NOTES_PER_TICK : o.maxNotesPerTick;
  if (!Number.isSafeInteger(maxNotesPerTick) || maxNotesPerTick < 1 || maxNotesPerTick > MAX_NOTES_PER_TICK) {
    return err('SCHED_PER_TICK_RANGE');
  }

  let state = 'idle'; // idle | running | paused | stopped
  let tempoMap = map0;
  let anchorBeat = null; // musical beat at anchorSec (audio-clock)
  let anchorSec = null;
  let anchorMapSec = null; // tempoMap.beatToSeconds(anchorBeat)
  let cursorBeat = null; // next beat to schedule (half-open window start)
  let sessionNotes = 0;

  function positionAt(audioNow) {
    // musical beat at an absolute audio-clock time (exact where inputs allow)
    const elapsed = numToRat(audioNow - anchorSec);
    const mapSecNow = { n: anchorMapSec.n * elapsed.d + elapsed.n * anchorMapSec.d, d: anchorMapSec.d * elapsed.d };
    const g = gcd(Math.abs(mapSecNow.n), Math.abs(mapSecNow.d)) || 1;
    return tempoMap.secondsToBeat({ n: mapSecNow.n / g, d: mapSecNow.d / g });
  }

  function gcd(a, b) {
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }

  function reanchor(beatPair, audioNow) {
    const b = tempoMap.beatToSeconds(beatPair);
    if (!b.ok) return b;
    anchorBeat = beatPair;
    anchorSec = audioNow;
    anchorMapSec = b.value;
    cursorBeat = beatPair;
    return { ok: true };
  }

  const api = {
    state: () => state,
    stats: () => ({ sessionNotes, cursorBeat, anchorBeat, anchorSec, lookaheadSec }),
    tempoMap: () => tempoMap,

    /* start(audioNowSec, anchorBeat?): begin a session anchored at the audio clock. */
    start(audioNowSec, beat) {
      if (state === 'running' || state === 'paused') return err('SCHED_ALREADY_ACTIVE');
      if (!Number.isFinite(audioNowSec)) return err('SCHED_CLOCK_INVALID');
      const b = beat === undefined ? { n: 0, d: 1 } : beat;
      const res = reanchor(b, audioNowSec);
      if (!res.ok) return res;
      sessionNotes = 0;
      state = 'running';
      return { ok: true, state };
    },

    /*
     * tick(audioNowSec): schedule the bounded window [cursorBeat, beatAt(now
     * + lookahead)). Deterministic: the same tempo map + stream + tick values
     * yield the identical schedule trace.
     */
    tick(audioNowSec) {
      if (state !== 'running') return err('SCHED_STATE_TICK');
      if (!Number.isFinite(audioNowSec) || audioNowSec < anchorSec) return err('SCHED_CLOCK_INVALID');
      const windowTo = positionAt(audioNowSec + lookaheadSec);
      if (!windowTo.ok) return windowTo;
      const toBeat = windowTo.value;
      const fromBeat = cursorBeat;
      if (compareRat(toBeat, cursorBeat) <= 0) return { ok: true, scheduled: 0, from: fromBeat, to: toBeat };

      let notes;
      try {
        notes = o.noteStream(cursorBeat, toBeat) || [];
      } catch (e) {
        return err('SCHED_STREAM_ERROR:' + String(e && e.message ? e.message : e));
      }
      if (!Array.isArray(notes)) return err('SCHED_STREAM_SHAPE');
      if (notes.length > maxNotesPerTick) return err('SCHED_WINDOW_TOO_DENSE');

      // pass 1: validate the WHOLE window before scheduling anything
      // (fail-closed: a bad note can never leave a half-scheduled window that
      // would be double-scheduled on retry while the cursor is unmoved).
      for (const note of notes) {
        if (!note || typeof note !== 'object') return err('SCHED_NOTE_SHAPE');
        if (typeof note.hz !== 'number' || !Number.isFinite(note.hz) || note.hz <= 0 || note.hz > 20000) {
          return err('SCHED_NOTE_HZ');
        }
        if (!isRatPair(note.beat) || !isRatPair(note.duration) || note.duration.n <= 0) {
          return err('SCHED_NOTE_TIME_SHAPE');
        }
        const vBeat = tempoMap.beatToSeconds(note.beat);
        const vDur = tempoMap.beatToSeconds(addRat(note.beat, note.duration));
        if (!vBeat.ok || !vDur.ok) return err('SCHED_NOTE_TIME');
      }
      if (sessionNotes + notes.length > MAX_NOTES_PER_SESSION) return err('SCHED_SESSION_BUDGET');

      // pass 2: schedule the validated window exactly once.
      let scheduled = 0;
      for (const note of notes) {
        const beatSec = tempoMap.beatToSeconds(note.beat);
        const durSec = tempoMap.beatToSeconds(addRat(note.beat, note.duration));
        const when = anchorSec + toNumber(subRat(beatSec.value, anchorMapSec));
        const dur = toNumber(subRat(durSec.value, beatSec.value));
        if (!Number.isFinite(when) || when < anchorSec - 1e-9) return err('SCHED_NOTE_IN_PAST');
        o.engine.scheduleNote({
          hz: note.hz,
          atBeat: note.beat,
          atSeconds: when,
          duration: note.duration,
          durationSeconds: dur,
          gain: typeof note.gain === 'number' && Number.isFinite(note.gain) ? note.gain : 0.2,
        });
        scheduled += 1;
        sessionNotes += 1;
      }
      cursorBeat = toBeat;
      return { ok: true, scheduled, from: fromBeat, to: toBeat };
    },

    /* pause(audioNowSec): silence scheduled-future sound, freeze musical position. */
    pause(audioNowSec) {
      if (state !== 'running') return err('SCHED_STATE_PAUSE');
      if (!Number.isFinite(audioNowSec)) return err('SCHED_CLOCK_INVALID');
      const pos = positionAt(audioNowSec);
      if (!pos.ok) return pos;
      o.engine.stopAll();
      anchorBeat = pos.value; // position frozen at pause
      anchorSec = audioNowSec;
      anchorMapSec = tempoMap.beatToSeconds(pos.value).value;
      cursorBeat = pos.value;
      state = 'paused';
      return { ok: true, state, beat: pos.value };
    },

    /* resume(audioNowSec): re-anchor at the frozen position on the audio clock. */
    resume(audioNowSec) {
      if (state !== 'paused') return err('SCHED_STATE_RESUME');
      if (!Number.isFinite(audioNowSec)) return err('SCHED_CLOCK_INVALID');
      anchorSec = audioNowSec; // musical position unchanged
      state = 'running';
      return { ok: true, state };
    },

    /* seek(beat, audioNowSec): cancel future sound and resync at `beat`. */
    seek(beat, audioNowSec) {
      if (state !== 'running' && state !== 'paused') return err('SCHED_STATE_SEEK');
      if (!Number.isFinite(audioNowSec)) return err('SCHED_CLOCK_INVALID');
      o.engine.stopAll();
      const res = reanchor(beat, audioNowSec);
      if (!res.ok) return res;
      state = 'running';
      return { ok: true, state, beat };
    },

    /*
     * setTempoMap(newMap, audioNowSec): tempo change as data. Musical position
     * preserved exactly; all scheduled-future sound cancelled and re-scheduled
     * under the new map from the next tick.
     */
    setTempoMap(newMap, audioNowSec) {
      const map = newMap && newMap.map ? newMap.map : newMap;
      if (!map || typeof map.beatToSeconds !== 'function') return err('SCHED_NO_TEMPO_MAP');
      if (!Number.isFinite(audioNowSec)) return err('SCHED_CLOCK_INVALID');
      const pos = positionAt(audioNowSec);
      if (!pos.ok) return pos;
      o.engine.stopAll();
      tempoMap = map;
      const res = reanchor(pos.value, audioNowSec);
      if (!res.ok) return res;
      return { ok: true, state, beat: pos.value };
    },

    /* stop(): terminal for the session; zero active engine nodes afterwards. */
    stop() {
      if (state === 'stopped') return { ok: true, state };
      o.engine.stopAll();
      state = 'stopped';
      anchorBeat = null;
      anchorSec = null;
      anchorMapSec = null;
      cursorBeat = null;
      return { ok: true, state };
    },
  };
  return { ok: true, ...api };
}

/* small local rational helpers on plain {n,d} pairs (normalised by caller) */
function isRatPair(r) {
  return !!r && typeof r === 'object' && Number.isSafeInteger(r.n) && Number.isSafeInteger(r.d) && r.d > 0;
}
function compareRat(a, b) {
  const l = a.n * b.d, r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
}
function addRat(a, b) {
  return { n: a.n * b.d + b.n * a.d, d: a.d * b.d };
}
function subRat(a, b) {
  return { n: a.n * b.d - b.n * a.d, d: a.d * b.d };
}
function toNumber(a) {
  return a.n / a.d;
}
