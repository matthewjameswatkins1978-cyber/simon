// SIMON-BABY-MATHS-002 batch 20: bounded filter-stage chains.
//
// A renderer or controller often needs a short pipeline (smooth, then limit
// slew, then band-limit) rather than one filter at a time. The chain applies
// an explicit, bounded list of shipped filter stages IN ORDER, forwarding each
// stage's spec unchanged to its own shipped function. Nothing new is computed:
// every stage refuses before drawing a sample exactly as it does alone, and
// the first refusal stops the chain with nothing returned.
//
// Provenance: each stage appends its own suffix to the generator string, so
// the final control record's generator carries the full stage trail in order.
// The method string names the chain length and preserves the final stage's
// exact equation. No aggregated frequency response is claimed for a chain
// that contains a time-varying stage (asymSmooth, slewLimit).
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";
import { type ControlSignalV1 } from "./control.js";
import {
  filterSamples,
  filterControl,
  onePoleResponse,
  onePoleGain,
  bandLimitSamples,
  bandLimitControl,
  bandLimitGain,
  bandLimitResponse,
  stepWindow,
  stepResponseMetrics,
  type StepResponseMetrics,
  asymSmoothSamples,
  asymSmoothControl,
  slewLimitSamples,
  slewLimitControl,
} from "./filter.js";
import {
  type BiquadKind,
  biquadSamples,
  biquadControl,
  biquadGain,
  biquadResponse,
} from "./biquad.js";

/** Stage count ceiling keeps a pipeline bounded. */
export const CHAIN_LIMITS = Object.freeze({
  maxStages: 16,
});

export type FilterChainStage =
  | {
      readonly op: "lowpass" | "highpass";
      readonly cutoffHz: number;
      readonly sampleRateHz?: number;
    }
  | {
      readonly op: "biquad";
      readonly kind: BiquadKind;
      readonly cutoffHz: number;
      readonly q: number;
      readonly gainDb?: number;
      readonly sampleRateHz?: number;
    }
  | {
      readonly op: "bandLimit";
      readonly lowCutoffHz: number;
      readonly highCutoffHz: number;
      readonly sampleRateHz?: number;
    }
  | {
      readonly op: "asymSmooth";
      readonly attackCutoffHz: number;
      readonly releaseCutoffHz: number;
      readonly sampleRateHz?: number;
    }
  | {
      readonly op: "slewLimit";
      readonly maxRatePerSecond: number;
      readonly sampleRateHz?: number;
    };

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

function stageRecord(stage: unknown, index: number): Record<string, unknown> {
  if (typeof stage !== "object" || stage === null) {
    return fail("BAD_INPUT", `stages[${index}] must be an object with a known op`);
  }
  return stage as Record<string, unknown>;
}

function stageOp(stage: unknown, index: number): FilterChainStage["op"] {
  const rec = stageRecord(stage, index);
  const op = rec.op;
  if (
    op !== "lowpass" &&
    op !== "highpass" &&
    op !== "biquad" &&
    op !== "bandLimit" &&
    op !== "asymSmooth" &&
    op !== "slewLimit"
  ) {
    return fail(
      "BAD_INPUT",
      `stages[${index}].op must be lowpass, highpass, biquad, bandLimit, asymSmooth or slewLimit`,
    );
  }
  return op;
}

function validateStages(stages: unknown): readonly FilterChainStage[] {
  if (!Array.isArray(stages) || stages.length === 0) {
    return fail("EMPTY", "stages must be a non-empty array of filter stages");
  }
  if (stages.length > CHAIN_LIMITS.maxStages) {
    return fail(
      "BAD_COUNT",
      `stages has ${stages.length} entries; the chain ceiling is ${CHAIN_LIMITS.maxStages}`,
    );
  }
  for (let i = 0; i < stages.length; i++) stageOp(stages[i], i);
  return stages as readonly FilterChainStage[];
}

/**
 * Apply the chain to a bounded finite sample stream: each stage receives the
 * previous stage's frozen output and returns a new frozen array. All stages
 * must carry an explicit finite sampleRateHz (BAD_INPUT when omitted), and
 * the first stage's refusal is the chain's refusal before any sample escapes.
 */
