# Baby Maths in the SIMON REPL

Open the standalone HTML in desktop Chrome or Edge. In the menu beside REPL choose **Dynamics and emergence**, **Probability and simulation** or **Baby Maths**. Change the inputs, then press Ctrl+Enter. The result appears above the programme. Save your draft before choosing another recipe. Use **Export > Result JSON** for a machine-readable record. All examples use illustrative data.

## Dynamics and emergence

Select a recipe, change one quantity and press Ctrl+Enter. Choose **Data** for the samples behind a graph and **Plot** to return. Use Export for SVG, PNG or Result JSON. The playable recipe uses the existing sound controls.

| Experiment | What to try |
| --- | --- |
| Two futures | Two initial values differ by 0.0000001. Compare rate 4 with 2.8. The trajectories split in one case and converge in the other. |
| The alternating orchard | Try rates 2.7, 3.2 and 3.5. Count the levels the model visits after the initial transient. This is a feedback model with no measured harvest data. |
| Weather without a forecast | Follow the orange endpoint in the Lorenz x-z plane. Compare rho 28 and 10. The plot joins successive samples. |
| A loom with one thread | Start with one live cell. Try rule 90, then 30 and 150. Every row is a generation, starting at the top. |
| The phantom traffic jam | Follow the moving gaps along a ring road. A car moves one space if the space to its right is empty. Inspect alive to check the car count. |
| Reef at midnight | Change one digit in the seed for rule 110. Watch where the new interactions reach the opposite edge. |
| When fireflies agree | Compare independent and coupled oscillators with the same starting phases. One means perfect alignment. Zero means the phase vectors cancel. |
| A rhythm from feedback | Press Play sound. Change rate from 3.95 to 3.2 and rerun. Height gives the feedback value and larger dots indicate louder notes. |

All four functions include the initial sample at index zero. A finite plot alone cannot prove chaos. Rounding and integration error affect long trajectories. Compare short time intervals at smaller steps before interpreting a model.

* `maths.dyn_logistic(initial, rate, steps)` applies x next = rate times x times (1 minus x). Initial is in [0,1], rate in [0,4], and steps in 1..1024.
* `maths.dyn_lorenz(x,y,z,rho,dt,steps)` uses fourth-order Runge-Kutta with sigma 10 and beta 8/3. Initial coordinates are in [-50,50], rho in [0,50], dt in [0.0001,0.025], steps in 1..768. The return record contains xs, ys and zs.
* `maths.dyn_cells(rule,width,seed,steps,wrap)` applies a Wolfram rule 0..255 to 3..191 cells for 1..127 steps. The three-bit neighbourhood, leftmost bit first, selects the corresponding bit of the rule. Supply a centred binary string no wider than the row. False fixes exterior cells to zero. True joins the edges. Returns rows and live counts.
* `maths.dyn_synchrony(frequencies,phases,coupling,dt,steps)` advances 2..32 globally coupled Kuramoto oscillators by simultaneous Euler steps. Use matching lists in radians per time unit and radians. Coupling is in [0,10], dt in [0.001,0.05], steps in 1..512 with at most 4096 oscillator updates. Returns order over time and final unwrapped phases.

### Structured plotting

In the page console, try the following. Preview returns samples without changing the display. Use the same source with run to display a graph.

```js
const api = window.simon.request
const formats = await api({operation:"plotInfo"})
const experiment = await api({operation:"example",id:formats.formats.series.exampleId})
const preview = await api({operation:"preview",source:experiment.source})
console.log(preview.value, preview.diagnostics, preview.error)
```

After a successful run use `plotView` with source `data` or `plot` and the current expectedRevision. Read `result.value` on the result response or call `simon.svg()` for the plot. The series, orbit and cells formats accept ordinary SIMON records, so other functions can supply the samples. A malformed plot record stays visible as data.

## Probability and simulation

| Recipe | Question | Try this |
| --- | --- | --- |
| The last seat | Twelve independent bookings, each with an 80% chance of attending. Will ten chairs suffice? | Raise seats from 10 to 11. Keep the seed to compare the same 300 evenings. |
| The elusive recording | With a 5% chance on each independent visit, how often will a recorder capture at least one call? | Compare seven visits with thirty. The expected count can exceed one even when a recording is far from certain. |
| A six in four throws | Is a six more likely than no six? | The calculated chance is 51.77%. Seed 42 gives 494 successes in 1,000 simulated games. Try another seed. |
| A day in the bindery | How much does the average depend on eight measured jobs? | Replace the 22-minute job with a 12-minute one. The percentile band describes resampled means and assumes the jobs are independent and representative. |
| A fortnight of rain | How can a single path differ from the chance of rain on day 14? | Change the chance of staying wet. This is an invented weather model. |
| The shape of silence | How does persistence affect a rhythm? | Compare the two 32-step note/rest lists. Both have 50% long-run occupancy. The first favours holding its previous state. This recipe returns data for a sequencer. |

## Contracts and assumptions

* `maths.prob_binomial(trials,p,threshold)` computes the expected count, mass at the threshold and inclusive upper tail by floating-point recurrence. Use 1 to 128 independent trials with fixed p in [0,1] and an integer threshold from zero through trials.
* `maths.sim_binomial(seed,runs,trials,p,threshold)` estimates that tail and returns the number of hits. The Wilson 95% interval describes Monte Carlo noise under the supplied model. It cannot establish whether the model fits real visitors.
* `maths.sim_bootstrap_mean(seed,runs,values)` draws samples of the original size with replacement from 2 to 128 observations. It reports the original mean and the 2.5th and 97.5th percentiles of resampled means. Few observations or runs can make these endpoints misleading.
* `maths.sim_markov(seed,steps,initial,enter,stay)` returns 1 to 512 states after transitions. Initial state is 0 or 1. Enter is P(1 given 0), stay is P(1 given 1). The final probability is calculated separately from the simulated path.

Use integer seeds from 0 to 4294967295 and 1 to 1024 runs. Each simulation allows up to 4096 random draws. The REPL's shared fuel, allocation and timeout limits still apply. Reduce runs or split a large experiment if it hits a limit. The input seed restarts the same std.rand stream on every call.

## For agents

The authoring worker selects the optional pure Baby Maths library. This changes no public magazine player grants. Use the browser console or an authorised host with the page's structured API.

```js
const ask = window.simon.request
const maths = (await ask({operation:"catalog"})).filter(c => c.module === "baby.maths")
const fn = maths.find(c => c.name === "maths.sim_binomial")
console.log(fn.contract.paramConstraints, fn.exampleIds)
const {source} = await ask({operation:"example",id:"maths_capacity"})
const trial = await ask({operation:"preview",source})
console.log(trial.value,trial.diagnostics,trial.error)
```

A preview evaluates a self-contained programme in isolation. To try an edit on **The last seat**, first load it in the editor. Use UTF-16 offsets and both revision tokens.

```js
const s = await ask({operation:"state"})
const start = s.source.indexOf("seats = 10")
if (start < 0) throw Error("Load The last seat first")
const edit = {expectedRevision:s.revision,version:s.draftVersion,
  edits:[{start,end:start+10,insert:"seats = 11"}]}
const alternative = await ask({operation:"preview",...edit})
console.log(alternative.value,alternative.diagnostics,alternative.error)
// To accept after inspection, send await ask({operation:"patch",...edit})
```

Use `cancel` for an active job. Read state again after a stale edit. The API runs offline and requires no model service.
