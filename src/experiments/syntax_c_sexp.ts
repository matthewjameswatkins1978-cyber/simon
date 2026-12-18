/**
 * Candidate C: S-expression surface syntax experiment lowering to the shared Simon Program AST.
 * Isolated in src/experiments/ for empirical token and LLM-generation comparison.
 */

import { checkAst } from "../core/checker.js";
import { utf8ByteLength } from "../core/data.js";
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
  LetStmt,
  Limits,
  Param,
  Program,
  Span,
  TypeAliasDecl,
  TypeExpr,
} from "../core/types.js";

type SexpNode =
  | { kind: "atom"; value: string; isString: boolean; span: Span }
  | { kind: "list"; items: SexpNode[]; span: Span };

const BIN_OPS = new Set<string>(["+", "-", "*", "/", "%", "++", "==", "!=", "<", "<=", ">", ">=", "&&", "||"]);

class SexpAbort extends Error {}

function tokenizeSexp(source: string, limits: Limits): { forms: SexpNode[]; diagnostics: Diagnostic[] } {
  if (utf8ByteLength(source) > limits.maxSourceBytes) {
    return {
      forms: [],
      diagnostics: [{
        code: "SOURCE_TOO_LARGE",
        severity: "error",
        message: `Source exceeds maxSourceBytes (${limits.maxSourceBytes})`,
        span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 },
      }],
    };
  }

  const diagnostics: Diagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const skipWs = () => {
    while (i < source.length) {
      const ch = source[i]!;
      if (ch === " " || ch === "\t" || ch === "\r") { i++; col++; }
      else if (ch === "\n") { i++; line++; col = 1; }
      else if (ch === ";") { while (i < source.length && source[i] !== "\n") { i++; col++; } }
      else break;
    }
  };

  const readNode = (depth: number): SexpNode | null => {
    skipWs();
    if (i >= source.length) return null;
    if (depth > limits.maxNesting) {
      diagnostics.push({ code: "NESTING_TOO_DEEP", severity: "error", message: `Nesting exceeds maxNesting`, span: { start: i, end: i + 1, line, col } });
      throw new SexpAbort();
    }
    const start = i, sLine = line, sCol = col;
    const ch = source[i]!;
    if (ch === "(") {
      i++; col++;
      const items: SexpNode[] = [];
      while (true) {
        skipWs();
        if (i >= source.length) {
          diagnostics.push({ code: "UNEXPECTED_EOF", severity: "error", message: "Unterminated '('", span: { start, end: i, line: sLine, col: sCol } });
          throw new SexpAbort();
        }
        if (source[i] === ")") {
          i++; col++;
          return { kind: "list", items, span: { start, end: i, line: sLine, col: sCol } };
        }
        const child = readNode(depth + 1);
        if (child) items.push(child);
      }
    }
    if (ch === ")") {
      diagnostics.push({ code: "UNEXPECTED_TOKEN", severity: "error", message: "Unexpected ')'", span: { start, end: i + 1, line: sLine, col: sCol } });
      throw new SexpAbort();
    }
    if (ch === '"') {
      i++; col++;
      let str = "";
      let closed = false;
      while (i < source.length) {
        const c = source[i]!;
        if (c === '"') { i++; col++; closed = true; break; }
        if (c === "\\") {
          i++; col++;
          const esc = source[i++]; col++;
          str += esc === "n" ? "\n" : esc === "t" ? "\t" : esc === "r" ? "\r" : esc ?? "";
        } else {
          if (c === "\n") { line++; col = 1; } else col++;
          str += c; i++;
        }
      }
      if (!closed) {
        diagnostics.push({ code: "UNTERMINATED_STRING", severity: "error", message: "Unterminated string", span: { start, end: i, line: sLine, col: sCol } });
        throw new SexpAbort();
      }
      return { kind: "atom", value: str, isString: true, span: { start, end: i, line: sLine, col: sCol } };
    }
    let atom = "";
    while (i < source.length && !/[\s()";]/.test(source[i]!)) {
      atom += source[i]!;
      i++; col++;
    }
    return { kind: "atom", value: atom, isString: false, span: { start, end: i, line: sLine, col: sCol } };
  };

  const forms: SexpNode[] = [];
  try {
    while (true) {
      skipWs();
      if (i >= source.length) break;
      const n = readNode(0);
      if (n) forms.push(n);
    }
  } catch (e) {
    if (!(e instanceof SexpAbort)) throw e;
  }
  return { forms, diagnostics };
}

