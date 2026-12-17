// P6: fuel-metered evaluation vs static termination checking for self-recursive functions.
// Also measures the checker overhead and demonstrates that termination != bounded cost.
import { bench, round } from "./lib.mjs";

// ---------- AST helpers (natural-number functions) ----------
const lit = (n) => ["num", n];
const vr = (x) => ["var", x];
const sub1 = (e) => ["sub1", e];
const add = (a, b) => ["add", a, b];
const add1 = (e) => ["add1", e];
const eq0 = (e) => ["eq0", e];
const lt = (a, b) => ["lt", a, b];
const iff = (c, t, e) => ["if", c, t, e];
const call = (f, ...args) => ["call", f, ...args];

class FuelExceeded extends Error {}
class DepthExceeded extends Error {}

// ---------- Termination checker: lexicographic measure over named parameters ----------
function collectCalls(term, selfName, out, others) {
  if (!Array.isArray(term)) return;
  if (term[0] === "call") {
    if (term[1] === selfName) out.push(term);
    else others.add(term[1]); // candidate call to another user fn, filtered by caller
    for (let i = 2; i < term.length; i++) collectCalls(term[i], selfName, out, others);
    return;
  }
  for (let i = 1; i < term.length; i++) collectCalls(term[i], selfName, out, others);
}

// Compare a call argument expression with a caller parameter for a natural-number measure.
// 'lt' = strictly smaller, 'eq' = identical variable, 'le' = known <= but not strict, 'unknown'.
function compareArg(arg, param) {
  if (arg[0] === "var") return arg[1] === param ? "eq" : "unknown";
  if (arg[0] === "num") return arg[1] === 0 ? "le" : "unknown";
  if (arg[0] === "sub1") {
    // peel all nested sub1; base identical to param => strict decrease (partial predecessor)
    let cur = arg;
    let depth = 0;
    while (Array.isArray(cur) && cur[0] === "sub1") { cur = cur[1]; depth++; }
    if (cur[0] === "var" && cur[1] === param && depth >= 1) return "lt";
    if (cur[0] === "num" && cur[1] === 0) return "le";
    return "unknown";
  }
  return "unknown"; // add/add1/call results are not proven not to increase
}

function checkFunction(fn, allFnNames) {
  if (!Array.isArray(fn.measure) || fn.measure.length === 0) {
    return { ok: false, reason: "NO_MEASURE" };
  }
  for (const m of fn.measure) if (!fn.params.includes(m)) return { ok: false, reason: "BAD_MEASURE" };
  const calls = [];
  const others = new Set();
  collectCalls(fn.body, fn.name, calls, others);
  for (const o of others) {
    if (allFnNames.has(o) && o !== fn.name) return { ok: false, reason: "MUTUAL_FORBIDDEN:" + o };
  }
  const paramIndex = new Map(fn.params.map((p, i) => [p, i]));
  for (const c of calls) {
    const args = c.slice(2);
    if (args.length !== fn.params.length) return { ok: false, reason: "ARITY" };
    let strict = false;
    for (const m of fn.measure) {
      const arg = args[paramIndex.get(m)];
      const st = compareArg(arg, m);
      if (st === "lt") { strict = true; break; }
      if (st === "eq" || st === "le") continue;
      return { ok: false, reason: "NOT_NON_INCREASING:" + m };
    }
    if (!strict) return { ok: false, reason: "NO_STRICT_DECREASE" };
  }
  return { ok: true, callsChecked: calls.length };
}

function checkProgram(functions) {
  const names = new Set(functions.map((f) => f.name));
  return functions.map((f) => ({ name: f.name, ...checkFunction(f, names) }));
}

