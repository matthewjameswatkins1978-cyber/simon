// SIMON-EXPRESSIVE-GRAPHICS-001 — shared-experiment offline sound renderer.
//
// Zero-dependency pure ESM (browser + Node pure). It does NOT introduce a new
// audio engine: it mirrors the existing Baby Sound preset semantics (plucked
// FM bells, warm slow pad, sub bass, feedback-delay "space", linear attack /
// exponential decay envelopes, peak-safe normalisation) and renders a bounded
// mono 16-bit PCM WAV for the shared audiovisual study. The musical score is
// generated from the same `simon.expressive.control-bundle.v1` that drives the
// graphics, using exact rational beat positions — but the visual events are
// deliberately independent of these musical events.

import {
  rat, ratToNumber, beatToSeconds, ratMul, ratAdd, clamp, clamp01,
  hash2, mulberry32,
} from "./expressive.js";

export const SOUND_LIMITS = Object.freeze({
  maxSeconds: 30,
  minSampleRate: 8000,
  maxSampleRate: 96000,
  maxEvents: 2048,
  maxPolyphony: 16,
});

// Preset table — values follow the semantic controls of Baby Sound factory
// presets (pluck_glass / keys_pluck_piano / pad_warm_nowhere / bass_sub_round),
// reduced to the parameters this offline mono renderer needs.
export const SOUND_PRESETS = Object.freeze({
  pluck: Object.freeze({ kind: "fm", ratio: 3, index: 2.2, indexDecayHz: 1.6, attackSec: 0.002, decaySec: 0.42, sustain: 0.02, releaseSec: 0.12, gain: 0.42, noise: 0.03, space: 0.24, durBeats: 1 }),
  pluck_soft: Object.freeze({ kind: "fm", ratio: 2, index: 1.1, indexDecayHz: 3.5, attackSec: 0.002, decaySec: 0.16, sustain: 0.0, releaseSec: 0.06, gain: 0.22, noise: 0.02, space: 0.18, durBeats: 1 / 3 }),
  bell: Object.freeze({ kind: "fm", ratio: 1.5, index: 1.8, indexDecayHz: 0.9, attackSec: 0.003, decaySec: 1.3, sustain: 0.08, releaseSec: 0.3, gain: 0.32, noise: 0.0, space: 0.36, durBeats: 3 }),
  pad: Object.freeze({ kind: "pad", attackSec: 0.75, decaySec: 1.2, sustain: 0.86, releaseSec: 1.1, gain: 0.2, space: 0.4, durBeats: 4 }),
  bass: Object.freeze({ kind: "sub", attackSec: 0.008, decaySec: 0.24, sustain: 0.75, releaseSec: 0.12, gain: 0.32, space: 0.0, durBeats: 2 }),
});

const SEMITONE_ROOT_HZ = 261.6255653005986; // C4 (12-EDO)
const stepToHz = (step) => SEMITONE_ROOT_HZ * Math.pow(2, step / 12);

function makeRng(seed) {
  // Deterministic LCG per event index (same pattern as baby-sound-render noise).
  let state = (0x9e3779b9 ^ (seed >>> 0)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 2147483648) * 2 - 1;
  };
}

