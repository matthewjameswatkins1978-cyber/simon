/**
 * Shared contracts, port compatibility, rational timebase, deterministic event ordering,
 * modulation/feedback topology checks, trusted media handles, and resource admission
 * for the Simon Baby Collection (simon.baby.v1).
 *
 * Browser + Node pure (zero node:*, eval, Function, or runtime dependencies).
 */

import { sha256Hex } from "../../core/hash.js";
import {
  assertCanonicalRat,
  assertPositiveRat,
  cmpRat,
  makeRat,
  mulRat,
  ratToTicks,
  RatValue,
  safeMulInt,
} from "../../core/rational.js";
import {
  CapabilityManifest,
  isAssignable,
  PureLibrary,
  SimonType,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import type { ContractOverlay } from "../../library/registry.js";
import type { ExtendedDoc, ExecutableExample } from "../../library/contract.js";

export type BabyFramework = "sound" | "graphics" | "maths" | "connect";
export type ComponentStatus = "stable" | "experimental" | "deferred";
export type NumericalPrecision = "exact" | "approximate" | "estimated";

export type SignalKind =
  | "scalar"
  | "vector"
  | "field"
  | "control"
  | "event"
  | "trigger"
  | "clock"
  | "audio_ref"
  | "graphic_scene"
  | "vector_geom"
  | "raster_ref"
  | "text"
  | "data"
  | "asset_ref";

export type SignalRate = "static" | "event" | "control" | "frame" | "audio" | "step";

export type SignalUnit =
  | "none"
  | "norm"
  | "bipolar"
  | "hz"
  | "sec"
  | "ms"
  | "beat"
  | "bar"
  | "sample"
  | "frame"
  | "step"
  | "rad"
  | "deg"
  | "px"
  | "db"
  | "ratio"
  | "count"
  | "midi";

export interface NumericRange {
  readonly min: number;
  readonly max: number;
  readonly clamp?: boolean;
}

export interface PortSpec {
  readonly name: string;
  readonly direction: "in" | "out";
  readonly simonType: SimonType;
  readonly signalKind: SignalKind;
  readonly rate: SignalRate;
  readonly numericRateHz?: number;
  readonly unit: SignalUnit;
  readonly range?: NumericRange;
  readonly cardinality: "single" | "list" | "stream_ref";
  readonly required: boolean;
  readonly defaultValue?: unknown;
  readonly modulatable?: boolean;
}

export interface SemanticControlMapping {
  readonly control: string;
  readonly meaning: string;
  readonly range: { readonly min: 0; readonly max: 1 };
  readonly defaultValue: number;
  readonly targets: readonly {
    readonly param: string;
    readonly curve: "linear" | "exp" | "log" | "piecewise";
    readonly outMin: number;
    readonly outMax: number;
  }[];
}

export interface CreativeComponentContract {
  readonly componentId: string;
  readonly version: string;
  readonly implementationDigest: string;
  readonly framework: BabyFramework;
  readonly purpose: string;
  readonly status: ComponentStatus;
  readonly inputs: readonly PortSpec[];
  readonly outputs: readonly PortSpec[];
  readonly semanticControls: readonly SemanticControlMapping[];
  readonly stateful: boolean;
  readonly seedPolicy: "none" | "required_explicit" | "derived_from_patch_seed";
  readonly previewBudget?: { readonly maxFuel: number; readonly maxBytes: number };
  readonly hostMemoryBoundBytes?: number;
}

export interface AdapterSpec {
  readonly adapterId: string;
  readonly inputType: SimonType;
  readonly outputType: SimonType;
  readonly fromSignalKind: SignalKind;
  readonly toSignalKind: SignalKind;
  readonly fromRate?: SignalRate;
  readonly toRate?: SignalRate;
  readonly fromUnit?: SignalUnit;
  readonly toUnit?: SignalUnit;
  readonly bounded: boolean;
}

/**
 * Local contract/docs/example bundle exported by each specialist framework;
 * Antigravity wires central registration into src/library/ and package.json.
 */
export interface BabyFrameworkContribution {
  readonly framework: BabyFramework;
  readonly pureLibraries: readonly PureLibrary[];
  readonly capabilities?: CapabilityManifest;
  readonly overlays: Readonly<Record<string, ContractOverlay & { readonly creative?: CreativeComponentContract }>>;
  readonly docs: readonly ExtendedDoc[];
  readonly examples: readonly ExecutableExample[];
}

// ---------------------------------------------------------------------------
// Closed Simon Record Types (SimonType)
// ---------------------------------------------------------------------------

export const TYPE_RAT: SimonType = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });

export const TYPE_MEDIA_HANDLE_REF: SimonType = typeRecord({
  kind: TYPE_TEXT,
  domain: TYPE_TEXT,
  id: TYPE_TEXT,
  sessionId: TYPE_TEXT,
  readOnly: TYPE_BOOL,
  bytes: TYPE_NUM,
});

export const TYPE_ANALYSIS_METRIC: SimonType = typeRecord({
  value: TYPE_NUM,
  unit: TYPE_TEXT,
  precision: TYPE_TEXT,
});

