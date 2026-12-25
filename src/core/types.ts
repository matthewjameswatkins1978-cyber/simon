/**
 * Core types, AST definitions, capability contracts, diagnostics, and limits for Simon.
 */

import type {
  ExportedFnInfo,
  ExportedFnParamInfo,
  ExportedTypeInfo,
  FnBinding,
  LinkedModule,
  ModuleDependencyInfo,
  ModuleGraphMetrics,
  ModuleInterface,
  ModuleResolver,
  ModuleSource,
} from "./modules.js";

export type {
  ExportedFnInfo,
  ExportedFnParamInfo,
  ExportedTypeInfo,
  FnBinding,
  LinkedModule,
  ModuleDependencyInfo,
  ModuleGraphMetrics,
  ModuleInterface,
  ModuleResolver,
  ModuleSource,
};

export interface Span {
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly col: number;
  readonly moduleId?: string;
}

export interface VariantCtorSig {
  readonly tag: string;
  readonly fields: readonly { readonly name: string; readonly type: SimonType }[];
}

export type BuiltinTypeFamily = "Option" | "Outcome";
export type TypeId = string;

export type SimonType =
  | { readonly kind: "num" | "bool" | "text" | "unit" | "action" | "never" | "hole" }
  | { readonly kind: "list"; readonly item: SimonType }
  | { readonly kind: "record"; readonly fields: Readonly<Record<string, SimonType>> }
  | {
      readonly kind: "variant";
      readonly moduleId: string;
      readonly name: string;
      readonly family?: BuiltinTypeFamily;
      readonly typeArgs?: readonly SimonType[];
      readonly constructors: readonly VariantCtorSig[];
    };

export const TYPE_NUM: SimonType = { kind: "num" };
export const TYPE_BOOL: SimonType = { kind: "bool" };
export const TYPE_TEXT: SimonType = { kind: "text" };
export const TYPE_UNIT: SimonType = { kind: "unit" };
export const TYPE_ACTION: SimonType = { kind: "action" };
export const TYPE_NEVER: SimonType = { kind: "never" };
export const TYPE_HOLE: SimonType = { kind: "hole" };

export function typeList(item: SimonType): SimonType {
  return { kind: "list", item };
}

export function typeRecord(fields: Readonly<Record<string, SimonType>>): SimonType {
  return { kind: "record", fields };
}

export function typeVariant(
  moduleId: string,
  name: string,
  constructors: readonly VariantCtorSig[],
  typeArgs?: readonly SimonType[],
  family?: BuiltinTypeFamily
): SimonType {
  return {
    kind: "variant",
    moduleId,
    name,
    ...(family ? { family } : {}),
    ...(typeArgs && typeArgs.length > 0 ? { typeArgs } : {}),
    constructors,
  };
}

export function variantFamilyId(t: Extract<SimonType, { kind: "variant" }>): TypeId {
  return t.family ? `<builtin>:${t.family}` : `${t.moduleId}:${t.name}`;
}

export function canonicalTypeId(t: SimonType): TypeId {
  switch (t.kind) {
    case "list":
      return `list<${canonicalTypeId(t.item)}>`;
    case "record": {
      const entries = Object.keys(t.fields)
        .sort()
        .map((k) => `${k}:${canonicalTypeId(t.fields[k]!)}`);
      return `{${entries.join(",")}}`;
    }
    case "variant": {
      const fam = variantFamilyId(t);
      return t.typeArgs && t.typeArgs.length > 0
        ? `${fam}<${t.typeArgs.map(canonicalTypeId).join(",")}>`
        : fam;
    }
    default:
      return t.kind;
  }
}

export function isOptionType(t: SimonType): t is Extract<SimonType, { kind: "variant" }> {
  return t.kind === "variant" && t.family === "Option";
}

export function isOutcomeType(t: SimonType): t is Extract<SimonType, { kind: "variant" }> {
  return t.kind === "variant" && t.family === "Outcome";
}

