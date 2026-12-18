import {
  CapabilityManifest,
  Diagnostic,
  isAssignable,
  PureLibrary,
  SimonType,
  typeToString,
} from "../core/types.js";
import { HostGrants } from "../host/runner.js";
import {
  AvailabilityState,
  CatalogueEntry,
  CatalogueModule,
  ExtendedDoc,
  ExtendedDocsRegistry,
  LibraryEcosystem,
  ModuleKind,
  RepairKind,
  SemanticContract,
} from "./contract.js";

export interface RuntimeAuthorityView {
  readonly loadedLibraries?: readonly PureLibrary[];
  readonly loadedNativeModules?: readonly string[];
  readonly manifest?: CapabilityManifest;
  readonly grants?: HostGrants;
}

export interface ModuleSummary {
  readonly moduleId: string;
  readonly version: string;
  readonly digest: string;
  readonly moduleKind: ModuleKind;
  readonly domains: readonly string[];
  readonly summary: string;
  readonly symbolCount: number;
  readonly availability: AvailabilityState;
}

export interface SymbolSearchQuery {
  readonly text?: string;
  readonly moduleId?: string;
  readonly domain?: string;
  readonly role?: string;
  readonly inputType?: SimonType;
  readonly outputType?: SimonType;
  readonly onlyAvailable?: boolean;
  readonly limit?: number;
}

export interface SymbolSearchHit {
  readonly entry: CatalogueEntry;
  readonly availability: AvailabilityState;
  readonly typeMatch: "exact" | "assignable" | "none" | "unconstrained";
  readonly score: number;
}

export interface SymbolDescription {
  readonly entry: CatalogueEntry;
  readonly availability: AvailabilityState;
  readonly contract: SemanticContract;
  readonly extendedDoc?: ExtendedDoc;
}

export interface ContractDiagnosticGuidance {
  readonly code: string;
  readonly revision?: string;
  readonly message: string;
  readonly where: { readonly line: number; readonly col: number; readonly start: number; readonly end: number };
  readonly why: string;
  readonly expected?: string;
  readonly found?: string;
  readonly relatedSymbolIds: readonly string[];
  readonly suggestedNextSteps: readonly string[];
  readonly repairConfidence: RepairKind;
}

export interface DiscoveredTypeInfo {
  readonly name: string;
  readonly moduleId: string;
  readonly signature: string;
  readonly constructors?: readonly string[];
}

export interface ContextualDiscoveryQuery {
  readonly task?: string;
  readonly domain?: string;
  readonly moduleId?: string;
  readonly symbolLimit?: number;
  readonly diagnostic?: Diagnostic;
  readonly revision?: string;
  readonly docs?: ExtendedDocsRegistry;
}

export interface ContextualDiscoveryBundle {
  readonly coreRules: readonly string[];
  readonly matchedSymbols: readonly SymbolDescription[];
  readonly matchedTypes: readonly DiscoveredTypeInfo[];
  readonly diagnosticGuidance?: ContractDiagnosticGuidance;
  readonly authoritySummary: Readonly<Record<AvailabilityState, number>>;
}

export interface LibraryIndex {
  readonly listModules: (filter?: { readonly domain?: string; readonly kind?: ModuleKind }) => readonly ModuleSummary[];
  readonly searchSymbols: (query: SymbolSearchQuery) => readonly SymbolSearchHit[];
  readonly describeSymbol: (symbolIdOrName: string, opts?: { readonly docs?: ExtendedDocsRegistry }) => SymbolDescription | null;
  readonly availabilityOf: (entry: CatalogueEntry) => AvailabilityState;
  readonly diagnoseWithContract: (diagnostic: Diagnostic, symbolName?: string, revision?: string) => ContractDiagnosticGuidance;
  readonly discoverContext: (query: ContextualDiscoveryQuery) => ContextualDiscoveryBundle;
}

export function formatContextualDiscoveryCompact(bundle: ContextualDiscoveryBundle): string {
  const lines: string[] = [
    "# Contextual Discovery",
    ...bundle.coreRules.map((r) => `- ${r}`),
    `authority: loaded=${bundle.authoritySummary.loaded} permitted=${bundle.authoritySummary.permitted} available=${bundle.authoritySummary.available} restricted=${bundle.authoritySummary.restricted} unavailable=${bundle.authoritySummary.unavailable}`,
  ];
  if (bundle.matchedTypes.length > 0) {
    lines.push("## Types", ...bundle.matchedTypes.map((t) => `- ${t.moduleId}.${t.name}: ${t.signature}`));
  }
  if (bundle.matchedSymbols.length > 0) {
    lines.push("## Symbols", ...bundle.matchedSymbols.map((s) => formatSymbolCompact(s)));
  }
  if (bundle.diagnosticGuidance) {
    const g = bundle.diagnosticGuidance;
    lines.push(`## Diagnostic (${g.code})`, `why: ${g.why}`, `next: ${g.suggestedNextSteps.join("; ")}`);
  }
  return lines.join("\n");
}

