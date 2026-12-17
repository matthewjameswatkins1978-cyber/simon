# research/graphics/round5 — live creative performance (SIMON-GRAPHICS-005)

Transactional live revision swaps at bar boundaries, scoped cancellation of
already-scheduled audio, shared engine with independent sessions, validated
visual add/replace/clear, stale-generation rejection, transport composition —
with a measured simple-baseline comparison. **Scheduling evidence only; no
sound was played — audition is human dogfood.** Isolated research on
`research/graphics`; Antigravity owns production.

## Map

| Path | What |
|---|---|
| `FINDINGS.md` | F1–F7: measured vs analysed; negative results; limitations |
| `EXPERIMENTS.md` | Commands + observed results (28/28, 127/127 regression, measured comparison) |
| `RECOMMENDATIONS.md` | Four integration-ready contracts, design rules, open questions |
| `RECEIPT.md` | Compact SHA-bound receipt |
| `prototypes/lib/live-set.js` | The transactional kernel: generations, bar-boundary commits, transport |
| `prototypes/lib/session-engine.js` | Shared engine: session×gen tags, scoped cancelAfter, budgets |
| `prototypes/lib/scene-store.js` | Fail-closed add/replace/clear + `planOps` atomic batches |
| `prototypes/lib/baseline-swap.js` | Deliberately naive baseline for comparison |
| `prototypes/testing/reference-oracle.js` | Independent naive oracle + multiset keys |
| `prototypes/lib/*.test.js` | 28 tests incl. 2 differential oracle scenarios |
| `prototypes/measurement/` | `measure-live.html` (two-session live comparison) + `serve.mjs` |
| `prototypes/emit-artifacts.mjs` | Deterministic live-trace + oracle-diff generator |
| `evidence/` | `measured-live.json`, `live-trace.json`, `scenario-oracle.json` |

## Run

```
node --test "research/graphics/round5/prototypes/lib/*.test.js"                                    # 28 tests
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js" "research/graphics/round5/prototypes/lib/*.test.js"   # 127 regression
node research/graphics/round5/prototypes/emit-artifacts.mjs                                        # deterministic artifacts
node research/graphics/round5/prototypes/measurement/serve.mjs                                     # measurement rig (EXPERIMENTS E4 for the Edge command)
```

## Reuse / provenance

Round-4 `tempo-map.js` + `fake-audio-context.js` reused read-only; round-4
method citations stand (Wilson "A tale of two clocks" 2013; W3C Web Audio 1.1
2026-09-22 WD; web-audio-api #340). All code original (MIT lane conventions);
no GPL/AGPL material. SIMON-REPL-001's document is absent from every
accessible repo (same finding as the mathematics lane); its direction —
deterministic engines driven by ordered replayable inputs — is implemented
literally (see FINDINGS direction note).
