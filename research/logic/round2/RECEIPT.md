# SIMON-LOGIC-002 — Receipt

**RESULT:** Independent bounded conformance oracle and fixture suite delivered for
SIMON-004 repair evidence. Pinned implementation tests **440/470 passed, 30 failed**;
revision/repair protocol **4/4 passed**; proposal-only policy/oracle **55/55 passed** with
**10/10** matched pairs equal; compact repair/held-out corpus validated **24/24**. No core
or shared files changed; no model/API calls; live model accuracy remains
**NOT_MEASURED**.

**Tested implementation SHA (pinned, inspected via git archive only):**
`cd758327052e43ca1e51fd3f4ccf82c36b9495c0`
**Research branch:** `research/logic` (worktree `F:\Projects\simon-research-logic`),
parent Round 1 `8b004f729cfde861f48eb45fae9def34bc5a9603`; all new work is under
`research/logic/round2/` only.

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round2/run.mjs            # writes round2/results.json + fixtures/*.json
node research/logic/round2/run.mjs --strict   # exits non-zero while pinned defects remain
```

`run.mjs` extracts the pinned commit to the OS temp directory via `git archive` and bundles
`src/index.ts` with local esbuild (no install/download; `ESBUILD_BIN` or
`SIMON_PINNED_BUNDLE` override). It never checks the pinned revision out over this branch
and imports no Simon code into the independent oracle.

## Actual counts (from `results.json`)

| Check family | Passed | Failed | Notes |
|---|---:|---:|---|
| Pinned fixtures | **440** | **30** | 470 total; 12 plan/AST/format/etc kinds (plan 398, format 46, ast 12, check 6, inspect 4, holes 4) |
| Revision/patch protocol | **4** | **0** | stale revision, format revision, comment patch, source/AST/semantic separation |
| **Executable pinned/protocol total** | **444** | **30** | 474 checks, 93.7% pass |
| Proposal policy fixtures | **55** | **0** | policy + independent semantic oracle; 55 total |
| Proposal matched pairs | **10** | **0** | semantic descriptors equal |
| Proposal new syntax accepted at pinned | **0** | — | expected: proposal-only syntax not implemented; 7 baseline controls valid, 48 invalid at pinned |
| Repair tasks validated | **12** | **0** | `fixtures/repair-tasks.json` |
| Held-out tasks validated | **12** | **0** | `fixtures/heldout-tasks.json` (different seed/constants) |
| **Corpus total** | **24** | **0** | oracle validation only; no model trials |
| Harness exceptions | **0** | — | `runtimeMs` 127.3 observed (single Node v24.19.0 run; indicative) |

Feature coverage of executable checks (`results.json`):
precedence 130/130 pass; pipeline_direct_equivalence 131/131; record_update 18/18;
lexical_scope 9/9; node_metadata 2/2; stale_revision 2/2; repair_identity 2/2;
F01_pipeline_hygiene 118/125 (7 fail); F02_format_reparse 21/41 (20 fail);
unicode 9/11 (2 fail); typed_hole 2/3 (1 fail).

## Confirmed pinned findings (experiments executed against cd7583)

1. **F01 synthetic pipeline binding / holes (7 F01 + 1 typed-hole fail):**
   adversarial authored `__pipe_K` collides at K=11 for `max`/`min` and K=12 for `clamp`
   (e.g. expected 99, actual 1/100); exact review probe returns 1 instead of 99; `inspect`
   reports piped LHS as `Ident` with synthetic scope; target args/holes leak `__pipe_*`;
   `?input |> id()` expected type is `unknown` instead of `num`. Non-adversarial pipeline
   equivalence (131/131) and controlled user-fn pipe pass.
2. **F02 formatter/reparse (20/41 fail):**
   12 recheck-invalid (missing parentheses around pipe in binary/field/bool contexts);
   8 AST-changing formats, **4 silent value changes**:
   `-(1 |> add1())` −2→0; `2 + (2 |> add1() |> sq())` 11→25;
   `-(2 |> add1() |> sq())` −9→1; `-(1 + 2 |> add1())` −4→−2. Passing/failing context
   matrix shows inconsistent parentheses policy.
3. **Unicode (2/11 fail):** `\u0008\u000c` plans correctly but formats to `\b\f` rejected
   by lexer (`INVALID_ESCAPE`); `\uD800` accepted while `\u{D800}` rejected (contract
   inconsistency).
4. **Verified passing spine:** 130/130 precedence/associativity, 131/131 direct↔pipe,
   12/12 golden AST, 18/18 record updates, 9/9 lexical scope, 4/4 stale-revision/repair
   protocol, and 2/2 ordinary metadata fixtures.

## Proposal-only syntax (analysis/fixtures, not implementation)

`lib/proposal.mjs` contains the proposed precedence table and 55 fixtures: expression
bodies, range, rational literals/`rat`, timed `@`/`hold`, matched pairs and malformed
variants. All 55 pass policy and independent semantic oracle; 10/10 matched pairs equal;
pinned accepts 0 new-syntax fixtures (19 valid new-syntax fixtures reject with syntax
errors; explicit `rat`/`hold` currently `UNKNOWN_FUNCTION`; 7 baseline controls pass).
Proposed diagnostic codes and policy decisions are in `RECOMMENDATIONS.md` and
`EXPERIMENTS.md`. This is specification/acceptance evidence only; Antigravity owns native
implementation.

## Limitations (honest)

- Did not run pinned `npm install`/`npm test`/`npm run bench`; harness bundles pinned core
  from `git archive` with an existing local esbuild. Full CLI/browser/exhibit/packaging
  gates are outside this experiment.
- Fixture language subset is first-order numeric/boolean/text/record expressions; it is
  explicit coverage, not exhaustive all-syntax verification.
- Proposal classifier is a focused lexical/ambiguity policy check, not a second full
  parser; matched-pair semantics are descriptors and independent reference helpers.
- No BPE token claims, no model accuracy, first-pass, repair or latency claims; no paid
  APIs or network used. Timing is single-machine indicative.
- Owner decisions needed: lone-surrogate policy (accept consistently or reject both
  escaped forms); `\b`/`\f` handling (lexer support or formatter emits `\u0008`/`\u000c`);
  `rat`/`hold` naming vs pinned `std.time` prefix.

## Analysis vs experiments

- **Executed experiments:** all 470 pinned fixtures, 4 patch-protocol checks, 55 proposal
  policy/oracle fixtures, 10 matched pairs, 24 corpus/held-out validations, and harness
  runtime.
- **Analysis/recommendations (not yet implemented or verified):** F01/F02 repair actions,
  proposal implementation staging, taking proposed diagnostic codes as acceptance, and
  using corpus tasks for authorised model trials.

## Continuity and handoff

- **Lantern Keeper:** not written; no verified write authority/dual-write permission in
  this session. This committed GitHub receipt is the durable fallback. No dual writes.
- **Handoff to Lucy/Antigravity:** priority 1 is removing synthetic pipeline
  bindings/reused LHS IDs and propagating LHS expected types; priority 2 is precedence-aware
  or conservative pipe parenthesisation plus canonical format idempotence/AST preservation
  and the `\b`/`\f` lone-surrogate consistency decision. Run
  `node research/logic/round2/run.mjs --strict` as the regression gate. Keep the passing
  spine (precedence, direct↔pipe, record updates, lexical scope, stale revision protocol)
  green. Proposal fixtures are ready for Simon-P implementation acceptance; corpus and
  held-out tasks are ready for authorised small-model repair trials.
- No merge into main; Round 1 files and history preserved; Lucy retains independent review.
