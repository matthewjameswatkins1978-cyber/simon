export {
  computeModuleDigest,
  makeSymbolId,
} from "./contract.js";
export type {
  AuthorityDeclaration,
  AvailabilityState,
  CatalogueEntry,
  CatalogueModule,
  CompositionProfile,
  ContractProvenance,
  CostContract,
  ExecutableExample,
  ExtendedDoc,
  ExtendedDocsRegistry,
  LibraryEcosystem,
  ModuleKind,
  ParamContract,
  RepairKind,
  SemanticContract,
  SemanticProvenance,
  SymbolKind,
} from "./contract.js";
export {
  CURATED_CONTRACT_OVERLAYS,
  buildEcosystemFromSources,
  createDefaultEcosystem,
  projectBuiltinsModule,
  projectCapabilityManifestModule,
  projectNativeSimonModule,
  projectPureLibraryModule,
} from "./registry.js";
export type { ContractOverlay, ModuleMeta } from "./registry.js";
export {
  createLibraryIndex,
  formatContextualDiscoveryCompact,
  formatModulesCompact,
  formatSearchHitsCompact,
  formatSymbolCompact,
} from "./discovery.js";
export type {
  ContextualDiscoveryBundle,
  ContextualDiscoveryQuery,
  ContractDiagnosticGuidance,
  DiscoveredTypeInfo,
  LibraryIndex,
  ModuleSummary,
  RuntimeAuthorityView,
  SymbolDescription,
  SymbolSearchHit,
  SymbolSearchQuery,
} from "./discovery.js";
export { describeSlice } from "./slice.js";
export type {
  DescribeSliceOptions,
  DescribeSliceResult,
  SliceBudgetInfo,
  SliceCallableContract,
  SliceCapabilityInfo,
  SliceDeclaration,
  SliceRepairContext,
  SliceTruncationInfo,
} from "./slice.js";
export { validateLibraryEcosystem } from "./validate.js";
export type { ValidationIssue, ValidationReport } from "./validate.js";
