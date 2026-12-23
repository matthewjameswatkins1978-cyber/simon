// SIMON-EXPRESSIVE-MATHS-001 — host-side sound projection of the maths studies.
// Uses the existing Baby Sound offline renderer and WAV encoder read-only from
// the sibling checkout. No audio code is duplicated here and no file in the
// Baby Sound repository is modified.
//
// Run after generating artifacts and building Baby Sound:
//   node research/mathematics/expressive/prototypes/render-sound.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const artifacts = path.join(here, "..", "artifacts");
const soundRoot = path.resolve(here, "../../../../../simon-baby-sound");
const soundModule = path.join(soundRoot, "dist/src/host/baby-sound-render.js");

if (!fs.existsSync(soundModule)) {
  throw new Error(`Baby Sound build not found at ${soundModule}; run npm run build in F:\\Projects\\simon-baby-sound`);
}
const { renderBabyScore, analyseSamples } = await import(pathToFileURL(soundModule).href);
const grants = Object.freeze({ allowedCapabilities: new Set(["audio.render_wav"]) });

const jobs = [
  ["gesture-score.json", "gesture"],
  ["imperfect-machine-score.json", "imperfect-machine"],
  ["counterpoint-score.json", "counterpoint"],
];

const report = {
  schema: "simon.expressive.sound-renders.v1",
  engine: "existing sibling F:/Projects/simon-baby-sound/dist/src/host/baby-sound-render.js",
  grantedCapabilities: ["audio.render_wav"],
  sampleRate: 48000,
  renders: [],
};

for (const [scoreFile, name] of jobs) {
  const score = JSON.parse(fs.readFileSync(path.join(artifacts, scoreFile), "utf8"));
  const started = performance.now();
  const result = renderBabyScore(score, grants, { sampleRate: report.sampleRate, maxSeconds: 30 });
  const elapsedMs = performance.now() - started;
  const wavName = `${name}.wav`;
  fs.writeFileSync(path.join(artifacts, wavName), result.wav);
  const actualSha256 = crypto.createHash("sha256").update(result.wav).digest("hex");
  if (actualSha256 !== result.sha256) {
    throw new Error(`WAV hash mismatch for ${name}: renderer ${result.sha256}, file ${actualSha256}`);
  }
  const analysis = analyseSamples(result.samples, result.sampleRate, result.clippedSamples);
  const entry = {
    name,
    scoreFile,
    wavFile: wavName,
    elapsedMs: Math.round(elapsedMs * 1000) / 1000,
    sha256: actualSha256,
    wavBytes: result.wavBytes,
    frames: result.frames,
    sampleRate: result.sampleRate,
    eventsRendered: result.eventsRendered,
    polyphonyPeak: result.polyphonyPeak,
    lutBytes: result.lutBytes,
    peak: result.peak,
    rms: result.rms,
    clippedSamples: result.clippedSamples,
    gainReductionDb: result.gainReductionDb,
    // Deterministic bound estimate, not a JS heap measurement.
    workingArrayBytesEstimate: result.frames * 8 + result.wavBytes,
    analysis,
  };
  report.renders.push(entry);
  console.log(`${name}: ${result.wavBytes} B, ${result.frames} frames, ${elapsedMs.toFixed(2)} ms, sha256 ${actualSha256.slice(0, 12)}…`);
}

fs.writeFileSync(path.join(artifacts, "sound-renders.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
