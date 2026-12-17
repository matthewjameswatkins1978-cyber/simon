// SIMON-MATH-003: pure field expression trees. Zero dependencies, no eval/Function.
// A field is an immutable plain-data tree (frozen arrays, JSON-serialisable):
//   scalar field: R^n -> R      vector field: R^n -> R^2 | R^3
// Deliberately NOT a symbolic engine: no simplification, no rewriting, no algebra
// beyond evaluation, structural validation, compilation and forward-dual gradient.
// Bounds are part of the representation: depth, node count, coordinate range,
// finite constants and per-evaluation fuel are all checked, never assumed.

export class FieldError extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.code = code; }
}
const fail = (code, msg) => { throw new FieldError(code, msg); };

export const LIMITS = Object.freeze({ maxDepth: 48, maxNodes: 512, maxInputDim: 4, maxFuel: 100_000 });

const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const node = (op, ...rest) => Object.freeze([op, ...rest]);

// ---- Constructors (validate leaves eagerly; structural checks in validate()) ----
export const C = (v) => { if (!isFin(v)) fail("NON_FINITE_CONST", `constant ${v}`); return node("const", v); };
export const X = (i) => { if (!Number.isInteger(i) || i < 0) fail("BAD_COORD", `coord ${i}`); return node("coord", i); };
export const add = (a, b) => node("add", a, b);
export const sub = (a, b) => node("sub", a, b);
export const mul = (a, b) => node("mul", a, b);
/** Plain division. Zero/near-zero denominators surface as NON_FINITE at eval, never silent Inf. */
export const div = (a, b) => node("div", a, b);
export const neg = (a) => node("neg", a);
export const abs = (a) => node("abs", a);
export const sin = (a) => node("sin", a);
export const cos = (a) => node("cos", a);
export const exp = (a) => node("exp", a);
/** sqrt: negative argument is a DOMAIN error at eval (never NaN). */
export const sqrt = (a) => node("sqrt", a);
export const min = (a, b) => node("min", a, b);
export const max = (a, b) => node("max", a, b);
export const clamp = (a, lo, hi) => {
  if (!isFin(lo) || !isFin(hi) || lo > hi) fail("BAD_CLAMP", `clamp(${lo},${hi})`);
  return node("clamp", a, lo, hi);
};
/** Polynomial smooth-min (Quilez). k is a finite positive constant, baked in — no per-eval division by a field. */
export const smin = (a, b, k) => {
  if (!isFin(k) || k <= 0) fail("BAD_SMIN", `k=${k}`);
  return node("smin", a, b, k);
};
export const vec = (...comps) => {
  if (comps.length !== 2 && comps.length !== 3) fail("BAD_VEC", `vec arity ${comps.length}`);
  return node("vec", ...comps);
};
export const vconst = (arr) => {
  if (!Array.isArray(arr) || (arr.length !== 2 && arr.length !== 3) || !arr.every(isFin)) fail("BAD_VEC", "vconst needs 2-3 finite numbers");
  return node("vconst", Object.freeze([...arr]));
};
export const vadd = (a, b) => node("vadd", a, b);
export const vsub = (a, b) => node("vsub", a, b);
export const vneg = (a) => node("vneg", a);
export const vscale = (s, v) => node("vscale", s, v);
export const dot = (a, b) => node("dot", a, b);
/** Euclidean length via hypot semantics at eval: hypot(1e200,1e200) stays finite where sqrt(x*x+y*y) overflows. */
export const len = (v) => node("len", v);
export const comp = (v, i) => { if (!Number.isInteger(i) || i < 0 || i > 2) fail("BAD_COMP", `comp ${i}`); return node("comp", v, i); };
/** Domain warp / composition: scalar field f evaluated at point g(p). Vector dim must equal input dim. */
export const warp = (f, g) => node("warp", f, g);

// ---- Structural validation of (possibly untrusted, JSON-parsed) trees ----
const SCALAR_BIN = new Set(["add", "sub", "mul", "div", "min", "max"]);
const SCALAR_UN = new Set(["neg", "abs", "sin", "cos", "exp", "sqrt"]);

