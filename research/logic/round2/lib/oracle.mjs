// Independent semantic/AST oracle and proposal-policy classifier for SIMON-LOGIC-002.
// No Simon core code is imported here; expectations are derived from the documented grammar,
// arithmetic/precedence rules and independent JS evaluation of generated expression trees.

export const PRECEDENCE = Object.freeze({
  pipe: 0,
  "||": 1,
  "&&": 2,
  "==": 3, "!=": 3,
  "<": 4, "<=": 4, ">": 4, ">=": 4,
  "+": 5, "-": 5, "++": 5,
  "*": 6, "/": 6, "%": 6,
});

export const PROPOSAL_PRECEDENCE = Object.freeze([
  { level: 0, operators: ["|>"], associativity: "left", note: "pipeline; lowest binary precedence" },
  { level: 1, operators: ["||"], associativity: "left", note: "short-circuit bool" },
  { level: 2, operators: ["&&"], associativity: "left", note: "short-circuit bool" },
  { level: 3, operators: ["==", "!="], associativity: "left", note: "structural equality" },
  { level: 4, operators: ["<", "<=", ">", ">="], associativity: "left", note: "numeric comparison" },
  { level: 5, operators: ["@"], associativity: "non-assoc", note: "timed segment = hold(value, duration); parens required for complex boolean left" },
  { level: 6, operators: [".."], associativity: "non-assoc", note: "half-open range = range(start, end)" },
  { level: 7, operators: ["+", "-", "++"], associativity: "left", note: "additive/text concat" },
  { level: 8, operators: ["*", "/", "%"], associativity: "left", note: "multiplicative/remainder" },
  { level: 9, operators: ["unary -", "unary !"], associativity: "prefix", note: "ordinary unary operators" },
  { level: 10, operators: ["call", "field access", "parentheses"], associativity: "postfix", note: "tightest" },
]);

// ---------- Independent value semantics for generated expression trees ----------
export class OracleError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const normNum = (v) => {
  if (!Number.isFinite(v)) throw new OracleError("NON_FINITE_NUMBER", "non-finite result");
  return Object.is(v, -0) ? 0 : v;
};

export const ORACLE_USER_FUNCS = {
  id: { params: ["x"], body: { t: "var", name: "x" } },
  add1: { params: ["x"], body: { t: "bin", op: "+", l: { t: "var", name: "x" }, r: { t: "num", v: 1 } } },
  sq: { params: ["x"], body: { t: "bin", op: "*", l: { t: "var", name: "x" }, r: { t: "var", name: "x" } } },
  sum2: { params: ["a", "b"], body: { t: "bin", op: "+", l: { t: "var", name: "a" }, r: { t: "var", name: "b" } } },
  max2: { params: ["a", "b"], body: { t: "call", name: "max", args: [{ t: "var", name: "a" }, { t: "var", name: "b" }] } },
  notb: { params: ["b"], body: { t: "un", op: "!", x: { t: "var", name: "b" } } },
};

export const ORACLE_BUILTINS = {
  max: (a, b) => { assertNum(a); assertNum(b); return Math.max(a, b); },
  min: (a, b) => { assertNum(a); assertNum(b); return Math.min(a, b); },
  abs: (a) => { assertNum(a); return Math.abs(a); },
  clamp: (x, lo, hi) => { assertNum(x); assertNum(lo); assertNum(hi); if (lo > hi) throw new OracleError("INVALID_CLAMP", "clamp lo > hi"); return Math.min(Math.max(x, lo), hi); },
};
function assertNum(v) { if (!isNum(v)) throw new OracleError("TYPE_MISMATCH", "expected num"); }
function assertBool(v) { if (typeof v !== "boolean") throw new OracleError("TYPE_MISMATCH", "expected bool"); }

