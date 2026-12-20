import { checkAst } from "../core/checker.js";
import { sha256Hex } from "../core/hash.js";
import { lex, Token, TokenKind } from "../core/lexer.js";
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

const INFIX_PRECEDENCE: Readonly<Partial<Record<TokenKind, { prec: number; op: BinaryOp }>>> = {
  OR: { prec: 1, op: "||" },
  AND: { prec: 2, op: "&&" },
  EQ: { prec: 3, op: "==" },
  NEQ: { prec: 3, op: "!=" },
  LT: { prec: 4, op: "<" },
  LTE: { prec: 4, op: "<=" },
  GT: { prec: 4, op: ">" },
  GTE: { prec: 4, op: ">=" },
  PLUS: { prec: 5, op: "+" },
  MINUS: { prec: 5, op: "-" },
  CONCAT: { prec: 5, op: "++" },
  STAR: { prec: 6, op: "*" },
  SLASH: { prec: 6, op: "/" },
  PERCENT: { prec: 6, op: "%" },
};

type CompactToken = Token | { readonly kind: "INDENT" | "DEDENT"; readonly value: string; readonly span: Span };

function tokenizeCompact(source: string, limits: Limits): { tokens: CompactToken[]; diagnostics: Diagnostic[] } {
  const { tokens: raw, diagnostics } = lex(source, limits);
  if (diagnostics.length > 0) return { tokens: [], diagnostics };

  // Reconstruct logical lines with indentation outside (), [], {}
  const out: CompactToken[] = [];
  const indentStack = [0];
  let delimDepth = 0;
  let atLineStart = true;
  let i = 0;

  while (i < raw.length) {
    const t = raw[i]!;
    if (t.kind === "NEWLINE") {
      if (delimDepth === 0) {
        out.push(t);
        atLineStart = true;
      }
      i++;
      continue;
    }
    if (t.kind === "EOF") {
      while (indentStack.length > 1) {
        indentStack.pop();
        out.push({ kind: "DEDENT", value: "", span: t.span });
      }
      out.push(t);
      break;
    }
    if (atLineStart && delimDepth === 0) {
      atLineStart = false;
      const indent = t.span.col - 1;
      const top = indentStack[indentStack.length - 1]!;
      if (indent > top) {
        indentStack.push(indent);
        out.push({ kind: "INDENT", value: "", span: t.span });
      } else {
        while (indent < indentStack[indentStack.length - 1]!) {
          indentStack.pop();
          out.push({ kind: "DEDENT", value: "", span: t.span });
        }
        if (indent !== indentStack[indentStack.length - 1]!) {
          diagnostics.push({
            code: "INVALID_INDENT",
            severity: "error",
            message: `Inconsistent indentation (column ${t.span.col})`,
            span: t.span,
          });
          return { tokens: [], diagnostics };
        }
      }
    }

    if (t.kind === "LPAREN" || t.kind === "LBRACKET" || t.kind === "LBRACE") delimDepth++;
    if (t.kind === "RPAREN" || t.kind === "RBRACKET" || t.kind === "RBRACE") delimDepth = Math.max(0, delimDepth - 1);
    out.push(t);
    i++;
  }
  return { tokens: out, diagnostics };
}

class CompactAbort extends Error {}

class CompactParser {
  private pos = 0;
  private nextId = 1;
  private depth = 0;
  private delimDepth = 0;
  readonly diagnostics: Diagnostic[] = [];

  constructor(private readonly tokens: readonly CompactToken[], private readonly limits: Limits) {}

  private allocId(span: Span): number {
    if (this.nextId > this.limits.maxAstNodes) {
      this.error("AST_TOO_LARGE", `AST node count exceeds maxAstNodes (${this.limits.maxAstNodes})`, span);
      throw new CompactAbort();
    }
    return this.nextId++;
  }

