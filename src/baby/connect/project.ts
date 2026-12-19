/**
 * Simon Baby Connect — Baby project save/load/run boundary over
 * `simon.cartridge.v1` initialState (accepted cartridge schema untouched).
 *
 * The boundary enforces, before any effects: malformed-shape refusal, component
 * pin verification (missing/drifted pins), transient media-handle refusal, patch
 * validation, and workload-derived admission. Cartridge capabilities are requests
 * only; the run boundary takes host grants and re-checks them. Media handles are
 * resolved only through a trusted host `MediaHandleRegistry` with session and
 * domain checks.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  MediaHandleRegistry,
  assertNoTransientHandles,
  createBabyComponentPin,
  validateTimebase,
  type BabyComponentPin,
  type BabyResourceLimits,
  type ModulationRoute,
  type PatchWireSpec,
  type Timebase,
  type MediaHandleRef,
} from "../shared/index.js";
import {
  CARTRIDGE_SCHEMA_VERSION,
  type CartridgeErrorCode,
  type SimonCartridge,
} from "../../cartridge/schema.js";
import { exportCartridge, importCartridge, validateCartridge } from "../../cartridge/index.js";
import { deriveWorkload, validatePatchGraph } from "./graph.js";
import { executePatch, type ExecutionResult, type NodeKernel, type SignalValue } from "./execute.js";
import type {
  ComponentRegistry,
  ConnectNode,
  PatchGraph,
  PatchDiagnostic,
} from "./types.js";

export const BABY_PROJECT_SCHEMA = "simon.baby.project.v1";

export interface BabyProjectState {
  readonly schema: typeof BABY_PROJECT_SCHEMA;
  readonly nodes: readonly ConnectNode[];
  readonly wires: readonly PatchWireSpec[];
  readonly modulations: readonly ModulationRoute[];
  readonly timebase: Timebase;
  readonly seed: number;
  readonly render?: { readonly steps: number; readonly dtMs?: number };
  /** Input ports driven externally at run time (part of the persisted contract). */
  readonly externalInputs?: readonly string[];
  readonly babyPins: readonly BabyComponentPin[];
  readonly requestedCapabilities: readonly string[];
  readonly assets?: Readonly<Record<string, { readonly name: string; readonly mimeType: string; readonly sha256: string }>>;
}

export type ProjectErrorCode =
  | "INVALID_PROJECT"
  | "INVALID_SEED"
  | "INVALID_TIMEBASE"
  | "TRANSIENT_HANDLE_IN_CARTRIDGE"
  | "MISSING_COMPONENT"
  | "COMPONENT_NOT_PINNED"
  | "COMPONENT_VERSION_MISMATCH"
  | "COMPONENT_DIGEST_MISMATCH"
  | "GRAPH_REFUSED"
  | "ADMISSION_REFUSED"
  | "CARTRIDGE_REFUSED"
  | "HANDLE_REFUSED"
  | "CANCELLED";

export interface ProjectRefusal {
  readonly ok: false;
  readonly code: ProjectErrorCode;
  readonly message: string;
  readonly diagnostics?: readonly PatchDiagnostic[];
  readonly issues?: readonly { readonly code: CartridgeErrorCode | string; readonly path: string; readonly message: string }[];
}

export interface LoadedBabyProject {
  readonly ok: true;
  readonly state: BabyProjectState;
  readonly graph: PatchGraph;
  readonly order: readonly string[];
  readonly delayFeedbackNodes: readonly string[];
}

export interface ExportedBabyProject {
  readonly ok: true;
  readonly state: BabyProjectState;
  readonly cartridge: SimonCartridge;
}

export type ProjectResult<T> = T | ProjectRefusal;

function refusal(
  code: ProjectErrorCode,
  message: string,
  extra?: { diagnostics?: readonly PatchDiagnostic[]; issues?: readonly { code: string; path: string; message: string }[] }
): ProjectRefusal {
  return { ok: false, code, message, diagnostics: extra?.diagnostics, issues: extra?.issues };
}

const DEFAULT_SOURCE = `
on go(step_idx: num) -> { state: num, actions: list<action> } {
  { state: step_idx, actions: [] }
}
`;

function usedComponentIds(graph: { nodes: readonly ConnectNode[] }): Set<string> {
  return new Set(graph.nodes.map((n) => n.componentId));
}

/**
 * Save: build a `simon.baby.project.v1` state plus a valid `simon.cartridge.v1`
 * wrapper. Transient media handles are refused (never persisted); component pins
 * are computed from the actual registered contracts at save time.
 */
