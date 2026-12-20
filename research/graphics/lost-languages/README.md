# The Lost Languages of Computer Art

**SIMON-VISUAL-RESEARCH-001** · independent creative & technical research
commission · research branch `research/graphics` · baseline SIMON v0.1.0
(`9794085`) · research lane `research/graphics/lost-languages/`.

> What might computer graphics have become if it had prioritised distinctive
> visual expression alongside, rather than predominantly pursuing, photographic
> realism? Which historical techniques offer interesting possibilities when
> combined with musical structures, mathematical composition and live
> performance?

This collection is a durable research deliverable, **not** a production
implementation. No released SIMON code, release baseline, or `main` branch was
modified. It complements the parallel mathematics lane
(`research/mathematics/visual-maths/`, commit `6890993…`) and prior graphics
Rounds 1–7.

## Read in this order

| Document | Contents |
|---|---|
| [`DOSSIER.md`](DOSSIER.md) | **Workstream 1 & 2:** historical investigation 1950–1995 (Laposky, Whitney, Bute, Molnár, Mohr, Nake, Nees, Sýkora, Schwartz, Kawaguchi, Cordeiro, Zajec, Hockney, Foldes, New Tendencies/Zagreb, UK pseudo-CGI/Quantel/Knightmare/Terrahawks, Japan CTG, Brazil/web, video feedback, palette cycling) with evidence labels and sources. |
| [`TECHNIQUES.md`](TECHNIQUES.md) | **Workstream 2:** 19 reusable mechanisms, each with math model, historical implementation, minimum compute, artistic parameters, determinism, musical relation, real-time/modest-hardware suitability, SIMON support/gap. |
| [`SIMON-AUDIT.md`](SIMON-AUDIT.md) | **Workstream 3:** verified v0.1.0 capability inventory (`std.gfx`, `std.scene`, `std.math`, `std.time`, `std.rand`, `std.pattern`, `std.music`, `baby.graphics` 81 functions, `baby.maths` field trees, host caps) and A–F classification + genuine gaps. |
| [`ORCHESTRATION.md`](ORCHESTRATION.md) | **Workstream 4:** which musical concepts genuinely share abstractions with graphics, which stay distinct, and a minimal pure-data visual voice architecture (shared mathematical state with independent projections). |
| [`INSTRUMENT.md`](INSTRUMENT.md) | **Workstream 6:** performable visual parameters, physical control mapping, deterministic timing, modest-hardware degradation ladder (no hardware design/claims). |
| [`EXPERIMENTS.md`](EXPERIMENTS.md) | **Workstream 5:** eight original reproducible visual studies, mechanisms, commands, observed evidence, limits (`experiments/`). |
| [`RECOMMENDATIONS.md`](RECOMMENDATIONS.md) | **Deliverable 7:** prioritised immediate opportunities, two small pure extensions (+ optional tiny LFSR step), longer-term host research, ideas not worth pursuing, concise proposed roadmap (not a commitment). |
| [`BIBLIOGRAPHY.md`](BIBLIOGRAPHY.md) | **Deliverable 8:** annotated sources with verification status, inaccessible sources, further research leads. |
| [`RECEIPT.md`](RECEIPT.md) | Mission completion receipt (commands, observed checks, revision, open questions). |

## Deliverable checklist

1. Historical/technical dossier → `DOSSIER.md` + `BIBLIOGRAPHY.md`
2. Mathematical technique catalogue → `TECHNIQUES.md`
3. SIMON graphics capability & gap analysis → `SIMON-AUDIT.md`
4. Reproducible experimental studies & source → `EXPERIMENTS.md`, `experiments/`
5. Images/animations → `experiments/evidence/*.svg`, `*.png`, `*.json`
6. Visual orchestration architecture → `ORCHESTRATION.md`
7. Prioritised recommendations & roadmap → `RECOMMENDATIONS.md`
8. Annotated bibliography & leads → `BIBLIOGRAPHY.md`

## Headline findings

- **SIMON v0.1.0 is already substantially richer than a "graphics framework"**:
  affine transforms, turtle paths, bounded Bézier flattening, SDF primitives,
  exact EDT, perceptual OKLab/OKLCH colour, deterministic seeded noise,
  oscillation/oscillator cells, rational time, Euclidean/canon/pattern algebra,
  81 `baby.graphics` functions (ink/press/pigment/pixel/optics/field/vector/
  geometry/SVG/animation/analysis), stateless field trees with dual gradients,
  and bounded PNG previews. Most historical visual mechanisms are already
  **composition**.
- **Only two small pure extensions are clearly justified** (independently agreed
  with the maths lane): `gfx.resample_path` (arclength morph/motion) and bounded
  `seq.rewrite` → `turtle_path`. An optional tiny finite-field/LFSR step is a
  clean shared image/sound law candidate.
- **The largest genuine gap is host-owned bounded raster state** (feedback/
  accumulation/scanline/palette-LUT cycling), not a kernel keyword; Study 05
  demonstrates the mechanism and bounds.
- **Unanticipated creative possibility:** Bonačić's Zagreb Galois-field dynamic
  objects (1969–71) coupled pattern generators to sound oscillators; our original
  Study 08 shows a tiny 8-bit maximal LFSR (period 255) driving both a visual
  lattice and a note sequence — a deterministic shared mathematical state that
  produces image and music independently, without audio-visualisation.
- **British pseudo-CGI lesson:** *The Hitchhiker's Guide to the Galaxy* (1981)
  graphics were hand-drawn lith/acetate with lighting gels, **not** computer
  generated; *Terrahawks* titles used hand-drawn cel animation imitating CGI;
  *Knightmare* paired hand-painted backdrops with chromakey/Spaceward Supernova.
  Constraint and craft, not a general renderer, produced a lasting visual
  language — directly relevant to SIMON's existing ink/press/pigment/print
  recipes.
- **Evidence caution:** James Whitney's *Yantra* is often misdescribed as a
  computer film; documented sources show hand-drawn dot stencils/optical
  printing. CVM errata explicitly corrects this.
- **Missing dependency:** the Toolglass dossier
  `Before-Computers-Learned-to-Look-Real-Research-Dossier.md` was not located
  locally/Google Drive; Lantern Keeper was unavailable (stale mirror). Recorded
  in `DOSSIER.md` and `BIBLIOGRAPHY.md`; research continued independently without
  claiming to duplicate it.

## Reproduce

```powershell
node --test research/graphics/lost-languages/experiments/lib/lost.test.js
node research/graphics/lost-languages/experiments/generate.mjs
```

See `EXPERIMENTS.md` for the SVG→PNG render command and the SIMON v0.1.0 probe
(`experiments/simon/harmonic_orbit_probe.simon`).
