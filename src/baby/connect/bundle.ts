/**
 * baby.connect — analysis bundle helper for I01 (Lucy's review 7858297725).
 *
 * Produces the Connect section of the Harmonic Engraving analysis bundle from
 * `inspectPatch` + `analysePatch` output. One call in the demo pipeline adds it
 * to the bundle.
 */

import { analysePatch, inspectPatch } from "./analyse.js";
import type { ComponentRegistry, PatchGraph } from "./types.js";

export interface ConnectBundleSection {
  readonly topology: {
    readonly order: readonly string[];
    readonly delayFeedbackNodes: readonly string[];
  };
  readonly adapters: readonly string[];
  readonly modulationRoutes: number;
  readonly metrics: Readonly<Record<string, number>>;
  readonly descriptors: readonly string[];
  readonly uncertainty: readonly string[];
}

/**
 * Generate the Connect section for the Harmonic Engraving analysis bundle.
 * Deterministic and pure; safe to call from the demo pipeline.
 */
export function connectBundleSection(
  graph: PatchGraph,
  registry: ComponentRegistry,
  options?: { drivenInputs?: ReadonlySet<string> }
): ConnectBundleSection {
  const inspection = inspectPatch(graph, registry, options);
  const report = analysePatch(graph, registry);
  const metrics: Record<string, number> = {};
  for (const [key, metric] of Object.entries(report.metrics)) {
    if (typeof metric.value === "number") metrics[key] = metric.value;
  }
  const adapters = [...new Set(
    inspection.components
      .filter((c) => c.adapterId !== null)
      .map((c) => c.adapterId as string)
  )].sort();

  return {
    topology: {
      order: inspection.topology.order,
      delayFeedbackNodes: inspection.topology.delayFeedbackNodes,
    },
    adapters,
    modulationRoutes: graph.modulations.length,
    metrics,
    descriptors: report.descriptors,
    uncertainty: report.uncertainty,
  };
}
