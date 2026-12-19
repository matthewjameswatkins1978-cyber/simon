/**
 * Simon Baby Connect — patch description for AI-first discovery.
 *
 * `describePatch` produces a concise, actionable description of a patch that
 * answers: what components are available, which sockets are compatible, which
 * adapters are required, how to construct a working patch, why a connection
 * failed, and what resources the patch requires.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { DEFAULT_BABY_RESOURCE_LIMITS, type BabyResourceLimits } from "../shared/index.js";
import { deriveWorkload, validatePatchGraph } from "./graph.js";
import { explainConnection, inspectPatch } from "./analyse.js";
import type { ComponentRegistry, PatchDiagnostic, PatchGraph, PatchGraphOptions } from "./types.js";

export interface ResourceSummary {
  readonly derived: { readonly nodes: number; readonly wires: number; readonly delaySteps: number };
  readonly limits: { readonly maxNodes: number; readonly maxWires: number; readonly maxDelaySteps: number };
  readonly withinBudget: boolean;
  readonly notes: readonly string[];
}

export interface PatchDescription {
  readonly status: "valid" | "invalid";
  readonly summary: string;
  readonly components: readonly {
    readonly id: string;
    readonly componentId: string;
    readonly kind: string;
    readonly ports: readonly string[];
  }[];
  readonly connections: readonly {
    readonly wireId: string;
    readonly from: string;
    readonly to: string;
    readonly compatible: boolean;
    readonly adapters: readonly string[];
  }[];
  readonly resources: ResourceSummary;
  readonly diagnostics: readonly PatchDiagnostic[];
  readonly suggestions: readonly string[];
}

/**
 * Describe a patch in concise, actionable form for AI and human users.
 * Pure and deterministic; never executes anything.
 */
export function describePatch(
  graph: PatchGraph,
  registry: ComponentRegistry,
  options?: PatchGraphOptions & { limits?: BabyResourceLimits }
): PatchDescription {
  const limits = options?.limits ?? DEFAULT_BABY_RESOURCE_LIMITS;
  const validated = validatePatchGraph(graph, registry, options);
  const inspection = inspectPatch(graph, registry, options);
  const workload = deriveWorkload(graph);

  const components = inspection.components.map((c) => ({
    id: c.nodeId,
    componentId: c.componentId,
    kind: c.kind,
    ports: c.ports.map((p) => `${p.direction === "in" ? "in" : "out"}:${p.name}(${p.signalKind}/${p.rate}/${p.unit})`),
  }));

  const connections = inspection.wires.map((w) => ({
    wireId: w.wireId,
    from: w.from,
    to: w.to,
    compatible: w.compatible,
    adapters: w.suggestedAdapters,
  }));

  const withinBudget =
    workload.nodes <= limits.maxNodes &&
    workload.wires <= limits.maxWires &&
    workload.delaySteps <= limits.maxTotalDelaySteps;

  const resourceNotes: string[] = [];
  if (!withinBudget) {
    if (workload.nodes > limits.maxNodes) resourceNotes.push(`nodes ${workload.nodes} exceed maxNodes ${limits.maxNodes}`);
    if (workload.wires > limits.maxWires) resourceNotes.push(`wires ${workload.wires} exceed maxWires ${limits.maxWires}`);
    if (workload.delaySteps > limits.maxTotalDelaySteps) resourceNotes.push(`delaySteps ${workload.delaySteps} exceed maxTotalDelaySteps ${limits.maxTotalDelaySteps}`);
  }
  if (inspection.topology.delayFeedbackNodes.length > 0) {
    resourceNotes.push(`bounded feedback: ${inspection.topology.delayFeedbackNodes.join(", ")}`);
  }

  const suggestions: string[] = [];
  for (const d of inspection.diagnostics) {
    for (const adapter of d.suggestedAdapters) {
      suggestions.push(`Wire '${d.wireId ?? "?"}': insert adapter '${adapter}' (repairWires accepts chains)`);
    }
  }
  if (inspection.diagnostics.some((d) => d.code === "DUPLICATE_INPUT_WIRE")) {
    suggestions.push("Use an explicit combiner (merge_events, mix_scalar, compose_scene) for N->1 connections");
  }
  if (inspection.diagnostics.some((d) => d.code === "CYCLE_WITHOUT_DELAY")) {
    suggestions.push("Insert a bounded delay/state node to break combinational cycles");
  }
  if (inspection.diagnostics.some((d) => d.code === "UNAUTHORIZED_CAPABILITY")) {
    suggestions.push("Host capability required: provide grants at run time (capability declarations are requests, not authority)");
  }
  if (inspection.diagnostics.some((d) => d.code === "TAINTED_INPUT_REFUSED")) {
    suggestions.push("Insert explicit sanitiser adapter to clear taint before privileged sinks");
  }
  if (suggestions.length === 0 && validated.ok) {
    suggestions.push("Patch is valid; execute with executePatch or runConnectDemo");
  }

  const summaryParts: string[] = [];
  summaryParts.push(`${workload.nodes} nodes, ${workload.wires} wires`);
  if (inspection.modulations.length > 0) summaryParts.push(`${inspection.modulations.length} modulation route(s)`);
  const adapterCount = new Set(inspection.components.filter((c) => c.adapterId).map((c) => c.adapterId)).size;
  if (adapterCount > 0) summaryParts.push(`${adapterCount} adapter(s)`);
  if (inspection.topology.delayFeedbackNodes.length > 0) summaryParts.push("bounded feedback");
  const status = validated.ok ? "valid" : "invalid";
  if (!validated.ok) summaryParts.push(`${inspection.diagnostics.length} diagnostic(s)`);

  return {
    status,
    summary: summaryParts.join(", "),
    components,
    connections,
    resources: {
      derived: workload,
      limits: { maxNodes: limits.maxNodes, maxWires: limits.maxWires, maxDelaySteps: limits.maxTotalDelaySteps },
      withinBudget,
      notes: resourceNotes,
    },
    diagnostics: inspection.diagnostics,
    suggestions,
  };
}
