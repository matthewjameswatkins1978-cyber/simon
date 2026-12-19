/**
 * Simon Baby Connect — diagnostic guidance on the `diagnoseWithContract` shape.
 *
 * The packet requires actionable diagnostics "via `diagnoseWithContract()`"
 * (src/library/discovery.ts). That channel returns `ContractDiagnosticGuidance`;
 * this module produces the exact same shape from patch diagnostics so agents and
 * humans get the documented guidance today, and the values flow through the real
 * `LibraryIndex.diagnoseWithContract` channel unchanged once central registration
 * lands (Antigravity owns `src/library/`).
 *
 * Patch diagnostics are graph-relative: `where` is reported as the deterministic
 * wire/node ordinal (0-based) rather than a source span, and the graph coordinates
 * appear in `relatedSymbolIds` / `suggestedNextSteps` where they are actionable.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ContractDiagnosticGuidance } from "../../library/discovery.js";
import type { PatchDiagnostic } from "./types.js";

/** Patch-level repair classes (mirrors the library channel's RepairKind vocabulary). */
export type PatchRepairConfidence = "syntactic" | "type_valid" | "contract_validated";

const WHY_BY_CODE: Readonly<Record<PatchDiagnostic["code"], string>> = Object.freeze({
  DIRECTION_MISMATCH: "Wires carry signals one way: an 'out' port must feed an 'in' port.",
  UNRESOLVED_TYPE: "Admitted patches cannot contain unresolved/hole types; resolve the type first.",
  TYPE_MISMATCH: "The destination expects a different SimonType; use an explicit conversion node, never a silent cast.",
  CARDINALITY_MISMATCH: "Single values and lists are different sockets; wrap or unwrap explicitly.",
  SIGNAL_MISMATCH: "Signal kinds (scalar/control/event/trigger/audio_ref/...) must match or pass an explicit adapter.",
  UNIT_MISMATCH: "Silent unit coercion is forbidden: convert units with an explicit adapter so meaning is preserved.",
  RATE_MISMATCH: "Rates (static/event/control/frame/audio/step) must match, or a declared rate adapter must bridge them.",
  RANGE_MISMATCH: "The destination range must contain the source range, clamp explicitly, or insert a bounded range adapter.",
  UNKNOWN_COMPONENT: "The node references a component contract that is not registered in this patch's registry.",
  UNKNOWN_NODE: "A wire or modulation route references a node id that does not exist in the graph.",
  UNKNOWN_WIRE: "The requested wire does not exist in this graph.",
  UNKNOWN_PORT: "The referenced port does not exist on the declared component (check direction and spelling).",
  DUPLICATE_NODE: "Node ids must be unique so references and pins are unambiguous.",
  DUPLICATE_WIRE: "Wire ids must be unique so repairs and recordings can name them.",
  DUPLICATE_INPUT_WIRE: "Implicit wire-stacking into one input is forbidden; merge through an explicit combiner node.",
  MISSING_REQUIRED_INPUT: "Every required input needs a wire, an explicit external drive, or a declared default.",
  INVALID_PARAM: "Node parameters must be finite numbers, strings, or booleans (JSON-safe scalars).",
  INVALID_SEED: "Seeds are non-negative safe integers; seeded components must declare seedPolicy explicitly.",
  INVALID_TIMEBASE: "The shared rational Timebase must satisfy meter/ppq/sampleRate/fps bounds to convert times exactly.",
  INVALID_MODULATION: "Modulation routes need finite depth, a finite outRange with min <= max, and clamp: true.",
  MODULATION_NOT_MODULATABLE: "Only ports declared modulatable may be modulation targets.",
  MODULATION_INCOMPATIBLE: "A modulation source must be type/kind compatible with its target; semantic unit conversions need an adapter.",
  CYCLE_WITHOUT_DELAY: "Combinational cycles must pass through an explicit bounded delay/state node to be admitted.",
  INVALID_DELAY_BOUNDS: "Feedback is admitted only with delaySteps >= 1, a finite clamped outRange, and a finite in-range initial value.",
  DELAY_BUDGET_EXCEEDED: "Total feedback storage is budgeted; reduce delaySteps or split the patch.",
  TAINTED_INPUT_REFUSED: "Untrusted content cannot reach privileged sinks; insert the explicit sanitiser adapter.",
  UNAUTHORIZED_CAPABILITY: "Capability declarations are requests only; the trusted host grants authority at run time.",
  TRANSIENT_HANDLE_IN_GRAPH: "Transient media handles are host-owned and never persist; reference assets instead.",
  CANCELLED: "Execution or admission was cancelled at a bounded checkpoint; retry is safe and deterministic.",
  INVALID_LIMITS: "Resource limits must be non-negative safe integers (finite for duration).",
  INVALID_REQUEST: "The request shape is malformed; check node/wire/modulation structure.",
  GRAPH_TOO_LARGE: "The derived node count exceeds the admitted budget; split the patch.",
  EVENT_LIMIT: "The derived event count exceeds the admitted budget; narrow the window or the schedule.",
  SAMPLE_MEMORY_LIMIT: "The derived sample memory exceeds the admitted budget.",
  DURATION_LIMIT: "The requested window exceeds the admitted duration budget.",
  PIXEL_LIMIT: "The derived pixel budget is exceeded.",
  ITERATION_LIMIT: "The derived iteration budget is exceeded.",
  DELAY_LIMIT: "The derived feedback storage is exceeded.",
});

