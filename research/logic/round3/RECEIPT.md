# SIMON-LOGIC-003 — Receipt

**RESULT:** Independent executable Simon-P acceptance oracle delivered in
`research/logic/round3/`. Tested pinned available SUT
`a470c61c83a75af0ee17cce4e0e03974058cca86`: **39 pass, 9 fail, 35 NOT_IMPLEMENTED** across 83
actual fixtures; baseline patch/revision protocol **2/2**; Round 2 55 proposal fixtures
preserved verbatim with **10/10** matched-pair descriptors preserved and actual execution
**7 pass / 0 fail / 48 NOT_IMPLEMENTED**; held-out tasks **19/19 independently validated,
19 NOT_IMPLEMENTED at SUT**; harness exceptions **0**. Simon-P feature probes all fail at
pinned SUT (`UNEXPECTED_TOKEN` / `UNKNOWN_FUNCTION` / `UNEXPECTED_CHAR`), so missing
implementation is distinguished from failure. **Model accuracy NOT_MEASURED** (no model/API
calls). No paid compute, new dependencies, or edits outside this lane.

**Tested implementation SHA:** `a470c61c83a75af0ee17cce4e0e03974058cca86`
**Research branch:** `research/logic` (worktree `F:\Projects\simon-research-logic`),
parent Round 2 `f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb`; all new work is under
`research/logic/round3/` only.

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round3/run.mjs            # writes round3/results.json + fixtures/heldout-tasks.json
node research/logic/round3/run.mjs --strict   # exits 1 while actual failures remain
```

`run.mjs` extracts the pinned commit via `git archive` to the OS temp directory, bundles
`src/index.ts` + `src/stdlib/index.ts` with local esbuild (no install/download;
`--sha`/`--bundle`/`SIMON_PINNED_BUNDLE` override), and imports it only as SUT. The oracle
imports no Simon code.

## Actual counts (from `results.json`)

| Check family | Total | Pass | Fail | Not implemented |
|---|---:|---:|---:|---:|
| Actual fixtures (formatter, Unicode, resources, patches, shadowing, holes, precedence, exact-time) | **83** | **39** | **9** | **35** |
| Patch/revision protocol checks | **2** | **2** | **0** | — |
| Round 2 proposal fixtures (adapted to actual checks) | **55** | **7** | **0** | **48** |
| Round 2 matched-pair descriptors preserved | **10** | **10** | — | — |
| Round 2 matched-pair actual equality | **0** | — | — | **10 pairs blocked by new syntax** |
| Held-out tasks independent validation | **19** | **19** | **0** | — |
| Held-out tasks SUT validation | **19** | **0** | **0** | **19** |
| Harness exceptions | **0** | — | — | — |

Coverage: formatter_identity 8/11 pass (3 NI); malformed_unicode 12/21 pass (9 fail);
resource_limits 13/16 pass (3 NI); stale_patches fixtures 3/6 pass (3 NI) + 2/2 protocol;
shadowing 2/9 pass (7 NI); typed_holes 0/6 pass (6 NI); precedence 1/11 pass (10 NI);
exact_time_patterns 2/5 pass (3 NI). Runtime observed 68.4 ms (single Node v24.19.0 run).

## Confirmed actual failures at a470c61 (9, all Stage 0)

- Short lone surrogate escapes accepted: `\uD800`, `\uDC00`, `\uD800A`, `A\uDC00` (expected
  `INVALID_ESCAPE`).
- Literal source unpaired high/low surrogates accepted.
- State, event-payload, and capability-argument text boundaries accept unpaired surrogates
  and plan successfully.
- Passing guards: brace surrogate rejection, paired short escapes, scalar escape, raw astral
  text, control escape formatting, NUL, malformed escape rejection, astral spans.

## Simon-P implementation status at pinned SUT

All six feature probes invalid: `expression_body`/`range`/`rational_literal`
(`UNEXPECTED_TOKEN`), `explicit_rat`/`explicit_hold` (`UNKNOWN_FUNCTION`), `timed_at`
(`UNEXPECTED_CHAR`). 35 fixtures and 48 proposal cases are therefore NOT_IMPLEMENTED, not
failures. Once Antigravity publishes a Simon-P commit, run:

```powershell
node research/logic/round3/run.mjs --sha <simon-005-sha> --strict --out <temp-result.json>
```

## Preserved Round 2 answers

Round 2 `lib/proposal.mjs`, `lib/oracle.mjs`, `run.mjs`, and fixture JSON files were not
edited; SHA-256 provenance matches preflight and is stored in
`results.json.round2Provenance`. All 55 `expected`/`semantic` fields and notes retain their
Round 2 values; matched-pair descriptors remain 10/10.

## Held-out AI tasks

`research/logic/round3/fixtures/heldout-tasks.json` contains 19 held-out tasks (expression
bodies, ranges, rationals, `@`, precedence, shadowing, exact-time patterns, syntax repair)
with independent oracle descriptors. All 19 validated model-free; SUT validation is deferred
until the features exist. **No model calls were made; model accuracy remains NOT_MEASURED.**

## Limitations

- No `npm install`/`npm test`/`npm run bench`, CLI, browser/exhibit or packaging runs; SUT is
  bundled core+stdlib via `git archive` and local esbuild.
- Feature gating is coarse: a partially implemented feature whose probe is not yet `valid`
  is reported NOT_IMPLEMENTED, with observed diagnostic codes in `results.json.featureProbes`.
- Acceptance diagnostic labels for the 55 proposal cases follow the Round 2 proposal policy
  contract; any intentional renaming requires coordinated contract/fixture update with Lucy.
- No BPE/token, latency, first-pass or repair claims; no model trials, no paid compute.

## Continuity and handoff

- Lantern Keeper: not written (no verified write authority in this session); committed GitHub
  receipt is the durable fallback.
- Handoff to Lucy/Antigravity: Stage 0 Unicode closure first; then implement Simon-P against
  the `--sha <commit> --strict` gate. Keep baseline spine green and use held-out tasks only on
  authorised endpoints. No merge to main; research branch history preserved.
