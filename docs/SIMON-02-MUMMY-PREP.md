# SIMON-02-MUMMY-PREP — compatibility distribution prep and baseline evidence

Job: `SIMON-02-MUMMY-PREP` attempt 1 (reference `LUCY-SIMON-02-MUMMY-PREP-20261224`).
Owner: Mummy (Pi integration coordinator). Authorised by Matthew, coordinated by Lucy.
Binding decision: [SIMON-02-ARCHITECTURE-001](https://github.com/matthewjameswatkins1978-cyber/simon/issues/7#issuecomment-8035833279) — "Keep the language small. Make the ecosystem enormous."

Status: **prep complete; Wave 2 merges NOT authorised and NOT performed.**

## 1. Preflight (verified live)

- Source checkout: `F:\Projects\simon`, branch `release/simon-0.1-rc1` @ `545ac35110479c345af7fea4e419774ab0f858bb` — left unmodified (`git status` clean before/after).
- Remote baseline verified: `git ls-remote origin refs/heads/main` → `97940851e41d95d380c350f68196e0b6664bdaec` (Simon 0.1).
- Remote specialist heads at preflight (all commit objects present locally):
  - `baby/maths-001` → `4ba22c0c419f6bc46388579cfbcf0f9bb5dbc97e`
  - `baby/connect-001` → `ce5b6c345a6b01a9b6892cbcd4d5eb05c693fd46` (later repinned live to `baf99548d2f0b7d427f4aff65a59c6ef36a5a42b`)
  - `baby/sound-001` → `7e2b7b331663c25441fc80b0e2a1fbf2e0695df8`
  - `baby/graphics-001` → `ead4924d692ccf2ac29d329e237ffa429661fa01` (later repinned live to `76282c0d1baca065c8916452c21280e9bf6454d6`)
- Isolated worktree created: `F:\Projects\simon-integration-0.2` on new branch `integration/simon-0.2` at baseline `97940851e41d95d380c350f68196e0b6664bdaec`. No merges; no changes to `main`, release, or any specialist worktree.

## 2. Exact branch deltas (own delta from each branch merge-base)

All four specialist branches forked from **older main ancestors** and are hundreds of commits behind baseline 0.1:

| Lane | Head pin | Merge-base in baseline ancestry | Commits since fork | Own diff vs merge-base |
| --- | --- | --- | --- | --- |
| Maths | `4ba22c0c419f6bc46388579cfbcf0f9bb5dbc97e` | `c358c6db3d36ce9949d644721eaa98032ea1ec90` | 3 | 21 files, +4334/−4 |
| Connect | `ce5b6c345a6b01a9b6892cbcd4d5eb05c693fd46` → `baf99548d2f0b7d427f4aff65a59c6ef36a5a42b` | `520bef2d8ad06a1d37bea03fa6a8183c3f96b678` | 9+ | 38 files, +9203 at `ce5b6c3` |
| Sound | `7e2b7b331663c25441fc80b0e2a1fbf2e0695df8` | `89cf1a14f50a031df507b8bb138f2d318ee2f778` | 8 | 63 files, +22286/−1 |
| Graphics | `ead4924d692ccf2ac29d329e237ffa429661fa01` → `35b3a95e1fd662e498e562996fe6353145d46249` | `cfd26bc788d05f2889c0b9611df024216e5da49d` | 8 | 56 files, +64860/−20 at `ead4924` |

**Consequence:** `git diff main..branch` is dominated by reversions of post-fork mainline work (e.g. Sound shows 428 files, +22933/−117324); it is NOT the branch delta. Integration must port only each branch's own `merge-base..branch` delta (rebase/cherry-pick) onto `97940851`, then rerun tests on the integrated tree.

## 3. Duplicate Maths and cross-branch collisions

- Graphics branch adds `src/baby/maths/{curves,poisson,predicates,spring}.ts` that are **byte-identical git blobs** to canonical Maths branch files:
  - `curves.ts` `cc969059f3ef92d9dab5a0f1870b02ff4095286e` (334 lines)
  - `poisson.ts` `926e985324d651baef8da31bb8d0b3c7edf9ba27` (234 lines)
  - `predicates.ts` `f7654f4c6c5573ab1415d239c9e75e952e73f9dc` (541 lines)
  - `spring.ts` `ced6a2b3b01f56893c958432df399fc4ce21cf5e` (225 lines)
- Graphics `stats.ts` copy is stale (81 insertions / 4 deletions behind canonical; missing quantile/percentiles increment).
- Both branches modify `src/baby/maths/index.ts` and `tests/baby_maths_contribution.test.ts` (divergent: Maths local index has 26 exports, Graphics 15). Resolution: **canonical `baby/maths-001`** owns all of `src/baby/maths/*` and that test; Graphics must drop its copies and import canonical exports (`../maths/curves.js`, `poisson.js`, `predicates.js`, `spring.js` only).
- Sound and Connect both modify `package.json`. No other file collisions among own deltas.

## 4. Schema / exports / manifest conflicts and single ownership

- **Connect owns** the canonical clock/transport, `ParamRegistry`, and versioned live envelope `simon.connect.live-envelope.v1` (`src/baby/connect/live/{clock,params,live-envelope}.ts`): priority ladder `control=0 (mute/panic/suspend/resume) → patch=1 (parameter/patchChange) → notes=2 (noteOn/noteOff tie) → expression=3 (CC/bend/pressures) → program=4 (programChange)`; monotonic seq with epoch reset; explicit mute `0|1`; staleness by host frame clock (default 4800 frames). No competing timer/registry.
- **Maths** contributes pure analytics through existing `BabyFrameworkContribution` (`BABY_MATHS_CONTRIBUTION`) and existing `src/baby/shared` contracts — no clock authority, no bespoke registry.
- **Shared registry** remains `src/baby/shared/*` + `src/baby/registry.ts` (baseline). No specialist adds a parallel catalogue; descriptor projection is coordinated by Connect + Mummy from `CapabilityManifest`/`describe()`.
- **package.json hazards:** every specialist branch drops baseline script `build:greyhound` (their forks predate it); Sound also removes all `./baby/*` exports (older fork) and adds realtime scripts; Connect adds `./baby/connect/live` and `./live-host`. Integration keeps baseline `package.json` and adds only new export/script entries after review.
- **Purity/deps:** `src/core` and `src/host` have zero `node:*` imports (20 + 15 files scanned); `package.json` has no `dependencies` field; all specialist lanes report zero runtime dependencies. Sound introduces no new top-level export; Connect's new entries are additive.

## 5. Candidate integration order (evidence-gated)

`baby-maths → baby-connect → baby-sound → baby-graphics`

1. **Maths** first: resolves canonical `src/baby/maths/*` (including the 4 duplicated files and stale `stats.ts`) that Graphics and timing consumers depend on.
2. **Connect** second: establishes owned clock/ParamRegistry/live-envelope contract that Sound consumes and Graphics structurally adapts to.
3. **Sound** third: consumes Connect envelope (`simon.connect.live-envelope.v1`) mirrored consumer-side; no cross-branch runtime import; cross-check fixture at Connect's pin.
4. **Graphics** last: depends on canonical Maths exports and structural Connect adapters; drops duplicate Maths files/tests.

Order remains subject to final tested receipts; fail any step → stop before next.

## 6. Packaging proposal (smallest safe shape)

- Keep one monorepo package `simon-lang` with **independent optional subpath entrypoints**; no repository split, no new package infrastructure, no runtime dependencies.
- Core-only hosts work with no Baby present; specialist hosts load only required frameworks; no mandatory monolithic bundle.
- Pinned suite manifest: `suite/simon-suite.manifest.json` (`simon.suite.manifest.v0.2`) declaring exact pins, entrypoints, dependency edges, shared contract owners, compatibility matrix, merge hazards and blockers.
- Qualification harness: `scripts/qualify-suite.mjs` bundles every entrypoint and combination with the existing devDependency esbuild, measures min/gzip/brotli footprint, and proves unselected frameworks are not present in the input graph. Automated manifest/contract test: `tests/simon_suite_manifest.test.ts`.
- Baseline measured qualification receipt: `suite/qualification-baseline.json`.

## 7. Baseline evidence (actually run on integration/simon-0.2 @ 97940851)

Commands and observed results:

- `npm ci --no-audit --no-fund` → added 6 packages, exit 0 (esbuild postinstall allowScripts warning only).
- `npm run build` (tsc) → pass.
- `npm test` first run on fresh worktree → **797 pass / 1 fail**: `greyhound_stage_b.test.js` expected generated `greyhound/dist/exhibits/velvet_funk/velvet_funk.exhibit.json` (gitignored generated artifact). This is a clean-worktree prerequisite, not a source regression.
- `npm run build:greyhound` → pass; emits Greyhound bundles (Active basic player total 94238 B gzip).
- `npm test` after Greyhound build → **798/798 pass, 0 fail** (~81 s).
- `npm run bench` → exit 0; key baseline footprints: core gzip 53030 B, coreHost 54552 B, embedded 44220 B, batteriesIncluded 93656 B; Core meaningful LOC 9806, Host 3717.
- `node --test dist/tests/simon_suite_manifest.test.js` → 3/3 pass.
- `node scripts/qualify-suite.mjs` → exit 0, **17/17 checks pass** (zero runtime deps; purity; manifest; core-only loads 0 Baby inputs; each individual framework loads no other framework; all 5 combinations load exactly the selected frameworks).

Measured bundle footprints at baseline (esbuild ESM browser, minify + tree-shaking):

| Bundle | minified B | gzip B | brotli B |
| --- | ---: | ---: | ---: |
| core | 337331 | 93771 | 78693 |
| baby-maths entry | 154440 | 46999 | 40601 |
| baby-connect entry | 102456 | 30864 | 26540 |
| baby-sound entry | 102768 | 31829 | 27122 |
| baby-graphics entry | 119367 | 36832 | 30406 |
| core-only | 337331 | 93771 | 78693 |
| core+maths | 482535 | 137694 | 115968 |
| core+maths+connect | 579606 | 165623 | 138568 |
| core+maths+sound | 550304 | 157724 | 132179 |
| full suite | 762535 | 219728 | 181190 |

(Entry bundles include their shared/core dependencies; these are baseline 0.1 measurements, to be repeated after each accepted specialist port.)

## 8. Tested pins collected

| Lane | Pin | Status / receipt |
| --- | --- | --- |
| Baseline core | `97940851e41d95d380c350f68196e0b6664bdaec` | Remote `main` verified; build pass; 798/798 tests; bench exit 0. |
| Maths | `17c769d351b389925bb3046edddbe4be21b4068b` | Final tested head (remote verified; implementation `5aabf29c6da11c2bf01a68849f954821b83ae053` + receipt/docs): build pass, 702/702 tests (+16 gamut/callable tests), bench pass core footprint unchanged (raw 347220 / gzip 53030), validateLibraryEcosystem 0 errors. `BABY_MATHS_LIBRARY` (baby.maths@1) in `pureLibraries` = 16 callables with closed SimonType I/O + refusal probes (unknown/wrong-type/range/non-finite); no host-only ops; `MATHS_FAILURE_CODES` in `failures.ts` re-exported; no clock authority. Receipt docs/SIMON-02-MATHS-FINAL-RECEIPT.md. |
| Connect | `0f498677f44248c6fa2a7adf5414cf888137731b` | Tested: build pass, 618/618; supersedes `baf9954`/`b5c5447`/`ce5b6c3`. Owns `simon.connect.live-envelope.v1`, SharedClock, ParamRegistry; canonical fixture `tests/fixtures/live-envelope-v1-fixture.json` (19 envelopes, unchanged across baf9954..0f49867); `LiveEnvelopeSourceGate` (`stale_epoch | stale_seq | replay_or_reorder`). |
| Sound | `d93665f4889efa04c71ce2b86591d6270974d341` | Final tested pin (implementation `571464f` + receipt/evidence `d93665f`, remote verified); npm test 456/456, doctor ok, creative suite 5/5, Connect baf9954 interop 16 envelopes 0 invalid, 900s browser soak ok (0 invalid envelopes, 1 deadline miss max 3ms, mean 0.239ms p99 1ms); bench Host LOC 10015, core 9806 unchanged. Receipt docs/SIMON-SOUND-REPAIR-002-RECEIPT.md + docs/evidence/*. `BABY_SOUND_CONTRIBUTION.capabilities` now real REALTIME_CONTROL_MANIFEST (13 capabilities) with grant-refusal + accepted SIMON invocation evidence; no new top-level exports; no cross-branch runtime import (interop script only). |
| Graphics | `35b3a95e1fd662e498e562996fe6353145d46249` | Final pushed head (remote verified); tested implementation `8699186ab0e19aa92668dc65929d7fc016d6847e`: 588/588 pass, targeted live+contribution 20/20; peer-review addendum docs/baby/SIMON-02-GRAPHICS-PEER-REVIEW.md. Cross-checked vs Connect 0f49867 fixture (19 envelopes validate; liveEnvelopeValues -> sound.cutoff 0.75); epoch/sourceId adapter delta landed. Maths duplicates remain on branch; integration takes canonical maths. |

## 9. Residual blockers / next actions

- All four final tested pins collected: Maths `17c769d` (impl `5aabf29c`), Connect `0f49867`, Sound `d93665f` (impl `571464f`), Graphics `35b3a95` (impl `8699186`).
- **Lucy Wave 2 merge authorization** before any specialist head is merged/cherry-picked onto `integration/simon-0.2`; this prep only prepared the branch and baseline.
- On authorization: port order Maths→Connect→Sound→Graphics as own-delta rebases onto `97940851`, reconcile `package.json`, drop Graphics Maths duplicates, rerun full suite + qualification harness after each step, then independent review.
## 10. Reuse-audit seam: selected registration without loading all frameworks

Lucy reuse audit (`#8036095137`) noted `src/baby/registry.ts` statically imports all four framework contributions, so passing selected contributions alone does not prove unused frameworks are absent. Inventory confirmed:

- Baseline `src/baby/registry.ts` imports `BABY_{MATHS,CONNECT,SOUND,GRAPHICS}_CONTRIBUTION` for `ALL_BABY_CONTRIBUTIONS` and the default argument of `createIntegratedBabyEcosystem`.
- Minimal split applied on `integration/simon-0.2`:
  - new `src/baby/registration.ts` exports `registerBabyContributions` + `IntegratedBabyRegistry` and imports **no** framework contribution;
  - `src/baby/registry.ts` keeps `ALL_BABY_CONTRIBUTIONS` and `createIntegratedBabyEcosystem` unchanged in behaviour and re-exports the thin seam (backward compatible);
  - `package.json` adds additive export `"./baby/registration"`.
- Import-graph evidence (esbuild, baseline 0.1 tree + seam): `baby/registration` standalone bundle min 8374 B / gzip 3950 B / brotli 3308 B and contains 0 Baby framework inputs; registering only `BABY_MATHS_CONTRIBUTION` through the seam loads exactly `baby-maths` (min 168115 B / gzip 48349 B / brotli 41767 B) and no Connect/Sound/Graphics inputs. Existing `tests/baby_integration.test.ts` all-framework behaviour still passes.

This addresses the audit seam for future selected-package consumption; all-framework `./baby/registry` remains available for compatibility.

## 11. Peer assistance coordination state (one compact view)

| Owner | Asked / dependency | State |
| --- | --- | --- |
| Graphics `35b3a95` (tested `8699186`) | Review common discovery projection and actual frame adapter against Connect canonical fixture at `0f49867`; model `LiveEnvelopeSourceGate` outcomes; drop duplicate Maths copies. | Review complete: adapter delta landed (epoch/sourceId, highest-epoch filter, legacy+explicit mix refused; comparator + mute fixture checks pass); discovery descriptors enriched (118 functions, 117 refusal evidence, 10 executable examples). Maths duplicates remain on branch by design; integration must take canonical `baby/maths-001` final pin `17c769d` (impl `5aabf29c`) and run post-merge `git diff --quiet` on the 6 shared paths. |
| Connect `0f498677f44248c6fa2a7adf5414cf888137731b` | Canonical fixture path + contract delta supplied; catalogue projection source is `LIVE_CAPABILITY_MATRIX`, `ParamRegistry.discover()`, `describePatch` (Connect makes no registry writes). | Fixture confirmed; tested 618/618. |
| Maths `17c769d` (tested impl `5aabf29c`) | Material missing evidence: contribution pureLibraries/capability manifest; closed types, host-only exceptions, refusal probes, final pin. | Complete: build pass, 702/702 tests (+16 gamut/callable), bench pass core unchanged, validateLibraryEcosystem 0 errors. `BABY_MATHS_LIBRARY` (baby.maths@1) in `pureLibraries` = 16 callables (stats x6, curves, predicates x4, poisson, spring, gamut x3) with closed SimonType I/O, per-callable overlays, refusal probes L4-L5; no host-only ops (TS-API-only exceptions documented); `MATHS_FAILURE_CODES` single source `failures.ts` re-exported; no clock. Canonical ownership confirmed. |
| Sound `d93665f` (tested impl `571464f`) | Material missing evidence: theory/realtime manifest not automatically projected by contribution; add shared-catalogue/grant-refusal evidence and urgent release/panic under queue pressure/stale epoch/disconnect vs Connect fixture; final pin pending. | Complete: pin remote-verified; 456/456 tests, doctor ok, creative suite 5/5, Connect baf9954 interop ok (16 envelopes 0 invalid), 900s soak ok (0 invalid envelopes, 1 deadline miss max 3ms, mean 0.239ms p99 1ms). `BABY_SOUND_CONTRIBUTION.capabilities` = real REALTIME_CONTROL_MANIFEST (13 capabilities) with overlays; grant refusal + accepted check->plan->run proven. Integration must project central manifest and keep emergency all-notes-off path covered (unit-tested; not triggered in soak). No new top-level exports; no cross-branch runtime import. |

No Wave 2/main merge authorization; no specialist worktrees modified.
