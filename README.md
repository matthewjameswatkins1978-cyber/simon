# Simon

An experimental, tiny, embeddable, AI-first programming language kernel and creative workshop, with multimedia batteries included.

**Status:** Consolidated development baseline (`SIMON-CONSOLIDATE-001` on `creative/baby-collection`). MIT-licensed ([LICENSE](LICENSE)). **Zero runtime dependencies.** Browser + Node pure.

---

## What Makes Simon Distinctive

- **Host-owned authority:** `plan()` is pure and never executes side effects. The host (`src/host/runner.ts`) re-validates every proposed plan before executing action `0`. Capability declarations in programs, patches, or cartridges are requests, never grants.
- **AI-first discovery & surgical editing:** `describe()`, `inspect()`, `patchNode()`, `format()`, and `exportGbnf()` expose exact signatures, active capabilities, and offset-based AST spans (~1,447 `o200k_base` tokens for the full reference `describe()`).
- **Exact rational timebase & deterministic execution:** Beats, durations, and event timestamps use exact rationals (`{ n, d }`) with explicit rounding rules and seeded PRNGs; pure evaluations and offline renders replay bit-for-bit.
- **Four composable creative frameworks ("The Simon Baby Collection"):**
  - **Baby Sound** (`simon-lang/baby/sound`, `simon-lang/baby/midi2`): 48-preset synthesis bank, 12-bit multivoice sampler, Roland-inspired ≤64-step groovebox, expressive note/control event model, verified MIDI 2.0 UMP & MIDI Clip File (MCF) codec, MIDI 1.0 SMF fallback, and Artificial Ears analysis.
  - **Baby Graphics** (`simon-lang/baby/graphics`): 52 seeded, adjustable procedural recipes across 8 personalities (Ink, Press, Pigment, Pixel, Optics, Field, Vector, Geometry + Pages), rational-time animation, editable SVG/PNG preview, and Artificial Eyes structural/contrast analysis.
  - **Baby Maths** (`simon-lang/baby/maths`): bounded expression fields with dual-number gradients, damped oscillators, low-discrepancy sampling, damped inverse fitting (`field-fit/1`), 1D radix-2 FFT & spectral analysis, one-pole/biquad/chain control filters, beat-domain rational sampling (`sampleAtBeats`), and `explain()` narratives.
  - **Baby Connect** (`simon-lang/baby/connect`): typed digital patchbay with unit/rate/signal checking, explicit adapter repair (`describePatch`, `repairWires`), bounded queues with `ordered_queue`, `timestamp_gated`, and `timestamp_gated_burst` event delivery, and portable `simon.cartridge.v1` save/reopen/replay.

---

## Installation & Quickstart

Requires Node.js >= 22 (verified on Node v24.19.0).

```bash
npm install
npm test
npm run bench
```

Check and plan a Simon program from the CLI without granting host side effects:

```bash
npm run simon -- check examples/exhibit_cross_media.simon --std
npm run simon -- plan examples/w1_turtle_star.simon --event draw --payload '{"steps":4}'
npm run simon -- doctor
npm run simon -- test examples/tests/creative_suite.json --seed 42
```

---

## Modular Package Exports

All Baby frameworks and host adapters are opt-in subpaths; default kernel bundles remain unaffected. Measured browser ESM bundle footprints (`npm run bench`, `esbuild`):

| Subpath | Contents | Browser Gzip | Brotli |
|---|---|---:|---:|
| `simon-lang/embedded` | Minimal embeddable kernel | 44,220 B | 37,776 B |
| `simon-lang/runtime` | Minimal `check`, `plan`, built-ins, types (no AI tooling) | 47,767 B | 40,715 B |
| `simon-lang/runtime-host` | Minimal runtime + minimal host `run` / `runJson` | 49,312 B | 42,010 B |
| `simon-lang/core` | Core + AI tooling (`describe`, `inspect`, `patchNode`, `format`, `exportGbnf`) | 53,030 B | 45,064 B |
| `simon-lang/core-host` | Minimal Core + Host | 54,552 B | 46,365 B |
| `simon-lang/cartridge` | Portable `simon.cartridge.v1` save/reopen/replay tooling | 53,130 B | 45,048 B |
| `simon-lang/capabilities` | Reference & exhibit capabilities (`turtle`, `music`, `ui`, `data`, `exhibit`) | 2,017 B | 1,780 B |
| `simon-lang/std` | Optional pure stdlib (`text`, `math`, `time`, `rand`, `gfx`, `music`, `pattern`, `scene`) | 14,760 B | 12,921 B |
| `simon-lang` (`.`) | Batteries-included Core + Host + Reference Capabilities | 93,656 B | 78,702 B |
| `simon-lang/baby/sound` | Baby Sound pure library, presets, groovebox, expressive model, MCF | — | — |
| `simon-lang/baby/midi2` | MIDI 2.0 UMP codec & MIDI 1.0 fallback (`baby-sound-midi2`) | — | — |
| `simon-lang/baby/graphics` | Baby Graphics 52 recipes, SVG, animation, Artificial Eyes | — | — |
| `simon-lang/baby/maths` | Baby Maths fields, FFT, filters, biquads, beat-domain sampling | — | — |
| `simon-lang/baby/connect` | Baby Connect typed patchbay, adapters, `executePatch`, cartridges | — | — |
| `simon-lang/baby/registry` | Opt-in central ecosystem registration (`createIntegratedBabyEcosystem`) | — | — |

