# SIMON Live REPL

Open [the standalone file](../exhibit/repl.html) in a current desktop Chrome or Edge browser. From GitHub use **Download raw file** and open the downloaded HTML. It contains the worker, kernel, examples and media host. It requires no installation, network connection, AI account or API key.

## Make a first sketch

1. Orbit opens silently. Press **Play sound**. A group of marks brightens for each note, unless reduced motion is enabled. Set BPM and Loop below the picture.
2. Change `17` to `71` in the editor and press Ctrl+Enter or Cmd+Enter. The new phrase takes up the current beat. This preview reschedules voices on a valid edit and can cut a sustained note. It is not a gapless performance transport.
3. Type `melody` in the prompt. Try `:type melody`, then `gather(melody, [0, 3, 0, 1])`. Use Up and Down to recall commands. Shift+Enter evaluates a selection or the current line. Ctrl+Space completes names from the active catalogue. Try `:find rand` and `:help gather`.
4. Change a function name to something unknown. Check the diagnostic and listen to the earlier loop continue. Undo and Redo recall committed source and definitions. Ctrl+period stops sound. Cancel terminates an in-flight worker job. The next request restores definitions.
5. Select Tide to see and hear a single signal, Bells for relative weights, Garden for a static study, or Loom for a separate line-only drawing with editable numeric parameters. Zoom, drag, fit or enter full screen. **Size** sets export dimensions while preserving proportions.

### Four composable operations

| Expression | What comes back |
| --- | --- |
| `gather(["red","blue"],[1,0,1])` | `["blue","red","blue"]`. Works with any homogeneous list, including records. Indices must be integers within bounds. |
| `rand.permutation(17,6)` | A shuffled ordering of 0 through 5 without replacement. Pass it to gather to rearrange any list. |
| `rand.weighted(17,[8,4,0,1])` | A record containing the chosen zero-based index in `value` and the next `seed`. Relative weights must be nonnegative, with a positive finite sum. |
| `rand.noise(42,0.25)` | A smooth interpolation between neighbouring seeded hash samples. Integers coincide with `rand.hash`. |

Use safe integer seeds. The stream uses 32-bit seed arithmetic. No hidden random state advances between evaluations. A local function named `gather` may need renaming because the new built-in occupies that name.

### Source and export

Run an expression, a named set of declarations, or declarations followed by a blank line and an unindented final expression. A zero-argument `on render()` handler is also supported. The prompt adds or replaces definitions in the current session. Full Run replaces that session. Top-level lets are expression bindings and cannot be captured by functions. Pass them explicitly with `map_ctx`.

A sequence of `console.play_tone(hz,n,d,wave,gain)` actions plays in order. Each lasts n/d beats, between 1/32 and 32. A group of drawing actions immediately before a tone supplies its highlighted marks. For chords, use a `pattern.arrange` score. Playback is bounded to 256 notes and 4096 beats. Direct drawings keep the most recent 200 marks. Session limits and host grants can impose smaller limits. Use Inspect to see the actions, variables, output and metrics.

- **Save .simon** saves editor text, including uncommitted changes. A sketch with a final expression uses REPL syntax. For a standalone kernel program use the cartridge's render handler.
- **Session** saves the editor, accepted sketch, definitions, parameters, command history, BPM and loop setting. Open a saved session to reconstruct it locally. Transport starts stopped. Session files contain the text of commands you entered.
- **SVG** exports clean vector geometry independent of zoom and live highlights. **PNG** rasterises it in the browser at up to 4×, capped at 4096 pixels per side. **Result JSON** records the last sketch or media result. Inspect scalar queries in the transcript.
- **Cartridge** exports the accepted console action program, checks its declared capabilities and reloads the result. It supports an action, list of actions or standalone render handler. Metadata starts unspecified. Review credit and licence before distribution. Toolglass plate packaging stays in the magazine repository.

## Agent interface v1

The page exposes `window.simon.request(job)` to same-page callers. The host supplies no network service, login or remote evaluator. All source is SIMON. An agent needs authorised access to the page. No AI service is involved in execution.

```js
const ask = window.simon.request;
const state = await ask({operation:"state"});
const names = await ask({operation:"catalog"});
const spec = await ask({operation:"describe", source:"rand.noise"});
const type = await ask({operation:"check", source:"1 / 0"});
// On Orbit, edit the seed only if the draft and accepted revision still match.
const start = state.source.indexOf("17");
if (start >= 0) {
  const result = await ask({operation:"patch", expectedRevision:state.revision,
    version:state.draftVersion, edits:[{start, end:start+2, insert:"71"}]});
  if (result.status !== "ok") console.log(result.diagnostics ?? result.error);
}
const plan = await ask({operation:"result"});
const layers = await ask({operation:"layers"});
const svg = window.simon.svg();
```

| Operation | Contract |
| --- | --- |
| state, catalog, describe, inspect | Current source and transport, signatures by module, symbol lookup, kernel summary or plate actions. The plate profile only grants gfx.segment. |
| check, eval, define | Supply an expression or definition in `source`. Check infers without evaluating. Eval can update previews. Define updates the working session. |
| run | Supply complete editor `source`. A plate can include numeric `parameters` keyed by event field. Omitted controls default to zero on a new source. |
| patch | Supply both current versions and up to 64 non-overlapping edits. Offsets are zero-based UTF-16, ends exclusive. Reject stale replies and re-read state. |
| result, layers, cartridge | Last program/media result with actions and metrics, drawing and music data, or checked cartridge JSON. |
| undo, redo, stop, cancel, play | Undo/redo successful edits. Cancel interrupts work. Stop silences voices. Initial audio activation requires a browser gesture. |

Only one worker request runs at a time. A new evaluation supersedes pending work. Diagnostics use one-based lines and columns. Read `status`, `error`, `diagnostics` and `guidance` directly. Do not scrape the transcript. Scores, images and audio outside the active host are not implicitly authorised.

## Build and verify

Run `npm ci`, `npm test`, then `npm run check:repl` with Node 22+ and Chrome, setting CHROME_PATH if needed. The optional command `node scripts/check-live.mjs path/to/interference-press.simon` also exercises the external editorial fixture. The checked-in HTML is built by `npm run build:repl`. The original session proof remains at [session-proof.html](../exhibit/session-proof.html).

Interaction references include [Strudel](https://strudel.cc/workshop/first-sounds/), [Sonic Pi](https://sonic-pi.net/tutorial-09.html) and [Jupyter](https://jupyter-notebook.readthedocs.io/en/latest/examples/Notebook/Running%20Code.html). SIMON uses its own kernel and capability checks.