export const TYPE_ANALYSIS_REPORT: SimonType = typeRecord({
  subjectId: TYPE_TEXT,
  framework: TYPE_TEXT,
  kind: TYPE_TEXT,
  descriptors: typeList(TYPE_TEXT),
  warnings: typeList(TYPE_TEXT),
  uncertainty: typeList(TYPE_TEXT),
});

export const TYPE_FIELD_EXPR_NODE: SimonType = typeRecord({
  op: TYPE_TEXT,
  sort: TYPE_TEXT,
  inputDim: TYPE_NUM,
  nodes: TYPE_NUM,
  depth: TYPE_NUM,
});

export const TYPE_TIMEBASE: SimonType = typeRecord({
  tempoBpm: TYPE_RAT,
  meterNum: TYPE_NUM,
  meterDen: TYPE_NUM,
  beatUnit: TYPE_TEXT,
  ppq: TYPE_NUM,
  sampleRate: TYPE_NUM,
  fps: TYPE_NUM,
});

export const TYPE_MODULATION_ROUTE: SimonType = typeRecord({
  id: TYPE_TEXT,
  sourceNode: TYPE_TEXT,
  sourcePort: TYPE_TEXT,
  targetNode: TYPE_TEXT,
  targetPort: TYPE_TEXT,
  mode: TYPE_TEXT,
  depth: TYPE_NUM,
  outMin: TYPE_NUM,
  outMax: TYPE_NUM,
  clamp: TYPE_BOOL,
});

// ---------------------------------------------------------------------------
// AnalysisReport & FieldExpr TS Contracts
// ---------------------------------------------------------------------------

export interface AnalysisMetric {
  readonly value: number | string | boolean;
  readonly unit: SignalUnit | string;
  readonly precision: NumericalPrecision;
  readonly range?: { readonly min: number; readonly max: number };
}

export interface AnalysisReport {
  readonly subjectId: string;
  readonly framework: BabyFramework;
  readonly kind: "structure" | "render" | "numerical" | "routing";
  readonly metrics: Readonly<Record<string, AnalysisMetric>>;
  readonly descriptors: readonly string[];
  readonly warnings: readonly string[];
  readonly uncertainty: readonly string[];
  readonly previewRef?: { readonly kind: string; readonly summary: unknown };
}

export interface FieldExprNode {
  readonly op: string;
  readonly sort: "S" | "V2" | "V3";
  readonly args?: readonly (number | string | FieldExprNode)[];
}

// ---------------------------------------------------------------------------
// Port Compatibility & Creative Contract Validation
// ---------------------------------------------------------------------------

export function hasUnresolvedType(t: SimonType): boolean {
  if (t.kind === "hole") return true;
  if (t.kind === "list") return hasUnresolvedType(t.item);
  if (t.kind === "record") {
    return Object.values(t.fields).some(hasUnresolvedType);
  }
  if (t.kind === "variant") {
    if (t.typeArgs?.some(hasUnresolvedType)) return true;
    return t.constructors.some((c) => c.fields.some((f) => hasUnresolvedType(f.type)));
  }
  return false;
}

export type PortCompatibilityCode =
  | "DIRECTION_MISMATCH"
  | "UNRESOLVED_TYPE"
  | "TYPE_MISMATCH"
  | "CARDINALITY_MISMATCH"
  | "SIGNAL_MISMATCH"
  | "UNIT_MISMATCH"
  | "RATE_MISMATCH"
  | "RANGE_MISMATCH";

export type PortCompatibilityResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: PortCompatibilityCode;
      readonly message: string;
      readonly suggestedAdapters: readonly string[];
    };

