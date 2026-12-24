/**
 * Thin composition/registration seam for SELECTED Baby framework contributions.
 *
 * Browser + Node pure (zero node:*, eval, Function, or runtime dependencies).
 * This module imports no framework contribution, so importing it cannot pull
 * baby/maths, baby/connect, baby/sound or baby/graphics into a bundle.
 * The all-framework convenience module is ./registry.ts (backward compatible).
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
  projectCapabilityManifestModule,
  projectPureLibraryModule,
} from "../library/registry.js";
import type { BabyFrameworkContribution } from "./shared/contracts.js";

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
