# Interactive SIMON editions

![The three studies in the offline gallery](../examples/interactive/preview.jpg)

[Three experiments in motion](../examples/interactive/index.html) is a local gallery. Open any figure.html directly in a browser. Put that single file on a site in a sandboxed iframe with allow-scripts. Keep the adjacent artwork.svg for a static fallback. The authoring tools run at build time. The reader gets an offline player, a table of measurements and a pool of reusable SVG layers.

## Build a figure

From a built checkout with the CLI linked, try the following.

```sh
simon check examples/interactive/futures.simon
simon render --describe print.trace
simon render examples/interactive/futures.simon --interactive --dry-run
simon render examples/interactive/futures.simon --interactive --param rate=2.8 --out experiment
simon verify experiment
```

Use a fresh output folder. The dry run performs the whole computation without writing files. The result includes a suggested embed, initial settings, bytes, receipt and verification command. Verification rebuilds the full grid and compares the bytes. It detects drift and edits, without authenticating the author.

## Author in SIMON

Start with [the camera](../examples/interactive/camera.simon), [the linkage](../examples/interactive/arms.simon) or [the two populations](../examples/interactive/futures.simon). Use the print profile. On the second line put a single JSON comment like this.

```simon
// @print
// @figure {"title":"Two dots","question":"How far apart?","caption":"One dot moves.","alt":"One fixed and one moving dot.","stepMs":400,"controls":[{"name":"gap","label":"Gap in pixels","values":[20,40,60,80],"start":40}]}
on render(e:{gap:num}) -> list<action> {
  [print.paper(160,90,"#faf8f0"),
   console.draw_circle(36,45,9,"#163e42"),
   console.draw_circle(36+e.gap,45,9,"#bd4026"),
   print.readout("Distance in pixels",e.gap)]
}
```

Each control names a numeric event field. The slider follows the given order. Play cycles the last control, leaving the others fixed. Use one to three controls with distinct finite values, up to 120 combinations in total. Choose 80 to 5,000 ms per step. All frames must have the same dimensions. Combined SVG samples are limited to 12 MB before sharing layers. The print budget of 33 actions includes the paper and up to eight readouts. A failed combination stops publication and reports its settings.

Ordinary still exports use the starting settings. The checker selects the print contracts from the header. It detects qualified Baby Maths and Baby Connect calls through SIMON tokens. Both use the existing pure functions without device grants. The figure dry run also validates metadata, input ranges and all sampled runs.

For example, pipe normalised values through `connect.route(56,346,1,0)` to get vertical pixel positions, then `print.trace(60,720,"#17589e",3)` to get a mark for print.group. The trace takes 2 to 256 evenly spaced samples. Invert values first for a rising vertical axis. Use print.readout to share exact numbers with the player and state table.

## Agent interface

- In Node, import `describeFigure`, `composeFigure` and `figureInfo` from `simon-lang/publish`. Call `composeFigure(source, {rate:4})` for a filename-to-text object. No disk writes or AI service are needed. Use a separate process for cancellation.
- Read states.json to inspect defaults, imports, input combinations and full-precision measurements without a browser. The player rounds only the visible readouts.
- Inside the figure, call `window.simonFigure.describe()`, `read()`, `set({rate:4,steps:36})`, `play()`, `pause()` or `reset()`. A change emits simonchange with the current state on the figure window. Unknown values are rejected before mutation. A sandboxed parent cannot directly script the figure.
- These are bounded simulations sampled ahead of time. Sliders select listed values. Change the SIMON source and rebuild for a new range, equation or continuous input model.

## Responsive embeds and readouts

Copy figure.html and embed.js together for a magazine column. Use the markup in embed.html or the CLI's embed field. If the files live in a subdirectory, update both paths. The script belongs immediately after its iframe. It accepts a height only from that frame's window, without same-origin access. The initial height is a fallback. The child reports changes to its actual content height, including on phone rotation. Only the height and message type cross the sandbox. A standalone figure needs no parent script.

Add an optional readouts object to the second-line JSON, keyed by the exact measurement label.

```json
{"readouts":{"Distance":{"unit":"cm","precision":3,"nearZero":0.00001}}}
```

Precision means decimal places from 0 to 15. A nonnegative nearZero threshold displays a value as zero when its absolute magnitude is at or below the threshold. Other values still round to the chosen precision. Without a precision setting the display uses five significant digits. The tooltip, read() API, states.json and states.csv retain the original numbers. The CSV distinguishes parameter and readout columns with prefixes. Use the JSON for the unit metadata.

Use `--event focus` for a handler named focus instead of render. For example, a camera with an `on focus` handler can produce a still, a table of its readouts or a complete interactive edition with the same source.
