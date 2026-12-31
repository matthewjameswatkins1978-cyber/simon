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

Start with `// @print` on the first line. Use `on render()` or a numeric event record with up to 16 fields. Return one `print.paper` followed by named `print.layer` actions. Each layer takes a scene. Its background is ignored. Try `:find ink_`, `:find press_` or `:find print.` in the REPL with Shift+Enter.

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

## Ink and Press studies

Select **Print techniques** in the Source menu to open any of the 17 single-process examples. For a multi-layer composition, open **10 · Nocturne**. Change petals to 6 and compare the crown with the two upper eyes. Switch off Dust L and Dust R to see the original silhouette. Control values are offsets, so returning to zero restores the first proof.

The authoring profile opts into version 2 of gfx.press_screen and gfx.pixel_halftone. Version 2 calculates grid bounds in the rotated frame. Dense two-ink screens that exceed 500 dots return an error instead of losing a plate. Increase cell size if that happens. Version 1 stays available in the existing Baby Graphics library. Re-rendering older angled screens in this authoring page may add dots in previously unfilled areas.

### A short agent workflow

Use `await simon.printInfo()` for the profile, limits and reusable Mark declaration. The catalogue includes exampleId for every ink, press and halftone operation. Example lookup and preview leave your editor, playback and undo history alone. Preview returns the full SVG, parameters, named layers, planned actions and evaluation metrics on success. Read diagnostics and error on failure. Use one job at a time.

```js
const ask = simon.request
const options = await ask({operation:"examples"})
const example = await ask({operation:"example", id:"press_screen"})
const trial = await ask({operation:"preview", source:example.source, parameters:{seed:27}})
console.log(trial.print?.layers, trial.diagnostics, trial.error)
```

To try an edit to the current draft, open Nocturne first. This changes the wing colour only in the returned proof.

```js
const current = await ask({operation:"state"})
const start = current.source.indexOf("#9dd0ad")
const edit = {expectedRevision:current.revision, version:current.draftVersion,
  edits:[{start,end:start+7,insert:"#ffbb88"}]}
const candidate = await ask({operation:"preview", ...edit})
console.log(candidate.status, candidate.print?.count)
// After reviewing candidate.print.svg, accept the same edit with
// await ask({operation:"patch", ...edit})
```

Use `layers` to read each name, mark count and visibility. To hide a layer, request `{operation:"visibility", layer:"Crown", visible:false, expectedRevision:current.revision}`. Re-read state after committing an edit. Visibility changes only affect the current view and reset on rerender.

Run `npm run build` then `node scripts/print-studies.mjs` to write all 18 sources, individual SVGs and the proof sheet to dist/studies.

## Toolglass · Series 02 · Drawing and pigment

Open the standalone HTML file and use the Source menu to try the four pieces. All numbers below are offsets from the original composition. Restore zero to return to the proof. The eight shorter examples under **Drawing and pigment** isolate one process at a time.

| Example | Try | Look for |
| --- | --- | --- |
| 11 · A City of Light | skyline 1.4 | Towers and their windows change together inside the graphite shell. |
| 12 · Last Watch | wind 0.95 | Rain changes direction against a fixed charcoal cloud bank. |
| 13 · Field Notes | sway -75 | Poppy stalks bend while the washes keep their registration. Toggle the individual petal layers. |
| 14 · Drift | wetness -0.52, steps -5, current 0.6 | Compare the tighter pools of cyan and pink. Current moves the threads and plankton. |

Evaluate `:find pigment_` with Shift+Enter. For agents, `examples` lists technique names mentioned in each source. The four new `example` records also include a suggested variation. This example compares two proofs without changing the accepted drawing.

```js
const request = simon.request
const menu = await request({operation:"examples"})
const wet = menu.filter(x => x.techniques.includes("gfx.pigment_diffuse"))
const {source,variation} = await request({operation:"example",id:"medusa"})
for (const parameters of [{},variation]) {
  const result = await request({operation:"preview",source,parameters})
  console.log(result.print?.layers, result.ms, result.diagnostics, result.error)
}
```

### Pigment diffusion

`gfx.pigment_diffuse(drops,width,height,ink,wetness,steps,seed)` accepts 1–16 positions in paper coordinates, integer sides 1–1600, a hex colour, wetness 0–1 and 1–24 whole steps. Place a single drop with `print.points([160,120])`. Use separate layers for different colours. An integer seed repeats the texture.

The press starts with an empty 32 × 24 Baby Graphics material field. It injects all drops on the first step, advances diffusion and seeded flow, then traces sixteen density levels into translucent polygons. This is an artistic approximation. The contours are deliberately visible, closed loops are filled individually, and separate inks overlap optically. It does not model chemical mixing or elapsed drying time. The original wash tool uses layered insets and dark edges. Both effects remain editable as vectors.

Regenerate the four sources, SVGs and proof sheet with `node scripts/print-proofs.mjs dist/pigment --pigment`. Add `--png` for optional Inkscape rendering at 2880 × 1980 per piece. The standalone browser requires no Inkscape installation.

## Toolglass · Series 03 · Optics and exposure

Open the standalone HTML in a desktop browser. Select 15–18 from Source, change a number and press Enter. Each control starts at zero. Hide one layer at a time to see how the composition works.

| Example | Try | Look for |
| --- | --- | --- |
| 15 · Phase Portrait | shift 36, pitch -0.3 | The two families of rings move apart. Turn off Vermilion to isolate the source of the interference. |
| 16 · The Vanishing Floor | twist -5, orbit 1.2 | The spiral reverses. The moving yellow points have displaced red and blue edges. |
| 17 · Sun Paper | exposure -1.3, curl 41 | The blue coating darkens while the fern changes shape. Toggle Sensitiser for the mottled ground. |
| 18 · A Place Remembered | exposure -1.5, flight 0.85 | The sunset darkens inside the silhouette. Hide Second exposure to reveal the ridge beneath. |

These are original vector studies in optical and photographic processes. They use procedurally drawn subjects and require no image files. The cyanotype and double exposure are artistic interpretations. Contrast and apparent interference change with the zoom level. Inspect the SVG at full size for the finest lines.

### Composing a print

Try `:find optics_` in the REPL with Shift+Enter. The Optics and exposure menu contains ten editable studies. Use `gfx.optics_expose(scene, stops)` to adjust fill and stroke colours in linear light from -6 to +6 stops. One stop doubles light, with channels clipped at white. Opacity is preserved. Paper colour belongs to the host, so expose a filled rectangle to adjust the ground. Bokeh, prism and cross-star effects can expand a scene. Split positive effects across layers above 480 output marks.

Use `print.mask(name, scene, outline)` in place of a layer when the exposure must stay inside a polygon. Give 3–256 points in paper coordinates. The SVG keeps the source geometry inside a named group with a clip path. A mask is visual and does not redact underlying data.

### AI workflow

```js
const ask = simon.request
const options = await ask({operation:"examples"})
const masked = options.filter(x => x.techniques.includes("print.mask"))
const {source,variation} = await ask({operation:"example",id:"echo"})
const candidate = await ask({operation:"preview",source,parameters:variation})
if(candidate.print) console.table(candidate.print.layers.filter(l=>l.masked))
else console.log(candidate.diagnostics,candidate.error)
```

The preview includes the complete SVG. Compare with a second preview using an empty parameters object. To regenerate from the repository root, run `node scripts/print-proofs.mjs dist/optics --optics`. Add `--png` for Inkscape raster exports. The standalone REPL also exports PNGs directly.
