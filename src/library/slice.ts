import {
  BlockExpr,
  CheckedFnSig,
  CheckedProgram,
  Diagnostic,
  Expr,
  FunctionSummary,
  HoleInfo,
  SimonType,
  Span,
  analyzeProgramSummaries,
  describeCore,
  inspect,
  typeToString,
} from "../core/index.js";
import {
  AvailabilityState,
  CatalogueEntry,
} from "./contract.js";
import {
  ContextualDiscoveryBundle,
  ContractDiagnosticGuidance,
  DiscoveredTypeInfo,
  LibraryIndex,
  createLibraryIndex,
} from "./discovery.js";
import { createDefaultEcosystem } from "./registry.js";

const TEXT_ENCODER = new TextEncoder();

function byteLen(s: string): number {
  return TEXT_ENCODER.encode(s).length;
}

function validateNonNegInt(name: string, n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`describeSlice: ${name} must be a nonnegative safe integer (got ${String(n)})`);
  }
  return n;
}

export interface DescribeSliceOptions {
  readonly targets?: readonly string[];
  readonly diagnostic?: Diagnostic;
  readonly index?: LibraryIndex;
  readonly grants?: import("../host/runner.js").HostGrants;
  readonly maxDeclarations?: number;
  readonly maxBytes?: number;
  readonly maxDepth?: number;
  readonly includeCoreReference?: boolean;
}

export interface SliceDeclaration {
  readonly id: string;
  readonly kind: "fn" | "handler" | "imported_fn";
  readonly moduleId: string;
  readonly name: string;
  readonly signature: string;
  readonly nodeId?: number;
  readonly span?: Span;
  readonly pure?: boolean;
  readonly failureBehavior?: string;
  readonly valueReuseEligible?: boolean;
}

export interface SliceCapabilityInfo {
  readonly capability: string;
  readonly effect: string;
  readonly availability: AvailabilityState;
}

export interface SliceRepairContext {
  readonly revision: string;
  readonly targetNodeIds: readonly number[];
  readonly holeCount: number;
  readonly diagnosticCount: number;
  readonly patchContract: string;
}

export interface SliceTruncationInfo {
  readonly declarationsTruncated: boolean;
  readonly bytesTruncated: boolean;
  readonly omittedDeclarations: number;
}

export interface DescribeSliceResult {
  readonly revision: string;
  readonly status: CheckedProgram["status"];
  readonly coreReference?: string;
  readonly declarations: readonly SliceDeclaration[];
  readonly types: readonly DiscoveredTypeInfo[];
  readonly capabilities: readonly SliceCapabilityInfo[];
  readonly holes: readonly HoleInfo[];
  readonly diagnostics: readonly Diagnostic[];
  readonly diagnosticGuidance?: ContractDiagnosticGuidance;
  readonly discovery: ContextualDiscoveryBundle;
  readonly repairContext: SliceRepairContext;
  readonly truncated: SliceTruncationInfo;
  readonly compactText: string;
  readonly bytes: number;
}

function collectNamedTypesFromType(t: SimonType, out: Set<string>): void {
  switch (t.kind) {
    case "list":
      collectNamedTypesFromType(t.item, out);
      break;
    case "record":
      for (const k of Object.keys(t.fields).sort()) {
        collectNamedTypesFromType(t.fields[k]!, out);
      }
      break;
    case "variant":
      out.add(t.name);
      for (const c of t.constructors) {
        for (const f of c.fields) {
          collectNamedTypesFromType(f.type, out);
        }
      }
      break;
    default:
      break;
  }
}

function collectBlockRefs(
  block: BlockExpr,
  checked: CheckedProgram,
  outFns: Set<string>,
  outCaps: Set<string>
): void {
  for (const stmt of block.lets) {
    collectExprRefs(stmt.value, checked, outFns, outCaps);
  }
  collectExprRefs(block.result, checked, outFns, outCaps);
}