export function exportBabyProject(input: {
  graph: PatchGraph;
  registry: ComponentRegistry;
  title?: string;
  author?: string;
  render?: { steps: number; dtMs?: number };
  requestedCapabilities?: readonly string[];
  externalInputs?: readonly string[];
  assets?: BabyProjectState["assets"];
}): ProjectResult<ExportedBabyProject> {
  const { graph, registry } = input;

  // Persistence boundary first: seeds and handles are cheap refusals before structural work.
  if (!Number.isSafeInteger(graph.seed) || graph.seed < 0) {
    return refusal("INVALID_SEED", "Patch seed must be a non-negative safe integer");
  }
  try {
    assertNoTransientHandles({ nodes: graph.nodes, wires: graph.wires, modulations: graph.modulations });
  } catch (err) {
    return refusal("TRANSIENT_HANDLE_IN_CARTRIDGE", err instanceof Error ? err.message : String(err));
  }

  // Structural validation at save time (without host grants: authority is runtime).
  const validated = validatePatchGraph(graph, registry, {
    grants: input.requestedCapabilities ?? [],
    drivenInputs: new Set<string>(input.externalInputs ?? []),
  });
  if (!validated.ok) {
    return refusal("GRAPH_REFUSED", "Patch graph is not saveable as declared", {
      diagnostics: validated.diagnostics,
    });
  }

  const babyPins: BabyComponentPin[] = [];
  for (const componentId of [...usedComponentIds(graph)].sort()) {
    const contract = registry.get(componentId);
    if (!contract) {
      return refusal("MISSING_COMPONENT", `Component '${componentId}' is not registered`);
    }
    babyPins.push(createBabyComponentPin(contract));
  }

  const state: BabyProjectState = {
    schema: BABY_PROJECT_SCHEMA,
    nodes: graph.nodes,
    wires: graph.wires,
    modulations: graph.modulations,
    timebase: graph.timebase,
    seed: graph.seed,
    render: input.render,
    externalInputs: input.externalInputs,
    babyPins,
    requestedCapabilities: input.requestedCapabilities ?? [],
    assets: input.assets,
  };

  // The persistence boundary refuses transient handles (not merely helpers).
  try {
    assertNoTransientHandles(state);
  } catch (err) {
    return refusal("TRANSIENT_HANDLE_IN_CARTRIDGE", err instanceof Error ? err.message : String(err));
  }

  const cartridge: SimonCartridge = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: {
      title: input.title ?? "Simon Baby Project",
      author: input.author ?? "baby.connect",
      license: "MIT",
      version: "0.1.0",
      frameworks: ["baby.connect"],
    },
    source: DEFAULT_SOURCE,
    modules: [],
    capabilities: { required: [...(input.requestedCapabilities ?? [])] },
    presentation: { entryEvent: "go", role: "pure" },
    seed: graph.seed,
    initialState: JSON.parse(JSON.stringify(state)),
    assets: {},
  };

  const checked = validateCartridge(cartridge);
  if (!checked.ok) {
    return refusal("CARTRIDGE_REFUSED", "Cartridge wrapper refused by accepted schema", {
      issues: checked.issues.map((i) => ({ code: i.code, path: i.path, message: i.message })),
    });
  }
  return { ok: true, state, cartridge };
}

/**
 * Load: validate the cartridge wrapper (if given), then enforce the Baby-specific
 * boundary — shape, transient-handle refusal, pin verification against active
 * contracts, patch validation and workload-derived admission — before any effects.
 *
 * Capability authority is deliberately NOT taken from the saved state: requested
 * capabilities are requests only; `runBabyProject` enforces host grants.
 */
