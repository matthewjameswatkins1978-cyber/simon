// SIMON-MUSIC-006 measurement bench: voice leading, synthesis, memory, code/token costs.
// Usage: node research/music/round6/prototypes/bench.mjs [--write]

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { solveConstrained, solveRelaxedDP, solveGreedy } from "./voicing.mjs";
import { oracleDP, oracleValidate } from "./voicing_oracle.mjs";
import { SCENARIOS, seededKeyboard12, seededGuitar12, seededMicrotonal19 } from "./scenarios.mjs";
import {
  renderOscillator,
  measureAliasing,
  signalStats,
  createGlass78Pattern,
  renderEvents,
  writeWav,
  SYNTH_LIMITS,
} from "./synth.mjs";

const args = process.argv.slice(2);
const WRITE = args.includes("--write");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function timeMedian(fn, { warmup = 1, iters = 5 } = {}) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    const result = fn();
    times.push(performance.now() - t0);
    if (i === 0) var first = result;
  }
  return { medianMs: median(times), minMs: Math.min(...times), maxMs: Math.max(...times), result: first };
}

function hash64(samples) {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  const buf = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  for (let i = 0; i < buf.length; i++) {
    h ^= BigInt(buf[i]);
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, "0");
}

// ---------- voice-leading measurements ----------
const fixedVoicing = [];
for (const s of Object.values(SCENARIOS)) {
  const constrained = timeMedian(() => solveConstrained(s.config, s.chords), { warmup: 1, iters: 5 });
  const relaxed = timeMedian(() => solveRelaxedDP(s.config, s.chords), { warmup: 1, iters: 5 });
  const greedy = timeMedian(() => solveGreedy(s.config, s.chords), { warmup: 1, iters: 5 });
  const oracle = oracleDP(s.config, s.chords);
  fixedVoicing.push({
    id: s.id,
    tuning: s.config.tuning,
    chords: s.chords.length,
    voices: s.config.voices.length,
    constrainedMs: +constrained.medianMs.toFixed(3),
    relaxedMs: +relaxed.medianMs.toFixed(3),
    greedyMs: +greedy.medianMs.toFixed(3),
    candidateCounts: constrained.result.stats.candidateCounts,
    transitionsTested: constrained.result.stats.transitionsTested,
    constrainedCost: constrained.result.cost,
    relaxedCost: relaxed.result.cost,
    greedyCost: greedy.result.cost,
    constrainedViolations: constrained.result.violations.length,
    relaxedViolations: relaxed.result.violations.length,
    greedyViolations: greedy.result.violations.length,
    oracleCost: oracle.cost,
    oracleMatches: oracle.cost === constrained.result.cost,
    algorithmicBytes: constrained.result.stats.candidateCounts.reduce((a, b) => a + b, 0) * s.config.voices.length * 8
      + Math.max(...constrained.result.stats.candidateCounts) * 8 * 2,
  });
}

const corpusSeeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const corpusDefs = [
  ["keyboard12", seededKeyboard12],
  ["guitar12", seededGuitar12],
  ["micro19", seededMicrotonal19],
];
const corpus = [];
for (const [name, maker] of corpusDefs) {
  const constrainedTimes = [];
  const relaxedTimes = [];
  let oracleMismatches = 0;
  let constraintViolations = 0;
  let baselineViolations = 0;
  let totalTransitions = 0;
  let totalCost = 0;
  let totalBaselineCost = 0;
  for (const seed of corpusSeeds) {
    const s = maker(seed);
    const c0 = performance.now();
    const c = solveConstrained(s.config, s.chords);
    constrainedTimes.push(performance.now() - c0);
    const r0 = performance.now();
    const r = solveRelaxedDP(s.config, s.chords);
    relaxedTimes.push(performance.now() - r0);
    const o = oracleDP(s.config, s.chords);
    if (o.cost !== c.cost) oracleMismatches++;
    const v = oracleValidate(s.config, s.chords, c.voicings);
    if (!v.ok) constraintViolations += v.violations.length;
    baselineViolations += r.violations.length;
    totalTransitions += c.stats.transitionsTested;
    totalCost += c.cost;
    totalBaselineCost += r.cost;
  }
  corpus.push({
    corpus: name,
    seeds: corpusSeeds.length,
    constrainedMedianMs: +median(constrainedTimes).toFixed(3),
    constrainedMaxMs: +Math.max(...constrainedTimes).toFixed(3),
    relaxedMedianMs: +median(relaxedTimes).toFixed(3),
    oracleMismatches,
    constraintViolations,
    relaxedViolations: baselineViolations,
    meanTransitionsTested: +(totalTransitions / corpusSeeds.length).toFixed(1),
    meanConstrainedCost: +(totalCost / corpusSeeds.length).toFixed(2),
    meanRelaxedCost: +(totalBaselineCost / corpusSeeds.length).toFixed(2),
  });
}

