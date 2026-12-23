// SIMON-EXPRESSIVE-GRAPHICS-001 — the three Living Canvas compositions and the
// graphics-side consumer of the joint `simon.expressive.control-bundle.v1`.
//
// All compositions are original, deterministic, layered and vector-editable.
// They interpret mathematical expressive processes (gesture, memory, drift,
// independent phase) rather than illustrating their equations.

import {
  LIMITS, clamp, clamp01, lerp, smoothstep, fract,
  rat, ratAdd, ratMul, ratDiv, ratToNumber, beatToSeconds, cyclePhaseExact, phaseTurnToSin,
  gestureControl, memoryControl, driftControl, phaseControl,
  validateControlBundle, channelSignal, sampleSignal, sampleChannelAtBeat,
  hash2, valueNoise2, mulberry32, misregisterOffsets, jitterPoints, smoothPolyline,
  brushStroke, paperFibres, E, transformElement, sceneStats,
} from "./expressive.js";

export const PALETTES = Object.freeze({
  gesture: Object.freeze({ paper: "#f1ece1", ink: "#151412", inkSoft: "#3a3631", rust: "#a63b28", ochre: "#b5892f" }),
  machine: Object.freeze({ paper: "#eee7d6", key: "#1b1917", vermilion: "#b5412b", blue: "#234a66", ochre: "#c49a2c", shadow: "#9d9585" }),
  counterpoint: Object.freeze({ ground: "#12110f", ivory: "#e8e0cd", pale: "#a9a08c", rust: "#bd4a2f", ochre: "#c79e3a", teal: "#3d6d70", dim: "#5b564d" }),
});

// ---------------------------------------------------------------------------
// Local conforming control bundle (used only when the mathematics peer's
// frozen bundle is not supplied; same wire contract, deterministic).
// ---------------------------------------------------------------------------
export function localFixtureBundle() {
  const durationSec = 20;
  const sampleRateHz = 60;
  const steps = durationSec * sampleRateHz; // 1200
  const dt = 1 / sampleRateHz;
  const tempoBpm = rat(96, 1);

  // Gesture: sparse decisive impulses with a hesitation and a deliberate cancellation.
  const gesture = gestureControl({
    omega0: 6.2, gamma: 1.05, dt, steps, velocityScale: 6,
    events: [
      { step: Math.round(0.8 * sampleRateHz), dv: 1.8 },
      { step: Math.round(4.1 * sampleRateHz), dv: 0.9 },
      { step: Math.round(10.2 * sampleRateHz), dv: -0.5 },
      { step: Math.round(15.1 * sampleRateHz), dv: 1.7 },
      { step: Math.round(18.4 * sampleRateHz), interrupt: true },
    ],
  });

  // Memory: contractive fading accumulation with sparse ink loads, one at the
  // musical resolution around beat 24 (15 s).
  const memory = memoryControl({
    rho: 0.991, dt, steps, initial: 0.08,
    events: [
      { step: Math.round(0.4 * sampleRateHz), amount: 0.5 },
      { step: Math.round(5.0 * sampleRateHz), amount: 0.22 },
      { step: Math.round(11.0 * sampleRateHz), amount: 0.18 },
      { step: Math.round(15.0 * sampleRateHz), amount: 0.42 },
      { step: Math.round(16.2 * sampleRateHz), amount: 0.2 },
    ],
  });

  // Correlated drift: bounded mean-reverting imperfection (press registration loss).
  const drift = driftControl({
    seed: 20261223, phi: 0.985, sigma: 0.024, bound: 0.5, dt, steps,
  });

  // Independent non-beat phase (Hz, not beats), with an orthogonal Lissajous partner.
  const phase = phaseControl({
    dt, steps, phaseHz: 0.173, offsetTurns: 0.13, ratio: 1.5,
  });

  // Exact rational beat skeleton (times are rational; no accumulated float beat time).
  const events = [];
  const pushEvent = (beat, kind, value) => events.push(Object.freeze({ beat, kind, value }));
  // Sparse musical skeleton: exact rational beats. The image will not flash on these.
  pushEvent(rat(0, 1), "pad", 0.75);
  pushEvent(rat(16, 1), "pad", 0.65);
  pushEvent(rat(24, 1), "resolution", 0.85);
  const plucks = [
    [rat(5, 2), 0.62], [rat(6, 1), 0.55], [rat(8, 1), 0.6], [rat(10, 1), 0.5],
    [rat(12, 1), 0.55], [rat(13, 1), 0.68], [rat(14, 1), 0.62], [rat(15, 1), 0.58],
    [rat(17, 1), 0.62], [rat(18, 1), 0.5], [rat(20, 1), 0.55], [rat(22, 1), 0.6],
    [rat(24, 1), 0.48], [rat(26, 1), 0.6], [rat(28, 1), 0.52], [rat(30, 1), 0.45],
  ];
  for (const [b, v] of plucks) pushEvent(b, "pluck", v);
  // Restless passage: quiet quick notes off the beat grid between beats 10 and 16.
  for (let k = 0; k < 9; k++) {
    // 10 + (2k+1)/3 beats: nine soft off-beat notes spanning beats 10..16.
    const b = ratAdd(rat(10, 1), rat(2 * k + 1, 3));
    pushEvent(b, "restless", 0.34 + 0.12 * ((k * 3) % 4) / 3);
  }
  events.sort((a, b) => ratToNumber(a.beat) - ratToNumber(b.beat) || a.kind.localeCompare(b.kind));

  return {
    schema: "simon.expressive.control-bundle.v1",
    seed: 20261223,
    durationSec,
    sampleRateHz,
    tempoBpm,
    channels: {
      gesture: gesture.x,
      memory: memory.x,
      drift: drift.x,
      phase: phase.x,
    },
    events,
  };
}

// ---------------------------------------------------------------------------
// Geometry helpers for expressive marks
// ---------------------------------------------------------------------------
function resample(points, n) {
  return smoothPolyline(points, n);
}

