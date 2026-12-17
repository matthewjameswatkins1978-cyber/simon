import { BUILTIN_MAP } from "./builtins.js";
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
  Limits,
  NodeMeta,
  Program,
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
    if (d <= Math.max(2, Math.floor(target.length / 2))) {
      scored.push({ name, d });
    }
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

export function check(source: string, context: Context): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const parsed = parse(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return {
      status: "invalid",
      revision,
      source,
      syntax: "canonical",
      ast: null,
      diagnostics: parsed.diagnostics.slice(0, limits.maxDiagnostics),
      holes: [],
      functions: new Map(),
      handlers: new Map(),
      requiredCapabilities: [],
      nodeMap: new Map(),
      manifest: context.manifest,
      limits,
    };
  }
  return checkAst(parsed.ast, source, "canonical", context, revision);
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
  const diagnostics: Diagnostic[] = [];
  const holes: HoleInfo[] = [];
  const nodeMap = new Map<number, NodeMeta>();
  const capSpans = new Map<string, { effect: string; spans: Span[] }>();

  const pushDiag = (d: Diagnostic) => {
    if (diagnostics.length < limits.maxDiagnostics) diagnostics.push(d);
  };

  // 1. Resolve type aliases (with cycle detection)
  const aliasDecls = new Map<string, TypeExpr>();
  for (const ta of ast.typeAliases) {
    if (ta.name in PRIMITIVE_TYPES || ta.name === "list" || FORBIDDEN_KEYS.has(ta.name)) {
      pushDiag({ code: "RESERVED_TYPE_NAME", severity: "error", message: `Cannot redefine type '${ta.name}'`, span: ta.span });
    } else if (aliasDecls.has(ta.name)) {
      pushDiag({ code: "DUPLICATE_TYPE", severity: "error", message: `Duplicate type alias '${ta.name}'`, span: ta.span });
    } else {
      aliasDecls.set(ta.name, ta.typeExpr);
    }
  }

  const resolvedAliases = new Map<string, SimonType>();
  const resolving = new Set<string>();

  const resolveType = (te: TypeExpr): SimonType => {
    switch (te.kind) {
      case "NamedType": {
        if (te.name in PRIMITIVE_TYPES) return PRIMITIVE_TYPES[te.name]!;
        if (resolvedAliases.has(te.name)) return resolvedAliases.get(te.name)!;
        const decl = aliasDecls.get(te.name);
        if (!decl) {
          pushDiag({
            code: "UNKNOWN_TYPE",
            severity: "error",
            message: `Unknown type '${te.name}'`,
            span: te.span,
            suggestions: closestNames(te.name, [...Object.keys(PRIMITIVE_TYPES), ...aliasDecls.keys()]),
          });
          return TYPE_HOLE;
        }
        if (resolving.has(te.name)) {
          pushDiag({ code: "RECURSIVE_TYPE_ALIAS", severity: "error", message: `Recursive type alias '${te.name}' is not allowed`, span: te.span });
          return TYPE_HOLE;
        }
        resolving.add(te.name);
        const t = resolveType(decl);
        resolving.delete(te.name);
        resolvedAliases.set(te.name, t);
        return t;
      }
      case "ListType":
        return typeList(resolveType(te.item));
      case "RecordType": {
        const fields: Record<string, SimonType> = Object.create(null);
        for (const f of te.fields) {
          fields[f.name] = resolveType(f.typeExpr);
        }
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
      pushDiag({ code: "RESERVED_NAME", severity: "error", message: `Function name '${fn.name}' is reserved`, span: fn.span });
      continue;
    }
    if (functions.has(fn.name)) {
      pushDiag({ code: "DUPLICATE_FN", severity: "error", message: `Duplicate function '${fn.name}'`, span: fn.span });
      continue;
    }
    const seenParams = new Set<string>();
    const params: { name: string; type: SimonType }[] = [];
    for (const p of fn.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        pushDiag({ code: "INVALID_PARAM", severity: "error", message: `Invalid or duplicate parameter '${p.name}'`, span: p.span });
      } else {
        seenParams.add(p.name);
        params.push({ name: p.name, type: resolveType(p.typeExpr) });
      }
    }
    functions.set(fn.name, { name: fn.name, params, returnType: resolveType(fn.returnType), decl: fn });
  }

  const handlers = new Map<string, CheckedHandlerSig>();
  for (const h of ast.handlers) {
    if (handlers.has(h.event)) {
      pushDiag({ code: "DUPLICATE_HANDLER", severity: "error", message: `Duplicate handler for event '${h.event}'`, span: h.span });
      continue;
    }
    const seenParams = new Set<string>();
    const paramTypes: SimonType[] = [];
    for (const p of h.params) {
      if (seenParams.has(p.name) || FORBIDDEN_KEYS.has(p.name)) {
        pushDiag({ code: "INVALID_PARAM", severity: "error", message: `Invalid or duplicate parameter '${p.name}'`, span: p.span });
      } else {
        seenParams.add(p.name);
        const pt = resolveType(p.typeExpr);
        if (containsTypeKind(pt, "action")) {
          pushDiag({ code: "ACTION_NOT_ALLOWED_IN_DATA", severity: "error", message: `Handler input '${p.name}' cannot contain action values`, span: p.span });
        }
        paramTypes.push(pt);
      }
    }
    const ret = resolveType(h.returnType);
    let mode: CheckedHandlerSig["mode"] = "stateless";
    let stateType: SimonType | null = null;
    let eventType: SimonType | null = null;

    if (h.params.length <= 1) {
      eventType = paramTypes[0] ?? null;
      if (ret.kind === "list" && ret.item.kind === "action") {
        mode = "stateless";
      } else if (
        ret.kind === "record" &&
        "state" in ret.fields &&
        "actions" in ret.fields &&
        Object.keys(ret.fields).length === 2 &&
        ret.fields.actions!.kind === "list" &&
        ret.fields.actions!.item.kind === "action"
      ) {
        mode = "event_transition";
        stateType = ret.fields.state!;
        if (containsTypeKind(stateType, "action")) {
          pushDiag({ code: "ACTION_NOT_ALLOWED_IN_STATE", severity: "error", message: "Handler state cannot contain action values", span: h.returnType.span });
        }
      } else {
        pushDiag({
          code: "INVALID_HANDLER_RETURN",
          severity: "error",
          message: "0/1-arg handler must return list<action> or { state: S, actions: list<action> }",
          span: h.returnType.span,
        });
      }
    } else if (h.params.length === 2) {
      mode = "stateful";
      stateType = paramTypes[0]!;
      eventType = paramTypes[1]!;
      if (
        ret.kind !== "record" ||
        !("state" in ret.fields) ||
        !("actions" in ret.fields) ||
        Object.keys(ret.fields).length !== 2 ||
        !isAssignable(ret.fields.state!, stateType) ||
        ret.fields.actions!.kind !== "list" ||
        ret.fields.actions!.item.kind !== "action"
      ) {
        pushDiag({
          code: "INVALID_HANDLER_RETURN",
          severity: "error",
          message: `2-arg handler must return { state: ${typeToString(stateType)}, actions: list<action> }`,
          span: h.returnType.span,
        });
      }
    } else {
      pushDiag({ code: "INVALID_HANDLER_ARITY", severity: "error", message: "Handlers take 0, 1 (event), or 2 (state, event) parameters", span: h.span });
    }

    handlers.set(h.event, { event: h.event, mode, stateType, eventType, returnType: ret, decl: h });
  }

  // 3. Static call-graph cycle detection (direct calls + combinator function args)
  const callEdges = new Map<string, Set<string>>();
  const collectEdges = (expr: Expr, out: Set<string>) => {
    switch (expr.kind) {
      case "CallExpr":
        if (functions.has(expr.callee)) out.add(expr.callee);
        for (const a of expr.args) {
          if (a.kind === "Ident" && functions.has(a.name)) out.add(a.name);
          collectEdges(a, out);
        }
        break;
      case "CapCallExpr":
        for (const a of expr.args) collectEdges(a, out);
        break;
      case "ListLit":
        for (const it of expr.items) collectEdges(it, out);
        break;
      case "RecordLit":
        for (const f of expr.fields) collectEdges(f.value, out);
        break;
      case "FieldAccess":
        collectEdges(expr.target, out);
        break;
      case "UnaryExpr":
        collectEdges(expr.operand, out);
        break;
      case "BinaryExpr":
        collectEdges(expr.left, out);
        collectEdges(expr.right, out);
        break;
      case "IfExpr":
        collectEdges(expr.cond, out);
        for (const l of expr.thenBranch.lets) collectEdges(l.value, out);
        collectEdges(expr.thenBranch.result, out);
        for (const l of expr.elseBranch.lets) collectEdges(l.value, out);
        collectEdges(expr.elseBranch.result, out);
        break;
    }
  };

  for (const [name, sig] of functions) {
    const edges = new Set<string>();
    for (const l of sig.decl.body.lets) collectEdges(l.value, edges);
    collectEdges(sig.decl.body.result, edges);
    callEdges.set(name, edges);
  }

  const color = new Map<string, 0 | 1 | 2>();
  const dfsCycle = (fnName: string, stack: string[]) => {
    color.set(fnName, 1);
    for (const next of callEdges.get(fnName) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        const cycleStart = stack.indexOf(next);
        const cycle = [...stack.slice(cycleStart), next].join(" -> ");
        pushDiag({
          code: "RECURSION_FORBIDDEN",
          severity: "error",
          message: `Recursive call cycle detected: ${cycle}`,
          span: functions.get(fnName)!.decl.span,
        });
      } else if (c === 0) {
        dfsCycle(next, [...stack, next]);
      }
    }
    color.set(fnName, 2);
  };
  for (const fnName of functions.keys()) {
    if ((color.get(fnName) ?? 0) === 0) dfsCycle(fnName, [fnName]);
  }

  // 4. Bidirectional expression & block type checking
  const snapshotScope = (scope: ReadonlyMap<string, SimonType>): ScopeBinding[] =>
    Array.from(scope.entries()).map(([name, type]) => ({ name, type: typeToString(type) }));

  const recordNode = (id: number, kind: string, span: Span, type: SimonType, scope: ReadonlyMap<string, SimonType>) => {
    nodeMap.set(id, { nodeId: id, kind, span, type, scope: snapshotScope(scope) });
  };

  const checkBlock = (block: BlockExpr, parentScope: ReadonlyMap<string, SimonType>, expected?: SimonType): SimonType => {
    const scope = new Map(parentScope);
    for (const l of block.lets) {
      if (BUILTIN_MAP.has(l.name) || functions.has(l.name) || FORBIDDEN_KEYS.has(l.name)) {
        pushDiag({ code: "RESERVED_NAME", severity: "error", message: `Cannot bind reserved or function name '${l.name}'`, span: l.span });
      }
      const valType = checkExpr(l.value, scope);
      scope.set(l.name, valType);
      recordNode(l.id, "LetStmt", l.span, valType, scope);
    }
    const resType = checkExpr(block.result, scope, expected);
    recordNode(block.id, "BlockExpr", block.span, resType, scope);
    return resType;
  };

  const expectType = (actual: SimonType, expected: SimonType, span: Span, scope: ReadonlyMap<string, SimonType>, contextMsg?: string) => {
    if (!isAssignable(actual, expected)) {
      pushDiag({
        code: "TYPE_MISMATCH",
        severity: "error",
        message: contextMsg ?? `Expected '${typeToString(expected)}', found '${typeToString(actual)}'`,
        span,
        expected: typeToString(expected),
        found: typeToString(actual),
        scope: snapshotScope(scope),
      });
    }
  };

  const checkNamedFnArg = (arg: Expr, scope: ReadonlyMap<string, SimonType>, expectedArity: number): CheckedFnSig | null => {
    if (arg.kind !== "Ident") {
      pushDiag({ code: "EXPECTED_FN_NAME", severity: "error", message: "Combinator argument must be a named pure function", span: arg.span });
      return null;
    }
    const sig = functions.get(arg.name);
    if (!sig) {
      pushDiag({
        code: "UNKNOWN_FUNCTION",
        severity: "error",
        message: `Unknown function '${arg.name}'`,
        span: arg.span,
        suggestions: closestNames(arg.name, functions.keys()),
      });
      return null;
    }
    if (sig.params.length !== expectedArity) {
      pushDiag({
        code: "FN_ARITY_MISMATCH",
        severity: "error",
        message: `Function '${arg.name}' expects ${sig.params.length} parameters, combinator requires ${expectedArity}`,
        span: arg.span,
      });
      return null;
    }
    recordNode(arg.id, "FnRef", arg.span, sig.returnType, scope);
    return sig;
  };

  const checkBuiltinCall = (callee: string, args: readonly Expr[], span: Span, scope: ReadonlyMap<string, SimonType>): SimonType => {
    const spec = BUILTIN_MAP.get(callee)!;
    if (args.length !== spec.arity) {
      pushDiag({ code: "ARITY_MISMATCH", severity: "error", message: `'${callee}' expects ${spec.arity} arguments, got ${args.length}`, span });
      for (const a of args) checkExpr(a, scope);
      return TYPE_HOLE;
    }
    switch (callee) {
      case "map": {
        const listT = checkExpr(args[0]!, scope);
        const fnSig = checkNamedFnArg(args[1]!, scope, 1);
        if (listT.kind === "list" && fnSig) {
          expectType(listT.item, fnSig.params[0]!.type, args[0]!.span, scope);
          return typeList(fnSig.returnType);
        }
        if (listT.kind !== "list" && listT.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(listT)}'`, span: args[0]!.span, expected: "list<T>", found: typeToString(listT) });
        }
        return fnSig ? typeList(fnSig.returnType) : TYPE_HOLE;
      }
      case "map_ctx": {
        const listT = checkExpr(args[0]!, scope);
        const ctxT = checkExpr(args[1]!, scope);
        const fnSig = checkNamedFnArg(args[2]!, scope, 2);
        if (fnSig) {
          if (listT.kind === "list") expectType(listT.item, fnSig.params[0]!.type, args[0]!.span, scope);
          else if (listT.kind !== "hole") pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(listT)}'`, span: args[0]!.span });
          expectType(ctxT, fnSig.params[1]!.type, args[1]!.span, scope);
          return typeList(fnSig.returnType);
        }
        return TYPE_HOLE;
      }
      case "filter": {
        const listT = checkExpr(args[0]!, scope);
        const fnSig = checkNamedFnArg(args[1]!, scope, 1);
        if (fnSig) {
          if (listT.kind === "list") expectType(listT.item, fnSig.params[0]!.type, args[0]!.span, scope);
          else if (listT.kind !== "hole") pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(listT)}'`, span: args[0]!.span });
          expectType(fnSig.returnType, TYPE_BOOL, args[1]!.span, scope);
        }
        return listT.kind === "list" ? listT : TYPE_HOLE;
      }
      case "filter_ctx": {
        const listT = checkExpr(args[0]!, scope);
        const ctxT = checkExpr(args[1]!, scope);
        const fnSig = checkNamedFnArg(args[2]!, scope, 2);
        if (fnSig) {
          if (listT.kind === "list") expectType(listT.item, fnSig.params[0]!.type, args[0]!.span, scope);
          else if (listT.kind !== "hole") pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(listT)}'`, span: args[0]!.span });
          expectType(ctxT, fnSig.params[1]!.type, args[1]!.span, scope);
          expectType(fnSig.returnType, TYPE_BOOL, args[2]!.span, scope);
        }
        return listT.kind === "list" ? listT : TYPE_HOLE;
      }
      case "fold": {
        const listT = checkExpr(args[0]!, scope);
        const initT = checkExpr(args[1]!, scope);
        const fnSig = checkNamedFnArg(args[2]!, scope, 2);
        if (fnSig) {
          expectType(initT, fnSig.params[0]!.type, args[1]!.span, scope);
          if (listT.kind === "list") expectType(listT.item, fnSig.params[1]!.type, args[0]!.span, scope);
          else if (listT.kind !== "hole") pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(listT)}'`, span: args[0]!.span });
          expectType(fnSig.returnType, fnSig.params[0]!.type, args[2]!.span, scope);
          return fnSig.returnType;
        }
        return initT;
      }
      case "repeat": {
        expectType(checkExpr(args[0]!, scope, TYPE_NUM), TYPE_NUM, args[0]!.span, scope);
        return typeList(checkExpr(args[1]!, scope));
      }
      case "concat": {
        const a = checkExpr(args[0]!, scope);
        const b = checkExpr(args[1]!, scope);
        if (a.kind !== "list" && a.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(a)}'`, span: args[0]!.span });
          return TYPE_HOLE;
        }
        if (b.kind !== "list" && b.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(b)}'`, span: args[1]!.span });
          return TYPE_HOLE;
        }
        const u = unifyTypes(a, b);
        if (!u) {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Cannot concat '${typeToString(a)}' and '${typeToString(b)}'`, span, expected: typeToString(a), found: typeToString(b) });
          return a;
        }
        return u;
      }
      case "flatten": {
        const a = checkExpr(args[0]!, scope);
        if (a.kind === "list" && a.item.kind === "list") return a.item;
        if (a.kind === "list" && a.item.kind === "never") return typeList(TYPE_NEVER);
        if (a.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list<list<T>>, found '${typeToString(a)}'`, span: args[0]!.span });
        }
        return TYPE_HOLE;
      }
      case "range": {
        expectType(checkExpr(args[0]!, scope, TYPE_NUM), TYPE_NUM, args[0]!.span, scope);
        expectType(checkExpr(args[1]!, scope, TYPE_NUM), TYPE_NUM, args[1]!.span, scope);
        return typeList(TYPE_NUM);
      }
      case "len": {
        const a = checkExpr(args[0]!, scope);
        if (a.kind !== "list" && a.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(a)}'`, span: args[0]!.span });
        }
        return TYPE_NUM;
      }
      case "at": {
        const a = checkExpr(args[0]!, scope);
        expectType(checkExpr(args[1]!, scope, TYPE_NUM), TYPE_NUM, args[1]!.span, scope);
        if (a.kind === "list") return a.item;
        if (a.kind !== "hole") {
          pushDiag({ code: "TYPE_MISMATCH", severity: "error", message: `Expected list, found '${typeToString(a)}'`, span: args[0]!.span });
        }
        return TYPE_HOLE;
      }
      case "num_to_text":
        expectType(checkExpr(args[0]!, scope, TYPE_NUM), TYPE_NUM, args[0]!.span, scope);
        return TYPE_TEXT;
      case "bool_to_text":
        expectType(checkExpr(args[0]!, scope, TYPE_BOOL), TYPE_BOOL, args[0]!.span, scope);
        return TYPE_TEXT;
      case "str_len":
        expectType(checkExpr(args[0]!, scope, TYPE_TEXT), TYPE_TEXT, args[0]!.span, scope);
        return TYPE_NUM;
      default: {
        // Math builtins (1, 2, or 3 num args -> num)
        for (const a of args) expectType(checkExpr(a, scope, TYPE_NUM), TYPE_NUM, a.span, scope);
        return TYPE_NUM;
      }
    }
  };

  const checkExpr = (expr: Expr, scope: ReadonlyMap<string, SimonType>, expected?: SimonType): SimonType => {
    let resultType: SimonType = TYPE_HOLE;
    switch (expr.kind) {
      case "NumLit":
        resultType = TYPE_NUM;
        break;
      case "BoolLit":
        resultType = TYPE_BOOL;
        break;
      case "TextLit":
        resultType = TYPE_TEXT;
        break;
      case "UnitLit":
        resultType = TYPE_UNIT;
        break;
      case "HoleExpr": {
        holes.push({
          nodeId: expr.id,
          name: expr.name,
          span: expr.span,
          expectedType: expected ? typeToString(expected) : "unknown",
          scope: snapshotScope(scope),
        });
        resultType = TYPE_HOLE;
        break;
      }
      case "Ident": {
        const t = scope.get(expr.name);
        if (!t) {
          pushDiag({
            code: "UNDEFINED_IDENTIFIER",
            severity: "error",
            message: `Undefined identifier '${expr.name}'`,
            span: expr.span,
            scope: snapshotScope(scope),
            suggestions: closestNames(expr.name, scope.keys()),
          });
          resultType = TYPE_HOLE;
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
          let elemType = checkExpr(expr.items[0]!, scope, itemExpected);
          for (let i = 1; i < expr.items.length; i++) {
            const it = checkExpr(expr.items[i]!, scope, itemExpected ?? elemType);
            const u = unifyTypes(elemType, it);
            if (!u) {
              pushDiag({
                code: "LIST_ELEMENT_MISMATCH",
                severity: "error",
                message: `List element ${i} has type '${typeToString(it)}', expected '${typeToString(elemType)}'`,
                span: expr.items[i]!.span,
                expected: typeToString(elemType),
                found: typeToString(it),
              });
            } else {
              elemType = u;
            }
          }
          resultType = typeList(elemType);
        }
        break;
      }
      case "RecordLit": {
        const fields: Record<string, SimonType> = Object.create(null);
        const recExpected = expected?.kind === "record" ? expected.fields : undefined;
        for (const f of expr.fields) {
          fields[f.name] = checkExpr(f.value, scope, recExpected?.[f.name]);
        }
        resultType = typeRecord(fields);
        break;
      }
      case "FieldAccess": {
        const targetT = checkExpr(expr.target, scope);
        if (targetT.kind === "hole") {
          resultType = TYPE_HOLE;
        } else if (targetT.kind !== "record") {
          pushDiag({
            code: "NOT_A_RECORD",
            severity: "error",
            message: `Cannot access field '${expr.field}' on type '${typeToString(targetT)}'`,
            span: expr.span,
            found: typeToString(targetT),
          });
          resultType = TYPE_HOLE;
        } else if (!(expr.field in targetT.fields)) {
          pushDiag({
            code: "UNKNOWN_FIELD",
            severity: "error",
            message: `Record has no field '${expr.field}'`,
            span: expr.span,
            suggestions: closestNames(expr.field, Object.keys(targetT.fields)),
          });
          resultType = TYPE_HOLE;
        } else {
          resultType = targetT.fields[expr.field]!;
        }
        break;
      }
      case "UnaryExpr": {
        const opT = checkExpr(expr.operand, scope, expr.op === "-" ? TYPE_NUM : TYPE_BOOL);
        if (expr.op === "-") {
          expectType(opT, TYPE_NUM, expr.operand.span, scope);
          resultType = TYPE_NUM;
        } else {
          expectType(opT, TYPE_BOOL, expr.operand.span, scope);
          resultType = TYPE_BOOL;
        }
        break;
      }
      case "BinaryExpr": {
        if (expr.op === "++" ) {
          expectType(checkExpr(expr.left, scope, TYPE_TEXT), TYPE_TEXT, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_TEXT), TYPE_TEXT, expr.right.span, scope);
          resultType = TYPE_TEXT;
        } else if (expr.op === "&&" || expr.op === "||") {
          expectType(checkExpr(expr.left, scope, TYPE_BOOL), TYPE_BOOL, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_BOOL), TYPE_BOOL, expr.right.span, scope);
          resultType = TYPE_BOOL;
        } else if (expr.op === "==" || expr.op === "!=") {
          const lt = checkExpr(expr.left, scope);
          const rt = checkExpr(expr.right, scope, lt);
          if (!unifyTypes(lt, rt)) {
            pushDiag({
              code: "TYPE_MISMATCH",
              severity: "error",
              message: `Cannot compare '${typeToString(lt)}' and '${typeToString(rt)}'`,
              span: expr.span,
              expected: typeToString(lt),
              found: typeToString(rt),
            });
          }
          resultType = TYPE_BOOL;
        } else if (expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=") {
          expectType(checkExpr(expr.left, scope, TYPE_NUM), TYPE_NUM, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_NUM), TYPE_NUM, expr.right.span, scope);
          resultType = TYPE_BOOL;
        } else {
          expectType(checkExpr(expr.left, scope, TYPE_NUM), TYPE_NUM, expr.left.span, scope);
          expectType(checkExpr(expr.right, scope, TYPE_NUM), TYPE_NUM, expr.right.span, scope);
          resultType = TYPE_NUM;
        }
        break;
      }
      case "IfExpr": {
        expectType(checkExpr(expr.cond, scope, TYPE_BOOL), TYPE_BOOL, expr.cond.span, scope);
        const thenT = checkBlock(expr.thenBranch, scope, expected);
        const elseT = checkBlock(expr.elseBranch, scope, expected);
        const unified = unifyTypes(thenT, elseT);
        if (!unified) {
          pushDiag({
            code: "BRANCH_TYPE_MISMATCH",
            severity: "error",
            message: `'if' branches have incompatible types '${typeToString(thenT)}' and '${typeToString(elseT)}'`,
            span: expr.span,
            expected: typeToString(thenT),
            found: typeToString(elseT),
          });
          resultType = TYPE_HOLE;
        } else {
          resultType = unified;
        }
        break;
      }
      case "CallExpr": {
        if (BUILTIN_MAP.has(expr.callee)) {
          resultType = checkBuiltinCall(expr.callee, expr.args, expr.span, scope);
        } else {
          const fnSig = functions.get(expr.callee);
          if (!fnSig) {
            pushDiag({
              code: "UNKNOWN_FUNCTION",
              severity: "error",
              message: `Unknown function '${expr.callee}'`,
              span: expr.span,
              suggestions: closestNames(expr.callee, [...BUILTIN_MAP.keys(), ...functions.keys()]),
            });
            for (const a of expr.args) checkExpr(a, scope);
            resultType = TYPE_HOLE;
          } else {
            if (expr.args.length !== fnSig.params.length) {
              pushDiag({
                code: "ARITY_MISMATCH",
                severity: "error",
                message: `Function '${expr.callee}' expects ${fnSig.params.length} arguments, got ${expr.args.length}`,
                span: expr.span,
              });
            }
            for (let i = 0; i < expr.args.length; i++) {
              const paramT = fnSig.params[i]?.type;
              const argT = checkExpr(expr.args[i]!, scope, paramT);
              if (paramT) expectType(argT, paramT, expr.args[i]!.span, scope);
            }
            resultType = fnSig.returnType;
          }
        }
        break;
      }
      case "CapCallExpr": {
        const contract = context.manifest.capabilities.get(expr.capability);
        if (!contract) {
          pushDiag({
            code: "CAPABILITY_UNKNOWN",
            severity: "error",
            message: `Unknown capability '${expr.capability}'`,
            span: expr.span,
            suggestions: closestNames(expr.capability, context.manifest.capabilities.keys()),
          });
          for (const a of expr.args) checkExpr(a, scope);
          resultType = TYPE_ACTION;
          break;
        }
        const entry = capSpans.get(contract.name) ?? { effect: contract.effect, spans: [] };
        entry.spans.push(expr.span);
        capSpans.set(contract.name, entry);

        if (expr.args.length !== contract.parameters.length) {
          pushDiag({
            code: "CAPABILITY_ARITY",
            severity: "error",
            message: `Capability '${contract.name}' expects ${contract.parameters.length} arguments, got ${expr.args.length}`,
            span: expr.span,
          });
        }
        for (let i = 0; i < expr.args.length; i++) {
          const argExpr = expr.args[i]!;
          const p = contract.parameters[i];
          const argT = checkExpr(argExpr, scope, p?.type);
          if (!p) continue;
          if (containsTypeKind(argT, "action")) {
            pushDiag({ code: "NESTED_ACTION_FORBIDDEN", severity: "error", message: "Capability arguments cannot contain action values", span: argExpr.span });
          } else {
            expectType(argT, p.type, argExpr.span, scope);
          }
          // Static literal bounds checks
          const staticNum =
            argExpr.kind === "NumLit"
              ? argExpr.value
              : argExpr.kind === "UnaryExpr" && argExpr.op === "-" && argExpr.operand.kind === "NumLit"
                ? -argExpr.operand.value
                : null;
          if (staticNum !== null) {
            const val = staticNum;
            if (p.integer && !Number.isInteger(val)) {
              pushDiag({ code: "CAPABILITY_ARG_NOT_INTEGER", severity: "error", message: `Parameter '${p.name}' of '${contract.name}' requires an integer`, span: argExpr.span });
            }
            if ((p.min !== undefined && val < p.min) || (p.max !== undefined && val > p.max)) {
              pushDiag({ code: "CAPABILITY_ARG_OUT_OF_RANGE", severity: "error", message: `Parameter '${p.name}' of '${contract.name}' value ${val} is outside [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]`, span: argExpr.span });
            }
            if (p.enum && !p.enum.includes(val)) {
              pushDiag({ code: "CAPABILITY_ARG_ENUM", severity: "error", message: `Parameter '${p.name}' of '${contract.name}' must be one of: ${p.enum.join(", ")}`, span: argExpr.span });
            }
          } else if (argExpr.kind === "TextLit") {
            if (p.maxLength !== undefined && argExpr.value.length > p.maxLength) {
              pushDiag({ code: "CAPABILITY_ARG_TOO_LONG", severity: "error", message: `Parameter '${p.name}' exceeds maxLength ${p.maxLength}`, span: argExpr.span });
            }
            if (p.enum && !p.enum.includes(argExpr.value)) {
              pushDiag({ code: "CAPABILITY_ARG_ENUM", severity: "error", message: `Parameter '${p.name}' of '${contract.name}' must be one of: ${p.enum.join(", ")}`, span: argExpr.span });
            }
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
    const scope = new Map<string, SimonType>();
    for (const p of sig.params) scope.set(p.name, p.type);
    const actualRet = checkBlock(sig.decl.body, scope, sig.returnType);
    expectType(actualRet, sig.returnType, sig.decl.body.result.span, scope, `Function '${sig.name}' returns '${typeToString(actualRet)}', expected '${typeToString(sig.returnType)}'`);
  }

  for (const h of handlers.values()) {
    const scope = new Map<string, SimonType>();
    if (h.decl.params.length === 1 && h.eventType) {
      scope.set(h.decl.params[0]!.name, h.eventType);
    } else if (h.decl.params.length === 2 && h.stateType && h.eventType) {
      scope.set(h.decl.params[0]!.name, h.stateType);
      scope.set(h.decl.params[1]!.name, h.eventType);
    }
    const actualRet = checkBlock(h.decl.body, scope, h.returnType);
    expectType(actualRet, h.returnType, h.decl.body.result.span, scope, `Handler '${h.event}' returns '${typeToString(actualRet)}', expected '${typeToString(h.returnType)}'`);
  }

  const requiredCapabilities: RequiredCapability[] = Array.from(capSpans.entries()).map(([name, v]) => ({
    name,
    effect: v.effect,
    spans: v.spans,
  }));

  const status = diagnostics.length > 0 ? "invalid" : holes.length > 0 ? "incomplete" : "valid";
  return {
    status,
    revision,
    source,
    syntax,
    ast,
    diagnostics,
    holes,
    functions,
    handlers,
    requiredCapabilities,
    nodeMap,
    manifest: context.manifest,
    limits,
  };
}