export function checkPortCompatibility(src: PortSpec, dst: PortSpec): PortCompatibilityResult {
  if (src.direction !== "out" || dst.direction !== "in") {
    return {
      ok: false,
      code: "DIRECTION_MISMATCH",
      message: `Wire must connect 'out' -> 'in', got '${src.direction}' -> '${dst.direction}'`,
      suggestedAdapters: [],
    };
  }
  if (hasUnresolvedType(src.simonType) || hasUnresolvedType(dst.simonType)) {
    return {
      ok: false,
      code: "UNRESOLVED_TYPE",
      message: `Admitted patches cannot contain unresolved/hole types on '${src.name}' -> '${dst.name}'`,
      suggestedAdapters: [],
    };
  }
  if (!isAssignable(src.simonType, dst.simonType)) {
    return {
      ok: false,
      code: "TYPE_MISMATCH",
      message: `Incompatible SimonType on '${src.name}' -> '${dst.name}'`,
      suggestedAdapters: [],
    };
  }
  if (src.cardinality !== dst.cardinality) {
    return {
      ok: false,
      code: "CARDINALITY_MISMATCH",
      message: `Cardinality mismatch '${src.cardinality}' -> '${dst.cardinality}'`,
      suggestedAdapters: src.cardinality === "single" && dst.cardinality === "list" ? ["wrap_list"] : [],
    };
  }
  if (src.signalKind !== dst.signalKind) {
    const suggestions: string[] = [];
    if (src.signalKind === "event" && dst.signalKind === "trigger") suggestions.push("event_to_trigger");
    if (src.signalKind === "trigger" && dst.signalKind === "control") suggestions.push("trigger_to_envelope");
    if (src.signalKind === "audio_ref" && dst.signalKind === "control") suggestions.push("audio_envelope_follow");
    if (src.signalKind === "scalar" && dst.signalKind === "control") suggestions.push("scalar_to_control");
    return {
      ok: false,
      code: "SIGNAL_MISMATCH",
      message: `Signal kind mismatch '${src.signalKind}' -> '${dst.signalKind}'`,
      suggestedAdapters: suggestions,
    };
  }
  if (src.unit !== dst.unit && src.unit !== "none" && dst.unit !== "none") {
    const suggestions: string[] = [];
    if ((src.unit === "midi" && dst.unit === "hz") || (src.unit === "hz" && dst.unit === "midi")) {
      suggestions.push(`${src.unit}_to_${dst.unit}`);
    } else if ((src.unit === "deg" && dst.unit === "rad") || (src.unit === "rad" && dst.unit === "deg")) {
      suggestions.push(`${src.unit}_to_${dst.unit}`);
    } else if ((src.unit === "beat" && dst.unit === "sec") || (src.unit === "sec" && dst.unit === "beat")) {
      suggestions.push(`${src.unit}_to_${dst.unit}`);
    } else if (src.unit === "bipolar" && dst.unit === "norm") {
      suggestions.push("bipolar_to_norm");
    }
    return {
      ok: false,
      code: "UNIT_MISMATCH",
      message: `Unit mismatch '${src.unit}' -> '${dst.unit}' (silent unit coercion is forbidden)`,
      suggestedAdapters: suggestions,
    };
  }
  if (src.rate !== dst.rate && src.rate !== "static") {
    const suggestions =
      src.rate === "control" && dst.rate === "frame"
        ? ["quantize_to_frame"]
        : src.rate === "event" && dst.rate === "frame"
          ? ["trigger_to_envelope"]
          : ["sample_and_hold", "linear_interp"];
    return {
      ok: false,
      code: "RATE_MISMATCH",
      message: `Rate mismatch '${src.rate}' -> '${dst.rate}'`,
      suggestedAdapters: suggestions,
    };
  }
  if (
    (src.numericRateHz !== undefined && (!Number.isFinite(src.numericRateHz) || src.numericRateHz <= 0)) ||
    (dst.numericRateHz !== undefined && (!Number.isFinite(dst.numericRateHz) || dst.numericRateHz <= 0))
  ) {
    return {
      ok: false,
      code: "RATE_MISMATCH",
      message: `Port numericRateHz must be positive finite`,
      suggestedAdapters: [],
    };
  }
  if (dst.numericRateHz !== undefined && src.rate !== "static") {
    if (src.numericRateHz === undefined) {
      return {
        ok: false,
        code: "RATE_MISMATCH",
        message: `Destination '${dst.name}' requires numericRateHz=${dst.numericRateHz} Hz, but non-static source '${src.name}' declares no numericRateHz`,
        suggestedAdapters: ["resample_control", "linear_interp"],
      };
    }
    if (src.numericRateHz !== dst.numericRateHz) {
      return {
        ok: false,
        code: "RATE_MISMATCH",
        message: `Numeric rate mismatch ${src.numericRateHz} Hz -> ${dst.numericRateHz} Hz`,
        suggestedAdapters: ["resample_control", "linear_interp"],
      };
    }
  }
  if (
    (src.range && (!Number.isFinite(src.range.min) || !Number.isFinite(src.range.max) || src.range.min > src.range.max)) ||
    (dst.range && (!Number.isFinite(dst.range.min) || !Number.isFinite(dst.range.max) || dst.range.min > dst.range.max))
  ) {
    return {
      ok: false,
      code: "RANGE_MISMATCH",
      message: `Port range bounds must be finite with min <= max`,
      suggestedAdapters: [],
    };
  }
  if (dst.range && !dst.range.clamp) {
    if (!src.range) {
      return {
        ok: false,
        code: "RANGE_MISMATCH",
        message: `Destination '${dst.name}' requires bounded range [${dst.range.min}, ${dst.range.max}], but source '${src.name}' declares no range`,
        suggestedAdapters: ["range_map_clamp"],
      };
    }
    if (src.range.min < dst.range.min || src.range.max > dst.range.max) {
      return {
        ok: false,
        code: "RANGE_MISMATCH",
        message: `Source range [${src.range.min}, ${src.range.max}] exceeds destination [${dst.range.min}, ${dst.range.max}] without clamp/adapter`,
        suggestedAdapters: ["range_map_clamp"],
      };
    }
  }
  return { ok: true };
}