  private peek(): CompactToken {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1]!;
  }

  private advance(): CompactToken {
    const t = this.peek();
    if (t.kind !== "EOF") this.pos++;
    return t;
  }

  private skipNewlines(): void {
    while (this.peek().kind === "NEWLINE") this.pos++;
  }

  private error(code: string, message: string, span: Span): void {
    if (this.diagnostics.length < this.limits.maxDiagnostics) {
      this.diagnostics.push({ code, severity: "error", message, span });
    }
  }

  private expect(kind: CompactToken["kind"], what: string): CompactToken {
    const t = this.peek();
    if (t.kind === kind) return this.advance();
    this.error("UNEXPECTED_TOKEN", `Expected ${what}, found '${t.value || t.kind}'`, t.span);
    throw new CompactAbort();
  }

  private spanFrom(a: Span, b: Span): Span {
    return { start: a.start, end: b.end, line: a.line, col: a.col };
  }

  parseProgram(): Program | null {
    const typeAliases: TypeAliasDecl[] = [];
    const functions: FnDecl[] = [];
    const handlers: HandlerDecl[] = [];
    try {
      while (true) {
        this.skipNewlines();
        const t = this.peek();
        if (t.kind === "EOF") break;
        if (t.kind === "KW_TYPE") {
          const kw = this.advance();
          const nameTok = this.expect("IDENT", "type name");
          this.expect("ASSIGN", "'='");
          const typeExpr = this.parseTypeExpr();
          typeAliases.push({ id: this.allocId(kw.span), name: nameTok.value, typeExpr, span: this.spanFrom(kw.span, typeExpr.span) });
        } else if (t.kind === "KW_FN") {
          const kw = this.advance();
          const nameTok = this.expect("IDENT", "function name");
          const params = this.parseParams();
          this.expect("COLON", "':'");
          const returnType = this.parseTypeExpr();
          const body = this.parseIndentedBlock();
          functions.push({ id: this.allocId(kw.span), name: nameTok.value, params, returnType, body, span: this.spanFrom(kw.span, body.span) });
        } else if (t.kind === "KW_ON") {
          const kw = this.advance();
          const eventTok = this.expect("IDENT", "event name");
          const params = this.parseParams();
          this.expect("COLON", "':'");
          const returnType = this.parseTypeExpr();
          const body = this.parseIndentedBlock();
          handlers.push({ id: this.allocId(kw.span), event: eventTok.value, params, returnType, body, span: this.spanFrom(kw.span, body.span) });
        } else {
          this.error("EXPECTED_DECL", `Expected 'type', 'fn', or 'on', found '${t.value || t.kind}'`, t.span);
          this.advance();
        }
      }
      return { typeAliases, functions, handlers, nodeCount: this.nextId - 1 };
    } catch (e) {
      if (e instanceof CompactAbort) return null;
      throw e;
    }
  }

  private parseParams(): Param[] {
    this.expect("LPAREN", "'('");
    this.delimDepth++;
    const params: Param[] = [];
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        const nameTok = this.expect("IDENT", "parameter name");
        this.expect("COLON", "':'");
        const typeExpr = this.parseTypeExpr();
        params.push({ id: this.allocId(nameTok.span), name: nameTok.value, typeExpr, span: this.spanFrom(nameTok.span, typeExpr.span) });
        if (this.peek().kind === "COMMA") {
          this.advance();
          if (this.peek().kind === "RPAREN") break;
        } else break;
      }
    }
    this.delimDepth--;
    this.expect("RPAREN", "')'");
    return params;
  }

  private parseTypeExpr(): TypeExpr {
    this.depth++;
    if (this.depth > this.limits.maxNesting) {
      this.error("NESTING_TOO_DEEP", `Type nesting exceeds maxNesting (${this.limits.maxNesting})`, this.peek().span);
      throw new CompactAbort();
    }
    try {
      const t = this.peek();
      if (t.kind === "LBRACE") {
        const lb = this.advance();
        this.delimDepth++;
        const fields: { name: string; typeExpr: TypeExpr; span: Span }[] = [];
        const seen = new Set<string>();
        while (this.peek().kind !== "RBRACE") {
          const fname = this.expect("IDENT", "field name");
          if (FORBIDDEN_KEYS.has(fname.value)) this.error("FORBIDDEN_KEY", `Reserved key '${fname.value}'`, fname.span);
          if (seen.has(fname.value)) this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}'`, fname.span);
          seen.add(fname.value);
          this.expect("COLON", "':'");
          const ftype = this.parseTypeExpr();
          fields.push({ name: fname.value, typeExpr: ftype, span: this.spanFrom(fname.span, ftype.span) });
          if (this.peek().kind === "COMMA") this.advance();
          else break;
        }
        this.delimDepth--;
        const rb = this.expect("RBRACE", "'}'");
        return { id: this.allocId(lb.span), kind: "RecordType", fields, span: this.spanFrom(lb.span, rb.span) };
      }
      const ident = this.expect("IDENT", "type name");
      if (ident.value === "list") {
        this.expect("LT", "'<'");
        const item = this.parseTypeExpr();
        const gt = this.expect("GT", "'>'");
        return { id: this.allocId(ident.span), kind: "ListType", item, span: this.spanFrom(ident.span, gt.span) };
      }
      return { id: this.allocId(ident.span), kind: "NamedType", name: ident.value, span: ident.span };
    } finally {
      this.depth--;
    }
  }

  private parseIndentedBlock(): BlockExpr {
    this.skipNewlines();
    const ind = this.expect("INDENT", "indented block");
    const lets: LetStmt[] = [];
    while (true) {
      this.skipNewlines();
      if (this.peek().kind !== "KW_LET") break;
      const letKw = this.advance();
      const nameTok = this.expect("IDENT", "variable name");
      this.expect("ASSIGN", "'='");
      const value = this.parseExpr(0);
      lets.push({ id: this.allocId(letKw.span), name: nameTok.value, value, span: this.spanFrom(letKw.span, value.span) });
    }
    this.skipNewlines();
    const result = this.parseExpr(0);
    this.skipNewlines();
    const ded = this.expect("DEDENT", "end of indented block");
    return { id: this.allocId(ind.span), lets, result, span: this.spanFrom(ind.span, ded.span) };
  }

  private parseExpr(minPrec: number): Expr {
    let left = this.parseUnary();
    while (true) {
      const next = this.peek();
      const info = INFIX_PRECEDENCE[next.kind as TokenKind];
      if (!info || info.prec < minPrec) break;
      this.advance();
      const right = this.parseExpr(info.prec + 1);
      left = { id: this.allocId(left.span), kind: "BinaryExpr", op: info.op, left, right, span: this.spanFrom(left.span, right.span) };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.kind === "MINUS" || t.kind === "BANG") {
      this.advance();
      this.depth++;
      if (this.depth > this.limits.maxNesting) {
        this.error("NESTING_TOO_DEEP", `Nesting exceeds maxNesting (${this.limits.maxNesting})`, t.span);
        throw new CompactAbort();
      }
      try {
        const operand = this.parseUnary();
        return { id: this.allocId(t.span), kind: "UnaryExpr", op: t.kind === "MINUS" ? "-" : "!", operand, span: this.spanFrom(t.span, operand.span) };
      } finally {
        this.depth--;
      }
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek().kind === "DOT") {
        this.advance();
        const field = this.expect("IDENT", "field or capability name");
        if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
          const { args, endSpan } = this.parseArgList();
          expr = { id: this.allocId(expr.span), kind: "CapCallExpr", capability: `${expr.name}.${field.value}`, args, span: this.spanFrom(expr.span, endSpan) };
        } else {
          expr = { id: this.allocId(expr.span), kind: "FieldAccess", target: expr, field: field.value, span: this.spanFrom(expr.span, field.span) };
        }
      } else if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
        const { args, endSpan } = this.parseArgList();
        expr = { id: this.allocId(expr.span), kind: "CallExpr", callee: expr.name, args, span: this.spanFrom(expr.span, endSpan) };
      } else break;
    }
    return expr;
  }

  private parseArgList(): { args: Expr[]; endSpan: Span } {
    this.expect("LPAREN", "'('");
    this.delimDepth++;
    const args: Expr[] = [];
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        args.push(this.parseExpr(0));
        if (this.peek().kind === "COMMA") {
          this.advance();
          if (this.peek().kind === "RPAREN") break;
        } else break;
      }
    }
    this.delimDepth--;
    const rp = this.expect("RPAREN", "')'");
    return { args, endSpan: rp.span };
  }

  private parsePrimary(): Expr {
    this.depth++;
    if (this.depth > this.limits.maxNesting) {
      this.error("NESTING_TOO_DEEP", `Nesting exceeds maxNesting (${this.limits.maxNesting})`, this.peek().span);
      throw new CompactAbort();
    }
    try {
      const t = this.peek();
      if (t.kind === "NUM") {
        this.advance();
        const v = Number(t.value);
        return { id: this.allocId(t.span), kind: "NumLit", value: v === 0 ? 0 : v, span: t.span };
      }
      if (t.kind === "BOOL") {
        this.advance();
        return { id: this.allocId(t.span), kind: "BoolLit", value: t.value === "true", span: t.span };
      }
      if (t.kind === "TEXT") {
        this.advance();
        return { id: this.allocId(t.span), kind: "TextLit", value: t.value, span: t.span };
      }
      if (t.kind === "HOLE") {
        this.advance();
        return { id: this.allocId(t.span), kind: "HoleExpr", name: t.value, span: t.span };
      }
      if (t.kind === "IDENT") {
        this.advance();
        return { id: this.allocId(t.span), kind: "Ident", name: t.value, span: t.span };
      }
      if (t.kind === "KW_IF") {
        const kw = this.advance();
        const cond = this.parseExpr(0);
        if (this.peek().kind === "COLON") {
          this.advance();
          const thenBranch = this.parseIndentedBlock();
          this.skipNewlines();
          this.expect("KW_ELSE", "'else'");
          this.expect("COLON", "':'");
          const elseBranch = this.parseIndentedBlock();
          return { id: this.allocId(kw.span), kind: "IfExpr", cond, thenBranch, elseBranch, span: this.spanFrom(kw.span, elseBranch.span) };
        }
        const thenTok = this.peek();
        if (thenTok.kind === "IDENT" && thenTok.value === "then") {
          this.advance();
        } else {
          this.error("EXPECTED_THEN", "Expected ':' or 'then' after if condition", thenTok.span);
          throw new CompactAbort();
        }
        const thenExpr = this.parseExpr(0);
        this.expect("KW_ELSE", "'else'");
        const elseExpr = this.parseExpr(0);
        return {
          id: this.allocId(kw.span),
          kind: "IfExpr",
          cond,
          thenBranch: { id: this.allocId(thenExpr.span), lets: [], result: thenExpr, span: thenExpr.span },
          elseBranch: { id: this.allocId(elseExpr.span), lets: [], result: elseExpr, span: elseExpr.span },
          span: this.spanFrom(kw.span, elseExpr.span),
        };
      }
      if (t.kind === "LPAREN") {
        const lp = this.advance();
        if (this.peek().kind === "RPAREN") {
          const rp = this.advance();
          return { id: this.allocId(lp.span), kind: "UnitLit", span: this.spanFrom(lp.span, rp.span) };
        }
        this.delimDepth++;
        const inner = this.parseExpr(0);
        this.delimDepth--;
        this.expect("RPAREN", "')'");
        return inner;
      }
      if (t.kind === "LBRACKET") {
        const lb = this.advance();
        this.delimDepth++;
        const items: Expr[] = [];
        while (this.peek().kind !== "RBRACKET") {
          items.push(this.parseExpr(0));
          if (this.peek().kind === "COMMA") this.advance();
          else break;
        }
        this.delimDepth--;
        const rb = this.expect("RBRACKET", "']'");
        return { id: this.allocId(lb.span), kind: "ListLit", items, span: this.spanFrom(lb.span, rb.span) };
      }
      if (t.kind === "LBRACE") {
        const lb = this.advance();
        this.delimDepth++;
        const fields: { name: string; value: Expr; span: Span }[] = [];
        const seen = new Set<string>();
        while (this.peek().kind !== "RBRACE") {
          const fname = this.expect("IDENT", "field name");
          if (FORBIDDEN_KEYS.has(fname.value)) this.error("FORBIDDEN_KEY", `Reserved key '${fname.value}'`, fname.span);
          if (seen.has(fname.value)) this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}'`, fname.span);
          seen.add(fname.value);
          this.expect("COLON", "':'");
          const value = this.parseExpr(0);
          fields.push({ name: fname.value, value, span: this.spanFrom(fname.span, value.span) });
          if (this.peek().kind === "COMMA") this.advance();
          else break;
        }
        this.delimDepth--;
        const rb = this.expect("RBRACE", "'}'");
        return { id: this.allocId(lb.span), kind: "RecordLit", fields, span: this.spanFrom(lb.span, rb.span) };
      }
      this.error("EXPECTED_EXPR", `Expected expression, found '${t.value || t.kind}'`, t.span);
      throw new CompactAbort();
    } finally {
      this.depth--;
    }
  }
}

