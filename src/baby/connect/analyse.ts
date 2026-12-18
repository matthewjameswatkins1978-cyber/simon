/**
 * Simon Baby Connect — inspection and analysis surface.
 *
 * `analysePatch` returns the shared `AnalysisReport` envelope (routing kind);
 * `inspectPatch` and `explainConnection` give AI and humans machine-readable
 * answers to "why does this connection work or fail?" without executing anything.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { isAssignable } from "../../core/types.js";
import {
  checkPortCompatibility,
  hasUnresolvedType,
  type AnalysisMetric,
  type AnalysisReport,
  type PortSpec,
} from "../shared/index.js";
import { DEFAULT_QUEUE_CAPACITY } from "./queue.js";
import { deriveWorkload, findPort, validatePatchGraph } from "./graph.js";
import type {
  ComponentRegistry,
  ConnectComponentContract,
  ConnectNode,
  PatchDiagnostic,
  PatchGraph,
  PatchGraphOptions,
} from "./types.js";

const MAX_REPORT_WARNINGS = 32;

export interface WireInspection {
  readonly wireId: string;
  readonly from: string;
  readonly to: string;
  readonly compatible: boolean;
  readonly code: string | null;
  readonly message: string | null;
  readonly suggestedAdapters: readonly string[];
}

export interface ComponentInspection {
  readonly nodeId: string;
  readonly componentId: string;
  readonly kind: ConnectNode["kind"];
  readonly ports: readonly {
    readonly name: string;
    readonly direction: "in" | "out";
    readonly signalKind: string;
    readonly rate: string;
    readonly unit: string;
    readonly cardinality: string;
    readonly required: boolean;
    readonly modulatable: boolean;
    readonly range: { min: number; max: number; clamp: boolean } | null;
  }[];
  readonly requiredCapability: string | null;
  readonly adapterId: string | null;
  readonly tainted: boolean;
}

export interface PatchInspection {
  readonly components: readonly ComponentInspection[];
  readonly wires: readonly WireInspection[];
  readonly modulations: readonly {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly mode: string;
    readonly depth: number;
    readonly outRange: { min: number; max: number };
    readonly smoothingMs: number | null;
  }[];
  readonly topology: {
    readonly order: readonly string[];
    readonly delayFeedbackNodes: readonly string[];
    readonly cyclesAccepted: boolean;
  };
  readonly queues: {
    readonly defaultCapacity: number;
    readonly policies: readonly string[];
  };
  readonly resources: {
    readonly derived: ReturnType<typeof deriveWorkload>;
    readonly limits: Readonly<Record<string, number>>;
    readonly declaredLimitsOption: string;
  };
  readonly diagnostics: readonly PatchDiagnostic[];
}

export interface ConnectionCheck {
  readonly check: "type" | "signal_kind" | "cardinality" | "unit" | "rate" | "range" | "authority_taint";
  readonly passed: boolean;
  readonly detail: string;
}

export interface ConnectionExplanation {
  readonly wireId: string | null;
  readonly from: string;
  readonly to: string;
  readonly compatible: boolean;
  readonly verdictCode: string | null;
  readonly checks: readonly ConnectionCheck[];
  readonly suggestedAdapters: readonly string[];
  readonly note: string;
}

function portInspection(p: PortSpec): ComponentInspection["ports"][number] {
  return {
    name: p.name,
    direction: p.direction,
    signalKind: p.signalKind,
    rate: p.rate,
    unit: p.unit,
    cardinality: p.cardinality,
    required: p.required,
    modulatable: p.modulatable === true,
    range: p.range ? { min: p.range.min, max: p.range.max, clamp: p.range.clamp === true } : null,
  };
}

/**
 * Machine-readable routing/execution inspection: components and sockets,
 * compatibility + adapter suggestions, routing graph, active modulation,
 * timing relationships, queue state, resource usage, errors and permission
 * refusals. Pure: never executes, never grants authority.
 */
