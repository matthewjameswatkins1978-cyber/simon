import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { build as esbuild } from "esbuild";
import { encode as encodeCl100k } from "gpt-tokenizer/encoding/cl100k_base";
import { encode as encodeO200k } from "gpt-tokenizer/encoding/o200k_base";
import { check, DEFAULT_LIMITS, plan } from "../src/core/index.js";
import { AUDIO_RENDER_MANIFEST, createAudioRenderHost } from "../src/host/audio-capabilities.js";
import { CONSOLE_MANIFEST } from "../src/host/console-capabilities.js";
import { createCombinedReferenceHost, createManifest, REFERENCE_MANIFEST, run } from "../src/host/index.js";
import { createDefaultEcosystem, createLibraryIndex, validateLibraryEcosystem } from "../src/library/index.js";
import { DEFAULT_EXTENDED_DOCS } from "../src/library/docs.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import {
  solveGlobalVoicing,
  STD_MUSIC_VOICING,
  validateVoicingProgression,
  VOICING_LIMITS,
  VoicingRequest,
} from "../src/stdlib/music-voicing.js";

const VOICING_LIBS = [...ALL_STD_LIBRARIES, STD_MUSIC_VOICING];

// --- Independent Oracle (zero imports from music-voicing.ts logic) ---

function modPos(a: number, n: number): number {
  return ((a % n) + n) % n;
}

function oracleTuningSteps(t: string | { name: string; octaveSteps: number }): number {
  if (typeof t === "string") {
    if (t === "12-edo") return 12;
    if (t === "19-edo") return 19;
    if (t === "31-edo") return 31;
    const m = /^edo:([1-9]\d*)$/.exec(t);
    if (m) return Number(m[1]);
    throw new Error(`oracle: invalid tuning ${t}`);
  }
  return t.octaveSteps;
}

interface OracleCand {
  steps: number[];
  frets: number[];
  position: number;
  rawStatic: number;
}

function oracleCandidates(req: VoicingRequest, chord: readonly number[] | { pcs: readonly number[] }): OracleCand[] {
  const S = oracleTuningSteps(req.tuning);
  const rawPcs: readonly number[] = Array.isArray(chord) ? chord : (chord as { readonly pcs: readonly number[] }).pcs;
  const pcs = [...new Set(rawPcs.map((p: number) => modPos(p, S)))].sort((a: number, b: number) => a - b);
  const allowCross = req.style?.allowCrossing ?? false;
  const allowUnison = req.style?.allowUnison ?? false;
  const maxSpacing = req.style?.maxSpacing;

  const perVoice: { step: number; fret: number }[][] = [];
  for (let i = 0; i < req.voices.length; i++) {
    const v = req.voices[i]!;
    const opts: { step: number; fret: number }[] = [];
    if (req.guitar) {
      const open = req.guitar.openSteps[i]!;
      for (let f = 0; f <= req.guitar.maxFret; f++) {
        const s = open + f;
        if (s >= v.min && s <= v.max && pcs.includes(modPos(s, S))) opts.push({ step: s, fret: f });
      }
    } else {
      for (let s = v.min; s <= v.max; s++) {
        if (pcs.includes(modPos(s, S))) opts.push({ step: s, fret: 0 });
      }
    }
    opts.sort((a, b) => a.step - b.step);
    perVoice.push(opts);
  }

  const out: OracleCand[] = [];
  const chosenSteps = new Array<number>(req.voices.length);
  const chosenFrets = new Array<number>(req.voices.length);
  const walk = (idx: number, prev: number) => {
    if (idx === req.voices.length) {
      let position = 0;
      let rawStatic = 0;
      if (req.guitar) {
        const fretted = chosenFrets.filter((f) => f > 0);
        const span = fretted.length > 0 ? Math.max(...fretted) - Math.min(...fretted) : 0;
        if (span > req.guitar.maxSpan) return;
        position = fretted.length > 0 ? Math.min(...fretted) : 0;
        rawStatic = span + chosenFrets.reduce((a, b) => a + b, 0);
      }
      out.push({ steps: chosenSteps.slice(), frets: req.guitar ? chosenFrets.slice() : [], position, rawStatic });
      return;
    }
    for (const o of perVoice[idx]!) {
      if (idx > 0) {
        if (!allowCross && (allowUnison ? o.step < prev : o.step <= prev)) continue;
        if (maxSpacing !== undefined && maxSpacing >= 0 && Math.abs(o.step - prev) > maxSpacing) continue;
      }
      if (!allowUnison) {
        let dup = false;
        for (let p = 0; p < idx; p++) {
          if (chosenSteps[p] === o.step) {
            dup = true;
            break;
          }
        }
        if (dup) continue;
      }
      chosenSteps[idx] = o.step;
      chosenFrets[idx] = o.fret;
      walk(idx + 1, o.step);
    }
  };
  walk(0, 0);
  return out;
}

