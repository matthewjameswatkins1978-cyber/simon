# SIMON-02-INTEGRATE-001 — Wave 2 integrated candidate receipt

Job: `SIMON-02-INTEGRATE-001` attempt 1 (authorisation `LUCY-SIMON-02-INTEGRATE-001-20261224`, binding packet issue #7 comment #8039946258).
Owner: Mummy (isolated integration). Authorised by Matthew, coordinated by Lucy.

**Integrated clean revision:** `integration/simon-0.2` @ `4fcc8704b51a87f87855f6fc102ef328b05b7f07` (remote verified). Pushed evidence commit adds this receipt and raw data only; application source is identical to `4fcc870`.

**Base / prep:** stable main `97940851e41d95d380c350f68196e0b6664bdaec`; prep `9ddf22c84b3539b27a93c5bbbae16b174708828e`.
**Untouched:** `main`, `release/simon-0.1-rc1`, source checkout `F:\Projects\simon`, every specialist worktree. No publishing, deployment, POST expansion, runtime dependencies or Wave 2 gating bypass.

## 1. Ported deltas (order and conflict resolutions)

| Order | Framework | Tested source pin | Integrated merge commit | Resolution |
| --- | --- | --- | --- | --- |
| 1 | Maths | `baby/maths-001 @ 17c769d351b389925bb3046edddbe4be21b4068b` (impl `5aabf29c6da11c2bf01a68849f954821b83ae053`) | `a78c918a0430010533f7ba8b131d27e38e252412` | Clean merge; canonical Maths owns `src/baby/maths/*`. |
| 2 | Connect | `baby/connect-001 @ 0f498677f44248c6fa2a7adf5414cf888137731b` | `eecef976b23e3e33d980afe1ac5cf6920aa6a75b` | Clean merge; package.json additive exports (`./baby/connect/live`, `./live-host`), baseline scripts preserved. |
| 3 | Sound | `baby/sound-001 @ d93665f4889efa04c71ce2b86591d6270974d341` | `ed6c0d58239c7cc820d6e29d0efd69e7b1b05b49` | package.json conflict resolved as union: baseline `build:greyhound` kept + Sound realtime/check scripts added. |
| 4 | Graphics | `baby/graphics-001 @ 35b3a95e1fd662e498e562996fe6353145d46249` (tested impl `8699186`) | `126520e1b1850ece32cb7c1b6bca5c4260c5ad72` | `src/baby/maths/index.ts` + `tests/baby_maths_contribution.test.ts` conflict resolved to canonical Maths (ours); Graphics duplicate Maths files not adopted; stale `stats.ts` not merged. Post-merge `git diff --quiet 17c769d -- curves predicates poisson spring index test` = exit 0. |
| 4a | Sound follow-up | `baby/sound-001 @ 817fcc7f86e7030c12b50eaf707d21e3992f3a12` (impl `7f1c72a`) | `6b3e20cce0a8d979164857737752c86c7e04c7ff` | Clean merge; Connect 0f49867 committed-blob interop, LiveEnvelopeSourceGate parity, explicit safety accounting/source LRU counters. |
| 4b | Connect follow-up | `baby/connect-001 @ 83143010d1c8d510477e91efaad253bf0e6233a1` | `eaa0d8c6f3b15245c5ae56349877e23bed152e16` | Clean merge; closes callable/host projection gap through shared registry (4 pure ops + 7 granted adapters). |
| tests/manifest | Mummy | — | `4fcc8704b51a87f87855f6fc102ef328b05b7f07` | Adds `tests/simon_suite_ai_first.test.ts`; manifest updated to integrated pins/dependency graph; qualification rules allow Graphics→Maths declared dependency and add `core-maths-graphics`. |

Final persisted pins: Maths `17c769d` (impl `5aabf29c`), Connect `8314301`, Sound `817fcc7` (impl `7f1c72a`), Graphics `35b3a95` (impl `8699186`); all remote verified.

## 2. Acceptance checks actually run

Exact commands on `integration/simon.0.2` @ `4fcc870`:

```
npm test                                  -> 1068/1068 pass, 0 fail (~64 s)
node dist/src/cli.js doctor               -> ok true; 14 modules, 164 symbols, 0 issues
node dist/src/cli.js test examples/tests/creative_suite.json --seed 42 -> PASSED (5/5, seed=42)
npm run build:greyhound                   -> pass (Active basic player total 94238 B gzip; loader/frame/worker/host unchanged sizing)
node --test dist/tests/greyhound_r03_lifecycle.test.js dist/tests/greyhound_stage_a.test.js dist/tests/greyhound_stage_b.test.js -> 15/15 pass
npm run bench                             -> exit 0
node scripts/qualify-suite.mjs            -> exit 0; 19/19 checks pass, 0 failures
node scripts/bench-baseline.mjs           -> exit 0 (integrated candidate data vs 0.1 baseline)
node scripts/build-realtime-host.mjs      -> rebuilt realtime bundles
node scripts/browser-realtime-check.mjs --seconds=5 --uiLoad=true -> ok true; deadlineMisses 0, totalBlocks 709
node scripts/browser-diagnostic-check.mjs -> ok true
node scripts/browser-realtime-soak.mjs --seconds=70 --voices=6 --uiLoad=true -> ok true (see §5)
CONNECT_DIR=F:\Projects\simon-baby-connect node scripts/connect-sound-interop-check.mjs -> ok true (see §4)
```

No summed isolated specialist totals are used; 1068/1068 is the integrated suite total.

## 3. AI-first acceptance evidence (one shared catalogue)

`tests/simon_suite_ai_first.test.ts` (5/5 pass; `npm test` includes it):
- Fresh-client discovery through one shared ecosystem (`createIntegratedBabyEcosystem`, `createLibraryIndex`, `validateLibraryEcosystem` with all stdlibs + contributions + manifests + docs + executable examples): `ok true`, 0 issues; modules `baby.maths`, `baby.connect`, `cap.baby.connect`, `baby.sound`, `cap.baby.sound`, `baby.graphics`; 328 entries, 24 docs. Capability counts: 7 `cap.baby.connect`, 13 `cap.baby.sound`; authority requiresGrant true on capability entries, false on pure callables.
- **Maths:** real SIMON `check`→`plan` calls `maths.stats_quantile([12,18,21,30,36],0.5)` → state 21 and identical replay revision; wrong-typed/unknown calls refused by checker; out-of-range refusal is structured `DataBoundaryError RANGE`.
- **Sound:** SIMON `sound.preset_count()` → 48; real SIMON `check`→`plan`→`run` of `[realtime.set_number("master.gain",0.5), realtime.get_control("master.gain")]`: denied with empty grants (`status=denied`, 0 executed, engine value unchanged 1); accepted with full grants (`status=ok`, 2 executed, value 0.5); granted host API inspect/list (>80 controls)/change/restore(1)/unknown-control refusal/limited-grant refusal proven.
- **Connect:** SIMON `connect.envelope_priority("mute")` → `{ok:true,priority:0,error:""}`; invalid kind returns structured `{ok:false,error}`; out-of-bounds `connect.mask_frame` returns `{ok:false}`; shared `ParamRegistry` discover/require/apply(2000)/exportSnapshot/fromSnapshot/reapply/restore(1200), unknown-param and invalid-range refusals proven.
- **Graphics:** `liveBindings`/`liveParamSnapshot` validate as Connect `ParamRegistry.fromSnapshot` (`ok true` — one shared registry contract); `gfx.live_scene_apply` changes radius/opacity (r=250, opacity=0.5), out-of-range radius 1.5 refused `INVALID_ARGUMENT`, empty values restore baseline (r=40, opacity=0.9); canonical Connect fixture `tests/fixtures/live-envelope-v1-fixture.json` feeds `liveEnvelopeValues` → `sound.cutoff=0.75`; malformed JSON refused `INVALID_JSON`.

Intentional exclusions/limitations recorded by owners: Maths TS-API-only exceptions (variant-shaped segment/polyline intersections awaiting shared variant type, spacing/fractions resample, fitField, FFT/signal lanes, explain/export; no host-only ops); Connect projects 4 pure ops + 7 granted host-scoped adapters (transport internals remain host-only, no unsafe pure mutators); Sound realtime 13 capabilities projected via real manifest; Graphics live bindings cover element opacity + circle radius only (pose remains `pose.*`), stateless caller-driven frames, no clock claim.

## 4. Cross-framework contract/fixture verification at final Connect pin

`CONNECT_DIR=F:\Projects\simon-baby-connect node scripts/connect-sound-interop-check.mjs` at integrated revision:
- `ok true`; Connect producer loaded from **committed git blob** at `connectSha=83143010d1c8d510477e91efaad253bf0e6233a1` (`connectDirty=false`); `soundSha=4fcc870…`, `soundDirty=false`; `mintedCount=16`, `producerInvalid=[]`, `ok` on nodeOrdering, nodeEngine (16 accepted/processed, safety 7/7), nodeSafetyReserve (normal overflow rejected, safety accepted), nodeMuteEpoch (mute 1/0, stale epoch refused `stale_epoch`), nodeGateParity (10/10 steps matched `LiveEnvelopeSourceGate(capacity=2)` including `stale_seq`, `replay_or_reorder`, `stale_epoch`; trackedSources 1/1, lastSeq 1/1, epoch 2/2, sourceEvictions 3 matched) and headless-Chrome producer→AudioWorklet path (`browser.ok=true`, 5 producer envelopes 0 invalid, mute/suspend/resume + safety accepted 36 / safety 7 / overflow 4).
- Graphics adapter cross-check against the unchanged canonical fixture (19 envelopes validate; `liveEnvelopeValues` → `sound.cutoff=0.75`; epoch/sourceId/comparator/mute/legacy-mix refusal) is covered by the integrated suite and the AI-first test above; Connect confirms fixture byte-identical from creation through `8314301`.
- Safety accounting identity explicitly verified on integrated 70 s soak: `acceptedSafety 490 = processedSafety 487 + pendingSafety 0 + clearedPendingSafety 3`; `accepted 1538 = processed 1214 + pending 0 + droppedLate 317 + rejectedLate 0 + expiredStale 3 + clearedPending 4 + evictedOverflow 0`; `enqueued 1694 = accepted 1538 + overflowRejected 156`. 49-event historical delta was panic-cleared pending (redundant noteOffs released by panic), never a lost release; no safety event late-dropped/evicted; source gate bounded LRU maxSources 128 (hard max 1024) never refuses for source capacity.

## 5. Live browser evidence on integrated candidate (actual observed)

- 5 s browser realtime check: `ok true`, `deadlineMisses 0`, `totalBlocks 709` (UI load on).
- Browser diagnostic check: `ok true`.
- 70 s integrated soak (`--seconds=70 --voices=6 --uiLoad=true`): `ok true`, wall 71217 ms, audio 71.221 s / 3,418,624 frames, 1694 envelopes sent, producerInvalid 0, stopped; 26,708 blocks; deadline clock `Date.now` 1 ms resolution, deadline 2.667 ms: `deadlineMisses 1` (max 3 ms; mean 0.264 ms; p99 1 ms; p90/p95 1 ms; maxPending 465, capacity 512, safety reserve 64); dropped/overflow `overflowRejected 156`, `droppedLate 317`, `expiredStale 3`, `clearedPending 4` (normal 1, safety 3), safetyLateApplied 14, safetyStaleApplied 1, sourceEvictions 0, activeSources 1; final activeVoices 0, tailVoices 0, muted true, panics 1, safetyTransitions 0.
- **Limitations:** browser-estimated latency only (`baseLatency` 10 ms + `outputLatency` 40 ms = 50 ms estimate); physical OS/driver/DAC/amp/speaker/air/Bluetooth latency **NOT measured**; 70 s integrated soak vs Sound's separate 900 s specialist soak; safety_overflow emergency path unit-tested (not triggered in soak — panic ordering admitted safety events, safetyTransitions 0). No new compositions/protected recordings used.

## 6. Packaging, import graph and baseline comparison (0.1 main vs integrated)

Baseline data: `suite/npm-bench-main-0.1.txt`, `suite/qualification-main-0.1.json`, `suite/bench-main-0.1.json` (main `97940851`, same machine Node v24.22.3, Ryzen 9 3900X, shared host). Integrated data: `suite/npm-bench-integrated-4fcc870.txt`, `suite/qualification-integrated-4fcc870.json`, `suite/bench-integrated-4fcc870.json`, `suite/interop-integrated-4fcc870.json`, `suite/soak-integrated-70s.json`, `suite/browser-check-integrated-4fcc870.json`, `suite/browser-diagnostic-integrated-4fcc870.json`.

- `scripts/qualify-suite.mjs`: **19/19 pass**. Core-only loads **0 Baby inputs**; core-only bundle bytes unchanged vs 0.1: min 337331 / gzip 93771 / brotli 78693. Every framework entry loads only allowed frameworks (Graphics allowed dependency `baby-maths`); combinations load exactly selected frameworks including new `core-maths-graphics`; `baby/registration` alone 0 frameworks; selected registration+maths loads only `baby-maths`.
- `npm run bench` entrypoints unchanged byte-for-byte vs 0.1: embedded 162339/44220/37776; runtime 176853/47767/40715; runtimeHost 182449/49312/42010; core 194033/53030/45064; coreHost 199627/54552/46365; batteriesIncluded 337147/93656/78702; treeShakenCheckPlanRun 180031/48527/41280. Core meaningful LOC 9806 unchanged; Host LOC 10607 (baseline 3717; new host modules from Connect/Sound/Graphics). Zero runtime dependencies; `src/core` + `src/host` have no `node:*` imports (purity test passes).
- Optional framework entry footprints grew with merged features (min/gzip/brotli B, 0.1 → integrated): maths 154440/46999/40601 → 222514/68970/58383; connect 102456/30864/26540 → 208514/64618/54776; sound 102768/31829/27122 → 197385/63004/53728; graphics 119367/36832/30406 → 208119/62834/52601; full suite 762535/219728/181190 → 1099615/325785/266875. **Flagged as feature growth, not core regression** (core/embedded unchanged; no mandatory Baby in core). Candidate registration seam: 8374/3950/3308; selected registration+maths 222608/64747/55952.
- Cold imports (fresh Node process, median ms, baseline→integrated): embedded 18.417→18.216; runtime 20.448→18.791; runtimeHost 22.223→21.426; coreHost 23.927→23.713; authoringDefault 44.042→44.703; registrationOnly absent→23.309. All-framework baby registry cold import 103.662→138.946 ms (+34%) with catalogue 249→328 entries and JSON 238404→333170 chars (+40%) — proportional to merged optional operations; catalogue build 4.880→5.319 ms; selected registration+maths cold 23.547 ms, catalogue build 2.182 ms (180 entries).
- Core fixture timings (W1–W5, median ms baseline→integrated; fuel identical): W1 check 1.034→1.008, plan 0.862→0.646, host 0.467→0.549; W2 1.210→1.056, 0.302→0.170, 0.075→0.052; W3 0.728→0.634, 0.065→0.116, 0.071→0.057; W4 1.392→1.029, 0.346→0.503, 0.035→0.033; W5 1.618→1.991, 0.314→0.210, 0.024→0.026. `describe` 0.0238→0.0375 ms (4251 chars both). **>5% flags:** W1 host +18%, W3 plan +78% (0.051 ms absolute), W4 plan +45% (0.157 ms), W5 check +23% (0.370 ms), describe +58% (0.014 ms) — all sub-millisecond, overlapping spreads in JSON, identical core bundle bytes and unchanged core source; attributed to shared-host measurement noise, not a material core regression. Shared host had other Pi sessions running; repeat after any further integration.

## 7. Residual risks / next steps

- Independent review by Lucy on fresh candidate `4fcc870` is required before any release/main merge; Matthew retains authority for main/release/tag/public deployment. No main/release/publishing/POST work performed.
- Physical audio/MIDI latency and actual A/V playback remain unmeasured; integrated live soak covered 70 s (specialist 900 s soak separate); browser 1 ms wall-clock timing resolution.
- Optional full-suite bundle growth (~44% min / ~48% gzip vs 0.1) is the expected cost of activating the four optional frameworks; core-only/selected paths avoid unrequested loading and core footprint is unchanged. Continue to treat packaging growth as a product review item, not an automatic rejection.
- Wave 2-only rerun of comparative benchmark after any review fixes; reuse `scripts/bench-baseline.mjs` and baseline 0.1 data files.