export function formatModulesCompact(modules: readonly ModuleSummary[]): string {
  return modules
    .map(
      (m) =>
        `${m.moduleId}@${m.version} [${m.moduleKind}|${m.availability}|${m.symbolCount}] (${m.domains.join(",")}) - ${m.summary}`
    )
    .join("\n");
}

export function formatSearchHitsCompact(hits: readonly SymbolSearchHit[]): string {
  if (hits.length === 0) return "(no matching symbols)";
  return hits
    .map(
      (h) =>
        `${h.entry.symbolId} [${h.availability}${h.typeMatch !== "unconstrained" ? `|${h.typeMatch}` : ""}] : ${h.entry.signature}`
    )
    .join("\n");
}

export function formatSymbolCompact(desc: SymbolDescription): string {
  const e = desc.entry;
  const c = desc.contract;
  const prov = c.provenance
    ? `${c.provenance.signature}/${c.provenance.constraints}`
    : "mechanically_derived/author_documented";
  const lines: string[] = [
    `${e.symbolId} [${e.moduleKind}|${desc.availability}|${prov}]`,
    `sig: ${e.signature}`,
    `guarantees: ${c.guarantees.join("; ")}`,
    `cost: ${c.cost.kind} fuel=${c.cost.fuelFormula} alloc=${c.cost.allocationsFormula}`,
  ];
  const constrainedParams = c.params.filter((p) => p.constraints.length > 0);
  if (constrainedParams.length > 0) {
    lines.push(`constraints: ${constrainedParams.map((p) => `${p.name}: ${p.constraints.join(", ")}`).join("; ")}`);
  }
  if (c.failureCodes.length > 0) {
    lines.push(`failures: ${c.failureCodes.join(", ")}`);
  }
  if (desc.extendedDoc) {
    lines.push(`doc: ${desc.extendedDoc.explanation}`);
    if (desc.extendedDoc.examples[0]) {
      lines.push(`example(${desc.extendedDoc.examples[0].title}): ${desc.extendedDoc.examples[0].source}`);
    }
  }
  return lines.join("\n");
}

function resolveEntryAvailability(
  entry: CatalogueEntry,
  view?: RuntimeAuthorityView,
  moduleReqCaps?: readonly string[]
): AvailabilityState {
  if (entry.moduleKind === "core_builtin") return "loaded";
  if (entry.moduleKind === "host_pure") {
    const loadedIds = new Set((view?.loadedLibraries ?? []).map((l) => l.id));
    return loadedIds.has(entry.moduleId) ? "loaded" : "available";
  }
  if (entry.moduleKind === "native_simon") {
    if (entry.authority.kind === "pure") {
      const loadedNative = new Set(view?.loadedNativeModules ?? []);
      return loadedNative.has(entry.moduleId) ? "loaded" : "available";
    }
    if (!view?.manifest) return "restricted";
    const caps = moduleReqCaps ?? [];
    if (caps.some((c) => !view.manifest!.capabilities.has(c))) return "unavailable";
    if (!view.grants) return "restricted";
    for (const capName of caps) {
      const cap = view.manifest.capabilities.get(capName)!;
      const hasCap = view.grants.allowedCapabilities.has(cap.name);
      const hasEff = view.grants.allowedEffects ? view.grants.allowedEffects.has(cap.effect) : true;
      if (!hasCap || !hasEff) return "restricted";
    }
    return "permitted";
  }
  // host_capability: discovery never grants authority
  if (!view?.manifest) return "restricted";
  const cap = view.manifest.capabilities.get(entry.name);
  if (!cap) return "unavailable";
  if (!view.grants) return "restricted";
  const hasCap = view.grants.allowedCapabilities.has(cap.name);
  const hasEff = view.grants.allowedEffects ? view.grants.allowedEffects.has(cap.effect) : true;
  return hasCap && hasEff ? "permitted" : "restricted";
}