export function validateCreativeComponentContract(c: CreativeComponentContract): readonly string[] {
  const errs: string[] = [];
  if (!c.componentId || !c.componentId.startsWith(`baby.${c.framework}.`)) {
    errs.push(`componentId '${c.componentId}' must start with 'baby.${c.framework}.'`);
  }
  if (!c.version) errs.push("version must be non-empty");
  if (!c.implementationDigest || !c.implementationDigest.startsWith("sha256:")) {
    errs.push("implementationDigest must be a 'sha256:...' digest");
  }
  const checkPort = (p: PortSpec, expectedDir: "in" | "out") => {
    if (p.direction !== expectedDir) errs.push(`Port '${p.name}' direction '${p.direction}' != '${expectedDir}'`);
    if (hasUnresolvedType(p.simonType)) errs.push(`Port '${p.name}' has unresolved/hole SimonType`);
    if (p.range && (!Number.isFinite(p.range.min) || !Number.isFinite(p.range.max) || p.range.min > p.range.max)) {
      errs.push(`Port '${p.name}' has invalid range`);
    }
    if (p.numericRateHz !== undefined && (!Number.isFinite(p.numericRateHz) || p.numericRateHz <= 0)) {
      errs.push(`Port '${p.name}' numericRateHz must be positive finite`);
    }
  };
  for (const p of c.inputs) checkPort(p, "in");
  for (const p of c.outputs) checkPort(p, "out");
  for (const sc of c.semanticControls) {
    if (sc.defaultValue < sc.range.min || sc.defaultValue > sc.range.max) {
      errs.push(`Semantic control '${sc.control}' defaultValue out of range`);
    }
    if (sc.targets.length === 0) {
      errs.push(`Semantic control '${sc.control}' must map to at least one target parameter`);
    }
  }
  return errs;
}

// ---------------------------------------------------------------------------
// Graph Topology, Modulation & Bounded Delay Feedback
// ---------------------------------------------------------------------------

export interface DelayFeedbackSpec {
  readonly delaySteps: number;
  readonly initialValue: unknown;
  readonly outRange: { readonly min: number; readonly max: number };
  readonly clamp: true;
}

export interface PatchNodeSpec {
  readonly id: string;
  readonly kind?: "processor" | "delay" | "state";
  readonly delay?: DelayFeedbackSpec;
}

export interface PatchWireSpec {
  readonly id: string;
  readonly fromNode: string;
  readonly fromPort: string;
  readonly toNode: string;
  readonly toPort: string;
}

export interface ModulationRoute {
  readonly id: string;
  readonly source: { readonly nodeId: string; readonly port: string };
  readonly target: { readonly nodeId: string; readonly port: string };
  readonly mode: "add" | "mul" | "replace" | "bipolar_scale";
  readonly depth: number;
  readonly outRange: { readonly min: number; readonly max: number };
  readonly smoothingMs?: number;
  readonly clamp: true;
}

export type TopologyValidationResult =
  | { readonly ok: true; readonly order: readonly string[]; readonly delayFeedbackNodes: readonly string[] }
  | { readonly ok: false; readonly code: "UNKNOWN_NODE" | "INVALID_DELAY_BOUNDS" | "DELAY_BUDGET_EXCEEDED" | "INVALID_MODULATION" | "CYCLE_WITHOUT_DELAY"; readonly message: string };

function hasNonFiniteInitialValue(v: unknown, depth = 0): boolean {
  if (depth > 32) return true;
  if (typeof v === "number") return !Number.isFinite(v);
  if (v === null || typeof v !== "object") return false;
  if (Array.isArray(v)) return v.some((item) => hasNonFiniteInitialValue(item, depth + 1));
  return Object.values(v as Record<string, unknown>).some((val) => hasNonFiniteInitialValue(val, depth + 1));
}

