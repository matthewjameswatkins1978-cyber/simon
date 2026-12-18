export { BUILTINS, BUILTIN_MAP } from "./builtins.js";
export type { BuiltinSpec } from "./builtins.js";
export { check, checkAst, isCheckedProgramAuthentic } from "./checker.js";
export { DataBoundaryError } from "./data.js";
export { describe, exportGbnf } from "./describe.js";
export { plan } from "./eval.js";
export { format } from "./format.js";
export { sha256Hex } from "./hash.js";
export { inspect, patchNode } from "./inspect.js";
export type { InspectQuery, PatchResult } from "./inspect.js";
export { lex } from "./lexer.js";
export type { Token, TokenKind } from "./lexer.js";
export { createMemoryModuleResolver, isValidModuleId } from "./modules.js";
export { parse } from "./parser.js";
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
  isVariantValue,
  typeList,
  typeRecord,
  typeToString,
  typeVariant,
  unifyTypes,
} from "./types.js";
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
  FnBinding,
  FnDecl,
  HandlerDecl,
  HoleInfo,
  ImportDecl,
  ImportItem,
  LetStmt,
  Limits,
  LinkedModule,
  MatchArm,
  ModuleDecl,
  ModuleDependencyInfo,
  ModuleGraphMetrics,
  ModuleInterface,
  ModuleResolver,
  ModuleSource,
  NodeMeta,
  Param,
  Pattern,
  PlanResult,
  PlannedAction,
  Program,
  PureFnContext,
  PureFnContract,
  PureLibrary,
  RequiredCapability,
  ResolvedCtorMeta,
  ResourceMetrics,
  ScopeBinding,
  SimonType,
  SimonValue,
  Span,
  ExportedFnInfo,
  ExportedFnParamInfo,
  ExportedTypeInfo,
  TypeAliasDecl,
  TypeExpr,
  UnaryOp,
  UnitValue,
  VariantCtorDecl,
  VariantCtorSig,
  VariantDecl,
  VariantValue,
} from "./types.js";
