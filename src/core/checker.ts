import { ResourceBudget } from "./budget.js";
import { BUILTIN_MAP, BuiltinSpec } from "./builtins.js";
import { hasValidUniqueParamNames } from "./callables.js";
import type { SummaryComputationInput } from "./summary.js";
import { validateScalarConstraint, utf8ByteLength } from "./data.js";
import {
  createExhaustivenessBudget,
  ExhaustivenessBudget,
  findMissingWitness,
  formatWitness,
  isPatternUseful,
  PatCell,
  WILD_CELL,
} from "./exhaustiveness.js";
import { sha256Hex } from "./hash.js";
import { formatExpr } from "./format.js";
import {
  ExportedFnInfo,
  ExportedTypeInfo,
  FnBinding,
  LinkedModule,
  ModuleDependencyInfo,
  ModuleGraphMetrics,
  ModuleInterface,
} from "./modules.js";
import { parse } from "./parser.js";
import {
  BlockExpr,
  CheckedFnSig,
  CheckedHandlerSig,
  CheckedProgram,
  containsTypeKind,
  Context,
  DEFAULT_LIMITS,
  Diagnostic,
  Expr,
  FORBIDDEN_KEYS,
  FunctionSummary,
  HoleInfo,
  isAssignable,
  Limits,
  NamedArg,
  NodeMeta,
  Pattern,
  Program,
  PureFnContract,
  RequiredCapability,
  ResolvedCallPlan,
  ResolvedCtorMeta,
  ScopeBinding,
  SimonType,
  Span,
  TYPE_ACTION,
  TYPE_BOOL,
  TYPE_HOLE,
  TYPE_NEVER,
  TYPE_NUM,
  TYPE_TEXT,
  TYPE_UNIT,
  TypeExpr,
  isOptionType,
  isOutcomeType,
  typeList,
  typeRecord,
  typeToString,
  typeVariant,
  unifyTypes,
  variantFamilyId,
  VariantCtorSig,
  VariantDecl,
} from "./types.js";

const VALID_CHECKED_PROGRAMS = new WeakSet<CheckedProgram>();

export function isCheckedProgramAuthentic(cp: CheckedProgram): boolean {
  return VALID_CHECKED_PROGRAMS.has(cp);
}

// Score short names only. Three rolling rows count adjacent swaps
// as one edit without allocating a matrix for every candidate.
function typoDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let older: number[] = [], row: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1,
        prev[j - 1]! + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j]!, older[j - 2]! + 1);
      }
    }
    [older, prev, row] = [prev, row, older];
  }
  return prev[b.length]!;
}

function closestNames(target: string, candidates: Iterable<string>): string[] {
  if (target.length > 128) return [];
  const limit = Math.min(3, Math.max(1, Math.floor(target.length / 2)));
  const scored: { name: string; d: number }[] = [];
  for (const name of new Set(candidates)) {
    if (Math.abs(target.length - name.length) > limit) continue;
    const d = typoDistance(target, name);
    if (d <= limit) scored.push({ name, d });
  }
  scored.sort((a, b) => a.d - b.d || (a.name < b.name ? -1 : 1));
  return scored.slice(0, 3).map((s) => s.name);
}

const PRIMITIVE_TYPES: Readonly<Record<string, SimonType>> = {
  num: TYPE_NUM,
  bool: TYPE_BOOL,
  text: TYPE_TEXT,
  unit: TYPE_UNIT,
  action: TYPE_ACTION,
};

type VariantSimonType = Extract<SimonType, { kind: "variant" }>;

function makeOptionType(item: SimonType): VariantSimonType {
  return typeVariant(
    "<builtin>",
    "Option",
    [
      { tag: "Some", fields: [{ name: "value", type: item }] },
      { tag: "None", fields: [] },
    ],
    [item],
    "Option"
  ) as VariantSimonType;
}

function makeOutcomeType(item: SimonType): VariantSimonType {
  return typeVariant(
    "<builtin>",
    "Outcome",
    [
      { tag: "Ok", fields: [{ name: "value", type: item }] },
      { tag: "Err", fields: [{ name: "message", type: TYPE_TEXT }] },
    ],
    [item],
    "Outcome"
  ) as VariantSimonType;
}

function makeInvalidResult(
  revision: string,
  source: string,
  syntax: "canonical" | "compact",
  diagnostics: readonly Diagnostic[],
  context: Context,
  limits: Limits,
  moduleId?: string
): CheckedProgram {
  const cp: CheckedProgram = Object.freeze({
    status: "invalid",
    revision,
    source,
    syntax,
    ...(moduleId !== undefined ? { moduleId } : {}),
    ast: null,
    diagnostics: Object.freeze(diagnostics.slice(0, limits.maxDiagnostics)),
    holes: Object.freeze([]),
    functions: new Map(),
    handlers: new Map(),
    requiredCapabilities: Object.freeze([]),
    nodeMap: new Map(),
    manifest: context.manifest,
    pureFunctions: new Map(),
    libraryIds: Object.freeze([]),
    limits,
    summaryAvailability: "unavailable",
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}

const MAX_CAPABILITY_PROVENANCE_SPANS = 1024;

function spanKey(s: Span): string {
  return `${s.moduleId ?? ""}:${s.start}:${s.end}:${s.line}:${s.col}`;
}

function compareSpans(a: Span, b: Span): number {
  return (
    (a.moduleId ?? "").localeCompare(b.moduleId ?? "") ||
    a.start - b.start ||
    a.end - b.end ||
    a.line - b.line ||
    a.col - b.col
  );
}

export type SummaryAnalyzerFn = (input: SummaryComputationInput) => ReadonlyMap<string, FunctionSummary>;

export function checkCore(
  source: string,
  context: Context,
  summaryAnalyzer?: SummaryAnalyzerFn
): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  if (source.length > limits.maxSourceBytes * 3 || utf8ByteLength(source) > limits.maxSourceBytes) {
    const byteLen = source.length > limits.maxSourceBytes * 3 ? source.length : utf8ByteLength(source);
    return makeInvalidResult(
      "sha256:oversized",
      "",
      "canonical",
      [
        {
          code: "SOURCE_TOO_LARGE",
          severity: "error",
          message: `Source size (${byteLen} bytes) exceeds maxSourceBytes (${limits.maxSourceBytes})`,
          span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 },
          suggestions: ["Reduce source size below limits.maxSourceBytes or split into smaller modules"],
        },
      ],
      context,
      limits
    );
  }
  const parsed = parse(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return makeInvalidResult(revision, source, "canonical", parsed.diagnostics, context, limits);
  }
  return checkAstCore(parsed.ast, source, "canonical", context, revision, summaryAnalyzer);
}

export function check(source: string, context: Context): CheckedProgram {
  return checkCore(source, context);
}

const TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });

function extractStaticInt(e: Expr | undefined): number | null {
  if (!e) return null;
  if (e.kind === "NumLit") return e.value;
  if (e.kind === "UnaryExpr" && e.op === "-" && e.operand.kind === "NumLit") return -e.operand.value;
  return null;
}

function extractStaticRat(e: Expr | undefined): { n: number; d: number } | null {
  if (!e) return null;
  if (e.kind === "RatLit") return { n: e.num, d: e.den };
  if (e.kind === "CallExpr" && e.callee === "rat" && e.args.length === 2) {
    const n = extractStaticInt(e.args[0]);
    const d = extractStaticInt(e.args[1]);
    if (n !== null && d !== null) return { n, d };
  }
  return null;
}

interface SingleModuleCheckResult {
  readonly diagnostics: Diagnostic[];
  readonly holes: HoleInfo[];
  readonly functions: Map<string, CheckedFnSig>;
  readonly handlers: Map<string, CheckedHandlerSig>;
  readonly requiredCapabilities: RequiredCapability[];
  readonly nodeMap: Map<number, NodeMeta>;
  readonly resolvedCtors: Map<number, ResolvedCtorMeta>;
  readonly resolvedCalls: Map<number, ResolvedCallPlan>;
  readonly functionSummaries?: ReadonlyMap<string, FunctionSummary>;
  readonly linkedModule?: LinkedModule;
}

function registerPureLibraries(
  context: Context,
  limits: Limits
): {
  readonly pureFunctions: Map<string, PureFnContract>;
  readonly libraryIds: string[];
  readonly diagnostics: Diagnostic[];
} {
  const pureFunctions = new Map<string, PureFnContract>();
  const libraryIds: string[] = [];
  const diagnostics: Diagnostic[] = [];
  const zeroSpan: Span = { start: 0, end: 0, line: 1, col: 1 };
  const err = (code: string, message: string) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span: zeroSpan });
    }
  };
  for (const lib of context.libraries ?? []) {
    libraryIds.push(`${lib.id}@${lib.version}`);
    for (const fn of lib.functions) {
      if (pureFunctions.has(fn.name)) {
        err("DUPLICATE_PURE_FN", `Duplicate pure library function '${fn.name}'`);
      } else if (context.manifest.capabilities.has(fn.name)) {
        err("CAPABILITY_LIBRARY_COLLISION", `Pure library function '${fn.name}' collides with host capability`);
      } else if (containsTypeKind(fn.returnType, "action") || fn.params.some((p) => containsTypeKind(p.type, "action"))) {
        err("ACTION_NOT_ALLOWED_IN_PURE_LIB", `Pure library function '${fn.name}' cannot accept or return action values`);
      } else {
        pureFunctions.set(fn.name, fn);
      }
    }
  }
  return { pureFunctions, libraryIds, diagnostics };
}

