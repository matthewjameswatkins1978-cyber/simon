# GREYHOUND 0.1 — Final Implementation & Qualification Receipt

**Date:** 20 December 2026  
**Commission:** GREYHOUND-001 / GREYHOUND-001R / SIMON-FINAL-001 (Commissioner: Matthew Watkins · Technical Steward: Lucy · Editorial: Pip)  

---

## 1. Exact Baselines & Remote Feature Heads

- **Simon Baseline (`creative/baby-collection`):** `f978a87a1bddb55f969c1db32726937f7a65869b` (receipt `dd284dc7211133e8b5758e3aa0c452190d4ddbd1`)
- **Authoritative Spec:** `docs/GREYHOUND-0.1-TECHNICAL-SPEC.md` (`782927dbee95da12bf0f85897410762f90a702d3`)
- **Historical Greyhound Milestones (`embed/greyhound-001`):**
  - Stage A Implementation: `8b7cf54036a65fa67788d406a10d9baa39d48935` · Receipt: `938df17837c6dc122f8a3960ee374535aeb323c4`
  - Stage B Implementation: `9a7782d0cc33d6f0d6381830ac5befd3ef80e3f6` · Receipt: `d506e95cb55a81b1b04b841f3433c14e38acb3da`
  - Stage R03 Closure: `2d144a6277e61a47264b96979e9000a965f80cf7`
- **Toolglass Feature Branch (`feat/greyhound-embed-001`):** `b9a85736bea170e9931f72891d3868f037c78b64`

---

## 2. Build Manifest & Footprint vs Scorecard

| Artifact | Minified (B) | Gzip (B) | Brotli (B) | SHA-256 |
|---|---:|---:|---:|---|
| `greyhound-loader.js` | 769 | **458** | 381 | `sha256:40916118dfc9b54af8d691a45d38d025329b9cab828879e2c114eafb884bdac1` |
| `greyhound-host.js` | 27,408 | 10,128 | 8,684 | `sha256:ce321835ea2ba8827c393282e6567d5e3a4b533f2bfb3c0583d73c93f0197c6b` |
| `greyhound-frame.js` | 52,450 | 16,799 | 15,061 | `sha256:1a10c1a0be737e8e1edceb53cd652e0b009f625916fb8ef22673c2d5ae38a0b2` |
| `greyhound-worker.js` | 252,376 | 67,311 | 57,216 | `sha256:dca2409eb55bff93f47bb3c91be97064e8d40be3453738380f5ad4fefb209568` |

- **Inactive article enhancement:** **458 B gzip** (target `<= 5 KiB`).
- **Active player executable transport (basic & cross-media):** **94,238 B gzip** (`<= 100 KiB` basic ceiling and `<= 180 KiB` cross-media ceiling).
- **Zero runtime dependencies; zero default Simon bundle growth.**

---

## 3. Cartridge & Prepared Media Provenance

- **Harmonic Orbit:** `harmonic_orbit.cartridge.json` (`3,185 B`, `rawSha256` `sha256:7eabd639a244c3bd526ce4cf83f524937a8431d4950d08c78b19047f4a35b9e9`, `canonicalDigest` `sha256:2834d274f4359a73f175727c0a5116545cdfbf8a774f42482e8a1a492587839a`).
- **Velvet Funk:**
  - `velvet_funk_engraving.cartridge.json` (`8,182 B`, `rawSha256` `sha256:67be792f33cb2a79243aa1e77244632a2efa285a7c81ea3018497f7f002e86b4`, `canonicalDigest` `sha256:65f249ef60de05780123b309edce828d8d7a3e4a08d810c7b351acd849b44286`).
  - `velvet_funk.wav` (`2,115,962 B`, 48 kHz mono, `22.0408125 s`, `sha256:6c093c3fe506cd3e1c3f2bf5f20ea1968deceee957a80b9a9c8a038af31cf0b0` — untouched original `SIMON-BABY-INTEGRATE-004` audio).
  - `velvet_funk.cues.json` (`32,356 B`, 318 score events + 10 Hz Baby Maths FFT spectral centroid & RMS energy envelope, `sha256:cbbcd1c68854dd9266381790460b0bdc26f04f6e9d4e328b3d4a5e30557457bd`).

