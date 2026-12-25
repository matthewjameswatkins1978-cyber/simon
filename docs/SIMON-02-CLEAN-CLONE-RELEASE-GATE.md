# SIMON-02-CLEAN-CLONE-RELEASE-GATE — clean-clone test reproducibility receipt

Job: `SIMON-02-CLEAN-CLONE-RELEASE-GATE` attempt 1 (reference `LUCY-SIMON-02-CLEAN-CLONE-RELEASE-GATE-20261225`).
Owner: Mummy. Scope: release-hygiene test reproducibility only on `integration/simon-0.2`; **no production framework source changes, no new features/dependencies, no main/tag/release/publishing action**. Earlier blocked `SIMON-02-R1-MUMMY` wake transport mismatch was reported separately and its fulfilled workload was not re-run.

**Tested candidate revision:** `integration/simon-0.2` @ `46c960bc9b042893142f4d9e1e25eac81ef22dff` (remote verified).
**Prior gate-prep commit:** `0cd01931cd4c3c75eb00554d9a5b3a2f81aab238` (initial fixtures/test fixes; followed by LF-normalization fix for Windows gate).
**Evidence pin:** pushed commit adding this receipt/manifest/evidence (source identical to `46c960b`).

## 1. Clean-clone failures and repairs

### (1) creative_002_voicing absolute Windows path → tracked provenance fixture

- `tests/creative_002_voicing.test.ts` no longer reads `F:/Projects/simon-research-music/.../voicing.mjs`; it reads repo-relative `tests/fixtures/creative_voicing_prototype_round6.mjs`.
- Fixture is byte-for-byte identical to the source research prototype: 25735 bytes, SHA-256 `94761e944c7ae6d6879263e3ef2fc7791b86f22400a2317766c410539a0c2519`.
- Provenance (also in `tests/fixtures/PROVENANCE.md`): source path `F:\Projects\simon-research-music\research\music\round6\prototypes\voicing.mjs`; source repo HEAD `5352fae94c5c5bd1802b9acb2efd7c74d52ae13e`; file last changed in commit `6c597ecfe0087ca932352c951ee869764aa83ebb` (2026-12-18, SIMON-MUSIC-006 Round 6); git index blob `2e887ca361dd2bdc900086d829aa45a7ca75e62d`; working file was clean.
- License/provenance check: fixture header states `Original MIT-compatible research code; no production imports`; the research-music repository README explicitly says `No software license has been applied yet. Public visibility does not grant an open-source license; licensing awaits Matthew Watkins's decision.` The exact prototype is retained verbatim only as test-only, auditable benchmark input at Matthew/Lucy's explicit clean-clone gate direction; it is not production framework code, does not import into the framework, and does not relicense the source. Broader licensing remains Matthew's decision.
- Both BPE assertions retained unchanged: Simon source token count < manual DP prototype for `o200k` and `cl100k`.

### (2) Greyhound descriptor test dependence on gitignored build artifact

- `tests/greyhound_stage_b.test.ts` now reads tracked `tests/fixtures/velvet_funk.exhibit.json`; test name updated ("canonical ... fixture"). Clean `npm test` no longer needs `greyhound/dist` to exist.
- Fixture provenance: deterministic output of unchanged canonical `scripts/build-greyhound.mjs` (`npm run build:greyhound`) from integration candidate `36d82021cadc2135e8e6d775eb1f5741dddb49ca`; 2774 bytes, LF SHA-256 `f841c41fee63bc72377311f199fc6c66499a05efc3ff5229fc1a33430cd1b6aa`. No invented content; admission and negative audio-bounds assertions retained.
- Separate strict freshness gate added: `scripts/greyhound-descriptor-gate.mjs`. After `npm run build:greyhound` it verifies the real built descriptor equals the tracked fixture under canonical LF normalization (so Windows Git CRLF checkouts do not cause a false mismatch) and re-runs `admitExhibitDescriptor` positive + over-duration + over-decoded negative checks. Run observed `ok:true`, admission true, both negatives refused. `greyhound/dist` remains gitignored; no tracked files were written by the test/build path (`git diff --quiet` exit 0).

### (3) Browser test path-only availability check → operational probe, skip reason, strict gate

- `tests/baby_sound_realtime_browser.test.ts` now probes each candidate operationally: file exists and `--version` exits 0 with a Chrome/Chromium/Edge version string. Existing-but-broken wrappers (e.g. Linux `/usr/bin/chromium` without its real binary, or a non-executable/EFTYPE file) are recorded as unavailable with the probe reason instead of being treated as a browser.
- Explicit `CHROME_PATH` now overrides discovery as the sole candidate (deterministic CI/broken-prerequisite checks).
- If no operational browser exists and `SIMON_STRICT_BROWSER` is not `1`, the test is explicitly skipped with the candidate/probe reasons. With `SIMON_STRICT_BROWSER=1`, the test runs and fails with a clear `strict browser gate failed: no operational Chrome/Chromium/Edge browser (...)` assertion. If an operational browser launches but the real AudioContext/AudioWorklet script fails, assertions fail normally — never skipped or masked by synthetic success.
- Real AudioContext/AudioWorklet assertions are preserved unchanged (engine sample rate == AudioContext rate, >100 controls, 4 complex + 8 simple live voices, non-zero meters, 0 clipped samples, worklet block/deadline checks, latency.physicalMeasured false, suspend/resume, stopped).

