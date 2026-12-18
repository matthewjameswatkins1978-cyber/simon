import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { check, DEFAULT_LIMITS, plan, sha256BytesHex } from "../src/core/index.js";
import {
  createCombinedReferenceHost,
  createManifest,
  REFERENCE_MANIFEST,
  run,
} from "../src/host/index.js";
import { AUDIO_RENDER_MANIFEST, createAudioRenderHost } from "../src/host/audio-capabilities.js";
import {
  buildAdaa2Lut,
  encodeWavPcm16,
  measureAliasingDft,
  renderAdaa2LutOscillator,
  renderAudioEvents,
  renderNaiveOscillator,
  renderOversampledOscillator,
  waveValue,
} from "../src/host/audio-synth.js";
import { computeSquaredEdtAtlas, edtAtlasToEuclidean, sampleEdtAtlas } from "../src/host/edt-atlas.js";
import { createDefaultEcosystem, createLibraryIndex } from "../src/library/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const ctx = {
  manifest: REFERENCE_MANIFEST,
  libraries: ALL_STD_LIBRARIES,
  limits: DEFAULT_LIMITS,
};

// --- 1. Stage 1: Math R7 Oracles & Adversarial Tests ---

test("math.osc_bake/step/velocity/renorm match closed-form analytical oracle and reject invalid domains", () => {
  // Analytical underdamped & undamped solution:
  // x(t) = exp(-g*t) * (x0*cos(wd*t) + ((v0 + g*x0)/wd)*sin(wd*t))
  const src = `
fn step_10(st: { x: num, y: num, a: num, b: num, wd: num, gamma: num, r0: num }) -> { x: num, y: num, a: num, b: num, wd: num, gamma: num, r0: num } {
  let s1 = math.osc_step(st)
  let s2 = math.osc_step(s1)
  let s3 = math.osc_step(s2)
  let s4 = math.osc_step(s3)
  let s5 = math.osc_step(s4)
  let s6 = math.osc_step(s5)
  let s7 = math.osc_step(s6)
  let s8 = math.osc_step(s7)
  let s9 = math.osc_step(s8)
  math.osc_step(s9)
}

on run(omega0: num) -> list<action> {
  let u0 = math.osc_bake(omega0, 0, 0.05, 1.0, 0.5)
  let u10 = math.osc_renorm(step_10(u0))
  let d0 = math.osc_bake(omega0, 0.3, 0.05, 1.0, 0.5)
  let d10 = step_10(d0)
  let vd = math.osc_velocity(d10)
  [turtle.move(u10.x * 100, d10.x * 100), turtle.forward(vd)]
}
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const omega0 = 4.0;
  const dt = 0.05;
  const t = 10 * dt;
  const x0 = 1.0;
  const v0 = 0.5;

  const p = plan(checked, "run", omega0, null);
  assert.equal(p.ok, true);
  if (!p.ok) return;

  // Undamped oracle
  const exactUx = x0 * Math.cos(omega0 * t) + (v0 / omega0) * Math.sin(omega0 * t);
  assert.ok(Math.abs((p.actions[0]!.args[0] as number) - exactUx * 100) < 1e-10);

  // Underdamped oracle
  const g = 0.3;
  const wd = Math.sqrt(omega0 * omega0 - g * g);
  const c1 = x0;
  const c2 = (v0 + g * x0) / wd;
  const env = Math.exp(-g * t);
  const exactDx = env * (c1 * Math.cos(wd * t) + c2 * Math.sin(wd * t));
  const exactDv = env * ((-g * c1 + wd * c2) * Math.cos(wd * t) + (-g * c2 - wd * c1) * Math.sin(wd * t));
  assert.ok(Math.abs((p.actions[0]!.args[1] as number) - exactDx * 100) < 1e-10);
  assert.ok(Math.abs((p.actions[1]!.args[0] as number) - exactDv) < 1e-10);

  // Adversarial domain refusals
  const badCases = [
    `on run() -> list<action> = [turtle.forward(math.osc_bake(0, 0, 0.1, 1, 0).x)]`,
    `on run() -> list<action> = [turtle.forward(math.osc_bake(2, 2, 0.1, 1, 0).x)]`,
    `on run() -> list<action> = [turtle.forward(math.osc_bake(2, 0, 0, 1, 0).x)]`,
    `on run() -> list<action> = [turtle.forward(math.osc_bake(1000000, 0, 100, 1, 0).x)]`,
    `on run() -> list<action> = [turtle.forward(math.osc_renorm(math.osc_bake(4, 0.5, 0.1, 1, 0)).x)]`,
  ];
  for (const bSrc of badCases) {
    const bc = check(bSrc, ctx);
    assert.equal(bc.status, "valid");
    const bp = plan(bc, "run", null, null);
    assert.equal(bp.ok, false, `Should refuse invalid oscillator domain: ${bSrc}`);
  }
});

test("math.sum_compensated preserves low-order terms and rand.lowdisc_2d beats PRNG on 2D star discrepancy", () => {
  const sumSrc = `
on run() -> list<action> {
  let s = math.sum_compensated([10000000000000000, 1, -10000000000000000, 1])
  [turtle.forward(s)]
}
`;
  const cSum = check(sumSrc, ctx);
  assert.equal(cSum.status, "valid");
  const pSum = plan(cSum, "run", null, null);
  assert.equal(pSum.ok, true);
  if (pSum.ok) assert.equal(pSum.actions[0]!.args[0], 2);

  // Low-discrepancy 1D/2D + independent 2D star-discrepancy oracle
  const ldsSrc = `
fn sample_pt(i: num) -> action {
  let p = rand.lowdisc_2d(i)
  let s = rand.lowdisc_1d(i)
  turtle.move(p.x * 100, (p.y + s * 0) * 100)
}
on run(n: num) -> list<action> = map(range(0, n), sample_pt)
`;
  const cLds = check(ldsSrc, ctx);
  assert.equal(cLds.status, "valid");
  const pLds = plan(cLds, "run", 128, null);
  assert.equal(pLds.ok, true);
  if (!pLds.ok) return;

  const r2Pts = pLds.actions.map((a) => [(a.args[0] as number) / 100, (a.args[1] as number) / 100] as [number, number]);

  // Independent 2D star discrepancy oracle
  const starDiscrepancy2D = (pts: readonly [number, number][]): number => {
    const n = pts.length;
    const sorted = pts.slice().sort((p, q) => p[0] - q[0]);
    const ys: number[] = [];
    let dMax = 0;
    const consider = (c: number, a: number, b: number) => {
      const v = Math.abs(c / n - a * b);
      if (v > dMax) dMax = v;
    };
    consider(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const [x, y] = sorted[i]!;
      let lo = 0;
      let hi = ys.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ys[mid]! < y) lo = mid + 1;
        else hi = mid;
      }
      ys.splice(lo, 0, y);
      for (let j = 0; j < ys.length; j++) consider(j + 1, x, ys[j]!);
      consider(i + 1, x, 1);
    }
    for (let j = 0; j < ys.length; j++) consider(j + 1, 1, ys[j]!);
    return dMax;
  };

  // Seeded PRNG baseline
  let s1 = 0x9e3779b9;
  let s2 = 0x1b873593;
  const nextU = (st: number) => {
    let z = (st + 0x9e3779b9) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
  const prngPts: [number, number][] = [];
  for (let i = 0; i < 128; i++) {
    s1 = (s1 + 0x9e3779b9) >>> 0;
    s2 = (s2 + 0x9e3779b9) >>> 0;
    prngPts.push([nextU(s1), nextU(s2)]);
  }

  const dR2 = starDiscrepancy2D(r2Pts);
  const dPrng = starDiscrepancy2D(prngPts);
  assert.ok(dR2 < dPrng, `R2 star discrepancy (${dR2}) must be < PRNG (${dPrng})`);

  // Refusal on invalid index
  const badIdx = check(`on run() -> list<action> = [turtle.forward(rand.lowdisc_1d(-1))]`, ctx);
  assert.equal(plan(badIdx, "run", null, null).ok, false);
});

// --- 2. Stage 2: Graphics R7 Oracles & Adversarial Tests ---

test("gfx.bezier_path satisfies strict Hausdorff segment distance <= tol and refuses invalid inputs/budgets", () => {
  const curves = [
    {
      name: "S-curve",
      p0: { x: 0, y: 0 },
      p1: { x: 40, y: 140 },
      p2: { x: 120, y: -110 },
      p3: { x: 180, y: 20 },
      tol: 0.25,
    },
    {
      name: "Self-intersecting loop",
      p0: { x: 0, y: 0 },
      p1: { x: 200, y: 150 },
      p2: { x: -80, y: 150 },
      p3: { x: 120, y: 0 },
      tol: 0.5,
    },
  ];

  const evalCubic = (
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number },
    t: number
  ) => {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  };
  const distSeg = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };

  for (const c of curves) {
    const src = `
fn mv(p: { x: num, y: num }) -> action = turtle.move(p.x, p.y)
on run(tol: num) -> list<action> {
  let pts = gfx.bezier_path(
    { x: ${c.p0.x}, y: ${c.p0.y} },
    { x: ${c.p1.x}, y: ${c.p1.y} },
    { x: ${c.p2.x}, y: ${c.p2.y} },
    { x: ${c.p3.x}, y: ${c.p3.y} },
    tol
  )
  map(pts, mv)
}
`;
    const checked = check(src, ctx);
    assert.equal(checked.status, "valid");
    const p = plan(checked, "run", c.tol, null);
    assert.equal(p.ok, true);
    if (!p.ok) continue;

    const poly = p.actions.map((a) => ({ x: a.args[0] as number, y: a.args[1] as number }));
    let maxErr = 0;
    for (let i = 0; i <= 500; i++) {
      const q = evalCubic(c.p0, c.p1, c.p2, c.p3, i / 500);
      let best = Infinity;
      for (let j = 0; j < poly.length - 1; j++) {
        const d = distSeg(q, poly[j]!, poly[j + 1]!);
        if (d < best) best = d;
      }
      if (best > maxErr) maxErr = best;
    }
    assert.ok(maxErr <= c.tol + 1e-9, `${c.name}: max polyline error ${maxErr} exceeded tol ${c.tol}`);
  }

  // Adversarial refusals: bad tol, tight list budget
  const badTol = check(
    `on run() -> list<action> = [turtle.forward(len(gfx.bezier_path({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }, { x: 30, y: 0 }, 0)))]`,
    ctx
  );
  assert.equal(plan(badTol, "run", null, null).ok, false);

  const tightBudget = check(
    `on run() -> list<action> = [turtle.forward(len(gfx.bezier_path({ x: 0, y: 0 }, { x: 0, y: 5000 }, { x: 5000, y: -5000 }, { x: 5000, y: 0 }, 0.0001)))]`,
    ctx
  );
  const resTight = plan(tightBudget, "run", null, null, { maxListLength: 8 });
  assert.equal(resTight.ok, false);
  if (!resTight.ok) assert.equal(resTight.error.code, "SEGMENT_BUDGET");
});

test("gfx.edt_mask/edt_sample and host computeSquaredEdtAtlas match brute-force O(W^2 H^2) oracle", () => {
  const src = `
on sample(pt: { x: num, y: num }) -> list<action> {
  let mask = [
    [true,  false, false, false, false],
    [false, false, false, false, false],
    [false, false, false, true,  false],
    [false, false, false, false, false]
  ]
  let edt = gfx.edt_mask(mask)
  [turtle.forward(gfx.edt_sample(edt, pt.x, pt.y))]
}
`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");

  const mask = [
    [true, false, false, false, false],
    [false, false, false, false, false],
    [false, false, false, true, false],
    [false, false, false, false, false],
  ];
  const W = 5;
  const H = 4;
  const seeds: Array<[number, number]> = [
    [0, 0],
    [3, 2],
  ];

  // Brute-force oracle
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let best = Infinity;
      for (const [sx, sy] of seeds) {
        const d2 = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        if (d2 < best) best = d2;
      }
      const p = plan(checked, "sample", { x, y }, null);
      assert.equal(p.ok, true);
      if (p.ok) assert.equal(p.actions[0]!.args[0], best, `EDT mismatch at (${x},${y})`);
    }
  }

  // Refusals: empty mask, out-of-bounds
  const emptyEdt = check(
    `on s() -> list<action> = [turtle.forward(gfx.edt_sample(gfx.edt_mask([[false, false], [false, false]]), 0, 0))]`,
    ctx
  );
  const emptyRes = plan(emptyEdt, "s", null, null);
  assert.equal(emptyRes.ok, false);
  if (!emptyRes.ok) assert.equal(emptyRes.error.code, "GRID_EMPTY");

  // Optional host typed-array helper vs brute force (32x24)
  const aw = 32;
  const ah = 24;
  const flatMask = new Uint8Array(aw * ah);
  flatMask[5 * aw + 7] = 1;
  flatMask[19 * aw + 23] = 1;
  const atlas = computeSquaredEdtAtlas({ width: aw, height: ah, mask: flatMask });
  assert.equal(atlas.ok, true);
  if (!atlas.ok) return;
  assert.equal(atlas.kind, "unsigned_squared_euclidean");
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const bf = Math.min((x - 7) ** 2 + (y - 5) ** 2, (x - 23) ** 2 + (y - 19) ** 2);
      assert.equal(sampleEdtAtlas(atlas, x, y), bf);
    }
  }
  const euclid = edtAtlasToEuclidean(atlas);
  assert.equal(euclid.kind, "unsigned_euclidean");
  assert.equal(euclid.dist[5 * aw + 7], 0);

  // Refusal before allocation on oversized atlas
  const tooBig = computeSquaredEdtAtlas({ width: 2048, height: 2048, mask: new Uint8Array(0), maxCells: 1024 });
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) assert.equal(tooBig.code, "GRID_TOO_LARGE");
});

// --- 3. Stage 3: Music R6 Spectral Oracles, Authority Boundary & Adversarial Refusals ---

test("audio-synth reduces spectral aliasing (ADAA2-LUT4096 and 4x oversample vs naive) and refuses invalid/oversized renders before allocation", () => {
  const sr = 48_000;
  const freq = 4186.01; // High C8, strongly alias-prone
  const frames = 8192;
  const wave = { kind: "fm" as const, index: 2.5, ratio: 2 };

  const naive = renderNaiveOscillator(wave, freq, sr, frames);
  const lut = buildAdaa2Lut(wave, 4096);
  const adaa2 = renderAdaa2LutOscillator(lut, freq, sr, frames);
  const over = renderOversampledOscillator(wave, freq, sr, frames, { oversample: 4, taps: 63 });

  const mNaive = measureAliasingDft(naive, sr, freq);
  const mAdaa2 = measureAliasingDft(adaa2, sr, freq);
  const mOver = measureAliasingDft(over, sr, freq);

  assert.ok(mAdaa2.aliasDb < mNaive.aliasDb - 5, `ADAA2 (${mAdaa2.aliasDb} dB) must beat naive (${mNaive.aliasDb} dB)`);
  assert.ok(mOver.aliasDb < mAdaa2.aliasDb - 5, `4x OS (${mOver.aliasDb} dB) must beat ADAA2 (${mAdaa2.aliasDb} dB)`);

  // Adversarial refusals BEFORE allocation
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 48000 },
        [{ track: "t", wave: { kind: "fm", index: 1, ratio: 1.5 }, step: 0, startFrame: 0, endFrame: 24000 }]
      ),
    (e: unknown) => (e as { code?: string }).code === "NON_PERIODIC_FM_RATIO"
  );
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 48000 },
        [{ track: "t", wave: { kind: "sine" }, freq: 24000, startFrame: 0, endFrame: 24000 }]
      ),
    (e: unknown) => (e as { code?: string }).code === "INVALID_FREQUENCY"
  );
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 48000, maxPolyphony: 1 },
        [
          { track: "a", wave: { kind: "sine" }, step: 0, startFrame: 0, endFrame: 24000 },
          { track: "b", wave: { kind: "sine" }, step: 4, startFrame: 12000, endFrame: 36000 },
        ]
      ),
    (e: unknown) => (e as { code?: string }).code === "POLYPHONY_LIMIT"
  );
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 48000 },
        [{ track: "t", wave: { kind: "sine" }, step: 0, startFrame: 0, endFrame: 24000 }],
        { maxWavBytes: 1024 }
      ),
    (e: unknown) => (e as { code?: string }).code === "WAV_SIZE_LIMIT"
  );

  const ac = new AbortController();
  ac.abort();
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 48000 },
        [{ track: "t", wave: { kind: "sine" }, step: 0, startFrame: 0, endFrame: 24000 }],
        { signal: ac.signal }
      ),
    (e: unknown) => (e as { code?: string }).code === "CANCELLED"
  );
});

test("audio.render_wav preserves planning/execution separation and host grant boundaries", () => {
  const src = fs.readFileSync(path.resolve("examples/creative/04_polyphonic_synth.simon"), "utf8");
  const audioHost = createAudioRenderHost();
  const checked = check(src, { manifest: audioHost.manifest, libraries: ALL_STD_LIBRARIES });
  assert.equal(checked.status, "valid");

  // plan() executes zero audio synthesis
  const proposed = plan(checked, "render_piece", "adaa2-lut", null);
  assert.equal(proposed.ok, true);
  assert.equal(audioHost.artifacts.size, 0, "plan() must not synthesize audio");

  // Unprivileged grants refuse audio.render_wav
  const deniedOutcome = run(
    proposed,
    audioHost.manifest,
    { allowedCapabilities: new Set(["turtle.forward"]), maxActions: 10, maxPayloadBytes: 65536 },
    audioHost.executors
  );
  assert.equal(deniedOutcome.status, "denied");
  assert.equal(audioHost.artifacts.size, 0);

  // Granted host renders WAV artifact deterministically without raw PCM in action/state
  const okOutcome = run(proposed, audioHost.manifest, audioHost.grants, audioHost.executors);
  assert.equal(okOutcome.status, "ok");
  const art = audioHost.artifacts.get("polyphonic_demo");
  assert.ok(art);
  assert.equal(art.wavBytes, 192_044);
  assert.equal(art.clippedSamples, 0);
  assert.equal(art.polyphonyPeak, 4);
});

// --- 4. Stage 4: All 5 Creative Demonstrations, WAV Artifact Determinism & Discovery ---

test("all 5 creative demonstrations check, plan, run deterministically, and expose AI contracts", () => {
  const audioHost = createAudioRenderHost();
  const refHost = createCombinedReferenceHost();
  const combinedManifest = createManifest([
    ...refHost.manifest.capabilities.values(),
    ...AUDIO_RENDER_MANIFEST.capabilities.values(),
  ]);
  const combinedExecutors = { ...refHost.executors, ...audioHost.executors };
  const combinedGrants = {
    allowedCapabilities: new Set([
      ...refHost.grants.allowedCapabilities,
      ...audioHost.grants.allowedCapabilities,
    ]),
    maxActions: 256,
    maxPayloadBytes: 262_144,
  };

  const runs: Array<[string, string, unknown]> = [
    ["examples/creative/01_oscillator_animation.simon", "animate", 10],
    ["examples/creative/02_adaptive_bezier_art.simon", "render_motif", 0.5],
    ["examples/creative/03_sprite_edt_prep.simon", "prepare_sprite", { x: 0, y: 0 }],
    ["examples/creative/04_polyphonic_synth.simon", "render_piece", "adaa2-lut"],
    ["examples/creative/05_cross_media_resonance.simon", "compose", 6],
  ];

  for (const [file, event, payload] of runs) {
    const src = fs.readFileSync(path.resolve(file), "utf8");
    const checked = check(src, { manifest: combinedManifest, libraries: ALL_STD_LIBRARIES });
    assert.equal(checked.status, "valid", `${file} diagnostics: ${JSON.stringify(checked.diagnostics)}`);
    const p = plan(checked, event, payload, null);
    assert.equal(p.ok, true, `${file} plan failed`);
    const r = run(p, combinedManifest, combinedGrants, combinedExecutors);
    assert.equal(r.status, "ok", `${file} host run failed: ${JSON.stringify(r)}`);
  }

  // Verify committed WAV artifacts match deterministic synthesis of 04_polyphonic_synth.simon
  const synthSrc = fs.readFileSync(path.resolve("examples/creative/04_polyphonic_synth.simon"), "utf8");
  const synthChecked = check(synthSrc, { manifest: audioHost.manifest, libraries: ALL_STD_LIBRARIES });

  for (const [mode, wavFile] of [
    ["adaa2-lut", "examples/creative/artifacts/polyphonic_adaa2.wav"],
    ["oversample", "examples/creative/artifacts/polyphonic_oversample.wav"],
  ] as const) {
    const p = plan(synthChecked, "render_piece", mode, null);
    assert.equal(p.ok, true);
    const r = run(p, audioHost.manifest, audioHost.grants, audioHost.executors);
    assert.equal(r.status, "ok");
    const art = audioHost.artifacts.get("polyphonic_demo")!;
    const diskBytes = fs.readFileSync(path.resolve(wavFile));
    assert.deepEqual(Buffer.from(art.wav), diskBytes, `${wavFile} must match deterministic WAV bytes`);
    const nodeSha = crypto.createHash("sha256").update(diskBytes).digest("hex");
    assert.equal(art.sha256, nodeSha, `${wavFile} binary sha256 must match node:crypto`);
  }

  // AI discovery includes all 11 new symbols
  const idx = createLibraryIndex(createDefaultEcosystem(), {
    manifest: combinedManifest,
    grants: combinedGrants,
    loadedLibraries: ALL_STD_LIBRARIES,
  });
  for (const sym of [
    "math.osc_bake",
    "math.osc_step",
    "math.osc_velocity",
    "math.osc_renorm",
    "math.sum_compensated",
    "rand.lowdisc_1d",
    "rand.lowdisc_2d",
    "gfx.bezier_path",
    "gfx.edt_mask",
    "gfx.edt_sample",
    "audio.render_wav",
  ]) {
    assert.ok(idx.describeSymbol(sym), `Symbol '${sym}' must be discoverable in LibraryIndex`);
  }
});

// --- 5. Embedded Isolation, Purity & Zero Runtime Dependencies ---

test("optional host EDT atlas and audio synthesis remain excluded from embedded/runtime/core-host and pure", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as { dependencies?: unknown };
  assert.equal(pkg.dependencies, undefined);

  for (const profile of ["src/embedded.ts", "src/runtime.ts", "src/core-host.ts"]) {
    const src = fs.readFileSync(path.resolve(profile), "utf8");
    assert.ok(!src.includes("edt-atlas"), `${profile} must not import edt-atlas`);
    assert.ok(!src.includes("audio-synth"), `${profile} must not import audio-synth`);
    assert.ok(!src.includes("audio-capabilities"), `${profile} must not import audio-capabilities`);
  }

  for (const rel of [
    "src/stdlib/math.ts",
    "src/stdlib/rand.ts",
    "src/stdlib/gfx.ts",
    "src/host/edt-atlas.ts",
    "src/host/audio-synth.ts",
    "src/host/audio-capabilities.ts",
  ]) {
    const content = fs.readFileSync(path.resolve(rel), "utf8");
    assert.ok(!/from\s+["']node:/.test(content), `${rel} must not import node:*`);
    assert.ok(!/\beval\s*\(/.test(content), `${rel} must not use eval()`);
    assert.ok(!/\bnew Function\b/.test(content), `${rel} must not use new Function`);
  }
});

// --- 6. CREATIVE-001A Closures (F01, F02, F03) ---

test("F01 regression: sha256BytesHex and encodeWavPcm16 match node:crypto binary SHA-256 across padding boundaries", () => {
  const repro = encodeWavPcm16(Float64Array.from([0, 0.5, -0.5]), 48000);
  assert.equal(
    repro.sha256,
    "4cb2f8d9ddaff22c1bc2c3bffeff122bdddcc1e5adbd6dadcb0d6d8236263171",
    "Must hash raw WAV bytes, not hex strings"
  );
  assert.equal(
    repro.sha256,
    crypto.createHash("sha256").update(repro.wav).digest("hex")
  );

  for (const len of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 257]) {
    const buf = new Uint8Array(len);
    for (let i = 0; i < len; i++) buf[i] = (i * 37 + 13) & 0xff;
    assert.equal(
      sha256BytesHex(buf),
      crypto.createHash("sha256").update(buf).digest("hex"),
      `SHA-256 mismatch at byte length ${len}`
    );
  }
});

test("F02 regression: ADAA2-LUT is accurate and bounded across low, mid, and near-Nyquist frequencies and sample rates", () => {
  const sampleRates = [8000, 48000, 96000, 192000];
  const testFreqs = [1, 5, 20, 180, 200, 440, 4186.01, 18000];
  const waves = [
    { kind: "sine" as const },
    { kind: "pd" as const, break: 0.25 },
    { kind: "fm" as const, index: 2.5, ratio: 2 },
  ];

  for (const w of waves) {
    const lut = buildAdaa2Lut(w, 4096);
    for (const sr of sampleRates) {
      for (const freq of testFreqs) {
        if (freq >= sr / 2) continue;
        const frames = sr === 48000 && freq <= 20 ? 8192 : 2048;
        const y = renderAdaa2LutOscillator(lut, freq, sr, frames);
        const d = freq / sr;
        let peak = 0;
        let errSq = 0;
        for (let n = 0; n < frames; n++) {
          const v = y[n]!;
          assert.ok(Number.isFinite(v), `Non-finite sample at ${w.kind} ${freq}Hz@${sr}`);
          if (Math.abs(v) > peak) peak = Math.abs(v);
          const ref = waveValue(w, (n - 1) * d);
          errSq += (v - ref) * (v - ref);
        }
        const rmsErr = Math.sqrt(errSq / frames);
        if (w.kind === "sine") {
          assert.ok(peak <= 1.000001, `Sine peak ${peak} blew up at ${freq}Hz@${sr}`);
          assert.ok(rmsErr < 1e-12, `Sine RMS error ${rmsErr} too high at ${freq}Hz@${sr}`);
        } else {
          assert.ok(peak < 1.35, `${w.kind} peak ${peak} blew up at ${freq}Hz@${sr}`);
          if (d <= 0.01) {
            assert.ok(rmsErr < 0.01, `${w.kind} low-freq RMS error ${rmsErr} too high at ${freq}Hz@${sr}`);
          }
        }
      }
    }
  }

  // Silence, clipping, and NON_FINITE_SAMPLE refusal
  const silent = encodeWavPcm16(new Float64Array(64), 48000);
  assert.equal(silent.clippedSamples, 0);
  const clipped = encodeWavPcm16(Float64Array.from([1.5, -2.0, 0.25]), 48000);
  assert.equal(clipped.clippedSamples, 2);
  assert.throws(
    () => encodeWavPcm16(Float64Array.from([0, Number.NaN]), 48000),
    (e: unknown) => (e as { code?: string }).code === "NON_FINITE_SAMPLE"
  );

  // Extreme waveform parameters rejected explicitly
  assert.throws(
    () => buildAdaa2Lut({ kind: "pd", break: 1e-6 }, 4096),
    (e: unknown) => (e as { code?: string }).code === "INVALID_WAVE"
  );
  assert.throws(
    () => buildAdaa2Lut({ kind: "fm", index: 100, ratio: 2 }, 4096),
    (e: unknown) => (e as { code?: string }).code === "INVALID_WAVE"
  );
  assert.throws(
    () => buildAdaa2Lut({ kind: "fm", index: 2, ratio: 64 }, 4096),
    (e: unknown) => (e as { code?: string }).code === "INVALID_WAVE"
  );
});

test("F03 regression: invalid host limits fail closed, preflight checks reject before rendering, and existing artifacts stay intact", () => {
  const validEvent = [{ track: "s", wave: { kind: "sine" as const }, step: 0, startFrame: 0, endFrame: 4800 }];
  const validCfg = { mode: "adaa2-lut" as const, tuning: "12-edo" as const, sampleRate: 48000, totalFrames: 4800 };

  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0]) {
    assert.throws(
      () => renderAudioEvents(validCfg, validEvent, { maxWavBytes: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
    assert.throws(
      () => renderAudioEvents(validCfg, validEvent, { maxWorkBytes: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
    assert.throws(
      () => renderAudioEvents(validCfg, validEvent, { maxSeconds: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
    assert.throws(
      () => renderAudioEvents(validCfg, validEvent, { maxEvents: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
    assert.throws(
      () => renderAudioEvents(validCfg, validEvent, { maxPolyphony: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
    assert.throws(
      () => createAudioRenderHost({ maxTotalArtifactBytes: bad }),
      (e: unknown) => (e as { code?: string }).code === "INVALID_CONFIG"
    );
  }

  // Per-event envelope overrides validated
  assert.throws(
    () =>
      renderAudioEvents(validCfg, [
        { track: "s", wave: { kind: "sine" }, step: 0, startFrame: 0, endFrame: 4800, attackFrames: -5 },
      ]),
    (e: unknown) => (e as { code?: string }).code === "INVALID_TIMING"
  );
  assert.throws(
    () =>
      renderAudioEvents(validCfg, [
        { track: "s", wave: { kind: "sine" }, step: 0, startFrame: 0, endFrame: 4800, releaseFrames: Number.NaN },
      ]),
    (e: unknown) => (e as { code?: string }).code === "INVALID_TIMING"
  );

  // Store admission preflight & preservation of existing artifact on failed replacement/addition
  const host = createAudioRenderHost({ maxTotalArtifactBytes: 25_000, maxEvents: 2 });
  const ev = [{ track: "a", wave: "sine", param: 0, ratio: 1, step: 0, startSec: 0, durSec: 0.1, gain: 0.2 }];
  const ok1 = host.executors["audio.render_wav"]!(["keep_me", "adaa2-lut", "12-edo", 48000, 0.2, ev]) as {
    sha256: string;
    wavBytes: number;
  };
  assert.equal(ok1.wavBytes, 19244);
  const keptSha = host.artifacts.get("keep_me")!.sha256;

  // Adding a second artifact that exceeds maxTotalArtifactBytes must fail and preserve "keep_me"
  assert.throws(
    () => host.executors["audio.render_wav"]!(["second_too_big", "adaa2-lut", "12-edo", 48000, 0.2, ev]),
    (e: unknown) => (e as { code?: string }).code === "WAV_SIZE_LIMIT"
  );
  assert.equal(host.artifacts.size, 1);
  assert.equal(host.artifacts.get("keep_me")!.sha256, keptSha);

  // Preflight event cap before mapping
  assert.throws(
    () => host.executors["audio.render_wav"]!(["too_many", "adaa2-lut", "12-edo", 48000, 0.1, [ev[0], ev[0], ev[0]]]),
    (e: unknown) => (e as { code?: string }).code === "EVENT_LIMIT"
  );
  assert.equal(host.artifacts.size, 1);

  // In-place replacement within total store budget succeeds
  const okReplace = host.executors["audio.render_wav"]!(["keep_me", "oversample", "12-edo", 48000, 0.2, ev]) as {
    retainedArtifactBytes: number;
  };
  assert.equal(host.artifacts.size, 1);
  assert.equal(okReplace.retainedArtifactBytes, 19244);
});

// --- 7. CREATIVE-001B Closures (F04 & F05) ---

test("F04 regression: sine skips LUT allocation and mixed-wave scores enforce exact maxWorkBytes boundaries", () => {
  // Exact Lucy repro: tableSize=65536 sine-only with maxWorkBytes=100000 succeeds with zero LUT allocation
  const sineOnly = renderAudioEvents(
    { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 4800, tableSize: 65536 },
    [{ track: "t", wave: { kind: "sine" }, freq: 440, startFrame: 0, endFrame: 4800 }],
    { maxWorkBytes: 100_000 }
  );
  assert.equal(sineOnly.lutCount, 0);
  assert.equal(sineOnly.lutBytes, 0);
  assert.ok(sineOnly.estimatedWorkBytes <= 100_000);

  // Exact boundary check: estimatedWorkBytes succeeds, estimatedWorkBytes - 1 refuses
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 4800, tableSize: 65536 },
        [{ track: "t", wave: { kind: "sine" }, freq: 440, startFrame: 0, endFrame: 4800 }],
        { maxWorkBytes: sineOnly.estimatedWorkBytes - 1 }
      ),
    (e: unknown) => (e as { code?: string }).code === "RENDER_MEMORY_LIMIT"
  );

  // Mixed-wave (sine + pd) at tableSize=65536 must refuse maxWorkBytes=100000 BEFORE building LUT
  assert.throws(
    () =>
      renderAudioEvents(
        { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 4800, tableSize: 65536 },
        [
          { track: "t1", wave: { kind: "sine" }, freq: 440, startFrame: 0, endFrame: 4800 },
          { track: "t2", wave: { kind: "pd", break: 0.25 }, freq: 220, startFrame: 0, endFrame: 4800 },
        ],
        { maxWorkBytes: 100_000 }
      ),
    (e: unknown) => (e as { code?: string }).code === "RENDER_MEMORY_LIMIT"
  );

  // Mixed-wave with sufficient budget allocates LUT only for non-sine wave
  const mixed = renderAudioEvents(
    { mode: "adaa2-lut", tuning: "12-edo", sampleRate: 48000, totalFrames: 4800, tableSize: 65536 },
    [
      { track: "t1", wave: { kind: "sine" }, freq: 440, startFrame: 0, endFrame: 4800 },
      { track: "t2", wave: { kind: "pd", break: 0.25 }, freq: 220, startFrame: 0, endFrame: 4800 },
    ]
  );
  assert.equal(mixed.lutCount, 1);
  assert.equal(mixed.lutBytes, 65536 * 16);
});

test("F05 regression: extreme FM(32,32) and PD(0.01/0.99) match 512-point triangular ADAA2 oracle across crossover", () => {
  const oracleTri = (w: Parameters<typeof waveValue>[0], d: number, n: number): number => {
    let s = 0;
    for (let k = 0; k < 512; k++) {
      const u = (k + 0.5) / 256 - 1;
      s += (1 - Math.abs(u)) * waveValue(w, (n - 1) * d + u * d);
    }
    return s / 256;
  };

  const sr = 48_000;
  const fmExtreme = { kind: "fm" as const, index: 32, ratio: 32 };
  const fmLut = buildAdaa2Lut(fmExtreme, 4096);

  // Undersized table for extreme FM must fail closed
  assert.throws(
    () => buildAdaa2Lut(fmExtreme, 256),
    (e: unknown) => (e as { code?: string }).code === "INVALID_TABLE_SIZE"
  );

  for (const freq of [1, 5, 20, 23, 24, 100, 180, 190, 440, 4186.01, 18000]) {
    const y = renderAdaa2LutOscillator(fmLut, freq, sr, 1024);
    const d = freq / sr;
    let e2 = 0;
    for (let n = 0; n < 1024; n++) {
      const err = y[n]! - oracleTri(fmExtreme, d, n);
      e2 += err * err;
    }
    const rms = Math.sqrt(e2 / 1024);
    assert.ok(rms < 3e-3, `FM(32,32) @ ${freq}Hz RMS=${rms} exceeded 3e-3`);
    if (freq >= 100) {
      assert.ok(rms < 2e-4, `FM(32,32) @ ${freq}Hz RMS=${rms} exceeded 2e-4`);
    }
  }

  for (const brk of [0.01, 0.99]) {
    const pdExt = { kind: "pd" as const, break: brk };
    const pdLut = buildAdaa2Lut(pdExt, 4096);
    for (const freq of [1, 20, 23, 24, 100, 440, 4186.01]) {
      const y = renderAdaa2LutOscillator(pdLut, freq, sr, 1024);
      const d = freq / sr;
      let e2 = 0;
      for (let n = 0; n < 1024; n++) {
        const err = y[n]! - oracleTri(pdExt, d, n);
        e2 += err * err;
      }
      const rms = Math.sqrt(e2 / 1024);
      assert.ok(rms < 5e-4, `PD(${brk}) @ ${freq}Hz RMS=${rms} exceeded 5e-4`);
    }
  }
});
