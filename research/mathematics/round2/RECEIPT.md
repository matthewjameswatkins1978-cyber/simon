# RECEIPT — SIMON-MATH-002

- **Lane / branch:** mathematics · `research/mathematics` (Round 1 `ca46701d884c9492843e653966a68982724d0560` preserved, untouched)
- **Tested code commit:** `d70a89574b7822062b551fb8d5b394e40431115b` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Packet:** `docs/SIMON-RESEARCH-ROUND-2-PACKETS.md` at `9a8b2b691576fe2292d0befe44b431bda87f0a1c`, section SIMON-MATH-002; F03 from independent review at `1a81d9d96e69b591dc506a6652d73a055a6a50d8`

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round2/compare.test.mjs` → **6 pass, 0 fail** (~140 ms)
- `node research/mathematics/round2/bench.mjs` → safe-int add ~6.1M/s vs BigInt oracle ~1.7M/s; cross-cancelled mul ~11M/s

## Strongest results
1. Seeded (20261217) oracle comparison, 4,000 generated pairs incl. near-boundary and alternating prime denominators: **7,836 agreements, 5,552 conservative `RAT_OVERFLOW` rejections, 0 wrong answers** — a safe-int `[n,d]` pair library with cross-cancellation + gcd-reduced addition + per-intermediate safe checks never returns a rounded result.
2. Exact-time contract fixed for music/graphics lanes: positive durations, negative pickup onsets preserved ([−⅓,0,⅓,⅔]), half-open `[lo,hi)` windows, exact period alignment (3:4 → 12; ¾ vs 1 → 3), tick conversion that rejects (1/7 at 960) instead of rounding.
3. Smallest representation: ticks only for a declared denominator set (grid = LCM, e.g. {3,5,7,11}→1155); bounded rational pairs are the smallest exactly-compositional representation. No new kernel type proposed.
4. F03 narrow fixes prototyped: angle domain rejection (`ANGLE_OUT_OF_DOMAIN`, `NON_FINITE_INPUT`), safe seeded `randInt` (deterministic, unsafe ranges rejected).

## Limitations
- Analysis vs experiments: the "never wrong" claim is experimental over the seeded corpus plus a short soundness argument (unsafe results are ≥2^53 in magnitude and fail `isSafeInteger`); it is not a formal proof over all inputs.
- Rejection rate is inflated by the deliberately hostile near-boundary stratum; musical-time magnitudes showed no rejections in the small-value stratum.
- Prototypes run in Node, not inside Simon's evaluator; fuel figures in RECOMMENDATIONS are a proposal for Antigravity, not measured Simon fuel.
- Host BigInt fallback is proposal-only, explicitly bounded, not implemented.

## Handoff
Lucy reviews; Antigravity owns implementation. Music and graphics lanes may consume `round2/oracle.mjs` semantics via this branch at the tested commit above. No core files changed, no merges, no paid API calls.