function strokeGeo(points, widths, index) {
  // Open polyline arclength u for taper calculations.
  const dist = [0];
  for (let i = 1; i < points.length; i++) {
    dist.push(dist[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = dist[dist.length - 1] || 1;
  return dist.map((d, i) => d / total);
}

function gestureWidths(steps, spec, { minW, maxW, seed, taperStart = 0.08, taperEnd = 0.88, interruption } = {}) {
  const g = gestureControl({ dt: 1 / 60, steps, ...spec });
  const pts = g.x.control;
  const widths = new Array(steps + 1);
  const pressure = new Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const env = pts[i].envelope;
    const x = Math.abs(pts[i].x);
    let w = minW + (maxW - minW) * clamp01(0.18 + 0.82 * env * (0.45 + 0.55 * x));
    // Hand taper at the start and dry release at the end.
    const startTaper = smoothstep(0, taperStart, u);
    const endTaper = 1 - smoothstep(taperEnd, 1, u) * 0.78;
    w *= (0.35 + 0.65 * startTaper) * endTaper;
    // occasional pressure wobble from correlated noise (hand, not machine)
    w *= 0.9 + 0.2 * valueNoise2(i * 0.21, 4.2, seed);
    widths[i] = Math.max(0.5, w);
    pressure[i] = clamp01(0.25 + 0.75 * env * (0.5 + 0.5 * x));
  }
  if (interruption !== undefined) {
    const cut = Math.round(interruption * steps);
    for (let i = cut; i <= steps; i++) { widths[i] = 0; pressure[i] = 0; }
  }
  return { widths, pressure, gesture: g };
}

// ---------------------------------------------------------------------------
// STUDY 1 — THE GESTURE
// A restrained abstract-expressionist composition: decisive ink marks,
// variable weight/dry-brush texture, memory ghosts, deliberate negative space.
// ---------------------------------------------------------------------------
export function buildGestureStudy() {
  const W = 1600, H = 1100;
  const pal = PALETTES.gesture;
  const seed = 4101;

  // Primary sweeping mark: long, heavy, one hesitation and a dry release.
  const primaryCurve = [
    { x: 196, y: 704 }, { x: 378, y: 602 }, { x: 594, y: 634 },
    { x: 836, y: 536 }, { x: 1034, y: 492 }, { x: 1210, y: 512 },
  ];
  const N1 = 150;
  const primaryPts = jitterPoints(resample(primaryCurve, N1), 2.2, seed + 11);
  const pGeo = strokeGeo(primaryPts, null, 0);
  const primaryW = gestureWidths(N1 - 1, {
    omega0: 5.2, gamma: 1.35, x0: 0, v0: 0,
    events: [{ step: 0, dv: 1.55 }, { step: Math.round(0.56 * (N1 - 1)), dv: -0.28 }],
  }, { minW: 3, maxW: 78, seed: seed + 13, taperStart: 0.06, taperEnd: 0.72 });
  const primaryPressure = primaryW.pressure.map((p, i) => p * (0.55 + 0.45 * (1 - smoothstep(0.55, 1, pGeo[i]))));

  // Counter mark: near-vertical, decisive, cut short by deliberate interruption.
  const counterCurve = [
    { x: 668, y: 196 }, { x: 686, y: 372 }, { x: 658, y: 566 },
    { x: 674, y: 742 }, { x: 650, y: 846 },
  ];
  const N2 = 124;
  const counterPts = jitterPoints(resample(counterCurve, N2), 1.8, seed + 23);
  const cGeo = strokeGeo(counterPts, null, 0);
  const counterW = gestureWidths(N2 - 1, {
    omega0: 6.4, gamma: 1.55,
    events: [{ step: 0, dv: 1.35 }, { step: Math.round(0.4 * (N2 - 1)), dv: 0.18 }, { step: Math.round(0.78 * (N2 - 1)), interrupt: true }],
  }, { minW: 2, maxW: 56, seed: seed + 29, taperStart: 0.05, taperEnd: 0.8, interruption: 0.78 });
  const counterPressure = counterW.pressure.map((p, i) => p * (0.6 + 0.4 * (1 - smoothstep(0.55, 1, cGeo[i]))));

  // Memory ghost: the primary gesture as a faint, broken residue (fading trace).
  const ghostN = 118;
  const ghostCurve = primaryCurve.map((p) => ({ x: p.x - 24, y: p.y + 34 }));
  const ghostPts = resample(ghostCurve, ghostN);
  const mem = memoryControl({ rho: 0.965, dt: 1 / 60, steps: ghostN - 1, initial: 1, events: [{ step: 8, amount: 0.05 }] });
  const ghostWidths = mem.x.control.map((p, i) => Math.max(0.4, 42 * (0.12 + 0.88 * p.envelope) * (0.7 + 0.3 * Math.abs(p.x))));
  const ghostPressure = mem.x.control.map((p) => clamp01(0.04 + 0.34 * p.envelope));

  // Restrained rust accent: a small dry dab, deliberately off the main axis.
  const accentCurve = [{ x: 1232, y: 232 }, { x: 1286, y: 250 }, { x: 1338, y: 286 }];
  const accentPts = resample(accentCurve, 34);
  const accentW = gestureWidths(33, { omega0: 8.5, gamma: 2.2, events: [{ step: 0, dv: 1.1 }] }, { minW: 1.2, maxW: 15, seed: seed + 41, taperStart: 0.2, taperEnd: 0.6 });

  const paperLayer = {
    name: "paper",
    elements: [
      ...paperFibres({ width: W, height: H, fibres: 190, speckles: 80, seed: seed + 1 }),
    ],
  };
  const ghostLayer = {
    name: "memory-ghost",
    elements: brushStroke({
      points: ghostPts, widths: ghostWidths, pressure: ghostPressure, seed: seed + 51,
      bristles: 16, color: pal.ink, opacity: 0.11, dryThreshold: 0.22, gapChance: 0.5, maxElements: 260,
    }),
  };
  const primaryLayer = {
    name: "gesture-primary",
    elements: brushStroke({
      points: primaryPts, widths: primaryW.widths, pressure: primaryPressure, seed: seed + 61,
      bristles: 26, color: pal.ink, opacity: 0.94, dryThreshold: 0.3, gapChance: 0.16, maxElements: 520, dryColor: pal.paper, dryStrength: 0.62,
    }),
  };
  const counterLayer = {
    name: "gesture-counter",
    elements: brushStroke({
      points: counterPts, widths: counterW.widths, pressure: counterPressure, seed: seed + 71,
      bristles: 18, color: pal.ink, opacity: 0.92, dryThreshold: 0.3, gapChance: 0.16, maxElements: 420, dryColor: pal.paper, dryStrength: 0.58,
    }),
  };
  const accentLayer = {
    name: "accent-rust",
    elements: [
      ...brushStroke({
        points: accentPts, widths: accentW.widths, pressure: accentW.pressure, seed: seed + 83,
        bristles: 7, color: pal.rust, opacity: 0.9, dryThreshold: 0.35, gapChance: 0.22, maxElements: 70, dryColor: pal.paper, dryStrength: 0.4,
      }),
      // small ochre seal dot and a few flicked specks (controlled accident)
      E({ shape: "circle", cx: 1378, cy: 322, r: 4.2, fill: pal.ochre, opacity: 0.72 }),
      ...Array.from({ length: 7 }, (_, i) => E({
        shape: "circle",
        cx: 1320 + hash2(i, 3, seed) * 86,
        cy: 298 + hash2(i, 7, seed) * 52,
        r: 0.8 + hash2(i, 11, seed) * 2.1,
        fill: pal.rust,
        opacity: 0.25 + hash2(i, 13, seed) * 0.35,
      })),
    ],
  };
  const grainLayer = {
    name: "grain",
    elements: paperFibres({ width: W, height: H, fibres: 120, speckles: 40, seed: seed + 97, opacity: 0.55 }),
  };

  const layers = [paperLayer, ghostLayer, primaryLayer, counterLayer, accentLayer, grainLayer];
  const allElements = layers.flatMap((l) => l.elements);
  const stats = sceneStats(allElements);
  return {
    id: "the-gesture",
    title: "THE GESTURE",
    width: W, height: H, background: pal.paper, layers,
    stats,
    manifest: {
      mechanism: "gesture (impulse-driven underdamped response) + memory ghost",
      parameters: {
        primary: { omega0: 5.2, gamma: 1.35, impulses: 2 },
        counter: { omega0: 6.4, gamma: 1.55, impulses: 2, interruptionAt: 0.78 },
        ghost: { rho: 0.965, steps: ghostN - 1 },
      },
      elementCount: stats.elements,
      layers: layers.map((l) => ({ name: l.name, elements: l.elements.length })),
    },
  };
}

// ---------------------------------------------------------------------------
// STUDY 2 — THE IMPERFECT MACHINE
// A repeated constructivist glyph printed in four plates. Across the proof
// sheet the machine acquires individuality: correlated drift, growing
// misregistration, ink starvation/erosion, and one deliberate interruption.
// ---------------------------------------------------------------------------
function machineGlyph({ cx, cy, size, p, seed, driftX, memoryX, erosionBoost = 0, tear = 0 }) {
  // Four plates in fixed order (key, vermilion, blue, ochre). plate 0 anchored.
  const unit = misregisterOffsets(4, 1, seed + 3);
  const spread = 0.15 + 10.5 * Math.pow(p, 1.65);
  const driftPx = driftX * (0.6 + 9.4 * Math.pow(p, 1.5));
  const plateOffsets = [
    { dx: 0, dy: 0, rot: 0 },
    { dx: unit[1].dx * spread + driftPx * 0.55, dy: unit[1].dy * spread - driftPx * 0.35, rot: unit[1].rot * spread / 12 },
    { dx: unit[2].dx * spread - driftPx * 0.8, dy: unit[2].dy * spread + driftPx * 0.5, rot: unit[2].rot * spread / 10 },
    { dx: unit[3].dx * spread + driftPx * 0.25, dy: unit[3].dy * spread + driftPx * 0.7, rot: unit[3].rot * spread / 14 },
  ];
  const jitterX = (hash2(seed, 5, 901) - 0.5) * (0.6 + 3.4 * p);
  const jitterY = (hash2(seed, 9, 902) - 0.5) * (0.6 + 3.4 * p);
  const rot = (hash2(seed, 11, 903) - 0.5) * 0.09 * p;
  const scale = 1 - 0.035 * p + (hash2(seed, 17, 904) - 0.5) * 0.03 * p;
  const ox = cx + jitterX + tear;
  const oy = cy + jitterY + Math.abs(tear) * 0.6;
  const s = size * scale;
  const half = s / 2;
  const erosion = clamp01(0.06 + 0.9 * Math.pow(p, 1.4) + erosionBoost + 0.22 * (memoryX - 0.5));

  const plates = [[], [], [], []];
  const wear = [];
  const local = (x, y) => ({ x: ox + x, y: oy + y });

  // --- Plate 0 (key): constructivist frame + bars, built as separable dashes
  // so ink starvation can break the line honestly (no clipping tricks).
  const frameN = 26;
  const sides = [
    [[-half, -half], [half, -half]],
    [[half, -half], [half, half]],
    [[half, half], [-half, half]],
    [[-half, half], [-half, -half]],
  ];
  sides.forEach(([a, b], si) => {
    for (let k = 0; k < frameN / 4; k++) {
      const u0 = k / (frameN / 4), u1 = (k + 0.72) / (frameN / 4);
      const gapNoise = hash2(k + si * 31, seed, 1001);
      if (gapNoise < erosion * 0.72) continue;
      const x1 = lerp(a[0], b[0], u0), y1 = lerp(a[1], b[1], u0);
      const x2 = lerp(a[0], b[0], u1), y2 = lerp(a[1], b[1], u1);
      const q1 = local(x1, y1), q2 = local(x2, y2);
      plates[0].push(E({
        shape: "line", x1: q1.x, y1: q1.y, x2: q2.x, y2: q2.y,
        stroke: PALETTES.machine.key, strokeWidth: Math.max(0.8, s * (0.038 + 0.018 * hash2(si, k, seed + 7)) * (1 - 0.55 * erosion * hash2(k, si, seed + 9))),
        opacity: clamp01(0.94 - 0.35 * erosion * hash2(k, si + 3, seed)),
      }));
    }
  });
  // Key vertical bar (a machine column), split into segments.
  for (let k = 0; k < 7; k++) {
    if (hash2(k, 71, seed) < erosion * 0.65) continue;
    const y0 = -half * 0.72 + (k / 7) * half * 1.44;
    const y1 = y0 + (half * 1.44 / 7) * (0.62 + 0.2 * hash2(k, 73, seed));
    const xw = -half * 0.32;
    const wk = s * 0.055;
    const a = local(xw - wk, y0), b = local(xw + wk, y0);
    const c = local(xw + wk, y1), d = local(xw - wk, y1);
    plates[0].push(E({
      shape: "polygon",
      points: [a, b, c, d],
      fill: PALETTES.machine.key, opacity: clamp01(0.92 - 0.35 * erosion),
    }));
  }
  // Key diagonal brace + cross tick.
  {
    const a = local(half * 0.18, -half * 0.68), b = local(half * 0.82, half * 0.34);
    const segs = 6;
    for (let k = 0; k < segs; k++) {
      if (hash2(k, 97, seed) < erosion * 0.78) continue;
      const u0 = k / segs, u1 = (k + 0.85) / segs;
      const q1 = { x: lerp(a.x, b.x, u0), y: lerp(a.y, b.y, u0) };
      const q2 = { x: lerp(a.x, b.x, u1), y: lerp(a.y, b.y, u1) };
      plates[0].push(E({ shape: "line", x1: q1.x, y1: q1.y, x2: q2.x, y2: q2.y, stroke: PALETTES.machine.key, strokeWidth: Math.max(0.7, s * 0.022), opacity: clamp01(0.88 - 0.3 * erosion) }));
    }
  }
  // Key circle outline, segmented.
  for (let k = 0; k < 20; k++) {
    if (hash2(k, 131, seed) < erosion * 0.6) continue;
    const a0 = (k / 20) * Math.PI * 2 + 0.02;
    const a1 = a0 + (Math.PI * 2 / 20) * (0.68 + 0.18 * hash2(k, 137, seed));
    const r = half * 0.42;
    const c = local(-half * 0.34, 0);
    plates[0].push(E({
      shape: "line",
      x1: c.x + Math.cos(a0) * r, y1: c.y + Math.sin(a0) * r,
      x2: c.x + Math.cos(a1) * r, y2: c.y + Math.sin(a1) * r,
      stroke: PALETTES.machine.key, strokeWidth: Math.max(0.7, s * 0.02),
      opacity: clamp01(0.9 - 0.35 * erosion),
    }));
  }

  // --- Plate 1 (vermilion): solid disc + small bar; starved into strips.
  const redness = clamp01(0.96 - 0.3 * erosion * hash2(seed, 19, 211));
  {
    const c = local(half * 0.34, -half * 0.02);
    const r = half * 0.4;
    // disc drawn as stacked horizontal strips so erosion can thin it honestly
    const strips = 15;
    for (let k = 0; k < strips; k++) {
      const y0 = -r + (k / strips) * 2 * r;
      const y1 = y0 + (2 * r / strips) * (0.8 - 0.15 * hash2(k, 31, seed));
      const localR = Math.sqrt(Math.max(0, r * r - y0 * y0));
      if (localR <= 0.5) continue;
      if (hash2(k, 37, seed + 5) < erosion * 0.55) continue;
      const wShrink = 1 - 0.18 * erosion * hash2(k, 41, seed + 8);
      plates[1].push(E({
        shape: "rect",
        x: c.x - localR * wShrink, y: c.y + y0, width: localR * 2 * wShrink, height: Math.max(0.5, y1 - y0),
        fill: PALETTES.machine.vermilion, opacity: redness,
      }));
    }
    const barA = local(-half * 0.78, half * 0.62), barB = local(half * 0.3, half * 0.62);
    if (hash2(5, 53, seed) > erosion * 0.8) {
      plates[1].push(E({ shape: "line", x1: barA.x, y1: barA.y, x2: barB.x, y2: barB.y, stroke: PALETTES.machine.vermilion, strokeWidth: Math.max(1, s * 0.058 * (1 - 0.6 * erosion)), opacity: clamp01(0.88 - 0.3 * erosion) }));
    }
  }

  // --- Plate 2 (blue): broad horizontal band + two teeth.
  {
    const y = half * 0.5;
    for (let k = 0; k < 5; k++) {
      if (hash2(k, 61, seed) < erosion * 0.7) continue;
      const x0 = -half * 0.86 + (k / 5) * half * 1.72;
      const x1 = x0 + (half * 1.72 / 5) * (0.7 + 0.2 * hash2(k, 67, seed));
      plates[2].push(E({
        shape: "line", x1: ox + x0, y1: oy + y, x2: ox + x1, y2: oy + y,
        stroke: PALETTES.machine.blue, strokeWidth: Math.max(0.8, s * 0.07 * (1 - 0.65 * erosion)), opacity: clamp01(0.86 - 0.3 * erosion),
      }));
    }
    for (let k = 0; k < 2; k++) {
      if (hash2(k, 71, seed) < erosion * 0.85) continue;
      const tk = local(half * (0.18 + k * 0.3), half * 0.28);
      plates[2].push(E({ shape: "line", x1: tk.x, y1: tk.y - s * 0.12, x2: tk.x, y2: tk.y + s * 0.12, stroke: PALETTES.machine.blue, strokeWidth: Math.max(0.7, s * 0.028), opacity: clamp01(0.85 - 0.3 * erosion) }));
    }
  }

  // --- Plate 3 (ochre): small triangle block + corner tick.
  {
    const a = local(-half * 0.72, -half * 0.74), b = local(-half * 0.25, -half * 0.74), c2 = local(-half * 0.48, -half * 0.4);
    if (hash2(seed, 83, 733) > erosion * 0.9) {
      // triangle split into two halves for erosion honesty
      const mid = local(-half * 0.48, -half * 0.63);
      plates[3].push(E({ shape: "polygon", points: [a, b, mid], fill: PALETTES.machine.ochre, opacity: clamp01(0.82 - 0.3 * erosion) }));
      if (hash2(seed, 89, 739) > erosion * 0.6) {
        plates[3].push(E({ shape: "polygon", points: [a, mid, c2], fill: PALETTES.machine.ochre, opacity: clamp01(0.76 - 0.3 * erosion) }));
      }
    }
    const tick = local(half * 0.6, -half * 0.66);
    plates[3].push(E({ shape: "line", x1: tick.x, y1: tick.y, x2: tick.x + s * 0.1, y2: tick.y, stroke: PALETTES.machine.ochre, strokeWidth: Math.max(0.7, s * 0.022), opacity: clamp01(0.8 - 0.3 * erosion) }));
  }

  // Paper-coloured ink starvation bites on the filled shapes (opaque wear).
  if (erosion > 0.22) {
    const bites = Math.round(3 + erosion * 5);
    for (let k = 0; k < bites; k++) {
      const ang = hash2(k, 101, seed) * Math.PI * 2;
      const rad = half * (0.15 + hash2(k, 103, seed) * 0.85);
      const q = local(Math.cos(ang) * rad, Math.sin(ang) * rad);
      wear.push(E({
        shape: "circle", cx: q.x, cy: q.y, r: s * (0.012 + hash2(k, 107, seed) * 0.04 * erosion),
        fill: PALETTES.machine.paper, opacity: 0.85,
      }));
    }
  }

  // Apply per-plate transform about the glyph centre (plus per-cell rotation).
  for (let pi = 0; pi < 4; pi++) {
    const off = plateOffsets[pi];
    plates[pi] = plates[pi].map((el) => transformElement(el, { dx: off.dx, dy: off.dy, rot: rot + off.rot }, ox, oy));
  }
  return { plates, wear };
}

export function buildImperfectMachineStudy() {
  const W = 1600, H = 1100;
  const pal = PALETTES.machine;
  const seed = 5207;
  const cols = 8, rows = 4, count = cols * rows;
  const marginX = 108, marginR = 92, top = 178, bottom = 152;
  const cellW = (W - marginX - marginR) / cols;
  const cellH = (H - top - bottom) / rows;

  // A 31-step (32-cell) drift + memory trace: each cell is one impression.
  const drift = driftControl({ seed, phi: 0.9, sigma: 0.052, bound: 0.5, dt: 1, steps: count - 1 });
  const memory = memoryControl({
    rho: 0.88, dt: 1, steps: count - 1, initial: 0.35,
    events: [{ step: 4, amount: 0.3 }, { step: 11, amount: 0.24 }, { step: 21, amount: 0.28 }, { step: 26, amount: 0.22 }],
  });

  const layers = [
    { name: "paper", elements: paperFibres({ width: W, height: H, fibres: 170, speckles: 70, seed: seed + 1 }) },
    { name: "key-plate", elements: [] },
    { name: "vermilion-plate", elements: [] },
    { name: "blue-plate", elements: [] },
    { name: "ochre-plate", elements: [] },
    { name: "ink-wear", elements: [] },
    { name: "interruption-tear", elements: [] },
    { name: "marks-and-type", elements: [] },
    { name: "grain", elements: paperFibres({ width: W, height: H, fibres: 100, speckles: 30, seed: seed + 5, opacity: 0.5 }) },
  ];

  const tearCells = new Set([14, 22]); // column 6, rows 1-2: one localized press interruption
  const tearPoly = [];

  for (let i = 0; i < count; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = marginX + (col + 0.5) * cellW;
    const cy = top + (row + 0.5) * cellH;
    const p = i / (count - 1);
    const d = drift.x.control[i].x;
    const m = memory.x.control[i].x * 0.5 + 0.5;
    const isTear = tearCells.has(i);
    const tearJagged = isTear ? 16 + 9 * hash2(row, 3, seed + 44) : 0;
    const g = machineGlyph({ cx, cy, size: 124, p, seed: seed + i * 17, driftX: d, memoryX: m, erosionBoost: 0, tear: tearJagged });
    for (let pi = 0; pi < 4; pi++) layers[1 + pi].elements.push(...g.plates[pi]);
    layers[5].elements.push(...g.wear);
    if (isTear) {
      // a torn paper band crosses the interrupted cells; displaced ink remains visible at the edges
      const x0 = marginX + col * cellW + cellW * 0.22, x1 = marginX + (col + 1) * cellW - cellW * 0.16;
      const yTop = top + row * cellH + 8, yBot = top + (row + 1) * cellH - 8;
      tearPoly.push({ x0, x1, yTop, yBot, jag: hash2(row, 9, seed + 51) });
    }
  }

  // Interruption: a jagged paper tear cuts through column 6, displacing its ink
  // and leaving a scar. Elements in that column were already offset above; draw
  // the torn void and a thin shadow edge.
  for (const t of tearPoly) {
    const { x0, x1, yTop, yBot, jag } = t;
    const strip = [
      { x: x0 - 4, y: yTop }, { x: x0 + 8 + jag * 8, y: (yTop + yBot) / 2 - 16 },
      { x: x0 + 2, y: yBot }, { x: x1 + 2, y: yBot }, { x: x1 - 10 - jag * 6, y: (yTop + yBot) / 2 + 10 },
      { x: x1 + 4, y: yTop },
    ];
    layers[6].elements.push(E({ shape: "polygon", points: strip, fill: pal.paper, stroke: "none", opacity: 0.96 }));
    layers[6].elements.push(E({
      shape: "polyline",
      points: [{ x: x0 + 1, y: yTop + 4 }, { x: x0 + 10 + jag * 8, y: (yTop + yBot) / 2 - 14 }, { x: x0 + 4, y: yBot - 3 }],
      stroke: pal.shadow, strokeWidth: 1.5, opacity: 0.45, fill: "none",
    }));
    layers[6].elements.push(E({
      shape: "polyline",
      points: [{ x: x1 - 1, y: yTop + 5 }, { x: x1 - 11 - jag * 6, y: (yTop + yBot) / 2 + 9 }, { x: x1 - 2, y: yBot - 4 }],
      stroke: pal.shadow, strokeWidth: 1.1, opacity: 0.35, fill: "none",
    }));
  }

  // Registration crosses + crop marks (experimental print-shop furniture).
  const marks = layers[7].elements;
  const corner = (x, y) => {
    marks.push(E({ shape: "line", x1: x - 9, y1: y, x2: x + 9, y2: y, stroke: pal.key, strokeWidth: 0.9, opacity: 0.7 }));
    marks.push(E({ shape: "line", x1: x, y1: y - 9, x2: x, y2: y + 9, stroke: pal.key, strokeWidth: 0.9, opacity: 0.7 }));
    marks.push(E({ shape: "circle", cx: x, cy: y, r: 5.2, stroke: pal.key, strokeWidth: 0.8, fill: "none", opacity: 0.55 }));
  };
  corner(marginX - 26, top - 26); corner(W - marginR + 26, top - 26);
  corner(marginX - 26, H - bottom + 26); corner(W - marginR + 26, H - bottom + 26);
  // Colour control strip (plate swatches) in the top-right margin.
  const swatches = [pal.key, pal.vermilion, pal.blue, pal.ochre];
  swatches.forEach((c, i) => {
    marks.push(E({ shape: "rect", x: W - marginR - 24 - i * 26, y: 94, width: 18, height: 10, fill: c, opacity: 0.9 }));
  });

  // Typography: restrained constructivist title block.
  marks.push(E({
    shape: "text", x: marginX, y: 92, content: "THE IMPERFECT MACHINE", size: 31,
    fill: pal.key, fontFamily: "'Helvetica Neue', Arial, sans-serif", fontWeight: "700", letterSpacing: 3.2,
  }));
  marks.push(E({
    shape: "text", x: marginX, y: 122, content: "PROGRESSIVE PROOF  ·  FOUR PLATES  ·  ONE DRIFTING PRESS", size: 12,
    fill: pal.shadow, fontFamily: "'Helvetica Neue', Arial, sans-serif", letterSpacing: 1.8,
  }));
  marks.push(E({
    shape: "text", x: marginX, y: H - 88,
    content: `32 IMPRESSIONS · SEED ${seed} · DRIFT CORRELATED phi=0.9 · MEMORY rho=0.88`,
    size: 10.5, fill: pal.shadow, fontFamily: "'Helvetica Neue', Arial, sans-serif", letterSpacing: 1.4,
  }));
  marks.push(E({ shape: "line", x1: marginX, y1: 138, x2: W - marginR, y2: 138, stroke: pal.key, strokeWidth: 1.2, opacity: 0.8 }));

  const allElements = layers.flatMap((l) => l.elements);
  const stats = sceneStats(allElements);
  return {
    id: "the-imperfect-machine",
    title: "THE IMPERFECT MACHINE",
    width: W, height: H, background: pal.paper, layers,
    stats,
    manifest: {
      mechanism: "controlled imperfection (bounded correlated drift + contractive memory) + interruption",
      parameters: { grid: [cols, rows], drift: { phi: 0.9, sigma: 0.052, bound: 0.5 }, memory: { rho: 0.88 }, tearCells: [14, 22] },
      elementCount: stats.elements,
      layers: layers.map((l) => ({ name: l.name, elements: l.elements.length })),
    },
  };
}

/** One frame of THE IMPERFECT MACHINE direct-animation preview. */
export function buildImperfectMachineFrame(frame, frames = 12) {
  const W = 1200, H = 900;
  const pal = PALETTES.machine;
  const seed = 6103;
  const p = frame / (frames - 1);
  const drift = driftControl({ seed, phi: 0.92, sigma: 0.08, bound: 0.5, dt: 1, steps: frames - 1 });
  const memory = memoryControl({ rho: 0.86, dt: 1, steps: frames - 1, initial: 0.3, events: [{ step: 3, amount: 0.25 }, { step: 7, amount: 0.3 }] });
  const d = drift.x.control[frame].x;
  const m = memory.x.control[frame].x * 0.5 + 0.5;
  const interrupted = frame === 8 || frame === 9;
  const tear = interrupted ? 20 + 12 * hash2(frame, 5, seed) : 0;

  const layers = [
    { name: "paper", elements: paperFibres({ width: W, height: H, fibres: 130, speckles: 45, seed: seed + 1 }) },
    { name: "key-plate", elements: [] },
    { name: "vermilion-plate", elements: [] },
    { name: "blue-plate", elements: [] },
    { name: "ochre-plate", elements: [] },
    { name: "ink-wear", elements: [] },
    { name: "marks-and-type", elements: [] },
  ];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = 210 + col * 390, cy = 300 + row * 330;
      const localSeed = seed + (row * 3 + col) * 19;
      const g = machineGlyph({
        cx, cy, size: 196, p: clamp01(p * 0.94 + 0.06 * hash2(col, row, seed)),
        seed: localSeed, driftX: d, memoryX: m, tear: interrupted && col === 2 ? tear : 0,
      });
      for (let pi = 0; pi < 4; pi++) layers[1 + pi].elements.push(...g.plates[pi]);
      layers[5].elements.push(...g.wear);
    }
  }
  if (interrupted) {
    layers[6].elements.push(E({
      shape: "polygon",
      points: [{ x: 840, y: 60 }, { x: 1010, y: 70 }, { x: 990, y: 420 }, { x: 1020, y: 840 }, { x: 850, y: 830 }, { x: 876, y: 470 }],
      fill: pal.paper, opacity: 0.9,
    }));
    layers[6].elements.push(E({
      shape: "polyline", points: [{ x: 844, y: 64 }, { x: 882, y: 440 }, { x: 856, y: 828 }],
      stroke: pal.shadow, strokeWidth: 2, opacity: 0.5, fill: "none",
    }));
  }
  const marks = layers[6].elements;
  marks.push(E({
    shape: "text", x: 70, y: 88, content: "THE IMPERFECT MACHINE", size: 26,
    fill: pal.key, fontFamily: "'Helvetica Neue', Arial, sans-serif", fontWeight: "700", letterSpacing: 2.6,
  }));
  marks.push(E({
    shape: "text", x: 70, y: 118,
    content: `FRAME ${String(frame).padStart(2, "0")} / ${String(frames - 1).padStart(2, "0")}  ·  ${interrupted ? "INTERRUPTION" : `DRIFT ${d >= 0 ? "+" : ""}${d.toFixed(2)} · MEMORY ${(m).toFixed(2)}`}`,
    size: 11, fill: pal.shadow, fontFamily: "'Helvetica Neue', Arial, sans-serif", letterSpacing: 1.4,
  }));
  const allElements = layers.flatMap((l) => l.elements);
  return { id: "imperfect-machine-frame", frame, width: W, height: H, background: pal.paper, layers, stats: sceneStats(allElements), drift: d, memory: m, interrupted };
}

