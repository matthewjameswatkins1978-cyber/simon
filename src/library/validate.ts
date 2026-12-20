import { validateCreativeComponentContract } from "../baby/shared/contracts.js";
import { BUILTIN_MAP } from "../core/builtins.js";
import { check } from "../core/checker.js";
import { plan } from "../core/eval.js";
import { CapabilityManifest, ModuleResolver, PureLibrary, typeToString } from "../core/types.js";
import { computeModuleDigest, ExtendedDocsRegistry, LibraryEcosystem } from "./contract.js";

export interface ValidationIssue {
  readonly code:
    | "DUPLICATE_MODULE"
    | "DUPLICATE_SYMBOL"
    | "DIGEST_MISMATCH"
    | "MISSING_CONTRACT"
    | "MISSING_COST"
    | "AUTHORITY_CONFLICT"
    | "SIGNATURE_DRIFT"
    | "EXAMPLE_CHECK_FAILED"
    | "EXAMPLE_PLAN_FAILED"
    | "ORPHAN_DOC"
    | "INVALID_CREATIVE_CONTRACT";
  readonly severity: "error" | "warning";
  readonly targetId: string;
  readonly message: string;
}

export interface ValidationReport {
  readonly ok: boolean;
  readonly modulesChecked: number;
  readonly symbolsChecked: number;
  readonly examplesChecked: number;
  readonly issues: readonly ValidationIssue[];
}

