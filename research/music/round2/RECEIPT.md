# RECEIPT — SIMON-MUSIC-002 (Round 2)

- **Tested code SHA:** `fb2ea9d811c4f029b1dc1e26788d80edc9b9baa2` (this receipt is added in the following commit; no code changes between them)
- **Branch:** `research/music` · **Parent:** Round 1 `56f84ba5fe0f35bc01d3615905bff21150efec28` (preserved intact)
- **Date:** 2026-12-17 · **Status: COMPLETE** (all packet acceptance items evidenced; see mapping in RECOMMENDATIONS.md)

## Actual pass/fail counts (observed runs)

| Check | Command | Result |
|---|---|---|
| Prototype property tests | `node --test research/music/round2/prototypes/segments.test.mjs` | **15 pass / 0 fail** |
| Musical example | `node research/music/round2/prototypes/example.mjs` | runs clean; writes `phrase.abc` (committed) + `phrase.wav` (282,284 B, regenerated per run, **not committed, not auditioned**) |
| Rational oracle cross-check | temp harness vs mathematics-lane BigInt oracle, seed 123456789 | **1800 comparisons / 0 mismatches** (harness deleted after run; procedure in EXPERIMENTS.md) |
| Core regression | not re-run (no core files touched; `git status` scoped to `research/music/round2/`) | — |

## Provenance (pinned inputs read via `git show`/`git fetch`, never checked out over this branch)

- Round 2 packets: `9a8b2b691576fe2292d0befe44b431bda87f0a1c:docs/SIMON-RESEARCH-ROUND-2-PACKETS.md` (SIMON-MUSIC-002 section + common contract) — authoritative.
- Simon-P syntax delta `06430bf71353129cc93f22ce1e7fabd092fb5f59` (`Rat={n,d}`, `hold`, `@`, segment semantics, no-magic-rest rule).
- Foundation packet `e164c4b24d23a6f004426faba8789cbf00895c4a` (explicit tuning context; MIDI as codec).
- Round 1 synthesis `18e89ed0a73d2cd70ed68cafba9c72cf85f406a4` (music findings carried forward).
- Math-lane oracle: `origin/research/mathematics` head at session fetch, `research/mathematics/prototypes/rational.mjs` (Round 1 BigInt oracle; their Round 2 not yet published).

## Analysis vs experiments

Established: segment/prefix-sum semantics and tuning-as-codec (prior rounds +
pinned packets). Experimental **[X]**: everything in `segments.test.mjs`,
`example.mjs` output, oracle cross-check. Hypotheses (labelled in docs):
tagged-value segment shape as the Simon-P music extension; ticks-vs-rational
in-language choice left to core lane. No listening claim for `phrase.wav`;
no model-accuracy claims; no paid/API benchmark calls made.

## Limitations

- Rational impl is safe-int with conservative overflow rejection (BigInt oracle
  cross-check covers small cases only; near-boundary policy belongs to MATH-002).
- PLR/pc-set/voice-leading evidence is Round 1's, not re-run here (packet order).
- ABC artifact is 12-EDO/eighth-grid only by notation-format necessity.
- Cross-check harness not committed (by design — oracle code not copied);
  rerun procedure + seed recorded in EXPERIMENTS.md.

## Handoff (actionable)

1. **Lucy:** review rankings + R1 tagged-segment extension decision.
2. **Antigravity (SIMON-004):** adopt fixture list R5 in RECOMMENDATIONS.md as
   integration tests; proposed music-library contract is R1–R4.
3. **Math lane:** when SIMON-MATH-002 oracle publishes, re-run the 1800-case
   comparison (seed in EXPERIMENTS.md) against the bounded reference.
4. **Graphics lane:** consume `toTrace` JSON (`onset/dur` as `[n,d]` pairs) directly.

Commands: see EXPERIMENTS.md "Reproduction commands".
