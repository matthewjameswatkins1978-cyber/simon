import { isCheckedProgramAuthentic } from "./checker.js";
import {
  addBytes,
  ByteBudget,
  DataBoundaryError,
  exportBoundedJsonWithBudget,
  snapshotPlainValue,
  snapshotUntypedPlainData,
  utf8ByteLength,
  validateScalarConstraint,
} from "./data.js";
import {
  ActionValue,
  BlockExpr,
  CapabilityContract,
  CheckedFnSig,
  CheckedProgram,
  Expr,
  isActionValue,
  isUnitValue,
  Limits,
  PlannedAction,
  PlanResult,
  ResourceMetrics,
  SimonValue,
  Span,
  UNIT_VALUE,
} from "./types.js";

class EvalError extends Error {
  constructor(readonly code: string, message: string, readonly span?: Span) {
    super(message);
  }
}

function normNum(n: number): number {
  if (!Number.isFinite(n)) {
    throw new EvalError("NON_FINITE_NUMBER", `Numeric result is not finite (${String(n)})`);
  }
  return n === 0 ? 0 : n;
}

class Tracker {
  fuelUsed = 0;
  allocationsUsed = 0;
  callDepth = 0;
  maxCallDepthReached = 0;
  actionCount = 0;

  constructor(readonly limits: Limits) {}

  burnFuel(amount = 1, span?: Span): void {
    this.fuelUsed += amount;
    if (this.fuelUsed > this.limits.maxFuel) {
      throw new EvalError("FUEL_EXHAUSTED", `Evaluation exceeded maxFuel (${this.limits.maxFuel})`, span);
    }
  }

  alloc(count = 1, span?: Span): void {
    this.allocationsUsed += count;
    if (this.allocationsUsed > this.limits.maxAllocations) {
      throw new EvalError("ALLOCATION_LIMIT", `Allocations exceeded maxAllocations (${this.limits.maxAllocations})`, span);
    }
  }

  enterCall(span?: Span): void {
    this.callDepth++;
    if (this.callDepth > this.maxCallDepthReached) this.maxCallDepthReached = this.callDepth;
    if (this.callDepth > this.limits.maxCallDepth) {
      throw new EvalError("CALL_DEPTH_EXCEEDED", `Call depth exceeded maxCallDepth (${this.limits.maxCallDepth})`, span);
    }
  }

  leaveCall(): void {
    this.callDepth--;
  }

  metrics(): ResourceMetrics {
    return {
      fuelUsed: this.fuelUsed,
      fuelLimit: this.limits.maxFuel,
      allocationsUsed: this.allocationsUsed,
      allocationsLimit: this.limits.maxAllocations,
      maxCallDepthReached: this.maxCallDepthReached,
      actionCount: this.actionCount,
    };
  }
}

function valuesEqual(a: SimonValue, b: SimonValue, tracker: Tracker, depth = 0): boolean {
  if (depth > tracker.limits.maxNesting) {
    throw new EvalError("INPUT_TOO_DEEP", `Equality comparison exceeds maxNesting (${tracker.limits.maxNesting})`);
  }
  tracker.burnFuel();
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (isUnitValue(a) && isUnitValue(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!valuesEqual(a[i]!, b[i]!, tracker, depth + 1)) return false;
    }
    return true;
  }
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    if (isActionValue(a) || isActionValue(b)) {
      if (!isActionValue(a) || !isActionValue(b)) return false;
      return a.capability === b.capability && a.version === b.version && valuesEqual(a.args, b.args, tracker, depth + 1);
    }
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (const k of ak) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!valuesEqual((a as Record<string, SimonValue>)[k]!, (b as Record<string, SimonValue>)[k]!, tracker, depth + 1)) return false;
    }
    return true;
  }
  return false;
}

