// P3: one capability-operation core, two interpretation strategies:
//   (A) pure action-value planning + fail-closed host validation/execution
//   (B) algebraic-effect CPS handler (collect / simulate / direct / multi-shot choose)
// Measures program sharing, validation timing, runtime overhead and handler code size.
import { bench, round } from "./lib.mjs";

const ACTION_TAG = Symbol("simon.action");
const UNIT = Symbol("unit");
const mkAction = (cap, op, args) => Object.freeze({ [ACTION_TAG]: true, cap, op, args: Object.freeze(args) });
const isAction = (v) => v && typeof v === "object" && v[ACTION_TAG] === true;

// ---------- AST helpers ----------
const N = (v) => ["num", v];
const V = (name) => ["var", name];
const L = (...items) => ["list", ...items];
const R = (obj) => ["rec", Object.entries(obj)];
const call = (callee, ...args) => ["call", callee, ...args];
const fn = (params, body) => ["fn", params, body];
const op = (cap, name, ...args) => ["op", cap, name, ...args];
const nodeSize = (t) => {
  if (!Array.isArray(t)) return 1;
  if (t[0] === "rec") return 1 + t[1].reduce((s, [, v]) => s + nodeSize(v), 0);
  if (t[0] === "fn") return 1 + nodeSize(t[2]);
  return 1 + t.slice(1).reduce((s, x) => s + (Array.isArray(x) ? nodeSize(x) : 0), 0);
};

// ---------- Manifest & host ----------
const MANIFEST = {
  "turtle.forward": { args: [{ name: "d", type: "num", min: 0, max: 200 }] },
  "turtle.turn": { args: [{ name: "deg", type: "num", min: -360, max: 360 }] },
  "turtle.down": { args: [] },
  "music.note": { args: [{ name: "spec", type: "record", fields: { pitch: { type: "num", min: 0, max: 127 }, vel: { type: "num", min: 0, max: 1 } } }] },
  "music.rest": { args: [] },
};

function validateAction(a) {
  if (!isAction(a)) return { ok: false, error: "NOT_ACTION" };
  const key = a.cap + "." + a.op;
  const spec = MANIFEST[key];
  if (!spec) return { ok: false, error: "UNKNOWN_CAPABILITY:" + key };
  if (a.args.length !== spec.args.length) return { ok: false, error: "ARITY:" + key };
  for (let i = 0; i < spec.args.length; i++) {
    const s = spec.args[i], v = a.args[i];
    if (s.type === "num") {
      if (typeof v !== "number" || !Number.isFinite(v) || v < s.min || v > s.max) return { ok: false, error: `BOUND:${key}` };
    } else if (s.type === "record") {
      if (!v || typeof v !== "object") return { ok: false, error: `TYPE:${key}` };
      for (const [f, fs] of Object.entries(s.fields)) {
        const fv = v[f];
        if (typeof fv !== "number" || !Number.isFinite(fv) || fv < fs.min || fv > fs.max) return { ok: false, error: `FIELD:${key}.${f}` };
      }
    }
  }
  return { ok: true };
}

function validatePlan(plan, allowedOps = null) {
  let validated = 0;
  for (const a of plan) {
    const key = a.cap + "." + a.op;
    if (allowedOps && !allowedOps.has(key)) return { ok: false, error: "DENIED:" + key, validated, total: plan.length };
    const r = validateAction(a);
    if (!r.ok) return { ok: false, error: r.error, validated, total: plan.length };
    validated++;
  }
  return { ok: true, validated, total: plan.length };
}

function executePlan(plan, { allowedOps = null, failAt = -1 } = {}) {
  const v = validatePlan(plan, allowedOps);
  if (!v.ok) return { status: v.error.startsWith("DENIED") ? "denied" : "invalid_plan", executed: 0, error: v.error, validatedBeforeExec: v.validated };
  let executed = 0;
  for (let i = 0; i < plan.length; i++) {
    if (i === failAt) return { status: "failed", executed, failedIndex: i, error: "EXECUTOR_THREW" };
    executed++;
  }
  return { status: "ok", executed, validatedBeforeExec: v.validated };
}

