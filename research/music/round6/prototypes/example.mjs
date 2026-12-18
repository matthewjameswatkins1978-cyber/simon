// Deterministic artifacts + generated WAV for SIMON-MUSIC-006.
// Usage: node research/music/round6/prototypes/example.mjs [--no-write]

import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { solveConstrained, solveRelaxedDP, solveGreedy } from "./voicing.mjs";
import { oracleDP, oracleValidate } from "./voicing_oracle.mjs";
import { SCENARIOS } from "./scenarios.mjs";
import {
  renderOscillator,
  measureAliasing,
  createGlass78Pattern,
  renderEvents,
  writeWav,
} from "./synth.mjs";
import { createMusicResearchApi } from "./api.mjs";

const args = process.argv.slice(2);
const WRITE = !args.includes("--no-write");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifactDir = path.join(root, "artifacts");

function summarizeResult(r) {
  return {
    algorithm: r.algorithm,
    cost: r.cost,
    motionCost: r.motionCost,
    handCost: r.handCost,
    violations: r.violations,
    voicings: r.voicings,
    stats: r.stats,
  };
}

// 1) Music-theory solutions and baseline comparison.
const voicingArtifact = {
  round: "SIMON-MUSIC-006",
  note: "Deterministic voice-leading solutions; costs are integer weighted units (motion*10 + hand*2 + guitar static span+frets).",
  scenarios: [],
};
for (const s of Object.values(SCENARIOS)) {
  const constrained = solveConstrained(s.config, s.chords);
  const relaxed = solveRelaxedDP(s.config, s.chords);
  const greedy = solveGreedy(s.config, s.chords);
  const oracle = oracleDP(s.config, s.chords);
  const check = oracleValidate(s.config, s.chords, constrained.voicings);
  voicingArtifact.scenarios.push({
    id: s.id,
    config: s.config,
    chords: s.chords,
    oracle: { cost: oracle.cost, matchesConstrained: oracle.cost === constrained.cost, validateOk: check.ok, validateCost: check.cost },
    constrained: summarizeResult(constrained),
    relaxed: summarizeResult(relaxed),
    greedy: summarizeResult(greedy),
  });
}

// 2) Seeded synthesis alias metrics for representative waves/frequencies/modes.
const sr = 48000;
const N = 8192;
const df = sr / N;
const probeBins = [61, 107, 173, 251, 383, 509, 601, 743];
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
const aliasArtifact = {
  round: "SIMON-MUSIC-006",
  method: "4-term Blackman-Harris window; harmonic bins within +/-4 bins of k*f0; alias-to-harmonic power ratio in dB; frequencies are exact non-Nyquist-divisor FFT bins",
  sampleRate: sr,
  fftSize: N,
  frequenciesHz: probeBins.map((b) => +(b * df).toFixed(3)),
  cases: [],
};
for (const w of probeWaves) {
  for (const bin of probeBins) {
    const freq = bin * df;
    const row = { wave: w.id, bin, freqHz: +freq.toFixed(3), aliasDb: {} };
    for (const m of modes) {
      const x = renderOscillator(w.wave, freq, sr, N, m.opts);
      row.aliasDb[m.id] = +measureAliasing(x, sr, freq).aliasDb.toFixed(2);
    }
    aliasArtifact.cases.push(row);
  }
}