// ---------------------------------------------------------------------------
// STUDY 3 — COUNTERPOINT FOR THE EYE (consumes simon.expressive.control-bundle.v1)
// Visual rhythm is deliberately independent of the beat grid: two 5:7 cycles,
// bounded drift, slow memory weight, and stillness interrupted by gestures.
// ---------------------------------------------------------------------------
export function bundleTotalBeats(bundle) {
  const check = validateControlBundle(bundle);
  if (!check.ok) throw new Error(`invalid bundle: ${check.errors.join("; ")}`);
  // durationSec * bpm / 60 as exact rational when possible.
  if (bundle.totalBeats && Number.isInteger(bundle.totalBeats.n) && Number.isInteger(bundle.totalBeats.d) && bundle.totalBeats.n > 0 && bundle.totalBeats.d > 0) {
    return rat(bundle.totalBeats.n, bundle.totalBeats.d);
  }
  const bpm = rat(bundle.tempoBpm.n, bundle.tempoBpm.d);
  const dur = rat(Math.round(bundle.durationSec * 1000), 1000);
  return ratMul(ratDiv(ratMul(dur, bpm), rat(60, 1)), rat(1, 1));
}

/** Beat as exact rational from a frame index and frame count. */
export function frameBeat(bundle, frameIndex, frameCount) {
  const total = bundleTotalBeats(bundle);
  const durSec = ratMul(rat(bundle.durationSec * 1000, 1000), rat(1, 1));
  const t = ratMul(durSec, rat(frameIndex, Math.max(1, frameCount)));
  const beat = ratDiv(ratMul(t, rat(bundle.tempoBpm.n, bundle.tempoBpm.d)), rat(60, 1));
  return beat;
}