export function validate(tree, inputDim, limits = {}) {
  const maxDepth = limits.maxDepth ?? LIMITS.maxDepth;
  const maxNodes = limits.maxNodes ?? LIMITS.maxNodes;
  if (!Number.isInteger(inputDim) || inputDim < 1 || inputDim > LIMITS.maxInputDim) fail("BAD_INPUT_DIM", `${inputDim}`);
  let nodes = 0;
  const walk = (t, depth) => {
    if (depth > maxDepth) fail("TOO_DEEP", `depth>${maxDepth}`);
    if (!Array.isArray(t) || typeof t[0] !== "string") fail("BAD_NODE", "node must be [op, ...]");
    if (++nodes > maxNodes) fail("TOO_MANY_NODES", `nodes>${maxNodes}`);
    const [op, ...r] = t;
    const arity = (n) => { if (r.length !== n) fail("BAD_ARITY", `${op} wants ${n}, got ${r.length}`); };
    if (op === "const") { arity(1); if (!isFin(r[0])) fail("NON_FINITE_CONST", `${r[0]}`); return "S"; }
    if (op === "coord") { arity(1); if (!Number.isInteger(r[0]) || r[0] < 0 || r[0] >= inputDim) fail("BAD_COORD", `coord ${r[0]} vs inputDim ${inputDim}`); return "S"; }
    if (SCALAR_BIN.has(op)) { arity(2); if (walk(r[0], depth + 1) !== "S" || walk(r[1], depth + 1) !== "S") fail("SORT", `${op} needs scalars`); return "S"; }
    if (SCALAR_UN.has(op)) { arity(1); if (walk(r[0], depth + 1) !== "S") fail("SORT", `${op} needs scalar`); return "S"; }
    if (op === "clamp") { arity(3); if (!isFin(r[1]) || !isFin(r[2]) || r[1] > r[2]) fail("BAD_CLAMP", "clamp bounds"); if (walk(r[0], depth + 1) !== "S") fail("SORT", "clamp needs scalar"); return "S"; }
    if (op === "smin") { arity(3); if (!isFin(r[2]) || r[2] <= 0) fail("BAD_SMIN", `k=${r[2]}`); if (walk(r[0], depth + 1) !== "S" || walk(r[1], depth + 1) !== "S") fail("SORT", "smin needs scalars"); return "S"; }
    if (op === "vec") { if (r.length !== 2 && r.length !== 3) fail("BAD_ARITY", "vec wants 2-3"); for (const c of r) if (walk(c, depth + 1) !== "S") fail("SORT", "vec components must be scalar"); return `V${r.length}`; }
    if (op === "vconst") { arity(1); if (!Array.isArray(r[0]) || (r[0].length !== 2 && r[0].length !== 3) || !r[0].every(isFin)) fail("BAD_VEC", "vconst"); return `V${r[0].length}`; }
    if (op === "vadd" || op === "vsub") { arity(2); const a = walk(r[0], depth + 1), b = walk(r[1], depth + 1); if (a !== b || !a.startsWith("V")) fail("SORT", `${op} needs equal vector sorts, got ${a}/${b}`); return a; }
    if (op === "vneg") { arity(1); const a = walk(r[0], depth + 1); if (!a.startsWith("V")) fail("SORT", "vneg needs vector"); return a; }
    if (op === "vscale") { arity(2); if (walk(r[0], depth + 1) !== "S") fail("SORT", "vscale scale must be scalar"); const v = walk(r[1], depth + 1); if (!v.startsWith("V")) fail("SORT", "vscale needs vector"); return v; }
    if (op === "dot") { arity(2); const a = walk(r[0], depth + 1), b = walk(r[1], depth + 1); if (a !== b || !a.startsWith("V")) fail("SORT", "dot needs equal vectors"); return "S"; }
    if (op === "len") { arity(1); if (!walk(r[0], depth + 1).startsWith("V")) fail("SORT", "len needs vector"); return "S"; }
    if (op === "comp") { arity(2); const v = walk(r[0], depth + 1); if (!v.startsWith("V") || !Number.isInteger(r[1]) || r[1] < 0 || r[1] >= Number(v[1])) fail("BAD_COMP", `comp ${r[1]} of ${v}`); return "S"; }
    if (op === "warp") { arity(2); const g = walk(r[1], depth + 1); if (g !== `V${inputDim}`) fail("SORT", `warp point must be V${inputDim}, got ${g}`); if (walk(r[0], depth + 1) !== "S") fail("SORT", "warp field must be scalar"); return "S"; }
    fail("UNKNOWN_OP", op);
  };
  const sort = walk(tree, 0);
  return Object.freeze({ sort, nodes, inputDim });
}

