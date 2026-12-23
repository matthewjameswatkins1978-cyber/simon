// SIMON-EXPRESSIVE-GRAPHICS-001 — reproducible generator for The Living Canvas.
//
// Deterministic: no wall clock, no ambient randomness, no network. Writes all
// editable SVG/JSON/WAV artifacts under research/graphics/expressive/artifacts/.
// PNG and MP4 previews are produced from these SVGs/WAV by the documented
// view-only Edge/ffmpeg commands (see EXPERIMENTS.md).
//
//   node research/graphics/expressive/generate.mjs

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

import {
  artSvg, rat, validateControlBundle, BUNDLE_SCHEMA,
} from "./lib/expressive.js";
import {
  localFixtureBundle, buildGestureStudy, buildImperfectMachineStudy,
  buildImperfectMachineFrame, buildCounterpointFrame, buildCounterpointHero,
  PALETTES,
} from "./lib/studies.js";
import { scoreFromBundle, renderBundleAudio } from "./lib/sound.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "artifacts");
const framesDir = path.join(outDir, "frames");
const sharedDir = path.join(outDir, "shared");
const fixturesDir = path.join(here, "fixtures");
for (const d of [outDir, framesDir, path.join(framesDir, "imperfect-machine"), path.join(framesDir, "counterpoint"), path.join(framesDir, "third-instrument"), sharedDir]) {
  fs.mkdirSync(d, { recursive: true });
}

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");
const nowMs = () => performance.now();
const timings = {};
const artifacts = [];

function writeArtifact(relPath, data, encoding = "utf8") {
  const full = path.join(outDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data, encoding);
  const bytes = typeof data === "string" ? Buffer.byteLength(data, "utf8") : data.length;
  artifacts.push({ path: `artifacts/${relPath.replace(/\\/g, "/")}`, bytes, sha256: sha256(data) });
  return bytes;
}

function svgFor(study) {
  return artSvg({
    width: study.width, height: study.height, background: study.background,
    layers: study.layers, title: study.title,
  });
}

// ---------------------------------------------------------------------------
// 1. THE GESTURE
// ---------------------------------------------------------------------------
let t0 = nowMs();
const gesture = buildGestureStudy();
const gestureSvg = svgFor(gesture);
const gestureBytes = writeArtifact("the-gesture.svg", gestureSvg);
timings.theGestureMs = +(nowMs() - t0).toFixed(2);
writeArtifact("the-gesture.json", JSON.stringify({
  id: gesture.id, title: gesture.title, width: gesture.width, height: gesture.height,
  background: gesture.background, manifest: gesture.manifest,
  stats: gesture.stats,
  layers: gesture.layers.map((l) => ({ name: l.name, elements: l.elements.length })),
  svgBytes: gestureBytes, svgSha256: sha256(gestureSvg),
}, null, 2) + "\n");
console.log(`the-gesture: ${gesture.stats.elements} elements, ${gestureBytes} SVG bytes, ${timings.theGestureMs} ms`);

// ---------------------------------------------------------------------------
// 2. THE IMPERFECT MACHINE (hero proof sheet + 12-frame direct-animation preview)
// ---------------------------------------------------------------------------
t0 = nowMs();
const machine = buildImperfectMachineStudy();
const machineSvg = svgFor(machine);
const machineBytes = writeArtifact("the-imperfect-machine.svg", machineSvg);
const machineFrames = [];
for (let f = 0; f < 12; f++) {
  const frame = buildImperfectMachineFrame(f, 12);
  const svg = artSvg({ width: frame.width, height: frame.height, background: frame.background, layers: frame.layers, title: `The Imperfect Machine — frame ${f}` });
  writeArtifact(`frames/imperfect-machine/frame-${String(f).padStart(2, "0")}.svg`, svg);
  machineFrames.push({ frame: f, elements: frame.stats.elements, drift: frame.drift, memory: frame.memory, interrupted: frame.interrupted, svgBytes: Buffer.byteLength(svg, "utf8") });
}
timings.theImperfectMachineMs = +(nowMs() - t0).toFixed(2);
writeArtifact("the-imperfect-machine.json", JSON.stringify({
  id: machine.id, title: machine.title, width: machine.width, height: machine.height,
  background: machine.background, manifest: machine.manifest, stats: machine.stats,
  layers: machine.layers.map((l) => ({ name: l.name, elements: l.elements.length })),
  frames: machineFrames, svgBytes: machineBytes, svgSha256: sha256(machineSvg),
}, null, 2) + "\n");
console.log(`the-imperfect-machine: ${machine.stats.elements} elements, ${machineBytes} SVG bytes, ${timings.theImperfectMachineMs} ms`);

