// P5: list/combinator core vs rank-polymorphic array core vs concatenative stack core.
// Same workloads, deterministic interpreters, measured AST size, steps, timings, and errors.
import { bench, round, textStats } from "./lib.mjs";

const PI2 = 2 * Math.PI;
const inputs = {
  xs: [1, 2, 3, 4],
  M: [[1, 2, 3], [4, 5, 6]],
  A: [[1, 2], [3, 4]],
  B: [[5, 6], [7, 8]],
};

class ShapeError extends Error {}
const N = (v) => ["num", v];
const V = (n) => ["var", n];
const L = (...items) => ["list", ...items];
const call = (c, ...args) => ["call", c, ...args];
const fn = (params, body) => ["fn", params, body];
const nodeSize = (t) => {
  if (!Array.isArray(t)) return 1;
  return 1 + t.slice(1).reduce((s, x) => s + (Array.isArray(x) ? nodeSize(x) : 0), 0);
};
const deepEq = (a, b, eps = 1e-9) => {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= eps;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEq(x, b[i], eps));
  return a === b;
};
const flat = (a) => (Array.isArray(a) ? a.flatMap(flat) : [a]);
const totalSum = (a) => flat(a).reduce((s, x) => s + x, 0);
const mean = (a) => { const f = flat(a); return totalSum(f) / f.length; };
const std = (a) => { const f = flat(a); const m = mean(f); return Math.sqrt(f.reduce((s, x) => s + (x - m) * (x - m), 0) / f.length); };

const UNARY = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, neg: (x) => -x };
const BINARY = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, mod: (a, b) => a % b };

function lift1(name, a, stats) {
  if (Array.isArray(a)) return a.map((x) => lift1(name, x, stats));
  stats.scalarOps++;
  return UNARY[name](a);
}
function lift2(name, a, b, stats) {
  const aa = Array.isArray(a), bb = Array.isArray(b);
  if (!aa && !bb) { stats.scalarOps++; return BINARY[name](a, b); }
  stats.shapeChecks++;
  if (aa && bb) {
    if (a.length !== b.length) throw new ShapeError(`rank/length mismatch: ${a.length} vs ${b.length}`);
    return a.map((x, i) => lift2(name, x, b[i], stats));
  }
  if (aa) return a.map((x) => lift2(name, x, b, stats));
  return b.map((y) => lift2(name, a, y, stats));
}

// ---------- List / array evaluator ----------
const BUILTINS = new Set([...Object.keys(UNARY), ...Object.keys(BINARY), "range", "iota", "map", "fold", "zipWith", "len", "sum", "flatten", "mean", "std"]);