export function validateLibraryEcosystem(
  ecosystem: LibraryEcosystem,
  opts?: {
    readonly pureLibraries?: readonly PureLibrary[];
    readonly manifests?: readonly { readonly moduleId: string; readonly manifest: CapabilityManifest }[];
    readonly moduleResolver?: ModuleResolver;
    readonly docs?: ExtendedDocsRegistry;
    readonly executeExamples?: boolean;
  }
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const modIds = new Set<string>();
  const symIds = new Set<string>();
  const pureMap = new Map((opts?.pureLibraries ?? []).map((l) => [l.id, l]));
  const manifestMap = new Map((opts?.manifests ?? []).map((m) => [m.moduleId, m.manifest]));
  const modById = new Map(ecosystem.modules.map((m) => [m.moduleId, m]));

  for (const mod of ecosystem.modules) {
    if (modIds.has(mod.moduleId)) {
      issues.push({ code: "DUPLICATE_MODULE", severity: "error", targetId: mod.moduleId, message: `Duplicate moduleId '${mod.moduleId}'` });
    }
    modIds.add(mod.moduleId);
    const modEntries = ecosystem.entries.filter((e) => e.moduleId === mod.moduleId);
    const expectedDigest = computeModuleDigest(mod.moduleId, mod.version, modEntries);
    if (mod.digest !== expectedDigest) {
      issues.push({
        code: "DIGEST_MISMATCH",
        severity: "error",
        targetId: mod.moduleId,
        message: `Module '${mod.moduleId}' digest mismatch: expected ${expectedDigest}, got ${mod.digest}`,
      });
    }
  }

  for (const entry of ecosystem.entries) {
    if (symIds.has(entry.symbolId)) {
      issues.push({ code: "DUPLICATE_SYMBOL", severity: "error", targetId: entry.symbolId, message: `Duplicate symbolId '${entry.symbolId}'` });
    }
    symIds.add(entry.symbolId);

    const contract = ecosystem.contracts.get(entry.symbolId);
    if (!contract) {
      issues.push({ code: "MISSING_CONTRACT", severity: "error", targetId: entry.symbolId, message: `Missing SemanticContract for '${entry.symbolId}'` });
      continue;
    }

    if (!contract.cost || !contract.cost.fuelFormula || !contract.cost.allocationsFormula) {
      issues.push({ code: "MISSING_COST", severity: "error", targetId: entry.symbolId, message: `Incomplete CostContract for '${entry.symbolId}'` });
    }
    if (contract.creative) {
      for (const err of validateCreativeComponentContract(contract.creative)) {
        issues.push({
          code: "INVALID_CREATIVE_CONTRACT",
          severity: "error",
          targetId: entry.symbolId,
          message: `CreativeComponentContract error on '${entry.symbolId}': ${err}`,
        });
      }
    }

    if ((entry.moduleKind === "host_pure" || entry.moduleKind === "core_builtin") && entry.authority.kind !== "pure") {
      issues.push({
        code: "AUTHORITY_CONFLICT",
        severity: "error",
        targetId: entry.symbolId,
        message: `Pure module '${entry.moduleId}' cannot declare capability authority on '${entry.symbolId}'`,
      });
    }
    if (entry.moduleKind === "native_simon") {
      const modMeta = modById.get(entry.moduleId);
      const hasCaps = (modMeta?.requiredCapabilities?.length ?? 0) > 0;
      if (entry.symbolKind === "type" && entry.authority.kind !== "pure") {
        issues.push({
          code: "AUTHORITY_CONFLICT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Exported type '${entry.symbolId}' cannot declare capability authority`,
        });
      } else if (entry.symbolKind !== "type" && !hasCaps && entry.authority.kind !== "pure") {
        issues.push({
          code: "AUTHORITY_CONFLICT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Pure native module '${entry.moduleId}' cannot declare capability authority on '${entry.symbolId}'`,
        });
      } else if (entry.symbolKind !== "type" && hasCaps && (entry.authority.kind !== "capability" || !entry.authority.requiresGrant)) {
        issues.push({
          code: "AUTHORITY_CONFLICT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Capability-using native module '${entry.moduleId}' must require host grant on '${entry.symbolId}'`,
        });
      }
    }
    if (entry.moduleKind === "host_capability" && (entry.authority.kind !== "capability" || !entry.authority.requiresGrant)) {
      issues.push({
        code: "AUTHORITY_CONFLICT",
        severity: "error",
        targetId: entry.symbolId,
        message: `Capability module '${entry.moduleId}' must declare grant-required capability authority on '${entry.symbolId}'`,
      });
    }

    // Verify against live implementation registrations when supplied
    if (entry.moduleKind === "core_builtin") {
      const b = BUILTIN_MAP.get(entry.name);
      if (!b || b.signature !== entry.signature) {
        issues.push({
          code: "SIGNATURE_DRIFT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Builtin '${entry.name}' signature drift against core/builtins.ts`,
        });
      }
    } else if (entry.moduleKind === "host_pure") {
      const lib = pureMap.get(entry.moduleId);
      const fn = lib?.functions.find((f) => f.name === entry.name);
      if (lib && (!fn || `${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(fn.returnType)}` !== entry.signature)) {
        issues.push({
          code: "SIGNATURE_DRIFT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Pure library function '${entry.symbolId}' drifted from live implementation`,
        });
      }
    } else if (entry.moduleKind === "host_capability") {
      const mf = manifestMap.get(entry.moduleId);
      const cap = mf?.capabilities.get(entry.name);
      if (mf && (!cap || `${cap.name}(${cap.parameters.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> action` !== entry.signature)) {
        issues.push({
          code: "SIGNATURE_DRIFT",
          severity: "error",
          targetId: entry.symbolId,
          message: `Capability '${entry.symbolId}' drifted from live CapabilityManifest`,
        });
      }
    }
  }

  let examplesChecked = 0;
  if (opts?.docs) {
    const emptyManifest: CapabilityManifest = { capabilities: new Map() };
    for (const [docId, doc] of opts.docs) {
      if (!symIds.has(docId)) {
        issues.push({ code: "ORPHAN_DOC", severity: "warning", targetId: docId, message: `ExtendedDoc '${docId}' has no matching CatalogueEntry` });
        continue;
      }
      for (const ex of doc.examples) {
        examplesChecked += 1;
        const libs = ex.libraries.map((id) => pureMap.get(id)).filter((x): x is PureLibrary => Boolean(x));
        const caps = new Map<string, import("../core/types.js").CapabilityContract>();
        for (const mf of manifestMap.values()) {
          for (const capName of ex.capabilities) {
            const c = mf.capabilities.get(capName);
            if (c) caps.set(capName, c);
          }
        }
        const manifest: CapabilityManifest = caps.size > 0 ? { capabilities: caps } : emptyManifest;
        const checked = check(ex.source, {
          manifest,
          libraries: libs,
          ...(opts.moduleResolver ? { moduleResolver: opts.moduleResolver } : {}),
        });
        if (checked.status !== ex.expectedStatus) {
          issues.push({
            code: "EXAMPLE_CHECK_FAILED",
            severity: "error",
            targetId: docId,
            message: `Example '${ex.title}' expected status '${ex.expectedStatus}', got '${checked.status}': ${JSON.stringify(checked.diagnostics)}`,
          });
          continue;
        }
        if (opts.executeExamples && checked.status === "valid" && ex.event) {
          const planned = plan(checked, ex.event, ex.payload ?? null, null);
          if (!planned.ok) {
            issues.push({
              code: "EXAMPLE_PLAN_FAILED",
              severity: "error",
              targetId: docId,
              message: `Example '${ex.title}' plan failed: ${planned.error.code} ${planned.error.message}`,
            });
          }
        }
      }
    }
  }

  return {
    ok: issues.every((i) => i.severity !== "error"),
    modulesChecked: ecosystem.modules.length,
    symbolsChecked: ecosystem.entries.length,
    examplesChecked,
    issues,
  };
}