export function validatePatchGraphTopology(
  nodes: readonly PatchNodeSpec[],
  wires: readonly PatchWireSpec[],
  modulations: readonly ModulationRoute[] = [],
  options?: { readonly maxDelaySteps?: number; readonly maxTotalDelaySteps?: number }
): TopologyValidationResult {
  const maxDelaySteps = options?.maxDelaySteps ?? DEFAULT_BABY_RESOURCE_LIMITS.maxDelaySteps;
  const maxTotalDelaySteps = options?.maxTotalDelaySteps ?? DEFAULT_BABY_RESOURCE_LIMITS.maxTotalDelaySteps;
  if (
    !Number.isSafeInteger(maxDelaySteps) ||
    maxDelaySteps < 1 ||
    !Number.isSafeInteger(maxTotalDelaySteps) ||
    maxTotalDelaySteps < 1
  ) {
    return {
      ok: false,
      code: "INVALID_DELAY_BOUNDS",
      message: "Topology delay budget limits (maxDelaySteps, maxTotalDelaySteps) must be positive safe integers",
    };
  }

  let totalDelaySteps = 0;
  const nodeMap = new Map<string, PatchNodeSpec>();
  const delayNodes = new Set<string>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
    if (n.kind === "delay" || n.kind === "state") {
      if (
        !n.delay ||
        !Number.isSafeInteger(n.delay.delaySteps) ||
        n.delay.delaySteps < 1 ||
        n.delay.delaySteps > maxDelaySteps ||
        n.delay.clamp !== true ||
        !Number.isFinite(n.delay.outRange.min) ||
        !Number.isFinite(n.delay.outRange.max) ||
        n.delay.outRange.min > n.delay.outRange.max ||
        n.delay.initialValue === undefined ||
        hasNonFiniteInitialValue(n.delay.initialValue)
      ) {
        return {
          ok: false,
          code: "INVALID_DELAY_BOUNDS",
          message: `Delay/state node '${n.id}' must declare delaySteps in [1, ${maxDelaySteps}], finite outRange, finite initialValue, and clamp: true`,
        };
      }
      if (
        typeof n.delay.initialValue === "number" &&
        (n.delay.initialValue < n.delay.outRange.min || n.delay.initialValue > n.delay.outRange.max)
      ) {
        return {
          ok: false,
          code: "INVALID_DELAY_BOUNDS",
          message: `Delay/state node '${n.id}' initialValue ${n.delay.initialValue} is outside outRange [${n.delay.outRange.min}, ${n.delay.outRange.max}]`,
        };
      }
      totalDelaySteps += n.delay.delaySteps;
      if (!Number.isSafeInteger(totalDelaySteps) || totalDelaySteps > maxTotalDelaySteps) {
        return {
          ok: false,
          code: "DELAY_BUDGET_EXCEEDED",
          message: `Total delaySteps ${totalDelaySteps} exceeds admitted budget ${maxTotalDelaySteps}`,
        };
      }
      delayNodes.add(n.id);
    }
  }

  for (const m of modulations) {
    if (
      !Number.isFinite(m.depth) ||
      m.clamp !== true ||
      !Number.isFinite(m.outRange.min) ||
      !Number.isFinite(m.outRange.max) ||
      m.outRange.min > m.outRange.max ||
      (m.smoothingMs !== undefined && (!Number.isFinite(m.smoothingMs) || m.smoothingMs < 0))
    ) {
      return {
        ok: false,
        code: "INVALID_MODULATION",
        message: `ModulationRoute '${m.id}' has invalid depth, range, smoothingMs, or missing clamp: true`,
      };
    }
  }

  const adj = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const n of nodes) {
    adj.set(n.id, []);
    indeg.set(n.id, 0);
  }

  const addEdge = (from: string, to: string): string | null => {
    if (!nodeMap.has(from) || !nodeMap.has(to)) {
      return `Edge references unknown node '${from}' -> '${to}'`;
    }
    // Delay/state nodes break combinational cycles on their outgoing feedback edge
    if (delayNodes.has(from)) return null;
    adj.get(from)!.push(to);
    indeg.set(to, (indeg.get(to) ?? 0) + 1);
    return null;
  };

  for (const w of wires) {
    const err = addEdge(w.fromNode, w.toNode);
    if (err) return { ok: false, code: "UNKNOWN_NODE", message: err };
  }
  for (const m of modulations) {
    const err = addEdge(m.source.nodeId, m.target.nodeId);
    if (err) return { ok: false, code: "UNKNOWN_NODE", message: err };
  }

  const queue: string[] = [];
  for (const [id, d] of indeg.entries()) {
    if (d === 0) queue.push(id);
  }
  queue.sort();

  const order: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    order.push(cur);
    for (const next of adj.get(cur) ?? []) {
      const nd = (indeg.get(next) ?? 0) - 1;
      indeg.set(next, nd);
      if (nd === 0) {
        queue.push(next);
        queue.sort();
      }
    }
  }

  if (order.length !== nodes.length) {
    return {
      ok: false,
      code: "CYCLE_WITHOUT_DELAY",
      message: "Combinational cycle detected across wires/modulations; insert a bounded delay/state node",
    };
  }

  return { ok: true, order, delayFeedbackNodes: [...delayNodes].sort() };
}

// ---------------------------------------------------------------------------
// Canonical Rational Timebase & Deterministic Event Ordering
// ---------------------------------------------------------------------------

export interface TimeMeter {
  readonly num: number;
  readonly den: number;
  readonly beatUnit: "quarter" | "meter_denominator";
}

export interface Timebase {
  readonly tempoBpm: RatValue;
  readonly meter: TimeMeter;
  readonly ppq: number;
  readonly sampleRate: number;
  readonly fps: number;
  readonly stepRateHz?: number;
}

const VALID_METER_DENS = new Set([1, 2, 4, 8, 16, 32]);

export function validateTimebase(tb: Timebase): Timebase {
  assertPositiveRat(tb.tempoBpm);
  if (!Number.isSafeInteger(tb.meter.num) || tb.meter.num < 1 || tb.meter.num > 64) {
    throw new Error(`INVALID_TIMEBASE: meter.num must be integer in [1, 64], got ${tb.meter.num}`);
  }
  if (!VALID_METER_DENS.has(tb.meter.den)) {
    throw new Error(`INVALID_TIMEBASE: meter.den must be power of 2 in [1..32], got ${tb.meter.den}`);
  }
  if (tb.meter.beatUnit !== "quarter" && tb.meter.beatUnit !== "meter_denominator") {
    throw new Error(`INVALID_TIMEBASE: invalid beatUnit '${String(tb.meter.beatUnit)}'`);
  }
  if (!Number.isSafeInteger(tb.ppq) || tb.ppq < 1 || tb.ppq > 96_000) {
    throw new Error(`INVALID_TIMEBASE: ppq must be integer in [1, 96000], got ${tb.ppq}`);
  }
  if (!Number.isSafeInteger(tb.sampleRate) || tb.sampleRate < 8000 || tb.sampleRate > 96_000) {
    throw new Error(`INVALID_TIMEBASE: sampleRate must be integer in [8000, 96000], got ${tb.sampleRate}`);
  }
  if (!Number.isSafeInteger(tb.fps) || tb.fps < 1 || tb.fps > 120) {
    throw new Error(`INVALID_TIMEBASE: fps must be integer in [1, 120], got ${tb.fps}`);
  }
  if (tb.stepRateHz !== undefined && (!Number.isFinite(tb.stepRateHz) || tb.stepRateHz <= 0)) {
    throw new Error(`INVALID_TIMEBASE: stepRateHz must be positive finite, got ${tb.stepRateHz}`);
  }
  return tb;
}

