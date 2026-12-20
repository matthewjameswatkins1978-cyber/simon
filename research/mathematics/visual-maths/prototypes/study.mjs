// SIMON-VISUAL-MATHS-001 — deterministic study builders and artifact emitter.
// Run: node research/mathematics/visual-maths/prototypes/study.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  closedGrid, fundamentalPeriod, lissajousPoint, precessionDrift,
  rotorPositions, sharedPhaseProjections,
} from "./harmonic.mjs";
import {
  iterateFeedback, morphPolylines, perturbedLattice, resamplePolyline,
} from "./control.mjs";
import {
  grayScottEnergy, grayScottStep, interpretTurtle, lifeTrace,
  rewriteLSystem, seedGrayScott,
} from "./systems.mjs";

const round = (v, places = 12) => {
  const f = 10 ** places;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r;
};
const roundPt = (p, places = 12) => ({ x: round(p.x, places), y: round(p.y, places) });

export function buildHarmonicStudy() {
  const frames = 24;
  const grid = closedGrid({ a: 2, b: 3, frames, phi: 0, psi: Math.PI / 4 });
  const rotors = [1, 2, 3, 4, 5, 6].map((h) => ({
    harmonic: h,
    radius: round(1 / h),
    velocity: h,
    phase: round((h - 1) * Math.PI / 12),
  }));
  const rotorTrace = [];
  for (let k = 0; k < 12; k++) {
    const t = (k * grid.period) / 12;
    rotorTrace.push({
      frame: k,
      t: round(t),
      positions: rotorPositions(rotors, t).map((p) => roundPt(p)),
    });
  }
  const events = [];
  for (let k = 0; k < 12; k++) {
    const t = (k * grid.period) / 12;
    events.push({ t: round(t), ...sharedPhaseProjections({ a: 2, b: 3, t, paletteSize: 12, scale: 7 }) });
  }
  return {
    schema: "simon.visual-maths.harmonic.v1",
    seed: null,
    lissajous: {
      a: 2, b: 3, phi: 0, psi: round(Math.PI / 4), frames,
      period: round(grid.period), points: grid.points.map((p) => ({ frame: p.frame, t: round(p.t), x: round(p.x), y: round(p.y) })),
    },
    rotors: { bank: rotors, trace: rotorTrace },
    precession: { a: 2, b: 2, detune: 0.0001, t: round(Math.PI / 2), drift: round(precessionDrift({ a: 2, b: 2, detune: 0.0001, t: Math.PI / 2 }), 15) },
    sharedEvents: events,
  };
}

export function buildControlStudy() {
  const lattice = perturbedLattice({ cols: 8, rows: 8, spacing: 32, seed: 1234, amount: 6, quantize: 1 });
  const rotation = perturbedLattice({ cols: 6, rows: 4, spacing: 32, seed: 1234, amount: 0.12, quantize: 0.02, mode: "rotate" });
  const feedbackSpec = { decay: 0.9, angle: Math.PI / 9, scale: 1, translation: { x: 1.5, y: -0.75 }, input: { x: 0.25, y: 0.1 } };
  const trace = iterateFeedback({ x: 0, y: 0 }, feedbackSpec, 24).map((p) => roundPt(p));
  const a = [{ x: -1, y: 0 }, { x: -0.4, y: 0.8 }, { x: 0.4, y: 0.8 }, { x: 1, y: 0 }];
  const b = [{ x: -0.2, y: -0.9 }, { x: 0.8, y: -0.4 }, { x: 0.6, y: 0.6 }, { x: -0.4, y: 0.7 }];
  const morph = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    t,
    points: morphPolylines(a, b, t, 17).map((p) => roundPt(p)),
  }));
  const arch = resamplePolyline(a, 9).map((p) => roundPt(p));
  return {
    schema: "simon.visual-maths.control.v1",
    seed: 1234,
    lattice: { cols: 8, rows: 8, spacing: 32, amount: 6, quantize: 1, cells: lattice.cells },
    rotatedCells: { cols: 6, rows: 4, cells: rotation.cells },
    feedback: { spec: feedbackSpec, trace },
    morph: { source: arch, frames: morph },
  };
}

export function buildSystemsStudy() {
  const word = rewriteLSystem("F", { F: "F[+F]F[-F]F" }, 4);
  const turtle = interpretTurtle(word, { length: 1, angleDeg: 25 });
  const glider = [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]];
  const life = lifeTrace(glider, { cols: 8, rows: 8, generations: 8 });
  const rdSeed = seedGrayScott({ width: 32, height: 32, seed: 17 });
  let rd = rdSeed;
  const rdTrace = [grayScottEnergy(rd)];
  for (let i = 0; i < 300; i++) {
    rd = grayScottStep(rd, { width: 32, height: 32, Du: 0.16, Dv: 0.08, F: 0.035, k: 0.065, dt: 1 });
    if ((i + 1) % 30 === 0) {
      const e = grayScottEnergy(rd);
      rdTrace.push({ step: i + 1, meanU: round(e.meanU), meanV: round(e.meanV), maxV: round(e.maxV), finite: e.finite });
    }
  }
  let vmin = Infinity, vmax = -Infinity;
  const coarse = [];
  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      let s = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) s += rd.v[(y + dy) * 32 + x + dx];
      const v = s / 4;
      vmin = Math.min(vmin, v); vmax = Math.max(vmax, v);
      coarse.push(v);
    }
  }
  const rdPreview = Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => {
      const v = coarse[y * 16 + x];
      return vmax === vmin ? 0 : round((v - vmin) / (vmax - vmin), 6);
    }));
  return {
    schema: "simon.visual-maths.systems.v1",
    seed: 17,
    lsystem: {
      axiom: "F", rules: { F: "F[+F]F[-F]F" }, iterations: 4, angleDeg: 25,
      symbols: word.length, segments: turtle.segmentCount,
      bounds: turtle.bounds, endpoint: turtle.endpoint,
      firstSegments: turtle.segments.slice(0, 12).map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "number" ? round(v) : v]))),
    },
    life: {
      rule: "B3/S23", width: 8, height: 8, generations: 8,
      frames: life.map((frame) => frame.map((p) => [...p])),
    },
    grayScott: {
      width: 32, height: 32, Du: 0.16, Dv: 0.08, F: 0.035, k: 0.065, dt: 1, steps: 300,
      trace: rdTrace, preview16: rdPreview,
    },
  };
}

function emit() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "artifacts");
  fs.mkdirSync(dir, { recursive: true });
  const studies = {
    "harmonic-study.json": buildHarmonicStudy(),
    "control-study.json": buildControlStudy(),
    "systems-study.json": buildSystemsStudy(),
  };
  for (const [name, value] of Object.entries(studies)) {
    fs.writeFileSync(path.join(dir, name), `${JSON.stringify(value, null, 2)}\n`);
  }
  console.log(`wrote ${Object.keys(studies).join(", ")} to ${dir}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) emit();
