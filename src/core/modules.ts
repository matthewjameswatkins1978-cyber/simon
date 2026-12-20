import { FORBIDDEN_KEYS, FunctionSummary, NodeMeta, RequiredCapability, ResolvedCallPlan, ResolvedCtorMeta, SimonType, Span, CheckedFnSig, Program } from "./types.js";

export interface ModuleSource {
  readonly moduleId: string;
  readonly source: string;
  readonly version?: string;
  readonly expectedDigest?: string;
  readonly summary?: string;
  readonly domains?: readonly string[];
  readonly error?: { readonly code: string; readonly message: string };
}

export interface ModuleResolver {
  readonly resolve: (moduleId: string) => ModuleSource | null | undefined;
  readonly listModuleIds?: () => readonly string[];
}

export interface ExportedTypeInfo {
  readonly name: string;
  readonly kind: "alias" | "variant";
  readonly type: SimonType;
  readonly span: Span;
}

export interface ExportedFnParamInfo {
  readonly name: string;
  readonly type: SimonType;
  readonly hasDefault?: boolean;
  readonly defaultSource?: string;
}

export interface ExportedFnInfo {
  readonly name: string;
  readonly params: readonly ExportedFnParamInfo[];
  readonly returnType: SimonType;
  readonly requiredCapabilities: readonly string[];
  readonly span: Span;
}

export interface ModuleDependencyInfo {
  readonly moduleId: string;
  readonly version: string;
  readonly sourceDigest: string;
  readonly interfaceDigest: string;
}

export interface ModuleInterface {
  readonly interfaceVersion: 1;
  readonly moduleId: string;
  readonly version: string;
  readonly sourceDigest: string;
  readonly interfaceDigest: string;
  readonly exportedTypes: ReadonlyMap<string, ExportedTypeInfo>;
  readonly exportedFunctions: ReadonlyMap<string, ExportedFnInfo>;
  readonly dependencies: readonly ModuleDependencyInfo[];
}

export interface FnBinding {
  readonly moduleId: string;
  readonly fnName: string;
}

export interface LinkedModule {
  readonly moduleId: string;
  readonly version: string;
  readonly source: string;
  readonly sourceDigest: string;
  readonly summary?: string;
  readonly domains?: readonly string[];
  readonly interface: ModuleInterface;
  readonly ast: Program;
  readonly functions: ReadonlyMap<string, CheckedFnSig>;
  readonly privateFnNames: ReadonlySet<string>;
  readonly privateTypeNames: ReadonlySet<string>;
  readonly fnBindings: ReadonlyMap<string, FnBinding>;
  readonly nodeMap?: ReadonlyMap<number, NodeMeta>;
  readonly resolvedCtors?: ReadonlyMap<number, ResolvedCtorMeta>;
  readonly resolvedCalls?: ReadonlyMap<number, ResolvedCallPlan>;
  readonly functionSummaries?: ReadonlyMap<string, FunctionSummary>;
  readonly requiredCapabilities: readonly RequiredCapability[];
}

export interface ModuleGraphMetrics {
  readonly moduleCount: number;
  readonly maxDepthReached: number;
  readonly totalSourceBytes: number;
  readonly totalAstNodes: number;
  readonly uniqueModulesChecked: number;
}

const MODULE_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*$/;

export function isValidModuleId(id: string): boolean {
  if (!MODULE_ID_RE.test(id)) return false;
  return id.split(".").every((seg) => !FORBIDDEN_KEYS.has(seg));
}

export function createMemoryModuleResolver(modules: readonly ModuleSource[]): ModuleResolver {
  const map = new Map<string, ModuleSource>();
  for (const mod of modules) {
    if (!isValidModuleId(mod.moduleId)) {
      throw new Error(`Invalid moduleId '${mod.moduleId}'`);
    }
    if (map.has(mod.moduleId)) {
      throw new Error(`Duplicate moduleId '${mod.moduleId}' in resolver`);
    }
    map.set(mod.moduleId, Object.freeze({ ...mod }));
  }
  const ids = Object.freeze(Array.from(map.keys()).sort());
  return Object.freeze({
    resolve: (moduleId: string) => map.get(moduleId),
    listModuleIds: () => ids,
  });
}
