/*
 * baseline-swap.js — SIMON-GRAPHICS-005 SIMPLE BASELINE for comparison
 * (research prototype, zero dependencies).
 *
 * The naive live-swap strategy, kept deliberately dumb so the transactional
 * path can be measured against it:
 *   - no generations, no validation, no scene ops;
 *   - a revision swap = engine.stopAll() (GLOBAL — it kills every session's
 *     scheduled sound) and restart scheduling from the CURRENT position
 *     (not the bar boundary) — so beats between boundary and commit are lost;
 *   - the same tick-driven determinism (no timers).
 *
 * What the comparison measures: missing events at the swap, boundary
 * misalignment (commit position vs bar boundary), and cross-session
 * disruption (other sessions' nodes killed by stopAll).
 */
import { createTempoMap } from '../../../round4/prototypes/lib/tempo-map.js';

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const LOOKAHEAD_MIN = 0.02;
const LOOKAHEAD_MAX = 1.0;
const MAX_NOTES_PER_TICK = 64;
const RAT_SCALE = 1000000;

const numToRat = (x) => ({ n: Math.round(x * RAT_SCALE), d: RAT_SCALE });
const ratNum = (r) => r.n / r.d;
const cmpRat = (a, b) => (a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0);
const addRat = (a, b) => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const subRat = (a, b) => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });

export function createBaselineLiveSet(options) {
  const o = options || {};
  if (!o.engine || typeof o.engine.scheduleNote !== 'function' || typeof o.engine.stopAll !== 'function') {
    return err('BASE_NO_ENGINE');
  }
  const defaultMap = (o.tempoMap && o.tempoMap.map) || o.tempoMap ||
    createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }]).map;
  const lookaheadSec = o.lookaheadSec === undefined ? 0.15 : o.lookaheadSec;
  if (!(typeof lookaheadSec === 'number' && lookaheadSec >= LOOKAHEAD_MIN && lookaheadSec <= LOOKAHEAD_MAX)) {
    return err('BASE_LOOKAHEAD');
  }
  const barBeats = o.barBeats === undefined ? 4 : o.barBeats;
  const marginBeats = o.marginBeats === undefined ? 1 : o.marginBeats;
  const sessions = new Map();
  const counts = { swaps: 0, notes: 0, globalStops: 0 };

  function openSession(opts) {
    const id = (opts && opts.id !== undefined) ? String(opts.id) : 'b' + (sessions.size + 1);
    if (sessions.has(id)) return err('SESSION_ID_TAKEN');
    let tempoMap = defaultMap;
    let state = 'idle';
    let revision = null;
    let pending = null;
    let anchorBeat = null, anchorSec = null, anchorMapSec = null;
    let cursorBeat = null;

    const positionAt = (audioNow) => {
      const elapsed = numToRat(audioNow - anchorSec);
      const mapNow = { n: anchorMapSec.n * elapsed.d + elapsed.n * anchorMapSec.d, d: anchorMapSec.d * elapsed.d };
      const res = tempoMap.secondsToBeat(mapNow);
      return res.ok ? res.value : null;
    };

    const api = {
      id,
      state: () => state,
      stats: () => ({ id, hasPending: !!pending }),

      start(audioNow, beat, firstRevision) {
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        const b = beat === undefined ? { n: 0, d: 1 } : beat;
        const mapSec = tempoMap.beatToSeconds(b);
        anchorBeat = b;
        anchorSec = audioNow;
        anchorMapSec = mapSec.value;
        cursorBeat = b;
        revision = firstRevision || { noteStream: () => [] };
        pending = null;
        state = 'running';
        return { ok: true, state };
      },

      submit(rev) {
        if (state !== 'running') return err('SESSION_NOT_LIVE');
        // same boundary RULE as live-set (for a fair comparison) but the
        // commit ACTION stays naive: global stopAll + restart at position
        const target = ratNum(cursorBeat) + marginBeats;
        const boundaryBeat = { n: Math.ceil(target / barBeats) * barBeats, d: 1 };
        pending = { rev, boundaryBeat }; // last write wins, no generation check
        return { ok: true, boundaryBeat };
      },

      tick(audioNow) {
        if (state !== 'running') return err('SESSION_STATE');
        if (!Number.isFinite(audioNow) || audioNow < anchorSec) return err('SESSION_CLOCK');
        const pos = positionAt(audioNow);
        if (!pos) return err('BASE_POSITION');
        if (pending && cmpRat(pos, pending.boundaryBeat) >= 0) {
          // NAIVE swap: global stop + restart from the CURRENT position
          o.engine.stopAll();
          counts.globalStops += 1;
          revision = pending.rev;
          pending = null;
          cursorBeat = pos; // boundary-unaware: [boundary, pos) is lost
          counts.swaps += 1;
        }
        const windowTo = positionAt(audioNow + lookaheadSec);
        if (cmpRat(windowTo, cursorBeat) <= 0) return { ok: true, scheduled: 0 };
        const notes = revision.noteStream(cursorBeat, windowTo) || [];
        if (notes.length > MAX_NOTES_PER_TICK) return err('BASE_DENSE');
        let scheduled = 0;
        for (const note of notes) {
          const beatSec = tempoMap.beatToSeconds(note.beat);
          const when = anchorSec + ratNum(subRat(beatSec.value, anchorMapSec));
          const durSec = tempoMap.beatToSeconds(addRat(note.beat, note.duration));
          o.engine.scheduleNote({
            hz: note.hz,
            whenSeconds: when,
            durationSeconds: ratNum(subRat(durSec.value, beatSec.value)),
            gain: note.gain === undefined ? 0.2 : note.gain,
            atBeat: note.beat,
            duration: note.duration,
          }, { session: id, gen: 0 });
          scheduled += 1;
          counts.notes += 1;
        }
        cursorBeat = windowTo;
        return { ok: true, scheduled };
      },

      pause(audioNow) {
        if (state !== 'running') return err('SESSION_STATE');
        const pos = positionAt(audioNow);
        o.engine.stopAll();
        counts.globalStops += 1;
        anchorBeat = pos;
        anchorSec = audioNow;
        anchorMapSec = tempoMap.beatToSeconds(pos).value;
        cursorBeat = pos;
        state = 'paused';
        return { ok: true, state };
      },

      resume(audioNow) {
        if (state !== 'paused') return err('SESSION_STATE');
        anchorSec = audioNow;
        state = 'running';
        return { ok: true, state };
      },

      seek(beat, audioNow) {
        if (state !== 'running' && state !== 'paused') return err('SESSION_STATE');
        o.engine.stopAll();
        counts.globalStops += 1;
        const mapSec = tempoMap.beatToSeconds(beat);
        anchorBeat = beat;
        anchorSec = audioNow;
        anchorMapSec = mapSec.value;
        cursorBeat = beat;
        state = 'running';
        return { ok: true, state };
      },

      stop() {
        o.engine.stopAll();
        counts.globalStops += 1;
        state = 'stopped';
        return { ok: true, state };
      },
    };
    sessions.set(id, api);
    return { ok: true, session: api };
  }

  return {
    ok: true,
    baseline: Object.freeze({
      openSession,
      stats: () => ({ ...counts }),
    }),
  };
}