export function filterChainSamples(
  samples: readonly number[],
  stages: readonly FilterChainStage[],
): readonly number[] {
  const list = validateStages(stages);
  let current: readonly number[] = samples;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const op = stageOp(stage, i);
    if (op === "lowpass" || op === "highpass") {
      const os = stage as Extract<FilterChainStage, { op: "lowpass" | "highpass" }>;
      current = filterSamples(current, {
        kind: os.op,
        cutoffHz: os.cutoffHz,
        sampleRateHz: os.sampleRateHz as number,
      });
    } else if (op === "biquad") {
      const bs = stage as Extract<FilterChainStage, { op: "biquad" }>;
      current = biquadSamples(current, {
        kind: bs.kind,
        cutoffHz: bs.cutoffHz,
        q: bs.q,
        ...(bs.gainDb !== undefined ? { gainDb: bs.gainDb } : {}),
        sampleRateHz: bs.sampleRateHz as number,
      });
    } else if (op === "bandLimit") {
      const bs = stage as Extract<FilterChainStage, { op: "bandLimit" }>;
      current = bandLimitSamples(current, {
        lowCutoffHz: bs.lowCutoffHz,
        highCutoffHz: bs.highCutoffHz,
        sampleRateHz: bs.sampleRateHz as number,
      });
    } else if (op === "asymSmooth") {
      const bs = stage as Extract<FilterChainStage, { op: "asymSmooth" }>;
      current = asymSmoothSamples(current, {
        attackCutoffHz: bs.attackCutoffHz,
        releaseCutoffHz: bs.releaseCutoffHz,
        sampleRateHz: bs.sampleRateHz as number,
      });
    } else {
      const bs = stage as Extract<FilterChainStage, { op: "slewLimit" }>;
      current = slewLimitSamples(current, {
        maxRatePerSecond: bs.maxRatePerSecond,
        sampleRateHz: bs.sampleRateHz as number,
      });
    }
  }
  return current;
}

/**
 * Apply the chain to the x channel of a frozen control-signal.v1 record. The
 * envelope is copied unfiltered through every stage. Each stage derives its
 * rate from the grid unless the stage carries an explicit sampleRateHz. The
 * returned record is frozen; its generator carries every stage suffix in
 * order and its method names the chain length plus the final stage equation.
 */
export function filterChainControl(
  signal: ControlSignalV1,
  stages: readonly FilterChainStage[],
): ControlSignalV1 {
  const list = validateStages(stages);
  let current: ControlSignalV1 = signal;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const op = stageOp(stage, i);
    if (op === "lowpass" || op === "highpass") {
      const os = stage as Extract<FilterChainStage, { op: "lowpass" | "highpass" }>;
      current = filterControl(current, {
        kind: os.op,
        cutoffHz: os.cutoffHz,
        sampleRateHz: os.sampleRateHz,
      });
    } else if (op === "biquad") {
      const bs = stage as Extract<FilterChainStage, { op: "biquad" }>;
      current = biquadControl(current, {
        kind: bs.kind,
        cutoffHz: bs.cutoffHz,
        q: bs.q,
        ...(bs.gainDb !== undefined ? { gainDb: bs.gainDb } : {}),
        sampleRateHz: bs.sampleRateHz,
      });
    } else if (op === "bandLimit") {
      const bs = stage as Extract<FilterChainStage, { op: "bandLimit" }>;
      current = bandLimitControl(current, {
        lowCutoffHz: bs.lowCutoffHz,
        highCutoffHz: bs.highCutoffHz,
        sampleRateHz: bs.sampleRateHz,
      });
    } else if (op === "asymSmooth") {
      const bs = stage as Extract<FilterChainStage, { op: "asymSmooth" }>;
      current = asymSmoothControl(current, {
        attackCutoffHz: bs.attackCutoffHz,
        releaseCutoffHz: bs.releaseCutoffHz,
        sampleRateHz: bs.sampleRateHz,
      });
    } else {
      const bs = stage as Extract<FilterChainStage, { op: "slewLimit" }>;
      current = slewLimitControl(current, {
        maxRatePerSecond: bs.maxRatePerSecond,
        sampleRateHz: bs.sampleRateHz,
      });
    }
  }
  const lastMethod = typeof current.method === "string" ? current.method : "";
  const chained = {
    ...current,
    method: `filter chain (${list.length} stage${list.length === 1 ? "" : "s"} in order; final stage equation: ${lastMethod})`,
  };
  return Object.freeze(chained) as unknown as ControlSignalV1;
}

