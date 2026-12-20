/**
 * Candidate D: Machine-oriented structured JSON Intermediate Representation (Simon IR).
 * Isolated in src/experiments/. Lowers to the shared Simon Program AST and checks via checkAst().
 */

import { checkAst } from "../core/checker.js";
import { DataBoundaryError, hasLoneSurrogate, isPlainObject, readOwnDataProperty, utf8ByteLength } from "../core/data.js";
import { format } from "../core/format.js";
import { sha256Hex } from "../core/hash.js";
import {
  BinaryOp,
  BlockExpr,
  CheckedProgram,
  Context,
  DEFAULT_LIMITS,
  Diagnostic,
  Expr,
  FnDecl,
  FORBIDDEN_KEYS,
  HandlerDecl,
  ImportDecl,
  ImportItem,
  LetStmt,
  Limits,
  ModuleDecl,
  NamedArg,
  Param,
  Pattern,
  Program,
  Span,
  TypeAliasDecl,
  TypeExpr,
  VariantCtorDecl,
  VariantDecl,
} from "../core/types.js";

export type IrType = string | ["list", IrType] | ["generic", string, ...IrType[]] | Readonly<Record<string, unknown>>;
export type IrExpr =
  | number
  | boolean
  | string
  | null
  | readonly unknown[];

export interface SimonIR {
  readonly v: 1;
  readonly module?: { readonly id: string; readonly version?: string };
  readonly imports?: readonly {
    readonly moduleId: string;
    readonly hashPin?: string;
    readonly alias?: string;
    readonly items?: readonly { readonly name: string; readonly alias?: string }[];
  }[];
  readonly exportedTypes?: readonly string[];
  readonly types?: Readonly<Record<string, IrType>>;
  readonly variants?: readonly {
    readonly name: string;
    readonly exported?: boolean;
    readonly ctors: readonly { readonly tag: string; readonly fields: readonly (readonly [string, IrType])[] }[];
  }[];
  readonly fns?: readonly {
    readonly name: string;
    readonly exported?: boolean;
    readonly params: readonly (readonly [string, IrType] | readonly [string, IrType, IrExpr])[];
    readonly ret: IrType;
    readonly body: readonly IrExpr[];
  }[];
  readonly ons?: readonly {
    readonly event: string;
    readonly params: readonly (readonly [string, IrType] | readonly [string, IrType, IrExpr])[];
    readonly ret: IrType;
    readonly body: readonly IrExpr[];
  }[];
}

const ZERO_SPAN: Span = { start: 0, end: 0, line: 1, col: 1 };
const BIN_OPS = new Set<string>(["+", "-", "*", "/", "%", "++", "==", "!=", "<", "<=", ">", ">=", "&&", "||"]);

function typeToIr(t: TypeExpr): IrType {
  if (t.kind === "NamedType") return t.name;
  if (t.kind === "ListType") return ["list", typeToIr(t.item)];
  if (t.kind === "GenericType") return ["generic", t.name, ...t.args.map(typeToIr)];
  const rec: Record<string, IrType> = {};
  for (const f of t.fields) rec[f.name] = typeToIr(f.typeExpr);
  return rec;
}

function patToIr(p: Pattern): IrExpr {
  switch (p.kind) {
    case "WildcardPat": return "_";
    case "IdentPat": return p.name;
    case "LitPat": return ["lit", p.value];
    case "RecordPat": {
      const obj: Record<string, IrExpr> = {};
      for (const f of p.fields) obj[f.name] = patToIr(f.pattern);
      return ["rec_pat", obj];
    }
    case "VariantPat": {
      const head = p.qualifier ? `${p.qualifier}.${p.tag}` : p.tag;
      if (p.positional) return ["ctor_pat_pos", head, patToIr(p.positional)];
      const obj: Record<string, IrExpr> = {};
      for (const f of p.fields) obj[f.name] = patToIr(f.pattern);
      return ["ctor_pat", head, obj];
    }
  }
}

