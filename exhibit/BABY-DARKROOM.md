# Toolglass / Baby Darkroom 02

Open the standalone REPL HTML in desktop Chrome or Edge. Choose **Darkroom**, load A from Originals and load B if listed. Choose the recipe in the lower REPL or use **Open** for a .simon file. Edit the programme and press **Run** or Ctrl+Enter. The single output above the REPL switches between Proof, A and B. **Export > PNG** saves the accepted proof even while viewing an original. **Save .simon** saves the draft. Back to sketches restores your sketch in the same editor.

| Recipe | A | B | Try changing |
| --- | --- | --- | --- |
| Mountain signal | Tetons | | Reverse the vertical sort to pull the clouds upwards. |
| Borrowed sky | Tetons | Earthrise | Move the mask and lunar disc together. |
| Double horizon | Johnson | Tetons | Reduce screen strength to bring back the jacket. |
| Memory lines | Johnson | | Raise the upper brightness limit to break the portrait into longer streaks. |
| Transit | Earthrise | Tetons | Alter the height of one of the four landscape windows. |
| Distant light | Earthrise | Tetons | Compare difference with multiply. |

These are invented scenes. Each proof has the dimensions of A. The same three originals also work with the series 01 recipes described below.

Each run starts from the imported pixels. Undo replays up to 24 previous recipes on the same photo. Opening a different photo clears that history. Cancel terminates the active worker. Switching workspaces retains both inputs in memory for the session. Clear photos releases the working images. No photo upload, remote fetch or AI service is required. Output PNGs are new browser encodings. Keep your original files for metadata and colour profiles.

## The photographs

Originals are the unmodified JPEG downloads, renamed. The following Wikimedia Commons records identify the originals as public domain in the US. Derivatives are editorial experiments made with SIMON. No endorsement by NASA or the subjects is implied.

* **Tetons.jpg** · Ansel Adams, The Tetons and the Snake River, 1942, Grand Teton National Park. [Source and rights](https://commons.wikimedia.org/wiki/File:Adams_The_Tetons_and_the_Snake_River.jpg). Midnight atlas maps the river and sky to three inks. Copperplate hatches the shadows and traces local contrast.
* **Johnson.jpg** · NASA, Katherine Johnson, 1983. [Source and rights](https://commons.wikimedia.org/wiki/File:Katherine_Johnson_1983.jpg). Hand tint is an invented warm palette. It makes no claim to restore historical colours. Signal red offsets the red and blue channels of a two-ink screen. Zoom to 100% to inspect the dots.
* **Earthrise.jpg** · William Anders, Apollo 8, NASA, 24 December 1968. [Source and rights](https://commons.wikimedia.org/wiki/File:NASA-Apollo8-Dec24-Earthrise.jpg). Orbital gives the Moon an iron-red surface. Sun print adjusts the planet through a feathered mask and reverses the palette.

## Programme interface

The SIMON kernel checks and plans an `on render() -> list<action>` handler. The isolated host revalidates each plan and grants only photo actions on a scratch buffer. Numeric and colour constraints come from the catalogue. Use one job at a time. Limits are 24 MiB encoded and 8 million pixels per input, 8192 per side, 12 actions, 16,384 source characters and 15 seconds per worker. The current version uses 8-bit sRGB. Identical decoded pixels and seeds are reproducible. Browser decoding and colour management may vary.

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

## Experimental operations

* `photo.blend("screen",0.83)` scales B to cover A with a centre crop. Modes are normal, screen, multiply and difference. Amount runs from 0 to 1.
* `photo.montage(0.5,0.5,0.3,-12,1)` places B by centre x and y as fractions of A, width relative to A, clockwise degrees and opacity. Repeat for multiple cutouts.
* `photo.sort("rows",0,105,540,0)` orders contiguous pixels by brightness within an inclusive range. Use rows or columns, a maximum span of 2 to 8192 pixels and 1 for descending order. A mask confines the runs.

An agent can inspect each example's `requires` list before requesting inputs. Given two local File objects from the host, try the following in an async function.

```js
const request = simon.darkroom.request
for (const [slot,file] of [["A",portrait],["B",landscape]]) {
  const opened = await request({operation:"open",slot,file})
  if (opened.status !== "ok") return opened
}
const {examples} = await request({operation:"catalog"})
const {source} = examples.find(item => item.title === "Double horizon")
const {revision} = await request()
return request({operation:"preview",source,expectedRevision:revision})
```

Opening B replaces the second input and resets the accepted proof to A. Check state.second and state.view before comparing results. Replacing A retains B until you replace B or reset both.