function resolveModuleAvailability(mod: CatalogueModule, entries: readonly CatalogueEntry[], view?: RuntimeAuthorityView): AvailabilityState {
  if (mod.moduleKind === "core_builtin") return "loaded";
  if (mod.moduleKind === "host_pure") {
    const loadedIds = new Set((view?.loadedLibraries ?? []).map((l) => l.id));
    return loadedIds.has(mod.moduleId) ? "loaded" : "available";
  }
  if (mod.moduleKind === "native_simon") {
    if ((mod.requiredCapabilities?.length ?? 0) === 0) {
      const loadedNative = new Set(view?.loadedNativeModules ?? []);
      return loadedNative.has(mod.moduleId) ? "loaded" : "available";
    }
    const modEntries = entries.filter((e) => e.moduleId === mod.moduleId);
    if (modEntries.length === 0) return "unavailable";
    const states = modEntries.map((e) => resolveEntryAvailability(e, view, mod.requiredCapabilities));
    if (states.some((s) => s === "permitted")) return "permitted";
    if (states.some((s) => s === "restricted")) return "restricted";
    return "unavailable";
  }
  const modEntries = entries.filter((e) => e.moduleId === mod.moduleId);
  if (modEntries.length === 0) return "unavailable";
  const states = modEntries.map((e) => resolveEntryAvailability(e, view));
  if (states.some((s) => s === "permitted")) return "permitted";
  if (states.some((s) => s === "restricted")) return "restricted";
  return "unavailable";
}

function matchTypeScore(
  entry: CatalogueEntry,
  inputType?: SimonType,
  outputType?: SimonType
): { readonly kind: "exact" | "assignable" | "none" | "unconstrained"; readonly score: number } {
  if (!inputType && !outputType) return { kind: "unconstrained", score: 0 };
  let score = 0;
  let exactAll = true;

  if (inputType) {
    const pts = entry.paramTypes ?? [];
    const exactMatch = pts.some((pt) => typeToString(pt) === typeToString(inputType));
    const assignMatch = pts.some((pt) => isAssignable(inputType, pt));
    if (!assignMatch) return { kind: "none", score: -1 };
    if (exactMatch) score += 100;
    else {
      score += 60;
      exactAll = false;
    }
  }

  if (outputType) {
    if (!entry.returnType || !isAssignable(entry.returnType, outputType)) {
      return { kind: "none", score: -1 };
    }
    if (typeToString(entry.returnType) === typeToString(outputType)) {
      score += 100;
    } else {
      score += 60;
      exactAll = false;
    }
  }

  return { kind: exactAll ? "exact" : "assignable", score };
}