function oracleViolations(a: OracleCand, b: OracleCand, req: VoicingRequest): number {
  const S = oracleTuningSteps(req.tuning);
  let count = 0;
  for (let i = 0; i < req.voices.length; i++) {
    const ml = req.voices[i]!.maxLeap;
    if (ml !== undefined && ml >= 0 && Math.abs(b.steps[i]! - a.steps[i]!) > ml) count++;
  }
  const forb = req.style?.forbidParallelIntervals ?? [];
  for (let i = 0; i < req.voices.length; i++) {
    for (let j = i + 1; j < req.voices.length; j++) {
      const da = b.steps[i]! - a.steps[i]!;
      const db = b.steps[j]! - a.steps[j]!;
      if (da * db <= 0) continue;
      const ia = modPos(Math.abs(a.steps[j]! - a.steps[i]!), S);
      const ib = modPos(Math.abs(b.steps[j]! - b.steps[i]!), S);
      if (ia === ib && forb.includes(ia)) count++;
    }
  }
  return count;
}

function oracleEdgeCost(a: OracleCand, b: OracleCand, req: VoicingRequest): number {
  const mw = req.style?.motionWeight ?? 10;
  const hw = req.style?.handWeight ?? 2;
  const sw = req.style?.staticWeight ?? 1;
  let m = 0;
  for (let i = 0; i < a.steps.length; i++) m += Math.abs(b.steps[i]! - a.steps[i]!);
  const h = req.guitar ? Math.abs(b.position - a.position) : 0;
  return mw * m + hw * h + sw * b.rawStatic;
}

function oracleBrute(req: VoicingRequest, maxSeq = 200_000): { feasible: boolean; cost: number; steps: number[][] } {
  const lists = req.chords.map((c) => oracleCandidates(req, c));
  const sw = req.style?.staticWeight ?? 1;
  let bestCost = Infinity;
  let bestSteps: number[][] = [];
  let seqCount = 0;
  const cur: OracleCand[] = [];
  const dfs = (t: number, cost: number) => {
    if (t === lists.length) {
      seqCount++;
      if (seqCount > maxSeq) throw new Error("oracleBrute sequence cap exceeded");
      if (cost < bestCost) {
        bestCost = cost;
        bestSteps = cur.map((c) => c.steps.slice());
      }
      return;
    }
    for (const cand of lists[t]!) {
      if (t === 0) {
        cur.push(cand);
        dfs(1, sw * cand.rawStatic);
        cur.pop();
      } else {
        const prev = cur[t - 1]!;
        if (oracleViolations(prev, cand, req) > 0) continue;
        cur.push(cand);
        dfs(t + 1, cost + oracleEdgeCost(prev, cand, req));
        cur.pop();
      }
    }
  };
  dfs(0, 0);
  return { feasible: Number.isFinite(bestCost), cost: bestCost, steps: bestSteps };
}

function oracleDP(req: VoicingRequest): { feasible: boolean; cost: number } {
  const lists = req.chords.map((c) => oracleCandidates(req, c));
  const sw = req.style?.staticWeight ?? 1;
  let dp = lists[0]!.map((c) => sw * c.rawStatic);
  for (let t = 1; t < lists.length; t++) {
    const next = new Array<number>(lists[t]!.length).fill(Infinity);
    for (let j = 0; j < lists[t]!.length; j++) {
      for (let i = 0; i < lists[t - 1]!.length; i++) {
        if (!Number.isFinite(dp[i]!)) continue;
        if (oracleViolations(lists[t - 1]![i]!, lists[t]![j]!, req) > 0) continue;
        const tot = dp[i]! + oracleEdgeCost(lists[t - 1]![i]!, lists[t]![j]!, req);
        if (tot < next[j]!) next[j] = tot;
      }
    }
    dp = next;
  }
  const best = Math.min(...dp);
  return { feasible: Number.isFinite(best), cost: best };
}

// --- Seeded Fixtures (ported from Music R6 scenarios.mjs) ---

function makeRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function triad(scale: readonly number[], oct: number, deg: number): number[] {
  const n = scale.length;
  const at = (i: number) => Math.floor(i / n) * oct + scale[((i % n) + n) % n]!;
  return [at(deg), at(deg + 2), at(deg + 4)].map((x) => modPos(x, oct));
}

