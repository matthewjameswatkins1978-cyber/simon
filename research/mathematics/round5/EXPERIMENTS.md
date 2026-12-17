# EXPERIMENTS — SIMON-MATH-005

Environment: Node v24.19.0, Windows, this machine. Zero dependencies beyond this repo.
Reproduce:
```
node --test research/mathematics/round5/round5.test.mjs
node research/mathematics/round5/bench.mjs
node research/mathematics/round5/demo.mjs
printf 'step 60\nK 10\nstep 120\nrender\nquit\n' | node research/mathematics/round5/repl.mjs
```

## Tests — 12/12 pass (~0.6 s); regression Rounds 3–4 suites pass (34/34 combined run)
| Area | Assertion highlights |
|---|---|
| Ellipse LM | CONVERGED rms<1e-10, params modulo ellipse symmetry <1e-6; undamped GN from same init rms>0.1 |
| Composite LM | LM rms<1e-7 and strictly beats undamped GN; FD-Jacobian LM also converges (rms<1e-5) |
| Degeneracy | arc-only: condition >1e6 and (DEGENERATE status or non-trivial rms) — flagged |
| Noise | seeded noise amp 0.005: rms at noise floor, centre within 0.05 |
| World v2 | input-log replay **bitwise** equal; poke causally changes trajectory; per-regime pitch classes exactly the declared sets; bass only when synchronised; ASCII frame renders |
| Challenges | DEC drift <1e-6 both forms; Euler phase error >1e-4 at dt=0.05 with halving ratio 1.6–2.6; quantised-hash collision constructed, exact hash + bitwise equality distinguish |
| Synth | WAV deterministic (byte-equal renders), RIFF header, 0.05<peak≤1 |

## Measured (bench.mjs)
- Ellipse LM: rms 5.2e-14, 8 iters, cond 6.7, 19 ms · GN: rms 6.9e-1, cond 8.5e32
- Composite LM: rms 3.6e-14, 13 iters, 24 ms · GN: rms 5.2e-1, cond ∞ · FD-LM: rms 3.5e-14, 10 iters, **12 ms** (FD faster here — reported, not spun)
- Arc-only ellipse: cond 1.19e7, fitted [0.137, −0.165, 0.632, 1.187, −1.041] vs truth [0.2, −0.1, 1.1, 0.6, 0.5]
- DEC heat drift (2000 steps): vertex 1.42e-13, edge-flux 2.84e-14, solutions agree 4.44e-16
- Euler phase error vs RK4 (drifting pair): dt 0.05 → 6.90e-3; 0.025 → 3.53e-3; 0.0125 → 1.79e-3 (O(dt))
- World2 (400 ticks): K=0 R=0.063 (12 events, all incoherent); K=10 R=0.999 (events across regimes during transition); 0.04–0.07 ms/tick
- **Path dependence (700 ticks):** switch to K=10 at tick 60 → R=0.999; at 200 or 400 → R=0.005 (vortex-locked)

## Artifacts (demo.mjs, 700-input session: wander → poke → couple at tick 60)
`artifacts/session.log.json` (the replayable input log), `frame-final.txt` (ASCII
frame, R=0.999 synchronised), `score.json` (44 events, exact rational onsets),
`score.wav` (441 044 bytes, 10 s spectral render, peak 0.280). Replaying the log
reproduces the state bit-identically (asserted in demo output and tests).