/** Steady-state response of an all-LTI filter chain at one frequency. */
export interface FilterChainResponse {
  readonly magnitude: number;
  /** Phase of the chain product in radians, in (-pi, pi]. */
  readonly phaseRad: number;
  /** True group delay of the chain in samples (sum of stage delays; may be negative near Nyquist). */
  readonly groupDelaySamples: number;
  /** Group delay in seconds: groupDelaySamples / sampleRateHz. */
  readonly groupDelaySeconds: number;
}

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (Object.is(v, -0) ? 0 : v);

/**
 * Steady-state frequency response of a chain of LTI stages: magnitude is the
 * product of the shipped stage magnitudes, phase is the sum of stage phases
 * normalised into (-pi, pi], and group delay is the true sum of the shipped
 * stage group delays (negative near Nyquist stays negative, as in batch 15).
 * Defined ONLY for LTI stages (one-pole lowpass/highpass, biquad, bandLimit):
 * a chain containing asymSmooth or slewLimit refuses RANGE because no
 * frequency response exists for a time-varying stage. Every LTI stage must
 * carry the same explicit finite sampleRateHz (BAD_INPUT when missing,
 * non-finite or mismatched); freqHz must be finite >= 0 (RANGE); stage-level
 * refusals (for example a zero-gain numerator vanishing at the queried
 * frequency) propagate unchanged before any aggregation.
 */
export function filterChainResponse(
  freqHz: number,
  stages: readonly FilterChainStage[],
): FilterChainResponse {
  const { list, fs } = validateLtiChain(stages, "filterChainResponse");
  if (!isFin(freqHz) || freqHz < 0) fail("RANGE", "freqHz must be a finite number >= 0");
  return chainResponseAt(freqHz, list, fs);
}

/**
 * Shared LTI chain validation for the frequency-response helpers: validates
 * the stage list, refuses time-varying stages RANGE, and requires one shared
 * explicit finite sampleRateHz (BAD_INPUT), naming the caller in messages.
 */
function validateLtiChain(
  stages: readonly FilterChainStage[],
  caller: string,
): { readonly list: readonly FilterChainStage[]; readonly fs: number } {
  const list = validateStages(stages);
  for (let i = 0; i < list.length; i++) {
    const op = stageOp(list[i], i);
    if (op === "asymSmooth" || op === "slewLimit") {
      fail(
        "RANGE",
        `${caller} is defined only for LTI stages; stages[${i}] is time-varying (${op})`,
      );
    }
  }
  let rate: number | undefined;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const declared = (stage as { readonly sampleRateHz?: number }).sampleRateHz;
    if (!isFin(declared)) {
      fail("BAD_INPUT", `${caller} requires stages[${i}] to carry an explicit finite sampleRateHz`);
    }
    if (rate === undefined) rate = declared as number;
    else if (rate !== (declared as number)) {
      fail("BAD_INPUT", `all stages in ${caller} must share one sampleRateHz`);
    }
  }
  return { list, fs: rate as number };
}

/**
 * Evaluates the steady-state response of an already-validated all-LTI chain
 * at a finite frequency >= 0, as the product of shipped stage magnitudes and
 * sums of phases and group delays; stage-level refusals propagate unchanged.
 */
