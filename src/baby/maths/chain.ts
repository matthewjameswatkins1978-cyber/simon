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
  bandLimitSamples,
  bandLimitControl,
  asymSmoothSamples,
  asymSmoothControl,
  slewLimitSamples,
  slewLimitControl,
} from "./filter.js";
import {
  type BiquadKind,
  biquadSamples,
  biquadControl,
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