// Organic ink field: vertical strokes with slight curve, taper and companion
// bristles. Heights/weights breathe with memory + independent phase, never the beat.
function inkFieldElements({ pal, aSin, bSin, phX, memWeight, seed, count = 30 }) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const x = 150 + u * 1300;
    const p1 = smoothstep(0.1, 0.9, 0.5 + 0.5 * Math.sin(u * Math.PI * 1.2 + aSin * 1.7 + phX * 0.8));
    const p2 = 0.5 + 0.5 * Math.sin(u * 6.0 + bSin * 1.3);
    const noise = valueNoise2(i * 0.31, 2.7, seed + 17);
    const h = 130 + 340 * (0.22 + 0.78 * p1) * (0.42 + 0.58 * memWeight);
    const w = 1.1 + 6.2 * Math.pow(p2, 2) * (0.3 + 0.7 * memWeight);
    const yCenter = 505 + 24 * Math.sin(u * Math.PI * 2 + aSin * 0.6) + (noise - 0.5) * 22;
    const y0 = yCenter - h / 2, y1 = yCenter + h / 2;
    const lean = 8 * Math.sin(bSin + u * 3.1) + 5 * (noise - 0.5);
    const pts = [];
    for (let k = 0; k < 5; k++) {
      const v = k / 4;
      pts.push({ x: x + lean * v + 3 * Math.sin(v * Math.PI) * (hash2(i, k, seed) - 0.5), y: lerp(y0, y1, v) });
    }
    out.push(E({ shape: "polyline", points: pts, stroke: pal.ivory, strokeWidth: w, opacity: clamp01(0.18 + 0.56 * p1 * (0.45 + 0.55 * memWeight)), fill: "none" }));
    if (p2 > 0.45) {
      out.push(E({ shape: "line", x1: x + 3.2, y1: y0 + h * 0.14, x2: x + 3.2 + lean * 0.8, y2: y1 - h * 0.12, stroke: pal.ivory, strokeWidth: Math.max(0.5, w * 0.32), opacity: clamp01(0.08 + 0.16 * p1), fill: "none" }));
    }
  }
  return out;
}

