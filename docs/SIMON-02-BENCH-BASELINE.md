# SIMON-02-BENCH-BASELINE — reproducible comparison (0.1 main vs integration prep)

Job: `SIMON-02-BENCH-BASELINE` attempt 1 (reference `LUCY-SIMON-02-BENCH-BASELINE-20261224`).
Owner: Mummy. Bounded comparative benchmark on the existing isolated worktree; **no Wave 2 merges, no new dependencies, no main/release changes**.

## Revisions and environment

| Role | Checkout | Revision |
| --- | --- | --- |
| Baseline (SIMON 0.1) | `F:\Projects\simon-bench-baseline` (detached, fresh isolated worktree) | `97940851e41d95d380c350f68196e0b6664bdaec` |
| Candidate (integration prep) | `F:\Projects\simon-integration-0.2` `integration/simon-0.2` | `c4c42b511f5c5abdb1990febbe5fa46279e6cb80` |

- Same machine/Node/tool flags for both: Windows `win32` x64 `10.0.26320`, AMD Ryzen 9 3900X 12-Core (24 logical CPUs), 31.9 GiB RAM, Node `v24.22.3`, V8 `13.6.233.17-node.63`, esbuild `0.28.2` (existing devDependency).
- Warmup 3 + 7 timed samples for in-process measurements; cold imports spawn a fresh Node process per sample (includes Node process startup), 7 samples after warmup.
- **Noise/concurrency:** shared Windows host while other Pi agent sessions were active; not a quiet machine or container. An initial run showed a 17% `coreHost` cold-import median spike while the core bundle bytes were identical; a back-to-back rerun of both checkouts (reported below) brought it within 1.6%. Min–max spread and raw samples are in the JSON files; medians are compared like-for-like, not claimed to sub-ms precision.
- **Scope:** no physical MIDI/audio latency, actual A/V playback, or full-suite integration is claimed. Sound's live browser benchmark is separate specialist evidence (see below) and was not rerun concurrently.

## Exact commands

Baseline worktree (harness files `scripts/bench-baseline.mjs`, `scripts/qualify-suite.mjs`, `suite/simon-suite.manifest.json` copied uncommitted from the candidate solely to run the same harness; tracked baseline source unmodified):

```
npm ci --no-audit --no-fund
npm run build
npm run bench
node scripts/qualify-suite.mjs
node scripts/bench-baseline.mjs --out <baseline.json>
```

Candidate worktree (clean tracked tree at `c4c42b5`; outputs written outside the worktree then committed as evidence):

```
npm run bench
node scripts/qualify-suite.mjs
node scripts/bench-baseline.mjs --out <candidate.json>
```

Evidence data in `suite/`:
`npm-bench-main-0.1.txt`, `npm-bench-candidate-c4c42b5.txt`, `qualification-main-0.1.json`, `qualification-candidate-c4c42b5.json`, `bench-main-0.1.json`, `bench-candidate-c4c42b5.json`.

## Footprint and dependency/import-graph evidence

`npm run bench` output is identical between baseline and candidate except the per-run `eval=<ms>` timing noise lines on W1–W5 (token/AST counts and all footprint lines byte-identical). Existing benchmark footprint entrypoints (minified/gzip/brotli bytes):

| Entry (npm bench, src) | Baseline | Candidate |
| --- | --- | --- |
| embedded | 162339 / 44220 / 37776 | identical |
| runtime | 176853 / 47767 / 40715 | identical |
| runtimeHost | 182449 / 49312 / 42010 | identical |
| core | 194033 / 53030 / 45064 | identical |
| coreHost | 199627 / 54552 / 46365 | identical |
| batteriesIncluded (full/default authoring) | 337147 / 93656 / 78702 | identical |
| treeShakenCheckPlanRun | 180031 / 48527 / 41280 | identical |

`scripts/qualify-suite.mjs` (dist entrypoints, esbuild ESM browser, minify + tree-shaking; baseline 17/17 checks pass, candidate 18/18 checks pass, 0 failures both):

| Bundle | Baseline min / gzip / brotli | Candidate min / gzip / brotli |
| --- | --- | --- |
| core | 337331 / 93771 / 78693 | identical |
| baby-maths | 154440 / 46999 / 40601 | identical |
| baby-connect | 102456 / 30864 / 26540 | identical |
| baby-sound | 102768 / 31829 / 27122 | identical |
| baby-graphics | 119367 / 36832 / 30406 | identical |
| core-only combination | 337331 / 93771 / 78693 | identical |
| core+maths | 482535 / 137694 / 115968 | identical |
| core+maths+connect | 579606 / 165623 / 138568 | identical |
| core+maths+sound | 550304 / 157724 / 132179 | identical |
| full suite | 762535 / 219728 / 181190 | identical |
| baby/registration (candidate-only seam) | n/a (absent on 0.1) | 8374 / 3950 / 3308 |
| selected registration + maths only | n/a (absent on 0.1) | 168115 / 48349 / 41767 |

Import-graph checks (both runs): core-only loads **0 Baby inputs**; each framework entry loads no other framework; all five combinations load exactly the selected frameworks; candidate `baby/registration` alone loads 0 frameworks; registration + `BABY_MATHS_CONTRIBUTION` loads exactly `baby-maths`. Zero `dependencies` field and no `node:*` imports in `src/core`/`src/host` (20+15 files scanned) in both checkouts.