---

## Runnable Cross-Framework Demonstrations

Build once with `npm run build`, then generate or replay any portable cartridge in a fresh Node process:

```bash
npm run build

# 1. Harmonic Engraving (120 BPM, 4 bars, 8.0 s — foundational 4-framework demo)
node examples/baby/harmonic_engraving/generate.mjs
node examples/baby/harmonic_engraving/replay.mjs examples/baby/harmonic_engraving/out/harmonic_engraving.cartridge.json

# 2. Velvet Funk — Revision A (98 BPM, 9 bars, ~22.04 s, synced MP4 + WAV + MIDI + SVG/PNG)
node examples/baby/velvet_funk/generate.mjs
node examples/baby/velvet_funk/replay.mjs examples/baby/velvet_funk/out/velvet_funk.cartridge.json

# 3. Velvet Funk — Revision B (98 BPM, 9 bars, ~22.04 s, attenuated C keys + final ensemble hit)
node examples/baby/velvet_funk_revb/generate.mjs
node examples/baby/velvet_funk_revb/replay.mjs examples/baby/velvet_funk_revb/out/velvet_funk_revb.cartridge.json

# 4. The Expressive Machine (108 BPM, 8 bars, ~17.78 s, MIDI 2.0 UMP/MCF + MIDI 1.0 + WAV + SVG/PNG)
node examples/baby/expressive_machine/generate.mjs
node examples/baby/expressive_machine/replay.mjs examples/baby/expressive_machine/out/expressive_machine.cartridge.json
```

---

## AI-First Usage Examples

1. **Discover available modules, capabilities, and ports compactly:**
   ```ts
   import { createIntegratedBabyEcosystem } from "simon-lang/baby/registry";
   import { connectRegistry, describePatch } from "simon-lang/baby/connect";

   const { ecosystem } = createIntegratedBabyEcosystem();
   const description = describePatch(graph, connectRegistry(customContracts));
   // Inspect description.diagnostics for suggestedAdapters before repairWires()
   ```
2. **Inspect & surgically patch Simon AST nodes:**
   ```ts
   import { describe, inspect, patchNode } from "simon-lang/core";

   const ref = describe({ capabilities: ["turtle"] });
   const info = inspect(source, { std: true });
   const patched = patchNode(source, nodeId, replacementSource);
   ```
3. **Evaluate & replay models (`PENDING_MODEL_ACCESS` by default):**
   ```bash
   npm run eval:models
   ```
   Paid API inference is disabled by default; pass `--local-url <url>` for local models or `--allow-paid` with explicit authorization.

---

## Known Limitations

- **MIDI 2.0 hardware transport & negotiation:** Pure UMP encoding/decoding (`src/host/baby-sound-midi2.ts`) and MIDI Clip File (MCF, `src/baby/sound/mcf.ts`) are verified by unit and golden tests. Live hardware MIDI device transport, WebMIDI/OS port I/O, and MIDI-CI / UMP Endpoint Discovery & Protocol Negotiation remain unqualified and unimplemented.
- **Offline bounded rendering:** Audio (`renderBabyScore`) and raster previews (`createBabyGraphicsPreviewHost`) run offline with explicit memory/duration/frame bounds. Real-time browser AudioWorklet / canvas scheduling is not wired into the core host.
- **External connectors:** Only bounded in-memory / host-injected `FileConnector` prototypes are qualified (`src/baby/connect/file-connector.ts`); live network/MCP/OSC/WebSocket connectors are deferred.
- **Artificial Ears & Eyes:** All perceptual metrics (LUFS estimates, spectral centroids, text obstruction, edge density) are labelled deterministic proxies, not substitutes for human audition or visual review.

---

## Documentation

- [Language Guide](docs/LANGUAGE_GUIDE.md)
- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Baby Collection Architecture (`simon.baby.v1`)](docs/baby/ARCHITECTURE.md)
- [Creative Cookbook (AI & Human Guide)](docs/baby/CREATIVE_COOKBOOK.md)
- [Reuse & Ownership](docs/baby/REUSE_AND_OWNERSHIP.md)
- [SIMON-CONSOLIDATE-001 Receipt](docs/SIMON-CONSOLIDATE-001-RECEIPT.md)

## License & Attribution

MIT License — `Copyright (c) 2026 Matthew Watkins`. See [LICENSE](LICENSE). Zero runtime dependencies (`package.json` has no `dependencies` field).