export function importBabyProject(
  input: unknown,
  options: { registry: ComponentRegistry; limits?: BabyResourceLimits }
): ProjectResult<LoadedBabyProject> {
  const { registry } = options;

  let raw: unknown = input;
  if (typeof input === "string") {
    const parsed = importCartridge(input);
    if (!parsed.ok) {
      return refusal("CARTRIDGE_REFUSED", parsed.message, {
        issues: parsed.issues.map((i) => ({ code: i.code, path: i.path, message: i.message })),
      });
    }
    raw = parsed.cartridge.initialState;
  } else if (input && typeof input === "object" && "schema" in input && (input as SimonCartridge).schema === CARTRIDGE_SCHEMA_VERSION) {
    const checked = validateCartridge(input);
    if (!checked.ok) {
      return refusal("CARTRIDGE_REFUSED", checked.message, {
        issues: checked.issues.map((i) => ({ code: i.code, path: i.path, message: i.message })),
      });
    }
    raw = checked.cartridge.initialState;
  }

  // Transient media handles must never live in persisted Baby state.
  try {
    assertNoTransientHandles(raw);
  } catch (err) {
    return refusal("TRANSIENT_HANDLE_IN_CARTRIDGE", err instanceof Error ? err.message : String(err));
  }

  const s = raw as Partial<BabyProjectState> | null;
  if (!s || typeof s !== "object" || s.schema !== BABY_PROJECT_SCHEMA) {
    return refusal("INVALID_PROJECT", `Baby project state must declare schema '${BABY_PROJECT_SCHEMA}'`);
  }
  if (!Number.isSafeInteger(s.seed) || (s.seed as number) < 0) {
    return refusal("INVALID_SEED", "Project seed must be a non-negative safe integer");
  }
  try {
    validateTimebase(s.timebase as Timebase);
  } catch (err) {
    return refusal("INVALID_TIMEBASE", err instanceof Error ? err.message : String(err));
  }
  if (!Array.isArray(s.nodes) || !Array.isArray(s.wires) || !Array.isArray(s.modulations) || !Array.isArray(s.babyPins)) {
    return refusal("INVALID_PROJECT", "Baby project state must contain nodes, wires, modulations and babyPins arrays");
  }
  if (s.render !== undefined && (!Number.isSafeInteger(s.render.steps) || s.render.steps < 0)) {
    return refusal("INVALID_PROJECT", "render.steps must be a non-negative safe integer");
  }

  // Component pin verification against the active contracts (missing or drifted refused).
  const activeContracts = new Map(
    [...usedComponentIds(s as { nodes: readonly ConnectNode[] })].map((id) => [id, registry.get(id)] as const).filter(([, c]) => c !== undefined)
  );
  const pinned = new Set<string>();
  for (const pin of s.babyPins) {
    pinned.add(pin.componentId);
    const active = registry.get(pin.componentId);
    if (!active) {
      return refusal("MISSING_COMPONENT", `Pinned component '${pin.componentId}' is not loaded`);
    }
    if (active.version !== pin.version) {
      return refusal(
        "COMPONENT_VERSION_MISMATCH",
        `Component '${pin.componentId}' version drift: saved ${pin.version}, loaded ${active.version}`
      );
    }
  }
  for (const componentId of usedComponentIds(s as { nodes: readonly ConnectNode[] })) {
    if (!pinned.has(componentId)) {
      return refusal("COMPONENT_NOT_PINNED", `Component '${componentId}' used by the graph has no saved pin`);
    }
  }
  const pins = s.babyPins as readonly BabyComponentPin[];
  const pinMap = new Map(pins.map((p) => [p.componentId, p]));
  for (const [componentId, contract] of activeContracts) {
    const pin = pinMap.get(componentId)!;
    const fresh = createBabyComponentPin(contract!);
    if (fresh.creativeDigest !== pin.creativeDigest || fresh.implementationDigest !== pin.implementationDigest) {
      return refusal(
        "COMPONENT_DIGEST_MISMATCH",
        `Component '${componentId}' digest drift: saved pin no longer matches the active contract`
      );
    }
  }

  // Patch validation (with provisional grants matching saved requests; run re-checks real grants).
  const graph: PatchGraph = {
    nodes: s.nodes as readonly ConnectNode[],
    wires: s.wires as readonly PatchWireSpec[],
    modulations: s.modulations as readonly ModulationRoute[],
    timebase: s.timebase as Timebase,
    seed: s.seed as number,
  };
  const validated = validatePatchGraph(graph, registry, {
    limits: options.limits ?? DEFAULT_BABY_RESOURCE_LIMITS,
    grants: s.requestedCapabilities ?? [],
    drivenInputs: new Set<string>(s.externalInputs ?? []),
  });
  if (!validated.ok) {
    return refusal("GRAPH_REFUSED", "Saved patch graph failed validation before execution", {
      diagnostics: validated.diagnostics,
    });
  }

  // Workload-derived admission from the saved workload, before any effects.
  // (validatePatchGraph above already derived counts from the actual graph; the
  //  render window is checked here against the iteration budget.)
  const workload = deriveWorkload(graph);
  const steps = s.render?.steps ?? 0;
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > (options.limits ?? DEFAULT_BABY_RESOURCE_LIMITS).maxIterations) {
    return refusal(
      "ADMISSION_REFUSED",
      `Saved render workload refused: steps=${steps} derived from state (nodes=${workload.nodes}, wires=${workload.wires}, delaySteps=${workload.delaySteps})`
    );
  }

  return {
    ok: true,
    state: s as BabyProjectState,
    graph,
    order: validated.order,
    delayFeedbackNodes: validated.delayFeedbackNodes,
  };
}

/**
 * Run: execute a loaded Baby project with host-owned authority. All refusals
 * (grants, handles, budgets) happen before any node executes.
 */