/** Map bundle events to a musical score (sparse by design, independent of visuals). */
export function scoreFromBundle(bundle) {
  const bpm = rat(bundle.tempoBpm.n, bundle.tempoBpm.d);
  const durationSec = bundle.durationSec;
  const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 24, 27, 29]; // dark pentatonic spread
  const seed = bundle.seed ?? 2026;
  const events = [];
  const beatInRange = (b) => {
    const sec = ratToNumber(beatToSeconds(b, bpm));
    return sec >= 0 && sec < durationSec;
  };

  if (Array.isArray(bundle.events) && bundle.events.length > 0) {
    let idx = 0;
    for (const e of bundle.events) {
      if (!e || !e.beat || !beatInRange(e.beat)) continue;
      const kind = String(e.kind ?? "").toLowerCase();
      const value = typeof e.value === "number" && Number.isFinite(e.value) ? clamp(e.value, 0, 1) : 0.5;
      const beat = rat(e.beat.n, e.beat.d);
      if (kind.includes("restless") || kind.includes("ghost") || kind.includes("tick")) {
        events.push({ beat, preset: "pluck_soft", step: scale[(idx * 5 + 3) % scale.length] + 12, velocity: 0.35 + 0.45 * value, seed: seed + idx * 13 });
      } else if (kind.includes("pad") || kind.includes("enter") || kind.includes("suspend")) {
        // Warm two-note pad (root + fifth) for spaciousness.
        const root = kind.includes("enter") ? 0 : kind.includes("suspend") ? 5 : scale[(idx * 3) % 4];
        events.push({ beat, preset: "pad", step: root, velocity: 0.55 + 0.3 * value, seed: seed + idx * 13 });
        events.push({ beat, preset: "pad", step: root + 7, velocity: 0.35 + 0.25 * value, seed: seed + idx * 13 + 1 });
      } else if (kind.includes("resolution") || kind.includes("resolve") || kind.includes("bell") || kind.includes("release")) {
        const root = 5;
        events.push({ beat, preset: "pad", step: root, velocity: 0.58, seed: seed + idx * 13 });
        events.push({ beat: ratAdd(beat, rat(1, 4)), preset: "pad", step: root + 7, velocity: 0.45, seed: seed + idx * 13 + 1 });
        events.push({ beat, preset: "bell", step: root + 12, velocity: 0.42 + 0.2 * value, seed: seed + idx * 13 + 2 });
        events.push({ beat: ratAdd(beat, rat(1, 2)), preset: "bell", step: root + 19, velocity: 0.38 + 0.15 * value, seed: seed + idx * 13 + 3 });
      } else if (kind.includes("bass")) {
        events.push({ beat, preset: "bass", step: (idx % 3) - 24, velocity: 0.7, seed: seed + idx * 13 });
      } else {
        // pluck / note / default
        events.push({ beat, preset: "pluck", step: scale[idx % scale.length] + 12 * (idx % 3 === 0 ? 1 : 0), velocity: 0.48 + 0.38 * value, seed: seed + idx * 13 });
      }
      idx++;
    }
  }

  if (events.length === 0) {
    // Deterministic sparse fallback skeleton when the bundle carries no events.
    const total = bundle.durationSec * ratToNumber(bpm) / 60;
    const beats = [0, 2.5, 4, 6, 8, 12, 16, 20, 24, 28].filter((b) => b < total);
    let i = 0;
    for (const b of beats) {
      events.push({ beat: rat(Math.round(b * 4), 4), preset: "pluck", step: scale[i % scale.length], velocity: 0.55, seed: seed + i * 17 });
      i++;
    }
    events.push({ beat: rat(0, 1), preset: "pad", step: 0, velocity: 0.55, seed: seed + 900 });
    events.push({ beat: rat(Math.round(Math.min(16, total * 0.5) * 4), 4), preset: "pad", step: 7, velocity: 0.45, seed: seed + 901 });
  }

  events.sort((a, b) => ratToNumber(a.beat) - ratToNumber(b.beat) || a.seed - b.seed);
  return events;
}

