/*
 * av-sync.js — SIMON-GRAPHICS-004 audio-master visual sync bridge
 * (research prototype, zero dependencies).
 *
 * When audio runs, the AUDIO clock is the master (it is the hardware clock;
 * the W3C spec explicitly says the audio timeline "may not be synchronized
 * with other clocks in the system"). This module:
 *   1. maps absolute audio-clock seconds -> exact musical beats via an anchor
 *      and an exact tempo map (same contract as lookahead-scheduler);
 *   2. maps beats -> the finite visual frame plan (same arithmetic as the
 *      round-3 shared clock, so existing embeds can be driven from either
 *      clock — the frames are in pattern-beats);
 *   3. fans frames out to independent subscribers (multiple embeds, one
 *      master) with per-subscriber error isolation and detach;
 *   4. estimates drift between the host clock and the audio clock from
 *      paired samples (pure least squares — the measured quantity that
 *      decides how often visual anchors must be refreshed).
 *
 * No ambient clock: all time enters through arguments.
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });
const RAT_SCALE = 1000000;
const numToRat = (x) => ({ n: Math.round(x * RAT_SCALE), d: RAT_SCALE });

export function createAvSync(options) {
  const o = options || {};
  const map = o.tempoMap && o.tempoMap.map ? o.tempoMap.map : o.tempoMap;
  if (!map || typeof map.beatToSeconds !== 'function') return err('AV_NO_TEMPO_MAP');
  const fps = o.fps === undefined ? 12 : o.fps;
  if (!Number.isSafeInteger(fps) || fps <= 0 || fps > 120) return err('AV_FPS_INVALID');
  let totalBeats;
  try {
    totalBeats = R.ratFromPair(o.totalBeats);
  } catch (e) {
    return err('AV_TOTAL_INVALID');
  }
  if (R.ratToNumber(totalBeats) <= 0 || R.ratToNumber(totalBeats) > R.CAPS.maxDuration) return err('AV_TOTAL_RANGE');

  // finite frame plan in beats (same arithmetic as shared-clock.js)
  const frameCount = Math.min(Math.ceil(R.ratToNumber(totalBeats) * fps) + 1, R.CAPS.maxFrames);
  const framePlan = [];
  for (let k = 0; k < frameCount; k++) {
    const t = R.rat(k, fps);
    framePlan.push(R.ratCmp(t, totalBeats) <= 0 ? t : totalBeats);
  }

  let anchor = null; // { beat: rat, audioSec: number, mapSec: rat }
  const subscribers = new Map();
  let nextId = 1;

  function notify(frame) {
    for (const sub of subscribers.values()) {
      if (sub.onFrame) {
        try {
          sub.onFrame(frame);
        } catch (e) {
          sub.errors.push(String(e && e.message ? e.message : e));
        }
      }
    }
  }

  const api = {
    frameCount,
    fps,

    /* setAnchor(beat, audioSec): the audio-clock origin of musical time. */
    setAnchor(beat, audioSec) {
      let b;
      try {
        b = R.ratFromPair(beat);
      } catch (e) {
        return err('AV_ANCHOR_BEAT');
      }
      if (!Number.isFinite(audioSec)) return err('AV_ANCHOR_SEC');
      const m = map.beatToSeconds(b);
      if (!m.ok) return m;
      anchor = { beat: b, audioSec, mapSec: m.value };
      return { ok: true };
    },

    /* beatAtAudio(audioNowSec): exact beat at an absolute audio time. */
    beatAtAudio(audioNowSec) {
      if (!anchor) return err('AV_NO_ANCHOR');
      if (!Number.isFinite(audioNowSec)) return err('AV_CLOCK_INVALID');
      const elapsed = numToRat(audioNowSec - anchor.audioSec);
      const mapNow = { n: anchor.mapSec.n * elapsed.d + elapsed.n * anchor.mapSec.d, d: anchor.mapSec.d * elapsed.d };
      const res = map.secondsToBeat(mapNow);
      return res;
    },

    /* frameAtAudio(audioNowSec): finite frame record in shared-clock shape. */
    frameAtAudio(audioNowSec) {
      const b = this.beatAtAudio(audioNowSec);
      if (!b.ok) return b;
      return this.frameAtBeat(b.value);
    },

    /* frameAtBeat(beat): shared-clock-compatible frame record. */
    frameAtBeat(beat) {
      let b;
      try {
        b = R.ratFromPair(beat);
      } catch (e) {
        return err('AV_BEAT_INVALID');
      }
      const tNum = R.ratToNumber(b);
      if (tNum >= R.ratToNumber(totalBeats)) {
        const frame = { frameIndex: frameCount - 1, t: totalBeats, finished: true };
        notify(frame);
        return { ok: true, frame, finished: true };
      }
      const idx = Math.max(0, Math.min(Math.floor(tNum * fps), frameCount - 1));
      const frame = { frameIndex: idx, t: framePlan[idx], finished: false };
      notify(frame);
      return { ok: true, frame, finished: false };
    },

    /* attach/detach: independent subscribers over one master clock. */
    attach(view) {
      if (!view || (typeof view.onFrame !== 'function')) return err('AV_VIEW_SHAPE');
      const id = view.id !== undefined ? String(view.id) : 'av-' + nextId;
      if (subscribers.has(id)) return err('AV_VIEW_ID_TAKEN');
      nextId += 1;
      const sub = { onFrame: view.onFrame, errors: [] };
      subscribers.set(id, sub);
      return { ok: true, handle: { id, errors: sub.errors, detach: () => { subscribers.delete(id); return { ok: true }; } } };
    },

    subscriberCount: () => subscribers.size,
  };
  return { ok: true, ...api };
}

/*
 * estimateDrift(samples) -> { ok:true, drift } | { ok:false, error }
 * samples: [{ hostMs, audioSec }] paired readings of the two clocks.
 * Fits audioSec = offset + slope · hostMs (least squares).
 *   - slope ≈ 1 → clocks run at the same rate;
 *   - ppm = (slope − 1)·1e6 is the rate difference in parts per million;
 *   - maxResidualMs is the worst sample misfit (jank, quantisation).
 * Pure and deterministic; needs ≥ 3 samples spanning > 0.
 */
export function estimateDrift(samples) {
  if (!Array.isArray(samples) || samples.length < 3) return err('DRIFT_SAMPLES');
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const s of samples) {
    if (!s || !Number.isFinite(s.hostMs) || !Number.isFinite(s.audioSec)) return err('DRIFT_SAMPLE_SHAPE');
    sx += s.hostMs;
    sy += s.audioSec;
    sxx += s.hostMs * s.hostMs;
    sxy += s.hostMs * s.audioSec;
  }
  const n = samples.length;
  const denom = n * sxx - sx * sx;
  if (denom === 0) return err('DRIFT_DEGENERATE');
  const slope = (n * sxy - sx * sy) / denom; // audio-seconds per host-millisecond
  const intercept = (sy - slope * sx) / n;
  let maxResidualMs = 0;
  for (const s of samples) {
    const predicted = intercept + slope * s.hostMs;
    maxResidualMs = Math.max(maxResidualMs, Math.abs(predicted - s.audioSec) * 1000);
  }
  return {
    ok: true,
    drift: {
      n,
      slopePerMs: slope,
      ppm: (slope * 1000 - 1) * 1e6, // audio-seconds per host-second vs 1
      offsetMs: -intercept * 1000,
      maxResidualMs,
    },
  };
}
