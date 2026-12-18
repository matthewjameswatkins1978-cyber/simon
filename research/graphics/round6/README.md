# research/graphics/round6 — portable cartridges & safe embedding (SIMON-GRAPHICS-006)

Executable research for roadmap **CARTRIDGE-001** (portable bundle schema and
trust boundary) and **EMBED-001** (isolated accessible exhibits) —
`SIMON-0.1-ROADMAP.md` @ `ace6696`. Isolated research on `research/graphics`;
no production edits; production acceptance of the format is NOT claimed.

## Map

| Path | What |
|---|---|
| `FINDINGS.md` | F1–F5: format, portable integrity, trust boundary, genuine-source pack, defects found by measurement |
| `EXPERIMENTS.md` | Commands + observed results (15/15, 142/142 regression, browser cross-implementation checks) |
| `RECOMMENDATIONS.md` | Format decisions to freeze, integration notes, do-nots |
| `RECEIPT.md` | Compact SHA-bound receipt |
| `prototypes/lib/cartridge.js` | `simon-cartridge/0.1`: pack + fail-closed verify, canonical digest, 17-code hostile table |
| `prototypes/lib/embed-boundary.js` | `openForEmbed`: verified-only, capability intersection, resource clamps, inert plans |
| `prototypes/testing/cartridge-oracle.js` | Independent naive verifier + canonicaliser |
| `prototypes/lib/*.test.js` | 15 tests incl. differential oracle agreement |
| `prototypes/measurement/` | `measure-cartridge.html` (cross-implementation integrity + tamper + embed) + `serve.mjs` |
| `prototypes/emit-artifacts.mjs` | Deterministic sample cartridge (genuine SIMON-004 source) + facts |
| `evidence/` | `sample-cartridge.json`, `cartridge-facts.json`, `measured-cartridge.json` |

## Run

```
node --test "research/graphics/round6/prototypes/lib/*.test.js"     # 15 tests
node research/graphics/round6/prototypes/emit-artifacts.mjs         # deterministic artifacts
node research/graphics/round6/prototypes/measurement/serve.mjs      # measurement rig (EXPERIMENTS E4)
```

## Provenance

All code original (MIT lane conventions). Genuine SIMON-004 exhibit source via
the round-3 fixture (blob `f9ec8808`, read-only). Roadmap read at
`ace66966…`; production receipt `641045cc…` observed read-only (not accepted,
not relied on). Hashing cross-checked between node:crypto and crypto.subtle.
