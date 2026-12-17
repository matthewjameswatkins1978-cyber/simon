// P1: one compact core IR + alpha-canonical hash-consed form for two surface syntaxes.
// Measures: lowering equivalence, canonical hashing, DAG sharing, structural patch locality.
import { sha256, canonJSON, textStats } from "./lib.mjs";

// ---------- AST constructors ----------
const lit = (t, v) => ({ k: "lit", t, v });
const vr = (name) => ({ k: "var", name });
const fn = (params, body) => ({ k: "fn", params, body });
const app = (callee, args) => ({ k: "app", callee, args });
const let_ = (name, value, body) => ({ k: "let", name, value, body });
const iff = (c, t, e) => ({ k: "if", cond: c, then: t, else: e });
const list = (items) => ({ k: "list", items });
const rec = (fields) => ({ k: "rec", fields: fields.map(([key, value]) => ({ key, value })) });
const hole = (name) => ({ k: "hole", name });
const cap = (c, op, args) => ({ k: "cap", cap: c, op, args });

// ---------- S-expression reader ----------
function parseSexpr(src) {
  let i = 0;
  const n = src.length;
  const tok = () => {
    while (i < n && /\s/.test(src[i])) i++;
    if (src[i] === "(" || src[i] === ")" || src[i] === "[" || src[i] === "]") return src[i++];
    if (src[i] === '"') {
      let s = '"'; i++;
      while (i < n && src[i] !== '"') { s += src[i++]; }
      if (src[i] !== '"') throw new Error("unterminated string");
      s += src[i++];
      return s;
    }
    let s = "";
    while (i < n && !/[\s()\[\]]/.test(src[i])) s += src[i++];
    if (!s) throw new Error("unexpected token at " + i);
    return s;
  };
  const read = (tokens, pos) => {
    const t = tokens[pos];
    if (t === undefined) throw new Error("unexpected EOF");
    if (t === "(") {
      const out = [];
      pos++;
      while (tokens[pos] !== ")") {
        if (pos >= tokens.length) throw new Error("unclosed (");
        const [x, p2] = read(tokens, pos);
        out.push(x);
        pos = p2;
      }
      return [out, pos + 1];
    }
    if (t === "[") {
      const out = [];
      pos++;
      while (tokens[pos] !== "]") {
        if (pos >= tokens.length) throw new Error("unclosed [");
        const [x, p2] = read(tokens, pos);
        out.push(x);
        pos = p2;
      }
      return [{ tag: "list", items: out }, pos + 1];
    }
    return [t, pos + 1];
  };
  const tokens = [];
  while (true) {
    while (i < n && /\s/.test(src[i])) i++;
    if (i >= n) break;
    tokens.push(tok());
  }
  const [tree, end] = read(tokens, 0);
  if (end !== tokens.length) throw new Error("trailing tokens");
  return tree;
}

function sexprToAst(x) {
  if (typeof x === "string") {
    if (x.startsWith('"')) return lit("text", JSON.parse(x));
    if (x === "true" || x === "false") return lit("bool", x === "true");
    if (/^-?\d+(\.\d+)?$/.test(x)) return lit("num", Number(x));
    if (x.startsWith("?")) return hole(x.slice(1));
    return vr(x);
  }
  if (x && x.tag === "list") return list(x.items.map(sexprToAst));
  if (!Array.isArray(x) || x.length === 0) throw new Error("bad s-expr");
  const [head, ...rest] = x;
  switch (head) {
    case "let": return let_(rest[0], sexprToAst(rest[1]), sexprToAst(rest[2]));
    case "fn": return fn(rest[0], sexprToAst(rest[1]));
    case "if": return iff(sexprToAst(rest[0]), sexprToAst(rest[1]), sexprToAst(rest[2]));
    case "rec": return rec(rest.map(([k, v]) => [k, sexprToAst(v)]));
    case "?": return hole(rest[0]);
    default: {
      const callee = sexprToAst(head);
      const args = rest.map(sexprToAst);
      if (callee.k === "var" && callee.name.includes(".")) {
        const [c, op] = callee.name.split(".");
        return cap(c, op, args);
      }
      return app(callee, args);
    }
  }
}

