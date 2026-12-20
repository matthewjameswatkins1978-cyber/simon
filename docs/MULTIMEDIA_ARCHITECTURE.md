# Simon Modular Multimedia Architecture

> **Current creative product direction (18 December 2026):** [SIMON-BABY-001 — the Simon Baby Collection](SIMON-BABY-001.md), tracked in [GitHub issue #4](https://github.com/matthewjameswatkins1978-cyber/simon/issues/4). The four optional façades build on the three-layer architecture below; this brief governs the next design/reuse audit. Existing accepted semantics and authority boundaries remain unchanged.

## 1. Three-Layer Separation

Simon is structured as three separable layers so embedding applications only load and expose what they need:

| Layer | Responsibility | Authority / Purity |
|---|---|---|
| **1. Simon Core** (`src/core/`) | Lexer, parser, bidirectional type checker, cycle detector, fuel-metered AST evaluator, `describe()`, `inspect()`, `patchNode()` | Pure, zero runtime dependencies, zero `node:*`, zero side effects |
| **2. Simon Standard Library** (pure modules) | Mathematics, sequences, cross-media patterns (`cycle`, `zipWith`, `scan`), geometry, color, seeded PRNG, structured data | Pure functions over immutable Simon values; no capabilities required |
| **3. Simon Multimedia** (host-selected `CapabilityContract` modules) | Modular capability packs & host executors | Host-owned authority; each pack can be enabled/granted independently |

## 2. Planned Multimedia Capability Packs

- **Turtle & Vector Graphics**: `turtle.*` (`forward`, `turn`, `pen`, `move`, `color`), `vec.*` (`path`, `circle`, `rect`, `transform`).
- **Music & Rhythm**: `music.*` (`note`, `chord`, `tempo`, `rest`), scale/interval helpers in Standard Library.
- **Sound Synthesis**: `synth.*` (bounded oscillator, envelope, filter graph descriptors).
- **Animation & Timelines**: `anim.*` (`keyframe`, `ease`, `timeline` tracks).
- **Typography & Layout**: `layout.*` (`text_box`, `grid`, `measure`).
- **Interactive Controls**: `ui.*` (`text`, `badge`, `enable`, pointer/keyboard events).

## 3. Cross-Media Pattern Unification

A single pure pattern or numeric sequence drives multiple media without changing computational model:

```text
pattern = cycle([0, 2, 1, 3], steps)
  ├──▶ Turtle:  forward(40 + v * 15), turn(170)
  ├──▶ Music:   note(60 + v * 2, t, 0.45, 0.85)
  └──▶ Anim:    keyframe(tMs, scale = 1 + v * 0.15, hue = (v * 60) % 360)
```

Verified in prototype form by `runCrossMediaPatternDemo()` in `src/experiments/lisp_spike.ts`.

## 4. Selective Embedding & Workshop Integration

- An embedding host builds a `CapabilityManifest` containing **only** its active capability packs. `describe(context)` and `exportGbnf(manifest)` automatically expose only those active capabilities, keeping pocket-reference token overhead minimal.
- **Toolglass (*Simon Says: Adventures in AI-first computing*)**: Future playground for interactive illustrations, musical demonstrations, and educational simulations.
- **Fretpress & Lantern Keeper**: Future musical transformation and deterministic data-processing hosts.
- Simon maintains **zero mandatory dependencies** on Toolglass, Fretpress, or Lantern Keeper.
