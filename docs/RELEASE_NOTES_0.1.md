# Simon 0.1 & Greyhound 0.1 — Release Notes

**Release Candidate:** `0.1.0-exp` (`release/simon-0.1-rc1`)  
**License:** MIT (`Copyright (c) 2026 Matthew Watkins`)  
**Runtime Dependencies:** `0`

---

## 1. Highlights

- **Embeddable AI-First Language Kernel (`simon-lang`):**
  - Statically typed, pure functional/event-driven kernel (`check`, `plan`, `describe`, `inspect`, `patchNode`, `format`, `exportGbnf`) with strict host-owned capability enforcement (`src/host/runner.ts`), deterministic fuel/allocation budgets, and zero dynamic code generation (`eval` / `Function` / `node:*` free).
  - Compact tree-shakeable browser ESM bundles: `embedded` **44,220 B** gzip, `runtime` **47,767 B** gzip, `core-host` **54,552 B** gzip, `cartridge` **53,130 B** gzip, `batteries-included` **93,656 B** gzip.
- **Simon Baby Collection (`simon-lang/baby/*`):**
  - **Baby Sound:** Pattern & section arranger, 48 synthesis presets with semantic controls, 12-bit multivoice host sampler, explicit microtonal tunings (including 19-EDO), SMF MIDI 1.0 export, M2-104-UM Standard UMP Channel Voice codec (`MT=0x2` 32-bit and `MT=0x4` 64-bit), offline 48 kHz WAV renderer, and *Artificial Ears* structural/spectral/pocket/contrast analysis.
  - **Baby Graphics:** 52 procedural recipes across ink, press, geometry, vector, optics, field, pixel, pigment, and editorial page layouts; rational-time animation folds; editable SVG export; and *Artificial Eyes* visual balance/density analysis.
  - **Baby Maths:** Bounded control-signal generators (LFO, ADSR, trace), beat-domain grid sampling, one-pole/biquad/filter-chain DSP with frequency and step-response summaries, damped harmonic oscillators, and bounded radix-2 Hann/boxcar FFT spectral analysis.
  - **Baby Connect:** Port discovery (`describePatch`), explicit adapter insertion (`repairWires`), `timestamp_gated` deterministic patch execution, `MediaHandleRegistry` taint/pin checks, and portable `simon.cartridge.v1` save/reopen replay.
- **Greyhound 0.1 Browser Cartridge Player & Velvet Funk Exhibit:**
  - **458 B gzip** inactive article loader (`greyhound-loader.js`); **94,238 B gzip** active player (`host` + `frame` + `worker`).
  - Hardened **Profile B** isolation: build-pinned SHA-256 and streaming byte-cap verification on player bundles, cartridge, and prepared media; opaque `sandbox="allow-scripts"` `srcdoc` frame (`origin === "null"`, `connect-src 'none'`); classic Blob Web Worker; coherent WebAudio `AudioMasterClock` seek/pause/reset; and failure-closed restoration of the static poster and downloadable audio fallback.
  - **Velvet Funk** (`98 BPM`, 9 bars, seed `77`): preserved original composition rendered live in Greyhound with checked Simon geometry responding to musical sections, drum/bass/lead cues, RMS energy, and WAV spectral centroid brightness. *(Creative note: Velvet Funk is preserved intact as Simon's first historical multi-framework exhibit; Matthew's observation that parts of the arrangement feel promising yet somewhat busy/messy is recorded as creative direction for future compositions.)*

---

## 2. Licensing & Provenance Audit

- **Repository Code:** Original TypeScript source authored under the MIT License (`LICENSE`, `"license": "MIT"` in `package.json`), zero runtime dependencies (`dependencies` field absent). Dev-only build/test tools (`typescript`, `esbuild`, `@types/node`, `gpt-tokenizer`) are not distributed inside runtime or Greyhound bundles (`legalComments: "none"`, zero third-party runtime code bundled).
- **Research-Derived Algorithms (`docs/RESEARCH.md`):** Clean-room TypeScript implementations from published literature and open specifications — Euclidean/Bjorklund rhythm distribution, Cooley–Tukey radix-2 FFT, Robert Bristow-Johnson Audio EQ Cookbook biquad formulas, 2nd-order antiderivative antialiasing (ADAA2), Meijster/Felzenszwalb exact Euclidean distance transform, Witten–Sander diffusion-limited aggregation, and MIDI Association M2-104-UM bit tables.
- **Demonstration Assets (`examples/`):** All committed `.simon` programs, `.cartridge.json` bundles, `.wav` renders, `.mid` files, `.svg`/`.png`/`.mp4` previews, and `.fold.json`/`.cues.json` data files are deterministically generated from repository source code under MIT.

---

## 3. Known Limitations & Explicit Scope Boundaries (0.1)

| Area | 0.1 Status | Boundary / Notes |
|---|---|---|
| **Core kernel, stdlib, cartridges, Baby frameworks** | Qualified (Experimental `0.1.0-exp`) | Deterministic across Node >= 22 and Chromium ESM; surface syntax may evolve post-0.1. |
| **Greyhound Profile B (Desktop Chrome & Edge)** | Qualified | Verified on `Chrome 159` and `Edge 160` (Windows) including exported Toolglass article interaction and 5-minute playback soak. |
| **Greyhound Profile A (Distinct-origin `allow-same-origin`)** | Disabled / Unqualified | Refused at runtime (`PROFILE_UNQUALIFIED_ORIGIN`) in 0.1; Profile B opaque sandbox is sole admitted profile. |
| **Firefox, Safari, physical Android/iOS devices** | Unqualified | Not available on qualification host; articles preserve accessible static poster + downloadable WAV/MIDI/SVG/MP4 exhibits. |
| **Physical wired A/V output loopback latency** | Unmeasured | Software `AudioContext.getOutputTimestamp()` skew is measured; physical speaker-to-display latency requires loopback hardware. |
| **MIDI 2.0 UMP (`src/host/baby-sound-midi2.ts`)** | Qualified offline subset | M2-104-UM `MT=0x2` (32-bit) and `MT=0x4` (64-bit) Channel Voice packets verified against independent hex vectors; no hardware drivers or MIDI-CI. |
| **MIDI 2.0 Clip File (`M2-116-U` `SMF2CLIP`)** | Deferred / Quarantined | Not supported in 0.1; `src/baby/sound/mcf.ts` is quarantined as an internal `"SUMP"` test fixture only. |
| **External / live I/O connectors** | Deferred | Only bounded in-memory and fixture file connectors are included in Baby Connect 0.1. |

---

## 4. Reproducible Build & Verification Commands

```bash
npm install
npm test
node dist/src/cli.js doctor
node dist/src/cli.js test examples/tests/creative_suite.json --seed 42
npm run bench
node examples/baby/velvet_funk/replay.mjs examples/baby/velvet_funk/out/velvet_funk.cartridge.json
node examples/baby/harmonic_engraving/replay.mjs examples/baby/harmonic_engraving/out/harmonic_engraving.cartridge.json
npm run build:greyhound
node scripts/qualify-greyhound-release.mjs --soak-sec=300
```
