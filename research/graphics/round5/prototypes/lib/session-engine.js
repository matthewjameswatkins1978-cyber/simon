/*
 * session-engine.js — SIMON-GRAPHICS-005 shared audio engine with independent
 * sessions and SCOPED cancellation (research prototype, zero dependencies).
 *
 * Live performance needs finer cancellation than round-4's stopAll: a revision
 * swap at a bar boundary must cancel ONLY the swapped session's scheduled-
 * future sound (already-sounding notes and other sessions keep playing).
 * This engine tags every scheduled node with { session, gen } and cancels by
 * (time window × session × generation).
 *
 * Engine contract (same shape as round 4 / exhibit AudioEngineLike, plus tags):
 *   scheduleNote(note, { session, gen })
 *   cancelAfter(tSec, { session, genBelow? }) -> cancelled count
 *   stopAll() / stopSession(session) / activeCount() / stats() / dispose()
 *
 * Bounded: maxNodes (hard cap; scheduling past it is refused NODE_BUDGET —
 * never an unbounded queue). Counts of scheduled/cancelled/disposed nodes are
 * exposed because this round MEASURES cost and bounds.
 *
 * `ctx` is injected: the deterministic fake (testing/fake-audio-context.js) in
 * tests, a real AudioContext wrapper in the browser harness. No ambient time.
 */

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export function createSessionEngine(options) {
  const o = options || {};
  if (!o.ctx || typeof o.ctx.scheduleNote !== 'function' || typeof o.ctx.stopAll !== 'function') {
    return err('ENGINE_NO_CTX');
  }
  const maxNodes = o.maxNodes === undefined ? 8192 : o.maxNodes;
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1) return err('ENGINE_MAX_NODES');

  let nextId = 1;
  let disposed = false;
  const nodes = new Map(); // id -> node
  const counts = { scheduled: 0, cancelled: 0, stopped: 0, refused: 0 };

  function kill(node, kind) {
    if (node.stopped) return false;
    node.stopped = true;
    node.endKind = kind;
    counts[kind === 'cancelled' ? 'cancelled' : 'stopped'] += 1;
    return true;
  }

  const api = {
    state: () => (disposed ? 'disposed' : 'live'),
    stats: () => ({
      ...counts,
      active: nodes.size - counts.stopped - counts.cancelled,
      total: nodes.size,
      maxNodes,
    }),

    /* scheduleNote(note, tags): bounded, tagged scheduling. */
    scheduleNote(note, tags) {
      if (disposed) return err('ENGINE_DISPOSED');
      if (nodes.size >= maxNodes) {
        counts.refused += 1;
        return err('NODE_BUDGET');
      }
      if (!note || typeof note !== 'object' || !Number.isFinite(note.whenSeconds)) {
        return err('NOTE_SHAPE');
      }
      const session = tags && tags.session !== undefined ? String(tags.session) : 'default';
      const gen = tags && Number.isSafeInteger(tags.gen) ? tags.gen : 0;
      const node = {
        id: nextId,
        session,
        gen,
        whenSeconds: note.whenSeconds,
        hz: note.hz,
        durationSeconds: note.durationSeconds,
        gain: note.gain,
        atBeat: note.atBeat || null,
        duration: note.duration || null,
        stopped: false,
        endKind: null,
      };
      nextId += 1;
      nodes.set(node.id, node);
      counts.scheduled += 1;
      o.ctx.scheduleNote({ ...note, _tags: { session, gen } });
      return { ok: true, id: node.id };
    },

    /*
     * cancelAfter(tSec, { session, genBelow? }): SCOPED cancellation —
     * unstarted nodes with whenSeconds >= tSec belonging to `session` (and,
     * when genBelow is given, gen < genBelow). Other sessions and already
     * sounding notes are untouched. Returns the cancelled count (measured).
     */
    cancelAfter(tSec, tags) {
      if (disposed) return err('ENGINE_DISPOSED');
      if (!Number.isFinite(tSec)) return err('CANCEL_TIME_INVALID');
      const session = tags && tags.session !== undefined ? String(tags.session) : null;
      const genBelow = tags && Number.isSafeInteger(tags.genBelow) ? tags.genBelow : null;
      let cancelled = 0;
      for (const node of nodes.values()) {
        if (node.stopped) continue;
        if (session !== null && node.session !== session) continue;
        if (genBelow !== null && node.gen >= genBelow) continue;
        if (node.whenSeconds >= tSec && kill(node, 'cancelled')) cancelled += 1;
      }
      return { ok: true, cancelled };
    },

    stopSession(session) {
      if (disposed) return err('ENGINE_DISPOSED');
      const s = String(session);
      let stopped = 0;
      for (const node of nodes.values()) {
        if (!node.stopped && node.session === s && kill(node, 'stopped')) stopped += 1;
      }
      return { ok: true, stopped };
    },

    stopAll() {
      if (disposed) return err('ENGINE_DISPOSED');
      let stopped = 0;
      for (const node of nodes.values()) {
        if (kill(node, 'stopped')) stopped += 1;
      }
      o.ctx.stopAll();
      return { ok: true, stopped };
    },

    activeCount(session) {
      let n = 0;
      for (const node of nodes.values()) {
        if (!node.stopped && (session === undefined || node.session === String(session))) n += 1;
      }
      return n;
    },

    /* nodes(session?): inspection surface for tests/oracles (bounded copy). */
    nodes(session) {
      const out = [];
      for (const node of nodes.values()) {
        if (session === undefined || node.session === String(session)) {
          out.push({ ...node });
          if (out.length >= 4096) break;
        }
      }
      return out;
    },

    dispose() {
      if (disposed) return { ok: true, alreadyDisposed: true };
      this.stopAll();
      disposed = true;
      nodes.clear();
      try { o.ctx.dispose && o.ctx.dispose(); } catch (e) { /* disposal never throws */ }
      return { ok: true };
    },
  };
  return { ok: true, engine: api };
}
