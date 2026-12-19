/**
 * Simon Baby Connect — reusable subpatch composition.
 *
 * A subpatch is a validated patch graph with declared boundary ports. Composing
 * it into a parent patch splices a namespaced instance (deterministic ids) and
 * re-validates the whole graph, so reuse never bypasses compatibility, cycle,
 * admission or authority checks.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { PatchWireSpec, ModulationRoute } from "../shared/index.js";
import { validatePatchGraph } from "./graph.js";
import type {
  ComponentRegistry,
  ConnectNode,
  PatchDiagnostic,
  PatchGraph,
  PatchGraphOptions,
  PatchValidation,
} from "./types.js";

export interface SubpatchDefinition {
  readonly id: string;
  readonly graph: PatchGraph;
  /** Boundary input port keys ("nodeId.port") exposed to the parent patch. */
  readonly inputs: readonly string[];
  /** Boundary output port keys ("nodeId.port") exposed to the parent patch. */
  readonly outputs: readonly string[];
  readonly order: readonly string[];
}

export interface SubpatchConnection {
  /** Subpatch boundary key ("nodeId.port") -> parent endpoint. */
  readonly inputs?: Readonly<Record<string, { readonly fromNode: string; readonly fromPort: string }>>;
  readonly outputs?: Readonly<Record<string, { readonly toNode: string; readonly toPort: string }>>;
}

export type SubpatchResult =
  | { readonly ok: true; readonly subpatch: SubpatchDefinition }
  | { readonly ok: false; readonly diagnostics: readonly PatchDiagnostic[] };

function diag(code: PatchDiagnostic["code"], message: string, nodeIds: readonly string[] = []): PatchDiagnostic {
  return { code, message, nodeIds: [...nodeIds], suggestedAdapters: [] };
}

/** Define a reusable subpatch from a validated graph and explicit boundary ports. */
export function defineSubpatch(
  parts: {
    id: string;
    graph: PatchGraph;
    inputs: readonly string[];
    outputs: readonly string[];
  },
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): SubpatchResult {
  if (!parts.id || typeof parts.id !== "string" || parts.id.includes(".")) {
    return {
      ok: false,
      diagnostics: [diag("INVALID_REQUEST", `Subpatch id must be a non-empty string without '.' (got '${parts.id}')`)],
    };
  }
  // Boundary keys are checked before graph validation so malformed boundaries get
  // precise refusals (UNKNOWN_PORT) rather than downstream symptoms.
  const knownPorts = new Set<string>();
  for (const n of parts.graph.nodes) {
    const contract = registry.get(n.componentId);
    if (!contract) continue;
    for (const p of [...contract.inputs, ...contract.outputs]) knownPorts.add(`${n.id}.${p.name}`);
  }
  for (const key of [...parts.inputs, ...parts.outputs]) {
    if (!knownPorts.has(key)) {
      return {
        ok: false,
        diagnostics: [diag("UNKNOWN_PORT", `Subpatch boundary port '${key}' does not exist in the subpatch graph`)],
      };
    }
    if (key.includes("\u0000")) {
      return { ok: false, diagnostics: [diag("INVALID_REQUEST", `Subpatch boundary port '${key}' is malformed`)] };
    }
  }
  for (const key of parts.inputs) {
    if (parts.outputs.includes(key)) {
      return {
        ok: false,
        diagnostics: [diag("INVALID_REQUEST", `Subpatch boundary port '${key}' cannot be both input and output`)],
      };
    }
  }

  // Declared boundary inputs are externally driven ports of the subpatch.
  const validated = validatePatchGraph(parts.graph, registry, {
    ...options,
    drivenInputs: new Set([...(options.drivenInputs ?? []), ...parts.inputs]),
  });
  if (!validated.ok) return { ok: false, diagnostics: validated.diagnostics };

  return {
    ok: true,
    subpatch: {
      id: parts.id,
      graph: parts.graph,
      inputs: [...parts.inputs].sort(),
      outputs: [...parts.outputs].sort(),
      order: validated.order,
    },
  };
}

/**
 * Compose a subpatch instance into a parent patch. Node ids are namespaced as
 * `<subpatchId>.<nodeId>` so multiple instances cannot collide; every boundary
 * connection is an ordinary wire re-checked by full validation.
 */
export function composeSubpatch(
  parent: PatchGraph,
  subpatch: SubpatchDefinition,
  connection: SubpatchConnection,
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): PatchValidation {
  const diagnostics: PatchDiagnostic[] = [];
  const prefix = `${subpatch.id}.`;

  const parentIds = new Set(parent.nodes.map((n) => n.id));
  const instanceIds = subpatch.graph.nodes.map((n) => `${prefix}${n.id}`);
  for (const id of instanceIds) {
    if (parentIds.has(id)) {
      diagnostics.push(
        diag("DUPLICATE_NODE", `Subpatch instance id '${id}' collides with an existing node; use a distinct subpatch id`, [id])
      );
    }
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };

  const namespacedNodes: ConnectNode[] = subpatch.graph.nodes.map((n) => ({ ...n, id: `${prefix}${n.id}` }));
  const namespacedWires: PatchWireSpec[] = subpatch.graph.wires.map((w) => ({
    ...w,
    id: `${prefix}${w.id}`,
    fromNode: `${prefix}${w.fromNode}`,
    toNode: `${prefix}${w.toNode}`,
  }));
  const namespacedModulations: ModulationRoute[] = subpatch.graph.modulations.map((m) => ({
    ...m,
    id: `${prefix}${m.id}`,
    source: { nodeId: `${prefix}${m.source.nodeId}`, port: m.source.port },
    target: { nodeId: `${prefix}${m.target.nodeId}`, port: m.target.port },
  }));

  const boundaryWires: PatchWireSpec[] = [];
  for (const [key, endpoint] of Object.entries(connection.inputs ?? {})) {
    if (!subpatch.inputs.includes(key)) {
      diagnostics.push(diag("UNKNOWN_PORT", `Subpatch input '${key}' is not a declared boundary input of '${subpatch.id}'`));
      continue;
    }
    const [bNode, bPort] = key.split(".");
    boundaryWires.push({
      id: `${prefix}in_${bNode}_${bPort}`,
      fromNode: endpoint.fromNode,
      fromPort: endpoint.fromPort,
      toNode: `${prefix}${bNode}`,
      toPort: bPort ?? "",
    });
  }
  for (const [key, endpoint] of Object.entries(connection.outputs ?? {})) {
    if (!subpatch.outputs.includes(key)) {
      diagnostics.push(diag("UNKNOWN_PORT", `Subpatch output '${key}' is not a declared boundary output of '${subpatch.id}'`));
      continue;
    }
    const [bNode, bPort] = key.split(".");
    boundaryWires.push({
      id: `${prefix}out_${bNode}_${bPort}`,
      fromNode: `${prefix}${bNode}`,
      fromPort: bPort ?? "",
      toNode: endpoint.toNode,
      toPort: endpoint.toPort,
    });
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };

  const composed: PatchGraph = {
    nodes: [...parent.nodes, ...namespacedNodes],
    wires: [...parent.wires, ...namespacedWires, ...boundaryWires],
    modulations: [...parent.modulations, ...namespacedModulations],
    timebase: parent.timebase,
    seed: parent.seed,
  };
  return validatePatchGraph(composed, registry, options);
}