/** Parse + validate untrusted JSON text into a field. This is the host boundary. */
export function parseField(json, inputDim, limits) {
  let data;
  try { data = typeof json === "string" ? JSON.parse(json) : json; } catch { fail("BAD_JSON", "unparseable"); }
  const info = validate(data, inputDim, limits);
  return Object.freeze({ tree: data, ...info });
}

const checkPoint = (p, inputDim) => {
  if (!Array.isArray(p) || p.length !== inputDim || !p.every(isFin)) fail("BAD_POINT", `point must be ${inputDim} finite numbers`);
};
const fin = (v, op) => { if (!Number.isFinite(v)) fail("NON_FINITE", `${op} produced ${v}`); return v; };

// ---- Evaluator 1: tree-walking interpreter (reference semantics) ----
export function evalTree(tree, point, fuel = LIMITS.maxFuel) {
  checkPoint(point, point?.length);
  let used = 0;
  const ev = (t, p) => {
    if (++used > fuel) fail("FUEL", `fuel ${fuel} exhausted`);
    const [op, a, b, c] = t;
    switch (op) {
      case "const": return a;
      case "coord": return p[a];
      case "add": return fin(ev(a, p) + ev(b, p), op);
      case "sub": return fin(ev(a, p) - ev(b, p), op);
      case "mul": return fin(ev(a, p) * ev(b, p), op);
      case "div": return fin(ev(a, p) / ev(b, p), op);
      case "neg": return -ev(a, p);
      case "abs": return Math.abs(ev(a, p));
      case "sin": return Math.sin(ev(a, p));
      case "cos": return Math.cos(ev(a, p));
      case "exp": return fin(Math.exp(ev(a, p)), op);
      case "sqrt": { const v = ev(a, p); if (v < 0) fail("DOMAIN", `sqrt(${v})`); return Math.sqrt(v); }
      case "min": return Math.min(ev(a, p), ev(b, p));
      case "max": return Math.max(ev(a, p), ev(b, p));
      case "clamp": return Math.min(Math.max(ev(a, p), b), c);
      case "smin": { const x = ev(a, p), y = ev(b, p), k = c; const h = Math.min(Math.max(0.5 + 0.5 * (y - x) / k, 0), 1); return fin(y * (1 - h) + x * h - k * h * (1 - h), op); }
      case "vec": return t.slice(1).map((s) => ev(s, p));
      case "vconst": return [...a];
      case "vadd": { const x = ev(a, p), y = ev(b, p); return x.map((v, i) => fin(v + y[i], op)); }
      case "vsub": { const x = ev(a, p), y = ev(b, p); return x.map((v, i) => fin(v - y[i], op)); }
      case "vneg": return ev(a, p).map((v) => -v);
      case "vscale": { const s = ev(a, p); return ev(b, p).map((v) => fin(s * v, op)); }
      case "dot": { const x = ev(a, p), y = ev(b, p); return fin(x.reduce((s, v, i) => s + v * y[i], 0), op); }
      case "len": { const x = ev(a, p); return Math.hypot(...x); }
      case "comp": return ev(a, p)[b];
      case "warp": return ev(a, ev(b, p));
      default: fail("UNKNOWN_OP", op);
    }
  };
  return ev(tree, point);
}

