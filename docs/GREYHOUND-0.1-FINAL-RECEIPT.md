# GREYHOUND 0.1 — Final Implementation & Qualification Receipt

**Date:** 19 December 2026  
**Commission:** GREYHOUND-001 (Commissioner: Lucy · Authority: Matthew Watkins · Editorial: Pip)  

---

## 1. Exact Baseline & Clean Implementation SHAs

- **Simon Baseline (`creative/baby-collection`):** `f978a87a1bddb55f969c1db32726937f7a65869b` (receipt `dd284dc7211133e8b5758e3aa0c452190d4ddbd1`)
- **Authoritative Spec:** `docs/GREYHOUND-0.1-TECHNICAL-SPEC.md` (`782927dbee95da12bf0f85897410762f90a702d3`)
- **Simon Branch (`embed/greyhound-001`):**
  - Stage A Implementation SHA: `8b7cf54036a65fa67788d406a10d9baa39d48935`
  - Stage A Receipt SHA: `938df17837c6dc122f8a3960ee374535aeb323c4` (`docs/GREYHOUND-STAGE-A-RECEIPT.md`)
  - Stage B Implementation SHA: `9a7782d0cc33d6f0d6381830ac5befd3ef80e3f6`
  - Stage B Receipt SHA: `d506e95cb55a81b1b04b864e38e762f90a702d3` (`docs/GREYHOUND-STAGE-B-RECEIPT.md`)
- **Toolglass Feature Branch (`feat/greyhound-embed-001` from `main`):**
  - Stage C Implementation SHA: `3cc82081f9ee0e8ce13680bfc3ec8dccf2722aca` (`f:\Projects\Toolglass`)

---

## 2. Working Preview Locations (Local)

- **Simon Standalone Harmonic Orbit:** `greyhound/dist/preview/index.html` (via `npm run build:greyhound`)
- **Simon Standalone Velvet Funk:** `greyhound/dist/preview/velvet-funk.html`
- **Toolglass Staged Article:** `/articles/velvet-funk` (`app/articles/velvet-funk/page.tsx`)
- **Toolglass Standalone Preview:** `/greyhound/preview` (`app/greyhound/preview/page.tsx`)

---

## 3. Build Manifest & Footprint vs Scorecard

| Artifact | Minified (B) | Gzip (B) | Brotli (B) | SHA-256 |
|---|---:|---:|---:|---|
| `greyhound-loader.js` | 788 | **476** | 388 | `sha256:351f6329717c967d573db3b47c0776dd0f71ffafe4d11b8dee141ed885a19fef` |
| `greyhound-host.js` | 22,051 | 8,134 | 7,006 | `sha256:5f414a79bb2c2822fef3db39e568ba829465fa88bee46f4fd3e1b05398ec707e` |
| `greyhound-frame.js` | 50,720 | 16,116 | 14,467 | `sha256:d8e8453328e575570350829b018c56bb13aab4c38e418bde43329b3008ee99d0` |
| `greyhound-worker.js` | 252,376 | 67,311 | 57,216 | `sha256:dca2409eb55bff93f47bb3c91be97064e8d40be3453738380f5ad4fefb209568` |

- **Generic article enhancement:** **476 B gzip** (target `<= 5 KiB`).
- **Active player executable transport (basic & cross-media):** **91,561 B gzip** (under `<= 100 KiB` basic ceiling and `<= 180 KiB` cross-media ceiling).
- **Default Simon bundles (`npm run bench`):** Zero regression (`embedded` 44,220 B, `runtime` 47,767 B, `coreHost` 54,552 B, `cartridgeTooling` 53,130 B gzip); zero runtime dependencies.

---

## 4. Cartridge & Prepared Media Provenance