// rough heap delta for one larger solve (observed; GC-dependent)
if (global.gc) global.gc();
const heapBefore = process.memoryUsage().heapUsed;
const memoryProbe = solveConstrained(SCENARIOS.keyboard_12edo.config, SCENARIOS.keyboard_12edo.chords);
const retained = memoryProbe;
const heapAfter = process.memoryUsage().heapUsed;
const voicingMemory = {
  heapBeforeBytes: heapBefore,
  heapAfterBytes: heapAfter,
  heapDeltaBytes: heapAfter - heapBefore,
  retainedVoicings: retained.voicings.length,
  note: global.gc ? "global.gc called before measurement" : "run with node --expose-gc for cleaner heap delta",
};

// ---------- synthesis measurements ----------
const sr = 48000;
const N = 8192;
const df = sr / N;
const probeBins = [61, 107, 173, 251, 383, 509, 601, 743];
const probeFreqs = probeBins.map((b) => b * df);
const probeWaves = [
  { id: "sine", wave: { kind: "sine" } },
  { id: "pd_b0.10", wave: { kind: "pd", break: 0.1 } },
  { id: "pd_b0.25", wave: { kind: "pd", break: 0.25 } },
  { id: "fm_r3_i1.6", wave: { kind: "fm", index: 1.6, ratio: 3 } },
  { id: "fm_r3_i2.5", wave: { kind: "fm", index: 2.5, ratio: 3 } },
];
const modes = [
  { id: "naive", opts: { mode: "naive" } },
  { id: "adaa1_lut4096", opts: { mode: "adaa-lut", tableSize: 4096 } },
  { id: "adaa2_lut4096", opts: { mode: "adaa2-lut", tableSize: 4096 } },
  { id: "oversample4_fir63", opts: { mode: "oversample", oversample: 4, taps: 63 } },
];
const aliasCases = [];
let timingProbe = {};
for (const w of probeWaves) {
  for (const freq of probeFreqs) {
    const row = { wave: w.id, freqHz: +freq.toFixed(3), bin: Math.round(freq / df), modes: {} };
    for (const m of modes) {
      const x = renderOscillator(w.wave, freq, sr, N, m.opts);
      const metrics = measureAliasing(x, sr, freq);
      row.modes[m.id] = +metrics.aliasDb.toFixed(2);
    }
    aliasCases.push(row);
    if (w.id === "pd_b0.10" && row.bin === 173) timingProbe = row;
  }
}
const aliasRows = aliasCases.filter((r) => r.modes.naive > -80);
const aggregateAlias = {
  totalCases: aliasCases.length,
  aliasProneCases: aliasRows.length,
  meanAliasDb: Object.fromEntries(
    modes.map((m) => [m.id, +(aliasRows.reduce((s, r) => s + r.modes[m.id], 0) / Math.max(1, aliasRows.length)).toFixed(2)]),
  ),
  meanImprovementDb: Object.fromEntries(
    modes.filter((m) => m.id !== "naive").map((m) => [
      m.id,
      +(aliasRows.reduce((s, r) => s + (r.modes.naive - r.modes[m.id]), 0) / Math.max(1, aliasRows.length)).toFixed(2),
    ]),
  ),
};