// ---- Evaluator 2: postfix stack VM (flat code, explicit stack bound) ----
export function compileStack(tree) {
  const code = [];
  const emit = (t) => {
    const [op, a, b, c] = t;
    if (op === "warp") { emit(b); code.push(["warpset"]); emit(a); code.push(["warpend"]); return; }
    if (op === "vec") { t.slice(1).forEach(emit); code.push(["vec", t.length - 1]); return; }
    if (op === "vconst") { code.push(["vconst", a]); return; }
    if (op === "const" || op === "coord") { code.push([op, a]); return; }
    if (op === "clamp") { emit(a); code.push(["clamp", b, c]); return; }
    if (op === "smin") { emit(a); emit(b); code.push(["smin", c]); return; }
    if (op === "comp") { emit(a); code.push(["comp", b]); return; }
    emit(a); if (b !== undefined && !SCALAR_UN.has(op) && op !== "len" && op !== "vneg") emit(b);
    code.push([op]);
  };
  emit(tree);
  let depth = 0, maxStack = 0;
  for (const [op] of code) { depth += op === "warpend" ? -1 : 1; if (op === "vec") depth -= 0; maxStack = Math.max(maxStack, depth); }
  return Object.freeze({ code: Object.freeze(code.map((i) => Object.freeze(i))), maxStack: Math.max(maxStack, 16) });
}

export function evalStack(compiled, point, fuel = LIMITS.maxFuel) {
  checkPoint(point, point?.length);
  if (compiled.code.length > fuel) fail("FUEL", `program ${compiled.code.length} instr > fuel ${fuel}`);
  const stack = new Array(compiled.maxStack + 8);
  let sp = 0;
  const frames = [];
  let p = point;
  const num = (v, op) => fin(v, op);
  for (const ins of compiled.code) {
    const [op, a, b] = ins;
    switch (op) {
      case "const": case "coord": stack[sp++] = op === "const" ? a : p[a]; break;
      case "add": stack[sp - 2] = num(stack[sp - 2] + stack[sp - 1], op); sp--; break;
      case "sub": stack[sp - 2] = num(stack[sp - 2] - stack[sp - 1], op); sp--; break;
      case "mul": stack[sp - 2] = num(stack[sp - 2] * stack[sp - 1], op); sp--; break;
      case "div": stack[sp - 2] = num(stack[sp - 2] / stack[sp - 1], op); sp--; break;
      case "min": stack[sp - 2] = Math.min(stack[sp - 2], stack[sp - 1]); sp--; break;
      case "max": stack[sp - 2] = Math.max(stack[sp - 2], stack[sp - 1]); sp--; break;
      case "neg": stack[sp - 1] = -stack[sp - 1]; break;
      case "abs": stack[sp - 1] = Math.abs(stack[sp - 1]); break;
      case "sin": stack[sp - 1] = Math.sin(stack[sp - 1]); break;
      case "cos": stack[sp - 1] = Math.cos(stack[sp - 1]); break;
      case "exp": stack[sp - 1] = num(Math.exp(stack[sp - 1]), op); break;
      case "sqrt": { const v = stack[sp - 1]; if (v < 0) fail("DOMAIN", `sqrt(${v})`); stack[sp - 1] = Math.sqrt(v); break; }
      case "clamp": stack[sp - 1] = Math.min(Math.max(stack[sp - 1], a), b); break;
      case "smin": { const y = stack[--sp], x = stack[sp - 1], k = a; const h = Math.min(Math.max(0.5 + 0.5 * (y - x) / k, 0), 1); stack[sp - 1] = num(y * (1 - h) + x * h - k * h * (1 - h), op); break; }
      case "vec": { const comps = stack.slice(sp - a, sp); sp -= a; stack[sp++] = comps; break; }
      case "vconst": stack[sp++] = [...a]; break;
      case "vadd": { const y = stack[--sp], x = stack[sp - 1]; stack[sp - 1] = x.map((v, i) => num(v + y[i], op)); break; }
      case "vsub": { const y = stack[--sp], x = stack[sp - 1]; stack[sp - 1] = x.map((v, i) => num(v - y[i], op)); break; }
      case "vneg": stack[sp - 1] = stack[sp - 1].map((v) => -v); break;
      case "vscale": { const v = stack[--sp], s = stack[sp - 1]; stack[sp - 1] = v.map((x) => num(s * x, op)); break; }
      case "dot": { const y = stack[--sp], x = stack[sp - 1]; stack[sp - 1] = num(x.reduce((s, v, i) => s + v * y[i], 0), op); break; }
      case "len": stack[sp - 1] = Math.hypot(...stack[sp - 1]); break;
      case "comp": stack[sp - 1] = stack[sp - 1][a]; break;
      case "warpset": frames.push(p); p = stack[--sp]; break;
      case "warpend": p = frames.pop(); break;
      default: fail("UNKNOWN_OP", op);
    }
    if (sp > stack.length) fail("STACK", "stack overflow");
  }
  if (sp !== 1) fail("STACK", `final stack depth ${sp}`);
  return stack[0];
}

