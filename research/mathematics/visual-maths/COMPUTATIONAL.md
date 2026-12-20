# Computational considerations and modest-hardware guidance

## 1. Complexity and numerical stability

| Mechanism | Time / memory | Stability considerations |
|---|---|---|
| Lissajous / rotor bank | `O(V)` per sampled frame; `O(1)` memory per frame | Direct `sin/cos` has bounded output; argument magnitude should stay modest to preserve trigonometric precision. Exact rational closure needs integer frequencies. |
| Baked damped oscillator (`math.osc_*`) | `O(1)` per step; 4 mults + 2 adds + record allocations | Exact for constant coefficients to rounding; invalid damping/ω/dt refused. State grows `r0` fixed; cannot adapt `ω(t)` without re-bake/splitting. |
| Bounded hash jitter | `O(1)` per cell, 32-bit integer ops | Hash can collide/mirror if cell IDs are poorly encoded; use two-coordinate mixing. Quantisation prevents drift and is plotter-friendly. |
| Arc-length resample/morph | `O(M+n)` for M input points, n output; `O(M)` cumulative array | Zero-length segments handled explicitly; degenerate all-equal path returns valid duplicate points. Numeric cumulative length in f64 stable for modest coords. |
| Feedback point map | `O(N)` points per frame | Stable finite fixed point iff `decay*scale < 1`; `=1` with nonzero rotation is neutral, with translation accumulates drift; `>1` diverges. |
| Raster feedback | `O(W·H)` host operation plus sampling | Not equivalent to point map. Bilinear resampling/blur can stabilise some apparent expansion, but brightness/gain and cropping may still diverge; test target hardware. |
| L-system | `O(|ω_t|)` rewrite and turtle time; symbol length can grow exponentially | Hard cap iterations and output length; no unbounded recursion. Deep bracket stacks bounded by word length. Angle/heading uses trig per segment; precompute rotation increments if needed. |
| Life | Sparse `O(L)` where L live cells + neighbour births; dense alternative `O(W·H)` | Finite vs toroidal boundary changes evolution; sparse set keeps small stickers cheap. Bound coordinates and grid size. |
| Gray–Scott | `O(W·H)` per step, two float fields + next arrays | Explicit 5-point Euler stability needs `Du·dt ≤ 0.25`, `Dv·dt ≤ 0.25`; choose boundary policy (currently periodic). Finite check per cell recommended. Pattern formation needs many steps (warm-up cost). |
| CA/RD on raster | same as above at display size | Host loop over typed arrays is much faster than allocating object graphs; interpreter fuel is the wrong inner loop. |
| Exact rational timing | Small-integer rationals; BigInt-backed in release solver | Exact equality/ticks desirable; rational numerators/denominators can grow at extreme iteration counts if unnormalised. Use canonical reduction (already in release). |

## 2. Measured host Node timings (not Pi)

From `artifacts/host-bench.json`, Node v24.22.3, Windows x64, Ryzen 9 3900X,
single process, reference ESM, arithmetic mean of loop calls:

| Operation | Observed |
|---|---:|
| Lissajous closed grid, 64 intervals | 0.0143 ms per grid / ~223 ns per interval |
| Rotor bank positions, 5 rotors | 1.02 µs per call / ~204 ns per point |
| Bounded hash jitter | 4.5 ns per sample |
| Perturbed lattice build, 4096 cells | 0.680 ms per lattice / ~166 ns per cell |
| Feedback trace, 1000 steps | 0.0864 ms per trace / ~86 ns per step |
| Arc-length morph, 256 points | 0.0871 ms per morph / ~340 ns per point |
| Arc-length resample, 256 points | 0.0220 ms per call / ~86 ns per point |
| L-system rewrite to 1,561 symbols | 17.4 µs per rewrite |
| L-system turtle interpretation, 625 segments | 0.108 ms per interpretation / ~173 ns per segment |
| Life step, 48×48 grid | 8.29 µs per step / ~3.6 ns per cell |
| Gray–Scott step, 48×48 grid | 96.3 µs per step / ~41.8 ns per cell |

**Use limits.** These include JavaScript object allocation in reference helpers
and are not optimized engine measurements. Node is not a Raspberry Pi, browser
or GPU. A Pi has much less single-core performance; do not multiply these
numbers to promise live frame rates. They do indicate relative cost: hash and
sparse CA are cheap; RD and trig-heavy object generation are heavier.

## 3. Modest hardware and future Raspberry Pi instrument

- **Prefer incremental state over recomputation.** Use baked oscillator cells
  and typed arrays in the host loop; avoid rebuilding object lists per pixel.
- **Keep live raster workloads bounded.** For a 128×128 Gray–Scott field at
  30 fps, 491,520 cell updates/s are required before rendering; this is a
  plausible JS/typed-array host workload but must be measured on the actual Pi.
  At 320×240, 2.3M updates/s are needed; consider lower resolution + scaling,
  fewer steps per frame, or host shader/GPU delegation if tested.
- **Graceful degradation:** freeze at last stable state rather than queue
  unbounded frames; reduce RD/CA grid resolution first; cap L-system symbols;
  reduce rotor count or Lissajous samples before dropping timing precision.
- **Determinism across hosts:** use seeded integer hashes and rational time;
  avoid `Math.random`, wall-clock drift and float accumulation of loop phase.
  IEEE-754 results may differ in last bits across math libraries/architectures;
  compare tolerances, not byte identity, for trig-heavy outputs.
- **No hardware claim:** no Pi measurement exists in this mission. The packet
  requires modest hardware to be investigated, not benchmarked physically.

## 4. Expressive physical controls (suggested mappings)

| Musical/visual dimension | Suggested continuous/physical control | Suggested discrete/gesture control |
|---|---|---|
| Harmonic relationship | detune / ratio blend | jump between integer ratio presets |
| Disorder (Molnár) | amplitude knob 0–0.25 | quantise resolution, new seed, omit fraction |
| Persistence/feedback | decay and rotation/zoom | freeze, clear, inject input pulse |
| Growth | iterations or growth speed | angle set, grammar/rule choice |
| Reaction–diffusion | feed/kill balance | seed/pattern reset, step hold/advance |
| Morph/choreography | `t` / path progress | correspondence seam offset, reverse |
| Palette | cycle speed (integer phase) | palette selection, phase reset |
| Counterpoint | per-voice gain/phase offset | mute/solo voice, change pickup |

These mappings preserve the distinction between a *continuous control gesture*
and a *discrete structural choice*. No physical controller is commissioned or
tested here.
