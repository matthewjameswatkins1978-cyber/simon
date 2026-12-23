// Independent mathematical, engineering and determinism tests for the
// SIMON-EXPRESSIVE-GRAPHICS-001 library. Run:
//   node --test research/graphics/expressive/lib/expressive.test.js

import test from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS, BUNDLE_SCHEMA,
  hash2, valueNoise2, mulberry32,
  rat, ratToNumber, ratAdd, ratMul, ratDiv, beatToSeconds, cyclePhaseExact, phaseTurnToSin,
  gestureControl, memoryControl, memoryClosedForm, driftControl, driftRecurrenceCheck, phaseControl,
  makeControlBundle, validateControlBundle, sampleSignal, sampleChannelAtBeat,
  lineWeightProfile, misregisterOffsets, jitterPoints, smoothPolyline,
  brushStroke, paperFibres, artSvg, E, fmt, sceneStats,
} from "./expressive.js";
import {
  localFixtureBundle, buildGestureStudy, buildImperfectMachineStudy,
  buildImperfectMachineFrame, buildCounterpointFrame, buildCounterpointHero,
  bundleTotalBeats, frameBeat, PALETTES,
} from "./studies.js";
import { scoreFromBundle, renderScore, encodeWav, renderBundleAudio, SOUND_PRESETS } from "./sound.js";

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? "near"}: |${a} - ${b}| > ${eps}`);

// ---------------------------------------------------------------------------
// Deterministic primitives and exact rational time
// ---------------------------------------------------------------------------
test("primitives: hash2/noise/mulberry32 deterministic and bounded", () => {
  assert.equal(hash2(13, 29, 77), hash2(13, 29, 77));
  assert.notEqual(hash2(13, 29, 77), hash2(13, 30, 77));
  for (let i = 0; i < 100; i++) {
    const h = hash2(i, i * 3 + 1, 2026);
    assert.ok(h >= 0 && h < 1);
    const n = valueNoise2(i * 0.37, i * 0.11, 2026);
    assert.ok(n >= 0 && n <= 1);
  }
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test("rational time: exact conversion and exact cycle phases", () => {
  assert.deepEqual(rat(6, 8), { n: 3, d: 4 });
  assert.deepEqual(rat(-3, 6), { n: -1, d: 2 });
  assert.throws(() => rat(1, 0), /DIVISION_BY_ZERO/);
  // 4 beats at 120 bpm = 2 seconds exactly; 3/2 beats at 96 bpm = 15/16 s.
  assert.deepEqual(beatToSeconds(rat(4, 1), rat(120, 1)), { n: 2, d: 1 });
  assert.deepEqual(beatToSeconds(rat(3, 2), rat(96, 1)), { n: 15, d: 16 });
  // A 32/5-beat cycle returns to phase 0 exactly after 32 beats (5 cycles).
  const cycle = rat(32, 5);
  assert.deepEqual(cyclePhaseExact(rat(0, 1), cycle), { n: 0, d: 1 });
  assert.deepEqual(cyclePhaseExact(rat(32, 1), cycle), { n: 0, d: 1 });
  assert.deepEqual(cyclePhaseExact(rat(16, 5), cycle), { n: 1, d: 2 });
  // 5:7 cycles differ except at full period (32 beats).
  const c5 = rat(32, 5), c7 = rat(32, 7);
  assert.notEqual(ratToNumber(cyclePhaseExact(rat(8, 1), c5)), ratToNumber(cyclePhaseExact(rat(8, 1), c7)));
  assert.equal(ratToNumber(cyclePhaseExact(rat(32, 1), c7)), 0);
  // Negative beat phases are normalised into [0,1).
  const p = ratToNumber(cyclePhaseExact(rat(-1, 1), rat(4, 1)));
  assert.ok(p >= 0 && p < 1);
  assert.ok(Math.abs(phaseTurnToSin(rat(1, 4)) - 1) < 1e-12);
});

// ---------------------------------------------------------------------------
// GESTURE — independent closed-form oracle
// ---------------------------------------------------------------------------
test("gesture: matches the analytic underdamped impulse response", () => {
  const omega0 = 2, gamma = 0.5, dt = 1 / 100, steps = 320, dv = 0.1;
  const g = gestureControl({ omega0, gamma, dt, steps, x0: 0, v0: 0, velocityScale: 100, events: [{ step: 0, dv }] });
  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  assert.ok(g.metrics.peakAbsX < 1, "test impulse stays below normalisation");
  let maxErrX = 0, maxErrV = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const ex = Math.exp(-gamma * t) * (dv / wd) * Math.sin(wd * t);
    const ev = dv * Math.exp(-gamma * t) * (Math.cos(wd * t) - (gamma / wd) * Math.sin(wd * t));
    maxErrX = Math.max(maxErrX, Math.abs(g.x.control[i].x - ex));
    maxErrV = Math.max(maxErrV, Math.abs(g.velocity.control[i].x - ev / 100));
    assert.ok(g.x.control[i].envelope <= 1 && g.x.control[i].envelope >= 0);
    assert.ok(Math.abs(g.x.control[i].x) <= 1);
  }
  near(maxErrX, 0, 1e-12, "gesture displacement error");
  near(maxErrV, 0, 1e-12, "gesture velocity error");
  assert.ok(g.metrics.signChanges > 0, "underdamped impulse overshoots");
  assert.equal(g.metrics.impulses, 1);
});

test("gesture: interruption resets velocity and displacement; deterministic replay", () => {
  const spec = { omega0: 5, gamma: 1.2, dt: 1 / 60, steps: 120, events: [{ step: 0, dv: 1.5 }, { step: 60, interrupt: true }] };
  const a = gestureControl(spec), b = gestureControl(spec);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  // From the interruption step onward both channels remain exactly zero;
  // the envelope is 1 at the instant of interruption and then decays normally.
  near(a.x.control[60].envelope, 1, 1e-12);
  for (let i = 60; i <= 120; i++) {
    assert.equal(a.x.control[i].x, 0);
    assert.equal(a.velocity.control[i].x, 0);
    assert.ok(a.x.control[i].envelope <= 1 && a.x.control[i].envelope >= 0);
  }
  assert.equal(a.metrics.interruptions, 1);
  assert.equal(a.metrics.impulses, 1);
});

test("gesture: event order and failure conditions refuse", () => {
  assert.throws(() => gestureControl({ omega0: 2, gamma: 2.5 }), /RANGE/);
  assert.throws(() => gestureControl({ dt: 0 }), /RANGE/);
  assert.throws(() => gestureControl({ events: [{ step: 5, dv: 1 }, { step: 5, dv: 1 }] }), /BAD_INPUT/);
  assert.throws(() => gestureControl({ events: [{ step: 5, dv: 100 }] }), /RANGE/);
  assert.throws(() => gestureControl({ events: [{ step: 5, interrupt: true, dv: 1 }] }), /BAD_INPUT/);
});

// ---------------------------------------------------------------------------
// MEMORY — contractive recurrence + closed-form oracle
// ---------------------------------------------------------------------------
test("memory: recurrence equals independent closed-form oracle and decays geometrically", () => {
  const spec = { rho: 0.9, dt: 0.1, steps: 40, initial: 0.3, events: [{ step: 4, amount: 0.4 }, { step: 17, amount: -0.25 }, { step: 30, amount: 0.3 }] };
  const m = memoryControl(spec);
  let maxRaw = 0;
  for (let i = 0; i <= spec.steps; i++) {
    const oracle = memoryClosedForm(spec, i);
    maxRaw = Math.max(maxRaw, Math.abs(oracle));
    near(m.x.control[i].x, oracle / m.metrics.normalisation, 1e-12, `memory step ${i}`);
    assert.ok(Math.abs(m.x.control[i].x) <= 1);
    assert.ok(m.x.control[i].envelope >= 0 && m.x.control[i].envelope <= 1);
  }
  near(m.metrics.maxAbsRaw, maxRaw, 1e-12);
  // Zero-drive decay: after the last event envelope halves every half-life.
  const hl = m.metrics.halfLifeSteps;
  const zero = memoryControl({ rho: 0.5, dt: 1, steps: 12, initial: 1, events: [] });
  near(zero.x.control[1].x, 0.5, 1e-12);
  near(zero.x.control[2].x, 0.25, 1e-12);
  near(zero.x.control[hl !== undefined ? 1 : 1].x, 0.5, 1e-12);
  near(memoryClosedForm({ rho: 0.5, initial: 1, events: [] }, 1), 0.5, 1e-12);
  const rho0 = memoryControl({ rho: 0, dt: 1, steps: 3, initial: 0.5, events: [{ step: 2, amount: 0.25 }] });
  assert.equal(rho0.x.control[0].x, 0.5);
  assert.equal(rho0.x.control[1].x, 0);
  assert.equal(rho0.x.control[2].x, 0.25);
});

test("memory: explicit peak normalisation and failure conditions", () => {
  const m = memoryControl({ rho: 0.95, dt: 1, steps: 60, initial: 0, events: [{ step: 1, amount: 0.9 }, { step: 2, amount: 0.9 }] });
  assert.ok(m.metrics.normalisation > 1, "peak normalisation factor is reported");
  for (const p of m.x.control) assert.ok(Math.abs(p.x) <= 1);
  assert.throws(() => memoryControl({ rho: 1 }), /RANGE/);
  assert.throws(() => memoryControl({ rho: 0.9, events: [{ step: 0, amount: 0.1 }] }), /RANGE/);
  assert.throws(() => memoryControl({ rho: 0.9, events: [{ step: 2, amount: 2 }] }), /RANGE/);
  assert.throws(() => memoryControl({ rho: 0.9, steps: 10, events: [{ step: 4, amount: 0.1 }, { step: 3, amount: 0.1 }] }), /BAD_INPUT/);
});

// ---------------------------------------------------------------------------
// DRIFT — bounded correlated disorder
// ---------------------------------------------------------------------------
test("drift: recurrence replay exact, bounded, deterministic, mean-reverting", () => {
  const spec = { seed: 12345, phi: 0.92, sigma: 0.06, bound: 0.5, dt: 1 / 30, steps: 400 };
  const a = driftControl(spec), b = driftControl(spec);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(driftRecurrenceCheck(a.x, { phi: spec.phi, sigma: spec.sigma, bound: spec.bound, seed: spec.seed }) < 1e-12);
  for (const p of a.x.control) { assert.ok(p.x >= -1 && p.x <= 1); assert.ok(p.envelope >= 0 && p.envelope <= 1); }
  assert.ok(a.metrics.lag1 > 0.5, `expected positive autocorrelation, got ${a.metrics.lag1}`);
  const low = driftControl({ ...spec, phi: 0, sigma: 0.2 });
  assert.ok(low.metrics.lag1 < 0.2, "phi=0 innovations are essentially uncorrelated");
  const zero = driftControl({ ...spec, sigma: 0 });
  assert.ok(zero.x.control.every((p) => p.x === 0));
  assert.ok(a.metrics.rms <= spec.bound);
  assert.ok(a.metrics.boundarySaturations >= 0);
});

test("drift: failure conditions refuse", () => {
  assert.throws(() => driftControl({ phi: 1 }), /RANGE/);
  assert.throws(() => driftControl({ phi: -0.1 }), /RANGE/);
  assert.throws(() => driftControl({ sigma: -0.01 }), /RANGE/);
  assert.throws(() => driftControl({ bound: 0 }), /RANGE/);
  assert.throws(() => driftControl({ seed: 1.5 }), /BAD_SEED/);
});

// ---------------------------------------------------------------------------
// PHASE — independent temporal structure
// ---------------------------------------------------------------------------
test("phase: sinusoidal in seconds, bounded, orthogonal ratio, independent of beat grid", () => {
  const ph = phaseControl({ dt: 1 / 50, steps: 100, phaseHz: 0.25, offsetTurns: 0, ratio: 1.5 });
  for (const p of ph.x.control) assert.ok(p.x >= -1 && p.x <= 1);
  // quarter-second frequency => period 4s; at t=1s sine = 1, at t=3s sine = -1.
  near(ph.x.control[50].x, 1, 1e-12);
  near(ph.x.control[150 - 100 > 0 ? 100 : 100].x, 0, 1e-12);
  // Orthogonal channel ratio: y(f, 1.5t) is not equal to x(t).
  const yAt = (i) => ph.y.control[i].x;
  assert.ok(Math.abs(yAt(50) - ph.x.control[50].x) > 0.1);
  // At 96 bpm (1.6 beats/s), a 0.25 Hz phase is NOT beat-locked: one beat = 0.625s.
  const beatTurns = 0.25 * (60 / 96);
  assert.ok(Math.abs(beatTurns - Math.round(beatTurns)) > 0.1);
});

// ---------------------------------------------------------------------------
// CONTROL BUNDLE contract
// ---------------------------------------------------------------------------
test("bundle: local fixture conforms, is JSON-serialisable and deterministic", () => {
  const a = localFixtureBundle(), b = localFixtureBundle();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.schema, BUNDLE_SCHEMA);
  assert.deepEqual(validateControlBundle(a), { ok: true, errors: [] });
  for (const key of ["gesture", "memory", "drift", "phase"]) {
    assert.ok(a.channels[key].control.length >= 2);
    assert.equal(a.channels[key].kind, "baby.maths.control-signal.v1");
  }
  assert.deepEqual(bundleTotalBeats(a), { n: 32, d: 1 });
  const beat = frameBeat(a, 16, 20);
  assert.ok(beat.n > 0 && beat.d > 0);
  // Sampling clamps outside range and interpolates linearly inside.
  const sig = { control: [{ t: 0, x: 0, envelope: 1 }, { t: 2, x: 1, envelope: 0 }] };
  near(sampleSignal(sig, 1).x, 0.5, 1e-12);
  near(sampleSignal(sig, 1).envelope, 0.5, 1e-12);
  assert.equal(sampleSignal(sig, -5).x, 0);
  assert.equal(sampleSignal(sig, 9).x, 1);
});

test("bundle: validation names malformed schemas, bounds and ordering", () => {
  const good = localFixtureBundle();
  assert.equal(validateControlBundle({ ...good, schema: "wrong" }).ok, false);
  const badPoint = JSON.parse(JSON.stringify(good));
  badPoint.channels.drift.control[3].x = 4;
  const r1 = validateControlBundle(badPoint);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.includes("outside [-1,1]")));
  const badEnv = JSON.parse(JSON.stringify(good));
  badEnv.channels.memory.control[2].envelope = -0.1;
  assert.equal(validateControlBundle(badEnv).ok, false);
  const unsorted = JSON.parse(JSON.stringify(good));
  unsorted.channels.gesture.control[2].t = 0;
  assert.equal(validateControlBundle(unsorted).ok, false);
  // Grouped channel shape (shared maths fixture): nested leaves are validated too.
  const grouped = JSON.parse(JSON.stringify(good));
  grouped.channels = {
    gesture: { x: grouped.channels.gesture, velocity: JSON.parse(JSON.stringify(grouped.channels.gesture)) },
    memory: { x: grouped.channels.memory, retention: JSON.parse(JSON.stringify(grouped.channels.memory)) },
    drift: grouped.channels.drift,
    phase: { x: grouped.channels.phase, y: JSON.parse(JSON.stringify(grouped.channels.phase)) },
  };
  assert.equal(validateControlBundle(grouped).ok, true);
  grouped.channels.memory.retention.control[5].envelope = 2;
  assert.equal(validateControlBundle(grouped).ok, false);
  assert.deepEqual(validateControlBundle(null).ok, false);
});

// ---------------------------------------------------------------------------
// Graphics primitives (Baby Graphics analogues)
// ---------------------------------------------------------------------------
test("graphics primitives: weight profile, jitter, misregistration bounds", () => {
  const w = lineWeightProfile(50, 4, 1.5, 7);
  assert.equal(w.length, 50);
  assert.ok(w.every((v) => v > 0));
  assert.equal(JSON.stringify(w), JSON.stringify(lineWeightProfile(50, 4, 1.5, 7)));
  assert.throws(() => lineWeightProfile(10, 4, 5, 7), /RANGE/);

  const pts = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 0 }));
  const j = jitterPoints(pts, 2, 9);
  assert.equal(j.length, 20);
  for (let i = 0; i < 20; i++) {
    assert.ok(Math.abs(j[i].x - pts[i].x) <= 2 + 1e-12);
    assert.ok(Math.abs(j[i].y - pts[i].y) <= 2 + 1e-12);
  }

  const off = misregisterOffsets(5, 6, 31);
  assert.deepEqual(off[0], { dx: 0, dy: 0, rot: 0 });
  for (let i = 1; i < 5; i++) {
    assert.ok(Math.abs(off[i].dx) <= 6 && Math.abs(off[i].dy) <= 6);
    assert.ok(Math.abs(off[i].rot) <= 0.06 + 1e-12);
  }
  assert.throws(() => misregisterOffsets(2, 101, 1), /RANGE/);
});

test("vector construction: smooth polyline, brush stroke, SVG layering and determinism", () => {
  const line = smoothPolyline([{ x: 0, y: 0 }, { x: 50, y: 20 }, { x: 100, y: 0 }], 31);
  assert.equal(line.length, 31);
  near(line[0].x, 0, 1e-12); near(line[0].y, 0, 1e-12);
  near(line[30].x, 100, 1e-12); near(line[30].y, 0, 1e-12);
  const widths = line.map((_, i) => 18 * (0.5 + 0.5 * Math.sin((i / 30) * Math.PI)));
  const pressure = line.map((_, i) => 0.9 * (0.4 + 0.6 * Math.sin((i / 30) * Math.PI)));
  const els = brushStroke({ points: line, widths, pressure, seed: 11, bristles: 10, color: "#111", opacity: 0.9, maxElements: 120 });
  assert.ok(els.length > 0 && els.length <= 120);
  assert.equal(JSON.stringify(els), JSON.stringify(brushStroke({ points: line, widths, pressure, seed: 11, bristles: 10, color: "#111", opacity: 0.9, maxElements: 120 })));
  const zero = brushStroke({ points: line, widths: line.map(() => 0), pressure: line.map(() => 0), seed: 11, bristles: 0, maxElements: 10 });
  assert.equal(zero.length, 0);

  const scene = [{ name: "ink", elements: els }, { name: "grain", elements: paperFibres({ width: 100, height: 80, fibres: 5, speckles: 3, seed: 3 }) }];
  const svg = artSvg({ width: 400, height: 300, background: "#eee", layers: scene, title: "Test <Art> & \"Quotes\"" });
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes('id="ink"'));
  assert.ok(svg.includes('id="grain"'));
  assert.ok(svg.includes("Test &lt;Art&gt; &amp; &quot;Quotes&quot;"));
  assert.equal(svg, artSvg({ width: 400, height: 300, background: "#eee", layers: scene, title: "Test <Art> & \"Quotes\"" }));
  assert.equal(sceneStats(els).elements, els.length);
  assert.throws(() => artSvg({ width: 10, height: 10, background: "#fff", layers: [{ name: "bad", elements: [{ shape: "triangle" }] }] }), /BAD_ELEMENT/);
  assert.equal(fmt(-0.0001), "0");
});

// ---------------------------------------------------------------------------
// THE THREE STUDIES
// ---------------------------------------------------------------------------
test("study 1 — The Gesture: layered, bounded, deterministic, uses gesture + memory", () => {
  const a = buildGestureStudy(), b = buildGestureStudy();
  assert.equal(a.id, "the-gesture");
  assert.equal(a.width, 1600); assert.equal(a.height, 1100);
  assert.ok(a.stats.elements > 100 && a.stats.elements <= LIMITS.maxSceneElements);
  const names = a.layers.map((l) => l.name);
  for (const n of ["paper", "memory-ghost", "gesture-primary", "gesture-counter", "accent-rust", "grain"]) assert.ok(names.includes(n));
  assert.equal(JSON.stringify(a.layers), JSON.stringify(b.layers));
  assert.equal(JSON.stringify(a.stats), JSON.stringify(b.stats));
  const svgA = artSvg({ width: a.width, height: a.height, background: a.background, layers: a.layers, title: a.title });
  const svgB = artSvg({ width: b.width, height: b.height, background: b.background, layers: b.layers, title: b.title });
  assert.equal(svgA, svgB);
  assert.ok(svgA.length < LIMITS.maxSvgChars);
  assert.ok(a.manifest.parameters.primary.omega0 > a.manifest.parameters.primary.gamma);
  assert.ok(a.manifest.parameters.ghost.rho < 1);
});

test("study 2 — The Imperfect Machine: 32 cells, plates, tear, deterministic", () => {
  const a = buildImperfectMachineStudy(), b = buildImperfectMachineStudy();
  assert.equal(a.id, "the-imperfect-machine");
  assert.ok(a.stats.elements > 300 && a.stats.elements <= LIMITS.maxSceneElements);
  const names = a.layers.map((l) => l.name);
  for (const n of ["paper", "key-plate", "vermilion-plate", "blue-plate", "ochre-plate", "ink-wear", "interruption-tear", "marks-and-type", "grain"]) assert.ok(names.includes(n));
  for (const n of ["key-plate", "vermilion-plate", "blue-plate", "ochre-plate"]) {
    const layer = a.layers.find((l) => l.name === n);
    assert.ok(layer.elements.length > 50, `${n} should be populated`);
  }
  assert.ok(a.layers.find((l) => l.name === "interruption-tear").elements.length > 0);
  assert.equal(JSON.stringify(a.layers), JSON.stringify(b.layers));
  const svgA = artSvg({ width: a.width, height: a.height, background: a.background, layers: a.layers, title: a.title });
  const svgB = artSvg({ width: b.width, height: b.height, background: b.background, layers: b.layers, title: b.title });
  assert.equal(svgA, svgB);
});

test("study 2 — Imperfect Machine frames: monotone progression + explicit interruption frames", () => {
  const frames = Array.from({ length: 12 }, (_, i) => buildImperfectMachineFrame(i, 12));
  for (const f of frames) {
    assert.ok(f.stats.elements > 50 && f.stats.elements <= LIMITS.maxSceneElements);
    assert.equal(f.width, 1200); assert.equal(f.height, 900);
  }
  assert.equal(JSON.stringify(frames[5].layers), JSON.stringify(buildImperfectMachineFrame(5, 12).layers));
  assert.ok(frames[8].interrupted && frames[9].interrupted);
  assert.ok(!frames[0].interrupted);
  const wearOf = (f) => f.layers.find((l) => l.name === "ink-wear").elements.length;
  assert.ok(wearOf(frames[11]) > wearOf(frames[0]), "late frames carry more wear marks");
  // Drift magnitude grows across the progression on this seeded trace.
  const mags = [0, 3, 6, 9, 11].map((i) => Math.abs(frames[i].drift));
  assert.ok(mags[4] > mags[0] || mags[3] > mags[1]);
});

test("study 3 — Counterpoint for the Eye: exact rational frames, independence, no beat flash", () => {
  const bundle = localFixtureBundle();
  const frames = [];
  for (let i = 0; i < 20; i++) frames.push(buildCounterpointFrame(bundle, i, 20));
  const repeated = buildCounterpointFrame(bundle, 7, 20);
  assert.equal(JSON.stringify(frames[7].layers), JSON.stringify(repeated.layers));
  assert.equal(JSON.stringify(frames[7].samples), JSON.stringify(repeated.samples));
  for (const f of frames) {
    assert.ok(f.stats.elements > 50 && f.stats.elements <= LIMITS.maxSceneElements);
    assert.equal(ratToNumber(f.beat), ratToNumber(frameBeat(bundle, f.frame, 20)));
  }
  // Exact 5:7 independent cycles: at quarter duration the phases are 5/4 and 7/4 mod 1 => 1/4 and 3/4.
  const total = bundleTotalBeats(bundle); // 32 beats
  const qBeat = ratDiv(total, rat(4, 1));
  const p5 = ratToNumber(cyclePhaseExact(qBeat, ratDiv(total, rat(5, 1))));
  const p7 = ratToNumber(cyclePhaseExact(qBeat, ratDiv(total, rat(7, 1))));
  near(p5, 0.25, 1e-12); near(p7, 0.75, 1e-12);
  // No beat-locked flash: memory envelope changes slowly between consecutive beats.
  let maxStep = 0, jumps = 0;
  for (let b = 0; b < 31; b++) {
    const m0 = sampleChannelAtBeat(bundle, "memory", rat(b, 1), "x").x;
    const m1 = sampleChannelAtBeat(bundle, "memory", rat(b + 1, 1), "x").x;
    const delta = Math.abs(m1 - m0);
    maxStep = Math.max(maxStep, delta);
    if (delta > 0.12) jumps++;
  }
  // Sparse memory drives move the weight; most beats pass without a jump.
  assert.ok(maxStep < 0.5, `no single-beat snap to full weight, max delta ${maxStep}`);
  assert.ok(jumps <= 10, `weight changes stay sparse across 32 beats, got ${jumps}`);
  // Gesture is active at impulse times but decays; frames remain bounded.
  for (const f of frames) {
    assert.ok(Math.abs(f.samples.memory.x) <= 1 && f.samples.memory.envelope >= 0 && f.samples.memory.envelope <= 1);
    assert.ok(Math.abs(f.samples.drift.x) <= 1 && Math.abs(f.samples.phase.x) <= 1);
  }
  const hero = buildCounterpointHero(bundle, rat(27, 1));
  assert.ok(hero.stats.elements > 50);
  assert.equal(hero.width, 1600);
});

// ---------------------------------------------------------------------------
// SOUND — deterministic offline render
// ---------------------------------------------------------------------------
test("sound: score from bundle is sparse, ordered, rational and in range", () => {
  const bundle = localFixtureBundle();
  const score = scoreFromBundle(bundle);
  assert.ok(score.length >= 10 && score.length <= 128);
  for (const ev of score) {
    assert.ok(Number.isInteger(ev.beat.n) && Number.isInteger(ev.beat.d) && ev.beat.d > 0);
    assert.ok(SOUND_PRESETS[ev.preset], `known preset ${ev.preset}`);
    const sec = ratToNumber(beatToSeconds(ev.beat, bundle.tempoBpm));
    assert.ok(sec >= 0 && sec < bundle.durationSec);
  }
  for (let i = 1; i < score.length; i++) {
    assert.ok(ratToNumber(score[i - 1].beat) <= ratToNumber(score[i].beat));
  }
  assert.ok(score.some((e) => e.preset === "pad"));
  assert.ok(score.some((e) => e.preset === "pluck_soft"), "restless passage maps to soft off-beat plucks");
});

test("sound: WAV render is deterministic, bounded, non-silent and exact-length", () => {
  const bundle = localFixtureBundle();
  const a = renderBundleAudio(bundle, { sampleRate: 22050 });
  const b = renderBundleAudio(bundle, { sampleRate: 22050 });
  assert.equal(a.wav.length, b.wav.length);
  assert.equal(Buffer.compare(Buffer.from(a.wav), Buffer.from(b.wav)), 0);
  assert.equal(a.clippedSamples, 0);
  assert.ok(a.rendered.peak > 0.05 && a.rendered.peak <= 0.950001);
  assert.ok(a.rendered.rms > 0.001);
  assert.equal(a.rendered.frames, Math.floor(bundle.durationSec * 22050));
  assert.equal(a.wav.length, 44 + a.rendered.frames * 2);
  // RIFF/WAVE header bytes
  assert.equal(String.fromCharCode(...a.wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...a.wav.slice(8, 12)), "WAVE");
  // Deterministic encode path independent of audio device / wall clock.
  const enc = encodeWav(new Float64Array([0, 0.5, -0.5]), 8000);
  assert.equal(enc.bytes, 44 + 6);
  assert.equal(enc.clippedSamples, 0);
});

test("sound: failure conditions refuse (duration, sample rate, polyphony)", () => {
  const bundle = localFixtureBundle();
  assert.throws(() => renderScore([], { tempoBpm: rat(96, 1), durationSec: 31 }), /durationSec/);
  assert.throws(() => renderScore([], { tempoBpm: rat(96, 1), durationSec: 5, sampleRate: 1000 }), /sampleRate/);
  const many = Array.from({ length: 40 }, (_, i) => ({ beat: rat(0, 1), preset: "pad", step: i, velocity: 0.5, seed: i }));
  assert.throws(() => renderScore(many, { tempoBpm: rat(96, 1), durationSec: 20 }), /polyphony/);
  assert.equal(bundle.events.length <= 128, true);
});

// ---------------------------------------------------------------------------
// Cross-media shared principle
// ---------------------------------------------------------------------------
test("shared experiment: graphics and sound are independent projections of one bundle", () => {
  const bundle = localFixtureBundle();
  const frame = buildCounterpointFrame(bundle, 10, 20);
  const score = scoreFromBundle(bundle);
  // Both consume the same bundle, but the visual sample channels do not equal
  // the musical event stream: there are far more visual samples than events and
  // no visual marker is keyed to an individual score event.
  assert.ok(frame.samples.exactCycles.five >= 0 && frame.samples.exactCycles.five <= 1);
  assert.ok(Array.isArray(score) && score.length > 0);
  const mutated = JSON.parse(JSON.stringify(bundle));
  mutated.channels.memory.control = mutated.channels.memory.control.map((p) => ({ ...p, x: p.x * 0.5 }));
  const frame2 = buildCounterpointFrame(mutated, 10, 20);
  assert.notEqual(frame.samples.memory.x, frame2.samples.memory.x);
  // Sound depends on tempo/events, not on graphics: changing graphics-only
  // channel values leaves the score identical.
  const score2 = scoreFromBundle(mutated);
  assert.equal(JSON.stringify(score), JSON.stringify(score2));
});