function exprToIr(e: Expr): IrExpr {
  switch (e.kind) {
    case "NumLit": return e.value;
    case "RatLit": return ["call", "rat", e.num, e.den];
    case "RangeExpr": return ["call", "range", exprToIr(e.start), exprToIr(e.end)];
    case "TimedExpr": return ["call", "hold", exprToIr(e.value), exprToIr(e.duration)];
    case "BoolLit": return e.value;
    case "TextLit": return ["txt", e.value];
    case "UnitLit": return null;
    case "Ident": return e.name;
    case "HoleExpr": return ["hole", e.name];
    case "ListLit": return ["list", ...e.items.map(exprToIr)];
    case "RecordLit": {
      const obj: Record<string, IrExpr> = {};
      for (const f of e.fields) obj[f.name] = exprToIr(f.value);
      return ["rec", obj];
    }
    case "RecordUpdateExpr": {
      const obj: Record<string, IrExpr> = {};
      for (const f of e.fields) obj[f.name] = exprToIr(f.value);
      return ["upd", e.base.name, obj];
    }
    case "PipeExpr":
      return ["pipe", exprToIr(e.left), exprToIr(e.target)];
    case "FieldAccess": return ["get", exprToIr(e.target), e.field];
    case "UnaryExpr": return [e.op, exprToIr(e.operand)];
    case "BinaryExpr": return [e.op, exprToIr(e.left), exprToIr(e.right)];
    case "IfExpr": return ["if", exprToIr(e.cond), blockToIr(e.thenBranch), blockToIr(e.elseBranch)];
    case "CallExpr": {
      if (e.namedArgs && e.namedArgs.length > 0) {
        const named: Record<string, IrExpr> = {};
        for (const na of e.namedArgs) named[na.name] = exprToIr(na.value);
        return ["call_named", e.callee, e.args.map(exprToIr), named];
      }
      return ["call", e.callee, ...e.args.map(exprToIr)];
    }
    case "CapCallExpr": {
      if (e.namedArgs && e.namedArgs.length > 0) {
        const named: Record<string, IrExpr> = {};
        for (const na of e.namedArgs) named[na.name] = exprToIr(na.value);
        return ["cap_named", e.capability, e.args.map(exprToIr), named];
      }
      return ["cap", e.capability, ...e.args.map(exprToIr)];
    }
    case "VariantCtorExpr": {
      const obj: Record<string, IrExpr> = {};
      for (const f of e.fields) obj[f.name] = exprToIr(f.value);
      const head = e.qualifier ? `${e.qualifier}.${e.tag}` : e.tag;
      return ["ctor", head, obj];
    }
    case "MatchExpr":
      return ["match", exprToIr(e.scrutinee), e.arms.map((a) => [patToIr(a.pattern), blockToIr(a.body)])];
  }
}

function blockToIr(b: BlockExpr): readonly IrExpr[] {
  const out: IrExpr[] = b.lets.map((l) =>
    l.pattern ? ["let_rec", patToIr(l.pattern), exprToIr(l.value)] : ["let", l.name, exprToIr(l.value)]
  );
  out.push(exprToIr(b.result));
  return out;
}

export function astToIr(program: Program): SimonIR {
  const types: Record<string, IrType> = {};
  const exportedTypes: string[] = [];
  for (const ta of program.typeAliases) {
    types[ta.name] = typeToIr(ta.typeExpr);
    if (ta.exported) exportedTypes.push(ta.name);
  }
  const variants = (program.variants ?? []).map((vd) => ({
    name: vd.name,
    ...(vd.exported ? { exported: true } : {}),
    ctors: vd.constructors.map((c) => ({
      tag: c.tag,
      fields: c.fields.map((f) => [f.name, typeToIr(f.typeExpr)] as const),
    })),
  }));
  const fns = program.functions.map((fn) => ({
    name: fn.name,
    ...(fn.exported ? { exported: true } : {}),
    params: fn.params.map((p) =>
      p.defaultValue ? ([p.name, typeToIr(p.typeExpr), exprToIr(p.defaultValue)] as const) : ([p.name, typeToIr(p.typeExpr)] as const)
    ),
    ret: typeToIr(fn.returnType),
    body: blockToIr(fn.body),
  }));
  const ons = program.handlers.map((h) => ({
    event: h.event,
    params: h.params.map((p) => [p.name, typeToIr(p.typeExpr)] as const),
    ret: typeToIr(h.returnType),
    body: blockToIr(h.body),
  }));
  const imports = program.imports?.map((imp) => ({
    moduleId: imp.moduleId,
    ...(imp.hashPin !== undefined ? { hashPin: imp.hashPin } : {}),
    ...(imp.alias !== undefined ? { alias: imp.alias } : {}),
    ...(imp.items ? { items: imp.items.map((it) => ({ name: it.name, ...(it.alias ? { alias: it.alias } : {}) })) } : {}),
  }));
  return {
    v: 1,
    ...(program.moduleDecl
      ? {
          module: {
            id: program.moduleDecl.moduleId,
            ...(program.moduleDecl.version !== undefined ? { version: program.moduleDecl.version } : {}),
          },
        }
      : {}),
    ...(imports && imports.length > 0 ? { imports } : {}),
    ...(exportedTypes.length > 0 ? { exportedTypes } : {}),
    ...(Object.keys(types).length > 0 ? { types } : {}),
    ...(variants.length > 0 ? { variants } : {}),
    ...(fns.length > 0 ? { fns } : {}),
    ...(ons.length > 0 ? { ons } : {}),
  };
}

class IrAbort extends Error {}

