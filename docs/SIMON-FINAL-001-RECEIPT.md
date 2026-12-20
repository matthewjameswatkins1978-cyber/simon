# SIMON-FINAL-001 — Final Release & Toolglass Readiness Receipt

**Date:** 20 December 2026  
**Commissioner:** Matthew Watkins · **Technical Steward:** Lucy · **Editorial:** Pip · **Implementation:** Antigravity

---

## 1. RESULT

**COMPLETE** — Simon `0.1`, Greyhound `0.1` (Profile B opaque sandbox), and the staged Toolglass Velvet Funk resident exhibit are complete, qualified against independent specifications and live exported magazine pages, and pushed to clean candidate branches ready for human sign-off.

---

## 2. REVISIONS

| Repository / Role | Branch | Verified Remote SHA | Link |
|---|---|---|---|
| **Simon 0.1 Release Candidate** | `release/simon-0.1-rc1` | *(receipt commit; tested implementation `a9ef3ff372eb12b38e7d669d8f7300ea06669242`)* | https://github.com/matthewjameswatkins1978-cyber/simon/tree/release/simon-0.1-rc1 |
| **Greyhound 0.1 Feature Branch** | `embed/greyhound-001` | `9c0f9b008fdaf021499d83df44b583ac3ceefc03` | https://github.com/matthewjameswatkins1978-cyber/simon/tree/embed/greyhound-001 |
| **Toolglass Resident Exhibit** | `feat/greyhound-embed-001` | `b9a85736bea170e9931f72891d3868f037c78b64` | https://github.com/matthewjameswatkins1978-cyber/Toolglass/tree/feat/greyhound-embed-001 |
| **Integrated Specialist Pins** | `baby/{sound,graphics,maths,connect}-001` | Sound `89cf1a1` · Graphics `cfd26bc` · Maths `c358c6d` · Connect `520bef2` | — |