export function evalNode(node, env = Object.create(null), depth = 0) {
  if (depth > 100) throw new OracleError("DEPTH", "evaluation depth");
  switch (node.t) {
    case "num": return assertNum(node.v), normNum(node.v);
    case "bool": return node.v === true;
    case "text": return node.v;
    case "var": {
      if (!(node.name in env)) throw new OracleError("UNDEFINED_IDENTIFIER", "undefined " + node.name);
      return env[node.name];
    }
    case "record": {
      const out = Object.create(null);
      for (const [k, v] of Object.entries(node.fields)) out[k] = evalNode(v, env, depth + 1);
      return out;
    }
    case "field": {
      const target = evalNode(node.target, env, depth + 1);
      if (target === null || typeof target !== "object" || !(node.field in target)) throw new OracleError("UNKNOWN_FIELD", "unknown field " + node.field);
      return target[node.field];
    }
    case "list": return node.items.map((x) => evalNode(x, env, depth + 1));
    case "un": {
      const v = evalNode(node.x, env, depth + 1);
      if (node.op === "-") { assertNum(v); return normNum(-v); }
      if (node.op === "!") { assertBool(v); return !v; }
      throw new OracleError("BAD_OP", node.op);
    }
    case "bin": {
      if (node.op === "&&") { const l = evalNode(node.l, env, depth + 1); assertBool(l); if (!l) return false; const r = evalNode(node.r, env, depth + 1); assertBool(r); return r; }
      if (node.op === "||") { const l = evalNode(node.l, env, depth + 1); assertBool(l); if (l) return true; const r = evalNode(node.r, env, depth + 1); assertBool(r); return r; }
      const l = evalNode(node.l, env, depth + 1);
      const r = evalNode(node.r, env, depth + 1);
      switch (node.op) {
        case "+": assertNum(l); assertNum(r); return normNum(l + r);
        case "-": assertNum(l); assertNum(r); return normNum(l - r);
        case "*": assertNum(l); assertNum(r); return normNum(l * r);
        case "/": assertNum(l); assertNum(r); if (r === 0) throw new OracleError("DIVISION_BY_ZERO", "division by zero"); return normNum(l / r);
        case "%": assertNum(l); assertNum(r); if (r === 0) throw new OracleError("DIVISION_BY_ZERO", "mod by zero"); return normNum(l % r);
        case "<": case "<=": case ">": case ">=":
          assertNum(l); assertNum(r);
          return node.op === "<" ? l < r : node.op === "<=" ? l <= r : node.op === ">" ? l > r : l >= r;
        case "==": return deepEqual(l, r);
        case "!=": return !deepEqual(l, r);
        default: throw new OracleError("BAD_OP", node.op);
      }
    }
    case "call": {
      const args = node.args.map((a) => evalNode(a, env, depth + 1));
      if (node.name in ORACLE_USER_FUNCS) {
        const fn = ORACLE_USER_FUNCS[node.name];
        if (args.length !== fn.params.length) throw new OracleError("ARITY_MISMATCH", node.name);
        const e2 = Object.create(null);
        fn.params.forEach((p, i) => { e2[p] = args[i]; });
        return evalNode(fn.body, e2, depth + 1);
      }
      if (node.name in ORACLE_BUILTINS) return ORACLE_BUILTINS[node.name](...args);
      throw new OracleError("UNKNOWN_FUNCTION", node.name);
    }
    case "pipe": {
      const left = evalNode(node.left, env, depth + 1);
      const args = node.target.args.map((a) => evalNode(a, env, depth + 1));
      const callNode = { t: "call", name: node.target.name, args: [{ t: "num", v: 0 }, ...node.target.args] };
      // Evaluate first arg as already-computed left value, not re-evaluated source.
      const fnName = node.target.name;
      if (fnName in ORACLE_USER_FUNCS) {
        const fn = ORACLE_USER_FUNCS[fnName];
        if (1 + args.length !== fn.params.length) throw new OracleError("ARITY_MISMATCH", fnName);
        const e2 = Object.create(null);
        const all = [left, ...args];
        fn.params.forEach((p, i) => { e2[p] = all[i]; });
        return evalNode(fn.body, e2, depth + 1);
      }
      if (fnName in ORACLE_BUILTINS) return ORACLE_BUILTINS[fnName](left, ...args);
      void callNode;
      throw new OracleError("UNKNOWN_FUNCTION", fnName);
    }
    default: throw new OracleError("BAD_NODE", node.t);
  }
}

export function deepEqual(a, b) {
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return a === b;
}

// ---------- Precedence-aware source printer (independent of Simon parser) ----------
const TYPE_PREC = { pipe: 0 };
function exprPrec(node) {
  if (node.t === "bin") return PRECEDENCE[node.op];
  if (node.t === "un") return 7;
  if (node.t === "pipe") return 0;
  if (node.t === "field" || node.t === "call") return 8;
  return 9;
}

