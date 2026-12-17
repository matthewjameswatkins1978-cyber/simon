# EXPERIMENTS — SIMON-MATH-004

Environment: Node v24.19.0, Windows, this machine. Zero dependencies (Rounds 2–3
research modules reused inside this repo).
Reproduce:
```
node --test research/mathematics/round4/spikes.test.mjs
node research/mathematics/round4/bench.mjs
node research/mathematics/round4/demo.mjs   # writes artifacts/frame-{0,300,599}.svg, artifacts/score.json
node --test research/mathematics/round3/field.test.mjs research/mathematics/round2/compare.test.mjs research/mathematics/prototypes/prototypes.test.mjs  # prior rounds: 23/23 pass
```

## Tests — 10/10 pass (~200 ms)
| Spike | Assertion highlights |
|---|---|
| DEC | `d1∘d0 = 0` exact (integer forms, 6×5 grid); Stokes Σfaces = boundary (1e-9); Euler = 1; heat mass conserved (1e-6), maximum principle, `dt=0.5` rejected |
| Wavelet | reconstruction ≤1e-12 and Parseval energy (1D+2D); SDF image top-5% beats approx-only at same budget; transient denoise beats moving average |
| Projection/inverse | 14 points → contour residual <1e-9; distributed min-pair >0.2 at residual <1e-6; circle fit to 1e-9 in ≤12 iterations |
| Phase world | K=10 R>0.9, K=0 baseline far below, K=4 vortex R<0.5; bit-identical replay hash; onsets exactly on 1/20 rational grid; geometry field changes between frames; agent ends <1.2 from goal |

## Measured numbers (bench.mjs, single run, indicative)
- DEC heat 33×33 verts × 500 steps (dt=0.1): **14.3 ms**
- SDF image (32×32) Haar relErr: top-2% **0.198**, top-5% **0.097**, top-10% **0.045**, top-25% **0.013**; approx-only 49 coeffs **0.259**
- Denoise relErr — smooth tones: noisy 0.326 / moving-avg **0.140** / Haar **0.392** (negative result); transients: noisy 0.480 / moving-avg 0.324 / Haar **0.231**
- fitCircle: **[0.300000000, −0.200000000, 0.800000000]** recovered, rms 1.9e-14, 4 iterations, 4.3 ms
- Phase world (600 steps, 12×12): K=0 R=0.066 · K=2.2 R=0.094 · K=4 R=0.012 (vortices) · K=10 R=0.999; 18–21 music events in every regime; ~24–40 ms per run; demo hash `1e67281b`

## Demo artifacts
`artifacts/frame-{0,300,599}.svg` — the living SDF geometry (green solids, yellow
agent) at three steps of the synchronised (K=10) world; `artifacts/score.json` —
19 events with exact rational onsets (`1/5, 9/20, 1/1, 81/20, …`) and MIDI pitches.
