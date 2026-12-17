# RECOMMENDATIONS — SIMON-MATH-002 (handoff contract for Lucy / Antigravity)

## Adopt: bounded safe-int rational pair as Simon's exact-time value
Representation: a record/pair `{n, d}` (or `[n, d]`) of finite `num`s, normalised (d > 0, gcd = 1, zero = 0/1), manipulated **only** through a small validated library. No new kernel scalar type, no BigInt in the kernel.

Per-operation invariants (2–3 lines each, suitable for `describe()` and checker docs):
- `rat_make(n,d)`: n,d safe integers, d ≠ 0 · sign moves to n, divide by gcd · else `RAT_NON_SAFE_INTEGER` / `RAT_ZERO_DENOMINATOR`.
- `rat_add/sub`: reduce by gcd of denominators first · every intermediate must satisfy `Number.isSafeInteger` · else `RAT_OVERFLOW` (conservative rejection, never a rounded result).
- `rat_mul`: cross-cancel `gcd(an,bd)`, `gcd(bn,ad)` **before** multiplying · same safe-intermediate rule · overflow rejects, never approximates.
- `rat_cmp/eq`: equality is component equality on normalised pairs · comparison cross-multiplies with the same overflow rule, rejecting rather than guessing order.
- `rat_to_ticks(t, resolution)`: exact only — if `t · resolution` is not an integer, reject (`NOT_REPRESENTABLE`); rounding is a host decision made explicitly, never silent.
- Time: durations > 0 enforced at construction · negative onsets (pickups) are valid values · windows are half-open `[lo, hi)`.

## Fuel / allocation accounting (proposal)
Charge 1 fuel per rational op plus 1 per gcd loop iteration (bounded: ≤ ~54 iterations for safe ints, since gcd on ≤2^53 values terminates in O(log) steps — charge the loop, not a flat guess). Pair allocation = 1 record allocation (2 fields). Onset prefix-sum over k segments: k ops + k+1 pair allocations, preflightable from list length. All costs are linear and preflightable — consistent with Simon's existing caps.

## Optional host BigInt fallback (proposal only, NOT implemented here)
Only behind an explicit host capability/schema: bounded numerator/denominator bit-length (e.g. ≤ 256 bits) and bounded operation count, converting back to safe-int pairs with rejection if the result doesn't fit. This keeps the kernel pure-`num` while giving hosts an escape hatch; the oracle in `round2/oracle.mjs` is the conformance reference for any such fallback, not a kernel component.

## Numeric domain rules for F03 repair (hand to Antigravity)
1. Matrix/trig library functions reject non-finite inputs and out-of-domain magnitudes (angle |θ| > 2^26 policy or equivalent) with explicit errors — never emit NaN/Infinity components.
2. Seeded RNG: seed and range bounds must be safe integers, span explicitly capped; reject unsafe ranges instead of producing values that serialise as `null`.
3. Any PureLibrary return containing a rational pair (or any nested numeric structure) passes the same recursive finite/safe validation F03 requires — pairs do not get an exemption.

## Explicitly not recommended
No numeric tower, no BigInt kernel type, no implicit float↔rational conversion (numeric inputs remain finite `num`; conversion happens only via the validated constructors), no unbounded tick grids (resolution is declared per context), no general solver/AD/category machinery (Round 1 rejections stand).

## Cross-lane handoff
- **Music (SIMON-MUSIC-002)**: musical semantics are yours; use `oracle.mjs` semantics (positive durations, pickup-preserving prefix sums, half-open windows, exact alignment) as the time oracle. Pinned reference: this branch's round2 commit (see RECEIPT.md).
- **Graphics (SIMON-GRAPHICS-002)**: same oracle for keyframe times; rational equality for alignment, float tolerance only for rendered coordinates.
