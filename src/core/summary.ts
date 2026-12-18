/**
 * Shared bounded semantic analysis and canonical projection for Simon functions.
 * Computes conservative failure, cost, purity, optimization eligibility, and
 * content-addressed semantic digests without duplicating call-resolution rules.
 */

import { ResourceBudget } from "./budget.js";
import { BUILTIN_MAP } from "./builtins.js";
import { utf8ByteLength } from "./data.js";
import { sha256Hex } from "./hash.js";
import { LinkedModule } from "./modules.js";
import {
  BlockExpr,
  canonicalTypeId,
  CapabilityManifest,
  CheckedFnSig,
  containsTypeKind,
  CostBoundKind,
  Expr,
  FailureBehavior,
  FunctionSummary,
  Limits,
  NamedArg,
  NodeMeta,
  Pattern,
  PureFnContract,
  ResolvedCallPlan,
  ResolvedCtorMeta,
  SimonType,
  SummaryStatus,
  variantFamilyId,
} from "./types.js";

export const SIMON_SEMANTICS_VERSION = "simon-sem/1";

export interface SummaryComputationInput {
  readonly moduleId: string;
  readonly functions: ReadonlyMap<string, CheckedFnSig>;
  readonly linkedDeps: ReadonlyMap<string, LinkedModule>;
  readonly importedNamespaces: ReadonlyMap<string, LinkedModule>;
  readonly importedFns: ReadonlyMap<string, { readonly moduleId: string; readonly fnName: string; readonly sig: CheckedFnSig }>;
  readonly pureFunctions: ReadonlyMap<string, PureFnContract>;
  readonly manifest: CapabilityManifest;
  readonly nodeMap: ReadonlyMap<number, NodeMeta>;
  readonly resolvedCtors: ReadonlyMap<number, ResolvedCtorMeta>;
  readonly resolvedCalls: ReadonlyMap<number, ResolvedCallPlan>;
  readonly programValid: boolean;
  readonly limits: Limits;
  readonly budget: ResourceBudget;
}

