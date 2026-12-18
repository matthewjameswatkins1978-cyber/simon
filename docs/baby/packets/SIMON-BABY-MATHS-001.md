# SIMON-BABY-MATHS-001 — Simon Baby Maths (Stage B Implementation Packet)

- **PACKET ID:** `SIMON-BABY-MATHS-001`
- **OWNER:** Existing Mathematics research agent
- **PARENT / BASE:** `creative/baby-collection` (after Antigravity Step 0 lands `src/cartridge/` + `src/baby/shared/contracts.ts`)
- **TARGET BRANCH:** `baby/maths-001` (dedicated worktree)
- **AUTHORITATIVE REFERENCES:** [`docs/SIMON-BABY-001.md`](../../SIMON-BABY-001.md), [`docs/baby/ARCHITECTURE.md`](../ARCHITECTURE.md), [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md), `research/mathematics/` (`dcc314b`, `f76cd73`, `a9590a4`, `b859488`), `src/stdlib/math.ts`, `src/stdlib/rand.ts`, `src/stdlib/time.ts`

## OBJECTIVE

Build **Simon Baby Maths** (`baby.maths`), a playful yet numerically rigorous mathematical playground over Simon's existing math, rational, and PRNG primitives, producing inspectable, plottable, animatable, and sonifiable objects with explicit accuracy and method explanations.

## SCOPE

- **Pure Mathematical Toolkit** (`src/baby/maths/`):
  - Reuse `STD_MATH` (symplectic Euler, Verlet, harmonic oscillator, Neumaier compensated sum), `STD_RAND` (PRNG + R² low-discrepancy), and `STD_TIME` (`RatValue`).
  - Port **Field Expression Trees (`std.field` / `baby.maths.field`)** from Math R3 (`a9590a4`): validated 19-operator pure tree (`S|V2|V3`, `inputDim <= 4`, `depth <= 48`, `nodes <= 512`), SSA tape compilation, and forward dual-number scalar gradient.
  - Port **Exact 2D Rotation / Spiral Cells** from Math R7 (`f76cd73`) for drift-free oscillators/LFOs (`1.4e-11` drift @ 1e6 steps).
  - Port **Damped Inverse Fitting (`field-fit/1`)** from Math R6 (`b859488`) with failure-as-values and precomputed cost bounds.
  - Add bounded **Complex numbers**, **2D/3D Vectors & Matrices**, **Descriptive Statistics & Seeded Distributions**, and **Bounded 1D FFT / Correlation / Simple Filter** (power-of-2 size cap, e.g. `<= 4096`).
  - Provide **CSV, JSON, and LaTeX** string/record exporters for mathematical objects and series.
- **Rigour, Refusal & Explanation (`AnalysisReport` + `explain`)**:
  - Tag every numeric result as `exact`, `approximate`, or `estimated` with explicit domain/error/residual/convergence fields.
  - Expose deterministic refusal codes (`NON_FINITE`, `DOMAIN`, `SINGULAR_MATRIX`, `NON_CONVERGENT`, `SIZE_LIMIT`).
  - Implement `maths.explain(obj)` returning concise, human/AI-readable method descriptions and invariants.

## AUTHORITY & WRITE BOUNDARIES

- **Exclusive write paths:** `src/baby/maths/*`, `tests/baby_maths*.test.ts`, `examples/baby/maths/*`.
- **Forbidden:** Do not edit `src/core/`, `src/stdlib/math.ts`, `src/baby/shared/`, `package.json`, or other frameworks' directories. Request shared-contract changes via GitHub issue `#4`.

## SHARED INTERFACE OBLIGATIONS

- Conform to `CreativeComponentContract`, `PortSpec` (`scalar`, `vector`, `field`, `control`), `Timebase`, and `AnalysisReport` in `docs/baby/ARCHITECTURE.md`.
- Register local contracts via an exported `BabyFrameworkContribution` (`pureLibraries`, optional `capabilities`, `overlays`, `docs`, `examples`) conforming to `src/baby/shared/contracts.ts`; Antigravity exclusively wires central `src/library/` registration and `package.json` exports.
- Expose `sample_control`, `to_series`, and `field_eval` ports so `baby.graphics` and `baby.sound` can consume mathematical outputs directly through `baby.connect`.

## DEPENDENCIES

- `std.math`, `std.rand`, `std.time` (no dependencies on `baby.sound` or `baby.graphics`).

## MINIMUM USEFUL FIRST IMPLEMENTATION

A standalone numerical & dynamical playground that can:
1. Build and evaluate a 19-op SDF/scalar `FieldExpr` with dual-number gradients and R² low-discrepancy sampling.
2. Run an exact rotation/spiral cell or symplectic oscillator over a bounded `Timebase` and export a `control` signal + CSV/LaTeX.
3. Run a bounded 1D FFT or `field-fit/1` convergence check and emit an `AnalysisReport` distinguishing `exact` vs `approximate` vs `estimated` with `explain()`.

## DEMONSTRATION & ACCEPTANCE

- Unit & integration tests (`tests/baby_maths*.test.ts`) with independent oracles verifying: exact rotation drift bounds, dual-gradient vs finite-difference agreement, 1D FFT Parseval/round-trip accuracy, `field-fit/1` convergence & refusal, `NON_FINITE`/`DOMAIN` refusals, and Layer C `ExecutableExample` checks.
- Browser + Node purity, zero runtime dependencies.
- **Do not** implement CORDIC (explicitly rejected in Math R7).

## EXPLICITLY DEFERRED (Stage C)

- General symbolic CAS / algebraic simplification engine.
- Arbitrary-precision bigfloats.
- Large PDE/particle grids and GPU compute backends.

## CONSTRAINTS

- Clean-room MIT code only; bounded fuel and allocations on all loops/grids.
- Preserve existing `STD_MATH` and `STD_RAND` behavior and tests unchanged.

## ATTENTION

Escalate on GitHub issue `#4` if `FieldExpr` record representation needs a shared type alias in `src/baby/shared/contracts.ts` for `baby.graphics` interoperability.

## COLLABORATION

Per [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md) §2.1, collaborate directly and economically with peers (Switchboard if operational, GitHub issue `#4` for durable record) while respecting write boundaries:
- **Maths ↔ Sound:** oscillators, modulation, and DSP.
- **Maths ↔ Graphics:** geometry, fields, and procedural art.
- **Connect ↔ Maths:** `PortSpec`, adapters, and patchbay interoperability.