const MAJOR_12 = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_19 = [0, 3, 6, 8, 11, 14, 17];

const R6_KEYBOARD_12: VoicingRequest = {
  tuning: "12-edo",
  voices: [
    { id: "bass", min: -24, max: 0, maxLeap: 7 },
    { id: "tenor", min: -12, max: 12, maxLeap: 7 },
    { id: "alto", min: -5, max: 19, maxLeap: 7 },
    { id: "soprano", min: 0, max: 24, maxLeap: 7 },
  ],
  style: { maxSpacing: 12, forbidParallelIntervals: [7, 0] },
  chords: [
    { name: "I", pcs: [0, 4, 7] },
    { name: "vi", pcs: [9, 0, 4] },
    { name: "IV", pcs: [5, 9, 0] },
    { name: "V", pcs: [7, 11, 2] },
    { name: "I", pcs: [0, 4, 7] },
  ],
};

const R6_GUITAR_12: VoicingRequest = {
  tuning: "12-edo",
  voices: [
    { id: "d", min: -10, max: 20, maxLeap: 8 },
    { id: "g", min: -5, max: 25, maxLeap: 8 },
    { id: "b", min: -1, max: 28, maxLeap: 8 },
    { id: "e", min: 4, max: 32, maxLeap: 8 },
  ],
  guitar: { openSteps: [-10, -5, -1, 4], maxFret: 15, maxSpan: 4 },
  style: { forbidParallelIntervals: [7, 0] },
  chords: [
    { name: "I", pcs: [0, 4, 7] },
    { name: "vi", pcs: [9, 0, 4] },
    { name: "IV", pcs: [5, 9, 0] },
    { name: "V", pcs: [7, 11, 2] },
    { name: "I", pcs: [0, 4, 7] },
  ],
};

const R6_MICRO_19: VoicingRequest = {
  tuning: "19-edo",
  voices: [
    { id: "bass", min: -38, max: 0, maxLeap: 11 },
    { id: "tenor", min: -19, max: 19, maxLeap: 11 },
    { id: "alto", min: -8, max: 30, maxLeap: 11 },
    { id: "soprano", min: 0, max: 38, maxLeap: 11 },
  ],
  style: { maxSpacing: 19, forbidParallelIntervals: [11, 0] },
  chords: [
    triad(MAJOR_19, 19, 0),
    triad(MAJOR_19, 19, 5),
    triad(MAJOR_19, 19, 3),
    triad(MAJOR_19, 19, 4),
    triad(MAJOR_19, 19, 0),
  ],
};

// --- Tests ---

test("independent exhaustive brute-force oracle matches solveGlobalVoicing across tunings and crossing modes", () => {
  const cases: VoicingRequest[] = [
    {
      tuning: "12-edo",
      voices: [
        { id: "bass", min: -12, max: 0, maxLeap: 5 },
        { id: "tenor", min: 0, max: 12, maxLeap: 5 },
        { id: "soprano", min: 5, max: 19, maxLeap: 5 },
      ],
      style: { maxSpacing: 12, forbidParallelIntervals: [7, 0] },
      chords: [[0, 4, 7], [5, 9, 0], [0, 4, 7]],
    },
    {
      tuning: "12-edo",
      voices: [
        { id: "d", min: -10, max: 10, maxLeap: 7 },
        { id: "g", min: -5, max: 12, maxLeap: 7 },
        { id: "b", min: -1, max: 14, maxLeap: 7 },
      ],
      guitar: { openSteps: [-10, -5, -1], maxFret: 5, maxSpan: 3 },
      style: { forbidParallelIntervals: [7, 0] },
      chords: [[0, 4, 7], [5, 9, 0], [0, 4, 7]],
    },
    {
      tuning: "19-edo",
      voices: [
        { id: "low", min: -19, max: 0, maxLeap: 8 },
        { id: "mid", min: -8, max: 11, maxLeap: 8 },
        { id: "high", min: 0, max: 19, maxLeap: 8 },
      ],
      style: { maxSpacing: 19, forbidParallelIntervals: [11, 0] },
      chords: [[0, 6, 11], [8, 14, 0], [0, 6, 11]],
    },
    {
      tuning: "31-edo",
      voices: [
        { id: "low", min: -31, max: -10, maxLeap: 14 },
        { id: "mid", min: -15, max: 15, maxLeap: 14 },
        { id: "high", min: 0, max: 31, maxLeap: 14 },
      ],
      style: { maxSpacing: 31, forbidParallelIntervals: [18, 0] },
      chords: [[0, 10, 18], [13, 23, 0], [0, 10, 18]],
    },
    {
      tuning: "edo:24",
      voices: [
        { id: "low", min: -24, max: 0, maxLeap: 10 },
        { id: "mid", min: -10, max: 14, maxLeap: 10 },
        { id: "high", min: 0, max: 24, maxLeap: 10 },
      ],
      style: { maxSpacing: 24, forbidParallelIntervals: [14, 0], allowCrossing: true, allowUnison: true },
      chords: [[0, 7, 14], [10, 17, 0], [0, 7, 14]],
    },
  ];

  for (const req of cases) {
    const res = solveGlobalVoicing(req);
    const brute = oracleBrute(req);
    assert.equal(res.ok, true);
    assert.equal(brute.feasible, true);
    if (!res.ok) continue;
    assert.equal(res.cost, brute.cost);
    assert.deepEqual(res.steps, brute.steps);
    const val = validateVoicingProgression(req, res.steps);
    assert.equal(val.ok, true);
    if (val.ok) {
      assert.equal(val.valid, true);
      assert.equal(val.cost, res.cost);
    }
  }
});