export function parseSexp(source: string, limits: Limits = DEFAULT_LIMITS): { ast: Program | null; diagnostics: Diagnostic[] } {
  const { forms, diagnostics } = tokenizeSexp(source, limits);
  if (diagnostics.length > 0) return { ast: null, diagnostics };

  let nextId = 1;
  const alloc = (span: Span): number => {
    if (nextId > limits.maxAstNodes) {
      diagnostics.push({ code: "AST_TOO_LARGE", severity: "error", message: "AST node limit exceeded", span });
      throw new SexpAbort();
    }
    return nextId++;
  };

  const atomName = (n: SexpNode, what: string): string => {
    if (n.kind !== "atom" || n.isString) {
      diagnostics.push({ code: "UNEXPECTED_TOKEN", severity: "error", message: `Expected ${what}`, span: n.span });
      throw new SexpAbort();
    }
    return n.value;
  };

  const lowerType = (n: SexpNode): TypeExpr => {
    if (n.kind === "atom") {
      return { id: alloc(n.span), kind: "NamedType", name: atomName(n, "type"), span: n.span };
    }
    if (n.items.length === 0) {
      diagnostics.push({ code: "EXPECTED_TYPE", severity: "error", message: "Empty type form", span: n.span });
      throw new SexpAbort();
    }
    const head = atomName(n.items[0]!, "type head");
    if (head === "list" && n.items.length === 2) {
      return { id: alloc(n.span), kind: "ListType", item: lowerType(n.items[1]!), span: n.span };
    }
    if (head === "rec") {
      const seen = new Set<string>();
      const fields = n.items.slice(1).map((pair) => {
        if (pair.kind !== "list" || pair.items.length !== 2) {
          diagnostics.push({ code: "EXPECTED_FIELD", severity: "error", message: "Expected (field Type)", span: pair.span });
          throw new SexpAbort();
        }
        const name = atomName(pair.items[0]!, "field name");
        if (FORBIDDEN_KEYS.has(name)) diagnostics.push({ code: "FORBIDDEN_KEY", severity: "error", message: `Forbidden key '${name}'`, span: pair.span });
        if (seen.has(name)) diagnostics.push({ code: "DUPLICATE_FIELD", severity: "error", message: `Duplicate field '${name}'`, span: pair.span });
        seen.add(name);
        return { name, typeExpr: lowerType(pair.items[1]!), span: pair.span };
      });
      return { id: alloc(n.span), kind: "RecordType", fields, span: n.span };
    }
    diagnostics.push({ code: "UNKNOWN_TYPE", severity: "error", message: `Invalid type form '${head}'`, span: n.span });
    throw new SexpAbort();
  };

  const lowerParams = (n: SexpNode): Param[] => {
    if (n.kind !== "list") {
      diagnostics.push({ code: "EXPECTED_PARAMS", severity: "error", message: "Expected parameter list", span: n.span });
      throw new SexpAbort();
    }
    return n.items.map((p) => {
      if (p.kind !== "list" || p.items.length !== 2) {
        diagnostics.push({ code: "EXPECTED_PARAM", severity: "error", message: "Expected (name Type)", span: p.span });
        throw new SexpAbort();
      }
      return { id: alloc(p.span), name: atomName(p.items[0]!, "param name"), typeExpr: lowerType(p.items[1]!), span: p.span };
    });
  };

  const lowerBlock = (nodes: SexpNode[], span: Span): BlockExpr => {
    const lets: LetStmt[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const f = nodes[i]!;
      if (f.kind !== "list" || f.items.length !== 3 || atomName(f.items[0]!, "let") !== "let") {
        diagnostics.push({ code: "EXPECTED_LET", severity: "error", message: "Block statements before result must be (let name expr)", span: f.span });
        throw new SexpAbort();
      }
      lets.push({ id: alloc(f.span), name: atomName(f.items[1]!, "var name"), value: lowerExpr(f.items[2]!), span: f.span });
    }
    if (nodes.length === 0) {
      diagnostics.push({ code: "EMPTY_BLOCK", severity: "error", message: "Block must contain a result expression", span });
      throw new SexpAbort();
    }
    return { id: alloc(span), lets, result: lowerExpr(nodes[nodes.length - 1]!), span };
  };

  const lowerExpr = (n: SexpNode): Expr => {
    if (n.kind === "atom") {
      if (n.isString) return { id: alloc(n.span), kind: "TextLit", value: n.value, span: n.span };
      if (n.value === "true" || n.value === "false") return { id: alloc(n.span), kind: "BoolLit", value: n.value === "true", span: n.span };
      if (n.value === "unit") return { id: alloc(n.span), kind: "UnitLit", span: n.span };
      if (n.value.startsWith("?") && n.value.length > 1) return { id: alloc(n.span), kind: "HoleExpr", name: n.value.slice(1), span: n.span };
      if (/^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(n.value)) {
        const num = Number(n.value);
        return { id: alloc(n.span), kind: "NumLit", value: num === 0 ? 0 : num, span: n.span };
      }
      if (n.value.includes(".")) {
        const parts = n.value.split(".");
        let acc: Expr = { id: alloc(n.span), kind: "Ident", name: parts[0]!, span: n.span };
        for (let k = 1; k < parts.length; k++) {
          acc = { id: alloc(n.span), kind: "FieldAccess", target: acc, field: parts[k]!, span: n.span };
        }
        return acc;
      }
      return { id: alloc(n.span), kind: "Ident", name: n.value, span: n.span };
    }

    if (n.items.length === 0) return { id: alloc(n.span), kind: "UnitLit", span: n.span };
    const head = atomName(n.items[0]!, "operator or function");

    if (head === "list") return { id: alloc(n.span), kind: "ListLit", items: n.items.slice(1).map(lowerExpr), span: n.span };
    if (head === "rec") {
      const seen = new Set<string>();
      const fields = n.items.slice(1).map((pair) => {
        if (pair.kind !== "list" || pair.items.length !== 2) {
          diagnostics.push({ code: "EXPECTED_FIELD", severity: "error", message: "Expected (field expr)", span: pair.span });
          throw new SexpAbort();
        }
        const name = atomName(pair.items[0]!, "field name");
        if (FORBIDDEN_KEYS.has(name)) diagnostics.push({ code: "FORBIDDEN_KEY", severity: "error", message: `Forbidden key '${name}'`, span: pair.span });
        if (seen.has(name)) diagnostics.push({ code: "DUPLICATE_FIELD", severity: "error", message: `Duplicate field '${name}'`, span: pair.span });
        seen.add(name);
        return { name, value: lowerExpr(pair.items[1]!), span: pair.span };
      });
      return { id: alloc(n.span), kind: "RecordLit", fields, span: n.span };
    }
    if (head === "get" && n.items.length === 3) {
      return { id: alloc(n.span), kind: "FieldAccess", target: lowerExpr(n.items[1]!), field: atomName(n.items[2]!, "field"), span: n.span };
    }
    if (head === "if" && n.items.length === 4) {
      return {
        id: alloc(n.span),
        kind: "IfExpr",
        cond: lowerExpr(n.items[1]!),
        thenBranch: lowerBlock([n.items[2]!], n.items[2]!.span),
        elseBranch: lowerBlock([n.items[3]!], n.items[3]!.span),
        span: n.span,
      };
    }
    if (head === "do") return lowerBlock(n.items.slice(1), n.span) as unknown as Expr;
    if ((head === "-" || head === "!") && n.items.length === 2) {
      return { id: alloc(n.span), kind: "UnaryExpr", op: head, operand: lowerExpr(n.items[1]!), span: n.span };
    }
    if (BIN_OPS.has(head) && n.items.length === 3) {
      return { id: alloc(n.span), kind: "BinaryExpr", op: head as BinaryOp, left: lowerExpr(n.items[1]!), right: lowerExpr(n.items[2]!), span: n.span };
    }
    if (head.includes(".")) {
      return { id: alloc(n.span), kind: "CapCallExpr", capability: head, args: n.items.slice(1).map(lowerExpr), span: n.span };
    }
    return { id: alloc(n.span), kind: "CallExpr", callee: head, args: n.items.slice(1).map(lowerExpr), span: n.span };
  };

  const typeAliases: TypeAliasDecl[] = [];
  const functions: FnDecl[] = [];
  const handlers: HandlerDecl[] = [];

  try {
    for (const f of forms) {
      if (f.kind !== "list" || f.items.length < 3) {
        diagnostics.push({ code: "EXPECTED_DECL", severity: "error", message: "Top-level form must be (type|fn|on ...)", span: f.span });
        continue;
      }
      const head = atomName(f.items[0]!, "declaration");
      if (head === "type" && f.items.length === 3) {
        typeAliases.push({ id: alloc(f.span), name: atomName(f.items[1]!, "type name"), typeExpr: lowerType(f.items[2]!), span: f.span });
      } else if (head === "fn" && f.items.length >= 5) {
        functions.push({
          id: alloc(f.span),
          name: atomName(f.items[1]!, "fn name"),
          params: lowerParams(f.items[2]!),
          returnType: lowerType(f.items[3]!),
          body: lowerBlock(f.items.slice(4), f.span),
          span: f.span,
        });
      } else if (head === "on" && f.items.length >= 5) {
        handlers.push({
          id: alloc(f.span),
          event: atomName(f.items[1]!, "event name"),
          params: lowerParams(f.items[2]!),
          returnType: lowerType(f.items[3]!),
          body: lowerBlock(f.items.slice(4), f.span),
          span: f.span,
        });
      } else {
        diagnostics.push({ code: "EXPECTED_DECL", severity: "error", message: `Invalid top-level form '${head}'`, span: f.span });
      }
    }
    return {
      ast: diagnostics.length > 0 ? null : { typeAliases, functions, handlers, nodeCount: nextId - 1 },
      diagnostics,
    };
  } catch (e) {
    if (e instanceof SexpAbort) return { ast: null, diagnostics };
    throw e;
  }
}

