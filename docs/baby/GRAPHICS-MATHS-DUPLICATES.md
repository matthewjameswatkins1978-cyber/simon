# Graphics → Maths duplicate inventory (SIMON-02-GRAPHICS-FINAL)

Handoff for Maths specialist + Mummy integration, prepared from live Git tree facts at
`baby/graphics-001` reference `ead4924d692ccf2ac29d329e237ffa429661fa01` and
`baby/maths-001` tested head `4ba22c0c419f6bc46388579cfbcf0f9bb5dbc97e`.

No Maths branch files were changed and no ownership was taken by this packet. The
duplicates below were already present on `baby/graphics-001` from earlier GRAPHICS-003
commit `b3ef939`; they were not modified by SIMON-02-GRAPHICS-FINAL.

## Copied modules (byte-identical to Maths canonical)

These four files exist under `src/baby/maths/` on `baby/graphics-001` and have the exact
same Git blob IDs as the canonical Maths files at `4ba22c0` (working-tree SHA-256 differs
only by CRLF/LF checkout conversion):

| Module | Git blob (both branches) | Exports Graphics consumes | Graphics consumer | Direct dependencies |
|---|---|---|---|---|
| `src/baby/maths/curves.ts` | `cc969059f3ef92d9dab5a0f1870b02ff4095286e` | `resamplePolyline` | `src/baby/graphics/gesture.ts` | `core/data` only |
| `src/baby/maths/predicates.ts` | `f7654f4c6c5573ab1415d239c9e75e952e73f9dc` | `polylineIntersections`, `PolylineIntersection` | `src/baby/graphics/gesture.ts` | `core/data`, `./curves` |
| `src/baby/maths/poisson.ts` | `926e985324d651baef8da31bb8d0b3c7edf9ba27` | `samplePoissonDisc2D` | `src/baby/graphics/generative.ts` | `core/data`, `core/types`, `stdlib/rand` (`STD_RAND`) |
| `src/baby/maths/spring.ts` | `ced6a2b3b01f56893c958432df399fc4ce21cf5e` | `springTrajectory` | `src/baby/graphics/generative.ts` | `core/data` only |

Graphics imports them by the canonical relative path (`../maths/<module>.js`); it defines
no separate Maths API or namespace. Exported surface used by Graphics is 4 functions +
1 type.

## Divergent duplicates also present on `baby/graphics-001`

- `src/baby/maths/index.ts` — Graphics-branch snapshot (15 exports, old subset); Maths
  `4ba22c0` index has 26 exports including newer control/beat/filter/analyze modules.
- `tests/baby_maths_contribution.test.ts` — older Graphics-branch copy of the Maths test
  (blob `0e03d7bb188a9aa42ae6285c3dce912ec5cea9af` vs Maths canonical
  `35a0dbb10d968902bb7bc8a4d73f6a3869bbd1ed`).

## Consolidation guidance for Mummy

1. Take canonical `baby/maths-001` (`4ba22c0`) for all of `src/baby/maths/*` and
   `tests/baby_maths_contribution.test.ts`; Graphics' copies are redundant and stale.
2. Graphics runtime code only needs the four named exports above from the canonical
   Maths files; their `git blob` identities match exactly, so resolution through
   `src/baby/maths/{curves,predicates,poisson,spring}.ts` is compatible with no Graphics
   callsite change.
3. No other Graphics module imports from `src/baby/maths/*`; no Maths module imports from
   `src/baby/graphics/*`.
4. If a merge tree needs to drop Graphics' duplicates before applying Maths, removing
   them from the integrated result is safe only when canonical Maths supplies the same
   four files (as `4ba22c0` does).