export function irToAst(
  ir: unknown,
  limits: Limits = DEFAULT_LIMITS
): { ast: Program | null; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<object>();
  let nextId = 1;

  function fail(code: string, message: string): never {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span: ZERO_SPAN });
    }
    throw new IrAbort();
  }

  function alloc(): number {
    if (nextId > limits.maxAstNodes) {
      fail("AST_TOO_LARGE", `IR AST node count exceeds maxAstNodes (${limits.maxAstNodes})`);
    }
    return nextId++;
  }

  function checkDepth(depth: number): void {
    if (depth > limits.maxNesting) fail("NESTING_TOO_DEEP", `IR nesting exceeds maxNesting (${limits.maxNesting})`);
  }

  function enterObj(obj: object): void {
    if (seen.has(obj)) fail("CYCLIC_INPUT", "Cyclic IR structure forbidden");
    seen.add(obj);
  }

  function readProp(obj: object, key: string, label: string): unknown {
    try {
      return readOwnDataProperty(obj, key, label);
    } catch (e) {
      return fail(e instanceof DataBoundaryError ? e.code : "INVALID_INPUT", e instanceof Error ? e.message : String(e));
    }
  }

  const lowerType = (raw: unknown, depth: number): TypeExpr => {
    checkDepth(depth);
    if (typeof raw === "string") {
      return { id: alloc(), kind: "NamedType", name: raw, span: ZERO_SPAN };
    }
    if (Array.isArray(raw)) {
      const head = readProp(raw, "0", "type");
      if (raw.length === 2 && head === "list") {
        return { id: alloc(), kind: "ListType", item: lowerType(readProp(raw, "1", "type"), depth + 1), span: ZERO_SPAN };
      }
      if (raw.length >= 2 && head === "generic") {
        const gname = readProp(raw, "1", "type");
        if (typeof gname !== "string") fail("UNKNOWN_TYPE", "Invalid generic type name");
        const args: TypeExpr[] = [];
        for (let i = 2; i < raw.length; i++) args.push(lowerType(readProp(raw, String(i), "type"), depth + 1));
        return { id: alloc(), kind: "GenericType", name: gname, args, span: ZERO_SPAN };
      }
      fail("UNKNOWN_TYPE", "Invalid IR list type");
    }
    if (isPlainObject(raw)) {
      enterObj(raw);
      try {
        const keys = Object.keys(raw);
        if (keys.length > limits.maxRecordFields) fail("RECORD_TOO_LARGE", "Record type exceeds maxRecordFields");
        const fields = keys.map((k) => {
          if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved field name '${k}'`);
          return { name: k, typeExpr: lowerType(readProp(raw, k, "recordType"), depth + 1), span: ZERO_SPAN };
        });
        return { id: alloc(), kind: "RecordType", fields, span: ZERO_SPAN };
      } finally {
        seen.delete(raw);
      }
    }
    return fail("UNKNOWN_TYPE", "Invalid IR type expression");
  };

  const lowerParams = (raw: unknown, depth: number): Param[] => {
    if (!Array.isArray(raw)) fail("EXPECTED_PARAMS", "Expected IR params array");
    const arr = raw as unknown[];
    enterObj(arr);
    try {
      return arr.map((_, idx) => {
        const item = readProp(arr, String(idx), "params");
        if (!Array.isArray(item) || (item.length !== 2 && item.length !== 3)) {
          fail("EXPECTED_PARAM", "Expected [name, type] or [name, type, default] tuple");
        }
        const name = readProp(item, "0", "param");
        const t = readProp(item, "1", "param");
        if (typeof name !== "string") fail("INVALID_PARAM", "Param name must be string");
        const defaultValue = item.length === 3 ? lowerExpr(readProp(item, "2", "param"), depth + 1) : undefined;
        return {
          id: alloc(),
          name,
          typeExpr: lowerType(t, depth + 1),
          ...(defaultValue ? { defaultValue } : {}),
          span: ZERO_SPAN,
        };
      });
    } finally {
      seen.delete(arr);
    }
  };

  const lowerPattern = (raw: unknown, depth: number): Pattern => {
    checkDepth(depth);
    if (typeof raw === "string") {
      if (raw === "_") return { id: alloc(), kind: "WildcardPat", span: ZERO_SPAN };
      return { id: alloc(), kind: "IdentPat", name: raw, span: ZERO_SPAN };
    }
    if (!Array.isArray(raw) || raw.length === 0) fail("EXPECTED_PATTERN", "Invalid IR pattern");
    const op = readProp(raw, "0", "pattern");
    if (op === "lit" && raw.length === 2) {
      const v = readProp(raw, "1", "pattern");
      if (typeof v !== "number" && typeof v !== "boolean" && typeof v !== "string") fail("EXPECTED_PATTERN", "Invalid lit pattern");
      return { id: alloc(), kind: "LitPat", value: v, span: ZERO_SPAN };
    }
    if (op === "rec_pat" && raw.length === 2) {
      const obj = readProp(raw, "1", "rec_pat");
      if (!isPlainObject(obj)) fail("EXPECTED_PATTERN", "rec_pat expects plain object");
      const fields = Object.keys(obj).map((k) => {
        if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
        return { name: k, pattern: lowerPattern(readProp(obj, k, "rec_pat"), depth + 1), span: ZERO_SPAN };
      });
      return { id: alloc(), kind: "RecordPat", fields, span: ZERO_SPAN };
    }
    if (op === "ctor_pat_pos" && raw.length === 3) {
      const head = readProp(raw, "1", "ctor_pat_pos");
      if (typeof head !== "string") fail("EXPECTED_PATTERN", "ctor_pat_pos expects string tag");
      const dot = head.indexOf(".");
      const qualifier = dot !== -1 ? head.slice(0, dot) : undefined;
      const tag = dot !== -1 ? head.slice(dot + 1) : head;
      return {
        id: alloc(),
        kind: "VariantPat",
        ...(qualifier ? { qualifier } : {}),
        tag,
        fields: [],
        positional: lowerPattern(readProp(raw, "2", "ctor_pat_pos"), depth + 1),
        span: ZERO_SPAN,
      };
    }
    if (op === "ctor_pat" && raw.length === 3) {
      const head = readProp(raw, "1", "ctor_pat");
      if (typeof head !== "string") fail("EXPECTED_PATTERN", "ctor_pat expects string tag");
      const obj = readProp(raw, "2", "ctor_pat");
      if (!isPlainObject(obj)) fail("EXPECTED_PATTERN", "ctor_pat expects plain object");
      const dot = head.indexOf(".");
      const qualifier = dot !== -1 ? head.slice(0, dot) : undefined;
      const tag = dot !== -1 ? head.slice(dot + 1) : head;
      const fields = Object.keys(obj).map((k) => {
        if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
        return { name: k, pattern: lowerPattern(readProp(obj, k, "ctor_pat"), depth + 1), span: ZERO_SPAN };
      });
      return {
        id: alloc(),
        kind: "VariantPat",
        ...(qualifier ? { qualifier } : {}),
        tag,
        fields,
        span: ZERO_SPAN,
      };
    }
    return fail("EXPECTED_PATTERN", `Unknown pattern op '${String(op)}'`);
  };

  const lowerBlock = (raw: unknown, depth: number): BlockExpr => {
    checkDepth(depth);
    if (!Array.isArray(raw) || raw.length === 0) fail("EMPTY_BLOCK", "IR block must be non-empty array");
    const arr = raw as unknown[];
    enterObj(arr);
    try {
      const lets: LetStmt[] = [];
      for (let i = 0; i < arr.length - 1; i++) {
        const stmt = readProp(arr, String(i), "block");
        if (!Array.isArray(stmt) || stmt.length !== 3) {
          fail("EXPECTED_LET", "Block statements before result must be ['let', name, expr] or ['let_rec', pat, expr]");
        }
        const op = readProp(stmt, "0", "let");
        if (op === "let_rec") {
          const pat = lowerPattern(readProp(stmt, "1", "let_rec"), depth + 1);
          if (pat.kind !== "RecordPat") fail("EXPECTED_PATTERN", "let_rec requires record pattern");
          lets.push({ id: alloc(), name: "", pattern: pat, value: lowerExpr(readProp(stmt, "2", "let_rec"), depth + 1), span: ZERO_SPAN });
        } else if (op === "let") {
          const name = readProp(stmt, "1", "let");
          if (typeof name !== "string") fail("INVALID_LET", "Let variable name must be string");
          lets.push({ id: alloc(), name, value: lowerExpr(readProp(stmt, "2", "let"), depth + 1), span: ZERO_SPAN });
        } else {
          fail("EXPECTED_LET", "Block statements before result must be ['let', name, expr]");
        }
      }
      const result = lowerExpr(readProp(arr, String(arr.length - 1), "block"), depth + 1);
      return { id: alloc(), lets, result, span: ZERO_SPAN };
    } finally {
      seen.delete(arr);
    }
  };

  const lowerExpr = (raw: unknown, depth: number): Expr => {
    checkDepth(depth);
    if (typeof raw === "number") {
      if (!Number.isFinite(raw)) fail("NON_FINITE_NUMBER", "Non-finite number in IR");
      return { id: alloc(), kind: "NumLit", value: raw === 0 ? 0 : raw, span: ZERO_SPAN };
    }
    if (typeof raw === "boolean") {
      return { id: alloc(), kind: "BoolLit", value: raw, span: ZERO_SPAN };
    }
    if (raw === null) {
      return { id: alloc(), kind: "UnitLit", span: ZERO_SPAN };
    }
    if (typeof raw === "string") {
      if (raw.includes(".")) {
        const parts = raw.split(".");
        let acc: Expr = { id: alloc(), kind: "Ident", name: parts[0]!, span: ZERO_SPAN };
        for (let i = 1; i < parts.length; i++) {
          acc = { id: alloc(), kind: "FieldAccess", target: acc, field: parts[i]!, span: ZERO_SPAN };
        }
        return acc;
      }
      return { id: alloc(), kind: "Ident", name: raw, span: ZERO_SPAN };
    }
    if (!Array.isArray(raw) || raw.length === 0) fail("EXPECTED_EXPR", "Invalid IR expression");
    const arr = raw as unknown[];
    enterObj(arr);
    try {
      const op = readProp(arr, "0", "expr");
      if (typeof op !== "string") fail("EXPECTED_EXPR", "IR expression tuple must start with string opcode");

      if (op === "txt" && arr.length === 2) {
        const s = readProp(arr, "1", "txt");
        if (typeof s !== "string") fail("INVALID_TEXT", "['txt', s] expects string");
        if (hasLoneSurrogate(s)) fail("INVALID_UNICODE", "['txt', s] contains unpaired UTF-16 surrogate");
        if (s.length > limits.maxStringLength) fail("STRING_TOO_LONG", "Text literal exceeds maxStringLength");
        return { id: alloc(), kind: "TextLit", value: s, span: ZERO_SPAN };
      }
      if (op === "hole" && arr.length === 2) {
        const h = readProp(arr, "1", "hole");
        if (typeof h !== "string") fail("INVALID_HOLE", "['hole', name] expects string");
        return { id: alloc(), kind: "HoleExpr", name: h, span: ZERO_SPAN };
      }
      if (op === "list") {
        if (arr.length - 1 > limits.maxListLength) fail("LIST_TOO_LONG", "List literal exceeds maxListLength");
        const items: Expr[] = [];
        for (let i = 1; i < arr.length; i++) items.push(lowerExpr(readProp(arr, String(i), "list"), depth + 1));
        return { id: alloc(), kind: "ListLit", items, span: ZERO_SPAN };
      }
      if (op === "rec" && arr.length === 2) {
        const obj = readProp(arr, "1", "rec");
        if (!isPlainObject(obj)) fail("INVALID_RECORD", "['rec', obj] expects plain object");
        enterObj(obj);
        try {
          const keys = Object.keys(obj);
          if (keys.length > limits.maxRecordFields) fail("RECORD_TOO_LARGE", "Record literal exceeds maxRecordFields");
          const fields = keys.map((k) => {
            if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
            return { name: k, value: lowerExpr(readProp(obj, k, "rec"), depth + 1), span: ZERO_SPAN };
          });
          return { id: alloc(), kind: "RecordLit", fields, span: ZERO_SPAN };
        } finally {
          seen.delete(obj);
        }
      }
      if (op === "get" && arr.length === 3) {
        const f = readProp(arr, "2", "get");
        if (typeof f !== "string") fail("INVALID_FIELD", "Field name must be string");
        return { id: alloc(), kind: "FieldAccess", target: lowerExpr(readProp(arr, "1", "get"), depth + 1), field: f, span: ZERO_SPAN };
      }
      if ((op === "-" || op === "!") && arr.length === 2) {
        return { id: alloc(), kind: "UnaryExpr", op, operand: lowerExpr(readProp(arr, "1", op), depth + 1), span: ZERO_SPAN };
      }
      if (BIN_OPS.has(op) && arr.length === 3) {
        return {
          id: alloc(),
          kind: "BinaryExpr",
          op: op as BinaryOp,
          left: lowerExpr(readProp(arr, "1", op), depth + 1),
          right: lowerExpr(readProp(arr, "2", op), depth + 1),
          span: ZERO_SPAN,
        };
      }
      if (op === "if" && arr.length === 4) {
        const tb = readProp(arr, "2", "if");
        const eb = readProp(arr, "3", "if");
        return {
          id: alloc(),
          kind: "IfExpr",
          cond: lowerExpr(readProp(arr, "1", "if"), depth + 1),
          thenBranch: lowerBlock(tb, depth + 1),
          elseBranch: lowerBlock(eb, depth + 1),
          span: ZERO_SPAN,
        };
      }
      if (op === "pipe" && arr.length === 3) {
        return {
          id: alloc(),
          kind: "PipeExpr",
          left: lowerExpr(readProp(arr, "1", "pipe"), depth + 1),
          target: lowerExpr(readProp(arr, "2", "pipe"), depth + 1),
          span: ZERO_SPAN,
        };
      }
      if (op === "call_named" && arr.length === 4) {
        const callee = readProp(arr, "1", "call_named");
        if (typeof callee !== "string") fail("INVALID_CALL", "Callee must be string");
        const rawPos = readProp(arr, "2", "call_named");
        if (!Array.isArray(rawPos)) fail("INVALID_CALL", "Positional args must be array");
        const args = rawPos.map((a) => lowerExpr(a, depth + 1));
        const rawNamed = readProp(arr, "3", "call_named");
        if (!isPlainObject(rawNamed)) fail("INVALID_CALL", "Named args must be plain object");
        const namedArgs: NamedArg[] = Object.keys(rawNamed).map((k) => {
          if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
          return { name: k, value: lowerExpr(readProp(rawNamed, k, "call_named"), depth + 1), span: ZERO_SPAN };
        });
        return { id: alloc(), kind: "CallExpr", callee, args, namedArgs, span: ZERO_SPAN };
      }
      if (op === "cap_named" && arr.length === 4) {
        const cap = readProp(arr, "1", "cap_named");
        if (typeof cap !== "string") fail("INVALID_CAP", "Capability must be string");
        const rawPos = readProp(arr, "2", "cap_named");
        if (!Array.isArray(rawPos)) fail("INVALID_CAP", "Positional args must be array");
        const args = rawPos.map((a) => lowerExpr(a, depth + 1));
        const rawNamed = readProp(arr, "3", "cap_named");
        if (!isPlainObject(rawNamed)) fail("INVALID_CAP", "Named args must be plain object");
        const namedArgs: NamedArg[] = Object.keys(rawNamed).map((k) => {
          if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
          return { name: k, value: lowerExpr(readProp(rawNamed, k, "cap_named"), depth + 1), span: ZERO_SPAN };
        });
        return { id: alloc(), kind: "CapCallExpr", capability: cap, args, namedArgs, span: ZERO_SPAN };
      }
      if (op === "call" && arr.length >= 2) {
        const callee = readProp(arr, "1", "call");
        if (typeof callee !== "string") fail("INVALID_CALL", "Callee must be string");
        const args: Expr[] = [];
        for (let i = 2; i < arr.length; i++) args.push(lowerExpr(readProp(arr, String(i), "call"), depth + 1));
        return { id: alloc(), kind: "CallExpr", callee, args, span: ZERO_SPAN };
      }
      if (op === "cap" && arr.length >= 2) {
        const cap = readProp(arr, "1", "cap");
        if (typeof cap !== "string") fail("INVALID_CAP", "Capability must be string");
        const args: Expr[] = [];
        for (let i = 2; i < arr.length; i++) args.push(lowerExpr(readProp(arr, String(i), "cap"), depth + 1));
        return { id: alloc(), kind: "CapCallExpr", capability: cap, args, span: ZERO_SPAN };
      }
      if (op === "ctor" && arr.length === 3) {
        const head = readProp(arr, "1", "ctor");
        if (typeof head !== "string") fail("INVALID_CTOR", "ctor tag must be string");
        const obj = readProp(arr, "2", "ctor");
        if (!isPlainObject(obj)) fail("INVALID_CTOR", "ctor fields must be plain object");
        const dot = head.indexOf(".");
        const qualifier = dot !== -1 ? head.slice(0, dot) : undefined;
        const tag = dot !== -1 ? head.slice(dot + 1) : head;
        const fields = Object.keys(obj).map((k) => {
          if (FORBIDDEN_KEYS.has(k)) fail("FORBIDDEN_KEY", `Reserved key '${k}'`);
          return { name: k, value: lowerExpr(readProp(obj, k, "ctor"), depth + 1), span: ZERO_SPAN };
        });
        return {
          id: alloc(),
          kind: "VariantCtorExpr",
          ...(qualifier ? { qualifier } : {}),
          tag,
          fields,
          span: ZERO_SPAN,
        };
      }
      if (op === "match" && arr.length === 3) {
        const scrutinee = lowerExpr(readProp(arr, "1", "match"), depth + 1);
        const rawArms = readProp(arr, "2", "match");
        if (!Array.isArray(rawArms)) fail("INVALID_MATCH", "match arms must be array");
        const arms = rawArms.map((_, idx) => {
          const armTuple = readProp(rawArms, String(idx), "match.arms");
          if (!Array.isArray(armTuple) || armTuple.length !== 2) fail("INVALID_MATCH", "match arm must be [pat, body]");
          return {
            id: alloc(),
            pattern: lowerPattern(readProp(armTuple, "0", "match.arm"), depth + 1),
            body: lowerBlock(readProp(armTuple, "1", "match.arm"), depth + 1),
            span: ZERO_SPAN,
          };
        });
        return { id: alloc(), kind: "MatchExpr", scrutinee, arms, span: ZERO_SPAN };
      }
      return fail("EXPECTED_EXPR", `Unknown IR opcode '${op}'`);
    } finally {
      seen.delete(arr);
    }
  };

  try {
    if (!isPlainObject(ir)) fail("INVALID_IR", "IR root must be plain object");
    enterObj(ir);
    const v = readProp(ir, "v", "ir");
    if (v !== 1) fail("UNSUPPORTED_IR_VERSION", `Unsupported IR version ${String(v)}`);

    let moduleDecl: ModuleDecl | undefined;
    if (Object.prototype.hasOwnProperty.call(ir, "module")) {
      const modObj = readProp(ir, "module", "ir.module");
      if (!isPlainObject(modObj)) fail("INVALID_IR", "ir.module must be plain object");
      enterObj(modObj);
      const id = readProp(modObj, "id", "ir.module");
      if (typeof id !== "string") fail("INVALID_IR", "ir.module.id must be string");
      const version = Object.prototype.hasOwnProperty.call(modObj, "version") ? readProp(modObj, "version", "ir.module") : undefined;
      if (version !== undefined && typeof version !== "string") fail("INVALID_IR", "ir.module.version must be string");
      moduleDecl = { id: alloc(), moduleId: id, ...(version !== undefined ? { version } : {}), span: ZERO_SPAN };
      seen.delete(modObj);
    }

    const imports: ImportDecl[] = [];
    if (Object.prototype.hasOwnProperty.call(ir, "imports")) {
      const impsArr = readProp(ir, "imports", "ir.imports");
      if (!Array.isArray(impsArr)) fail("INVALID_IR", "ir.imports must be array");
      enterObj(impsArr);
      for (let i = 0; i < impsArr.length; i++) {
        const impObj = readProp(impsArr, String(i), "ir.imports");
        if (!isPlainObject(impObj)) fail("INVALID_IR", "Import entry must be plain object");
        enterObj(impObj);
        const modId = readProp(impObj, "moduleId", "import");
        if (typeof modId !== "string") fail("INVALID_IR", "import.moduleId must be string");
        const hashPin = Object.prototype.hasOwnProperty.call(impObj, "hashPin") ? readProp(impObj, "hashPin", "import") : undefined;
        if (hashPin !== undefined && typeof hashPin !== "string") fail("INVALID_IR", "import.hashPin must be string");
        const alias = Object.prototype.hasOwnProperty.call(impObj, "alias") ? readProp(impObj, "alias", "import") : undefined;
        if (alias !== undefined && typeof alias !== "string") fail("INVALID_IR", "import.alias must be string");
        let items: ImportItem[] | undefined;
        if (Object.prototype.hasOwnProperty.call(impObj, "items")) {
          const itemsArr = readProp(impObj, "items", "import.items");
          if (!Array.isArray(itemsArr)) fail("INVALID_IR", "import.items must be array");
          enterObj(itemsArr);
          items = [];
          for (let j = 0; j < itemsArr.length; j++) {
            const itObj = readProp(itemsArr, String(j), "import.items");
            if (!isPlainObject(itObj)) fail("INVALID_IR", "Import item must be plain object");
            enterObj(itObj);
            const itName = readProp(itObj, "name", "import.item");
            if (typeof itName !== "string") fail("INVALID_IR", "import.item.name must be string");
            const itAlias = Object.prototype.hasOwnProperty.call(itObj, "alias") ? readProp(itObj, "alias", "import.item") : undefined;
            if (itAlias !== undefined && typeof itAlias !== "string") fail("INVALID_IR", "import.item.alias must be string");
            items.push({ id: alloc(), name: itName, ...(itAlias !== undefined ? { alias: itAlias } : {}), span: ZERO_SPAN });
            seen.delete(itObj);
          }
          seen.delete(itemsArr);
        }
        imports.push({
          id: alloc(),
          moduleId: modId,
          ...(hashPin !== undefined ? { hashPin } : {}),
          ...(alias !== undefined ? { alias } : {}),
          ...(items !== undefined ? { items } : {}),
          span: ZERO_SPAN,
        });
        seen.delete(impObj);
      }
      seen.delete(impsArr);
    }

    const exportedTypeSet = new Set<string>();
    if (Object.prototype.hasOwnProperty.call(ir, "exportedTypes")) {
      const expArr = readProp(ir, "exportedTypes", "ir.exportedTypes");
      if (!Array.isArray(expArr)) fail("INVALID_IR", "ir.exportedTypes must be array");
      for (const n of expArr) {
        if (typeof n !== "string") fail("INVALID_IR", "exportedTypes entries must be strings");
        exportedTypeSet.add(n);
      }
    }

    const typeAliases: TypeAliasDecl[] = [];
    if (Object.prototype.hasOwnProperty.call(ir, "types")) {
      const typesObj = readProp(ir, "types", "ir.types");
      if (!isPlainObject(typesObj)) fail("INVALID_IR", "ir.types must be plain object");
      enterObj(typesObj);
      for (const name of Object.keys(typesObj)) {
        if (FORBIDDEN_KEYS.has(name)) fail("FORBIDDEN_KEY", `Reserved type name '${name}'`);
        typeAliases.push({
          id: alloc(),
          name,
          typeExpr: lowerType(readProp(typesObj, name, "ir.types"), 1),
          ...(exportedTypeSet.has(name) ? { exported: true } : {}),
          span: ZERO_SPAN,
        });
      }
      seen.delete(typesObj);
    }

    const variants: VariantDecl[] = [];
    if (Object.prototype.hasOwnProperty.call(ir, "variants")) {
      const varsArr = readProp(ir, "variants", "ir.variants");
      if (!Array.isArray(varsArr)) fail("INVALID_IR", "ir.variants must be array");
      enterObj(varsArr);
      for (let i = 0; i < varsArr.length; i++) {
        const vObj = readProp(varsArr, String(i), "ir.variants");
        if (!isPlainObject(vObj)) fail("INVALID_IR", "Variant entry must be plain object");
        enterObj(vObj);
        const vName = readProp(vObj, "name", "variant");
        if (typeof vName !== "string") fail("INVALID_VARIANT", "variant.name must be string");
        const exported = Object.prototype.hasOwnProperty.call(vObj, "exported") ? readProp(vObj, "exported", "variant") === true : false;
        const ctorsArr = readProp(vObj, "ctors", "variant");
        if (!Array.isArray(ctorsArr)) fail("INVALID_VARIANT", "variant.ctors must be array");
        const constructors: VariantCtorDecl[] = ctorsArr.map((_, ci) => {
          const cObj = readProp(ctorsArr, String(ci), "variant.ctors");
          if (!isPlainObject(cObj)) fail("INVALID_VARIANT", "ctor entry must be plain object");
          const tag = readProp(cObj, "tag", "ctor");
          if (typeof tag !== "string") fail("INVALID_VARIANT", "ctor.tag must be string");
          const fieldsArr = readProp(cObj, "fields", "ctor");
          if (!Array.isArray(fieldsArr)) fail("INVALID_VARIANT", "ctor.fields must be array");
          const fields = fieldsArr.map((_, fi) => {
            const ft = readProp(fieldsArr, String(fi), "ctor.fields");
            if (!Array.isArray(ft) || ft.length !== 2) fail("INVALID_VARIANT", "ctor field must be [name, type]");
            const fn = readProp(ft, "0", "ctor.field");
            if (typeof fn !== "string") fail("INVALID_VARIANT", "ctor field name must be string");
            return { name: fn, typeExpr: lowerType(readProp(ft, "1", "ctor.field"), 1), span: ZERO_SPAN };
          });
          return { id: alloc(), tag, fields, span: ZERO_SPAN };
        });
        variants.push({ id: alloc(), name: vName, constructors, ...(exported ? { exported: true } : {}), span: ZERO_SPAN });
        seen.delete(vObj);
      }
      seen.delete(varsArr);
    }

    const functions: FnDecl[] = [];
    if (Object.prototype.hasOwnProperty.call(ir, "fns")) {
      const fnsArr = readProp(ir, "fns", "ir.fns");
      if (!Array.isArray(fnsArr)) fail("INVALID_IR", "ir.fns must be array");
      enterObj(fnsArr);
      for (let i = 0; i < fnsArr.length; i++) {
        const fnObj = readProp(fnsArr, String(i), "ir.fns");
        if (!isPlainObject(fnObj)) fail("INVALID_IR", "Function entry must be plain object");
        enterObj(fnObj);
        const name = readProp(fnObj, "name", "fn");
        if (typeof name !== "string") fail("INVALID_FN", "fn.name must be string");
        const exported = Object.prototype.hasOwnProperty.call(fnObj, "exported") ? readProp(fnObj, "exported", "fn") === true : false;
        functions.push({
          id: alloc(),
          name,
          params: lowerParams(readProp(fnObj, "params", "fn"), 1),
          returnType: lowerType(readProp(fnObj, "ret", "fn"), 1),
          body: lowerBlock(readProp(fnObj, "body", "fn"), 1),
          ...(exported ? { exported: true } : {}),
          span: ZERO_SPAN,
        });
        seen.delete(fnObj);
      }
      seen.delete(fnsArr);
    }

    const handlers: HandlerDecl[] = [];
    if (Object.prototype.hasOwnProperty.call(ir, "ons")) {
      const onsArr = readProp(ir, "ons", "ir.ons");
      if (!Array.isArray(onsArr)) fail("INVALID_IR", "ir.ons must be array");
      enterObj(onsArr);
      for (let i = 0; i < onsArr.length; i++) {
        const onObj = readProp(onsArr, String(i), "ir.ons");
        if (!isPlainObject(onObj)) fail("INVALID_IR", "Handler entry must be plain object");
        enterObj(onObj);
        const event = readProp(onObj, "event", "on");
        if (typeof event !== "string") fail("INVALID_HANDLER", "on.event must be string");
        handlers.push({
          id: alloc(),
          event,
          params: lowerParams(readProp(onObj, "params", "on"), 1),
          returnType: lowerType(readProp(onObj, "ret", "on"), 1),
          body: lowerBlock(readProp(onObj, "body", "on"), 1),
          span: ZERO_SPAN,
        });
        seen.delete(onObj);
      }
      seen.delete(onsArr);
    }

    return {
      ast: {
        ...(moduleDecl ? { moduleDecl } : {}),
        ...(imports.length > 0 ? { imports } : {}),
        typeAliases,
        ...(variants.length > 0 ? { variants } : {}),
        functions,
        handlers,
        nodeCount: nextId - 1,
      },
      diagnostics,
    };
  } catch (e) {
    if (e instanceof IrAbort) return { ast: null, diagnostics };
    throw e;
  }
}

export function checkIr(ir: unknown, context: Context): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  let serialized = "";
  try {
    serialized = JSON.stringify(ir) ?? "";
  } catch {
    return Object.freeze({
      status: "invalid",
      revision: "sha256:invalid",
      source: "",
      syntax: "compact",
      ast: null,
      diagnostics: Object.freeze([{ code: "INVALID_IR", severity: "error" as const, message: "IR is not JSON-serializable", span: ZERO_SPAN }]),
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
  }
  const revision = `sha256:${sha256Hex(serialized)}`;
  if (utf8ByteLength(serialized) > limits.maxSourceBytes) {
    return Object.freeze({
      status: "invalid",
      revision,
      source: serialized.slice(0, 256),
      syntax: "compact",
      ast: null,
      diagnostics: Object.freeze([{ code: "SOURCE_TOO_LARGE", severity: "error" as const, message: `IR exceeds maxSourceBytes (${limits.maxSourceBytes})`, span: ZERO_SPAN }]),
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
  }
  const lowered = irToAst(ir, limits);
  if (!lowered.ast || lowered.diagnostics.length > 0) {
    return Object.freeze({
      status: "invalid",
      revision,
      source: serialized,
      syntax: "compact",
      ast: null,
      diagnostics: Object.freeze(lowered.diagnostics.slice(0, limits.maxDiagnostics)),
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
  }
  return checkAst(lowered.ast, serialized, "compact", context, revision);
}

export function irToCanonicalSource(ir: unknown, limits: Limits = DEFAULT_LIMITS): string | null {
  const lowered = irToAst(ir, limits);
  if (!lowered.ast || lowered.diagnostics.length > 0) return null;
  return format(lowered.ast);
}