export function typeToString(t: SimonType): string {
  switch (t.kind) {
    case "list":
      return `list<${typeToString(t.item)}>`;
    case "record": {
      const entries = Object.keys(t.fields)
        .sort()
        .map((k) => `${k}: ${typeToString(t.fields[k]!)}`);
      return `{ ${entries.join(", ")} }`;
    }
    case "variant":
      return t.typeArgs && t.typeArgs.length > 0
        ? `${t.name}<${t.typeArgs.map(typeToString).join(", ")}>`
        : t.name;
    default:
      return t.kind;
  }
}

export function containsTypeKind(t: SimonType, kind: SimonType["kind"]): boolean {
  if (t.kind === kind) return true;
  if (t.kind === "list") return containsTypeKind(t.item, kind);
  if (t.kind === "record") {
    return Object.values(t.fields).some((f) => containsTypeKind(f, kind));
  }
  if (t.kind === "variant") {
    if (t.typeArgs?.some((a) => containsTypeKind(a, kind))) return true;
    return t.constructors.some((c) => c.fields.some((f) => containsTypeKind(f.type, kind)));
  }
  return false;
}

export function isAssignable(from: SimonType, to: SimonType): boolean {
  if (from.kind === "never" || from.kind === "hole" || to.kind === "hole") return true;
  if (from.kind !== to.kind) return false;
  if (from.kind === "list" && to.kind === "list") {
    return isAssignable(from.item, to.item);
  }
  if (from.kind === "record" && to.kind === "record") {
    const fromKeys = Object.keys(from.fields);
    const toKeys = Object.keys(to.fields);
    if (fromKeys.length !== toKeys.length) return false;
    return toKeys.every((k) => k in from.fields && isAssignable(from.fields[k]!, to.fields[k]!));
  }
  if (from.kind === "variant" && to.kind === "variant") {
    if (from.family !== to.family || from.moduleId !== to.moduleId || from.name !== to.name) return false;
    const fa = from.typeArgs ?? [];
    const ta = to.typeArgs ?? [];
    if (fa.length !== ta.length) return false;
    return fa.every((a, i) => isAssignable(a, ta[i]!));
  }
  return true;
}

export function unifyTypes(a: SimonType, b: SimonType): SimonType | null {
  if (a.kind === "hole") return b;
  if (b.kind === "hole") return a;
  if (a.kind === "never") return b;
  if (b.kind === "never") return a;
  if (a.kind !== b.kind) return null;
  if (a.kind === "list" && b.kind === "list") {
    const inner = unifyTypes(a.item, b.item);
    return inner ? typeList(inner) : null;
  }
  if (a.kind === "record" && b.kind === "record") {
    const aKeys = Object.keys(a.fields);
    const bKeys = Object.keys(b.fields);
    if (aKeys.length !== bKeys.length) return null;
    const merged: Record<string, SimonType> = Object.create(null);
    for (const k of aKeys) {
      if (!(k in b.fields)) return null;
      const u = unifyTypes(a.fields[k]!, b.fields[k]!);
      if (!u) return null;
      merged[k] = u;
    }
    return typeRecord(merged);
  }
  if (a.kind === "variant" && b.kind === "variant") {
    if (a.family !== b.family || a.moduleId !== b.moduleId || a.name !== b.name) return null;
    const aa = a.typeArgs ?? [];
    const ba = b.typeArgs ?? [];
    if (aa.length !== ba.length) return null;
    if (aa.length === 0) return a;
    const unifiedArgs: SimonType[] = [];
    for (let i = 0; i < aa.length; i++) {
      const u = unifyTypes(aa[i]!, ba[i]!);
      if (!u) return null;
      unifiedArgs.push(u);
    }
    const ctors = a.constructors.map((c, ci) => ({
      tag: c.tag,
      fields: c.fields.map((f, fi) => ({
        name: f.name,
        type: unifyTypes(f.type, ba.length > 0 ? b.constructors[ci]!.fields[fi]!.type : f.type) ?? f.type,
      })),
    }));
    return typeVariant(a.moduleId, a.name, ctors, unifiedArgs, a.family);
  }
  return a;
}

