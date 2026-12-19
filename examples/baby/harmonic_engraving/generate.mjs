/**
 * SIMON-BABY-INTEGRATE-002 — Harmonic Engraving Artifact Generator
 *
 * Deterministic (seed = 42). Run after `npm run build`:
 *   node examples/baby/harmonic_engraving/generate.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runHarmonicEngravingPipeline } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
const framesDir = path.join(outDir, "frames");
fs.mkdirSync(framesDir, { recursive: true });

const result = runHarmonicEngravingPipeline({ seed: 42 });

const wavPath = path.join(outDir, "harmonic_engraving.wav");
const midiPath = path.join(outDir, "harmonic_engraving.mid");
const svgPath = path.join(outDir, "harmonic_engraving.svg");
const pngPath = path.join(outDir, "harmonic_engraving.png");
const cartPath = path.join(outDir, "harmonic_engraving.cartridge.json");
const analysisPath = path.join(outDir, "analysis_bundle.json");

fs.writeFileSync(wavPath, result.media.wav);
fs.writeFileSync(midiPath, result.media.midi);
fs.writeFileSync(svgPath, result.media.heroSvg, "utf8");
fs.writeFileSync(pngPath, result.media.png);
fs.writeFileSync(cartPath, JSON.stringify(result.cartridge, null, 2), "utf8");

for (let i = 0; i < result.media.storyboardFrames.length; i++) {
  const f = result.media.storyboardFrames[i];
  fs.writeFileSync(path.join(framesDir, `frame-${String(i).padStart(2, "0")}.svg`), f.svg, "utf8");
}

const bundle = {
  title: "Harmonic Engraving",
  seed: result.seed,
  timebase: {
    tempoBpm: "120/1",
    meter: "4/4",
    sampleRate: result.timebase.sampleRate,
    fps: result.timebase.fps,
    frames: result.frames,
    steps: result.steps,
  },
  artifacts: {
    wav: { file: "out/harmonic_engraving.wav", bytes: result.media.wav.length, sha256: result.media.wavSha256 },
    midi: { file: "out/harmonic_engraving.mid", bytes: result.media.midi.length, sha256: result.media.midiSha256 },
    svg: { file: "out/harmonic_engraving.svg", bytes: Buffer.byteLength(result.media.heroSvg, "utf8"), sha256: result.media.heroSvgSha256 },
    png: { file: "out/harmonic_engraving.png", bytes: result.media.png.length, sha256: result.media.pngSha256 },
    samplingMode: result.media.samplingMode,
    storyboardFrames: result.media.storyboardFrames.map((f, i) => ({
      file: `out/frames/frame-${String(i).padStart(2, "0")}.svg`,
      frameIndex: f.frameIndex,
      sha256: f.sha256,
    })),
    cartridge: {
      file: "out/harmonic_engraving.cartridge.json",
      connectTraceHash: result.connectTraceHash,
      reopenedTraceHash: result.reopenedTraceHash,
      reloadMediaMatches: result.reloadMediaMatches,
    },
  },
  hostHandles: result.hostHandles,
  reports: result.reports,
};
fs.writeFileSync(analysisPath, JSON.stringify(bundle, null, 2), "utf8");

console.log(JSON.stringify({ ok: true, artifacts: bundle.artifacts }, null, 2));
