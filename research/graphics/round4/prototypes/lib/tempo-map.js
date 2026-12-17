/*
 * tempo-map.js — SIMON-GRAPHICS-004 exact musical time under tempo changes
 * (research prototype, zero dependencies).
 *
 * A tempo map is a finite list of anchors: [{ beat, secondsPerBeat }], first
 * anchor at beat 0. Musical time (beats, exact rationals) maps to map-seconds
 * piecewise-linearly, continuous at every anchor by construction. Both
 * directions are exact rational operations (Round 2 `timed.js`, reused
 * read-only); overflow is refused loudly (RATIONAL_OVERFLOW), never wrong.
 *
 * This is the "exact musical time" contract: tempo changes are DATA (a new
 * map + re-anchoring at the current musical position — see
 * lookahead-scheduler.js), never hidden scheduling.
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

/* spbFromBpm(bpm): integer bpm > 0 -> exact seconds-per-beat {n, d}. */
export function spbFromBpm(bpm) {
  if (!Number.isSafeInteger(bpm) || bpm <= 0) return err('BPM_INVALID');
  return { ok: true, value: R.rat(60, bpm) };
}

/*
 * createTempoMap(anchors) -> { ok:true, map } | { ok:false, error }
 * anchors: [{ beat: {n,d}, secondsPerBeat: {n,d} }] — beats strictly
 * increasing, first beat exactly 0, secondsPerBeat strictly positive.
 * map exposes: anchors, beatToSeconds(beat), secondsToBeat(seconds),
 * both returning { ok:true, value: rat } | { ok:false, error }.
 */
export function createTempoMap(anchors) {
  if (!Array.isArray(anchors) || anchors.length === 0) return err('TEMPO_ANCHORS_EMPTY');
  if (anchors.length > 32) return err('TEMPO_TOO_MANY_ANCHORS');

  const beats = [];
  const spbs = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!a || typeof a !== 'object') return err('TEMPO_ANCHOR_SHAPE');
    let beat, spb;
    try {
      beat = R.ratFromPair(a.beat);
      spb = R.ratFromPair(a.secondsPerBeat);
    } catch (e) {
      return err('TEMPO_ANCHOR_INVALID');
    }
    if (spb.n <= 0) return err('TEMPO_SPB_NOT_POSITIVE');
    if (i === 0 && !(beat.n === 0)) return err('TEMPO_FIRST_ANCHOR_NOT_ZERO');
    if (i > 0 && R.ratCmp(beat, beats[i - 1]) <= 0) return err('TEMPO_BEATS_NOT_INCREASING');
    beats.push(beat);
    spbs.push(spb);
  }

  // Derived cumulative map-seconds at each anchor (exact).
  const secs = [R.rat(0, 1)];
  for (let i = 1; i < beats.length; i++) {
    const span = R.ratSub(beats[i], beats[i - 1]);
    try {
      secs.push(R.ratAdd(secs[i - 1], R.ratMul(span, spbs[i - 1])));
    } catch (e) {
      return err('RATIONAL_OVERFLOW');
    }
  }

  const frozenAnchors = Object.freeze(beats.map((b, i) =>
    Object.freeze({ beat: b, secondsPerBeat: spbs[i], seconds: secs[i] })));

  function segmentIndexAtBeat(beat) {
    let i = 0;
    while (i + 1 < beats.length && R.ratCmp(beat, beats[i + 1]) >= 0) i += 1;
    return i;
  }

  function segmentIndexAtSecond(sec) {
    let i = 0;
    while (i + 1 < beats.length && R.ratCmp(sec, secs[i + 1]) >= 0) i += 1;
    return i;
  }

  return {
    ok: true,
    map: Object.freeze({
      anchors: frozenAnchors,

      /* beatToSeconds(beat): exact; extrapolates past the last anchor at the
       * last tempo; negative beats refused (pre-origin playback unsupported). */
      beatToSeconds(beat) {
        let b;
        try {
          b = R.ratFromPair(beat);
        } catch (e) {
          return err('BEAT_INVALID');
        }
        if (b.n < 0) return err('BEAT_NEGATIVE');
        try {
          const i = segmentIndexAtBeat(b);
          const delta = R.ratMul(R.ratSub(b, beats[i]), spbs[i]);
          return { ok: true, value: R.ratAdd(secs[i], delta) };
        } catch (e) {
          return err('RATIONAL_OVERFLOW');
        }
      },

      /* secondsToBeat(seconds): exact inverse of beatToSeconds. */
      secondsToBeat(seconds) {
        let s;
        try {
          s = R.ratFromPair(seconds);
        } catch (e) {
          return err('SECONDS_INVALID');
        }
        if (s.n < 0) return err('SECONDS_NEGATIVE');
        try {
          const i = segmentIndexAtSecond(s);
          const invSpb = R.rat(spbs[i].d, spbs[i].n); // positive spb => safe inverse
          const delta = R.ratMul(R.ratSub(s, secs[i]), invSpb);
          return { ok: true, value: R.ratAdd(beats[i], delta) };
        } catch (e) {
          return err('RATIONAL_OVERFLOW');
        }
      },
    }),
  };
}