// ---------------------------------------------------------------------------
// 3. COUNTERPOINT FOR THE EYE (local conforming bundle; 20s / 20 frames @ 1 fps)
// ---------------------------------------------------------------------------
t0 = nowMs();
const localBundle = localFixtureBundle();
if (!validateControlBundle(localBundle).ok) throw new Error("local bundle invalid");
// Write the fixture explicitly (path outside outDir).
const localBundlePath = path.join(fixturesDir, "local-control-bundle.json");
fs.writeFileSync(localBundlePath, JSON.stringify(localBundle) + "\n", "utf8");

const FRAMES3 = 20;
const counterFrames = [];
for (let f = 0; f < FRAMES3; f++) {
  const frame = buildCounterpointFrame(localBundle, f, FRAMES3);
  const svg = artSvg({ width: frame.width, height: frame.height, background: frame.background, layers: frame.layers, title: "Counterpoint for the Eye" });
  writeArtifact(`frames/counterpoint/frame-${String(f).padStart(2, "0")}.svg`, svg);
  counterFrames.push({ frame: f, elements: frame.stats.elements, samples: frame.samples, svgBytes: Buffer.byteLength(svg, "utf8") });
}
const counterHero = buildCounterpointHero(localBundle, rat(27, 1));
const counterHeroSvg = svgFor(counterHero);
const counterHeroBytes = writeArtifact("counterpoint-for-the-eye.svg", counterHeroSvg);
const counterAudio = renderBundleAudio(localBundle, { sampleRate: 44100 });
const counterWavBytes = writeArtifact("counterpoint-for-the-eye.wav", Buffer.from(counterAudio.wav));
timings.counterpointMs = +(nowMs() - t0).toFixed(2);
writeArtifact("counterpoint-for-the-eye.json", JSON.stringify({
  id: "counterpoint-for-the-eye", title: "COUNTERPOINT FOR THE EYE",
  width: counterHero.width, height: counterHero.height, background: counterHero.background,
  bundle: { source: "local conforming fixture (research/graphics/expressive/fixtures/local-control-bundle.json)", schema: BUNDLE_SCHEMA, seed: localBundle.seed, durationSec: localBundle.durationSec, tempoBpm: localBundle.tempoBpm },
  hero: { stats: counterHero.stats, layers: counterHero.layers.map((l) => ({ name: l.name, elements: l.elements.length })), svgBytes: counterHeroBytes, svgSha256: sha256(counterHeroSvg) },
  frames: counterFrames,
  audio: {
    bytes: counterWavBytes, sha256: sha256(Buffer.from(counterAudio.wav)),
    sampleRate: counterAudio.rendered.sampleRate, durationSec: counterAudio.rendered.durationSec,
    peak: counterAudio.rendered.peak, rms: counterAudio.rendered.rms,
    clippedSamples: counterAudio.clippedSamples, polyphonyPeak: counterAudio.rendered.polyphonyPeak,
    eventsRendered: counterAudio.rendered.eventsRendered, scoreEvents: counterAudio.score.length,
    presets: [...new Set(counterAudio.score.map((e) => e.preset))].sort(),
  },
}, null, 2) + "\n");
console.log(`counterpoint-for-the-eye: hero ${counterHero.stats.elements} elements, ${FRAMES3} frames, audio ${counterWavBytes} B (${counterAudio.score.length} score events), ${timings.counterpointMs} ms`);

// ---------------------------------------------------------------------------
// SHARED EXPERIMENT — THE THIRD INSTRUMENT
// Consumes the frozen mathematics bundle (simon.expressive.control-bundle.v1)
// and produces the graphics interpretation + an independent musical result.
// ---------------------------------------------------------------------------
t0 = nowMs();
const sharedBundlePath = path.join(fixturesDir, "shared-control-bundle.json");
const sharedBundleRaw = fs.readFileSync(sharedBundlePath, "utf8");
const sharedBundleSha = sha256(sharedBundleRaw);
const sharedBundle = JSON.parse(sharedBundleRaw);
const checkShared = validateControlBundle(sharedBundle);
if (!checkShared.ok) throw new Error(`shared bundle invalid: ${checkShared.errors.join("; ")}`);

