# GREYHOUND-0.1 — Stage B Qualification Receipt (Velvet Funk)

**Branch:** `embed/greyhound-001`  
**Stage A Implementation SHA:** `8b7cf54036a65fa67788d406a10d9baa39d48935`  
**Clean Stage B Implementation SHA:** `9a7782d0cc33d6f0d6381830ac5befd3ef80e3f6`  

---

## 1. Build Manifest & Executable Footprint (`npm run build:greyhound`)

| Artifact | Minified (B) | Gzip (B) | Brotli (B) | SHA-256 |
|---|---:|---:|---:|---|
| `greyhound-loader.js` | 788 | 476 | 388 | `sha256:351f6329717c967d573db3b47c0776dd0f71ffafe4d11b8dee141ed885a19fef` |
| `greyhound-host.js` | 22,051 | 8,134 | 7,006 | `sha256:5f414a79bb2c2822fef3db39e568ba829465fa88bee46f4fd3e1b05398ec707e` |
| `greyhound-frame.js` | 50,720 | 16,116 | 14,467 | `sha256:d8e8453328e575570350829b018c56bb13aab4c38e418bde43329b3008ee99d0` |
| `greyhound-worker.js` | 252,376 | 67,311 | 57,216 | `sha256:dca2409eb55bff93f47bb3c91be97064e8d40be3453738380f5ad4fefb209568` |

- **Generic article enhancement (`greyhound-loader.js`):** 476 B gzip (target <= 5,120 B gzip).
- **Active cross-media player executable total:** 91,561 B gzip (target <= 184,320 B gzip; preferred <= 153,600 B gzip).

---

## 2. Velvet Funk Cartridge & Prepared Media Provenance

- **Originating baseline:** `SIMON-BABY-INTEGRATE-004`, 98 BPM, 9 bars (36 quarter-beats), seed 77, 48,000 Hz mono 16-bit PCM WAV (`22.0408125 s`).
- **Cartridge (`velvet_funk_engraving.cartridge.json`):** 6,829 B, `rawSha256` = `sha256:5c8e97b54ad58d70bdb3bdfb35c921fd1ea60a6c939b2ce8ae6659e916bcad7e`, `canonicalDigest` = `sha256:9b2a6a6f70805418e068d5cbb724934b971eb8930e2d9c3b7c4c5397643ede11`.
- **Prepared audio (`velvet_funk.wav`):** 2,115,962 B, `sha256:6c093c3fe506cd3e1c3f2bf5f20ea1968deceee957a80b9a9c8a038af31cf0b0` (matches `examples/baby/velvet_funk/out/velvet_funk.wav` byte-for-byte; decoded size 4,231,836 B <= 16 MiB).
- **Prepared cues (`velvet_funk.cues.json`):** 318 score events extracted deterministically from `velvetFunkScore()`, `sha256:f202b07b4538a0feea017f06690c0aa53001706d136944db204b6a864e36e762`.
- **Standalone preview:** `greyhound/dist/preview/velvet-funk.html`.

---

## 3. Regression & Real Browser Qualification

- **`npm test`:** 644/644 passed (640 prior + 4 new Stage B tests in `tests/greyhound_stage_b.test.ts`), 0 failures.
- **`npm run bench`:** Zero regression in default Simon bundles and zero runtime dependencies.
- **Chrome CDP (`Chrome/159.0.8154.60`, 4× CPU throttle):**
  - Idle (`preview/velvet-funk.html`): 0 iframes, 1 poster image, 0 eager WAV/cue/cartridge/player requests.
  - Live Velvet Funk playback: `ok: true`, `state: "playing"` -> `reset()` -> `state: "ready"`, `svgLines: 56`, `paletteChangedSvg: true` (`toolglass-warm` -> `cobalt-ink` alters checked Simon SVG output).
  - 30 warm starts (4× CPU, including 2.1 MiB WAV + cues + cartridge transfer): p50 = 196.7 ms, p95 = 255.3 ms, max = 443.5 ms, 0 failures.

---

## 4. Supported / Unsupported Paths & Notes

- **Supported:** Explicit gesture audio activation, Web Audio `AudioContext` master clock (`getOutputTimestamp` when available, `AudioContext.currentTime` / host monotonic fallback explicitly labeled), Mute/Volume/Retry Audio controls, live `density` & `palette` controls driving checked Simon output, Pause/Reset.
- **Pending:** Desktop Firefox, Desktop Safari, Android Chrome, iOS Safari hardware testing, and physical wired audio/video loopback skew measurement.
