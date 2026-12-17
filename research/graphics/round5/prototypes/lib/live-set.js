/*
 * live-set.js — SIMON-GRAPHICS-005 transactional live revision swaps
 * (research prototype, zero dependencies).
 *
 * The live-performance contract on top of round-4 exact time:
 *   - a session carries a LIVE revision { noteStream, sceneOps } with a
 *     monotonically increasing generation;
 *   - submit(rev) proposes the next revision, committed ATOMICALLY at the
 *     next bar boundary (beat multiples of barBeats, at least marginBeats
 *     ahead): validate everything first (stream probe + scene ops dry-run),
 *     then SCOPED-cancel the session's scheduled-future sound from the
 *     boundary, advance the generation, schedule the new revision from the
 *     boundary, apply the scene ops in the same tick — audio+visual together
 *     or not at all;
 *   - a refused revision never disturbs the live one (fail-closed swap);
 *   - stale generations are rejected: a submission must declare the base
 *     generation its edits were computed from (REPL edit ordering — the
 *     SIMON-REPL-001 direction recovered as deterministic engines driven by
 *     ordered, replayable inputs); base < live → STALE_GENERATION;
 *   - already-scheduled audio cancellation is scoped by (session ×
 *     time-window): one shared engine, independent sessions — swapping or
 *     stopping one session never disturbs another;
 *   - transport (start/pause/resume/seek/stop/setTempoMap) composes with
 *     pending swaps by exact beats: a pending boundary is BEATS, so tempo
 *     changes never move it; seek past a boundary commits the swap there;
 *   - bounded everything: one pending revision per session (newer submit
 *     supersedes, counted), sessions cap, per-session note cap, window caps.
 *
 * tick(audioNow) is the only driver (no timers inside) — deterministic and
 * replayable: the same input log reproduces the same schedule trace.
 */
import { createTempoMap } from '../../../round4/prototypes/lib/tempo-map.js';

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const LOOKAHEAD_MIN = 0.02;
const LOOKAHEAD_MAX = 1.0;
const MAX_NOTES_PER_TICK = 64;
const MAX_NOTES_PER_SESSION = 4096;
const MAX_SESSIONS = 8;
const RAT_SCALE = 1000000;

const numToRat = (x) => ({ n: Math.round(x * RAT_SCALE), d: RAT_SCALE });
const ratNum = (r) => r.n / r.d;
const cmpRat = (a, b) => (a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0);
const addRat = (a, b) => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const subRat = (a, b) => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d });
const isRatPair = (r) => !!r && typeof r === 'object' && Number.isSafeInteger(r.n) && Number.isSafeInteger(r.d) && r.d > 0;

