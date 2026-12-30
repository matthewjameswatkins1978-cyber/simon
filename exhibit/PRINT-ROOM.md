# Toolglass · Print Room 01

Open the standalone HTML in a desktop browser and select an example from the Source menu. Each example runs locally. Change a number and press Enter, or switch off a layer to see what it contributes. Export the current view as SVG or PNG. The supplied high-resolution PNGs are 2880 × 1980 RGB proofs. The SVGs have named groups and keep their original 960 × 660 coordinate system.

| Example | Try this | Look for |
| --- | --- | --- |
| 06 · The Last Carrier (carrier.simon) | Set drift to 12 | The two ink drums slip against the fixed wing cuts and cable. |
| 07 · The Listening Hill (receiver.simon) | Change orbit by 0.7 | The sky moves against the engraved steel and hatched hills. |
| 08 · Sounding (sounding.simon) | Compare tide -25 with 25 | The water covers and reveals the whale. Isolate the cuts in the sun and fin. |
| 09 · Closed Circuit (loop.simon) | Set turn to 0.36 | The two reels counter-rotate over a fixed halftone screen. |

All controls start at zero. Try integer seed 27, then return to 0 for the original impression. These are digital interpretations of printing processes. The proofs have no CMYK conversion, bleed or physical plate separations.

## Authoring a print

Start with `// @print` on the first line. Use `on render()` or a numeric event record with up to 16 fields. Return one `print.paper` followed by named `print.layer` actions. Each layer takes a scene. Its background is ignored. Try `:find ink_`, `:find press_` or `:find print.` in the prompt.

```simon
// @print
on render(e:{seed:num}) -> list<action> {
  let triangle = print.points([40,260,200,40,360,260])
  [print.paper(400,300,"#f4eacb"),
   print.layer("Slope",print.tint(gfx.ink_hatch(triangle,0.3,28,6,2,e.seed),"#103e41"))]
}
```

Use print.curve for a starting pair followed by groups of six numbers (two control points and an endpoint). Each cubic becomes 16 straight segments. Use print.group for lists of marks, and print.tint to recolour painted channels. Paper dimensions are 1–1600 per side, up to 32 layers, 500 marks per layer and 3500 per sheet. Fuel, allocation, payload, SVG and worker time limits also apply.

## Structured access

In the authoring page, call `await simon.request({operation:"catalog"})` for available functions. With example 09 loaded, try this in the browser console.

```js
const s = await simon.request({operation:"state"})
const r = await simon.request({operation:"run", source:s.source,
  expectedRevision:s.revision, parameters:{seed:27, turn:0.36}})
console.log(r.status, r.print?.layers, r.diagnostics, r.error)
```

Inspect returns the accepted plan summary. Result includes the complete proof. Layer checkboxes affect the visible export from simon.svg(), leaving the complete result intact. Use the existing revision-checked patch operation for source edits. Print authoring uses the SIMON kernel and Baby Graphics in a separate worker with paper and layer authority only. This profile is for authoring and static exports. It cannot issue a magazine cartridge or change Toolglass's pinned runtime.

To regenerate from the repository root, run `npm run build:repl` and `node scripts/print-proofs.mjs dist/proofs`. Append `--png` for optional Inkscape rasterisation.