function evalTerm(term, env, mode, stats) {
  stats.steps++;
  const t = term;
  switch (t[0]) {
    case "num": return t[1];
    case "var": {
      if (!env.has(t[1])) throw new Error("unbound " + t[1]);
      return env.get(t[1]);
    }
    case "list": return t.slice(1).map((x) => evalTerm(x, env, mode, stats));
    case "fn": return { closure: true, params: t[1], body: t[2], env: new Map(env) };
    case "let": {
      const v = evalTerm(t[2], env, mode, stats);
      const e2 = new Map(env); e2.set(t[1], v);
      return evalTerm(t[3], e2, mode, stats);
    }
    case "call": return evalCall(t, env, mode, stats);
    default: throw new Error("bad term " + t[0]);
  }
}
function applyClosure(cl, args, mode, stats) {
  const e = new Map(cl.env);
  cl.params.forEach((p, i) => e.set(p, args[i]));
  return evalTerm(cl.body, e, mode, stats);
}
function evalCall(t, env, mode, stats) {
  const callee = t[1];
  if (callee[0] === "var" && BUILTINS.has(callee[1])) {
    const name = callee[1];
    const args = t.slice(2).map((a) => evalTerm(a, env, mode, stats));
    return applyBuiltin(name, args, mode, stats);
  }
  const f = evalTerm(callee, env, mode, stats);
  const args = t.slice(2).map((a) => evalTerm(a, env, mode, stats));
  return applyClosure(f, args, mode, stats);
}
function applyBuiltin(name, args, mode, stats) {
  if (name in UNARY) {
    if (mode === "array") return lift1(name, args[0], stats);
    if (Array.isArray(args[0])) throw new Error("list mode: scalar-only unary " + name);
    stats.scalarOps++;
    return UNARY[name](args[0]);
  }
  if (name in BINARY) {
    if (mode === "array") return lift2(name, args[0], args[1], stats);
    if (Array.isArray(args[0]) || Array.isArray(args[1])) throw new Error("list mode: scalar-only " + name);
    stats.scalarOps++;
    return BINARY[name](args[0], args[1]);
  }
  switch (name) {
    case "range": case "iota": return Array.from({ length: Math.max(0, Math.floor(args[0])) }, (_, i) => i);
    case "map": {
      const arr = args[0], cl = args[1];
      if (!Array.isArray(arr)) throw new Error("map expects array");
      return arr.map((x) => applyClosure(cl, [x], mode, stats));
    }
    case "fold": {
      const arr = args[0], init = args[1], cl = args[2];
      return arr.reduce((acc, x) => applyClosure(cl, [acc, x], mode, stats), init);
    }
    case "zipWith": {
      const a = args[0], b = args[1], cl = args[2];
      if (a.length !== b.length) throw new Error("zipWith length mismatch");
      return a.map((x, i) => applyClosure(cl, [x, b[i]], mode, stats));
    }
    case "len": return args[0].length;
    case "sum": return totalSum(args[0]);
    case "flatten": return flat(args[0]);
    case "mean": return mean(args[0]);
    case "std": return std(args[0]);
    default: throw new Error("unknown builtin " + name);
  }
}

function runProgram(term, mode, envOverrides = {}) {
  const env = new Map(Object.entries({ ...inputs, ...envOverrides }));
  const stats = { steps: 0, scalarOps: 0, shapeChecks: 0 };
  const value = evalTerm(term, env, mode, stats);
  return { value, stats };
}

// ---------- Workloads ----------
const add = (a, b) => call(V("add"), a, b);
const sub = (a, b) => call(V("sub"), a, b);
const mul = (a, b) => call(V("mul"), a, b);
const div = (a, b) => call(V("div"), a, b);
const mod = (a, b) => call(V("mod"), a, b);
const sqrt = (a) => call(V("sqrt"), a);
const sin = (a) => call(V("sin"), a);
const cos = (a) => call(V("cos"), a);
const map = (arr, f) => call(V("map"), arr, f);
const fold = (arr, init, f) => call(V("fold"), arr, init, f);
const zipWith = (a, b, f) => call(V("zipWith"), a, b, f);
const sum = (a) => call(V("sum"), a);
const flatten = (a) => call(V("flatten"), a);
const range = (n) => call(V("range"), N(n));
const iota = (n) => call(V("iota"), N(n));
const meanFn = (a) => call(V("mean"), a);
const stdFn = (a) => call(V("std"), a);
const meanM = meanFn(V("M"));
const stdM = stdFn(V("M"));

