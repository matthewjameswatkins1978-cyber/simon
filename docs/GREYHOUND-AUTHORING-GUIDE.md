# Greyhound 0.1 — Editorial Authoring Guide (Toolglass)

This guide defines the repeatable workflow for publishing interactive Simon exhibits inside Toolglass articles using Greyhound 0.1.

---

## 1. Security, Isolation & Budget Policy (Enforced at Build Time & Runtime)

- **Profile B Isolation Only:** Greyhound 0.1 runs exclusively in **Profile B**: player bundles (`greyhound-frame.js`, `greyhound-worker.js`) are fetched same-origin against build-pinned SHA-256 hashes and hard streaming byte caps, then mounted inside an opaque `sandbox="allow-scripts"` `srcdoc` iframe (`origin === "null"`, `connect-src 'none'`) running checked Simon computation inside a classic Blob Web Worker. Do not add `allow-same-origin` or weaken the CSP.
- **Cartridge (`simon.cartridge.v1`):** `<= 262,144 B` raw JSON; entry source `<= 32,768` UTF-8 bytes.
- **Prepared Media (`greyhound.exhibit.v1`):** `<= 8 MiB` total encoded bytes per exhibit; audio `<= 30 s`, `<= 2` channels, `<= 48,000 Hz`, `<= 16 MiB` decoded PCM; raster/poster `<= 2,000,000` pixels.
- **Paths & LF Pinning:** All descriptor asset paths must be safe relative paths (no `..`, no leading `/`, no schemes, queries, or fragments). Keep `public/greyhound/.gitattributes` (`* -text`) intact so Windows Git checkouts never alter LF bytes on SHA-256-pinned JSON/SVG/JS files.
- **Idle Budget:** Unopened articles render only a static poster, accessible attribution/caption, downloadable media fallback links, and a `458 B` gzip activation loader (`greyhound-loader.js`). Zero worker, `AudioContext`, cartridge, or WAV requests occur before reader activation.

---

## 2. Five-Step Magazine Publication Workflow

1. **Create a Simon Cartridge:** Author and check your `.simon` exhibit against `EXHIBIT_MANIFEST` (`gfx.segment`, `anim.keyframe`, `music.tone`).
2. **Export & Qualify Assets:** Export the deterministic `simon.cartridge.v1` JSON (`exportCartridge()`), generate a static SVG/PNG poster, and (for cross-media exhibits) export pinned audio (`.wav`) and cue/spectral JSON (`.cues.json`).
3. **Supply the Pinned Exhibit Descriptor:** Create `<slug>.exhibit.json` (`schema: "greyhound.exhibit.v1"`) with exact `rawSha256`, `canonicalDigest`, `bytes`, `derivation` metadata, accessible `poster.alt` and `fallback`, and bounded `controls`. Copy the exhibit folder to Toolglass `public/greyhound/exhibits/<slug>/` and validate:
   ```bash
   node scripts/validate-greyhound-exhibits.mjs
   ```
4. **Add `<GreyhoundExhibit />` to the Article:** Render `<GreyhoundExhibit />` (`components/GreyhoundExhibit.tsx`) inside the Toolglass article route with clear attribution and downloadable fallback media (`fallbackMediaPath`).
5. **Build Static Pages & Smoke-Test:** Run the static magazine build and GitHub Pages route preparation:
   ```bash
   npm run build
   npm run prepare:pages
   node scripts/editorial-preflight.mjs
   ```
   Serve `dist/pages` locally, open the exported article route, verify zero idle iframe/audio activity, click **Load & Play Exhibit**, confirm audio/visual response, keyboard operation (`Space`/`k`, `r`, `ArrowLeft`/`ArrowRight`), `prefers-reduced-motion`, and static fallback links.

---

## 3. Versioning & Rollback

- Player bundles live under immutable versioned paths: `public/greyhound/<version>/` (`0.1.0` for this release).
- To upgrade, publish a new version directory alongside `0.1.0` and update `playerVersion` in `<GreyhoundExhibit />` and the descriptor.
- To roll back an article immediately, revert `playerVersion` to a prior version directory or remove `<GreyhoundExhibit />` while keeping the static poster and downloadable audio/media links in place.
