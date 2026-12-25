/**
 * Simon Baby Connect (`baby.connect`) — public surface and framework contribution.
 *
 * The typed digital patchbay, shared rational time, universal modulation,
 * deterministic execution engine, inspection/analysis, and the Baby project
 * save/load/run boundary. All local contracts are exported here for Antigravity
 * to wire into central `src/library/` registration; nothing in this module
 * registers itself, grants authority, or adds runtime dependencies.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ExecutableExample, ExtendedDoc } from "../../library/contract.js";
import type { ContractOverlay } from "../../library/registry.js";
import type { BabyFrameworkContribution } from "../shared/index.js";
import { ALL_BUILTIN_COMPONENTS, CONNECT_BUILTIN_MANIFEST_DIGEST, TYPE_CONNECT_EVENT } from "./builtins.js";
import { BABY_CONNECT_ADAPTERS, BABY_CONNECT_LIBRARY, TYPE_ENVELOPE_RECORD } from "./library.js";
export { BABY_CONNECT_ADAPTERS, BABY_CONNECT_LIBRARY, TYPE_ENVELOPE_RECORD };

// --- core model, validation, adapters -------------------------------------
export * from "./types.js";
export * from "./scene-type.js";
export {
  ADAPTER_BY_ID,
  ADAPTER_CATALOG,
  ALL_BUILTIN_COMPONENTS,
  BUILTIN_GRAPH_COMPONENTS,
  builtinImplementationDigest,
} from "./builtins.js";
export {
  connectRegistry,
  createPatchGraph,
  deriveWorkload,
  findPort,
  insertAdapter,
  repairWires,
  validatePatchGraph,
} from "./graph.js";

// --- time, queues, modulation, execution ----------------------------------
export * from "./time.js";
export * from "./queue.js";
export * from "./modulation.js";
export * from "./execute.js";

// --- inspection, project boundary, subpatches, recording --------------------
export * from "./analyse.js";
export * from "./bundle.js";
export * from "./describe.js";
export * from "./connector.js";
export * from "./file-connector.js";
export * from "./demo-runner.js";
export * from "./project.js";
export * from "./subpatch.js";
export * from "./guidance.js";
export * from "./record.js";
export * from "./live/index.js";

// ---------------------------------------------------------------------------
// Shared failure codes surfaced by this framework (diagnoseWithContract channel)
// ---------------------------------------------------------------------------

export const CONNECT_FAILURE_CODES: readonly string[] = Object.freeze([
  "TYPE_MISMATCH",
  "UNRESOLVED_TYPE",
  "CARDINALITY_MISMATCH",
  "SIGNAL_MISMATCH",
  "UNIT_MISMATCH",
  "RATE_MISMATCH",
  "RANGE_MISMATCH",
  "DIRECTION_MISMATCH",
  "DUPLICATE_INPUT_WIRE",
  "MISSING_REQUIRED_INPUT",
  "CYCLE_WITHOUT_DELAY",
  "INVALID_DELAY_BOUNDS",
  "DELAY_BUDGET_EXCEEDED",
  "INVALID_MODULATION",
  "MODULATION_NOT_MODULATABLE",
  "MODULATION_INCOMPATIBLE",
  "BUFFER_OVERFLOW",
  "BUDGET_EXCEEDED",
  "UNAUTHORIZED_CAPABILITY",
  "TAINTED_INPUT_REFUSED",
  "TRANSIENT_HANDLE_IN_CARTRIDGE",
  "COMPONENT_DIGEST_MISMATCH",
  "COMPONENT_VERSION_MISMATCH",
  "NON_FINITE",
  "CANCELLED",
]);

// ---------------------------------------------------------------------------
// Layer B overlays for the built-in patchbay components (local contracts)
// ---------------------------------------------------------------------------

const OVERLAY_KEYS = ["connect", "patchbay", "deterministic", "bounded"] as const;

const builtinOverlays = (): Record<string, ContractOverlay & { readonly creative?: (typeof ALL_BUILTIN_COMPONENTS)[number] }> => {
  const out: Record<string, ContractOverlay & { readonly creative?: (typeof ALL_BUILTIN_COMPONENTS)[number] }> = {};
  for (const contract of ALL_BUILTIN_COMPONENTS) {
    out[contract.componentId] = {
      domains: [...OVERLAY_KEYS],
      roles: contract.adapterId ? ["adapter"] : contract.stateful ? ["feedback"] : ["combiner", "routing"],
      guarantees: [
        "pure deterministic declaration; no host authority",
        "explicit units/rates; never silently coerced",
        contract.adapterId ? "bounded explicit conversion" : "explicit fan-in/fan-out semantics",
      ],
      failureCodes: [...CONNECT_FAILURE_CODES],
      creative: contract,
    };
  }
  return out;
};

// ---------------------------------------------------------------------------
// Layer C docs and executable examples (checked, not conceptual)
// ---------------------------------------------------------------------------

const TIMEBASE_EXAMPLE: ExecutableExample = {
  title: "Shared timebase: exact beats to ticks on a half-open window",
  source: `
    on go() -> { state: num, actions: list<action> } {
      let t = time.add(time.rat(1, 4), time.rat(1, 4))
      let ok = time.in_window(t, time.rat(0, 1), time.rat(1, 1))
      { state: if ok { time.to_ticks(t, 960) } else { 0 }, actions: [] }
    }
  `,
  libraries: ["std.time"],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const PATCH_VALUE_EXAMPLE: ExecutableExample = {
  title: "Patch value flow: explicit midi_to_hz-style conversion with clamping",
  source: `
    on go() -> { state: num, actions: list<action> } {
      let raw = 60 + 3 % 12
      let hz = clamp(440 + (raw - 69) * 32, 80, 4000)
      { state: hz, actions: [] }
    }
  `,
  libraries: [],
  capabilities: [],
  event: "go",
  expectedStatus: "valid",
};

const CONNECT_EXAMPLES: readonly ExecutableExample[] = Object.freeze([TIMEBASE_EXAMPLE, PATCH_VALUE_EXAMPLE]);

const CONNECT_DOCS: readonly ExtendedDoc[] = Object.freeze([
  {
    symbolId: "baby.connect#analyse_patch",
    explanation:
      "Returns a bounded routing AnalysisReport: node/wire/modulation/adapter counts, delay and cycle inventory, queue bounds, derived workload budgets, and explicit uncertainty (offline determinism only; no real-time claims).",
    examples: [PATCH_VALUE_EXAMPLE],
    compositionNotes:
      "Pair with inspectPatch for machine-readable compatibility and explainConnection for per-wire diagnostics; both are pure and execute nothing.",
    diagnosticsHints: [
      "UNIT_MISMATCH: connect through an explicit unit adapter (e.g. midi_to_hz); silent coercion is forbidden.",
      "CYCLE_WITHOUT_DELAY: insert a bounded connect.delay / connect.state node with delaySteps >= 1.",
    ],
  },
  {
    symbolId: "baby.connect#execute_patch",
    explanation:
      "Deterministic offline execution of a validated patch: step-based topological evaluation, bounded delay/state feedback, bounded event queues with explicit overflow policies, universal modulation, workload-derived admission, and cancellation at bounded checkpoints. Denial always happens before any node executes.",
    examples: [TIMEBASE_EXAMPLE],
    compositionNotes:
      "Kernels for non-builtin components are supplied per componentId; host kernels require real host grants at the run boundary and are never self-declared.",
    diagnosticsHints: [
      "BUFFER_OVERFLOW: raise queue capacity or choose drop_oldest/drop_newest explicitly.",
      "UNAUTHORIZED_CAPABILITY: capability requests are not grants; the host decides at run time.",
    ],
  },
  {
    symbolId: "baby.connect#export_baby_project",
    explanation:
      "Saves a Baby project as simon.baby.project.v1 state inside the accepted simon.cartridge.v1 initialState (schema untouched). Pins every used component, refuses transient media handles, and validates the graph before persistence.",
    examples: [PATCH_VALUE_EXAMPLE],
    compositionNotes:
      "importBabyProject enforces the load boundary (shape, pins, drift, handles, admission) and runBabyProject re-checks host grants and trusted media handles before effects.",
    diagnosticsHints: [
      "COMPONENT_DIGEST_MISMATCH: the saved pin no longer matches the active contract; re-save against the current components.",
      "TRANSIENT_HANDLE_IN_CARTRIDGE: media handles are host-owned and never persisted; use asset references.",
    ],
  },
]);

// ---------------------------------------------------------------------------
// Framework contribution (Antigravity wires central registration)
// ---------------------------------------------------------------------------

/**
 * Local `baby.connect` contribution: overlays for every built-in patchbay
 * component plus checked Layer C docs/examples, plus the SIMON-callable
 * projection of finite Connect operations (SIMON-02-INTEGRATE-001):
 * `baby.connect@1` host-pure ops (structured refusals, no mutators, no
 * transport access) and granted host adapter capabilities, projected through
 * the shared registry pipeline — no parallel registry and no duplicated
 * stdlib symbols. The TS API above remains the complete Stage B surface.
 */
export const BABY_CONNECT_CONTRIBUTION: BabyFrameworkContribution = Object.freeze({
  framework: "connect" as const,
  pureLibraries: [BABY_CONNECT_LIBRARY],
  capabilities: BABY_CONNECT_ADAPTERS,
  overlays: builtinOverlays(),
  docs: CONNECT_DOCS,
  examples: CONNECT_EXAMPLES,
});

/** Inspection identity for the built-in component set. */
export const BABY_CONNECT_MANIFEST_DIGEST = CONNECT_BUILTIN_MANIFEST_DIGEST;

/** Provisional closed event wire shape (shared wire-shape delta owns the final form). */
export { TYPE_CONNECT_EVENT };
