/*
 * bench.mjs — SIMON-GRAPHICS-007 measurement harness (deterministic, seeded).
 *
 * Measures, for the two prototypes against their baselines:
 *   - QUALITY: oracle-measured max curve->polyline deviation vs tolerance;
 *     exactness of the EDT against brute force (difference count must be 0);
 *   - SPEED: wall time (process.hrtime) over seeded scenes;
 *   - MEMORY: output bytes (Float64Array / point records);
 *   - CODE COST: module bytes + approximate tokens (chars/4, labelled).
 *
 * Outputs (byte-stable given the same machine + Node):
 *   round7/evidence/flatten-quality.json
 *   round7/evidence/sdf-scaling.json
 *   round7/evidence/code-cost.json
 *
 * Usage: node research/graphics/round7/prototypes/bench/bench.mjs
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  flattenAdaptive, flattenNaiveAdaptive, flattenUniformDeCasteljau,
} from '../lib/flatten.js';
import { squaredEDT } from '../lib/sdf.js';
import { hausdorffEstimate } from '../testing/curve-oracle.js';
import { bruteForceSquaredEDT } from '../testing/grid-oracle.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', '..', 'evidence'); // round7/evidence
fs.mkdirSync(outDir, { recursive: true });
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const write = (name, content) => {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(name + '  sha256:' + sha(content).slice(0, 16) + '…');
};
const ms = (fn) => {
  const t0 = process.hrtime.bigint();
  const value = fn();
  return { value, ms: Number(process.hrtime.bigint() - t0) / 1e6 };
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scene(seed, count, scale) {
  const rng = mulberry32(seed);
  const p = () => ({ x: (rng() - 0.5) * scale, y: (rng() - 0.5) * scale });
  return Array.from({ length: count }, () => [p(), p(), p(), p()]);
}

// ---------- flatten quality/speed/memory ----------
const scenes = [
  { name: 'glass78-sprites-small', curves: scene(20261218, 64, 50) },
  { name: 'complex-svg-large', curves: scene(987654321, 30, 600) },
];
const tolerances = [0.1, 0.5, 2.0];

const flattenResults = [];
for (const s of scenes) {
  for (const tolerance of tolerances) {
    const row = { scene: s.name, tolerance, curves: s.curves.length };
    // method P
    let segs = 0, worst = 0, tMs = 0, miss = 0;
    for (const [p0, p1, p2, p3] of s.curves) {
      const r = ms(() => flattenAdaptive(p0, p1, p2, p3, { tolerance }));
      tMs += r.ms;
      segs += r.value.segments;
      const h = hausdorffEstimate(p0, p1, p2, p3, r.value.points, 1200);
      worst = Math.max(worst, h.curveToPoly);
      if (h.curveToPoly > tolerance) miss += 1;
    }
    row.adaptive = {
      segments: segs, maxDeviation: worst, toleranceMisses: miss,
      buildMs: tMs, outputBytes: segs * 2 * 16 + s.curves.length * 16,
    };
    // naive line-flatness
    segs = 0; worst = 0; tMs = 0; miss = 0;
    for (const [p0, p1, p2, p3] of s.curves) {
      const r = ms(() => flattenNaiveAdaptive(p0, p1, p2, p3, { tolerance }));
      tMs += r.ms;
      segs += r.value.segments;
      const h = hausdorffEstimate(p0, p1, p2, p3, r.value.points, 1200);
      worst = Math.max(worst, h.curveToPoly);
      if (h.curveToPoly > tolerance) miss += 1;
    }
    row.naiveAdaptive = { segments: segs, maxDeviation: worst, toleranceMisses: miss, buildMs: tMs };
    // uniform de Casteljau at the SAME total segment budget adaptive used
    const steps = Math.max(1, Math.round(row.adaptive.segments / s.curves.length));
    segs = 0; worst = 0; tMs = 0; miss = 0;
    for (const [p0, p1, p2, p3] of s.curves) {
      const r = ms(() => flattenUniformDeCasteljau(p0, p1, p2, p3, { steps }));
      tMs += r.ms;
      segs += r.value.segments;
      const h = hausdorffEstimate(p0, p1, p2, p3, r.value.points, 1200);
      worst = Math.max(worst, h.curveToPoly);
      if (h.curveToPoly > tolerance) miss += 1;
    }
    row.uniformMatched = { stepsPerCurve: steps, segments: segs, maxDeviation: worst, toleranceMisses: miss, buildMs: tMs };
    flattenResults.push(row);
  }
}
write('flatten-quality.json', JSON.stringify({ seedNote: 'mulberry32 seeds: 20261218, 987654321', scenes, results: flattenResults }, null, 2) + '\n');

// ---------- sdf scaling ----------
const sdfResults = [];
for (const size of [32, 64, 128, 192, 256]) {
  const rng = mulberry32(size * 7 + 1);
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i++) mask[i] = rng() < 0.15 ? 1 : 0;
  const seed = (x, y) => mask[y * size + x] === 1;
  const fast = ms(() => squaredEDT({ width: size, height: size, seed }));
  const row = {
    size: size + 'x' + size,
    cells: size * size,
    exactEdtMs: fast.ms,
    memoryBytes: fast.value.dist.byteLength,
  };
  if (size <= 128) {
    const brute = ms(() => bruteForceSquaredEDT(size, size, seed));
    let diffs = 0;
    for (let i = 0; i < brute.value.length; i++) if (brute.value[i] !== fast.value.dist[i]) diffs += 1;
    row.bruteForceMs = brute.ms;
    row.speedup = brute.ms / fast.ms;
    row.exactnessDiffs = diffs;
  }
  sdfResults.push(row);
}
write('sdf-scaling.json', JSON.stringify({ algorithm: 'FH2012 lower-envelope EDT (exact)', results: sdfResults }, null, 2) + '\n');

// ---------- code cost ----------
const flattenSrc = fs.readFileSync(path.resolve(here, '..', 'lib', 'flatten.js'), 'utf8');
const sdfSrc = fs.readFileSync(path.resolve(here, '..', 'lib', 'sdf.js'), 'utf8');
const codeCost = {
  note: 'tokens are chars/4 approximations (labeled), not a tokenizer count',
  modules: {
    'flatten.js': { bytes: Buffer.byteLength(flattenSrc), approxTokens: Math.round(flattenSrc.length / 4) },
    'sdf.js': { bytes: Buffer.byteLength(sdfSrc), approxTokens: Math.round(sdfSrc.length / 4) },
  },
};
write('code-cost.json', JSON.stringify(codeCost, null, 2) + '\n');

console.log('bench complete (deterministic scenes, seeded).');
