# SIMON-LIBRARY-002A Receipt — Independent Review Closure

**Commission:** `SIMON-LIBRARY-002A`  
**Branch:** `library/native-modules`  
**Reviewed HEAD:** `8594a20c35133a2e35cb577815055d978d24e050`  
**Implementation Commit SHA:** `d4f839a577c2fb6bf5ea5a1c444816ccfd2c04ef`  
**Main branch & research worktrees:** Untouched  
**Runtime dependencies:** `0` (`package.json` has no `dependencies` field)  
**Paid model calls:** `0`

---

## 1. Reproduction Evidence & Fixes

### F01 — Module Depth Bypass (`src/core/checker.ts`)
- **Reproduction:** With `leaf` (depth 0), `tail -> leaf`, `head -> tail`, and `maxModuleDepth = 2`, importing `tail` before `head` memoized `tail` at depth 1 and returned `existing` at depth 2 without checking `depth + subtreeHeight(tail)`. Reversing the import order (`head` before `tail`) triggered `MODULE_DEPTH_EXCEEDED` at depth 3.
- **Fix:** Added `moduleSubtreeHeight` tracking in `checkAst()`. On any memoized `checkedModules.get(targetId)` hit, `effectiveDepth = depth + (moduleSubtreeHeight.get(targetId) ?? 0)` is computed, updates `maxDepthReached`, and enforces `effectiveDepth <= limits.maxModuleDepth` with `MODULE_DEPTH_EXCEEDED` and an actionable `suggestions` array.
- **Verification (`tests/native_modules.test.ts` Test 18):** Both `(tail, head)` and `(head, tail)` and all 6 permutations of `{leaf, tail, head}` reject with `MODULE_DEPTH_EXCEEDED` and report `maxDepthReached === 3` under `maxModuleDepth: 2`, while passing identically with `uniqueModulesChecked === 4` under `maxModuleDepth: 3`.

### F02 — REPL Dependency Revision Integrity (`src/repl/protocol.ts`, `src/repl/session.ts`, `src/repl/terminal.ts`)
- **Reproduction:** A committed REPL session importing `dep` (`x + 1` -> `dep.f(1) === 2`) re-evaluated `dep.f(1)` against the mutable host `opts.moduleResolver` after the host updated `dep` to `x + 100`, returning `101` without changing `current.revision`.
- **Fix:**
  - `RevisionSnapshot` now stores an immutable `resolvedDependencies` map (each entry pinned with `expectedDigest: sourceDigest`), `linkedModules`, and `dependencyDigests`.
  - `computeSnapshotHash(defs, dependencyDigests)` binds the full dependency closure into `contentHash` and `revision`.
  - `eval`, `plan`, `check`, and `inspect` resolve **exclusively** against `makeSnapshotResolver(current.resolvedDependencies)` — never the mutable host resolver.
  - `define`, `replace`, and `delete` use `makeLayeredResolver(current.resolvedDependencies, opts.moduleResolver)` so existing committed dependencies stay pinned while newly added imports resolve from the host.
  - Added explicit mutating operation `"refresh_dependencies"` (requiring `expectedRevision`, also exposed as `:refresh` in `terminal.ts`), which re-checks against `opts.moduleResolver`, fails atomically on error without mutating the committed revision, returns `commitStatus: "unchanged"` if digests match, or commits a new `RevisionSnapshot` with `diff` (`added`, `removed`, `changed`).
  - `undo` / `redo` / `reset` restore or clear the exact snapshot dependency closure; `export` injects `@ "<sourceDigest>"` pins into unpinned imports; `restore` validates against `opts.moduleResolver` so pinned exports fail-closed with `MODULE_HASH_MISMATCH` on digest drift; `makeIndex(s)` overrides `defaultEco` with `current.linkedModules` so discovery matches execution.
- **Verification (`tests/native_modules.test.ts` Test 19):** Verified Lucy's exact scenario (`2` remains `2` after host mutation, `describe` stays on v1, stale `refresh_dependencies` rejected, valid `refresh_dependencies` commits new revision and returns `101`, `undo` -> `2`, `redo` -> `101`, `export` + mismatched `restore` -> `MODULE_HASH_MISMATCH`, failed `refresh_dependencies` preserves prior committed revision).

### F03 — Capability Provenance Amplification (`src/core/checker.ts`)
- **Reproduction:** Merging `dep.requiredCapabilities` into `capSpans` in `checkSingleModule()` pushed `rc.spans` without deduplication, causing exponential span amplification across diamond dependency graphs (4,096 duplicates for 1 capability call across a 26-module diamond).
- **Fix:** Replaced `capSpans` with deduplicated `seen: Set<string>` keyed by `${moduleId}:${start}:${end}:${line}:${col}`, enforced `MAX_CAPABILITY_PROVENANCE_SPANS = 1024` incrementally *during* accumulation (`PROVENANCE_LIMIT_EXCEEDED`), and sorted both `requiredCapabilities` and `spans` deterministically.
- **Verification (`tests/native_modules.test.ts` Test 20):** 26-module diamond graph (8 diamond layers + leaf `turtle.forward(10)`) produces `requiredCapabilities.length === 1` and `spans.length === 1` attributed to `d0`.