function collectExprRefs(
  expr: Expr,
  checked: CheckedProgram,
  outFns: Set<string>,
  outCaps: Set<string>
): void {
  switch (expr.kind) {
    case "Ident":
      outFns.add(expr.name);
      break;
    case "ListLit":
      for (const item of expr.items) collectExprRefs(item, checked, outFns, outCaps);
      break;
    case "RecordLit":
    case "RecordUpdateExpr":
      for (const f of expr.fields) collectExprRefs(f.value, checked, outFns, outCaps);
      break;
    case "PipeExpr":
      collectExprRefs(expr.left, checked, outFns, outCaps);
      collectExprRefs(expr.target, checked, outFns, outCaps);
      break;
    case "FieldAccess":
      collectExprRefs(expr.target, checked, outFns, outCaps);
      break;
    case "UnaryExpr":
      collectExprRefs(expr.operand, checked, outFns, outCaps);
      break;
    case "BinaryExpr":
      collectExprRefs(expr.left, checked, outFns, outCaps);
      collectExprRefs(expr.right, checked, outFns, outCaps);
      break;
    case "IfExpr":
      collectExprRefs(expr.cond, checked, outFns, outCaps);
      collectBlockRefs(expr.thenBranch, checked, outFns, outCaps);
      collectBlockRefs(expr.elseBranch, checked, outFns, outCaps);
      break;
    case "RangeExpr":
      collectExprRefs(expr.start, checked, outFns, outCaps);
      collectExprRefs(expr.end, checked, outFns, outCaps);
      break;
    case "TimedExpr":
      collectExprRefs(expr.value, checked, outFns, outCaps);
      collectExprRefs(expr.duration, checked, outFns, outCaps);
      break;
    case "CallExpr":
      outFns.add(expr.callee);
      for (const a of expr.args) collectExprRefs(a, checked, outFns, outCaps);
      if (expr.namedArgs) {
        for (const na of expr.namedArgs) collectExprRefs(na.value, checked, outFns, outCaps);
      }
      break;
    case "CapCallExpr":
      outCaps.add(expr.capability);
      for (const a of expr.args) collectExprRefs(a, checked, outFns, outCaps);
      if (expr.namedArgs) {
        for (const na of expr.namedArgs) collectExprRefs(na.value, checked, outFns, outCaps);
      }
      break;
    case "VariantCtorExpr":
      for (const f of expr.fields) collectExprRefs(f.value, checked, outFns, outCaps);
      break;
    case "MatchExpr":
      collectExprRefs(expr.scrutinee, checked, outFns, outCaps);
      for (const arm of expr.arms) {
        collectBlockRefs(arm.body, checked, outFns, outCaps);
      }
      break;
    default:
      break;
  }
}

