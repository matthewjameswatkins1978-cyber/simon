# SIMON-02-R1-MUMMY — integrated R1/R2 closure receipt (attempt 1 wake record)

Job: `SIMON-02-R1-MUMMY` (authorisation reference `LUCY-SIMON-02-R1-MUMMY-AUTH-R2-20261225`; review `SIMON-02-INDEPENDENT-REVIEW-R1`, issue #7 comment #8041173155).
Owner: Mummy (isolated integration). **Status: integrated candidate complete; independent Lucy review remains the gate before any release.**
Note: dispatch/wake record is attempt 1 (assignment payload text labels job attempt 2); typed outcomes were reported against wake record attempt 1 after the server refused attempt 2 as stale. No main/release/tag/final-freeze action; no new dependency; no specialist-owned source edited by Mummy.

**Integrated clean candidate revision:** `integration/simon-0.2` @ `d6ab980bcf747a2233a38107580ddff906db5cc` (pushed; integrated source/tests/manifest).
**Previous Wave 2 candidate:** `4fcc8704b51a87f87855f6fc102ef328b05b7f07` / receipt `b304b5952df89970a19c373ffce38e0854b14129`.
**Baseline:** `main` `97940851e41d95d380c350f68196e0b6664bdaec`; source checkout `F:\Projects\simon` untouched.

## 1. Integrated pins and provenance

| Lane | Qualified pin integrated | Implementation / evidence | Merge commit |
| --- | --- | --- | --- |
| Connect | `4ef2209e04cf27559a2ad6d045753b4d72530e50` (R2 successor of R1 `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906`, not obsolete R1 pin) | R1 620/620 + R2 622/622 owner tests; one-dot capability names + grant-checked `createConnectHost` executors; shared canonical limits; lossless explicit-presence record; real `armCountIn` 1-vs-4-bar capture; `BoundedReceiptLog` 256 drop-oldest/`receiptSeq`/`drain()`; envelope/validator unchanged from `0ccf68a` | `5f03fab` |
| Sound | `4a8de01c99e76c2abb67c66478e3c5bd36bbed22` | impl `5d5d4d72746693828d3813a3ba77f04f82649bc3`; 459/459 owner tests; R1-F02 parity against Connect `0ccf68a` committed blob: 99-vector fixture (30 accepted/69 refused, 0 mismatches), 10-step gate parity, browser worklet interop, fixture preserved; no src/DSP/safety change since a6091d4 | `e5c8e7d` |
| Graphics | `aa04aa2ca1d5e6b0bf164f2212eb3cf37384a7f8` (qualified descendant of R1 `3b1170996fc1f876bd5a8499ba326b7addccf862`) | prefreeze tested impl `228620f38a9d23b4dca98d855c9b5cf0e30f6e24`; R1 baseline tested impl `f96205cff3ba7e805faf9e9c625bb3cb66d53aa6` (589/589); prefreeze 605/605 full, 16/16 material; 14 new bounded material ops (132 total; 118 preserved); R1 limits match Connect exactly; fixture unchanged; deterministic checkpoint/replay via `simon.cartridge.v1`; R1 baseline pin preserved separately in manifest (`r1BaselinePin`) | `cc63abf` |
| Maths | `17c769d351b389925bb3046edddde4be21b4068b` unchanged | No R1 defect assigned; canonical `src/baby/maths/*` retained; no changes in this pass | — |

Conflicts: none in the three R1/R2 merges (clean merges). Canonical Maths ownership preserved; Graphics duplicate Maths modules were not introduced by the R1/prefreeze delta; Graphics-local Laplacian/bilinear material helpers remain flagged for post-freeze Maths consolidation (diffusion alpha <= 0.18, explicit-stability r <= 0.25).

## 2. Observed checks on final candidate `d6ab980` (tracked clean at measurement)

Exact commands and observed results:

- `npm test` → **1095/1095 pass, 0 fail** (~69.1 s), exit 0. Raw summary: `suite/r1-test-summary-d6ab980.txt`.
- `npm run bench` → exit 0. Core meaningful LOC **9806 unchanged**; Host LOC 10774; Experiments 2055. Core/embedded/runtimeHost/coreHost/batteriesIncluded/treeShaken entrypoint footprints byte-identical to baseline 0.1 (min/gzip/brotli B): embedded 162339/44220/37776; runtime 176853/47767/40715; core 194033/53030/45064; coreHost 199627/54552/46365; batteriesIncluded 337147/93656/78702; treeShakenCheckPlanRun 180031/48527/41280. Raw: `suite/r1-bench-d6ab980.txt`.
- `node scripts/qualify-suite.mjs` → exit 0; **19/19 checks pass, 0 failures** (`suite/r1-qualification-d6ab980.json`). Core-only 0 Baby inputs and bytes 337331/93771/78693 unchanged; each framework entry loads only allowed frameworks (Graphics→baby-maths); combos exact incl. core-maths-graphics; registration alone 0 frameworks; selected registration+maths only baby-maths. Optional entries with merged features (min/gzip/brotli B): maths 222514/68970/58383; connect 210386/65057/54972; sound 197385/63004/53728; graphics 248011/73735/61534; full suite 1140682/336964/275913 (growth from merged feature surface, not core regression); registration 8374/3950/3308; selected registration+maths 222608/64747/55952.
- `node dist/src/cli.js doctor` → ok true; 14 modules, 164 symbols, 0 issues.
- `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` → PASSED 5/5 (seed 42).
- Targeted integrated suites (pre-run after merge, 117/117 pass): `simon_r1_integration`, `simon_suite_ai_first`, `simon_suite_manifest`, `baby_connect_contribution`, `baby_connect_performance_002`, `baby_graphics_live`, `baby_graphics_material`, `baby_sound_realtime_connect_interop`, `baby_sound_realtime_events`, `baby_sound_realtime_repair_002`.
- `CONNECT_DIR=F:\Projects\simon-baby-connect node scripts/connect-sound-interop-check.mjs` → exit 0, **ok true** (`suite/r1-interop-d6ab980.json`): Connect producer loaded from committed git blob at `connectSha=4ef2209e04cf27559a2ad6d045753b4d72530e50` (worktree had untracked artifacts, source blob clean); Sound at candidate; 16 minted envelopes, producerInvalid empty, ordering equals Connect comparator, engine finite, safety reserve ok, mute/epoch ok, 10-step LiveEnvelopeSourceGate parity ok, headless-Chrome producer→AudioWorklet path ok.

### R1/R2 regression coverage in `tests/simon_r1_integration.test.ts` (5/5 pass)

1. **R1-F01 parse/plan:** all 7 `cap.baby.connect` one-dot capability names generate valid SIMON `check`/`plan` action calls.
2. **R1-F01 real wiring:** `connect.clock_set_tempo(120)` + `connect.envelope_dispatch(record)` via SIMON check→plan→run on `createConnectHost`: with grants status ok/2 executed/real `SharedClock.liveTempoBpm` 120:1/dispatch accepted; revoked grants status denied/0 executed/tempo null/no dispatch; `connect.midi_open` returns `DEVICE_UNAVAILABLE`; `connect.capture_start` without playing transport returns `WRONG_STATE`.
3. **R1-F02 parity:** Connect `validateLiveEnvelope` vs Sound `validateRealtimeEvent` agree over adversarial corpus (empty/long/wrong sourceId, negative stale, huge priority, long id, signed priority/arrivalOrder, offset 8192/8193, pitchBend+key, typed boundaries, target bounds, key-addressed parameter) + 19 canonical fixture envelopes; signed parameter value -1 valid in both.
4. **R1-F03 lossless record:** explicit-presence `has_*` record preserves value -1, priority -3, arrivalOrder -2, offset 0, id, stale 0, epoch 0 through `envelopeRecordToEvent`; absent optional fields map to undefined; both validators accept; SIMON `connect.envelope_check(record)` → `{ok:true,error:""}`.
5. **Interpreter/material integration:** `plan(...,{maxFuel})` → `FUEL_EXHAUSTED`; `plan(...,{maxAllocations:1})` → `ALLOCATION_LIMIT`; shipped prefreeze material ops discoverable (`gfx.material_controls`, `gfx.material_field_create`, `gfx.material_step`, `gfx.material_checkpoint_export/import`), callable deterministic field create, oversize/invalid refusals (`INVALID_ARGUMENT`/`SIZE_LIMIT`).

Owner suites executed as part of full/targeted runs provide the detailed checks requested: real 1-vs-4-bar count-in and tick transition + recovery (`R2-F01`), bounded mixed receipt drain/overflow (`R2-F02`), Sound 99-vector admission + gate parity, Graphics sparse/enum refusals (`F01/F02/F03` material tests), deterministic checkpoint/replay and cartridge roundtrip, interpreter fuel/allocation exhaustion.

### AI-first acceptance across all four (installed/shared registry)

`tests/simon_suite_ai_first.test.ts` (5/5 pass) plus integrated R1/material test:
- Fresh client discovery via `createIntegratedBabyEcosystem` + `createLibraryIndex` + `validateLibraryEcosystem` (examples executed; 0 issues) sees all four modules and capability authorities; 7 `cap.baby.connect`, 13 `cap.baby.sound`, Graphics 132 ops including material.
- Maths: SIMON `check`→`plan` `maths.stats_quantile([12,18,21,30,36],0.5)` = 21, deterministic revision, wrong type/unknown/out-of-range structured refusals.
- Sound: SIMON `sound.preset_count()` = 48; real grant-refused vs accepted SIMON `realtime.set_number`/`get_control` action with unchanged/0-effect denial and 2-executed accepted change; host inspect/list/change/restore/unknown/limited-grant/state/contract refusals.
- Connect: SIMON pure `connect.envelope_priority`/`mask_frame` + structured refusals; shared `ParamRegistry` discover/require/apply/snapshot/rebuild/restore/unknown/invalid-range; granted host adapters + real state/refusal/DEVICE_UNAVAILABLE as above.
- Graphics: live params validate via Connect `ParamRegistry.fromSnapshot`; `gfx.live_scene_apply` apply/refuse/restore; canonical Connect fixture → `sound.cutoff=0.75`; prefreeze material controls semantic descriptors (`baby.graphics.material_controls.v1`, normalized 0..1, units/mappings/defaults) are explicitly **not** a ParamRegistry snapshot; checkpoint roundtrip through `simon.cartridge.v1` verified in material suite; local S1/S2 helpers flagged for Maths consolidation.

## 3. Limitations / unqualified claims

- No physical MIDI/audio latency or actual A/V playback measurement; physical device I/O labelled `DEVICE_UNAVAILABLE` and not claimed; browser timing remains 1 ms `Date.now` resolution; integrated 70 s soak evidence from prior candidate remains separate from this pass; no new soak claimed here.
- Optional full-suite footprint grew with the merged prefreeze material/R1/R2 feature surface (compare like-for-like with baseline 0.1: core/embedded unchanged; optional growth is a product review item).
- Sound schema-absent legacy `ScheduledAudioEvent` path remains separate from canonical v1; canonical admission parity is for schema-present envelopes.
- Graphics prefreeze 14 material ops (local Laplacian/bilinear helpers) are qualified on the owner branch; canonical Maths extraction remains post-freeze work; material controls accept host mapping, no second registry/clock.
- No main/release/tag/final freeze/publishing/POST expansion; independent Lucy review of `d6ab980` remains required before release. No new runtime dependencies.

## 4. Evidence files

- `docs/SIMON-02-R1-MUMMY-RECEIPT.md` (this receipt), `docs/SIMON-02-R1-RETEST-PLAN.md` (independent retest plan)
- `suite/simon-suite.manifest.json` (pins/provenance, candidateRevision updated in evidence commit)
- `suite/r1-test-summary-d6ab980.txt`, `suite/r1-bench-d6ab980.txt`, `suite/r1-qualification-d6ab980.json`, `suite/r1-interop-d6ab980.json`
- earlier baseline/qualification evidence retained under `suite/` (main 0.1 data, previous integrated candidate `4fcc870` files)
## 5. Final material gate addendum (SIMON-02-FINAL-MATERIAL-GATE, 2026-12-25)

Narrow release-gate evidence gap closed with **no source defect and no production-source change** (only a new integrated test + evidence; candidate `6cec1f392c470d63b6c15aa5dcbab836f19014d6`).

- New test `tests/simon_final_material_gate.test.ts` (2/2 pass) uses genuine SIMON source with `libraries: [BABY_GRAPHICS_LIBRARY]` and `REFERENCE_MANIFEST`:
  - `gfx.material_field_create(4,4,7,0.5)` → `gfx.material_step(field, controls, [])` checks `status=valid`, plan ok, real deterministic output equal to canonical `materialStep(materialFieldCreate(...))` density (16 cells), replay identical, and positive real evaluator `fuelUsed`/`allocationsUsed`.
  - actual SIMON invocation refusals are structured: width 3 → plan `ok:false`, `error.code=INVALID_ARGUMENT` (width integer [4,40]); 40×40 → `ok:false`, `error.code=SIZE_LIMIT` (1600 cells above 1024).
  - cumulative repeated material calls exhaust real evaluator budgets: single create+step chain uses fuel 336 / alloc 150; repeated create+4 steps uses fuel 870 / alloc 372; mid-budget `maxFuel` allows single chain and refuses repeated with `FUEL_EXHAUSTED`; mid-budget `maxAllocations` allows single and refuses repeated with `ALLOCATION_LIMIT` (no generic range/loop overhead involved).
- Targeted run: `node --test dist/tests/simon_final_material_gate.test.js dist/tests/simon_r1_integration.test.js dist/tests/simon_suite_ai_first.test.js` → **12/12 pass, 0 fail**.
- Full `npm test` after adding test → **1097/1097 pass, 0 fail** (~67.8 s), exit 0. Evidence: `suite/final-material-gate-summary-6cec1f3.txt`.
- Transport reconciliation (reported separately, no workload re-run): original `LUCY-SIMON-02-R1-MUMMY-20261224` wake record remains `JOB_BLOCKED`; completion was recorded on authorized continuation `LUCY-SIMON-02-R1-MUMMY-AUTH-R2-20261225` (`JOB_COMPLETED`); re-sending complete to the blocked record was refused `blocked-record-resumes-via-evidence-or-explicit-resume` (message queued `PI-MY2G3HST-38A007`, wake state unchanged). Work remains fulfilled at candidate `d6ab980` / evidence `d233259`; this gate adds `6cec1f3`.