/** Render a score to mono Float64 samples + metrics (deterministic, bounded). */
export function renderScore(score, { tempoBpm, durationSec, sampleRate = 44100, seed = 2026 } = {}) {
  if (!Array.isArray(score)) throw new Error("renderScore needs a score array");
  if (score.length > SOUND_LIMITS.maxEvents) throw new Error(`event count exceeds ${SOUND_LIMITS.maxEvents}`);
  if (!(durationSec > 0) || durationSec > SOUND_LIMITS.maxSeconds) throw new Error(`durationSec must be in (0,${SOUND_LIMITS.maxSeconds}]`);
  if (!Number.isInteger(sampleRate) || sampleRate < SOUND_LIMITS.minSampleRate || sampleRate > SOUND_LIMITS.maxSampleRate) throw new Error("invalid sampleRate");
  const bpm = rat(tempoBpm?.n ?? 96, tempoBpm?.d ?? 1);
  const totalFrames = Math.floor(durationSec * sampleRate);
  const mix = new Float64Array(totalFrames);

  // Polyphony sweep check (basic boundedness).
  const marks = [];
  for (const ev of score) {
    const startSec = ratToNumber(beatToSeconds(ev.beat, bpm));
    if (startSec < 0 || startSec >= durationSec) continue;
    const preset = SOUND_PRESETS[ev.preset] ?? SOUND_PRESETS.pluck;
    const durSec = ev.durationBeats !== undefined
      ? ratToNumber(beatToSeconds(rat(ev.durationBeats.n ?? Math.round(ev.durationBeats * 4), ev.durationBeats.d ?? 4), bpm))
      : ratToNumber(beatToSeconds(rat(Math.round(preset.durBeats * 12), 12), bpm));
    const startFrame = Math.max(0, Math.floor(startSec * sampleRate));
    const endFrame = Math.min(totalFrames, Math.floor((startSec + durSec + preset.releaseSec) * sampleRate));
    marks.push({ f: startFrame, d: 1 }, { f: endFrame, d: -1 });
  }
  marks.sort((a, b) => a.f - b.f || a.d - b.d);
  let cur = 0, peakPoly = 0;
  for (const m of marks) { cur += m.d; if (cur > peakPoly) peakPoly = cur; }
  if (peakPoly > SOUND_LIMITS.maxPolyphony) throw new Error(`polyphony ${peakPoly} exceeds ${SOUND_LIMITS.maxPolyphony}`);

  let rendered = 0;
  const spaceMax = Math.max(0, ...score.map((ev) => (SOUND_PRESETS[ev.preset] ?? SOUND_PRESETS.pluck).space ?? 0));
  for (let ei = 0; ei < score.length; ei++) {
    const ev = score[ei];
    const preset = SOUND_PRESETS[ev.preset] ?? SOUND_PRESETS.pluck;
    const startSec = ratToNumber(beatToSeconds(ev.beat, bpm));
    if (startSec < 0 || startSec >= durationSec) continue;
    const durSec = ev.durationBeats !== undefined
      ? ratToNumber(beatToSeconds(rat(ev.durationBeats.n ?? Math.round(ev.durationBeats * 4), ev.durationBeats.d ?? 4), bpm))
      : ratToNumber(beatToSeconds(rat(Math.round(preset.durBeats * 12), 12), bpm));
    const startFrame = Math.max(0, Math.floor(startSec * sampleRate));
    const voiceFrames = Math.min(totalFrames - startFrame, Math.floor((durSec + preset.releaseSec) * sampleRate));
    if (voiceFrames <= 0) continue;
    const freq = stepToHz(ev.step ?? 0);
    const velocity = clamp(ev.velocity ?? 0.6, 0, 1);
    const rng = makeRng((ev.seed ?? seed) >>> 0);
    const attackF = Math.max(1, Math.floor(preset.attackSec * sampleRate));
    const decayF = Math.max(1, Math.floor(preset.decaySec * sampleRate));
    const gateF = Math.max(1, Math.floor(durSec * sampleRate));
    const releaseF = Math.max(1, Math.floor(preset.releaseSec * sampleRate));
    const twoPi = Math.PI * 2;

    for (let n = 0; n < voiceFrames; n++) {
      const t = n / sampleRate;
      let s;
      if (preset.kind === "fm") {
        const modEnv = Math.exp(-t * preset.indexDecayHz);
        const phase = twoPi * freq * t;
        s = Math.sin(phase + preset.index * modEnv * Math.sin(phase * preset.ratio + 0.15));
        if (preset.noise > 0) s += rng() * preset.noise;
      } else if (preset.kind === "pad") {
        // Warm additive pad: three slightly detuned partials with slow breathing LFO.
        const lfo = 1 + 0.07 * Math.sin(twoPi * 0.22 * t + (ev.seed ?? 0) * 0.01);
        s = Math.sin(twoPi * freq * t)
          + 0.42 * Math.sin(twoPi * freq * 2.002 * t + 0.3)
          + 0.24 * Math.sin(twoPi * freq * 3.004 * t + 0.7);
        s *= 0.62 * lfo;
      } else {
        // sub bass: sine plus soft second harmonic
        s = Math.sin(twoPi * freq * t) + 0.18 * Math.sin(twoPi * freq * 2 * t);
        s *= 0.7;
      }
      // Envelope: linear attack, exponential decay to sustain, linear release tail.
      let env;
      if (n < attackF) env = n / attackF;
      else if (n < attackF + decayF) {
        const u = (n - attackF) / decayF;
        env = preset.sustain + (1 - preset.sustain) * Math.exp(-3.2 * u);
      } else env = preset.sustain;
      if (n >= gateF) env *= Math.max(0, 1 - (n - gateF) / releaseF);
      const out = s * env * preset.gain * velocity;
      if (Number.isFinite(out)) mix[startFrame + n] += out;
    }
    rendered++;
  }

  // Bounded feedback delay "space" (dotted-quarter-ish = 0.75 beats), matching
  // the Baby Sound renderer's single shared space send.
  if (spaceMax > 0.01) {
    const delayFrames = Math.max(1, Math.floor((60 / ratToNumber(bpm)) * 0.75 * sampleRate));
    const fb = 0.32;
    for (let i = delayFrames; i < totalFrames; i++) {
      const prev = mix[i - delayFrames];
      const prev2 = i - 2 * delayFrames >= 0 ? mix[i - 2 * delayFrames] : 0;
      mix[i] += spaceMax * (prev * (1 - fb) + fb * prev2);
    }
  }

  // Deterministic headroom: normalise to 0.95 peak if it would exceed 1.
  let peak = 0, sumSq = 0;
  for (let i = 0; i < totalFrames; i++) { const v = mix[i]; peak = Math.max(peak, Math.abs(v)); sumSq += v * v; }
  let gainReductionDb = 0;
  if (peak > 0.95) {
    const scale = 0.95 / peak;
    gainReductionDb = 20 * Math.log10(scale);
    for (let i = 0; i < totalFrames; i++) mix[i] *= scale;
    sumSq = 0; for (let i = 0; i < totalFrames; i++) sumSq += mix[i] * mix[i];
    peak = 0.95;
  }
  const rms = Math.sqrt(sumSq / totalFrames);
  let clipped = 0;
  for (let i = 0; i < totalFrames; i++) if (Math.abs(mix[i]) > 1) clipped++;
  return { samples: mix, frames: totalFrames, sampleRate, durationSec: totalFrames / sampleRate, peak, rms, clippedSamples: clipped, polyphonyPeak: peakPoly, eventsRendered: rendered, gainReductionDb };
}

/** Encode mono Float64 samples -> 16-bit PCM WAV bytes (pure Uint8Array). */
export function encodeWav(samples, sampleRate = 44100) {
  const frames = samples.length;
  const dataBytes = frames * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  let clipped = 0;
  for (let i = 0; i < frames; i++) {
    let v = samples[i];
    if (!Number.isFinite(v)) v = 0;
    if (v > 1 || v < -1) { clipped++; v = clamp(v, -1, 1); }
    const s = Math.round(v * 32767);
    view.setInt16(44 + i * 2, s, true);
  }
  return { wav: out, bytes: out.length, clippedSamples: clipped };
}

/** Full counterpoint audio: score from bundle, rendered and encoded. */
export function renderBundleAudio(bundle, { sampleRate = 44100 } = {}) {
  const score = scoreFromBundle(bundle);
  const rendered = renderScore(score, {
    tempoBpm: bundle.tempoBpm,
    durationSec: bundle.durationSec,
    sampleRate,
    seed: bundle.seed ?? 2026,
  });
  const enc = encodeWav(rendered.samples, sampleRate);
  return Object.freeze({
    score,
    rendered,
    wav: enc.wav,
    wavBytes: enc.bytes,
    clippedSamples: enc.clippedSamples,
  });
}
