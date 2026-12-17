// SIMON-LOGIC-004 exploratory prototype: checked structural recursion + totality
// for a bounded Simon-P subset. This is isolated research code in research/logic/round4;
// it does not modify production Simon and does not change the existing language.
//
// Proposed surface extension in this prototype:
//   fn name(params) -> Type decreasing <measure> { body }
// where <measure> is a numeric parameter (e.g. n), len(xs) for a list parameter, or a
// lexicographic tuple (m, n). Recursive calls must structurally decrease the measure,
// the numeric measure must be guarded to safe-integer domain (finite IEEE-754 hazard),
// and partial operations (at/slice/division/modulo) must be discharged by branch facts.
// Fuel, call depth, allocation and list length caps remain mandatory at evaluation.

const MAX_SAFE_INTEGER = 9007199254740991;

export const DEFAULT_LIMITS = Object.freeze({
  maxFuel: 50_000,
  maxCallDepth: 32,
  maxAllocations: 10_000,
  maxListLength: 2_000,
  maxRecordFields: 64,
});

const BUILTINS = new Set(["len", "at", "slice", "concat", "range", "fold", "scan", "map"]);

export class ProtoError extends Error {
  constructor(code, message, span) {
    super(message);
    this.code = code;
    this.span = span;
  }
}

