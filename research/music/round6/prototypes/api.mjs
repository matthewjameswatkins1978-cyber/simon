// Friendly Simon-facing prototype API for SIMON-MUSIC-006.
// Complex algorithms live behind these small record-in/record-out operations;
// no new Simon syntax is required. Domain failures return { ok:false, code, message }
// rather than throwing, so a future host adapter can map them directly to
// explicit Simon records.

import { solveConstrained, solveRelaxedDP, solveGreedy, VoicingError } from "./voicing.mjs";
import { createGlass78Pattern, renderEvents, measureAliasing, writeWav, SynthError } from "./synth.mjs";

function wrapError(err) {
  if (err instanceof VoicingError || err instanceof SynthError) {
    return { ok: false, code: err.code, message: err.message };
  }
  return { ok: false, code: "INTERNAL_ERROR", message: String(err?.message ?? err) };
}

export function createMusicResearchApi({ tuning, sampleRate = 48000 } = {}) {
  if (tuning === undefined) {
    throw new VoicingError("INVALID_TUNING", "createMusicResearchApi requires explicit tuning");
  }
  const fixedTuning = typeof tuning === "string" ? tuning : { ...tuning };
  return Object.freeze({
    tuning: fixedTuning,
    sampleRate,
    // Proposed friendly Simon surface: music.voice_lead_global(...)
    voiceLead(request) {
      try {
        const mode = request?.mode ?? "constrained";
        const config = {
          tuning: fixedTuning,
          voices: request.voices,
          style: request.style,
          guitar: request.guitar,
          maxSpacing: request.maxSpacing,
          allowUnison: request.allowUnison,
          costModel: request.costModel,
        };
        const fn = mode === "constrained" ? solveConstrained : mode === "relaxed" ? solveRelaxedDP : mode === "greedy" ? solveGreedy : null;
        if (!fn) throw new VoicingError("INVALID_MODE", `Unknown voice-leading mode '${mode}'`);
        const result = fn(config, request.chords);
        return {
          ok: true,
          algorithm: result.algorithm,
          cost: result.cost,
          motionCost: result.motionCost,
          handCost: result.handCost,
          violations: result.violations,
          voicings: result.voicings,
          stats: result.stats,
        };
      } catch (err) {
        return wrapError(err);
      }
    },
    // Proposed friendly Simon surface: audio.glass78(...)
    glass78(options = {}) {
      try {
        const pattern = createGlass78Pattern({ sampleRate, tempoBpm: options.tempoBpm ?? 120 });
        const mode = options.mode ?? "adaa2-lut";
        const rendered = renderEvents(
          {
            tuning: pattern.tuning,
            sampleRate,
            mode,
            tableSize: options.tableSize ?? 4096,
            oversample: options.oversample ?? 4,
            taps: options.taps ?? 63,
            cutoffRatio: options.cutoffRatio ?? 0.95,
            totalFrames: pattern.totalFrames,
            maxPolyphony: options.maxPolyphony ?? 4,
            attackFrames: options.attackFrames ?? 96,
            releaseFrames: options.releaseFrames ?? 128,
          },
          pattern.events,
        );
        const wav = writeWav(rendered.samples, sampleRate);
        return {
          ok: true,
          patternId: pattern.id,
          tuning: pattern.tuning,
          tempoBpm: pattern.tempoBpm,
          totalFrames: pattern.totalFrames,
          events: rendered.render.events,
          tracks: rendered.render.tracks,
          polyphonyPeak: rendered.render.polyphonyPeak,
          stats: rendered.stats,
          render: rendered.render,
          wavBytes: wav.byteLength,
          wavClipped: wav.clipped,
        };
      } catch (err) {
        return wrapError(err);
      }
    },
    // Proposed friendly Simon surface: audio.alias_report(...)
    aliasReport(request) {
      try {
        const frames = request.frames ?? 8192;
        const rendered = renderEvents(
          {
            tuning: fixedTuning,
            sampleRate,
            mode: request.mode ?? "adaa2-lut",
            tableSize: request.tableSize ?? 4096,
            oversample: request.oversample ?? 4,
            taps: request.taps ?? 63,
            totalFrames: frames,
            maxPolyphony: 1,
            attackFrames: 0,
            releaseFrames: 0,
          },
          [
            {
              track: "probe",
              wave: request.wave,
              freq: request.freq,
              startFrame: 0,
              endFrame: frames,
              gain: 1,
            },
          ],
        );
        const metrics = measureAliasing(rendered.samples, sampleRate, request.freq);
        return { ok: true, aliasDb: metrics.aliasDb, stats: rendered.stats, mode: request.mode ?? "adaa2-lut" };
      } catch (err) {
        return wrapError(err);
      }
    },
  });
}