test("Music R6 fixed fixtures match exact costs, constraints, and deterministic tie-breaking", () => {
  const kb = solveGlobalVoicing(R6_KEYBOARD_12);
  assert.equal(kb.ok, true);
  if (kb.ok) {
    assert.equal(kb.cost, 130);
    assert.equal(kb.stats.optimal, true);
    assert.equal(oracleDP(R6_KEYBOARD_12).cost, 130);
    assert.deepEqual(kb.steps, solveGlobalVoicing(R6_KEYBOARD_12).ok ? (solveGlobalVoicing(R6_KEYBOARD_12) as typeof kb).steps : []);
  }

  const gtr = solveGlobalVoicing(R6_GUITAR_12);
  assert.equal(gtr.ok, true);
  if (gtr.ok) {
    assert.equal(gtr.cost, 272);
    assert.equal(oracleDP(R6_GUITAR_12).cost, 272);
    for (const fRow of gtr.frets) {
      assert.equal(fRow.length, 4);
      assert.ok(fRow.every((f) => f >= 0 && f <= 15));
      const fretted = fRow.filter((f) => f > 0);
      if (fretted.length > 0) assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 4);
    }
  }

  const m19 = solveGlobalVoicing(R6_MICRO_19);
  assert.equal(m19.ok, true);
  if (m19.ok) {
    assert.equal(m19.cost, 210);
    assert.equal(m19.tuning.octaveSteps, 19);
    assert.equal(oracleDP(R6_MICRO_19).cost, 210);
  }

  // Deterministic tie-breaking: two symmetric voices with identical tied motion costs
  const tiedReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 0, max: 12, maxLeap: 12 },
      { id: "v1", min: 12, max: 24, maxLeap: 12 },
    ],
    chords: [[0], [0]],
  };
  const t1 = solveGlobalVoicing(tiedReq);
  const t2 = solveGlobalVoicing(tiedReq);
  assert.equal(t1.ok, true);
  assert.equal(t2.ok, true);
  if (t1.ok && t2.ok) {
    assert.deepEqual(t1.steps, [[0, 12], [0, 12]]);
    assert.deepEqual(t1.steps, t2.steps);
  }
});

