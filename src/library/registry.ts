import { BUILTINS, BuiltinSpec } from "../core/builtins.js";
import {
  CapabilityContract,
  CapabilityManifest,
  CapabilityParam,
  CheckedProgram,
  LinkedModule,
  PureFnContract,
  PureLibrary,
  TYPE_ACTION,
  typeToString,
} from "../core/types.js";
import { CONSOLE_MANIFEST } from "../host/console-capabilities.js";
import { EXHIBIT_MANIFEST } from "../host/exhibit-capabilities.js";
import { REFERENCE_MANIFEST } from "../host/reference-capabilities.js";
import { ALL_STD_LIBRARIES } from "../stdlib/index.js";
import {
  CatalogueEntry,
  CatalogueModule,
  computeModuleDigest,
  CostContract,
  LibraryEcosystem,
  makeSymbolId,
  ParamContract,
  SemanticContract,
} from "./contract.js";

export interface ContractOverlay {
  readonly domains?: readonly string[];
  readonly roles?: readonly string[];
  readonly paramMeanings?: Readonly<Record<string, string>>;
  readonly paramConstraints?: Readonly<Record<string, readonly string[]>>;
  readonly guarantees?: readonly string[];
  readonly invariants?: readonly string[];
  readonly failureCodes?: readonly string[];
  readonly cost?: CostContract;
  readonly compositionNotes?: string;
}

export interface ModuleMeta {
  readonly domains?: readonly string[];
  readonly summary?: string;
}

const DEFAULT_COST_PURE: CostContract = {
  kind: "constant",
  fuelFormula: "1",
  allocationsFormula: "0..1",
  refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT"],
  measured: true,
};

function capParamConstraints(p: CapabilityParam): string[] {
  const out: string[] = [];
  if (p.integer) out.push("safe integer");
  if (p.min !== undefined || p.max !== undefined) out.push(`range [${p.min ?? "-inf"}, ${p.max ?? "+inf"}]`);
  if (p.maxLength !== undefined) out.push(`maxLength <= ${p.maxLength}`);
  if (p.format) out.push(`format: ${p.format}`);
  if (p.enum) out.push(`enum: ${p.enum.join(" | ")}`);
  return out;
}

function defaultBuiltinCost(b: BuiltinSpec): CostContract {
  if (b.name === "map" || b.name === "filter" || b.name === "map_ctx" || b.name === "filter_ctx" || b.name === "fold" || b.name === "zip_with" || b.name === "scan" || b.name === "reverse" || b.name === "rotate" || b.name === "interleave" || b.name === "contains") {
    return {
      kind: "linear",
      fuelFormula: "1 + len(list) * fn_cost",
      allocationsFormula: "1",
      outputBound: "len(out) <= maxListLength",
      refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT", "LIST_TOO_LONG"],
      measured: true,
    };
  }
  if (b.name === "range" || b.name === "repeat" || b.name === "cycle") {
    return {
      kind: "linear",
      fuelFormula: "1 + n",
      allocationsFormula: "1",
      outputBound: "n <= maxListLength",
      refusalConditions: ["LIST_TOO_LONG", "INVALID_ARGUMENT", "FUEL_EXHAUSTED"],
      measured: true,
    };
  }
  if (b.name === "rat" || b.name === "hold") {
    return {
      kind: "constant",
      fuelFormula: "1 + gcd_steps (<= 54)",
      allocationsFormula: "1..2",
      refusalConditions: b.name === "rat" ? ["SAFE_INTEGER_OVERFLOW", "INVALID_RATIONAL"] : ["NON_POSITIVE_DURATION", "NUM_DURATION", "NESTED_ACTION_FORBIDDEN"],
      measured: true,
    };
  }
  return DEFAULT_COST_PURE;
}