function chainResponseAt(
  freqHz: number,
  list: readonly FilterChainStage[],
  fs: number,
): FilterChainResponse {
  let magnitude = 1;
  let phase = 0;
  let gd = 0;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const op = stageOp(stage, i);
    let r: { readonly magnitude: number; readonly phaseRad: number; readonly groupDelaySamples: number };
    if (op === "lowpass" || op === "highpass") {
      const os = stage as Extract<FilterChainStage, { op: "lowpass" | "highpass" }>;
      r = onePoleResponse(freqHz, { kind: os.op, cutoffHz: os.cutoffHz, sampleRateHz: fs });
    } else if (op === "biquad") {
      const bs = stage as Extract<FilterChainStage, { op: "biquad" }>;
      r = biquadResponse(freqHz, {
        kind: bs.kind,
        cutoffHz: bs.cutoffHz,
        q: bs.q,
        ...(bs.gainDb !== undefined ? { gainDb: bs.gainDb } : {}),
        sampleRateHz: fs,
      });
    } else {
      const bs = stage as Extract<FilterChainStage, { op: "bandLimit" }>;
      r = bandLimitResponse(freqHz, {
        lowCutoffHz: bs.lowCutoffHz,
        highCutoffHz: bs.highCutoffHz,
        sampleRateHz: fs,
      });
    }
    magnitude *= r.magnitude;
    phase += r.phaseRad;
    gd += r.groupDelaySamples;
  }
  // Each stage's magnitude is positive finite and its delay finite; the 16-stage cap keeps the product well inside double range.
  phase %= 2 * Math.PI;
  if (phase > Math.PI) phase -= 2 * Math.PI;
  if (phase <= -Math.PI) phase += 2 * Math.PI;
  const g = pos0(gd);
  return Object.freeze({
    magnitude,
    phaseRad: pos0(phase),
    groupDelaySamples: g,
    groupDelaySeconds: g / fs,
  });
}
/** One sampled point of an LTI chain frequency response. */
export interface FilterChainResponsePoint extends FilterChainResponse {
  readonly freqHz: number;
}

/**
 * Frozen frequency-response grid for an LTI chain: evaluates the shipped
 * filterChainResponse at each declared frequency in order and wraps each
 * result as { freqHz, magnitude, phaseRad, groupDelaySamples,
 * groupDelaySeconds } (no arithmetic of its own). freqsHz must be a
 * non-empty array of at most 4096 finite numbers >= 0 (empty/non-array EMPTY,
 * more than 4096 BAD_COUNT; invalid frequencies and all stage/rate/time-
 * varying refusals propagate from filterChainResponse before any point is
 * returned). The returned array and every point are frozen; deterministic.
 * Honesty note: group delay is the sum of stage delays and may be negative
 * near Nyquist for bandLimit; values are reported unclamped.
 */
export function filterChainResponsePoints(
  freqsHz: readonly number[],
  stages: readonly FilterChainStage[],
): readonly FilterChainResponsePoint[] {
  if (!Array.isArray(freqsHz) || freqsHz.length === 0) {
    fail("EMPTY", "freqsHz must be a non-empty array of frequencies");
  }
  if (freqsHz.length > 4096) {
    fail("BAD_COUNT", `filterChainResponsePoints accepts at most 4096 frequencies (got ${freqsHz.length})`);
  }
  const { list, fs } = validateLtiChain(stages, "filterChainResponsePoints");
  const points: FilterChainResponsePoint[] = [];
  for (let i = 0; i < freqsHz.length; i++) {
    const freqHz = freqsHz[i] as number;
    if (!isFin(freqHz) || freqHz < 0) {
      fail("RANGE", `freqsHz[${i}] must be a finite number >= 0`);
    }
    const r = chainResponseAt(freqHz, list, fs);
    points.push(Object.freeze({ freqHz, ...r }));
  }
  return Object.freeze(points);
}
/** Frozen frequency-response summary for an all-LTI chain. */
export interface FilterChainFrequencySummary {
  readonly kind: "filterChainFrequencySummary";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly nyquistHz: number;
  readonly dcSummary: FilterChainDcSummary;
  readonly points: readonly FilterChainResponsePoint[];
}

/**
 * Frozen frequency-response summary for an all-LTI chain, composing shipped
 * helpers with no filtering arithmetic of its own: points =
 * filterChainResponsePoints(freqsHz, stages) and dcSummary =
 * filterChainDcSummary(stages), plus nyquistHz = sampleRateHz / 2. Every
 * refusal propagates unchanged from the grid helper (grid shape EMPTY/
 * BAD_COUNT, time-varying stage RANGE, missing/mismatched/non-finite rate
 * BAD_INPUT, invalid frequencies and stage parameter refusals) and from the DC
 * summary (non-finite gain RANGE); deterministic. Nested dcSummary and points
 * are frozen. Honesty note: the summary reports sampled values and DC gains
 * exactly as evaluated; group delay is unclamped and may be negative near
 * Nyquist.
 */