// ---------- Readable surface parser (expression subset) ----------
function parseReadable(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (/[A-Za-z_?]/.test(c)) {
      let s = "";
      while (i < n && /[A-Za-z0-9_?.]/.test(src[i])) s += src[i++];
      tokens.push({ t: "id", v: s });
      continue;
    }
    if (/[0-9]/.test(c)) {
      let s = "";
      while (i < n && /[0-9.]/.test(src[i])) s += src[i++];
      tokens.push({ t: "num", v: Number(s) });
      continue;
    }
    if (c === '"') {
      let s = "";
      i++;
      while (i < n && src[i] !== '"') { s += src[i++]; }
      if (src[i] !== '"') throw new Error("unterminated string");
      i++;
      tokens.push({ t: "str", v: s });
      continue;
    }
    if ("(){}[],;:=+-*/".includes(c)) {
      const two = c + src[i + 1];
      if (two === "==" || two === "=>") { tokens.push({ t: two, v: two }); i += 2; continue; }
      tokens.push({ t: c, v: c }); i++; continue;
    }
    throw new Error("bad char " + c);
  }
  let p = 0;
  const peek = (t) => tokens[p] && (t === undefined || tokens[p].t === t);
  const eat = (t) => {
    if (!peek(t)) throw new Error(`expected ${t} at token ${p}: ${JSON.stringify(tokens[p])}`);
    return tokens[p++];
  };
  const ident = (t) => {
    const x = eat(t || "id");
    return x.v;
  };
  const keyword = (word) => {
    if (!peek("id") || tokens[p].v !== word) throw new Error(`expected ${word} at token ${p}`);
    p++;
  };
  const atKeyword = (word) => peek("id") && tokens[p].v === word;
  const parseExpr = () => parseAdd();
  const parseAdd = () => {
    let left = parseMul();
    while (peek("+") || peek("-")) {
      const op = eat().t;
      left = app(vr(op), [left, parseMul()]);
    }
    return left;
  };
  const parseMul = () => {
    let left = parseUnary();
    while (peek("*") || peek("/")) {
      const op = eat().t;
      left = app(vr(op), [left, parseUnary()]);
    }
    return left;
  };
  const parseUnary = () => {
    if (peek("-")) { eat("-"); return app(vr("neg"), [parseUnary()]); }
    let left = parseAtom();
    while (peek("(")) {
      eat("(");
      const args = [];
      if (!peek(")")) {
        args.push(parseExpr());
        while (peek(",")) { eat(","); args.push(parseExpr()); }
      }
      eat(")");
      left = app(left, args);
    }
    return left;
  };
  const parseAtom = () => {
    if (peek("num")) return lit("num", eat("num").v);
    if (peek("str")) return lit("text", eat("str").v);
    if (peek("(")) {
      eat("(");
      const e = parseExpr();
      eat(")");
      return e;
    }
    if (peek("[")) {
      eat("[");
      const items = [];
      if (!peek("]")) {
        items.push(parseExpr());
        while (peek(",")) { eat(","); items.push(parseExpr()); }
      }
      eat("]");
      return list(items);
    }
    if (peek("{")) {
      eat("{");
      const fields = [];
      if (!peek("}")) {
        const key = ident();
        eat(":");
        fields.push([key, parseExpr()]);
        while (peek(",")) { eat(","); const k = ident(); eat(":"); fields.push([k, parseExpr()]); }
      }
      eat("}");
      return rec(fields);
    }
    if (peek("id")) {
      const name = ident();
      if (name === "true" || name === "false") return lit("bool", name === "true");
      if (name === "if") {
        const c = parseExpr(); keyword("then"); const t = parseExpr(); keyword("else"); const e = parseExpr();
        return iff(c, t, e);
      }
      if (name === "let") {
        const x = ident(); eat("="); const v = parseExpr();
        if (atKeyword("in")) { keyword("in"); } else { eat(";"); }
        const b = parseExpr();
        return let_(x, v, b);
      }
      if (name === "fn") {
        eat("(");
        const params = [];
        if (!peek(")")) {
          params.push(ident());
          while (peek(",")) { eat(","); params.push(ident()); }
        }
        eat(")");
        eat("=>");
        return fn(params, parseExpr());
      }
      if (name.startsWith("?")) return hole(name.slice(1));
      if (name.includes(".")) {
        const [c, op] = name.split(".");
        if (peek("(")) {
          eat("(");
          const args = [];
          if (!peek(")")) {
            args.push(parseExpr());
            while (peek(",")) { eat(","); args.push(parseExpr()); }
          }
          eat(")");
          return cap(c, op, args);
        }
      }
      return vr(name);
    }
    throw new Error("unexpected token " + JSON.stringify(tokens[p]));
  };
  const ast = parseExpr();
  if (p !== tokens.length) throw new Error("trailing readable tokens");
  return ast;
}