const CONFIDENCE_BY_CODE: Readonly<Record<PatchDiagnostic["code"], PatchRepairConfidence>> = Object.freeze({
  DIRECTION_MISMATCH: "syntactic",
  UNRESOLVED_TYPE: "type_valid",
  TYPE_MISMATCH: "type_valid",
  CARDINALITY_MISMATCH: "type_valid",
  SIGNAL_MISMATCH: "contract_validated",
  UNIT_MISMATCH: "contract_validated",
  RATE_MISMATCH: "contract_validated",
  RANGE_MISMATCH: "contract_validated",
  UNKNOWN_COMPONENT: "syntactic",
  UNKNOWN_NODE: "syntactic",
  UNKNOWN_WIRE: "syntactic",
  UNKNOWN_PORT: "syntactic",
  DUPLICATE_NODE: "syntactic",
  DUPLICATE_WIRE: "syntactic",
  DUPLICATE_INPUT_WIRE: "contract_validated",
  MISSING_REQUIRED_INPUT: "contract_validated",
  INVALID_PARAM: "syntactic",
  INVALID_SEED: "syntactic",
  INVALID_TIMEBASE: "syntactic",
  INVALID_MODULATION: "contract_validated",
  MODULATION_NOT_MODULATABLE: "contract_validated",
  MODULATION_INCOMPATIBLE: "contract_validated",
  CYCLE_WITHOUT_DELAY: "contract_validated",
  INVALID_DELAY_BOUNDS: "contract_validated",
  DELAY_BUDGET_EXCEEDED: "contract_validated",
  TAINTED_INPUT_REFUSED: "contract_validated",
  UNAUTHORIZED_CAPABILITY: "contract_validated",
  TRANSIENT_HANDLE_IN_GRAPH: "contract_validated",
  CANCELLED: "contract_validated",
  INVALID_LIMITS: "syntactic",
  INVALID_REQUEST: "syntactic",
  GRAPH_TOO_LARGE: "contract_validated",
  EVENT_LIMIT: "contract_validated",
  SAMPLE_MEMORY_LIMIT: "contract_validated",
  DURATION_LIMIT: "contract_validated",
  PIXEL_LIMIT: "contract_validated",
  ITERATION_LIMIT: "contract_validated",
  DELAY_LIMIT: "contract_validated",
});

/**
 * Produce `diagnoseWithContract`-shaped guidance for one patch diagnostic.
 * Deterministic and pure; no registry lookup required (node ids stand in as
 * related symbol coordinates until central registration wires real symbolIds).
 */
export function guidanceForPatch(
  diagnostic: PatchDiagnostic,
  ordinal = 0
): ContractDiagnosticGuidance & { readonly repairConfidence: PatchRepairConfidence } {
  const nextSteps: string[] = [];
  for (const adapter of diagnostic.suggestedAdapters) {
    nextSteps.push(`Insert explicit adapter '${adapter}' (repairWires accepts adapter chains).`);
  }
  if (diagnostic.wireId) {
    nextSteps.push(`Inspect the connection with explainConnection(graph, registry, "${diagnostic.wireId}").`);
  }
  if (diagnostic.modulationId) {
    nextSteps.push(`Inspect ModulationRoute '${diagnostic.modulationId}' (depth/outRange/clamp and source compatibility).`);
  }
  if (nextSteps.length === 0) {
    nextSteps.push("Re-validate the patch with inspectPatch/validatePatchGraph after the fix.");
  }

  return {
    code: diagnostic.code,
    message: diagnostic.message,
    // Patch diagnostics are graph-relative: deterministic ordinal, not a source span.
    where: { line: ordinal, col: 0, start: ordinal, end: ordinal },
    why: WHY_BY_CODE[diagnostic.code] ?? diagnostic.message,
    relatedSymbolIds: [...diagnostic.nodeIds],
    suggestedNextSteps: nextSteps,
    repairConfidence: CONFIDENCE_BY_CODE[diagnostic.code] ?? "contract_validated",
  };
}

/** Batch convenience: guidance for every diagnostic, in the input order. */
export function guidanceForPatchAll(
  diagnostics: readonly PatchDiagnostic[]
): readonly (ContractDiagnosticGuidance & { readonly repairConfidence: PatchRepairConfidence })[] {
  return diagnostics.map((d, i) => guidanceForPatch(d, i));
}