/**
 * Converts 1-based (bar, beatInBar) into exact rational quarter-note beats.
 * In 6/8:
 * - beatUnit: "meter_denominator" -> 6 eighth-note beats per bar (= 3 quarter-beats/bar), beat 1..6.
 * - beatUnit: "quarter" -> quarter-beats directly, 3 quarter-beats/bar.
 */
export function barBeatToQuarterBeats(bar: number, beatInBar: number, meter: TimeMeter): RatValue {
  if (!Number.isSafeInteger(bar) || bar < 1) {
    throw new Error(`INVALID_BAR: bar must be >= 1, got ${bar}`);
  }
  if (!Number.isSafeInteger(beatInBar) || beatInBar < 1) {
    throw new Error(`INVALID_BEAT: beatInBar must be >= 1, got ${beatInBar}`);
  }
  const quarterBeatsPerBar = makeRat(safeMulInt(meter.num, 4), meter.den);
  const completedBars = makeRat(bar - 1, 1);
  const barOffset = mulRat(completedBars, quarterBeatsPerBar);
  const beatOffset =
    meter.beatUnit === "meter_denominator"
      ? makeRat(safeMulInt(beatInBar - 1, 4), meter.den)
      : makeRat(beatInBar - 1, 1);
  return makeRat(
    safeMulInt(barOffset.n, beatOffset.d) + safeMulInt(beatOffset.n, barOffset.d),
    safeMulInt(barOffset.d, beatOffset.d)
  );
}

export function quarterBeatsToSeconds(beats: RatValue, tempoBpm: RatValue): RatValue {
  const b = assertCanonicalRat(beats);
  const bpm = assertPositiveRat(tempoBpm);
  const secPerBeat = makeRat(safeMulInt(60, bpm.d), bpm.n);
  return mulRat(b, secPerBeat);
}

export function quarterBeatsToTicks(beats: RatValue, ppq: number): number {
  return ratToTicks(assertCanonicalRat(beats), ppq);
}

export function secondsToSampleIndex(
  sec: RatValue,
  sampleRate: number,
  rounding: "floor" | "round" = "floor"
): number {
  const s = assertCanonicalRat(sec);
  if (s.n < 0) throw new Error("NEGATIVE_TIME: seconds cannot be negative");
  const num = safeMulInt(s.n, sampleRate);
  return rounding === "round" ? Math.round(num / s.d) : Math.floor(num / s.d);
}

export function secondsToFrameIndex(
  sec: RatValue,
  fps: number,
  rounding: "floor" | "round" = "floor"
): number {
  const s = assertCanonicalRat(sec);
  if (s.n < 0) throw new Error("NEGATIVE_TIME: seconds cannot be negative");
  const num = safeMulInt(s.n, fps);
  return rounding === "round" ? Math.round(num / s.d) : Math.floor(num / s.d);
}

/**
 * Exact frame count on half-open [0, durationSec): e.g. 8s @ 24fps = 192 frames (0..191).
 */
export function frameCountForHalfOpenWindow(durationSec: RatValue, fps: number): number {
  const s = assertPositiveRat(durationSec);
  const num = safeMulInt(s.n, fps);
  return Math.ceil(num / s.d);
}

export interface TimedEventKey {
  readonly time: RatValue;
  readonly priority: number;
  readonly sourceNodeId: string;
  readonly eventIndex: number;
}

export function compareTimedEvents(a: TimedEventKey, b: TimedEventKey): number {
  const t = cmpRat(a.time, b.time);
  if (t !== 0) return t;
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.sourceNodeId !== b.sourceNodeId) return a.sourceNodeId < b.sourceNodeId ? -1 : 1;
  return a.eventIndex - b.eventIndex;
}

// ---------------------------------------------------------------------------
// Trusted Host-Owned Media Handles & Cartridge Non-Persistence
// ---------------------------------------------------------------------------

export interface MediaHandleRef {
  readonly kind: "handle";
  readonly domain: "audio" | "raster";
  readonly id: string;
  readonly sessionId: string;
  readonly readOnly: true;
  readonly bytes: number;
  readonly meta: Readonly<Record<string, number | string | boolean>>;
}

export class MediaHandleRegistry {
  private readonly entries = new Map<string, MediaHandleRef>();
  private nextSeq = 1;

  register(
    domain: "audio" | "raster",
    sessionId: string,
    bytes: number,
    meta: Readonly<Record<string, number | string | boolean>> = {}
  ): MediaHandleRef {
    if (!sessionId) throw new Error("INVALID_SESSION_ID");
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error("INVALID_HANDLE_BYTES");
    const id = `mh_${domain}_${this.nextSeq++}`;
    const ref: MediaHandleRef = Object.freeze({
      kind: "handle",
      domain,
      id,
      sessionId,
      readOnly: true,
      bytes,
      meta: Object.freeze({ ...meta }),
    });
    this.entries.set(id, ref);
    return ref;
  }