const SHARED_FRAMES = Math.round(sharedBundle.durationSec); // 1 s per frame (8 s)
const sharedFrames = [];
for (let f = 0; f < SHARED_FRAMES; f++) {
  const frame = buildCounterpointFrame(sharedBundle, f, SHARED_FRAMES, { title: "THE THIRD INSTRUMENT" });
  const svg = artSvg({ width: frame.width, height: frame.height, background: frame.background, layers: frame.layers, title: "The Third Instrument — Afterimage / Counterpoint" });
  writeArtifact(`frames/third-instrument/frame-${String(f).padStart(2, "0")}.svg`, svg);
  sharedFrames.push({ frame: f, beat: frame.beat, samples: frame.samples, elements: frame.stats.elements, svgBytes: Buffer.byteLength(svg, "utf8") });
}
const sharedHero = buildCounterpointHero(sharedBundle, rat(15, 2), { title: "THE THIRD INSTRUMENT" });
const sharedHeroSvg = svgFor(sharedHero);
const sharedHeroBytes = writeArtifact("shared/third-instrument.svg", sharedHeroSvg);
const sharedAudio = renderBundleAudio(sharedBundle, { sampleRate: 44100 });
const sharedWavBytes = writeArtifact("shared/third-instrument.wav", Buffer.from(sharedAudio.wav));
timings.sharedThirdInstrumentMs = +(nowMs() - t0).toFixed(2);
writeArtifact("shared/third-instrument.json", JSON.stringify({
  id: "the-third-instrument", title: "THE THIRD INSTRUMENT — AFTERIMAGE / COUNTERPOINT",
  bundle: {
    source: "mathematics peer frozen fixture (F:\\Projects\\simon-expressive-mathematics\\research\\mathematics\\expressive\\artifacts\\counterpoint-bundle.json)",
    schema: sharedBundle.schema, seed: sharedBundle.seed, durationSec: sharedBundle.durationSec,
    sampleRateHz: sharedBundle.sampleRateHz, tempoBpm: sharedBundle.tempoBpm,
    totalBeats: sharedBundle.totalBeats ?? null, sha256: sharedBundleSha, bytes: Buffer.byteLength(sharedBundleRaw, "utf8"),
    channels: Object.keys(sharedBundle.channels), events: sharedBundle.events?.length ?? 0,
  },
  hero: { stats: sharedHero.stats, layers: sharedHero.layers.map((l) => ({ name: l.name, elements: l.elements.length })), svgBytes: sharedHeroBytes, svgSha256: sha256(sharedHeroSvg) },
  frames: sharedFrames,
  audio: {
    bytes: sharedWavBytes, sha256: sha256(Buffer.from(sharedAudio.wav)),
    sampleRate: sharedAudio.rendered.sampleRate, durationSec: sharedAudio.rendered.durationSec,
    peak: sharedAudio.rendered.peak, rms: sharedAudio.rendered.rms,
    clippedSamples: sharedAudio.clippedSamples, polyphonyPeak: sharedAudio.rendered.polyphonyPeak,
    eventsRendered: sharedAudio.rendered.eventsRendered,
    score: sharedAudio.score.map((e) => ({ beat: e.beat, preset: e.preset, step: e.step, velocity: e.velocity })),
  },
  musical_events: sharedBundle.events,
}, null, 2) + "\n");
console.log(`third-instrument (shared): hero ${sharedHero.stats.elements} elements, ${SHARED_FRAMES} frames, audio ${sharedWavBytes} B (${sharedAudio.score.length} score events), ${timings.sharedThirdInstrumentMs} ms`);

// ---------------------------------------------------------------------------
// Measurements (timing is machine-local; deterministic artifacts above are
// hashed separately so replay comparison excludes this file).
// ---------------------------------------------------------------------------
const mem = process.memoryUsage();
writeArtifact("measurements.json", JSON.stringify({
  note: "Machine-local Node v24 timings and memory; not a Pi/GPU/projector performance claim. Artifacts/ hashes above are deterministic; this file is not.",
  node: process.version,
  timingsMs: timings,
  memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, heapTotalBytes: mem.heapTotal, externalBytes: mem.external },
  artifacts: artifacts.slice().sort((a, b) => a.path.localeCompare(b.path)),
  totals: { artifacts: artifacts.length, bytes: artifacts.reduce((s, a) => s + a.bytes, 0) },
}, null, 2) + "\n");

console.log(`wrote ${artifacts.length} artifacts under ${outDir}`);
console.log(`fixtures: shared bundle sha256 ${sharedBundleSha}`);
