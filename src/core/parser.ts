import {
  BinaryOp,
  BlockExpr,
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
  MatchArm,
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
} from "./types.js";
import { lex, Token, TokenKind } from "./lexer.js";

const INFIX_PRECEDENCE: Readonly<Partial<Record<TokenKind, { prec: number; op: BinaryOp }>>> = {
  OR: { prec: 1, op: "||" },
  AND: { prec: 2, op: "&&" },
  EQ: { prec: 3, op: "==" },
  NEQ: { prec: 3, op: "!=" },
  LT: { prec: 4, op: "<" },
  LTE: { prec: 4, op: "<=" },
  GT: { prec: 4, op: ">" },
  GTE: { prec: 4, op: ">=" },
  PLUS: { prec: 7, op: "+" },
  MINUS: { prec: 7, op: "-" },
  CONCAT: { prec: 7, op: "++" },
  STAR: { prec: 8, op: "*" },
  SLASH: { prec: 8, op: "/" },
  PERCENT: { prec: 8, op: "%" },
};

class Parser {
  private pos = 0;
  private nextId = 1;
  private depth = 0;
  private delimiterDepth = 0;
  readonly diagnostics: Diagnostic[] = [];

  constructor(
    private readonly tokens: readonly Token[],
    private readonly limits: Limits,
    private readonly moduleId?: string
  ) {}

  private allocId(span: Span): number {
    if (this.nextId > this.limits.maxAstNodes) {
      this.error("AST_TOO_LARGE", `AST node count exceeds maxAstNodes (${this.limits.maxAstNodes})`, span);
      throw new ParseAbort();
    }
    return this.nextId++;
  }

  private enterNesting(span: Span): void {
    this.depth++;
    if (this.depth > this.limits.maxNesting) {
      this.error("NESTING_TOO_DEEP", `Syntax nesting exceeds maxNesting (${this.limits.maxNesting})`, span);
      throw new ParseAbort();
    }
  }