// ---------- Canonicalization (alpha via de Bruijn indices) ----------
function canonicalize(ast, bound = []) {
  switch (ast.k) {
    case "lit": {
      let v = ast.v;
      if (ast.t === "num") {
        if (!Number.isFinite(v)) throw new Error("non-finite number");
        if (Object.is(v, -0)) v = 0;
      }
      return { k: "lit", t: ast.t, v };
    }
    case "var": {
      const idx = bound.lastIndexOf(ast.name);
      return idx === -1 ? { k: "fvar", name: ast.name } : { k: "bvar", i: bound.length - 1 - idx };
    }
    case "fn": {
      const next = [...bound, ...ast.params];
      return { k: "fn", arity: ast.params.length, body: canonicalize(ast.body, next) };
    }
    case "app":
      return { k: "app", callee: canonicalize(ast.callee, bound), args: ast.args.map((a) => canonicalize(a, bound)) };
    case "let":
      return { k: "let", value: canonicalize(ast.value, bound), body: canonicalize(ast.body, [...bound, ast.name]) };
    case "if":
      return { k: "if", cond: canonicalize(ast.cond, bound), then: canonicalize(ast.then, bound), else: canonicalize(ast.else, bound) };
    case "list":
      return { k: "list", items: ast.items.map((x) => canonicalize(x, bound)) };
    case "rec": {
      const seen = new Set();
      for (const f of ast.fields) {
        if (seen.has(f.key)) throw new Error("duplicate record key " + f.key);
        seen.add(f.key);
      }
      const sorted = [...ast.fields].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      return { k: "rec", fields: sorted.map((f) => ({ key: f.key, value: canonicalize(f.value, bound) })) };
    }
    case "hole":
      return { k: "hole", name: ast.name };
    case "cap":
      return { k: "cap", cap: ast.cap, op: ast.op, args: ast.args.map((a) => canonicalize(a, bound)) };
    default:
      throw new Error("unknown AST kind " + ast.k);
  }
}

