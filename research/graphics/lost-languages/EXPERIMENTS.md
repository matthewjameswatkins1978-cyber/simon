# Practical Experiments — Reproducible Visual Studies

**Contract:** SIMON-VISUAL-RESEARCH-001 · Workstream 5.
All studies are **original** compositions inspired by documented principles;
they do not copy any artist's individual artwork. All source and evidence live
under `research/graphics/lost-languages/experiments/`.

## 1. How to reproduce

From repository root (`F:\Projects\simon-research-graphics`):

```powershell
# deterministic mechanism library tests (node:test)
node --test research/graphics/lost-languages/experiments/lib/lost.test.js

# regenerate all 8 studies, PNG frames, SVG/JSON and measurements.json
node research/graphics/lost-languages/experiments/generate.mjs

# render SVG studies to PNG (headless Edge, one example per file)
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless --disable-gpu --hide-scrollbars "--window-size=1200,800" "--screenshot=F:\Projects\simon-research-graphics\research\graphics\lost-languages\experiments\evidence\01-harmonic-machinery.png" "file:///F:/Projects/simon-research-graphics/research/graphics/lost-languages/experiments/evidence/01-harmonic-machinery.svg"
```

Study 05 PNGs are written directly by `generate.mjs` (pure JS + `node:zlib`,
no third-party dependency); its SVG contact sheet embeds those PNGs. Other SVG
studies were rendered to PNG with Edge as above (sizes: 01 1200×800, 02/03/04/06
1200×760, 05 1300×420, 07/08 1200×800). Edge is only a viewer, not a project
dependency.

**Determinism:** no wall clock, no ambient randomness, no network. Re-running
`generate.mjs` reproduces byte-identical SVG/PNG/JSON outputs (the generator
uses only deterministic integer hashing and fixed parameters).

### Observed results (this session)

| Check | Observed |
|---|---|
| `node --test .../lib/lost.test.js` | **11/11 pass** (~97 ms) |
| `node .../generate.mjs` | Generated 8 studies; `measurements.json` written |
| Study 01 closure error | max orbit closure `1.71e-15`; Lissajous 3:2 closure `8.27e-16` |
| Study 02 | L-system: 512 segments, string length 1561; growth: 900 segments (budget cap) |
| Study 03 | max displacement observed `11.59 px` ≤ configured `12 px` |
| Study 05 feedback | 180 frames at 200×150; final min 0, max `0.8646`, mean `0.00861` (bounded) |
| Study 08 LFSR | 8-bit taps `0xB8`: period **255**, 255 distinct non-zero states |
| SIMON v0.1.0 probe | `check` valid (`sha256:79b0e382…`); `plan` ok, 8 deterministic circles |
| SVG→PNG render | all 8 study PNGs produced and visually inspected |

**Simulation caveat:** these are reference JS/SVG demonstrations, not SIMON
implementations and not hardware performance measurements. Prior Rounds 1–7
and the maths lane provide independent measurement conventions; nothing here
claims Pi/GPU/browser-performance figures beyond host-local generation.

---

## 2. The eight studies

### 01 · Harmonic Machinery
**Mechanism:** `n=7` rotors at whole-number frequencies `k=1..7`
(`x_k=cos(k t+φ), y_k=sin(k t+φ)`), radius proportional to `k/n`, joined in
order. Six time panels show the figure folding through a line, pentagon-like
star, spiral and near-circle. Triangles: pure harmonic-series orbit; closure at
`T=2π`.
**Evidence:** `01-harmonic-machinery.svg/.png`; `measurements.json` (`study01`).
**Historical principle:** John Whitney's differential rotation / *Digital
Harmony* [DOC]; Lissajous/oscillographic ratio curves [DOC].

### 02 · The Electronic Garden
**Mechanism:** (left) deterministic L-system `F → FF+[+F-F-F]-[-F+F+F]`, 3
rewrites, bounded turtle fit to panel; (right) original seeded branching growth
model (depth ≤8, length decay `0.70–0.80`, 2–3 children, bounded budget 900
segments) with colour by depth. **Evidence:** `02-electronic-garden.svg/.png`.
**Historical principle:** L-systems/Prusinkiewicz–Lindenmayer + turtle [DOC/LIT];
Kawaguchi growth model (SIGGRAPH 1982) [DOC] for organic branching impulse.