export function inspectPatch(
  graph: PatchGraph,
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): PatchInspection {
  const validated = validatePatchGraph(graph, registry, options);
  const diagnostics: readonly PatchDiagnostic[] = validated.ok ? [] : validated.diagnostics;

  const components: ComponentInspection[] = graph.nodes.map((n) => {
    const contract = registry.get(n.componentId);
    return {
      nodeId: n.id,
      componentId: n.componentId,
      kind: n.kind,
      ports: contract ? [...contract.inputs, ...contract.outputs].map(portInspection) : [],
      requiredCapability: contract?.requiredCapability ?? null,
      adapterId: contract?.adapterId ?? null,
      tainted: n.tainted === true,
    };
  });

  const wires: WireInspection[] = graph.wires.map((w) => {
    const fromNode = graph.nodes.find((n) => n.id === w.fromNode);
    const toNode = graph.nodes.find((n) => n.id === w.toNode);
    const src: PortSpec | undefined = fromNode ? findPort(registry.get(fromNode.componentId) ?? ({} as ConnectComponentContract), w.fromPort, "out") : undefined;
    const dst: PortSpec | undefined = toNode ? findPort(registry.get(toNode.componentId) ?? ({} as ConnectComponentContract), w.toPort, "in") : undefined;
    if (!src || !dst) {
      return {
        wireId: w.id,
        from: `${w.fromNode}.${w.fromPort}`,
        to: `${w.toNode}.${w.toPort}`,
        compatible: false,
        code: "UNKNOWN_PORT",
        message: "Source or destination port does not exist on the declared component",
        suggestedAdapters: [],
      };
    }
    const compat = checkPortCompatibility(src, dst);
    return {
      wireId: w.id,
      from: `${w.fromNode}.${w.fromPort}`,
      to: `${w.toNode}.${w.toPort}`,
      compatible: compat.ok,
      code: compat.ok ? null : compat.code,
      message: compat.ok ? null : compat.message,
      suggestedAdapters: compat.ok ? [] : compat.suggestedAdapters,
    };
  });

  return {
    components,
    wires,
    modulations: graph.modulations.map((m) => ({
      id: m.id,
      source: `${m.source.nodeId}.${m.source.port}`,
      target: `${m.target.nodeId}.${m.target.port}`,
      mode: m.mode,
      depth: m.depth,
      outRange: { min: m.outRange.min, max: m.outRange.max },
      smoothingMs: m.smoothingMs ?? null,
    })),
    topology: {
      order: validated.ok ? validated.order : [],
      delayFeedbackNodes: validated.ok ? validated.delayFeedbackNodes : [],
      cyclesAccepted: validated.ok,
    },
    queues: {
      defaultCapacity: DEFAULT_QUEUE_CAPACITY,
      policies: ["reject", "drop_oldest", "drop_newest"],
    },
    resources: {
      derived: deriveWorkload(graph),
      limits: {
        maxNodes: options.limits?.maxNodes ?? 0,
        maxWires: options.limits?.maxWires ?? 0,
        maxEvents: options.limits?.maxEvents ?? 0,
        maxDurationSec: options.limits?.maxDurationSec ?? 0,
      },
      declaredLimitsOption: options.limits ? "explicit" : "DEFAULT_BABY_RESOURCE_LIMITS",
    },
    diagnostics,
  };
}

/**
 * Explanatory per-check decomposition of one connection. The verdict comes from
 * the shared `checkPortCompatibility`; the per-check list mirrors its five rules
 * so both AI and humans can see exactly which requirement failed.
 */
export function explainConnection(
  graph: PatchGraph,
  registry: ComponentRegistry,
  wireId: string
): ConnectionExplanation {
  const wire = graph.wires.find((w) => w.id === wireId);
  const note =
    "verdict from shared checkPortCompatibility (simon.baby.v1); checks are its five rules decomposed";
  if (!wire) {
    return {
      wireId,
      from: "",
      to: "",
      compatible: false,
      verdictCode: "UNKNOWN_WIRE",
      checks: [],
      suggestedAdapters: [],
      note,
    };
  }
  const fromNode = graph.nodes.find((n) => n.id === wire.fromNode);
  const toNode = graph.nodes.find((n) => n.id === wire.toNode);
  const src = fromNode ? findPort(registry.get(fromNode.componentId) ?? ({} as ConnectComponentContract), wire.fromPort, "out") : undefined;
  const dst = toNode ? findPort(registry.get(toNode.componentId) ?? ({} as ConnectComponentContract), wire.toPort, "in") : undefined;
  const from = `${wire.fromNode}.${wire.fromPort}`;
  const to = `${wire.toNode}.${wire.toPort}`;
  if (!src || !dst) {
    return {
      wireId,
      from,
      to,
      compatible: false,
      verdictCode: "UNKNOWN_PORT",
      checks: [],
      suggestedAdapters: [],
      note,
    };
  }

  const checks: ConnectionCheck[] = [
    {
      check: "type",
      passed: !hasUnresolvedType(src.simonType) && !hasUnresolvedType(dst.simonType) && isAssignable(src.simonType, dst.simonType),
      detail: `isAssignable(src, dst) with no unresolved/hole types`,
    },
    {
      check: "signal_kind",
      passed: src.signalKind === dst.signalKind,
      detail: `src '${src.signalKind}' vs dst '${dst.signalKind}' (adapter required on mismatch)`,
    },
    {
      check: "cardinality",
      passed: src.cardinality === dst.cardinality,
      detail: `src '${src.cardinality}' vs dst '${dst.cardinality}'`,
    },
    {
      check: "unit",
      passed: src.unit === dst.unit || src.unit === "none" || dst.unit === "none",
      detail: `src '${src.unit}' vs dst '${dst.unit}' (silent unit coercion is forbidden)`,
    },
    {
      check: "rate",
      passed:
        src.rate === dst.rate ||
        src.rate === "static" ||
        (dst.numericRateHz !== undefined && src.numericRateHz === dst.numericRateHz),
      detail: `src '${src.rate}'${src.numericRateHz !== undefined ? `@${src.numericRateHz}Hz` : ""} vs dst '${dst.rate}'${dst.numericRateHz !== undefined ? `@${dst.numericRateHz}Hz` : ""}`,
    },
    {
      check: "range",
      passed: !dst.range || dst.range.clamp === true || (!!src.range && src.range.min >= dst.range.min && src.range.max <= dst.range.max),
      detail: `src range ${src.range ? `[${src.range.min}, ${src.range.max}]` : "undeclared"} vs dst range ${
        dst.range ? `[${dst.range.min}, ${dst.range.max}]${dst.range.clamp ? " (clamp)" : ""}` : "unbounded"
      }`,
    },
    {
      check: "authority_taint",
      passed: !(fromNode?.tainted === true && (registry.get(toNode!.componentId)?.privilegedInputPorts ?? []).includes(wire.toPort)),
      detail: `tainted source into privileged sink requires an explicit sanitiser adapter`,
    },
  ];

  const compat = checkPortCompatibility(src, dst);
  return {
    wireId,
    from,
    to,
    compatible: compat.ok,
    verdictCode: compat.ok ? null : compat.code,
    checks,
    suggestedAdapters: compat.ok ? [] : compat.suggestedAdapters,
    note,
  };
}