// Hash-cons each canonical node by structural content hash.
class Interner {
  constructor() { this.byHash = new Map(); this.occurrences = 0; this.unique = 0; }
  intern(node) {
    this.occurrences++;
    switch (node.k) {
      case "lit": case "fvar": case "bvar": case "hole": case "var":
        return this.node(sha256(canonJSON(node)), node);
      case "fn": {
        const b = this.intern(node.body);
        return this.node(sha256("fn:" + node.arity + ":" + b.hash), { k: "fn", arity: node.arity, body: b.hash });
      }
      case "app": {
        const c = this.intern(node.callee);
        const as = node.args.map((a) => this.intern(a));
        return this.node(sha256("app:" + c.hash + ":" + as.map((a) => a.hash).join(",")), { k: "app", callee: c.hash, args: as.map((a) => a.hash) });
      }
      case "let": {
        const v = this.intern(node.value);
        const b = this.intern(node.body);
        return this.node(sha256("let:" + v.hash + ":" + b.hash), { k: "let", value: v.hash, body: b.hash });
      }
      case "if": {
        const c = this.intern(node.cond), t = this.intern(node.then), e = this.intern(node.else);
        return this.node(sha256("if:" + c.hash + ":" + t.hash + ":" + e.hash), { k: "if", cond: c.hash, then: t.hash, else: e.hash });
      }
      case "list": {
        const xs = node.items.map((x) => this.intern(x));
        return this.node(sha256("list:" + xs.map((x) => x.hash).join(",")), { k: "list", items: xs.map((x) => x.hash) });
      }
      case "rec": {
        const fs = node.fields.map((f) => ({ key: f.key, value: this.intern(f.value) }));
        return this.node(sha256("rec:" + fs.map((f) => f.key + "=" + f.value.hash).join(",")), { k: "rec", fields: fs.map((f) => ({ key: f.key, value: f.value.hash })) });
      }
      case "cap": {
        const as = node.args.map((a) => this.intern(a));
        return this.node(sha256("cap:" + node.cap + "." + node.op + ":" + as.map((a) => a.hash).join(",")), { k: "cap", cap: node.cap, op: node.op, args: as.map((a) => a.hash) });
      }
      default:
        throw new Error("intern unknown " + node.k);
    }
  }
  node(hash, node) {
    const existing = this.byHash.get(hash);
    if (existing) return existing;
    const entry = { hash, node };
    this.byHash.set(hash, entry);
    this.unique++;
    return entry;
  }
}

function internCanonical(canon) {
  const interner = new Interner();
  const root = interner.intern(canon);
  return { root, interner };
}

export function hashAst(ast) {
  const canon = canonicalize(ast);
  const { root, interner } = internCanonical(canon);
  return {
    canon,
    hash: root.hash,
    occurrences: interner.occurrences,
    unique: interner.unique,
    canonJson: canonJSON(canon),
  };
}

// Structural patch on canonical AST. Path steps: property name or numeric index.
export function patchCanonical(root, path, replacement) {
  const clone = (node) => {
    if (Array.isArray(node)) return node.map(clone);
    if (node && typeof node === "object") {
      const o = {};
      for (const k of Object.keys(node)) o[k] = clone(node[k]);
      return o;
    }
    return node;
  };
  const copy = clone(root);
  let parent = null, key = null, cur = copy;
  for (const step of path) {
    parent = cur; key = step;
    cur = cur[step];
    if (cur === undefined) throw new Error("bad patch path at " + step);
  }
  if (parent === null) return { tree: replacement, nodesChanged: 1, depth: 0 };
  parent[key] = clone(replacement);
  const { root: r2, interner } = internCanonical(copy);
  return { tree: copy, hash: r2.hash, nodesChanged: path.length + 1, depth: path.length, totalOccurrences: interner.occurrences, uniqueNodes: interner.unique };
}

// ---------- Fixtures ----------
const fixtures = [
  { name: "alpha-let", a: `(let x 1 (+ x 2))`, b: `let y = 1 in y + 2`, equal: true },
  { name: "alpha-fn", a: `(fn (a b) (+ a b))`, b: `fn(x, y) => x + y`, equal: true },
  { name: "shadowing-alpha", a: `(fn (x) (fn (y) (+ x y)))`, b: `fn(a) => fn(b) => a + b`, equal: true },
  { name: "shadowing-reordered", a: `(fn (x) (fn (y) (+ x y)))`, b: `fn(a) => fn(b) => b + a`, equal: false },
  { name: "record-field-order", a: `(rec (a 1) (b (+ 2 3)))`, b: `{ b: 2 + 3, a: 1 }`, equal: true },
  { name: "nested-record-and-action", a: `(let r (rec) (turtle.turn (rec (deg 170))))`, b: `let r = {} in turtle.turn({ deg: 170 })`, equal: true },
  { name: "hole-name-identity", a: `(+ ?h 1)`, b: `?other + 1`, equal: false },
  { name: "typed-hole-same", a: `(+ ?h 1)`, b: `?h + 1`, equal: true },
];