export interface UnitValue {
  readonly __simon: "unit";
}

export const UNIT_VALUE: UnitValue = Object.freeze({ __simon: "unit" });

export interface ActionValue {
  readonly __simon: "action";
  readonly capability: string;
  readonly version: string;
  readonly effect: string;
  readonly args: readonly SimonValue[];
  readonly sourceSpan?: Span;
}

export interface VariantValue {
  readonly __simon: "variant";
  readonly type: string;
  readonly typeId?: TypeId;
  readonly tag: string;
  readonly fields: Readonly<Record<string, SimonValue>>;
}

export type SimonValue =
  | number
  | boolean
  | string
  | UnitValue
  | VariantValue
  | readonly SimonValue[]
  | { readonly [key: string]: SimonValue }
  | ActionValue;

// Descriptor-only own-data tag check: never invokes accessors and never reads
// inherited properties. Canonical unit/variant/action values carry an own
// enumerable data property `__simon`; raw wasm/JS getter tags are not tags.
function ownSimonTag(v: unknown): unknown {
  if (typeof v !== "object" || v === null) return undefined;
  const desc = Object.getOwnPropertyDescriptor(v, "__simon");
  return desc !== undefined && Object.prototype.hasOwnProperty.call(desc, "value") ? desc.value : undefined;
}

export function isUnitValue(v: unknown): v is UnitValue {
  return ownSimonTag(v) === "unit";
}

export function isVariantValue(v: unknown): v is VariantValue {
  return ownSimonTag(v) === "variant";
}

export function isActionValue(v: unknown): v is ActionValue {
  return ownSimonTag(v) === "action";
}

export const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "__simon"]);

export interface Limits {
  readonly maxSourceBytes: number;
  readonly maxNesting: number;
  readonly maxAstNodes: number;
  readonly maxFuel: number;
  readonly maxCallDepth: number;
  readonly maxListLength: number;
  readonly maxRecordFields: number;
  readonly maxStringLength: number;
  readonly maxAllocations: number;
  readonly maxActions: number;
  readonly maxActionPayloadBytes: number;
  readonly maxStateBytes: number;
  readonly maxDiagnostics: number;
  readonly maxModules: number;
  readonly maxModuleDepth: number;
  readonly maxTotalSourceBytes: number;
  readonly maxTotalAstNodes: number;
  readonly maxPatternWork: number;
  readonly maxSummaryWork: number;
  readonly maxSummaryBytes: number;
}

export const DEFAULT_LIMITS: Limits = Object.freeze({
  maxSourceBytes: 32_768,
  maxNesting: 32,
  maxAstNodes: 2_000,
  maxFuel: 50_000,
  maxCallDepth: 32,
  maxListLength: 2_000,
  maxRecordFields: 64,
  maxStringLength: 8_192,
  maxAllocations: 10_000,
  maxActions: 1_000,
  maxActionPayloadBytes: 65_536,
  maxStateBytes: 65_536,
  maxDiagnostics: 50,
  maxModules: 32,
  maxModuleDepth: 8,
  maxTotalSourceBytes: 131_072,
  maxTotalAstNodes: 8_000,
  maxPatternWork: 16_384,
  maxSummaryWork: 16_384,
  maxSummaryBytes: 262_144,
});

export interface CapabilityParam {
  readonly name: string;
  readonly type: SimonType;
  readonly min?: number;
  readonly max?: number;
  readonly integer?: boolean;
  readonly maxLength?: number;
  readonly format?: "hex_color";
  readonly enum?: readonly (string | number)[];
}

