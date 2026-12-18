// SIMON-LOGIC-006 prototype evaluator for variants/match/modules + simple hole patcher.
// Research only; no production imports.
import { linkModules, typeKey } from "./checker.mjs";

export const DEFAULT_EVAL_LIMITS = Object.freeze({
  maxFuel: 50_000,
  maxCallDepth: 32,
  maxAllocations: 10_000,
  maxListLength: 2_000,
  maxStringLength: 8_192,
});
class EvalError extends Error {
  constructor(code, message, span) { super(message); this.code = code; this.span = span; }
}
function normNum(n) { if (!Number.isFinite(n)) throw new EvalError("NON_FINITE_NUMBER", "Non-finite numeric result"); return n === 0 ? 0 : n; }
export function deepEqual(a, b) {
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return a === b;
}
function makeVariant(variant, tag, fields) {
  const clean = Object.create(null);
  for (const f of variant.constructors.find((c) => c.tag === tag)?.fields ?? []) {
    if (f.name in fields) clean[f.name] = fields[f.name];
  }
  return Object.freeze({ __variant: true, type: typeKey(variant), typeName: variant.builtin ? `${variant.name}<${variant.args?.map((a) => a.kind).join(",") ?? ""}>` : variant.name, tag, fields: Object.freeze(clean) });
}
export function toPlainValue(v) {
  if (v && typeof v === "object" && v.__variant) {
    const fields = {};
    for (const [k, val] of Object.entries(v.fields)) fields[k] = toPlainValue(val);
    return { variant: v.typeName ?? v.type, tag: v.tag, fields };
  }
  if (v && typeof v === "object" && v.__action) return { action: v.capability, args: v.args.map(toPlainValue) };
  if (Array.isArray(v)) return v.map(toPlainValue);
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = toPlainValue(val);
    return out;
  }
  return v;
}
class Tracker {
  constructor(limits) { this.limits = limits; this.fuelUsed = 0; this.allocationsUsed = 0; this.callDepth = 0; this.maxCallDepthReached = 0; }
  burn(n = 1, span) { this.fuelUsed += n; if (this.fuelUsed > this.limits.maxFuel) throw new EvalError("FUEL_EXHAUSTED", `Evaluation exceeded maxFuel (${this.limits.maxFuel})`, span); }
  alloc(n = 1, span) { this.allocationsUsed += n; if (this.allocationsUsed > this.limits.maxAllocations) throw new EvalError("ALLOCATION_LIMIT", `Allocations exceeded maxAllocations (${this.limits.maxAllocations})`, span); }
  enter(span) { this.callDepth++; if (this.callDepth > this.maxCallDepthReached) this.maxCallDepthReached = this.callDepth; if (this.callDepth > this.limits.maxCallDepth) throw new EvalError("CALL_DEPTH_EXCEEDED", `Call depth exceeded maxCallDepth (${this.limits.maxCallDepth})`, span); }
  leave() { this.callDepth--; }
  metrics() { return { fuelUsed: this.fuelUsed, fuelLimit: this.limits.maxFuel, allocationsUsed: this.allocationsUsed, allocationsLimit: this.limits.maxAllocations, maxCallDepthReached: this.maxCallDepthReached, callDepthLimit: this.limits.maxCallDepth }; }
}