  verify(
    ref: unknown,
    expectedSessionId: string,
    expectedDomain?: "audio" | "raster"
  ): { readonly ok: true; readonly handle: MediaHandleRef } | { readonly ok: false; readonly code: string; readonly message: string } {
    if (!ref || typeof ref !== "object") {
      return { ok: false, code: "INVALID_HANDLE", message: "Handle must be an object" };
    }
    const candidate = ref as Partial<MediaHandleRef>;
    if (candidate.kind !== "handle" || typeof candidate.id !== "string") {
      return { ok: false, code: "INVALID_HANDLE", message: "Malformed media handle" };
    }
    const stored = this.entries.get(candidate.id);
    if (!stored) {
      return { ok: false, code: "FORGED_OR_REVOKED_HANDLE", message: `Unknown or revoked handle '${candidate.id}'` };
    }
    if (stored.sessionId !== expectedSessionId) {
      return { ok: false, code: "HANDLE_OWNERSHIP_MISMATCH", message: `Handle '${candidate.id}' belongs to another session` };
    }
    if (expectedDomain && stored.domain !== expectedDomain) {
      return { ok: false, code: "HANDLE_DOMAIN_MISMATCH", message: `Expected '${expectedDomain}' handle, got '${stored.domain}'` };
    }
    return { ok: true, handle: stored };
  }

  revoke(id: string): boolean {
    return this.entries.delete(id);
  }

