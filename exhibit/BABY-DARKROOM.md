# Toolglass · Baby Darkroom 01

Open the standalone REPL HTML in a recent desktop Chrome or Edge browser. Click **Darkroom** and choose a local JPEG or PNG. For this series choose a file from Originals, then select the matching recipe in the menu. Alternatively click **Open recipe** and choose a .simon file. Press **Develop** or Ctrl+Enter to run your edits. Compare at left and right. Save the accepted proof as PNG and the draft as SIMON source.

Each run starts from the imported pixels. Undo replays up to 24 previous recipes on the same photo. Opening a different photo clears that history. Cancel terminates the active worker. Close retains the photo in memory for the session. Clear photo releases the working images. No photo upload, remote fetch or AI service is required. Output PNGs are new browser encodings. Keep your original files for metadata and colour profiles.

## The photographs

Originals are the unmodified JPEG downloads, renamed. The following Wikimedia Commons records identify the originals as public domain in the US. Derivatives are editorial experiments made with SIMON. No endorsement by NASA or the subjects is implied.

* **Tetons.jpg** · Ansel Adams, The Tetons and the Snake River, 1942, Grand Teton National Park. [Source and rights](https://commons.wikimedia.org/wiki/File:Adams_The_Tetons_and_the_Snake_River.jpg). Midnight atlas maps the river and sky to three inks. Copperplate hatches the shadows and traces local contrast.
* **Johnson.jpg** · NASA, Katherine Johnson, 1983. [Source and rights](https://commons.wikimedia.org/wiki/File:Katherine_Johnson_1983.jpg). Hand tint is an invented warm palette. It makes no claim to restore historical colours. Signal red offsets the red and blue channels of a two-ink screen. Zoom to 100% to inspect the dots.
* **Earthrise.jpg** · William Anders, Apollo 8, NASA, 24 December 1968. [Source and rights](https://commons.wikimedia.org/wiki/File:NASA-Apollo8-Dec24-Earthrise.jpg). Orbital gives the Moon an iron-red surface. Sun print adjusts the planet through a feathered mask and reverses the palette.

## Programme interface

The SIMON kernel checks and plans an `on render() -> list<action>` handler. The isolated host revalidates each plan and grants only photo actions on a scratch buffer. Numeric and colour constraints come from the catalogue. Use one job at a time. Limits are 24 MiB encoded input, 8 million pixels, 8192 per side, 12 actions, 16,384 source characters and 15 seconds per worker. The current version uses 8-bit sRGB. Identical decoded pixels and seeds are reproducible. Browser decoding and colour management may vary.

After opening a photo, try this in the developer console.

```js
const ask = simon.darkroom.request
const {contracts, examples} = await ask({operation:"catalog"})
const state = await ask({operation:"state"})
const {source} = examples.find(e => e.title === "Midnight atlas")
const trial = await ask({operation:"preview", source, expectedRevision:state.revision})
console.log(trial.stats, trial.actions, trial.diagnostics, trial.error)
```

Preview returns an RGBA frame without changing the proof. State includes before and after histograms, 1st and 99th percentiles, median, mean and counts of black and white pixels. Fully transparent pixels are excluded. Use `run` to accept a source. For a targeted edit pass `edit:{start,end,insert}` in place of source, together with expectedRevision and draftVersion from state. Positions are UTF-16 offsets. Use `open` with a File or Blob supplied explicitly by the host, `export` for a PNG Blob and accepted source, and `undo`, `cancel` or `reset` as needed. The image never becomes an arbitrary file capability for SIMON.

Masks use fractional centre and radii. A new mask replaces the previous mask. Auto levels measures the whole current image and applies the adjustment inside the mask. Clear removes the mask. Grain is seeded, and screen and etch spacing are in source pixels.
