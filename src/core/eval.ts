import { ResourceBudget } from "./budget.js";
import { BUILTIN_MAP } from "./builtins.js";
import { isCheckedProgramAuthentic } from "./checker.js";
import { assertPositiveRat, makeRat } from "./rational.js";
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
  FORBIDDEN_KEYS,
  CheckedFnSig,
  CheckedProgram,
  Expr,
  isActionValue,
  isUnitValue,
  isVariantValue,
  Limits,
  NamedArg,
  Pattern,
  PlanOptions,
  PlannedAction,
  PlanResult,
  ResolvedCallPlan,
  ResolvedCtorMeta,
  ResourceMetrics,
  SimonValue,
  Span,
  UNIT_VALUE,
  VariantValue,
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
  private readonly budget: ResourceBudget;
  callDepth = 0;
  maxCallDepthReached = 0;
  actionCount = 0;

  constructor(readonly limits: Limits, readonly signal?: AbortSignal) {
    this.budget = new ResourceBudget("eval", {
      fuel: limits.maxFuel,
      allocations: limits.maxAllocations,
    });
  }

  checkCancelled(span?: Span): void {
    if (this.signal?.aborted) {
      throw new EvalError("CANCELLED", "Evaluation cancelled by AbortSignal", span);
    }
  }

  get fuelUsed(): number {
    return this.budget.getUsed("fuel");
  }

  get allocationsUsed(): number {
    return this.budget.getUsed("allocations");
  }

  burnFuel(amount = 1, span?: Span): void {
    this.checkCancelled(span);
    if (!Number.isInteger(amount) || amount < 0) {
      throw new EvalError("INVALID_METERING", `Invalid fuel increment (${String(amount)})`, span);
    }
    const res = this.budget.charge("fuel", amount);
    if (!res.ok) {
      throw new EvalError("FUEL_EXHAUSTED", `Evaluation exceeded maxFuel (${this.limits.maxFuel})`, span);
    }
  }

  alloc(count = 1, span?: Span): void {
    if (!Number.isInteger(count) || count < 0) {
      throw new EvalError("INVALID_METERING", `Invalid allocation increment (${String(count)})`, span);
    }
    const res = this.budget.charge("allocations", count);
    if (!res.ok) {
      throw new EvalError("ALLOCATION_LIMIT", `Allocations exceeded maxAllocations (${this.limits.maxAllocations})`, span);
    }
  }

  enterCall(span?: Span): void {
    this.checkCancelled(span);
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
    if (isVariantValue(a) || isVariantValue(b)) {
      if (!isVariantValue(a) || !isVariantValue(b)) return false;
      const sameFam = a.typeId !== undefined && b.typeId !== undefined
        ? a.typeId === b.typeId
        : a.type === b.type;
      return sameFam && a.tag === b.tag && valuesEqual(a.fields, b.fields, tracker, depth + 1);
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
  const inspectObject = (obj: object): void => {
    const isArray = Array.isArray(obj);
    // Surface first: symbols, accessors, and non-index array properties are
    // refused before any tag or value lookup (zero getter invocation).
    for (const key of Reflect.ownKeys(obj)) {
      if (isArray && key === "length") continue;
      if (typeof key === "symbol") {
        throw new EvalError("INVALID_INPUT", `Capability argument '${p.name}': symbol property key forbidden`, span);
      }
      const desc = Object.getOwnPropertyDescriptor(obj, key)!;
      if ("get" in desc || "set" in desc) {
        throw new EvalError("ACCESSOR_FORBIDDEN", `Capability argument '${p.name}.${key}': accessor getter/setter forbidden`, span);
      }
      if (isArray && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= (obj as unknown[]).length)) {
        throw new EvalError("INVALID_INPUT", `Capability argument '${p.name}': non-index array property '${key}' forbidden`, span);
      }
    }
    if (isActionValue(obj)) {
      throw new EvalError("NESTED_ACTION_FORBIDDEN", "Action values cannot be nested inside capability arguments", span);
    }
    const allowTag = isUnitValue(obj) || isVariantValue(obj);
    for (const key of Reflect.ownKeys(obj)) {
      if (isArray && key === "length") continue;
      if (typeof key === "symbol") continue;
      if (FORBIDDEN_KEYS.has(key) && !(allowTag && key === "__simon")) {
        throw new EvalError("FORBIDDEN_KEY", `Capability argument '${p.name}': forbidden key '${key}'`, span);
      }
      const desc = Object.getOwnPropertyDescriptor(obj, key)!;
      if (!desc.enumerable) {
        throw new EvalError("INVALID_INPUT", `Capability argument '${p.name}.${key}': hidden non-enumerable property forbidden`, span);
      }
    }
  };
  const checkNested = (v: SimonValue, d: number): void => {
    if (d > maxDepth) throw new EvalError("INPUT_TOO_DEEP", `Capability argument exceeds maxNesting (${maxDepth})`, span);
    if (typeof v === "object" && v !== null) inspectObject(v);
    if (typeof v === "number" && !Number.isFinite(v)) {
      throw new EvalError("NON_FINITE_NUMBER", `Non-finite argument for '${p.name}'`, span);
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) checkNested(v[i]!, d + 1);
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
  overrideLimits?: Partial<Limits>,
  options?: PlanOptions
): PlanResult {
  const limits: Limits = { ...checked.limits, ...overrideLimits };
  const tracker = new Tracker(limits, options?.signal);
  const computeHook = options?.computeHook;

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
    tracker.checkCancelled();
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

    const resolveUserFn = (callee: string, moduleId?: string): CheckedFnSig | undefined => {
      if (moduleId && checked.linkedModules) {
        const mod = checked.linkedModules.get(moduleId);
        const binding = mod?.fnBindings.get(callee);
        if (binding) {
          return checked.linkedModules.get(binding.moduleId)?.functions.get(binding.fnName);
        }
        return undefined;
      }
      return checked.functions.get(callee);
    };

    const invokeUserFn = (sig: CheckedFnSig, args: readonly SimonValue[], span?: Span): SimonValue => {
      tracker.checkCancelled(span);
      const fnSummary = computeHook
        ? sig.moduleId !== undefined && checked.linkedModules?.has(sig.moduleId)
          ? checked.linkedModules.get(sig.moduleId)?.functionSummaries?.get(sig.name)
          : checked.functionSummaries?.get(sig.name)
        : undefined;
      if (computeHook) {
        const headroom = {
          fuelRemaining: Math.max(0, limits.maxFuel - tracker.fuelUsed),
          allocationsRemaining: Math.max(0, limits.maxAllocations - tracker.allocationsUsed),
          callDepthRemaining: Math.max(0, limits.maxCallDepth - tracker.callDepth),
        };
        const pre = computeHook.beforeCall(sig, args, fnSummary, limits, headroom);
        if (
          pre &&
          pre.hit &&
          pre.value !== undefined &&
          typeof pre.fuelUsed === "number" &&
          Number.isSafeInteger(pre.fuelUsed) &&
          pre.fuelUsed >= 0 &&
          typeof pre.allocationsUsed === "number" &&
          Number.isSafeInteger(pre.allocationsUsed) &&
          pre.allocationsUsed >= 0 &&
          typeof pre.maxCallDepthReached === "number" &&
          Number.isSafeInteger(pre.maxCallDepthReached) &&
          pre.maxCallDepthReached >= 1 &&
          tracker.fuelUsed + pre.fuelUsed <= limits.maxFuel &&
          tracker.allocationsUsed + pre.allocationsUsed <= limits.maxAllocations &&
          tracker.callDepth + pre.maxCallDepthReached <= limits.maxCallDepth
        ) {
          tracker.burnFuel(pre.fuelUsed, span);
          tracker.alloc(pre.allocationsUsed, span);
          const reached = tracker.callDepth + pre.maxCallDepthReached;
          if (reached > tracker.maxCallDepthReached) {
            tracker.maxCallDepthReached = reached;
          }
          return pre.value;
        }
      }

      const fuelBefore = tracker.fuelUsed;
      const allocBefore = tracker.allocationsUsed;
      const entryDepth = tracker.callDepth;
      const savedMaxDepth = tracker.maxCallDepthReached;
      if (computeHook) {
        tracker.maxCallDepthReached = entryDepth;
      }

      tracker.enterCall(span);
      try {
        const fnScope = new Map<string, SimonValue>();
        for (let i = 0; i < sig.params.length; i++) {
          fnScope.set(sig.params[i]!.name, args[i]!);
        }
        const result = evalBlock(sig.decl.body, fnScope, sig.moduleId);
        if (computeHook) {
          const subtreeMaxDepth = Math.max(1, tracker.maxCallDepthReached - entryDepth);
          computeHook.afterCall(sig, args, fnSummary, limits, result, {
            fuelUsed: tracker.fuelUsed - fuelBefore,
            allocationsUsed: tracker.allocationsUsed - allocBefore,
            maxCallDepthReached: subtreeMaxDepth,
          });
        }
        return result;
      } finally {
        if (computeHook && savedMaxDepth > tracker.maxCallDepthReached) {
          tracker.maxCallDepthReached = savedMaxDepth;
        }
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
        const outBudget: ByteBudget = {
          bytes: 0,
          maxBytes: Math.max(limits.maxStateBytes, limits.maxActionPayloadBytes),
          errorCode: "PURE_LIB_OUTPUT_TOO_LARGE",
        };
        try {
          return snapshotPlainValue(res, fn.returnType, outBudget, fn.name, {
            maxDepth: limits.maxNesting,
            maxListLength: limits.maxListLength,
            maxRecordFields: limits.maxRecordFields,
            maxStringLength: limits.maxStringLength,
            freeze: true,
            onStep: () => tracker.burnFuel(1, span),
            onAlloc: () => tracker.alloc(1, span),
          });
        } catch (e) {
          if (e instanceof DataBoundaryError && e.code === "INVALID_INPUT") {
            throw new EvalError("PURE_LIB_CONTRACT_VIOLATION", e.message, span);
          }
          throw e;
        }
      } catch (e) {
        if (e instanceof EvalError || e instanceof DataBoundaryError) throw e;
        throw new EvalError("PURE_LIB_ERROR", e instanceof Error ? e.message : String(e), span);
      }
    };

    const getResolvedCtor = (nodeId: number, moduleId?: string): ResolvedCtorMeta | undefined => {
      if (moduleId && checked.linkedModules) {
        return checked.linkedModules.get(moduleId)?.resolvedCtors?.get(nodeId);
      }
      return checked.resolvedCtors?.get(nodeId);
    };

    const getResolvedCall = (nodeId: number, moduleId?: string): ResolvedCallPlan | undefined => {
      if (moduleId && checked.linkedModules) {
        return checked.linkedModules.get(moduleId)?.resolvedCalls?.get(nodeId);
      }
      return checked.resolvedCalls?.get(nodeId);
    };

    const evalCallArgs = (
      callId: number,
      sigParams: readonly { readonly defaultValue?: Expr }[],
      calleeModuleId: string | undefined,
      posArgs: readonly Expr[],
      namedArgs: readonly NamedArg[] | undefined,
      env: Map<string, SimonValue>,
      callerModuleId: string | undefined,
      pipeLhs?: { readonly value: SimonValue }
    ): SimonValue[] => {
      const posVals = posArgs.map((a) => evalExpr(a, env, callerModuleId));
      const namedVals = namedArgs ? namedArgs.map((na) => evalExpr(na.value, env, callerModuleId)) : [];
      const callPlan = getResolvedCall(callId, callerModuleId);
      if (!callPlan) {
        return [...(pipeLhs ? [pipeLhs.value] : []), ...posVals];
      }
      return callPlan.bindings.map((b, idx) => {
        switch (b.kind) {
          case "pipe_lhs":
            return pipeLhs!.value;
          case "pos":
            return posVals[b.index]!;
          case "named":
            return namedVals[b.index]!;
          case "default":
            return evalExpr(sigParams[idx]!.defaultValue!, new Map(), calleeModuleId);
        }
      });
    };

    const matchPattern = (
      pat: Pattern,
      val: SimonValue,
      bindings: Map<string, SimonValue>,
      span: Span,
      moduleId?: string
    ): boolean => {
      tracker.burnFuel(1, span);
      switch (pat.kind) {
        case "WildcardPat":
          return true;
        case "IdentPat":
          bindings.set(pat.name, val);
          return true;
        case "LitPat":
          return valuesEqual(val, pat.value, tracker);
        case "RecordPat": {
          if (typeof val !== "object" || val === null || Array.isArray(val) || isUnitValue(val) || isActionValue(val) || isVariantValue(val)) {
            return false;
          }
          const rec = val as Record<string, SimonValue>;
          for (const f of pat.fields) {
            if (!(f.name in rec)) return false;
            if (!matchPattern(f.pattern, rec[f.name]!, bindings, f.span, moduleId)) return false;
          }
          return true;
        }
        case "VariantPat": {
          if (!isVariantValue(val) || val.tag !== pat.tag) return false;
          const ctorMeta = getResolvedCtor(pat.id, moduleId);
          if (ctorMeta && val.typeId !== undefined && val.typeId !== ctorMeta.typeId) return false;
          if (pat.positional) {
            const keys = Object.keys(val.fields);
            if (keys.length !== 1) return false;
            return matchPattern(pat.positional, val.fields[keys[0]!]!, bindings, pat.span, moduleId);
          }
          for (const f of pat.fields) {
            if (!(f.name in val.fields)) return false;
            if (!matchPattern(f.pattern, val.fields[f.name]!, bindings, f.span, moduleId)) return false;
          }
          return true;
        }
      }
    };

    const evalBlock = (block: BlockExpr, env: Map<string, SimonValue>, moduleId?: string): SimonValue => {
      const local = new Map(env);
      for (const l of block.lets) {
        const val = evalExpr(l.value, local, moduleId);
        if (l.pattern) {
          matchPattern(l.pattern, val, local, l.span);
        } else {
          local.set(l.name, val);
        }
      }
      return evalExpr(block.result, local, moduleId);
    };

    const makeOptionVal = (tag: "Some" | "None", value?: SimonValue): VariantValue => {
      const fields: Record<string, SimonValue> = Object.create(null);
      if (tag === "Some") fields.value = value!;
      return Object.freeze({
        __simon: "variant",
        type: "Option",
        typeId: "<builtin>:Option",
        tag,
        fields: Object.freeze(fields),
      });
    };

    const makeOutcomeVal = (tag: "Ok" | "Err", valOrMsg: SimonValue): VariantValue => {
      const fields: Record<string, SimonValue> = Object.create(null);
      if (tag === "Ok") fields.value = valOrMsg;
      else fields.message = valOrMsg;
      return Object.freeze({
        __simon: "variant",
        type: "Outcome",
        typeId: "<builtin>:Outcome",
        tag,
        fields: Object.freeze(fields),
      });
    };

    const evalBuiltin = (
      callId: number,
      name: string,
      args: readonly Expr[],
      namedArgs: readonly NamedArg[] | undefined,
      env: Map<string, SimonValue>,
      span: Span,
      moduleId?: string,
      pipedFirst?: { readonly value: SimonValue }
    ): SimonValue => {
      const offset = pipedFirst ? 1 : 0;
      const spec = BUILTIN_MAP.get(name)!;
      const callPlan = getResolvedCall(callId, moduleId);
      const cbParamIdx = spec.callbackArgIndex;
      const cbBinding = cbParamIdx !== undefined ? callPlan?.bindings[cbParamIdx] : undefined;
      const posVals: (SimonValue | undefined)[] = args.map((a, idx) =>
        cbBinding?.kind === "pos" && cbBinding.index === idx ? undefined : evalExpr(a, env, moduleId)
      );
      const namedVals: (SimonValue | undefined)[] = (namedArgs ?? []).map((na, idx) =>
        cbBinding?.kind === "named" && cbBinding.index === idx ? undefined : evalExpr(na.value, env, moduleId)
      );
      const evalArg = (i: number): SimonValue => {
        if (callPlan) {
          const b = callPlan.bindings[i]!;
          if (b.kind === "pipe_lhs") return pipedFirst!.value;
          if (b.kind === "pos") return posVals[b.index]!;
          if (b.kind === "named") return namedVals[b.index]!;
        }
        return pipedFirst && i === 0 ? pipedFirst.value : posVals[i - offset]!;
      };
      const resolveFnArg = (i: number): CheckedFnSig => {
        const b = callPlan?.bindings[i];
        const expr =
          b?.kind === "pos"
            ? args[b.index]!
            : b?.kind === "named"
              ? namedArgs![b.index]!.value
              : args[i - offset]!;
        const key =
          expr.kind === "FieldAccess" && expr.target.kind === "Ident"
            ? `${expr.target.name}.${expr.field}`
            : (expr as { name: string }).name;
        return resolveUserFn(key, moduleId)!;
      };

      switch (name) {
        case "map":
        case "filter": {
          const val = evalArg(0);
          const fnSig = resolveFnArg(1);
          if (name === "map" && isVariantValue(val)) {
            if (val.type === "Option") {
              if (val.tag === "None") return val;
              tracker.burnFuel(1, span);
              const mapped = invokeUserFn(fnSig, [val.fields.value!], span);
              tracker.alloc(1, span);
              return makeOptionVal("Some", mapped);
            }
            if (val.type === "Outcome") {
              if (val.tag === "Err") return val;
              tracker.burnFuel(1, span);
              const mapped = invokeUserFn(fnSig, [val.fields.value!], span);
              tracker.alloc(1, span);
              return makeOutcomeVal("Ok", mapped);
            }
          }
          const list = val as readonly SimonValue[];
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
          const val = evalArg(0);
          const ctx = evalArg(1);
          const fnSig = resolveFnArg(2);
          if (name === "map_ctx" && isVariantValue(val)) {
            if (val.type === "Option") {
              if (val.tag === "None") return val;
              tracker.burnFuel(1, span);
              const mapped = invokeUserFn(fnSig, [val.fields.value!, ctx], span);
              tracker.alloc(1, span);
              return makeOptionVal("Some", mapped);
            }
            if (val.type === "Outcome") {
              if (val.tag === "Err") return val;
              tracker.burnFuel(1, span);
              const mapped = invokeUserFn(fnSig, [val.fields.value!, ctx], span);
              tracker.alloc(1, span);
              return makeOutcomeVal("Ok", mapped);
            }
          }
          const list = val as readonly SimonValue[];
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
          const list = evalArg(0) as readonly SimonValue[];
          let acc = evalArg(1);
          const fnSig = resolveFnArg(2);
          for (const item of list) {
            tracker.burnFuel(1, span);
            acc = invokeUserFn(fnSig, [acc, item], span);
          }
          return acc;
        }
        case "repeat": {
          const count = evalArg(0) as number;
          const val = evalArg(1);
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
          const a = evalArg(0) as readonly SimonValue[];
          const b = evalArg(1) as readonly SimonValue[];
          if (a.length + b.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `concat length ${a.length + b.length} exceeds maxListLength (${limits.maxListLength})`, span);
          }
          tracker.burnFuel(Math.max(1, a.length + b.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...a, ...b]);
        }
        case "flatten": {
          const lists = evalArg(0) as readonly (readonly SimonValue[])[];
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
          const start = evalArg(0) as number;
          const end = evalArg(1) as number;
          return evalRange(start, end, span);
        }
        case "rat": {
          const n = evalArg(0) as number;
          const d = evalArg(1) as number;
          const r = makeRat(n, d, () => tracker.burnFuel(1, span));
          tracker.alloc(1, span);
          return r as unknown as SimonValue;
        }
        case "hold": {
          const val = evalArg(0);
          const dur = evalArg(1);
          return evalHold(val, dur, span);
        }
        case "len":
          return (evalArg(0) as readonly SimonValue[]).length;
        case "at": {
          const list = evalArg(0) as readonly SimonValue[];
          const idx = evalArg(1) as number;
          if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Index ${idx} out of bounds for list of length ${list.length}`, span);
          }
          return list[idx]!;
        }
        case "at_or": {
          const list = evalArg(0) as readonly SimonValue[];
          const idx = evalArg(1) as number;
          const fallback = evalArg(2);
          if (!Number.isInteger(idx)) {
            throw new EvalError("INVALID_ARGUMENT", `at_or index must be an integer, got ${idx}`, span);
          }
          return idx >= 0 && idx < list.length ? list[idx]! : fallback;
        }
        case "at_opt": {
          const list = evalArg(0) as readonly SimonValue[];
          const idx = evalArg(1) as number;
          if (!Number.isInteger(idx)) {
            throw new EvalError("INVALID_ARGUMENT", `at_opt index must be an integer, got ${idx}`, span);
          }
          tracker.alloc(1, span);
          if (idx >= 0 && idx < list.length) {
            const fields: Record<string, SimonValue> = Object.create(null);
            fields.value = list[idx]!;
            return Object.freeze({ __simon: "variant", type: "Option", typeId: "<builtin>:Option", tag: "Some", fields: Object.freeze(fields) });
          }
          return Object.freeze({ __simon: "variant", type: "Option", typeId: "<builtin>:Option", tag: "None", fields: Object.freeze(Object.create(null)) });
        }
        case "unwrap_or": {
          const val = evalArg(0) as VariantValue;
          const fallback = evalArg(1);
          if (isVariantValue(val) && (val.tag === "Some" || val.tag === "Ok")) {
            return val.fields.value!;
          }
          return fallback;
        }
        case "ok_or": {
          const val = evalArg(0) as VariantValue;
          const msg = evalArg(1) as string;
          tracker.alloc(1, span);
          if (isVariantValue(val) && val.tag === "Some") {
            return makeOutcomeVal("Ok", val.fields.value!);
          }
          return makeOutcomeVal("Err", msg);
        }
        case "and_then": {
          const val = evalArg(0) as VariantValue;
          const fnSig = resolveFnArg(1);
          if (isVariantValue(val) && (val.tag === "None" || val.tag === "Err")) {
            return val;
          }
          tracker.burnFuel(1, span);
          return invokeUserFn(fnSig, [val.fields.value!], span);
        }
        case "map_err": {
          const val = evalArg(0) as VariantValue;
          const fnSig = resolveFnArg(1);
          if (isVariantValue(val) && val.tag === "Ok") {
            return val;
          }
          tracker.burnFuel(1, span);
          const msg = invokeUserFn(fnSig, [val.fields.message!], span);
          tracker.alloc(1, span);
          return makeOutcomeVal("Err", msg);
        }
        case "or_else": {
          const val = evalArg(0) as VariantValue;
          const fnSig = resolveFnArg(1);
          if (isVariantValue(val) && (val.tag === "Some" || val.tag === "Ok")) {
            return val;
          }
          tracker.burnFuel(1, span);
          return val.tag === "None"
            ? invokeUserFn(fnSig, [], span)
            : invokeUserFn(fnSig, [val.fields.message!], span);
        }
        case "unwrap_or_else": {
          const val = evalArg(0) as VariantValue;
          const fnSig = resolveFnArg(1);
          if (isVariantValue(val) && (val.tag === "Some" || val.tag === "Ok")) {
            return val.fields.value!;
          }
          tracker.burnFuel(1, span);
          return val.tag === "None"
            ? invokeUserFn(fnSig, [], span)
            : invokeUserFn(fnSig, [val.fields.message!], span);
        }
        case "reverse": {
          const list = evalArg(0) as readonly SimonValue[];
          tracker.burnFuel(Math.max(1, list.length), span);
          tracker.alloc(1, span);
          return Object.freeze([...list].reverse());
        }
        case "slice": {
          const list = evalArg(0) as readonly SimonValue[];
          const start = evalArg(1) as number;
          const end = evalArg(2) as number;
          if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > list.length) {
            throw new EvalError("INDEX_OUT_OF_BOUNDS", `Invalid slice [${start}, ${end}) for list of length ${list.length}`, span);
          }
          tracker.burnFuel(Math.max(1, end - start), span);
          tracker.alloc(1, span);
          return Object.freeze(list.slice(start, end));
        }
        case "contains": {
          const list = evalArg(0) as readonly SimonValue[];
          const target = evalArg(1);
          for (const item of list) {
            tracker.burnFuel(1, span);
            if (valuesEqual(item, target, tracker)) return true;
          }
          return false;
        }
        case "zip_with": {
          const a = evalArg(0) as readonly SimonValue[];
          const b = evalArg(1) as readonly SimonValue[];
          if (a.length !== b.length) {
            throw new EvalError("LENGTH_MISMATCH", `zip_with requires equal-length lists (${a.length} != ${b.length})`, span);
          }
          const fnSig = resolveFnArg(2);
          const out: SimonValue[] = [];
          for (let i = 0; i < a.length; i++) {
            tracker.burnFuel(1, span);
            out.push(invokeUserFn(fnSig, [a[i]!, b[i]!], span));
          }
          tracker.alloc(1, span);
          return Object.freeze(out);
        }
        case "scan": {
          const list = evalArg(0) as readonly SimonValue[];
          let acc = evalArg(1);
          const fnSig = resolveFnArg(2);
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
          const list = evalArg(0) as readonly SimonValue[];
          const k = evalArg(1) as number;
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
          const a = evalArg(0) as readonly SimonValue[];
          const b = evalArg(1) as readonly SimonValue[];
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
          const list = evalArg(0) as readonly SimonValue[];
          const n = evalArg(1) as number;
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
          const hits = evalArg(0) as number;
          const steps = evalArg(1) as number;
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
        case "abs": return normNum(Math.abs(evalArg(0) as number));
        case "min": return normNum(Math.min(evalArg(0) as number, evalArg(1) as number));
        case "max": return normNum(Math.max(evalArg(0) as number, evalArg(1) as number));
        case "clamp": {
          const x = evalArg(0) as number;
          const lo = evalArg(1) as number;
          const hi = evalArg(2) as number;
          if (lo > hi) throw new EvalError("INVALID_RANGE", `clamp min ${lo} > max ${hi}`, span);
          return normNum(Math.min(Math.max(x, lo), hi));
        }
        case "floor": return normNum(Math.floor(evalArg(0) as number));
        case "ceil": return normNum(Math.ceil(evalArg(0) as number));
        case "round": return normNum(Math.round(evalArg(0) as number));
        case "sqrt": {
          const x = evalArg(0) as number;
          if (x < 0) throw new EvalError("NON_FINITE_NUMBER", `sqrt(${x}) is not a real finite number`, span);
          return normNum(Math.sqrt(x));
        }
        case "sin": return normNum(Math.sin(evalArg(0) as number));
        case "cos": return normNum(Math.cos(evalArg(0) as number));
        case "num_to_text": return String(normNum(evalArg(0) as number));
        case "bool_to_text": return evalArg(0) ? "true" : "false";
        case "str_len": return (evalArg(0) as string).length;
        default:
          throw new EvalError("UNKNOWN_BUILTIN", `Unknown builtin '${name}'`, span);
      }
    };

    const evalRange = (start: number, end: number, span: Span): SimonValue => {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
        throw new EvalError("UNSAFE_RANGE_BOUND", `Range bounds must be safe integers (${start}..${end})`, span);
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
    };

    const evalHold = (val: SimonValue, dur: SimonValue, span: Span): SimonValue => {
      if (isActionValue(val)) {
        throw new EvalError("NESTED_ACTION_FORBIDDEN", "Timed segment value cannot contain action values", span);
      }
      const canonicalDur = assertPositiveRat(dur, () => tracker.burnFuel(1, span));
      tracker.alloc(1, span);
      return Object.freeze(Object.assign(Object.create(null), {
        value: val,
        duration: Object.freeze(Object.assign(Object.create(null), canonicalDur)),
      }));
    };

    const evalExpr = (expr: Expr, env: Map<string, SimonValue>, moduleId?: string): SimonValue => {
      tracker.burnFuel(1, expr.span);
      switch (expr.kind) {
        case "NumLit": return expr.value;
        case "RatLit": {
          const r = makeRat(expr.num, expr.den, () => tracker.burnFuel(1, expr.span));
          tracker.alloc(1, expr.span);
          return r as unknown as SimonValue;
        }
        case "RangeExpr": {
          const start = evalExpr(expr.start, env, moduleId) as number;
          const end = evalExpr(expr.end, env, moduleId) as number;
          return evalRange(start, end, expr.span);
        }
        case "TimedExpr": {
          const val = evalExpr(expr.value, env, moduleId);
          const dur = evalExpr(expr.duration, env, moduleId);
          return evalHold(val, dur, expr.span);
        }
        case "BoolLit": return expr.value;
        case "TextLit": return expr.value;
        case "UnitLit": return UNIT_VALUE;
        case "Ident": {
          const ctorMeta = getResolvedCtor(expr.id, moduleId);
          if (ctorMeta) {
            tracker.alloc(1, expr.span);
            const vv: VariantValue = Object.freeze({
              __simon: "variant",
              type: ctorMeta.typeName,
              typeId: ctorMeta.typeId,
              tag: ctorMeta.tag,
              fields: Object.freeze(Object.create(null)),
            });
            return vv;
          }
          return env.get(expr.name)!;
        }
        case "HoleExpr":
          throw new EvalError("UNRESOLVED_HOLE", `Cannot evaluate hole ?${expr.name}`, expr.span);
        case "ListLit": {
          if (expr.items.length > limits.maxListLength) {
            throw new EvalError("LIST_TOO_LONG", `List exceeds maxListLength (${limits.maxListLength})`, expr.span);
          }
          tracker.alloc(1, expr.span);
          return Object.freeze(expr.items.map((it) => evalExpr(it, env, moduleId)));
        }
        case "RecordLit": {
          if (expr.fields.length > limits.maxRecordFields) {
            throw new EvalError("RECORD_TOO_LARGE", `Record exceeds maxRecordFields (${limits.maxRecordFields})`, expr.span);
          }
          const rec: Record<string, SimonValue> = Object.create(null);
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env, moduleId);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "RecordUpdateExpr": {
          const base = evalExpr(expr.base, env, moduleId) as Record<string, SimonValue>;
          const keys = Object.keys(base);
          tracker.burnFuel(keys.length, expr.span);
          const rec: Record<string, SimonValue> = Object.create(null);
          for (const k of keys) rec[k] = base[k]!;
          for (const f of expr.fields) rec[f.name] = evalExpr(f.value, env, moduleId);
          tracker.alloc(1, expr.span);
          return Object.freeze(rec);
        }
        case "PipeExpr": {
          const lhs = evalExpr(expr.left, env, moduleId);
          if (expr.target.kind === "CallExpr") {
            const fnSig = resolveUserFn(expr.target.callee, moduleId);
            if (!fnSig) {
              return evalBuiltin(expr.target.id, expr.target.callee, expr.target.args, expr.target.namedArgs, env, expr.target.span, moduleId, { value: lhs });
            }
            const args = evalCallArgs(
              expr.target.id,
              fnSig.params,
              fnSig.moduleId,
              expr.target.args,
              expr.target.namedArgs,
              env,
              moduleId,
              { value: lhs }
            );
            return invokeUserFn(fnSig, args, expr.target.span);
          }
          const capTarget = expr.target as Extract<Expr, { kind: "CapCallExpr" }>;
          const modFnSig = resolveUserFn(capTarget.capability, moduleId);
          if (modFnSig) {
            const args = evalCallArgs(
              capTarget.id,
              modFnSig.params,
              modFnSig.moduleId,
              capTarget.args,
              capTarget.namedArgs,
              env,
              moduleId,
              { value: lhs }
            );
            return invokeUserFn(modFnSig, args, capTarget.span);
          }
          const pureFn = checked.pureFunctions.get(capTarget.capability)!;
          const args = evalCallArgs(
            capTarget.id,
            pureFn.params,
            undefined,
            capTarget.args,
            capTarget.namedArgs,
            env,
            moduleId,
            { value: lhs }
          );
          return invokePureLibFn(pureFn, args, capTarget.span);
        }
        case "FieldAccess": {
          const ctorMeta = getResolvedCtor(expr.id, moduleId);
          if (ctorMeta) {
            tracker.alloc(1, expr.span);
            const vv: VariantValue = Object.freeze({
              __simon: "variant",
              type: ctorMeta.typeName,
              typeId: ctorMeta.typeId,
              tag: ctorMeta.tag,
              fields: Object.freeze(Object.create(null)),
            });
            return vv;
          }
          return (evalExpr(expr.target, env, moduleId) as Record<string, SimonValue>)[expr.field]!;
        }
        case "UnaryExpr": {
          const v = evalExpr(expr.operand, env, moduleId);
          return expr.op === "-" ? normNum(-(v as number)) : !(v as boolean);
        }
        case "BinaryExpr": {
          if (expr.op === "&&") return (evalExpr(expr.left, env, moduleId) as boolean) && (evalExpr(expr.right, env, moduleId) as boolean);
          if (expr.op === "||") return (evalExpr(expr.left, env, moduleId) as boolean) || (evalExpr(expr.right, env, moduleId) as boolean);
          const l = evalExpr(expr.left, env, moduleId);
          const r = evalExpr(expr.right, env, moduleId);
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
          return evalExpr(expr.cond, env, moduleId) === true
            ? evalBlock(expr.thenBranch, env, moduleId)
            : evalBlock(expr.elseBranch, env, moduleId);
        case "CallExpr": {
          const ctorMeta = getResolvedCtor(expr.id, moduleId);
          if (ctorMeta && ctorMeta.singleField) {
            const val = evalExpr(expr.args[0]!, env, moduleId);
            const fields: Record<string, SimonValue> = Object.create(null);
            fields[ctorMeta.singleField] = val;
            tracker.alloc(1, expr.span);
            const vv: VariantValue = Object.freeze({
              __simon: "variant",
              type: ctorMeta.typeName,
              typeId: ctorMeta.typeId,
              tag: ctorMeta.tag,
              fields: Object.freeze(fields),
            });
            return vv;
          }
          const fnSig = resolveUserFn(expr.callee, moduleId);
          if (!fnSig) return evalBuiltin(expr.id, expr.callee, expr.args, expr.namedArgs, env, expr.span, moduleId);
          const args = evalCallArgs(expr.id, fnSig.params, fnSig.moduleId, expr.args, expr.namedArgs, env, moduleId);
          return invokeUserFn(fnSig, args, expr.span);
        }
        case "VariantCtorExpr": {
          const ctorMeta = getResolvedCtor(expr.id, moduleId)!;
          const fields: Record<string, SimonValue> = Object.create(null);
          for (const f of expr.fields) {
            fields[f.name] = evalExpr(f.value, env, moduleId);
          }
          tracker.alloc(1, expr.span);
          const vv: VariantValue = Object.freeze({
            __simon: "variant",
            type: ctorMeta.typeName,
            typeId: ctorMeta.typeId,
            tag: ctorMeta.tag,
            fields: Object.freeze(fields),
          });
          return vv;
        }
        case "MatchExpr": {
          const scrutVal = evalExpr(expr.scrutinee, env, moduleId);
          for (const arm of expr.arms) {
            const bindings = new Map<string, SimonValue>();
            if (matchPattern(arm.pattern, scrutVal, bindings, arm.pattern.span, moduleId)) {
              const armEnv = new Map(env);
              for (const [k, v] of bindings) armEnv.set(k, v);
              return evalBlock(arm.body, armEnv, moduleId);
            }
          }
          throw new EvalError("NON_EXHAUSTIVE_MATCH", "No match arm matched value at runtime", expr.span);
        }
        case "CapCallExpr": {
          const modFnSig = resolveUserFn(expr.capability, moduleId);
          if (modFnSig) {
            const args = evalCallArgs(expr.id, modFnSig.params, modFnSig.moduleId, expr.args, expr.namedArgs, env, moduleId);
            return invokeUserFn(modFnSig, args, expr.span);
          }
          const pureFn = checked.pureFunctions.get(expr.capability);
          if (pureFn) {
            const args = evalCallArgs(expr.id, pureFn.params, undefined, expr.args, expr.namedArgs, env, moduleId);
            return invokePureLibFn(pureFn, args, expr.span);
          }
          const contract = checked.manifest.capabilities.get(expr.capability)!;
          const posVals = expr.args.map((a) => evalExpr(a, env, moduleId));
          const namedVals = (expr.namedArgs ?? []).map((na) => evalExpr(na.value, env, moduleId));
          const capCallPlan = getResolvedCall(expr.id, moduleId);
          const args = capCallPlan
            ? capCallPlan.bindings.map((b, idx) => {
                const val = b.kind === "pos" ? posVals[b.index]! : b.kind === "named" ? namedVals[b.index]! : undefined!;
                const argSpan = b.kind === "pos" ? expr.args[b.index]!.span : b.kind === "named" ? expr.namedArgs![b.index]!.value.span : expr.span;
                validateCapabilityArgValue(contract, idx, val, argSpan, 0, limits.maxNesting);
                return val;
              })
            : posVals.map((val, idx) => {
                validateCapabilityArgValue(contract, idx, val, expr.args[idx]!.span, 0, limits.maxNesting);
                return val;
              });
          tracker.alloc(1, expr.span);
          const action: ActionValue = Object.freeze({
            __simon: "action",
            capability: contract.name,
            version: contract.version,
            effect: contract.effect,
            args: Object.freeze(args),
            sourceSpan: expr.span,
          });
          return action;
        }
      }
    };

    const rawResult = evalBlock(handler.decl.body, scope, checked.moduleId);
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
    const actionSpans = Object.freeze(
      actionList.map((a) => (isActionValue(a) ? (a.sourceSpan ?? null) : null))
    );

    return {
      ok: true,
      revision: checked.revision,
      event: eventName,
      state: nextStatePlain,
      actions,
      actionSpans,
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
