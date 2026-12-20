# RECEIPT — SIMON-VISUAL-RESEARCH-001 · The Lost Languages of Computer Art

**Result:** COMPLETE research collection delivered on `research/graphics`
(`F:\Projects\simon-research-graphics`), baseline SIMON v0.1.0 (`9794085`).
No production implementation, release baseline, `main`, or licensing file was
modified. Research is independent creative/technical study; no Toolglass
article was published; no external artists/organisations were contacted; no
hardware was purchased or designed; no production dependencies were added.

**Branch / revision identity**
- Branch: `research/graphics` (based on prior lane head `d654d40`)
- Tested revision: `32ef22516853cbef4174182be0821e22e78e8cb2` (clean tree; all
  deliverable files + evidence committed, push-verified to
  `origin/research/graphics`)
- Final commit: this receipt commit (pushed/verified; see Studio completion
  state for remote SHA)
- Baseline audited: SIMON v0.1.0 release merge `9794085` (read-only)

## ARTIFACT LOCATIONS

All under `research/graphics/lost-languages/`:

- `README.md` — entry point, deliverable map, headline findings, reproduce
- `DOSSIER.md` — Workstream 1/2 historical & technical dossier with evidence labels
- `TECHNIQUES.md` — 19-mechanism mathematical/technical catalogue (9 questions each)
- `SIMON-AUDIT.md` — Workstream 3 v0.1.0 capability inventory + A–F gap analysis
- `ORCHESTRATION.md` — Workstream 4 visual orchestration architecture
- `INSTRUMENT.md` — Workstream 6 portable instrument/performance implications
- `EXPERIMENTS.md` — Workstream 5 eight studies: mechanisms, commands, evidence, limits
- `RECOMMENDATIONS.md` — prioritised opportunities, extensions, rejects, roadmap
- `BIBLIOGRAPHY.md` — annotated sources, inaccessible sources, further leads
- `experiments/lib/lost.js`, `lost.test.js` — zero-dep deterministic mechanism library + tests
- `experiments/generate.mjs` — reproducible generator for all 8 studies
- `experiments/simon/harmonic_orbit_probe.simon` — v0.1.0 runtime probe
- `experiments/evidence/` — 8 original studies as SVG + PNG, 2 JSON data
  artifacts, `measurements.json`, `simon-check.json`, `simon-plan.json`

## OBSERVED CHECKS (this session, committed revision)

| Check | Observed |
|---|---|
| `node --test research/graphics/lost-languages/experiments/lib/lost.test.js` | **11/11 pass** (~118 ms) on clean tested tree `32ef225…` |
| `node research/graphics/lost-languages/experiments/generate.mjs` | Generated 8 studies; **byte-identical regeneration** of 14 SVG/JSON/PNG-frame files verified pre-commit; **clean tree after run** on `32ef225…` |
| Study 01 mathematical closure | max harmonic orbit closure `1.71e-15`; Lissajous 3:2 closure `8.27e-16` |
| Study 02 growth bounds | L-system 512 segments / 1561 chars; growth 900 segments (budget cap) |
| Study 03 bounded disorder | max observed displacement `11.59 px` ≤ configured `12 px` |
| Study 05 feedback | 200×150 × 180 frames; final max `0.8646`, mean `0.00861`; deterministic recurrence test passes |
| Study 08 LFSR | 8-bit taps `0xB8`: period **255**, 255 distinct states |
| SVG→PNG visual render | all 8 studies rendered via headless Edge and visually inspected (fixes applied for growth placement, lattice placement, note bounds, exposure) |
| SIMON v0.1.0 probe | `check --std` valid `sha256:79b0e382…`; `plan --event render` `ok:true`, 8 deterministic circles, same revision |
| Source identity of audited code | `git diff --stat f612b65 origin/main -- src tests package.json` empty (built `F:\Projects\simon` matches `origin/main` `9794085` for audited paths) |

No Pi/GPU/projector performance measurements were made; no hardware claim is
present. Visual judgement is not claimed as a metric.

## KEY DISCOVERIES

