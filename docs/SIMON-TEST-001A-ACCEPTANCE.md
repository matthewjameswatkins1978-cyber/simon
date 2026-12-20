# SIMON-TEST-001A — scoped acceptance (2026-12-18)

Reviewed receipt HEAD 87a2f9ed02361f3baacf36efdf3b4572a53e0e00, implementation 1ae22528800b4f3544e81534258e93a274deb2ef.

Independent Windows rerun: npm test 200/200, exit 0; creative_suite seed 42 5/5, 34 ms. Original F05/F06 repairs accepted within tested scope: unknown declarative invariant and nonpositive trials refused, safe-integer enumeration and explicit completion statuses, bounded execution, full replay trace comparison. R3/R5 figures inherited from receipt (R5 reference only).

SCOPED PASS to SIMON-ERGONOMICS-001, with mandatory Stage 0 closure before relying on the testing package as an oracle. Independent probes of the actual built runner revealed:
- F07: runTestSuite({name:"empty", context}) reports passed 0/0. Require non-vacuous suite success; incomplete/untested suites must not pass.
- F08: for source 'on init(e: { x: num }) -> list<action> = []', event init, payload {x:0}, expect {kind:"equals",value:{}} incorrectly passes; expect [] correctly passes. deepEqual must discriminate arrays from records recursively.
- F09: same case with expect {kind:"unknown"} throws reading undefined.ok; cases:{} throws object is not iterable. Validate declarative suite/expectation/step shapes and kinds before execution; malformed JSON produces invalid_spec, not crash or pass. Preserve trusted callback boundary.

These are localized optional testing defects, not evidence of a changed checked runtime. Do not launch a broad test redesign. Fix with explicit negative controls in Stage 0 of next commission. Maintain resource limits and truthful reporting. No main merge, release, or production parallel/cache execution authorised. Next: ergonomics (consistent named arguments and safe Option/Outcome compositional helpers) followed by separate COMPUTE-001 spike; preserve explicit authority and deterministic plan semantics. No live AI performance measurement yet.