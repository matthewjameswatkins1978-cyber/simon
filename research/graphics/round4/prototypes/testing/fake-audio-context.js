/*
 * fake-audio-context.js — TEST SUPPORT (not a prototype mechanism).
 *
 * Deterministic stand-in for the Web Audio scheduling surface the round-4
 * prototypes use: an audio clock that advances only when the test advances it,
 * plus note scheduling that records every call with its exact arguments. This
 * is the "deterministic fake-AudioContext clock" the integration register asks
 * for: scheduling policy can be tested sample-exactly, with zero real audio.
 *
 * Surface: { currentTime, baseLatency, outputLatency, sampleRate, state,
 *            scheduleNote(...), stopAll(), activeCount(), advance(sec),
 *            scheduled[] }
 */
export function createFakeAudioContext(opts) {
  const o = opts || {};
  let t = Number.isFinite(o.startAt) ? o.startAt : 0;
  const scheduled = [];
  const ctx = {
    get currentTime() { return t; },
    baseLatency: o.baseLatency === undefined ? 0.01 : o.baseLatency,
    outputLatency: o.outputLatency === undefined ? 0.02 : o.outputLatency,
    sampleRate: o.sampleRate === undefined ? 48000 : o.sampleRate,
    state: 'running',
    scheduled,
    scheduleNote(note) {
      scheduled.push({
        hz: note.hz,
        atSeconds: note.atSeconds,
        durationSeconds: note.durationSeconds,
        gain: note.gain,
        atBeat: note.atBeat,
        duration: note.duration,
        scheduledAtAudioTime: t,
        late: note.atSeconds < t,
        stopped: false,
      });
    },
    stopAll() {
      for (const n of scheduled) n.stopped = true;
    },
    activeCount() {
      return scheduled.filter((n) => !n.stopped).length;
    },
    /* test clock: advance in seconds (fractional allowed). */
    advance(sec) {
      if (!(typeof sec === 'number' && Number.isFinite(sec) && sec >= 0)) throw new Error('FAKE_ADVANCE');
      t += sec;
      return t;
    },
  };
  return ctx;
}