export function filterChainFrequencySummary(
  freqsHz: readonly number[],
  stages: readonly FilterChainStage[],
): FilterChainFrequencySummary {
  const points = filterChainResponsePoints(freqsHz, stages);
  const dcSummary = filterChainDcSummary(stages);
  return Object.freeze({
    kind: "filterChainFrequencySummary" as const,
    stageCount: dcSummary.stageCount,
    sampleRateHz: dcSummary.sampleRateHz,
    nyquistHz: dcSummary.sampleRateHz / 2,
    dcSummary,
    points,
  }) as unknown as FilterChainFrequencySummary;
}
/** Frozen capability descriptor for a filter-chain stage list. */
export interface FilterChainCapabilities {
  readonly kind: "filterChainCapabilities";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly dcGain: number;
  readonly allLti: boolean;
  readonly supportsResponse: boolean;
  readonly supportsStepResponse: boolean;
}

/**
 * Frozen capability descriptor for a chain stage list, composed from the
 * shipped DC summary validation with no filtering arithmetic of its own:
 * stageCount and sampleRateHz as validated, dcGain = chainDcGain,
 * allLti = true exactly when no stage is asymSmooth or slewLimit,
 * supportsResponse = allLti (filterChainResponse / response points /
 * frequency summary apply), and supportsStepResponse = dcGain !== 0
 * (filterChainStepResponse refuses zero-DC chains RANGE). Refusals propagate
 * unchanged from filterChainDcSummary (list/rate/stage parameters, non-finite
 * gain RANGE); deterministic and frozen. Honesty note: supportsStepResponse
 * describes applicability only — with an explicit small maxSamples the step
 * helper can still refuse RANGE when the window does not reach 90% or settle.
 */
export function filterChainCapabilities(
  stages: readonly FilterChainStage[],
): FilterChainCapabilities {
  const dcSummary = filterChainDcSummary(stages);
  const allLti = dcSummary.stageGains.every(
    (g) => g.op !== "asymSmooth" && g.op !== "slewLimit",
  );
  return Object.freeze({
    kind: "filterChainCapabilities" as const,
    stageCount: dcSummary.stageCount,
    sampleRateHz: dcSummary.sampleRateHz,
    dcGain: dcSummary.chainDcGain,
    allLti,
    supportsResponse: allLti,
    supportsStepResponse: dcSummary.chainDcGain !== 0,
  }) as unknown as FilterChainCapabilities;
}
/** Frozen one-call analysis of every applicable chain analysis. */
export interface FilterChainAnalysis {
  readonly kind: "filterChainAnalysis";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly capabilities: FilterChainCapabilities;
  readonly dcSummary: FilterChainDcSummary;
  readonly frequencySummary: FilterChainFrequencySummary | null;
  readonly stepResponse: FilterChainStepResponse | null;
}

/**
 * Frozen one-call analysis of a chain: validates the stage list through the
 * shipped DC summary, reports its capabilities, then runs only the analyses
 * that apply — filterChainFrequencySummary when supportsResponse (all-LTI)
 * and filterChainStepResponse when supportsStepResponse (nonzero DC) —
 * leaving the other null. No filtering arithmetic of its own.
 *
 * Capability-first parameter semantics: freqsHz is validated only when the
 * frequency summary runs, and maxSamples only when the step response runs;
 * parameters for analyses that do not apply are ignored (documented, not an
 * oversight). Stage list/rate/stage-parameter refusals always propagate from
 * the DC summary first; when an analysis runs, its own refusals propagate
 * unchanged. Nested records are frozen and deterministic.
 */
export function filterChainAnalysis(
  freqsHz: readonly number[],
  stages: readonly FilterChainStage[],
  maxSamples = 512,
): FilterChainAnalysis {
  const dcSummary = filterChainDcSummary(stages);
  const capabilities = filterChainCapabilities(stages);
  const frequencySummary = capabilities.supportsResponse
    ? filterChainFrequencySummary(freqsHz, stages)
    : null;
  const stepResponse = capabilities.supportsStepResponse
    ? filterChainStepResponse(stages, maxSamples)
    : null;
  return Object.freeze({
    kind: "filterChainAnalysis" as const,
    stageCount: dcSummary.stageCount,
    sampleRateHz: dcSummary.sampleRateHz,
    capabilities,
    dcSummary,
    frequencySummary,
    stepResponse,
  }) as unknown as FilterChainAnalysis;
}
/** One uniform per-stage descriptor in a chain footprint. */
export interface FilterChainStageDescriptor {
  readonly index: number;
  readonly op: string;
  readonly biquadKind?: string;
  readonly parameters: Readonly<Record<string, number>>;
  readonly dcGain: number;
}