---

## 4. Hardened Profile B, Exported Toolglass Article & Corrected 5-Minute Soak Evidence

- **Profile B Only + Build-Pinned Frame/Worker Verification:**
  - `greyhound-host.js` embeds exact SHA-256 and byte-cap pins for `greyhound-frame.js` (`52,450 B`) and `greyhound-worker.js` (`252,376 B`), loading both through `fetchPinnedBytes` + `decodeStrictUtf8`. Distinct-origin Profile A (`allow-same-origin`) is disabled (`PROFILE_UNQUALIFIED_ORIGIN`).
  - Tampered worker bytes fail closed with `FETCH_HASH_MISMATCH`; oversized worker responses abort streaming with `FETCH_TOO_LARGE`; both restore the static poster, `Static audio fallback (WAV)` link, and `Retry Exhibit` button with `0` mounted iframes.
- **Actual Exported Toolglass Article (`dist/pages/articles/velvet-funk/`, `qualify-toolglass-article.mjs`):**
  - Verified in **Chrome (`Chrome/159.0.8154.60`)** and **Edge (`Edg/160.0.4443.27`)** on `win32 10.0.26320` **without** `--autoplay-policy` overrides:
    - Idle article: surrounding Toolglass header/navigation/prose intact, `0` iframes, `0` eager host/frame/worker/cartridge/WAV fetches, all 4 downloadable artifacts (WAV, MIDI, SVG, MP4) return HTTP 200.
    - Real reader mouse click (`Input.dispatchMouseEvent`) activates opaque `sandbox="allow-scripts"` `srcdoc` (`origin: "null"`, `allow="autoplay"` gesture delegation, `workerMode: "blob"`), unlocks live WebAudio (`audioState: "running"`, `clockSource: "audio-output-timestamp"`), and animates checked Simon SVG geometry (`78` -> `88`/`94` segments on density change, live palette switch to `cobalt-ink`, pause/reset/resume, `0` horizontal overflow at `1280px` and `375px`).
    - Real reader keyboard `Enter` (`Input.dispatchKeyEvent`) on tampered bundle fails closed (`FETCH_HASH_MISMATCH`) with poster + WAV/MIDI/SVG/MP4 fallbacks intact, and recovers to live playback on retry click.
- **Corrected 5-Minute (`300 s`) Admitted Playback Soak (`qualify-greyhound-release.mjs --soak-sec=300`, Chrome CDP):**
  - **Completed full plays:** **13** (`300 s / 22.0408125 s = 13.61`, `maxPlayheadObservedSec: 21.161 s`; prior 26-cycle report double-counted `ready` transitions and playhead wraps).
  - **Software clock skew (`AudioContext.getOutputTimestamp()` vs visual `rAF` playhead, `n = 298`):** `p50 = 17.55 ms`, `p95 = 34.11 ms`, `max = 34.83 ms`.
  - **Animation/render scheduling:** `0` dropped frames across 300 seconds (`renderSchedulingMaxDroppedFrames: 0`).
  - **Physical audiovisual output latency:** `UNMEASURED_NO_LOOPBACK_HARDWARE` (not claimed without hardware acoustic/optical loopback).

---

## 5. Unqualified Platforms & Remaining Release Gates

- **Unqualified Platforms (Degrade to Static Poster + Downloadable WAV/MIDI/SVG/MP4):**
  - Desktop Firefox (not installed on qualification host)
  - Desktop Safari (macOS unavailable on Windows qualification host)
  - Physical Android Chrome and iOS Safari mobile hardware (only mobile viewport emulation tested)
  - Physical wired audio/video loopback latency hardware
- **Approval Gates:** Hold `main` merge and live public deployment until Lucy (technical readiness), Matthew (creative/product approval), and Pip (Toolglass editorial/publication approval) record sign-off.