export function computeFunctionSummaries(input: SummaryComputationInput): Map<string, FunctionSummary> {
  const {
    moduleId,
    functions,
    linkedDeps,
    importedNamespaces,
    importedFns,
    pureFunctions,
    manifest,
    nodeMap,
    resolvedCtors,
    resolvedCalls,
    programValid,
    limits,
    budget,
  } = input;

  const summaries = new Map<string, FunctionSummary>();
  const visiting = new Set<string>();

  const lookupFnSig = (name: string): CheckedFnSig | undefined =>
    functions.get(name) ?? importedFns.get(name)?.sig;

  const lookupQualifiedFnSig = (cap: string): CheckedFnSig | undefined => {
    const dotIdx = cap.indexOf(".");
    if (dotIdx === -1) return undefined;
    const ns = cap.slice(0, dotIdx);
    const fnName = cap.slice(dotIdx + 1);
    const dep = importedNamespaces.get(ns);
    if (!dep || !dep.interface.exportedFunctions.has(fnName)) return undefined;
    return dep.functions.get(fnName);
  };

  const buildDegradedSummary = (
    sig: CheckedFnSig,
    status: Exclude<SummaryStatus, "complete">,
    reasons: readonly string[]
  ): FunctionSummary => {
    const caps = containsTypeKind(sig.returnType, "action") || sig.params.some((p) => containsTypeKind(p.type, "action"));
    return Object.freeze({
      id: `${moduleId}:${sig.name}`,
      moduleId,
      name: sig.name,
      exported: Boolean(sig.exported),
      analysisStatus: status,
      params: Object.freeze(
        sig.params.map((p) =>
          Object.freeze({
            name: p.name,
            typeId: canonicalTypeId(p.type),
            hasDefault: Boolean(p.hasDefault),
          })
        )
      ),
      returnTypeId: canonicalTypeId(sig.returnType),
      directDependencies: Object.freeze([]),
      transitiveDependencies: Object.freeze([]),
      pureLibraryDependencies: Object.freeze([]),
      capabilities: Object.freeze([]),
      pure: false,
      deterministic: false,
      constructsActions: caps,
      failureBehavior: "UNKNOWN",
      mayFail: true,
      failureReasons: Object.freeze([...reasons].sort()),
      resourceExhaustionPossible: true,
      costBound: "UNKNOWN",
      hasTrustworthyCostInfo: false,
      hasTrustworthyDependencyIdentity: false,
      cacheEligible: false,
      parallelEligible: false,
      semanticDigest: null,
    });
  };

  const summarizeFn = (fnName: string): FunctionSummary => {
    const cached = summaries.get(fnName);
    if (cached) return cached;
    const sig = functions.get(fnName)!;

    if (!programValid) {
      const s = buildDegradedSummary(sig, "invalid_program", ["invalid_program"]);
      summaries.set(fnName, s);
      return s;
    }
    if (visiting.has(fnName)) {
      const s = buildDegradedSummary(sig, "invalid_program", ["recursion_cycle"]);
      summaries.set(fnName, s);
      return s;
    }
    if (!budget.charge("work", 1).ok) {
      const s = buildDegradedSummary(sig, "budget_exhausted", ["analysis_budget_exhausted"]);
      summaries.set(fnName, s);
      return s;
    }

    visiting.add(fnName);

    const directLocalDeps = new Set<string>();
    const directImportedDeps = new Set<string>();
    const pureLibDeps = new Set<string>();
    const directCaps = new Set<string>();
    const capContracts = new Map<string, unknown>();
    const directFailures = new Set<string>();
    const refVariants = new Map<string, Extract<SimonType, { kind: "variant" }>>();
    let hasInputDependentCost = false;
    let hasOpaquePureLib = false;

    const chargeStep = (): boolean => budget.charge("work", 1).ok;

    const collectVariantTypes = (t: SimonType | undefined, depth = 0): void => {
      if (!t || depth > limits.maxNesting || budget.isExhausted) return;
      if (!chargeStep()) return;
      if (t.kind === "list") {
        collectVariantTypes(t.item, depth + 1);
      } else if (t.kind === "record") {
        for (const k of Object.keys(t.fields).sort()) {
          collectVariantTypes(t.fields[k], depth + 1);
        }
      } else if (t.kind === "variant") {
        const famId = variantFamilyId(t);
        if (!refVariants.has(famId)) {
          refVariants.set(famId, t);
          for (const c of t.constructors) {
            for (const f of c.fields) collectVariantTypes(f.type, depth + 1);
          }
        }
        for (const a of t.typeArgs ?? []) collectVariantTypes(a, depth + 1);
      }
    };

    const collectNodeType = (nodeId: number) => {
      const meta = nodeMap.get(nodeId);
      if (meta?.type) collectVariantTypes(meta.type);
    };

    const projectPattern = (pat: Pattern, depth = 0): unknown => {
      if (budget.isExhausted || !chargeStep() || depth > limits.maxNesting) return null;
      collectNodeType(pat.id);
      switch (pat.kind) {
        case "WildcardPat":
          return ["_"];
        case "IdentPat":
          return ["id", pat.name];
        case "LitPat":
          return ["lit", pat.value];
        case "RecordPat":
          return [
            "rec_pat",
            pat.fields
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((f) => [f.name, projectPattern(f.pattern, depth + 1)]),
          ];
        case "VariantPat": {
          const ctor = resolvedCtors.get(pat.id);
          const typeId = ctor?.typeId ?? `${pat.qualifier ?? "<unresolved>"}:${pat.tag}`;
          if (pat.positional) {
            return ["ctor_pat_pos", typeId, pat.tag, projectPattern(pat.positional, depth + 1)];
          }
          return [
            "ctor_pat",
            typeId,
            pat.tag,
            pat.fields
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((f) => [f.name, projectPattern(f.pattern, depth + 1)]),
          ];
        }
      }
    };

    const recordFnDep = (calleeSig: CheckedFnSig) => {
      const depMod = calleeSig.moduleId;
      if (depMod !== undefined && depMod !== moduleId) {
        directImportedDeps.add(`${depMod}:${calleeSig.name}`);
      } else if (functions.has(calleeSig.name)) {
        directLocalDeps.add(calleeSig.name);
      }
    };

    const resolveCallbackExpr = (expr: Expr | undefined): CheckedFnSig | undefined => {
      if (!expr) return undefined;
      if (expr.kind === "Ident") return lookupFnSig(expr.name);
      if (expr.kind === "FieldAccess" && expr.target.kind === "Ident") {
        return lookupQualifiedFnSig(`${expr.target.name}.${expr.field}`);
      }
      return undefined;
    };

    const analyzeAndProjectCall = (
      nodeId: number,
      calleeName: string,
      isQualifiedOrCap: boolean,
      args: readonly Expr[],
      namedArgs: readonly NamedArg[] | undefined,
      pipedLeft: Expr | undefined,
      depth: number
    ): unknown => {
      const projLeft = pipedLeft ? [projectExpr(pipedLeft, depth + 1)] : [];
      const projArgs = args.map((a) => projectExpr(a, depth + 1));
      const projNamed = (namedArgs ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((na) => [na.name, projectExpr(na.value, depth + 1)]);
      const callPlan = resolvedCalls.get(nodeId)?.bindings ?? null;

      if (!isQualifiedOrCap) {
        const builtin = BUILTIN_MAP.get(calleeName);
        if (builtin) {
          for (const r of builtin.failureReasons ?? []) directFailures.add(r);
          if (builtin.inputDependentCost) hasInputDependentCost = true;
          let cbTag: unknown = null;
          if (builtin.callbackArgIndex !== undefined) {
            const offset = pipedLeft ? 1 : 0;
            const cbExpr = args[builtin.callbackArgIndex - offset];
            const cbSig = resolveCallbackExpr(cbExpr);
            if (cbSig) {
              recordFnDep(cbSig);
              cbTag = [cbSig.moduleId ?? moduleId, cbSig.name];
            }
          }
          return ["builtin", calleeName, cbTag, ...projLeft, ...projArgs];
        }
        const fnSig = lookupFnSig(calleeName);
        if (fnSig) {
          recordFnDep(fnSig);
          return ["call", `${fnSig.moduleId ?? moduleId}:${fnSig.name}`, callPlan, ...projLeft, ...projArgs, ...projNamed];
        }
        return ["unknown_call", calleeName, ...projLeft, ...projArgs, ...projNamed];
      }

      // Qualified module call, pure library call, or capability call
      const modSig = lookupQualifiedFnSig(calleeName);
      if (modSig) {
        recordFnDep(modSig);
        return ["mod_call", `${modSig.moduleId ?? moduleId}:${modSig.name}`, callPlan, ...projLeft, ...projArgs, ...projNamed];
      }

      const pureFn = pureFunctions.get(calleeName);
      if (pureFn) {
        hasOpaquePureLib = true;
        const pureId = `${pureFn.library}@${pureFn.version}:${pureFn.name}`;
        pureLibDeps.add(pureId);
        return ["pure_lib", pureFn.library, pureFn.version, pureFn.name, callPlan, ...projLeft, ...projArgs, ...projNamed];
      }

      const contract = manifest.capabilities.get(calleeName);
      if (contract) {
        directCaps.add(contract.name);
        if (
          contract.parameters.some(
            (p) =>
              p.min !== undefined ||
              p.max !== undefined ||
              p.integer === true ||
              p.maxLength !== undefined ||
              p.format !== undefined ||
              p.enum !== undefined
          )
        ) {
          directFailures.add("capability_arg_constraint");
        }
        if (!capContracts.has(contract.name)) {
          capContracts.set(contract.name, [
            contract.name,
            contract.version,
            contract.effect,
            contract.parameters.map((p) => [
              p.name,
              canonicalTypeId(p.type),
              p.min ?? null,
              p.max ?? null,
              Boolean(p.integer),
              p.maxLength ?? null,
              p.format ?? null,
              p.enum ?? null,
            ]),
          ]);
        }
        return ["cap", contract.name, contract.version, contract.effect, ...projLeft, ...projArgs, ...projNamed];
      }

      return ["unknown_cap", calleeName, ...projLeft, ...projArgs, ...projNamed];
    };

    const projectBlock = (b: BlockExpr, depth = 0): unknown => {
      if (budget.isExhausted || !chargeStep() || depth > limits.maxNesting) return null;
      return [
        "block",
        b.lets.map((l) => [
          "let",
          l.name,
          l.pattern ? projectPattern(l.pattern, depth + 1) : null,
          projectExpr(l.value, depth + 1),
        ]),
        projectExpr(b.result, depth + 1),
      ];
    };

    const projectExpr = (e: Expr, depth = 0): unknown => {
      if (budget.isExhausted || !chargeStep() || depth > limits.maxNesting) return null;
      collectNodeType(e.id);
      switch (e.kind) {
        case "NumLit":
          return ["num", Object.is(e.value, -0) ? 0 : e.value];
        case "RatLit":
          if (!Number.isSafeInteger(e.num) || !Number.isSafeInteger(e.den) || e.den === 0) {
            directFailures.add("rational_domain");
          }
          return ["rat", e.num, e.den];
        case "RangeExpr":
          directFailures.add("range_bounds");
          directFailures.add("list_size_limit");
          hasInputDependentCost = true;
          return ["range", projectExpr(e.start, depth + 1), projectExpr(e.end, depth + 1)];
        case "TimedExpr":
          directFailures.add("rational_domain");
          hasInputDependentCost = true;
          return ["timed", projectExpr(e.value, depth + 1), projectExpr(e.duration, depth + 1)];
        case "BoolLit":
          return ["bool", e.value];
        case "TextLit":
          return ["text", e.value];
        case "UnitLit":
          return ["unit"];
        case "Ident": {
          const ctor = resolvedCtors.get(e.id);
          if (ctor) return ["ctor_val", ctor.typeId, ctor.tag];
          return ["var", e.name];
        }
        case "HoleExpr":
          directFailures.add("unresolved_hole");
          return ["hole", e.name];
        case "ListLit":
          return ["list", ...e.items.map((it) => projectExpr(it, depth + 1))];
        case "RecordLit":
          return [
            "rec",
            e.fields
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((f) => [f.name, projectExpr(f.value, depth + 1)]),
          ];
        case "RecordUpdateExpr":
          return [
            "rec_upd",
            e.base.name,
            e.fields
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((f) => [f.name, projectExpr(f.value, depth + 1)]),
          ];
        case "FieldAccess": {
          const ctor = resolvedCtors.get(e.id);
          if (ctor) return ["ctor_val", ctor.typeId, ctor.tag];
          return ["field", projectExpr(e.target, depth + 1), e.field];
        }
        case "UnaryExpr":
          return ["un", e.op, projectExpr(e.operand, depth + 1)];
        case "BinaryExpr": {
          if (e.op === "+" || e.op === "-" || e.op === "*") {
            directFailures.add("numeric_overflow");
          } else if (e.op === "/" || e.op === "%") {
            directFailures.add("division_by_zero");
            directFailures.add("numeric_overflow");
          } else if (e.op === "++") {
            directFailures.add("string_size_limit");
            hasInputDependentCost = true;
          } else if (e.op === "==" || e.op === "!=") {
            const lt = nodeMap.get(e.left.id)?.type;
            const rt = nodeMap.get(e.right.id)?.type;
            const isScalar = (t: SimonType | undefined) =>
              t !== undefined && (t.kind === "num" || t.kind === "bool" || t.kind === "text" || t.kind === "unit");
            if (!isScalar(lt) || !isScalar(rt)) {
              hasInputDependentCost = true;
            }
          }
          return ["bin", e.op, projectExpr(e.left, depth + 1), projectExpr(e.right, depth + 1)];
        }
        case "IfExpr":
          return ["if", projectExpr(e.cond, depth + 1), projectBlock(e.thenBranch, depth + 1), projectBlock(e.elseBranch, depth + 1)];
        case "CallExpr": {
          const ctor = resolvedCtors.get(e.id);
          if (ctor) {
            return ["ctor_call", ctor.typeId, ctor.tag, ...e.args.map((a) => projectExpr(a, depth + 1))];
          }
          return analyzeAndProjectCall(e.id, e.callee, false, e.args, e.namedArgs, undefined, depth);
        }
        case "CapCallExpr":
          return analyzeAndProjectCall(e.id, e.capability, true, e.args, e.namedArgs, undefined, depth);
        case "PipeExpr":
          if (e.target.kind === "CallExpr") {
            return analyzeAndProjectCall(e.target.id, e.target.callee, false, e.target.args, e.target.namedArgs, e.left, depth);
          }
          return analyzeAndProjectCall(
            e.target.id,
            (e.target as Extract<Expr, { kind: "CapCallExpr" }>).capability,
            true,
            (e.target as Extract<Expr, { kind: "CapCallExpr" }>).args,
            (e.target as Extract<Expr, { kind: "CapCallExpr" }>).namedArgs,
            e.left,
            depth
          );
        case "VariantCtorExpr": {
          const ctor = resolvedCtors.get(e.id);
          return [
            "ctor",
            ctor?.typeId ?? `${e.qualifier ?? "<unresolved>"}:${e.tag}`,
            e.tag,
            e.fields
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((f) => [f.name, projectExpr(f.value, depth + 1)]),
          ];
        }
        case "MatchExpr":
          return [
            "match",
            projectExpr(e.scrutinee, depth + 1),
            e.arms.map((a) => [projectPattern(a.pattern, depth + 1), projectBlock(a.body, depth + 1)]),
          ];
      }
    };

    for (const p of sig.params) collectVariantTypes(p.type);
    collectVariantTypes(sig.returnType);

    const projectedParams = sig.params.map((p) => [
      p.name,
      canonicalTypeId(p.type),
      Boolean(p.hasDefault),
      p.defaultValue ? projectExpr(p.defaultValue, 0) : null,
    ]);
    const projectedBody = projectBlock(sig.decl.body, 0);

    if (budget.isExhausted) {
      visiting.delete(fnName);
      const s = buildDegradedSummary(sig, "budget_exhausted", ["analysis_budget_exhausted"]);
      summaries.set(fnName, s);
      return s;
    }

    const depSummaries: FunctionSummary[] = [];
    const directDepIds = new Set<string>();
    const transDepIds = new Set<string>();
    const allCaps = new Set<string>(directCaps);
    const allPureLibDeps = new Set<string>(pureLibDeps);
    const depDigests: string[] = [];

    for (const localCallee of Array.from(directLocalDeps).sort()) {
      if (!chargeStep()) break;
      const depId = `${moduleId}:${localCallee}`;
      directDepIds.add(depId);
      transDepIds.add(depId);
      const depSum = summarizeFn(localCallee);
      depSummaries.push(depSum);
      for (const td of depSum.transitiveDependencies) {
        if (!chargeStep()) break;
        transDepIds.add(td);
      }
      for (const c of depSum.capabilities) allCaps.add(c);
      for (const pl of depSum.pureLibraryDependencies) allPureLibDeps.add(pl);
      depDigests.push(`${depId}=${depSum.semanticDigest ?? depSum.analysisStatus}`);
    }

    for (const impKey of Array.from(directImportedDeps).sort()) {
      if (!chargeStep()) break;
      directDepIds.add(impKey);
      transDepIds.add(impKey);
      const colonIdx = impKey.indexOf(":");
      const impMod = impKey.slice(0, colonIdx);
      const impFn = impKey.slice(colonIdx + 1);
      const impSum = linkedDeps.get(impMod)?.functionSummaries?.get(impFn);
      if (impSum) {
        depSummaries.push(impSum);
        for (const td of impSum.transitiveDependencies) {
          if (!chargeStep()) break;
          transDepIds.add(td);
        }
        for (const c of impSum.capabilities) allCaps.add(c);
        for (const pl of impSum.pureLibraryDependencies) allPureLibDeps.add(pl);
        depDigests.push(`${impKey}=${impSum.semanticDigest ?? impSum.analysisStatus}`);
      } else {
        depDigests.push(`${impKey}=missing_summary`);
      }
    }

    visiting.delete(fnName);

    if (budget.isExhausted) {
      const s = buildDegradedSummary(sig, "budget_exhausted", ["analysis_budget_exhausted"]);
      summaries.set(fnName, s);
      return s;
    }

    const depNotComplete = depSummaries.find((d) => d.analysisStatus !== "complete");
    if (depNotComplete && depNotComplete.analysisStatus !== "complete") {
      const s = buildDegradedSummary(sig, depNotComplete.analysisStatus, depNotComplete.failureReasons);
      summaries.set(fnName, s);
      return s;
    }

    const caps = Array.from(allCaps).sort();
    const constructsActions =
      caps.length > 0 ||
      containsTypeKind(sig.returnType, "action") ||
      sig.params.some((p) => containsTypeKind(p.type, "action")) ||
      depSummaries.some((d) => d.constructsActions);
    const pure = !constructsActions && caps.length === 0;
    const deterministic = pure && allPureLibDeps.size === 0;
    const hasTrustworthyDependencyIdentity =
      allPureLibDeps.size === 0 &&
      depSummaries.length === directLocalDeps.size + directImportedDeps.size &&
      depSummaries.every((d) => d.hasTrustworthyDependencyIdentity && d.semanticDigest !== null);

    const reasons = new Set<string>(directFailures);
    if (hasOpaquePureLib) reasons.add("opaque_pure_library");
    if (depSummaries.some((d) => d.failureBehavior === "MAY_FAIL" || d.failureBehavior === "UNKNOWN")) {
      reasons.add("dependency_failure");
    }

    let failureBehavior: FailureBehavior;
    if (hasOpaquePureLib || depSummaries.some((d) => d.failureBehavior === "UNKNOWN")) {
      failureBehavior = "UNKNOWN";
    } else if (reasons.size > 0) {
      failureBehavior = "MAY_FAIL";
    } else {
      failureBehavior = "PROVEN_TOTAL";
    }
    const mayFail = failureBehavior !== "PROVEN_TOTAL";

    let costBound: CostBoundKind;
    if (
      hasOpaquePureLib ||
      hasInputDependentCost ||
      depSummaries.some((d) => d.costBound === "UNKNOWN")
    ) {
      costBound = "UNKNOWN";
    } else {
      costBound = "CONSERVATIVE";
    }
    const hasTrustworthyCostInfo = costBound !== "UNKNOWN";

    const referencedTypes = Array.from(refVariants.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([famId, v]) => [
        famId,
        v.constructors.map((c) => [c.tag, c.fields.map((f) => [f.name, canonicalTypeId(f.type)])]),
      ]);

    const sortedCapContracts = Array.from(capContracts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    const canonPayload = JSON.stringify({
      semVersion: SIMON_SEMANTICS_VERSION,
      id: `${moduleId}:${fnName}`,
      params: projectedParams,
      returnTypeId: canonicalTypeId(sig.returnType),
      body: projectedBody,
      referencedTypes,
      depDigests,
      pureLibDeps: Array.from(allPureLibDeps).sort(),
      capContracts: sortedCapContracts,
    });

    if (!budget.charge("bytes", utf8ByteLength(canonPayload)).ok) {
      const s = buildDegradedSummary(sig, "budget_exhausted", ["analysis_budget_exhausted"]);
      summaries.set(fnName, s);
      return s;
    }

    const semanticDigest = `sha256:${sha256Hex(canonPayload)}`;
    const summary: FunctionSummary = Object.freeze({
      id: `${moduleId}:${fnName}`,
      moduleId,
      name: fnName,
      exported: Boolean(sig.exported),
      analysisStatus: "complete",
      params: Object.freeze(
        sig.params.map((p) =>
          Object.freeze({
            name: p.name,
            typeId: canonicalTypeId(p.type),
            hasDefault: Boolean(p.hasDefault),
          })
        )
      ),
      returnTypeId: canonicalTypeId(sig.returnType),
      directDependencies: Object.freeze(Array.from(directDepIds).sort()),
      transitiveDependencies: Object.freeze(Array.from(transDepIds).sort()),
      pureLibraryDependencies: Object.freeze(Array.from(allPureLibDeps).sort()),
      capabilities: Object.freeze(caps),
      pure,
      deterministic,
      constructsActions,
      failureBehavior,
      mayFail,
      failureReasons: Object.freeze(Array.from(reasons).sort()),
      resourceExhaustionPossible: true,
      costBound,
      hasTrustworthyCostInfo,
      hasTrustworthyDependencyIdentity,
      cacheEligible: pure && deterministic && failureBehavior === "PROVEN_TOTAL" && hasTrustworthyDependencyIdentity,
      parallelEligible: pure && deterministic && failureBehavior === "PROVEN_TOTAL" && !constructsActions,
      semanticDigest,
    });
    summaries.set(fnName, summary);
    return summary;
  };

  for (const fnName of functions.keys()) {
    summarizeFn(fnName);
  }
  return summaries;
}