const sharingPrograms = [
  { name: "turtle-star-step", src: `(let step (fn (i) (turtle.turn (rec (deg 170)))) (let star (fn (n) (map step (range n))) (star 36)))` },
  { name: "music-pattern", src: `(let notes (fn (n) (map (fn (i) (music.note (rec (pitch (+ 60 (mod i 12))) (vel 0.8)))) (range n))) (let play (fn (ns) (concat ns (reverse ns))) (play (notes 8))))` },
  { name: "repeated-subexpr", src: `(let x (fn (a) (+ (* a a) (* a a))) (x 7))` },
];

const findPath = (node, target) => {
  if (!node || typeof node !== "object") return null;
  if (node.k === "lit" && node.v === target) return [];
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const p = findPath(node[i], target);
      if (p) return [i, ...p];
    }
    return null;
  }
  for (const key of Object.keys(node)) {
    const p = findPath(node[key], target);
    if (p) return [key, ...p];
  }
  return null;
};

export function run() {
  const equivalences = [];
  for (const f of fixtures) {
    const astA = sexprToAst(parseSexpr(f.a));
    const astB = parseReadable(f.b);
    const hA = hashAst(astA);
    const hB = hashAst(astB);
    equivalences.push({
      name: f.name,
      expectedEqual: f.equal,
      equal: hA.hash === hB.hash,
      hashA: hA.hash.slice(0, 12),
      hashB: hB.hash.slice(0, 12),
      ok: (hA.hash === hB.hash) === f.equal,
    });
  }

  const sharing = [];
  for (const p of sharingPrograms) {
    const ast = sexprToAst(parseSexpr(p.src));
    const h = hashAst(ast);
    sharing.push({
      name: p.name,
      occurrences: h.occurrences,
      uniqueNodes: h.unique,
      sharingRatio: Number((1 - h.unique / h.occurrences).toFixed(3)),
      hash: h.hash.slice(0, 12),
    });
  }

  // Patch locality: patch the same leaf (999) in ASTs of growing depth.
  const patch = [];
  for (const depth of [2, 6, 12]) {
    let expr = `(let x0 1`;
    for (let i = 1; i <= depth; i++) expr += ` (let x${i} (+ x${i - 1} 1)`;
    expr += ` (+ x${depth} 999)`;
    for (let i = 0; i <= depth; i++) expr += `)`;
    const ast = sexprToAst(parseSexpr(expr));
    const h0 = hashAst(ast);
    const canonPath = findPath(h0.canon, 999);
    const res = patchCanonical(h0.canon, canonPath, lit("num", 1000));
    patch.push({
      depth,
      nodesTotal: h0.occurrences,
      uniqueBefore: h0.unique,
      pathLength: canonPath.length,
      nodesChanged: res.nodesChanged,
      changedFractionOfOccurrences: Number((res.nodesChanged / h0.occurrences).toFixed(3)),
      hashChanged: res.hash !== h0.hash,
    });
  }

  // Patch locality in a wide tree: path and changed-node count should not grow with width.
  const patchWide = [];
  for (const width of [8, 64, 256]) {
    const idx = Math.floor(width / 2);
    const items = Array.from({ length: width }, (_, i) => lit("num", i === idx ? 999 : i));
    const ast = list(items);
    const h0 = hashAst(ast);
    const res = patchCanonical(h0.canon, ["items", idx], lit("num", 1000));
    patchWide.push({
      width,
      nodesTotal: h0.occurrences,
      pathLength: 2,
      nodesChanged: res.nodesChanged,
      changedFractionOfOccurrences: Number((res.nodesChanged / h0.occurrences).toFixed(4)),
      hashChanged: res.hash !== h0.hash,
    });
  }

  const surfaces = fixtures
    .filter((f) => f.equal && f.name !== "typed-hole-same")
    .map((f) => ({ name: f.name, sexprBytes: textStats(f.a).bytes, readableBytes: textStats(f.b).bytes }));

  return {
    prototype: "canonical",
    equivalences,
    allEquivalenceChecksPassed: equivalences.every((e) => e.ok),
    sharing,
    patch,
    patchWide,
    surfaces,
  };
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