const workloads = [
  {
    name: "vectorNorm",
    list: sqrt(fold(V("xs"), N(0), fn(["acc", "x"], add(V("acc"), mul(V("x"), V("x")))))),
    array: sqrt(sum(mul(V("xs"), V("xs")))),
    listText: "sqrt(fold(xs, 0, fn(acc, x) => acc + x * x))",
    arrayText: "sqrt(sum(xs * xs))",
  },
  {
    name: "scaleMatrix",
    list: map(V("M"), fn(["row"], map(V("row"), fn(["x"], mul(V("x"), N(2)))))),
    array: mul(V("M"), N(2)),
    listText: "map(M, fn(row) => map(row, fn(x) => x * 2))",
    arrayText: "M * 2",
  },
  {
    name: "matrixAdd",
    list: zipWith(V("A"), V("B"), fn(["ra", "rb"], zipWith(V("ra"), V("rb"), fn(["x", "y"], add(V("x"), V("y")))))),
    array: add(V("A"), V("B")),
    listText: "zipWith(A, B, fn(ra, rb) => zipWith(ra, rb, fn(x, y) => x + y))",
    arrayText: "A + B",
  },
  {
    name: "turtleCoords36",
    list: map(range(36), fn(["i"], mul(cos(mul(V("i"), N(PI2 / 36))), N(40)))),
    array: mul(cos(mul(iota(36), N(PI2 / 36))), N(40)),
    listText: "map(range(36), fn(i) => cos(i * 2pi/36) * 40)",
    arrayText: "cos(iota(36) * 2pi/36) * 40",
  },
  {
    name: "musicPattern8",
    list: map(range(8), fn(["i"], add(N(60), mod(V("i"), N(12))))),
    array: add(N(60), mod(iota(8), N(12))),
    listText: "map(range(8), fn(i) => 60 + i mod 12)",
    arrayText: "60 + iota(8) mod 12",
  },
  {
    name: "normalizeMatrix",
    list: map(V("M"), fn(["row"], map(V("row"), fn(["x"], div(sub(V("x"), meanM), stdM))))),
    array: div(sub(V("M"), meanM), stdM),
    listText: "map(M, fn(row) => map(row, fn(x) => (x - mean(M)) / std(M)))",
    arrayText: "(M - mean(M)) / std(M)",
  },
];

// ---------- Concatenative stack evaluator ----------
function evalConcat(tokens, initialStack, stats) {
  const stack = [...initialStack];
  const run = (toks, st) => {
    for (const tok of toks) {
      stats.steps++;
      if (typeof tok === "number") { st.push(tok); continue; }
      if (Array.isArray(tok)) { st.push(tok); continue; }
      switch (tok) {
        case "+": { const b = st.pop(), a = st.pop(); st.push(a + b); break; }
        case "-": { const b = st.pop(), a = st.pop(); st.push(a - b); break; }
        case "*": { const b = st.pop(), a = st.pop(); st.push(a * b); break; }
        case "/": { const b = st.pop(), a = st.pop(); st.push(a / b); break; }
        case "mod": { const b = st.pop(), a = st.pop(); st.push(a % b); break; }
        case "dup": { const a = st.pop(); st.push(a, a); break; }
        case "drop": st.pop(); break;
        case "swap": { const b = st.pop(), a = st.pop(); st.push(b, a); break; }
        case "over": { const b = st.pop(), a = st.pop(); st.push(a, b, a); break; }
        case "rot": { const c = st.pop(), b = st.pop(), a = st.pop(); st.push(b, c, a); break; }
        case "sin": st.push(Math.sin(st.pop())); break;
        case "cos": st.push(Math.cos(st.pop())); break;
        case "sqrt": st.push(Math.sqrt(st.pop())); break;
        case "range": case "iota": { const n = st.pop(); st.push(Array.from({ length: n }, (_, i) => i)); break; }
        case "len": st.push(st.pop().length); break;
        case "sum": st.push(totalSum(st.pop())); break;
        case "map": {
          const quote = st.pop(), arr = st.pop();
          if (!Array.isArray(arr) || !Array.isArray(quote)) throw new Error("map expects arr quote");
          const out = [];
          for (const x of arr) {
            const local = [x];
            run(quote, local);
            out.push(local[local.length - 1]);
          }
          st.push(out);
          break;
        }
        case "fold": {
          const quote = st.pop(), init = st.pop(), arr = st.pop();
          let acc = init;
          for (const x of arr) {
            const local = [acc, x];
            run(quote, local);
            acc = local[local.length - 1];
          }
          st.push(acc);
          break;
        }
        default: throw new Error("unknown concat word " + tok);
      }
    }
  };
  run(tokens, stack);
  return stack[stack.length - 1];
}
const countTokens = (toks) => toks.reduce((n, t) => n + 1 + (Array.isArray(t) ? countTokens(t) : 0), 0);
const countShuffles = (toks) =>
  toks.reduce((n, t) => {
    if (Array.isArray(t)) return n + countShuffles(t);
    return n + (["dup", "drop", "swap", "over", "rot"].includes(t) ? 1 : 0);
  }, 0);
