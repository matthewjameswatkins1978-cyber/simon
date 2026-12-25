# SIMON-TERRABAT-CORE-AND-INTEGRATE — final integration receipt

Job: `SIMON-TERRABAT-CORE-AND-INTEGRATE` attempt 1 (reference `LUCY-SIMON-TERRABAT-CORE-AND-INTEGRATE-20261225`).
Owner: Mummy (isolated integration). Scope: authorised core fail-closed fixes + integration of reviewed TerraBat owner successors only. **No new features, no dependency, no main merge/tag/final freeze/publishing; Lucy owns independent acceptance and authorised main merge.**

**Tested clean candidate revision:** `integration/simon-0.2` @ `cf9da2f33c3694bd42e110663fdd03f00b1bdebe` (remote verified).
**Evidence pin:** the pushed commit adding this receipt/manifest/evidence (source identical to `cf9da2f`).
**Base:** main `97940851e41d95d380c350f68196e0b6664bdaec`; previous clean-clone-gate evidence `5a684df8fbe50b2a6c53f4a5054e6e767dafc85e`.

## 1. Authorised core fixes (Mummy implementation)

Commit `1351f48` (fail-closed logic) + `cf9da2f` (shared descriptor gate/size trim preserving runtime gzip budget); tests `tests/terrabat_core_boundary.test.ts` (2/2 pass).

1. **snapshotPlainValue hidden accessor/tag bypass fixed**
   - Root cause: `snapshotPlainValue` called `isActionValue(raw)` (reading `raw.__simon`) before plain-data checks, so a non-enumerable `__simon` getter on event/`data.emit` payload was invoked; hidden properties were ignored by `Object.keys`.
   - Fix: `isUnitValue`/`isVariantValue`/`isActionValue` are now descriptor-only own-data tag checks (zero getter/prototype reads; canonical unit/variant/action tags preserved). New shared `inspectOwnDataDescriptors` gate refuses symbols and accessors before any tag/property lookup, rejects hidden non-enumerable properties and reserved keys (allowing only canonical `__simon` where the expected type permits it), and is used by `snapshotPlainValue`, `snapshotUntypedPlainData`, and capability-arg validation in `eval.ts`.
   - Regressions: `plan(event {x:1} with non-enumerable __simon getter)` → `ok:false`, `ACCESSOR_FORBIDDEN`, getter calls 0; hidden data property → `INVALID_INPUT`; hidden reserved data key → `FORBIDDEN_KEY`; `run(data.emit arg with hidden __simon getter or hidden field getter)` → `invalid_plan`, executed 0, getter calls 0. Existing canonical tag/action tests remain green.
2. **validateCartridge/importCartridge deep/cyclic graph crash fixed**
   - Root cause: `validateCartridge` checked `checkCleanData` issues only for `FORBIDDEN_KEY`, then proceeded to `canonicalJsonString(raw.initialState)`/`JSON.stringify`, throwing `RangeError` on ~10 KB 5000-deep arrays or cycles.
   - Fix: `checkCleanData` is descriptor-only (no getters; rejects symbols/accessors/hidden keys/cycles/non-finite/deep/non-plain with structured issues) and `validateCartridge` now fails closed on **any** graph issue before canonicalization/digest/stringify.
   - Regressions: serialized ~10 KB initialState with 5000 nested arrays via `importCartridge` → `ok:false`, `INVALID_SCHEMA` depth message (no throw); 5000-deep object via `validateCartridge` → structured no-throw; cyclic object → structured `INVALID_SCHEMA` cyclic message; accessor in initialState → rejected with getter calls 0.

Core packaging modularity preserved: `tests/packaging.test.js` passes with runtime browser gzip **47969 B < 48000 B** (shared gate trimmed; no threshold weakened). `core`/`embedded` grew modestly for the security fixes (Core meaningful LOC 9835, +29; core gzip 53223; embedded gzip 44426), within the existing packaging test budgets.

## 2. Integrated reviewed owner successors

All remote-verified and ancestry-checked; no conflicts in merges.

