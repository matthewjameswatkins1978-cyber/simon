# SIMON-LOGIC-006 — Receipt

**RESULT:** Independent prototype and acceptance oracle for closed variant types, exhaustive
match, `Option<T>`/`Outcome<T>`, typed-hole conformance, and native module interfaces/linking
delivered in `research/logic/round6/`. **72/72 fixtures pass, 400/400 independent property-oracle
cases pass, 18/18 formatter roundtrip/idempotence checks pass, 8/8 pinned baseline probes pass,
0 harness errors; strict exit 0.** Pinned production baseline
**`641045cc3490e73ce25e8943ee4b017360be93cf`** does not implement variants/match/native
modules/Option — new-feature results are explicitly prototype/oracle only, **no production SUT
pass claim**. Previous rounds preserved; no production edits, merges, other worktree writes,
paid calls, downloads or new dependencies.

**Parent research commit:** `1fe4baa8361f90692bad7e0241451dce5c524897`
**Pinned production baseline SHA:** `641045cc3490e73ce25e8943ee4b017360be93cf`
**Roadmap reference:** `ace6696646a4d78a4f3d37df81d49a4af6ace2ef:docs/SIMON-0.1-ROADMAP.md`
**Round 6 commit:** HEAD of `research/logic` at push (reported with final message; all new work
under `research/logic/round6/`).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round6/run.mjs
node research/logic/round6/run.mjs --strict
```

Observed runtime 343.9 ms single Node v24.19.0 run (includes temp baseline bundle load +
tokenizer import; indicative). Strict/non-strict exit 0.

## Measured results

| Check family | Total | Passed | Failed |
|---|---:|---:|---:|
| Prototype fixtures | **72** | **72** | **0** |
| Independent property oracle (nested variants + nested Option) | **400** | **400** | **0** |
| Formatter roundtrip/idempotence (valid non-pinned fixtures/modules) | **18** | **18** | **0** |
| Pinned 641045c baseline probes | **8** | **8** | **0** |
| Harness errors | — | **0** | — |

Fixture feature counts: variants/constructors 13, exhaustive match/patterns 16, Option/Outcome 7,
typed holes 10, module interfaces/linking 23, resource costs 3.

## Pinned baseline probes (641045c)

- Existing typed holes return type `num` and record fields `num`/`text`: pass.
- Existing `patchNode` hole repair and canonical formatter reparse/idempotence: pass.
- New features absent: variant decl (`UNEXPECTED_CHAR`), `match` (`UNEXPECTED_TOKEN`),
  `module`/`import`/`export` (`EXPECTED_DECL`), `Option<num>` (`UNEXPECTED_TOKEN`) — recorded
  `NOT_IMPLEMENTED_AT_PINNED_BASELINE`, not counted as failures.
- Baseline `describe()` reference context 3,618 chars / 1,216 o200k / 1,210 cl100k tokens.

## Prototype/oracle evidence highlights

- Closed variants: expected-type constructor resolution, imported variant identity, ambiguity
  diagnostic, recursive variants rejected, duplicate constructor/field rejection, missing/extra/
  wrong payload field diagnostics.
- Exhaustive match: nested pattern coverage with missing witnesses, duplicate/unreachable cases,
  unknown tag/field, duplicate binding, non-variant scrutinee, branch mismatch; 400/400
  independent finite-shape oracle agreement.
- Option/Outcome built-ins Some/None, Ok/Err incl nested Option; missing type context; user
  generics rejected (`USER_GENERICS_UNSUPPORTED`).
- Typed holes: expected type propagation into match arms (annotation or inferred from other arm),
  constructor/list/record fields, imported function arguments, Option payload; exact spans;
  `patchHole` single-module and cross-module repair evaluates expected values; scrutinee-hole
  `unknown` documented.
- Modules: explicit export/private-by-default, qualified imports, `PRIVATE_SYMBOL` /
  `SYMBOL_NOT_IMPORTED` / `MODULE_EXPORT_NOT_FOUND`, cycle/self-cycle `MODULE_CYCLE`, URL/path
  import `REMOTE_IMPORT_FORBIDDEN`, content digests and hash pin match/mismatch
  `MODULE_HASH_MISMATCH`, private types in exported signatures `PRIVATE_TYPE_IN_SIGNATURE`,
  limit checks `MODULE_LIMIT_EXCEEDED`, transitive capability/effect accounting with granted
  flags, recursion forbidden across module functions.
- Resources/format/docs: representative variant+match test fuel 21 / allocations 2 / depth 2;
  `FUEL_EXHAUSTED` and `ALLOCATION_LIMIT` caps verified; formatter roundtrip 18/18; GBNF prototype
  22 lines/1,500 chars; feature describe add 168 o200k / 164 cl100k tokens.
- Portable fixtures written: `research/logic/round6/fixtures/variant-module-fixtures.json`.

## Limitations

- All new-feature passes are independent prototype/oracle only; no production SUT implemented
  variants/modules at pinned 641045c. No SUT pass claim.
- Provisional syntax/design input for LIBRARY-002/LANGUAGE-001, not frozen; no user generics,
  recursive variants, literal patterns, guards, or or-patterns; pattern subset
  constructors/destructuring/bindings/wildcard.
- Offline in-memory module resolver only; no filesystem/network/registry/semver solver,
  incremental linking, or prototype host-effect execution (capabilities accounted only).
- GBNF text not externally validated; formatter covers prototype subset; canonical module hash
  policy (exact vs formatted source) remains an open decision.
- No live model/human trials; model accuracy `NOT_MEASURED`.

## Coordination and handoff

- Published on existing `research/logic` branch; previous rounds untouched; no production/other
  worktree edits. Recommendations and stable diagnostic code list in `RECOMMENDATIONS.md`.
- Recommend independent implementation by Antigravity with deliberate syntax/diagnostic alignment
  with Lucy, then re-run portable fixtures against production; do not treat this reference model
  as SUT acceptance evidence.
