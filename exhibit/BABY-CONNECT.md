# SIMON / Collective behaviour and Baby Connect

Open the standalone HTML in desktop Chrome or Edge. The REPL menu includes **Collective behaviour** and **Baby Connect**. Select a recipe to run it, change the inputs below the output, and press Ctrl+Enter. Use **Data** to see samples and **Plot** to return. Select **Play sound** for the scores. Save edits before switching examples.

## From a flock to a score

1. Run **At the edge of dusk**. Each dot ends a path. Lines break where birds cross the edge of the wrapping space. Compare alignment 0.44 and 0 with the seed unchanged. Alignment is only one influence. Birds also steer towards neighbours and avoid collisions.
2. Open **Flight recorder**. It uses the first 24 frames of the same flock. Each frame gives one agreement value, the magnitude of the mean heading. One means complete alignment.
3. `connect.route` maps agreement to MIDI pitches 48 through 84 and smooths changes. Try smoothing times 0 and 240 ms. The 60 ms control interval is an explicit model input. Playback follows the REPL tempo.
4. `connect.convert` turns these pitches into frequencies. Listen and compare the heights above the score. MIDI here is a unit of pitch. The browser synthesises the notes locally.

## Other experiments

| Recipe | Question |
| --- | --- |
| A fork in the trail | Can equal rewards still lead to a preferred route? Each choice reinforces that route. The orange line shows the cumulative share after each choice, the green line shows probability just before it. |
| After the lightning | Which trees survive? Bare ground can regrow. Flames last one tick and spread to four neighbours. The edges join. |
| How a canopy recovers | What happens before and after the fire? This uses the same wood and seed. Plot fractions include the initial state. |
| A slow bloom | How do neighbouring concentrations interact? Inspect B on a 40 by 24 grid and the mean over time. Hex shades use rounded 25 times B, capped at 15. Data retains the underlying values. |
| The gathering choir | What does synchronisation sound like? Two alternating pitches approach unison as six model oscillators align. |
| A cable that will not fit | Why does connecting MIDI directly to hertz fail? Inspect the suggested adapter and the corrected wire. |
| Time in two languages | Change BPM to compare beats with seconds. The sample-rate mismatch is deliberate. |
| From scent to signal | Adjust smoothing to trade rapid response against reduced fluctuations in trail choice. |
| Two currents | Mix two feedback signals with different gains. Keep their sum within [0,1] for the next normalised input. |
| At the audio boundary | Try offset 128 in a 128-frame block. Check lateness against a supplied host frame. |
| A message in a bottle | Try key 128 in a local note event. Optional fields use explicit presence flags. |

These are illustrative bounded models. The forest uses 24 by 16 sites and up to 22 ticks. The Gray-Scott example uses a four-neighbour periodic stencil, diffusion coefficients 0.16 and 0.08, unit step and up to 42 updates. In the flock, index t times birds plus i gives bird i in frame t. Foragers choose between two routes according to the square of one plus each scent level. All four functions reuse the SIMON seeded stream.

## For AI programmers

```js
const ask = window.simon.request
const info = await ask({operation:"connectInfo"})
console.log(info.functions, info.units, info.adapters, info.limits)
const {source} = await ask({operation:"example",id:"connect_flight"})
const trial = await ask({operation:"preview",source})
console.log(trial.status, trial.actions, trial.diagnostics, trial.error)
```

Use `catalog` to find maths.eco_* signatures, constraints and exampleIds. Use `examples` and filter by group or techniques. Preview does not replace the accepted result. Use `run` to commit a programme, `result` to inspect it, `cancel` to stop work and `plotInfo` for display contracts. See BABY-MATHS.md for revision-checked edits.

* `connect.check(fromUnit,toUnit,sourceHz,targetHz)` tests a direct numeric control wire. The value's ok field is separate from the programme status. Correct one incompatibility and recheck. Rate adapters may be suggested by the underlying framework but are not available through convert.
* `connect.convert(values,adapter,bpm)` applies an explicitly named offline adapter. Choose from info.adapters. Use integer BPM 1..999. Tempo affects beat/second conversions only.
* `connect.route(values,low,high,dtMs,smoothingMs)` maps [0,1] to increasing bounds and applies one-pole smoothing starting at the first mapped value. Zero smoothing bypasses the filter.
* `connect.mix(a,b,gainA,gainB)` combines equal-length bipolar streams with gains from -4 to 4 and clamps the result to [-1,1].

The four signal tools and four event helpers are offline. Control lists contain 1..256 samples. The envelope helpers validate or classify supplied data. This edition opens no external MIDI, network, audio capture or hardware connections.