// ---------- Pure evaluator (A): op constructs action values ----------
class FuelError extends Error {}
function evalPure(term, env = new Map(), stats = { steps: 0, maxSteps: 1e9 }) {
  stats.steps++;
  if (stats.steps > stats.maxSteps) throw new FuelError("fuel");
  const t = term;
  switch (t[0]) {
    case "num": case "text": return t[1];
    case "bool": return t[1];
    case "var": {
      if (!env.has(t[1])) throw new Error("unbound " + t[1]);
      return env.get(t[1]);
    }
    case "list": return L_EVAL(t, env, stats);
    case "rec": {
      const o = {};
      for (const [k, v] of t[1]) o[k] = evalPure(v, env, stats);
      return o;
    }
    case "fn": return { closure: true, params: t[1], body: t[2], env: new Map(env) };
    case "let": {
      const val = evalPure(t[2], env, stats);
      const e2 = new Map(env); e2.set(t[1], val);
      return evalPure(t[3], e2, stats);
    }
    case "if": return evalPure(t[1], env, stats) ? evalPure(t[2], env, stats) : evalPure(t[3], env, stats);
    case "op": {
      const args = t.slice(3).map((a) => evalPure(a, env, stats));
      return mkAction(t[1], t[2], args);
    }
    case "call": return evalPureCall(t, env, stats);
    default: throw new Error("bad term " + t[0]);
  }
}
function L_EVAL(t, env, stats) { return t.slice(1).map((x) => evalPure(x, env, stats)); }
const BUILTINS = new Set(["range", "map", "fold", "flatten", "reverse", "add", "sub", "mul", "len"]);
function applyBuiltinPure(name, args) {
  switch (name) {
    case "range": return Array.from({ length: Math.max(0, Math.floor(args[0])) }, (_, i) => i);
    case "add": return args[0] + args[1];
    case "sub": return args[0] - args[1];
    case "mul": return args[0] * args[1];
    case "len": return args[0].length;
    case "flatten": return args[0].flat(Infinity);
    case "reverse": return [...args[0]].reverse();
    case "map": return args[0].map((x) => applyClosurePure(args[1], [x]));
    case "fold": return args[0].reduce((acc, x) => applyClosurePure(args[1], [acc, x]), args[1]);
    default: throw new Error("builtin " + name);
  }
}
function applyClosurePure(cl, args) {
  const e = new Map(cl.env);
  cl.params.forEach((p, i) => e.set(p, args[i]));
  return evalPure(cl.body, e, cl.stats || { steps: 0, maxSteps: 1e9 });
}
function evalPureCall(t, env, stats) {
  const callee = t[1];
  if (callee[0] === "var" && BUILTINS.has(callee[1])) {
    const args = t.slice(2).map((a) => evalPure(a, env, stats));
    if (callee[1] === "map") {
      const list = args[0], cl = { ...args[1], stats };
      return list.map((x) => applyClosurePure(cl, [x]));
    }
    if (callee[1] === "fold") {
      const list = args[0], cl = { ...args[1], stats };
      return list.reduce((acc, x) => applyClosurePure(cl, [acc, x]), args[2]);
    }
    return applyBuiltinPure(callee[1], args);
  }
  const f = evalPure(callee, env, stats);
  const args = t.slice(2).map((a) => evalPure(a, env, stats));
  const e = new Map(f.env);
  f.params.forEach((p, i) => e.set(p, args[i]));
  return evalPure(f.body, e, stats);
}

