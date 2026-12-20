import type { CreativeComponentContract } from "../baby/shared/contracts.js";
import { sha256Hex } from "../core/hash.js";
import { SimonType, typeToString } from "../core/types.js";

export type ModuleKind = "core_builtin" | "native_simon" | "host_pure" | "host_capability";
export type SymbolKind = "function" | "combinator" | "capability" | "type";
export type AvailabilityState = "loaded" | "available" | "permitted" | "restricted" | "unavailable";
export type RepairKind = "syntactic" | "type_valid" | "contract_validated" | "behaviour_preserving";
export type ContractProvenance = "mechanically_derived" | "author_documented" | "executably_verified";

export interface SemanticProvenance {
  readonly signature: "mechanically_derived";
  readonly constraints: ContractProvenance;
  readonly examples?: "executably_verified" | "author_documented";
}

export interface CostContract {
  readonly kind: "constant" | "linear" | "n_log_n" | "bounded_host" | "unmeasured";
  readonly fuelFormula: string;
  readonly allocationsFormula: string;
  readonly outputBound?: string;
  readonly refusalConditions: readonly string[];
  readonly hostNotes?: string;
  readonly measured: boolean;
}

export interface AuthorityDeclaration {
  readonly kind: "pure" | "capability";
  readonly effect?: string;
  readonly requiresGrant: boolean;
}

/** Layer A: Minimal catalogue entry (compact identity, signature, classification, discovery tags). */
export interface CatalogueEntry {
  readonly symbolId: string;
  readonly moduleId: string;
  readonly moduleKind: ModuleKind;
  readonly name: string;
  readonly symbolKind: SymbolKind;
  readonly signature: string;
  readonly paramTypes?: readonly SimonType[];
  readonly returnType?: SimonType;
  readonly domains: readonly string[];
  readonly roles: readonly string[];
  readonly authority: AuthorityDeclaration;
}

/** Layer A: Minimal module descriptor. */
export interface CatalogueModule {
  readonly moduleId: string;
  readonly version: string;
  readonly digest: string;
  readonly sourceDigest?: string;
  readonly moduleKind: ModuleKind;
  readonly domains: readonly string[];
  readonly summary: string;
  readonly symbolIds: readonly string[];
  readonly dependencies?: readonly { readonly moduleId: string; readonly version: string; readonly digest: string }[];
  readonly requiredCapabilities?: readonly string[];
}

export interface ParamContract {
  readonly name: string;
  readonly type: string;
  readonly meaning: string;
  readonly constraints: readonly string[];
  readonly optional?: boolean;
  readonly defaultValue?: string;
}

export interface CompositionProfile {
  readonly pure: boolean;
  readonly pipeFriendly: boolean;
  readonly deterministic: boolean;
  readonly notes?: string;
}

/** Layer B: Authoritative semantic contract (constraints, invariants, failures, cost, composition). */
export interface SemanticContract {
  readonly symbolId: string;
  readonly params: readonly ParamContract[];
  readonly guarantees: readonly string[];
  readonly invariants: readonly string[];
  readonly failureCodes: readonly string[];
  readonly cost: CostContract;
  readonly composition: CompositionProfile;
  readonly provenance?: SemanticProvenance;
  readonly creative?: CreativeComponentContract;
}

export interface ExecutableExample {
  readonly title: string;
  readonly source: string;
  readonly libraries: readonly string[];
  readonly capabilities: readonly string[];
  readonly event?: string;
  readonly payload?: unknown;
  readonly expectedStatus: "valid" | "incomplete";
}

/** Layer C: Optional extended documentation (explanations, tutorials, executable examples). */
export interface ExtendedDoc {
  readonly symbolId: string;
  readonly explanation: string;
  readonly examples: readonly ExecutableExample[];
  readonly compositionNotes?: string;
  readonly diagnosticsHints?: readonly string[];
}

export interface LibraryEcosystem {
  readonly modules: readonly CatalogueModule[];
  readonly entries: readonly CatalogueEntry[];
  readonly contracts: ReadonlyMap<string, SemanticContract>;
}

export type ExtendedDocsRegistry = ReadonlyMap<string, ExtendedDoc>;

export function makeSymbolId(moduleId: string, name: string): string {
  return `${moduleId}#${name}`;
}

export function computeModuleDigest(
  moduleId: string,
  version: string,
  entries: readonly CatalogueEntry[]
): string {
  const canonical = entries
    .slice()
    .sort((a, b) => a.symbolId.localeCompare(b.symbolId))
    .map((e) => ({
      id: e.symbolId,
      kind: e.symbolKind,
      modKind: e.moduleKind,
      sig: e.signature,
      params: e.paramTypes?.map(typeToString) ?? null,
      ret: e.returnType ? typeToString(e.returnType) : null,
      auth: e.authority,
    }));
  return `sha256:${sha256Hex(JSON.stringify({ moduleId, version, entries: canonical }))}`;
}