export function createLibraryIndex(ecosystem: LibraryEcosystem, view?: RuntimeAuthorityView): LibraryIndex {
  const bySymbolId = new Map<string, CatalogueEntry>();
  const byName = new Map<string, CatalogueEntry[]>();
  const modById = new Map(ecosystem.modules.map((m) => [m.moduleId, m]));
  for (const e of ecosystem.entries) {
    bySymbolId.set(e.symbolId, e);
    const list = byName.get(e.name) ?? [];
    list.push(e);
    byName.set(e.name, list);
  }

  return {
    availabilityOf(entry) {
      return resolveEntryAvailability(entry, view, modById.get(entry.moduleId)?.requiredCapabilities);
    },

    listModules(filter) {
      return ecosystem.modules
        .filter((m) => (!filter?.kind || m.moduleKind === filter.kind) && (!filter?.domain || m.domains.includes(filter.domain)))
        .slice()
        .sort((a, b) => a.moduleId.localeCompare(b.moduleId))
        .map((m) => ({
          moduleId: m.moduleId,
          version: m.version,
          digest: m.digest,
          moduleKind: m.moduleKind,
          domains: m.domains,
          summary: m.summary,
          symbolCount: m.symbolIds.length,
          availability: resolveModuleAvailability(m, ecosystem.entries, view),
        }));
    },

    searchSymbols(query) {
      const limit = Math.max(1, Math.min(query.limit ?? 8, 50));
      const tokens = (query.text ?? "")
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 0);
      const hasTypeConstraint = Boolean(query.inputType || query.outputType);

      const hits: SymbolSearchHit[] = [];
      for (const entry of ecosystem.entries) {
        if (query.moduleId && entry.moduleId !== query.moduleId) continue;
        if (query.domain && !entry.domains.includes(query.domain)) continue;
        if (query.role && !entry.roles.includes(query.role)) continue;

        const availability = resolveEntryAvailability(entry, view, modById.get(entry.moduleId)?.requiredCapabilities);
        if (query.onlyAvailable && availability !== "loaded" && availability !== "permitted") continue;

        const tm = matchTypeScore(entry, query.inputType, query.outputType);
        if (hasTypeConstraint && tm.kind === "none") continue;

        let textScore = 0;
        if (tokens.length > 0) {
          const contract = ecosystem.contracts.get(entry.symbolId);
          const haystack = [
            entry.name,
            entry.symbolId,
            entry.signature,
            ...entry.domains,
            ...entry.roles,
            ...(contract?.guarantees ?? []),
          ]
            .join(" ")
            .toLowerCase();

          let matchedAll = true;
          for (const tok of tokens) {
            if (entry.name.toLowerCase() === tok) textScore += 40;
            else if (entry.name.toLowerCase().includes(tok)) textScore += 20;
            else if (haystack.includes(tok)) textScore += 8;
            else matchedAll = false;
          }
          if (!matchedAll && !hasTypeConstraint) continue;
        }

        // Type compatibility always outranks keyword relevance
        const availBoost = availability === "loaded" || availability === "permitted" ? 5 : 0;
        const score = tm.score * 10 + textScore + availBoost;
        hits.push({ entry, availability, typeMatch: tm.kind, score });
      }

      hits.sort((a, b) => b.score - a.score || a.entry.symbolId.localeCompare(b.entry.symbolId));
      return hits.slice(0, limit);
    },

    describeSymbol(symbolIdOrName, opts) {
      const direct = bySymbolId.get(symbolIdOrName);
      const entry = direct ?? (byName.get(symbolIdOrName) ?? [])[0];
      if (!entry) return null;
      const contract = ecosystem.contracts.get(entry.symbolId);
      if (!contract) return null;
      const availability = resolveEntryAvailability(entry, view);
      const extendedDoc = opts?.docs?.get(entry.symbolId);
      return extendedDoc ? { entry, availability, contract, extendedDoc } : { entry, availability, contract };
    },

    diagnoseWithContract(diagnostic, symbolName, revision) {
      const related: SemanticContract[] = [];
      if (symbolName) {
        for (const entry of byName.get(symbolName) ?? []) {
          const c = ecosystem.contracts.get(entry.symbolId);
          if (c) related.push(c);
        }
      }
      if (related.length === 0) {
        for (const c of ecosystem.contracts.values()) {
          if (c.failureCodes.includes(diagnostic.code)) {
            related.push(c);
            if (related.length >= 4) break;
          }
        }
      }
      related.sort((a, b) => a.symbolId.localeCompare(b.symbolId));

      const suggestions: string[] = [...(diagnostic.suggestions ?? [])];
      for (const c of related.slice(0, 2)) {
        for (const p of c.params) {
          if (p.constraints.length > 0) {
            suggestions.push(`${c.symbolId} parameter '${p.name}' requires: ${p.constraints.join(", ")}`);
          }
        }
        if (c.cost.refusalConditions.includes(diagnostic.code)) {
          suggestions.push(`${c.symbolId} refuses '${diagnostic.code}': ${c.guarantees[0] ?? "check contract constraints"}`);
        }
      }

      // Conservative repair classification: static diagnostics alone never prove behavioural preservation
      const repairConfidence: RepairKind =
        diagnostic.code === "UNEXPECTED_TOKEN" || diagnostic.code === "MALFORMED_RATIONAL" || diagnostic.code === "MALFORMED_TIMED"
          ? "syntactic"
          : diagnostic.code === "TYPE_MISMATCH" ||
              diagnostic.code === "NUM_DURATION" ||
              diagnostic.code === "NON_EXHAUSTIVE_MATCH" ||
              diagnostic.code === "UNREACHABLE_MATCH_CASE" ||
              diagnostic.code === "MISSING_TYPE_CONTEXT" ||
              diagnostic.code === "AMBIGUOUS_CONSTRUCTOR" ||
              diagnostic.code === "UNKNOWN_CONSTRUCTOR" ||
              diagnostic.code === "PATTERN_TYPE_MISMATCH" ||
              diagnostic.code === "MATCH_ANALYSIS_LIMIT" ||
              diagnostic.code === "POSITIONAL_AFTER_NAMED" ||
              diagnostic.code === "UNKNOWN_NAMED_ARG" ||
              diagnostic.code === "DUPLICATE_NAMED_ARG" ||
              diagnostic.code === "MISSING_REQUIRED_ARG" ||
              diagnostic.code === "REQUIRED_PARAM_AFTER_DEFAULT" ||
              diagnostic.code === "DEFAULT_VALUE_EFFECT_FORBIDDEN" ||
              diagnostic.code === "HANDLER_DEFAULT_FORBIDDEN" ||
              diagnostic.code === "NAMED_ARGS_UNSUPPORTED"
            ? "type_valid"
            : "contract_validated";

      const whyByCode: Record<string, string> = {
        NON_EXHAUSTIVE_MATCH: "All constructors or alternatives of the matched type must be handled.",
        UNREACHABLE_MATCH_CASE: "An earlier pattern already covers every value matched by this arm.",
        UNKNOWN_CONSTRUCTOR: "The constructor tag is not declared on the target variant type or is private.",
        AMBIGUOUS_CONSTRUCTOR: "Multiple visible variant types declare the same constructor tag.",
        MISSING_TYPE_CONTEXT: "Generic built-in constructors like None or Err need an expected Option<T> or Outcome<T> type.",
        PATTERN_TYPE_MISMATCH: "The pattern shape or literal type does not match the scrutinee type.",
        MATCH_ANALYSIS_LIMIT: "Pattern-matrix analysis exceeded the bounded work/cell budget and failed closed to preserve soundness.",
        POSITIONAL_AFTER_NAMED: "Positional arguments must appear before any named argument.",
        UNKNOWN_NAMED_ARG: "The named argument does not match any parameter of the called function.",
        DUPLICATE_NAMED_ARG: "The parameter was already provided positionally, via pipe, or by an earlier named argument.",
        MISSING_REQUIRED_ARG: "A required parameter without a default value was omitted at the call site.",
        REQUIRED_PARAM_AFTER_DEFAULT: "Required parameters must precede parameters with default values.",
        DEFAULT_VALUE_EFFECT_FORBIDDEN: "Default parameter expressions must be pure and cannot invoke host capabilities.",
        HANDLER_DEFAULT_FORBIDDEN: "Event handler parameters cannot declare default values.",
        NAMED_ARGS_UNSUPPORTED: "Positional variant constructors (e.g. Some(x)) and callables with duplicate or invalid manifest parameter names require positional arguments.",
      };

      return {
        code: diagnostic.code,
        ...(revision ? { revision } : {}),
        message: diagnostic.message,
        where: {
          line: diagnostic.span.line,
          col: diagnostic.span.col,
          start: diagnostic.span.start,
          end: diagnostic.span.end,
        },
        why: related[0]?.invariants[0] ?? whyByCode[diagnostic.code] ?? diagnostic.message,
        expected: diagnostic.expected,
        found: diagnostic.found,
        relatedSymbolIds: related.map((r) => r.symbolId),
        suggestedNextSteps: suggestions,
        repairConfidence,
      };
    },
    discoverContext(query: ContextualDiscoveryQuery): ContextualDiscoveryBundle {
      const limit = query.symbolLimit ?? 8;
      const hits = this.searchSymbols({
        text: query.task,
        domain: query.domain,
        moduleId: query.moduleId,
        limit,
      });
      const matchedSymbols: SymbolDescription[] = [];
      for (const h of hits) {
        const desc = this.describeSymbol(h.entry.symbolId, { docs: query.docs });
        if (desc) matchedSymbols.push(desc);
      }

      const matchedTypes: DiscoveredTypeInfo[] = [
        {
          name: "Option<T>",
          moduleId: "<builtin>",
          signature: "Some(value: T) | None",
          constructors: ["Some", "None"],
        },
        {
          name: "Outcome<T>",
          moduleId: "<builtin>",
          signature: "Ok(value: T) | Err(message: text)",
          constructors: ["Ok", "Err"],
        },
      ];
      for (const entry of ecosystem.entries) {
        if (entry.symbolKind !== "type") continue;
        if (query.moduleId && entry.moduleId !== query.moduleId) continue;
        matchedTypes.push({
          name: entry.name,
          moduleId: entry.moduleId,
          signature: entry.signature,
          ...(entry.returnType?.kind === "variant"
            ? { constructors: entry.returnType.constructors.map((c) => c.tag) }
            : {}),
        });
      }

      const authoritySummary: Record<AvailabilityState, number> = {
        loaded: 0,
        available: 0,
        permitted: 0,
        restricted: 0,
        unavailable: 0,
      };
      for (const entry of ecosystem.entries) {
        authoritySummary[this.availabilityOf(entry)]++;
      }

      return {
        coreRules: [
          "Pure, deterministic, finite IEEE-754 `num` (-0->0), no null/mutation/loops/closures/recursion.",
          "Named args supported on user/module fns (`f(b: 2, a: 1)`); combinators take named fn references.",
          "Capabilities construct immutable `action` values; host authority is never escalated by discovery.",
        ],
        matchedSymbols,
        matchedTypes,
        ...(query.diagnostic
          ? { diagnosticGuidance: this.diagnoseWithContract(query.diagnostic, undefined, query.revision) }
          : {}),
        authoritySummary,
      };
    },
  };
}