// ---------- CPS evaluator (B): op performs through a handler with resumable continuation ----------
class HandlerReject extends Error {}
function evalCPS(term, env, k, handler, stats) {
  stats.steps++;
  if (stats.steps > stats.maxSteps) throw new FuelError("fuel");
  const t = term;
  switch (t[0]) {
    case "num": case "text": case "bool": return k(t[1]);
    case "var": {
      if (!env.has(t[1])) throw new Error("unbound " + t[1]);
      return k(env.get(t[1]));
    }
    case "fn": return k({ closure: true, params: t[1], body: t[2], env: new Map(env) });
    case "list": return evalCPSList(t.slice(1), env, (vals) => k(vals), handler, stats);
    case "rec": {
      const pairs = t[1];
      const build = (i, acc) => {
        if (i === pairs.length) return k(acc);
        return evalCPS(pairs[i][1], env, (v) => build(i + 1, { ...acc, [pairs[i][0]]: v }), handler, stats);
      };
      return build(0, {});
    }
    case "let":
      return evalCPS(t[2], env, (v) => {
        const e2 = new Map(env); e2.set(t[1], v);
        return evalCPS(t[3], e2, k, handler, stats);
      }, handler, stats);
    case "if":
      return evalCPS(t[1], env, (c) => evalCPS(c ? t[2] : t[3], env, k, handler, stats), handler, stats);
    case "op": {
      return evalCPSList(t.slice(3), env, (args) => {
        const req = { cap: t[1], op: t[2], args };
        return handler.onOp(req, (v) => k(v), stats);
      }, handler, stats);
    }
    case "call": return evalCPSCall(t, env, k, handler, stats);
    default: throw new Error("bad term " + t[0]);
  }
}
function evalCPSList(terms, env, k, handler, stats) {
  const go = (i, acc) => {
    if (i === terms.length) return k(acc);
    return evalCPS(terms[i], env, (v) => go(i + 1, [...acc, v]), handler, stats);
  };
  return go(0, []);
}
function evalCPSCall(t, env, k, handler, stats) {
  const callee = t[1];
  if (callee[0] === "var" && BUILTINS.has(callee[1])) {
    return evalCPSList(t.slice(2), env, (args) => {
      const name = callee[1];
      if (name === "range") return k(Array.from({ length: Math.max(0, Math.floor(args[0])) }, (_, i) => i));
      if (name === "map") {
        const list = args[0], cl = args[1];
        const out = [];
        const go = (i) => {
          if (i === list.length) return k(out);
          return applyClosureCPS(cl, [list[i]], (v) => { out.push(v); return go(i + 1); }, handler, stats);
        };
        return go(0);
      }
      if (name === "fold") {
        const list = args[0], cl = args[1];
        let acc = args[2];
        const go = (i) => {
          if (i === list.length) return k(acc);
          return applyClosureCPS(cl, [acc, list[i]], (v) => { acc = v; return go(i + 1); }, handler, stats);
        };
        return go(0);
      }
      return k(applyBuiltinPure(name, args));
    }, handler, stats);
  }
  return evalCPS(callee, env, (f) => {
    return evalCPSList(t.slice(2), env, (args) => {
      const e = new Map(f.env);
      f.params.forEach((p, i) => e.set(p, args[i]));
      return evalCPS(f.body, e, k, handler, stats);
    }, handler, stats);
  }, handler, stats);
}
function applyClosureCPS(cl, args, k, handler, stats) {
  const e = new Map(cl.env);
  cl.params.forEach((p, i) => e.set(p, args[i]));
  return evalCPS(cl.body, e, k, handler, stats);
}

