# RECOMMENDATIONS — SIMON-MATH-003

For Antigravity / SIMON-006 stdlib design. All items are pure data + pure functions;
no kernel type, syntax or runtime change is proposed.

## Adopt
1. **`std.field` as data, not closures.** A field value is the validated JSON tree
   (`parseField` contract: sorts `S|V2|V3`, input dim ≤ 4, depth ≤ 48, nodes ≤ 512,
   finite constants only). Simon programs *emit* trees; hosts evaluate them over grids,
   curves or sample streams. This answers the register's question directly and keeps
   Simon's no-closures, inspectable-plan invariants intact.
2. **The 19-operator primitive set as the permanent node vocabulary** (see FINDINGS),
   with named shapes/envelopes (`sd_circle`, `sd_box`, `smin`, `envelope`, …) as
   stdlib constructors expanding to primitives. Resist per-domain node kinds: each one
   multiplies across every evaluator a host maintains.
3. **Two-tier evaluation in hosts:** tree-walk as reference semantics; compile once to
   the SSA tape (structural CSE, warp inlined) for grid/sample rendering. Fuel = tape
   instruction count × points, computed before any evaluation. Stack VM only if a host
   needs streaming/interruption mid-field; it was 1.4× slower than tape here.
4. **`warp` as the composition primitive** (dimension-preserving). It subsumes
   translation/scale/rotation-by-constructor, domain distortion and time animation
   (time is coordinate 3, passed through the warp), without transform node kinds.
5. **Scalar gradient via forward duals** as an optional host service
   (`gradient(field, p)`, ≤ 4 passes, exact to rounding): SDF normals for shading/
   contouring, envelope slope, parameter sensitivity. Document kink conventions
   (`abs/min/max/clamp` branch derivatives).
6. **Stability rules as format rules:** `len` = hypot semantics; `smin k`, `clamp`
   bounds are constants; non-finite intermediate = hard error with the operator named.
   Document the `exp(clamp(x,…))` idiom in `describe()` examples.

## Reject / defer
- **Shape-kind node sets** (`{kind:"circle"|"repeat"|…}` as evaluator cases): sugar
  mistaken for structure; see comparison in FINDINGS.
- **Symbolic differentiation, derivative trees, reverse AD, vector Jacobians**: no
  register workload needs them; dual scalar gradient covers the evidenced uses.
- **A batch/SIMD grid API in the tree format**: batching is a host evaluation strategy
  over the same tape (registers × point blocks), not new data. Prototype it host-side
  only if profiling demands; per-point tape already reaches 0.8M pts/s in Node.
- **Interval/error-bound fields**: attractive for contour extraction guarantees, but
  doubles every operator's cost; defer until a host actually does adaptive contouring.

## Suggested fuel accounting (proposal, not measured in-kernel)
Tape instruction = 1 fuel per point, `len`/`hypot` = 4 (transcendental-class),
`sin/cos/exp` = 2. A 23-instruction SDF at 65 536 points ≈ 1.9M fuel — hosts should
budget fields per-frame and reuse compiled tapes across frames (only `t` changes).

## Limitations (honest)
- Prototypes run in Node, not in Simon's evaluator; in-kernel fuel figures above are
  a proposal. Vector results allocate arrays in tree/VM evaluators (tape returns
  register arrays); a production host should reuse buffers.
- Tape CSE keys are structural strings: fine under the 512-node cap, quadratic in
  principle. Dual-through-warp recurses into a full gradient of the inner field —
  correct, but the cost is `inputDim` dual passes per warp per derivative.
- Benchmarks are single-machine, best-of-3, JIT-warm figures; treat ratios, not
  absolute rates, as the evidence. No browser measurement was made.
- `div` remains a sharp edge by design: denominators reaching 0 raise `NON_FINITE`;
  a future `sdiv` (denominator clamped away from 0) was *not* prototyped because no
  workload here required forgiving division.