// ---------------- Lexer ----------------
export function tokenize(source) {
  const tokens = [];
  const diagnostics = [];
  let i = 0, line = 1, col = 1;
  const push = (kind, value, start, sLine, sCol) => tokens.push({ kind, value, span: { start, end: i, line: sLine, col: sCol } });
  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\r") { i++; col++; continue; }
    if (ch === "\n") {
      tokens.push({ kind: "NEWLINE", value: "\n", span: { start: i, end: i + 1, line, col } });
      i++; line++; col = 1; continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") { i++; col++; }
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
    const two = source.slice(i, i + 2);
    if (["->", "==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
      i += 2; col += 2;
      tokens.push({ kind: two, value: two, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }
    const singles = {
      "(": "(", ")": ")", "{": "{", "}": "}", "[": "[", "]": "]", ",": ",", ":": ":",
      ".": ".", "+": "+", "-": "-", "*": "*", "/": "/", "%": "%", "<": "<", ">": ">",
      "!": "!", "=": "=", ";": ";",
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

// ---------------- Parser ----------------
class ParseAbort extends Error {}
class Parser {
  constructor(tokens) { this.tokens = tokens; this.pos = 0; this.diagnostics = []; this.delim = 0; this.nextId = 1; }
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
  spanFrom(a, b) { return { start: a.span.start, end: b.span.end, line: a.span.line, col: a.span.col }; }
  parseProgram() {
    const functions = [];
    const typeAliases = {};
    try {
      while (true) {
        this.skipNL();
        const t = this.peek();
        if (t.kind === "EOF") break;
        if (t.kind === "IDENT" && t.value === "type") {
          this.advance();
          const name = this.expect("IDENT");
          this.expect("=");
          const te = this.parseTypeExpr();
          typeAliases[name.value] = te;
          if (this.peek().kind === ";") this.advance();
          continue;
        }
        if (t.kind === "IDENT" && t.value === "fn") {
          functions.push(this.parseFn());
          continue;
        }
        this.error("PARSE_ERROR", `Expected function declaration, found '${t.value || t.kind}'`, t.span);
        this.advance();
      }
      return { program: { functions, typeAliases }, diagnostics: this.diagnostics };
    } catch (e) {
      if (e instanceof ParseAbort) return { program: null, diagnostics: this.diagnostics };
      throw e;
    }
  }
  parseFn() {
    const kw = this.advance();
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
    const arrow = this.expect("->");
    const returnType = this.parseTypeExpr();
    let measure = null;
    if (this.peek().kind === "IDENT" && this.peek().value === "decreasing") {
      this.advance();
      measure = this.parseMeasure();
    }
    let body;
    if (this.peek().kind === "=") {
      this.advance();
      const expr = this.parseExpr(0);
      body = { kind: "Block", lets: [], result: expr, span: expr.span };
    } else {
      body = this.parseBlock();
    }
    return { kind: "FnDecl", name: nameTok.value, params, returnType, measure, body, span: { start: kw.span.start, end: body.span.end, line: kw.span.line, col: kw.span.col } };
  }
  parseMeasure() {
    if (this.peek().kind === "(") {
      this.advance();
      const terms = [];
      while (true) {
        terms.push(this.parseMeasureTerm());
        if (this.peek().kind === ",") { this.advance(); continue; }
        break;
      }
      this.expect(")");
      return terms;
    }
    return [this.parseMeasureTerm()];
  }
  parseMeasureTerm() {
    const t = this.expect("IDENT");
    if (t.value === "len") {
      this.expect("(");
      const p = this.expect("IDENT");
      this.expect(")");
      return { kind: "len", name: p.value, span: t.span };
    }
    return { kind: "param", name: t.value, span: t.span };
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
        const fn = this.expect("IDENT");
        this.expect(":");
        const ft = this.parseTypeExpr();
        fields.push({ name: fn.value, typeExpr: ft });
        this.skipNL();
        if (this.peek().kind === ",") { this.advance(); this.skipNL(); }
        else break;
      }
      this.delim--;
      const rb = this.expect("}");
      out = { kind: "RecordType", fields, lastTok: rb };
    } else {
      const id = this.expect("IDENT");
      if (id.value === "list") {
        this.expect("<");
        const item = this.parseTypeExpr();
        const gt = this.expect(">");
        out = { kind: "ListType", item, lastTok: gt };
      } else {
        out = { kind: "NamedType", name: id.value, lastTok: id };
      }
    }
    out.span = { start: t.span.start, end: out.lastTok.span.end, line: t.span.line, col: t.span.col };
    return out;
  }
  parseBlock() {
    this.expect("{");
    const open = this.tokens[this.pos - 1];
    const lets = [];
    while (true) {
      this.skipNL();
      if (this.peek().kind === "IDENT" && this.peek().value === "let") {
        const lk = this.advance();
        const name = this.expect("IDENT");
        this.expect("=");
        const value = this.parseExpr(0);
        lets.push({ name: name.value, value, span: { start: lk.span.start, end: value.span.end, line: lk.span.line, col: lk.span.col } });
        if (this.peek().kind === ";") this.advance();
        if (this.peek().kind === "NEWLINE") this.skipNL();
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
    const PREC = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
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
        expr = { kind: "Field", target: expr, field: field.value, span: { start: expr.span.start, end: field.span.end, line: expr.span.line, col: expr.span.col } };
        continue;
      }
      break;
    }
    return expr;
  }
  parsePrimary() {
    const t = this.peek();
    if (t.kind === "NUMBER") {
      this.advance();
      const v = Number(t.value);
      return { kind: "NumLit", value: v === 0 ? 0 : v, span: t.span };
    }
    if (t.kind === "IDENT") {
      this.advance();
      if (t.value === "true" || t.value === "false") return { kind: "BoolLit", value: t.value === "true", span: t.span };
      if (t.value === "if") return this.parseIf(t);
      if (this.peek().kind === "(") {
        this.advance();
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
        return { kind: "Call", callee: t.value, args, span: { start: t.span.start, end: rp.span.end, line: t.span.line, col: t.span.col } };
      }
      return { kind: "Ident", name: t.value, span: t.span };
    }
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
      this.skipNL();
      while (this.peek().kind !== "}") {
        this.skipNL();
        const fn = this.expect("IDENT");
        this.expect(":");
        const value = this.parseExpr(0);
        fields.push({ name: fn.value, value, span: { start: fn.span.start, end: value.span.end, line: fn.span.line, col: fn.span.col } });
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
  parseIf(kw) {
    const cond = this.parseExpr(0);
    this.skipNL();
    const thenBlock = this.parseBlock();
    this.skipNL();
    const elseTok = this.expect("IDENT");
    if (elseTok.value !== "else") {
      this.error("PARSE_ERROR", `Expected 'else', found '${elseTok.value}'`, elseTok.span);
      throw new ParseAbort();
    }
    this.skipNL();
    let elseBlock;
    if (this.peek().kind === "IDENT" && this.peek().value === "if") {
      const innerKw = this.advance();
      const ifExpr = this.parseIf(innerKw);
      elseBlock = { kind: "Block", lets: [], result: ifExpr, span: ifExpr.span };
    } else {
      elseBlock = this.parseBlock();
    }
    return { kind: "If", cond, thenBlock, elseBlock, span: { start: kw.span.start, end: elseBlock.span.end, line: kw.span.line, col: kw.span.col } };
  }
}

export function parse(source) {
  const lex = tokenize(source);
  if (lex.diagnostics.length > 0) return { program: null, diagnostics: lex.diagnostics };
  const parser = new Parser(lex.tokens);
  const parsed = parser.parseProgram();
  return { program: parsed.program, diagnostics: parser.diagnostics };
}

// ---------------- Types ----------------
const T_NUM = { kind: "num" };
const T_BOOL = { kind: "bool" };
const T_HOLE = { kind: "hole" };
function tList(item) { return { kind: "list", item }; }
function tRecord(fields) { return { kind: "record", fields }; }
export function typeToString(t) {
  if (!t) return "unknown";
  switch (t.kind) {
    case "list": return `list<${typeToString(t.item)}>`;
    case "record": return `{ ${Object.keys(t.fields).sort().map((k) => `${k}: ${typeToString(t.fields[k])}`).join(", ")} }`;
    default: return t.kind;
  }
}
function isAssignable(from, to) {
  if (from.kind === "hole" || to.kind === "hole" || from.kind === "never" || to.kind === "never") return true;
  if (from.kind !== to.kind) return false;
  if (from.kind === "list") return isAssignable(from.item, to.item);
  if (from.kind === "record") {
    const ak = Object.keys(from.fields), bk = Object.keys(to.fields);
    return ak.length === bk.length && bk.every((k) => k in from.fields && isAssignable(from.fields[k], to.fields[k]));
  }
  return true;
}
function unifyTypes(a, b) {
  if (!a || a.kind === "hole" || a.kind === "never") return b;
  if (!b || b.kind === "hole" || b.kind === "never") return a;
  if (a.kind !== b.kind) return null;
  if (a.kind === "list") {
    const u = unifyTypes(a.item, b.item);
    return u ? tList(u) : null;
  }
  if (a.kind === "record") {
    const ak = Object.keys(a.fields), bk = Object.keys(b.fields);
    if (ak.length !== bk.length) return null;
    const fields = {};
    for (const k of ak) {
      if (!(k in b.fields)) return null;
      const u = unifyTypes(a.fields[k], b.fields[k]);
      if (!u) return null;
      fields[k] = u;
    }
    return tRecord(fields);
  }
  return a;
}
function resolveType(te, aliases, seen = new Set()) {
  if (te.kind === "NamedType") {
    if (te.name === "num") return T_NUM;
    if (te.name === "bool") return T_BOOL;
    if (aliases[te.name] && !seen.has(te.name)) return resolveType(aliases[te.name], aliases, new Set([...seen, te.name]));
    return T_HOLE;
  }
  if (te.kind === "ListType") return tList(resolveType(te.item, aliases, seen));
  if (te.kind === "RecordType") {
    const fields = {};
    for (const f of te.fields) fields[f.name] = resolveType(f.typeExpr, aliases, seen);
    return tRecord(fields);
  }
  return T_HOLE;
}

// ---------------- Facts / bounds ----------------
function keyOf(expr) {
  if (!expr) return null;
  if (expr.kind === "Ident") return `id:${expr.name}`;
  if (expr.kind === "Call" && expr.callee === "len" && expr.args.length === 1 && expr.args[0].kind === "Ident") return `len:${expr.args[0].name}`;
  return null;
}
function staticNum(expr) {
  if (!expr) return null;
  if (expr.kind === "NumLit") return expr.value;
  if (expr.kind === "Unary" && expr.op === "-" && expr.operand.kind === "NumLit") return -expr.operand.value;
  if (expr.kind === "Unary" && expr.op === "-" && expr.operand.kind === "Unary" && expr.operand.op === "-" && expr.operand.operand.kind === "NumLit") return expr.operand.operand.value;
  return null;
}
function newFacts() { return new Map(); }
function cloneFacts(f) {
  const m = new Map();
  for (const [k, v] of f) m.set(k, { ...v });
  return m;
}
function getBound(f, key) {
  return f.get(key) ?? { lo: -Infinity, loStrict: false, hi: Infinity, hiStrict: false };
}
function setBound(f, key, patch) {
  const cur = getBound(f, key);
  const next = { ...cur, ...patch };
  if (next.lo !== undefined && next.hi !== undefined) {
    if (next.lo > next.hi + 1e-12) { next.inconsistent = true; }
    if (next.lo === next.hi && (next.loStrict || next.hiStrict)) next.inconsistent = true;
  }
  f.set(key, next);
}
function intersectFacts(a, b) {
  if (!a) return b;
  if (!b) return a;
  const out = cloneFacts(a);
  for (const [k, v] of b) {
    const cur = getBound(out, k);
    const lo = v.lo > cur.lo || (v.lo === cur.lo && v.loStrict && !cur.loStrict) ? v.lo : cur.lo;
    const loStrict = v.lo === cur.lo ? (v.loStrict || cur.loStrict) : (v.lo > cur.lo ? v.loStrict : cur.loStrict);
    const hi = v.hi < cur.hi || (v.hi === cur.hi && v.hiStrict && !cur.hiStrict) ? v.hi : cur.hi;
    const hiStrict = v.hi === cur.hi ? (v.hiStrict || cur.hiStrict) : (v.hi < cur.hi ? v.hiStrict : cur.hiStrict);
    setBound(out, k, { lo, loStrict, hi, hiStrict });
  }
  return out;
}
function atomFacts(expr, negate) {
  if (!expr) return new Map();
  if (expr.kind === "Unary" && expr.op === "!") return atomFacts(expr.operand, !negate);
  if (expr.kind !== "Binary") return new Map();
  let op = expr.op;
  if (!["<", "<=", ">", ">=", "==", "!="].includes(op)) return new Map();
  if (negate) {
    op = { "<": ">=", "<=": ">", ">": "<=", ">=": "<", "==": "!=", "!=": "==" }[op];
  }
  let key = keyOf(expr.left), num = staticNum(expr.right);
  if (!key && keyOf(expr.right) && staticNum(expr.left) !== null) {
    key = keyOf(expr.right); num = staticNum(expr.left);
    op = { "<": ">", "<=": ">=", ">": "<", ">=": "<=", "==": "==", "!=": "!=" }[op];
  }
  if (!key || num === null || !Number.isFinite(num)) return new Map();
  const f = new Map();
  if (op === "<") setBound(f, key, { hi: num, hiStrict: true });
  else if (op === "<=") setBound(f, key, { hi: num, hiStrict: false });
  else if (op === ">") setBound(f, key, { lo: num, loStrict: true });
  else if (op === ">=") setBound(f, key, { lo: num, loStrict: false });
  else if (op === "==") setBound(f, key, { lo: num, loStrict: false, hi: num, hiStrict: false });
  else if (op === "!=" && key.startsWith("len:") && num === 0) setBound(f, key, { lo: 1, loStrict: false });
  return f;
}
function factsForCond(expr) {
  if (!expr) return new Map();
  if (expr.kind === "Unary" && expr.op === "!") return factsForNeg(expr.operand);
  if (expr.kind === "Binary" && expr.op === "&&") return intersectFacts(factsForCond(expr.left), factsForCond(expr.right));
  if (expr.kind === "Binary" && expr.op === "||") return new Map();
  return atomFacts(expr, false);
}
function factsForNeg(expr) {
  if (!expr) return new Map();
  if (expr.kind === "Unary" && expr.op === "!") return factsForCond(expr.operand);
  if (expr.kind === "Binary" && expr.op === "&&") return new Map();
  if (expr.kind === "Binary" && expr.op === "||") return intersectFacts(factsForNeg(expr.left), factsForNeg(expr.right));
  return atomFacts(expr, true);
}
function lowerReal(f, key) { const b = getBound(f, key); return b.lo; }
function upperReal(f, key) { const b = getBound(f, key); return b.hi; }
function positiveBound(f, key) {
  const b = getBound(f, key);
  if (b.lo > 0) return true;
  if (b.lo === 0 && b.loStrict) return true;
  return false;
}
function safeUpperBound(f, key) {
  const b = getBound(f, key);
  return b.hi <= MAX_SAFE_INTEGER;
}
function lowerInt(f, key) {
  const b = getBound(f, key);
  if (!Number.isFinite(b.lo)) return -Infinity;
  return b.loStrict ? Math.floor(b.lo) + 1 : Math.ceil(b.lo);
}
function upperInt(f, key) {
  const b = getBound(f, key);
  if (!Number.isFinite(b.hi)) return Infinity;
  return b.hiStrict ? Math.ceil(b.hi) - 1 : Math.floor(b.hi);
}
function listLenKey(listExpr) {
  if (listExpr?.kind === "Ident") return `len:${listExpr.name}`;
  return null;
}
function proveAt(listExpr, idxExpr, facts) {
  const lenKey = listLenKey(listExpr);
  if (!lenKey) return { ok: false, reason: "list expression length not statically known" };
  const idx = staticNum(idxExpr);
  if (idx !== null) {
    if (!Number.isInteger(idx) || idx < 0) return { ok: false, reason: `index ${idx} is not a non-negative integer literal` };
    if (lowerInt(facts, lenKey) > idx) return { ok: true, detail: `len>=${lowerInt(facts, lenKey)} > ${idx}` };
    return { ok: false, reason: `branch facts do not prove len > ${idx}` };
  }
  const idxKey = keyOf(idxExpr);
  if (idxKey) {
    if (lowerReal(facts, idxKey) < 0) return { ok: false, reason: "index lower bound not proven non-negative" };
    if (upperInt(facts, idxKey) < lowerInt(facts, lenKey)) return { ok: true, detail: "index bounds inside length" };
  }
  return { ok: false, reason: "index bounds not statically proven" };
}
function parseEndLen(expr) {
  if (!expr) return null;
  if (expr.kind === "Call" && expr.callee === "len" && expr.args.length === 1 && expr.args[0].kind === "Ident") {
    return { name: expr.args[0].name, offset: 0 };
  }
  if (expr.kind === "Binary" && expr.op === "-" && expr.left.kind === "Call" && expr.left.callee === "len" && expr.left.args.length === 1 && expr.left.args[0].kind === "Ident") {
    const k = staticNum(expr.right);
    if (Number.isInteger(k) && k >= 0) return { name: expr.left.args[0].name, offset: k };
  }
  return null;
}
function proveSlice(listExpr, startExpr, endExpr, facts) {
  const lenKey = listLenKey(listExpr);
  if (!lenKey) return { ok: false, reason: "list expression length not statically known" };
  const listName = listExpr.name;
  const start = staticNum(startExpr);
  if (start === null || !Number.isInteger(start) || start < 0) return { ok: false, reason: "slice start must be a non-negative integer literal" };
  const endStatic = staticNum(endExpr);
  if (endStatic !== null) {
    if (!Number.isInteger(endStatic) || endStatic < start) return { ok: false, reason: "static slice bounds invalid" };
    if (lowerInt(facts, lenKey) >= endStatic) return { ok: true, detail: `len>=${lowerInt(facts, lenKey)} >= end ${endStatic}` };
    return { ok: false, reason: `branch facts do not prove len >= ${endStatic}` };
  }
  const endLen = parseEndLen(endExpr);
  if (!endLen || endLen.name !== listName) return { ok: false, reason: "slice end must be len(list) or len(list) - k" };
  const needed = start + endLen.offset;
  if (lowerInt(facts, lenKey) >= needed) return { ok: true, detail: `len>=${lowerInt(facts, lenKey)} >= ${needed}` };
  return { ok: false, reason: `branch facts do not prove len >= ${needed}` };
}
function divisorNonZero(expr, facts) {
  const k = staticNum(expr);
  if (k !== null) return k !== 0 ? { ok: true } : { ok: false, zero: true };
  const key = keyOf(expr);
  if (key) {
    const b = getBound(facts, key);
    if (b.lo > 0 || (b.lo === 0 && b.loStrict) || b.hi < 0 || (b.hi === 0 && b.hiStrict)) return { ok: true };
  }
  return { ok: false };
}

// ---------------- Checker ----------------
function collectEdges(expr, from, userFns, edges) {
  if (!expr) return;
  if (expr.kind === "Call") {
    if (userFns.has(expr.callee)) edges.push({ from, to: expr.callee, kind: "direct", span: expr.span });
    if ((expr.callee === "fold" || expr.callee === "scan") && expr.args[2]?.kind === "Ident" && userFns.has(expr.args[2].name)) {
      edges.push({ from, to: expr.args[2].name, kind: "callback", span: expr.args[2].span });
    }
    if (expr.callee === "map" && expr.args[1]?.kind === "Ident" && userFns.has(expr.args[1].name)) {
      edges.push({ from, to: expr.args[1].name, kind: "callback", span: expr.args[1].span });
    }
    for (const a of expr.args) collectEdges(a, from, userFns, edges);
    return;
  }
  if (expr.kind === "Block") {
    for (const l of expr.lets) collectEdges(l.value, from, userFns, edges);
    collectEdges(expr.result, from, userFns, edges);
    return;
  }
  if (expr.kind === "If") {
    collectEdges(expr.cond, from, userFns, edges);
    collectEdges(expr.thenBlock, from, userFns, edges);
    collectEdges(expr.elseBlock, from, userFns, edges);
    return;
  }
  if (expr.kind === "Unary") { collectEdges(expr.operand, from, userFns, edges); return; }
  if (expr.kind === "Binary") { collectEdges(expr.left, from, userFns, edges); collectEdges(expr.right, from, userFns, edges); return; }
  if (expr.kind === "ListLit") { for (const it of expr.items) collectEdges(it, from, userFns, edges); return; }
  if (expr.kind === "RecordLit") { for (const f of expr.fields) collectEdges(f.value, from, userFns, edges); return; }
  if (expr.kind === "Field") collectEdges(expr.target, from, userFns, edges);
}
function tarjanSCCs(nodes, adj) {
  let index = 0;
  const stack = [], onStack = new Set(), indices = new Map(), low = new Map(), out = [];
  function strong(v) {
    indices.set(v, index); low.set(v, index); index++;
    stack.push(v); onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), indices.get(w)));
    }
    if (low.get(v) === indices.get(v)) {
      const comp = [];
      while (true) {
        const w = stack.pop(); onStack.delete(w); comp.push(w);
        if (w === v) break;
      }
      out.push(comp);
    }
  }
  for (const n of nodes) if (!indices.has(n)) strong(n);
  return out;
}
function maxRecursiveCallsPerInvocation(expr, selfName) {
  if (!expr) return 0;
  if (expr.kind === "Call") {
    const self = expr.callee === selfName ? 1 : 0;
    const argCalls = expr.args.reduce((s, a) => s + maxRecursiveCallsPerInvocation(a, selfName), 0);
    return self + argCalls;
  }
  if (expr.kind === "Block") return expr.lets.reduce((s, l) => s + maxRecursiveCallsPerInvocation(l.value, selfName), 0) + maxRecursiveCallsPerInvocation(expr.result, selfName);
  if (expr.kind === "If") {
    const condCalls = maxRecursiveCallsPerInvocation(expr.cond, selfName);
    const thenCalls = maxRecursiveCallsPerInvocation(expr.thenBlock, selfName);
    const elseCalls = maxRecursiveCallsPerInvocation(expr.elseBlock, selfName);
    return condCalls + Math.max(thenCalls, elseCalls);
  }
  if (expr.kind === "Unary") return maxRecursiveCallsPerInvocation(expr.operand, selfName);
  if (expr.kind === "Binary") return maxRecursiveCallsPerInvocation(expr.left, selfName) + maxRecursiveCallsPerInvocation(expr.right, selfName);
  if (expr.kind === "ListLit") return expr.items.reduce((s, i) => s + maxRecursiveCallsPerInvocation(i, selfName), 0);
  if (expr.kind === "RecordLit") return expr.fields.reduce((s, f) => s + maxRecursiveCallsPerInvocation(f.value, selfName), 0);
  if (expr.kind === "Field") return maxRecursiveCallsPerInvocation(expr.target, selfName);
  return 0;
}

export function check(source, opts = {}) {
  const limits = { ...DEFAULT_LIMITS, ...(opts.limits ?? {}) };
  const parsed = parse(source);
  const diagnostics = [...parsed.diagnostics];
  const err = (code, message, span, extra = {}) => diagnostics.push({ code, message, span, severity: "error", ...extra });
  if (!parsed.program) {
    return { status: "invalid", diagnostics, functions: new Map(), proofs: {}, program: null, limits };
  }
  const program = parsed.program;
  const aliases = program.typeAliases;
  const functions = new Map();
  const signatures = new Map();
  // Signatures and types
  for (const fn of program.functions) {
    if (BUILTINS.has(fn.name)) { err("RESERVED_NAME", `Function name '${fn.name}' is reserved`, fn.span); continue; }
    if (functions.has(fn.name)) { err("DUPLICATE_FN", `Duplicate function '${fn.name}'`, fn.span); continue; }
    const params = fn.params.map((p) => ({ name: p.name, type: resolveType(p.typeExpr, aliases), span: p.span }));
    const returnType = resolveType(fn.returnType, aliases);
    if (params.some((p) => p.type.kind === "hole")) err("UNKNOWN_TYPE", `Unknown parameter type in '${fn.name}'`, fn.span);
    if (returnType.kind === "hole") err("UNKNOWN_TYPE", `Unknown return type in '${fn.name}'`, fn.span);
    const sig = { name: fn.name, params, returnType, decl: fn };
    signatures.set(fn.name, sig);
    functions.set(fn.name, sig);
  }
  const userFnNames = new Set(signatures.keys());
  // Call graph edges and cycles
  const edges = [];
  for (const fn of program.functions) if (signatures.has(fn.name)) collectEdges(fn.body, fn.name, userFnNames, edges);
  const adj = new Map();
  for (const fn of program.functions) adj.set(fn.name, new Set());
  for (const e of edges) adj.get(e.from)?.add(e.to);
  const sccs = tarjanSCCs(program.functions.map((f) => f.name), adj);
  const recursiveNames = new Set();
  const mutualNames = new Set();
  for (const comp of sccs) {
    const selfEdges = edges.filter((e) => e.from === comp[0] && e.to === comp[0]);
    if (comp.length > 1) {
      for (const n of comp) mutualNames.add(n);
      for (const n of comp) err("MUTUAL_RECURSION_FORBIDDEN", `Mutual recursion cycle involving '${n}' is forbidden`, signatures.get(n)?.decl.span ?? { start: 0, end: 0, line: 1, col: 1 });
    } else if (selfEdges.length > 0) {
      recursiveNames.add(comp[0]);
    }
  }

  const proofs = {};
  for (const fn of program.functions) {
    const sig = signatures.get(fn.name);
    if (!sig) continue;
    const isRecursive = recursiveNames.has(fn.name);
    const fnCtx = { name: fn.name, isRecursive, recursiveCalls: [], partialOpsChecked: 0 };
    const baseScope = new Map(sig.params.map((p) => [p.name, p.type]));
    let baseFacts = newFacts();
    for (const p of sig.params) {
      if (p.type.kind === "list") {
        setBound(baseFacts, `len:${p.name}`, { lo: 0, loStrict: false, hi: limits.maxListLength, hiStrict: false });
      }
    }
    // Validate measure annotation and measure term types
    let measureTerms = null;
    if (isRecursive) {
      if (fn.measure === null || fn.measure === undefined) {
        err("RECURSION_MEASURE_REQUIRED", `Recursive function '${fn.name}' requires a 'decreasing <measure>' annotation`, fn.span);
      } else {
        measureTerms = [];
        for (const m of fn.measure) {
          const p = sig.params.find((x) => x.name === m.name);
          if (!p) {
            err("RECURSION_MEASURE_UNKNOWN", `Measure references unknown parameter '${m.name}'`, m.span);
            continue;
          }
          if (m.kind === "len") {
            if (p.type.kind !== "list") err("RECURSION_MEASURE_TYPE", `Measure len(${m.name}) requires a list parameter`, m.span);
            else measureTerms.push({ kind: "len", name: m.name });
          } else {
            if (p.type.kind !== "num") err("RECURSION_MEASURE_TYPE", `Numeric measure '${m.name}' requires a num parameter`, m.span);
            else measureTerms.push({ kind: "param", name: m.name });
          }
        }
        if (measureTerms.length === 0) measureTerms = null;
      }
    }
    const checkBlock = (block, scope, facts) => {
      const local = new Map(scope);
      const localFacts = cloneFacts(facts);
      for (const l of block.lets) {
        const t = checkExpr(l.value, local, localFacts);
        local.set(l.name, t);
      }
      return checkExpr(block.result, local, localFacts);
    };
    const checkExpr = (expr, scope, facts) => {
      if (!expr) return T_HOLE;
      switch (expr.kind) {
        case "NumLit": return T_NUM;
        case "BoolLit": return T_BOOL;
        case "Ident": {
          if (!scope.has(expr.name)) { err("UNDEFINED_IDENTIFIER", `Undefined identifier '${expr.name}'`, expr.span); return T_HOLE; }
          return scope.get(expr.name);
        }
        case "ListLit": {
          if (expr.items.length === 0) return tList({ kind: "never" });
          let elem = checkExpr(expr.items[0], scope, facts);
          for (let i = 1; i < expr.items.length; i++) {
            const t = checkExpr(expr.items[i], scope, facts);
            const u = unifyTypes(elem, t);
            if (!u) err("LIST_ELEMENT_MISMATCH", `List element type mismatch`, expr.items[i].span);
            else elem = u;
          }
          return tList(elem);
        }
        case "RecordLit": {
          const fields = {};
          const seen = new Set();
          for (const f of expr.fields) {
            if (seen.has(f.name)) err("DUPLICATE_FIELD", `Duplicate field '${f.name}'`, f.span);
            seen.add(f.name);
            fields[f.name] = checkExpr(f.value, scope, facts);
          }
          return tRecord(fields);
        }
        case "Field": {
          const tgt = checkExpr(expr.target, scope, facts);
          if (tgt.kind !== "record") { err("NOT_A_RECORD", `Cannot access field '${expr.field}' on ${typeToString(tgt)}`, expr.span); return T_HOLE; }
          if (!(expr.field in tgt.fields)) { err("UNKNOWN_FIELD", `Record has no field '${expr.field}'`, expr.span); return T_HOLE; }
          return tgt.fields[expr.field];
        }
        case "Unary": {
          const t = checkExpr(expr.operand, scope, facts);
          if (expr.op === "-") { if (t.kind !== "num" && t.kind !== "hole") err("TYPE_MISMATCH", `Unary '-' expects num`, expr.span); return T_NUM; }
          if (t.kind !== "bool" && t.kind !== "hole") err("TYPE_MISMATCH", `Unary '!' expects bool`, expr.span);
          return T_BOOL;
        }
        case "Binary": {
          if (expr.op === "&&" || expr.op === "||") {
            for (const side of [expr.left, expr.right]) {
              const t = checkExpr(side, scope, facts);
              if (t.kind !== "bool" && t.kind !== "hole") err("TYPE_MISMATCH", `Operator '${expr.op}' expects bool`, side.span);
            }
            return T_BOOL;
          }
          if (expr.op === "==" || expr.op === "!=") {
            const lt = checkExpr(expr.left, scope, facts); const rt = checkExpr(expr.right, scope, facts);
            if (!unifyTypes(lt, rt)) err("TYPE_MISMATCH", `Cannot compare ${typeToString(lt)} and ${typeToString(rt)}`, expr.span);
            return T_BOOL;
          }
          const lt = checkExpr(expr.left, scope, facts); const rt = checkExpr(expr.right, scope, facts);
          if (lt.kind !== "num" && lt.kind !== "hole") err("TYPE_MISMATCH", `Operator '${expr.op}' expects num`, expr.left.span);
          if (rt.kind !== "num" && rt.kind !== "hole") err("TYPE_MISMATCH", `Operator '${expr.op}' expects num`, expr.right.span);
          if (expr.op === "/" || expr.op === "%") {
            const dz = divisorNonZero(expr.right, facts);
            if (!dz.ok) {
              if (dz.zero) err("TOTALITY_DIVISION_BY_ZERO", `Division/modulo by zero literal in total function`, expr.right.span);
              else err("TOTALITY_DIVISOR_UNPROVEN", `Divisor could be zero; add a non-zero branch guard`, expr.right.span, { suggestions: ["guard denominator > 0 or != 0"] });
              fnCtx.partialOpsChecked++;
            } else fnCtx.partialOpsChecked++;
          }
          return expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" ? T_BOOL : T_NUM;
        }
        case "If": {
          const ct = checkExpr(expr.cond, scope, facts);
          if (ct.kind !== "bool" && ct.kind !== "hole") err("TYPE_MISMATCH", `if condition must be bool`, expr.cond.span);
          const thenFacts = intersectFacts(cloneFacts(facts), factsForCond(expr.cond));
          const elseFacts = intersectFacts(cloneFacts(facts), factsForNeg(expr.cond));
          const tt = checkBlock(expr.thenBlock, scope, thenFacts);
          const et = checkBlock(expr.elseBlock, scope, elseFacts);
          const u = unifyTypes(tt, et);
          if (!u) { err("BRANCH_TYPE_MISMATCH", `if branches have incompatible types ${typeToString(tt)} and ${typeToString(et)}`, expr.span); return tt; }
          return u;
        }
        case "Call": {
          const callee = expr.callee;
          if (BUILTINS.has(callee)) {
            if (callee === "len") {
              if (expr.args.length !== 1) { err("ARITY_MISMATCH", `len expects 1 argument`, expr.span); return T_NUM; }
              const t = checkExpr(expr.args[0], scope, facts);
              if (t.kind !== "list" && t.kind !== "hole") err("TYPE_MISMATCH", `len expects list`, expr.args[0].span);
              return T_NUM;
            }
            if (callee === "at") {
              if (expr.args.length !== 2) { err("ARITY_MISMATCH", `at expects 2 arguments`, expr.span); return T_HOLE; }
              const lt = checkExpr(expr.args[0], scope, facts);
              checkExpr(expr.args[1], scope, facts);
              if (expr.args[1].kind === "NumLit" || expr.args[1].kind === "Unary" || expr.args[1].kind === "Ident") { /* checked below */ }
              if (lt.kind !== "list" && lt.kind !== "hole") err("TYPE_MISMATCH", `at expects list`, expr.args[0].span);
              const p = proveAt(expr.args[0], expr.args[1], facts);
              fnCtx.partialOpsChecked++;
              if (!p.ok) err("TOTALITY_AT_UNGUARDED", `at(...) may be out of bounds: ${p.reason}`, expr.span, { suggestions: ["guard len(list) > index in the enclosing branch"] });
              return lt.kind === "list" ? lt.item : T_HOLE;
            }
            if (callee === "slice") {
              if (expr.args.length !== 3) { err("ARITY_MISMATCH", `slice expects 3 arguments`, expr.span); return T_HOLE; }
              const lt = checkExpr(expr.args[0], scope, facts);
              checkExpr(expr.args[1], scope, facts); checkExpr(expr.args[2], scope, facts);
              if (lt.kind !== "list" && lt.kind !== "hole") err("TYPE_MISMATCH", `slice expects list`, expr.args[0].span);
              const p = proveSlice(expr.args[0], expr.args[1], expr.args[2], facts);
              fnCtx.partialOpsChecked++;
              if (!p.ok) err("TOTALITY_SLICE_UNGUARDED", `slice(...) bounds not proven: ${p.reason}`, expr.span, { suggestions: ["guard len(list) >= slice end"] });
              return lt.kind === "list" ? lt : T_HOLE;
            }
            if (callee === "concat") {
              if (expr.args.length !== 2) { err("ARITY_MISMATCH", `concat expects 2 arguments`, expr.span); return T_HOLE; }
              const a = checkExpr(expr.args[0], scope, facts); const b = checkExpr(expr.args[1], scope, facts);
              if (a.kind !== "list" && a.kind !== "hole") err("TYPE_MISMATCH", `concat expects lists`, expr.args[0].span);
              if (b.kind !== "list" && b.kind !== "hole") err("TYPE_MISMATCH", `concat expects lists`, expr.args[1].span);
              const u = unifyTypes(a, b);
              if (!u) err("TYPE_MISMATCH", `Cannot concat ${typeToString(a)} and ${typeToString(b)}`, expr.span);
              return u ?? a;
            }
            if (callee === "range") {
              if (expr.args.length !== 2) { err("ARITY_MISMATCH", `range expects 2 arguments`, expr.span); return tList(T_NUM); }
              for (const a of expr.args) { const t = checkExpr(a, scope, facts); if (t.kind !== "num" && t.kind !== "hole") err("TYPE_MISMATCH", `range expects num`, a.span); }
              return tList(T_NUM);
            }
            if (callee === "fold" || callee === "scan") {
              if (expr.args.length !== 3) { err("ARITY_MISMATCH", `${callee} expects 3 arguments`, expr.span); return T_HOLE; }
              const lt = checkExpr(expr.args[0], scope, facts);
              const init = checkExpr(expr.args[1], scope, facts);
              const fnArg = expr.args[2];
              if (fnArg.kind !== "Ident") { err("EXPECTED_FN_NAME", `${callee} callback must be a named function`, fnArg.span); return callee === "scan" ? tList(init) : init; }
              if (fnArg.name === fnCtx.name) err("RECURSION_CALLBACK_UNSUPPORTED", `Recursive function '${fnArg.name}' cannot be passed to ${callee}`, fnArg.span);
              const cb = signatures.get(fnArg.name);
              if (!cb) { err("UNKNOWN_FUNCTION", `Unknown callback '${fnArg.name}'`, fnArg.span); return callee === "scan" ? tList(init) : init; }
              if (cb.params.length !== 2) err("FN_ARITY_MISMATCH", `Callback '${fnArg.name}' must take 2 parameters`, fnArg.span);
              if (lt.kind === "list" && cb.params[1] && !isAssignable(lt.item, cb.params[1].type)) err("TYPE_MISMATCH", `Callback element type mismatch`, fnArg.span);
              if (cb.params[0] && !isAssignable(init, cb.params[0].type)) err("TYPE_MISMATCH", `Callback accumulator type mismatch`, expr.args[1].span);
              if (cb.params[0] && !isAssignable(cb.returnType, cb.params[0].type)) err("TYPE_MISMATCH", `Callback return must match accumulator`, fnArg.span);
              return callee === "scan" ? tList(cb.params[0]?.type ?? init) : cb.params[0]?.type ?? init;
            }
            if (callee === "map") {
              if (expr.args.length !== 2) { err("ARITY_MISMATCH", `map expects 2 arguments`, expr.span); return T_HOLE; }
              const lt = checkExpr(expr.args[0], scope, facts);
              const fnArg = expr.args[1];
              if (fnArg.kind !== "Ident") { err("EXPECTED_FN_NAME", `map callback must be a named function`, fnArg.span); return tList(T_HOLE); }
              if (fnArg.name === fnCtx.name) err("RECURSION_CALLBACK_UNSUPPORTED", `Recursive function '${fnArg.name}' cannot be passed to map`, fnArg.span);
              const cb = signatures.get(fnArg.name);
              if (!cb) { err("UNKNOWN_FUNCTION", `Unknown callback '${fnArg.name}'`, fnArg.span); return tList(T_HOLE); }
              if (lt.kind !== "list" && lt.kind !== "hole") err("TYPE_MISMATCH", `map expects list`, expr.args[0].span);
              if (lt.kind === "list" && cb.params[0] && !isAssignable(lt.item, cb.params[0].type)) err("TYPE_MISMATCH", `map callback element mismatch`, fnArg.span);
              return tList(cb.returnType);
            }
            return T_HOLE;
          }
          const target = signatures.get(callee);
          if (!target) {
            err("UNKNOWN_FUNCTION", `Unknown function '${callee}'`, expr.span);
            for (const a of expr.args) checkExpr(a, scope, facts);
            return T_HOLE;
          }
          if (expr.args.length !== target.params.length) {
            err("ARITY_MISMATCH", `Function '${callee}' expects ${target.params.length} arguments, got ${expr.args.length}`, expr.span);
          }
          const argTypes = expr.args.map((a) => checkExpr(a, scope, facts));
          for (let i = 0; i < Math.min(argTypes.length, target.params.length); i++) {
            if (!isAssignable(argTypes[i], target.params[i].type)) err("TYPE_MISMATCH", `Argument ${i + 1} of '${callee}' expected ${typeToString(target.params[i].type)}, found ${typeToString(argTypes[i])}`, expr.args[i].span);
          }
          if (callee === fnCtx.name) fnCtx.recursiveCalls.push({ args: expr.args, facts: cloneFacts(facts), span: expr.span });
          return target.returnType;
        }
      }
      return T_HOLE;
    };

    const bodyType = checkBlock(fn.body, baseScope, baseFacts);
    if (!isAssignable(bodyType, sig.returnType)) {
      err("TYPE_MISMATCH", `Function '${fn.name}' returns ${typeToString(bodyType)}, expected ${typeToString(sig.returnType)}`, fn.body.result?.span ?? fn.span);
    }
    // Recursion termination proof obligations
    let recursionProof = null;
    if (isRecursive && measureTerms) {
      const paramIndex = new Map(sig.params.map((p, i) => [p.name, i]));
      const callProofs = [];
      let terminationOk = true;
      for (const call of fnCtx.recursiveCalls) {
        const callFacts = call.facts;
        let strict = false;
        let failed = null;
        for (const term of measureTerms) {
          const idx = paramIndex.get(term.name);
          const arg = call.args[idx];
          if (term.kind === "param") {
            const key = `id:${term.name}`;
            let rel = "unknown";
            let k = null;
            if (arg?.kind === "Ident" && arg.name === term.name) rel = "eq";
            else if (arg?.kind === "Binary" && arg.op === "-" && arg.left.kind === "Ident" && arg.left.name === term.name) {
              const kval = staticNum(arg.right);
              if (Number.isInteger(kval) && kval >= 1) { rel = "lt"; k = kval; }
            } else if (arg?.kind === "Binary" && arg.op === "+" && arg.left.kind === "Ident" && arg.left.name === term.name) rel = "gt";
            if (rel === "lt") {
              if (!safeUpperBound(callFacts, key)) {
                failed = { code: "RECURSION_MEASURE_DOMAIN_UNPROVEN", message: `Numeric measure '${term.name}' is not guarded to safe-integer domain (<= ${MAX_SAFE_INTEGER}); IEEE-754 n-1 may not decrease for large n`, span: call.span, suggestions: [`add branch guard ${term.name} > ${MAX_SAFE_INTEGER} returning a base value`] };
              } else if (!positiveBound(callFacts, key)) {
                failed = { code: "RECURSION_BASE_MISSING", message: `Recursive call in '${call.span ? fn.name : fn.name}' not bounded to positive ${term.name}; add a base branch guard (e.g. ${term.name} <= 0)`, span: call.span };
              } else {
                strict = true;
                callProofs.push({ param: term.name, relation: "lt", decrease: k, measure: term.kind });
                break;
              }
            } else if (rel === "eq") {
              callProofs.push({ param: term.name, relation: "eq", measure: term.kind });
              continue;
            } else {
              failed = { code: "RECURSION_NOT_DECREASING", message: `Recursive argument for measure '${term.name}' is not a strict structural decrease (${term.name} - k, k >= 1)`, span: call.span };
            }
            if (failed) break;
          } else {
            // list len measure
            const key = `len:${term.name}`;
            let rel = "unknown";
            let decrease = 0;
            if (arg?.kind === "Ident" && arg.name === term.name) rel = "eq";
            else if (arg?.kind === "Call" && arg.callee === "slice" && arg.args.length === 3 && arg.args[0].kind === "Ident" && arg.args[0].name === term.name) {
              const s = staticNum(arg.args[1]);
              const endLen = parseEndLen(arg.args[2]);
              if (Number.isInteger(s) && s >= 0 && endLen && endLen.name === term.name) {
                decrease = s + endLen.offset;
                if (decrease >= 1) rel = "lt";
              }
            }
            if (rel === "lt") {
              if (lowerInt(callFacts, key) >= decrease) {
                strict = true;
                callProofs.push({ param: term.name, relation: "lt", decrease, measure: "len" });
                break;
              }
              failed = { code: "RECURSION_NOT_DECREASING", message: `Branch facts do not prove len(${term.name}) >= ${decrease} for recursive slice decrease`, span: call.span };
            } else if (rel === "eq") {
              callProofs.push({ param: term.name, relation: "eq", measure: "len" });
              continue;
            } else {
              failed = { code: "RECURSION_NOT_DECREASING", message: `Recursive argument for measure len(${term.name}) must be slice(${term.name}, k, len(${term.name})) with k >= 1 or unchanged`, span: call.span };
            }
            if (failed) break;
          }
        }
        if (!failed && !strict) {
          failed = { code: "RECURSION_NOT_DECREASING", message: `Recursive call has no strictly decreasing measure component`, span: call.span };
        }
        if (failed) { terminationOk = false; err(failed.code, failed.message, failed.span, failed.suggestions ? { suggestions: failed.suggestions } : {}); }
      }
      if (fnCtx.recursiveCalls.length === 0 && checkHasTextCall(fn.body, fn.name)) terminationOk = false;
      const branching = maxRecursiveCallsPerInvocation(fn.body, fn.name);
      recursionProof = {
        recursive: true,
        termination: terminationOk ? "proven" : "rejected",
        totality: diagnostics.length === 0 ? "proven_modulo_resource_caps" : "rejected",
        measure: measureTerms.map((m) => (m.kind === "len" ? `len(${m.name})` : m.name)),
        measureKind: measureTerms.length > 1 ? "lexicographic" : measureTerms[0].kind === "len" ? "list-length" : "safe-int-num",
        branchingBound: branching,
        callBoundDescription: branching <= 1 ? "linear: calls <= initial rank + 1" : branching === 2 ? "exponential: calls <= 2^(rank+1) - 1 (or tighter)" : `branching ${branching}: calls <= geometric in rank`,
        callProofs,
        runtimeCaps: { ...limits },
        note: "Termination is logical; fuel/callDepth/allocations/listLength caps remain mandatory and may reject long executions.",
      };
    } else {
      recursionProof = { recursive: false, termination: "bounded_combinators_or_nonrecursive", totality: diagnostics.length === 0 ? "proven_modulo_resource_caps" : "rejected", partialOpsChecked: fnCtx.partialOpsChecked };
    }
    proofs[fn.name] = recursionProof;
  }
  // Dominance/diagnostic finalization
  const status = diagnostics.length > 0 ? "invalid" : "valid";
  return { status, diagnostics, functions, proofs, program, limits };
}
function checkHasTextCall(expr, selfName) {
  // Placeholder: recursive function with measure but no call is allowed as non-recursive annotation.
  return false;
}

// ---------------- Evaluator ----------------
class EvalError extends Error {
  constructor(code, message, span) { super(message); this.code = code; this.span = span; }
}
function deepEqual(a, b) {
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return a === b;
}
function normNum(n) {
  if (!Number.isFinite(n)) throw new EvalError("NON_FINITE_NUMBER", "Non-finite numeric result", undefined);
  return n === 0 ? 0 : n;
}
class Tracker {
  constructor(limits) { this.limits = limits; this.fuelUsed = 0; this.allocationsUsed = 0; this.callDepth = 0; this.maxCallDepthReached = 0; this.recursiveCalls = 0; }
  burn(n = 1, span) { this.fuelUsed += n; if (this.fuelUsed > this.limits.maxFuel) throw new EvalError("FUEL_EXHAUSTED", `Evaluation exceeded maxFuel (${this.limits.maxFuel})`, span); }
  alloc(n = 1, span) { this.allocationsUsed += n; if (this.allocationsUsed > this.limits.maxAllocations) throw new EvalError("ALLOCATION_LIMIT", `Allocations exceeded maxAllocations (${this.limits.maxAllocations})`, span); }
  enterCall(span) { this.callDepth++; if (this.callDepth > this.maxCallDepthReached) this.maxCallDepthReached = this.callDepth; if (this.callDepth > this.limits.maxCallDepth) throw new EvalError("CALL_DEPTH_EXCEEDED", `Call depth exceeded maxCallDepth (${this.limits.maxCallDepth})`, span); }
  leaveCall() { this.callDepth--; }
  metrics() { return { fuelUsed: this.fuelUsed, fuelLimit: this.limits.maxFuel, allocationsUsed: this.allocationsUsed, allocationsLimit: this.limits.maxAllocations, maxCallDepthReached: this.maxCallDepthReached, callDepthLimit: this.limits.maxCallDepth, recursiveCalls: this.recursiveCalls }; }
}

export function evaluate(checked, fnName, args, overrideLimits = {}) {
  if (checked.status !== "valid") return { ok: false, error: { code: "PROGRAM_INVALID", message: "Cannot evaluate invalid program" }, metrics: null };
  const limits = { ...checked.limits, ...overrideLimits };
  const tracker = new Tracker(limits);
  const sig = checked.functions.get(fnName);
  if (!sig) return { ok: false, error: { code: "UNKNOWN_FUNCTION", message: `Unknown function '${fnName}'` }, metrics: tracker.metrics() };
  const callStack = [];
  const recursiveNames = new Set(Object.entries(checked.proofs).filter(([, p]) => p.recursive).map(([n]) => n));
  const evalBlock = (block, env) => {
    const local = new Map(env);
    for (const l of block.lets) local.set(l.name, evalExpr(l.value, local));
    return evalExpr(block.result, local);
  };
  const invoke = (target, argv, span) => {
    tracker.burn(1, span);
    tracker.enterCall(span);
    try {
      if (callStack.includes(target.name)) tracker.recursiveCalls++;
      callStack.push(target.name);
      const env = new Map();
      for (let i = 0; i < target.params.length; i++) env.set(target.params[i].name, argv[i]);
      const res = evalBlock(target.decl.body, env);
      callStack.pop();
      return res;
    } finally {
      tracker.leaveCall();
    }
  };
  const evalExpr = (expr, env) => {
    tracker.burn(1, expr.span);
    switch (expr.kind) {
      case "NumLit": return expr.value;
      case "BoolLit": return expr.value;
      case "Ident": {
        if (!env.has(expr.name)) throw new EvalError("UNDEFINED_IDENTIFIER", `Unbound '${expr.name}'`, expr.span);
        return env.get(expr.name);
      }
      case "ListLit": {
        if (expr.items.length > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", `List exceeds maxListLength (${limits.maxListLength})`, expr.span);
        tracker.alloc(1, expr.span);
        return Object.freeze(expr.items.map((x) => evalExpr(x, env)));
      }
      case "RecordLit": {
        const rec = Object.create(null);
        for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env);
        tracker.alloc(1, expr.span);
        return Object.freeze(rec);
      }
      case "Field": {
        const obj = evalExpr(expr.target, env);
        if (!obj || typeof obj !== "object" || !(expr.field in obj)) throw new EvalError("UNKNOWN_FIELD", `Unknown field '${expr.field}'`, expr.span);
        return obj[expr.field];
      }
      case "Unary": {
        const v = evalExpr(expr.operand, env);
        if (expr.op === "-") return normNum(-v);
        return !v;
      }
      case "Binary": {
        if (expr.op === "&&") { const l = evalExpr(expr.left, env); return l ? evalExpr(expr.right, env) : false; }
        if (expr.op === "||") { const l = evalExpr(expr.left, env); return l ? true : evalExpr(expr.right, env); }
        const l = evalExpr(expr.left, env), r = evalExpr(expr.right, env);
        switch (expr.op) {
          case "+": return normNum(l + r);
          case "-": return normNum(l - r);
          case "*": return normNum(l * r);
          case "/": if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Division by zero", expr.span); return normNum(l / r);
          case "%": if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Modulo by zero", expr.span); return normNum(l % r);
          case "==": return deepEqual(l, r);
          case "!=": return !deepEqual(l, r);
          case "<": return l < r;
          case "<=": return l <= r;
          case ">": return l > r;
          case ">=": return l >= r;
        }
        throw new EvalError("BAD_OPERATOR", expr.op, expr.span);
      }
      case "If":
        return evalExpr(expr.cond, env) ? evalBlock(expr.thenBlock, env) : evalBlock(expr.elseBlock, env);
      case "Call": {
        const name = expr.callee;
        if (name === "len") {
          const v = evalExpr(expr.args[0], env);
          return v.length;
        }
        if (name === "at") {
          const list = evalExpr(expr.args[0], env);
          const idx = evalExpr(expr.args[1], env);
          if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) throw new EvalError("INDEX_OUT_OF_BOUNDS", `Index ${idx} out of bounds (len ${list.length})`, expr.span);
          return list[idx];
        }
        if (name === "slice") {
          const list = evalExpr(expr.args[0], env);
          const s = evalExpr(expr.args[1], env), e = evalExpr(expr.args[2], env);
          if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e < s || e > list.length) throw new EvalError("INDEX_OUT_OF_BOUNDS", `Invalid slice [${s}, ${e}) for list length ${list.length}`, expr.span);
          tracker.burn(Math.max(1, e - s), expr.span); tracker.alloc(1, expr.span);
          return Object.freeze(list.slice(s, e));
        }
        if (name === "concat") {
          const a = evalExpr(expr.args[0], env), b = evalExpr(expr.args[1], env);
          if (a.length + b.length > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", `concat length ${a.length + b.length} exceeds maxListLength (${limits.maxListLength})`, expr.span);
          tracker.burn(Math.max(1, a.length + b.length), expr.span); tracker.alloc(1, expr.span);
          return Object.freeze([...a, ...b]);
        }
        if (name === "range") {
          const s = evalExpr(expr.args[0], env), e = evalExpr(expr.args[1], env);
          if (!Number.isInteger(s) || !Number.isInteger(e)) throw new EvalError("INVALID_ARGUMENT", "range bounds must be integers", expr.span);
          const len = Math.max(0, e - s);
          if (len > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", `range(${s}, ${e}) exceeds maxListLength (${limits.maxListLength})`, expr.span);
          const out = []; for (let i = 0; i < len; i++) { tracker.burn(1, expr.span); out.push(s + i === 0 ? 0 : s + i); }
          tracker.alloc(1, expr.span);
          return Object.freeze(out);
        }
        if (name === "fold" || name === "scan" || name === "map") {
          const list = evalExpr(expr.args[0], env);
          const cbArg = expr.args[name === "map" ? 1 : 2];
          const cb = checked.functions.get(cbArg.name);
          if (!cb) throw new EvalError("UNKNOWN_FUNCTION", `Unknown callback '${cbArg.name}'`, cbArg.span);
          if (name === "map") {
            const out = [];
            for (const item of list) { tracker.burn(1, expr.span); out.push(invoke(cb, [item], expr.span)); if (out.length > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", "map output too long", expr.span); }
            tracker.alloc(1, expr.span); return Object.freeze(out);
          }
          let acc = evalExpr(expr.args[1], env);
          if (name === "scan") {
            const out = [acc];
            for (const item of list) {
              tracker.burn(1, expr.span);
              acc = invoke(cb, [acc, item], expr.span);
              if (out.length + 1 > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", "scan output too long", expr.span);
              out.push(acc);
            }
            tracker.alloc(1, expr.span); return Object.freeze(out);
          }
          for (const item of list) { tracker.burn(1, expr.span); acc = invoke(cb, [acc, item], expr.span); }
          return acc;
        }
        const target = checked.functions.get(name);
        if (!target) throw new EvalError("UNKNOWN_FUNCTION", `Unknown function '${name}'`, expr.span);
        if (expr.args.length !== target.params.length) throw new EvalError("ARITY_MISMATCH", `Function '${name}' expects ${target.params.length} arguments`, expr.span);
        const argv = expr.args.map((a) => evalExpr(a, env));
        return invoke(target, argv, expr.span);
      }
      default: throw new EvalError("BAD_EXPR", `Unknown expression ${expr.kind}`, expr.span);
    }
  };
  try {
    const value = invoke(sig, args, sig.decl.span);
    return { ok: true, value, metrics: tracker.metrics() };
  } catch (e) {
    if (e instanceof EvalError) return { ok: false, error: { code: e.code, message: e.message, span: e.span }, metrics: tracker.metrics() };
    throw e;
  }
}

export function describePrototype() {
  return [
    "Prototype extension rules (research only):",
    "- fn f(...) -> T decreasing n { ... } proves self-recursion by strict numeric decrease with safe-integer branch guard (n <= 9007199254740991) and positive base bound.",
    "- fn f(xs: list<T>, ...) -> R decreasing len(xs) { ... } proves structural list recursion where recursive args are slice(xs, k, len(xs)), k >= 1, under non-empty branch guard.",
    "- Lexicographic tuples decreasing (m, n) are accepted when each recursive call strictly decreases one component and leaves earlier components equal.",
    "- Partial operations at/slice/division/modulo must be discharged by branch bounds; mutual recursion and recursion through combinator callbacks remain forbidden.",
    "- Fuel, maxCallDepth, maxAllocations and maxListLength remain mandatory and independent of termination.",
  ].join("\n");
}
