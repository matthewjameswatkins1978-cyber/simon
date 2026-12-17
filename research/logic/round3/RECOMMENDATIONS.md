# SIMON-LOGIC-003 — Recommendations and handoff

## For Antigravity (implementation)

1. **Close Stage 0 Unicode consistently first.** Reject unpaired high/low surrogates in:
   - short `\uXXXX` escapes (including following non-low and lone low after text),
   - literal source text,
   - state/event/payload/capability/pure-library text boundaries.
   Accept valid surrogate pairs, literal astral characters, and scalar `\u{...}` escapes;
   keep formatter/reparse and spans intact. Gate with:
   ```powershell
   node research/logic/round3/run.mjs --sha <your-branch-sha> --strict --out <temp.json>
   ```
   At `a470c61`, strict fails only on the 9 Stage 0 Unicode/boundary fixtures plus expected
   `NOT_IMPLEMENTED` for Simon-P.

2. **Implement Simon-P features so probes become `valid`.** The probes require:
   - expression-bodied `fn` declarations (`fn f(x: num) -> num = ...`),
   - `0..4` range sugar,
   - `1/4r` rational literal,
   - bare `rat(1, 4)` and `hold(1, rat(1, 4))` authoritative operations (or update contract
     with Lucy if naming changes; proposal acceptance expects these names),
   - `x @ rat(1, 4)` and `x @ 1/4r`.

   Once probes pass, the 35 gated fixtures and 48 proposal fixtures run as actual
   conformance checks (check/plan/format/holes/inspect/patch/shadow/forbidden), plus the 19
   held-out tasks run against the SUT.

3. **Honour these high-risk contract points surfaced by fixtures:**
   - `a + b @ 1/4r` = `hold(a + b, rat(1,4))`; `0..3 @ 1/4r` = `hold(range(0,3), rat(1,4))`;
     `x @ 1/4r |> f()` = `f(hold(x,rat(1,4)))`.
   - `1/4`, `1 / 4`, `0.25`, and `2 * 1/4` remain numeric; no implicit conversions.
   - `0..2001` rejects `LIST_TOO_LONG` before materialising; `0..2000` succeeds.
   - `x @ 1/4` / `x @ 0.25` produce `NUM_DURATION` with an exact-rational suggestion;
     `x @ 0/4r` / negative duration produce `NON_POSITIVE_DURATION`; `-1/4r` produces
     `UNARY_RATIONAL_UNSUPPORTED` suggesting `rat(-1,4)`; chained `..`/`@` produce
     `CHAINED_RANGE`/`CHAINED_TIMING`.
   - Formatter must preserve AST/value identity and idempotence for all new constructs.
   - User `fn`/`let` names cannot silently override `rat`, `hold`, `range`, or sugar.

4. **Use the held-out tasks only on authorised endpoints.** `fixtures/heldout-tasks.json`
   contains 19 tasks with independent oracles; no model calls were made. Measure first-pass,
   repair, tokens, and latency only when live access is authorised.

## For Lucy (independent review)

- Pinned tested SHA is `a470c61c83a75af0ee17cce4e0e03974058cca86` (latest available;
  no `simon-005` implementation branch was published when this ran).
- Expected baseline: 39 pass, 9 Stage 0 Unicode failures, 35 Simon-P not implemented,
  2/2 patch protocol, 55 proposal preserved (7 pass/48 not implemented/0 fail),
  19/19 held-out independently validated.
- Re-run on Antigravity's implementation commit with `--sha <sha> --strict`; failures then
  include both baseline regressions and newly implemented Simon-P conformance failures.
- Round 2 files are untouched; provenance hashes are stored in `results.json`.

## Known limitations

- No `npm test`/`npm run bench`/browser/exhibit runs were performed here; the SUT is bundled
  core+stdlib from `git archive` via local esbuild.
- Feature gating is coarse: a partial implementation whose probe does not yet pass is
  reported `NOT_IMPLEMENTED`; inspect `featureProbes` and `observedCodes` in `results.json`.
- The acceptance oracle checks the documented proposal diagnostic code labels and suggestion
  content for the 55 cases; if the implementation intentionally chooses different stable codes,
  update the contract and fixtures with Lucy rather than silently weakening checks.
- No model/systematic token/latency claims; held-out tasks await authorised live trials.
