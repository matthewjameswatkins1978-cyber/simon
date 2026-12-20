export { analyzeProgramSummaries, computeFunctionSummaries, SIMON_SEMANTICS_VERSION } from "./summary.js";
export {
  EXPR_KINDS,
  ORDERED_EVAL_KINDS,
  PATTERN_KINDS,
  SEMANTIC_NODE_SCHEMA,
} from "./node_schema.generated.js";
export type { SemanticNodeDescription, SemanticNodeFamily } from "./node_schema.generated.js";
export {
  describeCapabilityConstraints,
  deriveBuiltinCostKind,
  hasCapabilityConstraints,
  projectBuiltinDescriptor,
  projectCapabilityDescriptor,
  projectNativeFnDescriptor,
  projectPureFnDescriptor,
} from "./callables.js";
export type { KnowledgeSource, UnifiedCallableDescriptor } from "./callables.js";
export { ResourceBudget } from "./budget.js";
export type { BudgetOutcome, ProofOutcome } from "./budget.js";
export { BUILTINS, BUILTIN_MAP } from "./builtins.js";
export type { BuiltinSpec } from "./builtins.js";
export { check, checkAst } from "./check_with_summary.js";
export { checkAstCore, checkCore, isCheckedProgramAuthentic } from "./checker.js";
export type { SummaryAnalyzerFn } from "./checker.js";
export { DataBoundaryError } from "./data.js";
export { describe, describeCore, exportGbnf } from "./describe.js";
export { plan } from "./eval.js";
export { format } from "./format.js";
export { sha256BytesHex, sha256Hex } from "./hash.js";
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
  canonicalTypeId,
  containsTypeKind,
  isActionValue,
  isAssignable,
  isOptionType,
  isOutcomeType,
  isUnitValue,
  isVariantValue,
  typeList,
  typeRecord,
  typeToString,
  typeVariant,
  unifyTypes,
  variantFamilyId,
} from "./types.js";
export type {
  ActionValue,
  BinaryOp,
  BlockExpr,
  BuiltinTypeFamily,
  CapabilityContract,
  CapabilityManifest,
  CapabilityParam,
  CheckedFnSig,
  CheckedHandlerSig,
  CheckedProgram,
  Context,
  CostBoundKind,
  CostClass,
  Diagnostic,
  Expr,
  FailureBehavior,
  FnBinding,
  FnDecl,
  FunctionParamSummary,
  FunctionSummary,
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
  NamedArg,
  NodeMeta,
  Param,
  Pattern,
  PlanCallHeadroom,
  PlanCallMetricsSnapshot,
  PlanComputeBeforeResult,
  PlanComputeHook,
  PlanOptions,
  PlanResult,
  PlannedAction,
  Program,
  PureFnContext,
  PureFnContract,
  PureLibrary,
  RequiredCapability,
  ResolvedCallPlan,
  ResolvedCtorMeta,
  ResourceMetrics,
  ScopeBinding,
  SimonType,
  SimonValue,
  Span,
  SummaryStatus,
  ExportedFnInfo,
  ExportedFnParamInfo,
  ExportedTypeInfo,
  TypeAliasDecl,
  TypeExpr,
  TypeId,
  UnaryOp,
  UnitValue,
  VariantCtorDecl,
  VariantCtorSig,
  VariantDecl,
  VariantValue,
} from "./types.js";
