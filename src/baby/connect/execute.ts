/**
 * Simon Baby Connect — deterministic offline execution engine.
 *
 * Step-based, topologically ordered evaluation over a bounded workload:
 * explicit adapters and combiners, controlled bounded feedback (delay/state),
 * bounded event queues with explicit overflow policies, universal modulation,
 * workload-derived admission, cancellation at bounded checkpoints, and a
 * deterministic rolling trace hash. Denial happens before any node executes.
 * Note: `events` feeds operate as ordered non-timed queues (sorted
 * deterministically by `(time, priority, sourceNodeId, eventIndex)` and popped
 * one item per step, not timestamp-synchronous event delivery).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { sha256Hex } from "../../core/hash.js";
import type { RatValue } from "../../core/rational.js";
import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  MediaHandleRegistry,
  admitBabyWorkload,
  compareTimedEvents,
  type BabyResourceLimits,
  type MediaHandleRef,
  type ModulationRoute,
  type Timebase,
} from "../shared/index.js";
import { builtinImplementationDigest } from "./builtins.js";
import { deriveWorkload, validatePatchGraph } from "./graph.js";
import { evaluateModulationRoutes } from "./modulation.js";
import { BoundedEventQueue, type OverflowPolicy } from "./queue.js";
import type {
  ComponentRegistry,
  ConnectNode,
  ParamValue,
  PatchGraph,
  PatchDiagnostic,
} from "./types.js";

// ---------------------------------------------------------------------------
// Values and kernels
// ---------------------------------------------------------------------------

export interface EventValue {
  readonly time: RatValue;
  readonly kind: string;
  readonly value: number;
  readonly priority: number;
}

export type SignalValue =
  | number
  | string
  | boolean
  | null
  | EventValue
  | readonly SignalValue[]
  | { readonly [key: string]: SignalValue };

export interface KernelState {
  /** Past recorded values, index 0 = previous step. Bounded by the node's delay bound. */
  readonly history: readonly SignalValue[];
  push(value: SignalValue): void;
}

export interface KernelContext {
  readonly step: number;
  readonly timebase: Timebase;
  readonly params: Readonly<Record<string, ParamValue>>;
  readonly state: KernelState;
}

export type NodeKernel = (
  inputs: ReadonlyMap<string, SignalValue | undefined>,
  ctx: KernelContext
) => ReadonlyMap<string, SignalValue>;

export interface EngineEvent {
  readonly time: RatValue;
  readonly priority?: number;
  readonly value: SignalValue;
}

export interface ExecuteRequest {
  readonly graph: PatchGraph;
  readonly registry: ComponentRegistry;
  /** Pure kernels for non-builtin components (supplied by their frameworks). */
  readonly kernels?: ReadonlyMap<string, NodeKernel>;
  /** Host-owned kernels; consulted only for granted capabilities (denial before effects). */
  readonly hostKernels?: ReadonlyMap<string, NodeKernel>;
  readonly grants?: readonly string[];
  readonly inputs?: ReadonlyMap<string, readonly SignalValue[]>;
  /**
   * Event queue delivery mode per port (default `"ordered_queue"`):
   * - `"ordered_queue"`: `BoundedEventQueue` sorts events deterministically by
   *   `(time, priority, sourceNodeId, eventIndex)` and pops one item per step.
   * - `"timestamp_gated"`: pops the earliest queued event only when its rational
   *   time (`time.n / time.d` seconds) is <= `(step * dtMs) / 1000`.
   * - `"timestamp_gated_burst"`: pops all queued events whose rational time
   *   is <= `(step * dtMs) / 1000` (bounded by queue capacity and `limits.maxEvents`),
   *   delivering a single `EventValue` if one is due or `EventValue[]` if multiple.
   */
  readonly events?: ReadonlyMap<string, readonly EngineEvent[]>;
  readonly eventDelivery?: "ordered_queue" | "timestamp_gated" | "timestamp_gated_burst";
  readonly steps: number;
  readonly dtMs?: number;
  readonly queue?: { readonly capacity?: number; readonly overflowPolicy?: OverflowPolicy };
  readonly limits?: BabyResourceLimits;
  readonly maxWorkUnits?: number;
  readonly signal?: AbortSignal;
  /** Trusted host media handle registry + session for resolving audio_ref/raster_ref inputs. */
  readonly mediaHandles?: { readonly registry: MediaHandleRegistry; readonly sessionId: string };
}