export function createLiveSet(options) {
  const o = options || {};
  if (!o.engine || typeof o.engine.scheduleNote !== 'function' || typeof o.engine.cancelAfter !== 'function') {
    return err('LIVE_NO_ENGINE');
  }
  const defaultMap = (o.tempoMap && o.tempoMap.map) || o.tempoMap ||
    createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }]).map;
  if (!defaultMap || typeof defaultMap.beatToSeconds !== 'function') return err('LIVE_NO_TEMPO_MAP');
  const barBeats = o.barBeats === undefined ? 4 : o.barBeats;
  const marginBeats = o.marginBeats === undefined ? 1 : o.marginBeats;
  const lookaheadSec = o.lookaheadSec === undefined ? 0.15 : o.lookaheadSec;
  if (!Number.isSafeInteger(barBeats) || barBeats < 1) return err('LIVE_BAR_BEATS');
  if (!(typeof marginBeats === 'number' && marginBeats > 0 && marginBeats < 64)) return err('LIVE_MARGIN');
  if (!(typeof lookaheadSec === 'number' && lookaheadSec >= LOOKAHEAD_MIN && lookaheadSec <= LOOKAHEAD_MAX)) {
    return err('LIVE_LOOKAHEAD');
  }

  const listeners = new Set();
  const sessions = new Map();
  const counts = { swaps: 0, rejects: 0, stale: 0, superseded: 0, unchecked: 0, notes: 0, cancels: 0 };

  function emit(event) {
    for (const fn of listeners) {
      try { fn(event); } catch (e) { /* observers are isolated */ }
    }
  }

  function openSession(opts) {
    const o2 = opts || {};
    const id = o2.id !== undefined ? String(o2.id) : 's' + (sessions.size + 1);
    if (sessions.has(id)) return err('SESSION_ID_TAKEN');
    if (sessions.size >= MAX_SESSIONS) return err('SESSION_CAP');
    let tempoMap = (o2.tempoMap && o2.tempoMap.map) || o2.tempoMap || defaultMap;

    let state = 'idle'; // idle | running | paused | stopped
    let gen = 1;
    let revision = null; // live revision { noteStream, sceneOps }
    let pending = null; // { rev, boundaryBeat, baseGen }
    let anchorBeat = null, anchorSec = null, anchorMapSec = null;
    let cursorBeat = null;
    let sessionNotes = 0;

    const positionAt = (audioNow) => {
      const elapsed = numToRat(audioNow - anchorSec);
      const mapNow = { n: anchorMapSec.n * elapsed.d + elapsed.n * anchorMapSec.d, d: anchorMapSec.d * elapsed.d };
      const g = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
      const gg = g(Math.abs(mapNow.n), Math.abs(mapNow.d)) || 1;
      const res = tempoMap.secondsToBeat({ n: mapNow.n / gg, d: mapNow.d / gg });
      return res.ok ? res.value : null;
    };

    const secOfBeat = (beatPair) => {
      const b = tempoMap.beatToSeconds(beatPair);
      if (!b.ok) return b;
      return { ok: true, value: anchorSec + ratNum(subRat(b.value, anchorMapSec)) };
    };

    function validateRevision(rev, fromBeat, toBeat) {
      if (!rev || typeof rev !== 'object' || typeof rev.noteStream !== 'function') return err('REV_SHAPE');
      if (rev.sceneOps !== undefined && !Array.isArray(rev.sceneOps)) return err('REV_SCENE_OPS');
      let notes;
      try {
        notes = rev.noteStream(fromBeat, toBeat) || [];
      } catch (e) {
        return err('REV_STREAM_ERROR');
      }
      if (!Array.isArray(notes)) return err('REV_STREAM_SHAPE');
      if (notes.length > MAX_NOTES_PER_TICK) return err('REV_WINDOW_DENSE');
      for (const note of notes) {
        if (!note || typeof note !== 'object') return err('REV_NOTE_SHAPE');
        if (typeof note.hz !== 'number' || !Number.isFinite(note.hz) || note.hz <= 0 || note.hz > 20000) return err('REV_NOTE_HZ');
        if (!isRatPair(note.beat) || !isRatPair(note.duration) || note.duration.n <= 0) return err('REV_NOTE_TIME_SHAPE');
      }
      return { ok: true, notes };
    }

    /*
     * commit(pendingRev, boundaryBeat): the transaction. Everything is
     * validated before anything changes; then scoped cancel + generation
     * advance + scene ops happen together in this call.
     */
    function commit(pend, audioNow) {
      const boundaryBeat = pend.boundaryBeat;
      const probeEnd = { n: boundaryBeat.n + boundaryBeat.d, d: boundaryBeat.d }; // boundary + 1 beat
      const v = validateRevision(pend.rev, boundaryBeat, probeEnd);
      if (!v.ok) {
        counts.rejects += 1;
        emit({ type: 'reject', session: id, reason: v.error.code, boundaryBeat });
        pending = null; // rejected revisions are dropped; the live one continues
        return false;
      }
      let scenePlan = null;
      if (pend.rev.sceneOps && pend.rev.sceneOps.length && o.sceneStore) {
        scenePlan = o.sceneStore.planOps(pend.rev.sceneOps);
        if (!scenePlan.ok) {
          counts.rejects += 1;
          emit({ type: 'reject', session: id, reason: scenePlan.error.code, boundaryBeat });
          pending = null;
          return false;
        }
      }
      const boundarySec = secOfBeat(boundaryBeat);
      if (!boundarySec.ok) return false;
      const cancelRes = o.engine.cancelAfter(boundarySec.value, { session: id });
      counts.cancels += cancelRes.ok ? cancelRes.cancelled : 0;
      emit({ type: 'cancel', session: id, at: boundarySec.value, cancelled: cancelRes.ok ? cancelRes.cancelled : 0 });
      gen += 1;
      revision = pend.rev;
      cursorBeat = boundaryBeat;
      if (scenePlan) scenePlan.apply();
      counts.swaps += 1;
      pending = null; // committed: never re-commit the same revision
      emit({ type: 'swap', session: id, fromGen: gen - 1, toGen: gen, boundaryBeat, atSec: boundarySec.value });
      return true;
    }

    function scheduleWindow(audioNow) {
      const windowTo = positionAt(audioNow + lookaheadSec);
      if (cmpRat(windowTo, cursorBeat) <= 0) return { ok: true, scheduled: 0 };
      const fromBeat = cursorBeat;
      const v = validateRevision(revision, fromBeat, windowTo);
      if (!v.ok) return v;
      if (sessionNotes + v.notes.length > MAX_NOTES_PER_SESSION) return err('SESSION_NOTE_BUDGET');
      let scheduled = 0;
      for (const note of v.notes) {
        const beatSec = tempoMap.beatToSeconds(note.beat);
        const durSec = tempoMap.beatToSeconds(addRat(note.beat, note.duration));
        const when = anchorSec + ratNum(subRat(beatSec.value, anchorMapSec));
        const dur = ratNum(subRat(durSec.value, beatSec.value));
        const res = o.engine.scheduleNote({
          hz: note.hz,
          whenSeconds: when,
          durationSeconds: dur,
          gain: typeof note.gain === 'number' && Number.isFinite(note.gain) ? note.gain : 0.2,
          atBeat: note.beat,
          duration: note.duration,
        }, { session: id, gen });
        if (!res.ok) return res;
        scheduled += 1;
        sessionNotes += 1;
        counts.notes += 1;
      }
      cursorBeat = windowTo;
      return { ok: true, scheduled, from: fromBeat, to: windowTo };
    }

    const api = {
      id,
      gen: () => gen,
      state: () => state,
      position(audioNow) {
        return state === 'running' || state === 'paused' ? positionAt(audioNow) : null;
      },
      stats: () => ({ id, gen, sessionNotes, hasPending: !!pending, pendingBoundary: pending ? pending.boundaryBeat : null }),

      /* start(audioNow, beat?, firstRevision?): begin with revision 1 live. */
      start(audioNow, beat, firstRevision) {
        if (state === 'running' || state === 'paused') return err('SESSION_ACTIVE');
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        const b = beat === undefined ? { n: 0, d: 1 } : beat;
        const mapSec = tempoMap.beatToSeconds(b);
        if (!mapSec.ok) return mapSec;
        anchorBeat = b;
        anchorSec = audioNow;
        anchorMapSec = mapSec.value;
        cursorBeat = b;
        revision = firstRevision || { noteStream: () => [], sceneOps: [] };
        pending = null;
        sessionNotes = 0;
        state = 'running';
        return { ok: true, state, gen };
      },

      /*
       * submit(revision, opts?): propose the next revision at the next bar
       * boundary ≥ position + marginBeats. opts.baseGen declares the
       * generation the edits were computed from (stale rejection when old);
       * omit to submit unchecked (counted).
       */
      submit(rev, opts) {
        if (state === 'idle' || state === 'stopped') return err('SESSION_NOT_LIVE');
        const v = validateRevision(rev, { n: 0, d: 1 }, { n: 1, d: 1 });
        if (!v.ok) return err('REV_' + v.error.code.replace(/^REV_/, ''));
        const expected = pending ? gen + 1 : gen;
        if (opts && Number.isSafeInteger(opts.baseGen)) {
          if (opts.baseGen !== gen && opts.baseGen !== expected) {
            counts.stale += 1;
            emit({ type: 'stale', session: id, baseGen: opts.baseGen, gen, pending: !!pending });
            return err('STALE_GENERATION');
          }
        } else {
          counts.unchecked += 1;
        }
        // boundary from the deterministic cursor (= position + lookahead at
        // the last tick) keeps submit() replay-friendly: it depends only on
        // the internal state derived from the tick log.
        const target = ratNum(cursorBeat) + marginBeats;
        const boundaryIndex = Math.ceil(target / barBeats);
        const boundaryBeat = { n: boundaryIndex * barBeats, d: 1 };
        if (pending) counts.superseded += 1;
        pending = { rev, boundaryBeat, baseGen: opts && opts.baseGen };
        emit({ type: 'submit', session: id, boundaryBeat, superseded: counts.superseded });
        return { ok: true, gen: expected, boundaryBeat };
      },

      /* tick(audioNow): commit due swaps, then schedule the bounded window. */
      tick(audioNow) {
        if (state !== 'running') return err('SESSION_STATE');
        if (!Number.isFinite(audioNow) || audioNow < anchorSec) return err('SESSION_CLOCK');
        const pos = positionAt(audioNow);
        if (!pos) return err('SESSION_POSITION');
        if (pending && cmpRat(pos, pending.boundaryBeat) >= 0) {
          commit(pending, audioNow);
        }
        return scheduleWindow(audioNow);
      },

      /* pause(audioNow): freeze musical position; cancel scheduled-future. */
      pause(audioNow) {
        if (state !== 'running') return err('SESSION_STATE');
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        const pos = positionAt(audioNow);
        if (!pos) return err('SESSION_POSITION');
        const nowSec = secOfBeat(pos);
        o.engine.cancelAfter(nowSec.value, { session: id });
        anchorBeat = pos;
        anchorSec = audioNow;
        anchorMapSec = tempoMap.beatToSeconds(pos).value;
        cursorBeat = pos;
        state = 'paused';
        emit({ type: 'pause', session: id, beat: pos });
        return { ok: true, state, beat: pos };
      },

      resume(audioNow) {
        if (state !== 'paused') return err('SESSION_STATE');
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        anchorSec = audioNow;
        state = 'running';
        return { ok: true, state };
      },

      /* seek(beat, audioNow): commits any pending swap whose boundary passed. */
      seek(beat, audioNow) {
        if (state !== 'running' && state !== 'paused') return err('SESSION_STATE');
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        if (pending && cmpRat(pending.boundaryBeat, beat) <= 0) {
          commit(pending, audioNow); // boundary already reached: swap lands here
        }
        const mapSec = tempoMap.beatToSeconds(beat);
        if (!mapSec.ok) return mapSec;
        o.engine.cancelAfter(audioNow, { session: id });
        anchorBeat = beat;
        anchorSec = audioNow;
        anchorMapSec = mapSec.value;
        cursorBeat = beat;
        state = 'running';
        emit({ type: 'seek', session: id, beat });
        return { ok: true, state, beat };
      },

      /* setTempoMap(map, audioNow): tempo change is data; boundaries are beats. */
      setTempoMap(newMap, audioNow) {
        const map = (newMap && newMap.map) || newMap;
        if (!map || typeof map.beatToSeconds !== 'function') return err('LIVE_NO_TEMPO_MAP');
        if (!Number.isFinite(audioNow)) return err('SESSION_CLOCK');
        const pos = positionAt(audioNow);
        if (!pos) return err('SESSION_POSITION');
        o.engine.cancelAfter(audioNow, { session: id });
        tempoMap = map;
        const mapSec = tempoMap.beatToSeconds(pos);
        anchorBeat = pos;
        anchorSec = audioNow;
        anchorMapSec = mapSec.value;
        cursorBeat = pos;
        emit({ type: 'tempo', session: id, beat: pos });
        return { ok: true, state, beat: pos };
      },

      stop() {
        if (state === 'stopped') return { ok: true, state };
        o.engine.stopSession(id);
        pending = null;
        state = 'stopped';
        emit({ type: 'stop', session: id });
        return { ok: true, state };
      },

      dispose() {
        this.stop();
        sessions.delete(id);
        return { ok: true };
      },
    };
    sessions.set(id, api);
    return { ok: true, session: api };
  }

  return {
    ok: true,
    live: Object.freeze({
      openSession,
      sessionCount: () => sessions.size,
      stats: () => ({ ...counts }),
      onEvent(fn) {
        if (typeof fn === 'function') listeners.add(fn);
        return () => listeners.delete(fn);
      },
    }),
  };
}
