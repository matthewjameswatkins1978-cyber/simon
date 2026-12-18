/**
 * Lightweight embedded profile for host websites and constrained environments:
 * checkCore + checkAstCore + plan + minimal host run/createHost + ResourceBudget.
 * Excludes semantic summary/digest generation, AI docs, inspection, and discovery tooling.
 */

export { checkCore as check, checkAstCore as checkAst, isCheckedProgramAuthentic } from "./core/checker.js";
export { plan } from "./core/eval.js";
export { ResourceBudget } from "./core/budget.js";
export type { BudgetOutcome, ProofOutcome } from "./core/budget.js";
export { DataBoundaryError } from "./core/data.js";
export { createMemoryModuleResolver, isValidModuleId } from "./core/modules.js";
export {
  DEFAULT_LIMITS,
  FORBIDDEN_KEYS,
  TYPE_ACTION,
  TYPE_BOOL,
  TYPE_HOLE,
  TYPE_NEVER,
  TYPE_NUM,
  TYPE_TEXT,
  TYPE_UNIT,
  UNIT_VALUE,
  isActionValue,
  isUnitValue,
  isVariantValue,
} from "./core/types.js";
export type {
  ActionValue,
  CapabilityContract,
  CapabilityManifest,
  CheckedProgram,
  Context,
  Diagnostic,
  Limits,
  PlanResult,
  PlannedAction,
  PureLibrary,
  ResourceMetrics,
  SimonType,
  SimonValue,
} from "./core/types.js";
export { createManifest, run, runJson } from "./host/minimal.js";
export type { CapabilityExecutor, HostGrants, RunOptions, RunOutcome } from "./host/minimal.js";