export function toSource(node, mode = "minimal") {
  if (mode === "fully") {
    switch (node.t) {
      case "num": return String(node.v);
      case "bool": return node.v ? "true" : "false";
      case "text": return JSON.stringify(node.v);
      case "var": return node.name;
      case "record": return `{ ${Object.entries(node.fields).map(([k, v]) => `${k}: ${toSource(v, "fully")}`).join(", ")} }`;
      case "list": return `[${node.items.map((x) => toSource(x, "fully")).join(", ")}]`;
      case "un": return `${node.op}(${toSource(node.x, "fully")})`;
      case "bin": return `(${toSource(node.l, "fully")} ${node.op} ${toSource(node.r, "fully")})`;
      case "call": return `${node.name}(${node.args.map((a) => toSource(a, "fully")).join(", ")})`;
      case "pipe": return `(${toSource(node.left, "fully")} |> ${node.target.name}(${node.target.args.map((a) => toSource(a, "fully")).join(", ")}))`;
      case "field": return `(${toSource(node.target, "fully")}).${node.field}`;
      default: throw new Error("bad node " + node.t);
    }
  }
  switch (node.t) {
    case "num": return String(node.v);
    case "bool": return node.v ? "true" : "false";
    case "text": return JSON.stringify(node.v);
    case "var": return node.name;
    case "record": return `{ ${Object.entries(node.fields).map(([k, v]) => `${k}: ${toSource(v, "minimal")}`).join(", ")} }`;
    case "list": return `[${node.items.map((x) => toSource(x, "minimal")).join(", ")}]`;
    case "un": {
      const inner = toSource(node.x, "minimal");
      return exprPrec(node.x) < 7 ? `${node.op}(${inner})` : `${node.op}${inner}`;
    }
    case "bin": {
      const p = PRECEDENCE[node.op];
      const l = exprPrec(node.l) < p ? `(${toSource(node.l, "minimal")})` : toSource(node.l, "minimal");
      const rightNeedsParens = exprPrec(node.r) < p || (exprPrec(node.r) === p);
      const r = rightNeedsParens ? `(${toSource(node.r, "minimal")})` : toSource(node.r, "minimal");
      return `${l} ${node.op} ${r}`;
    }
    case "call": return `${node.name}(${node.args.map((a) => toSource(a, "minimal")).join(", ")})`;
    case "pipe": {
      const l = exprPrec(node.left) < 0 ? `(${toSource(node.left, "minimal")})` : toSource(node.left, "minimal");
      return `${l} |> ${node.target.name}(${node.target.args.map((a) => toSource(a, "minimal")).join(", ")})`;
    }
    case "field": {
      const t = exprPrec(node.target) < 8 ? `(${toSource(node.target, "minimal")})` : toSource(node.target, "minimal");
      return `${t}.${node.field}`;
    }
    default: throw new Error("bad node " + node.t);
  }
}

export function preludeSource() {
  return [
    "fn id(x: num) -> num { x }",
    "fn add1(x: num) -> num { x + 1 }",
    "fn sq(x: num) -> num { x * x }",
    "fn sum2(a: num, b: num) -> num { a + b }",
    "fn max2(a: num, b: num) -> num { max(a, b) }",
    "fn notb(b: bool) -> bool { !b }",
  ].join("\n");
}

// ---------- Normalised golden AST (independent schema) ----------
export function normType(t) {
  switch (t.kind) {
    case "NamedType": return t.name;
    case "ListType": return `list<${normType(t.item)}>`;
    case "RecordType": return `{ ${t.fields.map((f) => `${f.name}: ${normType(f.typeExpr)}`).join(", ")} }`;
    default: throw new Error("bad type kind " + t.kind);
  }
}

export function normExpr(e) {
  switch (e.kind) {
    case "NumLit": return { k: "num", v: e.value === 0 ? 0 : e.value };
    case "BoolLit": return { k: "bool", v: e.value };
    case "TextLit": return { k: "text", v: e.value };
    case "UnitLit": return { k: "unit" };
    case "Ident": return { k: "ident", name: e.name };
    case "HoleExpr": return { k: "hole", name: e.name };
    case "ListLit": return { k: "list", items: e.items.map(normExpr) };
    case "RecordLit": return { k: "record", fields: e.fields.map((f) => ({ name: f.name, value: normExpr(f.value), shorthand: f.shorthand === true })) };
    case "RecordUpdateExpr": return { k: "update", base: e.base.name, fields: e.fields.map((f) => ({ name: f.name, value: normExpr(f.value), shorthand: f.shorthand === true })) };
    case "PipeExpr": return { k: "pipe", left: normExpr(e.left), target: normExpr(e.target) };
    case "FieldAccess": return { k: "field", target: normExpr(e.target), field: e.field };
    case "UnaryExpr": return { k: "un", op: e.op, operand: normExpr(e.operand) };
    case "BinaryExpr": return { k: "bin", op: e.op, left: normExpr(e.left), right: normExpr(e.right) };
    case "IfExpr": return { k: "if", cond: normExpr(e.cond), then: normBlock(e.thenBranch), else: normBlock(e.elseBranch) };
    case "CallExpr": return { k: "call", callee: e.callee, args: e.args.map(normExpr) };
    case "CapCallExpr": return { k: "cap", capability: e.capability, args: e.args.map(normExpr) };
    default: throw new Error("bad expr kind " + e.kind);
  }
}
export function normBlock(b) {
  return { lets: b.lets.map((l) => ({ name: l.name, value: normExpr(l.value) })), result: normExpr(b.result) };
}
export function normProgram(p) {
  return {
    typeAliases: p.typeAliases.map((t) => ({ name: t.name, type: normType(t.typeExpr) })),
    functions: p.functions.map((f) => ({ name: f.name, params: f.params.map((x) => ({ name: x.name, type: normType(x.typeExpr) })), returnType: normType(f.returnType), body: normBlock(f.body) })),
    handlers: p.handlers.map((h) => ({ event: h.event, params: h.params.map((x) => ({ name: x.name, type: normType(x.typeExpr) })), returnType: normType(h.returnType), body: normBlock(h.body) })),
  };
}

