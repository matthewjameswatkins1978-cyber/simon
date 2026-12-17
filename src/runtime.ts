/**
 * Minimal computational runtime: check(), checkAst(), plan(), built-ins, and core types.
 * Excludes AI-facing tooling (describe, inspect, patchNode, format, exportGbnf).
 */

export { BUILTINS, BUILTIN_MAP } from "./core/builtins.js";
export type { BuiltinSpec } from "./core/builtins.js";
export { check, checkAst, isCheckedProgramAuthentic } from "./core/checker.js";
export { DataBoundaryError } from "./core/data.js";
export { plan } from "./core/eval.js";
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
  containsTypeKind,
  isActionValue,
  isAssignable,
  isUnitValue,
  typeList,
  typeRecord,
  typeToString,
  unifyTypes,
} from "./core/types.js";
export type {
  ActionValue,
  BinaryOp,
  BlockExpr,
  CapabilityContract,
  CapabilityManifest,
  CapabilityParam,
  CheckedFnSig,
  CheckedHandlerSig,
  CheckedProgram,
  Context,
  Diagnostic,
  Expr,
  FnDecl,
  HandlerDecl,
  HoleInfo,
  LetStmt,
  Limits,
  NodeMeta,
  Param,
  PlanResult,
  PlannedAction,
  Program,
  PureFnContext,
  PureFnContract,
  PureLibrary,
  RequiredCapability,
  ResourceMetrics,
  ScopeBinding,
  SimonType,
  SimonValue,
  Span,
  TypeAliasDecl,
  TypeExpr,
  UnaryOp,
  UnitValue,
} from "./core/types.js";
