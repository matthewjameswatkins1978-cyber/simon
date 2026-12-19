/**
 * Central opt-in registration and discovery wiring for the Simon Baby Collection.
 *
 * Browser + Node pure (zero node:*, eval, Function, or runtime dependencies).
 * Excluded from embedded/runtime/core-host default bundles.
 */

import type { CapabilityManifest, PureLibrary } from "../core/types.js";
import type {
  CatalogueEntry,
  CatalogueModule,
  ExtendedDoc,
  ExtendedDocsRegistry,
  LibraryEcosystem,
  SemanticContract,
} from "../library/contract.js";
import {
  createDefaultEcosystem,
  projectCapabilityManifestModule,
  projectPureLibraryModule,
} from "../library/registry.js";
import { BABY_CONNECT_CONTRIBUTION } from "./connect/index.js";
import { BABY_GRAPHICS_CONTRIBUTION } from "./graphics/index.js";
import { BABY_MATHS_CONTRIBUTION } from "./maths/index.js";
import type { BabyFrameworkContribution } from "./shared/contracts.js";
import { BABY_SOUND_CONTRIBUTION } from "./sound/index.js";

export const ALL_BABY_CONTRIBUTIONS: readonly BabyFrameworkContribution[] = Object.freeze([
  BABY_MATHS_CONTRIBUTION,
  BABY_CONNECT_CONTRIBUTION,
  BABY_SOUND_CONTRIBUTION,
  BABY_GRAPHICS_CONTRIBUTION,
]);

export interface IntegratedBabyRegistry {
  readonly ecosystem: LibraryEcosystem;
  readonly pureLibraries: readonly PureLibrary[];
  readonly manifests: readonly { readonly moduleId: string; readonly manifest: CapabilityManifest }[];
  readonly docs: ExtendedDocsRegistry;
}

export function registerBabyContributions(
  baseEcosystem: LibraryEcosystem,
  contributions: readonly BabyFrameworkContribution[]
): IntegratedBabyRegistry {
  const modules: CatalogueModule[] = [...baseEcosystem.modules];
  const entries: CatalogueEntry[] = [...baseEcosystem.entries];
  const contracts = new Map<string, SemanticContract>(baseEcosystem.contracts);
  const pureLibraries: PureLibrary[] = [];
  const manifests: { readonly moduleId: string; readonly manifest: CapabilityManifest }[] = [];
  const docs = new Map<string, ExtendedDoc>();

  const seenModuleIds = new Set(modules.map((m) => m.moduleId));

  for (const contrib of contributions) {
    for (const lib of contrib.pureLibraries) {
      pureLibraries.push(lib);
      if (seenModuleIds.has(lib.id)) continue;
      seenModuleIds.add(lib.id);
      const proj = projectPureLibraryModule(
        lib,
        {
          domains: [contrib.framework],
          summary: `Simon Baby ${contrib.framework} library (${lib.id}@${lib.version})`,
        },
        contrib.overlays
      );
      modules.push(proj.module);
      entries.push(...proj.entries);
      for (const [k, v] of proj.contracts.entries()) contracts.set(k, v);
    }

    if (contrib.capabilities) {
      const capModId = `cap.baby.${contrib.framework}`;
      manifests.push({ moduleId: capModId, manifest: contrib.capabilities });
      if (!seenModuleIds.has(capModId)) {
        seenModuleIds.add(capModId);
        const proj = projectCapabilityManifestModule(
          capModId,
          "1",
          contrib.capabilities,
          {
            domains: [contrib.framework],
            summary: `Simon Baby ${contrib.framework} host capabilities`,
          },
          contrib.overlays
        );
        modules.push(proj.module);
        entries.push(...proj.entries);
        for (const [k, v] of proj.contracts.entries()) contracts.set(k, v);
      }
    }

    for (const doc of contrib.docs) {
      docs.set(doc.symbolId, doc);
    }
  }

  return {
    ecosystem: { modules, entries, contracts },
    pureLibraries,
    manifests,
    docs,
  };
}

export function createIntegratedBabyEcosystem(
  contributions: readonly BabyFrameworkContribution[] = ALL_BABY_CONTRIBUTIONS
): IntegratedBabyRegistry {
  return registerBabyContributions(createDefaultEcosystem(), contributions);
}
