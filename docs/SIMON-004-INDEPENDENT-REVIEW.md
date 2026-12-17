# SIMON-004 — Lucy independent acceptance and repair packet

Date: 2026-12-17. **Disposition: FAIL for merge/release; useful foundation delivered, targeted repairs required.** Do not discard the work or rewrite the language. Matthew retains final release authority; Lucy independently reviews the next receipt.

## Verified revision and evidence

- Implementation branch [simon-004/language-foundation](https://github.com/matthewjameswatkins1978-cyber/simon/tree/simon-004/language-foundation), exact pushed HEAD `cd758327052e43ca1e51fd3f4ccf82c36b9495c0`, implementation `3d2d39f3b8f818ba1bcec6654ab8244e7ec3b057`.
- Baseline main `8e17c51fe07ce7e2bd64d1785ea44238e366b12a`; six commits ahead, zero behind at inspection. Windows local worktree clean at same SHA and remote heads matched.
- Antigravity's [receipt](https://github.com/matthewjameswatkins1978-cyber/simon/blob/cd758327052e43ca1e51fd3f4ccf82c36b9495c0/docs/SIMON-004-RECEIPT.md).
- Independent Windows run via Desktop Commander, Node v24.19.0: `npm run build`, `npm test`, `npm run bench` all succeeded; 59/59 tests, no skips; actual gzip numbers matched receipt exactly. Pocket reference 1,158 o200k tokens; W1–W5 A+ 1,005 tokens. These establish reproduction of existing tests and benchmarks, not whole-system correctness.
- Independent targeted probes executed against the built exact revision on the same machine (not just a review of claims). Results below. Inspected changed core checker/evaluator/parser/formatter, pure-library code, exhibit/host and tests. Did not rerun paid/live AI comparison, test actual browser sound or visually inspect the animation; browser code and plans inspected. No files changed in the implementation worktree by reviewer except ordinary ignored build outputs; no main merge.

## Blocking findings

### F01 — Pipeline hygiene / typed holes (HIGH; reproduced)

`src/core/checker.ts` around 632–690 and `src/core/eval.ts` around 583–603. Builtin pipeline expansion inserts an ordinary synthetic identifier `__pipe_${expr.id}` into a copy of the lexical environment, then evaluates the rest of the call within that modified scope. A valid authored identifier can collide. Probe with AST id 11:

```simon
on go() -> {state: num, actions: list<action>} {
  let __pipe_11 = 99
  {state: 1 |> max(__pipe_11), actions: []}
}
```

The actual test with this exact source (whitespace can alter metadata but not structural allocation) checked valid and returned state **1**; direct call `max(1,__pipe_11)` should return **99**. Generate the collision name from the parsed pipe id in the regression test. Observed `inspect` for numeric LHS reports an Ident instead of the actual NumLit because synthetic node reuses LHS id. Separately `?input |> id()` where `id(x:num)->num` reports expectedType "unknown" rather than num. Builtin synthetic binding can also leak into hole scope.

**Repair**: genuine hygienic typed lowering or evaluator/checker interfaces that accept a pre-evaluated/pre-typed first argument without constructing named source variables or reusing real source IDs. Respect single evaluation and original scope for other args, propagate first parameter expected type where possible, retain actual source metadata. Test direct/pipe equivalence, adversarial user names, all applicable builtins/user/pure functions, context callbacks, holes on both sides, inspect/patch under original revision; no hidden syntactic reserved-prefix workaround unless justified and reviewed.

### F02 — Format/reparse changes programs, Unicode escapes (HIGH; reproduced)

`src/core/format.ts` fmtExpr PipeExpr, UnaryExpr, FieldAccess, TextLit. Formatter omits required pipeline parentheses under other expressions. Independent probes:
- `(1 |> id()) + 2` checked valid, state 3; format yields `(1 |> id() + 2)`, recheck invalid.
- `(1 |> box()).v` checked valid, state 1; format yields `1 |> box().v`, recheck invalid.
- `-(1 |> add1())`, `add1(x)=x+1`: state -2 before format, **0** after format/reparse. Silent value change.
- A valid string containing `\u0008` or `\u000c` formats to JSON-style `\b` or `\f` which the lexer rejects.

**Repair** precedence-aware formatter or conservative parentheses, all contexts incl nested expressions, conditional, arguments, list/record fields and unary; maintain escaped text grammar (support or consistently encode backspace/formfeed). Add cross-product AST/source roundtrip tests and independent result equivalence. Preserve canonical formatting policy and local edit source fidelity. Grammar exporter should be checked against actual parser, not substring search only (current GBNF may still admit unsupported structures/capability pipe target; grammar syntax versus semantic checks distinction must be explicit). No claim of GBNF engine conformance without a real compatible engine.

### F03 — PureLibrary boundary violates finite typed, immutable and bounded values (HIGH; reproduced)

`src/core/eval.ts` invokePureLibFn around 243–266 checks only top-level number/string/list length; returns nested records/lists, types, getters, mutable objects and alloc accounting unchecked. A declared bool library returning numeric 1 silently produced an else-branch result instead of a contract violation. More importantly, **stock standard libraries themselves** produce bad values; these are not merely a malicious extension concern:
- `gfx.mat_rotate(1e308).a != gfx.mat_rotate(1e308).a` returns successful state true (nested NaN leaks from trig).
- `gfx.mat_scale(1e308,1) |> gfx.mat_mul(gfx.mat_scale(1e308,1)) |> gfx.apply_pt({x:1,y:0})`, then inspect x > 0 in a helper, returns successful state 1 although intermediates overflowed.
- `rand.int(42,-1e308,1e308)` produces successful plan with nested non-finite value represented by JSON.stringify as null (seed 1831565855). State exporter in `src/core/data.ts` returns numeric values without checking finite. This directly breaks the kernel value/JSON contract; nonfinite results must fail even if later discarded/compared or serialized.
- Static accounting issue: `text.join` constructs full result before checking output size; fuel charged only by item count, ignoring total bytes and separator expansion; `text.split` materialises prior to cap check; `text.parse_num_or` scans input with constant fuel. `gfx.bezier_pts` creates steps+1 points before result list cap, and gfx turtle/Bezier allocate per-record but charge only outer container. Several constant record constructors don't charge allocation. `rand` seed/range accepts unsafe integers; music step/interval funcs accept fractional steps, scale wrap hardcodes 12 regardless tuning context (clarify legitimate 12-only helper vs explicit octave divisions). These latter observations are source findings rather than independently profiled costs.

**Repair**: trusted host-installed JS pure-library implementations remain part of the TCB; do not pretend to sandbox arbitrary native plugin JS. But enforce declared return type and recursively validate/snapshot plain immutable data with finite numbers, bounded nesting/list/record/text, action exclusion, no getters/prototype/cycles and proportional incremental budget. Meter output and work, preflight output length before materialising, validate metering increments (finite nonnegative integer, no subtraction/NaN bypass), avoid double charging without accounting, ensure state/export rejects all nonfinite values as defense-in-depth. Apply explicit safe-integer, numeric-domain and resource rules to built-in library algorithms (matrix, PRNG, music, time, text). Use existing shared data validator where practical. Test low caps, invalid registered return values, stock overflow swallowed by comparison, failed plans with no emitted effects, large/duplicate shared structures, and actual library shape/limits. Reject unsupported extreme numerical inputs or safely handle them; no silent coercion/clamping to null. Maintain host boundary invariants. Document trusted contract and limits.

### F04 — Cross-media exhibit is not actually driven by one transformed pattern (HIGH; reproduced)

`examples/exhibit_cross_media.simon` uses pat only for geometry in idx_to_cmd; step_event receives indices and config without pat. Independent run on checked program: when only rotate_k=2, reverse_pat=true are changed (other config unchanged), geometry changed, **music and animation were byte-for-byte identical**. With hits=0 there were no segments but **8 tones**. Builder's test changed rotate, reverse, invert pitch AND tuning simultaneously, so notDeepEqual tones was a confounded oracle. Keyframes and tones do share rational timestamps, which is valuable.

`exhibit/demo.ts` has a second hardcoded source variant, and browser code never consumes keyframes to render animation; only static SVG and Web Audio scheduling. Repeated clicks create new AudioContexts with no cancellation/cleanup. Actual animation playback is unimplemented.

**Repair**: genuinely derive finite visual, musical and animated outputs from the same transformed timed pattern. Give music explicit onset/rest/step policy and tuning, visual/animation deliberate mapping; change only one pattern parameter and assert appropriate outputs change across media and alignment invariants (exact rational clock, zero-hit valid policy, no float drift at planning). Use one authoritative .simon source bundled into demo reproducibly, not duplicate manually maintained source. Implement actual bounded browser animation from keyframes on the same playback clock; user-initiated audio, single active session, cleanup, cancellation and repeated-click behavior. Verify browser real rendering/playback lifecycle using a compatible environment; provide evidence/plan oracle, not just static SVG. Do not claim heard or seen until observed. No change to kernel authority for real-time rendering.

### F05 — SVG output does not enforce attribute safety (HIGH; reproduced safely)

`src/host/exhibit-capabilities.ts` accepts arbitrary color text of length <=16 and interpolates it into SVG XML attributes; `demo.ts` uses innerHTML. A harmless probe color `a" b="c` passed check, plan, run and rendered `stroke="a" b="c"` (an unauthorized extra attribute). Source language must not control arbitrary markup.

**Repair**: define and independently validate restricted color representation (e.g. strict #rrggbb contract; use host validation before effects where applicable), or safe XML escaping / DOM attribute serialization plus allowlist, validate both line and animation colors. Never use unchecked raw markup. Negative tests with harmless quotes/angle brackets and unsupported colors, ensure renderer emits only intended elements/attributes, preserve zero untrusted effects before complete admission. Host policy must remain independent of checker, not dependent solely on trusted gfx.hsl_hex output.

## Remaining scope and size decision

Foundation work was delivered; **the separate Simon-P delta is still outstanding**. No native expression-bodied fn, range literal, rational suffix, @ timed-segment experiment, hold constructor or comparative ablation appears here. That's acceptable as staging, but not mission completion. After repairing foundation and establishing exact timed segments, execute [SIMON-P syntax experiment delta](https://github.com/matthewjameswatkins1978-cyber/simon/blob/06430bf71353129cc93f22ce1e7fabd092fb5f59/docs/SIMON-004-SIMON-P-SYNTAX-DELTA.md), keeping explicit time.rat and hold baseline, and preserve division. Record any failed candidates/deferrals honestly. Live model trials remain PENDING_MODEL_ACCESS; no paid calls permitted unless Matthew explicitly authorizes cost. No data proving syntax superiority yet.

Bundle delta reproduced:
- runtime 18,490 B gzip; runtime-host 20,023 B (23 B above 20,000 target); core-host 23,014 B (+3,252 B, approximately +16.5%); practical tree-shaken check/plan/run 19,494 B; full batteries 25,002 B; all-stdlib 4,988 B.
- Recommendation: prioritize correctness, then isolate optional sequence/domain functions when that preserves semantics and discoverability. Don't contort the implementation for an arbitrary 23-byte shortfall. Separate minimal deployable runtime-host (<20 KB decimal target) from optional richer tooling (full core-host 23 KB is an acceptable proposed exception, **not yet approved by Matthew**). Do not move generic rotate/interleave/cycle to current monomorphic PureLibrary blindly; test type-preserving abstractions, compatibility and actual size wins. Re-measure after security changes, present evidence and seek owner decision on meaningful budget trade-off. Maintain zero runtime deps and MIT provenance.

## Repair order / acceptance

1. F01–F03 first: typed hygienic native syntax and deterministic value/resource invariants. Add targeted regression cases, rerun build/full tests and reproduce old probes with expected results.
2. F04–F05: coherent transformed cross-media runtime, safe renderer, keyframe/audio lifecycle and single canonical source. Demonstrate independent transformation oracle without changing tuning/pitch or other confounders. Include visible animation evidence and safe browser check.
3. Re-measure minimal and full exports, grammar/tooling and document limitations/remaining status; plan Simon-P delta as staged experiments after repaired foundation. No paid LLM calls, no release/merge before independent review and owner budget exception decision.
4. Work on the same dedicated implementation branch from inspected HEAD, not main or research branches. Push logical repair commits, tests, artifacts and receipt with exact SHA, reproducer evidence, disposition on all F01–F05, phase progression, model access and size figures. Lucy reviews changed surface only plus affected integration gates. Retain all prior receipts, research and provenance.

**Do not treat 59 passing tests as a sufficient approval.** The independent probes found behavior that contradicts the original semantic and showcase contract. Fix these focused defects instead of abandoning an otherwise promising implementation.