export interface CapabilityContract {
  readonly name: string;
  readonly version: string;
  readonly effect: string;
  readonly description: string;
  readonly parameters: readonly CapabilityParam[];
  readonly result: "action";
}

export interface CapabilityManifest {
  readonly capabilities: ReadonlyMap<string, CapabilityContract>;
}

export interface PureFnContext {
  readonly burnFuel: (amount?: number) => void;
  readonly alloc: (count?: number) => void;
  readonly limits: Limits;
}

export interface PureFnContract {
  readonly name: string;
  readonly library: string;
  readonly version: string;
  readonly params: readonly {
    readonly name: string;
    readonly type: SimonType;
    readonly defaultValue?: Expr;
    readonly hasDefault?: boolean;
  }[];
  readonly returnType: SimonType;
  readonly summary: string;
  readonly impl: (args: readonly SimonValue[], ctx: PureFnContext) => SimonValue;
}

export interface PureLibrary {
  readonly id: string;
  readonly version: string;
  readonly functions: readonly PureFnContract[];
}

export interface Context {
  readonly manifest: CapabilityManifest;
  readonly libraries?: readonly PureLibrary[];
  readonly moduleResolver?: ModuleResolver;
  readonly limits?: Partial<Limits>;
}

// --- AST ---

export type TypeExpr =
  | { readonly id: number; readonly kind: "NamedType"; readonly name: string; readonly span: Span }
  | { readonly id: number; readonly kind: "ListType"; readonly item: TypeExpr; readonly span: Span }
  | { readonly id: number; readonly kind: "GenericType"; readonly name: string; readonly args: readonly TypeExpr[]; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "RecordType";
      readonly fields: readonly { readonly name: string; readonly typeExpr: TypeExpr; readonly span: Span }[];
      readonly span: Span;
    };

export type Pattern =
  | { readonly id: number; readonly kind: "WildcardPat"; readonly span: Span }
  | { readonly id: number; readonly kind: "IdentPat"; readonly name: string; readonly span: Span }
  | { readonly id: number; readonly kind: "LitPat"; readonly value: number | boolean | string; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "RecordPat";
      readonly fields: readonly { readonly name: string; readonly pattern: Pattern; readonly shorthand?: boolean; readonly span: Span }[];
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "VariantPat";
      readonly qualifier?: string;
      readonly tag: string;
      readonly fields: readonly { readonly name: string; readonly pattern: Pattern; readonly shorthand?: boolean; readonly span: Span }[];
      readonly positional?: Pattern;
      readonly span: Span;
    };

export interface MatchArm {
  readonly id: number;
  readonly pattern: Pattern;
  readonly body: BlockExpr;
  readonly exprBody?: boolean;
  readonly span: Span;
}

export interface VariantCtorDecl {
  readonly id: number;
  readonly tag: string;
  readonly fields: readonly { readonly name: string; readonly typeExpr: TypeExpr; readonly span: Span }[];
  readonly span: Span;
}

export interface VariantDecl {
  readonly id: number;
  readonly name: string;
  readonly constructors: readonly VariantCtorDecl[];
  readonly exported?: boolean;
  readonly span: Span;
}

export interface NamedArg {
  readonly name: string;
  readonly value: Expr;
  readonly span: Span;
}

export interface ResolvedCallPlan {
  readonly bindings: readonly (
    | { readonly kind: "pipe_lhs" }
    | { readonly kind: "pos"; readonly index: number }
    | { readonly kind: "named"; readonly index: number }
    | { readonly kind: "default" }
  )[];
}

export interface Param {
  readonly id: number;
  readonly name: string;
  readonly typeExpr: TypeExpr;
  readonly defaultValue?: Expr;
  readonly span: Span;
}

export interface LetStmt {
  readonly id: number;
  readonly name: string;
  readonly pattern?: Extract<Pattern, { kind: "RecordPat" }>;
  readonly value: Expr;
  readonly span: Span;
}