test("seeded adversarial corpora and fail-closed resource/domain boundary checks", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const rng = makeRng(seed);
    const pick = () => Math.floor(rng() * 7) % 7;
    const degs = [0, pick(), pick(), 0];
    const kbReq: VoicingRequest = {
      ...R6_KEYBOARD_12,
      voices: R6_KEYBOARD_12.voices.map((v) => ({ ...v, maxLeap: 7 })),
      chords: degs.map((d) => triad(MAJOR_12, 12, d)),
    };
    const r = solveGlobalVoicing(kbReq);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.cost, oracleDP(kbReq).cost);

    const gtrReq: VoicingRequest = {
      ...R6_GUITAR_12,
      voices: R6_GUITAR_12.voices.map((v) => ({ ...v, maxLeap: 12 })),
      chords: degs.map((d) => triad(MAJOR_12, 12, d)),
    };
    const gr = solveGlobalVoicing(gtrReq);
    assert.equal(gr.ok, true);
    if (gr.ok) assert.equal(gr.cost, oracleDP(gtrReq).cost);

    const mReq: VoicingRequest = {
      ...R6_MICRO_19,
      voices: R6_MICRO_19.voices.map((v) => ({ ...v, maxLeap: 11 })),
      chords: degs.map((d) => triad(MAJOR_19, 19, d)),
    };
    const mr = solveGlobalVoicing(mReq);
    assert.equal(mr.ok, true);
    if (mr.ok) assert.equal(mr.cost, oracleDP(mReq).cost);
  }

  // Negative error codes
  assert.equal(solveGlobalVoicing({ ...R6_KEYBOARD_12, tuning: "17-edo" }).ok, false);
  assert.equal((solveGlobalVoicing({ ...R6_KEYBOARD_12, tuning: "edo:1" }) as { code: string }).code, "INVALID_TUNING");
  assert.equal(
    (solveGlobalVoicing({
      ...R6_KEYBOARD_12,
      voices: Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, min: i * 4, max: i * 4 + 8 })),
    }) as { code: string }).code,
    "INVALID_VOICES"
  );
  assert.equal(
    (solveGlobalVoicing({
      ...R6_KEYBOARD_12,
      chords: Array.from({ length: 33 }, () => [0, 4, 7]),
    }) as { code: string }).code,
    "INVALID_CHORDS"
  );
  // Previously erroneous 19-EDO fixture [-19, 0], [1, 19], chord [5] is actually feasible: [-14, 5]
  const feasible19 = solveGlobalVoicing({
    tuning: "19-edo",
    voices: [{ id: "low", min: -19, max: 0 }, { id: "high", min: 1, max: 19 }],
    chords: [[5]],
  });
  assert.equal(feasible19.ok, true);
  if (feasible19.ok) assert.deepEqual(feasible19.steps, [[-14, 5]]);

  // Genuinely empty candidate set in 19-EDO
  assert.equal(
    (solveGlobalVoicing({
      tuning: "19-edo",
      voices: [{ id: "low", min: 0, max: 2 }, { id: "high", min: 3, max: 4 }],
      chords: [[5]],
    }) as { code: string }).code,
    "EMPTY_CANDIDATE_SET"
  );

  // CANDIDATE_LIMIT (> 256)
  const wideReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 0, max: 48 },
      { id: "v1", min: 1, max: 49 },
      { id: "v2", min: 2, max: 50 },
      { id: "v3", min: 3, max: 51 },
    ],
    chords: [[0, 2, 4, 5, 7, 9, 11]],
  };
  const candLim = solveGlobalVoicing(wideReq);
  assert.equal(candLim.ok, false);
  if (!candLim.ok) assert.equal(candLim.code, "CANDIDATE_LIMIT");

  // TRANSITION_LIMIT (> 25,000) with <= 256 candidates per chord
  const manyTransReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 0, max: 35 },
      { id: "v1", min: 1, max: 36 },
      { id: "v2", min: 2, max: 37 },
    ],
    chords: Array.from({ length: 5 }, () => [0, 4, 7]),
  };
  const transLim = solveGlobalVoicing(manyTransReq);
  assert.equal(transLim.ok, false);
  if (!transLim.ok) assert.equal(transLim.code, "TRANSITION_LIMIT");
  assert.equal(VOICING_LIMITS.maxCandidatesPerChord, 256);
  assert.equal(VOICING_LIMITS.maxTransitions, 25_000);
});

test("automatic refusal at insufficient fuel and allocation budgets (distinct from infeasibility)", () => {
  const src = fs.readFileSync(path.resolve("examples/creative/06_voicing_four_part.simon"), "utf8");
  const audioHost = createAudioRenderHost();
  const checked = check(src, { manifest: audioHost.manifest, libraries: VOICING_LIBS });
  assert.equal(checked.status, "valid");

  const lowFuel = plan(checked, "compose", null, null, { ...DEFAULT_LIMITS, maxFuel: 100 });
  assert.equal(lowFuel.ok, false);
  if (!lowFuel.ok) assert.equal(lowFuel.error.code, "FUEL_EXHAUSTED");

  const lowAlloc = plan(checked, "compose", null, null, { ...DEFAULT_LIMITS, maxAllocations: 20 });
  assert.equal(lowAlloc.ok, false);
  if (!lowAlloc.ok) assert.equal(lowAlloc.error.code, "ALLOCATION_LIMIT");
});