const concatText = (toks) =>
  toks.map((t) => (Array.isArray(t) ? "[ " + concatText(t) + " ]" : String(t))).join(" ");

const concatPrograms = [
  {
    name: "vectorNorm",
    stack: [inputs.xs],
    tokens: [["dup", "*"], "map", "sum", "sqrt"],
  },
  {
    name: "scaleMatrix",
    stack: [inputs.M],
    tokens: [[[2, "*"], "map"], "map"],
  },
  {
    name: "turtleCoords36",
    stack: [],
    tokens: [36, "range", [PI2 / 36, "*", "cos", 40, "*"], "map"],
  },
  {
    name: "musicPattern8",
    stack: [],
    tokens: [8, "range", [12, "mod", 60, "+"], "map"],
  },
];

export function run() {
  const comparisons = [];
  for (const w of workloads) {
    const lr = runProgram(w.list, "list");
    const ar = runProgram(w.array, "array");
    const tL = bench(() => runProgram(w.list, "list"), 100);
    const tA = bench(() => runProgram(w.array, "array"), 100);
    const listStats = textStats(w.listText);
    const arrayStats = textStats(w.arrayText);
    comparisons.push({
      name: w.name,
      equalResult: deepEq(lr.value, ar.value),
      list: {
        astNodes: nodeSize(w.list),
        astBytes: JSON.stringify(w.list).length,
        sourceBytes: listStats.bytes,
        sourceLexemes: listStats.lexemes,
        evalSteps: lr.stats.steps,
        scalarOps: lr.stats.scalarOps,
        medianMs: round(tL.medianMs, 4),
      },
      array: {
        astNodes: nodeSize(w.array),
        astBytes: JSON.stringify(w.array).length,
        sourceBytes: arrayStats.bytes,
        sourceLexemes: arrayStats.lexemes,
        evalSteps: ar.stats.steps,
        scalarOps: ar.stats.scalarOps,
        shapeChecks: ar.stats.shapeChecks,
        medianMs: round(tA.medianMs, 4),
      },
    });
  }

  // Shape error behavior in array mode vs list mode.
  let shapeError = null;
  try {
    runProgram(add(V("xs"), L(N(1), N(2), N(3))), "array");
  } catch (e) {
    shapeError = e instanceof ShapeError ? e.message : "OTHER:" + e.message;
  }

  // Concatenative versions.
  const concatResults = [];
  for (const p of concatPrograms) {
    const w = workloads.find((x) => x.name === p.name);
    const ref = runProgram(w.array, "array").value;
    const stats = { steps: 0 };
    const value = evalConcat(p.tokens, p.stack, stats);
    const t = bench(() => evalConcat(p.tokens, p.stack, { steps: 0 }), 100);
    const text = concatText(p.tokens);
    concatResults.push({
      name: p.name,
      equalResult: deepEq(value, ref),
      tokens: countTokens(p.tokens),
      topLevelTokens: p.tokens.length,
      shuffleWords: countShuffles(p.tokens),
      textBytes: textStats(text).bytes,
      text: text,
      evalSteps: stats.steps,
      medianMs: round(t.medianMs, 4),
    });
  }

  return {
    prototype: "arraylang",
    comparisons,
    shapeSafety: {
      arrayMismatchError: shapeError,
      listModeHasNoShapeConcept: true,
      note: "Runtime shape checks catch mismatches only when executed; Remora-style static rank/shape checking would reject them at compile time at the cost of a restricted dependent index language.",
    },
    concatenative: concatResults,
  };
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