export function parseCompact(source: string, limits: Limits = DEFAULT_LIMITS): { ast: Program | null; diagnostics: Diagnostic[] } {
  const { tokens, diagnostics } = tokenizeCompact(source, limits);
  if (diagnostics.length > 0) return { ast: null, diagnostics };
  const parser = new CompactParser(tokens, limits);
  const ast = parser.parseProgram();
  return { ast: parser.diagnostics.length > 0 ? null : ast, diagnostics: parser.diagnostics };
}

export function checkCompact(source: string, context: Context): CheckedProgram {
  const limits = { ...DEFAULT_LIMITS, ...context.limits };
  const parsed = parseCompact(source, limits);
  const revision = `sha256:${sha256Hex(source)}`;
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    return {
      status: "invalid",
      revision,
      source,
      syntax: "compact",
      ast: null,
      diagnostics: parsed.diagnostics.slice(0, limits.maxDiagnostics),
      holes: [],
      functions: new Map(),
      handlers: new Map(),
      requiredCapabilities: [],
      nodeMap: new Map(),
      manifest: context.manifest,
      pureFunctions: new Map(),
      libraryIds: Object.freeze([]),
      limits,
    };
  }
  return checkAst(parsed.ast, source, "compact", context, revision);
}

function fmtType(t: TypeExpr): string {
  if (t.kind === "NamedType") return t.name;
  if (t.kind === "ListType") return `list<${fmtType(t.item)}>`;
  if (t.kind === "GenericType") return `${t.name}<${t.args.map(fmtType).join(", ")}>`;
  return `{ ${t.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }`;
}

