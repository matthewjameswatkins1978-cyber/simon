# Completion receipt — SIMON-VISUAL-MATHS-001

## RESULT

**COMPLETE.** Mathematical research dossier, 21-mechanism catalogue, verified
SIMON v0.1.0 mathematics capability audit, deterministic reference experiments,
shared music/visual structure analysis, computational guidance for modest
hardware, prioritised extension recommendations and annotated bibliography
delivered under `research/mathematics/visual-maths/`.

## ARTIFACT LOCATIONS

Repository root `F:\Projects\simon-research-mathematics`:

- `research/mathematics/visual-maths/DOSSIER.md`
- `research/mathematics/visual-maths/CATALOGUE.md`
- `research/mathematics/visual-maths/AUDIT.md`
- `research/mathematics/visual-maths/EXPERIMENTS.md`
- `research/mathematics/visual-maths/RECOMMENDATIONS.md`
- `research/mathematics/visual-maths/COMPUTATIONAL.md`
- `research/mathematics/visual-maths/BIBLIOGRAPHY.md`
- `research/mathematics/visual-maths/README.md`
- `research/mathematics/visual-maths/prototypes/{harmonic,control,systems,study,bench}.mjs`
- `research/mathematics/visual-maths/prototypes/visual-maths.test.mjs`
- `research/mathematics/visual-maths/artifacts/{harmonic-study,control-study,systems-study,host-bench}.json`

## REVISION OR BRANCH IDENTITY

- Branch: `research/mathematics` (isolated; production/v0.1.0 untouched).
- Tested code/artifact revision: `4ebe0708cca05bd9056499a516ea3a1c4157a131`.
- Remote verified at ship of that revision: `origin/research/mathematics` =
  `4ebe0708cca05bd9056499a516ea3a1c4157a131`.
- This receipt is a dependent follow-up commit; remote verification of final
  head is reported by the mission's shipping step.
- Inspected release baseline: `v0.1.0` merge `9794085`.

## MATHEMATICAL DISCOVERIES / FINDINGS

1. Small shared foundation: **phase, lattice/index, local rewrite/evolution,
   accumulation/feedback, correspondence/interpolation**, with exact rational
   time and seeded randomness cross-cutting. Each medium projects shared state
   independently; no medium must drive another.
2. Continuous harmonic closure and discrete-grid closure are distinct. For
   integer frequencies `a,b`, common period is `2π/gcd(a,b)`; rational grid
   resolution must divide it. Detuning produces precession and is an expressive
   first-class control.
3. Controlled disorder is best formalised as bounded seeded perturbation
   (`x=c+A u`, `u∈[-1,1]`) or bounded cell rotation, with explicit quantisation
   and omission. One hash mechanism covers multiple visual/event fields.
4. Point-map feedback is stable exactly when `decay*scale < 1`, with closed-form
   fixed point `(I-dsR)^{-1}(translation+input)`. Raster feedback is a different
   operator and must be treated host-side with resampling/stability evidence.
5. Morphing needs correspondence first: arc-length resampling yields equal
   motion distribution and well-defined tweening for unequal contours.
6. L-systems, CA and Gray–Scott share "bounded local state transition" but have
   sharply different cost/realtime profiles; only small authored L-systems/grids
   suit pure library logic, while live raster feedback/CA/RD belongs in a
   persistent host capability.

## EXPERIMENTAL EVIDENCE (actually run on code revision 4ebe070)

- `node research/mathematics/visual-maths/prototypes/study.mjs` regenerated all
  three deterministic study artifacts.
- `node --test research/mathematics/visual-maths/prototypes/visual-maths.test.mjs`
  → **18 pass, 0 fail** (~162 ms). Covers harmonic period/closure/detune,
  shared projections, hash bounds/quantisation, dihedral orbit, palette wrap,
  feedback fixed point/divergence refusal, arc-length polyline/closed resample,
  morph endpoints/blend, Fibonacci/substitution L-system, exact turtle square,
  Life blinker/block/boundary, Gray–Scott fixed point/seed determinism, and
  byte-for-byte artifact reproducibility.
- `node research/mathematics/visual-maths/prototypes/bench.mjs` →
  `artifacts/host-bench.json` (Node v24.22.3, Windows x64, Ryzen 9 3900X).
  Representative observed host timings: hash jitter 4.5 ns/sample; Life 3.6
  ns/cell; Gray–Scott 41.8 ns/cell; morph 340 ns/point; feedback 86 ns/step.
  These are host-only; **no Raspberry Pi/browser/GPU performance claim**.

## EXISTING SIMON CAPABILITIES (verified read-only at v0.1.0)

- Core: trig/arithmetic, map/filter/fold/scan/range/zip, exact rational `rat`,
  Euclidean combinator, no general recursion/mutation.
- `std.math`: exact closed-form `osc_bake/step/velocity/renorm`, symplectic
  Euler/Verlet, `sum_compensated`, `lerp/mod/atan2`.
- `std.rand`: seeded Mulberry32 `next/int`, coordinate `hash`, 1D/2D
  low-discrepancy sequences.
