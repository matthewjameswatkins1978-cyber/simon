# SIMON-CREATIVE-002A — Targeted acceptance

**Disposition: FAIL (narrow delta; CREATIVE-002B).** Reviewed clean implementation `aba92c09e8e650d2467812425a474a82ff10877f`, receipt/head `8dfacd7529c598ea5967c051eb53b3b60b9c7798`, against review baseline `48fdf8c5441e546ab2df3a44c8829c34ffee17f`. Compare: 2 commits ahead, 0 behind, six changed files (voicing, registry, tests, two WAVs, receipt); no core/host changes.

## Fresh evidence

Fetched pinned `music-voicing.ts` (GitHub blob SHA recorded in source retrieval) and executed its unchanged algorithm section using Node 24.24.0 native TS stripping; omitted imports and Simon wrapper only. This is direct library algorithm evidence, not a whole-runtime or Simon marshalling test. Separate exhaustive pitch-by-pitch/whole-progression oracle, deterministic generated cases with 1–3 voices, 1–3 chords, several EDOs, crossing/unison/spacing/leap/parallel/guitar constraints and integer weights: **3,200/3,200 agreement** (747 feasible paths matched cost and exact lexicographic steps; 2,453 infeasible; no budget cases excluded). Every feasible returned path also validated with matching cost. Two deterministic generator streams were used; this is bounded testing, not a proof for all requests.

Original repros: F01 single pitch returns [[1]], cost 0; F02 crossed non-adjacent unison now EMPTY_CANDIDATE_SET and invalid in validator; F03 wide register returns CANDIDATE_LIMIT with 259 fuel/257 allocations, without eager range materialisation; F04 original extreme weight returns NUMERIC_OVERFLOW in both solver and validator. F01 and all-pairs unison closure accepted. Exact integer-cost tie tests accepted. Remaining failures are below.

## F02R/F04R — Fractional cost algebra breaks claimed whole-path tie policy

```js
const q = {tuning:"edo:5",voices:[{id:"a",min:0,max:4}],
  chords:[[0],[2,3,4],[2,3],[4],[0]],style:{motionWeight:0.2}};
solveGlobalVoicing(q);
// optimal:true, cost:1.6, steps:[[0],[2],[3],[4],[0]]
validateVoicingProgression(q,[[0],[2],[2],[4],[0]]);
// ok:true, valid:true, cost:1.6, motionCost:8
```

The latter is lexicographically earlier, equal total motion and equal cost even under both finite-number accumulation directions in this case. The backward DP discards a suffix difference which rounds away at the full path; comparing strict floating-point suffix costs cannot establish exact additive global ties. Fresh exhaustive right-fold floating-point enumeration confirmed this and further witnesses. A second direct witness shows solver and validator disagree for a forced path: `{tuning:"31-edo",voices:[{id:"a",min:0,max:20}],chords:[[0],[1],[2],[6]],style:{motionWeight:0.1}}` reports 0.6 vs 0.6000000000000001. Both are plausible approximations, but not a shared result contract.

Use one explicit cost algebra preserving additive comparisons and ties for admitted weights; retain fractional use if practicable (e.g. common-scale exact dyadic integer weights and exact bounded accumulation, one defined output rounding; consider a fast path for safe integer weights). No arbitrary epsilon tie-break or changed expected paths to conceal the failure. If narrowing the admitted weight domain is materially better, propose it explicitly before changing the contract. Define overflow handling consistently: currently `{tuning:"12-edo",voices:[{id:"a",min:0,max:12}],chords:[[0],[0]],style:{motionWeight:Number.MAX_VALUE}}` aborts on a non-winning transition although the zero-motion path validates with cost 0. A conservative fail-closed domain policy must be explicit, not portrayed as infeasibility or an optimal result; prefer returning the representable optimum when justified by exact nonnegative cost comparison. Preserve explicit overflow rejection where no representable result exists; keep raw safe-integer component reporting.

## F03R — Resource admission remains incomplete

First: ordinary oversized duplicate arrays in normalization are unbounded before meter and direct hard ceilings. With normal arrays (no proxy/accessor attack):

```js
const q = {tuning:"12-edo",voices:[{id:"a",min:0,max:0}],
 chords:[Array(1_000_000).fill(0)],
 style:{forbidParallelIntervals:Array(1_000_000).fill(0)}};
let fuel=0, alloc=0;
solveGlobalVoicing(q,{burnFuel(n=1){fuel+=n},alloc(n=1){alloc+=n}});
// ok:true, fuel:3, alloc:10; scans two million raw entries first
```

`normalizeStyle` / `normalizeChords` process raw lists before first meter call (validator similarly), and Simon wrapper maps voices before validating size. Give raw list sizes explicit hard bounds before copying/scanning or use a bounded/precharged admission procedure. Keep semantics for admitted duplicate pitch classes. Include constructors/wrappers and validation, not only direct solve.

Second, inner trie work has a hard cap but caller fuel covers only outer states, accepted reachable leaves and new trie nodes, not traversed internal nodes/rejected suffixes/binary search. Concrete test:

```js
const q = {tuning:"12-edo",voices:[
 {id:"a",min:0,max:3059},{id:"b",min:3060,max:3061,maxLeap:0}],
 chords:[[0],[1]]};
let fuel=0, alloc=0;
solveGlobalVoicing(q,{burnFuel(n=1){fuel+=n},alloc(n=1){alloc+=n}});
// INFEASIBLE; fuel 1789, alloc 1025
```

The traversal actually visits 65,280 nodes, before binary search work, with no reachable leaf; confirmed in a separate scratch copy by incrementing an observation counter at walkTrie entry (no algorithm change). The hard cap is progress but does not satisfy the original explicit caller-admission gate. Count/precharge the missed work or eliminate it through sound pruning; include candidate counts/enumeration skipped pitch classes, material arrays/records and validation/normalisation. Use a defensible compact weighted/block cost model; no need to charge literal JS operations individually, but budget should represent examined work and be checked before that work. Charge before marshaling, constructor loops and allocations where materially relevant. Test tiny budgets, restrictive leap, oversized raw list and sparse prefixes with and without a supplied meter. Do not increase the global default limits to make demos pass.

## Decision / scope

Keep existing branch; no merge/main, no core/host changes, no new syntax or unrelated creative work. F02R/F04R and F03R are the residuals of the original contract, not a reason to reopen F01 or redesign the product. Inherit reported 246/246, doctor, creative 5/5, R3 83/83 + 55/55 + 19/19, R5 reference-only, unchanged bundle footprint, regenerated WAV hashes; these were **not independently rerun** in this targeted review. Re-run affected tests, demos at original resource defaults, applicable bundle checks and R3 regressions with clean implementation SHA; preserve reference-only distinction for R5. Independent oracle must cover admitted fractional weight ties and the exact repros, not simply duplicate production comparisons. No audio-quality, live model or release claim. Return clean implementation and receipt, then stop for targeted acceptance.