// ---------- Proposal-only reference semantics (not a parser) ----------
export function gcd(a, b) { let x = Math.abs(a), y = Math.abs(b); while (y !== 0) { const t = x % y; x = y; y = t; } return x === 0 ? 1 : x; }

export function refRat(n, d) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) throw new OracleError("SAFE_INTEGER_OVERFLOW", "rational components must be safe integers");
  if (d === 0) throw new OracleError("DIVISION_BY_ZERO", "rational denominator cannot be zero");
  const sign = d < 0 ? -1 : 1;
  const g = gcd(n * sign, Math.abs(d));
  const nn = (n * sign) / g, dd = Math.abs(d) / g;
  if (!Number.isSafeInteger(nn) || !Number.isSafeInteger(dd)) throw new OracleError("SAFE_INTEGER_OVERFLOW", "normalised rational overflow");
  return { n: nn === 0 ? 0 : nn, d: dd };
}

export function refHold(value, duration) {
  if (!duration || typeof duration !== "object" || !Number.isSafeInteger(duration.n) || !Number.isSafeInteger(duration.d) || duration.d <= 0) {
    throw new OracleError("INVALID_RATIONAL", "duration must be a canonical rational { n, d }");
  }
  if (duration.d !== 1 && gcd(duration.n, duration.d) !== 1) throw new OracleError("INVALID_RATIONAL", "duration rational must be canonical");
  if (duration.n <= 0) throw new OracleError("NON_POSITIVE_DURATION", "segment duration must be strictly positive");
  return { value, duration: { n: duration.n, d: duration.d } };
}

// Parse only the exact rational-literal shape from a source snippet; policy tool, not parser.
export function parseRationalLiteral(text) {
  const m = /^(\d+)\/(\d+)r$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]), d = Number(m[2]);
  return refRat(n, d);
}

