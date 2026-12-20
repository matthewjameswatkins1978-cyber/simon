/**
 * Simon Baby Connect — local type surface for the typed digital patchbay.
 *
 * Additive over `src/baby/shared/contracts.ts` (simon.baby.v1): no competing type
 * system, no parallel registry. Component lookup uses shared `CreativeComponentContract`
 * records supplied by the caller (Antigravity wires central registration).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type {
  AdapterSpec,
  BabyResourceLimits,
  CreativeComponentContract,
  DelayFeedbackSpec,
  ModulationRoute,
  PatchWireSpec,
  Timebase,
} from "../shared/index.js";

/**
 * Actionable diagnostic codes for patch construction and validation.
 * `SIGNAL_MISMATCH` / `UNIT_MISMATCH` / `RATE_MISMATCH` / `TYPE_MISMATCH` /
 * `CARDINALITY_MISMATCH` / `RANGE_MISMATCH` / `DIRECTION_MISMATCH` / `UNRESOLVED_TYPE`
 * are emitted with machine-readable `suggestedAdapters` (the `SUGGESTED_ADAPTERS` payload
 * required by the SIMON-BABY-CONNECT-001 packet).
 */
export type DiagnosticCode =
  // wire/port compatibility (from shared checkPortCompatibility)
  | "DIRECTION_MISMATCH"
  | "UNRESOLVED_TYPE"
  | "TYPE_MISMATCH"
  | "CARDINALITY_MISMATCH"
  | "SIGNAL_MISMATCH"
  | "UNIT_MISMATCH"
  | "RATE_MISMATCH"
  | "RANGE_MISMATCH"
  // graph structure
  | "UNKNOWN_COMPONENT"
  | "UNKNOWN_NODE"
  | "UNKNOWN_PORT"
  | "UNKNOWN_WIRE"
  | "DUPLICATE_NODE"
  | "DUPLICATE_WIRE"
  | "DUPLICATE_INPUT_WIRE"
  | "MISSING_REQUIRED_INPUT"
  | "INVALID_PARAM"
  | "INVALID_SEED"
  | "INVALID_TIMEBASE"
  // modulation
  | "INVALID_MODULATION"
  | "MODULATION_NOT_MODULATABLE"
  | "MODULATION_INCOMPATIBLE"
  // cycles and bounded feedback
  | "CYCLE_WITHOUT_DELAY"
  | "INVALID_DELAY_BOUNDS"
  | "DELAY_BUDGET_EXCEEDED"
  // authority, taint and persistence boundary
  | "TAINTED_INPUT_REFUSED"
  | "UNAUTHORIZED_CAPABILITY"
  | "TRANSIENT_HANDLE_IN_GRAPH"
  // admission (mirrors shared AdmissionResult codes; counts are derived from the workload)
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

export interface PatchDiagnostic {
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly nodeIds: readonly string[];
  readonly wireId?: string;
  readonly modulationId?: string;
  /** Compatible explicit adapter ids that would make the connection work. */
  readonly suggestedAdapters: readonly string[];
}

export type ParamValue = number | string | boolean;

export interface ConnectNode {
  readonly id: string;
  readonly componentId: string;
  readonly kind: "processor" | "delay" | "state";
  readonly delay?: DelayFeedbackSpec;
  readonly params?: Readonly<Record<string, ParamValue>>;
  /** Producer of untrusted (e.g. external) content; refused at privileged sinks. */
  readonly tainted?: boolean;
  /** Optional per-node seed; components with seedPolicy "required_explicit" need one. */
  readonly seed?: number;
}

export interface PatchGraph {
  readonly nodes: readonly ConnectNode[];
  readonly wires: readonly PatchWireSpec[];
  readonly modulations: readonly ModulationRoute[];
  readonly timebase: Timebase;
  /** Deterministic patch-level seed (non-negative safe integer). */
  readonly seed: number;
}

/**
 * A creative component as used by Connect. Adds the authority/taint surface
 * (privileged inputs, sanitisation, host capability requirement) on top of the
 * shared contract; all fields remain declarative — authority is never granted here.
 */
export interface ConnectComponentContract extends CreativeComponentContract {
  /** Input ports that only accept trusted (untainted or sanitised) content. */
  readonly privilegedInputPorts?: readonly string[];
  /** True for explicit sanitiser adapters that clear taint on their output. */
  readonly sanitizes?: boolean;
  /** Host capability id required at execution time (host grants decide, never the patch). */
  readonly requiredCapability?: string;
  /** Set for adapter components; equals `AdapterSpec.adapterId`. */
  readonly adapterId?: string;
}

export type ComponentRegistry = ReadonlyMap<string, ConnectComponentContract>;

export interface PatchGraphOptions {
  readonly limits?: BabyResourceLimits;
  /** Host-supplied capability grants. Callers must obtain these from the host, never self-declare. */
  readonly grants?: readonly string[];
  readonly signal?: AbortSignal;
  /** Explicitly externally driven inputs ("nodeId.port"); satisfy required-port admission. */
  readonly drivenInputs?: ReadonlySet<string>;
}

export interface ValidatedPatch {
  readonly ok: true;
  readonly graph: PatchGraph;
  /** Deterministic topological node order (shared Kahn sort, ids ascending). */
  readonly order: readonly string[];
  readonly delayFeedbackNodes: readonly string[];
}

export interface RefusedPatch {
  readonly ok: false;
  readonly diagnostics: readonly PatchDiagnostic[];
}

export type PatchValidation = ValidatedPatch | RefusedPatch;

export interface AdapterCatalogEntry {
  readonly spec: AdapterSpec;
  readonly component: ConnectComponentContract;
}
