# SIMON-BABY-GRAPHICS-001 — Simon Baby Graphics (Stage B Implementation Packet)

- **PACKET ID:** `SIMON-BABY-GRAPHICS-001`
- **OWNER:** Existing Graphics research agent
- **PARENT / BASE:** `creative/baby-collection` (after Antigravity Step 0 lands `src/cartridge/` + `src/baby/shared/contracts.ts`)
- **TARGET BRANCH:** `baby/graphics-001` (dedicated worktree)
- **AUTHORITATIVE REFERENCES:** [`docs/SIMON-BABY-001.md`](../../SIMON-BABY-001.md), [`docs/baby/ARCHITECTURE.md`](../ARCHITECTURE.md), [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md), `research/graphics/` (`d654d40`, `276e33f`), `src/stdlib/gfx.ts`, `src/stdlib/scene.ts`, `src/host/edt-atlas.ts`

## OBJECTIVE

Build **Simon Baby Graphics** (`baby.graphics`), a compact, AI-first, human-friendly procedural artistic workshop with medium-dependent character ("fingerprints, not sterile filters"), editable vector/scene output, animation support, and Artificial Eyes analysis.

## SCOPE

- **Pure Artistic Media & Geometry Façade** (`src/baby/graphics/`):
  - Reuse `STD_GFX`, `STD_SCENE`, and `src/host/edt-atlas.ts` as the geometric/scene foundation.
  - Port OKLab / OKLCH perceptual color & palette harmony helpers from `research/graphics/prototypes/lib/geom.js`.
  - Implement **8 curated recipes** prioritized for Toolglass across four personalities:
    - **Ink** (2): engraving hatching, stipple/etching linework with seeded line-weight irregularity.
    - **Press** (2): woodcut/linocut block contrast, riso/screenprint multi-plate misregistration & paper grain.
    - **Vector / Turtle** (2): L-system/turtle botanical or architectural illustration, typographic/grid editorial layout.
    - **Geometry** (2): Bauhaus/constructivist composition, wallpaper-group (`p4m`/`p6m`) symmetry motif.
  - Provide keyframe/timeline animation helpers aligned with `Timebase` (`fps`, `RatValue`) and `anim.keyframe` (`src/host/exhibit-capabilities.ts`).
  - Provide pure editable **SVG** export (preserving layers, groups, and editable elements).
- **Optional Host Rasterizer** (`src/host/baby-graphics-*`):
  - Bounded host capability for PNG/raster preview or EDT-backed shading only when host grants it; never add runtime dependencies or require Node canvas.
- **Artificial Eyes (`AnalysisReport`)**:
  - Scene-graph inspection: element count, bounding boxes, overlaps, clipping, layer hierarchy.
  - Visual metrics: OKLCH color distribution, WCAG/APCA contrast ratios, text legibility/min-size, edge density, negative-space ratio, quadrant visual-weight balance, symmetry score, and low-cost SVG/thumbnail preview summary.
  - Explicitly avoid optimizing every artwork toward generic symmetry/balance.

## AUTHORITY & WRITE BOUNDARIES

- **Exclusive write paths:** `src/baby/graphics/*`, `src/host/baby-graphics-*`, `tests/baby_graphics*.test.ts`, `examples/baby/graphics/*`.
- **Forbidden:** Do not edit `src/core/`, `src/baby/shared/`, `package.json`, or other frameworks' directories. Request shared-contract changes via GitHub issue `#4`.

## SHARED INTERFACE OBLIGATIONS

- Conform to `CreativeComponentContract`, `PortSpec`, `SemanticControlMapping` (e.g., `weight`, `roughness`, `density`, `contrast`, `movement`), `Timebase`, and `AnalysisReport` in `docs/baby/ARCHITECTURE.md`.
- Register local contracts via an exported `BabyFrameworkContribution` (`pureLibraries`, optional `capabilities`, `overlays`, `docs`, `examples`) conforming to `src/baby/shared/contracts.ts`; Antigravity exclusively wires central `src/library/` registration and `package.json` exports.
- Keep scenes as editable `graphic_scene` / `vector_geom` records; large raster buffers use opaque `raster_ref` host handles.

## DEPENDENCIES

- `std.gfx`, `std.scene`, `std.rand`, `src/host/edt-atlas.ts`.
- Accepts `scalar`, `vector`, `field`, `control`, and `trigger` inputs from `baby.maths` / `baby.sound` via `baby.connect`; works standalone without them.

## MINIMUM USEFUL FIRST IMPLEMENTATION

A standalone artistic workshop module that can:
1. Render an original Ink/Press editorial illustration with seeded paper grain, hatching, and typography/layout.
2. Animate a geometric/turtle motif at `24 fps` driven by an external `control` or `trigger` port.
3. Export editable SVG deterministically and emit an Artificial Eyes `AnalysisReport`.

## DEMONSTRATION & ACCEPTANCE

- Unit & integration tests (`tests/baby_graphics*.test.ts`) verifying: seeded deterministic SVG output, OKLab/OKLCH round-trip bounds, negative/refusal paths (invalid bounds, oversized scene/grid, unauthorized host raster), and Layer C `ExecutableExample` checks.
- Browser + Node purity, zero runtime dependencies.
- Visual inspection by Matthew of rendered Stage B illustration for genuine artistic character.

## EXPLICITLY DEFERRED (Stage C)

- Remaining 40 of the 48 recipe targets.
- Pigment watercolor/gouache fluid simulation, photographic optics (bloom/halation), simple 3D projection/lighting, PDF/video/HTML export.

## CONSTRAINTS

- Clean-room MIT code only; no third-party runtime dependencies.
- Keep `baby.graphics` independently importable so Toolglass exhibits need not load `baby.sound`.

## ATTENTION

Escalate on GitHub issue `#4` if font-metric approximation in pure JS requires a shared host capability contract or if `PortSpec` needs additional graphic/color metadata.

## COLLABORATION

Per [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md) §2.1, collaborate directly and economically with peers (Switchboard if operational, GitHub issue `#4` for durable record) while respecting write boundaries:
- **Maths ↔ Graphics:** geometry, fields, and procedural art.
- **Sound ↔ Graphics:** audiovisual expression and event triggers.
- **Connect ↔ Graphics:** `PortSpec`, adapters, and patchbay interoperability.
