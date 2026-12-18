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

export type SimonType =
  | { readonly kind: "num" | "bool" | "text" | "unit" | "action" | "never" | "hole" }
  | { readonly kind: "list"; readonly item: SimonType }
  | { readonly kind: "record"; readonly fields: Readonly<Record<string, SimonType>> };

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

export type SimonValue =
  | number
  | boolean
  | string
  | UnitValue
  | readonly SimonValue[]
  | { readonly [key: string]: SimonValue }
  | ActionValue;

export function isUnitValue(v: unknown): v is UnitValue {
  return typeof v === "object" && v !== null && (v as UnitValue).__simon === "unit";
}

export function isActionValue(v: unknown): v is ActionValue {
  return typeof v === "object" && v !== null && (v as ActionValue).__simon === "action";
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
  readonly params: readonly { readonly name: string; readonly type: SimonType }[];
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
  | {
      readonly id: number;
      readonly kind: "RecordType";
      readonly fields: readonly { readonly name: string; readonly typeExpr: TypeExpr; readonly span: Span }[];
      readonly span: Span;
    };

export interface Param {
  readonly id: number;
  readonly name: string;
  readonly typeExpr: TypeExpr;
  readonly span: Span;
}

export interface LetStmt {
  readonly id: number;
  readonly name: string;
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
  | { readonly id: number; readonly kind: "CallExpr"; readonly callee: string; readonly args: readonly Expr[]; readonly span: Span }
  | {
      readonly id: number;
      readonly kind: "CapCallExpr";
      readonly capability: string;
      readonly args: readonly Expr[];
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
  readonly params: readonly { readonly name: string; readonly type: SimonType }[];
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
