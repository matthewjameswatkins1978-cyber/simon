import { BUILTIN_MAP } from "./builtins.js";
import { validateScalarConstraint } from "./data.js";
import { sha256Hex } from "./hash.js";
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
  HoleInfo,
  isAssignable,
  NodeMeta,
  Program,
  PureFnContract,
  RequiredCapability,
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
  typeList,
  typeRecord,
  typeToString,
  unifyTypes,
} from "./types.js";

const VALID_CHECKED_PROGRAMS = new WeakSet<CheckedProgram>();

export function isCheckedProgramAuthentic(cp: CheckedProgram): boolean {
  return VALID_CHECKED_PROGRAMS.has(cp);
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i]![0] = i;
  for (let j = 0; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  return dp[a.length]![b.length]!;
}

function closestNames(target: string, candidates: Iterable<string>): string[] {
  const scored: { name: string; d: number }[] = [];
  for (const name of candidates) {
    const d = levenshtein(target, name);
    if (d <= Math.max(2, Math.floor(target.length / 2))) scored.push({ name, d });
  }
  scored.sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  return scored.slice(0, 3).map((s) => s.name);
}

const PRIMITIVE_TYPES: Readonly<Record<string, SimonType>> = {
  num: TYPE_NUM,
  bool: TYPE_BOOL,
  text: TYPE_TEXT,
  unit: TYPE_UNIT,
  action: TYPE_ACTION,
};

