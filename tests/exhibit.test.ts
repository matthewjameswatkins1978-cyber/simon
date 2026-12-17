import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createExhibitHost, run } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

test("exhibit_cross_media.simon drives graphics, music, and animation with exact clock alignment", () => {
  const src = fs.readFileSync("examples/exhibit_cross_media.simon", "utf8");
  const hostBase = createExhibitHost();
  const checked = check(src, { manifest: hostBase.manifest, libraries: ALL_STD_LIBRARIES });
  assert.equal(checked.status, "valid", JSON.stringify(checked.diagnostics));

  const baseCfg = { hits: 5, steps: 8, rotate_k: 0, reverse_pat: false, invert_pitch: false, tuning: "12-edo", seed: 42 };
  const pBase1 = plan(checked, "compose", baseCfg, null);
  const pBase2 = plan(checked, "compose", baseCfg, null);
  assert.equal(pBase1.ok && pBase2.ok, true);
  if (!pBase1.ok || !pBase2.ok) return;

  // Deterministic reproducible plans & zero host mutation during plan()
  assert.deepEqual(pBase1.actions, pBase2.actions);
  assert.equal(hostBase.segments.length, 0);

  const outcomeBase = run(pBase1, hostBase.manifest, hostBase.grants, hostBase.executors);
  assert.equal(outcomeBase.status, "ok");
  assert.ok(hostBase.segments.length > 0);
  assert.equal(hostBase.tones.length, 8);
  assert.equal(hostBase.keyframes.length, 8);

  // Exact rational clock alignment oracle: every tone[i] and keyframe[i] share identical exact rational timestamp
  for (let i = 0; i < 8; i++) {
    assert.equal(hostBase.tones[i]!.startN, hostBase.keyframes[i]!.tN);
    assert.equal(hostBase.tones[i]!.startD, hostBase.keyframes[i]!.tD);
  }

  // Transformation visibly & audibly transforms outputs while preserving alignment
  const hostXform = createExhibitHost();
  const xformCfg = { hits: 5, steps: 8, rotate_k: 2, reverse_pat: true, invert_pitch: true, tuning: "19-edo", seed: 42 };
  const pXform = plan(checked, "compose", xformCfg, null);
  assert.equal(pXform.ok, true);
  if (!pXform.ok) return;
  const outcomeXform = run(pXform, hostXform.manifest, hostXform.grants, hostXform.executors);
  assert.equal(outcomeXform.status, "ok");

  assert.notDeepEqual(hostXform.segments, hostBase.segments);
  assert.notDeepEqual(hostXform.tones, hostBase.tones);
  for (let i = 0; i < 8; i++) {
    assert.equal(hostXform.tones[i]!.startN, hostXform.keyframes[i]!.tN);
    assert.equal(hostXform.tones[i]!.startD, hostXform.keyframes[i]!.tD);
  }
});