test("all 5 creative voicing demos check, plan, run, and match deterministic WAV artifacts", () => {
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

  const wavDemos = [
    ["examples/creative/06_voicing_four_part.simon", "voicing_four_part_12edo", "examples/creative/artifacts/voicing_four_part_12edo.wav"],
    ["examples/creative/07_voicing_guitar.simon", "voicing_guitar_12edo", "examples/creative/artifacts/voicing_guitar_12edo.wav"],
    ["examples/creative/08_voicing_microtonal_19edo.simon", "voicing_microtonal_19edo", "examples/creative/artifacts/voicing_microtonal_19edo.wav"],
  ] as const;

  for (const [srcFile, artName, wavFile] of wavDemos) {
    const src = fs.readFileSync(path.resolve(srcFile), "utf8");
    const c = check(src, { manifest: audioHost.manifest, libraries: VOICING_LIBS });
    assert.equal(c.status, "valid", srcFile);
    const p = plan(c, "compose", null, null);
    assert.equal(p.ok, true, srcFile);
    const r = run(p, audioHost.manifest, audioHost.grants, audioHost.executors);
    assert.equal(r.status, "ok", srcFile);
    const art = audioHost.artifacts.get(artName)!;
    const diskBytes = fs.readFileSync(path.resolve(wavFile));
    assert.deepEqual(Buffer.from(art.wav), diskBytes, `${wavFile} bytes mismatch`);
    assert.equal(diskBytes.byteLength, 288_044);
    assert.equal(String.fromCharCode(...diskBytes.subarray(0, 4)), "RIFF");
    assert.equal(String.fromCharCode(...diskBytes.subarray(8, 12)), "WAVE");
    const sha = crypto.createHash("sha256").update(diskBytes).digest("hex");
    assert.equal(art.sha256, sha);
  }

  // Demo 09: Graphical animation + audio
  const animSrc = fs.readFileSync(path.resolve("examples/creative/09_voicing_animation.simon"), "utf8");
  const animChecked = check(animSrc, { manifest: combinedManifest, libraries: VOICING_LIBS });
  assert.equal(animChecked.status, "valid");
  const animPlan = plan(animChecked, "compose", null, null);
  assert.equal(animPlan.ok, true);
  if (animPlan.ok) {
    assert.ok(animPlan.actions.some((a) => a.capability === "turtle.move"));
    assert.ok(animPlan.actions.some((a) => a.capability === "audio.render_wav"));
  }
  const animRun = run(animPlan, combinedManifest, combinedGrants, combinedExecutors);
  assert.equal(animRun.status, "ok");

  // Demo 10: Infeasible constraint with actionable diagnostic
  const infSrc = fs.readFileSync(path.resolve("examples/creative/10_voicing_infeasible.simon"), "utf8");
  const infChecked = check(infSrc, { manifest: REFERENCE_MANIFEST, libraries: VOICING_LIBS });
  assert.equal(infChecked.status, "valid");
  const infPlan = plan(infChecked, "compose", null, null);
  assert.equal(infPlan.ok, true);
  if (infPlan.ok) {
    assert.equal(infPlan.actions.length, 1);
    assert.equal(infPlan.actions[0]!.capability, "ui.text");
    const msg = infPlan.actions[0]!.args[1] as string;
    assert.ok(msg.includes("[INFEASIBLE]"), `Expected [INFEASIBLE] diagnostic, got: ${msg}`);
    assert.ok(msg.includes("max_leap"), `Expected actionable max_leap hint, got: ${msg}`);
  }
});

test("AI-first discovery, semantic contracts, packaging isolation, and BPE token measurement", async () => {
  const eco = createDefaultEcosystem();
  const report = validateLibraryEcosystem(eco, {
    pureLibraries: VOICING_LIBS,
    manifests: [
      { moduleId: "cap.reference", manifest: REFERENCE_MANIFEST },
      { moduleId: "cap.console", manifest: CONSOLE_MANIFEST },
    ],
    docs: DEFAULT_EXTENDED_DOCS,
    executeExamples: true,
  });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.ok(report.examplesChecked >= 2);

  const idx = createLibraryIndex(eco, {
    loadedLibraries: [STD_MUSIC_VOICING],
  });
  const mod = idx.listModules().find((m) => m.moduleId === "std.music_voicing");
  assert.ok(mod);
  const syms = idx.searchSymbols({ domain: "voicing" }).map((s) => s.entry.symbolId);
  assert.ok(syms.includes("std.music_voicing#voicing.solve"));
  assert.ok(syms.includes("std.music_voicing#voicing.solve_guitar"));

  // Packaging isolation: embedded, runtime, coreHost, stdlibAll must NOT include std.music_voicing
  for (const entryPoint of ["src/embedded.ts", "src/runtime.ts", "src/core-host.ts", "src/stdlib/index.ts"]) {
    const res = await esbuild({
      entryPoints: [entryPoint],
      bundle: true,
      minify: true,
      format: "esm",
      platform: "browser",
      write: false,
    });
    const text = res.outputFiles[0]!.text;
    assert.equal(text.includes("std.music_voicing"), false, `${entryPoint} must not bundle std.music_voicing`);
  }

  // BPE token cost comparison: Simon std.music_voicing call vs manual DP prototype
  const simonSrc = fs.readFileSync(path.resolve("examples/creative/06_voicing_four_part.simon"), "utf8");
  const manualDpSrc = fs.readFileSync(
    path.resolve("F:/Projects/simon-research-music/research/music/round6/prototypes/voicing.mjs"),
    "utf8"
  );
  const simonO200k = encodeO200k(simonSrc).length;
  const manualO200k = encodeO200k(manualDpSrc).length;
  const simonCl100k = encodeCl100k(simonSrc).length;
  const manualCl100k = encodeCl100k(manualDpSrc).length;
  assert.ok(simonO200k < manualO200k);
  assert.ok(simonCl100k < manualCl100k);
});