// Slow memory weight: two overlapping dry-brush horizontal smears whose
// thickness/opacity follows the contractive memory state (weight, not a flash).
function memoryWeightElements({ pal, wcx, wcy, ww, wh, memWeight, seed }) {
  const out = [];
  for (let layer = 0; layer < 2; layer++) {
    const n = 18;
    const pts = [], widths = [], pressure = [];
    const halfW = (ww / 2) * (layer === 0 ? 1 : 0.82);
    const offsetY = layer === 0 ? 0 : wh * 0.18;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const taper = Math.pow(Math.sin(u * Math.PI), 0.5);
      pts.push({ x: wcx - halfW + u * 2 * halfW, y: wcy + offsetY + 6 * Math.sin(u * Math.PI * 1.3 + layer) + (valueNoise2(k * 0.4, layer * 3.1, seed) - 0.5) * 8 });
      widths.push(Math.max(1.5, (wh / 2) * (layer === 0 ? 1 : 0.78) * taper * (0.75 + 0.35 * valueNoise2(k * 0.35, 1.3, seed + 5))));
      pressure.push(clamp01(0.35 + 0.55 * memWeight * (0.6 + 0.4 * taper)));
    }
    out.push(...brushStroke({
      points: pts, widths, pressure, seed: seed + 401 + layer * 37, bristles: 16,
      color: pal.ivory, opacity: 0.10 + 0.22 * clamp01(memWeight),
      dryThreshold: 0.28, gapChance: 0.18, maxElements: 180,
      dryColor: pal.ground, dryStrength: 0.35,
    }));
  }
  return out;
}