## 2. Fresh detached clean-clone verification (exact candidate `46c960b`)

Clone performed from remote `integration/simon-0.2` into a fresh directory (`F:\Projects\simon-cleanclone-gate2`), detached at `46c960bc9b042893142f4d9e1e25eac81ef22dff`. Before `npm ci`: `node_modules` absent, `greyhound/dist/exhibits/velvet_funk/velvet_funk.exhibit.json` absent, no Windows absolute path/tests references remaining in `tests/**/*.ts`.

Observed results:

- `npm ci --no-audit --no-fund` → exit 0 (esbuild postinstall allowScripts warning only).
- `npm test` → exit 0; **1097/1097 pass, 0 fail, 0 skipped, 0 todo** (~72.6 s). Real browser test ran and passed with actual Chrome (`✔ realtime browser ... (4157 ms)`). After test, `greyhound/dist` still absent (`False`); `git diff --quiet` exit 0 (no tracked content changes; Windows Git may show line-ending stat noise on pre-existing example JSON due `core.autocrlf=true`, content hashes identical; Linux checkout is expected clean).
- `node scripts/qualify-suite.mjs` → exit 0; **19/19 checks pass, 0 failures**.
- `node dist/src/cli.js doctor` → ok true; 14 modules, 164 symbols, 0 issues.
- `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` → PASSED 5/5.
- Strict browser gate on clean clone with operational `CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe` and `SIMON_STRICT_BROWSER=1`: `node --test dist/tests/baby_sound_realtime_browser.test.js` → exit 0, 1/1 pass, real worklet/AudioContext path (~3.14 s).
- Unavailable browser behavior on clean clone:
  - `CHROME_PATH=C:\nonexistent\chrome.exe` (non-strict) → exit 0, 1 skipped with explicit reason `no operational Chrome/Chromium/Edge browser (C:\nonexistent\chrome.exe: missing file); set CHROME_PATH or SIMON_STRICT_BROWSER=1 to require a genuine browser`.
  - same with `SIMON_STRICT_BROWSER=1` → exit 1, 1 failed with `strict browser gate failed: no operational Chrome/Chromium/Edge browser (C:\nonexistent\chrome.exe: missing file)`.
  - existing non-browser file (`package.json`) non-strict probe → skipped with `spawnSync ... EFTYPE` reason (not treated as browser).
- `npm run build:greyhound` → exit 0; `node scripts/greyhound-descriptor-gate.mjs` → exit 0, `ok:true`, bytes 2774, SHA-256 `f841c41f...`, admission true, overDurationRefused true, overDecodedRefused true. `git diff --quiet` after build/gate exit 0.

Evidence files: `suite/cleangate-test-summary-46c960b.txt`, `suite/cleangate-qualification-46c960b.json`, `suite/cleangate-greyhound-gate-46c960b.json`, `suite/cleangate-browser-strict-46c960b.txt`, `suite/cleangate-browser-skip-46c960b.txt`, `suite/cleangate-browser-strict-fail-46c960b.txt`.

**Platform note:** local clean-clone verification ran on Windows x64 with operational Google Chrome 159.0.8154.113. Linux x64 was not locally available to Mummy; the broken-wrapper scenario is covered by the operational `--version` probe and was simulated with missing and non-executable prerequisites. On a Linux host with only a broken `/usr/bin/chromium` wrapper, non-strict `npm test` will report one explicit skip and strict mode fails loudly; with a functioning browser it runs the real test. Lucy's independent Linux clone remains the authoritative cross-platform check.

## 3. Changed files and boundary

Test/evidence only — no production framework source (`src/**`) changes, no new dependency, no package.json change, no main/release/tag/final freeze/publishing/POST:

- `tests/creative_002_voicing.test.ts` (repo-relative fixture path)
- `tests/greyhound_stage_b.test.ts` (tracked fixture path; admission/negative checks retained)
- `tests/baby_sound_realtime_browser.test.ts` (operational probe, explicit skip reason, strict opt-in, real browser test retained)
- `tests/fixtures/creative_voicing_prototype_round6.mjs` (verbatim provenance-pinned source fixture)
- `tests/fixtures/velvet_funk.exhibit.json` (canonical generated descriptor fixture)
- `tests/fixtures/PROVENANCE.md` (source/licence/provenance record)
- `scripts/greyhound-descriptor-gate.mjs` (strict built-artifact freshness/admission gate)
- receipt/evidence/manifest updates (`docs/SIMON-02-CLEAN-CLONE-RELEASE-GATE.md`, `suite/cleangate-*`, `suite/simon-suite.manifest.json`)

No tag/release/publishing/main merge performed; Lucy will independently inspect and rerun then perform the authorized main merge.
