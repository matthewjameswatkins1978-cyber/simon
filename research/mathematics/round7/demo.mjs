// SIMON-MATH-007 round7 demo — cross-media proof: one mathematical object
// (the exact rotation/spiral cell) renders the entire audio artifact.
//
// Segments:
//   0.0 - 1.0 s : 440 Hz sustained tone  (undamped rotation cell)
//   1.0 - 3.0 s : 880 Hz damped ping     (spiral cell, gamma = 3 s^-1)
//
// Every sample is checked against its closed-form oracle (Math.sin /
// analytic underdamped solution). Writes:
//   artifacts/tone.wav          (16-bit PCM, 44100 Hz mono)
//   artifacts/tone-metrics.json (measured max abs error per segment)
//
// Run: node research/mathematics/round7/demo.mjs

import * as osc from "./osc.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SR = 44100;
const N = 2 * SR;
const samples = new Float64Array(N);
const metrics = {};

// Segment 1: sustained tone via undamped rotation cell.
{
  const f = 440;
  const cell = osc.exactOscillator({ omega: 2 * Math.PI * f, dt: 1 / SR, x0: 1, v0: 0 });
  let maxErr = 0;
  for (let i = 0; i < SR; i++) {
    cell.step();
    const t = (i + 1) / SR;
    const oracle = Math.cos(2 * Math.PI * f * t);
    const s = 0.2 * cell.x;
    maxErr = Math.max(maxErr, Math.abs(cell.x - oracle));
    samples[i] = s;
  }
  metrics.tone440 = { maxAbsCellError: maxErr, note: "cell.x vs Math.cos oracle, 1 s" };
}

// Segment 2: damped ping via spiral cell (underdamped, gamma < omega0).
{
  const f = 880, gamma = 3, w0 = 2 * Math.PI * f;
  const cell = osc.exactDampedOscillator({ omega0: w0, gamma, dt: 1 / SR, x0: 1, v0: 0 });
  const wd = Math.sqrt(w0 * w0 - gamma * gamma);
  const B = gamma / wd; // v0 = 0
  let maxErr = 0;
  for (let i = 0; i < SR; i++) {
    cell.step();
    const t = (i + 1) / SR;
    const oracle = Math.exp(-gamma * t) * (Math.cos(wd * t) + B * Math.sin(wd * t));
    maxErr = Math.max(maxErr, Math.abs(cell.x - oracle));
    samples[SR + i] = 0.35 * cell.x;
  }
  metrics.ping880 = { maxAbsCellError: maxErr, note: "cell.x vs analytic envelope, 1 s" };
}

let peak = 0;
for (const s of samples) peak = Math.max(peak, Math.abs(s));

// WAV writer (16-bit PCM mono, same header layout as round5 synth).
function wavPcm16(mono, sampleRate) {
  const n = mono.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, mono[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

const here = dirname(fileURLToPath(import.meta.url));
const artifacts = join(here, "artifacts");
mkdirSync(artifacts, { recursive: true });
writeFileSync(join(artifacts, "tone.wav"), wavPcm16(samples, SR));
metrics.wav = { sampleRate: SR, seconds: 2, peak, bytes: 44 + N * 2 };
writeFileSync(join(artifacts, "tone-metrics.json"), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));
