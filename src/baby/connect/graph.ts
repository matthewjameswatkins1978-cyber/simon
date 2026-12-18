/**
 * Simon Baby Connect — immutable patch graph model, construction, and the
 * 5-point compatibility validator (SIMON-BABY-CONNECT-001 Stage B).
 *
 * Pure and deterministic: construction and validation compute no host effects,
 * grant no authority, and never coerce units/rates silently. All counts used for
 * resource admission are derived from the actual graph, never caller-claimed.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  admitBabyWorkload,
  assertNoTransientHandles,
  checkPortCompatibility,
  validatePatchGraphTopology,
  validateTimebase,
  type BabyResourceLimits,
  type ModulationRoute,
  type PatchWireSpec,
  type PortSpec,
} from "../shared/index.js";
import { ALL_BUILTIN_COMPONENTS, ADAPTER_BY_ID } from "./builtins.js";
import type {
  ComponentRegistry,
  ConnectComponentContract,
  ConnectNode,
  DiagnosticCode,
  PatchDiagnostic,
  PatchGraph,
  PatchGraphOptions,
  PatchValidation,
} from "./types.js";

// ---------------------------------------------------------------------------
// Registry and port resolution
// ---------------------------------------------------------------------------

/** Registry of declared component contracts (built-ins + caller-supplied). */
export function connectRegistry(extra: readonly ConnectComponentContract[] = []): ComponentRegistry {
  const map = new Map<string, ConnectComponentContract>();
  for (const c of [...ALL_BUILTIN_COMPONENTS, ...extra]) {
    if (map.has(c.componentId)) {
      throw new Error(`DUPLICATE_COMPONENT: '${c.componentId}' registered twice`);
    }
    map.set(c.componentId, c);
  }
  return map;
}

export function findPort(
  contract: ConnectComponentContract,
  name: string,
  direction: "in" | "out"
): PortSpec | undefined {
  const list = direction === "in" ? contract.inputs : contract.outputs;
  return list.find((p) => p.name === name && p.direction === direction);
}

// ---------------------------------------------------------------------------
// Workload-derived admission (counts come from the graph, not from claims)
// ---------------------------------------------------------------------------

