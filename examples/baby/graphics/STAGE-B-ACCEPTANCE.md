# Stage B Acceptance Checklist — SIMON-BABY-GRAPHICS-001

For Matthew (visual review) and Antigravity (integration). Branch
`baby/graphics-001`; evidence SHA `e5ae931eeab1a9ed1c0b14b623c228f7778d414d`
(full receipts: `examples/baby/graphics/RECEIPT.md`). Everything below is
one command or one file to open.

## 1. Visual review (Matthew) — ~5 minutes

Open these files (already rendered; nothing to run):

| File | Look for |
|---|---|
| `examples/baby/graphics/out/editorial-illustration.png` | Does it read as an **editorial botanical plate with personality**? Engraved plants with line-weight variation, woodcut block, stipple texture, hatched ground, typography hierarchy. Is the imperfection *character* rather than noise? |
| `examples/baby/graphics/out/frame-02.png` (and `signal-frames/*.svg`) | Animated `p6m` tile motif mid-rotation — hand-set wobble visible? Motion driven by an external signal (value-driven, frames 01/04 identical by design). |
| `examples/baby/graphics/out/preview-bauhaus.png` | Host raster preview quality (hard-edge scanline; text renders as mass blocks — documented). |

Art direction knobs all live in `examples/baby/graphics/generate.mjs`
(seeds, tone, spacing, palette) — say what to change and it is a one-line
edit + `node examples/baby/graphics/generate.mjs`.

To regenerate + re-render everything:

```
npm run build
node examples/baby/graphics/generate.mjs
node examples/baby/graphics/preview.mjs
```

## 2. Machine verification — 2 minutes

```
npm run build
node --test dist/tests/*.test.js        # expect 296/296
node examples/baby/graphics/generate.mjs  # run twice: byte-identical (seed replay)
```

What the 296 tests pin: published-reference colour accuracy (1e-6),
geometry/shape invariants across seeded property sweeps (emit-or-refuse),
deterministic rendering + seed replay, element/pixel/track caps and
refusals, export validity (well-formed SVG, valid PNG with recomputed
CRCs), connection compatibility (shared simon.baby.v1 contract validation,
pin drift detection, port compatibility, Layer C examples executed in the
interpreter).

## 3. Integration (Antigravity)

1. Register `BABY_GRAPHICS_CONTRIBUTION`
   (`src/baby/graphics/index.ts`) through the central `src/library/`
   registration — overlays key by function name (`"gfx.ink_hatch"`); all 8
   `CreativeComponentContract`s pass `validateCreativeComponentContract`
   with 0 errors (verified in tests).
2. Wire `BABY_GRAPHICS_PREVIEW_MANIFEST` + `createBabyGraphicsPreviewHost()`
   (`src/host/baby-graphics-preview.ts`) as a granted host capability
   (`gfx.render_preview_png`, `requiresGrant`).
3. **Limits note**: the interpreter's default `maxStringLength` (8192)
   bounds SVG-as-text exports. Full-artwork export hosts must raise
   `limits.maxStringLength` (module hard cap: 200000). Layer C examples
   deliberately run under default limits.
4. Scene outputs are exact `std.scene` shapes (≤500 elements) — `scene.*`
   and Toolglass interop unchanged.

## 4. Acceptance matrix (packet → evidence)

| Packet acceptance | Where verified |
|---|---|
| geometry | `tests/baby_graphics_{recipes,accuracy}.test.ts` sweeps |
| colour accuracy | `tests/baby_graphics_accuracy.test.ts` (published OKLab refs) |
| deterministic rendering | replay assertions + full-pipeline byte replay (RECEIPT hashes) |
| bounds / resource limits | `tests/baby_graphics_purity.test.ts` caps + sweep refusals |
| seed replay | recipe deep-equal replay + `generate.mjs` double-run hashes |
| export validity | SVG well-formedness test + PNG chunk/stream validation |
| connection compatibility | `tests/baby_graphics_contribution.test.ts` (contracts, pins, ports, examples in interpreter) |
| inspect actual artwork | renders inspected at every change (3 bugs found by looking) |
| evidence + checkpoints | `RECEIPT.md` + GitHub issue #4 thread |
| recognisable personality | visual review item 1 above (human judgement) |

## 5. Deliberately out of Stage B (Stage C)

Remaining 40 recipes (Pigment/Pixel/Optics/Field families), watercolour
fluid simulation, photographic optics, simple 3D, PDF/video export — per
packet, after integrated Stage B acceptance and Matthew's visual review.
