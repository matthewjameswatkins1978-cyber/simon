# SIMON-LOGIC-003 — Findings

## 1. Foundation closure is strong except the Unicode scalar contract

At `a470c61`, the baseline passing spine from Round 2 remains green in Round 3: all 8 format
AST/value/idempotence probes, all 13 implemented resource limits, baseline stale-patch and
revision protocol checks, reserved-name shadowing, precision controls, and std.time exact-time
baseline checks pass.

The only actual failures (9/83) are malformed Unicode / text-boundary gaps:

- Short `\uXXXX` escapes for lone high/low surrogates are accepted (`\uD800`, `\uDC00`),
  including high surrogate followed by a non-low code unit (`\uD800A`) and low surrogate after
  text (`A\uDC00`). Brace forms (`\u{D800}`, `\u{DFFF}`) are correctly rejected.
- Literal source strings containing unpaired JS surrogates are accepted.
- State, event payload, and capability-argument text boundaries accept unpaired surrogates
  and plan successfully.

This is broader than the single Round 2 `uni-lone-surrogate-short` failure because Round 3
expands the same stated contract across short escapes, literal source, and host boundaries.
Stage 0 should close all of these consistently; `--strict` is the gate.

## 2. Simon-P is not yet implemented at the pinned available commit

All six feature probes fail at `a470c61` with pre-implementation errors (`UNEXPECTED_TOKEN`
for expression body/range/rational, `UNKNOWN_FUNCTION` for `rat`/`hold`, `UNEXPECTED_CHAR`
for `@`). Therefore:

- 35 new Simon-P fixtures are `NOT_IMPLEMENTED`.
- 48/55 adapted Round 2 proposal fixtures are `NOT_IMPLEMENTED`; 7 baseline controls pass
  and 0 fail.
- 19/19 held-out tasks pass independent validation but their SUT validation is deferred
  (`NOT_IMPLEMENTED`).

This distinguishes missing implementation from conformance failure honestly and gives
Antigravity an executable acceptance gate for the `simon-005` branch.

## 3. Independent oracle behavior checked before implementation

The oracle expectations are plain JS/BigInt computations, not SUT round-trips. Notable
contract checks ready for the implementation:

- Expression bodies: brace↔`=` matched semantics, continuation after `=`/operator/before
  pipe, empty-body and before-operator diagnostics, holes/patches/format identity.
- Ranges: half-open `[start,end)` including descending/empty/space forms, additive binds
  tighter than `..`, `..` binds tighter than `@`, non-associativity, unsafe bounds, and
  expansion cap at 2001 vs 2000 boundary.
- Rationals: canonical normalisation (`2/8r`→{1,4}, `0/4r`→{0,1}), signed explicit
  denominators, no implicit num/rational conversion, malformed forms, unsafe components, and
  explicit time operations for exact addition/ticks/windows.
- `@`: closed `{ value, duration }` records, exact non-positive/zero-denominator rejection,
  dropped-`r` numeric duration diagnostic with exact-constructor suggestion, chained timing
  rejection, parenthesised Boolean value rule, no nested actions, and formatter identity.
- Shadowing: user `fn`/`let` declarations named `rat`, `hold`, `range` must either be rejected
  or not alter authoritative sugar/constructors; local bindings cannot change sugar results.
- Exact-time patterns: motif `[0@1/4r, 4@1/4r, 7@1/2r]`, reverse+rotate variation preserving
  value/duration pairs and total duration, thirds prefix onsets `[0,1/3,2/3,1]`, half-open
  windows, 3:4 tick alignment, and inexact tick rejection.

## 4. Preserved Round 2 evidence

Round 2 proposal expected answers and matched-pair descriptors are imported unchanged and
reported with hashes in `results.json.round2Provenance`. Round 2 files were not edited.
