# SIMON-AI-PILOT-001A — Evaluation Safety & Acceptance Closure Receipt

- **Commission:** `SIMON-AI-PILOT-001A`
- **Authority:** Matthew Watkins
- **Commissioner:** Lucy
- **Implementation:** Antigravity
- **Branch:** `evaluation/ai-pilot`
- **Baseline:** `146317db9e0f95b9014c1ec701f8978eaef84eba`
- **Clean Implementation & Regression Commit:** `054e246881d9dd50c2c3d16d167bb36b0b71dfd6`

---

## 1. Execution Isolation Terminology & Fail-Closed Gate

- **Terminology Corrected ([benchmarks/ai_pilot.ts](file:///f:/Projects/simon/benchmarks/ai_pilot.ts)):**
  - `node --disallow-code-generation-from-strings`, `python -I -S`, sanitized `env`, and subprocess timeouts **do not constitute a security sandbox** (processes still share the host filesystem and network stack).
  - Renamed and separated the low-level runners to `runTrustedReferenceJs` and `runTrustedReferencePython` strictly for **`ExecutionTrust = "trusted_reference"`** verification.
- **Fail-Closed Untrusted Execution Gate:**
  - `verifyLanguagePilotCandidate(...)` defaults to `trust = "untrusted_generated"`.
  - Untrusted JS and Python candidates are **refused fail-closed** with `errorKind: "isolation_unavailable"` unless an `IsolationBackend` with `qualifiedForUntrusted: true` (enforcing no host credentials, no host/project file access, network denied by default, bounded CPU/memory/processes/output, and descendant process termination) is explicitly provided.
  - `runAiPilot(adapter, ...)` always passes `trust: "untrusted_generated"` for model-generated JS/Python.
- **Workshop Infrastructure Probe:**
  - `where.exe docker podman wsl` found `docker.exe` and `wsl.exe` installed, while `docker info` exited `1` (daemon not running). No heavyweight container service was installed or started; untrusted JS/Python execution remains disabled by default until an OS/container backend is enabled and qualified.

---

## 2. Streaming Output-Limit Enforcement

- Replaced buffered `spawnSync` with async `runBoundedChildProcess` using `spawn`:
  - `stdout.on("data")` and `stderr.on("data")` increment `stdoutBytes` / `stderrBytes` **during execution**.
  - The instant either stream exceeds `maxOutputBytes` (default `65,536 B`), streams are destroyed and the entire process tree is killed immediately (`taskkill /PID <pid> /T /F` on Windows; `SIGKILL` on POSIX), returning `errorKind: "output_limit"`.
  - Verified in [tests/ai_pilot_001.test.ts](file:///f:/Projects/simon/tests/ai_pilot_001.test.ts) on infinite-output JS and Python loops with `maxOutputBytes: 8192, timeoutMs: 2000` (both terminated together in `512.08 ms`).

---

## 3. `r5-history-zero-budget` Reproduction & Disposition

- **Reproduction (`tests/ai_pilot_001.test.ts`):**
  - `createSessionManager({ limits: { maxHistory: 0 } })` followed by `open` -> `define` -> `export` throws `TypeError: Cannot read properties of undefined (reading 'definitions')`.
- **Root Cause:** In `src/repl/session.ts` lines 463–469, `pushSnapshot()` appends the new snapshot and loops `while (nextHistory.length > limits.maxHistory) nextHistory.shift()`, which shifts out the sole active snapshot when `maxHistory === 0`, leaving `s.history = []` and `s.historyIndex = -1`.
- **Disposition:** Documented with a minimal production regression test (`assert.throws(..., TypeError)`); repair assigned to `CONSOLIDATE-001`.

---

## 4. Comparative Task Fairness Audit & Reference Token Table

- **Fairness Upgrades Applied (`AI_PILOT_TASKS`):**
  - `P03_graphics_procedural`: JS & Python define `rect(w, h, color="ink")` matching Simon's default parameter.
  - `P04_music_exact_time`: JS uses an exact `{ n, d }` GCD rational verifier and Python uses `fractions.Fraction(1, 3)` so all three languages perform the `1/3 + 1/3 + 1/3 == 1/1` rational check.
  - `P05_cross_media`: JS & Python emit the full paired `[["turtle.forward", v], ["music.note", ...]]` descriptors checked by deep equality.
  - `P07_native_module`: JS & Python construct a `{ tag: "Square", side }` descriptor and pass it to `score(s, scale=1)`.
- **Reference-Solution `o200k_base` Token Counts (Explicitly NOT Live Model-Generation Performance):**

| Task | Simon | JS | Python | Reference Oracle |
|---|---:|---:|---:|---|
| `P01_math_safe` | `119` | `67` | `69` | `pass / pass / pass` |
| `P02_list_transform` | `109` | `64` | `57` | `pass / pass / pass` |
| `P03_graphics_procedural` | `100` | `56` | `57` | `pass / pass / pass` |
| `P04_music_exact_time` | `227` | `209` | `87` | `pass / pass / pass` |
| `P05_cross_media` | `93` | `65` | `64` | `pass / pass / pass` |
| `P06_stateful_app` | `256` | `185` | `131` | `pass / pass / pass` |
| `P07_native_module` | `47` | `51` | `56` | `pass / pass / pass` |
| `P08_library_discovery` | `55` | `45` | `45` | `pass / pass / pass` |
| `P09_targeted_mod` | `38` | `24` | `22` | `pass / pass / pass` |
| `P10_diagnostic_repair` | `98` | `38` | `26` | `pass / pass / pass` |

---

## 5. Clean-Commit Qualification (`054e246881d9dd50c2c3d16d167bb36b0b71dfd6`)

- **Live Model Status:** `PENDING_MODEL_ACCESS` preserved (zero fabricated results; no authorized live model endpoint available).
- **`npm test`:** `166 / 166` passed (`0` failed, `0` skipped, `3,128.23 ms`).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 12`, `symbolsChecked: 141`, `issues: []`.
- **`npm run bench`:** Zero runtime dependencies (`package.json` has no `dependencies` field); `runtime` `38,988 B` gzip (`33,266 B` brotli), `coreHost` `44,386 B` gzip (`37,852 B` brotli); `describe()` `1,411 o200k` / `1,404 cl100k` tokens (`< 1,500`).
- **Logic Round 3 strict (`--strict --sha 054e246881d9dd50c2c3d16d167bb36b0b71dfd6`):** `83 / 83` fixtures, `2 / 2` patch protocol, `55 / 55` proposal fixtures, `10 / 10` matched pairs, `19 / 19` heldout SUT, `0` failures.
- **Lantern Keeper D1:** Not exposed in this session's toolset; checkpoint remains outstanding.

**Gate Hold:** Stopped on `evaluation/ai-pilot` for independent acceptance before beginning `CONSOLIDATE-001`.