export function buildCounterpointFrame(bundle, frameIndex, frameCount = 20, { title = "COUNTERPOINT FOR THE EYE" } = {}) {
  const W = 1600, H = 1000;
  const pal = PALETTES.counterpoint;
  const seed = bundle.seed ?? 2026;
  const beat = frameBeat(bundle, frameIndex, frameCount);
  const beatNum = ratToNumber(beat);
  const tSec = ratToNumber(beatToSeconds(beat, bundle.tempoBpm));
  const totalBeats = bundleTotalBeats(bundle);

  const g = sampleChannelAtBeat(bundle, "gesture", beat, "x");
  const m = sampleChannelAtBeat(bundle, "memory", beat, "x");
  const d = sampleChannelAtBeat(bundle, "drift", beat, "x");
  const ph = sampleChannelAtBeat(bundle, "phase", beat, "x");
  // memory envelope (slow weight) and gesture envelope (decisive marks)
  const memWeight = clamp01(m.x * 0.5 + 0.5);
  const gesEnv = sampleChannelAtBeat(bundle, "gesture", beat, "envelope").envelope;

  // Exact independent 5:7 cycles over the whole duration (rational phase turns).
  const cycleA = ratDiv(totalBeats, rat(5, 1));
  const cycleB = ratDiv(totalBeats, rat(7, 1));
  const phARat = cyclePhaseExact(beat, cycleA);
  const phBRat = cyclePhaseExact(beat, cycleB);
  const phA = ratToNumber(phARat);
  const phB = ratToNumber(phBRat);
  const aSin = phaseTurnToSin(phARat);
  const bSin = phaseTurnToSin(phBRat);

  const layers = [
    { name: "ground", elements: [] },
    { name: "drift-ghost", elements: [] },
    { name: "ink-field", elements: [] },
    { name: "memory-weight", elements: [] },
    { name: "counterpoint-markers", elements: [] },
    { name: "gesture-marks", elements: [] },
    { name: "grain", elements: paperFibres({ width: W, height: H, fibres: 140, speckles: 60, seed: seed + 3, opacity: 0.38 }) },
  ];
  const ground = layers[0].elements;
  // subtle vignette-like bands on the ground (stillness as structure)
  for (let i = 0; i < 5; i++) {
    const y = 140 + i * 180;
    ground.push(E({ shape: "line", x1: 90, y1: y, x2: W - 90, y2: y, stroke: pal.dim, strokeWidth: 0.7, opacity: 0.22 }));
  }

  // Drift ghost layer: a faint duplicate of the vertical field, displaced by
  // correlated drift (misregistration), rendered first so the ink field sits above.
  const ghost = layers[1].elements;
  const driftPx = d.x * 18;
  const colCount = 30;
  for (let i = 0; i < colCount; i++) {
    const u = i / (colCount - 1);
    const x = 150 + u * 1300 + driftPx;
    const noise = valueNoise2(i * 0.33, beatNum * 0.11, seed + 9);
    const tall = 90 + 170 * (0.35 + 0.65 * noise) * (0.6 + 0.4 * Math.abs(m.x));
    const cy = 520 + Math.sin(ratToNumber(beatToSeconds(ratMul(beat, rat(1, 1)), bundle.tempoBpm)) * 0.3 + i * 0.2) * 20;
    ghost.push(E({
      shape: "line", x1: x, y1: cy - tall / 2, x2: x + driftPx * 0.18, y2: cy + tall / 2,
      stroke: pal.teal, strokeWidth: 1.1 + 0.8 * noise, opacity: 0.09 + 0.06 * Math.abs(d.x),
    }));
  }

  // Main ink field: 30 vertical strokes whose weight breathes with memory +
  // independent phase (never on the beat).
  const field = layers[2].elements;
  field.push(...inkFieldElements({ pal, aSin, bSin, phX: ph.x, memWeight, seed, count: colCount }));

  // Slow memory weight: a horizontal ink mass whose thickness/opacity grows
  // slowly with the memory channel — visual weight, not a flash.
  const weight = layers[3].elements;
  const ww = 360 + 460 * clamp01(memWeight);
  const wh = 30 + 70 * clamp01(memWeight);
  const wcx = 800 + 46 * ph.x;
  const wcy = 500 + 34 * Math.sin(aSin * 1.1);
  weight.push(...memoryWeightElements({ pal, wcx, wcy, ww, wh, memWeight, seed }));

  // Two independent visual markers on exact 5:7 cycles (phaseA/phaseB).
  const markers = layers[4].elements;
  const ax = 220 + 1160 * (0.5 + 0.5 * aSin);
  const ay = 280 + 120 * bSin;
  markers.push(E({ shape: "circle", cx: ax, cy: ay, r: 11 + 9 * (0.5 + 0.5 * aSin), fill: pal.rust, opacity: 0.82 }));
  markers.push(E({ shape: "circle", cx: ax, cy: ay, r: 26 + 16 * (0.5 + 0.5 * aSin), stroke: pal.rust, strokeWidth: 1.1, fill: "none", opacity: 0.32 }));
  const bx = 220 + 1160 * (0.5 + 0.5 * bSin);
  const by = 730 + 105 * aSin;
  markers.push(E({ shape: "circle", cx: bx, cy: by, r: 8 + 7 * (0.5 - 0.5 * bSin), fill: pal.ochre, opacity: 0.78 }));
  markers.push(E({ shape: "circle", cx: bx, cy: by, r: 24 + 12 * (0.5 - 0.5 * bSin), stroke: pal.ochre, strokeWidth: 0.9, fill: "none", opacity: 0.26 }));
  // trailing arc connecting the two independent phases (a thin orbit trace, not beat-locked)
  const orbit = [];
  for (let k = 0; k <= 40; k++) {
    const u = k / 40;
    const ta = ratToNumber(cyclePhaseExact(beat, cycleA)) + (u - 0.5) * 0.08;
    const tb = ratToNumber(cyclePhaseExact(beat, cycleB)) + (u - 0.5) * 0.08;
    orbit.push({ x: 220 + 1160 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * ta)), y: 280 + 120 * Math.sin(Math.PI * 2 * tb) });
  }
  markers.push(E({ shape: "polyline", points: orbit, stroke: pal.teal, strokeWidth: 0.8, fill: "none", opacity: 0.28 }));

  // Gesture marks: one decisive dry-brush mark whose weight follows the
  // gesture envelope (sparse; absent in stillness).
  const gesture = layers[5].elements;
  if (gesEnv > 0.06) {
    const gx = 150 + 1300 * (0.5 + 0.5 * Math.sin(ph.x * Math.PI * 1.7));
    const gy = 260 + 380 * (0.5 + 0.5 * aSin);
    const len = 80 + 260 * clamp01(Math.abs(g.x)) * (0.4 + 0.6 * gesEnv);
    const pts = [];
    for (let k = 0; k <= 18; k++) {
      const u = k / 18;
      pts.push({ x: gx + (u - 0.5) * len, y: gy + 26 * Math.sin(u * Math.PI) * (0.7 + 0.3 * Math.cos(u * Math.PI * 2)) - 10 * u });
    }
    const widths = pts.map((_, k) => (1.5 + 7.5 * gesEnv) * (0.5 + 0.5 * Math.sin((k / 18) * Math.PI)));
    const pressure = pts.map(() => clamp01(0.3 + 0.7 * gesEnv));
    gesture.push(...brushStroke({
      points: pts, widths, pressure, seed: seed + 301, bristles: 8,
      color: pal.ivory, opacity: 0.22 + 0.55 * gesEnv, dryThreshold: 0.25, gapChance: 0.22, maxElements: 90, dryColor: pal.ground, dryStrength: 0.45,
    }));
  }

  // Restrained typography / frame annotation (small, belongs to the score).
  const marks = layers[4].elements;
  marks.push(E({
    shape: "text", x: 92, y: 74, content: title, size: 19,
    fill: pal.pale, fontFamily: "'Helvetica Neue', Arial, sans-serif", fontWeight: "600", letterSpacing: 3.4,
  }));
  marks.push(E({
    shape: "text", x: 92, y: 98,
    content: `BEAT ${beatNum.toFixed(2)} / ${ratToNumber(totalBeats).toFixed(0)}  ·  CYCLES 5:7  ·  DRIFT ${d.x >= 0 ? "+" : ""}${d.x.toFixed(2)}  ·  MEMORY ${(m.x * 0.5 + 0.5).toFixed(2)}`,
    size: 10, fill: pal.dim, fontFamily: "'Helvetica Neue', Arial, sans-serif", letterSpacing: 1.5,
  }));

  const allElements = layers.flatMap((l) => l.elements);
  return {
    id: "counterpoint-frame",
    frame: frameIndex,
    width: W, height: H, background: pal.ground,
    layers,
    stats: sceneStats(allElements),
    beat, timeSec: tSec,
    samples: {
      gesture: { x: g.x, envelope: g.envelope },
      memory: { x: m.x, envelope: m.envelope },
      drift: { x: d.x, envelope: d.envelope },
      phase: { x: ph.x, envelope: ph.envelope },
      exactCycles: { five: phA, seven: phB },
    },
  };
}