test("F01: complete pitch enumeration across partial octaves, negative/single-note registers, and boundaries", () => {
  // Lucy's exact F01 repro: single-note register in leading partial octave
  const repro: VoicingRequest = {
    tuning: "12-edo",
    voices: [{ id: "a", min: 1, max: 1 }],
    chords: [[1]],
  };
  const r = solveGlobalVoicing(repro);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.steps, [[1]]);
    assert.equal(r.cost, 0);
  }
  const v = validateVoicingProgression(repro, [[1]]);
  assert.equal(v.ok, true);
  if (v.ok) {
    assert.equal(v.valid, true);
    assert.equal(v.cost, 0);
  }

  // Negative partial octaves, octave boundaries, 19-EDO and 31-EDO vs exhaustive brute-force oracle
  const partialCases: VoicingRequest[] = [
    { tuning: "12-edo", voices: [{ id: "a", min: -5, max: -1 }], chords: [[7], [11]] },
    { tuning: "12-edo", voices: [{ id: "a", min: -12, max: -12 }, { id: "b", min: 0, max: 0 }], chords: [[0]] },
    { tuning: "19-edo", voices: [{ id: "a", min: -5, max: 3 }, { id: "b", min: 4, max: 18 }], chords: [[14, 17, 1]] },
    { tuning: "31-edo", voices: [{ id: "a", min: -10, max: -1 }, { id: "b", min: 1, max: 10 }], chords: [[21, 5]] },
  ];
  for (const req of partialCases) {
    const sol = solveGlobalVoicing(req);
    const brute = oracleBrute(req);
    assert.equal(sol.ok, true);
    assert.equal(brute.feasible, true);
    if (sol.ok) {
      assert.equal(sol.cost, brute.cost);
      assert.deepEqual(sol.steps, brute.steps);
    }
  }
});

test("F02: all-pairs unison check, crossed parallel intervals, and whole-path lexicographic tie-breaking", () => {
  // Lucy's exact F02 repro: non-adjacent unison with allowCrossing=true, allowUnison=false
  const unisonRepro: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "a", min: 0, max: 0 },
      { id: "b", min: 12, max: 12 },
      { id: "c", min: 0, max: 0 },
    ],
    chords: [[0]],
    style: { allowCrossing: true, allowUnison: false },
  };
  const s = solveGlobalVoicing(unisonRepro);
  assert.equal(s.ok, false);
  if (!s.ok) assert.equal(s.code, "EMPTY_CANDIDATE_SET");

  const val = validateVoicingProgression(unisonRepro, [[0, 12, 0]]);
  assert.equal(val.ok, true);
  if (val.ok) {
    assert.equal(val.valid, false);
    assert.ok(val.violations.some((viol) => viol.kind === "unison" && viol.voiceIndex === 2 && viol.otherVoiceIndex === 0));
  }

  // Crossed parallel fifths (both upward and downward)
  const crossParReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 5, max: 9 },
      { id: "v1", min: 0, max: 2 },
    ],
    chords: [[0, 7], [2, 9]],
    style: { allowCrossing: true, forbidParallelIntervals: [7] },
  };
  const cpSol = solveGlobalVoicing(crossParReq);
  const cpBrute = oracleBrute(crossParReq);
  assert.equal(cpSol.ok, cpBrute.feasible);
  if (cpSol.ok) {
    assert.equal(cpSol.cost, cpBrute.cost);
    assert.deepEqual(cpSol.steps, cpBrute.steps);
  }

  // Whole-path lexicographic tie-breaking vs exhaustive oracleBrute
  const tieReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 0, max: 1 },
      { id: "v1", min: 12, max: 13 },
    ],
    chords: [[0, 1], [0, 1], [0, 1]],
    style: { motionWeight: 1, staticWeight: 0, handWeight: 0 },
  };
  const tieSol = solveGlobalVoicing(tieReq);
  const tieBrute = oracleBrute(tieReq);
  assert.equal(tieSol.ok, true);
  if (tieSol.ok) {
    assert.equal(tieSol.cost, tieBrute.cost);
    assert.deepEqual(tieSol.steps, tieBrute.steps);
    assert.deepEqual(tieSol.steps, [[0, 12], [0, 12], [0, 12]]);
  }
});