*(Pip's active working tree in `f:\Projects\Toolglass` was left 100% untouched; all Toolglass build/export work ran in an isolated temporary Git worktree that was removed after pushing.)*

---

## 3. QUALIFICATION

### Simon 0.1 Consolidated Suite (`a9ef3ff372eb12b38e7d669d8f7300ea06669242`)
- **`npm test`:** **798 / 798 passed**, `0` failed, `0` skipped (`66.06 s`).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 14`, `symbolsChecked: 164`, `issues: []`.
- **`node dist/src/cli.js test examples/tests/creative_suite.json --seed 42`:** **5 / 5 passed** (`42 ms`).
- **M2-104-UM Standard UMP Vectors (`tests/baby_sound_midi2_golden.test.ts`, `tests/baby_sound_midi2.test.ts`):** **23 / 23 passed** against hand-derived M2-104-UM bit-table hex vectors (`MT=0x2` 1-word 32-bit MIDI 1.0 CV; `MT=0x4` 2-word 64-bit MIDI 2.0 CV including Pitch 7.9 Attribute Type `0x03` and atomic Program Change + Bank Valid), plus word-count truncation, reserved-bit, MSB-violation, and boundary-value rejections.
- **Deterministic Cartridge Replays:**
  - `velvet_funk/replay.mjs`: `ok: true`, `steps: 221`, `traceHash: d744cb1f087091f58dd2cd7817d19dd2e19f5e2074d8983f6307f89a142c21ce`.
  - `harmonic_engraving/replay.mjs`: `ok: true`, `steps: 192`, `traceHash: b9cfc8c309d8c4fe955b3e5bc56384833595ac4cfb2ccecc64cb416fe8f56bf3`.
- **Fresh-Checkout Verification:** Clean `git clone` -> `npm ci` -> `npm run build` -> `doctor` -> `check examples/w1_turtle_star.simon` -> `check examples/greyhound/velvet_funk/velvet_funk_engraving.simon --std --exhibit` -> `npm run build:greyhound` -> `velvet_funk/replay.mjs` passed (`0` errors).
- **Compressed Browser ESM Footprints (`npm run bench`, gzip / brotli):**
  - `embedded`: **44,220 B** / `37,776 B`
  - `runtime`: **47,767 B** / `40,715 B`
  - `runtimeHost`: **49,312 B** / `42,010 B`
  - `core`: **53,030 B** / `45,064 B`
  - `coreHost`: **54,552 B** / `46,365 B`
  - `capabilities`: **2,017 B** / `1,780 B`
  - `stdlibAll`: **14,760 B** / `12,921 B`
  - `cartridgeTooling`: **53,130 B** / `45,048 B`
  - `batteriesIncluded` (`.`): **93,656 B** / `78,702 B`
  - Zero runtime dependencies (`package.json` has no `dependencies`); zero `node:*`, `eval`, or `Function` in runtime/host/Baby modules.

### Greyhound 0.1 & Actual Exported Toolglass Article Qualification
- **Greyhound Bundles (`npm run build:greyhound`):**
  - Inactive loader (`greyhound-loader.js`): **458 B gzip** (`769 B` min, `sha256:40916118dfc9b54af8d691a45d38d025329b9cab828879e2c114eafb884bdac1`).
  - Active player (`host` `10,128 B` + `frame` `16,799 B` + `worker` `67,311 B`): **94,238 B gzip**.
- **Toolglass Static Build & Preflight (`feat/greyhound-embed-001`):**
  - `validate-greyhound-exhibits.mjs`: passed (`1` exhibit, cartridge `8,182 B`, prepared media `2,148,318 B`).
  - `tsc --noEmit`, `vinext build` (`93` static routes, `0` skipped), `npm run prepare:pages` (`dist/pages` including `greyhound/0.1.0/*`, `greyhound/exhibits/velvet-funk/*`, `articles/velvet-funk/index.html`, and `greyhound/preview/index.html`), and `editorial-preflight.mjs` (`54` unique article/review routes, `60` daily editions, `10` weekly editions) all passed.
- **Exported Magazine Article Browser Qualification (`scripts/qualify-toolglass-article.mjs`, serving `dist/pages` with default browser autoplay rules):**
  - Verified on **Chrome (`Chrome/159.0.8154.60`)** and **Microsoft Edge (`Edg/160.0.4443.27`)** (`win32 10.0.26320`):
    - Idle article: Toolglass header/navigation/prose intact, `0` iframes, `0` eager player/cartridge/WAV fetches, all `4` downloadable exhibits (WAV, MIDI, SVG, MP4) return HTTP 200.
    - Real reader mouse click (`Input.dispatchMouseEvent`) activates Profile B (`sandbox="allow-scripts"`, `allow="autoplay"` gesture delegation, `origin: "null"`, `workerMode: "blob"`), starts WebAudio (`audioState: "running"`, `clockSource: "audio-output-timestamp"`), and animates checked Simon SVG geometry (`78` initial segments; density control increases segments `70 -> 88` / `75 -> 94`; palette control switches stroke ink to `cobalt-ink`; pause/reset/resume and `375px`/`1280px` zero-overflow verified).
    - Real reader keyboard `Enter` (`Input.dispatchKeyEvent`) on tampered worker bundle fails closed (`FETCH_HASH_MISMATCH`), preserves static poster + WAV/MIDI/SVG/MP4 links, and recovers to live playback on retry click.
- **Corrected 5-Minute (`300 s`) Soak (`scripts/qualify-greyhound-release.mjs --soak-sec=300`, Chrome CDP):**
  - **Completed full plays:** **13** (`300 s / 22.0408125 s = 13.61`, `maxPlayheadObservedSec: 21.161 s`; prior 26-cycle count corrected).
  - **Software clock skew (`AudioContext.getOutputTimestamp()` vs visual `rAF` playhead, `n = 298`):** `p50 = 17.55 ms`, `p95 = 34.11 ms`, `max = 34.83 ms`.
  - **Animation/render scheduling:** `0` dropped frames (`renderSchedulingMaxDroppedFrames: 0`).
  - **Physical audiovisual output latency:** `UNMEASURED_NO_LOOPBACK_HARDWARE`.

---

## 4. RELEASE ARTIFACTS

- **Simon Distribution & Docs (`release/simon-0.1-rc1`):**
  - Public README (preserving `main`'s introduction & prose with 0.1 facts): `README.md`
  - Release Notes & Licensing/Provenance Audit: `docs/RELEASE_NOTES_0.1.md`
  - Human & AI Creative Cookbook (8 domains + minimal Greyhound example): `docs/baby/CREATIVE_COOKBOOK.md`
  - Greyhound Technical Spec, Authoring Guide & Final Receipt: `docs/GREYHOUND-0.1-TECHNICAL-SPEC.md`, `docs/GREYHOUND-AUTHORING-GUIDE.md`, `docs/GREYHOUND-0.1-FINAL-RECEIPT.md`
- **Greyhound Build & Exhibits (`npm run build:greyhound` -> `greyhound/dist/`):**
  - Versioned player bundles (`0.1.0`), `manifest.json`, standalone `harmonic_orbit` & `velvet_funk` exhibits/previews, `release-qualification.json`, and `toolglass-article-qualification.json`.
- **Toolglass Resident System (`feat/greyhound-embed-001`):**
  - Reusable `<GreyhoundExhibit />` component (`components/GreyhoundExhibit.tsx`), validator (`scripts/validate-greyhound-exhibits.mjs`), GitHub Pages exporter (`scripts/prepare-pages.mjs`), Pip's editorial guide (`docs/GREYHOUND-PUBLISHING-GUIDE.md`), and staged Velvet Funk article (`app/articles/velvet-funk/page.tsx` + `public/greyhound/exhibits/velvet-funk/` with `.exhibit.json`, `.cartridge.json`, `.cues.json`, `.wav`, `.mid`, `_hero.svg`, `_preview.mp4`).

---

## 5. REMAINING LIMITATIONS

- **Unsupported in 0.1:**
  - Arbitrary reader-supplied/URL-injected cartridges; distinct-origin Profile A (`allow-same-origin` refused with `PROFILE_UNQUALIFIED_ORIGIN`); real-time `AudioWorklet` browser synthesis; OS/hardware MIDI 2.0 drivers and MIDI-CI negotiation.
- **Experimental (`0.1.0-exp`):**
  - Simon surface syntax, stdlib/Baby module surfaces, and `simon.cartridge.v1` / `greyhound.exhibit.v1` schemas; `src/baby/sound/mcf.ts` is quarantined strictly as an internal `"SUMP"` timed-UMP test fixture (no `.mcf` file distributed).
- **Untested / Unqualified Platforms:**
  - Desktop Firefox (not installed on host), Desktop Safari (macOS unavailable), physical Android Chrome and iOS Safari hardware (only `375×812` mobile viewport emulation tested), and physical wired A/V loopback latency hardware. All degrade safely to static poster + downloadable WAV/MIDI/SVG/MP4 exhibits.
- **Deferred Beyond 0.1:**
  - Official MIDI Association M2-116-U (`SMF2CLIP` / `.midi2`) clip file container; external live network/hardware Baby Connect connectors; public npm registry publication (`"private": true` retained).
  - *(Operational note: Switchboard remote endpoint token returned `Credential has expired` during session check; local inbox had `0` unread messages, and Pip's editorial guide is committed directly in Toolglass `docs/GREYHOUND-PUBLISHING-GUIDE.md`.)*

---

## 6. RELEASE OPERATIONS (Post-Approval Only)

Once Lucy, Matthew, and Pip record sign-off, no additional development is required — execute only:

1. **Simon (`f:\Projects\simon`):**
   ```bash
   git checkout main && git pull --ff-only origin main
   git merge --no-ff origin/release/simon-0.1-rc1 -m "release: Simon 0.1 and Greyhound 0.1"
   git tag -a v0.1.0 -m "Simon 0.1.0 (experimental kernel, Baby Collection, Greyhound 0.1)"
   git push origin main v0.1.0
   ```
2. **Toolglass (from a clean checkout/PR so Pip's local working tree is unaffected):**
   - Open and merge PR `feat/greyhound-embed-001` -> `main` (which triggers `.github/workflows/editorial-preflight.yml` and `.github/workflows/deploy-pages.yml` to publish `/articles/velvet-funk/` on `https://toolglass.co.uk`).

---

## 7. HUMAN ATTENTION

1. **Lucy (Technical Readiness):** Sign-off on `release/simon-0.1-rc1`, `embed/greyhound-001` (`9c0f9b0`), and `feat/greyhound-embed-001` (`b9a8573`) as a scoped Chromium-qualified 0.1 release with accessible fallback.
2. **Matthew (Creative & Product Approval):** Final approval to tag Simon `v0.1.0` and publish Velvet Funk as the inaugural historical Simon cartridge exhibit.
3. **Pip (Editorial & Publication Approval):** Editorial review of `/articles/velvet-funk/`, `docs/GREYHOUND-PUBLISHING-GUIDE.md`, and front-page/index placement timing on Toolglass.