function fmtExpr(e: Expr, indent: number): string {
  switch (e.kind) {
    case "NumLit": return String(e.value);
    case "RatLit": return e.raw;
    case "RangeExpr": return `${fmtExpr(e.start, indent)}..${fmtExpr(e.end, indent)}`;
    case "TimedExpr": return `${fmtExpr(e.value, indent)} @ ${fmtExpr(e.duration, indent)}`;
    case "BoolLit": return e.value ? "true" : "false";
    case "TextLit": return JSON.stringify(e.value);
    case "UnitLit": return "()";
    case "Ident": return e.name;
    case "HoleExpr": return `?${e.name}`;
    case "ListLit": return `[${e.items.map((it) => fmtExpr(it, indent)).join(", ")}]`;
    case "RecordLit": return `{ ${e.fields.map((f) => `${f.name}: ${fmtExpr(f.value, indent)}`).join(", ")} }`;
    case "RecordUpdateExpr": return `{ ..${e.base.name}, ${e.fields.map((f) => `${f.name}: ${fmtExpr(f.value, indent)}`).join(", ")} }`;
    case "PipeExpr": return `${fmtExpr(e.left, indent)} |> ${fmtExpr(e.target, indent)}`;
    case "FieldAccess": return `${fmtExpr(e.target, indent)}.${e.field}`;
    case "UnaryExpr": return `${e.op}${fmtExpr(e.operand, indent)}`;
    case "BinaryExpr": return `(${fmtExpr(e.left, indent)} ${e.op} ${fmtExpr(e.right, indent)})`;
    case "IfExpr":
      if (e.thenBranch.lets.length === 0 && e.elseBranch.lets.length === 0) {
        return `if ${fmtExpr(e.cond, indent)} then ${fmtExpr(e.thenBranch.result, indent)} else ${fmtExpr(e.elseBranch.result, indent)}`;
      }
      return `if ${fmtExpr(e.cond, indent)}:\n${fmtBlock(e.thenBranch, indent + 1)}\n${"  ".repeat(indent)}else:\n${fmtBlock(e.elseBranch, indent + 1)}`;
    case "CallExpr": {
      const allArgs = [...e.args.map((a) => fmtExpr(a, indent)), ...(e.namedArgs ?? []).map((na) => `${na.name}: ${fmtExpr(na.value, indent)}`)];
      return `${e.callee}(${allArgs.join(", ")})`;
    }
    case "CapCallExpr": {
      const allArgs = [...e.args.map((a) => fmtExpr(a, indent)), ...(e.namedArgs ?? []).map((na) => `${na.name}: ${fmtExpr(na.value, indent)}`)];
      return `${e.capability}(${allArgs.join(", ")})`;
    }
    case "VariantCtorExpr": {
      const head = e.qualifier ? `${e.qualifier}.${e.tag}` : e.tag;
      return e.fields.length === 0 ? head : `${head} { ${e.fields.map((f) => `${f.name}: ${fmtExpr(f.value, indent)}`).join(", ")} }`;
    }
    case "MatchExpr": return `match ${fmtExpr(e.scrutinee, indent)} { ... }`;
  }
}

function fmtBlock(b: BlockExpr, indent: number): string {
  const pad = "  ".repeat(indent);
  const lines = b.lets.map((l) => `${pad}let ${l.name} = ${fmtExpr(l.value, indent)}`);
  lines.push(`${pad}${fmtExpr(b.result, indent)}`);
  return lines.join("\n");
}

export function formatCompact(program: Program): string {
  const parts: string[] = [];
  for (const ta of program.typeAliases) parts.push(`type ${ta.name} = ${fmtType(ta.typeExpr)}`);
  for (const fn of program.functions) {
    const params = fn.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    parts.push(`fn ${fn.name}(${params}): ${fmtType(fn.returnType)}\n${fmtBlock(fn.body, 1)}`);
  }
  for (const h of program.handlers) {
    const params = h.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    parts.push(`on ${h.event}(${params}): ${fmtType(h.returnType)}\n${fmtBlock(h.body, 1)}`);
  }
  return parts.join("\n\n") + "\n";
}