// ---- Evaluator 3: SSA register tape with structural CSE (scalar-output kernels) ----
// Every unique scalar subexpression is computed once into a Float64Array register.
// Vector nodes decompose to per-component registers; warp is inlined by compiling the
// inner field against the warped point's registers, so CSE crosses warp boundaries.
export function compileTape(tree, inputDim) {
  validate(tree, inputDim);
  const instrs = []; const regs = []; // regs[i] = structural key (dedup), instrs parallel-ish
  const cache = new Map();
  const emitInstr = (key, instr) => {
    if (cache.has(key)) return cache.get(key);
    const id = regs.length; regs.push(key); instrs.push([id, ...instr]); cache.set(key, id); return id;
  };
  const comp_ = (t, env) => {
    const [op, a, b, c] = t;
    switch (op) {
      case "const": return emitInstr(`c${a}`, ["const", a]);
      case "coord": return env[a];
      case "add": case "sub": case "mul": case "div": case "min": case "max":
        return emitInstr(`${op}(${comp_(a, env)},${comp_(b, env)})`, [op, comp_(a, env), comp_(b, env)]);
      case "neg": case "abs": case "sin": case "cos": case "exp": case "sqrt":
        return emitInstr(`${op}(${comp_(a, env)})`, [op, comp_(a, env)]);
      case "clamp": return emitInstr(`clamp(${comp_(a, env)},${b},${c})`, ["clamp", comp_(a, env), b, c]);
      case "smin": { const x = comp_(a, env), y = comp_(b, env); return emitInstr(`smin(${x},${y},${c})`, ["smin", x, y, c]); }
      case "vec": return t.slice(1).map((s) => comp_(s, env));
      case "vconst": return a.map((v) => emitInstr(`c${v}`, ["const", v]));
      case "vadd": { const x = compv(a, env), y = compv(b, env); return x.map((v, i) => emitInstr(`add(${v},${y[i]})`, ["add", v, y[i]])); }
      case "vsub": { const x = compv(a, env), y = compv(b, env); return x.map((v, i) => emitInstr(`sub(${v},${y[i]})`, ["sub", v, y[i]])); }
      case "vneg": return compv(a, env).map((v) => emitInstr(`neg(${v})`, ["neg", v]));
      case "vscale": { const s = comp_(a, env); return compv(b, env).map((v) => emitInstr(`mul(${s},${v})`, ["mul", s, v])); }
      case "dot": { const x = compv(a, env), y = compv(b, env); let acc = emitInstr(`mul(${x[0]},${y[0]})`, ["mul", x[0], y[0]]); for (let i = 1; i < x.length; i++) { const m = emitInstr(`mul(${x[i]},${y[i]})`, ["mul", x[i], y[i]]); acc = emitInstr(`add(${acc},${m})`, ["add", acc, m]); } return acc; }
      case "len": { const x = compv(a, env); return emitInstr(`hypot${x.length}(${x.join(",")})`, [`hypot${x.length}`, ...x]); }
      case "comp": return compv(a, env)[b];
      case "warp": { const np = compv(b, env); return comp_(a, np); }
      default: fail("UNKNOWN_OP", op);
    }
  };
  const compv = (t, env) => { const r = comp_(t, env); if (!Array.isArray(r)) fail("SORT", "expected vector"); return r; };
  const env0 = [];
  for (let i = 0; i < inputDim; i++) env0.push(emitInstr(`in${i}`, ["input", i]));
  const out = comp_(tree, env0);
  return Object.freeze({ instrs: Object.freeze(instrs), out, nRegs: regs.length, inputDim });
}