export function runBabyProject(
  loaded: LoadedBabyProject,
  request: {
    registry: ComponentRegistry;
    kernels?: ReadonlyMap<string, NodeKernel>;
    hostKernels?: ReadonlyMap<string, NodeKernel>;
    grants?: readonly string[];
    inputs?: ReadonlyMap<string, readonly SignalValue[]>;
    events?: Parameters<typeof executePatch>[0]["events"];
    steps?: number;
    dtMs?: number;
    queue?: { capacity?: number; overflowPolicy?: "reject" | "drop_oldest" | "drop_newest" };
    limits?: BabyResourceLimits;
    maxWorkUnits?: number;
    signal?: AbortSignal;
    /** Trusted host media handles: resolution requires registry + session + domain. */
    mediaHandles?: { registry: MediaHandleRegistry; sessionId: string };
  }
): ExecutionResult {
  // Resolve host media handles at the run boundary. Handles never persist; they are
  // host-owned and read-only. Denial before effects: unverified, foreign, forged,
  // wrong-domain, or absent-registry handles are all refused before any kernel runs.
  if (request.inputs) {
    for (const [portKey, values] of request.inputs) {
      for (let i = 0; i < values.length; i++) {
        const value = values[i];
        const candidate = value as Partial<MediaHandleRef> | undefined;
        if (candidate && typeof candidate === "object" && (candidate as { kind?: string }).kind === "handle") {
          // I03: handles require a trusted registry; absent registry = refusal.
          if (!request.mediaHandles) {
            return {
              ok: false, code: "HANDLE_REFUSED",
              message: `Handle at '${portKey}[${i}]' refused: no trusted MediaHandleRegistry provided`,
              steps: 0, workUnits: 0, eventsAccepted: 0, eventsDropped: 0, overflowCount: 0,
            };
          }
          // I03: expected domain from the port's signalKind (audio_ref -> "audio", raster_ref -> "raster").
          const expectedDomain = portKey.includes("audio") || portKey.endsWith(".audio") ? "audio" : portKey.includes("raster") ? "raster" : undefined;
          const verified = request.mediaHandles.registry.verify(candidate, request.mediaHandles.sessionId, expectedDomain as "audio" | "raster" | undefined);
          if (!verified.ok) {
            return {
              ok: false, code: "HANDLE_REFUSED",
              message: `Handle at '${portKey}[${i}]' refused before effects: ${verified.code} — ${verified.message}`,
              steps: 0, workUnits: 0, eventsAccepted: 0, eventsDropped: 0, overflowCount: 0,
            };
          }
          // I03: replace caller-supplied input with trusted canonical handle from registry.
          (values as unknown[])[i] = verified.handle;
          const budget = request.limits ?? DEFAULT_BABY_RESOURCE_LIMITS;
          if (request.mediaHandles.registry.totalBytes() > budget.maxSampleMemoryBytes) {
            return {
              ok: false, code: "HANDLE_REFUSED",
              message: `Aggregate media handle memory exceeds maxSampleMemoryBytes (${budget.maxSampleMemoryBytes})`,
              steps: 0, workUnits: 0, eventsAccepted: 0, eventsDropped: 0, overflowCount: 0,
            };
          }
        }
      }

    }
  }

  // Re-verify component pins against the active registry at execution time (prevents mutable state bypass).
  const pinMap = new Map((loaded.state.babyPins ?? []).map((p) => [p.componentId, p]));
  for (const n of loaded.graph.nodes) {
    const active = request.registry.get(n.componentId);
    const pin = pinMap.get(n.componentId);
    if (!active || !pin) {
      return {
        ok: false,
        code: "INVALID_REQUEST",
        message: `Component '${n.componentId}' is missing or unpinned at execution time`,
        steps: 0,
        workUnits: 0,
        eventsAccepted: 0,
        eventsDropped: 0,
        overflowCount: 0,
      };
    }
    const fresh = createBabyComponentPin(active);
    if (
      active.version !== pin.version ||
      fresh.creativeDigest !== pin.creativeDigest ||
      fresh.implementationDigest !== pin.implementationDigest
    ) {
      return {
        ok: false,
        code: "INVALID_REQUEST",
        message: `Component '${n.componentId}' pin drift detected at execution time`,
        steps: 0,
        workUnits: 0,
        eventsAccepted: 0,
        eventsDropped: 0,
        overflowCount: 0,
      };
    }
  }

  return executePatch({
    graph: loaded.graph,
    registry: request.registry,
    kernels: request.kernels,
    hostKernels: request.hostKernels,
    grants: request.grants ?? [],
    inputs: request.inputs,
    mediaHandles: request.mediaHandles,
    events: request.events,
    steps: request.steps ?? loaded.state.render?.steps ?? 0,
    dtMs: request.dtMs ?? loaded.state.render?.dtMs,
    queue: request.queue,
    limits: request.limits,
    maxWorkUnits: request.maxWorkUnits,
    signal: request.signal,
  });
}