function validateCapabilityArgValue(
  contract: CapabilityContract,
  idx: number,
  val: SimonValue,
  span: Span,
  depth = 0,
  maxDepth = 32
): void {
  if (depth > maxDepth) {
    throw new EvalError("INPUT_TOO_DEEP", `Capability argument exceeds maxNesting (${maxDepth})`, span);
  }
  const p = contract.parameters[idx]!;
  const checkNested = (v: SimonValue, d: number): void => {
    if (d > maxDepth) throw new EvalError("INPUT_TOO_DEEP", `Capability argument exceeds maxNesting (${maxDepth})`, span);
    if (isActionValue(v)) {
      throw new EvalError("NESTED_ACTION_FORBIDDEN", "Action values cannot be nested inside capability arguments", span);
    }
    if (typeof v === "number" && !Number.isFinite(v)) {
      throw new EvalError("NON_FINITE_NUMBER", `Non-finite argument for '${p.name}'`, span);
    }
    if (Array.isArray(v)) {
      for (const item of v) checkNested(item, d + 1);
    } else if (typeof v === "object" && v !== null && !isUnitValue(v)) {
      for (const k of Object.keys(v)) checkNested((v as Record<string, SimonValue>)[k]!, d + 1);
    }
  };
  checkNested(val, depth);
  if (typeof val === "number" || typeof val === "string") {
    const err = validateScalarConstraint(p, val, contract.name);
    if (err) throw new EvalError(err.code, err.message, span);
  }
}