export interface BlockExpr {
  readonly id: number;
  readonly lets: readonly LetStmt[];
  readonly result: Expr;
  readonly span: Span;
}

export type UnaryOp = "-" | "!";
export type BinaryOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "%"
  | "++"
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">="
  | "&&"
  | "||";

export type Expr =
  | { readonly id: number; readonly kind: "NumLit"; readonly value: number; readonly span: Span }
  | { readonly id: number; readonly kind: "RatLit"; readonly num: number; readonly den: number; readonly raw: string; readonly span: Span }
  | { readonly id: number; readonly kind: "BoolLit"; readonly value: boolean; readonly span: Span }
  | { readonly id: number; readonly kind: "TextLit"; readonly value: string; readonly span: Span }
  | { readonly id: number; readonly kind: "UnitLit"; readonly span: Span }
  | { readonly id: number; readonly kind: "Ident"; readonly name: string; readonly span: Span }
  | { readonly id: number; readonly kind: "HoleExpr"; readonly name: string; readonly span: Span }
  | { readonly id: number; readonly kind: "ListLit"; readonly items: readonly Expr[]; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "RecordLit";
      readonly fields: readonly { readonly name: string; readonly value: Expr; readonly shorthand?: boolean; readonly span: Span }[];
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "RecordUpdateExpr";
      readonly base: { readonly id: number; readonly kind: "Ident"; readonly name: string; readonly span: Span };
      readonly fields: readonly { readonly name: string; readonly value: Expr; readonly shorthand?: boolean; readonly span: Span }[];
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "PipeExpr";
      readonly left: Expr;
      readonly target: Expr;
      readonly span: Span;
    }
  | { readonly id: number; readonly kind: "FieldAccess"; readonly target: Expr; readonly field: string; readonly span: Span }
  | { readonly id: number; readonly kind: "UnaryExpr"; readonly op: UnaryOp; readonly operand: Expr; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "BinaryExpr";
      readonly op: BinaryOp;
      readonly left: Expr;
      readonly right: Expr;
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "IfExpr";
      readonly cond: Expr;
      readonly thenBranch: BlockExpr;
      readonly elseBranch: BlockExpr;
      readonly span: Span;
    }
  | { readonly id: number; readonly kind: "RangeExpr"; readonly start: Expr; readonly end: Expr; readonly span: Span }
  | { readonly id: number; readonly kind: "TimedExpr"; readonly value: Expr; readonly duration: Expr; readonly span: Span }
  | { readonly id: number; readonly kind: "CallExpr"; readonly callee: string; readonly args: readonly Expr[]; readonly namedArgs?: readonly NamedArg[]; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "CapCallExpr";
      readonly capability: string;
      readonly args: readonly Expr[];
      readonly namedArgs?: readonly NamedArg[];
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "VariantCtorExpr";
      readonly qualifier?: string;
      readonly tag: string;
      readonly fields: readonly { readonly name: string; readonly value: Expr; readonly shorthand?: boolean; readonly span: Span }[];
      readonly span: Span;
    }
  | {
      readonly id: number;
      readonly kind: "MatchExpr";
      readonly scrutinee: Expr;
      readonly arms: readonly MatchArm[];
      readonly span: Span;
    };

export interface ModuleDecl {
  readonly id: number;
  readonly moduleId: string;
  readonly version?: string;
  readonly span: Span;
}

export interface ImportItem {
  readonly id: number;
  readonly name: string;
  readonly alias?: string;
  readonly span: Span;
}

export interface ImportDecl {
  readonly id: number;
  readonly moduleId: string;
  readonly hashPin?: string;
  readonly alias?: string;
  readonly items?: readonly ImportItem[];
  readonly span: Span;
}

export interface TypeAliasDecl {
  readonly id: number;
  readonly name: string;
  readonly typeExpr: TypeExpr;
  readonly exported?: boolean;
  readonly span: Span;
}

