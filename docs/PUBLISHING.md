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

## Offline print plates

[Three studies in counter-rotation](../examples/publishing/rotations.simon) imports a [wheel](../examples/publishing/components/workshop/wheel.simon) three times with different twists and line densities. Run from the checkout.

![Three studies in counter-rotation](../examples/publishing/rotations.png)

```sh
simon render --describe scene.
simon render examples/publishing/rotations.simon --module-dir examples/publishing/components --dry-run
simon render examples/publishing/rotations.simon --module-dir examples/publishing/components --preview phone --layer Meridian --out centre
simon render examples/publishing/rotations.simon --module-dir examples/publishing/components --svg-size 1500x500 --png 3000x1000 --out rotations
simon verify rotations
```

Use a fresh destination each time. Open `rotations/proof.html` to compare a 1440 px cover, 680 px article column and 360 px phone and follow the named links to individual layers without another compile. A separate `--preview cover|column|phone` writes only the selected proof image as `preview.svg` with its inputs, budget and receipt. It runs the full composition so shared work and limits are checked. It skips the PNG and separate layer files. The default proof directory is distinct from the final edition. Use `--layer` with a proof and omit both options for the final plate.

- `print.paper(3000,1000,"#f6e9c8")` sets logical units. `--view-box 1000,0,1000,1000` crops to the middle wheel. `--svg-size 600x600` sets its intrinsic display size. Omitted dimensions default to the paper. SVG fits the viewBox proportionally.
- `--png 3000x1000` rasterises the viewBox at the requested resolution using local Chrome, Edge or Chromium (or set `CHROME_PATH`). Only this option needs a browser. Maximum 8192 per side and 8,388,608 pixels, or 32 MiB of raw RGBA. Browser, encoding and other process memory are additional. Fonts and encoders vary by machine. Verification compares the archived PNG dimensions and digest, without re-encoding.
- `--module-dir` grants local lookup under that root. Alternatively use `--module workshop.wheel=examples/publishing/components/workshop/wheel.simon`. Keep imported modules pure. The plate receipt embeds resolved source, SHA-256 and version (the content digest when no version was supplied). Verification uses only those pins. Treat the receipt as source code when sharing.
- `simon.plate/1` identifies the compiler by a SHA-256 of the compiled CLI and publishing import graph with normalised newlines. Archive the matching compiler build with the edition. The digest identifies it but cannot recover it. A changed build fails byte comparison. Existing animation, figure and table receipts retain their own formats.
- `simon render --describe` lists functions with module, signature, example and example kind. A programme runs as supplied. An expression fits the right side of a binding in a print event. Filter by prefix or try `simon render --describe scene.circel` for suggestions.
- `budget.json` reports total fuel and allocation counts, the 16 most costly functions by inclusive fuel (nested costs overlap), and layer marks, path points, SVG bytes and transformed bounds before clipping. Text bounds are approximate. Allocation counts measure SIMON work, not heap bytes. The JSON dry run gives the budget without writing files.

| Offline still limit | Standard | Trusted heavy print |
| --- | ---: | ---: |
| Fuel | 1,500,000 | 6,000,000 |
| Allocations | 80,000 | 320,000 |
| Actions including paper | 33 | 97 |
| Action payload bytes | 2,000,000 | 8,000,000 |
| Marks | 3,500 | 10,000 |
| SVG characters | 1,300,000 | 5,000,000 |

For trusted local stills only, add `--heavy-print` to both render and verify. Neither mode raises the 500 marks per layer, 256 points per mark, absolute coordinate bound of 100,000, 16,384 paper or SVG side limit, or PNG budget. These options grant no authority to a reader, interactive figure or animation.

## For agents and build scripts

- `simon render --describe` gives JSON signatures for the print profile, limits and usage. A render returns JSON with resolved parameters, dimensions, file sizes for the chosen image, an embed template and verification arguments. Fill in meaningful alt text.
- Add `--dry-run` for a full render in memory. Errors go to stderr as JSON with source diagnostics when available. No destination is created.
- Reuse `--params tide/parameters.json` and override individual values with `--param seed=6 --param time_ms=3000`. The default destination is the source stem plus `.render`. Existing folders are protected, so choose a new `--out` for each edition.
- `simon verify tide` reruns the saved programme and compares the expected bytes, including the SHA-256 receipt. Preserve line endings. This detects drift with the current compiler. It does not authenticate the publisher. Keep the source, settings, proof and receipt private unless you mean to share them.
- Node build tools can import `compose` from `simon-lang/publish`. Calling `compose(source, {parameters:{seed:6}, frames:60, stepMs:200})` returns a filename-to-text object without file writes. Run builds in a separate process for cancellation. Use only the image on the reader's page.

## Authoring

Ordinary console drawings, scene values and segment plates can be stills. For mixed layers start with `// @print` and `print.paper`. Interleave console.draw_circle, console.draw_rect and console.draw_line with print.layer, print.mask and print.detail. The last takes a name, scene and minimum visible width in CSS pixels. The layer is hidden at smaller sizes, so its geometry still counts toward the budget. Use named scene layers for large batches. A standard sheet has at most 32 layers, 500 marks per layer and 3,500 marks in total.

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

## Named events and tables

Use `--event name` for an alternative entry point in a print, segment or console drawing. Graphics accept numeric controls via `--param` and `--params`. The default handler remains render. Examples of data exports follow.

```sh
simon render examples/interactive/camera.simon --table --param depth=8 --out optics-data
simon render examples/w5_data_transform.simon --table --event summarize --payload '{"items":[{"name":"Ink","price":3.25,"qty":4,"active":true}],"discount":0.1}' --out billing-data
simon verify billing-data
```

The second example uses shell quoting for a POSIX shell. In Node use `composeTable(source, {event:"summarize", payload:{items:[], discount:0}})` from `simon-lang/publish`. The [saved billing example](../examples/publishing/billing/) includes inputs, output state, rows and a receipt.

Table mode accepts a pure expression, print readouts or a checked named handler with optional JSON payload and initial state (`--state`). The named data host grants only data.emit. Each emission becomes a row. Without emissions, a list produces one row per item and a single record produces one row. Nested values use JSON in CSV. Text beginning with spreadsheet formula characters is prefixed with an apostrophe in CSV. Use data.json for exact rows and result.json for the original result or returned state.

New receipts include the compiler package version, language semantics version, framework contract versions and entry event. Verification replays with the installed compiler. Keep old packages intact and rebuild into a fresh directory when comparing editions produced before versioned receipts.