test("F03: metered candidate enumeration, hard ceilings without meter, and wide-register tightening", () => {
  // Lucy's exact F03 repro: wide register [0, 1_200_000] must not materialize 100,001 options
  let fuelBurned = 0;
  let allocCount = 0;
  const meter = {
    burnFuel: (n = 1) => {
      fuelBurned += n;
    },
    alloc: (n = 1) => {
      allocCount += n;
    },
  };
  const wideSingle: VoicingRequest = {
    tuning: "12-edo",
    voices: [{ id: "a", min: 0, max: 1_200_000 }],
    chords: [[0]],
  };
  const r = solveGlobalVoicing(wideSingle, meter);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "CANDIDATE_LIMIT");
  assert.ok(fuelBurned >= 257 && fuelBurned < 1000, `Expected bounded metered fuel, got ${fuelBurned}`);
  assert.ok(allocCount <= 260, `Expected bounded allocations, got ${allocCount}`);

  // Enormous guitar maxFret with NOOP_METER enforces hard cap cleanly
  const hugeGuitar = solveGlobalVoicing({
    tuning: "12-edo",
    voices: [{ id: "d", min: -10, max: 1_000_000_000 }],
    guitar: { openSteps: [-10], maxFret: 1_000_000_000, maxSpan: 4 },
    chords: [[0]],
  });
  assert.equal(hugeGuitar.ok, false);
  if (!hugeGuitar.ok) assert.equal(hugeGuitar.code, "CANDIDATE_LIMIT");

  // Wide register with tight neighbor succeeds via interval tightening without discarding feasible options
  const tightened = solveGlobalVoicing({
    tuning: "12-edo",
    voices: [
      { id: "v0", min: 0, max: 1_200_000 },
      { id: "v1", min: 12, max: 12 },
    ],
    chords: [[0]],
  });
  assert.equal(tightened.ok, true);
  if (tightened.ok) assert.deepEqual(tightened.steps, [[0, 12]]);
});

test("F04: numerical overflow returns NUMERIC_OVERFLOW instead of INFEASIBLE or Infinity", () => {
  // Lucy's exact F04 repro
  const overflowReq: VoicingRequest = {
    tuning: "12-edo",
    voices: [{ id: "a", min: 0, max: 12 }],
    chords: [[0], [7]],
    style: { motionWeight: Number.MAX_VALUE },
  };
  const s = solveGlobalVoicing(overflowReq);
  assert.equal(s.ok, false);
  if (!s.ok) assert.equal(s.code, "NUMERIC_OVERFLOW");

  const v = validateVoicingProgression(overflowReq, [[0], [7]]);
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.code, "NUMERIC_OVERFLOW");

  // Safe-integer step difference overflow
  const stepOverflow = validateVoicingProgression(
    {
      tuning: "12-edo",
      voices: [{ id: "a", min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }],
      chords: [[0], [0]],
    },
    [[-Number.MAX_SAFE_INTEGER], [Number.MAX_SAFE_INTEGER]]
  );
  assert.equal(stepOverflow.ok, false);
  if (!stepOverflow.ok) assert.equal(stepOverflow.code, "NUMERIC_OVERFLOW");

  // Guitar open + maxFret safe-integer overflow
  const fretOverflow = solveGlobalVoicing({
    tuning: "12-edo",
    voices: [{ id: "a", min: 0, max: 12 }],
    guitar: { openSteps: [Number.MAX_SAFE_INTEGER - 2], maxFret: 10, maxSpan: 4 },
    chords: [[0]],
  });
  assert.equal(fretOverflow.ok, false);
  if (!fretOverflow.ok) assert.equal(fretOverflow.code, "NUMERIC_OVERFLOW");
});