1. **British pseudo-CGI was often hand-made:** *The Hitchhiker's Guide to the
   Galaxy* (1981) guide graphics were hand-drawn lith film/acetate with lighting
   gels and multi-exposure (Rod Lord/Pearce Studios), explicitly **not computer
   generated**; *Terrahawks* titles used hand-drawn cel animation imitating CGI;
   *Knightmare* combined David Rowe hand-painted backdrops with chromakey and a
   Spaceward Supernova computer. Constraint/craft produced a lasting visual
   language.
2. **Correction to a common claim:** James Whitney's *Yantra* (1950–57) was
   hand-drawn dot stencils/optical printing, not made on John's analogue
   computer (CVM errata).
3. **Shared generative law:** Vladimir Bonačić's Zagreb Galois-field dynamic
   objects (1969–71) drove 1,024-pixel light fields from Galois-field generators
   and coupled generators to 64 sound oscillators (1,048,576 patterns; 6 s–24
   days). He preferred observable pseudo-random mathematical law over true
   randomness. This inspired original Study 08 (8-bit maximal LFSR period 255
   driving both an image lattice and a note sequence) — the clearest
   unanticipated creative possibility: the same finite-field state stream is
   both image and score, without audio-visualisation.
4. **SIMON v0.1.0 is already rich:** `std.gfx` (16), `std.scene` (15),
   `std.math` (12 incl. exact oscillator cells), `std.time` (8 rational ops),
   `std.rand` (5 deterministic primitives incl. low-discrepancy),
   `std.pattern` (17 incl. canon/euclid/arrange), `std.music` (14),
   `baby.graphics` **81 functions** (52 recipes across ink/press/pigment/pixel/
   optics/field/vector/geometry/pages + colour/noise/imperfection/SVG/animation/
   analysis), and `baby.maths` bounded field trees with forward-dual gradients.
   Most historical mechanisms are compositions, not missing primitives.
5. **Genuine gap is host raster state:** feedback/accumulation, indexed-LUT
   palette cycling on pixels, and scanline displacement need a host-owned
   bounded persistent buffer; they should not enter the pure kernel.
6. **Two small pure extensions only** (agreed independently with the parallel
   maths lane `research/mathematics/visual-maths/`, head `6890993…`):
   `gfx.resample_path` (arclength morph/motion) and bounded `seq.rewrite` →
   `turtle_path`; optional tiny finite-field/LFSR step.
7. **Dependency missing:** Toolglass
   `Before-Computers-Learned-to-Look-Real-Research-Dossier.md` was not located
   locally/Google Drive; Lantern Keeper unavailable (no registered context tool;
   stale mirror 113647 min). Research continued independently; no duplication
   of that dossier is claimed.

## EXPERIMENTAL EVIDENCE

Original, reproducible studies in `experiments/evidence/` (all original
compositions inspired by documented principles; no artist work copied):

01 Harmonic Machinery (Whitney/Lissajous harmonic orbit; SVG/PNG) ·
02 The Electronic Garden (L-system + bounded seeded growth; SVG/PNG) ·
03 Controlled Disorder (bounded stochastic lattice gradient; SVG/PNG) ·
04 Chromatic Counterpoint (independent 3-cycle geometry / 2-cycle colour on
shared beat with Euclid ruler; SVG/PNG) ·
05 The Persistent Image (raster affine feedback/accumulation, 3 frames + contact
sheet; PNG/SVG) ·
06 Invisible Choreography (4 performers on integer Lissajous ratios + onset
scores; SVG/PNG + JSON) ·
07 Painted Mathematics (900 seeded translucent pigment strokes + exact
epitrochoid/plotter geometry; SVG/PNG) ·
08 Galois Counterpoint (LFSR-8 shared image+note law; SVG/PNG + JSON) ·
plus `measurements.json` and SIMON v0.1.0 probe evidence.

## EXISTING CAPABILITIES (v0.1.0)

Affine 2×3 transforms/inverse; pure turtle path fold; adaptive cubic Bézier
flattening; 2D SDF primitives + smooth min; exact squared Euclidean distance
transform; rational time/windows; deterministic hash/Mulberry32/low-discrepancy;
exact damped oscillator bake/step/renorm + Verlet/symplectic steppers; pattern
onsets/rotate/reverse/transpose/invert/euclid/stack/canon/arrange/track;
OKLab/OKLCH colour/mix/harmony/contrast; seeded noise, jitter, paper grain,
misregistration, line-weight profile; ink/press/pigment/pixel/optics/field/
vector/geometry recipes; wallpaper p4m/p6m, L-system, DLA, phyllotaxis, flow,
golden spiral, axonometric 3D; deterministic SVG export + scene stats;
beat/frame keyframes, track sampling, event fold, transform baking; Artificial
Eyes analysis; bounded pure-TS PNG previews; hierarchical field expression
trees in `baby.maths`. Hook for host actions: `gfx.segment`, `music.tone`,
`anim.keyframe`.