export function evalTape(tape, point, fuel = LIMITS.maxFuel) {
  checkPoint(point, tape.inputDim);
  if (tape.instrs.length > fuel) fail("FUEL", `tape ${tape.instrs.length} instr > fuel ${fuel}`);
  const R = new Float64Array(tape.nRegs);
  for (const [id, op, a, b, c] of tape.instrs) {
    switch (op) {
      case "input": R[id] = point[a]; break;
      case "const": R[id] = a; break;
      case "add": R[id] = fin(R[a] + R[b], op); break;
      case "sub": R[id] = fin(R[a] - R[b], op); break;
      case "mul": R[id] = fin(R[a] * R[b], op); break;
      case "div": R[id] = fin(R[a] / R[b], op); break;
      case "min": R[id] = Math.min(R[a], R[b]); break;
      case "max": R[id] = Math.max(R[a], R[b]); break;
      case "neg": R[id] = -R[a]; break;
      case "abs": R[id] = Math.abs(R[a]); break;
      case "sin": R[id] = Math.sin(R[a]); break;
      case "cos": R[id] = Math.cos(R[a]); break;
      case "exp": R[id] = fin(Math.exp(R[a]), op); break;
      case "sqrt": if (R[a] < 0) fail("DOMAIN", `sqrt(${R[a]})`); R[id] = Math.sqrt(R[a]); break;
      case "clamp": R[id] = Math.min(Math.max(R[a], b), c); break;
      case "smin": { const x = R[a], y = R[b], k = c; const h = Math.min(Math.max(0.5 + 0.5 * (y - x) / k, 0), 1); R[id] = fin(y * (1 - h) + x * h - k * h * (1 - h), op); break; }
      case "hypot2": R[id] = Math.hypot(R[a], R[b]); break;
      case "hypot3": R[id] = Math.hypot(R[a], R[b], R[c]); break;
      default: fail("UNKNOWN_OP", op);
    }
  }
  return Array.isArray(tape.out) ? tape.out.map((r) => R[r]) : R[tape.out];
}

