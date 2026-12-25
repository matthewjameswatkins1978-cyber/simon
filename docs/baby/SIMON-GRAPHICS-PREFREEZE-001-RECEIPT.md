# SIMON-GRAPHICS-PREFREEZE-001 — qualification receipt

Assignment: `LUCY-SIMON-GRAPHICS-PREFREEZE-001-20261224` (jobId `SIMON-GRAPHICS-PREFREEZE-001`, attempt 1).
Scope/acceptance: issue #8 comment 8049298887. Branch: **`baby/graphics-prefreeze-001`**
(created from verified R1 Graphics baseline `3b1170996fc1f876bd5a8499ba326b7addccf862`;
`baby/graphics-001` R1 pin left untouched and still remote-verified at that SHA).

Tested implementation pin: **`1722f2b2c61080ded881e1853daca950a3ff5b50`** (implementation commit;
this receipt is a separate documentation commit).

## 1. Deliverables

| Deliverable | Path | Evidence |
|---|---|---|
| Bounded explicit-state material field + step | `src/baby/graphics/material.ts` | 14 new pure ops; <=40x40/<=1024 cells; deterministic seed/state |
| Persistent trails + bounded history + reset + checkpoint | same | `material_trails_*`, `material_history_*`, `material_checkpoint_*`; JSON roundtrip; cartridge roundtrip test |
| Silent liquid-light recipe (3 palettes/states) | same (`material_liquid_light`, `material_trails_scene`) | <=400 editable circles; OKLab mixing; smooth opacity <=0.86; no strobe default |
| Semantic control definitions Heat/Viscosity/Diffusion/Agitation/Flow | `gfx.material_controls` + overlays/docs | exact normalized ranges, defaults, output mappings/units/formulas |
| Discovery/docs integration | `src/baby/graphics/index.ts`, `docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md`, `docs/baby/MATERIAL-FIELD-AND-TEMPORAL-SEAM.md` | 132 functions (118 prior + 14), overlays with meanings/constraints, 2 executable examples, generated reference 1921 lines |
| Demo + artifacts | `examples/baby/graphics/material-liquid-light.mjs`, `examples/baby/graphics/out/material/*` | 3 distinct state SVGs, feedback composite SVG, checkpoint JSON, evidence JSON |
| Regression suite | `tests/baby_graphics_material.test.ts` | 13 material tests; full suite 602/602 pass |

Existing 118 operations, 8 recipe creative contracts, named edits, live bindings, freeze/blackout
and replay are preserved. No new runtime dependencies, no core ABI changes, no std.scene schema
change, no Maths/Connect/shared writes. Material grids stay in material records, not vector
element lists.

## 2. Acceptance mapping

- **Deterministic state/seed/replay** — create/step/trails/history/render are pure explicit-state
  functions; identical inputs/steps replay deeply equal and render byte-identical SVG; different
  seeds produce distinct state. Checkpoint export/import restores byte-identical state and render;
  reset/clear returns exact zero trails / empty history.
- **Finite/oversize rejection and fixed bounds** — structured `INVALID_ARGUMENT` / `SIZE_LIMIT` /
  `INVALID_JSON` refusals for bad grids (4..40, <=1024 cells), non-finite/out-of-range state,
  controls/gestures outside bounds, >32 gestures, bad persistence/history maxFrames, mismatched
  grids, malformed/oversize checkpoint text (>4,000,000 chars). Fixed resource bounds: cells
  <=1024, history <=4 frames, gestures <=32, render <=400 elements.
- **Three distinct liquid states + feedback demo** — `examples/baby/graphics/out/material/`
  contains distinct `state-laminar.svg`, `state-plume.svg`, `state-caustic.svg` (3 distinct
  hashes) and `feedback.svg` (trails layer + liquid layer composited through existing
  `gfx.svg_composite`, opacity). Evidence JSON records 15 feedback steps, 4-frame bounded
  history, checkpoint 74,491 chars, roundtrip/restored-render identical, reset trails zero.
- **Semantic control docs** — `gfx.material_controls()` exposes 5 descriptors; table and exact
  formulas/units are in `docs/baby/MATERIAL-FIELD-AND-TEMPORAL-SEAM.md` and function docs.
  Normalized [0,1] controls match Connect ParamRegistry convention; seeded changes are stable;
  out-of-range controls fail closed; descriptors carry safe defaults; no hidden clock.
