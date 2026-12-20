// SIMON-VISUAL-MATHS-001 — host Node benchmark. This is not Raspberry Pi data.
// Run: node research/mathematics/visual-maths/prototypes/bench.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

import { closedGrid, lissajousPoint, rotorPositions } from "./harmonic.mjs";
import { boundedJitter, iterateFeedback, morphPolylines, perturbedLattice, resamplePolyline } from "./control.mjs";
import { grayScottStep, interpretTurtle, lifeStep, rewriteLSystem, seedGrayScott } from "./systems.mjs";

function measure(name, units, iterations, fn) {
  for (let i = 0; i < Math.min(3, iterations); i++) fn();
  const t0 = performance.now();
  let check = 0;
  for (let i = 0; i < iterations; i++) check += fn() ? 1 : 0;
  const ms = performance.now() - t0;
  return {
    name, units, iterations,
    totalMs: Number(ms.toFixed(4)),
    msPerIteration: Number((ms / iterations).toFixed(6)),
    nsPerUnit: Number(((ms * 1e6) / (iterations * units)).toFixed(2)),
    checksum: Number(check.toFixed(0)),
  };
}

export function runBench() {
  const rotors = [1, 2, 3, 4, 5].map((h) => ({ radius: 1 / h, velocity: h, phase: h * 0.2 }));
  const lattice = perturbedLattice({ cols: 64, rows: 64, spacing: 8, seed: 1234, amount: 3, quantize: 0.25 });
  const fb = { decay: 0.92, angle: 0.3, scale: 1, translation: { x: 0.2, y: -0.1 }, input: { x: 0.01, y: 0 } };
  const a = Array.from({ length: 256 }, (_, i) => ({ x: i / 255, y: Math.sin((i / 255) * Math.PI) }));
  const b = Array.from({ length: 256 }, (_, i) => ({ x: Math.cos((i / 255) * Math.PI) * 0.7, y: i / 255 - 0.5 }));
  const word = rewriteLSystem("F", { F: "F[+F]F[-F]F" }, 4);
  const live = [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]];
  let rd = seedGrayScott({ width: 48, height: 48, seed: 17 });
  const results = [];
  results.push(measure("lissajous points", 64, 5000, () => {
    const g = closedGrid({ a: 2, b: 3, frames: 64 });
    return g.points.length === 65;
  }));
  results.push(measure("rotor bank positions", 5, 5000, () => rotorPositions(rotors, 0.123).length === 5));
  results.push(measure("bounded hash jitter", 4096, 100, () => {
    for (let i = 0; i < 4096; i++) boundedJitter({ seed: 1234, index: i, iy: i & 63, amount: 3, quantize: 0.25 });
    return true;
  }));
  results.push(measure("perturbed lattice build", 64 * 64, 200, () => {
    const p = perturbedLattice({ cols: 64, rows: 64, spacing: 8, seed: 1234, amount: 3, quantize: 0.25 });
    return p.cells.length === 4096;
  }));
  results.push(measure("feedback steps", 1000, 300, () => iterateFeedback({ x: 0, y: 0 }, fb, 1000).length === 1001));
  results.push(measure("arc-length morph points", 256, 300, () => morphPolylines(a, b, 0.5, 256).length === 256));
  results.push(measure("arc-length resample", 256, 300, () => resamplePolyline(a, 256).length === 256));
  results.push(measure("L-system rewrites", 1, 100, () => rewriteLSystem("F", { F: "F[+F]F[-F]F" }, 4).length > 0));
  results.push(measure("L-system turtle segments", 625, 300, () => interpretTurtle(word, { length: 1, angleDeg: 25 }).segmentCount > 0));
  results.push(measure("Life cell-steps", 48 * 48, 500, () => lifeStep(live, { cols: 48, rows: 48 }).length > 0));
  results.push(measure("Gray-Scott cells", 48 * 48, 200, () => {
    rd = grayScottStep(rd, { width: 48, height: 48, Du: 0.16, Dv: 0.08, F: 0.035, k: 0.065, dt: 1 });
    return rd.u.length === 48 * 48;
  }));
  return {
    schema: "simon.visual-maths.host-bench.v1",
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpu: os.cpus()[0]?.model ?? "unknown",
      note: "Single-process host Node measurement; no Raspberry Pi or browser/GPU claim.",
    },
    results,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = runBench();
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "artifacts", "host-bench.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
}