/** Hero still for study 3 (a chosen beat where memory weight has matured). */
export function buildCounterpointHero(bundle, beat = rat(27, 1), { title = "COUNTERPOINT FOR THE EYE" } = {}) {
  const total = bundleTotalBeats(bundle);
  const frameCount = 1;
  // Use exact sampling path independent of frame index.
  const W = 1600, H = 1000;
  const pal = PALETTES.counterpoint;
  const seed = bundle.seed ?? 2026;
  const g = sampleChannelAtBeat(bundle, "gesture", beat, "x");
  const m = sampleChannelAtBeat(bundle, "memory", beat, "x");
  const d = sampleChannelAtBeat(bundle, "drift", beat, "x");
  const ph = sampleChannelAtBeat(bundle, "phase", beat, "x");
  const memWeight = clamp01(m.x * 0.5 + 0.5);
  const gesEnv = sampleChannelAtBeat(bundle, "gesture", beat, "envelope").envelope;
  const cycleA = ratDiv(total, rat(5, 1));
  const cycleB = ratDiv(total, rat(7, 1));
  const phARat = cyclePhaseExact(beat, cycleA);
  const phBRat = cyclePhaseExact(beat, cycleB);
  const phA = ratToNumber(phARat);
  const phB = ratToNumber(phBRat);
  const aSin = phaseTurnToSin(phARat);
  const bSin = phaseTurnToSin(phBRat);
  const layers = [
    { name: "ground", elements: [] },
    { name: "drift-ghost", elements: [] },
    { name: "ink-field", elements: [] },
    { name: "memory-weight", elements: [] },
    { name: "counterpoint-markers", elements: [] },
    { name: "gesture-marks", elements: [] },
    { name: "grain", elements: paperFibres({ width: W, height: H, fibres: 140, speckles: 60, seed: seed + 3, opacity: 0.38 }) },
  ];
  layers[0].elements.push(...Array.from({ length: 5 }, (_, i) => E({ shape: "line", x1: 90, y1: 140 + i * 180, x2: W - 90, y2: 140 + i * 180, stroke: pal.dim, strokeWidth: 0.7, opacity: 0.22 })));
  const driftPx = d.x * 18;
  for (let i = 0; i < 30; i++) {
    const u = i / 29, x = 150 + u * 1300 + driftPx;
    const noise = valueNoise2(i * 0.33, ratToNumber(beat) * 0.11, seed + 9);
    const tall = 90 + 170 * (0.35 + 0.65 * noise) * (0.6 + 0.4 * Math.abs(m.x));
    const cy = 520 + Math.sin(ratToNumber(beatToSeconds(beat, bundle.tempoBpm)) * 0.3 + i * 0.2) * 20;
    layers[1].elements.push(E({ shape: "line", x1: x, y1: cy - tall / 2, x2: x + driftPx * 0.18, y2: cy + tall / 2, stroke: pal.teal, strokeWidth: 1.1 + 0.8 * noise, opacity: 0.09 + 0.06 * Math.abs(d.x) }));
  }
  layers[2].elements.push(...inkFieldElements({ pal, aSin, bSin, phX: ph.x, memWeight, seed, count: 30 }));
  const ww = 360 + 460 * clamp01(memWeight), wh = 30 + 70 * clamp01(memWeight);
  const wcx = 800 + 46 * ph.x, wcy = 500 + 34 * Math.sin(aSin * 1.1);
  layers[3].elements.push(...memoryWeightElements({ pal, wcx, wcy, ww, wh, memWeight, seed }));
  const ax = 220 + 1160 * (0.5 + 0.5 * aSin), ay = 280 + 120 * bSin;
  layers[4].elements.push(E({ shape: "circle", cx: ax, cy: ay, r: 11 + 9 * (0.5 + 0.5 * aSin), fill: pal.rust, opacity: 0.82 }));
  layers[4].elements.push(E({ shape: "circle", cx: ax, cy: ay, r: 26 + 16 * (0.5 + 0.5 * aSin), stroke: pal.rust, strokeWidth: 1.1, fill: "none", opacity: 0.32 }));
  const bx = 220 + 1160 * (0.5 + 0.5 * bSin), by = 730 + 105 * aSin;
  layers[4].elements.push(E({ shape: "circle", cx: bx, cy: by, r: 8 + 7 * (0.5 - 0.5 * bSin), fill: pal.ochre, opacity: 0.78 }));
  layers[4].elements.push(E({ shape: "circle", cx: bx, cy: by, r: 24 + 12 * (0.5 - 0.5 * bSin), stroke: pal.ochre, strokeWidth: 0.9, fill: "none", opacity: 0.26 }));
  // orbit trace
  const orbit = [];
  for (let k = 0; k <= 40; k++) {
    const u = k / 40;
    const ta = phA + (u - 0.5) * 0.08, tb = phB + (u - 0.5) * 0.08;
    orbit.push({ x: 220 + 1160 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * ta)), y: 280 + 120 * Math.sin(Math.PI * 2 * tb) });
  }
  layers[4].elements.push(E({ shape: "polyline", points: orbit, stroke: pal.teal, strokeWidth: 0.8, fill: "none", opacity: 0.28 }));
  if (gesEnv > 0.06) {
    const gx = 150 + 1300 * (0.5 + 0.5 * Math.sin(ph.x * Math.PI * 1.7));
    const gy = 260 + 380 * (0.5 + 0.5 * aSin);
    const len = 80 + 260 * clamp01(Math.abs(g.x)) * (0.4 + 0.6 * gesEnv);
    const pts = [];
    for (let k = 0; k <= 18; k++) {
      const u = k / 18;
      pts.push({ x: gx + (u - 0.5) * len, y: gy + 26 * Math.sin(u * Math.PI) * (0.7 + 0.3 * Math.cos(u * Math.PI * 2)) - 10 * u });
    }
    const widths = pts.map((_, k) => (1.5 + 7.5 * gesEnv) * (0.5 + 0.5 * Math.sin((k / 18) * Math.PI)));
    const pressure = pts.map(() => clamp01(0.3 + 0.7 * gesEnv));
    layers[5].elements.push(...brushStroke({ points: pts, widths, pressure, seed: seed + 301, bristles: 8, color: pal.ivory, opacity: 0.22 + 0.55 * gesEnv, dryThreshold: 0.25, gapChance: 0.22, maxElements: 90, dryColor: pal.ground, dryStrength: 0.45 }));
  }
  layers[4].elements.push(E({ shape: "text", x: 92, y: 74, content: title, size: 19, fill: pal.pale, fontFamily: "'Helvetica Neue', Arial, sans-serif", fontWeight: "600", letterSpacing: 3.4 }));
  layers[4].elements.push(E({ shape: "text", x: 92, y: 98, content: `BEAT ${ratToNumber(beat).toFixed(2)}  ·  CYCLES 5:7  ·  DRIFT ${d.x >= 0 ? "+" : ""}${d.x.toFixed(2)}  ·  MEMORY ${(m.x * 0.5 + 0.5).toFixed(2)}`, size: 10, fill: pal.dim, fontFamily: "'Helvetica Neue', Arial, sans-serif", letterSpacing: 1.5 }));
  const allElements = layers.flatMap((l) => l.elements);
  return { id: "counterpoint-hero", width: W, height: H, background: pal.ground, layers, stats: sceneStats(allElements), samples: { gesture: g, memory: m, drift: d, phase: ph } };
}
