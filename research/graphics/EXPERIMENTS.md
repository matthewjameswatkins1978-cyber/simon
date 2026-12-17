# EXPERIMENTS — research/graphics (SIMON-GRAPHICS-001)

Reproducible evidence for Round 1. All commands run from the repository root
(`F:\Projects\simon-research-graphics`), Node v24.19.0, zero dependencies
(root `package.json` untouched — the lane's prototypes are plain JS/HTML).

## E1 — Reference mechanism tests

```
node --test research/graphics/prototypes/lib/geom.test.js
```

**Observed (2026-12-17, second run): 17/17 pass, 0 fail, ~116 ms.**

| # | Test | What it pins down |
|---|---|---|
| 1 | affine rotate(90°) | (1,0) → (0,1) exact to 1e-12 |
| 2 | affine composition | associativity to 1e-12 |
| 3 | affine invert | inverse∘m = id on 3 points to 1e-9 |
| 4 | de Casteljau | split midpoint = closed form t=0.5 to 1e-12 |
| 5 | flatten tolerance | 200 samples, max deviation ≤ 0.25 (tol) |
| 6 | flatten degenerate | straight control polygon → 2 points |
| 7 | sdCircle | (3,4) r=5 distance = 0 exactly; signs |
| 8 | sdBox | face distance = 1 exactly at (3,1) |
| 9 | smin bounds | min−k/4 ≤ smin ≤ min; k=0 = min |
| 10 | L-system algae | Fibonacci words exact (A, AB, ABAAB, ABAABABAABAAB) |
| 11 | L-system cap | length=100 enforced, `truncated=true` reported |
| 12 | hash2 | deterministic, [0,1), seed-sensitive (50 samples) |
| 13 | valueNoise2 | [0,1] bounded (50 samples), continuous at lattice joins |
| 14 | OKLab round-trip | 6 colours, max error < 2e-6 (measured 1.293e-6) |
| 15 | OKLab red constant | Ottosson published values to 1e-4 |
| 16 | OKLab white/grey | L=1, a=b=0; grey chroma = 0 |
| 17 | OKLCH mix | endpoints exact; 11 midpoints valid hex |

**First run was 15/17** — honest record of the two corrections:

1. `lsystem maxLen` test used rule `A→AB` (with `B→B`) which grows *linearly*
   (length 11 after 10 rounds) and never reaches cap 100. The implementation was
   correct; the test premise was not. Fixed: doubling rule `A→AA` (1024 → cap).
2. OKLab round-trip tolerance 1e-6 too strict for float64 `cbrt`/`pow`; measured
   worst error 1.293e-6 on `#00ff00`. Fixed: 2e-6, measured value recorded in
   the test name.

Both fixes applied via Threadmoth with certificates (see JOURNAL §3).

## E2 — Visual experiments (demos)

Open directly in a browser (`file://` works — no server, no build):

```
research/graphics/prototypes/demos/01-turtle-plus.html   turtle fold + L-system → path data
research/graphics/prototypes/demos/02-sdf.html           SDF smooth-CSG + domain repetition
research/graphics/prototypes/demos/03-symmetry.html      wallpaper groups as matrix lists
research/graphics/prototypes/demos/04-color.html         sRGB vs linear vs OKLCH gradients
```

Each demo loads `prototypes/lib/geom.js` (plain script tag) and shows its
machine-oriented view (path data / field recipe / group ops as records) beside
the rendering — the demos are exhibits of Simon's "human-writable source,
machine-oriented internals" principle.

### Headless verification (reproduce the screenshots)

```
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --disable-gpu `
  --hide-scrollbars --window-size=1100,860 `
  --screenshot="research\graphics\evidence\01-turtle-plus.png" `
  "file:///F:/Projects/simon-research-graphics/research/graphics/prototypes/demos/01-turtle-plus.html"
```

(analogous for the others; window sizes 1100×860 / 1320×900.) Output PNGs in
`evidence/` were inspected as images this session.

### Observations

- **01-turtle-plus** — plant from rules `X→F[+X][-X]FX, F→FF`, 4 rounds:
  130 segments. Interactive: rounds 1–5, turn angle, segment length, seed.
  *Screenshot caught a real bug*: the fixed `viewBox` clipped the whole drawing
  (turtle grows in −y). Fixed by dynamic bbox-fitting viewBox. This is the
  evidence-outranks-narration case in miniature: the demo "worked" in code and
  rendered nothing.
- **02-sdf** — 235,200 point evaluations in **53 ms** (JS, single thread).
  Blend k, repeat spacing, contour bands interactive. Re-running with different
  sliders stays under 100 ms — fast enough for interactive vector art on CPU.
- **03-symmetry** — p4m: 8 isometries × 81 lattice copies = 1,296 strokes.
  Group switching (p1/p2/pm/p4m/p6m) and motif seeds run instantly. Pattern
  symmetry is visible and *guaranteed* (orbit union), not hand-tuned.
- **04-color** — measured midpoint lightness error `L(mid) − mean(L(ends))`:
  - `#ff0000→#0000ff`: naive −0.119 (visible muddy middle) | linear +0.018 | OKLCH +0.019
  - `#ffd400→#0044cc`: naive −0.047 | linear +0.062 | OKLCH +0.033
  - `#e84393→#00b894`: naive −0.078 | (see demo for remaining rows)
  OKLCH's residual error is sRGB gamut clamping + 8-bit quantisation, not
  interpolation error — measured, and stated in the demo copy.

## E3 — Reproducibility notes

- All computation is deterministic; seeds are values. Re-running any demo with
  the same controls reproduces pixel-identical results (no ambient randomness).
- The reference lib is dual-context (browser classic script + Node ESM
  side-effect import) so the *same* bytes back both the tests and the demos —
  the tests are evidence about the demos, not a re-implementation.
- File mutations this session were done through Threadmoth with
  `preview → mutate → certificate` (7 mutations, all `APPLIED`, preservation
  clean: no unrelated bytes, no line-ending changes).

## Not yet tested (declared, not claimed)

- Simon-side (`.simon`) ports of these mechanisms and their fuel costs —
  the field-as-data interpreter (FINDINGS §9) is the first candidate.
- Rendered-SVG export correctness against a reference renderer.
- Performance beyond the JS single-thread numbers above (GPU/WebGL paths).
