/**
 * Single shared projection of callable knowledge across built-ins, pure libraries,
 * host capabilities, and native Simon modules. Distinguishes declared, mechanically
 * derived, proven, unknown, and trusted host claims.
 */

import { BuiltinSpec } from "./builtins.js";
import { ExportedFnInfo } from "./modules.js";
import { CapabilityContract, CapabilityParam, PureFnContract, typeToString } from "./types.js";

export type KnowledgeSource =
  | "declared"
  | "mechanically_derived"
  | "proven"
  | "unknown"
  | "trusted_host";

export interface UnifiedCallableDescriptor {
  readonly symbolId: string;
  readonly kind: "core_builtin" | "host_pure" | "host_capability" | "native_simon";
  readonly signature: string;
  readonly paramNames: readonly string[];
  readonly namedArgsSupported: boolean;
  readonly namedArgsUnsupportedReason?: string;
  readonly paramConstraints: readonly (readonly string[])[];
  readonly failureReasons: readonly string[];
  readonly costKind: "constant" | "linear" | "unknown";
  readonly authority: "pure" | "capability";
  readonly provenance: {
    readonly signature: KnowledgeSource;
    readonly constraints: KnowledgeSource;
    readonly cost: KnowledgeSource;
    readonly authority: KnowledgeSource;
  };
}

export function hasValidUniqueParamNames(params: readonly { readonly name: string }[]): boolean {
  const seen = new Set<string>();
  for (const p of params) {
    if (!p || typeof p.name !== "string" || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(p.name) || seen.has(p.name)) {
      return false;
    }
    seen.add(p.name);
  }
  return true;
}

export function hasCapabilityConstraints(p: CapabilityParam): boolean {
  return (
    p.integer === true ||
    p.min !== undefined ||
    p.max !== undefined ||
    p.maxLength !== undefined ||
    p.format !== undefined ||
    p.enum !== undefined
  );
}

export function describeCapabilityConstraints(p: CapabilityParam): readonly string[] {
  const out: string[] = [];
  if (p.integer) out.push("safe integer");
  if (p.min !== undefined || p.max !== undefined) {
    out.push(`range [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]`);
  }
  if (p.maxLength !== undefined) out.push(`maxLength <= ${p.maxLength}`);
  if (p.format) out.push(`format: ${p.format}`);
  if (p.enum) out.push(`enum: ${p.enum.join(" | ")}`);
  return out;
}

export function deriveBuiltinCostKind(b: BuiltinSpec): "constant" | "linear" | "unknown" {
  return b.inputDependentCost ? "linear" : "constant";
}

export function projectBuiltinDescriptor(b: BuiltinSpec): UnifiedCallableDescriptor {
  const namedArgsSupported =
    !b.namedArgsUnsupportedReason &&
    b.paramNames.length === b.arity &&
    hasValidUniqueParamNames(b.paramNames.map((name) => ({ name })));
  return {
    symbolId: `core.builtins.${b.name}`,
    kind: "core_builtin",
    signature: b.signature,
    paramNames: b.paramNames,
    namedArgsSupported,
    ...(b.namedArgsUnsupportedReason ? { namedArgsUnsupportedReason: b.namedArgsUnsupportedReason } : {}),
    paramConstraints: [],
    failureReasons: b.failureReasons ?? [],
    costKind: deriveBuiltinCostKind(b),
    authority: "pure",
    provenance: {
      signature: "declared",
      constraints: "declared",
      cost: b.inputDependentCost ? "mechanically_derived" : "proven",
      authority: "proven",
    },
  };
}

export function projectPureFnDescriptor(fn: PureFnContract): UnifiedCallableDescriptor {
  const namedArgsSupported = hasValidUniqueParamNames(fn.params);
  return {
    symbolId: fn.name,
    kind: "host_pure",
    signature: `${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(fn.returnType)}`,
    paramNames: fn.params.map((p) => p.name),
    namedArgsSupported,
    ...(!namedArgsSupported ? { namedArgsUnsupportedReason: "Pure library function has duplicate or invalid parameter names; pass arguments positionally." } : {}),
    paramConstraints: fn.params.map(() => []),
    failureReasons: ["opaque_pure_library"],
    costKind: "unknown",
    authority: "pure",
    provenance: {
      signature: "declared",
      constraints: "unknown",
      cost: "unknown",
      authority: "trusted_host",
    },
  };
}

export function projectCapabilityDescriptor(c: CapabilityContract): UnifiedCallableDescriptor {
  const namedArgsSupported = hasValidUniqueParamNames(c.parameters);
  return {
    symbolId: c.name,
    kind: "host_capability",
    signature: `${c.name}(${c.parameters.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> action`,
    paramNames: c.parameters.map((p) => p.name),
    namedArgsSupported,
    ...(!namedArgsSupported ? { namedArgsUnsupportedReason: "Capability manifest has duplicate or invalid parameter names; pass arguments positionally." } : {}),
    paramConstraints: c.parameters.map((p) => describeCapabilityConstraints(p)),
    failureReasons: c.parameters.some(hasCapabilityConstraints) ? ["capability_arg_constraint"] : [],
    costKind: "constant",
    authority: "capability",
    provenance: {
      signature: "declared",
      constraints: "declared",
      cost: "trusted_host",
      authority: "declared",
    },
  };
}

export function projectNativeFnDescriptor(moduleId: string, fn: ExportedFnInfo): UnifiedCallableDescriptor {
  const namedArgsSupported = hasValidUniqueParamNames(fn.params);
  return {
    symbolId: `${moduleId}.${fn.name}`,
    kind: "native_simon",
    signature: `${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}${p.hasDefault ? " = ..." : ""}`).join(", ")}) -> ${typeToString(fn.returnType)}`,
    paramNames: fn.params.map((p) => p.name),
    namedArgsSupported,
    ...(!namedArgsSupported ? { namedArgsUnsupportedReason: "Native function has invalid parameter names." } : {}),
    paramConstraints: fn.params.map(() => []),
    failureReasons: [],
    costKind: "unknown",
    authority: fn.requiredCapabilities.length > 0 ? "capability" : "pure",
    provenance: {
      signature: "mechanically_derived",
      constraints: "mechanically_derived",
      cost: "mechanically_derived",
      authority: "mechanically_derived",
    },
  };
}