// Focused classifier for the new proposal lexemes only. It does not parse Simon expressions;
// it checks lexical/ambiguity rules and returns proposed diagnostic codes for malformed pairs.
export function classifyProposal(src, expected) {
  const features = [];
  if (/fn\s+[A-Za-z_]\w*\s*\([^)]*\)\s*->[^{=]+=/m.test(src)) features.push("expression_body");
  if (src.includes("..")) features.push("range");
  if (/\d+\/\d+r\b/.test(src)) features.push("rational_literal");
  if (src.includes("@")) features.push("timed_at");
  if (/\brat\s*\(/.test(src) || /\bhold\s*\(/.test(src)) features.push("explicit_constructor");

  // 0. Expression-body continuation policy (only detects the lexical boundaries, not expressions).
  if (features.includes("expression_body")) {
    const declRe = /fn\s+[A-Za-z_]\w*\s*\([^)]*\)\s*->[^=\n]+=/g;
    let m;
    while ((m = declRe.exec(src)) !== null) {
      const after = src.slice(declRe.lastIndex);
      const lines = after.split(/\r?\n/);
      const laterNonEmpty = lines.slice(1).some((l) => l.trim() && !l.trim().startsWith("//"));
      if (lines[0].trim() === "" && !laterNonEmpty) return { ok: false, code: "EXPR_BODY_EMPTY", features };
      if (lines[0].trim() !== "") {
        for (let i = 1; i < lines.length; i++) {
          const cur = lines[i].trim();
          if (!cur) continue;
          if (/^(?:fn|on|type)\b/.test(cur)) break;
          const prev = (lines[i - 1] ?? "").trim();
          const prevEndsOp = /(?:\|>|&&|\|\||==|!=|<=|>=|[+\-*\/%<>@=]|\.\.|,|\()$/.test(prev);
          if (/^\|>/.test(cur)) continue;
          if (/^[+\-*\/%<>=&]/.test(cur) && !prevEndsOp) return { ok: false, code: "EXPR_BODY_CONTINUATION_BEFORE_OPERATOR", features };
        }
      }
    }
  }

  // 1. Rational literal and explicit rat checks.
  if (/\b\d+\/\d+rr\b/.test(src) || /\d+\.\d+\s*r\b/.test(src) || /\d+\/\d+\.\d+r\b/.test(src) || /\d+\s*\/\s+\d+r\b/.test(src) || /\d\s+\/\s*\d+r\b/.test(src)) {
    return { ok: false, code: "MALFORMED_RATIONAL", features };
  }
  if (/-\s*\d+\/\d+r\b/.test(src)) return { ok: false, code: "UNARY_RATIONAL_UNSUPPORTED", fix: "use rat(-n,d)", features };
  const ratCallRe = /rat\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g;
  let ratM;
  while ((ratM = ratCallRe.exec(src)) !== null) {
    const a = Number(ratM[1]), b = Number(ratM[2]);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return { ok: false, code: "SAFE_INTEGER_OVERFLOW", features };
    if (b === 0) return { ok: false, code: "INVALID_RATIONAL", features };
  }
  if (/\b\d+\/0r\b/.test(src)) return { ok: false, code: "INVALID_RATIONAL", features };
  const ratLitRe = /\b(\d+)\/(\d+)r\b/g;
  let litM;
  while ((litM = ratLitRe.exec(src)) !== null) {
    if (!Number.isSafeInteger(Number(litM[1])) || !Number.isSafeInteger(Number(litM[2]))) return { ok: false, code: "SAFE_INTEGER_OVERFLOW", features };
  }

  // 2. Range non-associativity and bounds.
  if (/\.\.\./.test(src)) return { ok: false, code: "MALFORMED_RANGE", features };
  if ((src.match(/\.\./g) ?? []).length > 1) return { ok: false, code: "CHAINED_RANGE", features };
  if (src.includes("..")) {
    const rm = /(\d+)\s*\.\.\s*(\d+)/.exec(src);
    if (!rm) return { ok: false, code: "MALFORMED_RANGE", features };
    if (!Number.isSafeInteger(Number(rm[1])) || !Number.isSafeInteger(Number(rm[2]))) return { ok: false, code: "UNSAFE_RANGE_BOUND", features };
  }

  // 3. Timing non-associativity, duration validation, boolean-left parenthesisation.
  // Multiple @ values separated by comma/brackets (a list of timed segments) are allowed;
  // only @ nested in one expression without a delimiter is chained.
  if (/@[^,\[\]\n}]*@/.test(src)) return { ok: false, code: "CHAINED_TIMING", features };
  if (/@\s*(?:[,)\]};\r\n]|$)/.test(src)) return { ok: false, code: "MALFORMED_TIMED", features };
  if (/@\s*0\/\d+r\b/.test(src)) return { ok: false, code: "NON_POSITIVE_DURATION", features };
  const durRatRe = /@\s*rat\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g;
  let durM;
  while ((durM = durRatRe.exec(src)) !== null) {
    const r = refRat(Number(durM[1]), Number(durM[2]));
    if (r.n <= 0) return { ok: false, code: "NON_POSITIVE_DURATION", features };
  }
  if (/@\s*(?:\d+\.\d+|\d+(?!\s*\/\s*\d+r)\b)/.test(src)) {
    return { ok: false, code: "NUM_DURATION", fix: "use an exact rational duration, e.g. 1/4r or rat(1,4)", features };
  }
  const atPos = src.indexOf("@");
  if (atPos >= 0) {
    const lineStart = src.lastIndexOf("\n", atPos) + 1;
    let leftOfAt = src.slice(lineStart, atPos);
    const braceIdx = leftOfAt.lastIndexOf("{");
    if (braceIdx >= 0) leftOfAt = leftOfAt.slice(braceIdx + 1);
    leftOfAt = leftOfAt.replace(/->/g, "  ");
    const hasComparator = /(?:==|!=|<=|>=|<|>)/.test(leftOfAt);
    const parenthesisedLeft = /\(\s*[^()]*\)\s*$/.test(leftOfAt.trim());
    if (hasComparator && !parenthesisedLeft) return { ok: false, code: "TIMED_BOOLEAN_REQUIRES_PARENS", features };
  }

  // 4. Consistency guard: an expected malformed fixture must be classified by policy.
  if (expected?.category === "error" && expected.code) {
    return { ok: false, code: "UNCLASSIFIED_MALFORMED", features };
  }
  return { ok: true, code: null, features };
}