export function deriveWorkload(graph: PatchGraph): {
  nodes: number;
  wires: number;
  delaySteps: number;
} {
  let delaySteps = 0;
  for (const n of graph.nodes) {
    if (n.kind === "delay" || n.kind === "state") delaySteps += n.delay?.delaySteps ?? 0;
  }
  return { nodes: graph.nodes.length, wires: graph.wires.length, delaySteps };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function diagnostic(
  code: DiagnosticCode,
  message: string,
  nodeIds: readonly string[],
  extra?: { wireId?: string; modulationId?: string; suggestedAdapters?: readonly string[] }
): PatchDiagnostic {
  return {
    code,
    message,
    nodeIds: [...nodeIds],
    wireId: extra?.wireId,
    modulationId: extra?.modulationId,
    suggestedAdapters: extra?.suggestedAdapters ?? [],
  };
}

function sortDiagnostics(list: readonly PatchDiagnostic[]): readonly PatchDiagnostic[] {
  return [...list].sort((a, b) => {
    const c = a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
    if (c !== 0) return c;
    const w = (a.wireId ?? "") < (b.wireId ?? "") ? -1 : (a.wireId ?? "") > (b.wireId ?? "") ? 1 : 0;
    if (w !== 0) return w;
    const m = (a.modulationId ?? "") < (b.modulationId ?? "") ? -1 : (a.modulationId ?? "") > (b.modulationId ?? "") ? 1 : 0;
    if (m !== 0) return m;
    return a.nodeIds.join(",").localeCompare(b.nodeIds.join(","));
  });
}

function isParamValue(v: unknown): v is number | string | boolean {
  if (typeof v === "string" || typeof v === "boolean") return true;
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Full patch validation. Collects actionable diagnostics instead of failing
 * fast, so agents see every repair at once; admission is checked before any
 * execution and derives its counts from the actual graph.
 */
export function validatePatchGraph(
  graph: unknown,
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): PatchValidation {
  const diagnostics: PatchDiagnostic[] = [];
  const limits: BabyResourceLimits = options.limits ?? DEFAULT_BABY_RESOURCE_LIMITS;

  const g = graph as Partial<PatchGraph> | null;
  if (!g || typeof g !== "object" || !Array.isArray(g.nodes) || !Array.isArray(g.wires)) {
    return {
      ok: false,
      diagnostics: [diagnostic("INVALID_REQUEST", "Patch graph must be an object with nodes and wires arrays", [])],
    };
  }
  if (g.modulations !== undefined && !Array.isArray(g.modulations)) {
    return {
      ok: false,
      diagnostics: [diagnostic("INVALID_REQUEST", "Patch graph modulations must be an array when present", [])],
    };
  }
  const nodes = g.nodes as readonly ConnectNode[];
  const wires = g.wires as readonly PatchWireSpec[];
  const modulations = (g.modulations ?? []) as readonly ModulationRoute[];

  // --- node identity, params, seeds -----------------------------------------
  const nodeById = new Map<string, ConnectNode>();
  for (const n of nodes) {
    if (!n || typeof n.id !== "string" || n.id.length === 0) {
      diagnostics.push(diagnostic("INVALID_REQUEST", "Every node needs a non-empty string id", []));
      continue;
    }
    if (nodeById.has(n.id)) {
      diagnostics.push(diagnostic("DUPLICATE_NODE", `Duplicate node id '${n.id}'`, [n.id]));
      continue;
    }
    nodeById.set(n.id, n);
    if (n.kind !== "processor" && n.kind !== "delay" && n.kind !== "state") {
      diagnostics.push(diagnostic("INVALID_REQUEST", `Node '${n.id}' has invalid kind '${String(n.kind)}'`, [n.id]));
    }
    if (n.kind === "processor" && n.delay !== undefined) {
      diagnostics.push(diagnostic("INVALID_DELAY_BOUNDS", `Processor node '${n.id}' must not declare delay feedback`, [n.id]));
    }
    if ((n.kind === "delay" || n.kind === "state") && n.delay === undefined) {
      diagnostics.push(diagnostic("INVALID_DELAY_BOUNDS", `Delay/state node '${n.id}' must declare a bounded delay spec`, [n.id]));
    }
    if (n.seed !== undefined && (!Number.isSafeInteger(n.seed) || n.seed < 0)) {
      diagnostics.push(diagnostic("INVALID_SEED", `Node '${n.id}' seed must be a non-negative safe integer`, [n.id]));
    }
    for (const [k, v] of Object.entries(n.params ?? {})) {
      if (!isParamValue(v)) {
        diagnostics.push(diagnostic("INVALID_PARAM", `Node '${n.id}' param '${k}' must be a finite number, string, or boolean`, [n.id]));
      }
    }
  }

  if (g.seed !== undefined && (!Number.isSafeInteger(g.seed) || (g.seed as number) < 0)) {
    diagnostics.push(diagnostic("INVALID_SEED", "Patch seed must be a non-negative safe integer", []));
  }

  // --- timebase ---------------------------------------------------------------
  if (g.timebase !== undefined) {
    try {
      validateTimebase(g.timebase);
    } catch (err) {
      diagnostics.push(diagnostic("INVALID_TIMEBASE", err instanceof Error ? err.message : String(err), []));
    }
  }

  // --- wires: existence, uniqueness, 5-point compatibility --------------------
  const wireIds = new Set<string>();
  const wiredInputs = new Map<string, string>();
  for (const w of wires) {
    if (!w || typeof w.id !== "string" || w.id.length === 0) {
      diagnostics.push(diagnostic("INVALID_REQUEST", "Every wire needs a non-empty string id", []));
      continue;
    }
    if (wireIds.has(w.id)) {
      diagnostics.push(diagnostic("DUPLICATE_WIRE", `Duplicate wire id '${w.id}'`, [w.fromNode, w.toNode], { wireId: w.id }));
      continue;
    }
    wireIds.add(w.id);

    const fromNode = nodeById.get(w.fromNode);
    const toNode = nodeById.get(w.toNode);
    if (!fromNode || !toNode) {
      diagnostics.push(
        diagnostic("UNKNOWN_NODE", `Wire '${w.id}' references unknown node '${!fromNode ? w.fromNode : w.toNode}'`, [w.fromNode, w.toNode], { wireId: w.id })
      );
      continue;
    }
    const fromContract = registry.get(fromNode.componentId);
    const toContract = registry.get(toNode.componentId);
    if (!fromContract || !toContract) {
      for (const [c, n] of [[fromContract, fromNode], [toContract, toNode]] as const) {
        if (!c) diagnostics.push(diagnostic("UNKNOWN_COMPONENT", `Node '${n.id}' references unknown component '${n.componentId}'`, [n.id], { wireId: w.id }));
      }
      continue;
    }

    const inputKey = `${w.toNode}\u0000${w.toPort}`;
    const priorWire = wiredInputs.get(inputKey);
    if (priorWire !== undefined) {
      diagnostics.push(
        diagnostic(
          "DUPLICATE_INPUT_WIRE",
          `Implicit wire-stacking into input '${w.toNode}.${w.toPort}' is forbidden: wires '${priorWire}' and '${w.id}' both drive it; use an explicit combiner node`,
          [w.fromNode, w.toNode],
          { wireId: w.id, suggestedAdapters: ["merge_events", "mix_scalar", "compose_scene"] }
        )
      );
    } else {
      wiredInputs.set(inputKey, w.id);
    }

    const srcPort = findPort(fromContract, w.fromPort, "out");
    const dstPort = findPort(toContract, w.toPort, "in");
    if (!srcPort || !dstPort) {
      diagnostics.push(
        diagnostic(
          "UNKNOWN_PORT",
          `Wire '${w.id}' references unknown ${!srcPort ? `output port '${w.fromNode}.${w.fromPort}'` : `input port '${w.toNode}.${w.toPort}'`}`,
          [w.fromNode, w.toNode],
          { wireId: w.id }
        )
      );
      continue;
    }

    // 5-point compatibility (type, signal kind+cardinality, unit+range, rate, authority/taint)
    const compat = checkPortCompatibility(srcPort, dstPort);
    if (!compat.ok) {
      diagnostics.push(
        diagnostic(compat.code, compat.message, [w.fromNode, w.toNode], {
          wireId: w.id,
          suggestedAdapters: compat.suggestedAdapters,
        })
      );
    }

    // Authority & taint: refuse untrusted content at privileged sinks unless sanitised.
    const sourceTainted = fromNode.tainted === true && fromContract.sanitizes !== true;
    const privileged = toContract.privilegedInputPorts ?? [];
    if (sourceTainted && privileged.includes(w.toPort)) {
      diagnostics.push(
        diagnostic(
          "TAINTED_INPUT_REFUSED",
          `Wire '${w.id}' feeds tainted content from '${w.fromNode}' into privileged input '${w.toNode}.${w.toPort}'; insert an explicit sanitiser adapter`,
          [w.fromNode, w.toNode],
          { wireId: w.id, suggestedAdapters: ["sanitize_data"] }
        )
      );
    }
    // Host capability gates: declared requirements are honoured only with host grants.
    if (toContract.requiredCapability && !(options.grants ?? []).includes(toContract.requiredCapability)) {
      diagnostics.push(
        diagnostic(
          "UNAUTHORIZED_CAPABILITY",
          `Node '${w.toNode}' requires host capability '${toContract.requiredCapability}' which is not granted to this patch`,
          [w.toNode],
          { wireId: w.id }
        )
      );
    }
    if (fromContract.requiredCapability && !(options.grants ?? []).includes(fromContract.requiredCapability)) {
      diagnostics.push(
        diagnostic(
          "UNAUTHORIZED_CAPABILITY",
          `Node '${w.fromNode}' requires host capability '${fromContract.requiredCapability}' which is not granted to this patch`,
          [w.fromNode],
          { wireId: w.id }
        )
      );
    }
  }

  // --- required inputs and seed policy --------------------------------------
  for (const n of nodeById.values()) {
    const contract = registry.get(n.componentId);
    if (!contract) {
      diagnostics.push(diagnostic("UNKNOWN_COMPONENT", `Node '${n.id}' references unknown component '${n.componentId}'`, [n.id]));
      continue;
    }
    const driven = options.drivenInputs ?? new Set<string>();
    for (const p of contract.inputs) {
      if (!p.required || p.defaultValue !== undefined) continue;
      const key = `${n.id}\u0000${p.name}`;
      if (!wiredInputs.has(key) && !driven.has(`${n.id}.${p.name}`)) {
        diagnostics.push(
          diagnostic(
            "MISSING_REQUIRED_INPUT",
            `Required input '${n.id}.${p.name}' has no wire, external drive, or default value`,
            [n.id]
          )
        );
      }
    }
    if (contract.seedPolicy === "required_explicit" && n.seed === undefined) {
      diagnostics.push(diagnostic("INVALID_SEED", `Node '${n.id}' requires an explicit seed (seedPolicy: required_explicit)`, [n.id]));
    }
  }

  // --- modulation routes ------------------------------------------------------
  for (const m of modulations) {
    if (!m || typeof m.id !== "string") {
      diagnostics.push(diagnostic("INVALID_MODULATION", "Every modulation route needs a string id", []));
      continue;
    }
    const routeBad =
      !Number.isFinite(m.depth) ||
      m.clamp !== true ||
      !Number.isFinite(m.outRange?.min) ||
      !Number.isFinite(m.outRange?.max) ||
      m.outRange.min > m.outRange.max ||
      (m.smoothingMs !== undefined && (!Number.isFinite(m.smoothingMs) || m.smoothingMs < 0));
    if (routeBad) {
      diagnostics.push(
        diagnostic("INVALID_MODULATION", `ModulationRoute '${m.id}' has invalid depth, outRange, smoothingMs, or missing clamp: true`, [], {
          modulationId: m.id,
        })
      );
      continue;
    }
    const srcNode = nodeById.get(m.source.nodeId);
    const dstNode = nodeById.get(m.target.nodeId);
    if (!srcNode || !dstNode) {
      diagnostics.push(
        diagnostic("UNKNOWN_NODE", `ModulationRoute '${m.id}' references unknown node '${!srcNode ? m.source.nodeId : m.target.nodeId}'`, [m.source.nodeId, m.target.nodeId], {
          modulationId: m.id,
        })
      );
      continue;
    }
    const srcContract = registry.get(srcNode.componentId);
    const dstContract = registry.get(dstNode.componentId);
    if (!srcContract || !dstContract) continue; // already reported above
    const srcPort = findPort(srcContract, m.source.port, "out");
    const dstPort = findPort(dstContract, m.target.port, "in");
    if (!srcPort || !dstPort) {
      diagnostics.push(
        diagnostic(
          "UNKNOWN_PORT",
          `ModulationRoute '${m.id}' references unknown ${!srcPort ? `output '${m.source.nodeId}.${m.source.port}'` : `input '${m.target.nodeId}.${m.target.port}'`}`,
          [m.source.nodeId, m.target.nodeId],
          { modulationId: m.id }
        )
      );
      continue;
    }
    if (dstPort.modulatable !== true) {
      diagnostics.push(
        diagnostic(
          "MODULATION_NOT_MODULATABLE",
          `Modulation target '${m.target.nodeId}.${m.target.port}' is not declared modulatable`,
          [m.target.nodeId],
          { modulationId: m.id }
        )
      );
    }
    const compat = checkPortCompatibility(srcPort, dstPort);
    if (!compat.ok) {
      diagnostics.push(
        diagnostic(
          "MODULATION_INCOMPATIBLE",
          `ModulationRoute '${m.id}' source is not compatible: [${compat.code}] ${compat.message}`,
          [m.source.nodeId, m.target.nodeId],
          { modulationId: m.id, suggestedAdapters: compat.suggestedAdapters }
        )
      );
    }
  }

  // --- transient media handles must never live in patch state ----------------
  try {
    assertNoTransientHandles({ nodes, wires, modulations });
  } catch (err) {
    diagnostics.push(
      diagnostic("TRANSIENT_HANDLE_IN_GRAPH", err instanceof Error ? err.message : String(err), [])
    );
  }

  // --- topology: cycles (wire + modulation edges) and bounded feedback -------
  let order: readonly string[] = [];
  let delayFeedbackNodes: readonly string[] = [];
  const topology = validatePatchGraphTopology(nodes, wires, modulations, {
    maxDelaySteps: limits.maxDelaySteps,
    maxTotalDelaySteps: limits.maxTotalDelaySteps,
  });
  if (!topology.ok) {
    diagnostics.push(diagnostic(topology.code, topology.message, []));
  } else {
    order = topology.order;
    delayFeedbackNodes = topology.delayFeedbackNodes;
  }

  // --- workload-derived admission (before any effects, fail closed) ----------
  const workload = deriveWorkload(g as PatchGraph);
  const admission = admitBabyWorkload(workload, limits, options.signal);
  if (!admission.ok) {
    diagnostics.push(
      diagnostic(admission.code, `${admission.message} (derived workload: ${JSON.stringify(workload)})`, [])
    );
  }

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  return {
    ok: true,
    graph: Object.freeze({
      nodes: Object.freeze([...nodes]),
      wires: Object.freeze([...wires]),
      modulations: Object.freeze([...modulations]),
      timebase: g.timebase!,
      seed: g.seed ?? 0,
    }),
    order,
    delayFeedbackNodes,
  };
}

/** Construct and validate a patch graph in one deterministic step. */
export function createPatchGraph(
  parts: {
    nodes: readonly ConnectNode[];
    wires: readonly PatchWireSpec[];
    modulations?: readonly ModulationRoute[];
    timebase: PatchGraph["timebase"];
    seed: number;
  },
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): PatchValidation {
  return validatePatchGraph(
    {
      nodes: parts.nodes,
      wires: parts.wires,
      modulations: parts.modulations ?? [],
      timebase: parts.timebase,
      seed: parts.seed,
    },
    registry,
    options
  );
}

// ---------------------------------------------------------------------------
// Explicit adapter insertion
// ---------------------------------------------------------------------------

/**
 * Splice an explicit adapter node into an existing wire and re-validate the
 * whole graph. Bare incompatible wires are refused by validation with the
 * matching `suggestedAdapters` id; this performs the explicit repair.
 */
export function insertAdapter(
  graph: PatchGraph,
  target: { wireId: string; adapterId: string },
  registry: ComponentRegistry,
  options: PatchGraphOptions = {}
): PatchValidation {
  const wire = graph.wires.find((w) => w.id === target.wireId);
  if (!wire) {
    return {
      ok: false,
      diagnostics: [diagnostic("UNKNOWN_WIRE", `Wire '${target.wireId}' does not exist in this graph`, [], { wireId: target.wireId })],
    };
  }
  const adapter = ADAPTER_BY_ID.get(target.adapterId)?.component ?? registry.get(`baby.connect.adapter.${target.adapterId}`);
  if (!adapter) {
    return {
      ok: false,
      diagnostics: [diagnostic("UNKNOWN_COMPONENT", `Unknown adapter '${target.adapterId}'`, [wire.toNode], { wireId: wire.id })],
    };
  }
  const adapterNodeId = `${target.wireId}__${target.adapterId}`;
  if (graph.nodes.some((n) => n.id === adapterNodeId)) {
    return {
      ok: false,
      diagnostics: [diagnostic("DUPLICATE_NODE", `Adapter node '${adapterNodeId}' already exists`, [adapterNodeId], { wireId: wire.id })],
    };
  }

  const adapterNode: ConnectNode = {
    id: adapterNodeId,
    componentId: adapter.componentId,
    kind: "processor",
    params: {},
  };
  const patched: PatchGraph = {
    nodes: [...graph.nodes, adapterNode],
    wires: graph.wires.flatMap((w) =>
      w.id !== wire.id
        ? [w]
        : [
            { id: `${wire.id}__in`, fromNode: wire.fromNode, fromPort: wire.fromPort, toNode: adapterNodeId, toPort: "in" },
            { id: `${wire.id}__out`, fromNode: adapterNodeId, fromPort: "out", toNode: wire.toNode, toPort: wire.toPort },
          ]
    ),
    modulations: graph.modulations,
    timebase: graph.timebase,
    seed: graph.seed,
  };
  return validatePatchGraph(patched, registry, options);
}
