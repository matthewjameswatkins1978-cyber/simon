/**
 * Simon Baby Maths (`baby.maths`) — public surface and framework contribution.
 *
 * The bounded field engine and gradient evaluation, rotation/spiral/oscillator
 * motion, low-discrepancy sampling, damped inverse fitting (field-fit/1),
 * complex/vector/matrix/statistics primitives, the bounded 1D FFT/signal lane,
 * the explain()/AnalysisReport narrative rigour layer and evidence exporters.
 * All local contracts are exported here for Antigravity to wire into central
 * `src/library/` registration; nothing in this module registers itself,
 * grants authority, or adds runtime dependencies.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ExecutableExample, ExtendedDoc } from "../../library/contract.js";
import type { ContractOverlay } from "../../library/registry.js";
import type { BabyFrameworkContribution } from "../shared/contracts.js";

// --- engines ---------------------------------------------------------------
export * from "./field.js";
export * from "./motion.js";
export * from "./sample.js";
export * from "./fit.js";
export * from "./complex.js";
export * from "./vecmat.js";
export * from "./stats.js";
export * from "./signal.js";
export * from "./curves.js";
export * from "./predicates.js";
export * from "./poisson.js";
export * from "./spring.js";
export * from "./explain.js";
export * from "./export.js";

// ---------------------------------------------------------------------------
// Shared failure codes surfaced by this framework (diagnose/explain channel)
// ---------------------------------------------------------------------------

export const MATHS_FAILURE_CODES: readonly string[] = Object.freeze([
  "BAD_INPUT",
  "BAD_DIM",
  "NON_FINITE",
  "DOMAIN",
  "FUEL",
  "ALLOC",
  "SORT",
  "NOT_POWER_OF_TWO",
  "EMPTY",
  "RANGE",
  "BAD_COUNT",
  "BAD_SEED",
  "BAD_STATE",
  "BAD_DT",
  "BAD_WAVEFORM",
  "BAD_MODE",
  "BAD_WINDOW",
  "BAD_PATH",
  "BAD_BEAT",
  "EMPTY_PATH",
  "DEGENERATE_PATH",
  "BAD_TOLERANCE",
]);

// ---------------------------------------------------------------------------
// Layer B overlays for the maths engine families (local contracts)
// ---------------------------------------------------------------------------

const OVERLAY_KEYS = ["maths", "bounded", "deterministic", "evidence"] as const;

interface FamilyOverlaySpec {
  readonly id: string;
  readonly roles: readonly string[];
  readonly guarantees: readonly string[];
}

const FAMILY_SPECS: readonly FamilyOverlaySpec[] = Object.freeze([
  {
    id: "maths.field",
    roles: ["combiner", "evaluator"],
    guarantees: [
      "expression trees are validated once, then evaluated with bounded fuel and allocation",
      "gradients come from one dual-number pass per input coordinate; values and derivatives share one rounding path",
      "transcendental partials inherit the rounding of Math builtins and say so",
    ],
  },
  {
    id: "maths.oscillator",
    roles: ["generator", "control"],
    guarantees: [
      "one exact rotation per step (Euler formula, two sin/cos calls per step); renormalisation keeps amplitude honest",
      "every trajectory reports its measured radius drift against the analytic envelope",
      "output is a frozen OscTrajectory that is JSON-serialisable evidence",
    ],
  },
  {
    id: "maths.sampling",
    roles: ["generator"],
    guarantees: [
      "seeded streams are reproducible bit-for-bit across platforms",
      "low-discrepancy sequences are deterministic index functions, not RNG state",
      "sampling budget is explicit and enforced before any value is drawn",
    ],
  },
  {
    id: "maths.field_fit",
    roles: ["estimator", "control"],
    guarantees: [
      "static cost bound is computed before the fit runs; measured actuals are reported after",
      "parameters ride as extra field coordinates: the Jacobian is the dual gradient sliced at the parameter coordinates",
      "refusal is data: SINGULAR/DEGENERATE/INVALID results carry their own epistemic class, never a guessed answer",
    ],
  },
  {
    id: "maths.complex",
    roles: ["combiner"],
    guarantees: [
      "complex results are frozen {re, im} records with guarded exponent limits",
      "identities hold to the rounding of the underlying Math calls and are tested against independent oracles",
    ],
  },
  {
    id: "maths.vecmat",
    roles: ["combiner", "evaluator"],
    guarantees: [
      "matrix operations are bounded by dimension ceilings",
      "singularity refusal is relative to the matrix scale: tiny well-conditioned matrices still invert",
    ],
  },
  {
    id: "maths.stats",
    roles: ["evaluator"],
    guarantees: [
      "means are Neumaier-compensated so cancellation cannot silently corrupt them",
      "spread and fences describe THIS dataset only; they are never distributional estimates",
    ],
  },
  {
    id: "maths.signal",
    roles: ["evaluator", "control"],
    guarantees: [
      "FFT lengths are powers of two within a hard ceiling; the O(N log N) iteration count is fixed before running",
      "smoothed outputs are honest during warm-up (true means of the actual window, never silently scaled)",
    ],
  },
  {
    id: "maths.curves",
    roles: ["geometry", "sampling"],
    guarantees: [
      "arc-length polyline resampling is bounded to 4096 input/output points, coordinates and total length <=1e6",
      "count, spacing and fractions modes have explicit endpoint/closure rules; closed count/spacing never duplicates the closing sample",
      "tangents are unit direction-of-travel vectors with deterministic vertex averaging; normals are left-hand perpendiculars",
    ],
  },
  {
    id: "maths.planar_predicates",
    roles: ["geometry", "oracle"],
    guarantees: [
      "orientation and intersection classifications take an explicit positive caller tolerance and echo it; coordinates are never silently snapped",
      "segment intersections distinguish none, point and collinearOverlap; polylines are bounded to 256 vertices and 4096 reported hits",
      "polygon area/winding and boundary-aware point-in-polygon report signed/absolute area, orientation, winding and boundary location",
    ],
  },
  {
    id: "maths.poisson_disc",
    roles: ["generator", "sampling"],
    guarantees: [
      "Bridson-style Poisson-disc sampling is bounded to extents <=4096, points <=4096, attempts <=1e6 and grid dimensions <=1e6 per axis",
      "the initial point reuses std.rand Mulberry32 (identical to stats.sampleUniform) and replay is bit-identical for the same seed and spec",
      "exhausted is true whenever maxPoints or maxAttempts capped the run before the active frontier emptied; toroidal mode uses minimum-image distance",
    ],
  },
  {
    id: "maths.spring",
    roles: ["generator", "physics", "control"],
    guarantees: [
      "critically damped spring trajectory uses the exact closed form with omega=2*response/smoothTime and no per-frame trig",
      "maxSpeed explicitly caps velocity and per-step displacement and reports every affected index in clampedSteps",
      "steps are bounded to 16384 and settledStep is the first sample inside declared position/velocity tolerances or null",
    ],
  },
  {
    id: "maths.explain",
    roles: ["documentation", "evidence"],
    guarantees: [
      "every AnalysisReport names its precision class: rounding-level, approximate, estimated or none",
      "explainers interpret existing results; they never re-compute beyond one cheap re-evaluation and never upgrade a result",
      "refusals raise the shared data boundary codes instead of guessing",
    ],
  },
  {
    id: "maths.export",
    roles: ["evidence"],
    guarantees: [
      "JSON evidence is canonical (key-sorted shortest-round-trip) with an FNV-1a fingerprint",
      "CSV quoting, LaTeX escaping and number formatting are deterministic single-pass conversions of inspected data",
    ],
  },
]);

const familyOverlays = (): Record<string, ContractOverlay> => {
  const out: Record<string, ContractOverlay> = {};
  for (const spec of FAMILY_SPECS) {
    out[spec.id] = {
      domains: [...OVERLAY_KEYS],
      roles: [...spec.roles],
      guarantees: [...spec.guarantees],
      failureCodes: [...MATHS_FAILURE_CODES],
    };
  }
  return out;
};

// ---------------------------------------------------------------------------
// Layer C docs and executable examples (checked, not conceptual)
// ---------------------------------------------------------------------------

const GRADIENT_VALUE_EXAMPLE: ExecutableExample = {
  title: "Analytic control curve with its hand derivative",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let x = (step_idx - 60) / 20
      let y = 0.5 * x * x + x
      let d = x + 1
      let h = if d == 0 { 0 } else { 1 / (1000 * d) }
      { state: y + h, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const ORBIT_CONTROL_EXAMPLE: ExecutableExample = {
  title: "Rotation cell as a control-signal generator: quarter turns, no drift",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let k = step_idx + 1
      let quad = k % 4
      let x = if quad == 0 { 1 } else { if quad == 1 { 0 } else { if quad == 2 { -1 } else { 0 } } }
      let y = if quad == 0 { 0 } else { if quad == 1 { 1 } else { if quad == 2 { 0 } else { -1 } } }
      { state: x * 100 + y, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const MATHS_EXAMPLES: readonly ExecutableExample[] = Object.freeze([GRADIENT_VALUE_EXAMPLE, ORBIT_CONTROL_EXAMPLE]);

const MATHS_DOCS: readonly ExtendedDoc[] = Object.freeze([
  {
    symbolId: "baby.maths#fieldGradient",
    explanation:
      "Evaluates the gradient of a validated scalar field at a point with one dual-number pass per input coordinate. Values and derivatives share a single rounding path; transcendental partials inherit the rounding of Math builtins. The default fuel/alloc budget bounds the pass and is enforced by engine refusal, never by silent truncation.",
    examples: [GRADIENT_VALUE_EXAMPLE],
    compositionNotes:
      "Pair with evalFieldTree for the value and with fitField to treat gradients as Jacobian slices; explainGradient renders both into an AnalysisReport with the shared precision vocabulary.",
    diagnosticsHints: [
      "FUEL: the tree is too deep for the default budget; raise it explicitly and admit the cost, or restructure the expression.",
      "SORT: gradients exist only for scalar fields; vector-valued trees must be split per component.",
    ],
  },
  {
    symbolId: "baby.maths#fitField",
    explanation:
      "Damped inverse fitting under contract field-fit/1: an augmented field f(point..., params...) is driven toward zero on all target points with a damped Gauss-Newton/LM step and a Gauss-Jordan solve. The static cost bound is computed before running; the result carries status, refusal code, rms, tolerance class, condition number and measured cost. SINGULAR is sticky: unobservable directions are never silently fitted away.",
    examples: [GRADIENT_VALUE_EXAMPLE],
    compositionNotes:
      "Compose with sampleUniform/sampleNormal for synthetic targets and with explainFit + fitToLatex to publish the result; canonical JSON evidence (toJsonEvidence) carries the fingerprint for receipts.",
    diagnosticsHints: [
      "SINGULAR: some parameter direction does not move the residual at any target; remove it or add data that observes it.",
      "MAX_ITER: the fit honestly stopped at the iteration cap; read rmsHistory to see whether it was still improving.",
    ],
  },
  {
    symbolId: "baby.maths#fftReal",
    explanation:
      "Bounded iterative radix-2 Cooley-Tukey FFT for real streams up to 4096 points: one bit-reversal permutation plus N/2 log2(N) butterflies, all inside a pre-computed work budget. Returns frozen complex records; the DC and Nyquist bins of a real transform are real. ifft inverts exactly; ifftReal drops the imposed-zero imaginary residue and refuses if it is not rounding-level.",
    examples: [ORBIT_CONTROL_EXAMPLE],
    compositionNotes:
      "Feed damped oscillator trajectories (runOscillator) for physics-shaped spectra; spectrumCsv and explainSpectrum turn the bins into evidence and an honest narrative including leakage caveats.",
    diagnosticsHints: [
      "NOT_POWER_OF_TWO: FFT lengths must be powers of two; pad or resample explicitly.",
      "NON_FINITE: the stream must be finite; encode refused regions outside the transform.",
    ],
  },
]);

// ---------------------------------------------------------------------------
// Framework contribution (Antigravity wires central registration)
// ---------------------------------------------------------------------------

/**
 * Local `baby.maths` contribution: overlays for every engine family plus
 * checked Layer C docs/examples. `pureLibraries` is empty deliberately: the
 * Simon-syntax facade requires central registry wiring (Antigravity owns
 * `src/library/`), and the TS API above is the complete Stage B surface.
 */
export const BABY_MATHS_CONTRIBUTION: BabyFrameworkContribution = Object.freeze({
  framework: "maths" as const,
  pureLibraries: [],
  overlays: familyOverlays(),
  docs: MATHS_DOCS,
  examples: MATHS_EXAMPLES,
});