### 03 · Controlled Disorder
**Mechanism:** 11×9 lattice of squares. Left panel exact order. Right panel
row-dependent bounded stochastic variation: amplitude `a(r)=12·(r/8)²` px,
rotation `≤20·(r/8)°`, size `±4.5·(r/8)` px from deterministic `hash2`.
Measured max displacement 11.59 px ≤ 12 px hard bound.
**Evidence:** `03-controlled-disorder.svg/.png`; `measurements.json` (`study03`).
**Historical principle:** Molnár's "1% disorder", Nees's gradual order→chaos,
Nake's random variables, Sýkora's parameter randomness [DOC].

### 04 · Chromatic Counterpoint
**Mechanism:** 8 beat frames. Geometry (4 nested rotating polygons) cycles 3×
per 8 beats; colour (background OKLCH + stroke hue) cycles independently 2× per
8 beats; a Euclidean `5/8` onset ruler supplies the shared metric frame. Each
frame's labels expose the separate phases.
**Evidence:** `04-chromatic-counterpoint.svg/.png`; `measurements.json`
(`study04`).
**Historical principle:** visual music/harmonic motion [DOC] + New Tendencies
systematic colour research [DOC/LIT]; orchestration proposal
(`ORCHESTRATION.md`). Original study; not audio-visualisation.

### 05 · The Persistent Image
**Mechanism:** 200×150 float framebuffer, 180 steps. Each step samples the
previous buffer through an affine rotation (`+0.035 rad`) + scale (`0.966`) +
small translate, multiplies by decay `0.952`, and adds two Gaussian impulses
following different Lissajous paths (3:2 and 2:5). Final frames 45/100/180 show
accumulated trails, colour shift (OKLCH glow map), and stabilisation. Verified
deterministic and bounded.
**Evidence:** `05-persistent-100.png`, `05-persistent-045.png`,
`05-persistent-180.png`, `05-persistent-image.svg/.png`; `measurements.json`
(`study05`).
**Historical principle:** video feedback (Paik/Vasulkas), Rutt/Etra scan
processor re-timing, phosphor persistence [DOC]; host-side bounded raster
capability candidate (L1).

### 06 · Invisible Choreography
**Mechanism:** 4 performers over 48 beats, each on a different integer
Lissajous ratio (`3:2`, `2:3`, `1:4`, `4:1`) with phase offsets and separate
Euclidean onset rulers (`3/8`, `5/8`, `2/5`, `7/12`). SVG shows stage
trajectories, hit markers and onset strip; JSON gives normalised positions at
9 beat samples per performer for physical movement/lighting use.
**Evidence:** `06-invisible-choreography.svg/.png`; `06-choreography.json`;
`measurements.json` (`study06`).
**Historical principle:** Analívia Cordeiro's computational choreography
[M3×3 1973; The Programming Choreographer 1977] [DOC]; New Tendencies
kinetic/light works and Bonačić public façade installations [DOC]; instruction
score idea.

### 07 · Painted Mathematics
**Mechanism:** 900 deterministic translucent pigment strokes driven by value
noise (variable length/angle/width/hue/opacity) + 1,400 paper fibre flecks,
overlaid with exact geometry: 4 nested epitrochoid layers (720 samples each),
72 plotter-like rays, 5 dashed SDF-style contour rings. Hybrid of painted
surface and precise vector construction.
**Evidence:** `07-painted-mathematics.svg/.png`; `measurements.json`
(`study07`).
**Historical principle:** Quantel Paintbox direct painting/colour [DOC];
Rod Lord's lith/acetate/gel handcraft [DOC]; Schwartz's combined hand/computed
film [DOC]; print/paper media traditions; SIMON `baby.graphics` pigment/ink/
press recipes already explore this territory.

