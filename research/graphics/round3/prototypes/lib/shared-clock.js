/*
 * shared-clock.js — SIMON-GRAPHICS-003 finite shared-clock mechanism
 * (research prototype, zero dependencies, no ambient clock).
 *
 * One finite, exact-rational clock fans frames out to many independent
 * subscribers (embeds, audio scheduler). Reuses Round 2 `timed.js` rational
 * arithmetic verbatim (read-only import; no copy). NO ambient wall-clock,
 * randomness or timer APIs in this file (asserted by source-scan test);
 * host time enters only through tick(hostMs) / start(hostMs).
 *
 * States: ready -> running <-> paused -> finished | cancelled (terminal).
 * The frame plan is finite and pre-synthesised; tick() only indexes it.
 * View errors are isolated per subscriber and recorded, never fatal.
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export function createSharedClock(opts) {
  if (!opts || typeof opts !== 'object') return err('CLOCK_OPTS');
  let total;
  try {
    total = R.ratFromPair(opts.total);
  } catch (e) {
    return err('CLOCK_TOTAL_INVALID');
  }
  const fps = opts.fps === undefined ? 12 : opts.fps;
  if (!Number.isSafeInteger(fps) || fps <= 0 || fps > 120) return err('CLOCK_FPS_INVALID');
  const maxSubscribers = opts.maxSubscribers === undefined ? 32 : opts.maxSubscribers;
  if (!Number.isSafeInteger(maxSubscribers) || maxSubscribers < 1) return err('CLOCK_MAX_SUBSCRIBERS');
  const spanSeconds = R.ratToNumber(total);
  if (!(spanSeconds > 0) || spanSeconds > R.CAPS.maxDuration) return err('CLOCK_TOTAL_RANGE');

  const frameCount = Math.min(Math.ceil(spanSeconds * fps) + 1, R.CAPS.maxFrames);
  const framePlan = [];
  for (let k = 0; k < frameCount; k++) {
    const t = R.rat(k, fps);
    framePlan.push(R.ratCmp(t, total) <= 0 ? t : total);
  }

  let state = 'ready';
  let startMs = null;
  let pauseMs = null;
  let lastFrame = null;
  const subscribers = new Map();
  let nextSubId = 1;

  function notifyState() {
    for (const sub of subscribers.values()) {
      if (sub.onState) {
        try {
          sub.onState(state);
        } catch (e) {
          sub.errors.push({ phase: 'onState', message: String(e && e.message ? e.message : e) });
        }
      }
    }
  }

  function notifyFrame(frame) {
    lastFrame = frame;
    for (const sub of subscribers.values()) {
      if (sub.onFrame) {
        try {
          sub.onFrame(frame);
        } catch (e) {
          sub.errors.push({ phase: 'onFrame', message: String(e && e.message ? e.message : e) });
        }
      }
    }
  }

  const clock = {
    state: () => state,
    fps,
    total,
    frameCount,
    lastFrame: () => lastFrame,

    /* attach(view) -> { ok, handle } | { ok:false, error }. view = { id?, onFrame, onState }. */
    attach(view) {
      if (!view || typeof view !== 'object') return err('CLOCK_VIEW_SHAPE');
      if (typeof view.onFrame !== 'function' && typeof view.onState !== 'function') {
        return err('CLOCK_VIEW_NO_CALLBACKS');
      }
      const id = view.id !== undefined ? String(view.id) : 'sub-' + nextSubId;
      if (subscribers.has(id)) return err('CLOCK_SUBSCRIBER_ID_TAKEN');
      if (subscribers.size >= maxSubscribers) return err('CLOCK_TOO_MANY_SUBSCRIBERS');
      nextSubId += 1;
      const sub = { id, onFrame: view.onFrame || null, onState: view.onState || null, errors: [] };
      subscribers.set(id, sub);
      return {
        ok: true,
        handle: {
          id,
          detach() {
            subscribers.delete(id);
            return { ok: true };
          },
          errors: sub.errors,
        },
      };
    },

    subscriberCount: () => subscribers.size,

    /* play(hostMs): ready|paused -> running. */
    play(hostMs) {
      if (state !== 'ready' && state !== 'paused') return err('CLOCK_STATE_PLAY');
      if (!Number.isFinite(hostMs)) return err('CLOCK_HOST_TIME_INVALID');
      if (state === 'paused') {
        startMs += hostMs - pauseMs;
        pauseMs = null;
      } else {
        startMs = hostMs;
      }
      state = 'running';
      notifyState();
      return { ok: true, state };
    },

    pause() {
      if (state !== 'running') return err('CLOCK_STATE_PAUSE');
      state = 'paused';
      notifyState();
      return { ok: true, state };
    },

    /* stop(): terminal cancellation (the cancellation contract). */
    stop() {
      if (state === 'finished' || state === 'cancelled') return { ok: true, state };
      state = 'cancelled';
      notifyState();
      return { ok: true, state };
    },

    /* reset(): back to ready; deterministic restart (frame 0 re-notified on next tick). */
    reset() {
      state = 'ready';
      startMs = null;
      pauseMs = null;
      lastFrame = null;
      notifyState();
      return { ok: true, state };
    },

    /* seek(frameIndex): scrubbing while not running. */
    seek(frameIndex) {
      if (state === 'running') return err('CLOCK_STATE_SEEK');
      if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= frameCount) {
        return err('CLOCK_SEEK_RANGE');
      }
      const frame = {
        frameIndex,
        t: framePlan[frameIndex],
        finished: state === 'finished' && frameIndex === frameCount - 1,
      };
      notifyFrame(frame);
      return { ok: true, frame };
    },

    /* tick(hostMs): bounded frame sample; notifies subscribers; never
     * synthesises beyond the finite plan. */
    tick(hostMs) {
      if (state === 'cancelled') return err('CLOCK_CANCELLED');
      if (state === 'finished') return { ok: true, finished: true, frame: lastFrame };
      if (state !== 'running') return err('CLOCK_STATE_TICK');
      if (!Number.isFinite(hostMs)) return err('CLOCK_HOST_TIME_INVALID');
      const ms = Math.round(hostMs - startMs);
      const tRat = R.rat(Math.max(0, ms), 1000);
      if (R.ratCmp(tRat, total) >= 0) {
        state = 'finished';
        const frame = { frameIndex: frameCount - 1, t: total, finished: true };
        notifyFrame(frame);
        notifyState();
        return { ok: true, finished: true, frame };
      }
      const idx = Math.min(Math.floor(R.ratToNumber(tRat) * fps), frameCount - 1);
      const frame = { frameIndex: idx, t: framePlan[idx], finished: false };
      notifyFrame(frame);
      return { ok: true, finished: false, frame };
    },
  };

  return { ok: true, clock: Object.freeze(clock) };
}