/**
 * Standard `AnalysisReport` (routing) for a patch: topology, active adapters,
 * delay/cycle inventory, queue bounds, and derived budget summary. Deterministic
 * and bounded; reports uncertainty honestly (no real-time claims, no model data).
 */
export function analysePatch(
  graph: PatchGraph,
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): AnalysisReport {
  const inspection = inspectPatch(graph, registry, options);
  const fanOut = new Map<string, number>();
  for (const w of graph.wires) fanOut.set(w.fromNode, (fanOut.get(w.fromNode) ?? 0) + 1);
  const maxFanOut = Math.max(0, ...fanOut.values());

  const adapterIds = new Set(
    inspection.components.filter((c) => c.adapterId !== null).map((c) => c.adapterId as string)
  );
  const requiredCapabilities = new Set(
    inspection.components.map((c) => c.requiredCapability).filter((c): c is string => c !== null)
  );

  const metrics: Record<string, AnalysisMetric> = {
    nodeCount: { value: graph.nodes.length, unit: "count", precision: "exact" },
    wireCount: { value: graph.wires.length, unit: "count", precision: "exact" },
    modulationRouteCount: { value: graph.modulations.length, unit: "count", precision: "exact" },
    adapterCount: { value: adapterIds.size, unit: "count", precision: "exact" },
    feedbackNodeCount: { value: inspection.topology.delayFeedbackNodes.length, unit: "count", precision: "exact" },
    totalDelaySteps: { value: inspection.resources.derived.delaySteps, unit: "step", precision: "exact" },
    maxFanOut: { value: maxFanOut, unit: "count", precision: "exact" },
    queueDefaultCapacity: { value: DEFAULT_QUEUE_CAPACITY, unit: "count", precision: "exact" },
    requiredCapabilityCount: { value: requiredCapabilities.size, unit: "count", precision: "exact" },
    taintedNodeCount: { value: inspection.components.filter((c) => c.tainted).length, unit: "count", precision: "exact" },
    seed: { value: graph.seed, unit: "count", precision: "exact" },
  };

  const descriptors: string[] = [];
  if (adapterIds.size > 0) descriptors.push(`explicit-adapters:${[...adapterIds].sort().join(",")}`);
  if (inspection.topology.delayFeedbackNodes.length > 0) descriptors.push("bounded-feedback");
  if (maxFanOut > 1) descriptors.push("fan-out");
  if (graph.modulations.length > 0) descriptors.push("universal-modulation");
  if (requiredCapabilities.size > 0) descriptors.push("host-capability-gated");
  if (descriptors.length === 0) descriptors.push("direct-routing");

  return {
    subjectId: `patch:${graph.seed}`,
    framework: "connect",
    kind: "routing",
    metrics,
    descriptors,
    warnings: inspection.diagnostics.slice(0, MAX_REPORT_WARNINGS).map((d) => `${d.code}: ${d.message}`),
    uncertainty: [
      "Execution timing is offline-deterministic only; no real-time performance is verified or claimed.",
      "Work/queue numbers are deterministic accounting, not wall-clock measurements.",
      "Cross-engine float determinism is qualified with tolerances, not guaranteed bitwise.",
    ],
  };
}