- **Harmonic Orbit:** `harmonic_orbit.cartridge.json` (3,185 B, `rawSha256` `sha256:7eabd639a244c3bd526ce4cf83f524937a8431d4950d08c78b19047f4a35b9e9`, `canonicalDigest` `sha256:2834d274f4359a73f175727c0a5116545cdfbf8a774f42482e8a1a492587839a`).
- **Velvet Funk:**
  - `velvet_funk_engraving.cartridge.json` (6,829 B, `rawSha256` `sha256:5c8e97b54ad58d70bdb3bdfb35c921fd1ea60a6c939b2ce8ae6659e916bcad7e`, `canonicalDigest` `sha256:9b2a6a6f70805418e068d5cbb724934b971eb8930e2d9c3b7c4c5397643ede11`).
  - `velvet_funk.wav` (2,115,962 B, 48 kHz mono, 22.0408125 s, `sha256:6c093c3fe506cd3e1c3f2bf5f20ea1968deceee957a80b9a9c8a038af31cf0b0` — exact copy of `SIMON-BABY-INTEGRATE-004` reference WAV).
  - `velvet_funk.cues.json` (318 score events from `velvetFunkScore()`, `sha256:f202b07b4538a0feea017f06690c0aa53001706d136944db204b6a864e36e762`).

---

## 5. Measured Security, Lifecycle & Performance Evidence

- **Simon Test Suite (`npm test`):** **644/644 passed** (633 baseline + 7 Stage A + 4 Stage B tests).
- **Toolglass Build & Validator:** `node scripts/validate-greyhound-exhibits.mjs` passed (1 exhibit); `npm run build` (`vinext build`) prerendered 93 static routes including `/articles/velvet-funk` and `/greyhound/preview` with 0 errors.
- **Chrome CDP (`Chrome/159.0.8154.60`, `win32 10.0.26320`, 4× CPU throttling):**
  - **Idle:** 0 iframes, 1 poster image, 0 eager cartridge/WAV/player requests.
  - **Cross-origin isolation + CSP:** `parentBlocked: true`, `fetchBlocked: true`, `svgLines: 60` (Harmonic Orbit) / `56` (Velvet Funk), live controls alter checked Simon SVG output.
  - **50 mount/dispose cycles:** 0 remaining iframes.
  - **Harmonic Orbit:** 30 warm starts p50 = 105.4 ms, **p95 = 127.0 ms** (`<= 250 ms`), 0 failures; 30 cold starts (10 Mbit/s, 100 ms RTT, cache disabled) p50 = 782.3 ms, **p95 = 812.4 ms** (`<= 1,500 ms`), 0 failures.
  - **Velvet Funk:** 30 warm starts p50 = 196.7 ms, **p95 = 255.3 ms** (includes 2.1 MiB WAV + cues + cartridge transfer), 0 failures.

---

## 6. Hosting, Supported Paths & Remaining Public-Release Gates

- **Hosting:** `<GreyhoundExhibit />` supports `NEXT_PUBLIC_GREYHOUND_FRAME_ORIGIN` for a distinct static HTTPS origin (`sandbox="allow-scripts allow-same-origin"` + strict CSP) and automatically falls back to opaque `sandbox="allow-scripts"` when hosted on the same origin as the magazine. No DNS, account, or production changes were made.
- **Pending Browser / Hardware Gates:**
  - Desktop Firefox, Desktop Safari, Android Chrome (hardware), and iOS Safari (hardware) remain explicitly **pending**.
  - Physical wired audio/video loopback skew measurement and 5-minute continuous playback run remain **pending** (software `AudioMasterClock` + `getOutputTimestamp` skew tracking is implemented).
- **Exact Next Actions:**
  1. **Lucy:** Technical integration review of `embed/greyhound-001` and `feat/greyhound-embed-001`.
  2. **Matthew:** Creative review of Harmonic Orbit and Velvet Funk living engraving (and optional alternate arrangement if desired).
  3. **Pip:** Editorial review of `/articles/velvet-funk` and `docs/GREYHOUND-AUTHORING-GUIDE.md`.