const tableSizeSweep = [];
const sweepWave = { kind: "fm", index: 2.5, ratio: 3 };
const sweepFreq = 173 * df;
for (const K of [256, 512, 1024, 2048, 4096, 8192, 16384]) {
  const row = { tableSize: K, lutBytesPerWave: K * 8 };
  for (const mode of ["naive", "adaa-lut", "adaa2-lut"]) {
    const x = mode === "naive"
      ? renderOscillator(sweepWave, sweepFreq, sr, N, { mode: "naive" })
      : renderOscillator(sweepWave, sweepFreq, sr, N, { mode, tableSize: K });
    row[mode] = +measureAliasing(x, sr, sweepFreq).aliasDb.toFixed(2);
  }
  tableSizeSweep.push(row);
}

const oscTiming = [];
const oscFreq = 64 * df;
const oscFrames = 48000;
for (const m of modes) {
  const t = timeMedian(() => renderOscillator(probeWaves[1].wave, oscFreq, sr, oscFrames, m.opts), { warmup: 1, iters: 5 });
  oscTiming.push({
    mode: m.id,
    frames: oscFrames,
    medianMs: +t.medianMs.toFixed(3),
    samplesPerSec: Math.round(oscFrames / (t.medianMs / 1000)),
  });
}

const pattern = createGlass78Pattern({ sampleRate: sr, tempoBpm: 120 });
const glassRenders = [];
for (const m of modes) {
  const cfg = {
    tuning: pattern.tuning,
    sampleRate: sr,
    ...m.opts,
    totalFrames: pattern.totalFrames,
    maxPolyphony: 4,
    attackFrames: 96,
    releaseFrames: 128,
  };
  const t = timeMedian(() => renderEvents(cfg, pattern.events), { warmup: 1, iters: 2 });
  const r = t.result;
  const second = renderEvents(cfg, pattern.events);
  const hash1 = hash64(r.samples);
  const hash2 = hash64(second.samples);
  const wav = writeWav(r.samples, sr);
  glassRenders.push({
    mode: m.id,
    medianMs: +t.medianMs.toFixed(2),
    realtimeFactor: +(4000 / t.medianMs).toFixed(1),
    peak: +r.stats.peak.toFixed(4),
    rms: +r.stats.rms.toFixed(4),
    polyphonyPeak: r.render.polyphonyPeak,
    events: r.render.events,
    tracks: r.render.tracks.length,
    lutCount: r.render.lutCount,
    lutBytes: r.render.lutBytes,
    firBytes: r.render.firBytes,
    oversampleBufferBytes: r.render.oversampleBufferBytes,
    deterministic: hash1 === hash2,
    samplesHash: hash1,
    wavByteLength: wav.byteLength,
    wavClipped: wav.clipped,
  });
}

// ---------- code and token cost ----------
let countTokens = null;
const tokenizerPath = process.env.GPT_TOKENIZER_PATH ?? "F:/Projects/simon/node_modules/gpt-tokenizer/esm/main.js";
if (existsSync(tokenizerPath)) {
  const mod = await import(pathToFileURL(tokenizerPath).href);
  countTokens = mod.countTokens ?? null;
}
const codeFiles = [
  "prototypes/voicing.mjs",
  "prototypes/synth.mjs",
  "prototypes/api.mjs",
  "prototypes/voicing_oracle.mjs",
  "prototypes/synth_oracle.mjs",
  "prototypes/scenarios.mjs",
  "prototypes/round6.test.mjs",
  "prototypes/bench.mjs",
  "prototypes/example.mjs",
];
const codeCosts = {};
let totalBytes = 0;
let totalLines = 0;
let totalTokens = 0;
for (const rel of codeFiles) {
  const full = path.join(root, rel);
  if (!existsSync(full)) continue;
  const text = readFileSync(full, "utf8");
  const bytes = Buffer.byteLength(text, "utf8");
  const lines = text.split("\n").length;
  const tokens = countTokens ? countTokens(text) : null;
  codeCosts[rel] = { bytes, lines, tokens };
  totalBytes += bytes;
  totalLines += lines;
  if (tokens !== null) totalTokens += tokens;
}
const codeSummary = {
  tokenizer: countTokens ? "gpt-tokenizer@4.1.2 default countTokens (read-only from production node_modules)" : "unavailable",
  totalBytes,
  totalLines,
  totalTokens: countTokens ? totalTokens : null,
  engineOnly: {
    bytes: codeCosts["prototypes/voicing.mjs"].bytes + codeCosts["prototypes/synth.mjs"].bytes + codeCosts["prototypes/api.mjs"].bytes,
    lines: codeCosts["prototypes/voicing.mjs"].lines + codeCosts["prototypes/synth.mjs"].lines + codeCosts["prototypes/api.mjs"].lines,
    tokens: countTokens
      ? codeCosts["prototypes/voicing.mjs"].tokens + codeCosts["prototypes/synth.mjs"].tokens + codeCosts["prototypes/api.mjs"].tokens
      : null,
  },
  files: codeCosts,
};