// 3) Four-track Glass '78 pattern trace and two generated WAV variants.
const pattern = createGlass78Pattern({ sampleRate: sr, tempoBpm: 120 });
const renderByMode = {};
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
  const rendered = renderEvents(cfg, pattern.events);
  renderByMode[m.id] = rendered;
  if (WRITE && (m.id === "naive" || m.id === "adaa2_lut4096")) {
    mkdirSync(artifactDir, { recursive: true });
    const wav = writeWav(rendered.samples, sr);
    const filename = m.id === "naive" ? "glass78_round6_naive.wav" : "glass78_round6_adaa2.wav";
    writeFileSync(path.join(artifactDir, filename), wav.bytes);
  }
}
const primary = renderByMode.adaa2_lut4096;
const glassTraceArtifact = {
  round: "SIMON-MUSIC-006",
  id: pattern.id,
  description: pattern.description,
  tuning: pattern.tuning,
  tempoBpm: pattern.tempoBpm,
  sampleRate: pattern.sampleRate,
  beatFrames: pattern.beatFrames,
  totalBeats: pattern.totalBeats,
  totalFrames: pattern.totalFrames,
  tracks: pattern.tracks,
  events: primary.render.eventTrace,
  polyphonyPeak: primary.render.polyphonyPeak,
  maxPolyphony: primary.render.maxPolyphony,
  renderStats: {
    peak: +primary.stats.peak.toFixed(6),
    rms: +primary.stats.rms.toFixed(6),
    lutCount: primary.render.lutCount,
    lutBytes: primary.render.lutBytes,
    firBytes: primary.render.firBytes,
    oversampleBufferBytes: primary.render.oversampleBufferBytes,
    wavByteLength: 44 + primary.samples.length * 2,
    wavClipped: writeWav(primary.samples, sr).clipped,
  },
  generatedAudio: {
    note: "WAV files are generated locally (gitignored); not auditioned and no subjective quality claim is made.",
    files: WRITE ? ["glass78_round6_naive.wav", "glass78_round6_adaa2.wav"] : [],
  },
};

// 4) Friendly API smoke result (JSON-safe; no samples included).
const api = createMusicResearchApi({ tuning: "12-edo", sampleRate: sr });
const apiVoice = api.voiceLead({
  chords: SCENARIOS.guitar_12edo.chords,
  voices: SCENARIOS.guitar_12edo.config.voices,
  guitar: SCENARIOS.guitar_12edo.config.guitar,
  style: SCENARIOS.guitar_12edo.config.style,
});
const apiGlass = api.glass78({ mode: "adaa2-lut", tableSize: 4096, tempoBpm: 120 });
const apiSmoke = {
  voiceOk: apiVoice.ok,
  voiceCost: apiVoice.ok ? apiVoice.cost : null,
  glassOk: apiGlass.ok,
  glassWavBytes: apiGlass.ok ? apiGlass.wavBytes : null,
  glassClipped: apiGlass.ok ? apiGlass.wavClipped : null,
};

if (WRITE) {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(path.join(artifactDir, "voicing_solutions.json"), JSON.stringify(voicingArtifact, null, 2) + "\n");
  writeFileSync(path.join(artifactDir, "synth_alias_metrics.json"), JSON.stringify(aliasArtifact, null, 2) + "\n");
  writeFileSync(path.join(artifactDir, "glass78_trace.json"), JSON.stringify(glassTraceArtifact, null, 2) + "\n");
  writeFileSync(path.join(artifactDir, "api_smoke.json"), JSON.stringify(apiSmoke, null, 2) + "\n");
}

console.log("SIMON-MUSIC-006 example");
for (const s of voicingArtifact.scenarios) {
  console.log(`voice ${s.id}: constrained ${s.constrained.cost} (viol ${s.constrained.violations.length}) | relaxed ${s.relaxed.cost} (viol ${s.relaxed.violations.length}) | greedy ${s.greedy.cost} (viol ${s.greedy.violations.length}) | oracle ${s.oracle.cost} match=${s.oracle.matchesConstrained}`);
}
const aliasProne = aliasArtifact.cases.filter((r) => r.aliasDb.naive > -80);
for (const mode of ["adaa1_lut4096", "adaa2_lut4096", "oversample4_fir63"]) {
  const mean = aliasProne.reduce((sum, r) => sum + r.aliasDb[mode], 0) / aliasProne.length;
  console.log(`alias mean(${mode}) = ${mean.toFixed(2)} dB on ${aliasProne.length} alias-prone cases`);
}
console.log(`glass78: tracks=${pattern.tracks.length} events=${pattern.events.length} frames=${pattern.totalFrames} polyphony=${primary.render.polyphonyPeak} peak=${primary.stats.peak.toFixed(3)} wav=${44 + primary.samples.length * 2} bytes`);
console.log(`api smoke: ${JSON.stringify(apiSmoke)}`);
if (WRITE) console.log("wrote artifacts under", path.relative(process.cwd(), artifactDir));