### Boundary Hardening & AI-First Diagnostics (`src/core/modules.ts`, `src/core/checker.ts`, `src/cli.ts`)
- Added pre-hash and pre-parse `maxSourceBytes` checks in `check()` and `visitDep()` so oversized sources fail with `SOURCE_TOO_LARGE` before calling `sha256Hex()` or `parse()`.
- Added `fs.statSync(...).size > DEFAULT_LIMITS.maxSourceBytes` guards in `src/cli.ts` before `fs.readFileSync()` for both root files and `--module-dir` / `--module` imports.
- Added actionable `suggestions` and `moduleId` attribution across all module graph diagnostics.

---

## 2. Computational Economy Breakdown

Measured via `esbuild` (ESM browser, minified + gzip level 9):
- `src/core/modules.ts`: `981 B` min / `562 B` gzip.
- `src/core/parser.ts`: `24,504 B` min / `6,930 B` gzip.
- `src/core/checker.ts`: `68,479 B` min / `19,904 B` gzip.
- `src/core/eval.ts`: `24,827 B` min / `7,667 B` gzip.
- `src/runtime.ts`: `95,333 B` min / **`27,590 B` gzip** / `23,842 B` brotli (vs `21,731 B` pre-module baseline; `+971 B` over `26,619 B` from F01–F03 + boundary guards).
- `src/core-host.ts`: `113,216 B` min / **`33,177 B` gzip** / `28,637 B` brotli.
- `src/library/index.ts` (optional semantic library tooling): remains separated from `runtime`.

**Assessment:** `src/core/modules.ts` itself is only `562 B` gzip; the ~`5.8 KB` total delta over pre-module `21,731 B` comes from module-aware `parser.ts`, `checker.ts` (DAG linker, memoization, provenance deduplication, diagnostics), and `eval.ts`. Keeping linking inside `check()` avoids splitting `check` into two incompatible APIs (`checkSingleFile` vs `checkWithModules`) for minimal gain.

---

## 3. Parallel Pi Research Consulted (Worktrees Untouched)

| Stream | Latest Commit | Status / Findings Noted |
|---|---|---|
| `SIMON-LOGIC-006` | `493daf1` (`F:\Projects\simon-research-logic`) | Round 6 prototype & oracle: 72/72 prototype fixtures, 400/400 property oracle, 18/18 formatter roundtrip; variants/match/Option deferred to `SIMON-LANGUAGE-001`. |
| `SIMON-GRAPHICS-006` | `a7f2024` (`F:\Projects\simon-research-graphics`) | Round 6 cartridge format & safe embedding: 15/15 + 142/142 regression; cartridge schema & `openForEmbed` boundary deferred to `CARTRIDGE-001`. |
| `SIMON-MATH-006` | `de26fe1` (`F:\Projects\simon-research-mathematics`) | Round 6 `field-fit/1` contract: 7/7 pass, 34/34 regression; deferred to `CREATIVE-001`. |
| `SIMON-MUSIC-005` | `a6d7bbe` (`F:\Projects\simon-research-music`) | Round 5 native musical vocabulary & dogfood: 10/10 pass against `641045c`; full pack deferred to `CREATIVE-001`. |

---

## 4. Qualification Results (Post-Fix)

- **`npm test`:** **131/131** passing (`0` failures, `914.5 ms`), including F01–F03 and boundary regressions in `tests/native_modules.test.ts`.
- **Logic Round 3 Strict Oracle (`--strict --sha d4f839a577c2fb6bf5ea5a1c444816ccfd2c04ef`):** Exit `0`, **83/83** fixtures, **2/2** patch protocol, **55/55** proposal actual, **10/10** matched pairs, **19/19** held-out tasks, `0` harness errors (`523.6 ms`).
- **Logic Round 5 Direct Production Adapter (`scripts/logic-r5-adapter.mjs`):**
  - Reference model (`createSession`): **36/36** passing.
  - Direct production `SessionManager` adapter: **10/36** direct passes, **26** `NOT_APPLICABLE` contract-surface exclusions (excluded fixtures are NOT counted as passes; `REPL-002C` qualification remains open), `0` harness errors.
- **`npm run bench`:** `runtime` `27,590 B` gzip, `runtimeHost` `29,074 B` gzip, `core` `31,687 B` gzip, `coreHost` `33,177 B` gzip, `batteriesIncluded` `35,876 B` gzip, `describe()` `1,262 o200k` tokens (`< 1,500`), `0` runtime dependencies.
- **`node dist/src/cli.js doctor`:** `ok: true`, `12` modules checked, `138` symbols checked, `0` issues.
- **Lantern Keeper D1:** Not directly exposed in this session's toolset (only `switchboard-plug` MCP tools are present).

---

## 5. Remaining Limitations & Next Action

- Multi-file coordinated `patchNode` across module boundaries and comment-preserving `format()` remain out of scope for `SIMON-LIBRARY-002A`.
- **Stop condition:** Stopping on `library/native-modules` for Lucy's independent acceptance before any merge to `main` or start of `SIMON-LANGUAGE-001`.
