# SIMON-LOGIC-006 — Experiments

## Environment and commands

- Worktree `F:\Projects\simon-research-logic`, branch `research/logic`, parent Round 5 commit
  `1fe4baa8361f90692bad7e0241451dce5c524897`. New work confined to `research/logic/round6/`;
  previous rounds untouched (`git restore` used only for an accidental round3 results rewrite).
- Pinned baseline `641045cc3490e73ce25e8943ee4b017360be93cf` extracted with `git archive` to
  OS temp and bundled with local esbuild; no checkout over research branch.
- Commands:

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round6/run.mjs
node research/logic/round6/run.mjs --strict
```

Observed runtime 343.9 ms single Node v24.19.0 run (includes baseline bundle build/load and local
gpt-tokenizer import; indicative only). Non-strict and strict exit 0. No model/paid/network calls.

## Independence and SUT distinction

- `lib/checker.mjs`, `lib/eval.mjs`, `lib/syntax.mjs` are original independent research code;
  no production Simon imports. No SUT success claimed for variants/modules/typed-hole extension.
- `run.mjs` loads pinned `641045c` baseline and probes actual behavior:
  - 8 baseline checks pass: existing typed hole return type (`num`), record field hole types
    (`num`/`text`), `patchNode` hole repair, canonical formatter reparse/idempotence.
  - New feature probes observe baseline invalid/absent: variant decl `UNEXPECTED_CHAR`, match
    `UNEXPECTED_TOKEN`, module/import/export `EXPECTED_DECL` series, `Option<num>`
    `UNEXPECTED_TOKEN`. Recorded as `NOT_IMPLEMENTED_AT_PINNED_BASELINE`, not failures.

## Fixture results — 72/72 pass

| Feature | Fixtures | Coverage highlights |
|---|---:|---|
| `variants_constructors` | 13 | closed declaration/constructors, aliases, imported identity, expected-type disambiguation, ambiguous tag, missing/extra/wrong fields, recursive type rejection, duplicates |
| `exhaustive_match` | 16 | non-exhaustive missing/witness, nested missing, duplicate/unreachable arms, unknown ctor/field, duplicate pattern field/binding, non-variant scrutinee, branch mismatch, rename/nullary |
| `option_outcome` | 7 | Some/None, Ok/Err, nested Option exhaustive/non-exhaustive, missing type context, missing Err, user generics rejected |
| `typed_holes` | 10 | match arm expected type, constructor/list/record fields, imported function arg type, Option Some payload, spans+patch single/cross-module, scrutinee unknown limitation, hole in pattern |
| `module_interfaces` | 23 | valid offline graph, private/not-imported/missing symbols, cycles/self-cycle, hash pin match/mismatch, header mismatch, remote URL/path rejection, private types in exports, transitive capabilities, unknown capability, limits, recursion |
| `resource_costs` | 3 | fuel cap, allocation cap, measured representative cost |

All 72 fixture expectations matched after fixes to fixture/parser/formatter details (no
relaxation of assertions): formatter preserved identifiers/bindings/nullary constructors and
parenthesized constructor scrutinees; call graph walked function bodies rather than whole-module
AST; private-by-default exports fixed fixture type exports; qualified imports matched prototype
alias semantics.

## Independent property oracle — 400/400 pass

Seeded `mulberry32` generator produced:
- 240 nested `Inner = X { n: num } | Y`, `Outer = P { inner: Inner } | Q` pattern subsets
  (1–4 patterns from templates including wildcard, nullary, nested wildcard/binding).
- 160 nested `Option<Option<num>>` pattern subsets (`None`, `Some`, `Some{value:None}`,
  `Some{value:Some{value}}`, wildcard).

Independent oracle enumerated the finite constructor-shape universe and matched patterns
recursively in plain JS; for each generated module, prototype `NON_EXHAUSTIVE_MATCH` presence was
checked to equal `!oracleExhaustive`. All 400 agreed.

## Formatter / GBNF / describe metrics

- Formatter roundtrip: **18/18 pass** on all valid non-hash-pinned fixtures/modules: parse →
  format → reparse → idempotent `format(parse(format)) === format` → recheck valid → evaluation
  values identical to original where present.
- GBNF prototype: 22 lines, 1,500 chars (not externally GBNF-validated).
- Feature describe text: 778 chars, 6 lines, **168 o200k / 164 cl100k tokens** (gpt-tokenizer
  4.1.2 already present locally, no install). Baseline `describe()` reference context at
  641045c: 3,618 chars, 1,216 o200k / 1,210 cl100k tokens.
- Representative resource measurement: `r6-variant-area-eval` area(Circle 3)+area(Rect 4x5)
  = 29 using **fuel 21, allocations 2, maxCallDepth 2** (limits 50,000/10,000/32).
  Fuel cap 1 → `FUEL_EXHAUSTED`; allocation cap 0 → `ALLOCATION_LIMIT`.

## Module linking evidence

- Valid `geo`→`main` graph: content digests `sha256:...`, explicit exported `Shape`/`area`,
  private `hidden` excluded from exports, qualified call `g.area(...)`, evaluation total 16.
- Hash pin match/mismatch verified against computed module digest; wrong pin and wrong host
  digest yield `MODULE_HASH_MISMATCH`.
- Cycle detection `a↔b` and self-import `MODULE_CYCLE`; remote `https://` and `../` imports
  rejected `REMOTE_IMPORT_FORBIDDEN`.
- Transitive capability accounting: leaf `ui.text` flows through mid to main with
  `effect:"ui"`, `granted:true` when granted; `turtle.turn` denied/granted false when not
  granted; declarations never modify grants. Unknown capability diagnosed.
- Link limits: maxModules=1 / maxLinkBytes=10 / maxImportDepth=1 all reject
  `MODULE_LIMIT_EXCEEDED`.

## Limitations

- All new-feature evidence is prototype/reference-oracle only; pinned `641045c` lacks these
  features, so no SUT pass claim.
- Prototype syntax is provisional research input, not frozen; pattern subset has constructors,
  destructuring, bindings, wildcard only (no literal patterns, guards, or-patterns, user generics
  beyond built-in Option/Outcome, recursive variants).
- Module resolution is in-memory offline table; no filesystem/network/registry/semver solver or
  incremental linking; prototype evaluator does not execute capabilities (accounts required
  capabilities only).
- GBNF text is not validated against external engine; formatter covers prototype subset only.
- No live model/human usability trials; model accuracy `NOT_MEASURED`.