  disposeSession(sessionId: string): number {
    let removed = 0;
    for (const [id, ref] of this.entries.entries()) {
      if (ref.sessionId === sessionId) {
        this.entries.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  totalBytes(): number {
    let total = 0;
    for (const ref of this.entries.values()) total += ref.bytes;
    return total;
  }
}

export function assertNoTransientHandles(value: unknown, path = "$"): void {
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoTransientHandles(value[i], `${path}[${i}]`);
    }
    return;
  }
  const obj = value as Record<string, unknown>;
  if (obj.kind === "handle") {
    throw new Error(`TRANSIENT_HANDLE_IN_CARTRIDGE: transient media handle at ${path} cannot be persisted in cartridges`);
  }
  for (const k of Object.keys(obj)) {
    assertNoTransientHandles(obj[k], `${path}.${k}`);
  }
}

// ---------------------------------------------------------------------------
// Component Versioning, Creative Digests & Cartridge Pinning
// ---------------------------------------------------------------------------

export interface BabyComponentPin {
  readonly componentId: string;
  readonly version: string;
  readonly creativeDigest: string;
  readonly implementationDigest: string;
}

export function computeCreativeComponentDigest(c: CreativeComponentContract): string {
  const canonical = {
    componentId: c.componentId,
    version: c.version,
    implementationDigest: c.implementationDigest,
    framework: c.framework,
    status: c.status,
    stateful: c.stateful,
    seedPolicy: c.seedPolicy,
    inputs: c.inputs,
    outputs: c.outputs,
    semanticControls: c.semanticControls,
  };
  return `sha256:${sha256Hex(JSON.stringify(canonical))}`;
}

export function createBabyComponentPin(c: CreativeComponentContract): BabyComponentPin {
  return Object.freeze({
    componentId: c.componentId,
    version: c.version,
    creativeDigest: computeCreativeComponentDigest(c),
    implementationDigest: c.implementationDigest,
  });
}

export function verifyComponentPins(
  pins: readonly BabyComponentPin[],
  activeContracts: ReadonlyMap<string, CreativeComponentContract>
): { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string } {
  for (const pin of pins) {
    const active = activeContracts.get(pin.componentId);
    if (!active) {
      return { ok: false, code: "MISSING_COMPONENT", message: `Pinned component '${pin.componentId}' is not loaded` };
    }
    if (active.version !== pin.version) {
      return {
        ok: false,
        code: "COMPONENT_VERSION_MISMATCH",
        message: `Component '${pin.componentId}' version mismatch: expected ${pin.version}, got ${active.version}`,
      };
    }
    const activeCreativeDigest = computeCreativeComponentDigest(active);
    if (activeCreativeDigest !== pin.creativeDigest || active.implementationDigest !== pin.implementationDigest) {
      return {
        ok: false,
        code: "COMPONENT_DIGEST_MISMATCH",
        message: `Component '${pin.componentId}' digest mismatch`,
      };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Resource Admission & Cancellation
// ---------------------------------------------------------------------------

export interface BabyResourceLimits {
  readonly maxNodes: number;
  readonly maxWires: number;
  readonly maxEvents: number;
  readonly maxSampleMemoryBytes: number;
  readonly maxDurationSec: number;
  readonly maxPixels: number;
  readonly maxIterations: number;
  readonly maxDelaySteps: number;
  readonly maxTotalDelaySteps: number;
}

export const DEFAULT_BABY_RESOURCE_LIMITS: BabyResourceLimits = Object.freeze({
  maxNodes: 128,
  maxWires: 512,
  maxEvents: 4096,
  maxSampleMemoryBytes: 16 * 1024 * 1024,
  maxDurationSec: 30,
  maxPixels: 1_048_576,
  maxIterations: 100_000,
  maxDelaySteps: 4096,
  maxTotalDelaySteps: 16_384,
});

export interface BabyWorkloadRequest {
  readonly nodes?: number;
  readonly wires?: number;
  readonly events?: number;
  readonly sampleMemoryBytes?: number;
  readonly durationSec?: number;
  readonly pixels?: number;
  readonly iterations?: number;
  readonly delaySteps?: number;
}

export type AdmissionResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code:
        | "CANCELLED"
        | "INVALID_LIMITS"
        | "INVALID_REQUEST"
        | "GRAPH_TOO_LARGE"
        | "EVENT_LIMIT"
        | "SAMPLE_MEMORY_LIMIT"
        | "DURATION_LIMIT"
        | "PIXEL_LIMIT"
        | "ITERATION_LIMIT"
        | "DELAY_LIMIT";
      readonly message: string;
    };

function isNonNegativeSafeInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function isNonNegativeFinite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

export function admitBabyWorkload(
  req: BabyWorkloadRequest,
  limits: BabyResourceLimits = DEFAULT_BABY_RESOURCE_LIMITS,
  signal?: AbortSignal
): AdmissionResult {
  if (signal?.aborted) {
    return { ok: false, code: "CANCELLED", message: "Workload cancelled before admission" };
  }
  if (!limits || typeof limits !== "object") {
    return { ok: false, code: "INVALID_LIMITS", message: "Resource limits must be an object" };
  }
  const intLimits: readonly [keyof BabyResourceLimits, unknown][] = [
    ["maxNodes", limits.maxNodes],
    ["maxWires", limits.maxWires],
    ["maxEvents", limits.maxEvents],
    ["maxSampleMemoryBytes", limits.maxSampleMemoryBytes],
    ["maxPixels", limits.maxPixels],
    ["maxIterations", limits.maxIterations],
    ["maxDelaySteps", limits.maxDelaySteps],
    ["maxTotalDelaySteps", limits.maxTotalDelaySteps],
  ];
  for (const [k, v] of intLimits) {
    if (!isNonNegativeSafeInt(v)) {
      return { ok: false, code: "INVALID_LIMITS", message: `Limit '${k}' must be a nonnegative safe integer` };
    }
  }
  if (!isNonNegativeFinite(limits.maxDurationSec)) {
    return { ok: false, code: "INVALID_LIMITS", message: "Limit 'maxDurationSec' must be a nonnegative finite number" };
  }
  if (!req || typeof req !== "object") {
    return { ok: false, code: "INVALID_REQUEST", message: "Workload request must be an object" };
  }
  const intReqs: readonly [keyof BabyWorkloadRequest, unknown][] = [
    ["nodes", req.nodes],
    ["wires", req.wires],
    ["events", req.events],
    ["sampleMemoryBytes", req.sampleMemoryBytes],
    ["pixels", req.pixels],
    ["iterations", req.iterations],
    ["delaySteps", req.delaySteps],
  ];
  for (const [k, v] of intReqs) {
    if (v !== undefined && !isNonNegativeSafeInt(v)) {
      return { ok: false, code: "INVALID_REQUEST", message: `Request '${k}' must be a nonnegative safe integer` };
    }
  }
  if (req.durationSec !== undefined && !isNonNegativeFinite(req.durationSec)) {
    return { ok: false, code: "INVALID_REQUEST", message: "Request 'durationSec' must be a nonnegative finite number" };
  }
  if (req.nodes !== undefined && req.nodes > limits.maxNodes) {
    return { ok: false, code: "GRAPH_TOO_LARGE", message: `Node count ${req.nodes} exceeds maxNodes ${limits.maxNodes}` };
  }
  if (req.wires !== undefined && req.wires > limits.maxWires) {
    return { ok: false, code: "GRAPH_TOO_LARGE", message: `Wire count ${req.wires} exceeds maxWires ${limits.maxWires}` };
  }
  if (req.events !== undefined && req.events > limits.maxEvents) {
    return { ok: false, code: "EVENT_LIMIT", message: `Event count ${req.events} exceeds maxEvents ${limits.maxEvents}` };
  }
  if (req.sampleMemoryBytes !== undefined && req.sampleMemoryBytes > limits.maxSampleMemoryBytes) {
    return {
      ok: false,
      code: "SAMPLE_MEMORY_LIMIT",
      message: `Sample memory ${req.sampleMemoryBytes} B exceeds maxSampleMemoryBytes ${limits.maxSampleMemoryBytes}`,
    };
  }
  if (req.durationSec !== undefined && req.durationSec > limits.maxDurationSec) {
    return {
      ok: false,
      code: "DURATION_LIMIT",
      message: `Duration ${req.durationSec} s exceeds maxDurationSec ${limits.maxDurationSec}`,
    };
  }
  if (req.pixels !== undefined && req.pixels > limits.maxPixels) {
    return { ok: false, code: "PIXEL_LIMIT", message: `Pixel count ${req.pixels} exceeds maxPixels ${limits.maxPixels}` };
  }
  if (req.iterations !== undefined && req.iterations > limits.maxIterations) {
    return {
      ok: false,
      code: "ITERATION_LIMIT",
      message: `Iterations ${req.iterations} exceeds maxIterations ${limits.maxIterations}`,
    };
  }
  if (req.delaySteps !== undefined && req.delaySteps > limits.maxDelaySteps) {
    return {
      ok: false,
      code: "DELAY_LIMIT",
      message: `Delay steps ${req.delaySteps} exceeds maxDelaySteps ${limits.maxDelaySteps}`,
    };
  }
  return { ok: true };
}