/** Frozen uniform stage table for a chain, with per-stage DC gains. */
export interface FilterChainFootprint {
  readonly kind: "filterChainFootprint";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly stages: readonly FilterChainStageDescriptor[];
}

/**
 * Frozen uniform stage table for a chain: validates the stage list and the
 * shared explicit finite sampleRateHz exactly as the shipped DC summary does,
 * then reports one descriptor per stage — { index, op, biquadKind (biquad
 * stages only), parameters (every numeric stage field except sampleRateHz,
 * echoed unchanged), dcGain } — where each dcGain comes from the shipped
 * filterChainDcSummary. No filtering arithmetic of its own; parameters are
 * echoed, not derived. Refusals propagate unchanged from the DC summary;
 * the footprint record, stage array, every descriptor and every parameters
 * object are frozen; deterministic.
 */
export function filterChainFootprint(stages: readonly FilterChainStage[]): FilterChainFootprint {
  const dcSummary = filterChainDcSummary(stages);
  const list = validateStages(stages);
  const fs = dcSummary.sampleRateHz;
  const descriptors: FilterChainStageDescriptor[] = [];
  for (let i = 0; i < list.length; i++) {
    const stage = list[i] as Record<string, unknown>;
    const op = stageOp(list[i]!, i);
    const parameters: Record<string, number> = {};
    for (const key of Object.keys(stage)) {
      const value = stage[key];
      if (key !== "sampleRateHz" && typeof value === "number") parameters[key] = value;
    }
    const gain = dcSummary.stageGains.find((g) => g.index === i);
    descriptors.push(
      Object.freeze({
        index: i,
        op,
        ...(op === "biquad" ? { biquadKind: String(stage.kind) } : {}),
        parameters: Object.freeze(parameters),
        dcGain: gain !== undefined ? gain.dcGain : Number.NaN,
      }),
    );
  }
  return Object.freeze({
    kind: "filterChainFootprint" as const,
    stageCount: dcSummary.stageCount,
    sampleRateHz: fs,
    stages: Object.freeze(descriptors),
  }) as unknown as FilterChainFootprint;
}
/** Frozen control-path shape summary of a chain run. */
export interface FilterChainControlSummary {
  readonly kind: "filterChainControlSummary";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly pointCount: number;
  readonly generator: string;
  readonly method: string;
}

/**
 * Frozen control-path shape summary of a chain: runs the shipped
 * filterChainControl and projects the output record's shape — stage count,
 * rate, point count, the chain-suffixed generator identity and the full
 * chained method string. Pure field projection with no filtering arithmetic
 * of its own; the filtered x values are not carried. All refusals propagate
 * unchanged from filterChainControl (signal shape, stage list/rate/stage
 * parameters). The summary record is frozen and deterministic.
 */
export function filterChainControlSummary(
  signal: ControlSignalV1,
  stages: readonly FilterChainStage[],
): FilterChainControlSummary {
  const filtered = filterChainControl(signal, stages);
  const list = validateStages(stages);
  return Object.freeze({
    kind: "filterChainControlSummary" as const,
    stageCount: list.length,
    sampleRateHz: filtered.sampleRateHz,
    pointCount: filtered.control.length,
    generator: filtered.generator,
    method: filtered.method,
  }) as unknown as FilterChainControlSummary;
}

/** Unit-step response summary of a chain, measured by the shared metrics. */
export interface FilterChainStepResponse extends StepResponseMetrics {
  readonly kind: "filterChain";
  readonly stageCount: number;
  readonly sampleRateHz: number;
}

