# Greyhound 0.1 — Editorial Authoring Guide (Toolglass)

This guide defines the repeatable 11-step workflow for publishing interactive Simon exhibits inside Toolglass articles using Greyhound 0.1.

---

## 1. Limits & Policy (Enforced at Build Time & Runtime)

- **Cartridge (`simon.cartridge.v1`):** `<= 262,144 B` raw JSON; entry source `<= 32,768` UTF-8 bytes.
- **Prepared Media (`greyhound.exhibit.v1`):** `<= 8 MiB` total encoded bytes per exhibit; audio `<= 30 s`, `<= 2` channels, `<= 48,000 Hz`, `<= 16 MiB` decoded PCM; raster/poster `<= 2,000,000` pixels.
- **Paths:** All descriptor asset paths (`poster.path`, `cartridge.path`, `preparedMedia[].path`) must be sibling/subdirectory relative paths with no `..`, no leading `/`, no URL schemes, and no query/fragment characters.
- **Idle Budget:** Unopened articles render only a static poster, accessible description, fallback link, and native `Load & Play Exhibit` button. Zero worker, `AudioContext`, cartridge, or WAV requests occur before reader activation.

---

## 2. Repeatable 11-Step Workflow

1. **Author in Simon:** Write and check your `.simon` exhibit against `EXHIBIT_MANIFEST` (`gfx.segment`, `anim.keyframe`, `music.tone`).
2. **Export Cartridge & Prepared Media:** Export a `simon.cartridge.v1` JSON file (via `exportCartridge()`), generate a static SVG/PNG poster, and (for cross-media exhibits) export pinned audio (`.wav`) and cue JSON (`.cues.json`).
3. **Generate Pinned Descriptor:** Create `<exhibit>.exhibit.json` (`schema: "greyhound.exhibit.v1"`) with exact `rawSha256`, `canonicalDigest`, `bytes`, `derivation` metadata (`cartridgeDigest`, `seed`, `manifestVersion`, `settingsHash`), and bounded `controls`.
4. **Stage & Validate:** Copy the exhibit directory into Toolglass `public/greyhound/exhibits/<slug>/` and run:
   ```bash
   node scripts/validate-greyhound-exhibits.mjs
   ```
5. **Preview & Assess:** Open `/greyhound/preview/` in a local Toolglass build (`npm run build && npx vite preview` or `vinext dev`) and verify live execution, audio gesture, reset, and control responsiveness.
6. **Independent AI Critique (Optional):** Run independent listening/visual critique on the rendered output and revise the score or engraving before editorial attachment.
7. **Revise as Appropriate:** Re-export the cartridge/media and regenerate the pinned descriptor hashes after any edit.
8. **Attach to Article:** Render `<GreyhoundExhibit />` (`components/GreyhoundExhibit.tsx`) inside the article route, supplying `posterAlt`, `fallbackSummary`, and `fallbackMediaPath`.
9. **Verify Accessibility, Performance & Fallback:** Confirm keyboard navigation (`Space`/`k` play/pause, `r` reset, `ArrowLeft`/`ArrowRight` step), `prefers-reduced-motion: reduce` manual stepping, `<noscript>` fallback, and zero console/CSP errors.
10. **Toolglass Publication Checklist:** Run `npm run build` (`vinext build`) and confirm static prerendering succeeds with zero errors.
11. **Publish Under Existing Editorial Approval:** Merge and deploy only after Lucy's technical review, Matthew's creative review, and Pip's editorial sign-off.

---

## 3. Versioning & Rollback

- Player bundles live under immutable versioned paths: `public/greyhound/<version>/` (`0.1.0` for this release).
- To upgrade, publish a new version directory alongside `0.1.0` and update `playerVersion` in `<GreyhoundExhibit />` or the descriptor.
- To roll back an article immediately, revert `playerVersion` to the prior immutable directory or remove `<GreyhoundExhibit />` while leaving the static poster and audio fallback intact.
