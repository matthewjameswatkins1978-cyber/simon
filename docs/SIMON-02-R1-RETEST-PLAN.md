# SIMON-02-R1-MUMMY — retest plan and integrated status

Job: `SIMON-02-R1-MUMMY` attempt 1 wake record (assignment payload text labels job attempt 2; authorised continuation reference `LUCY-SIMON-02-R1-MUMMY-AUTH-R2-20261225`).
Owner: Mummy. **Status: integrated candidate complete at `d6ab980bcf747a2233a38107580ddff906db5cc`; independent Lucy review remains the release gate.** Official `integration/simon-0.2` only; main/release untouched; no new dependency.

## Integrated owner pins

| Lane | Qualified pin integrated | Provenance |
| --- | --- | --- |
| Connect | `4ef2209e04cf27559a2ad6d045753b4d72530e50` | R2 successor of R1 `0ccf68a`; 622/622 owner tests; one-dot names + `createConnectHost` grant-checked real state/refusals + lossless explicit-presence record + real 1-vs-4-bar count-in + bounded receipt log; envelope/validator unchanged. |
| Sound | `4a8de01c99e76c2abb67c66478e3c5bd36bbed22` | impl `5d5d4d7`; 459/459; R1-F02 99-vector admission parity vs Connect `0ccf68a` committed blob, 10-step gate parity, browser worklet interop, fixture preserved. |
| Graphics | `aa04aa2ca1d5e6b0bf164f2212eb3cf37384a7f8` | qualified prefreeze descendant of preserved R1 baseline `3b1170996fc1f876bd5a8499ba326b7addccf862`; prefreeze tested impl `228620f` (605/605 full, 16/16 material), R1 baseline impl `f96205c` (589/589); 14 bounded material ops (132 total), R1 limits match Connect, checkpoint/replay deterministic. |
| Maths | `17c769d351b389925bb3046edddde4be21b4068b` | unchanged, no R1 defect; canonical `src/baby/maths/*` preserved. |

## What Mummy added on integration

- `tests/simon_r1_integration.test.ts` (5/5 pass): F01 parse/plan every advertised Connect capability + real SIMON check→plan→run granted state change (tempo 120, envelope dispatch accepted) vs denied zero effects (tempo null, no dispatch) + `DEVICE_UNAVAILABLE`/`WRONG_STATE`; F02 Connect/Sound admission parity corpus + 19-envelope fixture; F03 lossless signed record + absences + SIMON `connect.envelope_check`; interpreter `FUEL_EXHAUSTED`/`ALLOCATION_LIMIT` + prefreeze material discovery/callable/oversize refusal.
- `tests/simon_suite_ai_first.test.ts` updated for one-dot `connect.midi_open`; 5/5 pass (shared catalogue discovery, Maths/Sound/Connect/Graphics callables/grants/refusals/restore, canonical fixture).
- `suite/simon-suite.manifest.json` updated with integrated pins, R1 baseline vs prefreeze provenance, and candidate revision.
- Evidence: `suite/r1-test-summary-d6ab980.txt`, `suite/r1-bench-d6ab980.txt`, `suite/r1-qualification-d6ab980.json`, `suite/r1-interop-d6ab980.json`; full receipt `docs/SIMON-02-R1-MUMMY-RECEIPT.md`.

## Observed results at `d6ab980`

- `npm test`: **1095/1095 pass, 0 fail** (~69 s).
- `npm run bench`: exit 0; Core LOC 9806 unchanged, Host 10774; core/embedded/runtimeHost/coreHost/batteriesIncluded/treeShaken sizes byte-identical to baseline 0.1.
- `node scripts/qualify-suite.mjs`: **19/19 checks pass**; core-only 0 Baby inputs and bytes 337331/93771/78693 unchanged; exact selected combos; registration alone 0 frameworks; selected registration+maths only `baby-maths`; zero runtime deps/purity clean.
- `node dist/src/cli.js doctor`: ok true, 14 modules, 164 symbols, 0 issues. Creative suite seed 42: 5/5.
- `CONNECT_DIR=F:\Projects\simon-baby-connect node scripts/connect-sound-interop-check.mjs`: ok true at Connect committed blob `4ef2209` (16 envelopes, 0 invalid, ordering/engine/reserve/mute/epoch/gate parity/browser worklet ok).
- Targeted integrated suites 117/117 pass (R1 regression + AI-first + manifest + Connect R1/R2 + Graphics live/material + Sound interop/events/repair).

## Independent retest plan (Lucy)

On detached clean checkout of `d6ab980` (or the pushed evidence commit; source identical):

```
npm ci
npm run build
node --test dist/tests/simon_r1_integration.test.js     # expect 5/5; F01/F02/F03 + fuel/alloc/material
node --test dist/tests/simon_suite_ai_first.test.js     # expect 5/5; shared catalogue AI-first acceptance
node --test dist/tests/baby_connect_contribution.test.js dist/tests/baby_connect_performance_002.test.js   # R2-F01 count-in + R2-F02 receipts
node --test dist/tests/baby_graphics_material.test.js dist/tests/baby_graphics_live.test.js               # material sparse/enum/checkpoint/replay/fuel + live
node --test dist/tests/baby_sound_realtime_connect_interop.test.js dist/tests/baby_sound_realtime_repair_002.test.js  # 99-vector parity/gate/safety accounting
npm test                                                 # full suite once: expect 1095/1095
node scripts/qualify-suite.mjs                           # expect 19/19, core-only 0 Baby inputs
npm run bench                                            # core footprint unchanged
```

Also re-run the retained independent probes from Lucy's review checkout (`lucy-contract-probes.mjs`, `lucy-connect-call-probe.mjs`) against the new candidate: F01 call forms now check valid; F02/F03 witnesses agree and signed parameter -1 roundtrips losslessly.

## Limits / remaining risks

- Physical MIDI/audio latency and actual A/V playback remain unmeasured; explicit `DEVICE_UNAVAILABLE` for physical I/O; no physical-device claims; browser 1 ms wall-clock timing; schema-absent legacy Sound path separate from canonical v1.
- Optional full-suite bundle grows to min 1140682 / gzip 336964 / brotli 275913 with merged feature surface; core-only/embedded unchanged — product review item, not core regression.
- Graphics prefreeze local Laplacian/bilinear helpers flagged for post-freeze canonical Maths consolidation (drop copies; preserve diffusion alpha <=0.18 vs r<=0.25). No main merge/release/tag/final freeze/publishing/POST expansion; Lucy independent review remains required.
## Final material gate (SIMON-02-FINAL-MATERIAL-GATE, 2026-12-25)

Added `tests/simon_final_material_gate.test.ts` (2/2 pass) using genuine SIMON `check`→`plan` with `BABY_GRAPHICS_LIBRARY` source invoking `gfx.material_field_create` + `gfx.material_step`: deterministic real output matching canonical material implementation, structured `INVALID_ARGUMENT`/`SIZE_LIMIT`, and cumulative repeated material calls refused by actual evaluator `maxFuel` (`FUEL_EXHAUSTED`) and `maxAllocations` (`ALLOCATION_LIMIT`) while single chain passes. Targeted integration 12/12 pass; full `npm test` 1097/1097 pass at candidate `6cec1f392c470d63b6c15aa5dcbab836f19014d6`; evidence `suite/final-material-gate-summary-6cec1f3.txt`. No production source defect found. Independent retest command: `node --test dist/tests/simon_final_material_gate.test.js`.