function stageDcGain(stage: FilterChainStage, op: string, fs: number): number {
  if (op === "lowpass" || op === "highpass") {
    const os = stage as Extract<FilterChainStage, { op: "lowpass" | "highpass" }>;
    return onePoleGain(0, { kind: os.op, cutoffHz: os.cutoffHz, sampleRateHz: fs });
  }
  if (op === "biquad") {
    const bs = stage as Extract<FilterChainStage, { op: "biquad" }>;
    return biquadGain(0, {
      kind: bs.kind,
      cutoffHz: bs.cutoffHz,
      q: bs.q,
      ...(bs.gainDb !== undefined ? { gainDb: bs.gainDb } : {}),
      sampleRateHz: fs,
    });
  }
  if (op === "bandLimit") {
    const bs = stage as Extract<FilterChainStage, { op: "bandLimit" }>;
    return bandLimitGain(0, {
      lowCutoffHz: bs.lowCutoffHz,
      highCutoffHz: bs.highCutoffHz,
      sampleRateHz: fs,
    });
  }
  if (op === "asymSmooth") {
    const bs = stage as Extract<FilterChainStage, { op: "asymSmooth" }>;
    asymSmoothSamples([0], {
      attackCutoffHz: bs.attackCutoffHz,
      releaseCutoffHz: bs.releaseCutoffHz,
      sampleRateHz: fs,
    });
    return 1;
  }
  const bs = stage as Extract<FilterChainStage, { op: "slewLimit" }>;
  slewLimitSamples([0], { maxRatePerSecond: bs.maxRatePerSecond, sampleRateHz: fs });
  return 1;
}

/**
 * Unit-step response of a chain: the batch-19 sample-1 unit step
 * ([0, 1, 1, ...]) is run through filterChainSamples and measured by the
 * shared stepResponseMetrics. finalValue is the steady-state DC gain of the
 * chain: the product of each LTI stage's shipped DC gain (onePoleGain,
 * biquadGain, bandLimitGain at 0 Hz), with time-varying stages contributing
 * their steady-state unit gain (both asymSmooth and slewLimit settle to their
 * input on a constant level). Every stage is validated (cutoffs, rates,
 * coefficients) before the zero-DC check. A chain whose DC gain is 0 (for
 * example any chain containing a one-pole highpass, a highpass2/bandpass
 * biquad or a bandLimit stage) refuses RANGE because its unit-step trace
 * decays back to zero and the relative metrics are undefined. maxSamples
 * follows the batch-19 rules: integer in [2, 4096], default 512.
 * All stages must carry the same explicit finite sampleRateHz (BAD_INPUT when
 * missing, non-finite or mismatched), and stage/maxSamples/window refusals
 * propagate unchanged before any output escapes.
 */
export function filterChainStepResponse(
  stages: readonly FilterChainStage[],
  maxSamples = 512,
): FilterChainStepResponse {
  const list = validateStages(stages);
  let rate: number | undefined;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const declared = (stage as { readonly sampleRateHz?: number }).sampleRateHz;
    if (!isFin(declared)) {
      fail("BAD_INPUT", `filterChainStepResponse requires stages[${i}] to carry an explicit finite sampleRateHz`);
    }
    if (rate === undefined) rate = declared as number;
    else if (rate !== (declared as number)) {
      fail("BAD_INPUT", "all stages in filterChainStepResponse must share one sampleRateHz");
    }
  }
  const fs = rate as number;
  const window = stepWindow(maxSamples);
  let finalValue = 1;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const op = stageOp(stage, i);
    finalValue *= stageDcGain(stage, op, fs);
  }
  if (!isFin(finalValue) || finalValue === 0) {
    fail(
      "RANGE",
      `step response is defined only for nonzero DC gain; this chain finalValue is ${String(finalValue)}`,
    );
  }
  const x = new Array<number>(window).fill(1);
  x[0] = 0;
  const y = filterChainSamples(x, list);
  const m = stepResponseMetrics(y, finalValue, fs);
  return Object.freeze({
    kind: "filterChain",
    stageCount: list.length,
    sampleRateHz: fs,
    ...m,
  }) as unknown as FilterChainStepResponse;
}
/** One stage's steady-state (DC) gain inside a chain summary. */
export interface FilterChainStageDcGain {
  readonly index: number;
  readonly op: FilterChainStage["op"];
  readonly dcGain: number;
}