### 08 · Galois Counterpoint (independent discovery / unanticipated possibility)
**Mechanism:** One maximal-length 8-bit LFSR with polynomial
`x⁸+x⁶+x⁵+x⁴+1` (taps `0xB8`, seed 1) produces **255 distinct non-zero states**
(period 255). Left panel lays the 255 states on a 17×15 grid, each state drawn
as 8 vertical bit columns. Right panel maps the **same** state stream to
pentatonic pitch degrees and Euclidean `5/8` onsets into a 48-step piano-roll;
colour hue derives from state bits. JSON exports polynomial/taps/period/full
sequence/notes proving shared provenance.
**Evidence:** `08-galois-counterpoint.svg/.png`;
`08-galois-counterpoint.json`; `measurements.json` (`study08`).
**Historical principle:** Vladimir Bonačić's Zagreb Galois-field dynamic
objects (1969–71): custom hardware computed Galois fields for a 1,024-pixel
light field; *GF.E (16,4)* coupled three field generators to 64 sound
oscillators (1,048,576 patterns; 6 s to 24 days) [DOC]. Bonačić preferred
observable pseudo-random mathematical law over true randomness. This study is
an original bounded modern reconstruction of that **shared-law** principle, not
a copy of his hardware or imagery. It is the clearest "genuinely interesting
creative possibility not anticipated in the contract": **the same finite-field
state stream is both the image and the score**, with a huge period from a few
bits — a natural fit for SIMON's deterministic seed philosophy and cheap
performance (candidate tiny pure op E3).

---

## 3. SIMON v0.1.0 runtime probe

`experiments/simon/harmonic_orbit_probe.simon` exercises released v0.1.0
graphics/maths surfaces (`gfx.mat_rotate`, `gfx.apply_pt`, `scene.circle`,
`rand.hash`, `gfx.hsl_hex`, `map_ctx`) to emit a deterministic 8-circle harmonic
orbit scene. Observed against the built v0.1.0 source (`F:\Projects\simon`,
whose `src/tests/package.json` match `origin/main` `9794085`):

- `check --std`: status `valid`, revision
  `sha256:79b0e382dfbefe45f6579aca9018b2d9be0bddcf1f0761d5e93d824d3c1e5566`
- `plan --event render --payload '{"steps":8,"seed":7}'`: `ok: true`,
  8 elements; first circle `cx≈240.7746, cy=160, r=4, fill="#eb4747"`.
- Captured in `evidence/simon-check.json` and `evidence/simon-plan.json`.

This confirms the capability audit's central claim: SIMON v0.1.0 already
supports this class of study through composition of existing pure libraries.

---

## 4. Evidence file index

| File | Purpose |
|---|---|
| `01-harmonic-machinery.svg` / `.png` | 6-phase harmonic orbit panels |
| `02-electronic-garden.svg` / `.png` | L-system + bounded growth |
| `03-controlled-disorder.svg` / `.png` | ordered vs bounded-disorder lattice |
| `04-chromatic-counterpoint.svg` / `.png` | independent geometry/colour cycles |
| `05-persistent-045/100/180.png`, `05-persistent-image.svg`/`.png` | raster feedback frames + contact sheet |
| `06-invisible-choreography.svg`/`.png`, `06-choreography.json` | movement/lighting score |
| `07-painted-mathematics.svg`/`.png` | hybrid painted/textured geometry |
| `08-galois-counterpoint.svg`/`.png`, `.json` | LFSR shared image+note law |
| `measurements.json` | observed metrics from generator |
| `simon-check.json`, `simon-plan.json` | v0.1.0 runtime probe evidence |

## 5. Limits and honest caveats

- The JS studies are **modern reconstructions** of principles, not emulations
  of historical hardware or software; analogue-era behaviours (phosphor bloom,
  optical printer grain, CRT nonlinearity, gel colour, tape/feedback noise) are
  simplified or omitted.
- Visual quality is a judgement, not a metric; measurements only cover
  mathematical/determinism properties and observed counts. We do not claim a
  study is art because it is complex (nor that it is successful art because
  tests pass).
- Raster feedback timing and Edge rendering are host-local observations, not
  Pi/GPU/projector performance claims.
- Historical image rights: no historical artwork images are included; only
  original generated evidence. Reference descriptions are for research.