// ---------- Evaluator with fuel ----------
function evalTerm(term, env, fns, stats, fuelLimit, meter = true) {
  if (meter) {
    stats.steps++;
    if (stats.steps > fuelLimit) throw new FuelExceeded("fuel");
  }
  const t = term;
  switch (t[0]) {
    case "num": return t[1];
    case "var": {
      if (!env.has(t[1])) throw new Error("unbound " + t[1]);
      return env.get(t[1]);
    }
    case "sub1": {
      const v = evalTerm(t[1], env, fns, stats, fuelLimit, meter);
      if (v <= 0) throw new Error("PRED_ZERO");
      return v - 1;
    }
    case "add1": return evalTerm(t[1], env, fns, stats, fuelLimit, meter) + 1;
    case "add": return evalTerm(t[1], env, fns, stats, fuelLimit, meter) + evalTerm(t[2], env, fns, stats, fuelLimit, meter);
    case "eq0": return evalTerm(t[1], env, fns, stats, fuelLimit, meter) === 0;
    case "lt": return evalTerm(t[1], env, fns, stats, fuelLimit, meter) < evalTerm(t[2], env, fns, stats, fuelLimit, meter);
    case "if": return evalTerm(t[1], env, fns, stats, fuelLimit, meter) ? evalTerm(t[2], env, fns, stats, fuelLimit, meter) : evalTerm(t[3], env, fns, stats, fuelLimit, meter);
    case "call": {
      const f = fns.get(t[1]);
      if (!f) throw new Error("unknown fn " + t[1]);
      if (stats.depth > 2000) throw new DepthExceeded("depth");
      const args = t.slice(2).map((a) => evalTerm(a, env, fns, stats, fuelLimit, meter));
      const e2 = new Map();
      f.params.forEach((p, i) => e2.set(p, args[i]));
      stats.depth++;
      const r = evalTerm(f.body, e2, fns, stats, fuelLimit, meter);
      stats.depth--;
      return r;
    }
    default: throw new Error("bad term " + t[0]);
  }
}

function callFn(f, args, fuelLimit, meter = true) {
  const fns = new Map([[f.name, f]]);
  const env = new Map();
  f.params.forEach((p, i) => env.set(p, args[i]));
  const stats = { steps: 0, depth: 0 };
  const value = evalTerm(f.body, env, fns, stats, fuelLimit, meter);
  return { value, steps: stats.steps };
}

// ---------- Function fixtures ----------
const functions = [
  {
    name: "plus", params: ["a", "b"], measure: ["a"],
    body: iff(eq0(vr("a")), vr("b"), add1(call("plus", sub1(vr("a")), vr("b")))),
  },
  {
    name: "mult", params: ["a", "b"], measure: ["a"],
    body: iff(eq0(vr("a")), lit(0), add(vr("b"), call("mult", sub1(vr("a")), vr("b")))),
  },
  {
    name: "fib", params: ["n"], measure: ["n"],
    body: iff(lt(vr("n"), lit(2)), vr("n"), add(call("fib", sub1(vr("n"))), call("fib", sub1(sub1(vr("n")))))),
  },
  {
    name: "ack", params: ["m", "n"], measure: ["m", "n"],
    body: iff(eq0(vr("m")), add1(vr("n")), iff(eq0(vr("n")), call("ack", sub1(vr("m")), lit(1)), call("ack", sub1(vr("m")), call("ack", vr("m"), sub1(vr("n")))))),
  },
  {
    name: "loopBad", params: ["x"], measure: ["x"],
    body: call("loopBad", vr("x")),
  },
  {
    name: "growBad", params: ["x"], measure: ["x"],
    body: call("growBad", add1(vr("x"))),
  },
  {
    name: "swapBad", params: ["a", "b"], measure: ["a", "b"],
    body: call("swapBad", vr("b"), vr("a")),
  },
  {
    name: "evenBad", params: ["n"], measure: ["n"],
    body: iff(eq0(vr("n")), lit(1), cut("oddBad", sub1(vr("n")))), // placeholder replaced below
  },
];

function cut(name, arg) { return ["call", name, arg]; }
const evenOdd = [
  { name: "evenBad", params: ["n"], measure: ["n"], body: iff(eq0(vr("n")), lit(1), ["call", "oddBad", sub1(vr("n"))]) },
  { name: "oddBad", params: ["n"], measure: ["n"], body: iff(eq0(vr("n")), lit(0), ["call", "evenBad", sub1(vr("n"))]) },
];