// ---------- Handlers ----------
function collectHandler() {
  const recorded = [];
  return {
    recorded,
    handler: {
      onOp(req, resume) {
        // The collect handler is exactly "planning": turn an operation into an
        // inspectable value and continue once, without executing anything.
        recorded.push(mkAction(req.cap, req.op, req.args));
        return resume(UNIT);
      },
    },
  };
}
function simulateHandler() {
  const trace = [];
  return {
    trace,
    handler: { onOp(req, resume) { trace.push(req); return resume(UNIT); } },
  };
}
function directHandler({ allowedOps = null, failAt = -1 } = {}) {
  const state = { executed: 0, denied: null, failed: null };
  return {
    state,
    handler: {
      onOp(req, resume, stats) {
        const key = req.cap + "." + req.op;
        if (state.denied || state.failed) throw new HandlerReject(state.denied || state.failed);
        if (allowedOps && !allowedOps.has(key)) { state.denied = "DENIED:" + key; throw new HandlerReject(state.denied); }
        const a = mkAction(req.cap, req.op, req.args);
        const v = validateAction(a);
        if (!v.ok) { state.denied = v.error; throw new HandlerReject(v.error); }
        if (stats.effectIndex === failAt) { state.failed = "EXECUTOR_THREW"; throw new HandlerReject(state.failed); }
        stats.effectIndex++;
        state.executed++;
        return resume(UNIT);
      },
    },
  };
}
function chooseHandler() {
  const stats = { branches: 0 };
  return {
    stats,
    handler: {
      onOp(req, resume) {
        if (req.cap !== "search" || req.op !== "choose") throw new Error("bad choose");
        const opts = req.args[0];
        let out = [];
        for (const o of opts) {
          stats.branches++;
          out = out.concat(resume(o));
        }
        return out;
      },
    },
  };
}

// ---------- Programs (same AST interpreted two ways) ----------
const w1Star = ["call", V("flatten"), call(V("map"), call(V("range"), N(36)), fn(["i"], L(op("turtle", "forward", N(40)), op("turtle", "turn", N(170)))))];
const w2Pattern = (() => {
  const notes = call(V("map"), call(V("range"), N(8)), fn(["i"], op("music", "note", R({ pitch: call(V("add"), N(60), V("i")), vel: N(0.8) }))));
  return ["let", "ns", notes, call(V("flatten"), L(V("ns"), call(V("reverse"), V("ns"))))];
})();
// Three ops where the second is schema-invalid (turn 999).
const w3InvalidMiddle = L(op("turtle", "forward", N(10)), op("turtle", "turn", N(999)), op("turtle", "forward", N(10)));
// Multi-shot choice: 2 x 2 outcomes.
const wChoice = ["let", "x", op("search", "choose", L(N(1), N(2))), ["let", "y", op("search", "choose", L(N(10), N(20))), L(V("x"), V("y"))]];

function runPure(term, maxSteps = 50000) {
  const stats = { steps: 0, maxSteps };
  const value = evalPure(term, new Map(), stats);
  return { value, stats };
}
function planFromValue(v) {
  if (Array.isArray(v)) return v.filter(isAction);
  if (v && typeof v === "object" && Array.isArray(v.actions)) return v.actions;
  return [];
}
function runCPS(term, handler, maxSteps = 200000) {
  const stats = { steps: 0, maxSteps, effectIndex: 0 };
  const results = evalCPS(term, new Map(), (v) => [v], handler, stats);
  return { results, stats };
}

function programBytes(term) {
  // Canonical compact JSON size as a deterministic size proxy, not an LLM token count.
  return JSON.stringify(term).length;
}

