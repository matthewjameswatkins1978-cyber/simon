# SIMON-005 — Research Integration Register & Proposed Commissions

**Date:** 2026-12-17  
**Branch:** `simon-005/pattern-language`  
**Main Branch:** Untouched at `8e17c51fe07ce7e2bd64d1785ea44238e366b12a` (no merge before Lucy's independent acceptance)  
**Research Worktrees Preserved Untouched:**
- `F:\Projects\simon-research-logic` (`research/logic` `6c39b63ac0371b3aecbe5c9a9d8b31c068103bc2`, updated to `bba9380` for `heldout3-exact-pattern-variation` oracle correction)
- `F:\Projects\simon-research-mathematics` (`research/mathematics` `780b60d74ae5b2e71fa93e4cf090edea1f96c4e3b` / `780b60d`)
- `F:\Projects\simon-research-graphics` (`research/graphics` `d8f819408a2ac560602c8f64527f89924235d9d0`)
- `F:\Projects\simon-research-music` (`research/music` `adcb033725776545eb703c08c5bdd86238a20b62`)

---

## 1. Research Integration Disposition Register

Dispositions: **Adopted** · **Already implemented** · **Adapted** · **Deferred** · **Rejected**

### 1.1 Logic Lane (`research/logic`, Rounds 1–3 — DeepSeek V4.1 Flash)

| Round | Proposal / Mechanism | Disposition | Reasoning & Implementation Evidence |
|---|---|---|---|
| R1 | Canonical typed core IR + one canonical formatter + revision-bound `patchNode` | **Already implemented** | Core spine in `src/core/parser.ts`, `src/core/checker.ts`, `src/core/format.ts`, `src/core/inspect.ts`. |
| R1 | Bidirectional typing + expected-type propagation into typed holes + machine-actionable diagnostics | **Adopted** | Already foundational; Round 3 defect fixed in `src/core/checker.ts` so `TimedExpr` (`@`), `hold()`, and `\|> hold()` propagate `expected.fields.value` into `?hole` (`?v @ 1/4r` now infers `num`). |
| R1 | Immutable action values + host-owned fail-closed validation; no multi-shot continuations in core | **Already implemented** | Preserved in `src/core/eval.ts` and `src/host/runner.ts`. |
| R1 | Checked structural/lexicographic self-recursion (while keeping fuel mandatory) | **Deferred** | Current bounded workloads (`W1`–`W6`, Simon-P motifs) are served by sequence combinators + `range`; structural recursion remains a clean future extension once totality/base-case rules are specified. |
| R1 | Rank-polymorphic homogeneous arrays | **Deferred** | List combinators (`map`, `zip_with`, `scan`, `interleave`) + `std.pattern` cover current cross-media needs without array-shape runtime machinery. |
| R1 | S-expression-only surface / JSON-AST-only surface / glyph-golf / user macros | **Rejected** | Readable canonical Simon-P syntax lowers to the shared core IR; custom glyph alphabets and unhygienic macro towers hurt human/AI readability and patch locality. |
| R2 | F01 pipeline hygiene (no synthetic `__pipe_` bindings, preserve LHS spans/scopes) & F02 precedence-aware formatting | **Already implemented** | Previously repaired in `simon-004`; regression-verified in `tests/repair_f01_f05.test.ts` and Round 3 oracle (`83/83`). |
| R2–R3 | Stage 0 Unicode lone-surrogate rejection across lexer, data boundaries, and IR | **Already implemented** | Closed in `73131a2`; all 10 Round 3 Unicode fixtures pass. |
| R2–R3 | Native Simon-P syntax (`=`, `..`, `1/4r`, `@`, `rat`, `hold`) + 55 proposal fixtures + precedence | **Adopted** | Implemented in `src/core/` (`657b502`). Round 3 blanket `TIMED_BOOLEAN_REQUIRES_PARENS` defect fixed in `src/core/checker.ts` so legal timed-record equality (`1 @ 1/4r == 1 @ 1/4r`, `(a > b) @ 1/4r == (a > b) @ 1/4r`) passes while mistyped `a > b @ 1/4r` and `a == b @ 1/4r` remain rejected. |
| R2–R3 | 24-task repair & 19-task held-out eval corpus | **Adopted (harness)** | Integrated into `benchmarks/eval_tasks.ts`; live model trials await Matthew's authorization (`no paid model calls`). |

### 1.2 Mathematics Lane (`research/mathematics`, Rounds 1–2 — Meta Wonder)

| Round | Proposal / Mechanism | Disposition | Reasoning & Implementation Evidence |
|---|---|---|---|
| R1 | Pattern algebra (`euclidean`, `rotate`, `reverse`, `interleave`) | **Already implemented** | Built-ins in `src/core/builtins.ts` and `src/stdlib/pattern.ts`. |
| R1 | Seeded deterministic PRNG (`rand.next`, `rand.int`, `rand.hash`) | **Already implemented** | `src/stdlib/rand.ts` (Mulberry32 + 32-bit integer hash with safe-int span guards). |
| R1 | Named symplectic integrators (`symplecticEuler`, `velocityVerlet`) | **Adopted** | Added `math.step_symplectic_euler` and `math.step_verlet_harmonic` to `src/stdlib/math.ts` with finite/`-0` guards and energy-conservation tests in `tests/stdlib.test.ts`. |
| R1 | Pure scalar SDF shape algebra (`sd_circle`, `sd_box`, `smin`) | **Adopted** | Added `gfx.sd_circle`, `gfx.sd_box`, and `gfx.smin` to `src/stdlib/gfx.ts` with domain guards (`r >= 0`, `hx/hy >= 0`, `k > 0`) and tests in `tests/stdlib.test.ts`. |
| R1 | Forward AD via dual numbers (`{ v, d }`) & 2D GA rotors (`{ s, xy }`) | **Deferred** | Low LOC, but no active workload requires live slider derivatives or Cl(2,0) multivectors yet; 2×3 affine matrices already serve SVG interop. |
| R1 | Full 3D GA, reverse-mode AD tapes, SAT/SMT solvers, posits, ambient RNG | **Rejected** | Conflicts with tiny, bounded, deterministic, zero-dependency kernel principles. |
| R2 | Bounded safe-int rational `{ n, d }` arithmetic, cross-cancellation, conservative `SAFE_INTEGER_OVERFLOW`, `ratToTicks` | **Adopted** | Core `src/core/rational.ts` + `src/stdlib/time.ts`; updated `time.cmp`/`time.eq`/`time.to_ticks`/`time.in_window` to pass `ctx.burnFuel(1)` into `assertCanonicalRat` for uniform gcd-loop metering. |
| R2 | Numeric domain guards (`\|theta\| <= 2^26` -> `ANGLE_OUT_OF_DOMAIN`, finite/safe recursive PureLibrary validation) | **Already implemented** | Enforced in `src/stdlib/gfx.ts` and `src/core/eval.ts`; verified by 4,000-pair BigInt differential oracle in `tests/pattern_stdlib.test.ts`. |
| R2 | Optional host BigInt fallback capability | **Deferred** | Bounded pattern durations fit comfortably in 53-bit safe integers. |

### 1.3 Graphics Lane (`research/graphics`, Rounds 1–3 — Mimo V2.6 Pro)

| Round | Proposal / Mechanism | Disposition | Reasoning & Implementation Evidence |
|---|---|---|---|
| R1 | Path/segment records, 2×3 affine transforms, cubic Bézier sampling | **Already implemented** | `src/stdlib/gfx.ts` (`gfx.mat_*`, `gfx.turtle_path`, `gfx.bezier_pts`). |
| R1 | OKLCH colour, L-systems, 17 wallpaper groups, field expression trees | **Deferred** | Deferred beyond bounded SVG/animation essentials; `gfx.sd_circle`/`sd_box`/`smin` now lay the scalar foundation for future field trees. |
| R1 | Full 3D engine/scene graph, raw SVG strings in core, neural/diffvg rendering, Cassowary solver | **Rejected** | Violates boundedness, safety, or zero-dependency invariants. |
| R2 | Single authoritative `.simon` source driving graphics, music, and animation; unconfounded transforms; zero-hit policy; fail-closed `#rrggbb` SVG cap | **Already implemented** | Enforced in `src/host/exhibit-capabilities.ts` and `examples/exhibit_*.simon`. |
| R3 | **Finite shared clock** (`shared-clock.js`) | **Adapted** | Re-implemented in TypeScript as `exhibit/lib/shared-clock.ts` reusing `src/core/rational.ts` (`makeRat`, `cmpRat`, `assertPositiveRat`) instead of duplicating `timed.js`. |
| R3 | **Safe DOM** (`safe-dom.js`) | **Adapted** | Implemented as `exhibit/lib/safe-dom.ts` with preflight validation, `#rrggbb`/`none` allowlist, attribute allowlists, inert `createTextNode`, zero `innerHTML`, plus validated `actionIndex` (`data-action-index`) for span linking. |
| R3 | **Bounded worker runner** (`bounded-runner.js`) | **Adapted** | Implemented as `exhibit/lib/bounded-runner.ts` and wired into `exhibit/demo.ts` + `exhibit/worker.ts` (single in-flight, timeout/cancel termination, bounded plain-data check). |
| R3 | **Audio opt-in gate** (`audio-gate.js`) | **Adapted** | Implemented as `exhibit/lib/audio-gate.ts` and wired into `exhibit/demo.ts` with `#audio-opt-in` unchecked (muted) by default, requiring `event.isTrusted === true` and enforcing per-tick/session note caps. |
| R3 | **Debounced generation-safe edit session** (`edit-session.js`) | **Adapted** | Implemented as `exhibit/lib/edit-session.ts` and wired into `exhibit/demo.ts` with `#cancel-btn` support. |
| R3 | **Accessible independent embed** (`embed.js`) & Timeline Ribbon view | **Adapted** | `exhibit/lib/embed.ts` provides reusable accessible embeds (`role="group"`, `aria-live`, keyboard, `prefers-reduced-motion`, idempotent `dispose()`). `exhibit/demo.ts` renders both `#svg-stage` and `#timeline-ribbon` from one shared clock. |
| R3 | **Source-to-output span highlighting** (`withMiniLocation` concept) | **Adopted** | Added optional `sourceSpan` to `ActionValue` and `actionSpans` to `PlanSuccess` (`src/core/types.ts`, `src/core/eval.ts`); wired bidirectional playhead/hover/cursor highlighting in `exhibit/demo.ts` without changing the language grammar. |

### 1.4 Music Lane (`research/music`, Rounds 1–2 — Muse Ember 1.1)

| Round | Proposal / Mechanism | Disposition | Reasoning & Implementation Evidence |
|---|---|---|---|
| R1–R2 | Integer pitch step + explicit tuning context (no default 12-EDO), `wrap_step`, `cents_of`, `just_ratio`, `degree_of_step` | **Already implemented + Extended** | `src/stdlib/music.ts` already had explicit tunings; added `music.cents_of_edo` and `music.step_to_hz_edo` for arbitrary positive `octave_steps`. |
| R2 | Closed `Segment` / `TimedEvent` records, `pattern.note`, `pattern.rest`, `pattern.onsets` (with negative pickups), `pattern.euclid`, `pattern.query_window`, `pattern.stack` | **Already implemented** | `src/stdlib/pattern.ts` (`8cedd75`). |
| R2 | Additional pure pattern verbs: `withPitches`, augmentation/diminution, `canon` | **Adopted** | Added `pattern.with_pitches`, `pattern.scale_time`, and `pattern.canon` to `src/stdlib/pattern.ts` with exact rational arithmetic, fuel metering, and `maxListLength` caps. |
| R1–R2 | PLR / neo-Riemannian triads, pc-set Forte classification, exact voice-leading assignment, Fretpress | **Deferred** | Scoped out of core/stdlib pending a dedicated harmonic-analysis or multi-voice counterpoint workload. |
| R1 | Copying TidalCycles (GPL-3.0) or Strudel (AGPL-3.0) code; float musical time; magic rest sentinels | **Rejected** | License incompatibility and semantic hazards (float drift, sentinel collision with negative steps). |

---

## 2. Proposed Research Commissions for Lucy

Below are four focused research questions where independent experimentation by the Pi agents would materially unblock or strengthen Simon's next phase. None manufacture busywork; each targets an open architectural or creative gap observed during integration.

### Commission 1 — Exact Lookahead Audio-Visual Synchronization Scheduler
- **Research question:** How can a finite, pre-synthesized Web Audio lookahead scheduler (`AudioContext.currentTime` + bounded lookahead window) share the same exact-rational clock contract as `shared-clock.ts` so audio note onsets and SVG/animation frames achieve sub-10ms synchronization without unbounded background timers or losing deterministic `tick(hostMs)` testability?
- **Recommended agent:** **Mimo V2.6 Pro** (Graphics/Interaction) — optionally paired with **Muse Ember 1.1** for musical timing jitter tolerance.
- **Why it matters to Simon:** Round 3 explicitly flagged that per-tick `requestAnimationFrame` audio scheduling is only approximate (`Audio listening and interactive feel pending; approximate per-tick audio scheduling not exact audible sync`).
- **Expected deliverable:** A dependency-free `lookahead-scheduler.ts` prototype + deterministic fake-`AudioContext` clock test suite demonstrating exact rational-to-audio-time scheduling, pause/resume/seek resync, and zero leaked nodes on `stop()`.
- **Priority & dependencies:** High. Independent of core language changes; builds directly on `exhibit/lib/shared-clock.ts` and `exhibit/lib/audio-gate.ts`.

### Commission 2 — Checked Structural Recursion with Total Base-Case Verification
- **Research question:** What is the minimal syntactic and type-checker extension to Simon-P that permits self-recursive functions over bounded integers (`n - 1` with `n <= 0` base guard) or finite lists (`tail`/structural subterm) with static termination + totality verification, while keeping fuel metering mandatory and `describe()` under 1,500 tokens?
- **Recommended agent:** **DeepSeek V4.1 Flash** (Logic/Verification).
- **Why it matters to Simon:** L-systems, fractal geometry (Mimo R1), and recursive counterpoint/tree structures are currently awkward or unexpressive with flat `fold`/`scan` alone.
- **Expected deliverable:** An executable checker prototype + 20+ positive/negative conformance fixtures (including `fib(18)` fuel-exhaustion vs termination separation) and `describe()` token budget measurement.
- **Priority & dependencies:** Medium. Can proceed independently on `research/logic` without blocking current `simon-005` acceptance.

### Commission 3 — Pure Field Expression Trees (`eval_field`) Across Graphics and Music
- **Research question:** Can a single bounded, non-recursive algebraic tree representation (`{ kind: "circle" | "box" | "smin" | "repeat" | ... }`) unify 2D SDF graphics rendering (host-edge rasterization or adaptive contour extraction) and musical control envelopes/modulators under one `std.field` pure library without closures?
- **Recommended agent:** **Meta Wonder** (Mathematics) — interdisciplinary bridge between Graphics R1 Tier C #9 and Music envelopes.
- **Why it matters to Simon:** Simon now has scalar `gfx.sd_circle`, `gfx.sd_box`, and `gfx.smin`, but evaluating them over grids or curves currently requires per-pixel/per-sample calls. A data-shaped field tree lets Simon programs emit compact scene/envelope descriptors that hosts evaluate at high speed.
- **Expected deliverable:** A bounded tree schema, fuel/depth-capped evaluator prototype, and differential tests comparing tree evaluation against direct scalar SDF/envelope formulas.
- **Priority & dependencies:** Medium. Independent; informs `SIMON-006` stdlib design.

### Commission 4 — Scale-Aware Voice Leading & Metric Accent Grammar over `Segment` Patterns
- **Research question:** Given `std.pattern` (`Segment` with `{ kind: "note" | "rest", step, value }`) and `std.music` (arbitrary `N`-EDO and `just-5limit`), what minimal pure-function combinators express metric accentuation (`value` velocity curves over rational beat positions) and bounded N-voice counterpoint/voice-leading without hardcoding 12-EDO or exceeding `maxFuel`?
- **Recommended agent:** **Muse Ember 1.1** (Music).
- **Why it matters to Simon:** Current `exhibit_simon_p_motif.simon` and `exhibit_polyrhythm_3_4.simon` use uniform `value: 1` velocity on Euclidean hits. Expressive phrasing requires metric/dynamic shaping and polyphonic voice-leading primitives that work in 12/19/31-EDO alike.
- **Expected deliverable:** Executable `.mjs` / `.simon` prototype with fuel-cost measurements and 8+ property fixtures verifying invariance under transposition, tuning change, and rational time scaling.
- **Priority & dependencies:** Low–Medium. Independent; builds on `src/stdlib/pattern.ts` and `src/stdlib/music.ts`.

---

## 3. Observed Verification Evidence

- **`npm test`:** **79 / 79** tests passing (`0` failed, `0` skipped), including:
  - Round 3 typed-hole (`?v @ 1/4r`, `hold(?v, 1/4r)`, `?v |> hold(1/4r)`) and timed-record equality (`1 @ 1/4r == 1 @ 1/4r`) regressions in `tests/simon_p.test.ts`
  - New `std.pattern`, `std.music`, `std.math`, and `std.gfx` tests in `tests/pattern_stdlib.test.ts` and `tests/stdlib.test.ts`
  - New playground mechanism and `actionSpans` tests in `tests/playground_mechanisms.test.ts`
- **Logic Round 3 Oracle (`research/logic/round3/run.mjs --strict`, `bba9380`):**
  - **83 / 83** actual fixtures passed (`0` failed), **2 / 2** patch protocol checks, **55 / 55** proposal actual checks, **10 / 10** matched pairs, **19 / 19** held-out SUT (`0` failed, exit code `0`).
- **`node scripts/build-exhibit.mjs`:** Rebuilt `exhibit/demo.bundle.js`, `exhibit/worker.bundle.js`, `exhibit/evidence/motif_base.svg`, and `exhibit/evidence/motif_transformed.svg` cleanly.
- **`npm run bench`:**
  - Zero runtime dependencies in `package.json`.
  - Full `describe()` with `REFERENCE_MANIFEST`: **1,216 o200k / 1,210 cl100k tokens** (3,618 chars, within `< 1500` budget).
  - Modular browser bundles (esbuild gzip): `runtime` 21,731 B, `runtimeHost` 23,283 B, `core` 25,291 B, `coreHost` 26,792 B, `stdlibAll` 9,231 B, `batteriesIncluded` 29,008 B.
