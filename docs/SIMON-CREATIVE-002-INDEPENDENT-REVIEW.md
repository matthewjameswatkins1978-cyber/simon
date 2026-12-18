# SIMON-CREATIVE-002 — Independent acceptance review

**Disposition: FAIL — targeted closure required (CREATIVE-002A).**
Reviewed implementation/receipt `9f60b686a13ac0e35b7f3e9bac59b47ff926ec4e`, accepted ancestor `7e6cd5d5e097cf09694ff2ee2454e6fd905f3feb`. GitHub compare: one commit ahead, no divergence, no core/host source changes; optional packaging direction is appropriate.

## F01 — Valid first partial octave omitted (blocking correctness)
`voiceOptions` computes firstOct=ceil(voice.min/edo), rather than enumerating every pitch class in the inclusive register. This drops pitches in the leading partial octave, including negative registers. Fresh pinned-source test:
```js
const q={tuning:"12-edo",voices:[{id:"a",min:1,max:1}],chords:[[1]]};
solveGlobalVoicing(q); // EMPTY_CANDIDATE_SET
validateVoicingProgression(q,[[1]]); // ok:true, valid:true, cost:0
```
The solver can silently omit optimal solutions while claiming optimality. The existing test specifying 19-edo, voices [-19,0] and [1,19], chord [5] as EMPTY_CANDIDATE_SET actually has feasible [-14,5]; replace this erroneous fixture rather than preserving it. Correct pitch enumeration over inclusive positive/negative register boundaries and test exhaustive bounded registers against an independent pitch-by-pitch oracle. Re-evaluate R6 fixture costs against the full correct candidate domain; do not preserve a historical number at the cost of correctness.

## F02 — Constraint violation with crossing enabled (blocking)
Fresh pinned-source test:
```js
const q={tuning:"12-edo",voices:[{id:"a",min:0,max:0},{id:"b",min:12,max:12},{id:"c",min:0,max:0}],chords:[[0]],style:{allowCrossing:true,allowUnison:false}};
solveGlobalVoicing(q); // ok:true, steps:[[0,12,0]], optimal:true
validateVoicingProgression(q,[[0,12,0]]); // valid:true
```
Only adjacent identities are checked for unison when crossing is allowed. Forbid duplicated pitches across ALL voices when allowUnison=false, independently of crossing. Fix independent oracle too (currently mirrors adjacency defect). Clearly define spacing and parallel interval orientation when crossing is permitted; test actual pairs and both directions. Preserve voice identity and deterministic tie policy; verify declared lexicographic tie-break against exhaustive whole-path ordering (or accurately document a different deterministic tie policy if intentional).

## F03 — Work and allocation before admission (blocking)
`voiceOptions` loops over every octave/pitch class or every fret up to user-provided safe integer maxFret, constructing option objects before any meter call. Range width is not bounded; direct API has NOOP_METER. Fresh test one voice [0,1200000], chord [0] materializes 100001 pitch options before candidate cap, yet reports only 257 fuel /256 allocations and CANDIDATE_LIMIT. Much larger admitted ranges can stall or exhaust memory. Candidate recursion meters complete leaves only, not rejected prefixes; trie construction allocates nodes without alloc charges; traversal/binary search and repeated failed constraint checks can evade fuel. Normalize/validate input sizes and numeric domains early, generate options lazily or via bounded pre-count arithmetic; hard caps independent of supplied meter, and precharge caller for actual examined options/prefixes, trie/DP storage and constraint work BEFORE allocation/search. Use a compact cost model and calibrated weighted units if justified, not arbitrary unmetered work. No silently pruned feasible options. Test wide register, sparse/impossible candidate, enormous fret cap, restrictive maxLeap and low budgets. Ensure demos work under defaults via legitimate algorithm improvements, not relaxed global limits.

## F04 — Numeric overflow disguised as infeasible (blocking)
Fresh repro: one voice [0,12], chords [[0],[7]], motionWeight=Number.MAX_VALUE. solve returns INFEASIBLE, while validator returns valid:true, cost:Infinity. This is a feasible progression with nonrepresentable weighted cost, not musical infeasibility. Validate representable safe step differences and finite costs/accumulation; reject with distinct actionable domain/overflow error, not a different musical assertion. Include safe-integer boundaries, finite weight overflow and output normalization. Preserve real infeasibility vs budget/invalid-domain separation.

## Qualification
Independent source retrieved at pinned SHA and executed in Node 24 with TS transform (import suffix adjusted and type-only imports stripped in scratch; algorithm unchanged). No full-suite rerun here; receipt's 242 tests, 5/5 demos, and unchanged bundle sizes are inherited evidence, not sufficient to close above defects.

R3 discrepancy diagnosed by inspecting research/logic/round3/lib/pinned.mjs: the normal --sha entry exports BOTH src/index.ts and src/stdlib/index.ts; --bundle dist/src/index.js omits ALL_STD_LIBRARIES (root exports only core, host and slice). Runner supplies libraries:SUT.ALL_STD_LIBRARIES ?? [], explaining missing time.* in this invocation. No need to change default root exports; rerun --strict --sha <clean implementation SHA> after making commit available to research repo, or explicit equivalent bundle with both exports plus actual --sha. Require original 83/83, 55/55, 19/19, zero harness errors. R5 reference-only unchanged.

Static BPE comparison is illustrative of encapsulating library implementation, not a matched-task/live model efficiency measurement. Preserve distinction; no human audition claim. Repair on existing creative/musical-intelligence branch; regenerate demos/artifacts if optimal solutions change. Do not merge main, modify research lanes or begin next milestone until closure.
