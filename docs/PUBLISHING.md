# Publish an illustration

For diagrams and simulations with reader controls, see [interactive editions](INTERACTIVE.md).

Build once with `npm ci`, `npm run build` and optionally `npm link` in the repository. Without linking, use `node dist/src/cli.js` in place of `simon`. No REPL, account or server is required.

```sh
simon render examples/publishing/clock.simon --svg
simon render examples/publishing/clock.simon --frames 60 --step-ms 200 --out tide
simon verify tide
```

Open [the example proof](../examples/publishing/tide-dial/proof.html) locally. The proof compares page, column and inline sizes. It needs its sibling files. For a website, copy **just** `replay.svg` or the still `artwork.svg` and use an ordinary image.

```html
<img src="replay.svg" alt="An ivory hand circles a vermilion sun above engraved waves" width="160">
```

Use CSS width 1em for a drop cap or 100% for a full column. Embed as an image so the media queries follow the drawing's viewport. The animated SVG reuses matching layers. CSS selects precomputed frames, with the first frame as a static fallback for reduced motion or viewers without CSS animation. No scripting, network fetches or SIMON runtime in the image. The browser still draws the vectors. In email clients that block SVG, use a separately exported raster fallback.

## For agents and build scripts

- `simon render --describe` gives JSON signatures for the print profile, limits and usage. A render returns JSON with resolved parameters, dimensions, file sizes for the chosen image, an embed template and verification arguments. Fill in meaningful alt text.
- Add `--dry-run` for a full render in memory. Errors go to stderr as JSON with source diagnostics when available. No destination is created.
- Reuse `--params tide/parameters.json` and override individual values with `--param seed=6 --param time_ms=3000`. The default destination is the source stem plus `.render`. Existing folders are protected, so choose a new `--out` for each edition.
- `simon verify tide` reruns the saved programme and compares the expected bytes, including the SHA-256 receipt. Preserve line endings. This detects drift with the current compiler. It does not authenticate the publisher. Keep the source, settings, proof and receipt private unless you mean to share them.
- Node build tools can import `compose` from `simon-lang/publish`. Calling `compose(source, {parameters:{seed:6}, frames:60, stepMs:200})` returns a filename-to-text object without file writes. Run builds in a separate process for cancellation. Use only the image on the reader's page.

## Authoring

Ordinary console drawings, scene values and segment plates can be stills. For mixed layers start with `// @print` and `print.paper`. Interleave console.draw_circle, console.draw_rect and console.draw_line with print.layer, print.mask and print.detail. The last takes a name, scene and minimum visible width in CSS pixels. The layer is hidden at smaller sizes, so its geometry still counts toward the budget. Use named scene layers for large batches. A sheet has at most 32 layers, 500 marks per layer and 3,500 marks in total.

The [dial programme](../examples/publishing/clock.simon) declares a numeric time_ms event field. Baking samples it at start + frame index times stepMs. Use 1 to 120 frames at 16 to 60,000 ms intervals, a constant paper size and up to 12 MB of sampled SVG. A 60-frame cycle at 200 ms lasts 12 seconds. It is simulated time, independent of the wall clock.

| Expression | Result |
| --- | --- |
| clock.elapsed_ms(900,200) | 700 ms |
| clock.countdown_ms(700,1000) | 300 ms left |
| clock.loop_ms(1250,1000) | 250 ms |
| clock.phase(1250,1000) | 0.25 turns |
| clock.pause_ms(900,500) | Held at 500 ms |
| clock.seek_ms(900,500,2000) | 2400 ms after jumping to 2000 at 500 |

These are pure time mappings for composing programmes. They do not give the static image interactive transport controls. Existing public Toolglass and Greyhound players are unchanged.