- `std.time` + `std.pattern`: exact rational onsets/windows, rotate/reverse/
  invert/transpose/Euclid/stack/canon/track/arrange.
- `std.gfx`: 2×3 affine matrices, turtle path, Bézier points/adaptive path,
  HSL hex, circle/box SDF + smooth min, exact EDT mask/sample.
- `std.scene`: declarative bounded element scene (no pixel/frame feedback).
- Baby Maths: damped oscillator trajectories/control signals, LFO/ADSR/jitter/
  damped controls, seeded uniform/normal sampling, low-discrepancy field
  sampling, stateless field trees/SSA tape/forward dual gradients/fit, vector/
  matrix/complex/FFT/filter utilities.

## RECOMMENDED PRIMITIVES / EXTENSIONS

- **No new primitives:** Lissajous/rotor bank, bounded jitter, palette cycling,
  dihedral symmetry, point feedback, choreography and rhythm are short
  compositions over v0.1.0. Do not enlarge the kernel for them.
- **P1 small pure-library ops:** `gfx.resample_path` (arc-length resampling/
  matching for morph and distributed motion) and bounded `seq.rewrite` (parallel
  symbol substitution bridging to existing `gfx.turtle_path`).
- **P2 investigate architecturally:** host-owned persistent raster/lattice
  capability for live feedback/CA/RD; no production change now.
- **P2 optional:** perceptual OKLab/OKLCH helper only if Graphics' colour study
  demonstrates HSL is insufficient.
- **P3:** actual Raspberry Pi/display performance qualification before live
  real-time claims. Rejected/deferred: dedicated CA/RD kernel APIs, full
  L-system/IFS/3D engine, recurrence-solving solver, extra oscillator/CORDIC/GA.

## COMPUTATIONAL CONSIDERATIONS

Complexity and stability table plus host measurements are in `COMPUTATIONAL.md`.
Key limits: `|decay*scale|<1` for point feedback; L-system iteration/output caps;
explicit 5-point Gray–Scott stability `D·dt≤0.25`; raster GA/RD cost scales
`O(W·H)` per generation and should use typed arrays/host loops; seeded integer
hashes and exact rational time preserve determinism; 128×128 RD at 30 fps needs
491,520 cell updates/s before rendering and is untested on Pi. Graceful
degradation: freeze last stable state, reduce grid/sample counts, preserve
timing precision.

## INTERCOM COORDINATION OUTCOME

- Graphics peer identified: `01a2932c-a921` (`F:\Projects\simon-research-graphics`,
  SIMON-VISUAL-RESEARCH-001).
- Established complementary split via Intercom CLI: Maths owns mathematical
  reconstruction, v0.1 mathematical audit, reference oracles/seeds and
  recommendations under `research/mathematics/visual-maths/`; Graphics owns
  historical archaeology, graphics audit, visual rendering/studies and synthesis
  under `research/graphics/lost-languages/`.
- Received Graphics' mission contract and eight priority historical mechanisms;
  supplied reference math/oracles for all eight.
- Graphics acknowledged milestone: accepted the audit conclusion (no dedicated
  Lissajous/rotor/jitter/palette primitives; two small pure ops; raster
  feedback/CA/RD host-owned) and is rendering eight original visual studies,
  including an LFSR/Galois-field shared-law study. No joint file ownership was
  taken; Maths rendered no images and wrote nothing in Graphics' checkout.
- Message IDs: `0f13ef6b-f5ab-41a9-a2c2-275a63a3e438` (Maths split/ack),
  `e4219925-a038-4e2f-9a91-b83ead950757` (Graphics contract/scope),
  `af444981-abd3-4642-b409-73d22013e672` (Graphics priorities),
  `aafc1a93-a14e-4f3b-b7f1-9bb65cb66e59` (Maths milestone/audit summary),
  `f0a173db-ff0f-463a-94d8-6eac58696361` (Graphics alignment/synthesis status).
- Native Intercom tool calls initially omitted the message field and delivered
  nothing; reconciliation: used the installed pi-intercom CLI against the same
  broker, which returned `delivered:true` for every sent message.

## UNRESOLVED QUESTIONS / LIMITATIONS

- Graphics final synthesis and artistic assessment not yet delivered at this
  receipt; they own the consolidated visual dossier.
- Full Kawaguchi 1982 paper, Molnár 1975 paper and Sýkora 1970 paper were not
  retrieved in full; bibliography marks metadata/secondary evidence limits.
- Lantern Keeper live context unavailable (no registered tool; stale mirror
  113643 min > 1440 min); repository/Git truth used; significant findings are
  preserved in these durable artifacts, not claimed saved to Lantern.
- No Raspberry Pi, browser or GPU timing was performed.
- Archival video-feedback/oscillographic hardware history left to Graphics;
  mathematical point-map model is not claimed identical to raster feedback.
- Whether Graphics wants rendered joint studies from `artifacts/*.json` remains
  open; no joint path ownership assigned.

## HUMAN ATTENTION

None required for this research scope. No architectural or production change
was made or approved; recommended extensions are proposals for later decision.
