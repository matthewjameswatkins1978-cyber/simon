import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createExhibitHost, run } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { handleWorkerRequest } from "../exhibit/worker.js";

function jsEuclid(hits: number, steps: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < steps; i++) out.push(((i * hits) % steps) < hits);
  return out;
}

function runCompose(cfg: {
  hits: number;
  steps: number;
  rotate_k: number;
  reverse_pat: boolean;
  invert_pitch: boolean;
  tuning: string;
  seed: number;
}) {
  const src = fs.readFileSync("examples/exhibit_cross_media.simon", "utf8");
  const host = createExhibitHost();
  const checked = check(src, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));
  const planned = plan(checked, "compose", cfg, null);
  assert.equal(planned.ok, true, planned.ok ? "" : planned.error.message);
  if (!planned.ok) throw new Error("unreachable");
  assert.equal(host.segments.length, 0);
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  assert.equal(outcome.status, "ok");
  return { host, planned };
}

test("exhibit_cross_media.simon drives graphics, music, and animation from one transformed pattern with unconfounded oracles", () => {
  const baseCfg = { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 };
  const base1 = runCompose(baseCfg);
  const base2 = runCompose(baseCfg);

  // Deterministic reproducible plans & zero host mutation during plan()
  assert.deepEqual(base1.planned.actions, base2.planned.actions);
  assert.ok(base1.host.segments.length > 0);
  assert.equal(base1.host.tones.length, 5);
  assert.equal(base1.host.keyframes.length, 8);

  // Independent onset/clock alignment oracle for base pattern
  const basePat = jsEuclid(5, 8);
  let toneIdx = 0;
  for (let i = 0; i < 8; i++) {
    const kf = base1.host.keyframes[i]!;
    // t = i * 1/2
    assert.equal(kf.tN / kf.tD, i / 2);
    if (basePat[i]) {
      const tone = base1.host.tones[toneIdx++]!;
      assert.equal(tone.startN, kf.tN);
      assert.equal(tone.startD, kf.tD);
      assert.ok(kf.scale > 1);
    } else {
      assert.equal(kf.scale, 0.55);
    }
  }
  assert.equal(toneIdx, base1.host.tones.length);

  // 1. Unconfounded rotate_k ONLY (0 -> 2): graphics, music, AND animation all change
  const rotOnly = runCompose({ ...baseCfg, rotate_k: 2 });
  assert.notDeepEqual(rotOnly.host.segments, base1.host.segments);
  assert.notDeepEqual(rotOnly.host.tones, base1.host.tones);
  assert.notDeepEqual(rotOnly.host.keyframes, base1.host.keyframes);

  // 2. Unconfounded reverse_pat ONLY (false -> true): graphics, music, AND animation all change
  const revOnly = runCompose({ ...baseCfg, reverse_pat: true });
  assert.notDeepEqual(revOnly.host.segments, base1.host.segments);
  assert.notDeepEqual(revOnly.host.tones, base1.host.tones);
  assert.notDeepEqual(revOnly.host.keyframes, base1.host.keyframes);

  // 3. Unconfounded invert_pitch ONLY: music pitches change; graphics & keyframes stay identical
  const invOnly = runCompose({ ...baseCfg, invert_pitch: true });
  assert.deepEqual(invOnly.host.segments, base1.host.segments);
  assert.deepEqual(invOnly.host.keyframes, base1.host.keyframes);
  assert.notDeepEqual(invOnly.host.tones, base1.host.tones);

  // 4. Unconfounded tuning ONLY: tone Hz change; integer steps, segments, & keyframes stay identical
  const tuneOnly = runCompose({ ...baseCfg, tuning: "19-edo" });
  assert.deepEqual(tuneOnly.host.segments, base1.host.segments);
  assert.deepEqual(tuneOnly.host.keyframes, base1.host.keyframes);
  assert.deepEqual(
    tuneOnly.host.tones.map((t) => t.step),
    base1.host.tones.map((t) => t.step)
  );
  assert.notDeepEqual(
    tuneOnly.host.tones.map((t) => t.hz),
    base1.host.tones.map((t) => t.hz)
  );

  // 5. Zero-hit policy (hits = 0): valid plan with 0 segments, 0 tones, 8 rest keyframes
  const zeroHits = runCompose({ ...baseCfg, hits: 0 });
  assert.equal(zeroHits.host.segments.length, 0);
  assert.equal(zeroHits.host.tones.length, 0);
  assert.equal(zeroHits.host.keyframes.length, 8);
  assert.ok(zeroHits.host.keyframes.every((k) => k.scale === 0.55));
});

test("playground worker isolates check/format/plan and Simon-P examples drive host safely", () => {
  const motifSrc = fs.readFileSync("examples/exhibit_simon_p_motif.simon", "utf8");
  const polySrc = fs.readFileSync("examples/exhibit_polyrhythm_3_4.simon", "utf8");

  const cfg = { hits: 5, steps: 8, rotate_k: 1, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 };
  for (const src of [motifSrc, polySrc]) {
    const chk = handleWorkerRequest({ id: 1, kind: "check", source: src });
    assert.equal(chk.ok, true, JSON.stringify(chk.diagnostics));

    const fmt = handleWorkerRequest({ id: 2, kind: "format", source: src });
    assert.equal(fmt.ok, true);
    assert.ok(typeof fmt.formatted === "string" && fmt.formatted.length > 0);

    const pl = handleWorkerRequest({ id: 3, kind: "plan", source: src, event: "compose", payload: cfg });
    assert.equal(pl.ok, true, JSON.stringify(pl.diagnostics));
    assert.ok(pl.planResult && pl.planResult.ok);

    const host = createExhibitHost();
    const outcome = run(pl.planResult!, host.manifest, host.grants, host.executors);
    assert.equal(outcome.status, "ok");
    assert.ok(host.segments.length > 0);
    assert.ok(host.tones.length > 0);
    assert.ok(host.keyframes.length > 0);
  }

  // Invalid source returns structured diagnostic without throwing
  const bad = handleWorkerRequest({ id: 4, kind: "plan", source: "fn f() -> num = 1 @ 0/4r", event: "compose", payload: cfg });
  assert.equal(bad.ok, false);
  assert.equal(bad.diagnostics[0]?.code, "NON_POSITIVE_DURATION");
});