function makeInvalidResult(
  revision: string,
  source: string,
  syntax: "canonical" | "compact",
  diagnostics: readonly Diagnostic[],
  context: Context,
  limits: typeof DEFAULT_LIMITS
): CheckedProgram {
  const cp: CheckedProgram = Object.freeze({
    status: "invalid",
    revision,
    source,
    syntax,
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
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}

export function check(source: string, context: Context): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const parsed = parse(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return makeInvalidResult(revision, source, "canonical", parsed.diagnostics, context, limits);
  }
  return checkAst(parsed.ast, source, "canonical", context, revision);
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

export function checkAst(
  ast: Program,
  source: string,
  syntax: "canonical" | "compact",
  context: Context,
  precomputedRevision?: string
): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const revision = precomputedRevision ?? `sha256:${sha256Hex(source)}`;

  if (ast.nodeCount > limits.maxAstNodes) {
    return makeInvalidResult(
      revision,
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

  const diagnostics: Diagnostic[] = [];
  const holes: HoleInfo[] = [];
  const nodeMap = new Map<number, NodeMeta>();
  const capSpans = new Map<string, { effect: string; spans: Span[] }>();
  const callEdges = new Map<string, Set<string>>();
  let currentFnName: string | null = null;

  const err = (
    code: string,
    message: string,
    span: Span,
    extra?: { expected?: string; found?: string; scope?: readonly ScopeBinding[]; suggestions?: readonly string[] }
  ) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span, ...extra });
    }
  };

  // 0. Register optional PureLibrary functions
  const pureFunctions = new Map<string, PureFnContract>();
  const libraryIds: string[] = [];
  const zeroSpan: Span = { start: 0, end: 0, line: 1, col: 1 };
  for (const lib of context.libraries ?? []) {
    libraryIds.push(`${lib.id}@${lib.version}`);
    for (const fn of lib.functions) {
      if (pureFunctions.has(fn.name)) {
        err("DUPLICATE_PURE_FN", `Duplicate pure library function '${fn.name}'`, zeroSpan);
      } else if (context.manifest.capabilities.has(fn.name)) {
        err("CAPABILITY_LIBRARY_COLLISION", `Pure library function '${fn.name}' collides with host capability`, zeroSpan);
      } else if (containsTypeKind(fn.returnType, "action") || fn.params.some((p) => containsTypeKind(p.type, "action"))) {
        err("ACTION_NOT_ALLOWED_IN_PURE_LIB", `Pure library function '${fn.name}' cannot accept or return action values`, zeroSpan);
      } else {
        pureFunctions.set(fn.name, fn);
      }
    }
  }

  // 1. Resolve type aliases (with cycle and depth guards)
  const aliasDecls = new Map<string, TypeExpr>();
  for (const ta of ast.typeAliases) {
    if (ta.name in PRIMITIVE_TYPES || ta.name === "list" || FORBIDDEN_KEYS.has(ta.name)) {
      err("RESERVED_TYPE_NAME", `Cannot redefine type '${ta.name}'`, ta.span);
    } else if (aliasDecls.has(ta.name)) {
      err("DUPLICATE_TYPE", `Duplicate type alias '${ta.name}'`, ta.span);
    } else {
      aliasDecls.set(ta.name, ta.typeExpr);
    }
  }

  const resolvedAliases = new Map<string, SimonType>();
  const resolving = new Set<string>();

  const resolveType = (te: TypeExpr, depth = 0): SimonType => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Type nesting exceeds maxNesting (${limits.maxNesting})`, te.span);
      return TYPE_HOLE;
    }
    switch (te.kind) {
      case "NamedType": {
        if (te.name in PRIMITIVE_TYPES) return PRIMITIVE_TYPES[te.name]!;
        if (resolvedAliases.has(te.name)) return resolvedAliases.get(te.name)!;
        const decl = aliasDecls.get(te.name);
        if (!decl) {
          err("UNKNOWN_TYPE", `Unknown type '${te.name}'`, te.span, {
            suggestions: closestNames(te.name, [...Object.keys(PRIMITIVE_TYPES), ...aliasDecls.keys()]),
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
      case "RecordType": {
        const fields: Record<string, SimonType> = Object.create(null);
        for (const f of te.fields) fields[f.name] = resolveType(f.typeExpr, depth + 1);
        return typeRecord(fields);
      }
    }
  };

  for (const ta of ast.typeAliases) {
    if (!resolvedAliases.has(ta.name) && aliasDecls.has(ta.name)) {
      resolvedAliases.set(ta.name, resolveType(ta.typeExpr));
    }
  }

  // 2. Collect function & handler signatures
  const functions = new Map<string, CheckedFnSig>();
  for (const fn of ast.functions) {
    if (BUILTIN_MAP.has(fn.name) || FORBIDDEN_KEYS.has(fn.name)) {
      err("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span);
      continue;
    }
    if (functions.has(fn.name)) {
      err("DUPLICATE_FN", `Duplicate function '${fn.name}'`, fn.span);
      continue;
    }
    const seenParams = new Set<string>();
    const params: { name: string; type: SimonType }[] = [];
    for (const p of fn.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        err("INVALID_PARAM", `Invalid or duplicate parameter '${p.name}'`, p.span);
      } else {
        seenParams.add(p.name);
        params.push({ name: p.name, type: resolveType(p.typeExpr) });
      }
    }
    functions.set(fn.name, { name: fn.name, params, returnType: resolveType(fn.returnType), decl: fn });
    callEdges.set(fn.name, new Set());
  }

  const handlers = new Map<string, CheckedHandlerSig>();
  for (const h of ast.handlers) {
    if (handlers.has(h.event)) {
      err("DUPLICATE_HANDLER", `Duplicate handler for event '${h.event}'`, h.span);
      continue;
    }
    const seenParams = new Set<string>();
    const paramTypes: SimonType[] = [];
    for (const p of h.params) {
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
    nodeMap.set(id, { nodeId: id, kind, span, type, scope: snapshotScope(scope) });
  };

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

  const checkBlock = (block: BlockExpr, parentScope: ReadonlyMap<string, SimonType>, expected?: SimonType, depth = 0): SimonType => {
    if (depth > limits.maxNesting) {
      err("NESTING_TOO_DEEP", `Block nesting exceeds maxNesting (${limits.maxNesting})`, block.span);
      return TYPE_HOLE;
    }
    const scope = new Map(parentScope);
    for (const l of block.lets) {
      if (BUILTIN_MAP.has(l.name) || functions.has(l.name) || FORBIDDEN_KEYS.has(l.name)) {
        err("RESERVED_NAME", `Cannot bind reserved or function name '${l.name}'`, l.span);
      }
      const valType = checkExpr(l.value, scope, undefined, depth + 1);
      scope.set(l.name, valType);
      recordNode(l.id, "LetStmt", l.span, valType, scope);
    }
    const resType = checkExpr(block.result, scope, expected, depth + 1);
    recordNode(block.id, "BlockExpr", block.span, resType, scope);
    return resType;
  };

  const checkNamedFnArg = (arg: Expr, scope: ReadonlyMap<string, SimonType>, expectedArity: number): CheckedFnSig | null => {
    if (arg.kind !== "Ident") {
      err("EXPECTED_FN_NAME", "Combinator argument must be a named pure function", arg.span);
      return null;
    }
    const sig = functions.get(arg.name);
    if (!sig) {
      err("UNKNOWN_FUNCTION", `Unknown function '${arg.name}'`, arg.span, { suggestions: closestNames(arg.name, functions.keys()) });
      return null;
    }
    if (currentFnName) callEdges.get(currentFnName)?.add(arg.name);
    if (sig.params.length !== expectedArity) {
      err("FN_ARITY_MISMATCH", `Function '${arg.name}' expects ${sig.params.length} parameters, combinator requires ${expectedArity}`, arg.span);
      return null;
    }
    recordNode(arg.id, "FnRef", arg.span, sig.returnType, scope);
    return sig;
  };

  const checkBuiltinCall = (
    callee: string,
    args: readonly Expr[],
    span: Span,
    scope: ReadonlyMap<string, SimonType>,
    depth: number,
    pipedFirst?: { readonly type: SimonType; readonly span: Span },
    expected?: SimonType
  ): SimonType => {
    const spec = BUILTIN_MAP.get(callee)!;
    const offset = pipedFirst ? 1 : 0;
    const totalArgs = offset + args.length;
    const argSpan = (i: number): Span => (pipedFirst && i === 0 ? pipedFirst.span : args[i - offset]!.span);
    const checkArg = (i: number, exp?: SimonType): SimonType =>
      pipedFirst && i === 0 ? pipedFirst.type : checkExpr(args[i - offset]!, scope, exp, depth + 1);
    const argExprAt = (i: number): Expr => args[i - offset]!;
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

    if (totalArgs !== spec.arity) {
      err("ARITY_MISMATCH", `'${callee}' expects ${spec.arity} arguments, got ${totalArgs}`, span);
      for (const a of args) checkExpr(a, scope, undefined, depth + 1);
      return TYPE_HOLE;
    }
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
      case "filter": {
        const listT = expectListArg(0);
        const fnSig = checkNamedFnArg(argExprAt(1), scope, 1);
        if (fnSig) {
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[0]!.type, argSpan(0), scope);
          if (callee === "filter") {
            expectType(fnSig.returnType, TYPE_BOOL, argSpan(1), scope);
            return listT ?? TYPE_HOLE;
          }
          return typeList(fnSig.returnType);
        }
        return callee === "filter" ? (listT ?? TYPE_HOLE) : TYPE_HOLE;
      }
      case "map_ctx":
      case "filter_ctx": {
        const listT = expectListArg(0);
        const ctxT = checkArg(1, undefined);
        const fnSig = checkNamedFnArg(argExprAt(2), scope, 2);
        if (fnSig) {
          if (listT?.kind === "list") expectType(listT.item, fnSig.params[0]!.type, argSpan(0), scope);
          expectType(ctxT, fnSig.params[1]!.type, argSpan(1), scope);
          if (callee === "filter_ctx") {
            expectType(fnSig.returnType, TYPE_BOOL, argSpan(2), scope);
            return listT ?? TYPE_HOLE;
          }
          return typeList(fnSig.returnType);
        }
        return callee === "filter_ctx" ? (listT ?? TYPE_HOLE) : TYPE_HOLE;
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
            if (spec.paramTypes?.[0]) {
              lhsExpected = spec.paramTypes[0];
            } else if (expr.target.callee === "repeat" || expr.target.callee === "range") {
              lhsExpected = TYPE_NUM;
            } else if (expr.target.callee === "map" || expr.target.callee === "filter") {
              const fnArg = expr.target.args[0];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : undefined;
              if (fnSig && fnSig.params.length === 1) lhsExpected = typeList(fnSig.params[0]!.type);
            } else if (
              expr.target.callee === "map_ctx" ||
              expr.target.callee === "filter_ctx" ||
              expr.target.callee === "zip_with"
            ) {
              const fnArg = expr.target.args[1];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : undefined;
              if (fnSig && fnSig.params.length === 2) lhsExpected = typeList(fnSig.params[0]!.type);
            } else if (expr.target.callee === "fold" || expr.target.callee === "scan") {
              const fnArg = expr.target.args[1];
              const fnSig = fnArg?.kind === "Ident" ? functions.get(fnArg.name) : undefined;
              if (fnSig && fnSig.params.length === 2) lhsExpected = typeList(fnSig.params[1]!.type);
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
            const fnSig = functions.get(expr.target.callee);
            if (fnSig) lhsExpected = fnSig.params[0]?.type;
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const pureFn = pureFunctions.get(expr.target.capability);
          if (pureFn) lhsExpected = pureFn.params[0]?.type;
        }

        const leftT = checkExpr(expr.left, scope, lhsExpected, depth + 1);
        if (expr.target.kind === "CallExpr") {
          if (BUILTIN_MAP.has(expr.target.callee)) {
            resultType = checkBuiltinCall(
              expr.target.callee,
              expr.target.args,
              expr.target.span,
              scope,
              depth,
              { type: leftT, span: expr.left.span },
              expected
            );
            recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
          } else {
            const fnSig = functions.get(expr.target.callee);
            if (!fnSig) {
              err("UNKNOWN_FUNCTION", `Unknown function '${expr.target.callee}'`, expr.target.span, {
                suggestions: closestNames(expr.target.callee, [...BUILTIN_MAP.keys(), ...functions.keys()]),
              });
              for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
            } else {
              if (currentFnName) callEdges.get(currentFnName)?.add(expr.target.callee);
              if (1 + expr.target.args.length !== fnSig.params.length) {
                err("ARITY_MISMATCH", `Function '${expr.target.callee}' expects ${fnSig.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
              }
              if (fnSig.params[0]) expectType(leftT, fnSig.params[0].type, expr.left.span, scope);
              for (let i = 0; i < expr.target.args.length; i++) {
                const paramT = fnSig.params[i + 1]?.type;
                const argT = checkExpr(expr.target.args[i]!, scope, paramT, depth + 1);
                if (paramT) expectType(argT, paramT, expr.target.args[i]!.span, scope);
              }
              resultType = fnSig.returnType;
              recordNode(expr.target.id, "CallExpr", expr.target.span, resultType, scope);
            }
          }
        } else if (expr.target.kind === "CapCallExpr") {
          const pureFn = pureFunctions.get(expr.target.capability);
          if (pureFn) {
            if (1 + expr.target.args.length !== pureFn.params.length) {
              err("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${1 + expr.target.args.length}`, expr.target.span);
            }
            if (pureFn.params[0]) expectType(leftT, pureFn.params[0].type, expr.left.span, scope);
            for (let i = 0; i < expr.target.args.length; i++) {
              const paramT = pureFn.params[i + 1]?.type;
              const argT = checkExpr(expr.target.args[i]!, scope, paramT, depth + 1);
              if (paramT) expectType(argT, paramT, expr.target.args[i]!.span, scope);
            }
            resultType = pureFn.returnType;
            recordNode(expr.target.id, "PureLibCall", expr.target.span, resultType, scope);
          } else if (context.manifest.capabilities.has(expr.target.capability)) {
            err("PIPE_CAPABILITY_FORBIDDEN", `Cannot pipe into capability constructor '${expr.target.capability}'; call capabilities directly`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
          } else {
            err("PIPE_TARGET_INVALID", `Unknown pipe target '${expr.target.capability}'`, expr.target.span);
            for (const a of expr.target.args) checkExpr(a, scope, undefined, depth + 1);
          }
        } else {
          err("PIPE_TARGET_INVALID", "Right-hand side of '|>' must be a named function or pure library call", expr.target.span);
          checkExpr(expr.target, scope, undefined, depth + 1);
        }
        break;
      }
      case "FieldAccess": {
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
          resultType = checkBuiltinCall(expr.callee, expr.args, expr.span, scope, depth, undefined, expected);
        } else {
          const fnSig = functions.get(expr.callee);
          if (!fnSig) {
            err("UNKNOWN_FUNCTION", `Unknown function '${expr.callee}'`, expr.span, {
              suggestions: closestNames(expr.callee, [...BUILTIN_MAP.keys(), ...functions.keys()]),
            });
            for (const a of expr.args) checkExpr(a, scope, undefined, depth + 1);
          } else {
            if (currentFnName) callEdges.get(currentFnName)?.add(expr.callee);
            if (expr.args.length !== fnSig.params.length) {
              err("ARITY_MISMATCH", `Function '${expr.callee}' expects ${fnSig.params.length} arguments, got ${expr.args.length}`, expr.span);
            }
            for (let i = 0; i < expr.args.length; i++) {
              const paramT = fnSig.params[i]?.type;
              const argT = checkExpr(expr.args[i]!, scope, paramT, depth + 1);
              if (paramT) expectType(argT, paramT, expr.args[i]!.span, scope);
            }
            resultType = fnSig.returnType;
          }
        }
        break;
      }
      case "CapCallExpr": {
        const pureFn = pureFunctions.get(expr.capability);
        if (pureFn) {
          if (expr.args.length !== pureFn.params.length) {
            err("ARITY_MISMATCH", `Pure function '${pureFn.name}' expects ${pureFn.params.length} arguments, got ${expr.args.length}`, expr.span);
          }
          for (let i = 0; i < expr.args.length; i++) {
            const p = pureFn.params[i];
            const argT = checkExpr(expr.args[i]!, scope, p?.type, depth + 1);
            if (p) expectType(argT, p.type, expr.args[i]!.span, scope);
          }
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
          resultType = TYPE_ACTION;
          break;
        }
        const entry = capSpans.get(contract.name) ?? { effect: contract.effect, spans: [] };
        entry.spans.push(expr.span);
        capSpans.set(contract.name, entry);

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
        resultType = TYPE_ACTION;
        break;
      }
    }
    recordNode(expr.id, expr.kind, expr.span, resultType, scope);
    return resultType;
  };

  for (const sig of functions.values()) {
    currentFnName = sig.name;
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

  const requiredCapabilities: RequiredCapability[] = Array.from(capSpans.entries()).map(([name, v]) => ({
    name,
    effect: v.effect,
    spans: Object.freeze(v.spans),
  }));

  const status = diagnostics.length > 0 ? "invalid" : holes.length > 0 ? "incomplete" : "valid";
  const cp: CheckedProgram = Object.freeze({
    status,
    revision,
    source,
    syntax,
    ast,
    diagnostics: Object.freeze(diagnostics),
    holes: Object.freeze(holes),
    functions,
    handlers,
    requiredCapabilities: Object.freeze(requiredCapabilities),
    nodeMap,
    manifest: context.manifest,
    pureFunctions,
    libraryIds: Object.freeze(libraryIds),
    limits,
  });
  VALID_CHECKED_PROGRAMS.add(cp);
  return cp;
}
