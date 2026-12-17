# SIMON-LOGIC-003 — Experiments

## Environment and reproduction

- Worktree: `F:\Projects\simon-research-logic`, branch `research/logic`, parent Round 2
  commit `f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb` (Round 3 adds only `research/logic/round3/`).
- Contract sources read (not modified): SIMON-005 packet at
  `d6f92137cc1a67c7ed0158e208ed611c2508c0e4:docs/SIMON-005-PATTERN-LANGUAGE-PACKET.md`,
  syntax delta base `9a8b2b691576fe2292d0befe44b431bda87f0a1c`, Round 2 research commit
  `f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb`.
- System under test (SUT): pinned available repaired-foundation commit
  `a470c61c83a75af0ee17cce4e0e03974058cca86`, extracted with `git archive` to the OS temp
  directory and bundled with local esbuild (`../simon/node_modules/.bin/esbuild.cmd`; no
  install/download). `src/index.ts` and `src/stdlib/index.ts` are bundled so std.time
  fixtures use the real pure library.
- Node observed: v24.19.0, Windows / PowerShell 7. No network, no model/API calls, no new
  packages, no writes outside `research/logic/round3/` (temp extraction is outside repo).
- Commands:

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round3/run.mjs
node research/logic/round3/run.mjs --strict --out "$env:TEMP\round3-strict.json"
```

Outputs: `research/logic/round3/results.json`,
`research/logic/round3/fixtures/heldout-tasks.json`.

Observed single-run runtime: **68.4 ms** (Node v24.19.0, indicative only; deterministic
counts below are the primary evidence). Non-strict exits **0**; `--strict` exits **1** at
pinned SUT because 9 actual Stage 0 malformed-Unicode/boundary checks fail.

## Feature probes at pinned SUT

| Probe | Implemented | Observed status | Observed codes |
|---|---|---|---|
| `expression_body` | false | invalid | `UNEXPECTED_TOKEN` |
| `range` | false | invalid | `UNEXPECTED_TOKEN` |
| `rational_literal` | false | invalid | `UNEXPECTED_TOKEN` |
| `explicit_rat` | false | invalid | `UNKNOWN_FUNCTION` |
| `explicit_hold` | false | invalid | `UNKNOWN_FUNCTION` |
| `timed_at` | false | invalid | `UNEXPECTED_CHAR` |

Conclusion: `a470c61` implements none of the new Simon-P surface syntax or `rat`/`hold`
authoritative operations yet; all Simon-P fixtures are `NOT_IMPLEMENTED`, not failures.

## Actual fixture counts (from `results.json`)

| Fixture family | Checks | Pass | Fail | Not implemented |
|---|---:|---:|---:|---:|
| `formatter_identity` | 11 | 8 | 0 | 3 |
| `malformed_unicode` | 21 | 12 | 9 | 0 |
| `resource_limits` | 16 | 13 | 0 | 3 |
| `stale_patches` (fixtures) | 6 | 3 | 0 | 3 |
| `shadowing` | 9 | 2 | 0 | 7 |
| `typed_holes` | 6 | 0 | 0 | 6 |
| `precedence` | 11 | 1 | 0 | 10 |
| `exact_time_patterns` | 5 | 2 | 0 | 3 |
| **Actual fixtures total** | **83** | **39** | **9** | **35** |

Additional baseline patch/revision protocol checks: **2/2 pass** (format revision identity
and source/AST/semantic level separation). Harness exceptions: **0**.

### Actual failures at a470c61 (9, all Stage 0 Unicode policy)

1. `uni3-short-lone-high` — `"\uD800"` expected invalid `INVALID_ESCAPE`, actual valid.
2. `uni3-short-lone-low` — `"\uDC00"` expected invalid, actual valid.
3. `uni3-short-high-nonlow` — `"\uD800A"` expected invalid, actual valid.
4. `uni3-short-low-after-text` — `"A\uDC00"` expected invalid, actual valid.
5. `uni3-literal-lone-high` — raw unpaired high surrogate in source string expected invalid, actual valid.
6. `uni3-literal-lone-low` — raw unpaired low surrogate in source string expected invalid, actual valid.
7. `uni3-boundary-state-lone-high` — state input text with lone surrogate expected plan error, actual ok.
8. `uni3-boundary-event-lone-low` — event payload text with lone surrogate expected plan error, actual ok.
9. `uni3-boundary-capability-arg` — capability text argument with lone surrogate expected plan error, actual ok.

Passing Unicode guards at a470c61 include brace surrogate rejection (`\u{D800}`, `\u{DFFF}`),
paired short escapes (`\uD83C\uDFB5`), scalar brace escape (`\u{1F3B5}`), literal astral
characters, control escape formatting (`\u0008\u000c`), NUL, malformed escapes, and astral
span inspection.

### Passing baseline spine at a470c61

- 8/8 baseline format AST/value/idempotence probes (all Round 2 F02 silent-change contexts).
- 13/13 implemented resource-limit checks including source size, nesting, AST size, range
  expansion cap `2001` rejection and `2000` boundary success, repeat cap, fuel, allocation,
  call depth, action count, state bytes, string length, and `std.time` overflow.
- 3/3 baseline stale-patch/patch protocol checks (comment-preserving patch, stale wrong
  revision, format revision, level separation).
- 2/2 baseline shadowing checks (`range` fn/let reserved names).
- 1/1 baseline precision control (`2 * 1/4` = 0.5) and 2/2 exact-time std.time baseline
  checks (half-open windows, exact ticks, inexact tick rejection, overflow rejection).

## Round 2 proposal preservation and actual adaptation

- Round 2 proposal fixtures imported read-only: **55**.
- Round 2 expected/semantic answers preserved verbatim in `results.json` and by source hash
  (see `results.json.round2Provenance`; matches preflight hashes of `round2/lib/proposal.mjs`,
  `oracle.mjs`, `run.mjs`, and fixture JSON files).
- Matched-pair descriptors preserved: **10/10**.
- Actual SUT execution: **7 PASS, 0 FAIL, 48 NOT_IMPLEMENTED**.
  - Passing baseline controls: brace control, range baseline, descending/empty range baselines,
    `1/4` division, `1 / 4` division, `0.25` decimal.
  - New-syntax proposal fixtures (expression bodies, ranges, rational literals, `rat`/`hold`,
    `@`, combined motif) are gated by feature probes and reported `NOT_IMPLEMENTED`.
  - Actual matched-pair equality comparisons: 0 executed because every pair includes at least
    one not-yet-implemented syntax member; all 10 descriptors remain preserved for when the
    implementation is available.

## Held-out tasks

- Prepared held-out tasks: **19** (split `heldout`) covering expression-body holes/repair,
  range holes/repair, rational holes/repair, timed duration hole, dropped `r`, non-positive
  duration, chained timing, boolean-parenthesis repair, range chaining/three-dots/unsafe
  bound, zero-denominator/malformed suffix/unary rational, precedence timed-value hole,
  exact-time variation/onset prediction, and shadowing repair.
- Independent model-free validation: **19/19 pass** (task structure, proposal policy codes,
  independent oracle descriptors).
- SUT validation: **0 PASS, 0 FAIL, 19 NOT_IMPLEMENTED** (required Simon-P features absent at
  pinned SUT; validation deferred without being counted as failure).
- **Model accuracy: NOT_MEASURED.** No live/paid model or API was called; no token, latency,
  first-pass or repair claims are made.