const report = {
  round: "SIMON-MUSIC-006",
  node: process.version,
  platform: `${process.platform}/${process.arch}`,
  observedAt: new Date().toISOString(),
  voiceLeading: {
    fixedScenarios: fixedVoicing,
    seededCorpus: corpus,
    memory: voicingMemory,
  },
  synthesis: {
    sampleRate: sr,
    fftSize: N,
    probeFrequenciesHz: probeFreqs.map((f) => +f.toFixed(3)),
    modes: modes.map((m) => ({ id: m.id, opts: m.opts })),
    aliasCases,
    aggregateAlias,
    tableSizeSweepFmLowFreq: tableSizeSweep,
    oscillatorTiming: oscTiming,
    glass78: {
      patternId: pattern.id,
      tracks: pattern.tracks.length,
      events: pattern.events.length,
      totalFrames: pattern.totalFrames,
      totalSeconds: pattern.totalFrames / sr,
      renders: glassRenders,
    },
  },
  codeCosts: codeSummary,
  synthLimits: SYNTH_LIMITS,
};

console.log(`Node ${process.version} ${process.platform}/${process.arch}`);
console.log("\n[voice-leading fixed scenarios]");
for (const r of fixedVoicing) {
  console.log(`${r.id}: constrained ${r.constrainedCost} (${r.constrainedMs}ms, viol ${r.constrainedViolations}) | relaxed ${r.relaxedCost} (${r.relaxedMs}ms, viol ${r.relaxedViolations}) | greedy ${r.greedyCost} (${r.greedyMs}ms, viol ${r.greedyViolations}) | oracle ${r.oracleCost} match=${r.oracleMatches}`);
}
console.log("\n[voice-leading seeded corpus]");
for (const r of corpus) {
  console.log(`${r.corpus}: constrained median ${r.constrainedMedianMs}ms max ${r.constrainedMaxMs}ms | oracleMismatches ${r.oracleMismatches} | constraintViolations ${r.constraintViolations} | relaxedViolations ${r.relaxedViolations} | meanCost ${r.meanConstrainedCost} vs ${r.meanRelaxedCost}`);
}
console.log("\n[alias mean on alias-prone cases]");
console.log(JSON.stringify(aggregateAlias));
console.log("\n[Glass 78 full 4s four-track render]");
for (const r of glassRenders) {
  console.log(`${r.mode}: ${r.medianMs}ms (${r.realtimeFactor}x realtime) peak ${r.peak} rms ${r.rms} lut ${r.lutBytes}B osBuf ${r.oversampleBufferBytes}B det ${r.deterministic} wav ${r.wavByteLength}B`);
}
console.log("\n[code/token cost]");
console.log(JSON.stringify({ totalBytes: codeSummary.totalBytes, totalLines: codeSummary.totalLines, totalTokens: codeSummary.totalTokens, engineOnly: codeSummary.engineOnly }));

if (WRITE) {
  const artifacts = path.join(root, "artifacts");
  mkdirSync(artifacts, { recursive: true });
  const out = path.join(artifacts, "bench_report.json");
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  console.log("\nwrote", path.relative(process.cwd(), out));
}