export function checkSexp(source: string, context: Context): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const parsed = parseSexp(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return Object.freeze({
      status: "invalid",
      revision,
      source,
      syntax: "compact",
      ast: null,
      diagnostics: Object.freeze(parsed.diagnostics.slice(0, limits.maxDiagnostics)),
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
  return checkAst(parsed.ast, source, "compact", context, revision);
}

function fmtType(t: TypeExpr): string {
  if (t.kind === "NamedType") return t.name;
  if (t.kind === "ListType") return `(list ${fmtType(t.item)})`;
  if (t.kind === "GenericType") return `(${t.name} ${t.args.map(fmtType).join(" ")})`;
  return `(rec ${t.fields.map((f) => `(${f.name} ${fmtType(f.typeExpr)})`).join(" ")})`;
}

function fmtExpr(e: Expr): string {
  switch (e.kind) {
    case "NumLit": return String(e.value);
    case "RatLit": return `(rat ${e.num} ${e.den})`;
    case "RangeExpr": return `(range ${fmtExpr(e.start)} ${fmtExpr(e.end)})`;
    case "TimedExpr": return `(hold ${fmtExpr(e.value)} ${fmtExpr(e.duration)})`;
    case "BoolLit": return e.value ? "true" : "false";
    case "TextLit": return JSON.stringify(e.value);
    case "UnitLit": return "unit";
    case "Ident": return e.name;
    case "HoleExpr": return `?${e.name}`;
    case "ListLit": return `(list${e.items.length ? " " + e.items.map(fmtExpr).join(" ") : ""})`;
    case "RecordLit": return `(rec ${e.fields.map((f) => `(${f.name} ${fmtExpr(f.value)})`).join(" ")})`;
    case "RecordUpdateExpr": return `(upd ${e.base.name} ${e.fields.map((f) => `(${f.name} ${fmtExpr(f.value)})`).join(" ")})`;
    case "PipeExpr": return `(pipe ${fmtExpr(e.left)} ${fmtExpr(e.target)})`;
    case "FieldAccess": return e.target.kind === "Ident" ? `${e.target.name}.${e.field}` : `(get ${fmtExpr(e.target)} ${e.field})`;
    case "UnaryExpr": return `(${e.op} ${fmtExpr(e.operand)})`;
    case "BinaryExpr": return `(${e.op} ${fmtExpr(e.left)} ${fmtExpr(e.right)})`;
    case "IfExpr": return `(if ${fmtExpr(e.cond)} ${fmtExpr(e.thenBranch.result)} ${fmtExpr(e.elseBranch.result)})`;
    case "CallExpr": {
      const allArgs = [...e.args.map(fmtExpr), ...(e.namedArgs ?? []).map((na) => `(${na.name}: ${fmtExpr(na.value)})`)];
      return `(${e.callee}${allArgs.length ? " " + allArgs.join(" ") : ""})`;
    }
    case "CapCallExpr": {
      const allArgs = [...e.args.map(fmtExpr), ...(e.namedArgs ?? []).map((na) => `(${na.name}: ${fmtExpr(na.value)})`)];
      return `(${e.capability}${allArgs.length ? " " + allArgs.join(" ") : ""})`;
    }
    case "VariantCtorExpr": {
      const head = e.qualifier ? `${e.qualifier}.${e.tag}` : e.tag;
      return `(${head} ${e.fields.map((f) => `(${f.name} ${fmtExpr(f.value)})`).join(" ")})`;
    }
    case "MatchExpr": return `(match ${fmtExpr(e.scrutinee)} ...)`;
  }
}

function fmtBlock(b: BlockExpr): string {
  const lets = b.lets.map((l) => `  (let ${l.name} ${fmtExpr(l.value)})`);
  lets.push(`  ${fmtExpr(b.result)}`);
  return lets.join("\n");
}

export function formatSexp(program: Program): string {
  const out: string[] = [];
  for (const ta of program.typeAliases) out.push(`(type ${ta.name} ${fmtType(ta.typeExpr)})`);
  for (const fn of program.functions) {
    const ps = fn.params.map((p) => `(${p.name} ${fmtType(p.typeExpr)})`).join(" ");
    out.push(`(fn ${fn.name} (${ps}) ${fmtType(fn.returnType)}\n${fmtBlock(fn.body)})`);
  }
  for (const h of program.handlers) {
    const ps = h.params.map((p) => `(${p.name} ${fmtType(p.typeExpr)})`).join(" ");
    out.push(`(on ${h.event} (${ps}) ${fmtType(h.returnType)}\n${fmtBlock(h.body)})`);
  }
  return out.join("\n\n") + "\n";
}
