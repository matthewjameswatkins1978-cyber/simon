// SIMON-LOGIC-006 prototype syntax: native modules, closed variants, match, Option/Outcome.
// Research code only (not production Simon); MIT-compatible original work.

export function tokenize(source) {
  const tokens = [];
  const diagnostics = [];
  let i = 0, line = 1, col = 1;
  const push = (kind, value, start, sLine, sCol) => tokens.push({ kind, value, span: { start, end: i, line: sLine, col: sCol } });
  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\r") { i++; col++; continue; }
    if (ch === "\n") { tokens.push({ kind: "NEWLINE", value: "\n", span: { start: i, end: i + 1, line, col } }); i++; line++; col = 1; continue; }
    if (ch === "/" && source[i + 1] === "/") { while (i < source.length && source[i] !== "\n") { i++; col++; } continue; }
    if (ch === "?") {
      const start = i, sLine = line, sCol = col;
      i++; col++;
      let name = "";
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) { name += source[i]; i++; col++; }
      if (!name) diagnostics.push({ code: "INVALID_HOLE", message: "Expected identifier after '?'", span: { start, end: i, line: sLine, col: sCol } });
      else tokens.push({ kind: "HOLE", value: name, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const start = i, sLine = line, sCol = col;
    if (/[A-Za-z_]/.test(ch)) {
      let val = "";
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) { val += source[i]; i++; col++; }
      tokens.push({ kind: "IDENT", value: val, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let val = "";
      while (i < source.length && /[0-9]/.test(source[i])) { val += source[i]; i++; col++; }
      if (source[i] === "." && /[0-9]/.test(source[i + 1] ?? "")) {
        val += "."; i++; col++;
        while (i < source.length && /[0-9]/.test(source[i])) { val += source[i]; i++; col++; }
      }
      tokens.push({ kind: "NUMBER", value: val, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    if (ch === '"') {
      i++; col++;
      let text = "", closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '"') { i++; col++; closed = true; break; }
        if (c === "\n") break;
        if (c === "\\") {
          i++; col++;
          if (i >= source.length) break;
          const e = source[i];
          const map = { '"': '"', "\\": "\\", n: "\n", t: "\t", r: "\r" };
          if (e in map) { text += map[e]; i++; col++; }
          else if (e === "u") {
            const hex = source.slice(i + 1, i + 5);
            if (/^[0-9a-fA-F]{4}$/.test(hex)) { text += String.fromCharCode(parseInt(hex, 16)); i += 5; col += 5; }
            else { diagnostics.push({ code: "INVALID_ESCAPE", message: "Invalid \\u escape", span: { start: i - 1, end: i + 1, line, col: col - 1 } }); i++; col++; }
          } else {
            diagnostics.push({ code: "INVALID_ESCAPE", message: `Unsupported escape \\${e}`, span: { start: i - 1, end: i + 1, line, col: col - 1 } });
            i++; col++;
          }
          continue;
        }
        text += c; i++; col++;
      }
      if (!closed) diagnostics.push({ code: "UNTERMINATED_STRING", message: "Unterminated string literal", span: { start, end: i, line: sLine, col: sCol } });
      else tokens.push({ kind: "STRING", value: text, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (["->", "==", "!=", "<=", ">=", "&&", "||", "=>", "++"].includes(two)) {
      i += 2; col += 2;
      tokens.push({ kind: two, value: two, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const singles = {
      "(": "(", ")": ")", "{": "{", "}": "}", "[": "[", "]": "]", ",": ",", ":": ":", ".": ".",
      "+": "+", "-": "-", "*": "*", "/": "/", "%": "%", "<": "<", ">": ">", "!": "!", "=": "=",
      "|": "|", "@": "@", ";": ";",
    };
    if (singles[ch]) {
      i++; col++;
      tokens.push({ kind: singles[ch], value: ch, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    i++; col++;
    diagnostics.push({ code: "UNEXPECTED_CHAR", message: `Unexpected character '${ch}'`, span: { start, end: i, line: sLine, col: sCol } });
  }
  tokens.push({ kind: "EOF", value: "", span: { start: i, end: i, line, col } });
  return { tokens, diagnostics };
}

class ParseAbort extends Error {}
class Parser {
  constructor(tokens) { this.tokens = tokens; this.pos = 0; this.diagnostics = []; this.delim = 0; this.stopBrace = false; }
  peek(off = 0) { return this.tokens[this.pos + off] ?? this.tokens[this.tokens.length - 1]; }
  advance() { const t = this.peek(); if (t.kind !== "EOF") this.pos++; return t; }
  skipNL() { while (this.peek().kind === "NEWLINE") this.pos++; }
  error(code, message, span) { this.diagnostics.push({ code, message, span }); }
  expect(kind) {
    if (this.delim > 0) this.skipNL();
    const t = this.peek();
    if (t.kind === kind) return this.advance();
    this.error("PARSE_ERROR", `Expected '${kind}', found '${t.value || t.kind}'`, t.span);
    throw new ParseAbort();
  }
  expectIdent(value) {
    const t = this.expect("IDENT");
    if (value !== undefined && t.value !== value) {
      this.error("PARSE_ERROR", `Expected '${value}', found '${t.value}'`, t.span);
      throw new ParseAbort();
    }
    return t;
  }
  spanFrom(a, b) { return { start: a.span.start, end: b.span.end, line: a.span.line, col: a.span.col }; }
  parseModule() {
    const imports = [], types = [], functions = [];
    let id = null;
    try {
      this.skipNL();
      if (this.peek().kind === "IDENT" && this.peek().value === "module") {
        const kw = this.advance();
        const idTok = this.expect("IDENT");
        id = idTok.value;
        if (this.peek().kind === ";") this.advance();
      }
      while (true) {
        this.skipNL();
        if (this.peek().kind === "IDENT" && this.peek().value === "import") { imports.push(this.parseImport()); continue; }
        if (this.peek().kind === "IDENT" && this.peek().value === "export") {
          this.advance();
          const next = this.peek();
          if (next.kind === "IDENT" && next.value === "type") types.push(this.parseTypeDecl(true));
          else if (next.kind === "IDENT" && next.value === "fn") functions.push(this.parseFn(true));
          else { this.error("PARSE_ERROR", "Expected type or fn after export", next.span); throw new ParseAbort(); }
          continue;
        }
        if (this.peek().kind === "IDENT" && this.peek().value === "type") { types.push(this.parseTypeDecl(false)); continue; }
        if (this.peek().kind === "IDENT" && this.peek().value === "fn") { functions.push(this.parseFn(false)); continue; }
        if (this.peek().kind === "EOF") break;
        this.error("PARSE_ERROR", `Expected module declaration, found '${this.peek().value || this.peek().kind}'`, this.peek().span);
        this.advance();
      }
      return { ast: { kind: "Module", id, imports, types, functions, nodeCount: this.nodeCount() }, diagnostics: this.diagnostics };
    } catch (e) {
      if (e instanceof ParseAbort) return { ast: null, diagnostics: this.diagnostics };
      throw e;
    }
  }
  nodeCount() { return this.tokens.length; }
  parseImport() {
    const kw = this.advance();
    let moduleId = null, remote = false;
    if (this.peek().kind === "STRING") {
      moduleId = this.advance().value;
      remote = /:\/\//.test(moduleId) || moduleId.startsWith("/") || moduleId.includes("..");
    } else if (this.peek().kind === "IDENT") {
      const idTok = this.advance();
      moduleId = idTok.value;
      if (idTok.value === "http" || idTok.value === "https" || this.peek().kind === ":") remote = true;
      if (remote) { while (this.peek().kind !== "NEWLINE" && this.peek().kind !== "EOF") this.advance(); }
    } else if (this.peek().kind === "." || this.peek().kind === "/") {
      remote = true; moduleId = this.peek().value;
      while (this.peek().kind !== "NEWLINE" && this.peek().kind !== "EOF") this.advance();
    } else {
      this.error("PARSE_ERROR", "Expected module id or string after import", this.peek().span);
      throw new ParseAbort();
    }
    if (remote) {
      this.error("REMOTE_IMPORT_FORBIDDEN", `Remote or path import '${moduleId}' is forbidden; modules are host-resolved offline ids`, kw.span);
      // Consume optional pin/as/symbols conservatively to continue parsing.
      let hashPin = null, alias = null, symbols = [];
      if (this.peek().kind === "@") { this.advance(); if (this.peek().kind === "STRING") hashPin = this.advance().value; }
      if (this.peek().kind === "IDENT" && this.peek().value === "as") { this.advance(); if (this.peek().kind === "IDENT") alias = this.advance().value; }
      if (this.peek().kind === "{") { this.advance(); while (this.peek().kind !== "}" && this.peek().kind !== "EOF") this.advance(); if (this.peek().kind === "}") this.advance(); }
      return { kind: "Import", moduleId, hashPin, alias, symbols, span: kw.span };
    }
    let hashPin = null;
    if (this.peek().kind === "@") {
      this.advance();
      const pinTok = this.expect("STRING");
      hashPin = pinTok.value;
    }
    this.expectIdent("as");
    const aliasTok = this.expect("IDENT");
    this.expect("{");
    this.delim++;
    const symbols = [];
    this.skipNL();
    while (this.peek().kind !== "}") {
      this.skipNL();
      const s = this.expect("IDENT");
      symbols.push({ name: s.value, span: s.span });
      this.skipNL();
      if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
      break;
    }
    this.delim--;
    const rb = this.expect("}");
    return { kind: "Import", moduleId, hashPin, alias: aliasTok.value, symbols, span: this.spanFrom(kw, rb) };
  }
  looksLikeVariantDecl() {
    if (this.peek().kind === "|") return true;
    if (this.peek().kind === "IDENT") {
      const n = this.peek(1).kind;
      return n === "{" || n === "|";
    }
    return false;
  }
  parseTypeDecl(exported) {
    const kw = this.expectIdent("type");
    const nameTok = this.expect("IDENT");
    let genericParams = [];
    if (this.peek().kind === "<") {
      this.advance();
      while (this.peek().kind !== ">" && this.peek().kind !== "EOF") {
        if (this.peek().kind === "IDENT") genericParams.push(this.advance().value);
        else if (this.peek().kind === ",") this.advance();
        else break;
      }
      this.expect(">");
    }
    this.expect("=");
    this.skipNL();
    const decl = { kind: "TypeDecl", name: nameTok.value, genericParams, exported, constructors: null, aliasType: null, span: kw.span };
    if (this.looksLikeVariantDecl()) {
      const constructors = [];
      if (this.peek().kind === "|") this.advance();
      while (true) {
        const tagTok = this.expect("IDENT");
        const fields = [];
        let endSpan = tagTok.span;
        if (this.peek().kind === "{") {
          this.advance();
          this.delim++;
          this.skipNL();
          const seen = new Set();
          while (this.peek().kind !== "}") {
            this.skipNL();
            const fn = this.expect("IDENT");
            if (seen.has(fn.value)) this.error("DUPLICATE_FIELD", `Duplicate constructor field '${fn.value}'`, fn.span);
            seen.add(fn.value);
            this.expect(":");
            const ft = this.parseTypeExpr();
            fields.push({ name: fn.value, typeExpr: ft, span: this.spanFrom(fn, ft.lastTok ?? fn) });
            this.skipNL();
            if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
            break;
          }
          this.delim--;
          const rb = this.expect("}");
          endSpan = rb.span;
        }
        constructors.push({ tag: tagTok.value, fields, span: { start: tagTok.span.start, end: endSpan.end, line: tagTok.span.line, col: tagTok.span.col } });
        this.skipNL();
        if (this.peek().kind === "|") { this.advance(); this.skipNL(); continue; }
        break;
      }
      decl.constructors = constructors;
    } else {
      decl.aliasType = this.parseTypeExpr();
    }
    decl.span = { start: kw.span.start, end: (this.tokens[this.pos - 1]?.span ?? nameTok.span).end, line: kw.span.line, col: kw.span.col };
    return decl;
  }
  parseFn(exported) {
    const kw = this.expectIdent("fn");
    const nameTok = this.expect("IDENT");
    this.expect("(");
    this.delim++;
    const params = [];
    this.skipNL();
    if (this.peek().kind !== ")") {
      while (true) {
        this.skipNL();
        const pn = this.expect("IDENT");
        this.expect(":");
        const pt = this.parseTypeExpr();
        params.push({ name: pn.value, typeExpr: pt, span: this.spanFrom(pn, pt.lastTok ?? pn) });
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
        break;
      }
    }
    this.delim--;
    this.expect(")");
    this.expect("->");
    const returnType = this.parseTypeExpr();
    let body;
    if (this.peek().kind === "=") {
      this.advance();
      this.skipNL();
      const expr = this.parseExpr(0);
      body = { kind: "Block", lets: [], result: expr, span: expr.span, expressionBody: true };
    } else {
      body = this.parseBlock();
    }
    return { kind: "FnDecl", name: nameTok.value, exported, params, returnType, body, span: { start: kw.span.start, end: body.span.end, line: kw.span.line, col: kw.span.col } };
  }
  parseTypeExpr() {
    const t = this.peek();
    let out;
    if (t.kind === "{") {
      const lb = this.advance();
      this.delim++;
      const fields = [];
      this.skipNL();
      while (this.peek().kind !== "}") {
        this.skipNL();
        const fn = this.expect("IDENT");
        this.expect(":");
        const ft = this.parseTypeExpr();
        fields.push({ name: fn.value, typeExpr: ft, span: this.spanFrom(fn, ft.lastTok ?? fn) });
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
        break;
      }
      this.delim--;
      const rb = this.expect("}");
      out = { kind: "RecordType", fields, lastTok: rb };
    } else {
      const id = this.expect("IDENT");
      let name = id.value;
      while (this.peek().kind === ".") {
        this.advance();
        const part = this.expect("IDENT");
        name += "." + part.value;
      }
      if (this.peek().kind === "<") {
        this.advance();
        this.delim++;
        const args = [];
        this.skipNL();
        while (this.peek().kind !== ">") {
          this.skipNL();
          args.push(this.parseTypeExpr());
          this.skipNL();
          if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
          break;
        }
        this.delim--;
        const gt = this.expect(">");
        out = { kind: "GenericType", name, args, lastTok: gt };
      } else {
        out = { kind: "NamedType", name, lastTok: id };
      }
    }
    out.span = { start: t.span.start, end: out.lastTok.span.end, line: t.span.line, col: t.span.col };
    return out;
  }
  parseBlock() {
    const open = this.expect("{");
    const lets = [];
    while (true) {
      this.skipNL();
      if (this.peek().kind === "IDENT" && this.peek().value === "let") {
        const lk = this.advance();
        const name = this.expect("IDENT");
        this.expect("=");
        this.skipNL();
        const value = this.parseExpr(0);
        lets.push({ kind: "Let", name: name.value, value, span: { start: lk.span.start, end: value.span.end, line: lk.span.line, col: lk.span.col } });
        if (this.peek().kind === ";") this.advance();
        this.skipNL();
        continue;
      }
      break;
    }
    this.skipNL();
    const result = this.parseExpr(0);
    this.skipNL();
    const close = this.expect("}");
    return { kind: "Block", lets, result, span: { start: open.span.start, end: close.span.end, line: open.span.line, col: open.span.col } };
  }
  parseExpr(minPrec) {
    if (this.delim > 0) this.skipNL();
    let left = this.parseUnary();
    const PREC = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "++": 5, "*": 6, "/": 6, "%": 6 };
    while (true) {
      if (this.delim > 0) this.skipNL();
      const t = this.peek();
      const p = PREC[t.kind];
      if (!p || p < minPrec) break;
      this.advance();
      if (this.delim > 0) this.skipNL();
      const right = this.parseExpr(p + 1);
      left = { kind: "Binary", op: t.kind, left, right, span: { start: left.span.start, end: right.span.end, line: left.span.line, col: left.span.col } };
    }
    return left;
  }
  parseUnary() {
    const t = this.peek();
    if (t.kind === "-" || t.kind === "!") {
      this.advance();
      const operand = this.parseUnary();
      return { kind: "Unary", op: t.kind, operand, span: { start: t.span.start, end: operand.span.end, line: t.span.line, col: t.span.col } };
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.delim > 0) this.skipNL();
      if (this.peek().kind === ".") {
        this.advance();
        const field = this.expect("IDENT");
        if (expr.kind === "Ident" && this.peek().kind === "(") {
          const { args, endSpan } = this.parseArgList();
          expr = { kind: "Call", callee: field.value, qualifier: expr.name, args, span: { start: expr.span.start, end: endSpan.end, line: expr.span.line, col: expr.span.col } };
        } else if (this.peek().kind === "{") {
          // Qualified constructor Type.Tag { ... } (typeName ignored at resolution; tag is field name)
          const fields = this.parseCtorFieldExprs();
          expr = { kind: "Ctor", tag: field.value, typeName: expr.kind === "Ident" ? expr.name : null, fields, span: { start: expr.span.start, end: this.tokens[this.pos - 1].span.end, line: expr.span.line, col: expr.span.col } };
        } else {
          expr = { kind: "Field", target: expr, field: field.value, span: { start: expr.span.start, end: field.span.end, line: expr.span.line, col: expr.span.col } };
        }
        continue;
      }
      break;
    }
    return expr;
  }
  parseArgList() {
    this.expect("(");
    this.delim++;
    const args = [];
    this.skipNL();
    if (this.peek().kind !== ")") {
      while (true) {
        this.skipNL();
        args.push(this.parseExpr(0));
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
        break;
      }
    }
    this.delim--;
    const rp = this.expect(")");
    return { args, endSpan: rp.span };
  }
  parseCtorFieldExprs() {
    const open = this.expect("{");
    this.delim++;
    const fields = [];
    const seen = new Set();
    this.skipNL();
    while (this.peek().kind !== "}") {
      this.skipNL();
      const fn = this.expect("IDENT");
      if (seen.has(fn.value)) this.error("DUPLICATE_FIELD", `Duplicate constructor field '${fn.value}'`, fn.span);
      seen.add(fn.value);
      this.skipNL();
      if (this.peek().kind === ":") {
        this.advance();
        const value = this.parseExpr(0);
        fields.push({ name: fn.value, value, span: { start: fn.span.start, end: value.span.end, line: fn.span.line, col: fn.span.col } });
      } else {
        fields.push({ name: fn.value, value: { kind: "Ident", name: fn.value, span: fn.span }, span: fn.span });
      }
      this.skipNL();
      if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
      break;
    }
    this.delim--;
    this.expect("}");
    return fields;
  }
  parseMatch(kw) {
    const savedStop = this.stopBrace; this.stopBrace = true;
    const scrutinee = this.parseExpr(0);
    this.stopBrace = savedStop;
    this.skipNL();
    this.expect("{");
    this.delim++;
    const arms = [];
    this.skipNL();
    while (this.peek().kind !== "}") {
      this.skipNL();
      const patStart = this.peek().span;
      const pattern = this.parsePattern();
      this.expect("=>");
      const body = this.parseExpr(0);
      arms.push({ pattern, body, span: { start: patStart.start, end: body.span.end, line: patStart.line, col: patStart.col } });
      this.skipNL();
      if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
      break;
    }
    this.delim--;
    const rb = this.expect("}");
    return { kind: "Match", scrutinee, arms, span: { start: kw.span.start, end: rb.span.end, line: kw.span.line, col: kw.span.col } };
  }
  parsePattern() {
    const t = this.peek();
    if (t.kind === "IDENT" && t.value === "_") {
      this.advance();
      return { kind: "Wild", span: t.span };
    }
    if (t.kind === "IDENT") {
      this.advance();
      let typeName = null;
      let tagTok = t;
      if (this.peek().kind === ".") {
        this.advance();
        const part = this.expect("IDENT");
        typeName = t.value;
        tagTok = part;
      }
      let fields = null;
      if (this.peek().kind === "{") {
        this.advance();
        this.delim++;
        fields = [];
        const seen = new Set();
        this.skipNL();
        while (this.peek().kind !== "}") {
          this.skipNL();
          const fn = this.expect("IDENT");
          if (seen.has(fn.value)) this.error("DUPLICATE_PATTERN_FIELD", `Duplicate pattern field '${fn.value}'`, fn.span);
          seen.add(fn.value);
          this.skipNL();
          if (this.peek().kind === ":") {
            this.advance();
            const sub = this.parsePattern();
            fields.push({ name: fn.value, pattern: sub, span: { start: fn.span.start, end: sub.span.end, line: fn.span.line, col: fn.span.col } });
          } else {
            fields.push({ name: fn.value, pattern: { kind: "Bind", name: fn.value, span: fn.span }, span: fn.span });
          }
          this.skipNL();
          if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
          break;
        }
        this.delim--;
        this.expect("}");
      }
      if (fields === null && typeName === null) return { kind: "IdentPattern", name: tagTok.value, span: t.span };
      return { kind: "CtorPattern", tag: tagTok.value, typeName, fields, span: t.span };
    }
    this.error("MALFORMED_PATTERN", `Expected pattern, found '${t.value || t.kind}'`, t.span);
    throw new ParseAbort();
  }
  parseIf(kw) {
    const savedStop = this.stopBrace; this.stopBrace = true;
    const cond = this.parseExpr(0);
    this.stopBrace = savedStop;
    this.skipNL();
    const thenBlock = this.parseBlock();
    this.skipNL();
    const elseTok = this.expect("IDENT");
    if (elseTok.value !== "else") { this.error("PARSE_ERROR", `Expected 'else'`, elseTok.span); throw new ParseAbort(); }
    this.skipNL();
    let elseBlock;
    if (this.peek().kind === "IDENT" && this.peek().value === "if") {
      const innerKw = this.advance();
      const inner = this.parseIf(innerKw);
      elseBlock = { kind: "Block", lets: [], result: inner, span: inner.span };
    } else elseBlock = this.parseBlock();
    return { kind: "If", cond, thenBlock, elseBlock, span: { start: kw.span.start, end: elseBlock.span.end, line: kw.span.line, col: kw.span.col } };
  }
  parsePrimary() {
    const t = this.peek();
    if (t.kind === "NUMBER") { this.advance(); const v = Number(t.value); return { kind: "NumLit", value: v === 0 ? 0 : v, span: t.span }; }
    if (t.kind === "STRING") { this.advance(); return { kind: "TextLit", value: t.value, span: t.span }; }
    if (t.kind === "HOLE") { this.advance(); return { kind: "HoleExpr", name: t.value, span: t.span }; }
    if (t.kind === "IDENT") {
      this.advance();
      if (t.value === "true" || t.value === "false") return { kind: "BoolLit", value: t.value === "true", span: t.span };
      if (t.value === "if") return this.parseIf(t);
      if (t.value === "match") return this.parseMatch(t);
      if (this.peek().kind === "(") {
        const { args, endSpan } = this.parseArgList();
        return { kind: "Call", callee: t.value, qualifier: null, args, span: { start: t.span.start, end: endSpan.end, line: t.span.line, col: t.span.col } };
      }
      if (this.peek().kind === "{" && !(this.stopBrace && this.delim === 0)) {
        const fields = this.parseCtorFieldExprs();
        return { kind: "Ctor", tag: t.value, typeName: null, fields, span: { start: t.span.start, end: this.tokens[this.pos - 1].span.end, line: t.span.line, col: t.span.col } };
      }
      return { kind: "Ident", name: t.value, span: t.span };
    }
    if (t.kind === "?") { /* lexer treats ? as unexpected; handled below if needed */ }
    if (t.kind === "?") { this.advance(); }
    if (t.kind === "(") {
      const lp = this.advance();
      this.delim++;
      const inner = this.parseExpr(0);
      this.delim--;
      const rp = this.expect(")");
      return { ...inner, span: { start: lp.span.start, end: rp.span.end, line: lp.span.line, col: lp.span.col } };
    }
    if (t.kind === "[") {
      const lb = this.advance();
      this.delim++;
      const items = [];
      this.skipNL();
      while (this.peek().kind !== "]") {
        this.skipNL();
        items.push(this.parseExpr(0));
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
        break;
      }
      this.delim--;
      const rb = this.expect("]");
      return { kind: "ListLit", items, span: { start: lb.span.start, end: rb.span.end, line: lb.span.line, col: lb.span.col } };
    }
    if (t.kind === "{") {
      const lb = this.advance();
      this.delim++;
      const fields = [];
      const seen = new Set();
      this.skipNL();
      while (this.peek().kind !== "}") {
        this.skipNL();
        const fn = this.expect("IDENT");
        if (seen.has(fn.value)) this.error("DUPLICATE_FIELD", `Duplicate record field '${fn.value}'`, fn.span);
        seen.add(fn.value);
        this.skipNL();
        if (this.peek().kind === ":") {
          this.advance();
          const value = this.parseExpr(0);
          fields.push({ name: fn.value, value, shorthand: false, span: { start: fn.span.start, end: value.span.end, line: fn.span.line, col: fn.span.col } });
        } else {
          fields.push({ name: fn.value, value: { kind: "Ident", name: fn.value, span: fn.span }, shorthand: true, span: fn.span });
        }
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); continue; }
        break;
      }
      this.delim--;
      const rb = this.expect("}");
      return { kind: "RecordLit", fields, span: { start: lb.span.start, end: rb.span.end, line: lb.span.line, col: lb.span.col } };
    }
    this.error("PARSE_ERROR", `Expected expression, found '${t.value || t.kind}'`, t.span);
    throw new ParseAbort();
  }
}

export function parseModule(source) {
  const lex = tokenize(source);
  if (lex.diagnostics.length > 0) return { ast: null, diagnostics: lex.diagnostics };
  const parser = new Parser(lex.tokens);
  const out = parser.parseModule();
  if (parser.diagnostics.length > 0) return { ast: null, diagnostics: parser.diagnostics };
  return out.ast ? { ast: out.ast, diagnostics: [] } : { ast: null, diagnostics: parser.diagnostics };
}function attachSpans(ast, source) {
  // Best-effort error node IDs/spans are already attached by parser tokens; return as-is.
  return ast;
}

export function countAstNodes(node) {
  if (Array.isArray(node)) return node.reduce((s, x) => s + countAstNodes(x), 0);
  if (node && typeof node === "object") {
    let n = 1;
    for (const [k, v] of Object.entries(node)) if (k !== "span" && k !== "lastTok") n += countAstNodes(v);
    return n;
  }
  return 0;
}

// ---------------- Formatter ----------------
function fmtType(te) {
  if (!te) return "?";
  if (te.kind === "NamedType") return te.name;
  if (te.kind === "GenericType") return `${te.name}<${te.args.map(fmtType).join(", ")}>`;
  if (te.kind === "ListType") return `list<${fmtType(te.item)}>`;
  if (te.kind === "RecordType") return `{ ${te.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }`;
  return "?";
}
function fmtPattern(p) {
  if (p.kind === "Wild") return "_";
  if (p.kind === "Bind") return p.name;
  if (p.kind === "IdentPattern") return p.name;
  if (p.kind === "CtorPattern") {
    const prefix = p.typeName ? `${p.typeName}.` : "";
    if (p.fields === null) return `${prefix}${p.tag}`;
    return `${prefix}${p.tag} { ${p.fields.map((f) => {
      const sub = f.pattern;
      if (sub.kind === "Bind" && sub.name === f.name) return f.name;
      if (sub.kind === "Wild") return `${f.name}: _`;
      return `${f.name}: ${fmtPattern(sub)}`;
    }).join(", ")} }`;
  }
  return "_";
}
function fmtExpr(e) {
  switch (e.kind) {
    case "NumLit": return String(e.value);
    case "TextLit": return JSON.stringify(e.value);
    case "BoolLit": return e.value ? "true" : "false";
    case "HoleExpr": return `?${e.name}`;
    case "Ident": return e.name;
    case "ListLit": return `[${e.items.map(fmtExpr).join(", ")}]`;
    case "RecordLit": return `{ ${e.fields.map((f) => f.shorthand ? f.name : `${f.name}: ${fmtExpr(f.value)}`).join(", ")} }`;
    case "Ctor": return `${e.typeName ? `${e.typeName}.` : ""}${e.tag}${e.fields.length === 0 ? "" : ` { ${e.fields.map((f) => `${f.name}: ${fmtExpr(f.value)}`).join(", ")} }`}`;
    case "Field": return `${fmtExpr(e.target)}.${e.field}`;
    case "Unary": return `${e.op}${fmtExpr(e.operand)}`;
    case "Binary": return `(${fmtExpr(e.left)} ${e.op} ${fmtExpr(e.right)})`;
    case "Call": return `${e.qualifier ? `${e.qualifier}.` : ""}${e.callee}(${e.args.map(fmtExpr).join(", ")})`;
    case "If": return `if ${fmtExpr(e.cond)} ${fmtBlock(e.thenBlock)} else ${fmtBlock(e.elseBlock)}`;
    case "Match": { const scr = e.scrutinee?.kind === "Ctor" ? `(${fmtExpr(e.scrutinee)})` : fmtExpr(e.scrutinee); return `match ${scr} { ${e.arms.map((a) => `${fmtPattern(a.pattern)} => ${fmtExpr(a.body)}`).join(", ")} }`; }
    default: return "?";
  }
}
function fmtBlock(b) {
  if (b.expressionBody) return `= ${fmtExpr(b.result)}`;
  const parts = b.lets.map((l) => `let ${l.name} = ${fmtExpr(l.value)}`);
  parts.push(fmtExpr(b.result));
  return `{ ${parts.join("; ")} }`;
}
export function formatModule(ast) {
  const lines = [];
  if (ast.id) lines.push(`module ${ast.id}`);
  for (const imp of ast.imports) {
    lines.push(`import ${imp.moduleId}${imp.hashPin ? ` @ ${JSON.stringify(imp.hashPin)}` : ""} as ${imp.alias} { ${imp.symbols.map((s) => s.name).join(", ")} }`);
  }
  for (const td of ast.types) {
    const exp = td.exported ? "export " : "";
    if (td.constructors) {
      lines.push(`${exp}type ${td.name} =`);
      for (const c of td.constructors) {
        lines.push(`  | ${c.tag}${c.fields.length ? ` { ${c.fields.map((f) => `${f.name}: ${fmtType(f.typeExpr)}`).join(", ")} }` : ""}`);
      }
    } else {
      lines.push(`${exp}type ${td.name} = ${fmtType(td.aliasType)}`);
    }
  }
  for (const fn of ast.functions) {
    const exp = fn.exported ? "export " : "";
    const params = fn.params.map((p) => `${p.name}: ${fmtType(p.typeExpr)}`).join(", ");
    lines.push(`${exp}fn ${fn.name}(${params}) -> ${fmtType(fn.returnType)} ${fmtBlock(fn.body)}`);
  }
  return lines.join("\n") + "\n";
}

export function exportGbnfPrototype() {
  return [
    "# SIMON-LOGIC-006 prototype grammar (research only; not externally GBNF-validated)",
    'root ::= module-header? ws decl*',
    'module-header ::= "module" ws1 ident ws',
    'decl ::= import-decl | export? (type-decl | fn-decl)',
    'import-decl ::= "import" ws1 ident ws ("@" ws string ws)? "as" ws ident ws "{" ws import-list? ws "}" ws',
    'import-list ::= ident (ws "," ws ident)* (ws ",")?',
    'type-decl ::= "type" ws1 ident ws "=" ws (variant-ctors | type-expr) ws',
    'variant-ctors ::= "|"? ctor ("|" ctor)*',
    'ctor ::= ident (ws "{" ws ctor-field-list? ws "}")?',
    'ctor-field-list ::= ctor-field (ws "," ws ctor-field)* (ws ",")?',
    'ctor-field ::= ident ws ":" ws type-expr',
    'fn-decl ::= "fn" ws1 ident ws "(" ws param-list? ws ")" ws "->" ws type-expr ws (block | "=" ws expr) ws',
    'type-expr ::= "list" ws "<" ws type-expr ws ">" | ident ("." ident)? (ws "<" ws type-expr ws ">")? | "{" ws type-fields? ws "}"',
    'expr ::= match-expr | if-expr | bin-expr',
    'match-expr ::= "match" ws expr ws "{" ws match-arm (ws "," ws match-arm)* ws ","? ws "}"',
    'match-arm ::= pattern ws "=>" ws expr',
    'pattern ::= "_" | ident ("." ident)? (ws "{" ws pattern-field-list? ws "}")?',
    'pattern-field-list ::= pattern-field (ws "," ws pattern-field)* (ws ",")?',
    'pattern-field ::= ident (ws ":" ws pattern)?',
    'ctor-expr ::= ident ("." ident)? ws "{" ws record-fields? ws "}"',
    'primary ::= ctor-expr | number | string | "true" | "false" | "?" ident | ident | ident "." ident "(" arg-list? ")" | ident "(" arg-list? ")" | list-lit | record-lit | "(" expr ")" | if-expr | match-expr',
    "",
  ].join("\n");
}
export function describeFeaturePrototype() {
  return [
    "Experimental variant/module rules (research prototype, not production):",
    "- module <id>; explicit export on type/fn; imports are offline host-resolved ids with optional content-hash pin and qualified alias access.",
    "- Closed variants: type Name = Tag { field: T, ... } | Other; constructors resolve by expected variant type (or unique tag).",
    "- match scrutinee { Tag { field } => expr, _ => expr } must be exhaustive; duplicate/unreachable cases, unknown fields/tags and missing cases are diagnostics.",
    "- Built-in Option<T> (Some/None) and Outcome<T> (Ok/Err) use the same closed variant/match mechanism; no user-defined generics.",
    "- Typed holes ?name propagate expected type through match arms, constructor fields, function arguments (including imported signatures), and patch by span.",
  ].join("\n");
}