export interface FnDecl {
  readonly id: number;
  readonly name: string;
  readonly params: readonly Param[];
  readonly returnType: TypeExpr;
  readonly body: BlockExpr;
  readonly exprBody?: boolean;
  readonly exported?: boolean;
  readonly span: Span;
}

export interface HandlerDecl {
  readonly id: number;
  readonly event: string;
  readonly params: readonly Param[];
  readonly returnType: TypeExpr;
  readonly body: BlockExpr;
  readonly exprBody?: boolean;
  readonly span: Span;
}

export interface Program {
  readonly moduleDecl?: ModuleDecl;
  readonly imports?: readonly ImportDecl[];
  readonly typeAliases: readonly TypeAliasDecl[];
  readonly variants?: readonly VariantDecl[];
  readonly functions: readonly FnDecl[];
  readonly handlers: readonly HandlerDecl[];
  readonly nodeCount: number;
}

// --- Diagnostics & Checked Program ---

export interface ScopeBinding {
  readonly name: string;
  readonly type: string;
}

export interface Diagnostic {
  readonly code: string;
  readonly severity: "error";
  readonly message: string;
  readonly span: Span;
  readonly moduleId?: string;
  readonly expected?: string;
  readonly found?: string;
  readonly scope?: readonly ScopeBinding[];
  readonly suggestions?: readonly string[];
}

export interface HoleInfo {
  readonly nodeId: number;
  readonly name: string;
  readonly span: Span;
  readonly expectedType: string;
  readonly scope: readonly ScopeBinding[];
}

export interface CheckedFnSig {
  readonly name: string;
  readonly moduleId?: string;
  readonly exported?: boolean;
  readonly params: readonly {
    readonly name: string;
    readonly type: SimonType;
    readonly defaultValue?: Expr;
    readonly hasDefault?: boolean;
  }[];
  readonly returnType: SimonType;
  readonly decl: FnDecl;
}

export interface CheckedHandlerSig {
  readonly event: string;
  readonly mode: "stateless" | "event_transition" | "stateful";
  readonly stateType: SimonType | null;
  readonly eventType: SimonType | null;
  readonly returnType: SimonType;
  readonly decl: HandlerDecl;
}

export interface NodeMeta {
  readonly nodeId: number;
  readonly kind: string;
  readonly span: Span;
  readonly type: SimonType;
  readonly scope: readonly ScopeBinding[];
}

export interface RequiredCapability {
  readonly name: string;
  readonly effect: string;
  readonly spans: readonly Span[];
}

export interface ResolvedCtorMeta {
  readonly typeName: string;
  readonly typeId: TypeId;
  readonly tag: string;
  readonly singleField?: string;
}

export type CostBoundKind = "EXACT" | "CONSERVATIVE" | "UNKNOWN";
export type CostClass = "constant_shape" | "input_dependent" | "unknown";
export type FailureBehavior = "PROVEN_TOTAL" | "MAY_FAIL" | "UNKNOWN";
export type SummaryStatus = "complete" | "invalid_program" | "budget_exhausted" | "unavailable";

export interface FunctionParamSummary {
  readonly name: string;
  readonly typeId: TypeId;
  readonly hasDefault: boolean;
}

export interface FunctionSummary {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly exported: boolean;
  readonly analysisStatus: SummaryStatus;
  readonly params: readonly FunctionParamSummary[];
  readonly returnTypeId: TypeId;
  readonly directDependencies: readonly string[];
  readonly transitiveDependencies: readonly string[];
  readonly pureLibraryDependencies: readonly string[];
  readonly capabilities: readonly string[];
  readonly pure: boolean;
  readonly deterministic: boolean;
  readonly constructsActions: boolean;
  readonly failureBehavior: FailureBehavior;
  readonly mayFail: boolean;
  readonly failureReasons: readonly string[];
  readonly resourceExhaustionPossible: boolean;
  readonly costBound: CostBoundKind;
  readonly costClass: CostClass;
  readonly hasTrustworthyCostInfo: boolean;
  readonly hasTrustworthyDependencyIdentity: boolean;
  readonly cacheEligible: boolean;
  readonly valueReuseEligible: boolean;
  readonly parallelEligible: boolean;
  readonly semanticDigest: string | null;
}

