/**
 * SIMON-CONSOLIDATE-001 — Velvet Funk Revision B Artifact & Synced MP4 Preview Generator
 *
 * Deterministic (seed = 77). Run after `npm run build`:
 *   node examples/baby/velvet_funk_revb/generate.mjs
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runVelvetFunkRevBPipeline } from "./pipeline.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
const tmpFramesDir = path.join(outDir, "_tmp_frames");
fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(tmpFramesDir, { recursive: true, force: true });
fs.mkdirSync(tmpFramesDir, { recursive: true });

const result = runVelvetFunkRevBPipeline({ seed: 77, renderPreviewFrames: true });

const wavPath = path.join(outDir, "velvet_funk_revb.wav");
const midiPath = path.join(outDir, "velvet_funk_revb.mid");
const svgPath = path.join(outDir, "velvet_funk_revb_hero.svg");
const pngPath = path.join(outDir, "velvet_funk_revb_hero.png");
const mp4Path = path.join(outDir, "velvet_funk_revb_preview.mp4");
const htmlPath = path.join(outDir, "velvet_funk_revb_preview.html");
const cartPath = path.join(outDir, "velvet_funk_revb.cartridge.json");
const analysisPath = path.join(outDir, "analysis_bundle.json");

fs.writeFileSync(wavPath, result.media.wav);
fs.writeFileSync(midiPath, result.media.midi);
fs.writeFileSync(svgPath, result.media.heroSvg, "utf8");
fs.writeFileSync(pngPath, result.media.heroPng);
fs.writeFileSync(cartPath, JSON.stringify(result.cartridge, null, 2), "utf8");

for (const frame of result.media.previewFrames) {
  const fPath = path.join(tmpFramesDir, `frame-${String(frame.frameIndex).padStart(4, "0")}.png`);
  fs.writeFileSync(fPath, frame.png);
}

execFileSync(
  "ffmpeg",
  [
    "-y",
    "-framerate",
    String(result.timebase.fps),
    "-i",
    path.join(tmpFramesDir, "frame-%04d.png"),
    "-i",
    wavPath,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4Path,
  ],
  { stdio: "pipe" }
);

fs.rmSync(tmpFramesDir, { recursive: true, force: true });

const mp4Bytes = fs.statSync(mp4Path).size;

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Velvet Funk Revision B — Synchronised Preview</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #1a1410; color: #f2ece0; margin: 2rem; }
    .card { max-width: 720px; margin: 0 auto; }
    video, img { width: 100%; border: 1px solid #6b5d4d; border-radius: 6px; background: #f2ece0; }
    .meta { font-size: 0.9rem; color: #d98e32; margin: 0.75rem 0 1.5rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Velvet Funk — Revision B (98 BPM · 9 bars · 4-Framework Integration)</h1>
    <div class="meta">
      Audio: ${result.media.measuredTiming.audioDurationSec.toFixed(4)} s (${result.media.measuredTiming.audioTotalFrames} samples @ ${result.media.measuredTiming.audioSampleRate} Hz) ·
      Video: ${result.media.measuredTiming.videoDurationSec.toFixed(4)} s (${result.media.measuredTiming.videoTotalFrames} frames @ ${result.media.measuredTiming.previewFps} fps) ·
      Delta: ${result.media.measuredTiming.avDeltaSec.toFixed(4)} s
    </div>
    <video controls src="./velvet_funk_revb_preview.mp4"></video>
    <h2>Hero Plate (Editable SVG)</h2>
    <img src="./velvet_funk_revb_hero.svg" alt="Velvet Funk Revision B Hero Plate" />
  </div>
</body>
</html>
`;
fs.writeFileSync(htmlPath, html, "utf8");

fs.writeFileSync(
  analysisPath,
  JSON.stringify(
    {
      seed: result.seed,
      steps: result.steps,
      connectTraceHash: result.connectTraceHash,
      reopenedTraceHash: result.reopenedTraceHash,
      reloadMediaMatches: result.reloadMediaMatches,
      measuredTiming: result.media.measuredTiming,
      beatSamplesCount: result.media.beatSamplesCount,
      hostHandles: result.hostHandles,
      discovery: result.discovery,
      reports: result.reports,
      harmonyEars: result.media.harmonyEars,
      spectralSummary: result.media.spectralSummary,
    },
    null,
    2
  ),
  "utf8"
);

console.log(
  JSON.stringify(
    {
      ok: true,
      seed: result.seed,
      connectTraceHash: result.connectTraceHash,
      reopenedTraceHash: result.reopenedTraceHash,
      reloadMediaMatches: result.reloadMediaMatches,
      beatSamplesCount: result.media.beatSamplesCount,
      measuredTiming: result.media.measuredTiming,
      artifacts: {
        wav: { bytes: result.media.wav.length, sha256: result.media.wavSha256 },
        midi: { bytes: result.media.midi.length, sha256: result.media.midiSha256 },
        heroSvg: { bytes: Buffer.byteLength(result.media.heroSvg, "utf8"), sha256: result.media.heroSvgSha256 },
        heroPng: { bytes: result.media.heroPng.length, sha256: result.media.pngSha256 },
        previewMp4: { bytes: mp4Bytes },
      },
    },
    null,
    2
  )
);