export function plan(
  checked: CheckedProgram,
  eventName: string,
  eventPayload: unknown = null,
  state: unknown = null,
  overrideLimits?: Partial<Limits>
): PlanResult {
  const limits: Limits = { ...checked.limits, ...overrideLimits };
  const tracker = new Tracker(limits);

  if (!isCheckedProgramAuthentic(checked)) {
    return {
      ok: false,
      error: { code: "UNVERIFIED_PROGRAM", message: "Program was not produced by Simon's checker" },
      metrics: tracker.metrics(),
    };
  }

  if (checked.status !== "valid" || !checked.ast) {
    return {
      ok: false,
      error: {
        code: checked.status === "incomplete" ? "PROGRAM_INCOMPLETE" : "PROGRAM_INVALID",
        message: `Cannot plan ${checked.status} program`,
      },
      metrics: tracker.metrics(),
    };
  }

  const handler = checked.handlers.get(eventName);
  if (!handler) {
    return {
      ok: false,
      error: { code: "UNKNOWN_EVENT", message: `No handler registered for event '${eventName}'` },
      metrics: tracker.metrics(),
    };
  }

  try {
    const scope = new Map<string, SimonValue>();
    let inputStatePlain: unknown = null;

    const importOpts = {
      maxDepth: limits.maxNesting,
      maxListLength: limits.maxListLength,
      maxRecordFields: limits.maxRecordFields,
      maxStringLength: limits.maxStringLength,
      freeze: true,
      onStep: () => tracker.burnFuel(1),
    };

    if (handler.mode === "stateless") {
      if (state !== null && state !== undefined) {
        inputStatePlain = snapshotUntypedPlainData(state, limits.maxStateBytes, limits.maxNesting);
      }
      if (handler.eventType && handler.decl.params[0]) {
        const evBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
        scope.set(handler.decl.params[0].name, snapshotPlainValue(eventPayload, handler.eventType, evBudget, "event", importOpts));
      }
    } else if (handler.mode === "event_transition") {
      if (handler.eventType && handler.decl.params[0]) {
        const evBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
        scope.set(handler.decl.params[0].name, snapshotPlainValue(eventPayload, handler.eventType, evBudget, "event", importOpts));
      }
    } else {
      const stateBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      const sVal = snapshotPlainValue(state, handler.stateType!, stateBudget, "state", importOpts);
      const evBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxActionPayloadBytes, errorCode: "INVALID_INPUT" };
      scope.set(handler.decl.params[0]!.name, sVal);
      scope.set(handler.decl.params[1]!.name, snapshotPlainValue(eventPayload, handler.eventType!, evBudget, "event", importOpts));
      const outStateBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      inputStatePlain = exportBoundedJsonWithBudget(sVal, outStateBudget, limits.maxNesting);
    }

    const invokeUserFn = (sig: CheckedFnSig, args: readonly SimonValue[], span?: Span): SimonValue => {
      tracker.enterCall(span);
      try {
        const fnScope = new Map<string, SimonValue>();
        for (let i = 0; i < sig.params.length; i++) {
          fnScope.set(sig.params[i]!.name, args[i]!);
        }
        return evalBlock(sig.decl.body, fnScope);
      } finally {
        tracker.leaveCall();
      }
    };

    const invokePureLibFn = (
      fn: import("./types.js").PureFnContract,
      args: readonly SimonValue[],
      span: Span
    ): SimonValue => {
      tracker.burnFuel(1, span);
      try {
        const res = fn.impl(args, {
          burnFuel: (amt = 1) => tracker.burnFuel(amt, span),
          alloc: (cnt = 1) => tracker.alloc(cnt, span),
          limits,
        });
        if (typeof res === "number") return normNum(res);
        if (typeof res === "string" && res.length > limits.maxStringLength) {
          throw new EvalError("STRING_TOO_LONG", `Pure function '${fn.name}' exceeded maxStringLength`, span);
        }
        if (Array.isArray(res) && res.length > limits.maxListLength) {
          throw new EvalError("LIST_TOO_LONG", `Pure function '${fn.name}' exceeded maxListLength`, span);
        }
        return res;
      } catch (e) {
        if (e instanceof EvalError || e instanceof DataBoundaryError) throw e;
        throw new EvalError("PURE_LIB_ERROR", e instanceof Error ? e.message : String(e), span);
      }
    };

    const evalBlock = (block: BlockExpr, env: Map<string, SimonValue>): SimonValue => {
      const local = new Map(env);
      for (const l of block.lets) {
        local.set(l.name, evalExpr(l.value, local));
      }
      return evalExpr(block.result, local);
    };

    const evalBuiltin = (name: string, args: readonly Expr[], env: Map<string, SimonValue>, span: Span): SimonValue => {
      switch (name) {
        case "map":
        case "filter": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const fnSig = checked.functions.get((args[1] as { name: string }).name)!;
          const out: SimonValue[] = [];
          for (const item of list) {
            tracker.burnFuel(1, span);
            const r = invokeUserFn(fnSig, [item], span);
            if (name === "map") out.push(r);
            else if (r === true) out.push(item);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "map_ctx":
        case "filter_ctx": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const ctx = evalExpr(args[1]!, env);
          const fnSig = checked.functions.get((args[2] as { name: string }).name)!;
          const out: SimonValue[] = [];
          for (const item of list) {
            tracker.burnFuel(1, span);
            const r = invokeUserFn(fnSig, [item, ctx], span);
            if (name === "map_ctx") out.push(r);
            else if (r === true) out.push(item);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "fold": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          let acc = evalExpr(args[1]!, env);
          const fnSig = checked.functions.get((args[2] as { name: string }).name)!;
          for (const item of list) {
            tracker.burnFuel(1, span);
            acc = invokeUserFn(fnSig, [acc, item], span);
          }
          return acc;
        }
        case "repeat": {
          const count = evalExpr(args[0]!, env) as number;
          const val = evalExpr(args[1]!, env);
          if (!Number.isInteger(count) || count < 0) {
            throw new EvalError("INVALID_ARGUMENT", `repeat count must be a non-negative integer, got ${count}`, span);
          }
          if (count > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `repeat(${count}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out: SimonValue[] = [];
          for (let i = 0; i < count; i++) {
            tracker.burnFuel(1, span);
            out.push(val);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "concat": {
          const a = evalExpr(args[0]!, env) as readonly SimonValue[];
          const b = evalExpr(args[1]!, env) as readonly SimonValue[];
          if (a.length + b.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `concat length ${a.length + b.length} exceeds maxListLength (${limits.maxListLength})`, span);
          }
          tracker.burnFuel(Math.max(1, a.length + b.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...a, ...b]);
        }
        case "flatten": {
          const lists = evalExpr(args[0]!, env) as readonly (readonly SimonValue[])[];
          const out: SimonValue[] = [];
          for (const sub of lists) {
            tracker.burnFuel(1, span);
            if (out.length + sub.length > limits.maxListLength) {
              throw new EvalError("LIST_TOO_LONG", `flatten exceeds maxListLength (${limits.maxListLength})`, span);
            }
            for (const item of sub) {
              tracker.burnFuel(1, span);
              out.push(item);
            }
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "range": {
          const start = evalExpr(args[0]!, env) as number;
          const end = evalExpr(args[1]!, env) as number;
          if (!Number.isInteger(start) || !Number.isInteger(end)) {
            throw new EvalError("INVALID_ARGUMENT", `range bounds must be integers`, span);
          }
          const len = Math.max(0, end - start);
          if (len > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `range(${start}, ${end}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out: number[] = [];
          for (let v = start; v < end; v++) {
            tracker.burnFuel(1, span);
            out.push(v === 0 ? 0 : v);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "len":
          return (evalExpr(args[0]!, env) as readonly SimonValue[]).length;
        case "at": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const idx = evalExpr(args[1]!, env) as number;
          if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Index ${idx} out of bounds for list of length ${list.length}`, span);
          }
          return list[idx]!;
        }
        case "at_or": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const idx = evalExpr(args[1]!, env) as number;
          const fallback = evalExpr(args[2]!, env);
          if (!Number.isInteger(idx)) {
            throw new EvalError("INVALID_ARGUMENT", `at_or index must be an integer, got ${idx}`, span);
          }
          return idx >= 0 && idx < list.length ? list[idx]! : fallback;
        }
        case "reverse": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          tracker.burnFuel(Math.max(1, list.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...list].reverse());
        }
        case "slice": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const start = evalExpr(args[1]!, env) as number;
          const end = evalExpr(args[2]!, env) as number;
          if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Invalid slice [${start}, ${end}) for list of length ${list.length}`, span);
          }
          tracker.burnFuel(Math.max(1, end - start), span);
          tracker.alloc(1, span);
          return Object.freeze(list.slice(start, end));
        }
        case "contains": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const target = evalExpr(args[1]!, env);
          for (const item of list) {
            tracker.burnFuel(1, span);
            if (valuesEqual(item, target, tracker)) return true;
          }
          return false;
        }
        case "zip_with": {
          const a = evalExpr(args[0]!, env) as readonly SimonValue[];
          const b = evalExpr(args[1]!, env) as readonly SimonValue[];
          if (a.length !== b.length) {
            throw new EvalError("LENGTH_MISMATCH", `zip_with requires equal-length lists (${a.length} != ${b.length})`, span);
          }
          const fnSig = checked.functions.get((args[2] as { name: string }).name)!;
          const out: SimonValue[] = [];
          for (let i = 0; i < a.length; i++) {
            tracker.burnFuel(1, span);
            out.push(invokeUserFn(fnSig, [a[i]!, b[i]!], span));
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "scan": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          let acc = evalExpr(args[1]!, env);
          const fnSig = checked.functions.get((args[2] as { name: string }).name)!;
          if (list.length + 1 > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `scan output exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out: SimonValue[] = [acc];
          for (const item of list) {
            tracker.burnFuel(1, span);
            acc = invokeUserFn(fnSig, [acc, item], span);
            out.push(acc);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "rotate": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const k = evalExpr(args[1]!, env) as number;
          if (!Number.isInteger(k)) {
            throw new EvalError("INVALID_ARGUMENT", `rotate shift must be an integer, got ${k}`, span);
          }
          tracker.burnFuel(Math.max(1, list.length), span);
          tracker.alloc(1, span);
          if (list.length === 0) return Object.freeze([]);
          const shift = ((k % list.length) + list.length) % list.length;
          return Object.freeze([...list.slice(shift), ...list.slice(0, shift)]);
        }
        case "interleave": {
          const a = evalExpr(args[0]!, env) as readonly SimonValue[];
          const b = evalExpr(args[1]!, env) as readonly SimonValue[];
          if (a.length + b.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `interleave exceeds maxListLength (${limits.maxListLength})`, span);
          }
          tracker.burnFuel(Math.max(1, a.length + b.length), span);
          tracker.alloc(1, span);
          const out: SimonValue[] = [];
          const n = Math.max(a.length, b.length);
          for (let i = 0; i < n; i++) {
            if (i < a.length) out.push(a[i]!);
            if (i < b.length) out.push(b[i]!);
          }
          return Object.freeze(out);
        }
        case "cycle": {
          const list = evalExpr(args[0]!, env) as readonly SimonValue[];
          const n = evalExpr(args[1]!, env) as number;
          if (!Number.isInteger(n) || n < 0) {
            throw new EvalError("INVALID_ARGUMENT", `cycle count must be non-negative integer, got ${n}`, span);
          }
          if (n > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `cycle(${n}) exceeds maxListLength (${limits.maxListLength})`, span);
          }
          if (list.length === 0 && n > 0) {
            throw new EvalError("EMPTY_CYCLE", "Cannot cycle an empty list to positive length", span);
          }
          const out: SimonValue[] = [];
          for (let i = 0; i < n; i++) {
            tracker.burnFuel(1, span);
            out.push(list[i % list.length]!);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "euclid": {
          const hits = evalExpr(args[0]!, env) as number;
          const steps = evalExpr(args[1]!, env) as number;
          if (!Number.isInteger(hits) || !Number.isInteger(steps) || steps <= 0 || hits < 0 || hits > steps) {
            throw new EvalError("INVALID_ARGUMENT", `euclid(${hits}, ${steps}) requires 0 <= hits <= steps and steps >= 1`, span);
          }
          if (steps > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `euclid steps ${steps} exceeds maxListLength (${limits.maxListLength})`, span);
          }
          const out: boolean[] = [];
          for (let i = 0; i < steps; i++) {
            tracker.burnFuel(1, span);
            out.push(((i * hits) % steps) < hits);
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "abs": return normNum(Math.abs(evalExpr(args[0]!, env) as number));
        case "min": return normNum(Math.min(evalExpr(args[0]!, env) as number, evalExpr(args[1]!, env) as number));
        case "max": return normNum(Math.max(evalExpr(args[0]!, env) as number, evalExpr(args[1]!, env) as number));
        case "clamp": {
          const x = evalExpr(args[0]!, env) as number;
          const lo = evalExpr(args[1]!, env) as number;
          const hi = evalExpr(args[2]!, env) as number;
          if (lo > hi) throw new EvalError("INVALID_RANGE", `clamp min ${lo} > max ${hi}`, span);
          return normNum(Math.min(Math.max(x, lo), hi));
        }
        case "floor": return normNum(Math.floor(evalExpr(args[0]!, env) as number));
        case "ceil": return normNum(Math.ceil(evalExpr(args[0]!, env) as number));
        case "round": return normNum(Math.round(evalExpr(args[0]!, env) as number));
        case "sqrt": {
          const x = evalExpr(args[0]!, env) as number;
          if (x < 0) throw new EvalError("NON_FINITE_NUMBER", `sqrt(${x}) is not a real finite number`, span);
          return normNum(Math.sqrt(x));
        }
        case "sin": return normNum(Math.sin(evalExpr(args[0]!, env) as number));
        case "cos": return normNum(Math.cos(evalExpr(args[0]!, env) as number));
        case "num_to_text": return String(normNum(evalExpr(args[0]!, env) as number));
        case "bool_to_text": return evalExpr(args[0]!, env) ? "true" : "false";
        case "str_len": return (evalExpr(args[0]!, env) as string).length;
        default:
          throw new EvalError("UNKNOWN_BUILTIN", `Unknown builtin '${name}'`, span);
      }
    };

    const evalExpr = (expr: Expr, env: Map<string, SimonValue>): SimonValue => {
      tracker.burnFuel(1, expr.span);
      switch (expr.kind) {
        case "NumLit": return expr.value;
        case "BoolLit": return expr.value;
        case "TextLit": return expr.value;
        case "UnitLit": return UNIT_VALUE;
        case "Ident": return env.get(expr.name)!;
        case "HoleExpr":
          throw new EvalError("UNRESOLVED_HOLE", `Cannot evaluate hole ?${expr.name}`, expr.span);
        case "ListLit": {
          if (expr.items.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `List exceeds maxListLength (${limits.maxListLength})`, expr.span);
          }
          tracker.alloc(1, expr.span);
          return Object.freeze(expr.items.map((it) => evalExpr(it, env)));
        }
        case "RecordLit": {
          if (expr.fields.length > limits.maxRecordFields) {
            throw new EvalError("RECORD_TOO_LARGE", `Record exceeds maxRecordFields (${limits.maxRecordFields})`, expr.span);
          }
          const rec: Record<string, SimonValue> = Object.create(null);
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "RecordUpdateExpr": {
          const base = evalExpr(expr.base, env) as Record<string, SimonValue>;
          const keys = Object.keys(base);
          tracker.burnFuel(keys.length, expr.span);
          const rec: Record<string, SimonValue> = Object.create(null);
          for (const k of keys) rec[k] = base[k]!;
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "PipeExpr": {
          const lhs = evalExpr(expr.left, env);
          if (expr.target.kind === "CallExpr") {
            const fnSig = checked.functions.get(expr.target.callee);
            if (!fnSig) {
              // Builtin with synthetic first arg bound in env
              const pipeVar = `__pipe_${expr.id}`;
              const pipeEnv = new Map(env);
              pipeEnv.set(pipeVar, lhs);
              const identArg: Expr = { id: expr.left.id, kind: "Ident", name: pipeVar, span: expr.left.span };
              return evalBuiltin(expr.target.callee, [identArg, ...expr.target.args], pipeEnv, expr.target.span);
            }
            const rest = expr.target.args.map((a) => evalExpr(a, env));
            return invokeUserFn(fnSig, [lhs, ...rest], expr.target.span);
          }
          const capTarget = expr.target as Extract<Expr, { kind: "CapCallExpr" }>;
          const pureFn = checked.pureFunctions.get(capTarget.capability)!;
          const rest = capTarget.args.map((a) => evalExpr(a, env));
          return invokePureLibFn(pureFn, [lhs, ...rest], capTarget.span);
        }
        case "FieldAccess":
          return (evalExpr(expr.target, env) as Record<string, SimonValue>)[expr.field]!;
        case "UnaryExpr": {
          const v = evalExpr(expr.operand, env);
          return expr.op === "-" ? normNum(-(v as number)) : !(v as boolean);
        }
        case "BinaryExpr": {
          if (expr.op === "&&") return (evalExpr(expr.left, env) as boolean) && (evalExpr(expr.right, env) as boolean);
          if (expr.op === "||") return (evalExpr(expr.left, env) as boolean) || (evalExpr(expr.right, env) as boolean);
          const l = evalExpr(expr.left, env);
          const r = evalExpr(expr.right, env);
          switch (expr.op) {
            case "+": return normNum((l as number) + (r as number));
            case "-": return normNum((l as number) - (r as number));
            case "*": return normNum((l as number) * (r as number));
            case "/":
              if ((r as number) === 0) throw new EvalError("DIVISION_BY_ZERO", "Division by zero", expr.span);
              return normNum((l as number) / (r as number));
            case "%":
              if ((r as number) === 0) throw new EvalError("DIVISION_BY_ZERO", "Modulo by zero", expr.span);
              return normNum((l as number) % (r as number));
            case "++": {
              const s = (l as string) + (r as string);
              if (s.length > limits.maxStringLength) {
                throw new EvalError("STRING_TOO_LONG", `String exceeds maxStringLength (${limits.maxStringLength})`, expr.span);
              }
              tracker.burnFuel(Math.max(1, Math.ceil(s.length / 64)), expr.span);
              tracker.alloc(1, expr.span);
              return s;
            }
            case "==": return valuesEqual(l, r, tracker);
            case "!=": return !valuesEqual(l, r, tracker);
            case "<": return (l as number) < (r as number);
            case "<=": return (l as number) <= (r as number);
            case ">": return (l as number) > (r as number);
            case ">=": return (l as number) >= (r as number);
          }
        }
        case "IfExpr":
          return evalExpr(expr.cond, env) === true ? evalBlock(expr.thenBranch, env) : evalBlock(expr.elseBranch, env);
        case "CallExpr": {
          const fnSig = checked.functions.get(expr.callee);
          if (!fnSig) return evalBuiltin(expr.callee, expr.args, env, expr.span);
          const args = expr.args.map((a) => evalExpr(a, env));
          return invokeUserFn(fnSig, args, expr.span);
        }
        case "CapCallExpr": {
          const pureFn = checked.pureFunctions.get(expr.capability);
          if (pureFn) {
            const args = expr.args.map((a) => evalExpr(a, env));
            return invokePureLibFn(pureFn, args, expr.span);
          }
          const contract = checked.manifest.capabilities.get(expr.capability)!;
          const args = expr.args.map((a, idx) => {
            const val = evalExpr(a, env);
            validateCapabilityArgValue(contract, idx, val, a.span, 0, limits.maxNesting);
            return val;
          });
          tracker.alloc(1, expr.span);
          const action: ActionValue = Object.freeze({
            __simon: "action",
            capability: contract.name,
            version: contract.version,
            effect: contract.effect,
            args: Object.freeze(args),
          });
          return action;
        }
      }
    };

    const rawResult = evalBlock(handler.decl.body, scope);
    let nextStatePlain: unknown = inputStatePlain;
    let actionList: readonly SimonValue[];

    if (handler.mode === "stateless") {
      actionList = rawResult as readonly SimonValue[];
    } else {
      const rec = rawResult as Record<string, SimonValue>;
      const stateBudget: ByteBudget = { bytes: 0, maxBytes: limits.maxStateBytes, errorCode: "STATE_TOO_LARGE" };
      nextStatePlain = exportBoundedJsonWithBudget(rec.state!, stateBudget, limits.maxNesting, () => tracker.burnFuel(1));
      actionList = rec.actions as readonly SimonValue[];
    }

    if (actionList.length > limits.maxActions) {
      throw new EvalError("ACTION_LIMIT_EXCEEDED", `Planned action count ${actionList.length} exceeds maxActions (${limits.maxActions})`);
    }

    const payloadBudget: ByteBudget = { bytes: 2, maxBytes: limits.maxActionPayloadBytes, errorCode: "ACTION_PAYLOAD_TOO_LARGE" };
    const actions: PlannedAction[] = actionList.map((a, index) => {
      if (!isActionValue(a)) {
        throw new EvalError("INVALID_ACTION_VALUE", `Expected action value at index ${index}`);
      }
      addBytes(payloadBudget, utf8ByteLength(a.capability) + utf8ByteLength(a.version) + utf8ByteLength(a.effect) + 40, "actions");
      const exportedArgs = a.args.map((arg) =>
        exportBoundedJsonWithBudget(arg, payloadBudget, limits.maxNesting, () => tracker.burnFuel(1))
      );
      return {
        index,
        capability: a.capability,
        version: a.version,
        effect: a.effect,
        args: exportedArgs,
      };
    });
    tracker.actionCount = actions.length;

    return {
      ok: true,
      revision: checked.revision,
      event: eventName,
      state: nextStatePlain,
      actions,
      metrics: tracker.metrics(),
    };
  } catch (e) {
    if (e instanceof EvalError || e instanceof DataBoundaryError) {
      return {
        ok: false,
        error: {
          code: e.code,
          message: e.message,
          span: e instanceof EvalError ? e.span : undefined,
        },
        metrics: tracker.metrics(),
      };
    }
    throw e;
  }
}