export function run() {
  const programs = [
    { name: "w1-turtle-star", term: w1Star },
    { name: "w2-music-pattern", term: w2Pattern },
    { name: "w3-invalid-middle", term: w3InvalidMiddle },
  ];
  const perProgram = [];
  for (const p of programs) {
    const pureR = runPure(p.term);
    const plan = planFromValue(pureR.value);
    const v = validatePlan(plan);
    const exec = executePlan(plan);
    const collect = collectHandler();
    const cpsCollect = runCPS(p.term, collect.handler);
    const cpsPlan = collect.recorded;
    const sim = simulateHandler();
    const cpsSim = runCPS(p.term, sim.handler);
    const tPure = bench(() => runPure(p.term), 100);
    const tCPS = bench(() => runCPS(p.term, collectHandler().handler), 100);
    perProgram.push({
      name: p.name,
      astNodes: nodeSize(p.term),
      astJsonBytes: programBytes(p.term),
      pureSteps: pureR.stats.steps,
      pureActions: plan.length,
      pureValidation: v,
      pureExec: exec,
      cpsSteps: cpsCollect.stats.steps,
      cpsCollectedActions: cpsPlan.length,
      cpsValuesSameActionCount: cpsPlan.length === plan.length,
      simulateTraceLength: sim.trace.length,
      pureMedianMs: round(tPure.medianMs, 4),
      cpsMedianMs: round(tCPS.medianMs, 4),
      cpsOverhead: Number((tCPS.medianMs / tPure.medianMs).toFixed(2)),
    });
  }

  // Validation-timing contrast on the invalid-middle program.
  const invalidTerm = w3InvalidMiddle;
  const pureInvalid = runPure(invalidTerm);
  const planInvalid = planFromValue(pureInvalid.value);
  const actionOutcome = executePlan(planInvalid);
  const direct = directHandler();
  let directError = null, directResults = 0;
  try {
    directResults = runCPS(invalidTerm, direct.handler).results.length;
  } catch (e) {
    directError = e.message;
  }
  const deniedOutcome = executePlan(planInvalid, { allowedOps: new Set(["turtle.forward"]) });
  const directPolicy = directHandler({ allowedOps: new Set(["turtle.forward"]) });
  let directPolicyError = null;
  try { runCPS(invalidTerm, directPolicy.handler); } catch (e) { directPolicyError = e.message; }

  // Multi-shot handler: nondeterminism as an effect.
  const choose = chooseHandler();
  const chooseRes = runCPS(wChoice, choose.handler);
  const chooseValues = chooseRes.results.filter((r) => Array.isArray(r)).map((r) => r.map((x) => (typeof x === "number" ? x : x)).join(",")).sort();

  // Runtime-failure contrast: validation cannot guarantee executor success.
  // Use a schema-valid plan and make the executor throw on action index 1.
  const validPlan = planFromValue(runPure(L(op("turtle", "forward", N(10)), op("turtle", "forward", N(10)), op("turtle", "forward", N(10)))).value);
  const runtimeFail = executePlan(validPlan, { failAt: 1 });

  // Handler/runtime code size from the MUTATION of same program.
  const lines = {
    pureEvaluator: countLoc(evalPure),
    cpsEvaluatorAndHandlers: countLoc(evalCPS) + countLoc(applyClosureCPS),
    collectHandler: countLoc(collectHandler),
    chooseHandler: countLoc(chooseHandler),
    validatePlan: countLoc(validatePlan),
  };

  return {
    prototype: "effects",
    perProgram,
    validationTiming: {
      program: "w3-invalid-middle",
      actionPlanOutcome: actionOutcome,
      directEffectHandler: { executedBeforeReject: direct.state.executed, error: directError },
      policyDeniedActionPlan: deniedOutcome,
      policyDeniedDirectHandler: { executedBeforeReject: directPolicy.state.executed, error: directPolicyError },
      runtimeExecutorFailure: runtimeFail,
    },
    multiShot: {
      program: "2 independent choose([2])",
      outcomes: chooseRes.results.length,
      branchCount: choose.stats.branches,
      distinctResults: [...new Set(chooseValues)],
      note: "Multi-shot resumption is expressible by CPS handlers; the pure action-value core expresses the same finite enumeration with explicit map/flatten lists instead.",
    },
    loc: lines,
  };
}

function countLoc(fn) {
  return fn.toString().split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("//")).length;
}

const argPath = process.argv[1] ? process.argv[1].replace(/\\/g, "/") : "";
if (import.meta.url === `file:///${argPath.replace(/^\//, "")}` || import.meta.url === `file://${argPath}`) {
  console.log(JSON.stringify(run(), null, 2));
}