- **Temporal seam/compositing** — one-pole trails use existing Maths `expSmooth` semantics
  (`persistence*prev + (1-persistence)*density`); explicit bounded history/reset/checkpoint;
  existing layer compositing/opacity reused with no new mask/blend or std.scene change.
- **Cartridge portability** — material checkpoint round-trips through the accepted
  `simon.cartridge.v1` codec (`exportCartridge`/`importCartridge`/`inspectCartridge`) and
  `material_checkpoint_import` restores identical state.
- **Host boundary / safety** — no strobe defaults (smooth opacity cap 0.86); host/Connect owns
  clocks, scheduling, display/brightness/flash safety, physical installation safety and runtime
  health. No real-time/fps/hardware qualification is claimed.
- **Reuse/provenance** — existing color OKLab helpers, noise/seed, `expSmooth`, scene/element/SVG
  and `svg_composite` reused. Concepts cited from Stam's stable-fluids paper and Gray–Scott/
  Pearson reaction-diffusion (no code copied; clean-room MIT). Maths advisory
  `SIMON-GRAPHICS-PREFREEZE-MATHS-001` (Maths pin 17c769d) reviewed; its two missing discrete-grid
  seams are local private bounded Laplacian/bilinear helpers inside `material.ts` only and flagged
  for post-freeze canonical Maths consolidation.

## 3. Observed commands and results (tested tree)

- `npm test` -> **602/602 pass**, 0 fail/skip (23,784 ms).
- `node --test dist/tests/baby_graphics_material.test.js` -> **13/13 pass**.
- `node examples/baby/graphics/material-liquid-light.mjs` -> 3 states / 3 distinct hashes,
  feedback 15 steps, history 4 frames, checkpointRoundtripIdentical true,
  restoredRenderIdentical true, resetTrailsZero true, wrote evidence + artifacts.
- `node examples/baby/graphics/ai-first/probe-refusals.mjs` -> probed 132 functions, 130
  produced refusal evidence, 21 accepted all-neutral probes.
- `node examples/baby/graphics/generate-ai-first-reference.mjs` -> 1,921 lines, 132 functions
  in scope.
- `npm run bench` -> exit 0; core raw 347,220 B / min 194,033 B / gzip 53,030 B / brotli
  45,064 B; zero runtime dependencies preserved.

### Actual timing/memory at stated grid sizes (single Windows run, Node v24)

Recorded in `examples/baby/graphics/out/material/material-evidence.json`:

| Grid | Cells | 20 steps total / mean | Render | SVG bytes / elements | State JSON | Numeric payload |
|---|---|---|---|---|---|---|
| 24x16 | 384 | 8.584 ms / 0.4292 ms | 3.261 ms | 45,742 B / 384 | 28,233 B | 12,288 B |
| 32x32 | 1024 | 19.197 ms / 0.9598 ms | 1.893 ms | 30,260 B / 256 | 68,114 B | 32,768 B |

`observedHeapDeltaBytes` (noisy single-run process observation): -846,232 B at 24x16 and
+1,633,064 B at 32x32; not a leak/hardware claim. No real-time fps or Raspberry Pi
qualification is asserted.

## 4. Deferred extras / remaining risks

1. Reaction-diffusion/ink-wicking (Gray–Scott/Pearson) deferred: not required for this bounded
   slice; same field representation is compatible in a follow-up.
2. Optional visual refraction/displacement, interference, sediment growth deferred; no new core
   types or costly solver added.
3. Mask/blend ABI additions deferred: existing layer compositing/opacity proved sufficient for
   the feedback demo.
4. Local bounded 5-point Laplacian and bilinear grid sample+clamp live as private helpers in
   `material.ts`; Maths should consolidate these as canonical pure helpers post-freeze per its
   advisory (no Maths branch edits made here).
5. Graphics remains caller-driven and pure; host owns clocks/frame cadence, rendering runtime
   health, display brightness/flash safety and physical installation safety. Approximate visual
   behaviour is not physically accurate.
6. Full suite/final integration verification belongs to Mummy's R1/pre-freeze integration review;
   this branch is separate from R1 `baby/graphics-001` and no merge/deployment was performed.

## 5. Coordination

- Read-only Maths advisory (`SIMON-GRAPHICS-PREFREEZE-MATHS-001`) received and incorporated
  (stability bound, reuse of expSmooth/noise/colour, local helper flag).
- Intercom handoffs with tested pin and branch sent to Mummy (integration owner), Connect
  (normalized-control/clock compatibility) and Maths advisory session.
- R1 `baby/graphics-001` pin untouched at `3b11709…`; no merge to main/release/integration.