export function describeSlice(
  checked: CheckedProgram,
  options: DescribeSliceOptions = {}
): DescribeSliceResult {
  const maxDeclarations = validateNonNegInt("maxDeclarations", options.maxDeclarations ?? 12);
  const maxBytes = validateNonNegInt("maxBytes", options.maxBytes ?? 8192);
  const maxDepth = validateNonNegInt("maxDepth", options.maxDepth ?? 8);
  const includeCoreReference = options.includeCoreReference ?? true;

  const index =
    options.index ??
    createLibraryIndex(createDefaultEcosystem(), {
      manifest: checked.manifest,
      grants: options.grants,
      loadedLibraries: [],
    });

  const summaries: ReadonlyMap<string, FunctionSummary> =
    checked.functionSummaries ?? analyzeProgramSummaries(checked);

  const mainModuleId = checked.moduleId ?? "<main>";
  const allFnSigs = new Map<string, { moduleId: string; name: string; sig: CheckedFnSig; summary?: FunctionSummary }>();
  for (const [name, sig] of checked.functions) {
    const modId = sig.moduleId ?? mainModuleId;
    const summary = summaries.get(name) ?? summaries.get(`${modId}:${name}`);
    const item = { moduleId: modId, name, sig, ...(summary ? { summary } : {}) };
    allFnSigs.set(`${modId}:${name}`, item);
    if (modId === mainModuleId) {
      allFnSigs.set(name, item);
    }
  }
  if (checked.linkedModules) {
    for (const [modId, mod] of checked.linkedModules) {
      for (const [name, sig] of mod.functions) {
        const summary = mod.functionSummaries?.get(name) ?? summaries.get(`${modId}:${name}`);
        allFnSigs.set(`${modId}:${name}`, {
          moduleId: modId,
          name,
          sig,
          ...(summary ? { summary } : {}),
        });
      }
    }
  }

  // Reuse inspect() for structured summary/hole counts & node context
  inspect(checked, { kind: "summary" });
  const inspectedHoles = inspect(checked, { kind: "holes" }) as readonly HoleInfo[];

  // Determine initial seed targets deterministically
  const seedNames: string[] = [];
  if (options.targets && options.targets.length > 0) {
    for (const t of options.targets) seedNames.push(t);
  } else {
    for (const hole of inspectedHoles) {
      for (const [hName, hSig] of checked.handlers) {
        if (hole.span.start >= hSig.decl.span.start && hole.span.end <= hSig.decl.span.end) {
          if (!seedNames.includes(hName)) seedNames.push(hName);
        }
      }
      for (const [fName, fSig] of checked.functions) {
        if (hole.span.start >= fSig.decl.span.start && hole.span.end <= fSig.decl.span.end) {
          if (!seedNames.includes(fName)) seedNames.push(fName);
        }
      }
    }
    if (seedNames.length === 0) {
      for (const hName of [...checked.handlers.keys()].sort()) {
        if (!seedNames.includes(hName)) seedNames.push(hName);
      }
      for (const fName of [...checked.functions.keys()].sort()) {
        if (!seedNames.includes(fName)) seedNames.push(fName);
      }
    }
  }

  const visited = new Set<string>();
  const declarations: SliceDeclaration[] = [];
  const referencedTypeNames = new Set<string>();
  const referencedCaps = new Set<string>();
  let omittedDeclarations = 0;
  let declarationsTruncated = false;

  const queue: Array<{ key: string; depth: number }> = seedNames.map((k) => ({ key: k, depth: 0 }));

  while (queue.length > 0) {
    const item = queue.shift()!;
    if (visited.has(item.key)) continue;

    // Handler match
    const handler = checked.handlers.get(item.key);
    if (handler) {
      visited.add(item.key);
      if (declarations.length >= maxDeclarations) {
        declarationsTruncated = true;
        omittedDeclarations++;
        continue;
      }
      const paramsList = handler.decl.params
        .map((p) => `${p.name}: ${p.typeExpr.kind === "NamedType" ? p.typeExpr.name : "..."}`)
        .join(", ");
      const sigStr = `on ${handler.event}(${paramsList}) -> ${typeToString(handler.returnType)}`;
      if (handler.stateType) collectNamedTypesFromType(handler.stateType, referencedTypeNames);
      if (handler.eventType) collectNamedTypesFromType(handler.eventType, referencedTypeNames);
      collectNamedTypesFromType(handler.returnType, referencedTypeNames);

      const directFns = new Set<string>();
      collectBlockRefs(handler.decl.body, checked, directFns, referencedCaps);

      declarations.push({
        id: `handler:${handler.event}`,
        kind: "handler",
        moduleId: mainModuleId,
        name: handler.event,
        signature: sigStr,
        nodeId: handler.decl.id,
        span: handler.decl.span,
      });

      if (item.depth < maxDepth) {
        for (const d of [...directFns].sort()) {
          if (!visited.has(d)) queue.push({ key: d, depth: item.depth + 1 });
        }
      }
      continue;
    }

    // Function match (qualified or local)
    const entry = allFnSigs.get(item.key);
    if (!entry) continue;
    const canonicalKey = `${entry.moduleId}:${entry.name}`;
    if (visited.has(canonicalKey)) continue;
    visited.add(item.key);
    visited.add(canonicalKey);

    if (declarations.length >= maxDeclarations) {
      declarationsTruncated = true;
      omittedDeclarations++;
      continue;
    }

    const summary = entry.summary;
    const sig = entry.sig;
    const sigStr = `fn ${entry.name}(${sig.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(sig.returnType)}`;
    for (const p of sig.params) collectNamedTypesFromType(p.type, referencedTypeNames);
    collectNamedTypesFromType(sig.returnType, referencedTypeNames);

    if (summary) {
      for (const cap of summary.capabilities) referencedCaps.add(cap);
    }

    declarations.push({
      id: canonicalKey,
      kind: entry.moduleId === mainModuleId ? "fn" : "imported_fn",
      moduleId: entry.moduleId,
      name: entry.name,
      signature: sigStr,
      nodeId: sig.decl.id,
      span: sig.decl.span,
      ...(summary
        ? {
            pure: summary.pure,
            failureBehavior: summary.failureBehavior,
            valueReuseEligible: summary.valueReuseEligible,
          }
        : {}),
    });

    if (item.depth < maxDepth) {
      const nextDeps = new Set<string>();
      if (summary && summary.analysisStatus === "complete") {
        for (const dep of summary.directDependencies) nextDeps.add(dep);
      } else {
        collectBlockRefs(sig.decl.body, checked, nextDeps, referencedCaps);
      }
      for (const dep of [...nextDeps].sort()) {
        if (!visited.has(dep)) {
          queue.push({ key: dep, depth: item.depth + 1 });
        }
      }
    }
  }

  // Capabilities with host-authority availability
  const capabilities: SliceCapabilityInfo[] = [];
  for (const req of checked.requiredCapabilities) {
    const capId = req.name;
    const dotIdx = capId.indexOf(".");
    const capNs = dotIdx >= 0 ? capId.slice(0, dotIdx) : capId;
    if (referencedCaps.size === 0 || referencedCaps.has(capId) || referencedCaps.has(capNs)) {
      const sym = index.describeSymbol(capId);
      const capEntry: CatalogueEntry = sym?.entry ?? {
        symbolId: `cap:${capId}`,
        moduleId: capNs,
        moduleKind: "host_capability",
        name: req.effect,
        symbolKind: "capability",
        signature: `${capId}() -> action`,
        domains: [],
        roles: [],
        authority: { kind: "capability", effect: req.effect, requiresGrant: true },
      };
      capabilities.push({
        capability: capId,
        effect: req.effect,
        availability: index.availabilityOf(capEntry),
      });
    }
  }
  capabilities.sort((a, b) => {
    const ak = `${a.capability}.${a.effect}`;
    const bk = `${b.capability}.${b.effect}`;
    return ak < bk ? -1 : ak > bk ? 1 : 0;
  });

  const primaryDiag = options.diagnostic ?? checked.diagnostics[0];
  const discovery = index.discoverContext({
    ...(options.targets && options.targets.length > 0 ? { task: options.targets.join(" ") } : {}),
    ...(primaryDiag ? { diagnostic: primaryDiag } : {}),
    symbolLimit: Math.min(8, maxDeclarations),
  });

  const types: DiscoveredTypeInfo[] = [];
  const seenTypes = new Set<string>();
  const addType = (info: DiscoveredTypeInfo) => {
    const tk = `${info.moduleId}:${info.name}`;
    if (!seenTypes.has(tk)) {
      seenTypes.add(tk);
      types.push(info);
    }
  };

  if (checked.ast?.variants) {
    for (const v of checked.ast.variants) {
      if (referencedTypeNames.size === 0 || referencedTypeNames.has(v.name) || options.targets?.includes(v.name)) {
        addType({
          name: v.name,
          moduleId: mainModuleId,
          signature: v.constructors
            .map((c) => (c.fields.length === 0 ? c.tag : `${c.tag}(${c.fields.map((f) => f.name).join(", ")})`))
            .join(" | "),
          constructors: v.constructors.map((c) => c.tag),
        });
      }
    }
  }
  if (checked.linkedModules) {
    for (const [modId, mod] of checked.linkedModules) {
      for (const t of mod.interface.exportedTypes.values()) {
        if (referencedTypeNames.size === 0 || referencedTypeNames.has(t.name) || options.targets?.includes(t.name)) {
          addType({
            name: t.name,
            moduleId: modId,
            signature: typeToString(t.type),
            ...(t.kind === "variant" && t.type.kind === "variant"
              ? { constructors: t.type.constructors.map((c) => c.tag) }
              : {}),
          });
        }
      }
    }
  }
  for (const t of discovery.matchedTypes) {
    if (
      referencedTypeNames.size === 0 ||
      referencedTypeNames.has(t.name) ||
      t.name === "Option<T>" ||
      t.name === "Outcome<T>"
    ) {
      addType(t);
    }
  }

  const coreReference = includeCoreReference
    ? describeCore({ manifest: checked.manifest })
    : undefined;

  const diagnosticGuidance = primaryDiag
    ? index.diagnoseWithContract(primaryDiag, options.targets?.[0], checked.revision)
    : undefined;

  const targetNodeIds = declarations
    .map((d) => d.nodeId)
    .filter((id): id is number => typeof id === "number");

  const repairContext: SliceRepairContext = {
    revision: checked.revision,
    targetNodeIds,
    holeCount: checked.holes.length,
    diagnosticCount: checked.diagnostics.length,
    patchContract: "patchNode(checked, nodeId, replacement) requires exact checked.revision",
  };

  // Build bounded compactText respecting maxBytes
  const lines: string[] = [
    `# Simon Slice (rev=${checked.revision}, status=${checked.status})`,
    `declarations=${declarations.length}${declarationsTruncated ? ` (truncated +${omittedDeclarations})` : ""}`,
  ];
  for (const d of declarations) {
    lines.push(
      `- [${d.kind}${d.nodeId !== undefined ? `#${d.nodeId}` : ""}] ${d.signature}${d.failureBehavior ? ` // ${d.failureBehavior}` : ""}`
    );
  }
  if (types.length > 0) {
    lines.push("types:");
    for (const t of types) {
      lines.push(`- ${t.name}: ${t.signature}`);
    }
  }
  if (capabilities.length > 0) {
    lines.push("capabilities:");
    for (const c of capabilities) {
      lines.push(`- ${c.capability}.${c.effect} [${c.availability}]`);
    }
  }
  if (checked.holes.length > 0) {
    lines.push(`holes: ${checked.holes.map((h) => `?${h.name}:${h.expectedType}`).join(", ")}`);
  }
  if (diagnosticGuidance) {
    lines.push(`diagnostic ${diagnosticGuidance.code}: ${diagnosticGuidance.why}`);
  }

  let compactText = "";
  let bytesTruncated = false;
  for (const line of lines) {
    const candidate = compactText.length === 0 ? line : `${compactText}\n${line}`;
    if (byteLen(candidate) > maxBytes) {
      bytesTruncated = true;
      break;
    }
    compactText = candidate;
  }
  if (compactText.length === 0 && maxBytes > 0) {
    compactText = lines[0]!.slice(0, maxBytes);
    bytesTruncated = true;
  }

  return {
    revision: checked.revision,
    status: checked.status,
    ...(coreReference !== undefined ? { coreReference } : {}),
    declarations,
    types,
    capabilities,
    holes: checked.holes,
    diagnostics: checked.diagnostics,
    ...(diagnosticGuidance ? { diagnosticGuidance } : {}),
    discovery,
    repairContext,
    truncated: {
      declarationsTruncated,
      bytesTruncated,
      omittedDeclarations,
    },
    compactText,
    bytes: byteLen(compactText),
  };
}
