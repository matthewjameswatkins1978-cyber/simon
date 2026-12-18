# RECOMMENDATIONS — SIMON-MATH-006

For Antigravity (production owner). This round's deliverable is a qualification
contract; adoption means implementing against the fixtures, not porting this code.

## The qualification gate for `std.field` fitting (proposed, concrete)
An implementation may claim `field-fit/1` when, on `round6/fixtures.mjs` inputs
(fingerprint `4257e788`):
1. It reproduces every fixture's status exactly (`CONVERGED`, `MAX_ITER` for the
   arc case, `BUDGET_EXCEEDED`, both `INVALID`s);
2. Convergent rms stays under the fixture ceilings (1e-9 ellipse, 1e-7 composite
   and warped) and tolerance classes match (`rounding-level` vs `approximate`);
3. Identifiable parameters land within fixture tolerances (modulo the documented
   ellipse/composite symmetries);
4. Measured dual-pass/eval counts never exceed the static cost bound it reports
   *before* running, and the budget gate refuses work it cannot afford;
5. Identical inputs produce byte-identical canonical result serialisations.

## Contract design rules worth keeping (any implementation language)
- **Failure as values with residuals.** `DEGENERATE` + condition number + RMS
  history lets tools say "under-determined from this data" — the creative-safety
  property that matters most (Round 5's arc-only trap is fixture 3 forever now).
- **Separate descriptor classes.** Render fields (dim ≤ 4, Round 3) vs augmented
  fitting fields (dim ≤ 12, own validator). One cap raised "for convenience" would
  silently admit fitting descriptors into render paths and vice versa.
- **Cost bound before cost.** The bound formula (iterations × targets × coords +
  bounded retries) is simple enough to state in `describe()`; where a future
  operation cannot bound itself this way, the contract answer is `unknown`, per
  the roadmap — never a guessed number.
- **Symmetries documented, not "fixed".** Ellipse (a,b,θ)~(b,a,θ+π/2) and circle-swap
  symmetry are properties of the mathematics; fixtures compare modulo them.
  Hiding them behind canonicalisation would falsify condition numbers.

## Sequencing (aligned to the roadmap)
- This package is the mathematics input to **CREATIVE-001** (qualified research
  integration) and the fitting half of the optional-library line; it does not
  block LIBRARY-002/LANGUAGE-001 and should not be merged wholesale — the fixture
  set and contract semantics are the artefact, the `.mjs` is a reference.
- `AI-QUALIFICATION` could add one held-out inverse-design task (fit a described
  shape from sampled points) using these fixtures' generator with unseen seeds —
  cheap to add when that commission opens.
- Human audition/visual checks remain required for any *subjective* claim about
  fitted creative output; this contract qualifies numerics only.

## Limitations
Reference fits are Float64 throughout; "rounding-level" means ≤1e-9 rms here, a
convention production should state explicitly rather than inherit silently.
Fixture families: ellipse, composite SDF, warped circle — broader families (free
control-point warps, multi-shape unions >2) will stress local minima in ways these
fixtures do not. The static bound assumes LM with ≤12 damping retries; a different
solver needs its own bound derivation before it may report one.
