# RECEIPT — research/graphics/round5 (SIMON-GRAPHICS-005)

**Tested SHA** `e321bc34ea9927f76f56bf1932d896a777337452` (clean tree; tests
re-run post-commit) · **final** = this commit on `research/graphics`
(push-verified) · commissioned by Lucy (authority Matthew), 2026-12-17.
Rounds 1–4 preserved; all output under `research/graphics/round5/` only.

| Command | Observed |
|---|---|
| `node --test "research/graphics/round5/prototypes/lib/*.test.js"` | **28/28 pass** (~137 ms), incl. 2 differential scenarios vs an independent naive oracle |
| `node --test round3 + round4 + round5 lib` (EXPERIMENTS E2) | **127/127 pass** |
| `node research/graphics/round5/prototypes/emit-artifacts.mjs` (×2) | byte-identical; `deterministicReplay: true`; `scenario-oracle.json`: `match: true`, 0 duplicate/missing |
| measurement rig + headless Edge `--dump-dom` (E4) | `evidence/measured-live.json`: 3 swaps, 1 stale rejected, 0 duplicates, 0.6 ms commit cost, 2 scoped cancels vs baseline's **5 nodes killed by global stopAll** (live coverage 15 vs 11) |

**Delivered:** `live-set.js` (transactional bar-boundary swaps, generation
ordering, fail-closed submit+commit, cross-modal audio/scene atomicity,
transport composition, bit-identical replay); `session-engine.js` (shared
engine, session×generation tags, scoped `cancelAfter`, hard budgets);
`scene-store.js` (fail-closed add/replace/clear + `planOps` atomic batches);
`baseline-swap.js` (naive comparison rig); `reference-oracle.js`; measurement
harness; 28 tests; FINDINGS/EXPERIMENTS/RECOMMENDATIONS.

**Negative results (recorded):** the baseline's first run never swapped
(unreachable trigger — found by measurement); seek past a boundary loses the
in-between beats by design; boundary-loss detection needs pre-scheduled
boundary beats (killed-node counts are the robust metric).

**Limits:** scheduling evidence only — **no audition** (seams are audible
decisions: cut vs crossfade, host-side `stop(when)`); headless null-sink
figures are this machine's; one pending revision per session (supersede);
engine granularity stopAll/cancelAfter/stopSession.

**Provenance:** all code original (MIT lane conventions); round-4
`tempo-map.js`/`fake-audio-context.js` reused read-only; Wilson 2013 + W3C
Web Audio 1.1 + web-audio-api #340 cited; no GPL/AGPL material; SIMON-REPL-001
document absent from all accessible repos (same as mathematics lane) —
direction recovered as deterministic engines over ordered replayable inputs and
implemented literally. ~20 Threadmoth mutations; no production edits, merges,
other-worktree writes, paid calls or downloads.

**Handoff:** Antigravity — lift the four contracts (RECOMMENDATIONS §1);
board message remains UNSENT/PENDING (bridge degraded) — relay or retry.
Lucy — rerun 28/28 at `e321bc3…`, inspect `evidence/measured-live.json`;
listening dogfood per RECOMMENDATIONS §human-dogfood before any audible claim.
