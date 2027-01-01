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
import { MATHS_FAILURE_CODES } from "./failures.js";
import {
  BABY_MATHS_LIBRARY,
  MATHS_CALLABLE_DOCS,
  MATHS_CALLABLE_EXAMPLES,
  MATHS_CALLABLE_OVERLAYS,
} from "./callables.js";

// --- engines ---------------------------------------------------------------
export * from "./field.js";
export * from "./control.js";
export * from "./trace.js";
export * from "./beat.js";
export * from "./filter.js";
export * from "./biquad.js";
export * from "./chain.js";
export * from "./analyze.js";
export * from "./motion.js";
export * from "./sample.js";
export * from "./fit.js";
export * from "./complex.js";
export * from "./vecmat.js";
export * from "./stats.js";
export * from "./probability.js";
export * from "./dynamics.js";
export * from "./ecology.js";
export * from "./signal.js";
export * from "./correlation.js";
export * from "./controlTransfer.js";
export * from "./clockEstimation.js";
export * from "./curves.js";
export * from "./predicates.js";
export * from "./poisson.js";
export * from "./spring.js";
export * from "./explain.js";
export * from "./export.js";
export * from "./failures.js";
export * from "./gamut.js";
export * from "./callables.js";

// ---------------------------------------------------------------------------
// Shared failure codes surfaced by this framework (diagnose/explain channel):
// the canonical frozen vocabulary lives in failures.ts and is re-exported
// through the export block above, so callables.ts can share it without an
// import cycle. Single source of truth.
// ---------------------------------------------------------------------------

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
      "quantile/percentiles use the documented type-7 linear interpolation matching summarize median/Q1/Q3, bounded to 65536 values and 256 probabilities",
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
    id: "maths.correlation",
    roles: ["estimator", "analysis"],
    guarantees: [
      "Pearson r and mean-centred biased sample autocorrelation are bounded to 4096 finite samples and 1024 lags",
      "zero-variance inputs refuse RANGE rather than returning NaN or a fabricated association",
      "Student-t mean intervals report their confidence, degrees of freedom, critical value, margin and normality caveat explicitly",
    ],
  },
  {
    id: "maths.control_transfer",
    roles: ["control", "mapping"],
    guarantees: [
      "eight named transfer curves are total maps from float64 to [0, 1], with NaN -> 0 and explicit out-of-range clamping",
      "one-pole smoothing uses expm1, is allocation-free and stays inside the convex hull of prev and target",
      "soft pickup fails closed on non-finite or out-of-range inputs; Connect owns mapping state and contracts",
    ],
  },
  {
    id: "maths.clock_estimation",
    roles: ["estimator", "analysis"],
    guarantees: [
      "Theil-Sen drift returns Connect's DriftEstimate shape from at most 512 observations and bounded pairwise slopes",
      "BPM smoothing uses an explicit convergence window (<=5% old error after one window) and is advisory; Connect SharedClock remains authoritative",
      "all estimator refusals are returned as data for non-finite, non-positive, non-monotonic or invalid-window inputs",
    ],
  },
  {
    id: "maths.curves",
    roles: ["geometry", "sampling"],
    guarantees: [
      "arc-length polyline resampling is bounded to 4096 input/output points, coordinates and total length <=1e6",
      "count, spacing and fractions modes have explicit endpoint/closure rules; closed count/spacing never duplicates the closing sample unless fractions requests it",
      "tangents are unit direction-of-travel vectors with deterministic vertex averaging; normals are left-hand perpendiculars; duplicate points are collapsed explicitly",
    ],
  },
  {
    id: "maths.planar_predicates",
    roles: ["geometry", "oracle"],
    guarantees: [
      "orientation and intersection classifications take an explicit positive caller tolerance and echo it; coordinates are never silently snapped",
      "segment intersections distinguish none, point and collinearOverlap with parameters on both segments; polylines are bounded to 256 vertices and 4096 reported hits",
      "polygon area/winding and boundary-aware point-in-polygon report signed/abs area, orientation, winding number and boundary location explicitly",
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
    id: "maths.spectrum",
    roles: ["estimator", "analysis"],
    guarantees: [
      "bounded offline spectral analysis of rendered sample arrays: window at most 2048 points, at most 64 frames, all bounds refused explicitly",
      "dominance ranks local magnitude maxima with parabolic sub-bin interpolation inside one analysed frame only; windowing shoulders, DC, Nyquist and anything below the 1e-12 noise floor are never claimed",
      "DC and Nyquist are excluded from dominance; silent and DC-only frames report an empty dominant list rather than a fabricated argmax",
    ],
  },
  {
    id: "maths.control",
    roles: ["generator", "control"],
    guarantees: [
      "every generator emits the frozen baby.maths.control-signal.v1 wire shape ({t, x, envelope} points) consumed by the Connect control_signal_to_control adapter",
      "values stay inside the normalised [-1, 1] domain by construction, never after silent clamping; boundary behaviour is declared up front (reflect or clamp)",
      "randomness only enters through the std seeded engine and the seed is recorded in the signal",
    ],
  },
  {
    id: "maths.trace",
    roles: ["generator", "control"],
    guarantees: [
      "every trace emits x/y position channels as frozen control-signal.v1 records on the wire Connect adapters already read",
      "circle, logarithmic-spiral and lissajous paths stay inside [-1, 1] by construction (radii and amplitudes validated before any sample is drawn), never after clamping",
      "fieldAlongPath records field values exactly as evaluated over the sampled points: no normalisation, no clamping, and non-finite values refuse the whole record",
    ],
  },
  {
    id: "maths.filter",
    roles: ["signal", "control"],
    guarantees: [
      "one-pole exponential filters (lowpass and highpass) with an explicit cutoff in Hz: alpha = 1 - exp(-2*pi*fc/fs), the exact recursion stated in every record",
      "filterControl filters only the x channel of a frozen control-signal.v1 record and copies the envelope unfiltered, on the same t grid, refusing non-uniform grids",
      "inputs validate first: cutoffs must stay inside (0, Nyquist), streams must be finite and non-empty within the 4096-point ceiling; a refusal happens before any sample is drawn",
      "second-order sections (biquad, RBJ cookbook): lowpass2, highpass2, bandpass, notch, allpass, peaking and lowshelf/highshelf (gainDb +/-36; shelves use the RBJ Q-variant alpha = sin(w0)/(2Q), DC/Nyquist gains A^2 and 1, |H(fc)| = A) with an explicit Q <= 32, exact difference equation in every record, steady-DC priming so a constant is steady from the first sample (within double rounding) and DC is annihilated exactly by highpass2/bandpass",
    ],
  },
  {
    id: "maths.beat",
    roles: ["control"],
    guarantees: [
      "sampleAtBeats bridges any frozen control-signal.v1 record to Music's exact rational {n, d} beat clock; t is beat x secondsPerBeat in double arithmetic, honestly approximate",
      "every beat is validated (integer n >= 0, integer d >= 1) before any probe is computed; a malformed beat refuses the whole record",
      "step-fold mode reproduces the gfx.event_fold_value semantics (last sample at-or-before the beat, 0 before the first); linear-interp flags held endpoints with clamped rather than altering values",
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
  {
    id: "maths.gamut",
    roles: ["converter", "mapping"],
    guarantees: [
      "OKLCH gamut mapping preserves L and h exactly and reduces only chroma (bounded bisection, <= 32 steps, 1e-6 chroma tolerance)",
      "in-gamut colours pass through untouched (chromaScale 1, iterations 0) and mapped colours are inside the sRGB cube up to 2e-6 channel tolerance (the measured conversion noise floor)",
      "refusals are explicit for non-finite or out-of-domain L/C/h before any conversion runs",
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

const TRACE_EXAMPLE: ExecutableExample = {
  title: "Spiral trace stepper: quarter turns with a shrinking radius",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let k = step_idx + 1
      let quad = k % 4
      let r = 1 - k / 16
      let x = if quad == 0 { r } else { if quad == 1 { 0 } else { if quad == 2 { -r } else { 0 } } }
      let y = if quad == 0 { 0 } else { if quad == 1 { r } else { if quad == 2 { 0 } else { -r } } }
      { state: x * 100 + y, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const BEAT_EXAMPLE: ExecutableExample = {
  title: "Beat-clock stepper: values on a swung rational grid",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let e = step_idx % 4
      let swing = if e == 0 { 0 } else { if e == 2 { 1 } else { e } }
      let beat = (step_idx + swing) / 2
      { state: beat * 100 + swing, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const FILTER_EXAMPLE: ExecutableExample = {
  title: "Smoothing a noisy readout with a one-pole lowpass",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let raw = (1000 * step_idx % 17) / 17 - 0.5
      let smoothed = raw * raw * 400 + 100
      { state: smoothed, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const BIQUAD_EXAMPLE: ExecutableExample = {
  title: "Resonant two-pole readout: emphasising a slow band",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let phase = step_idx % 16
      let band = phase < 8
      { state: if band { 1 } else { 0 }, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const SPECTRUM_ANALYSIS_EXAMPLE: ExecutableExample = {
  title: "Square carrier sample stream: odd harmonics for analyzeSpectrum",
  source: `
    on go(step_idx: num) -> { state: num, actions: list<action> } {
      let phase = step_idx % 8
      let high = phase < 4
      { state: if high { 1 } else { -1 }, actions: [] }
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
  {
    symbolId: "baby.maths#spectrumAnalysis",
    explanation:
      "Bounded offline spectral analysis for rendered sample arrays (Sound-facing): a Hann (or boxcar) window of at most 2048 points hops across the samples through the bounded radix-2 FFT, and every frame reports raw RMS plus the dominant local magnitude maxima (non-DC, non-Nyquist, windowing shoulders excluded) with window-normalised amplitudes (a bin-centred sinusoid of amplitude A reads about A) and parabolic sub-bin interpolation. Silent frames and DC-only content honestly report an empty dominant list under either window; magnitudes at or below the 1e-12 noise floor are never claimed.",
    examples: [SPECTRUM_ANALYSIS_EXAMPLE],
    compositionNotes:
      "Renders become evidence: analyse a rendered clip, read its dominant carriers and envelope, then compare successive takes without listening. Out-of-window behaviour and between-bin attenuation are unclaimed by contract.",
    diagnosticsHints: [
      "BAD_COUNT: samples shorter than the window; render more samples or pass a smaller windowSize.",
      "SIZE_LIMIT: more than 64 frames needed for the hop/window choice; increase hop or shrink the window, or analyse a shorter render.",
    ],
  },
  {
    symbolId: "baby.maths#controlSignals",
    explanation:
      "One-call builders for the frozen baby.maths.control-signal.v1 wire shape: analytic LFOs (sine/triangle/square), piecewise-linear ADSR envelopes on a constant carrier, linear/geometric ramps, seeded bounded jitter walks (std Mulberry32 via stats.sampleUniform, reflect or clamp at the boundaries) and the damped-oscillation physics signal normalised by its initial phase-plane radius with the analytic exp(-gamma*t) envelope and underdamped carrier. All points land on a fixed dt grid and every signal records its method and sample rate (and its seed when random). Values stay in [-1, 1] by construction; refusals fire before any value is drawn.",
    examples: [ORBIT_CONTROL_EXAMPLE],
    compositionNotes:
      "Feed control straight into the Connect control_signal_to_control adapter (x * envelope * gain per step); jitter walks replay identically with recorded seeds and dampedControl pairs with fftReal for physics-shaped spectra.",
    diagnosticsHints: [
      "RANGE: a spec value left the normalised [-1, 1] domain by construction (|offset| + amp > 1, exponential ramp from a non-positive endpoint, overdamped or zero-radius damped cell); restate the spec inside the domain.",
      "BAD_SEED/BAD_COUNT: the jitter walk inherits the std seeded engine safe-integer seed and step-count rules from stats.sampleUniform.",
    ],
  },
  {
    symbolId: "baby.maths#traceSampling",
    explanation:
      "Planar path traces for render coupling: circle, logarithmic-spiral and lissajous paths sampled on a fixed dt grid, each emitted as x and y position channels in the frozen control-signal.v1 shape Connect adapters already read. Radii and amplitudes are validated inside (0, 1] before any sample is drawn, so coordinates stay in [-1, 1] by construction; the envelope stays 1 because the shape IS the signal. fieldAlongPath evaluates any validated 2-D field expression tree at the same points: scalar fields give a value stream, V2 fields give per-frame displacement vectors, recorded exactly as evaluated.",
    examples: [TRACE_EXAMPLE],
    compositionNotes:
      "Drive a sprite along a recorded path, colour by the field values along it, or flow particles by V2 vector samples — all replayable from the frozen record without re-evaluating the field at runtime. Pair with the Connect control adapters exactly like the generator family.",
    diagnosticsHints: [
      "BAD_PATH: unknown path name; use circle, spiral or lissajous.",
      "NON_FINITE: the field hit a non-finite value at a sampled point (e.g. division by a zero coordinate); the whole record is refused rather than dropping the sample.",
    ],
  },
  {
    symbolId: "baby.maths#beatSampling",
    explanation:
      "Beat-domain sampling: evaluate any frozen baby.maths.control-signal.v1 record at exact rational beats {n, d} — the clock Music's fold exports carry (tempoBpm 98/1, micro-timed onsets like 14779/480). linear-interp probes bracket the beat on the signal's own t grid and interpolate; outside the span the nearest endpoint is held and flagged clamped. step-fold returns the last sample at-or-before the beat and 0 before the first, matching the gfx.event_fold_value step-fold semantics the folds declare. All beats are validated before any probe is drawn, so a malformed beat refuses the whole record.",
    examples: [BEAT_EXAMPLE],
    compositionNotes:
      "Read Music's fold onsets directly, sample the frozen channels at those exact beats, and hand renderers per-onset values with zero interpolation drift — no finer-dt regeneration is ever needed. Pair with traceControl/fieldAlongPath records and the Connect control adapters exactly like the generator family.",
    diagnosticsHints: [
      "BAD_BEAT: a beat (or tempoBpm) {n, d} with non-integer parts or d < 1; rationals must carry integer n >= 0 and integer d >= 1.",
      "BAD_MODE: mode must be \"linear-interp\" or \"step-fold\".",
      "EMPTY: the control record carries no points.",
    ],
  },
  {
    symbolId: "baby.maths#onePoleFilters",
    explanation:
      "One-pole recursive (IIR) filters with an explicit cutoff: alpha = 1 - exp(-2*pi*fc/fs), the classic exponential recursion y[k] = y[k-1] + alpha*(x[k] - y[k-1]) for the lowpass and x[k] minus the shared state for the highpass (DC decays as (1-alpha)^k). filterSamples smooths a bounded finite stream; filterControl filters the x channel of any frozen control-signal.v1 record on its own uniform grid and copies the envelope unfiltered. The state is primed from the first sample (zero-delay) and every record states its exact difference equation. onePoleGain exposes the steady-state magnitude response and onePoleResponse exposes magnitude, phase and analytic group delay (-d(phase)/dw in samples and seconds; the one-pole lowpass delay turns negative near Nyquist as its phase returns to zero) so renderers can reason about attenuation and lag before committing a cutoff; onePoleResponse refuses RANGE where the highpass numerator vanishes (DC and integer multiples of the sample rate). A cutoff whose alpha rounds to 0 refuses RANGE (too small relative to the sample rate), and a recursion that would overflow to a non-finite value from extreme finite inputs refuses RANGE before any non-finite sample escapes. onePoleCutoffHz inverts onePoleAlpha (fc = -fs ln(1 - alpha) / (2 pi)), bridging expSmooth smoothing factors and filterControl cutoffs; alpha at or above the Nyquist edge 1 - exp(-pi) ~ 0.956786, or so small that the cutoff underflows to 0, refuses RANGE. onePoleRiseTimeSeconds reports the analytic continuous 10-90% rise ln(9)/(2 pi fc) of the same exponential recursion (tau = 1/(2 pi fc)), and onePoleCutoffForRiseTime inverts it (fc = ln(9)/(2 pi riseSeconds)), validating the result stays below Nyquist with alpha > 0; note stepResponseMetrics interpolates linearly between samples, so measured step rise approximates this analytic rise within interpolation error. onePoleSettlingTimeSeconds reports the analytic continuous 2% settling time ln(50)/(2 pi fc), and onePoleCutoffForSettlingTime inverts it (fc = ln(50)/(2 pi settlingSeconds)) with the same RANGE validations; stepResponseMetrics reports the integer sample index ceil of the analytic time in samples, so measured settlingSeconds is at least this analytic time and less than one sample longer except at exact band boundaries. onePoleTimeDesign bundles one cutoff's frozen design record (alpha, tauSeconds = 1/(2 pi fc), riseTimeSeconds, settlingTimeSeconds, nyquistHz, cutoffFractionOfNyquist) by composing those helpers without new filtering arithmetic, refusing RANGE through them. bandLimitSpanOctaves and bandLimitCorners add the geometric octave-span design pair for the band-limit cascade: span = log2(high/low), and corners low = center*2^(-span/2), high = center*2^(span/2) with sqrt(low*high) = center up to rounding; both validate the same RANGE corner rules (in (0, Nyquist), low < high, alpha > 0), and bandLimitCorners returns a frozen record directly usable as a BandLimitSpec. Honesty note: the geometric centre of corner cutoffs is a design parameter, not a guaranteed peak frequency or unity-gain centre of the cascaded one-pole response. bandLimitTimeDesign(lowCutoffHz, highCutoffHz, sampleRateHz) summarises the cascade as a frozen { kind, lowCutoffHz, highCutoffHz, spanOctaves, sampleRateHz, lowCorner, highCorner } composing bandLimitSpanOctaves with one frozen OnePoleTimeDesign per corner and no new filtering arithmetic (corners designed independently; no realised-crossover claim). bandLimitResponseSummary(lowCutoffHz, highCutoffHz, sampleRateHz) is the anchor summary: span from bandLimitSpanOctaves, gains from bandLimitGain at DC (exactly 0), the geometric centre sqrt(low*high) and Nyquist, plus the centre magnitude/phase/group-delay triple from bandLimitResponse (which refuses DC, so DC is gain-only); centreGain and centerMagnitude agree within 1e-12. asymSmoothRiseDesign composes onePoleCutoffForRiseTime and onePoleAlpha for the asymmetric smoothing pair: each analytic continuous 10-90% attack-rise or release-fall target maps to fc = ln(9)/(2*pi*seconds) and its alpha, returning a frozen record directly usable as an AsymSmoothSpec (for a one-pole recursion the 10-90% fall of a downward step has the same analytic time constant as the 10-90% rise of an upward step; no ordering between attack and release is imposed; measured step metrics approximate these analytic times within linear interpolation error and asymSmoothStepResponse upward step exercises only attackAlpha; asymSmoothFallResponse characterises the downward step [1, 0, 0, ...] applied at sample 1 so releaseAlpha is exercised (attackAlpha recorded but not exercised), measuring metrics via stepResponseMetrics on the complement 1 - y: fallTime is the 90%-to-10% drop time, settling the 2% band around finalValue 0, monotone is reported). asymSmoothTimeDesign composes asymSmoothRiseDesign with asymSmoothStepResponse and asymSmoothFallResponse into one frozen record carrying the targets, cutoffs, alphas, analytic tau = 1/(2*pi*fc) per corner, nyquistHz, each cutoff fraction of Nyquist in (0, 1), and the frozen upwardStep and downwardStep records; no new filtering arithmetic). slewLimitRiseTimeSeconds returns the analytic 10-90% rise 0.8/maxRatePerSecond of the slew-rate limiter, and slewLimitRateForRiseTime is its inverse maxRatePerSecond = 0.8/riseSeconds validated through the shipped slewStepFor; it returns frozen { maxRatePerSecond, sampleRateHz, riseTimeSeconds, maxStep }, directly usable as a SlewLimitSpec, with no new filtering arithmetic (values rate-independent apart from representability; measured linear-interpolated step rise equals the analytic value within rounding). bandLimitSamples and bandLimitControl compose one-pole highpass then lowpass into a band-limit cascade; each section is primed from its first input, a constant stream comes out identically zero, and lowCutoffHz >= highCutoffHz refuses RANGE. bandLimitGain and bandLimitResponse report the cascade steady-state magnitude, phase and analytic group delay (explicit sampleRateHz required; phase wrapped to (-pi, pi]; DC refuses RANGE where the highpass vanishes). asymSmoothSamples and asymSmoothControl use asymmetric one-pole smoothing: attackCutoffHz on rises, releaseCutoffHz on falls, state primed from x[0] so constants pass unchanged and output never overshoots the input range; equal corners reduce exactly to the one-pole lowpass. slewLimitSamples and slewLimitControl clamp consecutive changes to maxRatePerSecond / sampleRateHz: state primed from x[0], constants pass unchanged, output stays within the input range, and a limit above every input jump passes the input identically; no finite input can overflow the clamp. stepResponseMetrics characterises any unit-step response trace (10-90% rise with linear interpolation, peak overshoot relative to finalValue, 2% settling sample, monotonicity; RANGE when the trace does not reach 90% or end inside the 2% band, or finalValue is 0); onePoleStepResponse characterises a one-pole lowpass with the unit step applied at sample 1 (zero-delay priming holds a sample-0 step at steady state), checking alpha and finalValue 1, and refuses highpass RANGE because its DC gain is 0. asymSmoothStepResponse and slewLimitStepResponse characterise the time-varying stages on the same sample-1 unit step, both settling to finalValue 1: asymSmooth rises exactly as a one-pole lowpass with attackAlpha (releaseAlpha recorded but never exercised by an upward step), and slewLimit is the exact linear ramp y[k] = min(k * maxStep, 1) with maxStep = maxRatePerSecond / sampleRateHz, so its rise, settling and zero overshoot follow from that ramp; both refuse missing/non-finite explicit sampleRateHz or non-integer maxSamples BAD_INPUT, out-of-range maxSamples or unrisen/unsettled windows RANGE, and propagate stage cutoff/rate refusals unchanged. filterChainSamples and filterChainControl apply a bounded non-empty array of stages (op: lowpass, highpass, biquad, bandLimit, asymSmooth or slewLimit; at most CHAIN_LIMITS.maxStages = 16) IN ORDER, forwarding each spec unchanged to its shipped stage function with no new arithmetic; the first stage refusal aborts the chain, sample stages require explicit rates, control stages derive from the grid unless stated, the envelope is copied unfiltered, generator carries every stage suffix in order, and method names the chain length plus the final stage equation. filterChainResponse returns the steady-state magnitude, phase in (-pi, pi] and true group delay of an all-LTI chain (one-pole lowpass/highpass, biquad, bandLimit) as the product of the shipped stage magnitudes and sums of their phases and group delays; any asymSmooth or slewLimit stage refuses RANGE because no frequency response exists for a time-varying stage. filterChainResponsePoints(freqsHz, stages) evaluates filterChainResponse at each frequency in a declared non-empty bounded grid (at most 4096 finite frequencies >= 0) and returns a frozen array of frozen { freqHz, magnitude, phaseRad, groupDelaySamples, groupDelaySeconds } points; EMPTY for empty/non-array, BAD_COUNT above 4096, and all frequency/stage refusals propagate before any point escapes. The two response helpers share one validated all-LTI chain check, so the grid validates its chain once and names filterChainResponsePoints in its refusal messages. filterChainFrequencySummary(freqsHz, stages) composes filterChainResponsePoints and filterChainDcSummary into one frozen summary { kind, stageCount, sampleRateHz, nyquistHz, dcSummary, points } with no filtering arithmetic of its own; all grid and DC-summary refusals propagate unchanged. filterChainCapabilities(stages) returns a frozen descriptor { kind, stageCount, sampleRateHz, dcGain, allLti, supportsResponse, supportsStepResponse } from the shipped DC summary validation with no filtering arithmetic: supportsResponse = allLti and supportsStepResponse = dcGain !== 0, with refusals propagating unchanged. filterChainAnalysis(freqsHz, stages, maxSamples = 512) is the one-call composition: validates through the shipped DC summary, reports capabilities, then runs filterChainFrequencySummary only when supportsResponse and filterChainStepResponse only when supportsStepResponse (the other null); capability-first parameter semantics mean freqsHz and maxSamples are validated only when their analysis runs. filterChainFootprint(stages) is the uniform stage table: one frozen { index, op, biquadKind?, parameters, dcGain } descriptor per stage where parameters echo every numeric stage field except sampleRateHz and dcGain comes from the shipped DC summary, with the DC summary's refusals propagating unchanged. filterChainControlSummary(signal, stages) runs the shipped filterChainControl and projects only its shape — stageCount, grid sampleRateHz, pointCount, chain-suffixed generator and full method string — as a frozen record with no filtering arithmetic; control-path refusals (including grid-derived rates, which unlike the sample path do not require a per-stage rate) propagate unchanged. filterChainStepResponse runs the sample-1 unit step through filterChainSamples and measures it with stepResponseMetrics against finalValue = product of shipped LTI DC gains (time-varying stages contribute steady-state gain 1), refusing zero-DC chains RANGE, non-LTI rate mismatches or missing rates BAD_INPUT, and propagating stage/maxSamples/window refusals unchanged. filterChainDcSummary validates the same stage list and shared explicit rate, then reports frozen per-stage { index, op, dcGain } entries from the shipped LTI DC gain helpers (time-varying stages validated through their shipped runners and reporting steady-state gain 1) plus chainDcGain = product of stage gains; unlike the step response it is defined for zero-DC chains too, refusing only non-finite gains. filterChainTimeDesign composes filterChainDcSummary and filterChainStepResponse with the same maxSamples window into one frozen record { kind, stageCount, sampleRateHz, allLti, dcSummary, stepResponse }, where allLti is true exactly when no stage is asymSmooth or slewLimit; refusals propagate unchanged, including the zero-DC RANGE from the step helper.",
    examples: [FILTER_EXAMPLE],
    compositionNotes:
      "Compose with the generator family (lfoControl/jitterWalkControl/dampedControl) for motion smoothing and signal cleaning, with traceControl records for path smoothing, and with fftReal/analyzeSpectrum to evidence the achieved attenuation. The FIR moving-average family in signal.ts answers window-shaped needs; this one-pole family answers cutoff-in-Hz needs with constant memory.",
    diagnosticsHints: [
      "RANGE: cutoffHz must be a finite number in (0, Nyquist); sampleRateHz must be finite and positive; onePoleResponse refuses where the highpass response vanishes (DC and integer multiples of the sample rate); cutoffs whose alpha rounds to 0 refuse; output overflow to non-finite refuses; onePoleCutoffHz refuses alpha outside (0, 1 - exp(-pi)); onePoleRiseTimeSeconds and onePoleCutoffForRiseTime refuse RANGE for non-positive/non-finite rate, cutoff or rise, cutoff outside (0, Nyquist), alpha underflow, or a rise requiring a cutoff at/above Nyquist or underflowing to 0; onePoleSettlingTimeSeconds and onePoleCutoffForSettlingTime refuse RANGE with the same rate, cutoff, alpha-underflow and Nyquist-edge rules for a 2% settling target; onePoleTimeDesign refuses RANGE with the same rate/cutoff/alpha/Nyquist rules and requires 0 < cutoffFractionOfNyquist < 1; bandLimitSpanOctaves and bandLimitCorners refuse RANGE for non-finite/non-positive rate or arguments, unrepresentable corners, reversed or equal corners, corners at/above Nyquist, alpha underflow, and non-finite or zero span; bandLimitTimeDesign propagates those RANGE refusals unchanged from bandLimitSpanOctaves and onePoleTimeDesign; bandLimitResponseSummary propagates the same RANGE family from bandLimitSpanOctaves plus any bandLimitGain/bandLimitResponse refusal, and its geometric-centre guard refuses non-finite or zero centres; asymSmoothRiseDesign propagates the onePoleCutoffForRiseTime RANGE refusals for attack and release targets, rate, Nyquist and alpha underflow without imposing attack/release order; slewLimitRiseTimeSeconds and slewLimitRateForRiseTime refuse RANGE on non-positive/non-finite rate, rise or rate target, and overflow/underflow of the rate or per-sample step; bandLimitSamples and bandLimitControl refuse lowCutoffHz >= highCutoffHz and corners outside (0, Nyquist); bandLimitGain and bandLimitResponse require an explicit rate (BAD_INPUT when omitted) and bandLimitResponse refuses RANGE at DC where the highpass vanishes; asymSmoothSamples and asymSmoothControl refuse corners outside (0, Nyquist) and missing/non-finite explicit rate as BAD_INPUT, and overflow as RANGE; slewLimitSamples and slewLimitControl refuse a non-positive/non-finite limit, zero/negative rate, or a per-sample step that overflows or underflows to 0 as RANGE, and missing/non-finite explicit rate as BAD_INPUT; stepResponseMetrics refuses finalValue 0 and unsettled/unrisen windows as RANGE; onePoleStepResponse refuses highpass RANGE (zero DC gain) and non-integer maxSamples as BAD_INPUT, maxSamples outside [2, 4096] as RANGE; asymSmoothStepResponse, asymSmoothFallResponse, asymSmoothTimeDesign and slewLimitStepResponse refuse invalid cutoffs or maxRatePerSecond RANGE, unrisen/unsettled windows RANGE, and maxSamples outside [2, 4096] RANGE.",
      "BAD_INPUT: non-uniform control grids refuse (derive the rate or resample first); spec.kind must be lowpass or highpass; onePoleGain and onePoleResponse need an explicit sampleRateHz; onePoleStepResponse, asymSmoothStepResponse, asymSmoothFallResponse and slewLimitStepResponse need an explicit sampleRateHz; slewLimitRateForRiseTime validates its sample rate as a numeric range rather than a spec field; asymSmoothTimeDesign validates targets and sampleRateHz as numeric ranges and propagates step-helper maxSamples refusals; filterChainSamples and filterChainControl refuse empty/non-array stages as EMPTY, more than CHAIN_LIMITS.maxStages stages as BAD_COUNT, unknown/missing stage op as BAD_INPUT, and propagate each stage's own refusal unchanged; filterChainResponse additionally refuses non-LTI stages RANGE, missing/non-finite/mismatched stage rates BAD_INPUT, negative/non-finite freqHz RANGE, and stage-level vanishing-numerator refusals unchanged.",
      "NON_FINITE/EMPTY/BAD_COUNT: streams must be finite, non-empty and within the 4096-point ceiling.",
    ],
  },
  {
    symbolId: "baby.maths#biquadFilters",
    explanation:
      "Second-order (biquad) filters via the RBJ cookbook bilinear transform: lowpass2, highpass2, bandpass (constant 0 dB peak), notch (band-stop zero at fc), allpass (unit magnitude), peaking (gainDb boost/cut, |H(fc)| = A^2), and lowshelf/highshelf (RBJ Q-variant alpha = sin(w0)/(2Q), gainDb boost/cut, DC/Nyquist gains A^2 and 1, |H(fc)| = A; with q = 1/sqrt2 the shelf magnitude response is monotone with no plateau overshoot, though its unit-step response still overshoots slightly — about 3.9% at 12 dB — because a monotone frequency response does not imply a monotone step response) with an explicit Q. The exact difference equation y[k] = b0*x[k] + b1*x[k-1] + b2*x[k-2] - a1*y[k-1] - a2*y[k-2] runs in direct form II transposed with steady-DC priming: a constant is steady from the first sample within double rounding and DC is annihilated exactly by highpass2/bandpass. biquadSamples filters a bounded finite stream; biquadControl filters the x channel of any frozen control-signal.v1 record on its own uniform grid and copies the envelope unfiltered. biquadGain exposes the steady-state magnitude and biquadResponse exposes magnitude, phase and group delay (-d(phase)/dw in samples and seconds) so renderers can reason about resonance and lag before committing a cutoff; biquadResponse refuses when the numerator vanishes (phase undefined); resonance is capped at Q <= 32 and stability is checked (pole radius) before any sample is drawn. The bilinear transform prewarps frequency: exact at fc, approximately analog elsewhere — every record says so. A cutoff where 1 - cos w0 rounds to 0 refuses RANGE (coefficients degenerate), and a direct-form recursion that would overflow to a non-finite value from extreme finite inputs refuses RANGE before any sample escapes. biquadQForBandwidth and biquadBandwidthHz move between a resonance width in Hz (geometrically centred on the cutoff) and q via the RBJ cookbook relation, refusing RANGE above the q cap; the realised -3 dB width matches the request to about 1% while cutoff stays at or below fs/4 and warps wider near Nyquist. shelfQForSlope and shelfSlopeForQ convert exactly between the cookbook S-variant shelf slope S and our Q-variant shelf q at a given gainDb (A = 10^(gainDb/40), radicand (A+1/A)*(1/S-1)+2; slope 1 gives q = 1/sqrt2 for every gain), refusing RANGE on non-positive radicand, q underflow, or q above the cap 32. biquadStepResponse characterises the unit-step response of any nonzero-DC-gain section (lowpass2, notch, allpass, peaking, lowshelf, highshelf) with the step applied at sample 1, final value = biquadGain(0, spec) (so lowshelf settles to A^2), and metrics from stepResponseMetrics. biquadTimeDesign bundles a frozen one-call time-design summary for any such nonzero-DC-gain section by composing biquadCoefficients, biquadGain(0, spec) and biquadStepResponse with no new filtering arithmetic, carrying kind, cutoffHz, q, sampleRateHz, optional gainDb, frozen coefficients, dcGain (equal to stepResponse.finalValue) and frozen stepResponse, with the same explicit-rate, maxSamples, BAD_INPUT and RANGE refusals; highpass2 and bandpass refuse RANGE because their DC gain is 0 and a unit step decays back to zero.",
    examples: [BIQUAD_EXAMPLE],
    compositionNotes:
      "Compose with the one-pole family for cascade comparisons (a 12 dB/octave resonant slope against the 6 dB/octave exponential), with the generator family for motion with overshoot, and with fftReal/analyzeSpectrum to evidence the achieved band emphasis. biquadControl observes the same wire contracts as the one-pole family: same t grid, envelope unfiltered, refusal before any sample is drawn.",
    diagnosticsHints: [
      "RANGE: cutoffHz must be a finite number in (0, Nyquist); q must be finite, positive and <= 32; gainDb must lie in +/-36 dB for peaking, lowshelf and highshelf; unstable sections refuse; cutoffs where 1 - cos w0 rounds to 0 refuse; output overflow to non-finite refuses; biquadQForBandwidth and biquadBandwidthHz refuse non-positive or non-finite bandwidth, q outside (0, 32] and cutoffs outside (0, Nyquist); biquadStepResponse refuses highpass2 and bandpass RANGE (zero DC gain), unsettled/unrisen windows RANGE, and maxSamples outside [2, 4096] RANGE; biquadTimeDesign propagates the same biquadStepResponse RANGE refusals (zero DC gain, unsettled/unrisen windows, out-of-range maxSamples); shelfQForSlope rejects slope outside finite positive values or a non-positive radicand, and both shelf design helpers refuse gainDb outside +/-36 dB, q outside (0, 32], or underflow to 0.",
      "BAD_INPUT: non-uniform control grids refuse; spec.kind must be lowpass2, highpass2, bandpass, notch, allpass, peaking, lowshelf or highshelf; peaking, lowshelf and highshelf require a finite gainDb and all other kinds refuse gainDb; biquadGain, biquadResponse, biquadStepResponse and biquadTimeDesign need an explicit sampleRateHz; non-integer maxSamples refuses BAD_INPUT.",
      "NON_FINITE/EMPTY/BAD_COUNT: streams must be finite, non-empty and within the 4096-point ceiling.",
    ],
  },
]);

// ---------------------------------------------------------------------------
// Framework contribution (Antigravity wires central registration)
// ---------------------------------------------------------------------------

/**
 * Local `baby.maths` contribution: the SIMON-callable BABY_MATHS_LIBRARY
 * (closed types over the canonical families, Graphics wrapper pattern),
 * overlays for every engine family and callable, plus checked Layer C
 * docs/examples. The library rides this contribution exactly like Graphics;
 * central registration stays Antigravity's (src/library/ via baby/registry.ts)
 * and nothing here registers itself or grants authority.
 */
export const BABY_MATHS_CONTRIBUTION: BabyFrameworkContribution = Object.freeze({
  framework: "maths" as const,
  pureLibraries: [BABY_MATHS_LIBRARY],
  overlays: { ...familyOverlays(), ...MATHS_CALLABLE_OVERLAYS },
  docs: [...MATHS_DOCS, ...MATHS_CALLABLE_DOCS],
  examples: [...MATHS_EXAMPLES, ...MATHS_CALLABLE_EXAMPLES],
});

export * as spatial from './spatial.js';
export * as implicit from './implicit.js';
export * as euclidean from './euclidean.js';