// ---- Differentiation: forward dual numbers ONLY, scalar fields, per-coordinate ----
// Justified uses: SDF normals (gradient direction), envelope slope, parameter tuning.
// No Jacobian type, no reverse mode, no symbolic derivative trees are produced.
export function evalDual(tree, point, wrt) {
  checkPoint(point, point?.length);
  if (!Number.isInteger(wrt) || wrt < 0 || wrt >= point.length) fail("BAD_COORD", `wrt ${wrt}`);
  const D = (v, d = 0) => [v, d];
  const ev = (t, p) => {
    const [op, a, b, c] = t;
    switch (op) {
      case "const": return D(a);
      case "coord": return p[a];
      case "add": { const x = ev(a, p), y = ev(b, p); return D(fin(x[0] + y[0], op), x[1] + y[1]); }
      case "sub": { const x = ev(a, p), y = ev(b, p); return D(x[0] - y[0], x[1] - y[1]); }
      case "mul": { const x = ev(a, p), y = ev(b, p); return D(fin(x[0] * y[0], op), x[1] * y[0] + x[0] * y[1]); }
      case "div": { const x = ev(a, p), y = ev(b, p); return D(fin(x[0] / y[0], op), (x[1] * y[0] - x[0] * y[1]) / (y[0] * y[0])); }
      case "neg": { const x = ev(a, p); return D(-x[0], -x[1]); }
      case "abs": { const x = ev(a, p); return D(Math.abs(x[0]), x[0] < 0 ? -x[1] : x[0] > 0 ? x[1] : 0); }
      case "sin": { const x = ev(a, p); return D(Math.sin(x[0]), x[1] * Math.cos(x[0])); }
      case "cos": { const x = ev(a, p); return D(Math.cos(x[0]), -x[1] * Math.sin(x[0])); }
      case "exp": { const x = ev(a, p), e = fin(Math.exp(x[0]), op); return D(e, x[1] * e); }
      case "sqrt": { const x = ev(a, p); if (x[0] < 0) fail("DOMAIN", `sqrt(${x[0]})`); const s = Math.sqrt(x[0]); return D(s, s === 0 ? 0 : x[1] / (2 * s)); }
      case "min": { const x = ev(a, p), y = ev(b, p); return x[0] <= y[0] ? x : y; }
      case "max": { const x = ev(a, p), y = ev(b, p); return x[0] >= y[0] ? x : y; }
      case "clamp": { const x = ev(a, p); return D(Math.min(Math.max(x[0], b), c), x[0] <= b || x[0] >= c ? 0 : x[1]); }
      case "smin": { // derivative of the polynomial blend on its active branch; at h clamped, equals nearer field's derivative
        const x = ev(a, p), y = ev(b, p), k = c; const h = Math.min(Math.max(0.5 + 0.5 * (y[0] - x[0]) / k, 0), 1);
        const v = y[0] * (1 - h) + x[0] * h - k * h * (1 - h);
        const dh = h === 0 || h === 1 ? 0 : 0.5 * (y[1] - x[1]) / k;
        return D(fin(v, op), y[1] * (1 - h) - y[0] * dh + x[1] * h + x[0] * dh - k * dh * (1 - 2 * h)); }
      case "vec": return t.slice(1).map((s) => ev(s, p));
      case "vconst": return a.map((v) => D(v));
      case "vadd": { const x = ev(a, p), y = ev(b, p); return x.map((v, i) => D(fin(v[0] + y[i][0], op), v[1] + y[i][1])); }
      case "vsub": { const x = ev(a, p), y = ev(b, p); return x.map((v, i) => D(v[0] - y[i][0], v[1] - y[i][1])); }
      case "vneg": return ev(a, p).map((v) => D(-v[0], -v[1]));
      case "vscale": { const s = ev(a, p); return ev(b, p).map((v) => D(fin(s[0] * v[0], op), s[1] * v[0] + s[0] * v[1])); }
      case "dot": { const x = ev(a, p), y = ev(b, p); let v = 0, d = 0; x.forEach((xi, i) => { v += xi[0] * y[i][0]; d += xi[1] * y[i][0] + xi[0] * y[i][1]; }); return D(fin(v, op), d); }
      case "len": { const x = ev(a, p); const v = Math.hypot(...x.map((q) => q[0])); return D(v, v === 0 ? 0 : x.reduce((s, q) => s + q[0] * q[1], 0) / v); }
      case "comp": return ev(a, p)[b];
      case "warp": { const gp = ev(b, p); const innerPoint = gp.map((q) => q[0]); const g = gradient(a, innerPoint); const val = evalTree(a, innerPoint); let d = 0; gp.forEach((q, i) => { d += g[i] * q[1]; }); return D(val, d); }
      default: fail("UNKNOWN_OP", op);
    }
  };
  const pDual = point.map((v, i) => D(v, i === wrt ? 1 : 0));
  const out = ev(tree, pDual);
  if (Array.isArray(out) && Array.isArray(out[0])) fail("SORT", "evalDual is for scalar fields");
  return out;
}

/** Full gradient of a scalar field: inputDim dual passes. Bounded by inputDim <= 4. */
export function gradient(tree, point) {
  return point.map((_, i) => evalDual(tree, point, i)[1]);
}

// ---- Derived helpers (library sugar, built from primitives — no new node kinds) ----
export const sdCircle = (cx, cy, r) => sub(len(vec(sub(X(0), C(cx)), sub(X(1), C(cy)))), C(r));
export const sdBox = (hx, hy) => {
  const dx = sub(abs(X(0)), C(hx)), dy = sub(abs(X(1)), C(hy));
  return add(len(vec(max(dx, C(0)), max(dy, C(0)))), min(max(dx, dy), C(0)));
};
/** 1-D musical/visual control envelope over coord 0: attack a, sustain to s, release ends at e. Peak 1. */
export const envelope = (a, s, e) => min(clamp(div(X(0), C(a)), 0, 1), clamp(div(sub(C(e), X(0)), sub(C(e), C(s))), 0, 1));
