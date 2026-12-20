# SIMON 0.1-RC1 — Closure & Release Qualification Receipt

**Date:** 19 December 2026  
**Commission:** `SIMON-CLOSURE-001` (Commissioner: Lucy · Authority: Matthew Watkins · Editorial: Pip)  
**Candidate Branch:** `release/simon-0.1-rc1`

---

## 1. Remote Branches, Pinned SHAs & Provenance

| Component / Lane | Branch | Verified Remote SHA | Link |
|---|---|---|---|
| **Simon 0.1-RC1** | `release/simon-0.1-rc1` | *(pushed at closure commit)* | https://github.com/matthewjameswatkins1978-cyber/simon/tree/release/simon-0.1-rc1 |
| **Greyhound 0.1R** | `embed/greyhound-001` | `2d144a6277e61a47264b96979e9000a965f80cf7` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/embed/greyhound-001 |
| **Toolglass Embed** | `feat/greyhound-embed-001` | `90bba9b17c928117712755f11c936a69530ee98b` | https://github.com/matthewjameswatkins1978-cyber/Toolglass/tree/feat/greyhound-embed-001 |
| **Baseline (`creative/baby-collection`)** | `creative/baby-collection` | `dd284dc7211133e8b5758e3aa0c452190d4ddbd1` | — |
| **Baby Sound (Stage C)** | `baby/sound-001` | `89cf1a14f50a031df507b8bb138f2d318ee2f778` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/baby/sound-001 |
| **Baby Graphics (Stage C)** | `baby/graphics-001` | `cfd26bc788d05f2889c0b9611df024216e5da49d` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/baby/graphics-001 |
| **Baby Maths (Stage C)** | `baby/maths-001` | `c358c6db3d36ce9949d644721eaa98032ea1ec90` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/baby/maths-001 |
| **Baby Connect** | `baby/connect-001` | `520bef2d8ad06a1d37bea03fa6a8183c3f96b678` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/baby/connect-001 |

All four specialist branches merged cleanly (`--no-ff`) with zero file overlap and zero merge conflicts.

---

## 2. Consolidated Qualification Evidence (Observed)