export function evaluateProgram(checkedOrReport, fnName, args = [], options = {}) {
  const report = checkedOrReport.report ?? checkedOrReport;
  if (!report || !report._internal) return { ok: false, error: { code: "INVALID_CHECKED_PROGRAM", message: "Expected link/check result" }, metrics: null };
  if (!report.ok) return { ok: false, error: { code: "PROGRAM_INVALID", message: "Cannot evaluate invalid linked program" }, metrics: null };
  if (report.status === "incomplete") return { ok: false, error: { code: "PROGRAM_INCOMPLETE", message: "Cannot evaluate incomplete program with typed holes" }, metrics: null };
  const limits = { ...DEFAULT_EVAL_LIMITS, ...(options.limits ?? {}) };
  const tracker = new Tracker(limits);
  const { linked } = report._internal;
  const moduleId = options.moduleId ?? report.entryId ?? report.order?.[report.order.length - 1];
  const mod = linked.get(moduleId);
  if (!mod) return { ok: false, error: { code: "UNKNOWN_MODULE", message: `Unknown module '${moduleId}'` }, metrics: tracker.metrics() };
  const sig = mod.localFns.get(fnName);
  if (!sig) return { ok: false, error: { code: "UNKNOWN_FUNCTION", message: `Unknown function '${moduleId}.${fnName}'` }, metrics: tracker.metrics() };
  const matchPattern = (pat, value, bindings) => {
    if (!pat || pat.p === "wild") { if (pat?.bind) bindings[pat.bind] = value; return true; }
    if (!value || !value.__variant || value.tag !== pat.tag) return false;
    for (const [field, sub] of Object.entries(pat.fields ?? {})) {
      const v = value.fields[field];
      if (!matchPattern(sub, v, bindings)) return false;
    }
    return true;
  };
  const evalBlock = (block, env) => {
    const local = new Map(env);
    for (const l of block.lets) local.set(l.name, evalExpr(l.value, local, mod));
    return evalExpr(block.result, local, mod);
  };
  const invoke = (targetMod, targetSig, argv, span) => {
    tracker.burn(1, span);
    tracker.enter(span);
    try {
      const env = new Map();
      for (let i = 0; i < targetSig.params.length; i++) env.set(targetSig.params[i].name, argv[i]);
      return evalBlock(targetSig.decl.body, env);
    } finally { tracker.leave(); }
  };
  const evalExpr = (expr, env, curMod) => {
    tracker.burn(1, expr.span);
    switch (expr.kind) {
      case "NumLit": return expr.value;
      case "TextLit": return expr.value;
      case "BoolLit": return expr.value;
      case "HoleExpr": throw new EvalError("UNRESOLVED_HOLE", `Cannot evaluate hole ?${expr.name}`, expr.span);
      case "Ident": {
        if (env.has(expr.name)) return env.get(expr.name);
        if (expr.resolvedCtor) return makeVariant(expr.resolvedCtor.variant, expr.resolvedCtor.tag, {});
        throw new EvalError("UNDEFINED_IDENTIFIER", `Unbound identifier '${expr.name}'`, expr.span);
      }
      case "ListLit": {
        if (expr.items.length > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", `List exceeds maxListLength (${limits.maxListLength})`, expr.span);
        tracker.alloc(1, expr.span);
        return Object.freeze(expr.items.map((x) => evalExpr(x, env, curMod)));
      }
      case "RecordLit": {
        const rec = Object.create(null);
        for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env, curMod);
        tracker.alloc(1, expr.span);
        return Object.freeze(rec);
      }
      case "Field": {
        const obj = evalExpr(expr.target, env, curMod);
        if (!obj || typeof obj !== "object" || !(expr.field in obj)) throw new EvalError("UNKNOWN_FIELD", `Unknown field '${expr.field}'`, expr.span);
        return obj[expr.field];
      }
      case "Unary": {
        const v = evalExpr(expr.operand, env, curMod);
        return expr.op === "-" ? normNum(-v) : !v;
      }
      case "Binary": {
        if (expr.op === "&&") { const l = evalExpr(expr.left, env, curMod); return l ? evalExpr(expr.right, env, curMod) : false; }
        if (expr.op === "||") { const l = evalExpr(expr.left, env, curMod); return l ? true : evalExpr(expr.right, env, curMod); }
        const l = evalExpr(expr.left, env, curMod), r = evalExpr(expr.right, env, curMod);
        switch (expr.op) {
          case "+": return normNum(l + r);
          case "-": return normNum(l - r);
          case "*": return normNum(l * r);
          case "/": if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Division by zero", expr.span); return normNum(l / r);
          case "%": if (r === 0) throw new EvalError("DIVISION_BY_ZERO", "Modulo by zero", expr.span); return normNum(l % r);
          case "++": {
            const s = l + r;
            if (s.length > limits.maxStringLength) throw new EvalError("STRING_TOO_LONG", `String exceeds maxStringLength (${limits.maxStringLength})`, expr.span);
            tracker.alloc(1, expr.span); return s;
          }
          case "==": return deepEqual(l, r);
          case "!=": return !deepEqual(l, r);
          case "<": return l < r;
          case "<=": return l <= r;
          case ">": return l > r;
          case ">=": return l >= r;
        }
        throw new EvalError("BAD_OPERATOR", expr.op, expr.span);
      }
      case "If": return evalExpr(expr.cond, env, curMod) ? evalBlock(expr.thenBlock, env) : evalBlock(expr.elseBlock, env);
      case "Ctor": {
        const variant = expr.resolvedCtor.variant;
        const fields = {};
        for (const f of expr.fields) fields[f.name] = evalExpr(f.value, env, curMod);
        tracker.alloc(1, expr.span);
        return makeVariant(variant, expr.tag, fields);
      }
      case "Match": {
        const value = evalExpr(expr.scrutinee, env, curMod);
        for (const arm of expr.arms) {
          const bindings = {};
          if (matchPattern(arm.resolvedPattern, value, bindings)) {
            const local = new Map(env);
            for (const [k, v] of Object.entries(bindings)) local.set(k, v);
            return evalExpr(arm.body, local, curMod);
          }
        }
        throw new EvalError("MATCH_NO_CASE", `No match arm matched variant '${value?.tag ?? "?"}'`, expr.span);
      }
      case "Call": {
        const rc = expr.resolvedCall;
        if (rc?.kind === "capability") {
          const argv = expr.args.map((a) => evalExpr(a, env, curMod));
          tracker.alloc(1, expr.span);
          return Object.freeze({ __action: true, capability: rc.capability, args: Object.freeze(argv) });
        }
        if (rc?.kind === "moduleFn" || rc?.kind === "localFn") {
          const targetMod = linked.get(rc.moduleId);
          const targetSig = targetMod?.localFns.get(rc.fnName);
          if (!targetSig) throw new EvalError("UNKNOWN_FUNCTION", `Missing resolved function '${rc.moduleId}.${rc.fnName}'`, expr.span);
          const argv = expr.args.map((a) => evalExpr(a, env, curMod));
          if (argv.length !== targetSig.params.length) throw new EvalError("ARITY_MISMATCH", `Arity mismatch calling '${rc.fnName}'`, expr.span);
          return invoke(targetMod, targetSig, argv, expr.span);
        }
        // Builtins
        if (expr.callee === "len") { const list = evalExpr(expr.args[0], env, curMod); return list.length; }
        if (expr.callee === "at") {
          const list = evalExpr(expr.args[0], env, curMod); const idx = evalExpr(expr.args[1], env, curMod);
          if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) throw new EvalError("INDEX_OUT_OF_BOUNDS", `Index ${idx} out of bounds (len ${list.length})`, expr.span);
          return list[idx];
        }
        if (expr.callee === "concat") {
          const a = evalExpr(expr.args[0], env, curMod), b = evalExpr(expr.args[1], env, curMod);
          if (a.length + b.length > limits.maxListLength) throw new EvalError("LIST_TOO_LONG", `concat exceeds maxListLength (${limits.maxListLength})`, expr.span);
          tracker.burn(Math.max(1, a.length + b.length), expr.span); tracker.alloc(1, expr.span);
          return Object.freeze([...a, ...b]);
        }
        if (expr.callee === "abs") return normNum(Math.abs(evalExpr(expr.args[0], env, curMod)));
        if (expr.callee === "num_to_text") return String(evalExpr(expr.args[0], env, curMod));
        if (expr.callee === "bool_to_text") return evalExpr(expr.args[0], env, curMod) ? "true" : "false";
        throw new EvalError("UNKNOWN_FUNCTION", `Unknown call '${expr.qualifier ? expr.qualifier + "." : ""}${expr.callee}'`, expr.span);
      }
    }
    throw new EvalError("BAD_EXPR", `Unsupported expression ${expr.kind}`, expr.span);
  };
  try {
    const argumentsTyped = args.map((a) => convertInputValue(a, sig.params[args.indexOf(a)]?.type));
    const value = invoke(mod, sig, args, sig.decl.span);
    return { ok: true, value, plain: toPlainValue(value), metrics: tracker.metrics() };
  } catch (e) {
    if (e instanceof EvalError) return { ok: false, error: { code: e.code, message: e.message, span: e.span }, metrics: tracker.metrics() };
    throw e;
  }
}
function convertInputValue(v) {
  // Prototype accepts primitives/lists/records/variant values already in JS form.
  return v;
}

export function patchHole(source, hole, replacement) {
  if (!hole || !hole.span) return { ok: false, code: "INVALID_HOLE", message: "Hole metadata with span is required" };
  const { start, end } = hole.span;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.length || start > end) return { ok: false, code: "INVALID_HOLE_SPAN", message: "Hole span is outside source" };
  const current = source.slice(start, end);
  if (current !== `?${hole.name}`) return { ok: false, code: "STALE_HOLE", message: `Hole span no longer contains ?${hole.name} (found ${JSON.stringify(current)})` };
  if (typeof replacement !== "string" || replacement.length === 0) return { ok: false, code: "INVALID_REPLACEMENT", message: "Replacement source must be non-empty text" };
  return { ok: true, source: source.slice(0, start) + replacement + source.slice(end) };
}
