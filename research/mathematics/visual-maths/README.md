# SIMON Visual Mathematics — SIMON-VISUAL-MATHS-001

Research lane: mathematics, branch `research/mathematics`. Owner: SIMON Maths.
All new artifacts are confined to `research/mathematics/visual-maths/`.
Graphics owns historical archaeology, artistic visual studies, the v0.1.0 graphics
audit and the consolidated synthesis under `research/graphics/lost-languages/`.

## Read in this order

1. [DOSSIER.md](DOSSIER.md) — central question, method and synthesis.
2. [CATALOGUE.md](CATALOGUE.md) — 21 mechanisms with definitions, references,
   ranges, examples and A–E capability classes.
3. [AUDIT.md](AUDIT.md) — verified v0.1.0 release capabilities and genuine gaps.
4. [EXPERIMENTS.md](EXPERIMENTS.md) — reproducible studies, oracles and results.
5. [RECOMMENDATIONS.md](RECOMMENDATIONS.md) — primitives, shared musical/visual
   structures, priorities, rejected/deferred ideas.
6. [COMPUTATIONAL.md](COMPUTATIONAL.md) — complexity, stability, modest hardware
   and expressive controls.
7. [BIBLIOGRAPHY.md](BIBLIOGRAPHY.md) — annotated sources and provenance limits.
8. [RECEIPT.md](RECEIPT.md) — compact completion evidence.

## Reference code and artifacts

- `prototypes/harmonic.mjs` — Lissajous, differential rotation, exact period and
  closure, shared phase projections.
- `prototypes/control.mjs` — seeded coordinate hashes, bounded lattice disorder,
  dihedral symmetry, palette cycling, affine feedback, arc-length morphing.
- `prototypes/systems.mjs` — parallel L-system rewriting, bracket turtle,
  Conway Life, Gray–Scott reaction–diffusion.
- `prototypes/study.mjs` — deterministic study builders and emitter.
- `prototypes/visual-maths.test.mjs` — 18 independent/deterministic tests.
- `prototypes/bench.mjs` — host-only comparative timing.
- `artifacts/*.json` — machine-readable traces for Graphics to render/test.

## Verification commands

```powershell
node research/mathematics/visual-maths/prototypes/study.mjs
node --test research/mathematics/visual-maths/prototypes/visual-maths.test.mjs
node research/mathematics/visual-maths/prototypes/bench.mjs
```

The release baseline was inspected read-only with `git show v0.1.0:...`; the
v0.1.0 release and production source were not modified. Lantern Keeper context
was unavailable in this session (no live tool; mirror stale > 1440 min). No
Raspberry Pi or GPU performance is claimed.
