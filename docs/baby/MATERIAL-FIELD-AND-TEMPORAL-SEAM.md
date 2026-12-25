# Material field, liquid light and temporal seam — pre-freeze Graphics extension

Scope: SIMON-GRAPHICS-PREFREEZE-001 (issue #8 comment 8049298887), implemented on
`baby/graphics-prefreeze-001` from verified R1 baseline
`3b1170996fc1f876bd5a8499ba326b7addccf862`. R1 `baby/graphics-001` pin is untouched.

This is a bounded, economical artistic medium — explicit state, deterministic, no
runtime dependencies, no new core ABI, no hidden I/O or clock. It is **not** a physically
accurate fluid solver and makes no real-time/fps/hardware claim.

## 1. State contracts and limits

| Record | Contract | Fields | Bounds |
|---|---|---|---|
| Material field | `baby.graphics.material_field.v1` | `version`, `width`, `height`, `step`, `seed`, `density[]`, `heat[]`, `flowX[]`, `flowY[]` | width/height integers 4..40, cells <= 1024; density/heat [0,2]; flow components [-4,4]; all finite; step/seed non-negative safe ints |
| Trails | `baby.graphics.material_trails.v1` | `width`, `height`, `values[]` | same grid limits; values [0,2] finite |
| History | `baby.graphics.material_history.v1` | `width`, `height`, `maxFrames`, `count`, `frames[]` | maxFrames integer 1..4; frames <= maxFrames same-grid fields; count non-negative safe int |
| Checkpoint | `baby.graphics.material_checkpoint.v1` | `field`, `trails`, `history` | all three share grid dimensions; JSON text <= 4,000,000 chars |

Material grids stay in plain numeric state records, **not** in `std.scene` element lists;
`std.scene`'s 500-element/256-point ABI is unchanged. Rendering returns editable scenes
with <= 400 circles.

## 2. Capabilities (14 new pure ops; 118 prior + 14 = 132 total)

- `gfx.material_controls()` — machine-readable descriptors for the five controls.
- `gfx.material_field_create(width, height, seed, heat)` — seeded soft pigment pools.
- `gfx.material_step(field, controls, gestures)` — one bounded step.
- `gfx.material_liquid_light(field, style, width, height)` — silent editable recipe,
  styles `laminar | plume | caustic` (OKLab palette mixing via `color.ts`).
- `gfx.material_trails_create(field)`, `gfx.material_trails_step(trails, field, persistence)`,
  `gfx.material_trails_reset(trails)`, `gfx.material_trails_scene(trails, field, style, width, height)`.
- `gfx.material_history_create(field, maxFrames)`, `gfx.material_history_push(history, field)`,
  `gfx.material_history_reset(history)`.
- `gfx.material_checkpoint_create(field, trails, history)`,
  `gfx.material_checkpoint_export(checkpoint)`, `gfx.material_checkpoint_import(json)`.

All invalid/malformed/non-finite/oversize/out-of-range inputs fail closed with
`DataBoundaryError` (`INVALID_ARGUMENT`, `SIZE_LIMIT`, `INVALID_JSON`) naming the
parameter and bounds. `gfx.material_controls` is discoverable in the catalogue + generated
AI-first reference; every op has Layer C docs and paired executable examples
(`BABY_GRAPHICS_EXAMPLES[10..11]`).

## 3. Semantic controls — exact mapping (normalized input [0,1])

Descriptors are returned by `gfx.material_controls()` and in the generated reference.

| Control | Field | Default | Output mapping / units | Formula in one step |
|---|---|---|---|---|
| Heat | `heat` | 0.35 | buoyancy gain 0..1.2 cells/step² | `flowY -= (heat * 1.2) * (heatField * 0.5)` (y grows downward; negative is up) |
| Viscosity | `viscosity` | 0.45 | damping 0.02..0.26 per step | velocity `*= 1 - (0.02 + 0.24 * viscosity)` |
| Diffusion | `diffusion` | 0.45 | 5-point Laplacian alpha 0..0.18 per step | `u += alpha * Laplacian(u)` for density/heat; flow uses `0.5*alpha`; alpha <= 0.18 < 0.25 explicit 2-D stability limit |
| Agitation | `agitation` | 0.25 | body force 0..1.2 cells/step² | smooth seeded value-noise force (`x/y*0.22`, seed `field.seed + step*131`), deterministic no hidden RNG |
| Flow | `flow` | 0.25 | drift 0..0.8 cells/step | uniform advection drift `flow * 0.8 * (cos25°, sin25°)` |

Gesture list (0..32): `{x,y in [0,1], radius in [0.01,0.5], ink/heat/force in [0,1]}`.
Each gesture injects Gaussian brush mass (ink adds density up to 1.2×falloff, heat adds
0.8×falloff) and tangential swirl `force*1.5×falloff`; bounded to a 3-sigma cell window.

Step order: gestures -> buoyancy/agitation/damping -> semi-Lagrangian advection with
drift -> explicit 5-point diffusion (clamped borders). Seeded parameter/initial changes are
stable and replayable; invalid controls fail closed; descriptors supply safe defaults for
callers needing a fallback. No strobing: recipe opacity is a smooth field value capped at
0.86 max; no temporal flash/strobe default. Host owns display brightness/flash safety and
physical installation safety.

## 4. Temporal seam, reset and checkpoint

- Trails use existing Maths `expSmooth` one-pole semantics:
  `next = persistence * previous + (1 - persistence) * density`, clamped [0,2], with
  `persistence` in [0,0.99]. Reset via `gfx.material_trails_reset` returns exact zeros.
- History is explicitly bounded to `maxFrames` 1..4; `material_history_push` evicts the
  oldest and keeps a monotonic total `count`; `material_history_reset` clears frames/count.
- Checkpoint bundles field + trails + history on one grid; export is deterministic canonical
  JSON text; import validates every field/bound and rejects malformed/oversized input.
  Roundtrip restores byte-identical state and rendered SVG; checkpoint text is plain JSON
  suitable for portable cartridges/host persistence (no transient handles).
- No second clock: every operation is caller-driven; host/Connect schedules frames and
  provides time/cadence using existing animation helpers. `gfx.material_trails_scene`
  returns a transparent editable layer for existing `gfx.svg_composite` / `gfx.scene_opacity`
  compositing; no new mask/blend or std.scene schema change was required.

## 5. Provenance and Maths coordination

- Concepts referenced clean-room (no code copied):
  - Jos Stam, *Real-Time Fluid Dynamics for Games* (semi-Lagrangian advection/diffusion
    tradeoffs): https://graphics.cs.cmu.edu/nsp/course/15-464/Spring07/papers/StamFluidforGames.pdf
  - Gray–Scott / Pearson reaction-diffusion (candidate; deferred):
    https://groups.csail.mit.edu/mac/projects/amorphous/GrayScott/ and
    https://arxiv.org/abs/patt-sol/9304003
- Colour: existing OKLab helpers in `color.ts` (Bjorn Ottosson matrices). Noise/seed: existing
  `noise.ts`. Trails smoothing: existing maths `expSmooth`. Scene/elements/SVG: existing
  `element.ts`/`svg.ts`; compositing uses existing `svg_composite`.
- Read-only Maths advisory (`SIMON-GRAPHICS-PREFREEZE-MATHS-001`, Maths pin 17c769d) confirmed
  the stability bound and flagged the only two missing discrete-grid seams: bounded 5-point
  Laplacian and bilinear grid sample+clamp. Both exist as **local private helpers inside**
  `src/baby/graphics/material.ts` (not changes to `src/baby/maths`); flag for post-freeze
  canonical Maths consolidation per Mummy. No Maths branch files were edited.
- Reaction-diffusion (Gray-Scott/Pearson), mask/blend ABI additions, refraction/sediment
  recipes and real-time host integration are deferred; this slice lands the reusable field,
  temporal seam, recipe and measured evidence without speculative ABI.

## 6. Measured evidence and demos

Demo script: `examples/baby/graphics/material-liquid-light.mjs` (silent, deterministic).
Artifacts: `examples/baby/graphics/out/material/{state-laminar.svg,state-plume.svg,state-caustic.svg,feedback.svg,material-checkpoint.json,material-evidence.json}`.

Actual observed from the committed run (`material-evidence.json`):

- 3 distinct liquid states rendered with distinct SHA-256 SVGs; each state 192/192 elements
  at 16x12 grid; `feedback` 15 steps, bounded history 4 frames, trails + liquid composite
  SVG 45,645 bytes; checkpoint 74,491 chars, roundtrip identical, restored render identical,
  reset trails exact zero.
- Timing/memory at stated grid sizes (single run on Windows, Node v24; not fps/hardware
  qualification):
  - 24x16 (384 cells), 20 steps: step total 8.584 ms (mean 0.4292 ms/step), render 3.261 ms,
    rendered SVG 45,742 bytes / 384 elements, state JSON 28,233 bytes, numeric payload 12,288 bytes.
  - 32x32 (1024 cells), 20 steps: step total 19.197 ms (mean 0.9598 ms/step), render 1.893 ms,
    rendered SVG 30,260 bytes / 256 elements, state JSON 68,114 bytes, numeric payload 32,768 bytes.
  - `observedHeapDeltaBytes` is recorded in the evidence JSON as a noisy single-run process
    observation (-846,232 / +1,633,064 bytes), not a heap-leak or hardware claim.

Test/verification commands at built tree:

- `npm test` -> **605/605 pass**, 0 fail/skip (23,983 ms).
- `node --test dist/tests/baby_graphics_material.test.js` -> **16/16 pass**.
- `node examples/baby/graphics/live-bindings-demo.mjs` -> R1 live replay/freeze/blackout/restore all true.
- `node examples/baby/graphics/ai-first/probe-refusals.mjs` -> 132 functions, 130 refusal evidence.
- `npm run bench` -> exit 0; core bundle unchanged raw 347,220 B / min 194,033 B / gzip 53,030 B / brotli 45,064 B; zero runtime dependencies.

## 7. Host-rendering boundary

Graphics produces pure state records, editable SVG and bounded raster-agnostic scene
records. It does not own wall clocks, frame timing, image decoding, hardware brightness,
flash/strobe safety, physical installation safety or runtime health monitoring; those
belong to the installation host. No strobe behavior or claim of physically accurate liquid
simulation is made.

## 8. Pure evaluator fuel/resource accounting (review R1-F03)

Material functions are wrapped by a meter adapter using the existing `PureFnContext`
`burnFuel`/`alloc` hooks (no shared ABI change):

- field create/step: fuel proportional to cells (`cells*3` / `cells*6`) and allocations
  `4 + cells*4`; capture/step loops are bounded by cells <= 1024 and gestures <= 32.
- trails create/step/reset and trail scene: fuel/alloc proportional to cells/rendered
  elements; history create/push/reset proportional to `cells*4*(1+frames)` (frames <= 4).
- render scenes: fuel proportional to emitted circles (<= 400); descriptor list: proportional
  to 5 descriptors; checkpoint export/import: proportional to JSON text length and state
  cells/frames.
- Many expensive calls now stack against the evaluator's existing `maxFuel` and
  `maxAllocations` budgets and fail with `FUEL_EXHAUSTED`/`ALLOCATION_LIMIT` instead of
  accumulating unbounded work. A single call was already bounded by fixed caps; direct TS
  callers bypass the evaluator meter by design, while interpreter calls always receive a
  meter context. No shared ABI or core metering convention change was needed.

## 9. Review boundary hardening (F01/F02)

- Style gate uses an explicit own-value enum (`laminar|plume|caustic`); inherited object names
  (`constructor`, `toString`, `__proto__`) now fail closed with structured
  `INVALID_ARGUMENT` for both `gfx.material_liquid_light` and `gfx.material_trails_scene`.
- Sparse gesture and history arrays are explicitly rejected as `INVALID_ARGUMENT`
  (no sparse holes becoming raw TypeErrors or JSON `null` roundtrip surprises); dense valid
  inputs are unchanged and replay hashes stay identical.