| Lane | Final integrated pin | Implementation / receipt | Merge commit | Owner evidence |
| --- | --- | --- | --- | --- |
| Sound | `faf61f2c64ba858cdaddf04497aab6ac3664f971` (successor of `4a8de01`) | impl `809ee3ed30b0af70562fd5dbf105751950988a9b` | `3a54657` | npm test 465/465; TerraBat queue-underflow (both policies, safety-full → structured `queue_full`, safety never sacrificed/all-notes-off intact), canonical `arrivalOrder` comparator parity 5/5 vs Connect `f11bde1`, per-capability effect authorization (wrong-effect denied before mutation); interop at Connect `f11bde1` committed blob 100-vector fixture + 99-case admission parity 0 mismatches + gate + browser worklet ok; receipt §9.7 + docs/evidence/simon-03-terrabat-* |
| Graphics | `23f5decdc4f7f3b7306986438854132e32a0aeb0` (qualified descendant of `aa04aa2` / R1 baseline `3b11709`, ancestry verified) | tested impl `b78b8d96fb467a5ebbeb88c73c02ddb79d81555d` | `01482ea` | npm test 610/610; TerraBat HatchPolygon degenerate zero-area refusal, MAX_HATCH_SCANS=4096 pre-loop bound, structured SIZE_LIMIT for subnormal/tiny spacing, ctx fuel/alloc metering across 5 consumers, material history count>=frames.length invariant; R1/prefreeze 132-op surface preserved; receipt docs/baby/SIMON-TERRABAT-GRAPHICS-HATCH-RECEIPT.md |
| Connect | `ca4fc11c199fdcaa4b0d46839cdaa8c3c124274a` (successor of `f11bde1`/`4ef2209`) | R1/R2 + TerraBat pitchBend minter + remaining repairs | `1466db6` | npm test 624/624; SharedClock `pollDue` lateness transport-relative, snapshots integrate live tempo (transportSeconds/audioSample/videoFrame/lightingCueSeconds coherent with beatToSamples); ParamRegistry maxParams 256 `PARAM_BUDGET`, NaN `NOT_FINITE` zero effects, toggle `0|1` `TOGGLE_VALUE`, enum integer `ENUM_INDEX`, moveControl NaN no-op; PerformanceConsole safeStop replay single-count + rational `blackoutAtLevel`; R1/R2 contracts/fixture unchanged |
| Maths | `b74cd9179f36bd695e3acca640f7f0c6fcf7dd8e` (successor of `94ac068`; impl `77e3eaa` on `a9a22d5`/`5aabf29c`; receipt `b74cd91`) | TerraBat METER + NUMERIC | `7f0cb62` | npm test 713/713 (708 after metering + 5 numeric regressions); all 16 callables precharge proportional evaluator fuel/alloc per declared cost formulas; scale-safe Poisson underflow separation and extreme-span histogram binning; no API/type changes; receipts docs/SIMON-TERRABAT-MATHS-METER-RECEIPT.md + SIMON-TERRABAT-MATHS-NUMERIC-RECEIPT.md |

Provenance note updated in `tests/fixtures/PROVENANCE.md`: the copied `creative_voicing_prototype_round6.mjs` fixture has **no explicit source license** (research-music README: no software license applied yet; licensing awaits Matthew's decision). It is not described as MIT-licensed, is test-only/not shipped framework code, and public inclusion/redistribution requires Matthew's explicit licensing decision — flagged for release review.

## 3. Verification on fresh clean checkout (exact candidate `cf9da2f`)

Fresh detached remote clone `F:\Projects\simon-cleanclone-terrabat2` at `cf9da2f33c3694bd42e110663fdd03f00b1bdebe`: before `npm ci`, `node_modules` absent, gitignored `greyhound/dist/exhibits/velvet_funk/velvet_funk.exhibit.json` absent, zero `F:/Projects|F:\Projects` refs in `tests/**/*.ts`.

Observed commands/results in that clean clone:
- `npm ci --no-audit --no-fund` → exit 0.
- `npm test` → exit 0; **1123/1123 pass, 0 fail, 0 skipped, 0 todo** (~65.4 s); real Chrome AudioContext/AudioWorklet browser test ran and passed (3703 ms); `greyhound/dist` still absent after test; `git diff --quiet` exit 0 (Windows Git may show line-ending stat noise on example JSON; content identical).
- Strict browser (`CHROME_PATH=<Google Chrome>`, `SIMON_STRICT_BROWSER=1`, `node --test dist/tests/baby_sound_realtime_browser.test.js`) → exit 0, 1/1 pass (~2.62 s).
- `node scripts/qualify-suite.mjs` → exit 0; **19/19 checks pass, 0 failures** (core-only 0 Baby inputs; exact selected framework loading; zero runtime deps/purity).
- `node dist/src/cli.js doctor` → ok true; 14 modules, 164 symbols, 0 issues.
- `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` → PASSED 5/5.
- `npm run build:greyhound` → exit 0; `node scripts/greyhound-descriptor-gate.mjs` → exit 0, ok true, bytes 2774, SHA-256 `f841c41f...`, admission true, overDurationRefused true, overDecodedRefused true.
- `npm run bench` → exit 0; Core meaningful LOC 9835 | Host 10794 | Experiments 2055; runtime browser gzip 47969 B (<48000 budget), embedded 44426, core 53223, coreHost 54741, batteriesIncluded 93860, treeShakenCheckPlanRun 48696; zero runtime deps unchanged.
- Local targeted integrated regressions before clean clone (151/151 pass): core boundary, packaging, R1 integration, AI-first, final material gate, Connect contribution/performance, Graphics TerraBat/material/live, Maths metering/numeric/callables, Sound TerraBat/events/repair/interop/controls, cartridge/audit/security/repair suites.

Evidence files: `suite/terrabat-test-summary-cf9da2f.txt`, `terrabat-qualification-cf9da2f.json`, `terrabat-doctor-cf9da2f.json`, `terrabat-creative-cf9da2f.txt`, `terrabat-greyhound-gate-cf9da2f.json`, `terrabat-browser-strict-cf9da2f.txt`, `terrabat-bench-cf9da2f.txt`, `suite/simon-suite.manifest.json`.

## 4. Residual limitations / gates

- Physical MIDI/audio latency and actual A/V playback remain unmeasured; explicit physical I/O `DEVICE_UNAVAILABLE`; browser timing 1 ms `Date.now` resolution; no new hardware/Pi/runtime claims.
- Optional full-suite footprint continues to grow with merged optional feature surface (core-only/embedded remain within packaging budgets); TerraBat Graphics material local S1/S2 helpers still flagged for future canonical Maths consolidation; Sound schema-absent legacy scheduled-event path remains separate from canonical v1.
- Copied research prototype fixture licensing decision remains with Matthew before any public release/redistribution; not described as MIT-licensed.
- No main merge, release, tag, final freeze, publishing or POST expansion performed; Lucy independent acceptance and authorised merge remain required.