/**
 * Frozen per-stage DC gain table for a chain. Each LTI stage reports its
 * shipped DC gain (onePoleGain, biquadGain, bandLimitGain at 0 Hz); each
 * time-varying stage (asymSmooth, slewLimit) is validated through its shipped
 * runner and reports its steady-state unit gain 1. chainDcGain is the product
 * of the stage gains. Unlike filterChainStepResponse this summary is defined
 * for zero-DC chains too (a stage gain and the product may be 0); every stage
 * is still validated before any output exists. All stages must carry the same
 * explicit finite sampleRateHz (BAD_INPUT when missing, non-finite or
 * mismatched); stage list refusals follow filterChainSamples (EMPTY,
 * BAD_COUNT, BAD_INPUT); stage parameter refusals propagate unchanged.
 * Returns a frozen record with a frozen stageGains array of frozen entries.
 */
export function filterChainDcSummary(
  stages: readonly FilterChainStage[],
): FilterChainDcSummary {
  const list = validateStages(stages);
  let rate: number | undefined;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const declared = (stage as { readonly sampleRateHz?: number }).sampleRateHz;
    if (!isFin(declared)) {
      fail("BAD_INPUT", `filterChainDcSummary requires stages[${i}] to carry an explicit finite sampleRateHz`);
    }
    if (rate === undefined) rate = declared as number;
    else if (rate !== (declared as number)) {
      fail("BAD_INPUT", "all stages in filterChainDcSummary must share one sampleRateHz");
    }
  }
  const fs = rate as number;
  const stageGains: FilterChainStageDcGain[] = [];
  let chainDcGain = 1;
  for (let i = 0; i < list.length; i++) {
    const stage = list[i]!;
    const op = stageOp(stage, i);
    const dcGain = stageDcGain(stage, op, fs);
    if (!isFin(dcGain)) {
      fail("RANGE", `stage ${i} (${op}) DC gain is non-finite`);
    }
    chainDcGain *= dcGain;
    stageGains.push(Object.freeze({ index: i, op, dcGain }));
  }
  if (!isFin(chainDcGain)) {
    fail("RANGE", `chain DC gain is non-finite`);
  }
  return Object.freeze({
    kind: "filterChainDcSummary" as const,
    stageCount: list.length,
    sampleRateHz: fs,
    stageGains: Object.freeze(stageGains),
    chainDcGain,
  }) as unknown as FilterChainDcSummary;
}

/** Frozen per-stage and total DC gain summary for a filter chain. */
export interface FilterChainDcSummary {
  readonly kind: "filterChainDcSummary";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly stageGains: readonly FilterChainStageDcGain[];
  readonly chainDcGain: number;
}
/** Frozen one-call time-design summary for a filter chain. */
export interface FilterChainTimeDesign {
  readonly kind: "filterChainTimeDesign";
  readonly stageCount: number;
  readonly sampleRateHz: number;
  readonly allLti: boolean;
  readonly dcSummary: FilterChainDcSummary;
  readonly stepResponse: FilterChainStepResponse;
}

/**
 * Frozen one-call time-design summary for a chain, composed from shipped
 * helpers with no new filtering arithmetic: dcSummary = filterChainDcSummary
 * (per-stage and total DC gains), stepResponse = filterChainStepResponse with
 * the same maxSamples window (unit-step metrics), and allLti = true exactly
 * when no stage is asymSmooth or slewLimit (so filterChainResponse applies).
 * Refusals propagate unchanged from the two helpers: chain list/rate/stage
 * parameter refusals, maxSamples/window refusals, and the zero-DC RANGE from
 * filterChainStepResponse (use filterChainDcSummary alone for a zero-DC
 * chain). Nested dcSummary and stepResponse are frozen; deterministic.
 * Honesty note: step metrics interpolate linearly between samples and the
 * record reports the exact evaluated values.
 */
export function filterChainTimeDesign(
  stages: readonly FilterChainStage[],
  maxSamples = 512,
): FilterChainTimeDesign {
  const dcSummary = filterChainDcSummary(stages);
  const stepResponse = filterChainStepResponse(stages, maxSamples);
  const allLti = dcSummary.stageGains.every(
    (g) => g.op !== "asymSmooth" && g.op !== "slewLimit",
  );
  return Object.freeze({
    kind: "filterChainTimeDesign" as const,
    stageCount: dcSummary.stageCount,
    sampleRateHz: dcSummary.sampleRateHz,
    allLti,
    dcSummary,
    stepResponse,
  }) as unknown as FilterChainTimeDesign;
}