export interface CheckedProgram {
  readonly status: "valid" | "incomplete" | "invalid";
  readonly revision: string;
  readonly source: string;
  readonly syntax: "canonical" | "compact";
  readonly moduleId?: string;
  readonly ast: Program | null;
  readonly diagnostics: readonly Diagnostic[];
  readonly holes: readonly HoleInfo[];
  readonly functions: ReadonlyMap<string, CheckedFnSig>;
  readonly handlers: ReadonlyMap<string, CheckedHandlerSig>;
  readonly requiredCapabilities: readonly RequiredCapability[];
  readonly nodeMap: ReadonlyMap<number, NodeMeta>;
  readonly manifest: CapabilityManifest;
  readonly pureFunctions: ReadonlyMap<string, PureFnContract>;
  readonly libraryIds: readonly string[];
  readonly limits: Limits;
  readonly linkedModules?: ReadonlyMap<string, LinkedModule>;
  readonly moduleOrder?: readonly string[];
  readonly moduleGraphMetrics?: ModuleGraphMetrics;
  readonly resolvedCtors?: ReadonlyMap<number, ResolvedCtorMeta>;
  readonly resolvedCalls?: ReadonlyMap<number, ResolvedCallPlan>;
  readonly functionSummaries?: ReadonlyMap<string, FunctionSummary>;
  readonly summaryAvailability?: "available" | "unavailable";
}

// --- Planning & Resource Metrics ---

export interface ResourceMetrics {
  readonly fuelUsed: number;
  readonly fuelLimit: number;
  readonly allocationsUsed: number;
  readonly allocationsLimit: number;
  readonly maxCallDepthReached: number;
  readonly actionCount: number;
}

export interface PlannedAction {
  readonly index: number;
  readonly capability: string;
  readonly version: string;
  readonly effect: string;
  readonly args: readonly unknown[];
}

export type PlanResult =
  | {
      readonly ok: true;
      readonly revision: string;
      readonly event: string;
      readonly state: unknown;
      readonly actions: readonly PlannedAction[];
      readonly actionSpans?: readonly (Span | null)[];
      readonly metrics: ResourceMetrics;
    }
  | {
      readonly ok: false;
      readonly error: { readonly code: string; readonly message: string; readonly span?: Span };
      readonly metrics: ResourceMetrics;
    };

export interface PlanCallMetricsSnapshot {
  readonly fuelUsed: number;
  readonly allocationsUsed: number;
  readonly maxCallDepthReached: number;
}

export interface PlanCallHeadroom {
  readonly fuelRemaining: number;
  readonly allocationsRemaining: number;
  readonly callDepthRemaining: number;
}

export interface PlanComputeBeforeResult {
  readonly hit: boolean;
  readonly value?: SimonValue;
  readonly fuelUsed?: number;
  readonly allocationsUsed?: number;
  readonly maxCallDepthReached?: number;
}

export interface PlanComputeHook {
  beforeCall(
    sig: CheckedFnSig,
    args: readonly SimonValue[],
    summary: FunctionSummary | undefined,
    limits: Limits,
    headroom: PlanCallHeadroom
  ): PlanComputeBeforeResult | null | undefined;
  afterCall(
    sig: CheckedFnSig,
    args: readonly SimonValue[],
    summary: FunctionSummary | undefined,
    limits: Limits,
    result: SimonValue,
    delta: PlanCallMetricsSnapshot
  ): void;
}

export interface PlanOptions {
  readonly signal?: AbortSignal;
  readonly computeHook?: PlanComputeHook;
}
