# FINDINGS — SIMON-MATH-002 (exact time & numerical contract)

Pinned inputs: packet `9a8b2b6…` (SIMON-RESEARCH-ROUND-2-PACKETS), SIMON-004 independent review F03 at `1a81d9d…`. Implementation under repair by Antigravity; nothing here modifies it.

## 1. A safe-int rational pair never lies — it only refuses (experimental, reproduced)
`round2/safelib.mjs` implements normalised `[n,d]` over Simon's existing `num` with: safe-integer validation, sign/gcd normalisation, **cross-cancellation before multiplication**, and **gcd-reduced addition**. Against the independent BigInt oracle (`oracle.mjs`), a seeded comparison (seed 20261217, 4,000 generated pairs incl. ~35% near-`MAX_SAFE_INTEGER` cases, alternating prime denominators) produced:

- **7,836 agreements, 5,552 conservative rejections (`RAT_OVERFLOW`), 0 wrong answers.**

Soundness argument (2 lines): every checked intermediate is a sum/product of safe integers; any result outside the safe range is represented by a double of magnitude ≥ 2^53, which `Number.isSafeInteger` rejects — so an unsafe result cannot slip through as a rounded "safe" one. Cross-cancellation demonstrably rescues exact cases naive multiplication would overflow (e.g. `(MAX-2)/(MAX-3) · (MAX-3)/(MAX-2) = 1`, tested).

## 2. Smallest sufficient representation (experimental)
- **Integer ticks suffice iff all denominators divide the tick grid.** At 960 ticks/unit, thirds (320) and quarters are exact; a seventh is *not representable* and the oracle rejects rather than rounds. Required grid grows as the LCM of denominators: {3,5,7,11} → 1,155; adding 13 → 15,015. Tick grids are the smallest representation **only for a fixed, declared denominator set**.
- **Bounded rational pairs are the smallest representation that stays exact under arbitrary composition** (addition of two tick-representable times in different grids, transposition of durations, 3:4 polyrhythm alignment). Recommendation: ticks as an *interchange/host* format at a declared resolution; rational pairs as the *authoritative* time value. No new scalar type needed — pairs are records of two `num`s, validated at the library boundary (the F03 lesson).

## 3. Exact time semantics fixed by the oracle (for music + graphics lanes)
- Durations must be **positive**; zero/negative durations are rejected, not clamped.
- **Negative onsets are legal** (pickup/anacrusis): prefix-sum onsets from offset −1/3 give [−1/3, 0, 1/3, 2/3] exactly. Policy: pickups exist in pattern time, and window queries — not time values — decide inclusion. Never clamp a pickup to 0.
- Windows are **half-open [lo, hi)**: lo inclusive, hi exclusive; coincident boundaries belong to the later window, so 3:4 coincidence points are counted once.
- Period alignment is exact: periods 3 and 4 realign at 12; 3/4 against 1 realigns at 3. Alignment = `lcm(numerators)/gcd(denominators)` over normalised rationals.

## 4. F03-adjacent narrow fixes (experimental)
- `mat_rotate(1e308)`: finite-but-huge angles make double argument reduction meaningless; F03 observed NaN leakage. Narrow policy in `safelib.matRotate`: reject non-finite input and |θ| > 2^26 with explicit codes instead of returning garbage matrices. This is a **domain policy**, not a claim that cos/sin are "wrong".
- `rand.int(42, -1e308, 1e308)`: F03 produced a non-finite value serialised as `null`. Narrow policy: seed/lo/hi must be safe integers, span ≤ 2^32; otherwise explicit rejection. Seeded determinism verified (same seed → same value).
- Broader F03 repair (recursive PureLibrary return validation) is Antigravity's implementation lane; these are the numeric-domain rules that validation should enforce.

## 5. Cost (experimental, Node v24.19.0, single run)
Safe-int add ~6.1M/s vs BigInt oracle ~1.7M/s (~3.7× faster); cross-cancelled mul ~11M/s; oracle onset prefix-sum over 12 thirds ~250k patterns/s. All trivially affordable at pattern scale; none belongs in per-sample inner loops.