function countLoc(fn) {
  return fn.toString().split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("//")).length;
}

export function run() {
  const checked = checkProgram([...functions.filter((f) => f.name !== "evenBad"), ...evenOdd]);
  const validFns = new Map(functions.filter((f) => f.name !== "evenBad").map((f) => [f.name, f]));

  const evalCases = [
    { fn: "plus", args: [3, 4], expected: 7 },
    { fn: "mult", args: [3, 4], expected: 12 },
    { fn: "fib", args: [10], expected: 55 },
    { fn: "ack", args: [2, 3], expected: 9 },
  ];
  const evaluations = evalCases.map((c) => {
    const f = validFns.get(c.fn);
    const r = callFn(f, c.args, 500000);
    return { fn: c.fn, args: c.args, value: r.value, expected: c.expected, ok: r.value === c.expected, steps: r.steps };
  });

  // Fuel boundary: fib is accepted by the termination checker yet can exhaust a 50,000-step budget.
  const fibFn = validFns.get("fib");
  const fibSweep = [];
  for (const n of [10, 15, 18, 20, 22]) {
    let result;
    try {
      const r = callFn(fibFn, [n], 50000);
      result = { n, withinFuel50000: true, value: r.value, steps: r.steps };
    } catch (e) {
      result = { n, withinFuel50000: false, error: e.message };
    }
    fibSweep.push(result);
  }
  // Exact steps with a high limit for fib(18) and fib(20) to quantify cost.
  for (const n of [18, 20]) {
    try {
      const r = callFn(fibFn, [n], 5000000);
      const row = fibSweep.find((x) => x.n === n);
      row.exactSteps = r.steps;
      row.value = r.value;
    } catch (e) { /* leave */ }
  }

  // Fuel metering overhead: run fib(15) with and without per-node fuel checks.
  const f15 = validFns.get("fib");
  const metered = bench(() => callFn(f15, [15], 5000000, true), 30);
  const unmetered = bench(() => callFn(f15, [15], 5000000, false), 30);
  const overhead = {
    stepsAtFib15: metered.result.steps,
    meteredMedianMs: round(metered.medianMs, 4),
    unmeteredMedianMs: round(unmetered.medianMs, 4),
    ratio: round(metered.medianMs / unmetered.medianMs, 2),
    note: "JS microbenchmark, 30 reps; small workload, treat timing as indicative only.",
  };

  // Checker cost and code size.
  const checkBench = bench(() => checkProgram([...functions.filter((f) => f.name !== "evenBad"), ...evenOdd]), 200);
  const accepted = checked.filter((c) => c.ok).map((c) => c.name);
  const rejected = checked.filter((c) => !c.ok).map((c) => ({ name: c.name, reason: c.reason }));
  const expected = {
    accepted: ["plus", "mult", "fib", "ack"],
    rejected: ["loopBad", "growBad", "swapBad", "evenBad", "oddBad"],
  };

  return {
    prototype: "bounded",
    terminationChecker: {
      results: checked,
      accepted,
      rejected,
      expected,
      allChecksMatched:
        expected.accepted.every((n) => accepted.includes(n)) &&
        expected.rejected.every((n) => rejected.some((r) => r.name === n)),
      medianMs: round(checkBench.medianMs, 4),
      implementationLines: {
        compareArg: countLoc(compareArg),
        collectCalls: countLoc(collectCalls),
        checkFunction: countLoc(checkFunction),
        totalCore: countLoc(compareArg) + countLoc(collectCalls) + countLoc(checkFunction),
      },
    },
    evaluations,
    fibFuelSweep: fibSweep,
    fuelMeteringOverhead: overhead,
    note: "The checker proves termination for accepted self-recursive functions but does not prove totality (predecessor-of-zero errors) or bound cost; fuel remains necessary.",
  };
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