- **`npm run build` (`tsc`):** Passed (0 errors).
- **`npm test`:** **798 / 798 passed**, 0 failed, 0 skipped (`62.26 s`).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 14`, `symbolsChecked: 164`, `examplesChecked: 0`, `issues: []`.
- **`node dist/src/cli.js test examples/tests/creative_suite.json --seed 42`:** **5 / 5 passed** (`36 ms`).
- **`npm run bench` (esbuild ESM browser gzip / brotli):**
  - `embedded`: `44,220 B` / `37,776 B`
  - `runtime`: `47,767 B` / `40,715 B`
  - `runtimeHost`: `49,312 B` / `42,010 B`
  - `core`: `53,030 B` / `45,064 B`
  - `coreHost`: `54,552 B` / `46,365 B`
  - `capabilities`: `2,017 B` / `1,780 B`
  - `stdlibAll`: `14,760 B` / `12,921 B`
  - `cartridgeTooling`: `53,130 B` / `45,048 B`
  - `batteriesIncluded` (`.`): `93,656 B` / `78,702 B`
  - Zero runtime dependencies (`package.json` has no `dependencies`); Browser + Node purity preserved.
- **Deterministic Cartridge Replays:**
  - `velvet_funk/replay.mjs`: `ok: true`, `steps: 220`, `traceHash: d744cb1f087091f58dd2cd7817d19dd2e19f5e2074d8983f6307f89a142c21ce`, `reloadMediaMatches: true`.
  - `harmonic_engraving/replay.mjs`: `ok: true`, `steps: 192`, `traceHash: b9cfc8c309d8c4fe955b3e5bc56384833595ac4cfb2ccecc64cb416fe8f56bf3`.
- **Greyhound 0.1R (`npm run build:greyhound` + CDP qualification):**
  - `greyhound-loader.js`: `476 B` gzip; active basic player (`host` + `frame` + `worker`): `93,359 B` gzip.
  - Profile B opaque `srcdoc` (`sandbox="allow-scripts"`) + classic Blob worker, R03 activation failure/retry/dispose, coherent `seek`, keyboard/mobile/reduced-motion, and WebAudio playback verified in **Chrome (`Chrome/159.0.8154.60`)** and **Edge (`Edg/160.0.4443.27`)** on `win32 10.0.26320`.
  - 5-minute (300 s) Chrome soak on `velvet_funk.wav`: 26 cycles, `p50 |skew| = 17.9 ms`, `p95 |skew| = 33.99 ms`, `max = 35.22 ms`, `maxDroppedFrames = 4`, `audioState: "running"`, `clockSource: "audio-output-timestamp"`.
- **Toolglass Static Build & Exhibit Validation (`feat/greyhound-embed-001`):**
  - `node scripts/validate-greyhound-exhibits.mjs`: passed (1 exhibit: `velvet_funk.exhibit.json`, cartridge `6,829 B`, media `2,145,216 B`; `.gitattributes` `* -text` added under `public/greyhound/` to prevent Windows CRLF pin drift).
  - `npm run build` (`vinext build`): prerendered 93 static routes (0 skipped), including `/articles/velvet-funk` and `/greyhound/preview`.

---

## 3. Working Local Previews

- **Simon Greyhound Harmonic Orbit:** `greyhound/dist/preview/index.html` (via `npm run build:greyhound`)
- **Simon Greyhound Velvet Funk:** `greyhound/dist/preview/velvet-funk.html`
- **Toolglass Velvet Funk Article:** `/articles/velvet-funk` (`app/articles/velvet-funk/page.tsx`)
- **Toolglass Greyhound Preview:** `/greyhound/preview` (`app/greyhound/preview/page.tsx`)

---

## 4. The Expressive Machine & MIDI 2.0 Scope

- **Cross-Lane Artifact Set:**
  - `examples/baby/sound/expressive_machine.fold.json` and `examples/baby/graphics/collection/data/expressive_machine.fold.json` are byte-identical (`sha256:57ffe20474a5b498c02cc050608b8c7785be86ca5b64598d7d59536c64c5e156`).
  - Sound artifacts: `expressive_machine.mcf` (`3,265 B`), `expressive_machine.mid` (`1,200 B`), `expressive_machine.trace.json` (`1,243 B`).
  - Graphics artifacts: `expressive-machine.svg` (`58,446 B`), `expressive-machine.png` (`103,357 B`), `expressive-machine-analysis.json` (`3,745 B`).
  - Expressive Machine + MIDI 2.0 tests: **17 / 17 passed**; `node examples/baby/graphics/collection/expressive.mjs` reproduces with zero content drift.
- **MIDI 2.0 Interoperability & Hardware Limitations (Recorded Accurately):**
  - `src/host/baby-sound-midi2.ts` implements an offline, deterministic UMP-structured subset using `MT=0x2` for its MIDI 2.0 Channel Voice packet encoding rather than the MIDI 2.0 UMP specification's `MT=0x4` 64-bit Channel Voice message type.
  - MIDI-CI (Capability Inquiry), Profile Configuration, Property Exchange negotiation, and OS/hardware MIDI 2.0 driver transport are **not** implemented.
  - Expressive Machine does not yet have a dedicated `.cartridge.json` exhibit bundle (Velvet Funk and Harmonic Orbit are the qualified cartridge exhibits).

---

## 5. Capability & Documentation Inventory

- **Core & Host:** `src/core/`, `src/host/`, `src/stdlib/`, `src/cartridge/`, `src/library/`, `src/repl/`, `src/testing/`, `src/compute/`, `src/greyhound/`.
- **Baby Frameworks:** `src/baby/shared/`, `src/baby/sound/`, `src/baby/graphics/`, `src/baby/maths/`, `src/baby/connect/`, `src/baby/registry.ts`.
- **Key Documentation:** `README.md`, `docs/LANGUAGE_GUIDE.md`, `docs/MULTIMEDIA_ARCHITECTURE.md`, `docs/GREYHOUND-0.1-TECHNICAL-SPEC.md`, `docs/GREYHOUND-AUTHORING-GUIDE.md`, `docs/GREYHOUND-0.1-FINAL-RECEIPT.md`, `docs/baby/CREATIVE_COOKBOOK.md`, `docs/SIMON-BABY-INTEGRATE-004-RECEIPT.md`.

---

## 6. Known Limitations & Remaining Release Gates

1. **Pending Browser / Hardware Matrix:** Desktop Firefox, Desktop Safari, Android Chrome (hardware), iOS Safari (hardware), and physical wired A/V loopback skew measurement remain unverified.
2. **External / Hardware Connectors:** Only bounded in-memory / fixture file connectors and offline MIDI/WAV/MCF file exports are implemented; live network, MIDI hardware drivers, and WebAudio worklet streaming are out of scope for 0.1.
3. **Human & Editorial Release Gates (No `main` merge or public deploy until signed off):**
   - **Lucy:** Technical acceptance of `release/simon-0.1-rc1`, `embed/greyhound-001`, and `feat/greyhound-embed-001`.
   - **Matthew:** Creative and product judgement on Velvet Funk, Harmonic Orbit, and Expressive Machine.
   - **Pip:** Toolglass editorial and publication approval for `/articles/velvet-funk` and `docs/GREYHOUND-AUTHORING-GUIDE.md`.