export type ExecutionErrorCode =
  | "INVALID_REQUEST"
  | "CANCELLED"
  | "WORK_BUDGET_EXCEEDED"
  | "BUFFER_OVERFLOW"
  | "KERNEL_MISSING"
  | "UNAUTHORIZED_CAPABILITY"
  | "TRANSIENT_HANDLE_IN_GRAPH"
  | "HANDLE_REFUSED"
  | "NON_FINITE"
  | "EXECUTION_ERROR";

export interface ExecutionResultBase {
  readonly steps: number;
  readonly workUnits: number;
  readonly eventsAccepted: number;
  readonly eventsDropped: number;
  readonly overflowCount: number;
}

export type ExecutionResult =
  | (ExecutionResultBase & {
      readonly ok: true;
      readonly outputs: Readonly<Record<string, SignalValue>>;
      readonly traceHash: string;
    })
  | (ExecutionResultBase & {
      readonly ok: false;
      readonly code: ExecutionErrorCode;
      readonly message: string;
      readonly diagnostics?: readonly PatchDiagnostic[];
    });

// ---------------------------------------------------------------------------
// Built-in kernels (combiners + explicit adapters)
// ---------------------------------------------------------------------------

function numParam(params: Readonly<Record<string, ParamValue>>, name: string, fallback: number): number {
  const v = params[name];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function asNumber(v: SignalValue | undefined, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function isEventValue(v: SignalValue | undefined): v is EventValue {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    typeof (v as EventValue).time === "object" &&
    (v as EventValue).kind !== undefined &&
    typeof (v as EventValue).value === "number"
  );
}

function eventList(v: SignalValue | undefined): EventValue[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.filter(isEventValue);
  return isEventValue(v) ? [v] : [];
}

const BUILTIN_KERNELS = new Map<string, NodeKernel>([
  [
    "baby.connect.merge_events",
    (inputs, _ctx) => {
      const merged = [...eventList(inputs.get("a")), ...eventList(inputs.get("b"))];
      merged.sort((x, y) => {
        const t = compareTimedEvents(
          { time: x.time, priority: x.priority, sourceNodeId: "", eventIndex: 0 },
          { time: y.time, priority: y.priority, sourceNodeId: "", eventIndex: 0 }
        );
        return t !== 0 ? t : x.value - y.value;
      });
      return new Map<string, SignalValue>([["out", merged]]);
    },
  ],
  [
    "baby.connect.mix_scalar",
    (inputs, ctx) => {
      const gainA = numParam(ctx.params, "gainA", 1);
      const gainB = numParam(ctx.params, "gainB", 1);
      const sum = gainA * asNumber(inputs.get("a")) + gainB * asNumber(inputs.get("b"));
      return new Map<string, SignalValue>([["out", Math.max(-1, Math.min(1, sum))]]);
    },
  ],
  [
    "baby.connect.compose_scene",
    (inputs, _ctx) =>
      new Map<string, SignalValue>([
        ["out", { kind: "scene_compose", under: inputs.get("under") ?? null, over: inputs.get("over") ?? null }],
      ]),
  ],
  [
    "baby.connect.adapter.event_to_trigger",
    (inputs, _ctx) => new Map<string, SignalValue>([["out", inputs.get("in") !== undefined ? 1 : 0]]),
  ],
  [
    "baby.connect.adapter.trigger_to_envelope",
    (inputs, ctx) => {
      const decay = numParam(ctx.params, "decay", 0.9);
      const trig = asNumber(inputs.get("in"));
      const prev = asNumber(ctx.state.history[0], 0);
      const env = Math.max(trig, prev * decay);
      ctx.state.push(env);
      return new Map<string, SignalValue>([["out", Math.max(0, Math.min(1, env))]]);
    },
  ],
  ["baby.connect.adapter.scalar_to_control", (inputs, _ctx) => new Map<string, SignalValue>([["out", asNumber(inputs.get("in"))]])],
  [
    "baby.connect.adapter.sample_and_hold",
    (inputs, ctx) => {
      const current = inputs.get("in");
      const held = current !== undefined ? current : ctx.state.history[0] ?? 0;
      if (current !== undefined) ctx.state.push(current);
      return new Map<string, SignalValue>([["out", held]]);
    },
  ],
  [
    "baby.connect.adapter.linear_interp",
    (inputs, ctx) => {
      const alpha = Math.max(0, Math.min(1, numParam(ctx.params, "alpha", 1)));
      const target = asNumber(inputs.get("in"));
      const prev = asNumber(ctx.state.history[0], target);
      const out = prev + (target - prev) * alpha;
      ctx.state.push(out);
      return new Map<string, SignalValue>([["out", out]]);
    },
  ],
  [
    "baby.connect.adapter.resample_control",
    (inputs, ctx) => {
      const alpha = Math.max(0, Math.min(1, numParam(ctx.params, "alpha", 1)));
      const target = asNumber(inputs.get("in"));
      const prev = asNumber(ctx.state.history[0], target);
      const out = prev + (target - prev) * alpha;
      ctx.state.push(out);
      return new Map<string, SignalValue>([["out", out]]);
    },
  ],
  [
    "baby.connect.adapter.quantize_to_frame",
    (inputs, ctx) => {
      const frameSteps = Math.max(1, Math.floor(numParam(ctx.params, "frameSteps", 1)));
      const current = inputs.get("in");
      const on = current !== undefined && ctx.step % frameSteps === 0;
      const out = on ? current! : ctx.state.history[0] ?? 0;
      if (on) ctx.state.push(current!);
      return new Map<string, SignalValue>([["out", out]]);
    },
  ],
  [
    "baby.connect.adapter.midi_to_hz",
    (inputs, _ctx) => new Map<string, SignalValue>([["out", 440 * Math.pow(2, (asNumber(inputs.get("in"), 69) - 69) / 12)]]),
  ],
  [
    "baby.connect.adapter.hz_to_midi",
    (inputs, _ctx) => {
      const f = asNumber(inputs.get("in"), 440);
      return new Map<string, SignalValue>([["out", 69 + 12 * Math.log2(Math.max(f, 1e-12) / 440)]]);
    },
  ],
  [
    "baby.connect.adapter.deg_to_rad",
    (inputs, _ctx) => new Map<string, SignalValue>([["out", (asNumber(inputs.get("in")) * Math.PI) / 180]]),
  ],
  [
    "baby.connect.adapter.rad_to_deg",
    (inputs, _ctx) => new Map<string, SignalValue>([["out", (asNumber(inputs.get("in")) * 180) / Math.PI]]),
  ],
  [
    "baby.connect.adapter.beat_to_sec",
    (inputs, ctx) =>
      new Map<string, SignalValue>([
        ["out", (asNumber(inputs.get("in")) * 60 * Number(ctx.timebase.tempoBpm.d)) / Number(ctx.timebase.tempoBpm.n)],
      ]),
  ],
  [
    "baby.connect.adapter.sec_to_beat",
    (inputs, ctx) =>
      new Map<string, SignalValue>([
        ["out", (asNumber(inputs.get("in")) * Number(ctx.timebase.tempoBpm.n)) / (60 * Number(ctx.timebase.tempoBpm.d))],
      ]),
  ],
  [
    "baby.connect.adapter.bipolar_to_norm",
    (inputs, _ctx) => new Map<string, SignalValue>([["out", (asNumber(inputs.get("in")) + 1) / 2]]),
  ],
  [
    "baby.connect.adapter.range_map_clamp",
    (inputs, ctx) => {
      const inMin = numParam(ctx.params, "inMin", 0);
      const inMax = numParam(ctx.params, "inMax", 1);
      const outMin = numParam(ctx.params, "outMin", 0);
      const outMax = numParam(ctx.params, "outMax", 1);
      const x = asNumber(inputs.get("in"));
      const span = inMax - inMin;
      const t = span === 0 ? 0 : (x - inMin) / span;
      const y = outMin + t * (outMax - outMin);
      const lo = Math.min(outMin, outMax);
      const hi = Math.max(outMin, outMax);
      return new Map<string, SignalValue>([["out", Math.max(lo, Math.min(hi, y))]]);
    },
  ],
  [
    "baby.connect.adapter.event_times_to_trigger",
    (inputs, ctx) => {
      const beatsPerStep = numParam(ctx.params, "beatsPerStep", 0.5);
      const raw = inputs.get("in");
      const times: number[] = Array.isArray(raw) ? raw.filter((v): v is number => typeof v === "number") : [];
      const windowStart = ctx.step * beatsPerStep;
      const windowEnd = windowStart + beatsPerStep;
      const hit = times.some((t) => t >= windowStart && t < windowEnd);
      return new Map<string, SignalValue>([["out", hit ? 1 : 0]]);
    },
  ],
  ["baby.connect.adapter.wrap_list", (inputs, _ctx) => new Map<string, SignalValue>([["out", [asNumber(inputs.get("in"))]]])],
  ["baby.connect.adapter.sanitize_data", (inputs, _ctx) => new Map<string, SignalValue>([["out", inputs.get("in") ?? null]])],
  [
    "baby.connect.adapter.control_signal_to_control",
    (inputs, ctx) => {
      const raw = inputs.get("in");
      const signal = raw as { carrierHz?: number; control?: readonly { x?: number; envelope?: number }[] } | undefined;
      const points = signal?.control ?? [];
      const point = points[ctx.step % Math.max(1, points.length)];
      const x = typeof point?.x === "number" ? point.x : 0;
      const env = typeof point?.envelope === "number" ? point.envelope : 1;
      const gain = numParam(ctx.params, "gain", 1);
      const out = x * env * gain;
      return new Map<string, SignalValue>([["out", Math.max(-1, Math.min(1, out))]]);
    },
  ],
]);

export function builtinKernelFor(componentId: string): NodeKernel | undefined {
  return BUILTIN_KERNELS.get(componentId);
}

// ---------------------------------------------------------------------------
// Canonical trace
// ---------------------------------------------------------------------------

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

function foldTrace(acc: string, stepRecord: unknown): string {
  return sha256Hex(`${acc}|${canonicalJson(stepRecord)}`);
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

const MAX_WORK_UNITS_DEFAULT = 200_000;
const DEFAULT_DT_MS = 1;
const HISTORY_BOUND = 64;

function refusal(
  code: ExecutionErrorCode,
  message: string,
  base: ExecutionResultBase,
  diagnostics?: readonly PatchDiagnostic[]
): ExecutionResult {
  return { ok: false, code, message, diagnostics, ...base };
}

function expectedDomainForPort(
  portKey: string,
  contractById: ReadonlyMap<string, ReturnType<ComponentRegistry["get"]>>
): "audio" | "raster" | undefined {
  const dot = portKey.indexOf(".");
  if (dot <= 0) return undefined;
  const nodeId = portKey.slice(0, dot);
  const portName = portKey.slice(dot + 1);
  const contract = contractById.get(nodeId);
  const port = contract?.inputs.find((p) => p.name === portName);
  if (port?.signalKind === "audio_ref") return "audio";
  if (port?.signalKind === "raster_ref") return "raster";
  return undefined;
}

function validateMediaHandlesContext(
  mediaHandles: ExecuteRequest["mediaHandles"]
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  if (mediaHandles === undefined) return { ok: true };
  if (
    typeof mediaHandles !== "object" ||
    mediaHandles === null ||
    typeof mediaHandles.sessionId !== "string" ||
    mediaHandles.sessionId.trim().length === 0 ||
    typeof mediaHandles.registry !== "object" ||
    mediaHandles.registry === null ||
    typeof mediaHandles.registry.verify !== "function" ||
    typeof mediaHandles.registry.totalBytes !== "function"
  ) {
    return {
      ok: false,
      message: "Malformed mediaHandles context: requires trusted registry and non-empty sessionId",
    };
  }
  return { ok: true };
}

function canonicalizeHandles(
  value: SignalValue,
  expectedDomain: "audio" | "raster" | undefined,
  mediaHandles: ExecuteRequest["mediaHandles"],
  limits: BabyResourceLimits,
  path: string,
  depth = 0
): { readonly ok: true; readonly value: SignalValue } | { readonly ok: false; readonly message: string } {
  if (depth > 16) return { ok: false, message: `Handle scan exceeded max depth at '${path}'` };
  if (value === null || typeof value !== "object") {
    return { ok: true, value };
  }
  if (Array.isArray(value)) {
    const out: SignalValue[] = [];
    for (let i = 0; i < value.length; i++) {
      const r = canonicalizeHandles(value[i]!, expectedDomain, mediaHandles, limits, `${path}[${i}]`, depth + 1);
      if (!r.ok) return r;
      out.push(r.value);
    }
    return { ok: true, value: out };
  }
  const rec = value as Record<string, SignalValue>;
  if (rec.kind === "handle") {
    if (!mediaHandles) {
      return { ok: false, message: `Media handle at '${path}' requires trusted host mediaHandles context` };
    }
    const verified = mediaHandles.registry.verify(rec, mediaHandles.sessionId, expectedDomain);
    if (!verified.ok) {
      return { ok: false, message: `Handle at '${path}' refused: ${verified.code} — ${verified.message}` };
    }
    if (mediaHandles.registry.totalBytes() > limits.maxSampleMemoryBytes) {
      return { ok: false, message: `Aggregate media handle memory exceeds maxSampleMemoryBytes (${limits.maxSampleMemoryBytes})` };
    }
    return { ok: true, value: verified.handle as unknown as SignalValue };
  }
  const outRec: Record<string, SignalValue> = {};
  for (const k of Object.keys(rec)) {
    const r = canonicalizeHandles(rec[k]!, expectedDomain, mediaHandles, limits, `${path}.${k}`, depth + 1);
    if (!r.ok) return r;
    outRec[k] = r.value;
  }
  return { ok: true, value: outRec };
}

export function executePatch(request: ExecuteRequest): ExecutionResult {
  const base: {
    steps: number;
    workUnits: number;
    eventsAccepted: number;
    eventsDropped: number;
    overflowCount: number;
  } = { steps: 0, workUnits: 0, eventsAccepted: 0, eventsDropped: 0, overflowCount: 0 };
  const limits = request.limits ?? DEFAULT_BABY_RESOURCE_LIMITS;
  const maxWorkUnits = request.maxWorkUnits ?? MAX_WORK_UNITS_DEFAULT;
  const dtMs = request.dtMs ?? DEFAULT_DT_MS;

  if (!Number.isSafeInteger(request.steps) || request.steps < 0) {
    return refusal("INVALID_REQUEST", `steps must be a non-negative safe integer, got ${String(request.steps)}`, base);
  }
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return refusal("INVALID_REQUEST", `dtMs must be positive finite, got ${String(dtMs)}`, base);
  }
  const mhValid = validateMediaHandlesContext(request.mediaHandles);
  if (!mhValid.ok) {
    return refusal("HANDLE_REFUSED", mhValid.message, base);
  }

  // I03: verify any media handles in inputs before any kernel sees them.
  if (request.inputs) {
    for (const [portKey, values] of request.inputs) {
      for (let i = 0; i < values.length; i++) {
        const candidate = values[i] as Partial<MediaHandleRef> | undefined;
        if (candidate && typeof candidate === "object" && (candidate as { kind?: string }).kind === "handle") {
          if (!request.mediaHandles) {
            return refusal("HANDLE_REFUSED", "Handle refused: no trusted MediaHandleRegistry provided", base);
          }
          const verified = request.mediaHandles.registry.verify(candidate, request.mediaHandles.sessionId);
          if (!verified.ok) {
            return refusal("HANDLE_REFUSED", "Handle refused: " + verified.code + " " + verified.message, base);
          }
          (values as unknown[])[i] = verified.handle;
        }
      }
    }
  }

  // Deny before effects: full graph validation (compatibility, cycles, taint, capabilities).
  const drivenInputs = new Set<string>([...(request.inputs?.keys() ?? []), ...(request.events?.keys() ?? [])]);
  const validated = validatePatchGraph(request.graph, request.registry, {
    limits,
    grants: request.grants,
    signal: request.signal,
    drivenInputs,
  });
  if (!validated.ok) {
    const first = validated.diagnostics[0];
    const code: ExecutionErrorCode =
      first?.code === "CANCELLED"
        ? "CANCELLED"
        : first?.code === "UNAUTHORIZED_CAPABILITY"
          ? "UNAUTHORIZED_CAPABILITY"
          : first?.code === "TRANSIENT_HANDLE_IN_GRAPH"
            ? "TRANSIENT_HANDLE_IN_GRAPH"
            : "INVALID_REQUEST";
    return refusal(
      code,
      `Patch refused before execution: ${validated.diagnostics.map((d) => d.code).join(", ")}`,
      base,
      validated.diagnostics
    );
  }

  // Workload-derived admission (counts from the actual graph and request, never claims).
  let totalEvents = 0;
  for (const feed of request.events?.values() ?? []) totalEvents += feed.length;
  const derived = deriveWorkload(validated.graph);
  const admission = admitBabyWorkload(
    { ...derived, events: totalEvents, iterations: request.steps },
    limits,
    request.signal
  );
  if (!admission.ok) {
    return refusal(
      admission.code === "CANCELLED" ? "CANCELLED" : "INVALID_REQUEST",
      `${admission.message} (derived workload: nodes=${derived.nodes}, wires=${derived.wires}, delaySteps=${derived.delaySteps}, events=${totalEvents}, iterations=${request.steps})`,
      base
    );
  }
  if (request.signal?.aborted) {
    return refusal("CANCELLED", "Execution cancelled before the first step", base);
  }

  const nodeById = new Map<string, ConnectNode>(validated.graph.nodes.map((n) => [n.id, n]));
  const contractById = new Map(
    validated.graph.nodes.map((n) => [n.id, request.registry.get(n.componentId)])
  );

  // Resolve and canonicalize any media handles in inputs or events BEFORE step 0.
  let canonicalInputs: Map<string, readonly SignalValue[]> | undefined;
  if (request.inputs) {
    canonicalInputs = new Map();
    for (const [portKey, values] of request.inputs) {
      const dom = expectedDomainForPort(portKey, contractById);
      const nextVals: SignalValue[] = [];
      for (let i = 0; i < values.length; i++) {
        const res = canonicalizeHandles(values[i]!, dom, request.mediaHandles, limits, `${portKey}[${i}]`);
        if (!res.ok) return refusal("HANDLE_REFUSED", res.message, base);
        nextVals.push(res.value);
      }
      canonicalInputs.set(portKey, nextVals);
    }
  }
  let canonicalEvents: Map<string, readonly EngineEvent[]> | undefined;
  if (request.events) {
    canonicalEvents = new Map();
    for (const [portKey, feed] of request.events) {
      const dom = expectedDomainForPort(portKey, contractById);
      const nextFeed: EngineEvent[] = [];
      for (let i = 0; i < feed.length; i++) {
        const ev = feed[i]!;
        const res = canonicalizeHandles(ev.value, dom, request.mediaHandles, limits, `${portKey}[${i}].value`);
        if (!res.ok) return refusal("HANDLE_REFUSED", res.message, base);
        nextFeed.push({ ...ev, value: res.value });
      }
      canonicalEvents.set(portKey, nextFeed);
    }
  }

  // Bounded event queues: built before any node executes; "reject" refuses the run.
  const queues = new Map<string, BoundedEventQueue<EngineEvent>>();
  for (const [portKey, feed] of canonicalEvents ?? []) {
    const queue = new BoundedEventQueue<EngineEvent>({
      capacity: request.queue?.capacity,
      overflowPolicy: request.queue?.overflowPolicy ?? "reject",
    });
    let overflowRefusal = false;
    feed.forEach((event, eventIndex) => {
      const outcome = queue.push(
        {
          time: event.time,
          priority: event.priority ?? 0,
          sourceNodeId: portKey,
          eventIndex,
        },
        event
      );
      if (outcome === "rejected") overflowRefusal = true;
    });
    base.eventsAccepted += queue.stats.accepted;
    base.eventsDropped += queue.stats.dropped;
    base.overflowCount += queue.stats.overflow;
    if (overflowRefusal) {
      return refusal(
        "BUFFER_OVERFLOW",
        `Event queue overflow at '${portKey}' (policy: reject, capacity ${queue.capacity})`,
        base
      );
    }
    queues.set(portKey, queue);
  }

  // Wiring map: "nodeId.port" -> "srcNode.srcPort"
  const wiredFrom = new Map<string, string>();
  for (const w of validated.graph.wires) wiredFrom.set(`${w.toNode}.${w.toPort}`, `${w.fromNode}.${w.fromPort}`);

  const routesByTargetNode = new Map<string, ModulationRoute[]>();
  for (const m of validated.graph.modulations) {
    const list = routesByTargetNode.get(m.target.nodeId) ?? [];
    list.push(m);
    routesByTargetNode.set(m.target.nodeId, list);
  }

  const outputs = new Map<string, SignalValue>();
  const histories = new Map<string, SignalValue[]>();
  const smoothing = new Map<string, number>();
  let traceAcc = "start";
  let workUnits = 0;

  const historyOf = (nodeId: string, bound: number): KernelState => {
    let list = histories.get(nodeId);
    if (!list) {
      list = [];
      histories.set(nodeId, list);
    }
    return {
      history: list,
      push(value: SignalValue) {
        list!.unshift(value);
        if (list!.length > bound) list!.length = bound;
      },
    };
  };

  try {
    for (let step = 0; step < request.steps; step++) {
      if (request.signal?.aborted) {
        return refusal("CANCELLED", `Execution cancelled at step ${step}`, {
          ...base,
          steps: step,
          workUnits,
        });
      }
      const stepRecord: Record<string, SignalValue> = {};

      for (const nodeId of validated.order) {
        if (request.signal?.aborted) {
          return refusal("CANCELLED", `Execution cancelled at step ${step}, node '${nodeId}'`, {
            ...base,
            steps: step,
            workUnits,
          });
        }
        workUnits += 1;
        if (workUnits > maxWorkUnits) {
          return refusal("WORK_BUDGET_EXCEEDED", `Work budget ${maxWorkUnits} exceeded at step ${step}, node '${nodeId}'`, {
            ...base,
            steps: step,
            workUnits,
          });
        }

        const node = nodeById.get(nodeId)!;
        const contract = contractById.get(nodeId);
        if (!contract) {
          return refusal("KERNEL_MISSING", `No component contract for node '${nodeId}'`, { ...base, steps: step, workUnits });
        }

        // Gather inputs: wired upstream output > queued event > external step input > default.
        const inputValues = new Map<string, SignalValue | undefined>();
        for (const port of contract.inputs) {
          const portKey = `${nodeId}.${port.name}`;
          const upstream = wiredFrom.get(portKey);
          let value: SignalValue | undefined;
          if (upstream !== undefined) {
            value = outputs.get(upstream);
          } else {
            const queue = queues.get(portKey);
            if (queue) {
              if (request.eventDelivery === "timestamp_gated_burst") {
                const stepTimeSec = (step * dtMs) / 1000;
                const due: EventValue[] = [];
                while (due.length < limits.maxEvents) {
                  const nextEv = queue.peek();
                  if (nextEv === undefined || nextEv.key.time.n / nextEv.key.time.d > stepTimeSec + 1e-12) break;
                  const popped = queue.pop();
                  if (!popped) break;
                  due.push({
                    time: popped.payload.time,
                    kind: "event",
                    value: typeof popped.payload.value === "number" ? popped.payload.value : 0,
                    priority: popped.key.priority,
                  });
                }
                if (due.length === 1) {
                  value = due[0]!;
                } else if (due.length > 1) {
                  value = due;
                }
              } else if (request.eventDelivery === "timestamp_gated") {
                const stepTimeSec = (step * dtMs) / 1000;
                const nextEv = queue.peek();
                if (nextEv !== undefined && nextEv.key.time.n / nextEv.key.time.d <= stepTimeSec + 1e-12) {
                  const event = queue.pop();
                  if (event) {
                    value = {
                      time: event.payload.time,
                      kind: "event",
                      value: typeof event.payload.value === "number" ? event.payload.value : 0,
                      priority: event.key.priority,
                    };
                  }
                }
              } else {
                const event = queue.pop();
                if (event) {
                  value = {
                    time: event.payload.time,
                    kind: "event",
                    value: typeof event.payload.value === "number" ? event.payload.value : 0,
                    priority: event.key.priority,
                  };
                }
              }
            }
            if (value === undefined) {
              const ext = canonicalInputs?.get(portKey);
              value = ext?.[step];
            }
            if (value === undefined) value = port.defaultValue as SignalValue | undefined;
          }
          if (value !== undefined) {
            const dom: "audio" | "raster" | undefined =
              port.signalKind === "audio_ref" ? "audio" : port.signalKind === "raster_ref" ? "raster" : undefined;
            if (dom !== undefined) {
              if (
                typeof value !== "object" ||
                value === null ||
                Array.isArray(value) ||
                (value as Record<string, SignalValue>).kind !== "handle"
              ) {
                return refusal(
                  "HANDLE_REFUSED",
                  `Media port '${portKey}' (${port.signalKind}) requires a verified media handle`,
                  { ...base, steps: step, workUnits }
                );
              }
            }
            if (dom !== undefined || (typeof value === "object" && value !== null)) {
              const checked = canonicalizeHandles(value, dom, request.mediaHandles, limits, portKey);
              if (!checked.ok) {
                return refusal("HANDLE_REFUSED", checked.message, { ...base, steps: step, workUnits });
              }
              value = checked.value;
            }
          }
          inputValues.set(port.name, value);
        }

        // Universal modulation: applied to this node's modulatable ports before it executes.
        const routes = routesByTargetNode.get(nodeId);
        if (routes && routes.length > 0) {
          const baseValues = new Map<string, number>();
          for (const route of routes) {
            const key = `${route.target.nodeId}.${route.target.port}`;
            const current = inputValues.get(route.target.port);
            baseValues.set(key, typeof current === "number" && Number.isFinite(current) ? current : 0);
          }
          const sourceValues = new Map<string, number>();
          for (const route of routes) {
            const source = outputs.get(`${route.source.nodeId}.${route.source.port}`);
            sourceValues.set(
              `${route.source.nodeId}.${route.source.port}`,
              typeof source === "number" && Number.isFinite(source) ? source : NaN
            );
          }
          const modulated = evaluateModulationRoutes({
            routes,
            baseValues,
            sourceValues,
            order: validated.order,
            dtMs,
            smoothing,
          });
          if (!modulated.ok) {
            return refusal(
              modulated.code === "NON_FINITE_SOURCE" ? "NON_FINITE" : "EXECUTION_ERROR",
              `Modulation refused at step ${step}: ${modulated.message}`,
              { ...base, steps: step, workUnits }
            );
          }
          for (const [key, value] of modulated.values) {
            const portName = key.slice(nodeId.length + 1);
            inputValues.set(portName, value);
          }
          for (const [id, value] of modulated.smoothing) smoothing.set(id, value);
        }

        // Resolve kernel: built-in > framework kernel > granted host kernel (never self-declared).
        let kernel = BUILTIN_KERNELS.get(node.componentId);
        let isHostKernel = false;
        if (!kernel) {
          kernel = request.kernels?.get(node.componentId);
        }
        if (!kernel) {
          const host = request.hostKernels?.get(node.componentId);
          const required = contract.requiredCapability;
          if (host && required && (request.grants ?? []).includes(required)) {
            kernel = host;
            isHostKernel = true;
          } else if (host || required) {
            return refusal(
              "UNAUTHORIZED_CAPABILITY",
              `Node '${nodeId}' (${node.componentId}) requires host capability '${required ?? "unknown"}' which is not granted; refusing before effects`,
              { ...base, steps: step, workUnits }
            );
          }
        }

        let nodeOutputs: ReadonlyMap<string, SignalValue>;
        if (node.kind === "delay" || node.kind === "state") {
          // Controlled bounded feedback storage (delaySteps ring, clamped outRange).
          const delay = node.delay!;
          const ring = historyOf(nodeId, Math.max(HISTORY_BOUND, node.delay?.delaySteps ?? 0));
          const delayed = ring.history[delay.delaySteps - 1] ?? (delay.initialValue as SignalValue);
          const inValue = inputValues.get("in");
          if (typeof inValue === "number" && !Number.isFinite(inValue)) {
            return refusal("NON_FINITE", `Node '${nodeId}' received a non-finite input at step ${step}`, {
              ...base,
              steps: step,
              workUnits,
            });
          }
          ring.push(inValue ?? (delay.initialValue as SignalValue));
          const out =
            typeof delayed === "number"
              ? Math.max(delay.outRange.min, Math.min(delay.outRange.max, delayed))
              : (delay.initialValue as SignalValue);
          nodeOutputs = new Map<string, SignalValue>([["out", out]]);
        } else if (kernel) {
          const ctx: KernelContext = {
            step,
            timebase: validated.graph.timebase,
            params: node.params ?? {},
            state: historyOf(nodeId, HISTORY_BOUND),
          };
          const result = kernel(inputValues, ctx);
          if (isHostKernel) {
            // Host kernels are re-checked at the boundary; the patch never grants itself effects.
            workUnits += 1;
          }
          nodeOutputs = result;
        } else {
          return refusal("KERNEL_MISSING", `No kernel registered for component '${node.componentId}' (node '${nodeId}')`, {
            ...base,
            steps: step,
            workUnits,
          });
        }

        for (const [name, value] of nodeOutputs) {
          if (typeof value === "number" && !Number.isFinite(value)) {
            return refusal("NON_FINITE", `Node '${nodeId}' output '${name}' is non-finite at step ${step}`, {
              ...base,
              steps: step,
              workUnits,
            });
          }
          outputs.set(`${nodeId}.${name}`, value);
          stepRecord[`${nodeId}.${name}`] = value;
        }
      }

      traceAcc = foldTrace(traceAcc, stepRecord);
      base.steps = step + 1;
    }
  } catch (err) {
    return refusal("EXECUTION_ERROR", err instanceof Error ? err.message : String(err), { ...base, workUnits });
  }

  const finalOutputs: Record<string, SignalValue> = {};
  for (const key of [...outputs.keys()].sort()) finalOutputs[key] = outputs.get(key)!;

  return {
    ok: true,
    steps: base.steps,
    workUnits,
    eventsAccepted: base.eventsAccepted,
    eventsDropped: base.eventsDropped,
    overflowCount: base.overflowCount,
    outputs: finalOutputs,
    traceHash: traceAcc,
  };
}


/** Deterministic replay check: same request -> identical trace hash and outputs. */
export function replayEquals(a: ExecutionResult, b: ExecutionResult): boolean {
  if (a.ok && b.ok) return a.traceHash === b.traceHash && canonicalJson(a.outputs) === canonicalJson(b.outputs);
  if (!a.ok && !b.ok) return a.code === b.code;
  return false;
}

/** Implementation identity for the engine module (inspection surface). */
export const CONNECT_ENGINE_IMPLEMENTATION_DIGEST = builtinImplementationDigest("baby.connect.engine");