## RECOMMENDED EXTENSIONS (not commitments)

- **Immediate (existing SIMON):** harmonic machinery examples; plotter/controlled
  disorder compositions; L-system/print/symmetry recipes; OKLCH palette-as-data
  with list rotation; rational time + pattern canon/euclid for visual-micro
  counterpoint; hybrid ink/press/pigment/pixel media; score/JSON export for
  lighting/movement; make underexplored historical ideas discoverable as
  examples/docs rather than keywords.
- **Small pure ops:** `gfx.resample_path` (arclength sampling for morph/motion);
  bounded `seq.rewrite` bridging to `std.gfx.turtle_path`; optional tiny
  finite-field/LFSR step (`math.lfsr_step` or similar). Acceptance evidence
  specified in `RECOMMENDATIONS.md` §2.
- **Longer-term host research:** bounded persistent raster buffer (feedback/
  accumulation/displacement), indexed palette-LUT cycling, performance/controller
  host adapter for portable instrument with deterministic beat sampling and
  graceful degradation, host-side RD/CA synthesis, physical/spatial instruction
  adapters. Roadmap phases 0–4 in `RECOMMENDATIONS.md` §5.

## REJECTED OR DEFERRED IDEAS

Rejected: dedicated Lissajous/harmonic/rotor/jitter/palette/point-feedback
primitives (short compositions); per-artist/per-era effect libraries; a unified
forced "visual music" object or primary audio-visualisation mapping; full 3D
engine/scene graph in core; real-time feedback/CA/RD inside pure kernel;
raster-only/raw pixel buffers as kernel values; ambient randomness; in-core
differentiable/neural renderer; copying artist compositions; taxonomy-for-its-own
sake. Deferred: constraint solver/layout engine; host RD/CA and image-asset
capabilities pending Phase 2–4 evidence.

## UNRESOLVED QUESTIONS / LEADS

- Locate Toolglass `Before-Computers-Learned-to-Look-Real-Research-Dossier.md`
  and reconcile overlap; make accessible to Pip for possible Toolglass editorial
  use (no publication approval assumed or requested).
- Primary technical papers still to read for exact formulas/dates: Laposky
  *Leonardo* paper; Whitney *Digital Harmony*; Kawaguchi SIGGRAPH 1982; Bonačić
  *Bit international*/Museum of Contemporary Art Zagreb archives; Knowlton
  EXPLOR UD24; CTG Japanese catalogue/programs; Cordeiro MFA Shanken PDF
  (fetch timed out); Rutt/Etra scan-processor manuals; Quantel DPB-7001 service
  docs.
- Deeper archival confirmation for Edward Zajec, Digital Pictures internal
  systems, Analívia Cordeiro notation details, British TV production credits.
- Open maths-lane questions affecting future work: need/priority of arclength
  resampling, HSL legacy vs perceptual colour guidance, whether to render their
  JSON study artifacts; no Pi/GPU performance measurement yet.
- Optional small pure primitive choices (LFSR step) await product judgement.

## HUMAN ATTENTION

**None required to complete this research delivery.** Optional human-owned
follow-up: Matthew's artistic/product judgement on the prioritised roadmap and
on whether the studies' visual direction merits future work; Lucy/Pip to supply
or confirm the missing Toolglass dossier and assess editorial use. No external
permissions, purchases, credentials, or irreversible actions were needed.

**Lantern Keeper:** unavailable (no registered MCP context tool; mirror stale
113647 min > 1440 min); no Lantern writes performed. Research persisted here
and pushed to `origin/research/graphics`; coordination with simon-maths done
via Intercom (their final head `6890993ab44f8bc1ad4320cec03270d7b4e3f6b7`).

Something Interesting May Occur Next.