## Cold load / startup (fresh Node process, ms median [min–max])

| Entry | Baseline | Candidate |
| --- | --- | --- |
| embedded | 18.417 [17.654–18.872] | 18.435 [17.770–19.595] |
| runtime | 20.448 [19.478–21.140] | 19.877 [19.259–20.752] |
| runtimeHost | 22.223 [21.449–24.147] | 22.119 [21.403–23.557] |
| coreHost | 23.927 [23.328–25.032] | 23.558 [22.669–38.077] |
| authoring default (`dist/src/index.js`) | 44.042 [41.985–45.770] | 41.671 [40.659–44.587] |
| registration only | n/a (absent) | 23.203 [23.047–23.854] |

Median differences for common entries are within noise (max ~5.5%, candidate faster on authoring default/runtime; coreHost max outlier 38.1 ms on one candidate sample). Bundle bytes are identical, so no cold-load regression is evidenced.

## Core evaluator / check / plan / host timings (ms median [min–max])

Existing W1–W5 fixtures (`examples/w1..w5*.simon`) with existing benchmark oracles (`dist/benchmarks/oracles.js`), `REFERENCE_MANIFEST`, and `createCombinedReferenceHost()`; host timing runs the precomputed plan against the existing reference host (W1 74 actions executed, all fixtures `status=ok`, `executedCount==totalActions`). Fuel used is identical baseline/candidate: W1 776, W2 295, W3 80, W4 2559, W5 396.

| Fixture | check B | check C | plan B | plan C | host B | host C |
| --- | --- | --- | --- | --- | --- | --- |
| W1 | 1.034 [0.703–2.136] | 1.016 [0.722–1.556] | 0.862 [0.536–0.982] | 0.679 [0.551–0.815] | 0.467 [0.352–0.564] | 0.416 [0.300–0.546] |
| W2 | 1.210 [1.103–1.780] | 0.902 [0.767–1.355] | 0.302 [0.294–0.371] | 0.248 [0.165–0.331] | 0.075 [0.054–0.088] | 0.053 [0.052–0.060] |
| W3 | 0.728 [0.673–1.650] | 0.815 [0.619–1.732] | 0.065 [0.057–0.103] | 0.057 [0.055–0.096] | 0.071 [0.030–0.076] | 0.031 [0.028–0.096] |
| W4 | 1.392 [0.943–1.892] | 1.089 [0.801–1.482] | 0.346 [0.330–0.498] | 0.295 [0.289–0.486] | 0.035 [0.029–0.087] | 0.034 [0.021–0.045] |
| W5 | 1.618 [1.428–2.379] | 1.785 [1.535–2.271] | 0.314 [0.251–0.597] | 0.343 [0.313–0.383] | 0.024 [0.018–0.030] | 0.027 [0.025–0.028] |

`describe({manifest: REFERENCE_MANIFEST})`: baseline 0.0238 [0.0224–0.0303] ms / 4251 chars; candidate 0.0326 [0.0281–0.0482] ms / 4251 chars (absolute delta ~0.009 ms, inside noise; identical source/bundle).

**>5% flags diagnosed, not rejection:** W3/W5 check and W5 plan/host medians differ by roughly 9–14% but absolute deltas are ≤0.3 ms with overlapping min–max spreads, identical fixture outputs/fuel, and byte-identical core bundles. Candidate and baseline share the same core/framework source for these paths (prep adds docs/scripts/tests, the additive registration seam, and one package export); these are shared-host timing noise, with no material regression evidenced.

## Optional discovery startup and catalogue response

| Measurement | Baseline | Candidate |
| --- | --- | --- |
| `dist/src/baby/registry.js` cold import (all frameworks) | 103.662 [101.329–112.223] ms | 104.576 [101.474–110.286] ms |
| `createIntegratedBabyEcosystem()` catalogue build | 4.880 [3.479–6.294] ms | 4.443 [3.094–5.338] ms |
| All-framework catalogue counts | modules 16 / entries 249 / contracts 249 / docs 16 | identical |
| All-framework catalogue JSON chars | 238404 | identical |
| `dist/src/baby/registration.js` cold import | n/a (absent) | 24.180 [22.362–33.081] ms |
| Selected registration + Maths catalogue build | n/a (absent) | 1.621 [1.383–2.168] ms |
| Selected registration + Maths counts | n/a | modules 14 / entries 164 / contracts 164 / docs 9 |
| Selected registration + Maths JSON chars | n/a | 121786 |

The selected seam builds a much smaller catalogue (164 vs 249 entries, 121786 vs 238404 JSON chars) and cold-imports in ~24 ms vs ~104 ms for the all-framework registry, consistent with not loading the other three frameworks.

## Separate specialist evidence and limits

- Sound live browser benchmark (`scripts/browser-realtime-check.mjs`, `benchmarks/realtime-qualification.ts` on `baby/sound-001`) remains **separate specialist evidence**; it was not rerun here and Sound's SIMON-02-SOUND-REPAIR is not merged into this prep tree. No physical audio/MIDI latency or A/V playback claims are made.
- Numeric/Graphics/Connect branch fixtures are not present on this prep baseline (specialist heads unmerged pending final pins + Wave 2 authorization); no composite specialist timings were synthesized.
- Repeat this candidate comparison after Wave 2 merges are authorized; reuse the same commands and flag >5% changes for diagnosis rather than automatic rejection.