  private leaveNesting(): void {
    this.depth--;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1]!;
  }

  private skipNewlines(): void {
    while (this.peek().kind === "NEWLINE") this.pos++;
  }

  private peekSkippingNewlines(): Token {
    let p = this.pos;
    while (this.tokens[p]?.kind === "NEWLINE") p++;
    return this.tokens[p] ?? this.tokens[this.tokens.length - 1]!;
  }

  private advance(): Token {
    const t = this.peek();
    if (t.kind !== "EOF") this.pos++;
    return t;
  }

  private error(code: string, message: string, span: Span, suggestions?: readonly string[]): void {
    if (this.diagnostics.length < this.limits.maxDiagnostics) {
      const taggedSpan = this.moduleId && !span.moduleId ? { ...span, moduleId: this.moduleId } : span;
      this.diagnostics.push({
        code,
        severity: "error",
        message,
        span: taggedSpan,
        ...(this.moduleId ? { moduleId: this.moduleId } : {}),
        ...(suggestions ? { suggestions } : {}),
      });
    }
  }

  private expect(kind: TokenKind, what: string): Token {
    if (this.delimiterDepth > 0) this.skipNewlines();
    const t = this.peek();
    if (t.kind === kind) return this.advance();
    this.error("UNEXPECTED_TOKEN", `Expected ${what}, found '${t.value || t.kind}'`, t.span);
    throw new ParseAbort();
  }

  private spanFrom(start: Span, end: Span): Span {
    return this.moduleId
      ? { start: start.start, end: end.end, line: start.line, col: start.col, moduleId: this.moduleId }
      : { start: start.start, end: end.end, line: start.line, col: start.col };
  }

  private isContextualKw(kw: string): boolean {
    const t = this.peek();
    return t.kind === "IDENT" && t.value === kw;
  }

  private parseDottedModuleId(): { moduleId: string; endSpan: Span } {
    const first = this.expect("IDENT", "module identifier");
    if (FORBIDDEN_KEYS.has(first.value)) {
      this.error("FORBIDDEN_KEY", `Module segment '${first.value}' is reserved`, first.span);
    }
    const parts = [first.value];
    let endSpan = first.span;
    while (this.peek().kind === "DOT") {
      this.advance();
      const seg = this.expect("IDENT", "module identifier segment");
      if (FORBIDDEN_KEYS.has(seg.value)) {
        this.error("FORBIDDEN_KEY", `Module segment '${seg.value}' is reserved`, seg.span);
      }
      parts.push(seg.value);
      endSpan = seg.span;
    }
    return { moduleId: parts.join("."), endSpan };
  }

  private parseModuleDecl(): ModuleDecl {
    const kw = this.advance(); // 'module'
    const { moduleId, endSpan } = this.parseDottedModuleId();
    let version: string | undefined;
    let finalSpan = endSpan;
    if (this.isContextualKw("version")) {
      this.advance();
      const verTok = this.expect("TEXT", "version string");
      version = verTok.value;
      finalSpan = verTok.span;
    }
    return {
      id: this.allocId(kw.span),
      moduleId,
      ...(version !== undefined ? { version } : {}),
      span: this.spanFrom(kw.span, finalSpan),
    };
  }

  private parseImportDecl(): ImportDecl {
    const kw = this.advance(); // 'import'
    const next = this.peek();
    let remote = false;
    let moduleId = "";
    let endSpan = kw.span;

    if (next.kind === "TEXT") {
      moduleId = this.advance().value;
      endSpan = next.span;
      remote = true;
    } else if (next.kind === "DOT" || next.kind === "SLASH") {
      remote = true;
      moduleId = next.value;
      while (this.peek().kind !== "NEWLINE" && this.peek().kind !== "EOF") {
        endSpan = this.advance().span;
      }
    } else if (next.kind === "IDENT") {
      const parsed = this.parseDottedModuleId();
      moduleId = parsed.moduleId;
      endSpan = parsed.endSpan;
      if ((moduleId === "http" || moduleId === "https") && this.peek().kind === "COLON") {
        remote = true;
        while (this.peek().kind !== "NEWLINE" && this.peek().kind !== "EOF") {
          endSpan = this.advance().span;
        }
      }
    } else {
      this.error("UNEXPECTED_TOKEN", `Expected module identifier after 'import', found '${next.value || next.kind}'`, next.span);
      throw new ParseAbort();
    }

    if (remote) {
      this.error(
        "REMOTE_IMPORT_FORBIDDEN",
        `Remote or path import '${moduleId}' is forbidden; imports must use canonical offline module IDs`,
        this.spanFrom(kw.span, endSpan)
      );
      while (this.peek().kind !== "NEWLINE" && this.peek().kind !== "EOF") {
        this.advance();
      }
      return { id: this.allocId(kw.span), moduleId, span: this.spanFrom(kw.span, endSpan) };
    }

    let hashPin: string | undefined;
    if (this.peek().kind === "AT") {
      this.advance();
      const pinTok = this.expect("TEXT", "content digest string");
      hashPin = pinTok.value;
      endSpan = pinTok.span;
    }

    let alias: string | undefined;
    if (this.isContextualKw("as")) {
      this.advance();
      const aliasTok = this.expect("IDENT", "import alias");
      if (FORBIDDEN_KEYS.has(aliasTok.value)) {
        this.error("FORBIDDEN_KEY", `Alias '${aliasTok.value}' is reserved`, aliasTok.span);
      }
      alias = aliasTok.value;
      endSpan = aliasTok.span;
    }

    let items: ImportItem[] | undefined;
    if (this.peek().kind === "LBRACE") {
      this.advance();
      this.delimiterDepth++;
      items = [];
      this.skipNewlines();
      while (this.peek().kind !== "RBRACE") {
        this.skipNewlines();
        const nameTok = this.expect("IDENT", "imported symbol name");
        let itemAlias: string | undefined;
        let itemEnd = nameTok.span;
        if (this.isContextualKw("as")) {
          this.advance();
          const localTok = this.expect("IDENT", "local symbol alias");
          itemAlias = localTok.value;
          itemEnd = localTok.span;
        }
        items.push({
          id: this.allocId(nameTok.span),
          name: nameTok.value,
          ...(itemAlias !== undefined ? { alias: itemAlias } : {}),
          span: this.spanFrom(nameTok.span, itemEnd),
        });
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
          if (this.peek().kind === "RBRACE") break;
        } else {
          break;
        }
      }
      this.delimiterDepth--;
      const rb = this.expect("RBRACE", "'}'");
      endSpan = rb.span;
    }

    return {
      id: this.allocId(kw.span),
      moduleId,
      ...(hashPin !== undefined ? { hashPin } : {}),
      ...(alias !== undefined ? { alias } : {}),
      ...(items !== undefined ? { items } : {}),
      span: this.spanFrom(kw.span, endSpan),
    };
  }

  parseProgram(): Program | null {
    let moduleDecl: ModuleDecl | undefined;
    const imports: ImportDecl[] = [];
    const typeAliases: TypeAliasDecl[] = [];
    const variants: VariantDecl[] = [];
    const functions: FnDecl[] = [];
    const handlers: HandlerDecl[] = [];
    let seenDecl = false;

    try {
      while (true) {
        this.skipNewlines();
        const t = this.peek();
        if (t.kind === "EOF") break;
        if (this.isContextualKw("module")) {
          const md = this.parseModuleDecl();
          if (moduleDecl) {
            this.error("DUPLICATE_MODULE_DECL", "Only one 'module' declaration is allowed per file", md.span);
          } else if (imports.length > 0 || seenDecl) {
            this.error("MODULE_DECL_ORDER", "'module' declaration must appear before imports and definitions", md.span);
          } else {
            moduleDecl = md;
          }
        } else if (this.isContextualKw("import")) {
          const imp = this.parseImportDecl();
          if (seenDecl) {
            this.error("IMPORT_AFTER_DECL", "'import' declarations must appear before type, fn, or on declarations", imp.span);
          }
          imports.push(imp);
        } else if (this.isContextualKw("export")) {
          seenDecl = true;
          const expKw = this.advance();
          const next = this.peek();
          if (next.kind === "KW_TYPE") {
            const td = this.parseTypeOrVariant(true);
            if (td.kind === "variant") variants.push(td.decl);
            else typeAliases.push(td.decl);
          } else if (next.kind === "KW_FN") {
            functions.push(this.parseFnDecl(true));
          } else if (next.kind === "KW_ON") {
            this.error("EXPORT_HANDLER_FORBIDDEN", "Event handlers ('on') cannot be exported from modules", expKw.span);
            handlers.push(this.parseHandlerDecl());
          } else {
            this.error("EXPECTED_DECL", `Expected 'type' or 'fn' after 'export', found '${next.value || next.kind}'`, next.span);
            this.advance();
          }
        } else if (t.kind === "KW_TYPE") {
          seenDecl = true;
          const td = this.parseTypeOrVariant(false);
          if (td.kind === "variant") variants.push(td.decl);
          else typeAliases.push(td.decl);
        } else if (t.kind === "KW_FN") {
          seenDecl = true;
          functions.push(this.parseFnDecl(false));
        } else if (t.kind === "KW_ON") {
          seenDecl = true;
          handlers.push(this.parseHandlerDecl());
        } else {
          this.error("EXPECTED_DECL", `Expected 'type', 'fn', or 'on' declaration, found '${t.value || t.kind}'`, t.span);
          this.advance();
        }
      }
      return {
        ...(moduleDecl ? { moduleDecl } : {}),
        ...(imports.length > 0 ? { imports } : {}),
        typeAliases,
        ...(variants.length > 0 ? { variants } : {}),
        functions,
        handlers,
        nodeCount: this.nextId - 1,
      };
    } catch (e) {
      if (e instanceof ParseAbort) return null;
      throw e;
    }
  }

  private looksLikeVariantRhs(): boolean {
    const t = this.peek();
    if (t.kind === "BAR") return true;
    if (t.kind === "IDENT") {
      let p = this.pos + 1;
      while (this.tokens[p]?.kind === "NEWLINE") p++;
      const next = this.tokens[p]?.kind;
      return next === "LBRACE" || next === "BAR";
    }
    return false;
  }

  private parseTypeOrVariant(
    exported = false
  ): { readonly kind: "alias"; readonly decl: TypeAliasDecl } | { readonly kind: "variant"; readonly decl: VariantDecl } {
    const kw = this.expect("KW_TYPE", "'type'");
    const nameTok = this.expect("IDENT", "type name");
    if (this.peek().kind === "LT") {
      const lt = this.advance();
      this.delimiterDepth++;
      while (this.peek().kind !== "GT" && this.peek().kind !== "EOF") {
        this.advance();
      }
      this.delimiterDepth--;
      const gt = this.expect("GT", "'>'");
      this.error(
        "USER_GENERICS_UNSUPPORTED",
        `User-defined generic type '${nameTok.value}<...>' is not supported`,
        this.spanFrom(lt.span, gt.span),
        ["Use built-in Option<T>, Outcome<T>, list<T>, or a concrete variant/record type"]
      );
    }
    this.expect("ASSIGN", "'='");
    this.skipNewlines();
    if (this.looksLikeVariantRhs()) {
      const constructors: VariantCtorDecl[] = [];
      if (this.peek().kind === "BAR") this.advance();
      const seenTags = new Set<string>();
      let lastSpan = nameTok.span;
      while (true) {
        this.skipNewlines();
        const tagTok = this.expect("IDENT", "variant constructor tag");
        if (FORBIDDEN_KEYS.has(tagTok.value)) {
          this.error("FORBIDDEN_KEY", `Constructor tag '${tagTok.value}' is reserved`, tagTok.span);
        }
        if (seenTags.has(tagTok.value)) {
          this.error("DUPLICATE_CONSTRUCTOR", `Duplicate constructor '${tagTok.value}' in variant '${nameTok.value}'`, tagTok.span);
        }
        seenTags.add(tagTok.value);
        const fields: { name: string; typeExpr: TypeExpr; span: Span }[] = [];
        let ctorEnd = tagTok.span;
        if (this.peek().kind === "LBRACE") {
          const lb = this.advance();
          this.delimiterDepth++;
          const seenFields = new Set<string>();
          this.skipNewlines();
          while (this.peek().kind !== "RBRACE") {
            const fname = this.expect("IDENT", "constructor field name");
            if (FORBIDDEN_KEYS.has(fname.value)) {
              this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
            }
            if (seenFields.has(fname.value)) {
              this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}' in constructor '${tagTok.value}'`, fname.span);
            }
            seenFields.add(fname.value);
            this.expect("COLON", "':'");
            const ftype = this.parseTypeExpr();
            fields.push({ name: fname.value, typeExpr: ftype, span: this.spanFrom(fname.span, ftype.span) });
            if (fields.length > this.limits.maxRecordFields) {
              this.error("RECORD_TOO_LARGE", `Constructor exceeds maxRecordFields (${this.limits.maxRecordFields})`, lb.span);
            }
            this.skipNewlines();
            if (this.peek().kind === "COMMA") {
              this.advance();
              this.skipNewlines();
            } else {
              break;
            }
          }
          this.delimiterDepth--;
          const rb = this.expect("RBRACE", "'}'");
          ctorEnd = rb.span;
        }
        const ctorSpan = this.spanFrom(tagTok.span, ctorEnd);
        constructors.push({ id: this.allocId(tagTok.span), tag: tagTok.value, fields, span: ctorSpan });
        lastSpan = ctorEnd;
        if (this.peekSkippingNewlines().kind === "BAR") {
          this.skipNewlines();
          this.advance();
          continue;
        }
        break;
      }
      return {
        kind: "variant",
        decl: {
          id: this.allocId(kw.span),
          name: nameTok.value,
          constructors,
          ...(exported ? { exported: true } : {}),
          span: this.spanFrom(kw.span, lastSpan),
        },
      };
    }
    const typeExpr = this.parseTypeExpr();
    return {
      kind: "alias",
      decl: {
        id: this.allocId(kw.span),
        name: nameTok.value,
        typeExpr,
        ...(exported ? { exported: true } : {}),
        span: this.spanFrom(kw.span, typeExpr.span),
      },
    };
  }

  private parseFnDecl(exported = false): FnDecl {
    const kw = this.expect("KW_FN", "'fn'");
    const nameTok = this.expect("IDENT", "function name");
    const params = this.parseParams();
    this.expect("ARROW", "'->'");
    const returnType = this.parseTypeExpr();
    const { body, exprBody } = this.parseBody();
    return {
      id: this.allocId(kw.span),
      name: nameTok.value,
      params,
      returnType,
      body,
      ...(exprBody ? { exprBody: true } : {}),
      ...(exported ? { exported: true } : {}),
      span: this.spanFrom(kw.span, body.span),
    };
  }

  private parseHandlerDecl(): HandlerDecl {
    const kw = this.expect("KW_ON", "'on'");
    const eventTok = this.expect("IDENT", "event name");
    const params = this.parseParams();
    this.expect("ARROW", "'->'");
    const returnType = this.parseTypeExpr();
    const { body, exprBody } = this.parseBody();
    return {
      id: this.allocId(kw.span),
      event: eventTok.value,
      params,
      returnType,
      body,
      ...(exprBody ? { exprBody: true } : {}),
      span: this.spanFrom(kw.span, body.span),
    };
  }

  private parseBody(): { body: BlockExpr; exprBody: boolean } {
    if (this.peek().kind === "ASSIGN") {
      const eq = this.advance();
      this.skipNewlines();
      const first = this.peek();
      if (
        first.kind === "EOF" ||
        first.kind === "KW_FN" ||
        first.kind === "KW_ON" ||
        first.kind === "KW_TYPE" ||
        first.kind === "RBRACE" ||
        (first.kind === "IDENT" && (first.value === "export" || first.value === "import" || first.value === "module"))
      ) {
        this.error("EXPR_BODY_EMPTY", "Expected expression after '=' in expression-bodied declaration", eq.span);
        throw new ParseAbort();
      }
      const result = this.parseExpr(0);
      if (this.peek().kind === "NEWLINE") {
        const afterNl = this.peekSkippingNewlines();
        if (INFIX_PRECEDENCE[afterNl.kind] || afterNl.kind === "DOTDOT" || afterNl.kind === "AT") {
          this.error(
            "EXPR_BODY_CONTINUATION_BEFORE_OPERATOR",
            `Newline before '${afterNl.value}' ends expression body; place the operator at the end of the previous line`,
            afterNl.span
          );
          throw new ParseAbort();
        }
      }
      return {
        body: { id: this.allocId(eq.span), lets: [], result, span: result.span },
        exprBody: true,
      };
    }
    return { body: this.parseBlock(), exprBody: false };
  }

  private parseParams(): Param[] {
    this.expect("LPAREN", "'('");
    this.delimiterDepth++;
    const params: Param[] = [];
    this.skipNewlines();
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        this.skipNewlines();
        const nameTok = this.expect("IDENT", "parameter name");
        this.expect("COLON", "':'");
        const typeExpr = this.parseTypeExpr();
        let defaultValue: Expr | undefined;
        if (this.peek().kind === "ASSIGN") {
          this.advance();
          defaultValue = this.parseExpr(0);
        }
        params.push({
          id: this.allocId(nameTok.span),
          name: nameTok.value,
          typeExpr,
          ...(defaultValue ? { defaultValue } : {}),
          span: this.spanFrom(nameTok.span, defaultValue ? defaultValue.span : typeExpr.span),
        });
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
          if (this.peek().kind === "RPAREN") break;
        } else {
          break;
        }
      }
    }
    this.delimiterDepth--;
    this.expect("RPAREN", "')'");
    return params;
  }

  private parseTypeExpr(): TypeExpr {
    const t = this.peek();
    this.enterNesting(t.span);
    try {
      if (t.kind === "LBRACE") {
        const lbrace = this.advance();
        this.delimiterDepth++;
        const fields: { name: string; typeExpr: TypeExpr; span: Span }[] = [];
        const seen = new Set<string>();
        this.skipNewlines();
        while (this.peek().kind !== "RBRACE") {
          const fname = this.expect("IDENT", "field name");
          if (FORBIDDEN_KEYS.has(fname.value)) {
            this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
          }
          if (seen.has(fname.value)) {
            this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}' in record type`, fname.span);
          }
          seen.add(fname.value);
          this.expect("COLON", "':'");
          const ftype = this.parseTypeExpr();
          fields.push({ name: fname.value, typeExpr: ftype, span: this.spanFrom(fname.span, ftype.span) });
          if (fields.length > this.limits.maxRecordFields) {
            this.error("RECORD_TOO_LARGE", `Record type exceeds maxRecordFields (${this.limits.maxRecordFields})`, fname.span);
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rbrace = this.expect("RBRACE", "'}'");
        return { id: this.allocId(lbrace.span), kind: "RecordType", fields, span: this.spanFrom(lbrace.span, rbrace.span) };
      }

      const ident = this.expect("IDENT", "type name");
      if (ident.value === "list") {
        this.expect("LT", "'<'");
        const item = this.parseTypeExpr();
        const gt = this.expect("GT", "'>'");
        return { id: this.allocId(ident.span), kind: "ListType", item, span: this.spanFrom(ident.span, gt.span) };
      }
      if (this.peek().kind === "LT") {
        this.advance();
        this.delimiterDepth++;
        const args: TypeExpr[] = [];
        this.skipNewlines();
        if (this.peek().kind !== "GT") {
          while (true) {
            args.push(this.parseTypeExpr());
            this.skipNewlines();
            if (this.peek().kind === "COMMA") {
              this.advance();
              this.skipNewlines();
            } else {
              break;
            }
          }
        }
        this.delimiterDepth--;
        const gt = this.expect("GT", "'>'");
        return { id: this.allocId(ident.span), kind: "GenericType", name: ident.value, args, span: this.spanFrom(ident.span, gt.span) };
      }
      if (this.peek().kind === "DOT") {
        this.advance();
        const member = this.expect("IDENT", "qualified type name");
        return {
          id: this.allocId(ident.span),
          kind: "NamedType",
          name: `${ident.value}.${member.value}`,
          span: this.spanFrom(ident.span, member.span),
        };
      }
      return { id: this.allocId(ident.span), kind: "NamedType", name: ident.value, span: ident.span };
    } finally {
      this.leaveNesting();
    }
  }

  private parseBlock(): BlockExpr {
    const lbrace = this.expect("LBRACE", "'{'");
    this.enterNesting(lbrace.span);
    const savedDelim = this.delimiterDepth;
    this.delimiterDepth = 0;
    try {
      const lets: LetStmt[] = [];
      while (true) {
        this.skipNewlines();
        if (this.peek().kind !== "KW_LET") break;
        const letKw = this.advance();
        if (this.peek().kind === "LBRACE") {
          const pat = this.parseRecordPattern();
          this.expect("ASSIGN", "'='");
          const value = this.parseExpr(0);
          lets.push({
            id: this.allocId(letKw.span),
            name: "",
            pattern: pat,
            value,
            span: this.spanFrom(letKw.span, value.span),
          });
        } else {
          const nameTok = this.expect("IDENT", "variable name");
          this.expect("ASSIGN", "'='");
          const value = this.parseExpr(0);
          lets.push({
            id: this.allocId(letKw.span),
            name: nameTok.value,
            value,
            span: this.spanFrom(letKw.span, value.span),
          });
        }
      }
      this.skipNewlines();
      if (this.peek().kind === "RBRACE") {
        this.error("EMPTY_BLOCK", "Block must end with a result expression", this.peek().span);
        throw new ParseAbort();
      }
      const result = this.parseExpr(0);
      this.skipNewlines();
      const rbrace = this.expect("RBRACE", "'}'");
      return { id: this.allocId(lbrace.span), lets, result, span: this.spanFrom(lbrace.span, rbrace.span) };
    } finally {
      this.delimiterDepth = savedDelim;
      this.leaveNesting();
    }
  }

  private parseExpr(minPrec: number, allowStructLit = true): Expr {
    if (this.delimiterDepth > 0) this.skipNewlines();
    let left = this.parseUnary(allowStructLit);

    while (true) {
      if (this.delimiterDepth > 0) this.skipNewlines();
      else if (minPrec === 0 && this.peekSkippingNewlines().kind === "PIPE") {
        this.skipNewlines();
      }
      const next = this.peek();
      if (next.kind === "PIPE" && minPrec <= 0) {
        this.advance();
        this.skipNewlines();
        const right = this.parseExpr(1, allowStructLit);
        left = {
          id: this.allocId(left.span),
          kind: "PipeExpr",
          left,
          target: right,
          span: this.spanFrom(left.span, right.span),
        };
        continue;
      }
      if (next.kind === "AT" && minPrec <= 5) {
        if (left.kind === "TimedExpr") {
          this.error("CHAINED_TIMING", "Timed '@' operator is non-associative and cannot be chained", next.span);
          throw new ParseAbort();
        }
        const atTok = this.advance();
        this.skipNewlines();
        const afterAt = this.peek();
        if (
          afterAt.kind === "EOF" ||
          afterAt.kind === "RBRACE" ||
          afterAt.kind === "RPAREN" ||
          afterAt.kind === "RBRACKET" ||
          afterAt.kind === "COMMA"
        ) {
          this.error("MALFORMED_TIMED", "Expected duration expression after '@'", atTok.span);
          throw new ParseAbort();
        }
        const duration = this.parseExpr(6, allowStructLit);
        if (this.peek().kind === "AT") {
          this.error("CHAINED_TIMING", "Timed '@' operator is non-associative and cannot be chained", this.peek().span);
          throw new ParseAbort();
        }
        left = {
          id: this.allocId(left.span),
          kind: "TimedExpr",
          value: left,
          duration,
          span: this.spanFrom(left.span, duration.span),
        };
        continue;
      }
      if (next.kind === "DOTDOT" && minPrec <= 6) {
        if (left.kind === "RangeExpr") {
          this.error("CHAINED_RANGE", "Range '..' operator is non-associative and cannot be chained", next.span);
          throw new ParseAbort();
        }
        const dotTok = this.advance();
        this.skipNewlines();
        const afterDot = this.peek();
        if (
          afterDot.kind === "EOF" ||
          afterDot.kind === "RBRACE" ||
          afterDot.kind === "RPAREN" ||
          afterDot.kind === "RBRACKET" ||
          afterDot.kind === "COMMA"
        ) {
          this.error("MALFORMED_RANGE", "Expected upper bound expression after '..'", dotTok.span);
          throw new ParseAbort();
        }
        const end = this.parseExpr(7, allowStructLit);
        if (this.peek().kind === "DOTDOT") {
          this.error("CHAINED_RANGE", "Range '..' operator is non-associative and cannot be chained", this.peek().span);
          throw new ParseAbort();
        }
        left = {
          id: this.allocId(left.span),
          kind: "RangeExpr",
          start: left,
          end,
          span: this.spanFrom(left.span, end.span),
        };
        continue;
      }
      const info = INFIX_PRECEDENCE[next.kind];
      if (!info || info.prec < minPrec) break;
      this.advance();
      this.skipNewlines();
      const right = this.parseExpr(info.prec + 1, allowStructLit);
      left = {
        id: this.allocId(left.span),
        kind: "BinaryExpr",
        op: info.op,
        left,
        right,
        span: this.spanFrom(left.span, right.span),
      };
    }

    return left;
  }

  private parseUnary(allowStructLit = true): Expr {
    const t = this.peek();
    if (t.kind === "MINUS" || t.kind === "BANG") {
      this.advance();
      this.enterNesting(t.span);
      try {
        const operand = this.parseUnary(allowStructLit);
        if (t.kind === "MINUS" && operand.kind === "RatLit") {
          this.error(
            "UNARY_RATIONAL_UNSUPPORTED",
            `Unary '-' on rational literal '${operand.raw}' is not supported; use rat(-${operand.num}, ${operand.den})`,
            this.spanFrom(t.span, operand.span),
            [`use rat(-${operand.num},${operand.den})`]
          );
          throw new ParseAbort();
        }
        return {
          id: this.allocId(t.span),
          kind: "UnaryExpr",
          op: t.kind === "MINUS" ? "-" : "!",
          operand,
          span: this.spanFrom(t.span, operand.span),
        };
      } finally {
        this.leaveNesting();
      }
    }
    return this.parsePostfix(allowStructLit);
  }

  private parsePostfix(allowStructLit = true): Expr {
    let expr = this.parsePrimary(allowStructLit);
    while (true) {
      if (this.peek().kind === "DOT") {
        this.advance();
        const field = this.expect("IDENT", "field or capability name");
        if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
          const { args, namedArgs, endSpan } = this.parseArgList();
          expr = {
            id: this.allocId(expr.span),
            kind: "CapCallExpr",
            capability: `${expr.name}.${field.value}`,
            args,
            ...(namedArgs ? { namedArgs } : {}),
            span: this.spanFrom(expr.span, endSpan),
          };
        } else if (
          allowStructLit &&
          expr.kind === "Ident" &&
          field.value.length > 0 &&
          field.value[0]! >= "A" &&
          field.value[0]! <= "Z" &&
          this.peek().kind === "LBRACE"
        ) {
          const { fields, endSpan } = this.parseFieldInitList();
          expr = {
            id: this.allocId(expr.span),
            kind: "VariantCtorExpr",
            qualifier: expr.name,
            tag: field.value,
            fields,
            span: this.spanFrom(expr.span, endSpan),
          };
        } else {
          expr = {
            id: this.allocId(expr.span),
            kind: "FieldAccess",
            target: expr,
            field: field.value,
            span: this.spanFrom(expr.span, field.span),
          };
        }
      } else if (expr.kind === "Ident" && this.peek().kind === "LPAREN") {
        const { args, namedArgs, endSpan } = this.parseArgList();
        expr = {
          id: this.allocId(expr.span),
          kind: "CallExpr",
          callee: expr.name,
          args,
          ...(namedArgs ? { namedArgs } : {}),
          span: this.spanFrom(expr.span, endSpan),
        };
      } else {
        break;
      }
    }
    return expr;
  }

  private parseArgList(): { args: Expr[]; namedArgs?: NamedArg[]; endSpan: Span } {
    this.expect("LPAREN", "'('");
    this.delimiterDepth++;
    const args: Expr[] = [];
    const namedArgs: NamedArg[] = [];
    let seenNamed = false;
    this.skipNewlines();
    if (this.peek().kind !== "RPAREN") {
      while (true) {
        this.skipNewlines();
        if (this.peek().kind === "IDENT" && this.peek(1).kind === "COLON") {
          const nameTok = this.advance();
          this.advance(); // ':'
          const value = this.parseExpr(0);
          namedArgs.push({
            name: nameTok.value,
            value,
            span: this.spanFrom(nameTok.span, value.span),
          });
          seenNamed = true;
        } else {
          const argExpr = this.parseExpr(0);
          if (seenNamed) {
            this.error(
              "POSITIONAL_AFTER_NAMED",
              "Positional argument cannot follow a named argument",
              argExpr.span,
              ["Move positional arguments before named arguments or name this argument"]
            );
          }
          args.push(argExpr);
        }
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
          if (this.peek().kind === "RPAREN") break;
        } else {
          break;
        }
      }
    }
    this.delimiterDepth--;
    const rp = this.expect("RPAREN", "')'");
    return { args, ...(namedArgs.length > 0 ? { namedArgs } : {}), endSpan: rp.span };
  }

  private parseFieldInitList(): {
    fields: { name: string; value: Expr; shorthand?: boolean; span: Span }[];
    endSpan: Span;
  } {
    const lb = this.expect("LBRACE", "'{'");
    this.delimiterDepth++;
    this.skipNewlines();
    const fields: { name: string; value: Expr; shorthand?: boolean; span: Span }[] = [];
    const seen = new Set<string>();
    while (this.peek().kind !== "RBRACE") {
      const fname = this.expect("IDENT", "field name");
      if (FORBIDDEN_KEYS.has(fname.value)) {
        this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
      }
      if (seen.has(fname.value)) {
        this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}'`, fname.span);
      }
      seen.add(fname.value);
      this.skipNewlines();
      if (this.peek().kind === "COLON") {
        this.advance();
        const value = this.parseExpr(0);
        fields.push({ name: fname.value, value, shorthand: false, span: this.spanFrom(fname.span, value.span) });
      } else {
        const value: Expr = { id: this.allocId(fname.span), kind: "Ident", name: fname.value, span: fname.span };
        fields.push({ name: fname.value, value, shorthand: true, span: fname.span });
      }
      if (fields.length > this.limits.maxRecordFields) {
        this.error("RECORD_TOO_LARGE", `Field count exceeds maxRecordFields (${this.limits.maxRecordFields})`, lb.span);
      }
      this.skipNewlines();
      if (this.peek().kind === "COMMA") {
        this.advance();
        this.skipNewlines();
      } else {
        break;
      }
    }
    this.delimiterDepth--;
    const rb = this.expect("RBRACE", "'}'");
    return { fields, endSpan: rb.span };
  }

  private parseRecordPattern(): Extract<Pattern, { kind: "RecordPat" }> {
    const lb = this.expect("LBRACE", "'{'");
    this.enterNesting(lb.span);
    this.delimiterDepth++;
    try {
      const fields: { name: string; pattern: Pattern; shorthand?: boolean; span: Span }[] = [];
      const seen = new Set<string>();
      this.skipNewlines();
      while (this.peek().kind !== "RBRACE") {
        const fname = this.expect("IDENT", "pattern field name");
        if (FORBIDDEN_KEYS.has(fname.value)) {
          this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
        }
        if (seen.has(fname.value)) {
          this.error("DUPLICATE_PATTERN_FIELD", `Duplicate field '${fname.value}' in pattern`, fname.span);
        }
        seen.add(fname.value);
        this.skipNewlines();
        if (this.peek().kind === "COLON") {
          this.advance();
          this.skipNewlines();
          const pat = this.parsePattern();
          fields.push({ name: fname.value, pattern: pat, shorthand: false, span: this.spanFrom(fname.span, pat.span) });
        } else {
          const pat: Pattern = { id: this.allocId(fname.span), kind: "IdentPat", name: fname.value, span: fname.span };
          fields.push({ name: fname.value, pattern: pat, shorthand: true, span: fname.span });
        }
        if (fields.length > this.limits.maxRecordFields) {
          this.error("RECORD_TOO_LARGE", `Pattern exceeds maxRecordFields (${this.limits.maxRecordFields})`, lb.span);
        }
        this.skipNewlines();
        if (this.peek().kind === "COMMA") {
          this.advance();
          this.skipNewlines();
        } else {
          break;
        }
      }
      const rb = this.expect("RBRACE", "'}'");
      return { id: this.allocId(lb.span), kind: "RecordPat", fields, span: this.spanFrom(lb.span, rb.span) };
    } finally {
      this.delimiterDepth--;
      this.leaveNesting();
    }
  }

  private parsePattern(): Pattern {
    const t = this.peek();
    this.enterNesting(t.span);
    try {
      if (t.kind === "LBRACE") {
        return this.parseRecordPattern();
      }
      if (t.kind === "NUM") {
        this.advance();
        const v = Number(t.value);
        return { id: this.allocId(t.span), kind: "LitPat", value: v === 0 ? 0 : v, span: t.span };
      }
      if (t.kind === "MINUS") {
        const m = this.advance();
        const numTok = this.expect("NUM", "number in negative literal pattern");
        const v = -Number(numTok.value);
        return { id: this.allocId(m.span), kind: "LitPat", value: v === 0 ? 0 : v, span: this.spanFrom(m.span, numTok.span) };
      }
      if (t.kind === "BOOL") {
        this.advance();
        return { id: this.allocId(t.span), kind: "LitPat", value: t.value === "true", span: t.span };
      }
      if (t.kind === "TEXT") {
        this.advance();
        return { id: this.allocId(t.span), kind: "LitPat", value: t.value, span: t.span };
      }
      if (t.kind === "IDENT") {
        this.advance();
        if (t.value === "_") {
          return { id: this.allocId(t.span), kind: "WildcardPat", span: t.span };
        }
        let qualifier: string | undefined;
        let tagTok = t;
        if (this.peek().kind === "DOT") {
          this.advance();
          tagTok = this.expect("IDENT", "qualified constructor name");
          qualifier = t.value;
        }
        const isUpper = tagTok.value.length > 0 && tagTok.value[0]! >= "A" && tagTok.value[0]! <= "Z";
        if (qualifier !== undefined || isUpper) {
          if (this.peek().kind === "LBRACE") {
            const rec = this.parseRecordPattern();
            return {
              id: this.allocId(t.span),
              kind: "VariantPat",
              ...(qualifier !== undefined ? { qualifier } : {}),
              tag: tagTok.value,
              fields: rec.fields,
              span: this.spanFrom(t.span, rec.span),
            };
          }
          if (this.peek().kind === "LPAREN") {
            this.advance();
            this.delimiterDepth++;
            this.skipNewlines();
            const inner = this.parsePattern();
            this.skipNewlines();
            this.delimiterDepth--;
            const rp = this.expect("RPAREN", "')'");
            return {
              id: this.allocId(t.span),
              kind: "VariantPat",
              ...(qualifier !== undefined ? { qualifier } : {}),
              tag: tagTok.value,
              fields: [],
              positional: inner,
              span: this.spanFrom(t.span, rp.span),
            };
          }
          return {
            id: this.allocId(t.span),
            kind: "VariantPat",
            ...(qualifier !== undefined ? { qualifier } : {}),
            tag: tagTok.value,
            fields: [],
            span: this.spanFrom(t.span, tagTok.span),
          };
        }
        return { id: this.allocId(t.span), kind: "IdentPat", name: t.value, span: t.span };
      }
      this.error("EXPECTED_PATTERN", `Expected pattern, found '${t.value || t.kind}'`, t.span);
      throw new ParseAbort();
    } finally {
      this.leaveNesting();
    }
  }

  private parsePrimary(allowStructLit = true): Expr {
    const t = this.peek();
    this.enterNesting(t.span);
    try {
      if (t.kind === "NUM") {
        this.advance();
        const v = Number(t.value);
        return { id: this.allocId(t.span), kind: "NumLit", value: v === 0 ? 0 : v, span: t.span };
      }
      if (t.kind === "RAT") {
        this.advance();
        const slash = t.value.indexOf("/");
        const num = Number(t.value.slice(0, slash));
        const den = Number(t.value.slice(slash + 1, -1));
        return { id: this.allocId(t.span), kind: "RatLit", num, den, raw: t.value, span: t.span };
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
        if (
          allowStructLit &&
          t.value.length > 0 &&
          t.value[0]! >= "A" &&
          t.value[0]! <= "Z" &&
          this.peek().kind === "LBRACE"
        ) {
          const { fields, endSpan } = this.parseFieldInitList();
          return {
            id: this.allocId(t.span),
            kind: "VariantCtorExpr",
            tag: t.value,
            fields,
            span: this.spanFrom(t.span, endSpan),
          };
        }
        return { id: this.allocId(t.span), kind: "Ident", name: t.value, span: t.span };
      }
      if (t.kind === "KW_IF") {
        const kw = this.advance();
        const cond = this.parseExpr(0, false);
        this.skipNewlines();
        const thenBranch = this.parseBlock();
        this.skipNewlines();
        this.expect("KW_ELSE", "'else'");
        this.skipNewlines();
        const elseBranch = this.parseBlock();
        return {
          id: this.allocId(kw.span),
          kind: "IfExpr",
          cond,
          thenBranch,
          elseBranch,
          span: this.spanFrom(kw.span, elseBranch.span),
        };
      }
      if (t.kind === "KW_MATCH") {
        const kw = this.advance();
        const scrutinee = this.parseExpr(0, false);
        this.skipNewlines();
        this.expect("LBRACE", "'{'");
        const savedDelim = this.delimiterDepth;
        this.delimiterDepth = 0;
        const arms: MatchArm[] = [];
        try {
          this.skipNewlines();
          while (this.peek().kind !== "RBRACE") {
            const pat = this.parsePattern();
            this.skipNewlines();
            this.expect("FAT_ARROW", "'=>'");
            this.skipNewlines();
            let body: BlockExpr;
            let exprBody = false;
            if (this.peek().kind === "LBRACE") {
              body = this.parseBlock();
            } else {
              const armExpr = this.parseExpr(0);
              body = { id: this.allocId(armExpr.span), lets: [], result: armExpr, span: armExpr.span };
              exprBody = true;
            }
            arms.push({
              id: this.allocId(pat.span),
              pattern: pat,
              body,
              ...(exprBody ? { exprBody: true } : {}),
              span: this.spanFrom(pat.span, body.span),
            });
            this.skipNewlines();
            if (this.peek().kind === "COMMA") {
              this.advance();
              this.skipNewlines();
            }
          }
        } finally {
          this.delimiterDepth = savedDelim;
        }
        const rb = this.expect("RBRACE", "'}'");
        if (arms.length === 0) {
          this.error("EMPTY_MATCH", "Match expression must have at least one arm", this.spanFrom(kw.span, rb.span));
        }
        return {
          id: this.allocId(kw.span),
          kind: "MatchExpr",
          scrutinee,
          arms,
          span: this.spanFrom(kw.span, rb.span),
        };
      }
      if (t.kind === "LPAREN") {
        const lp = this.advance();
        if (this.peekSkippingNewlines().kind === "RPAREN") {
          this.skipNewlines();
          const rp = this.advance();
          return { id: this.allocId(lp.span), kind: "UnitLit", span: this.spanFrom(lp.span, rp.span) };
        }
        this.delimiterDepth++;
        const inner = this.parseExpr(0);
        this.delimiterDepth--;
        this.expect("RPAREN", "')'");
        return inner;
      }
      if (t.kind === "LBRACKET") {
        const lb = this.advance();
        this.delimiterDepth++;
        const items: Expr[] = [];
        this.skipNewlines();
        while (this.peek().kind !== "RBRACKET") {
          items.push(this.parseExpr(0));
          if (items.length > this.limits.maxListLength) {
            this.error("LIST_TOO_LONG", `List literal exceeds maxListLength (${this.limits.maxListLength})`, lb.span);
            throw new ParseAbort();
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rb = this.expect("RBRACKET", "']'");
        return { id: this.allocId(lb.span), kind: "ListLit", items, span: this.spanFrom(lb.span, rb.span) };
      }
      if (t.kind === "LBRACE") {
        const lb = this.advance();
        this.delimiterDepth++;
        this.skipNewlines();
        let updateBase: { id: number; kind: "Ident"; name: string; span: Span } | null = null;
        if (this.peek().kind === "DOTDOT") {
          this.advance();
          const baseTok = this.expect("IDENT", "base record identifier");
          updateBase = { id: this.allocId(baseTok.span), kind: "Ident", name: baseTok.value, span: baseTok.span };
          this.skipNewlines();
          this.expect("COMMA", "',' after record update base");
          this.skipNewlines();
        }
        const fields: { name: string; value: Expr; shorthand?: boolean; span: Span }[] = [];
        const seen = new Set<string>();
        while (this.peek().kind !== "RBRACE") {
          if (this.peek().kind === "DOTDOT") {
            this.error("MULTIPLE_RECORD_BASES", "Record update supports only one '..base'", this.peek().span);
            throw new ParseAbort();
          }
          const fname = this.expect("IDENT", "record field name");
          if (FORBIDDEN_KEYS.has(fname.value)) {
            this.error("FORBIDDEN_KEY", `Field name '${fname.value}' is reserved`, fname.span);
          }
          if (seen.has(fname.value)) {
            this.error("DUPLICATE_FIELD", `Duplicate field '${fname.value}' in record literal`, fname.span);
          }
          seen.add(fname.value);
          this.skipNewlines();
          if (this.peek().kind === "COLON") {
            this.advance();
            const value = this.parseExpr(0);
            fields.push({ name: fname.value, value, shorthand: false, span: this.spanFrom(fname.span, value.span) });
          } else {
            const value: Expr = { id: this.allocId(fname.span), kind: "Ident", name: fname.value, span: fname.span };
            fields.push({ name: fname.value, value, shorthand: true, span: fname.span });
          }
          if (fields.length > this.limits.maxRecordFields) {
            this.error("RECORD_TOO_LARGE", `Record literal exceeds maxRecordFields (${this.limits.maxRecordFields})`, fname.span);
          }
          this.skipNewlines();
          if (this.peek().kind === "COMMA") {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.delimiterDepth--;
        const rb = this.expect("RBRACE", "'}'");
        if (updateBase) {
          if (fields.length === 0) {
            this.error("EMPTY_RECORD_UPDATE", "Record update must specify at least one updated field", lb.span);
          }
          return {
            id: this.allocId(lb.span),
            kind: "RecordUpdateExpr",
            base: updateBase,
            fields,
            span: this.spanFrom(lb.span, rb.span),
          };
        }
        return { id: this.allocId(lb.span), kind: "RecordLit", fields, span: this.spanFrom(lb.span, rb.span) };
      }

      this.error("EXPECTED_EXPR", `Expected expression, found '${t.value || t.kind}'`, t.span);
      throw new ParseAbort();
    } finally {
      this.leaveNesting();
    }
  }
}

class ParseAbort extends Error {}

export function parse(
  source: string,
  limits: Limits = DEFAULT_LIMITS,
  moduleId?: string
): { ast: Program | null; diagnostics: Diagnostic[] } {
  const { tokens, diagnostics } = lex(source, limits);
  if (diagnostics.length > 0) {
    const tagged = moduleId
      ? diagnostics.map((d) => ({ ...d, moduleId, span: { ...d.span, moduleId } }))
      : diagnostics;
    return { ast: null, diagnostics: tagged };
  }
  const taggedTokens = moduleId
    ? tokens.map((t) => ({ ...t, span: { ...t.span, moduleId } }))
    : tokens;
  const parser = new Parser(taggedTokens, limits, moduleId);
  const ast = parser.parseProgram();
  return { ast: parser.diagnostics.length > 0 ? null : ast, diagnostics: parser.diagnostics };
}