function checkSingleModule(params: {
  readonly ast: Program;
  readonly source: string;
  readonly sourceDigest: string;
  readonly context: Context;
  readonly limits: Limits;
  readonly pureFunctions: ReadonlyMap<string, PureFnContract>;
  readonly moduleId?: string;
  readonly version?: string;
  readonly summary?: string;
  readonly domains?: readonly string[];
  readonly linkedDeps: ReadonlyMap<string, LinkedModule>;
  readonly depInfos: readonly ModuleDependencyInfo[];
  readonly buildLinkedModule: boolean;
  readonly patternBudget?: ExhaustivenessBudget;
  readonly summaryBudget?: ResourceBudget;
  readonly summaryAnalyzer?: SummaryAnalyzerFn;
  readonly hasExternalErrors?: boolean;
}): SingleModuleCheckResult {
  const { ast, source, sourceDigest, context, limits, pureFunctions, moduleId, linkedDeps, depInfos, buildLinkedModule } = params;
  const patternBudget = params.patternBudget ?? createExhaustivenessBudget(limits.maxPatternWork);
  const summaryBudget = params.summaryBudget ?? new ResourceBudget("summary", { work: limits.maxSummaryWork, bytes: limits.maxSummaryBytes });
  const diagnostics: Diagnostic[] = [];
  const holes: HoleInfo[] = [];
  const nodeMap = new Map<number, NodeMeta>();
  const resolvedCtors = new Map<number, ResolvedCtorMeta>();
  const resolvedCalls = new Map<number, ResolvedCallPlan>();
  const fnDirectCaps = new Map<string, Set<string>>();
  type DefaultEffectCheck = {
    readonly fnName: string;
    readonly paramName: string;
    readonly span: Span;
    readonly directCaps: Set<string>;
    readonly calledLocalFns: Set<string>;
  };
  const defaultChecks: DefaultEffectCheck[] = [];
  let activeDefault: DefaultEffectCheck | null = null;
  const capSpans = new Map<string, { effect: string; spans: Span[]; seen: Set<string> }>();
  let totalCapSpans = 0;
  let provenanceLimitReported = false;
  const callEdges = new Map<string, Set<string>>();
  let currentFnName: string | null = null;

  const tagSpan = (s: Span): Span => (moduleId && !s.moduleId ? { ...s, moduleId } : s);
  const err = (
    code: string,
    message: string,
    span: Span,
    extra?: { expected?: string; found?: string; scope?: readonly ScopeBinding[]; suggestions?: readonly string[] }
  ) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      const tagged = tagSpan(span);
      diagnostics.push({
        code,
        severity: "error",
        message,
        span: tagged,
        ...(moduleId ? { moduleId } : {}),
        ...extra,
      });
    }
  };

  // 0. Bind imports
  const importedNamespaces = new Map<string, LinkedModule>();
  const importedTypes = new Map<string, { readonly type: SimonType; readonly fromModuleId: string }>();
  const importedFns = new Map<string, { readonly moduleId: string; readonly fnName: string; readonly sig: CheckedFnSig }>();
  const fnBindings = new Map<string, FnBinding>();

  for (const imp of ast.imports ?? []) {
    const dep = linkedDeps.get(imp.moduleId);
    if (!dep) continue;
    const ns = imp.alias ?? (!imp.items ? imp.moduleId.split(".").pop()! : undefined);
    if (ns) {
      if (importedNamespaces.has(ns)) {
        err("IMPORT_ALIAS_COLLISION", `Duplicate import namespace '${ns}'`, imp.span);
      } else {
        importedNamespaces.set(ns, dep);
      }
    }
    if (imp.items) {
      for (const item of imp.items) {
        const localName = item.alias ?? item.name;
        if (BUILTIN_MAP.has(localName) || FORBIDDEN_KEYS.has(localName)) {
          err("IMPORT_SYMBOL_COLLISION", `Imported name '${localName}' collides with built-in or reserved name`, item.span);
          continue;
        }
        const expType = dep.interface.exportedTypes.get(item.name);
        const expFn = dep.interface.exportedFunctions.get(item.name);
        if (expType) {
          if (localName in PRIMITIVE_TYPES || localName === "list" || importedTypes.has(localName)) {
            err("IMPORT_SYMBOL_COLLISION", `Imported type '${localName}' collides with existing type`, item.span);
          } else {
            importedTypes.set(localName, { type: expType.type, fromModuleId: dep.moduleId });
          }
        } else if (expFn) {
          if (importedFns.has(localName)) {
            err("IMPORT_SYMBOL_COLLISION", `Imported function '${localName}' collides with existing import`, item.span);
          } else {
            const sig = dep.functions.get(item.name)!;
            importedFns.set(localName, { moduleId: dep.moduleId, fnName: item.name, sig });
            fnBindings.set(localName, { moduleId: dep.moduleId, fnName: item.name });
          }
        } else if (dep.privateTypeNames.has(item.name) || dep.privateFnNames.has(item.name)) {
          err("PRIVATE_SYMBOL", `Symbol '${item.name}' in module '${dep.moduleId}' is private`, item.span);
        } else {
          err("UNKNOWN_EXPORT", `Module '${dep.moduleId}' has no exported symbol '${item.name}'`, item.span, {
            suggestions: closestNames(item.name, [
              ...dep.interface.exportedTypes.keys(),
              ...dep.interface.exportedFunctions.keys(),
            ]),
          });
        }
      }
    }
  }

  const recordCapSpan = (name: string, effect: string, span: Span): void => {
    const tagged = span.moduleId ? span : tagSpan(span);
    const key = spanKey(tagged);
    let entry = capSpans.get(name);
    if (!entry) {
      entry = { effect, spans: [], seen: new Set<string>() };
      capSpans.set(name, entry);
    }
    if (entry.seen.has(key)) return;
    if (totalCapSpans >= MAX_CAPABILITY_PROVENANCE_SPANS) {
      if (!provenanceLimitReported) {
        provenanceLimitReported = true;
        err(
          "PROVENANCE_LIMIT_EXCEEDED",
          `Capability provenance count exceeds bound (${MAX_CAPABILITY_PROVENANCE_SPANS})`,
          tagged,
          { suggestions: ["Consolidate repeated capability call sites into shared helper functions"] }
        );
      }
      return;
    }
    entry.seen.add(key);
    entry.spans.push(tagged);
    totalCapSpans += 1;
  };

  // Propagate transitive required capabilities from imported modules (deduplicated & bounded)
  for (const dep of linkedDeps.values()) {
    for (const rc of dep.requiredCapabilities) {
      for (const s of rc.spans) {
        recordCapSpan(rc.name, rc.effect, s);
      }
    }
  }

  // 1. Resolve type aliases and variant declarations (with cycle and depth guards)
  const aliasDecls = new Map<string, TypeExpr>();
  const variantDecls = new Map<string, VariantDecl>();
  const exportedTypeNames = new Set<string>();
  const privateTypeNames = new Set<string>();
  for (const ta of ast.typeAliases) {
    if (ta.name in PRIMITIVE_TYPES || ta.name === "list" || ta.name === "Option" || ta.name === "Outcome" || FORBIDDEN_KEYS.has(ta.name)) {
      err("RESERVED_TYPE_NAME", `Cannot redefine type '${ta.name}'`, ta.span);
    } else if (aliasDecls.has(ta.name) || variantDecls.has(ta.name)) {
      err("DUPLICATE_TYPE", `Duplicate type '${ta.name}'`, ta.span);
    } else if (importedTypes.has(ta.name)) {
      err("IMPORT_SYMBOL_COLLISION", `Type alias '${ta.name}' collides with imported type`, ta.span);
    } else {
      aliasDecls.set(ta.name, ta.typeExpr);
      if (ta.exported) exportedTypeNames.add(ta.name);
      else privateTypeNames.add(ta.name);
    }
  }
  for (const vd of ast.variants ?? []) {
    if (vd.name in PRIMITIVE_TYPES || vd.name === "list" || vd.name === "Option" || vd.name === "Outcome" || FORBIDDEN_KEYS.has(vd.name)) {
      err("RESERVED_TYPE_NAME", `Cannot redefine type '${vd.name}'`, vd.span);
    } else if (aliasDecls.has(vd.name) || variantDecls.has(vd.name)) {
      err("DUPLICATE_TYPE", `Duplicate type '${vd.name}'`, vd.span);
    } else if (importedTypes.has(vd.name)) {
      err("IMPORT_SYMBOL_COLLISION", `Variant type '${vd.name}' collides with imported type`, vd.span);
    } else {
      variantDecls.set(vd.name, vd);
      if (vd.exported) exportedTypeNames.add(vd.name);
      else privateTypeNames.add(vd.name);
    }
  }

  const resolvedAliases = new Map<string, SimonType>();
  const resolvedVariants = new Map<string, VariantSimonType>();
  const resolving = new Set<string>();
  const visibleVariants: VariantSimonType[] = [];

  for (const it of importedTypes.values()) {
    if (it.type.kind === "variant") visibleVariants.push(it.type);
  }
  for (const dep of linkedDeps.values()) {
    for (const exp of dep.interface.exportedTypes.values()) {
      const expT = exp.type;
      if (exp.kind === "variant" && expT.kind === "variant") {
        if (!visibleVariants.some((v) => v.moduleId === expT.moduleId && v.name === expT.name)) {
          visibleVariants.push(expT);
        }
      }
    }
  }

  const resolveVariantDecl = (vd: VariantDecl, depth = 0): VariantSimonType => {
    const cached = resolvedVariants.get(vd.name);
    if (cached) return cached;
    if (resolving.has(vd.name)) {
      err("RECURSIVE_VARIANT_TYPE", `Recursive variant type '${vd.name}' is not supported`, vd.span, {
        suggestions: ["Use list<T> or non-recursive record/variant structures"],
      });
      return typeVariant(moduleId ?? "<main>", vd.name, []) as VariantSimonType;
    }
    resolving.add(vd.name);
    const ctors: VariantCtorSig[] = vd.constructors.map((c) => ({
      tag: c.tag,
      fields: c.fields.map((f) => ({ name: f.name, type: resolveType(f.typeExpr, depth + 1) })),
    }));
    resolving.delete(vd.name);
    const vt = typeVariant(moduleId ?? "<main>", vd.name, ctors) as VariantSimonType;
    resolvedVariants.set(vd.name, vt);
    visibleVariants.push(vt);
    return vt;
  };

  const resolveType = (te: TypeExpr, depth = 0): SimonType => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Type nesting exceeds maxNesting (${limits.maxNesting})`, te.span);
      return TYPE_HOLE;
    }
    switch (te.kind) {
      case "NamedType": {
        if (te.name.includes(".")) {
          const dotIdx = te.name.indexOf(".");
          const ns = te.name.slice(0, dotIdx);
          const typeName = te.name.slice(dotIdx + 1);
          const dep = importedNamespaces.get(ns);
          if (!dep) {
            err("UNKNOWN_NAMESPACE", `Unknown module namespace '${ns}'`, te.span, {
              suggestions: closestNames(ns, importedNamespaces.keys()),
            });
            return TYPE_HOLE;
          }
          const exp = dep.interface.exportedTypes.get(typeName);
          if (exp) return exp.type;
          if (dep.privateTypeNames.has(typeName)) {
            err("PRIVATE_SYMBOL", `Type '${typeName}' in module '${dep.moduleId}' is private`, te.span);
          } else {
            err("UNKNOWN_EXPORT", `Module '${dep.moduleId}' has no exported type '${typeName}'`, te.span, {
              suggestions: closestNames(typeName, dep.interface.exportedTypes.keys()),
            });
          }
          return TYPE_HOLE;
        }
        if (te.name in PRIMITIVE_TYPES) return PRIMITIVE_TYPES[te.name]!;
        if (te.name === "Option" || te.name === "Outcome") {
          err("TYPE_ARITY_MISMATCH", `Built-in type '${te.name}' requires 1 type argument, e.g. ${te.name}<num>`, te.span, {
            suggestions: [`Write ${te.name}<T>`],
          });
          return TYPE_HOLE;
        }
        if (importedTypes.has(te.name)) return importedTypes.get(te.name)!.type;
        if (resolvedAliases.has(te.name)) return resolvedAliases.get(te.name)!;
        if (resolvedVariants.has(te.name)) return resolvedVariants.get(te.name)!;
        const vdecl = variantDecls.get(te.name);
        if (vdecl) return resolveVariantDecl(vdecl, depth + 1);
        const decl = aliasDecls.get(te.name);
        if (!decl) {
          err("UNKNOWN_TYPE", `Unknown type '${te.name}'`, te.span, {
            suggestions: closestNames(te.name, [...Object.keys(PRIMITIVE_TYPES), "Option", "Outcome", ...aliasDecls.keys(), ...variantDecls.keys(), ...importedTypes.keys()]),
          });
          return TYPE_HOLE;
        }
        if (resolving.has(te.name)) {
          err("RECURSIVE_TYPE_ALIAS", `Recursive type alias '${te.name}' is not allowed`, te.span);
          return TYPE_HOLE;
        }
        resolving.add(te.name);
        const t = resolveType(decl, depth + 1);
        resolving.delete(te.name);
        resolvedAliases.set(te.name, t);
        return t;
      }
      case "ListType":
        return typeList(resolveType(te.item, depth + 1));
      case "GenericType": {
        if (te.name === "Option") {
          if (te.args.length !== 1) {
            err("TYPE_ARITY_MISMATCH", `Option expects 1 type argument, got ${te.args.length}`, te.span);
            return TYPE_HOLE;
          }
          return makeOptionType(resolveType(te.args[0]!, depth + 1));
        }
        if (te.name === "Outcome") {
          if (te.args.length !== 1) {
            err("TYPE_ARITY_MISMATCH", `Outcome expects 1 type argument, got ${te.args.length}`, te.span);
            return TYPE_HOLE;
          }
          return makeOutcomeType(resolveType(te.args[0]!, depth + 1));
        }
        err("USER_GENERICS_UNSUPPORTED", `Generic type '${te.name}<...>' is not supported; use Option<T>, Outcome<T>, or list<T>`, te.span, {
          suggestions: ["Use Option<T>, Outcome<T>, or a concrete variant type"],
        });
        return TYPE_HOLE;
      }
      case "RecordType": {
        const fields: Record<string, SimonType> = Object.create(null);
        for (const f of te.fields) fields[f.name] = resolveType(f.typeExpr, depth + 1);
        return typeRecord(fields);
      }
    }
  };

  for (const vd of ast.variants ?? []) {
    if (!resolvedVariants.has(vd.name) && variantDecls.has(vd.name)) {
      resolveVariantDecl(vd);
    }
  }
  for (const ta of ast.typeAliases) {
    if (!resolvedAliases.has(ta.name) && aliasDecls.has(ta.name)) {
      resolvedAliases.set(ta.name, resolveType(ta.typeExpr));
    }
  }

  // 2. Collect function & handler signatures
  const functions = new Map<string, CheckedFnSig>();
  const privateFnNames = new Set<string>();
  for (const fn of ast.functions) {
    if (BUILTIN_MAP.has(fn.name) || FORBIDDEN_KEYS.has(fn.name)) {
      err("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span);
      continue;
    }
    if (functions.has(fn.name)) {
      err("DUPLICATE_FN", `Duplicate function '${fn.name}'`, fn.span);
      continue;
    }
    if (importedFns.has(fn.name)) {
      err("IMPORT_SYMBOL_COLLISION", `Function '${fn.name}' collides with imported function`, fn.span);
      continue;
    }
    const seenParams = new Set<string>();
    const params: { name: string; type: SimonType; defaultValue?: Expr; hasDefault?: boolean }[] = [];
    let seenDefault = false;
    for (const p of fn.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        if (p.defaultValue) {
          seenDefault = true;
        } else if (seenDefault) {
          err(
            "REQUIRED_PARAM_AFTER_DEFAULT",
            `Required parameter '${p.name}' cannot follow a parameter with a default value`,
            p.span,
            { suggestions: [`Move '${p.name}' before defaulted parameters or give '${p.name}' a default value`] }
          );
        }
        params.push({
          name: p.name,
          type: resolveType(p.typeExpr),
          ...(p.defaultValue ? { defaultValue: p.defaultValue, hasDefault: true } : {}),
        });
      }
    }
    const sig: CheckedFnSig = {
      name: fn.name,
      ...(moduleId !== undefined ? { moduleId } : {}),
      ...(fn.exported ? { exported: true } : {}),
      params,
      returnType: resolveType(fn.returnType),
      decl: fn,
    };
    functions.set(fn.name, sig);
    if (!fn.exported) privateFnNames.add(fn.name);
    if (moduleId !== undefined) fnBindings.set(fn.name, { moduleId, fnName: fn.name });
    callEdges.set(fn.name, new Set());
    fnDirectCaps.set(fn.name, new Set());
  }

  const recordFnCallEffects = (calleeSig: CheckedFnSig) => {
    if (calleeSig.moduleId !== undefined && calleeSig.moduleId !== moduleId) {
      const depCaps = linkedDeps.get(calleeSig.moduleId)?.interface.exportedFunctions.get(calleeSig.name)?.requiredCapabilities ?? [];
      for (const c of depCaps) {
        if (currentFnName) fnDirectCaps.get(currentFnName)?.add(c);
        if (activeDefault) activeDefault.directCaps.add(c);
      }
    } else if (functions.has(calleeSig.name)) {
      if (currentFnName) callEdges.get(currentFnName)?.add(calleeSig.name);
      if (activeDefault) activeDefault.calledLocalFns.add(calleeSig.name);
    }
  };

  const handlers = new Map<string, CheckedHandlerSig>();
  for (const h of ast.handlers) {
    if (handlers.has(h.event)) {
      err("DUPLICATE_HANDLER", `Duplicate handler for event '${h.event}'`, h.span);
      continue;
    }
    const seenParams = new Set<string>();
    const paramTypes: SimonType[] = [];
    for (const p of h.params) {
      if (p.defaultValue) {
        err(
          "HANDLER_DEFAULT_FORBIDDEN",
          `Event handler parameter '${p.name}' cannot have a default value`,
          p.defaultValue.span,
          { suggestions: [`Remove default value from handler parameter '${p.name}'`] }
        );
      }
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        const pt = resolveType(p.typeExpr);
        if (containsTypeKind(pt, "action")) {
          err("ACTION_NOT_ALLOWED_IN_DATA", `Handler input '${p.name}' cannot contain action values`, p.span);
        }
        paramTypes.push(pt);
      }
    }
    const ret = resolveType(h.returnType);
    let mode: CheckedHandlerSig["mode"] = "stateless";
    let stateType: SimonType | null = null;
    const eventType: SimonType | null = h.params.length <= 1 ? (paramTypes[0] ?? null) : (paramTypes[1] ?? null);
    const isTransitionRec =
      ret.kind === "record" &&
      "state" in ret.fields &&
      "actions" in ret.fields &&
      Object.keys(ret.fields).length === 2 &&
      ret.fields.actions!.kind === "list" &&
      ret.fields.actions!.item.kind === "action";

    if (h.params.length <= 1) {
      if (ret.kind === "list" && ret.item.kind === "action") {
        mode = "stateless";
      } else if (isTransitionRec) {
        mode = "event_transition";
        stateType = ret.fields.state!;
        if (containsTypeKind(stateType, "action")) {
          err("ACTION_NOT_ALLOWED_IN_STATE", "Handler state cannot contain action values", h.returnType.span);
        }
      } else {
        err("INVALID_HANDLER_RETURN", "0/1-arg handler must return list<action> or { state: S, actions: list<action> }", h.returnType.span);
      }
    } else if (h.params.length === 2) {
      mode = "stateful";
      stateType = paramTypes[0]!;
      if (!isTransitionRec || !isAssignable(ret.fields.state!, stateType)) {
        err("INVALID_HANDLER_RETURN", `2-arg handler must return { state: ${typeToString(stateType)}, actions: list<action> }`, h.returnType.span);
      }
    } else {
      err("INVALID_HANDLER_ARITY", "Handlers take 0, 1 (event), or 2 (state, event) parameters", h.span);
    }

    handlers.set(h.event, { event: h.event, mode, stateType, eventType, returnType: ret, decl: h });
  }

  // 3. Bidirectional expression & block type checking (also collects call edges)
  const snapshotScope = (scope: ReadonlyMap<string, SimonType>): ScopeBinding[] =>
    Array.from(scope.entries()).map(([name, type]) => ({ name, type: typeToString(type) }));

  const recordNode = (id: number, kind: string, span: Span, type: SimonType, scope: ReadonlyMap<string, SimonType>) => {
    nodeMap.set(id, { nodeId: id, kind, span: tagSpan(span), type, scope: snapshotScope(scope) });
  };

  const resolveQualifiedFn = (
    qualified: string,
    span: Span
  ): { readonly status: "found"; readonly sig: CheckedFnSig } | { readonly status: "error" } | { readonly status: "not_namespace" } => {
    const dotIdx = qualified.indexOf(".");
    if (dotIdx === -1) return { status: "not_namespace" };
    const ns = qualified.slice(0, dotIdx);
    const fnName = qualified.slice(dotIdx + 1);
    const dep = importedNamespaces.get(ns);
    if (!dep) return { status: "not_namespace" };
    if (pureFunctions.has(qualified) || context.manifest.capabilities.has(qualified)) {
      err("IMPORT_SYMBOL_COLLISION", `Qualified call '${qualified}' collides with active library or capability`, span);
      return { status: "error" };
    }
    if (dep.interface.exportedFunctions.has(fnName)) {
      const sig = dep.functions.get(fnName)!;
      fnBindings.set(qualified, { moduleId: dep.moduleId, fnName });
      return { status: "found", sig };
    }
    if (dep.privateFnNames.has(fnName)) {
      err("PRIVATE_SYMBOL", `Function '${fnName}' in module '${dep.moduleId}' is private`, span);
    } else {
      err("UNKNOWN_EXPORT", `Module '${dep.moduleId}' has no exported function '${fnName}'`, span, {
        suggestions: closestNames(fnName, dep.interface.exportedFunctions.keys()),
      });
    }
    return { status: "error" };
  };

  const lookupFnSig = (name: string): CheckedFnSig | undefined =>
    functions.get(name) ?? importedFns.get(name)?.sig;

  const expectType = (actual: SimonType, expected: SimonType, span: Span, scope: ReadonlyMap<string, SimonType>, msg?: string) => {
    if (!isAssignable(actual, expected)) {
      err("TYPE_MISMATCH", msg ?? `Expected '${typeToString(expected)}', found '${typeToString(actual)}'`, span, {
        expected: typeToString(expected),
        found: typeToString(actual),
        scope: snapshotScope(scope),
      });
    }
  };

  const expectList = (expr: Expr, scope: ReadonlyMap<string, SimonType>, depth: number): SimonType | null => {
    const t = checkExpr(expr, scope, undefined, depth + 1);
    if (t.kind === "list") return t;
    if (t.kind !== "hole") {
      err("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, expr.span, {
        expected: "list<T>",
        found: typeToString(t),
      });
    }
    return null;
  };

  const bindPatternVar = (
    name: string,
    type: SimonType,
    span: Span,
    patScope: Map<string, SimonType>,
    boundNames: Set<string>
  ): void => {
    if (BUILTIN_MAP.has(name) || functions.has(name) || importedFns.has(name) || FORBIDDEN_KEYS.has(name)) {
      err("RESERVED_NAME", `Cannot bind reserved or function name '${name}'`, span);
      return;
    }
    if (boundNames.has(name)) {
      err("DUPLICATE_PATTERN_BINDING", `Duplicate binding '${name}' in pattern`, span, {
        suggestions: ["Use distinct variable names in a single pattern"],
      });
      return;
    }
    boundNames.add(name);
    patScope.set(name, type);
  };

  type CtorResolveResult =
    | { readonly kind: "found"; readonly variantType: VariantSimonType; readonly ctor: VariantCtorSig }
    | { readonly kind: "builtin_some" }
    | { readonly kind: "builtin_ok" }
    | { readonly kind: "error" }
    | { readonly kind: "not_ctor" };

  const resolveVariantCtor = (
    qualifier: string | undefined,
    tag: string,
    span: Span,
    expected?: SimonType,
    allowUnmatchedAsNotCtor = false
  ): CtorResolveResult => {
    if (!qualifier) {
      if (tag === "Some") {
        if (expected?.kind === "variant" && expected.moduleId === "<builtin>" && expected.name === "Option") {
          return { kind: "found", variantType: expected, ctor: expected.constructors[0]! };
        }
        return { kind: "builtin_some" };
      }
      if (tag === "None") {
        if (expected?.kind === "variant" && expected.moduleId === "<builtin>" && expected.name === "Option") {
          return { kind: "found", variantType: expected, ctor: expected.constructors[1]! };
        }
        err("MISSING_TYPE_CONTEXT", `Constructor 'None' requires an Option<T> type annotation or expected context`, span, {
          suggestions: ["Add a type annotation such as '-> Option<num>' or match expected type"],
        });
        return { kind: "error" };
      }
      if (tag === "Ok") {
        if (expected?.kind === "variant" && expected.moduleId === "<builtin>" && expected.name === "Outcome") {
          return { kind: "found", variantType: expected, ctor: expected.constructors[0]! };
        }
        return { kind: "builtin_ok" };
      }
      if (tag === "Err") {
        if (expected?.kind === "variant" && expected.moduleId === "<builtin>" && expected.name === "Outcome") {
          return { kind: "found", variantType: expected, ctor: expected.constructors[1]! };
        }
        err("MISSING_TYPE_CONTEXT", `Constructor 'Err' requires an Outcome<T> type annotation or expected context`, span, {
          suggestions: ["Add a type annotation such as '-> Outcome<num>'"],
        });
        return { kind: "error" };
      }
      if (expected?.kind === "variant") {
        const hit = expected.constructors.find((c) => c.tag === tag);
        if (hit) return { kind: "found", variantType: expected, ctor: hit };
      }
      const matches: { variantType: VariantSimonType; ctor: VariantCtorSig }[] = [];
      for (const vt of visibleVariants) {
        const c = vt.constructors.find((x) => x.tag === tag);
        if (c) matches.push({ variantType: vt, ctor: c });
      }
      if (matches.length === 1) {
        return { kind: "found", variantType: matches[0]!.variantType, ctor: matches[0]!.ctor };
      }
      if (matches.length > 1) {
        err("AMBIGUOUS_CONSTRUCTOR", `Constructor '${tag}' matches multiple variant types`, span, {
          suggestions: matches.map((m) => `Qualify as ${m.variantType.name}.${tag}`),
        });
        return { kind: "error" };
      }
      if (allowUnmatchedAsNotCtor) return { kind: "not_ctor" };
      err("UNKNOWN_CONSTRUCTOR", `Unknown variant constructor '${tag}'`, span, {
        suggestions: closestNames(tag, visibleVariants.flatMap((v) => v.constructors.map((c) => c.tag))),
      });
      return { kind: "error" };
    }

    // Qualified: ns.Tag or VariantType.Tag
    const dep = importedNamespaces.get(qualifier);
    if (dep) {
      const matches: { variantType: VariantSimonType; ctor: VariantCtorSig }[] = [];
      for (const exp of dep.interface.exportedTypes.values()) {
        if (exp.kind === "variant" && exp.type.kind === "variant") {
          const c = exp.type.constructors.find((x) => x.tag === tag);
          if (c) matches.push({ variantType: exp.type as VariantSimonType, ctor: c });
        }
      }
      if (matches.length === 1) {
        return { kind: "found", variantType: matches[0]!.variantType, ctor: matches[0]!.ctor };
      }
      if (matches.length > 1) {
        err("AMBIGUOUS_CONSTRUCTOR", `Constructor '${qualifier}.${tag}' matches multiple exported variants`, span);
        return { kind: "error" };
      }
      if (allowUnmatchedAsNotCtor) return { kind: "not_ctor" };
      err("UNKNOWN_CONSTRUCTOR", `Module '${dep.moduleId}' has no exported constructor '${tag}'`, span);
      return { kind: "error" };
    }

    const localVar = resolvedVariants.get(qualifier) ?? (importedTypes.get(qualifier)?.type.kind === "variant" ? (importedTypes.get(qualifier)!.type as VariantSimonType) : undefined);
    if (localVar) {
      const c = localVar.constructors.find((x) => x.tag === tag);
      if (c) return { kind: "found", variantType: localVar, ctor: c };
      err("UNKNOWN_CONSTRUCTOR", `Variant '${qualifier}' has no constructor '${tag}'`, span, {
        suggestions: closestNames(tag, localVar.constructors.map((x) => x.tag)),
      });
      return { kind: "error" };
    }

    if (allowUnmatchedAsNotCtor) return { kind: "not_ctor" };
    err("UNKNOWN_NAMESPACE", `Unknown module or variant qualifier '${qualifier}'`, span);
    return { kind: "error" };
  };

  const checkRecordPatFields = (
    patFields: readonly { readonly name: string; readonly pattern: Pattern; readonly span: Span }[],
    expectedFields: Readonly<Record<string, SimonType>>,
    patScope: Map<string, SimonType>,
    boundNames: Set<string>,
    depth: number,
    ownerLabel: string
  ): Record<string, PatCell> => {
    const out: Record<string, PatCell> = Object.create(null);
    for (const pf of patFields) {
      if (!(pf.name in expectedFields)) {
        err("UNKNOWN_FIELD", `${ownerLabel} has no field '${pf.name}'`, pf.span, {
          suggestions: closestNames(pf.name, Object.keys(expectedFields)),
        });
        checkPattern(pf.pattern, TYPE_HOLE, patScope, boundNames, depth + 1);
      } else {
        out[pf.name] = checkPattern(pf.pattern, expectedFields[pf.name]!, patScope, boundNames, depth + 1);
      }
    }
    return out;
  };

  const checkPattern = (
    pat: Pattern,
    expectedT: SimonType,
    patScope: Map<string, SimonType>,
    boundNames: Set<string>,
    depth = 0
  ): PatCell => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Pattern nesting exceeds maxNesting (${limits.maxNesting})`, pat.span);
      return WILD_CELL;
    }
    switch (pat.kind) {
      case "WildcardPat":
        recordNode(pat.id, "WildcardPat", pat.span, expectedT, patScope);
        return WILD_CELL;
      case "IdentPat":
        bindPatternVar(pat.name, expectedT, pat.span, patScope, boundNames);
        recordNode(pat.id, "IdentPat", pat.span, expectedT, patScope);
        return WILD_CELL;
      case "LitPat": {
        const litT = typeof pat.value === "number" ? TYPE_NUM : typeof pat.value === "boolean" ? TYPE_BOOL : TYPE_TEXT;
        if (!isAssignable(litT, expectedT)) {
          err("PATTERN_TYPE_MISMATCH", `Literal pattern of type '${typeToString(litT)}' cannot match '${typeToString(expectedT)}'`, pat.span, {
            expected: typeToString(expectedT),
            found: typeToString(litT),
          });
        }
        recordNode(pat.id, "LitPat", pat.span, litT, patScope);
        return { p: "lit", value: pat.value };
      }
      case "RecordPat": {
        if (expectedT.kind === "hole") {
          for (const f of pat.fields) checkPattern(f.pattern, TYPE_HOLE, patScope, boundNames, depth + 1);
          return WILD_CELL;
        }
        if (expectedT.kind !== "record") {
          err("NOT_A_RECORD", `Record pattern cannot match non-record type '${typeToString(expectedT)}'`, pat.span, {
            found: typeToString(expectedT),
          });
          for (const f of pat.fields) checkPattern(f.pattern, TYPE_HOLE, patScope, boundNames, depth + 1);
          return WILD_CELL;
        }
        const cells = checkRecordPatFields(pat.fields, expectedT.fields, patScope, boundNames, depth, "Record");
        recordNode(pat.id, "RecordPat", pat.span, expectedT, patScope);
        return { p: "record", fields: cells };
      }
      case "VariantPat": {
        if (expectedT.kind !== "variant" && expectedT.kind !== "hole") {
          err("MATCH_NOT_VARIANT", `Constructor pattern '${pat.tag}' cannot match non-variant type '${typeToString(expectedT)}'`, pat.span, {
            expected: "variant type",
            found: typeToString(expectedT),
          });
          return WILD_CELL;
        }
        const res = resolveVariantCtor(pat.qualifier, pat.tag, pat.span, expectedT.kind === "variant" ? expectedT : undefined);
        if (res.kind !== "found") {
          if (res.kind === "builtin_some" || res.kind === "builtin_ok") {
            err("MISSING_TYPE_CONTEXT", `Pattern '${pat.tag}' requires an explicit Option<T> or Outcome<T> scrutinee type`, pat.span);
          }
          return WILD_CELL;
        }
        if (expectedT.kind === "variant" && !isAssignable(res.variantType, expectedT)) {
          err("TYPE_MISMATCH", `Constructor '${pat.tag}' belongs to '${typeToString(res.variantType)}', expected '${typeToString(expectedT)}'`, pat.span, {
            expected: typeToString(expectedT),
            found: typeToString(res.variantType),
          });
          return WILD_CELL;
        }
        const ctor = res.ctor;
        const ctorFieldMap: Record<string, SimonType> = Object.create(null);
        for (const f of ctor.fields) ctorFieldMap[f.name] = f.type;

        if (pat.positional) {
          if (ctor.fields.length !== 1) {
            err("ARITY_MISMATCH", `Constructor '${ctor.tag}' has ${ctor.fields.length} fields; positional pattern requires exactly 1`, pat.span);
            checkPattern(pat.positional, TYPE_HOLE, patScope, boundNames, depth + 1);
            return WILD_CELL;
          }
          const f = ctor.fields[0]!;
          const cell = checkPattern(pat.positional, f.type, patScope, boundNames, depth + 1);
          resolvedCtors.set(pat.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: ctor.tag, singleField: f.name });
          recordNode(pat.id, "VariantPat", pat.span, res.variantType, patScope);
          return { p: "ctor", tag: ctor.tag, fields: { [f.name]: cell } };
        }

        const cells = checkRecordPatFields(pat.fields, ctorFieldMap, patScope, boundNames, depth, `Constructor '${ctor.tag}'`);
        resolvedCtors.set(pat.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: ctor.tag });
        recordNode(pat.id, "VariantPat", pat.span, res.variantType, patScope);
        return { p: "ctor", tag: ctor.tag, fields: cells };
      }
    }
  };

  const checkBlock = (block: BlockExpr, parentScope: ReadonlyMap<string, SimonType>, expected?: SimonType, depth = 0): SimonType => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Block nesting exceeds maxNesting (${limits.maxNesting})`, block.span);
      return TYPE_HOLE;
    }
    const scope = new Map(parentScope);
    for (const l of block.lets) {
      if (l.pattern) {
        const valType = checkExpr(l.value, scope, undefined, depth + 1);
        const bound = new Set<string>();
        checkPattern(l.pattern, valType, scope, bound, depth + 1);
        recordNode(l.id, "LetStmt", l.span, valType, scope);
      } else {
        if (BUILTIN_MAP.has(l.name) || functions.has(l.name) || importedFns.has(l.name) || FORBIDDEN_KEYS.has(l.name)) {
          err("RESERVED_NAME", `Cannot bind reserved or function name '${l.name}'`, l.span);
        }
        const valType = checkExpr(l.value, scope, undefined, depth + 1);
        scope.set(l.name, valType);
        recordNode(l.id, "LetStmt", l.span, valType, scope);
      }
    }
    const resType = checkExpr(block.result, scope, expected, depth + 1);
    recordNode(block.id, "BlockExpr", block.span, resType, scope);
    return resType;
  };

  const resolveCombinatorFnSig = (arg: Expr | undefined): CheckedFnSig | undefined => {
    if (!arg) return undefined;
    if (arg.kind === "Ident") return lookupFnSig(arg.name);
    if (arg.kind === "FieldAccess" && arg.target.kind === "Ident") {
      const dep = importedNamespaces.get(arg.target.name);
      if (dep && dep.interface.exportedFunctions.has(arg.field)) {
        return dep.functions.get(arg.field);
      }
    }
    return undefined;
  };

  const checkNamedFnArg = (arg: Expr, scope: ReadonlyMap<string, SimonType>, expectedArity: number): CheckedFnSig | null => {
    if (arg.kind === "FieldAccess" && arg.target.kind === "Ident") {
      const qual = `${arg.target.name}.${arg.field}`;
      const res = resolveQualifiedFn(qual, arg.span);
      if (res.status === "error") return null;
      if (res.status === "found") {
        if (res.sig.params.length !== expectedArity) {
          err("FN_ARITY_MISMATCH", `Function '${qual}' expects ${res.sig.params.length} parameters, combinator requires ${expectedArity}`, arg.span);
          return null;
        }
        recordFnCallEffects(res.sig);
        recordNode(arg.id, "FnRef", arg.span, res.sig.returnType, scope);
        return res.sig;
      }
    }
    if (arg.kind !== "Ident") {
      err("EXPECTED_FN_NAME", "Combinator argument must be a named pure function", arg.span);
      return null;
    }
    const sig = lookupFnSig(arg.name);
    if (!sig) {
      err("UNKNOWN_FUNCTION", `Unknown function '${arg.name}'`, arg.span, {
        suggestions: closestNames(arg.name, [...functions.keys(), ...importedFns.keys()]),
      });
      return null;
    }
    recordFnCallEffects(sig);
    if (sig.params.length !== expectedArity) {
      err("FN_ARITY_MISMATCH", `Function '${arg.name}' expects ${sig.params.length} parameters, combinator requires ${expectedArity}`, arg.span);
      return null;
    }
    recordNode(arg.id, "FnRef", arg.span, sig.returnType, scope);
    return sig;
  };

  const checkBuiltinCall = (
    callId: number,
    callee: string,
    args: readonly Expr[],
    namedArgs: readonly NamedArg[] | undefined,
    span: Span,
    scope: ReadonlyMap<string, SimonType>,
    depth: number,
    pipedFirst?: { readonly type: SimonType; readonly span: Span },
    expected?: SimonType
  ): SimonType => {
    const spec = BUILTIN_MAP.get(callee)!;
    if (namedArgs && namedArgs.length > 0 && spec.namedArgsUnsupportedReason) {
      err("NAMED_ARGS_UNSUPPORTED", spec.namedArgsUnsupportedReason, namedArgs[0]!.span, {
        suggestions: ["Pass arguments positionally"],
      });
      for (const a of args) checkExpr(a, scope, undefined, depth + 1);
      for (const na of namedArgs) checkExpr(na.value, scope, undefined, depth + 1);
      return TYPE_HOLE;
    }
    const formalParams = spec.paramNames.map((name) => ({ name, type: TYPE_HOLE }));
    if (!resolveCallArgs(callId, callee, formalParams, args, namedArgs, pipedFirst, span, scope, depth, true)) {
      for (const a of args) checkExpr(a, scope, undefined, depth + 1);
      for (const na of namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
      return TYPE_HOLE;
    }
    const boundExprs = resolvedCalls
      .get(callId)!
      .bindings.map((b) =>
        b.kind === "pos" ? args[b.index] : b.kind === "named" ? namedArgs![b.index]!.value : undefined
      );

    const totalArgs = spec.arity;
    const argSpan = (i: number): Span => (pipedFirst && i === 0 ? pipedFirst.span : boundExprs[i]!.span);
    const checkArg = (i: number, exp?: SimonType): SimonType =>
      pipedFirst && i === 0 ? pipedFirst.type : checkExpr(boundExprs[i]!, scope, exp, depth + 1);
    const argExprAt = (i: number): Expr => boundExprs[i]!;
    const expectListArg = (i: number): SimonType | null => {
      const t = checkArg(i, undefined);
      if (t.kind === "list") return t;
      if (t.kind !== "hole") {
        err("TYPE_MISMATCH", `Expected list, found '${typeToString(t)}'`, argSpan(i), {
          expected: "list<T>",
          found: typeToString(t),
        });
      }
      return null;
    };
    if (spec.paramTypes && spec.returnType) {
      for (let i = 0; i < totalArgs; i++) {
        const pt = spec.paramTypes[i]!;
        expectType(checkArg(i, pt), pt, argSpan(i), scope);
      }
      if (callee === "rat") {
        const n = extractStaticInt(argExprAt(0));
        const d = extractStaticInt(argExprAt(1));
        if (n !== null && !Number.isSafeInteger(n)) {
          err("SAFE_INTEGER_OVERFLOW", `Rational numerator '${n}' exceeds safe integer bounds`, argSpan(0));
        }
        if (d !== null && !Number.isSafeInteger(d)) {
          err("SAFE_INTEGER_OVERFLOW", `Rational denominator '${d}' exceeds safe integer bounds`, argSpan(1));
        } else if (d === 0) {
          err("INVALID_RATIONAL", "Rational denominator cannot be zero", argSpan(1));
        }
      }
      return spec.returnType;
    }
    switch (callee) {
      case "map":
      case "filter":
      case "map_ctx":
      case "filter_ctx": {
        const isCtx = callee === "map_ctx" || callee === "filter_ctx";
        const isFilter = callee === "filter" || callee === "filter_ctx";
        const fnIdx = isCtx ? 2 : 1;
        if (isFilter) {
          const listT = expectListArg(0);
          const ctxT = isCtx ? checkArg(1, undefined) : undefined;
          const fnSig = checkNamedFnArg(argExprAt(fnIdx), scope, fnIdx);
          if (fnSig) {
            if (listT?.kind === "list") expectType(listT.item, fnSig.params[0]!.type, argSpan(0), scope);
            if (isCtx) expectType(ctxT!, fnSig.params[1]!.type, argSpan(1), scope);
            expectType(fnSig.returnType, TYPE_BOOL, argSpan(fnIdx), scope);
          }
          return listT ?? TYPE_HOLE;
        }
        const valT = checkArg(0, undefined);
        const ctxT = isCtx ? checkArg(1, undefined) : undefined;
        const fnSig = checkNamedFnArg(argExprAt(fnIdx), scope, fnIdx);
        if (valT.kind === "list") {
          if (fnSig) {
            expectType(valT.item, fnSig.params[0]!.type, argSpan(0), scope);
            if (isCtx) expectType(ctxT!, fnSig.params[1]!.type, argSpan(1), scope);
            return typeList(fnSig.returnType);
          }
          return TYPE_HOLE;
        }
        if (valT.kind === "variant" && (isOptionType(valT) || isOutcomeType(valT))) {
          const isOpt = isOptionType(valT);
          const payloadT = valT.constructors[0]?.fields[0]?.type ?? TYPE_HOLE;
          if (fnSig) {
            expectType(payloadT, fnSig.params[0]!.type, argSpan(0), scope);
            if (isCtx) expectType(ctxT!, fnSig.params[1]!.type, argSpan(1), scope);
            if (containsTypeKind(fnSig.returnType, "action")) {
              err("NESTED_ACTION_FORBIDDEN", `${isOpt ? "Option" : "Outcome"} payload cannot contain action values`, argSpan(fnIdx));
            }
            return isOpt ? makeOptionType(fnSig.returnType) : makeOutcomeType(fnSig.returnType);
          }
          return TYPE_HOLE;
        }
        if (valT.kind !== "hole") {
          err("TYPE_MISMATCH", `${callee} expects list<A>, Option<A>, or Outcome<A>, found '${typeToString(valT)}'`, argSpan(0), {
            expected: "list<A> | Option<A> | Outcome<A>",
            found: typeToString(valT),
          });
        }
        return TYPE_HOLE;
      }
      case "fold": {
        const listT = expectListArg(0);
        const initT = checkArg(1, undefined);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          expectType(initT, fnSig.params[0]!.type, argSpan(1), scope);
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[1]!.type, argSpan(0), scope);
          expectType(fnSig.returnType, fnSig.params[0]!.type, argSpan(2), scope);
          return fnSig.returnType;
        }
        return initT;
      }
      case "repeat":
        expectType(checkArg(0, TYPE_NUM), TYPE_NUM, argSpan(0), scope);
        return typeList(checkArg(1, undefined));
      case "concat": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        if (!a || !b) return TYPE_HOLE;
        const u = unifyTypes(a, b);
        if (!u) {
          err("TYPE_MISMATCH", `Cannot concat '${typeToString(a)}' and '${typeToString(b)}'`, span, {
            expected: typeToString(a),
            found: typeToString(b),
          });
          return a;
        }
        return u;
      }
      case "flatten": {
        const a = checkArg(0, undefined);
        if (a.kind === "list" && a.item.kind === "list") return a.item;
        if (a.kind === "list" && a.item.kind === "never") return typeList(TYPE_NEVER);
        if (a.kind !== "hole") err("TYPE_MISMATCH", `Expected list<list<T>>, found '${typeToString(a)}'`, argSpan(0));
        return TYPE_HOLE;
      }
      case "range": {
        expectType(checkArg(0, TYPE_NUM), TYPE_NUM, argSpan(0), scope);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        const s0 = extractStaticInt(argExprAt(0));
        const s1 = extractStaticInt(argExprAt(1));
        if (s0 !== null && !Number.isSafeInteger(s0)) {
          err("UNSAFE_RANGE_BOUND", `Range start '${s0}' exceeds safe integer bounds`, argSpan(0));
        }
        if (s1 !== null && !Number.isSafeInteger(s1)) {
          err("UNSAFE_RANGE_BOUND", `Range end '${s1}' exceeds safe integer bounds`, argSpan(1));
        }
        return typeList(TYPE_NUM);
      }
      case "hold": {
        const valExpected = expected?.kind === "record" && "value" in expected.fields ? expected.fields.value : undefined;
        const valT = checkArg(0, valExpected);
        if (containsTypeKind(valT, "action")) {
          err("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", argSpan(0));
        }
        const durExpr = argExprAt(1);
        const durT = checkArg(1, TYPE_RAT);
        if (durT.kind === "num") {
          err("NUM_DURATION", "Timed duration must be an exact rational (e.g. 1/4r or rat(1,4)), not num", argSpan(1), {
            expected: typeToString(TYPE_RAT),
            found: "num",
            suggestions: ["use an exact rational duration, e.g. 1/4r or rat(1,4)"],
          });
        } else {
          expectType(durT, TYPE_RAT, argSpan(1), scope);
        }
        const sr = extractStaticRat(durExpr);
        if (sr && Number.isSafeInteger(sr.n) && Number.isSafeInteger(sr.d) && sr.d !== 0) {
          const signedN = sr.d < 0 ? -sr.n : sr.n;
          if (signedN <= 0) {
            err("NON_POSITIVE_DURATION", `Timed duration must be strictly positive, got ${sr.n}/${sr.d}`, argSpan(1));
          }
        }
        return typeRecord({ value: valT, duration: TYPE_RAT });
      }
      case "len":
        expectListArg(0);
        return TYPE_NUM;
      case "at": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return a?.kind === "list" ? a.item : TYPE_HOLE;
      }
      case "at_or": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        const itemT = a?.kind === "list" ? a.item : undefined;
        const fbT = checkArg(2, itemT);
        return itemT ? (unifyTypes(itemT, fbT) ?? itemT) : fbT;
      }
      case "at_opt": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return a?.kind === "list" ? makeOptionType(a.item) : TYPE_HOLE;
      }
      case "unwrap_or": {
        const vT = checkArg(0);
        let payloadT: SimonType | undefined;
        if (isOptionType(vT) || isOutcomeType(vT)) {
          payloadT = vT.constructors[0]?.fields[0]?.type;
        } else if (vT.kind !== "hole") {
          err("TYPE_MISMATCH", `unwrap_or expects Option<T> or Outcome<T>, found '${typeToString(vT)}'`, argSpan(0), {
            expected: "Option<T> | Outcome<T>",
            found: typeToString(vT),
          });
        }
        const fbT = checkArg(1, payloadT);
        return payloadT ? (unifyTypes(payloadT, fbT) ?? payloadT) : fbT;
      }
      case "ok_or": {
        const vT = checkArg(0);
        let payloadT: SimonType = TYPE_HOLE;
        if (isOptionType(vT)) {
          payloadT = vT.constructors[0]?.fields[0]?.type ?? TYPE_HOLE;
        } else if (vT.kind !== "hole") {
          err("TYPE_MISMATCH", `ok_or expects Option<T>, found '${typeToString(vT)}'`, argSpan(0), {
            expected: "Option<T>",
            found: typeToString(vT),
          });
        }
        expectType(checkArg(1, TYPE_TEXT), TYPE_TEXT, argSpan(1), scope);
        return makeOutcomeType(payloadT);
      }
      case "and_then": {
        const vT = checkArg(0);
        const fnSig = checkNamedFnArg(argExprAt(1), scope, 1);
        if (vT.kind === "variant" && (isOptionType(vT) || isOutcomeType(vT))) {
          const isOpt = isOptionType(vT);
          const payloadT = vT.constructors[0]?.fields[0]?.type ?? TYPE_HOLE;
          if (fnSig) {
            expectType(payloadT, fnSig.params[0]!.type, argSpan(0), scope);
            const retOk = isOpt ? isOptionType(fnSig.returnType) : isOutcomeType(fnSig.returnType);
            if (!retOk && fnSig.returnType.kind !== "hole") {
              const expLabel = isOpt ? "Option<U>" : "Outcome<U>";
              const inLabel = isOpt ? "Option<T>" : "Outcome<T>";
              err("TYPE_MISMATCH", `and_then callback on ${inLabel} must return ${expLabel}, found '${typeToString(fnSig.returnType)}'`, argSpan(1), {
                expected: expLabel,
                found: typeToString(fnSig.returnType),
              });
              return TYPE_HOLE;
            }
            return fnSig.returnType;
          }
          return TYPE_HOLE;
        }
        if (vT.kind !== "hole") {
          err("TYPE_MISMATCH", `and_then expects Option<A> or Outcome<A>, found '${typeToString(vT)}'`, argSpan(0), {
            expected: "Option<A> | Outcome<A>",
            found: typeToString(vT),
          });
        }
        return fnSig && (isOptionType(fnSig.returnType) || isOutcomeType(fnSig.returnType)) ? fnSig.returnType : TYPE_HOLE;
      }
      case "map_err": {
        const vT = checkArg(0);
        const fnSig = checkNamedFnArg(argExprAt(1), scope, 1);
        if (!isOutcomeType(vT) && vT.kind !== "hole") {
          err("TYPE_MISMATCH", `map_err expects Outcome<T>, found '${typeToString(vT)}'`, argSpan(0), {
            expected: "Outcome<T>",
            found: typeToString(vT),
            ...(isOptionType(vT) ? { suggestions: ["Convert Option<T> first using ok_or(opt, \"message\")"] } : {}),
          });
        }
        if (fnSig) {
          expectType(TYPE_TEXT, fnSig.params[0]!.type, argSpan(1), scope);
          expectType(fnSig.returnType, TYPE_TEXT, argSpan(1), scope);
        }
        return isOutcomeType(vT) ? vT : expected && isOutcomeType(expected) ? expected : TYPE_HOLE;
      }
      case "or_else":
      case "unwrap_or_else": {
        const isOrElse = callee === "or_else";
        const vT = checkArg(0);
        const effT =
          isOrElse && vT.kind === "hole" && expected && (isOptionType(expected) || isOutcomeType(expected))
            ? expected
            : vT;
        if (effT.kind === "variant" && (isOptionType(effT) || isOutcomeType(effT))) {
          const isOpt = isOptionType(effT);
          const payloadT = effT.constructors[0]?.fields[0]?.type ?? TYPE_HOLE;
          const targetRet = isOrElse ? effT : payloadT;
          const fnSig = checkNamedFnArg(argExprAt(1), scope, isOpt ? 0 : 1);
          if (fnSig) {
            if (!isOpt) expectType(TYPE_TEXT, fnSig.params[0]!.type, argSpan(1), scope);
            const u = unifyTypes(targetRet, fnSig.returnType);
            if (!u) expectType(fnSig.returnType, targetRet, argSpan(1), scope);
            return isOrElse ? effT : (u ?? payloadT);
          }
          return targetRet;
        }
        if (vT.kind !== "hole") {
          err("TYPE_MISMATCH", `${callee} expects Option<T> or Outcome<T>, found '${typeToString(vT)}'`, argSpan(0), {
            expected: "Option<T> | Outcome<T>",
            found: typeToString(vT),
          });
        }
        return isOrElse ? TYPE_HOLE : (expected ?? TYPE_HOLE);
      }
      case "reverse":
        return expectListArg(0) ?? TYPE_HOLE;
      case "slice": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        expectType(checkArg(2, TYPE_NUM), TYPE_NUM, argSpan(2), scope);
        return a ?? TYPE_HOLE;
      }
      case "rotate":
      case "cycle": {
        const a = expectListArg(0);
        expectType(checkArg(1, TYPE_NUM), TYPE_NUM, argSpan(1), scope);
        return a ?? TYPE_HOLE;
      }
      case "contains": {
        const a = expectListArg(0);
        const vT = checkArg(1, a?.kind === "list" ? a.item : undefined);
        if (a?.kind === "list" && !unifyTypes(a.item, vT)) {
          err("TYPE_MISMATCH", `Cannot search list<${typeToString(a.item)}> for '${typeToString(vT)}'`, argSpan(1), {
            expected: typeToString(a.item),
            found: typeToString(vT),
          });
        }
        return TYPE_BOOL;
      }
      case "interleave": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        if (!a || !b) return TYPE_HOLE;
        const u = unifyTypes(a, b);
        if (!u) {
          err("TYPE_MISMATCH", `Cannot interleave '${typeToString(a)}' and '${typeToString(b)}'`, span, {
            expected: typeToString(a),
            found: typeToString(b),
          });
          return a;
        }
        return u;
      }
      case "zip_with": {
        const a = expectListArg(0);
        const b = expectListArg(1);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          if (a?.kind === "list") expectType(a.item, fnSig.params[0]!.type, argSpan(0), scope);
          if (b?.kind === "list") expectType(b.item, fnSig.params[1]!.type, argSpan(1), scope);
          return typeList(fnSig.returnType);
        }
        return TYPE_HOLE;
      }
      case "scan": {
        const a = expectListArg(0);
        const initT = checkArg(1, undefined);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          expectType(initT, fnSig.params[0]!.type, argSpan(1), scope);
          if (a?.kind === "list") expectType(a.item, fnSig.params[1]!.type, argSpan(0), scope);
          expectType(fnSig.returnType, fnSig.params[0]!.type, argSpan(2), scope);
          return typeList(fnSig.returnType);
        }
        return typeList(initT);
      }
      default:
        return TYPE_HOLE;
    }
  };

  const checkExpr = (expr: Expr, scope: ReadonlyMap<string, SimonType>, expected?: SimonType, depth = 0): SimonType => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Expression nesting exceeds maxNesting (${limits.maxNesting})`, expr.span);
      return TYPE_HOLE;
    }
    let resultType: SimonType = TYPE_HOLE;
    switch (expr.kind) {
      case "NumLit": resultType = TYPE_NUM; break;
      case "RatLit":
        if (!Number.isSafeInteger(expr.num) || !Number.isSafeInteger(expr.den)) {
          err("SAFE_INTEGER_OVERFLOW", `Rational literal '${expr.raw}' exceeds safe integer bounds`, expr.span);
        } else if (expr.den === 0) {
          err("INVALID_RATIONAL", `Rational literal '${expr.raw}' cannot have zero denominator`, expr.span);
        }
        resultType = TYPE_RAT;
        break;
      case "RangeExpr": {
        expectType(checkExpr(expr.start, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.start.span, scope);
        expectType(checkExpr(expr.end, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.end.span, scope);
        const s0 = extractStaticInt(expr.start);
        const s1 = extractStaticInt(expr.end);
        if (s0 !== null && !Number.isSafeInteger(s0)) {
          err("UNSAFE_RANGE_BOUND", `Range start '${s0}' exceeds safe integer bounds`, expr.start.span);
        }
        if (s1 !== null && !Number.isSafeInteger(s1)) {
          err("UNSAFE_RANGE_BOUND", `Range end '${s1}' exceeds safe integer bounds`, expr.end.span);
        }
        resultType = typeList(TYPE_NUM);
        break;
      }
      case "TimedExpr": {
        const valExpected = expected?.kind === "record" && "value" in expected.fields ? expected.fields.value : undefined;
        const valT = checkExpr(expr.value, scope, valExpected, depth + 1);
        if (containsTypeKind(valT, "action")) {
          err("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", expr.value.span);
        }
        const durT = checkExpr(expr.duration, scope, TYPE_RAT, depth + 1);
        if (durT.kind === "num") {
          err("NUM_DURATION", "Timed duration must be an exact rational (e.g. 1/4r or rat(1,4)), not num", expr.duration.span, {
            expected: typeToString(TYPE_RAT),
            found: "num",
            suggestions: ["use an exact rational duration, e.g. 1/4r or rat(1,4)"],
          });
        } else {
          expectType(durT, TYPE_RAT, expr.duration.span, scope);
        }
        const sr = extractStaticRat(expr.duration);
        if (sr && Number.isSafeInteger(sr.n) && Number.isSafeInteger(sr.d) && sr.d !== 0) {
          const signedN = sr.d < 0 ? -sr.n : sr.n;
          if (signedN <= 0) {
            err("NON_POSITIVE_DURATION", `Timed duration must be strictly positive, got ${sr.n}/${sr.d}`, expr.duration.span);
          }
        }
        resultType = typeRecord({ value: valT, duration: TYPE_RAT });
        break;
      }
      case "BoolLit": resultType = TYPE_BOOL; break;
      case "TextLit": resultType = TYPE_TEXT; break;
      case "UnitLit": resultType = TYPE_UNIT; break;
      case "HoleExpr":
        holes.push({ nodeId: expr.id, name: expr.name, span: expr.span, expectedType: expected ? typeToString(expected) : "unknown", scope: snapshotScope(scope) });
        resultType = TYPE_HOLE;
        break;
      case "Ident": {
        const t = scope.get(expr.name);
        if (!t) {
          if (expr.name.length > 0 && expr.name[0]! >= "A" && expr.name[0]! <= "Z") {
            const res = resolveVariantCtor(undefined, expr.name, expr.span, expected, true);
            if (res.kind === "found") {
              if (res.ctor.fields.length > 0) {
                err("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.name}' requires fields { ${res.ctor.fields.map((f) => f.name).join(", ")} }`, expr.span);
              } else {
                resolvedCtors.set(expr.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: res.ctor.tag });
              }
              resultType = res.variantType;
              break;
            }
            if (res.kind === "builtin_some" || res.kind === "builtin_ok") {
              err("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.name}' requires payload field 'value'`, expr.span);
              resultType = TYPE_HOLE;
              break;
            }
            if (res.kind === "error") {
              resultType = TYPE_HOLE;
              break;
            }
          }
          err("UNDEFINED_IDENTIFIER", `Undefined identifier '${expr.name}'`, expr.span, {
            scope: snapshotScope(scope),
            suggestions: closestNames(expr.name, scope.keys()),
          });
        } else {
          resultType = t;
        }
        break;
      }
      case "ListLit": {
        const itemExpected = expected?.kind === "list" ? expected.item : undefined;
        if (expr.items.length === 0) {
          resultType = typeList(itemExpected ?? TYPE_NEVER);
        } else {
          let elemType = checkExpr(expr.items[0]!, scope, itemExpected, depth + 1);
          for (let i = 1; i < expr.items.length; i++) {
            const it = checkExpr(expr.items[i]!, scope, itemExpected ?? elemType, depth + 1);
            const u = unifyTypes(elemType, it);
            if (!u) {
              err("LIST_ELEMENT_MISMATCH", `List element ${i} has type '${typeToString(it)}', expected '${typeToString(elemType)}'`, expr.items[i]!.span, {
                expected: typeToString(elemType),
                found: typeToString(it),
              });
            } else elemType = u;
          }
          resultType = typeList(elemType);
        }
        break;
      }
      case "RecordLit": {
        const fields: Record<string, SimonType> = Object.create(null);
        const recExpected = expected?.kind === "record" ? expected.fields : undefined;
        for (const f of expr.fields) fields[f.name] = checkExpr(f.value, scope, recExpected?.[f.name], depth + 1);
        resultType = typeRecord(fields);
        break;
      }
      case "RecordUpdateExpr": {
        const baseT = checkExpr(expr.base, scope, expected, depth + 1);
        if (baseT.kind === "hole") {
          for (const f of expr.fields) checkExpr(f.value, scope, undefined, depth + 1);
          resultType = TYPE_HOLE;
        } else if (baseT.kind !== "record") {
          err("NOT_A_RECORD", `Cannot update non-record type '${typeToString(baseT)}'`, expr.base.span, { found: typeToString(baseT) });
          for (const f of expr.fields) checkExpr(f.value, scope, undefined, depth + 1);
        } else {
          for (const f of expr.fields) {
            if (!(f.name in baseT.fields)) {
              err("UNKNOWN_FIELD", `Record has no field '${f.name}'`, f.span, {
                suggestions: closestNames(f.name, Object.keys(baseT.fields)),
              });
              checkExpr(f.value, scope, undefined, depth + 1);
            } else {
              const valT = checkExpr(f.value, scope, baseT.fields[f.name], depth + 1);
              expectType(valT, baseT.fields[f.name]!, f.value.span, scope);
            }
          }
          resultType = baseT;
        }
        break;
      }
      case "PipeExpr": {
        let lhsExpected: SimonType | undefined;
        if (expr.target.kind === "CallExpr") {
          const spec = BUILTIN_MAP.get(expr.target.callee);
          if (spec) {
            const pipedBuiltinArg = (paramIdx: number): Expr | undefined => {
              const targetCall = expr.target as Extract<Expr, { kind: "CallExpr" }>;
              if (paramIdx >= 1 && targetCall.args[paramIdx - 1]) return targetCall.args[paramIdx - 1];
              const pName = spec.paramNames[paramIdx];
              return pName ? targetCall.namedArgs?.find((na) => na.name === pName)?.value : undefined;
            };
            if (spec.paramTypes?.[0]) {
              lhsExpected = spec.paramTypes[0];
            } else if (expr.target.callee === "repeat" || expr.target.callee === "range") {
              lhsExpected = TYPE_NUM;
            } else if (expr.target.callee === "map" || expr.target.callee === "filter") {
              const fnSig = resolveCombinatorFnSig(pipedBuiltinArg(1));
              if (fnSig && fnSig.params.length === 1) {
                if (expr.target.callee === "map" && expected && isOptionType(expected)) {
                  lhsExpected = makeOptionType(fnSig.params[0]!.type);
                } else if (expr.target.callee === "map" && expected && isOutcomeType(expected)) {
                  lhsExpected = makeOutcomeType(fnSig.params[0]!.type);
                } else {
                  lhsExpected = typeList(fnSig.params[0]!.type);
                }
              }
            } else if (
              expr.target.callee === "map_ctx" ||
              expr.target.callee === "filter_ctx" ||
              expr.target.callee === "zip_with"
            ) {
              const fnSig = resolveCombinatorFnSig(pipedBuiltinArg(2));
              if (fnSig && fnSig.params.length === 2) {
                if (expr.target.callee === "map_ctx" && expected && isOptionType(expected)) {
                  lhsExpected = makeOptionType(fnSig.params[0]!.type);
                } else if (expr.target.callee === "map_ctx" && expected && isOutcomeType(expected)) {
                  lhsExpected = makeOutcomeType(fnSig.params[0]!.type);
                } else {
                  lhsExpected = typeList(fnSig.params[0]!.type);
                }
              }
            } else if (expr.target.callee === "fold" || expr.target.callee === "scan") {
              const fnSig = resolveCombinatorFnSig(pipedBuiltinArg(2));
              if (fnSig && fnSig.params.length === 2) lhsExpected = typeList(fnSig.params[1]!.type);
            } else if (expr.target.callee === "and_then") {
              const fnSig = resolveCombinatorFnSig(pipedBuiltinArg(1));
              if (fnSig && fnSig.params.length === 1) {
                if (isOptionType(fnSig.returnType)) lhsExpected = makeOptionType(fnSig.params[0]!.type);
                else if (isOutcomeType(fnSig.returnType)) lhsExpected = makeOutcomeType(fnSig.params[0]!.type);
              }
            } else if (expr.target.callee === "or_else") {
              const fnSig = resolveCombinatorFnSig(pipedBuiltinArg(1));
              if (fnSig && (isOptionType(fnSig.returnType) || isOutcomeType(fnSig.returnType))) {
                lhsExpected = fnSig.returnType;
              }
            } else if (expr.target.callee === "map_err") {
              if (expected && isOutcomeType(expected)) lhsExpected = expected;
            } else if (expr.target.callee === "hold") {
              if (expected?.kind === "record" && "value" in expected.fields) {
                lhsExpected = expected.fields.value;
              }
            } else if (
              (expr.target.callee === "reverse" ||
                expr.target.callee === "slice" ||
                expr.target.callee === "rotate" ||
                expr.target.callee === "cycle" ||
                expr.target.callee === "concat" ||
                expr.target.callee === "interleave") &&
              expected?.kind === "list"
            ) {
              lhsExpected = expected;
            }
          } else {
            const fnSig = lookupFnSig(expr.target.callee);
            if (fnSig) lhsExpected = fnSig.params[0]?.type;
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const pureFn = pureFunctions.get(expr.target.capability);
          if (pureFn) {
            lhsExpected = pureFn.params[0]?.type;
          } else {
            const dotIdx = expr.target.capability.indexOf(".");
            if (dotIdx !== -1) {
              const ns = expr.target.capability.slice(0, dotIdx);
              const fnName = expr.target.capability.slice(dotIdx + 1);
              const dep = importedNamespaces.get(ns);
              const sig = dep?.interface.exportedFunctions.has(fnName) ? dep.functions.get(fnName) : undefined;
              if (sig) lhsExpected = sig.params[0]?.type;
            }
          }
        }

        const leftT = checkExpr(expr.left, scope, lhsExpected, depth + 1);
        if (expr.target.kind === "CallExpr") {
          if (BUILTIN_MAP.has(expr.target.callee)) {
            resultType = checkBuiltinCall(
              expr.target.id,
              expr.target.callee,
              expr.target.args,
              expr.target.namedArgs,
              expr.target.span,
              scope,
              depth,
              { type: leftT, span: expr.left.span },
              expected
            );
            recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
          } else {
            const fnSig = lookupFnSig(expr.target.callee);
            if (!fnSig) {
              err("UNKNOWN_FUNCTION", `Unknown function '${expr.target.callee}'`, expr.target.span, {
                suggestions: closestNames(expr.target.callee, [...BUILTIN_MAP.keys(), ...functions.keys(), ...importedFns.keys()]),
              });
              for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
              for (const na of expr.target.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
            } else {
              recordFnCallEffects(fnSig);
              resolveCallArgs(
                expr.target.id,
                expr.target.callee,
                fnSig.params,
                expr.target.args,
                expr.target.namedArgs,
                { type: leftT, span: expr.left.span },
                expr.target.span,
                scope,
                depth
              );
              resultType = fnSig.returnType;
              recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
            }
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const qualRes = resolveQualifiedFn(expr.target.capability, expr.target.span);
          if (qualRes.status === "found") {
            const fnSig = qualRes.sig;
            recordFnCallEffects(fnSig);
            resolveCallArgs(
              expr.target.id,
              expr.target.capability,
              fnSig.params,
              expr.target.args,
              expr.target.namedArgs,
              { type: leftT, span: expr.left.span },
              expr.target.span,
              scope,
              depth
            );
            resultType = fnSig.returnType;
            recordNode(expr.target.id, "ModuleCall", expr.target.span, resultType, scope);
          } else if (qualRes.status === "error") {
            for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
            for (const na of expr.target.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
          } else {
            const pureFn = pureFunctions.get(expr.target.capability);
            if (pureFn) {
              resolveCallArgs(
                expr.target.id,
                pureFn.name,
                pureFn.params.map((p) => ({ name: p.name, type: p.type })),
                expr.target.args,
                expr.target.namedArgs,
                { type: leftT, span: expr.left.span },
                expr.target.span,
                scope,
                depth
              );
              resultType = pureFn.returnType;
              recordNode(expr.target.id, "PureLibCall", expr.target.span, resultType, scope);
            } else if (context.manifest.capabilities.has(expr.target.capability)) {
              err("PIPE_CAPABILITY_FORBIDDEN", `Cannot pipe into capability constructor '${expr.target.capability}'; call capabilities directly`, expr.target.span);
              for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
              for (const na of expr.target.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
            } else {
              err("PIPE_TARGET_INVALID", `Unknown pipe target '${expr.target.capability}'`, expr.target.span);
              for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
              for (const na of expr.target.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
            }
          }
        } else {
          err("PIPE_TARGET_INVALID", "Right-hand side of '|>' must be a named function or pure library call", expr.target.span);
          checkExpr(expr.target, scope, undefined, depth + 1);
        }
        break;
      }
      case "FieldAccess": {
        if (
          expr.target.kind === "Ident" &&
          !scope.has(expr.target.name) &&
          expr.field.length > 0 &&
          expr.field[0]! >= "A" &&
          expr.field[0]! <= "Z"
        ) {
          const res = resolveVariantCtor(expr.target.name, expr.field, expr.span, expected, true);
          if (res.kind === "found") {
            if (res.ctor.fields.length > 0) {
              err("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.target.name}.${expr.field}' requires fields { ${res.ctor.fields.map((f) => f.name).join(", ")} }`, expr.span);
            } else {
              resolvedCtors.set(expr.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: res.ctor.tag });
            }
            resultType = res.variantType;
            break;
          }
          if (res.kind === "error") {
            resultType = TYPE_HOLE;
            break;
          }
        }
        const targetT = checkExpr(expr.target, scope, undefined, depth + 1);
        if (targetT.kind === "hole") resultType = TYPE_HOLE;
        else if (targetT.kind !== "record") {
          err("NOT_A_RECORD", `Cannot access field '${expr.field}' on type '${typeToString(targetT)}'`, expr.span, { found: typeToString(targetT) });
        } else if (!(expr.field in targetT.fields)) {
          err("UNKNOWN_FIELD", `Record has no field '${expr.field}'`, expr.span, { suggestions: closestNames(expr.field, Object.keys(targetT.fields)) });
        } else {
          resultType = targetT.fields[expr.field]!;
        }
        break;
      }
      case "UnaryExpr": {
        const reqT = expr.op === "-" ? TYPE_NUM : TYPE_BOOL;
        expectType(checkExpr(expr.operand, scope, reqT, depth + 1), reqT, expr.operand.span, scope);
        resultType = reqT;
        break;
      }
      case "BinaryExpr": {
        const hasTimedOperand = expr.left.kind === "TimedExpr" || expr.right.kind === "TimedExpr";
        if (expr.op === "++") {
          expectType(checkExpr(expr.left, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_TEXT, depth + 1), TYPE_TEXT, expr.right.span, scope);
          resultType = TYPE_TEXT;
        } else if (expr.op === "&&" || expr.op === "||") {
          if (hasTimedOperand) {
            err(
              "TIMED_BOOLEAN_REQUIRES_PARENS",
              "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
              expr.span
            );
          }
          expectType(checkExpr(expr.left, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.right.span, scope);
          resultType = TYPE_BOOL;
        } else if (expr.op === "==" || expr.op === "!=") {
          const lt = checkExpr(expr.left, scope, undefined, depth + 1);
          const rt = checkExpr(expr.right, scope, lt, depth + 1);
          if (!unifyTypes(lt, rt)) {
            if ((expr.left.kind === "TimedExpr") !== (expr.right.kind === "TimedExpr")) {
              err(
                "TIMED_BOOLEAN_REQUIRES_PARENS",
                "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
                expr.span
              );
            } else {
              err("TYPE_MISMATCH", `Cannot compare '${typeToString(lt)}' and '${typeToString(rt)}'`, expr.span, { expected: typeToString(lt), found: typeToString(rt) });
            }
          }
          resultType = TYPE_BOOL;
        } else {
          if (
            hasTimedOperand &&
            (expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=")
          ) {
            err(
              "TIMED_BOOLEAN_REQUIRES_PARENS",
              "Boolean or comparison expression with '@' requires parentheses around the boolean operand",
              expr.span
            );
          }
          expectType(checkExpr(expr.left, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_NUM, depth + 1), TYPE_NUM, expr.right.span, scope);
          resultType = expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" ? TYPE_BOOL : TYPE_NUM;
        }
        break;
      }
      case "IfExpr": {
        expectType(checkExpr(expr.cond, scope, TYPE_BOOL, depth + 1), TYPE_BOOL, expr.cond.span, scope);
        const thenT = checkBlock(expr.thenBranch, scope, expected, depth + 1);
        const elseT = checkBlock(expr.elseBranch, scope, expected, depth + 1);
        const unified = unifyTypes(thenT, elseT);
        if (!unified) {
          err("BRANCH_TYPE_MISMATCH", `'if' branches have incompatible types '${typeToString(thenT)}' and '${typeToString(elseT)}'`, expr.span, {
            expected: typeToString(thenT),
            found: typeToString(elseT),
          });
        } else resultType = unified;
        break;
      }
      case "CallExpr": {
        if (BUILTIN_MAP.has(expr.callee)) {
          resultType = checkBuiltinCall(expr.id, expr.callee, expr.args, expr.namedArgs, expr.span, scope, depth, undefined, expected);
        } else {
          const fnSig = lookupFnSig(expr.callee);
          if (!fnSig) {
            if (expr.callee.length > 0 && expr.callee[0]! >= "A" && expr.callee[0]! <= "Z") {
              const res = resolveVariantCtor(undefined, expr.callee, expr.span, expected, true);
              if (res.kind === "builtin_some" || res.kind === "builtin_ok") {
                if (expr.namedArgs && expr.namedArgs.length > 0) {
                  err("NAMED_ARGS_UNSUPPORTED", `Positional constructor '${expr.callee}' does not accept named arguments here`, expr.namedArgs[0]!.span);
                }
                if (expr.args.length !== 1) {
                  err("ARITY_MISMATCH", `Constructor '${expr.callee}' expects 1 argument, got ${expr.args.length}`, expr.span);
                  for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
                  resultType = TYPE_HOLE;
                } else {
                  const valT = checkExpr(expr.args[0]!, scope, undefined, depth + 1);
                  if (containsTypeKind(valT, "action")) {
                    err("NESTED_ACTION_FORBIDDEN", "Variant payload cannot contain action values", expr.args[0]!.span);
                  }
                  const vt = res.kind === "builtin_some" ? makeOptionType(valT) : makeOutcomeType(valT);
                  resolvedCtors.set(expr.id, { typeName: vt.name, typeId: variantFamilyId(vt), tag: expr.callee, singleField: "value" });
                  resultType = vt;
                }
                break;
              }
              if (res.kind === "found") {
                if (res.ctor.fields.length !== 1) {
                  err("ARITY_MISMATCH", `Constructor '${res.ctor.tag}' has ${res.ctor.fields.length} fields; use '${res.ctor.tag} { ... }'`, expr.span);
                  for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
                } else if (expr.args.length !== 1) {
                  err("ARITY_MISMATCH", `Constructor '${res.ctor.tag}' expects 1 argument, got ${expr.args.length}`, expr.span);
                  for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
                } else {
                  const f = res.ctor.fields[0]!;
                  const argT = checkExpr(expr.args[0]!, scope, f.type, depth + 1);
                  expectType(argT, f.type, expr.args[0]!.span, scope);
                  resolvedCtors.set(expr.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: res.ctor.tag, singleField: f.name });
                }
                resultType = res.variantType;
                break;
              }
              if (res.kind === "error") {
                for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
                resultType = TYPE_HOLE;
                break;
              }
            }
            err("UNKNOWN_FUNCTION", `Unknown function '${expr.callee}'`, expr.span, {
              suggestions: closestNames(expr.callee, [...BUILTIN_MAP.keys(), ...functions.keys(), ...importedFns.keys()]),
            });
            for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
            for (const na of expr.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
          } else {
            recordFnCallEffects(fnSig);
            resolveCallArgs(expr.id, expr.callee, fnSig.params, expr.args, expr.namedArgs, undefined, expr.span, scope, depth);
            resultType = fnSig.returnType;
          }
        }
        break;
      }
      case "CapCallExpr": {
        const qualRes = resolveQualifiedFn(expr.capability, expr.span);
        if (qualRes.status === "found") {
          const fnSig = qualRes.sig;
          recordFnCallEffects(fnSig);
          resolveCallArgs(expr.id, expr.capability, fnSig.params, expr.args, expr.namedArgs, undefined, expr.span, scope, depth);
          resultType = fnSig.returnType;
          recordNode(expr.id, "ModuleCall", expr.span, resultType, scope);
          return resultType;
        }
        if (qualRes.status === "error") {
          for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
          for (const na of expr.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
          resultType = TYPE_HOLE;
          break;
        }
        const pureFn = pureFunctions.get(expr.capability);
        if (pureFn) {
          resolveCallArgs(
            expr.id,
            pureFn.name,
            pureFn.params.map((p) => ({ name: p.name, type: p.type })),
            expr.args,
            expr.namedArgs,
            undefined,
            expr.span,
            scope,
            depth
          );
          resultType = pureFn.returnType;
          recordNode(expr.id, "PureLibCall", expr.span, resultType, scope);
          return resultType;
        }
        const contract = context.manifest.capabilities.get(expr.capability);
        if (!contract) {
          err("CAPABILITY_UNKNOWN", `Unknown capability '${expr.capability}'`, expr.span, {
            suggestions: closestNames(expr.capability, context.manifest.capabilities.keys()),
          });
          for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
          for (const na of expr.namedArgs ?? []) checkExpr(na.value, scope, undefined, depth + 1);
          resultType = TYPE_ACTION;
          break;
        }
        if (currentFnName) fnDirectCaps.get(currentFnName)?.add(contract.name);
        if (activeDefault) activeDefault.directCaps.add(contract.name);
        recordCapSpan(contract.name, contract.effect, expr.span);
        if (!hasValidUniqueParamNames(contract.parameters)) {
          if (expr.namedArgs && expr.namedArgs.length > 0) {
            err(
              "NAMED_ARGS_UNSUPPORTED",
              `Host capability '${contract.name}' has duplicate or invalid parameter names and does not accept named arguments`,
              expr.namedArgs[0]!.span,
              { suggestions: ["Pass capability arguments positionally"] }
            );
            for (const na of expr.namedArgs) checkExpr(na.value, scope, undefined, depth + 1);
          }
          if (expr.args.length !== contract.parameters.length) {
            err("CAPABILITY_ARITY", `Capability '${contract.name}' expects ${contract.parameters.length} arguments, got ${expr.args.length}`, expr.span);
          }
          for (let i = 0; i < expr.args.length; i++) {
            const argExpr = expr.args[i]!;
            const p = contract.parameters[i];
            const argT = checkExpr(argExpr, scope, p?.type, depth + 1);
            if (!p) continue;
            if (containsTypeKind(argT, "action")) {
              err("NESTED_ACTION_FORBIDDEN", "Capability arguments cannot contain action values", argExpr.span);
            } else {
              expectType(argT, p.type, argExpr.span, scope);
            }
          }
        } else {
          resolveCallArgs(
            expr.id,
            contract.name,
            contract.parameters.map((p) => ({ name: p.name, type: p.type })),
            expr.args,
            expr.namedArgs,
            undefined,
            expr.span,
            scope,
            depth
          );
          const capBindings = resolvedCalls.get(expr.id)?.bindings;
          if (capBindings) {
            for (let i = 0; i < contract.parameters.length; i++) {
              const p = contract.parameters[i]!;
              const b = capBindings[i];
              if (!b) continue;
              const argExpr =
                b.kind === "pos"
                  ? expr.args[b.index]
                  : b.kind === "named"
                    ? expr.namedArgs?.[b.index]?.value
                    : undefined;
              if (!argExpr) continue;
              const argMeta = nodeMap.get(argExpr.id);
              if (argMeta && containsTypeKind(argMeta.type, "action")) {
                err("NESTED_ACTION_FORBIDDEN", "Capability arguments cannot contain action values", argExpr.span);
              }
              const staticNum =
                argExpr.kind === "NumLit"
                  ? argExpr.value
                  : argExpr.kind === "UnaryExpr" && argExpr.op === "-" && argExpr.operand.kind === "NumLit"
                    ? -argExpr.operand.value
                    : null;
              if (staticNum !== null) {
                const vErr = validateScalarConstraint(p, staticNum, contract.name);
                if (vErr) err(vErr.code, vErr.message, argExpr.span);
              } else if (argExpr.kind === "TextLit") {
                const vErr = validateScalarConstraint(p, argExpr.value, contract.name);
                if (vErr) err(vErr.code, vErr.message, argExpr.span);
              }
            }
          }
        }
        resultType = TYPE_ACTION;
        break;
      }
      case "VariantCtorExpr": {
        const res = resolveVariantCtor(expr.qualifier, expr.tag, expr.span, expected);
        if (res.kind === "builtin_some" || res.kind === "builtin_ok") {
          const valField = expr.fields.find((f) => f.name === "value");
          if (expr.fields.length !== 1 || !valField) {
            err("MISSING_CONSTRUCTOR_FIELD", `Constructor '${expr.tag}' requires exactly field 'value'`, expr.span);
            for (const f of expr.fields) checkExpr(f.value, scope, undefined, depth + 1);
            resultType = TYPE_HOLE;
            break;
          }
          const valT = checkExpr(valField.value, scope, undefined, depth + 1);
          if (containsTypeKind(valT, "action")) {
            err("NESTED_ACTION_FORBIDDEN", "Variant payload cannot contain action values", valField.value.span);
          }
          const vt = res.kind === "builtin_some" ? makeOptionType(valT) : makeOutcomeType(valT);
          resolvedCtors.set(expr.id, { typeName: vt.name, typeId: variantFamilyId(vt), tag: expr.tag });
          resultType = vt;
          break;
        }
        if (res.kind !== "found") {
          for (const f of expr.fields) checkExpr(f.value, scope, undefined, depth + 1);
          resultType = TYPE_HOLE;
          break;
        }
        const ctor = res.ctor;
        const expectedMap = new Map(ctor.fields.map((f) => [f.name, f.type]));
        const provided = new Set<string>();
        for (const f of expr.fields) {
          provided.add(f.name);
          const ft = expectedMap.get(f.name);
          if (!ft) {
            err("UNKNOWN_FIELD", `Constructor '${ctor.tag}' has no field '${f.name}'`, f.span, {
              suggestions: closestNames(f.name, ctor.fields.map((cf) => cf.name)),
            });
            checkExpr(f.value, scope, undefined, depth + 1);
          } else {
            const valT = checkExpr(f.value, scope, ft, depth + 1);
            if (containsTypeKind(valT, "action")) {
              err("NESTED_ACTION_FORBIDDEN", "Variant payload cannot contain action values", f.value.span);
            } else {
              expectType(valT, ft, f.value.span, scope);
            }
          }
        }
        for (const cf of ctor.fields) {
          if (!provided.has(cf.name)) {
            err("MISSING_CONSTRUCTOR_FIELD", `Constructor '${ctor.tag}' missing required field '${cf.name}: ${typeToString(cf.type)}'`, expr.span);
          }
        }
        resolvedCtors.set(expr.id, { typeName: res.variantType.name, typeId: variantFamilyId(res.variantType), tag: ctor.tag });
        resultType = res.variantType;
        break;
      }
      case "MatchExpr": {
        const scrutT = checkExpr(expr.scrutinee, scope, undefined, depth + 1);
        const patMatrix: PatCell[][] = [];
        let branchType: SimonType | undefined = expected;
        for (const arm of expr.arms) {
          const armScope = new Map(scope);
          const boundNames = new Set<string>();
          const cell = checkPattern(arm.pattern, scrutT, armScope, boundNames, depth + 1);
          if (scrutT.kind !== "hole" && !patternBudget.exhausted) {
            const useRes = isPatternUseful(patMatrix, [scrutT], [cell], patternBudget);
            if (useRes.kind === "unreachable") {
              err("UNREACHABLE_MATCH_CASE", "Match arm is unreachable (covered by earlier arms)", arm.pattern.span, {
                suggestions: ["Remove or reorder this match arm"],
              });
            } else if (useRes.kind === "budget_exhausted") {
              err(
                "MATCH_ANALYSIS_LIMIT",
                `Pattern match usefulness analysis exceeded maxPatternWork (${limits.maxPatternWork}); ${useRes.reason}`,
                arm.pattern.span,
                {
                  suggestions: [
                    "Simplify nested or wide pattern combinations",
                    "Add an explicit wildcard '_' catch-all arm",
                    "Increase limits.maxPatternWork if this matrix is intentional",
                  ],
                }
              );
            }
          }
          patMatrix.push([cell]);
          const armT = checkBlock(arm.body, armScope, branchType, depth + 1);
          if (!branchType) {
            branchType = armT;
          } else {
            const u = unifyTypes(branchType, armT);
            if (!u) {
              err("BRANCH_TYPE_MISMATCH", `Match arm returns '${typeToString(armT)}', expected '${typeToString(branchType)}'`, arm.body.result.span, {
                expected: typeToString(branchType),
                found: typeToString(armT),
              });
            } else {
              branchType = u;
            }
          }
        }
        if (scrutT.kind !== "hole" && !patternBudget.exhausted) {
          const exhRes = findMissingWitness(patMatrix, [scrutT], patternBudget);
          if (exhRes.kind === "missing") {
            const wStr = formatWitness(exhRes.witness[0]!);
            err("NON_EXHAUSTIVE_MATCH", `Non-exhaustive match on '${typeToString(scrutT)}'; missing case '${wStr}'`, expr.span, {
              suggestions: [`Add match arm '${wStr} => ...'`],
            });
          } else if (exhRes.kind === "budget_exhausted") {
            err(
              "MATCH_ANALYSIS_LIMIT",
              `Pattern match exhaustiveness analysis exceeded maxPatternWork (${limits.maxPatternWork}); ${exhRes.reason}`,
              expr.span,
              {
                suggestions: [
                  "Simplify nested or wide pattern combinations",
                  "Add an explicit wildcard '_' catch-all arm",
                  "Increase limits.maxPatternWork if this matrix is intentional",
                ],
              }
            );
          }
        }
        resultType = branchType ?? TYPE_HOLE;
        break;
      }
    }
    recordNode(expr.id, expr.kind, expr.span, resultType, scope);
    return resultType;
  };

  const resolveCallArgs = (
    callId: number,
    calleeName: string,
    formalParams: readonly { readonly name: string; readonly type: SimonType; readonly hasDefault?: boolean }[],
    posArgs: readonly Expr[],
    namedArgs: readonly NamedArg[] | undefined,
    pipeLhs: { readonly type: SimonType; readonly span: Span } | undefined,
    callSpan: Span,
    scope: ReadonlyMap<string, SimonType>,
    depth: number,
    skipTypeCheck = false
  ): boolean => {
    const startIdx = pipeLhs ? 1 : 0;
    const bindings: (
      | { readonly kind: "pipe_lhs" }
      | { readonly kind: "pos"; readonly index: number }
      | { readonly kind: "named"; readonly index: number }
      | { readonly kind: "default" }
      | null
    )[] = new Array(formalParams.length).fill(null);
    let hasErr = false;

    if (pipeLhs) {
      if (formalParams.length === 0) {
        hasErr = true;
        err("ARITY_MISMATCH", `Function '${calleeName}' takes 0 arguments, cannot receive pipe input`, callSpan);
      } else {
        bindings[0] = { kind: "pipe_lhs" };
        if (!skipTypeCheck) expectType(pipeLhs.type, formalParams[0]!.type, pipeLhs.span, scope);
      }
    }

    if (startIdx + posArgs.length > formalParams.length) {
      hasErr = true;
      err(
        "ARITY_MISMATCH",
        `Function '${calleeName}' expects at most ${formalParams.length} arguments, got ${startIdx + posArgs.length}`,
        callSpan
      );
    }

    for (let i = 0; i < posArgs.length; i++) {
      const pIdx = startIdx + i;
      const paramT = formalParams[pIdx]?.type;
      if (!skipTypeCheck) {
        const argT = checkExpr(posArgs[i]!, scope, paramT, depth + 1);
        if (paramT) expectType(argT, paramT, posArgs[i]!.span, scope);
      }
      if (pIdx < formalParams.length) bindings[pIdx] = { kind: "pos", index: i };
    }

    if (namedArgs) {
      const paramNames = formalParams.map((p) => p.name);
      const supplied = new Set(namedArgs.map((arg) => arg.name));
      const available = paramNames.filter((name, i) => bindings[i] === null && !supplied.has(name));
      for (let ni = 0; ni < namedArgs.length; ni++) {
        const na = namedArgs[ni]!;
        const pIdx = formalParams.findIndex((p) => p.name === na.name);
        if (pIdx < 0) {
          hasErr = true;
          err("UNKNOWN_NAMED_ARG", `Unknown parameter '${na.name}' for '${calleeName}'`, na.span, {
            suggestions: [
              ...closestNames(na.name, available).map((name) => `Did you mean '${name}:'?`),
              `Valid parameters: ${paramNames.join(", ")}`,
            ],
          });
          if (!skipTypeCheck) checkExpr(na.value, scope, undefined, depth + 1);
          continue;
        }
        const paramT = formalParams[pIdx]!.type;
        if (!skipTypeCheck) {
          const argT = checkExpr(na.value, scope, paramT, depth + 1);
          expectType(argT, paramT, na.value.span, scope);
        }
        if (bindings[pIdx] !== null) {
          hasErr = true;
          err("DUPLICATE_NAMED_ARG", `Parameter '${na.name}' for '${calleeName}' is already supplied`, na.span, {
            suggestions: [`Remove duplicate '${na.name}: ...' argument`],
          });
          continue;
        }
        bindings[pIdx] = { kind: "named", index: ni };
      }
    }

    const finalBindings: ResolvedCallPlan["bindings"][number][] = [];
    for (let i = 0; i < formalParams.length; i++) {
      const b = bindings[i];
      if (b !== null && b !== undefined) {
        finalBindings.push(b);
      } else if (formalParams[i]!.hasDefault) {
        finalBindings.push({ kind: "default" });
      } else {
        hasErr = true;
        err(
          "MISSING_REQUIRED_ARG",
          `Missing required argument '${formalParams[i]!.name}: ${typeToString(formalParams[i]!.type)}' for '${calleeName}'`,
          callSpan,
          { suggestions: [`Provide '${formalParams[i]!.name}: ...'`] }
        );
        finalBindings.push({ kind: "default" });
      }
    }
    resolvedCalls.set(callId, { bindings: finalBindings });
    return !hasErr;
  };

  for (const sig of functions.values()) {
    currentFnName = sig.name;
    for (const p of sig.params) {
      if (p.defaultValue) {
        const dc: DefaultEffectCheck = {
          fnName: sig.name,
          paramName: p.name,
          span: p.defaultValue.span,
          directCaps: new Set(),
          calledLocalFns: new Set(),
        };
        defaultChecks.push(dc);
        const prevDefault: DefaultEffectCheck | null = activeDefault;
        activeDefault = dc;
        const defT = checkExpr(p.defaultValue, new Map(), p.type);
        activeDefault = prevDefault;
        expectType(
          defT,
          p.type,
          p.defaultValue.span,
          new Map(),
          `Default value for '${p.name}' has type '${typeToString(defT)}', expected '${typeToString(p.type)}'`
        );
      }
    }
    const scope = new Map<string, SimonType>();
    for (const p of sig.params) scope.set(p.name, p.type);
    const actualRet = checkBlock(sig.decl.body, scope, sig.returnType);
    expectType(actualRet, sig.returnType, sig.decl.body.result.span, scope, `Function '${sig.name}' returns '${typeToString(actualRet)}', expected '${typeToString(sig.returnType)}'`);
  }
  currentFnName = null;

  // 4. Static call-graph cycle detection
  const color = new Map<string, 0 | 1 | 2>();
  const dfsCycle = (fnName: string, stack: string[]) => {
    color.set(fnName, 1);
    for (const next of callEdges.get(fnName) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        const cycle = [...stack.slice(stack.indexOf(next)), next].join(" -> ");
        err("RECURSION_FORBIDDEN", `Recursive call cycle detected: ${cycle}`, functions.get(fnName)!.decl.span);
      } else if (c === 0) dfsCycle(next, [...stack, next]);
    }
    color.set(fnName, 2);
  };
  for (const fnName of functions.keys()) {
    if ((color.get(fnName) ?? 0) === 0) dfsCycle(fnName, [fnName]);
  }

  const transitiveCapsCache = new Map<string, ReadonlySet<string>>();
  const getTransitiveCaps = (fnName: string, visiting = new Set<string>()): ReadonlySet<string> => {
    const cached = transitiveCapsCache.get(fnName);
    if (cached) return cached;
    if (visiting.has(fnName)) return new Set();
    visiting.add(fnName);
    const out = new Set<string>(fnDirectCaps.get(fnName) ?? []);
    for (const next of callEdges.get(fnName) ?? []) {
      for (const c of getTransitiveCaps(next, visiting)) out.add(c);
    }
    visiting.delete(fnName);
    transitiveCapsCache.set(fnName, out);
    return out;
  };

  for (const dc of defaultChecks) {
    const caps = new Set<string>(dc.directCaps);
    for (const callee of dc.calledLocalFns) {
      for (const c of getTransitiveCaps(callee)) caps.add(c);
    }
    if (caps.size > 0) {
      const sortedCaps = Array.from(caps).sort();
      err(
        "DEFAULT_VALUE_EFFECT_FORBIDDEN",
        `Default value for parameter '${dc.paramName}' of '${dc.fnName}' cannot construct host capability actions (uses: ${sortedCaps.join(", ")})`,
        dc.span,
        { suggestions: ["Use a pure expression as the default value"] }
      );
    }
  }

  const functionSummaries = params.summaryAnalyzer
    ? params.summaryAnalyzer({
        moduleId: moduleId ?? "<main>",
        functions,
        linkedDeps,
        importedNamespaces,
        importedFns,
        pureFunctions,
        manifest: context.manifest,
        nodeMap,
        resolvedCtors,
        resolvedCalls,
        programValid: diagnostics.length === 0 && holes.length === 0 && !params.hasExternalErrors,
        limits,
        budget: summaryBudget,
      })
    : undefined;

  for (const h of handlers.values()) {
    const scope = new Map<string, SimonType>();
    if (h.decl.params.length === 1 && h.eventType) scope.set(h.decl.params[0]!.name, h.eventType);
    else if (h.decl.params.length === 2 && h.stateType && h.eventType) {
      scope.set(h.decl.params[0]!.name, h.stateType);
      scope.set(h.decl.params[1]!.name, h.eventType);
    }
    const actualRet = checkBlock(h.decl.body, scope, h.returnType);
    expectType(actualRet, h.returnType, h.decl.body.result.span, scope, `Handler '${h.event}' returns '${typeToString(actualRet)}', expected '${typeToString(h.returnType)}'`);
  }

  const requiredCapabilities: RequiredCapability[] = Array.from(capSpans.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, v]) => ({
      name,
      effect: v.effect,
      spans: Object.freeze(v.spans.slice().sort(compareSpans)),
    }));

  let linkedModule: LinkedModule | undefined;
  if (buildLinkedModule && moduleId !== undefined) {
    const exportedTypes = new Map<string, ExportedTypeInfo>();
    for (const ta of ast.typeAliases) {
      if (exportedTypeNames.has(ta.name) && resolvedAliases.has(ta.name)) {
        exportedTypes.set(ta.name, {
          name: ta.name,
          kind: "alias",
          type: resolvedAliases.get(ta.name)!,
          span: tagSpan(ta.span),
        });
      }
    }
    for (const vd of ast.variants ?? []) {
      if (exportedTypeNames.has(vd.name) && resolvedVariants.has(vd.name)) {
        exportedTypes.set(vd.name, {
          name: vd.name,
          kind: "variant",
          type: resolvedVariants.get(vd.name)!,
          span: tagSpan(vd.span),
        });
      }
    }
    const exportedFunctions = new Map<string, ExportedFnInfo>();
    const reqCapNames = Object.freeze(requiredCapabilities.map((c) => c.name).sort());
    for (const sig of functions.values()) {
      if (sig.exported) {
        exportedFunctions.set(sig.name, {
          name: sig.name,
          params: sig.params.map((p) => ({
            name: p.name,
            type: p.type,
            ...(p.hasDefault ? { hasDefault: true } : {}),
            ...(p.defaultValue ? { defaultSource: formatExpr(p.defaultValue) } : {}),
          })),
          returnType: sig.returnType,
          requiredCapabilities: Object.freeze(Array.from(getTransitiveCaps(sig.name)).sort()),
          span: tagSpan(sig.decl.span),
        });
      }
    }
    const version = params.version ?? ast.moduleDecl?.version ?? "1";
    const ifaceCanon = {
      interfaceVersion: 1,
      moduleId,
      version,
      types: Array.from(exportedTypes.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((t) => [t.name, typeToString(t.type)]),
      fns: Array.from(exportedFunctions.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((f) => [
          f.name,
          f.params.map((p) => [p.name, typeToString(p.type), Boolean(p.hasDefault), p.defaultSource ?? null]),
          typeToString(f.returnType),
          f.requiredCapabilities,
        ]),
      deps: depInfos.map((d) => [d.moduleId, d.version, d.interfaceDigest]),
    };
    const interfaceDigest = `sha256:${sha256Hex(JSON.stringify(ifaceCanon))}`;
    const iface: ModuleInterface = {
      interfaceVersion: 1,
      moduleId,
      version,
      sourceDigest,
      interfaceDigest,
      exportedTypes,
      exportedFunctions,
      dependencies: Object.freeze([...depInfos]),
    };
    linkedModule = Object.freeze({
      moduleId,
      version,
      source,
      sourceDigest,
      ...(params.summary !== undefined ? { summary: params.summary } : {}),
      ...(params.domains !== undefined ? { domains: params.domains } : {}),
      interface: iface,
      ast,
      functions,
      privateFnNames,
      privateTypeNames,
      fnBindings,
      nodeMap,
      resolvedCtors,
      resolvedCalls,
      ...(functionSummaries ? { functionSummaries } : {}),
      requiredCapabilities: Object.freeze(requiredCapabilities),
    });
  }

  return {
    diagnostics,
    holes,
    functions,
    handlers,
    requiredCapabilities,
    nodeMap,
    resolvedCtors,
    resolvedCalls,
    functionSummaries,
    linkedModule,
  };
}

export function checkAstCore(
  ast: Program,
  source: string,
  syntax: "canonical" | "compact",
  context: Context,
  precomputedRevision?: string,
  summaryAnalyzer?: SummaryAnalyzerFn
): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const baseRevision = precomputedRevision ?? `sha256:${sha256Hex(source)}`;

  if (ast.nodeCount > limits.maxAstNodes) {
    return makeInvalidResult(
      baseRevision,
      source,
      syntax,
      [
        {
          code: "AST_TOO_LARGE",
          severity: "error",
          message: `AST node count ${ast.nodeCount} exceeds maxAstNodes (${limits.maxAstNodes})`,
          span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 },
        },
      ],
      context,
      limits
    );
  }

  const pureReg = registerPureLibraries(context, limits);
  const patternBudget = createExhaustivenessBudget(limits.maxPatternWork);
  const summaryBudget = new ResourceBudget("summary", { work: limits.maxSummaryWork, bytes: limits.maxSummaryBytes });
  const hasModules = Boolean((ast.imports && ast.imports.length > 0) || ast.moduleDecl);

  if (!hasModules) {
    const res = checkSingleModule({
      ast,
      source,
      sourceDigest: baseRevision,
      context,
      limits,
      pureFunctions: pureReg.pureFunctions,
      linkedDeps: new Map(),
      depInfos: [],
      buildLinkedModule: false,
      patternBudget,
      summaryBudget,
      summaryAnalyzer,
      hasExternalErrors: pureReg.diagnostics.length > 0,
    });
    const allDiags = [...pureReg.diagnostics, ...res.diagnostics].slice(0, limits.maxDiagnostics);
    const status = allDiags.length > 0 ? "invalid" : res.holes.length > 0 ? "incomplete" : "valid";
    const cp: CheckedProgram = Object.freeze({
      status,
      revision: baseRevision,
      source,
      syntax,
      ast,
      diagnostics: Object.freeze(allDiags),
      holes: Object.freeze(res.holes),
      functions: res.functions,
      handlers: res.handlers,
      requiredCapabilities: Object.freeze(res.requiredCapabilities),
      nodeMap: res.nodeMap,
      manifest: context.manifest,
      pureFunctions: pureReg.pureFunctions,
      libraryIds: Object.freeze(pureReg.libraryIds),
      limits,
      resolvedCtors: res.resolvedCtors,
      resolvedCalls: res.resolvedCalls,
      ...(res.functionSummaries ? { functionSummaries: res.functionSummaries } : {}),
      summaryAvailability: res.functionSummaries ? "available" : "unavailable",
    });
    VALID_CHECKED_PROGRAMS.add(cp);
    return cp;
  }

  const rootId = ast.moduleDecl?.moduleId ?? "<main>";
  const checkedModules = new Map<string, LinkedModule>();
  const moduleSubtreeHeight = new Map<string, number>();
  const moduleOrder: string[] = [];
  const visiting = new Set<string>();
  const stack: string[] = [rootId];
  const graphDiagnostics: Diagnostic[] = [...pureReg.diagnostics];

  const graphBudget = new ResourceBudget("module_graph", {
    modules: limits.maxModules,
    sourceBytes: limits.maxTotalSourceBytes,
    astNodes: limits.maxTotalAstNodes,
  });
  let maxDepthReached = 0;

  const pushGraphErr = (
    code: string,
    message: string,
    span: Span,
    modId?: string,
    suggestions?: readonly string[]
  ) => {
    if (graphDiagnostics.length < limits.maxDiagnostics) {
      const taggedSpan = modId && !span.moduleId ? { ...span, moduleId: modId } : span;
      graphDiagnostics.push({
        code,
        severity: "error",
        message,
        span: taggedSpan,
        ...(modId ? { moduleId: modId } : {}),
        ...(suggestions ? { suggestions } : {}),
      });
    }
  };

  graphBudget.charge("modules", 1);
  if (!graphBudget.charge("sourceBytes", utf8ByteLength(source)).ok) {
    pushGraphErr(
      "TOTAL_SOURCE_TOO_LARGE",
      `Aggregate source size ${graphBudget.getUsed("sourceBytes")} exceeds maxTotalSourceBytes (${limits.maxTotalSourceBytes})`,
      { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 },
      rootId,
      ["Reduce total module source size or split unused dependencies"]
    );
  }
  graphBudget.charge("astNodes", ast.nodeCount);

  const visitDep = (
    targetId: string,
    importSpan: Span,
    hashPin: string | undefined,
    depth: number,
    requesterId: string
  ): LinkedModule | null => {
    if (depth > maxDepthReached) maxDepthReached = depth;
    if (depth > limits.maxModuleDepth) {
      pushGraphErr(
        "MODULE_DEPTH_EXCEEDED",
        `Module dependency depth ${depth} exceeds maxModuleDepth (${limits.maxModuleDepth})`,
        importSpan,
        requesterId,
        ["Flatten the module dependency chain or increase limits.maxModuleDepth"]
      );
      return null;
    }
    if (targetId === rootId || visiting.has(targetId)) {
      const idx = stack.indexOf(targetId);
      const cycle = [...(idx !== -1 ? stack.slice(idx) : stack), targetId].join(" -> ");
      pushGraphErr(
        "CYCLIC_MODULE_DEPENDENCY",
        `Cyclic module dependency detected: ${cycle}`,
        importSpan,
        requesterId,
        ["Break the import cycle by extracting shared types/functions into a separate module"]
      );
      return null;
    }
    const existing = checkedModules.get(targetId);
    if (existing) {
      const effectiveDepth = depth + (moduleSubtreeHeight.get(targetId) ?? 0);
      if (effectiveDepth > maxDepthReached) maxDepthReached = effectiveDepth;
      if (effectiveDepth > limits.maxModuleDepth) {
        pushGraphErr(
          "MODULE_DEPTH_EXCEEDED",
          `Module dependency depth ${effectiveDepth} (via '${targetId}') exceeds maxModuleDepth (${limits.maxModuleDepth})`,
          importSpan,
          requesterId,
          ["Flatten the module dependency chain or increase limits.maxModuleDepth"]
        );
        return null;
      }
      if (hashPin && hashPin !== existing.sourceDigest) {
        pushGraphErr(
          "MODULE_HASH_MISMATCH",
          `Module '${targetId}' digest '${existing.sourceDigest}' does not match pinned '${hashPin}'`,
          importSpan,
          requesterId,
          [`Update the import digest pin to '${existing.sourceDigest}' or restore the expected module version`]
        );
      }
      return existing;
    }
    if (!graphBudget.charge("modules", 1).ok) {
      pushGraphErr(
        "MODULE_LIMIT_EXCEEDED",
        `Module count exceeds maxModules (${limits.maxModules})`,
        importSpan,
        requesterId,
        ["Reduce the number of imported modules or increase limits.maxModules"]
      );
      return null;
    }
    if (!context.moduleResolver) {
      pushGraphErr(
        "MODULE_RESOLVER_MISSING",
        `Cannot resolve import '${targetId}': no offline moduleResolver provided`,
        importSpan,
        requesterId,
        ["Provide an offline Context.moduleResolver (or --module-dir on the CLI)"]
      );
      return null;
    }
    const resolved = context.moduleResolver.resolve(targetId);
    if (!resolved) {
      pushGraphErr(
        "MODULE_NOT_FOUND",
        `Module '${targetId}' not found in offline resolver`,
        importSpan,
        requesterId,
        ["Check the module ID spelling or register the module in the offline resolver"]
      );
      return null;
    }
    if (resolved.error) {
      pushGraphErr(
        resolved.error.code,
        resolved.error.message,
        importSpan,
        requesterId,
        ["Reduce module source size below limits.maxSourceBytes"]
      );
      return null;
    }
    if (resolved.moduleId !== targetId) {
      pushGraphErr(
        "MODULE_ID_MISMATCH",
        `Resolver returned moduleId '${resolved.moduleId}' for requested '${targetId}'`,
        importSpan,
        requesterId,
        [`Ensure the resolved module declares 'module ${targetId}'`]
      );
      return null;
    }

    // Pre-hash and pre-parse size validation to avoid allocating/hashing/parsing oversized modules
    if (resolved.source.length > limits.maxSourceBytes * 3) {
      pushGraphErr(
        "SOURCE_TOO_LARGE",
        `Module '${targetId}' source length (${resolved.source.length} chars) exceeds maxSourceBytes (${limits.maxSourceBytes})`,
        importSpan,
        requesterId,
        ["Reduce module source size below limits.maxSourceBytes"]
      );
      return null;
    }
    const depBytes = utf8ByteLength(resolved.source);
    if (depBytes > limits.maxSourceBytes) {
      pushGraphErr(
        "SOURCE_TOO_LARGE",
        `Module '${targetId}' size (${depBytes} bytes) exceeds maxSourceBytes (${limits.maxSourceBytes})`,
        importSpan,
        requesterId,
        ["Reduce module source size below limits.maxSourceBytes"]
      );
      return null;
    }
    if (!graphBudget.charge("sourceBytes", depBytes).ok) {
      pushGraphErr(
        "TOTAL_SOURCE_TOO_LARGE",
        `Aggregate module source size ${graphBudget.getUsed("sourceBytes")} exceeds maxTotalSourceBytes (${limits.maxTotalSourceBytes})`,
        importSpan,
        requesterId,
        ["Reduce total module source size or split unused dependencies"]
      );
      return null;
    }

    const depSourceDigest = `sha256:${sha256Hex(resolved.source)}`;
    if (resolved.expectedDigest && resolved.expectedDigest !== depSourceDigest) {
      pushGraphErr(
        "MODULE_HASH_MISMATCH",
        `Module '${targetId}' digest '${depSourceDigest}' does not match expected '${resolved.expectedDigest}'`,
        importSpan,
        requesterId,
        ["Refresh dependencies or verify the module source matches expectedDigest"]
      );
      return null;
    }
    if (hashPin && hashPin !== depSourceDigest) {
      pushGraphErr(
        "MODULE_HASH_MISMATCH",
        `Module '${targetId}' digest '${depSourceDigest}' does not match pinned '${hashPin}'`,
        importSpan,
        requesterId,
        [`Update the import digest pin to '${depSourceDigest}' or restore the expected module version`]
      );
      return null;
    }

    const parsedDep = parse(resolved.source, limits, targetId);
    if (!parsedDep.ast || parsedDep.diagnostics.length > 0) {
      for (const d of parsedDep.diagnostics) {
        if (graphDiagnostics.length < limits.maxDiagnostics) graphDiagnostics.push(d);
      }
      return null;
    }

    const depAst = parsedDep.ast;
    if (!graphBudget.charge("astNodes", depAst.nodeCount).ok) {
      pushGraphErr(
        "TOTAL_AST_TOO_LARGE",
        `Aggregate AST node count ${graphBudget.getUsed("astNodes")} exceeds maxTotalAstNodes (${limits.maxTotalAstNodes})`,
        importSpan,
        requesterId,
        ["Reduce aggregate AST complexity or increase limits.maxTotalAstNodes"]
      );
      return null;
    }

    if (depAst.moduleDecl && depAst.moduleDecl.moduleId !== targetId) {
      pushGraphErr(
        "MODULE_ID_MISMATCH",
        `Module file declares 'module ${depAst.moduleDecl.moduleId}', expected '${targetId}'`,
        depAst.moduleDecl.span,
        targetId,
        [`Rename the module header to 'module ${targetId}'`]
      );
      return null;
    }
    if (depAst.handlers.length > 0) {
      pushGraphErr(
        "HANDLER_IN_LIBRARY_FORBIDDEN",
        `Imported module '${targetId}' cannot declare event handlers ('on')`,
        depAst.handlers[0]!.span,
        targetId,
        ["Move event handlers to the root program and export pure functions from the library module"]
      );
    }

    visiting.add(targetId);
    stack.push(targetId);
    const depDeps = new Map<string, LinkedModule>();
    const depInfos: ModuleDependencyInfo[] = [];
    let maxChildHeight = -1;
    for (const subImp of depAst.imports ?? []) {
      const subLinked = visitDep(subImp.moduleId, subImp.span, subImp.hashPin, depth + 1, targetId);
      if (subLinked) {
        depDeps.set(subImp.moduleId, subLinked);
        const childH = moduleSubtreeHeight.get(subImp.moduleId) ?? 0;
        if (childH > maxChildHeight) maxChildHeight = childH;
        depInfos.push({
          moduleId: subLinked.moduleId,
          version: subLinked.version,
          sourceDigest: subLinked.sourceDigest,
          interfaceDigest: subLinked.interface.interfaceDigest,
        });
      }
    }
    stack.pop();
    visiting.delete(targetId);
    const myHeight = maxChildHeight >= 0 ? maxChildHeight + 1 : 0;
    moduleSubtreeHeight.set(targetId, myHeight);
    if (depth + myHeight > maxDepthReached) maxDepthReached = depth + myHeight;

    const depCheck = checkSingleModule({
      ast: depAst,
      source: resolved.source,
      sourceDigest: depSourceDigest,
      context,
      limits,
      pureFunctions: pureReg.pureFunctions,
      moduleId: targetId,
      version: resolved.version ?? depAst.moduleDecl?.version ?? "1",
      summary: resolved.summary,
      domains: resolved.domains,
      linkedDeps: depDeps,
      depInfos,
      buildLinkedModule: true,
      patternBudget,
      summaryBudget,
      summaryAnalyzer,
    });
    for (const d of depCheck.diagnostics) {
      if (graphDiagnostics.length < limits.maxDiagnostics) graphDiagnostics.push(d);
    }
    for (const h of depCheck.holes) {
      // Holes inside imported modules are errors: imported libraries must be complete
      pushGraphErr("INCOMPLETE_IMPORTED_MODULE", `Imported module '${targetId}' contains unresolved hole '?${h.name}'`, h.span, targetId);
    }
    if (!depCheck.linkedModule) return null;
    checkedModules.set(targetId, depCheck.linkedModule);
    moduleOrder.push(targetId);
    return depCheck.linkedModule;
  };

  const rootDeps = new Map<string, LinkedModule>();
  const rootDepInfos: ModuleDependencyInfo[] = [];
  for (const imp of ast.imports ?? []) {
    const linked = visitDep(imp.moduleId, imp.span, imp.hashPin, 1, rootId);
    if (linked) {
      rootDeps.set(imp.moduleId, linked);
      rootDepInfos.push({
        moduleId: linked.moduleId,
        version: linked.version,
        sourceDigest: linked.sourceDigest,
        interfaceDigest: linked.interface.interfaceDigest,
      });
    }
  }

  const rootRes = checkSingleModule({
    ast,
    source,
    sourceDigest: baseRevision,
    context,
    limits,
    pureFunctions: pureReg.pureFunctions,
    moduleId: rootId,
    version: ast.moduleDecl?.version ?? "1",
    linkedDeps: rootDeps,
    depInfos: rootDepInfos,
    buildLinkedModule: true,
    patternBudget,
    summaryBudget,
    summaryAnalyzer,
    hasExternalErrors: pureReg.diagnostics.length > 0 || graphDiagnostics.length > 0,
  });

  if (rootRes.linkedModule) {
    checkedModules.set(rootId, rootRes.linkedModule);
    moduleOrder.push(rootId);
  }

  const allDiags = [...graphDiagnostics, ...rootRes.diagnostics].slice(0, limits.maxDiagnostics);
  const status = allDiags.length > 0 ? "invalid" : rootRes.holes.length > 0 ? "incomplete" : "valid";
  const compositeRevision =
    moduleOrder.length > 1
      ? `sha256:${sha256Hex(
          JSON.stringify({
            source,
            deps: moduleOrder
              .filter((m) => m !== rootId)
              .map((m) => [m, checkedModules.get(m)!.sourceDigest]),
          })
        )}`
      : baseRevision;

  const metrics: ModuleGraphMetrics = Object.freeze({
    moduleCount: moduleOrder.length,
    maxDepthReached,
    totalSourceBytes: graphBudget.getUsed("sourceBytes"),
    totalAstNodes: graphBudget.getUsed("astNodes"),
    uniqueModulesChecked: checkedModules.size,
  });

  const cp: CheckedProgram = Object.freeze({
    status,
    revision: compositeRevision,
    source,
    syntax,
    moduleId: rootId,
    ast,
    diagnostics: Object.freeze(allDiags),
    holes: Object.freeze(rootRes.holes),
    functions: rootRes.functions,
    handlers: rootRes.handlers,
    requiredCapabilities: Object.freeze(rootRes.requiredCapabilities),
    nodeMap: rootRes.nodeMap,
    manifest: context.manifest,
    pureFunctions: pureReg.pureFunctions,
    libraryIds: Object.freeze(pureReg.libraryIds),
    limits,
    linkedModules: checkedModules,
    moduleOrder: Object.freeze(moduleOrder),
    moduleGraphMetrics: metrics,
    resolvedCtors: rootRes.resolvedCtors,
    resolvedCalls: rootRes.resolvedCalls,
    ...(rootRes.functionSummaries ? { functionSummaries: rootRes.functionSummaries } : {}),
    summaryAvailability: rootRes.functionSummaries ? "available" : "unavailable",
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}

export function checkAst(
  ast: Program,
  source: string,
  syntax: "canonical" | "compact",
  context: Context,
  precomputedRevision?: string
): CheckedProgram {
  return checkAstCore(ast, source, syntax, context, precomputedRevision);
}