export function projectBuiltinsModule(
  overlays: Readonly<Record<string, ContractOverlay>> = {}
): { readonly module: CatalogueModule; readonly entries: readonly CatalogueEntry[]; readonly contracts: ReadonlyMap<string, SemanticContract> } {
  const moduleId = "core.builtins";
  const version = "1";
  const entries: CatalogueEntry[] = [];
  const contracts = new Map<string, SemanticContract>();

  for (const b of BUILTINS) {
    const symbolId = makeSymbolId(moduleId, b.name);
    const ov = overlays[b.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? [b.category === "combinator" || b.category === "list" ? "sequences" : b.category];
    const roles = ov?.roles ?? [b.category];
    const entry: CatalogueEntry = {
      symbolId,
      moduleId,
      moduleKind: "core_builtin",
      name: b.name,
      symbolKind: b.category === "combinator" ? "combinator" : "function",
      signature: b.signature,
      paramTypes: b.paramTypes,
      returnType: b.returnType,
      domains,
      roles,
      authority: { kind: "pure", requiresGrant: false },
    };
    entries.push(entry);

    const contract: SemanticContract = {
      symbolId,
      params: (b.paramTypes ?? []).map((pt, i) => {
        const pname = `arg${i}`;
        return {
          name: pname,
          type: typeToString(pt),
          meaning: ov?.paramMeanings?.[pname] ?? `${pname} parameter`,
          constraints: ov?.paramConstraints?.[pname] ?? [],
        };
      }),
      guarantees: ov?.guarantees ?? [b.summary],
      invariants: ov?.invariants ?? ["Pure, deterministic, finite-result normalized (-0 -> 0)"],
      failureCodes: ov?.failureCodes ?? defaultBuiltinCost(b).refusalConditions,
      cost: ov?.cost ?? defaultBuiltinCost(b),
      composition: {
        pure: true,
        pipeFriendly: b.arity >= 1,
        deterministic: true,
        notes: ov?.compositionNotes,
      },
    };
    contracts.set(symbolId, contract);
  }

  const mod: CatalogueModule = {
    moduleId,
    version,
    digest: computeModuleDigest(moduleId, version, entries),
    moduleKind: "core_builtin",
    domains: ["sequences", "math", "text"],
    summary: "Built-in combinators, list helpers, math, exact rationals, and text primitives",
    symbolIds: entries.map((e) => e.symbolId),
  };

  return { module: mod, entries, contracts };
}

function defaultPureLibCost(fn: PureFnContract): CostContract {
  const n = fn.name;
  if (n.startsWith("pattern.") || n === "text.split" || n === "text.join" || n === "gfx.turtle_path" || n === "gfx.bezier_pts") {
    return {
      kind: "linear",
      fuelFormula: "1 + O(len(input))",
      allocationsFormula: "O(len(output))",
      outputBound: "bounded by maxListLength / maxStringLength / maxAllocations",
      refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT", "LIST_TOO_LONG", "INVALID_ARGUMENT"],
      measured: true,
    };
  }
  if (n.startsWith("time.")) {
    return {
      kind: "constant",
      fuelFormula: "1 + gcd_steps (<= 54)",
      allocationsFormula: "0..1",
      refusalConditions: ["SAFE_INTEGER_OVERFLOW", "INVALID_RATIONAL", "DIVISION_BY_ZERO", "INEXACT_TICK_CONVERSION"],
      measured: true,
    };
  }
  return DEFAULT_COST_PURE;
}

export function projectPureLibraryModule(
  lib: PureLibrary,
  meta: ModuleMeta = {},
  overlays: Readonly<Record<string, ContractOverlay>> = {}
): { readonly module: CatalogueModule; readonly entries: readonly CatalogueEntry[]; readonly contracts: ReadonlyMap<string, SemanticContract> } {
  const entries: CatalogueEntry[] = [];
  const contracts = new Map<string, SemanticContract>();
  const domainSet = new Set<string>(meta.domains ?? []);

  for (const fn of lib.functions) {
    const symbolId = makeSymbolId(lib.id, fn.name);
    const ov = overlays[fn.name] ?? overlays[symbolId];
    const ns = fn.name.split(".")[0] ?? lib.id;
    const domains = ov?.domains ?? (meta.domains?.length ? meta.domains : [ns]);
    for (const d of domains) domainSet.add(d);

    const sig = `${fn.name}(${fn.params.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> ${typeToString(fn.returnType)}`;
    const entry: CatalogueEntry = {
      symbolId,
      moduleId: lib.id,
      moduleKind: "host_pure",
      name: fn.name,
      symbolKind: "function",
      signature: sig,
      paramTypes: fn.params.map((p) => p.type),
      returnType: fn.returnType,
      domains,
      roles: ov?.roles ?? [ns],
      authority: { kind: "pure", requiresGrant: false },
    };
    entries.push(entry);

    const cost = ov?.cost ?? defaultPureLibCost(fn);
    const params: ParamContract[] = fn.params.map((p) => ({
      name: p.name,
      type: typeToString(p.type),
      meaning: ov?.paramMeanings?.[p.name] ?? `${p.name} input`,
      constraints: ov?.paramConstraints?.[p.name] ?? [],
    }));

    contracts.set(symbolId, {
      symbolId,
      params,
      guarantees: ov?.guarantees ?? [fn.summary],
      invariants: ov?.invariants ?? ["Pure host-provided library function; no side effects; finite outputs"],
      failureCodes: ov?.failureCodes ?? cost.refusalConditions,
      cost,
      composition: {
        pure: true,
        pipeFriendly: fn.params.length >= 1,
        deterministic: true,
        notes: ov?.compositionNotes,
      },
    });
  }

  const mod: CatalogueModule = {
    moduleId: lib.id,
    version: lib.version,
    digest: computeModuleDigest(lib.id, lib.version, entries),
    moduleKind: "host_pure",
    domains: Array.from(domainSet),
    summary: meta.summary ?? `Host pure library ${lib.id}@${lib.version}`,
    symbolIds: entries.map((e) => e.symbolId),
  };

  return { module: mod, entries, contracts };
}

export function projectCapabilityManifestModule(
  moduleId: string,
  version: string,
  manifest: CapabilityManifest,
  meta: ModuleMeta = {},
  overlays: Readonly<Record<string, ContractOverlay>> = {}
): { readonly module: CatalogueModule; readonly entries: readonly CatalogueEntry[]; readonly contracts: ReadonlyMap<string, SemanticContract> } {
  const entries: CatalogueEntry[] = [];
  const contracts = new Map<string, SemanticContract>();
  const domainSet = new Set<string>(meta.domains ?? []);

  const sortedCaps: CapabilityContract[] = Array.from(manifest.capabilities.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  for (const cap of sortedCaps) {
    const symbolId = makeSymbolId(moduleId, cap.name);
    const ov = overlays[cap.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? [cap.effect, "capabilities"];
    for (const d of domains) domainSet.add(d);

    const sig = `${cap.name}(${cap.parameters.map((p) => `${p.name}: ${typeToString(p.type)}`).join(", ")}) -> action`;
    const entry: CatalogueEntry = {
      symbolId,
      moduleId,
      moduleKind: "host_capability",
      name: cap.name,
      symbolKind: "capability",
      signature: sig,
      paramTypes: cap.parameters.map((p) => p.type),
      returnType: TYPE_ACTION,
      domains,
      roles: ov?.roles ?? [cap.effect, "action_emitter"],
      authority: { kind: "capability", effect: cap.effect, requiresGrant: true },
    };
    entries.push(entry);

    const cost: CostContract = ov?.cost ?? {
      kind: "bounded_host",
      fuelFormula: "1",
      allocationsFormula: "1",
      outputBound: "actions <= maxActions; payload <= maxActionPayloadBytes",
      refusalConditions: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "ACTION_LIMIT_EXCEEDED", "STALE_GENERATION"],
      hostNotes: `Requires host grant for capability '${cap.name}' and effect '${cap.effect}'`,
      measured: true,
    };

    contracts.set(symbolId, {
      symbolId,
      params: cap.parameters.map((p) => ({
        name: p.name,
        type: typeToString(p.type),
        meaning: ov?.paramMeanings?.[p.name] ?? `${p.name} argument`,
        constraints: [...capParamConstraints(p), ...(ov?.paramConstraints?.[p.name] ?? [])],
      })),
      guarantees: ov?.guarantees ?? [cap.description],
      invariants: ov?.invariants ?? [
        "Constructs immutable action value during plan(); executes zero side effects until host run()",
        "Host re-validates capability grants, effect grants, arity, and bounds before executing action 0",
      ],
      failureCodes: ov?.failureCodes ?? cost.refusalConditions,
      cost,
      composition: {
        pure: false,
        pipeFriendly: false,
        deterministic: true,
        notes: ov?.compositionNotes ?? "Cannot pipe into capability constructors; cannot nest actions inside data or state",
      },
    });
  }

  const mod: CatalogueModule = {
    moduleId,
    version,
    digest: computeModuleDigest(moduleId, version, entries),
    moduleKind: "host_capability",
    domains: Array.from(domainSet),
    summary: meta.summary ?? `Host capability manifest ${moduleId}@${version}`,
    symbolIds: entries.map((e) => e.symbolId),
  };

  return { module: mod, entries, contracts };
}

export const CURATED_CONTRACT_OVERLAYS: Readonly<Record<string, ContractOverlay>> = {
  "math.step_verlet_harmonic": {
    domains: ["math", "physics", "simulation"],
    roles: ["integrator", "symplectic"],
    guarantees: ["Advances harmonic oscillator (x'' = -k*x) by one velocity-Verlet step with bounded energy drift"],
    invariants: ["Symplectic time-reversible step; all inputs/outputs finite and -0 normalized"],
    failureCodes: ["NON_FINITE_NUMBER", "FUEL_EXHAUSTED", "ALLOCATION_LIMIT"],
  },
  "text.slice": {
    domains: ["text"],
    roles: ["substring", "unicode_safe"],
    failureCodes: ["INVALID_ARGUMENT", "INDEX_OUT_OF_BOUNDS", "UNPAIRED_SURROGATE", "FUEL_EXHAUSTED"],
  },
  "time.rat": {
    domains: ["time", "math", "exact_time"],
    roles: ["rational_constructor"],
    failureCodes: ["SAFE_INTEGER_OVERFLOW", "DIVISION_BY_ZERO", "FUEL_EXHAUSTED"],
  },
  "time.to_ticks": {
    domains: ["time", "music", "exact_time"],
    roles: ["tick_codec"],
    failureCodes: ["INVALID_ARGUMENT", "INEXACT_TICK_CONVERSION", "SAFE_INTEGER_OVERFLOW"],
  },
  "rand.int": {
    domains: ["rand", "generative"],
    roles: ["prng"],
    failureCodes: ["INVALID_ARGUMENT", "SAFE_INTEGER_OVERFLOW"],
  },
  "gfx.mat_rotate": {
    domains: ["gfx", "geometry", "math"],
    roles: ["transform"],
    failureCodes: ["NON_FINITE_NUMBER", "ANGLE_OUT_OF_DOMAIN"],
  },
  "gfx.smin": {
    domains: ["gfx", "sdf", "math"],
    roles: ["field_combinator"],
    failureCodes: ["NON_FINITE_NUMBER", "INVALID_ARGUMENT"],
  },
  "music.step_to_hz": {
    domains: ["music", "tuning"],
    roles: ["pitch_codec"],
    failureCodes: ["INVALID_ARGUMENT", "UNSUPPORTED_TUNING", "NON_FINITE_NUMBER"],
  },
  "pattern.euclid": {
    domains: ["pattern", "music", "rhythm"],
    roles: ["generator"],
    failureCodes: ["INVALID_ARGUMENT", "NON_POSITIVE_DURATION", "SAFE_INTEGER_OVERFLOW", "LIST_TOO_LONG", "FUEL_EXHAUSTED"],
  },
  "pattern.canon": {
    domains: ["pattern", "music", "counterpoint"],
    roles: ["combinator", "canonical"],
    failureCodes: ["INVALID_ARGUMENT", "INVALID_RATIONAL", "NON_POSITIVE_DURATION", "LIST_TOO_LONG", "SAFE_INTEGER_OVERFLOW", "FUEL_EXHAUSTED"],
  },
  "gfx.segment": {
    domains: ["graphics", "capabilities", "exhibit"],
    roles: ["vector_draw", "action_emitter"],
    failureCodes: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "INVALID_ARGUMENT", "ACTION_LIMIT_EXCEEDED"],
  },
  "turtle.forward": {
    domains: ["graphics", "capabilities", "turtle"],
    roles: ["turtle_draw", "action_emitter"],
    failureCodes: ["CAPABILITY_NOT_GRANTED", "EFFECT_NOT_GRANTED", "VALUE_OUT_OF_RANGE", "ACTION_LIMIT_EXCEEDED"],
  },
};

const STDLIB_META: Readonly<Record<string, ModuleMeta>> = {
  "std.text": { domains: ["text"], summary: "Surrogate-safe UTF-16 string slicing, splitting, joining, trimming, and parsing" },
  "std.math": { domains: ["math", "physics"], summary: "Constants, mathematical modulo, interpolation, atan2, and symplectic integrators" },
  "std.time": { domains: ["time", "exact_time"], summary: "Safe-integer exact rational arithmetic, tick conversion, and half-open windows" },
  "std.rand": { domains: ["rand", "generative"], summary: "Deterministic seeded Mulberry32 PRNG and 32-bit integer hashing" },
  "std.gfx": { domains: ["gfx", "geometry", "sdf"], summary: "2x3 affine transforms, turtle fold, cubic Bezier sampling, HSL hex, and SDF primitives" },
  "std.music": { domains: ["music", "tuning"], summary: "Integer pitch steps, explicit EDO/just tunings, scale degrees, chords, and voice leading" },
  "std.pattern": { domains: ["pattern", "music", "rhythm"], summary: "Exact-rational timed Segment/TimedEvent algebra, Euclidean rhythms, chords, tracks, and canons" },
  "std.scene": { domains: ["graphics", "scene", "geometry"], summary: "Immutable retained scene constructors, styling, transforms, and composition" },
};

const UNMEASURED_NATIVE_COST: CostContract = {
  kind: "unmeasured",
  fuelFormula: "unknown (bounded by runtime maxFuel)",
  allocationsFormula: "unknown (bounded by runtime maxAllocations)",
  refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT", "NON_FINITE_NUMBER"],
  measured: false,
};

function isLinkedModuleInput(x: LinkedModule | CheckedProgram): x is LinkedModule {
  return "interface" in x && "privateFnNames" in x;
}

export function projectNativeSimonModule(
  linkedOrChecked: LinkedModule | CheckedProgram,
  meta: ModuleMeta = {},
  overlays: Readonly<Record<string, ContractOverlay>> = {}
): { readonly module: CatalogueModule; readonly entries: readonly CatalogueEntry[]; readonly contracts: ReadonlyMap<string, SemanticContract> } {
  const linked: LinkedModule | undefined = isLinkedModuleInput(linkedOrChecked)
    ? linkedOrChecked
    : linkedOrChecked.moduleId && linkedOrChecked.linkedModules
      ? linkedOrChecked.linkedModules.get(linkedOrChecked.moduleId)
      : undefined;

  if (!linked) {
    throw new Error("projectNativeSimonModule requires a LinkedModule or a CheckedProgram with a linked root module");
  }

  const moduleId = linked.moduleId;
  const version = linked.version;
  const entries: CatalogueEntry[] = [];
  const contracts = new Map<string, SemanticContract>();
  const domainSet = new Set<string>(meta.domains ?? linked.domains ?? ["native"]);
  const reqCaps = linked.requiredCapabilities.map((c) => c.name);
  const needsGrant = reqCaps.length > 0;
  const moduleAuthority = needsGrant
    ? { kind: "capability" as const, effect: linked.requiredCapabilities.map((c) => c.effect).join(","), requiresGrant: true }
    : { kind: "pure" as const, requiresGrant: false };

  for (const expType of linked.interface.exportedTypes.values()) {
    const symbolId = makeSymbolId(moduleId, expType.name);
    const ov = overlays[expType.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? Array.from(domainSet);
    const isVariant = expType.kind === "variant" && expType.type.kind === "variant";
    const typeSig = isVariant
      ? `type ${expType.name} = ${expType.type.constructors.map((c) => (c.fields.length === 0 ? c.tag : `${c.tag} { ${c.fields.map((f) => `${f.name}: ${typeToString(f.type)}`).join(", ")} }`)).join(" | ")}`
      : `type ${expType.name} = ${typeToString(expType.type)}`;
    const entry: CatalogueEntry = {
      symbolId,
      moduleId,
      moduleKind: "native_simon",
      name: expType.name,
      symbolKind: "type",
      signature: typeSig,
      returnType: expType.type,
      domains,
      roles: ov?.roles ?? (isVariant ? ["type", "variant"] : ["type"]),
      authority: { kind: "pure", requiresGrant: false },
    };
    entries.push(entry);
    contracts.set(symbolId, {
      symbolId,
      params: [],
      guarantees: ov?.guarantees ?? [
        isVariant
          ? `Exported closed variant type ${expType.name} from native module ${moduleId}`
          : `Exported structural type ${expType.name} from native module ${moduleId}`,
      ],
      invariants: ov?.invariants ?? ["Closed immutable type; no runtime side effects"],
      failureCodes: ov?.failureCodes ?? [],
      cost: ov?.cost ?? {
        kind: "constant",
        fuelFormula: "0",
        allocationsFormula: "0",
        refusalConditions: [],
        measured: true,
      },
      composition: { pure: true, pipeFriendly: false, deterministic: true, notes: ov?.compositionNotes },
      provenance: { signature: "mechanically_derived", constraints: "mechanically_derived" },
    });

    if (isVariant && expType.type.kind === "variant") {
      for (const ctor of expType.type.constructors) {
        const ctorSymId = makeSymbolId(moduleId, `${expType.name}.${ctor.tag}`);
        const ctorSig =
          ctor.fields.length === 0
            ? `${ctor.tag} -> ${expType.name}`
            : `${ctor.tag} { ${ctor.fields.map((f) => `${f.name}: ${typeToString(f.type)}`).join(", ")} } -> ${expType.name}`;
        entries.push({
          symbolId: ctorSymId,
          moduleId,
          moduleKind: "native_simon",
          name: ctor.tag,
          symbolKind: "function",
          signature: ctorSig,
          paramTypes: ctor.fields.map((f) => f.type),
          returnType: expType.type,
          domains,
          roles: ["constructor", "variant"],
          authority: { kind: "pure", requiresGrant: false },
        });
        contracts.set(ctorSymId, {
          symbolId: ctorSymId,
          params: ctor.fields.map((f) => ({
            name: f.name,
            type: typeToString(f.type),
            meaning: `${f.name} payload field`,
            constraints: [],
          })),
          guarantees: [`Constructs immutable ${expType.name} value with tag '${ctor.tag}'`],
          invariants: ["Pure constructor; statically checked fields; no side effects"],
          failureCodes: ["MISSING_CONSTRUCTOR_FIELD", "UNKNOWN_FIELD", "TYPE_MISMATCH"],
          cost: {
            kind: "constant",
            fuelFormula: "1",
            allocationsFormula: "1",
            refusalConditions: ["FUEL_EXHAUSTED", "ALLOCATION_LIMIT"],
            measured: true,
          },
          composition: { pure: true, pipeFriendly: false, deterministic: true },
          provenance: { signature: "mechanically_derived", constraints: "mechanically_derived" },
        });
      }
    }
  }

  for (const expFn of linked.interface.exportedFunctions.values()) {
    const symbolId = makeSymbolId(moduleId, expFn.name);
    const ov = overlays[expFn.name] ?? overlays[symbolId];
    const domains = ov?.domains ?? Array.from(domainSet);
    const sig = `${expFn.name}(${expFn.params
      .map((p) => `${p.name}: ${typeToString(p.type)}${p.defaultSource !== undefined ? ` = ${p.defaultSource}` : ""}`)
      .join(", ")}) -> ${typeToString(expFn.returnType)}`;
    const entry: CatalogueEntry = {
      symbolId,
      moduleId,
      moduleKind: "native_simon",
      name: expFn.name,
      symbolKind: "function",
      signature: sig,
      paramTypes: expFn.params.map((p) => p.type),
      returnType: expFn.returnType,
      domains,
      roles: ov?.roles ?? ["native_fn"],
      authority: moduleAuthority,
    };
    entries.push(entry);

    const cost = ov?.cost ?? UNMEASURED_NATIVE_COST;
    const params: ParamContract[] = expFn.params.map((p) => ({
      name: p.name,
      type: typeToString(p.type),
      meaning: ov?.paramMeanings?.[p.name] ?? `${p.name} input`,
      constraints: ov?.paramConstraints?.[p.name] ?? [],
      ...(p.hasDefault ? { optional: true } : {}),
      ...(p.defaultSource !== undefined ? { defaultValue: p.defaultSource } : {}),
    }));
    contracts.set(symbolId, {
      symbolId,
      params,
      guarantees: ov?.guarantees ?? [
        needsGrant
          ? `Native Simon function ${moduleId}.${expFn.name}; deterministic within declared capability requirements (${reqCaps.join(", ")})`
          : `Pure native Simon function ${moduleId}.${expFn.name}; deterministic, no side effects`,
      ],
      invariants: ov?.invariants ?? [
        "Type-checked across module boundary; bounded by runtime fuel, allocations, and call depth",
      ],
      failureCodes: ov?.failureCodes ?? cost.refusalConditions,
      cost,
      composition: {
        pure: !needsGrant,
        pipeFriendly: expFn.params.length >= 1,
        deterministic: true,
        notes: ov?.compositionNotes,
      },
      provenance: {
        signature: "mechanically_derived",
        constraints: ov ? "author_documented" : "mechanically_derived",
      },
    });
  }

  const mod: CatalogueModule = {
    moduleId,
    version,
    digest: computeModuleDigest(moduleId, version, entries),
    sourceDigest: linked.sourceDigest,
    moduleKind: "native_simon",
    domains: Array.from(domainSet),
    summary: meta.summary ?? linked.summary ?? `Native Simon module ${moduleId}@${version}`,
    symbolIds: entries.map((e) => e.symbolId),
    dependencies: linked.interface.dependencies.map((d) => ({
      moduleId: d.moduleId,
      version: d.version,
      digest: d.sourceDigest,
    })),
    requiredCapabilities: reqCaps,
  };

  return { module: mod, entries, contracts };
}

export function buildEcosystemFromSources(opts: {
  readonly includeBuiltins?: boolean;
  readonly pureLibraries?: readonly PureLibrary[];
  readonly nativeModules?: readonly (LinkedModule | { readonly module: LinkedModule; readonly meta?: ModuleMeta; readonly overlays?: Readonly<Record<string, ContractOverlay>> })[];
  readonly capabilityModules?: readonly { readonly moduleId: string; readonly version: string; readonly manifest: CapabilityManifest; readonly meta?: ModuleMeta }[];
  readonly overlays?: Readonly<Record<string, ContractOverlay>>;
}): LibraryEcosystem {
  const overlays = opts.overlays ?? CURATED_CONTRACT_OVERLAYS;
  const modules: CatalogueModule[] = [];
  const entries: CatalogueEntry[] = [];
  const contracts = new Map<string, SemanticContract>();

  if (opts.includeBuiltins ?? true) {
    const b = projectBuiltinsModule(overlays);
    modules.push(b.module);
    entries.push(...b.entries);
    for (const [k, v] of b.contracts) contracts.set(k, v);
  }

  for (const lib of opts.pureLibraries ?? []) {
    const p = projectPureLibraryModule(lib, STDLIB_META[lib.id], overlays);
    modules.push(p.module);
    entries.push(...p.entries);
    for (const [k, v] of p.contracts) contracts.set(k, v);
  }

  for (const nm of opts.nativeModules ?? []) {
    const isWrapped = "module" in nm;
    const mod = isWrapped ? nm.module : nm;
    const n = projectNativeSimonModule(mod, isWrapped ? nm.meta : undefined, isWrapped ? (nm.overlays ?? overlays) : overlays);
    modules.push(n.module);
    entries.push(...n.entries);
    for (const [k, v] of n.contracts) contracts.set(k, v);
  }

  for (const cm of opts.capabilityModules ?? []) {
    const c = projectCapabilityManifestModule(cm.moduleId, cm.version, cm.manifest, cm.meta, overlays);
    modules.push(c.module);
    entries.push(...c.entries);
    for (const [k, v] of c.contracts) contracts.set(k, v);
  }

  return { modules, entries, contracts };
}

export function createDefaultEcosystem(): LibraryEcosystem {
  return buildEcosystemFromSources({
    includeBuiltins: true,
    pureLibraries: ALL_STD_LIBRARIES,
    capabilityModules: [
      {
        moduleId: "cap.reference",
        version: "1",
        manifest: REFERENCE_MANIFEST,
        meta: { domains: ["graphics", "music", "ui", "state", "capabilities"], summary: "Reference host capabilities (turtle, music, ui, state)" },
      },
      {
        moduleId: "cap.exhibit",
        version: "1",
        manifest: EXHIBIT_MANIFEST,
        meta: { domains: ["graphics", "music", "animation", "capabilities"], summary: "Cross-media exhibit capabilities (gfx.segment, music.tone, anim.keyframe)" },
      },
      {
        moduleId: "cap.console",
        version: "1",
        manifest: CONSOLE_MANIFEST,
        meta: { domains: ["graphics", "audio", "console", "capabilities"], summary: "Creative console drawing and tone capabilities" },
      },
    ],
  });
}
